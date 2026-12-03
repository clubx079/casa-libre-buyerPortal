-- ============================================================================================
-- Casa-Libre — Developer Packages: project page v2 (TuLugar-style layout) + WhatsApp lead form.
-- Run ONCE in the SANDBOX DB (AiroBase SQL editor). Idempotent. No begin/commit.
-- Do NOT run on a live country DB until Stage 1 is approved (same rule as 028).
-- The website works without it: the new fields just stay hidden and leads are only emailed.
-- ============================================================================================

-- Project facts shown on the project page card.
alter table public.projects   add column if not exists floors      int;
alter table public.projects   add column if not exists total_units int;

-- Developer links shown on the project page (website already exists).
alter table public.developers add column if not exists instagram text;
alter table public.developers add column if not exists facebook  text;

-- Leads from the project page: the WhatsApp button (form first, then WhatsApp) and
-- "Prefiero que me contacten". Casa-Libre keeps them; the team passes them on.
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

notify pgrst, 'reload schema';
