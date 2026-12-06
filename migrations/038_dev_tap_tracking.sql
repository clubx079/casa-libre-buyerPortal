-- ============================================================================================
-- Casa-Libre — count the first WhatsApp / "contact me" tap on a development page (owner 2026-12-06).
-- The tap opens the name + phone form; logging it lets the admin see the funnel:
--   tapped WhatsApp → filled the form → opened WhatsApp.
-- Run ONCE in the SANDBOX DB (AiroBase SQL editor, project 7c73a09c…), AFTER 037. Idempotent.
-- NOT for a live country DB until Developer Packages go live (same rule as 028 / 030 / 037).
-- Without it the website still works; the taps are just not saved.
-- ============================================================================================
alter table public.dev_clicks drop constraint if exists dev_clicks_kind_check;
alter table public.dev_clicks add constraint dev_clicks_kind_check
  check (kind in ('whatsapp', 'website', 'instagram', 'facebook', 'brochure', 'whatsapp_tap', 'callback_tap'));

notify pgrst, 'reload schema';
