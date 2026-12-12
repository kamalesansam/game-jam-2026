-- By a Thread: player names, saves that follow the player, the play log and the fastest-saves board.
-- Run once in the Supabase SQL editor (project "by-a-thread"). Safe to run again.
--
-- The game ships only the publishable key, so the tables are closed to it: row level security is on with no policy,
-- and the game can do exactly four things, through the functions below. A player is a nickname and a six-character
-- save code (made in the browser); the code is what lets a save follow them to another laptop. Nothing personal is kept.

create table if not exists public.players (
  code       text primary key check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  name       text not null check (char_length(name) between 1 and 12),
  lead       text not null default 'sam' check (lead in ('sam', 'tanu')),
  saved      jsonb not null default '[]'::jsonb,    -- the levels beaten: [1, 2, "end"]
  people     jsonb not null default '{}'::jsonb,    -- who is saved, for the six faces: { "grace": "11:14 PM" }
  progress   int  not null default 1 check (progress between 1 and 6),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- the play log: one row every time somebody is saved
create table if not exists public.runs (
  id    bigint generated always as identity primary key,
  code  text not null references public.players (code) on delete cascade,
  name  text not null,
  level int  not null check (level between 1 and 6),
  secs  numeric(8, 1) not null check (secs >= 5 and secs < 7200),
  coop  boolean not null default false,
  at    timestamptz not null default now()
);
create index if not exists runs_board on public.runs (level, secs);
create index if not exists runs_code on public.runs (code);

alter table public.players enable row level security;
alter table public.runs enable row level security;
revoke all on public.players, public.runs from anon, authenticated;

create or replace function public.bat_name(n text) returns text language sql immutable as $$
  select btrim(left(btrim(regexp_replace(coalesce(n, ''), '[[:cntrl:]<>&"]', '', 'g')), 12))
$$;

-- keep a player's progress (made on first use)
create or replace function public.bat_save(p_code text, p_name text, p_lead text default 'sam', p_saved jsonb default '[]', p_people jsonb default '{}', p_progress int default 1)
returns void language plpgsql security definer set search_path = public as $$
declare n text := bat_name(p_name);
begin
  if p_code !~ '^[A-HJ-NP-Z2-9]{6}$' or n = '' then raise exception 'bad player'; end if;
  if jsonb_typeof(p_saved) <> 'array' or jsonb_typeof(p_people) <> 'object' or pg_column_size(p_saved) > 400 or pg_column_size(p_people) > 1200 then raise exception 'bad save'; end if;
  insert into players (code, name, lead, saved, people, progress)
  values (p_code, n, case when p_lead = 'tanu' then 'tanu' else 'sam' end, p_saved, p_people, least(6, greatest(1, coalesce(p_progress, 1))))
  on conflict (code) do update set name = excluded.name, lead = excluded.lead, saved = excluded.saved, people = excluded.people, progress = excluded.progress, updated_at = now();
end $$;

-- read a save back on another laptop, by its code
create or replace function public.bat_load(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', name, 'lead', lead, 'saved', saved, 'people', people, 'progress', progress) from players where code = upper(p_code)
$$;

-- log one save and its time
create or replace function public.bat_run(p_code text, p_level int, p_secs numeric, p_coop boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare n text;
begin
  select name into n from players where code = p_code;
  if n is null then raise exception 'unknown player'; end if;
  if (select count(*) from runs where code = p_code) >= 400 then return; end if;   -- one browser cannot flood the log
  insert into runs (code, name, level, secs, coop) values (p_code, n, p_level, round(p_secs, 1), coalesce(p_coop, false));
end $$;

-- the board: each player's fastest save of a level, quickest first. Names and times only, never a code.
create or replace function public.bat_board(p_level int, p_limit int default 5)
returns table (name text, secs numeric, coop boolean) language sql stable security definer set search_path = public as $$
  select b.name, b.secs, b.coop from (
    select distinct on (r.code) p.name, r.secs, r.coop from runs r join players p on p.code = r.code where r.level = p_level order by r.code, r.secs
  ) b order by b.secs limit least(20, greatest(1, coalesce(p_limit, 5)))
$$;

revoke all on function public.bat_save(text, text, text, jsonb, jsonb, int), public.bat_load(text), public.bat_run(text, int, numeric, boolean), public.bat_board(int, int) from public;
grant execute on function public.bat_save(text, text, text, jsonb, jsonb, int), public.bat_load(text), public.bat_run(text, int, numeric, boolean), public.bat_board(int, int) to anon, authenticated;

-- the play log, for the owner (Table editor, or: select * from play_log;). Closed to the game's key like the tables.
create or replace view public.play_log with (security_invoker = true) as
  select r.at, p.name, r.level, r.secs, r.coop, p.saved, p.code from runs r join players p on p.code = r.code order by r.at desc;
revoke all on public.play_log from anon, authenticated;
