-- ============================================================================================
-- Casa-Libre — property-page ads (admin → Ads → Settings / Performance). Country DB (the same DB
-- as the buyer portal; admin reads it with dbFor(country)). Run in the SANDBOX DB first.
-- Idempotent. No begin/commit (the AiroBase SQL editor rejects them).
-- The website works without it: Paraguay keeps the built-in CasaLimpia card, nothing is counted.
-- ============================================================================================

-- One row per ad. Rules (lib/ads/core.js on the website):
--   status 'active' · placement on · starts_on ≤ today ≤ ends_on (empty = no limit) ·
--   weekday in days_of_week (0 = Sunday … 6 = Saturday; empty = every day) ·
--   hour_from ≤ hour < hour_to, country local time (both empty = all day; from > to = past midnight) ·
--   target_mode 'all', or a target_areas match: [{ "city": "Asunción", "barrio": "Villa Morra" }]
--   (barrio empty = the whole city). Several matches → highest priority; ties rotate.
create table if not exists public.ad_campaigns (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  advertiser    text not null,
  status        text not null default 'paused' check (status in ('active', 'paused')),
  priority      int  not null default 0,
  placements    text[] not null default '{sidebar,mobile}',
  target_mode   text not null default 'all' check (target_mode in ('all', 'areas')),
  target_areas  jsonb not null default '[]'::jsonb,
  days_of_week  int[] not null default '{}',
  hour_from     int check (hour_from between 0 and 24),
  hour_to       int check (hour_to between 0 and 24),
  starts_on     date,
  ends_on       date,
  label         text,
  title         text not null,
  body          text,
  cta_label     text,
  label_en      text,
  title_en      text,
  body_en       text,
  cta_label_en  text,
  link_url      text not null,
  image_url     text,
  logo_url      text,
  created_by    text,
  updated_by    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists ad_campaigns_status_idx on public.ad_campaigns (status);

-- Every counted view / click (website: /api/ads/event).
create table if not exists public.ad_events (
  id            bigint generated always as identity primary key,
  ad_id         uuid not null references public.ad_campaigns(id) on delete cascade,
  kind          text not null check (kind in ('view', 'click')),
  placement     text,
  property_id   uuid,
  city          text,
  barrio        text,
  visitor_hash  text,
  created_at    timestamptz not null default now()
);
create index if not exists ad_events_ad_idx   on public.ad_events (ad_id, created_at desc);
create index if not exists ad_events_time_idx on public.ad_events (created_at desc);

-- Daily totals for the admin's Ads → Performance page (UTC days). Reads with the caller's rights
-- where Postgres supports it, and is never readable with the public (anon) key.
do $$
declare q text := $v$
  select ad_id,
         (created_at at time zone 'UTC')::date as day,
         kind,
         coalesce(placement, '') as placement,
         coalesce(city, '')      as city,
         coalesce(barrio, '')    as barrio,
         count(*)::int                     as events,
         count(distinct visitor_hash)::int as visitors
  from public.ad_events
  group by 1, 2, 3, 4, 5, 6 $v$;
begin
  begin
    execute 'create or replace view public.ad_stats_daily with (security_invoker = on) as ' || q;
  exception when others then
    execute 'create or replace view public.ad_stats_daily as ' || q;
  end;
  begin execute 'revoke all on public.ad_stats_daily from anon'; exception when others then null; end;
  begin execute 'revoke all on public.ad_stats_daily from authenticated'; exception when others then null; end;
end $$;

-- Service role only (website + admin use the secret key).
alter table public.ad_campaigns enable row level security;
alter table public.ad_events    enable row level security;

-- Paraguay: the CasaLimpia card that was built into the property pages becomes a normal ad
-- (all listings, every day). Skipped in other countries and when it already exists.
insert into public.ad_campaigns (id, name, advertiser, status, priority, placements, target_mode, label, title, body, cta_label,
  label_en, title_en, body_en, cta_label_en, link_url, image_url, logo_url, created_by)
select '6b1f5f2e-8c0e-4a51-9a2e-ca5a11a0c001', 'CasaLimpia — mudanzas (todas las propiedades)', 'CasaLimpia', 'active', 0, '{sidebar,mobile}', 'all',
  'Publicidad · Socio de Casa-Libre', '¿Te mudás? Dejala impecable',
  'Limpieza de departamentos con precio fijo, desde 209.000 Gs. Productos incluidos y factura legal.', 'Ver CasaLimpia',
  'Sponsored · Casa-Libre partner', 'Moving? Get it spotless',
  'Apartment cleaning at a fixed price, from Gs 209,000. Supplies included and an official invoice.', 'See CasaLimpia',
  '/casa-limpia', '/casa-limpia/svc-apartments.jpg', '/casa-limpia/logo-full.svg', 'migration 031'
where exists (select 1 from public.properties where city ilike 'asunci%' limit 1)
on conflict (id) do nothing;

notify pgrst, 'reload schema';
