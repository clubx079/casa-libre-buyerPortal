-- 042: developer sales leads (Roland 2026-12-07). The /para-desarrolladores page shows the three tiers
-- without prices; "Contact sales for pricing" opens a form (name, company, phone, email). Each submit is
-- kept here. Bot-looking submits are kept too (is_bot = true, bot_reasons) but are not forwarded.
-- emailed_team / followed_up say which emails went out. Safe to run more than once.
create table if not exists public.dev_sales_leads (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  name          text not null,
  company       text not null,
  email         text not null,
  phone         text not null,
  tier          text,
  lang          text,
  page_url      text,
  ip_hash       text,
  user_agent    text,
  is_bot        boolean not null default false,
  bot_reasons   text[] not null default '{}',
  emailed_team  boolean not null default false,
  followed_up   boolean not null default false,
  status        text not null default 'new',
  note          text
);
create index if not exists dev_sales_leads_created_idx on public.dev_sales_leads (created_at desc);
create index if not exists dev_sales_leads_bot_idx on public.dev_sales_leads (is_bot, created_at desc);
alter table public.dev_sales_leads enable row level security;
