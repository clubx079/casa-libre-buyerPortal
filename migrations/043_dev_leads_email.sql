-- 043: optional email on the project-page lead form (owner 2026-12-08: "add a new input field as email",
-- website + app). The form still works without this column (the lead is saved without the email).
-- Safe to run more than once.
alter table public.dev_leads add column if not exists email text;
notify pgrst, 'reload schema';
