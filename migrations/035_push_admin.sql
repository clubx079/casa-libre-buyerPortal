-- Casa-Libre — migration 035: app notifications managed from the admin (2026-12-05).
-- push_settings   every AUTOMATIC notification: on/off, own text, hours, limits
--                 (admin → Notifications → Settings; read by lib/pushCatalog.js on every run;
--                 no row = the built-in defaults, so nothing changes until someone saves)
-- push_campaigns  notifications written by the team (admin → Notifications → Send): sent now
--                 from the admin, or at send_at by the hourly /api/cron/automations
-- Country DB. Run in the SANDBOX DB first. Idempotent. No begin/commit (the AiroBase SQL editor
-- rejects them). Additive: touches no existing table.

create table if not exists public.push_settings (
  kind        text primary key,                    -- 'owner', 'contact', 'views', 'promo', 'drafts', 'buyer', 'buyer_price_drop', …
  enabled     boolean not null default true,
  title       text,                                -- own text (null = built-in); {listing}, {n}, {place}… fill-ins
  body        text,
  config      jsonb not null default '{}'::jsonb,  -- hourFrom, hourTo, maxPerDay, minGapHours, days, …
  updated_at  timestamptz not null default now(),
  updated_by  text                                 -- admin email
);

create table if not exists public.push_campaigns (
  id          uuid primary key default gen_random_uuid(),
  name        text,
  title       text not null,
  body        text not null,
  url         text not null default '/(tabs)',     -- app screen it opens (or /property/<id>)
  audience    text not null default 'all',         -- all | buyers | sellers | accounts | guests
  channel     text not null default 'news',        -- Android channel: news | saved | listings
  status      text not null default 'draft',       -- draft | scheduled | sending | sent | failed
  send_at     timestamptz,                         -- scheduled time
  sent_at     timestamptz,                         -- last time it was sent
  send_count  integer not null default 0,
  stats       jsonb not null default '{}'::jsonb,  -- { last: {phones, sent, failed, skipped, at}, totalSent, sends: [...] }
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists push_campaigns_due_idx on public.push_campaigns (send_at) where status = 'scheduled';
create index if not exists push_campaigns_created_idx on public.push_campaigns (created_at desc);

notify pgrst, 'reload schema';
