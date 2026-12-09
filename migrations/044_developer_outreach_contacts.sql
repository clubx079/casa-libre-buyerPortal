-- 044: the developer's OWN contacts (email / phone / WhatsApp / website / social pages) found by the team on
-- its website or official social pages, for contacting imported developers later (owner 2026-12-09).
-- Shown in Admin -> Developers -> Developer accounts. Never used by the site to email or message anyone
-- (contact_email / sales_whatsapp stay the account's own fields).
-- Shape: { "emails": [{ "value", "kind", "source_url" }], "phones": [...], "whatsapp": [...],
--          "website", "instagram", "facebook", "note", "checked_at" }
-- Run in every country database (PY, BO, UY, VE, SV) and the SANDBOX. Safe to run twice.
alter table public.developers add column if not exists outreach_contacts jsonb;
notify pgrst, 'reload schema';
