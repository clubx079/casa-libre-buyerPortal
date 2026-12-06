-- ============================================================================================
-- Casa-Libre — New development leads + click tracking (owner 2026-12-06).
-- Run ONCE in the SANDBOX DB (AiroBase SQL editor, project 7c73a09c…). Idempotent. No begin/commit.
-- NOT for a live country DB until Developer Packages go live (same rule as 028 / 030).
-- Includes migration 030 (never run on the sandbox) so this one file is enough.
-- The website works without it: leads are only emailed and the clicks are not logged.
-- ============================================================================================

-- ── 030: project page facts + developer links + the lead form table ──
alter table public.projects   add column if not exists floors      int;
alter table public.projects   add column if not exists total_units int;
alter table public.developers add column if not exists instagram text;
alter table public.developers add column if not exists facebook  text;

create table if not exists public.dev_leads (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects(id) on delete cascade,
  developer_id  uuid references public.developers(id) on delete set null,
  property_id   uuid references public.properties(id) on delete set null,
  kind          text not null default 'whatsapp' check (kind in ('whatsapp', 'callback')),
  name          text not null,
  phone         text not null,
  message       text,
  source        text,
  platform      text not null default 'web' check (platform in ('web', 'app')),
  visitor_hash  text,
  user_id       uuid references public.users(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists dev_leads_project_idx on public.dev_leads (project_id, created_at desc);
create index if not exists dev_leads_dev_idx     on public.dev_leads (developer_id, created_at desc);
alter table public.dev_leads enable row level security;

-- ── 037: who / from where on each lead (the form before WhatsApp, or "contact me") ──
alter table public.dev_leads add column if not exists ip                 text;
alter table public.dev_leads add column if not exists country            text;
alter table public.dev_leads add column if not exists city               text;
alter table public.dev_leads add column if not exists device             text;
alter table public.dev_leads add column if not exists browser            text;
alter table public.dev_leads add column if not exists user_agent         text;
alter table public.dev_leads add column if not exists referrer           text;
alter table public.dev_leads add column if not exists page_url           text;
alter table public.dev_leads add column if not exists utm                jsonb;   -- utm_* of the project page they were on
alter table public.dev_leads add column if not exists first_touch        jsonb;   -- how they first came to the site (cl_ft cookie)
alter table public.dev_leads add column if not exists ph_distinct_id     text;    -- PostHog person, to open their journey
alter table public.dev_leads add column if not exists whatsapp_opened_at timestamptz;

-- ── 037: every WhatsApp open and every developer website / Instagram / Facebook visit ──
-- lead_id has no foreign key on purpose: the WhatsApp open can arrive before its lead row.
create table if not exists public.dev_clicks (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects(id) on delete cascade,
  developer_id   uuid references public.developers(id) on delete set null,
  property_id    uuid references public.properties(id) on delete set null,
  lead_id        uuid,
  kind           text not null check (kind in ('whatsapp', 'website', 'instagram', 'facebook', 'brochure', 'whatsapp_tap', 'callback_tap')),
  target_url     text,
  source         text,
  platform       text not null default 'web' check (platform in ('web', 'app')),
  visitor_hash   text,
  user_id        uuid references public.users(id) on delete set null,
  ip             text,
  country        text,
  city           text,
  device         text,
  browser        text,
  user_agent     text,
  referrer       text,
  page_url       text,
  utm            jsonb,
  first_touch    jsonb,
  ph_distinct_id text,
  created_at     timestamptz not null default now()
);
create index if not exists dev_clicks_project_idx on public.dev_clicks (project_id, created_at desc);
create index if not exists dev_clicks_kind_idx    on public.dev_clicks (kind, created_at desc);
create index if not exists dev_clicks_lead_idx    on public.dev_clicks (lead_id);
alter table public.dev_clicks enable row level security;

notify pgrst, 'reload schema';
