-- 039 Developer accounts v2 (owner 2026-12-07). Safe to run more than once.
--   1. A developer account can be deleted by an admin (soft delete: status 'deleted'); the same
--      person can then sign up again from scratch. Payments and coupon use stay on record.
--   2. Logo and project photos keep the result of their AI check.
--   3. Plan changes: an upgrade starts now; a downgrade waits for the end of the period
--      (pending_plan_code). Projects over a smaller plan's limit are paused, never deleted.
--   4. Invoices say what they were for (plan, coupon, discount, card) so Earnings shows the detail.
--   5. FUNDADOR use is recorded by tax ID, so deleting and signing up again does not give it twice.
--   6. "Approval needed" emails go only to the list the admins keep (dev_package_config.notify_emails).

-- 1. developers
alter table public.developers drop constraint if exists developers_status_check;
alter table public.developers add constraint developers_status_check
  check (status in ('pending', 'approved', 'needs_changes', 'rejected', 'suspended', 'deleted'));
drop index if exists public.developers_user_once;
create unique index if not exists developers_user_once_live on public.developers (user_id) where status <> 'deleted';
alter table public.developers add column if not exists deleted_at timestamptz;
alter table public.developers add column if not exists deleted_by text;
alter table public.developers add column if not exists logo_check jsonb;

-- 2 + 3. projects
alter table public.projects add column if not exists paused_at timestamptz;
alter table public.projects add column if not exists paused_reason text;
alter table public.projects add column if not exists photo_check jsonb;

-- 3. subscriptions
alter table public.dev_subscriptions add column if not exists pending_plan_code text;
alter table public.dev_subscriptions add column if not exists pending_change_at timestamptz;
alter table public.dev_subscriptions add column if not exists previous_plan_code text;
alter table public.dev_subscriptions add column if not exists plan_changed_at timestamptz;

-- 4. invoices
alter table public.dev_invoices add column if not exists reason text;
alter table public.dev_invoices add column if not exists plan_code text;
alter table public.dev_invoices add column if not exists term_months int;
alter table public.dev_invoices add column if not exists coupon_code text;
alter table public.dev_invoices add column if not exists discount_usd numeric(10, 2);
alter table public.dev_invoices add column if not exists card text;
alter table public.dev_invoices add column if not exists stripe_payment_intent_id text;
alter table public.dev_invoices add column if not exists refunded_usd numeric(10, 2);

-- 5. coupon use that survives a deleted account
create table if not exists public.dev_coupon_redemptions (
  id               uuid primary key default gen_random_uuid(),
  code             text not null,
  tax_id           text,
  developer_id     uuid,
  subscription_id  uuid,
  created_at       timestamptz not null default now()
);
create index if not exists dev_coupon_redemptions_code_idx on public.dev_coupon_redemptions (code, tax_id);
alter table public.dev_coupon_redemptions enable row level security;

-- 6. approval-needed email list
alter table public.dev_package_config add column if not exists notify_emails text[] not null default '{}';

notify pgrst, 'reload schema';
