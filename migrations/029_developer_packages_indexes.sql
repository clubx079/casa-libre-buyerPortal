-- ============================================================================================
-- Casa-Libre — Developer Packages, Stage 1: optional hardening on top of 028. Idempotent.
-- The code works without it; it closes a race and speeds up two lookups.
-- Run in the SANDBOX first (AiroBase SQL editor), then in each live country DB when Stage 1 ships.
-- ============================================================================================

-- Two admins creating a bank invoice at the same moment could pick the same number
-- (CL-DEV-<year>-<seq>); a unique index makes the second insert fail instead of duplicating.
create unique index if not exists dev_invoices_number_once on public.dev_invoices (number) where number is not null;

-- "Units of this developer" (sold / unlist / suspend) and "subscriptions of this developer".
create index if not exists properties_developer_idx on public.properties (developer_id) where developer_id is not null;
create index if not exists dev_subscriptions_dev_idx on public.dev_subscriptions (developer_id, created_at desc);

notify pgrst, 'reload schema';
