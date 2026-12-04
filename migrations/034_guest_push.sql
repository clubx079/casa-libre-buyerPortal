-- Casa-Libre — push notifications for people WITHOUT an account (2026-12-05).
-- Most app users never sign up: they install the app to look at properties. The app now asks
-- for notification permission right after it opens, for everyone, and registers the phone even
-- when nobody is signed in. Such a "guest" phone has no user_id; it keeps the app's install id
-- and what the person looks at (places searched, saved listings) for buyer notifications.
-- When the person signs in later, the same token is linked to the account (user_id set).
-- Country DB. Run in the SANDBOX DB first. Idempotent. No begin/commit (the AiroBase SQL editor
-- rejects them). Before it runs, guest registrations are refused and the app carries on.

alter table public.push_tokens alter column user_id drop not null;
alter table public.push_tokens add column if not exists install_id text;     -- the app's install id (lib/installPing.js)
alter table public.push_tokens add column if not exists interests jsonb;     -- { places: [{city, barrio}], saved: [listing id], lang }
alter table public.push_tokens add column if not exists guest_at timestamptz;  -- first time this phone registered WITHOUT an account
alter table public.push_tokens add column if not exists linked_at timestamptz; -- when that guest phone was then linked to an account
create index if not exists push_tokens_guest_idx on public.push_tokens (last_seen_at desc) where enabled and user_id is null;

notify pgrst, 'reload schema';
