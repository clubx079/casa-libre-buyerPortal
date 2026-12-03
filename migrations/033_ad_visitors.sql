-- 033 — Ads: who each ad reached (admin → Ads → advertiser page).
-- Every view / click on a property-page ad (website + mobile app) now also keeps:
--   ip               the visitor's IP (Cloudflare cf-connecting-ip)
--   visitor_country  2-letter country from Cloudflare (cf-ipcountry)
--   visitor_region   region / department, when Cloudflare's "visitor location headers" are on
--   visitor_city     city, same
--   user_id          the Casa-Libre account, when the visitor is signed in (→ name, email, phone in admin)
--   device           iPhone / iPad / Android / Windows / Mac / Linux / Other
-- Also: an ad can be CANCELLED from its admin page (status 'cancelled', with when + who). The
-- website only shows status 'active', so a cancelled ad leaves every listing at once; its views
-- and clicks stay for the reports.
-- Safe to run more than once. Older rows keep these empty. Needs 031 (+ 032).

alter table public.ad_events add column if not exists ip              text;
alter table public.ad_events add column if not exists visitor_country text;
alter table public.ad_events add column if not exists visitor_region  text;
alter table public.ad_events add column if not exists visitor_city    text;
alter table public.ad_events add column if not exists user_id         uuid;
alter table public.ad_events add column if not exists device          text;

alter table public.ad_campaigns add column if not exists cancelled_at timestamptz;
alter table public.ad_campaigns add column if not exists cancelled_by text;
alter table public.ad_campaigns drop constraint if exists ad_campaigns_status_check;
alter table public.ad_campaigns add constraint ad_campaigns_status_check check (status in ('active', 'paused', 'cancelled'));

create index if not exists ad_events_user_idx on public.ad_events (user_id) where user_id is not null;
create index if not exists ad_events_kind_idx on public.ad_events (ad_id, kind, created_at desc);

notify pgrst, 'reload schema';
