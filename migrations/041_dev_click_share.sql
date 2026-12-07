-- 041: count visits through a shared new-development link (owner 2026-12-07: "the share button should
-- work the same in the development projects as for the listings"). /l/<code> logs them in dev_clicks
-- with kind 'share' and source = the network (ig, fb, wa, x, tt, li, em, copy, qr). Brochure downloads
-- already use kind 'brochure'. Safe to run more than once.
alter table public.dev_clicks drop constraint if exists dev_clicks_kind_check;
alter table public.dev_clicks add constraint dev_clicks_kind_check
  check (kind in ('whatsapp', 'website', 'instagram', 'facebook', 'brochure', 'whatsapp_tap', 'callback_tap', 'share'));
