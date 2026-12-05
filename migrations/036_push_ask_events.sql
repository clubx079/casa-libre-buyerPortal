-- Casa-Libre — migration 036: which moments get phones to allow notifications (2026-12-06).
-- The app's "Activar notificaciones" card (and the Account-tab switch) logs every step here:
--   outcome  shown | later ("Ahora no") | allowed | denied
--   moment   login | save | search | browse | scroll | contact | share | type | zoom | pan | switch
-- Written by POST /api/mobile/push/ask (lib/pushAsks.js); read by admin → Notifications → Allow.
-- Country DB. Run in the SANDBOX DB first. Idempotent. No begin/commit (the AiroBase SQL editor
-- rejects them). Additive: touches no existing table.

create table if not exists public.push_ask_events (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  outcome     text not null,                -- shown | later | allowed | denied
  moment      text,                         -- what opened the card (null = unknown)
  plan        text,                         -- the phone's state: first | quiet | ask | settings | register
  platform    text,                         -- ios | android
  app_version text,
  install_id  text,                         -- the app install (one phone)
  user_id     uuid,                         -- signed in at the time (null = guest)
  times       int                           -- how many times this phone has seen the card
);

create index if not exists push_ask_events_created_idx on public.push_ask_events (created_at desc);
create index if not exists push_ask_events_outcome_idx on public.push_ask_events (outcome, created_at desc);

-- Only the servers (secret key) read and write it.
alter table public.push_ask_events enable row level security;

notify pgrst, 'reload schema';
