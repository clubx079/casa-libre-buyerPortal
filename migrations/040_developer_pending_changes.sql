-- 040 · Developer Packages: an approved developer's edits to the company details wait for the
-- team's approval (owner 2026-12-07). The account and its projects stay live on the current
-- details meanwhile; the admin approves (the changes are applied) or declines them (with a note).
--   pending_changes       the proposed values, e.g. {"brand":"X","tax_id":"Y"}; null = nothing waiting
--   changes_submitted_at  when the developer sent them
--   changes_note          the team's note when it declined the last changes (shown to the developer)
-- Run in the SANDBOX DB first (AiroBase SQL editor). Safe to run twice.
alter table public.developers add column if not exists pending_changes jsonb;
alter table public.developers add column if not exists changes_submitted_at timestamptz;
alter table public.developers add column if not exists changes_note text;
create index if not exists developers_pending_changes_idx on public.developers (changes_submitted_at) where pending_changes is not null;
