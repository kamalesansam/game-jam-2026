// The Supabase project for two-laptop co-op ("by-a-thread"). The publishable key is public by design: it ships in the game
// and only opens Realtime channels. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to override these.
export const SUPABASE = {
  url: import.meta.env.VITE_SUPABASE_URL || 'https://blwqympnnbeiphltipxz.supabase.co',
  key: import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_UDOm7ul1a0nyh0y0urpIIQ_LblwFEaV',
};
