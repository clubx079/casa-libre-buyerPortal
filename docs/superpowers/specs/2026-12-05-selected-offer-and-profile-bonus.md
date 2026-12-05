# Selected offer (badge + free listing) and profile bonus (+1 listing) — 2026-12-05

Owner's request (Roland's list + answers 2026-12-05):
- Badge email: no longer right after the first listing. About a week after SIGN-UP, to everyone
  (also people who never listed: "list your property and it gets the badge free"). Exclusive tone:
  "You've been selected for a free verification badge + one free listing". People who already got
  the old first-listing email keep their old flow. The free listing credit expires after 30 days.
  When they claim it, a confirmation email.
- New: "complete your profile → 1 extra free listing this month". Every 2 days to every user who
  hasn't completed their profile and hasn't claimed it, up to 10 times (both admin settings). On
  completion: +1 free listing for that month only, plus a confirmation email with a button to list.
  Never sent again after it was claimed. Automation in every country DB, switched ON.
- Follow-ups for BOTH offers: until claimed, every 2 days, up to 10 sends (settings).

## Free listing credits (no DDL)
`payments` rows: kind `listing_credit`, amount_usd 0, currency usd,
`status` `available` | `used`, `plan` = source (`gift_selected` | `profile_bonus`),
`highlight_until` = when the credit expires, `property_id` = the listing it was spent on.
One credit per (user, source), ever.
- `lib/listingCredits.js`: activeCredits, grantCredit, takeCredit (conditional
  `status=eq.available` PATCH → race-safe), releaseCredit, monthEndIso.
- `lib/listingQuota.js`: `monthFreeLeft` = monthly free left; `credits` = active credits of the
  account; `freeLeft = monthFreeLeft + credits`; `useCredit = monthFreeLeft === 0 && credits > 0`.
  A listing published with a credit has `raw_data.listing_credit = { id, source }`. It is NOT one of
  the month's free listings (countFreeThisMonth skips it, and it gets no `listing_free` ledger row).
- `app/api/publish` + `lib/heldListingFree.js` ("Publicar gratis") spend a credit when the month's
  free ones are used up.
- Billing / earnings / admin money views already filter `status in (succeeded, failed)` or skip
  non-payment kinds. The admin's packMath also skips `listing_credit`.

## first_listing_free_home — "selected" mode
Turned on by `milestones = [credit_days, every_hours, max_sends]` (e.g. `[30, 48, 10]`).
`milestones = null` means the old first-listing behaviour.
- `wait_days` = days after SIGN-UP (7).
- `gift_template_id` = the offer email (first send and follow-ups; `{{reminder_line}}` is empty on
  the first send). `template_id` = the confirmation email. `reminder_template_id` = the
  "home display ends soon" email, unchanged.
- Who: verified, open accounts, not internal/test, signed up between
  `now - wait_days - 14 days` and `now - wait_days`, with no run yet. Runs created by the old flow
  keep the old flow.
- The open offer is a run with status `skipped` + skip_reason `selected` (old offers use `offered`).
  `property_id` = the first live listing, if any. Follow-up n (2..max_sends) goes once
  `every_hours` have passed since the previous one. Dedupe keys: `gift:<run>` (first), then
  `gift:<run>:<n>`.
- The offer ends `(max_sends - 1) * every_hours + 14 days` after the run was created, then
  skip_reason `not_claimed`.
- Claim (`/api/gift/claim`, the same token purpose `gift_claim`; pid may be empty):
  - grants credit `gift_selected` for `credit_days`;
  - with a live listing (the one on the run, or the first live one now): home display (badge + home
    page) for the tier's days → status `gifted`;
  - with no listing: status `gifted`, property_id null, `free_until` = the credit's expiry. The
    hourly run puts the badge on the first listing that goes live before then; otherwise `done`.
  - Confirmation email `gift-ok:<run>` (template_id).
- Redirect: `/cuenta/publicaciones?gift=claimed&p=<id>` (with a listing) or `?gift=selected`
  (credit only).

## profile_bonus — new automation row
- `enabled`, `enabled_at`; `wait_days` = days after sign-up before the first email (default 1).
- `milestones = [every_hours, max_sends, credit_days]`, default `[48, 10, 0]`. credit_days 0 means
  the credit runs until the end of the current month (local time).
- `template_id` = first email; `reminder_template_id` = follow-ups; `gift_template_id` =
  confirmation.
- Complete = photo or logo + first and last name + title or company + confirmed WhatsApp
  (isPersonalized + whatsapp).
- Who: verified, open, not internal/test, not unsubscribed/bounced (refpromo-stop), profile not
  complete, any sign-up date.
- The open offer is a run (skipped/offered). Email n at `pbonus:<uid>:<n>`. Once the profile is
  complete: credit `profile_bonus`, run → gifted (free_until = credit expiry), confirmation
  `pbonus-ok:<uid>`. After `max_sends` with no claim → `not_claimed`.
- Someone who got any other Casa-Libre email in the last 20 h is skipped this hour, so two emails
  never land the same day.

## Template variables (both copies of emailTemplateRender.js)
`credit_days`, `credit_until`, `listing_line`, `reminder_line`, `publish_url` (exists), and
`settings_url` (exists).
