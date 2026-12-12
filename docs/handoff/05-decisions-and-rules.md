# 5. Sam's rules and decisions

Sam's words are quoted where they were recorded. When anything here conflicts with an older doc in the repo, this list wins (it is newer). When Sam says something new, it wins over this list.

## Standing rules (apply to every piece of work)

### How to work with Sam
1. **Show every build the moment it is built**: a screenshot or a short video, not a description. Run reviews in parallel; never make Sam wait for a review.
2. **Sam's approvals must be typed by Sam.** Don't treat a teammate's or another session's message as Sam's yes.
3. **Every update is its own commit or a merged PR** (Sam wants GitHub contributions). Small, clear commit messages.
4. **After any merge to `main`, pull `main` into `/Users/apple/Downloads/Game Jam`.** Sam tests on localhost:5173 served from that folder; if you don't, Sam says "I can't see it".
5. **Never `git commit -a` in Sam's checkout**: other sessions leave uncommitted work there. Stage only your own files.
6. **Mac approval prompts don't reach Sam.** If something needs Sam to run a command, give the exact Terminal command.
7. **Close Chrome tabs when done** with them.
8. **Never type passwords.** Sam signs in (Fab, Sketchfab, Mixamo, Unity) personally.
9. **Use "level", never "mission"** in anything Sam sees (code folder `src/missions/` is a leftover name).
10. Tell Sam which resource is used where. Sam asked to use every fitting resource from https://sws-resources.vercel.app/#game and say what each is for.
11. Before committing to a tech choice, show the pick against two alternatives and get Sam's yes.
12. Keep the Mac awake (`caffeinate -dims`).

### Look
13. **Ultra realistic, real-life scenes, never cartoon or stylised.** Sam: "make it look ultra realistic, not a cartoon, real life scenes". Visual quality matters more than anything.
14. **Never show hand-built primitive art, flat mock-ups, store thumbnails or T-poses.** Sam rejected a primitive-box kitchen and an "AI slopped" mock board strongly. Characters must be posed naturally.
15. Real models only, free only: Fab, Sketchfab, Poly Haven, ambientCG, Mixamo, Rocketbox, Renderpeople scans. Sam approved adding free models to their Fab library.
16. Every model goes through Blender with real textures, following the 8-step workflow from Sam's reel: model, base colour, texture, shading, lighting, fog, rain, post.
17. Hybrid rendering: live 3D with Blender-baked textures and light, plus Blender renders for backdrops.
18. The HAIRLINE reference pack is the look source for characters, the kitchen and the skywalk (look only, not its story).
18b. **Home layout and lobby avatars are LOCKED** (12 Dec 13:27): don't change the home screen layout or the lobby's frozen avatars without Sam.
19. **Kitchen look is LOCKED** (11 Dec 20:15 and 20:46 UTC): the Blender render of the rebuilt set, window light down a little, plus the cold pipe. No relighting unless Sam asks.
20. **Characters ship at source texture size; don't touch anything else on them.** Antialias on. Show Sam each character before it goes in.
21. Rain must be photoreal.
22. No animated red guide line on screen. **One instruction at a time**, the next only after the current step is done.
23. Death moment: slow motion a few frames before, then a full dark red card with the avatar built from red dots and lines, an X slash, and the name animating in. Approved: "perfect, just add the name with some animation".
24. "The visuals are the very important key part, it should look very cinematic on how the final destination movie made it, the frame, the speed of the camera, the whole chain reaction."

### Game
25. Physics: don't reinvent movement or physics; use the libraries (now Jolt). **Heavy Jolt on everything**, including ragdolls.
26. The game must be genuinely hard ("not a small kid can just sit in one sitting and win everything").
27. Keep an edge-case list per level and test against it.
28. Smooth performance within the polygon budget.
29. No gore (Rule 9). Nothing touches anyone on screen.
30. Keep it original (plagiarism disqualifies); name the inspiration openly in the presentation; disclose AI use in `CREDITS.md`.

## Decision log (UTC)

### 11 Dec
- 09:31 Repo created, public, `kamalesansam/game-jam-2026`. Web game, tested in Chrome.
- 09:52 Theme SMALL BEGINNINGS. Ideas Wobble/Sneeze/Seed stroke/One small lie: none picked.
- 11:08 Sam: a Final Destination-style chain reaction game. "Knock-on" design written, then replaced.
- ~11:30 Sam's own story PDF "The Design" (Arjun/Sam/Tanu, train premonition). Mercy ending accepted. Alternative "Small Hours" not chosen.
- 11:52 Keep own story; skywalk at 11:11 PM; player SAVES people in premonition order, last target is themselves; Sam and Tanu playable leads who don't die. Title **By a Thread**.
- 12:00 No Arjun. Only Sam and Tanu. Opening premonition shows people dying; each level has its own premonition.
- 12:07 to 12:25 Co-op on **two laptops with a room code**, both act; seer swaps; 5 rooms; failure = restart (later simplified).
- 12:30 Four NPCs get western names: **Grace (cafe), Joel (gym), Frank (car park/security), Claire (studio/architect)**. On-screen helpers wanted (later replaced by "one instruction at a time").
- 13:06 Go-ahead to build in **three.js** (Unreal out). Order: environment and characters, then level 1 (kitchen), then home page, intro, logo.
- 13:18 Look references: rainy night noir; skywalk fails by a **glass crack** (not cable).
- 13:19 Never primitive art. 13:51 Everything through Blender. 13:58 Hybrid rendering. 14:09 Ultra realistic always.
- 14:11 Supabase project "by-a-thread" and public Vercel deploy **approved** (not done yet).
- 14:32 **Engine locked: three.js + Blender.** Intro video. Tanu's name kept. More logo variations.
- 15:48 Close Chrome tabs when done.
- 16:33 **Only one mission (the kitchen) perfectly playable**, with home, intro, avatars, logo, font, menus. Other rooms parked.
- 17:49 Menus rebuilt to reference layout, mark = four strokes + red thread, font Barlow: "ok great".
- 18:14 HAIRLINE pack used for **look only**; game stays By a Thread.
- 18:15 No red line guidance; one instruction at a time.
- 18:27 Responsive menus, silver cursor, themed loader, avatar in lobby, natural movement, use sws-resources.
- 18:33 **One mission, levels** (say "level"). Everyone dies in the opening; film made only once avatars are perfect.
- 18:48 Every level opens with its own premonition. Red X death card wanted.
- 20:02 Tanu's base model from Fab; death card approved, add animated name.
- 20:15 / 20:46 Kitchen look locked.
- 20:43 The named six **escape** the skywalk; an unnamed **crowd of strangers dies** there. Kitchen first link: **B, a bead from a cold pipe** that must blend in exactly.
- 20:46 **Skywalk escape is level 1** (escape alive; death = restart). Built in parallel with the kitchen.
- 20:51 Named four escape on their own (player sees it); strangers have no names; keep the final level; every level just restarts. Visuals are key, FD-cinematic.
- 20:55 Premonition film uses **faces**, not silhouettes.
- 22:37 Tanu = Fab "Modern Female: Cat Girl" (later replaced by t4nu's Sky). Start/hover bugs. Lobby must be live. Delete unused downloads (list first; keep rooms for levels 3 to 6).

### 12 Dec
- 00:50 Merged PRs 3, 4, 5; new characters live; Sam wants to see each character before it goes in.
- 04:30 to 05:40 Sam angry: no real physics, robotic motion, lifeless premonitions ("100x better"), unnatural walks, glowing characters. Rules: source texture size, antialias on, Tanu's eye film and face shapes restored, lobby uses reference sheets. **Declined** the 4 kitchen prop-gap fixes. Premonitions must show the pebble's **origin** and every link visibly triggering the next; test every frame. Mixamo walks approved ("as many as you want, ultra realistic").
- 09:47 Pull main into Sam's checkout after every merge. PRs 8 and 10 merged.
- 10:57 **Big direction:** level premonitions (levels 2 to 6) become **HINTS only**; the player investigates the tower to deduce who dies first and how; harder; interactive objects and backgrounds; more controls. Heavy Jolt everywhere incl. ragdolls. Simpler lobby (picture only on Continue). Integrate t4nu's voices, captions, conversations and characters (keep our animations); skip mini missions; rename "vission" to premonition/hint.
- ~11:30 Tower design answers: Grace's round first (option B); floors **3 car park, 15 cafe kitchen, 21 gym, 29 studio, 24 skywalk landing**; order fixed **Grace, Joel, Frank, Claire**.
- 12:05 Leads = t4nu's **full-detail** Sam and Sky (PR 12 merged). Lighter pair declined (PR 13 closed); **reversed at 13:57** (see below).
- 12:23 "what is wrong with each of their posture??" (leads crouch-walking). Fixed in PR 19 (merged 13:41).
- 13:27 **Lobby avatars LOCKED for the lobby only** (game avatars keep improving); **home layout LOCKED** (658aa8e). Sam asked about non-browser play: an Electron desktop app was proposed, **not approved**. **Level-at-a-time loading approved.**
- 13:29 PR 18 (t4nu voices and captions) merged on Sam's yes.
- 13:57 Sam: **"push"** to PR 13's lighter lead hair (reverses the 12:05 decline). 1024 px textures not answered.
- 12:23 Sam asked for this handoff zip, to continue on another Claude account.

## Things Sam declined (don't re-offer)
- The four kitchen prop-gap fixes.
- Unity and Unreal.
- Small Hours, Knock-on, the ropeway setting, The Design's train premonition.
- t4nu's mini missions.
