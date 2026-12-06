// "First listing → free home display" automation. Pure and dependency-injected so it
// can be unit-tested against an in-memory PostgREST (tests/firstListing.test.mjs); the
// cron route (app/api/cron/automations) wires in the real DB, Resend and Stripe helpers.
//
// Each tick:
//   1. convert — gifted/reminded runs whose listing got a paid promotion after the gift
//   2. finish  — gifted/reminded runs past free_until
//   3. remind  — gifted runs within remind_days_before of the end → ending-soon email
//   4. retry   — gifted runs whose gift email never went out (a failed send)
//   5. gift    — users whose FIRST user listing (created after the switch-on) is
//                wait_days old → grant free home display + gift email.
//                Tiers (migration 009): the first `first_tier_count` sellers ever to list
//                get `free_days`; everyone after that gets `later_free_days`. A seller's
//                place in line counts every seller whose first listing came before theirs.
//      With `claimUrl` (the cron passes it): the gift is only OFFERED — the email's
//      "Verificar mi publicación" button (/api/gift/claim) grants it when clicked
//      (claimGift below). An open offer is a run with status 'skipped' +
//      skip_reason 'offered' (no migration: 'skipped' already means "never pick this
//      user again"); unclaimed after OFFER_DAYS → skip_reason 'not_claimed'.
//
// "SELECTED" MODE (owner 2026-12-05 — docs/superpowers/specs/2026-12-05-selected-offer-and-profile-bonus.md):
// switched on by milestones = [credit_days, every_hours, max_sends] (null = the first-listing flow
// above). Instead of step 5, `wait_days` after SIGN-UP every verified account (listed or not) gets
// "you've been selected: free Verified badge + one free listing" — an open offer = run status
// 'skipped' + skip_reason 'selected' — with follow-ups every `every_hours` up to `max_sends` emails
// until claimed. Claiming (claimGift → claimSelected) gives a free-listing credit for credit_days
// (lib/listingCredits.js) + the badge/home display on their live listing, or — no listing yet — on
// the first one that goes live before the credit expires (run gifted, property_id null, picked up
// in 1–4 below). template_id = the confirmation email (sent by /api/gift/claim). Runs made by the
// first-listing flow keep that flow.
// Every email is claimed in email_log by a unique dedupe key BEFORE it is sent, so a
// crash, retry or overlapping tick can never send it twice.
import { sendOnce as sendTemplated } from './sendOnce.js';
import { grantCredit } from '../listingCredits.js';
import { isInternalAccount, readMarkedTestEmails } from '../internalAccounts.js';
import { isDeletedEmail } from '../accountDeletion.js';

export const AUTOMATION_ID = 'first_listing_free_home';
const DAY = 86400000;
const ACTIVE = ['gifted', 'reminded'];
export const OFFER_DAYS = 14;          // the claim link + offer stay valid this long

const q = (s) => encodeURIComponent(s);
const inList = (ids) => `in.(${ids.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',')})`;
const firstName = (full) => (full || '').trim().split(/\s+/)[0] || '';
const titleOf = (p) => [p.property_type, p.neighborhood || p.city].filter(Boolean).join(' · ') || 'Tu propiedad';
const isDup = (e) => e?.status === 409 || e?.code === '23505';
const USER_COLS = 'id,email,full_name,phone,verified,active,blocked,suspended,created_at';

export const SELECTED = 'selected';     // skip_reason of an open selected offer
export const LATE_GRACE_DAYS = 14;     // selected mode: sign-ups up to this long past wait_days still get it

const int = (v, min, max, dflt) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : dflt; };
// Selected mode settings, or null (the first-listing flow).
export function selectedConfig(automation) {
  const m = Array.isArray(automation?.milestones) ? automation.milestones : null;
  if (!m || !m.length || !(Number(m[0]) > 0)) return null;
  return { creditDays: int(m[0], 1, 365, 30), everyHours: int(m[1], 1, 720, 48), maxSends: int(m[2], 1, 30, 10), confirmTemplateId: automation.template_id || null };
}
// How long a selected offer stays open: the last follow-up + the usual OFFER_DAYS.
export const offerDaysFor = (sel) => (sel ? Math.ceil(((sel.maxSends - 1) * sel.everyHours) / 24) + OFFER_DAYS : OFFER_DAYS);
const closedAccount = (u) => !u || u.active === false || !!u.blocked || !!u.suspended || isDeletedEmail(u.email);
const LIVE = 'status=eq.published&admin_status=eq.active';
// The account's first live listing (or null).
async function firstLive(db, userId) {
  const [p] = await db.select('properties', `select=id,created_by,created_at,property_type,neighborhood,city,promotion_plan,promotion_expires_at&created_by=eq.${q(userId)}&origin=eq.user&${LIVE}&order=created_at.asc&limit=1`).catch(() => []);
  return p || null;
}
// What the email says about their listing (Spanish — every country's emails are).
export function listingLine({ property, days, claimed = false, freeUntil = '' }) {
  if (property && claimed) return `Tu publicación **${titleOf(property)}** ya tiene la insignia Verificada y está destacada en la portada${freeUntil ? ` hasta el ${freeUntil}` : ''}.`;
  if (property) return `Se aplica a tu publicación **${titleOf(property)}** en cuanto actives el regalo: ${days} días destacada en la portada.`;
  return claimed
    ? `Tu próxima publicación recibe la insignia Verificada y ${days} días destacada en la portada, automáticamente.`
    : `Todavía no publicaste: publicá tu propiedad y la insignia Verificada se le aplica automáticamente, con ${days} días destacada en la portada.`;
}
export const reminderLine = (n) => (n > 1 ? '**Recordatorio:** tu regalo sigue reservado, pero no por mucho tiempo.' : '');

// Proof line (Roland's formula): live listings, rounded down — empty under 100 (a small number
// proves nothing). Counted once per run.
export const proofLine = (n) => {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  if (v < 100) return '';
  const r = v >= 1000 ? Math.floor(v / 100) * 100 : Math.floor(v / 10) * 10;
  return `Ya hay más de ${String(r).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} propiedades activas en Casa-Libre.`;
};
export async function liveListingCount(db) {
  try {
    if (db.selectWithCount) return Number((await db.selectWithCount('properties', 'select=id&admin_status=eq.active&status=eq.published&limit=1')).count) || 0;
    return (await db.select('properties', 'select=id&admin_status=eq.active&status=eq.published&limit=100000')).length;
  } catch { return 0; }
}

// The tier list: free_tiers (migration 010) = [{ sellers, days }, …] in order; before
// that, the single first_tier_count/free_days pair (009); before that, no tiers at all.
export function tiersOf(automation) {
  const list = Array.isArray(automation.free_tiers) ? automation.free_tiers : null;
  const clean = (list || []).map((t) => ({ sellers: Number(t?.sellers), days: Number(t?.days) }))
    .filter((t) => Number.isInteger(t.sellers) && t.sellers > 0 && Number.isInteger(t.days) && t.days > 0);
  if (clean.length) return clean;
  if (automation.first_tier_count != null) return [{ sellers: Number(automation.first_tier_count), days: Number(automation.free_days) }];
  return [];
}

// Free days for a seller at `place` (1 = first seller ever): walk the tiers
// (#1–30 → 30 days, next 20 → 20, …); past the last tier → later_free_days.
// Without any tier settings everyone gets free_days, as before.
export function freeDaysFor(automation, place) {
  const tiers = tiersOf(automation);
  const later = automation.later_free_days;
  if (!tiers.length || later == null) return automation.free_days;
  let upTo = 0;
  for (const t of tiers) { upTo += t.sellers; if (place <= upTo) return t.days; }
  return later;
}
// Free days a seller's first listing earns: their place in line = sellers whose first
// listing came before it, + 1 (used when offering, re-sending the offer and claiming).
async function daysForListing(db, automation, userId, createdAt) {
  const earlier = await db.select('properties', `select=created_by&origin=eq.user&created_at=lt.${q(createdAt)}&limit=100000`);
  const place = new Set(earlier.map((p) => String(p.created_by)).filter((id) => id && id !== String(userId))).size + 1;
  return freeDaysFor(automation, place);
}
// Days a run was granted (for the emails' {{free_days}}).
const runDays = (run, fallback) => (run.gifted_at && run.free_until ? Math.round((Date.parse(run.free_until) - Date.parse(run.gifted_at)) / DAY) : fallback);

export async function runFirstListing(deps) {
  const { db, automation, templates = [], now = new Date(), deliver, grant, frame = {}, siteUrl = '',
    extendUrl, claimUrl, formatDate = (s) => s, price = 'US$20', emailOverride = '', limit = 200 } = deps;
  const out = { gifted: 0, offered: 0, expired: 0, reminded: 0, converted: 0, done: 0, skipped: 0, failed: 0, retried: 0 };
  if (!automation || !automation.enabled || !automation.enabled_at) return { ...out, skippedReason: 'disabled' };

  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const tplById = new Map(templates.map((t) => [String(t.id), t]));
  const giftTpl = tplById.get(String(automation.gift_template_id));
  const remindTpl = tplById.get(String(automation.reminder_template_id));
  const setRun = (id, patch) => db.update('automation_runs', `id=eq.${q(id)}`, { ...patch, updated_at: nowIso }, { returning: 'minimal' });

  // Send one templated email exactly once (see ./sendOnce.js).
  async function sendOnce({ key, run, tpl, user, property, extra = {} }) {
    const vars = {
      name: firstName(user?.full_name),
      property_title: property ? titleOf(property) : '',
      property_url: property ? `${siteUrl}/propiedad/${property.id}` : '',
      publish_url: `${siteUrl}/publicar`,
      free_until: run.free_until ? formatDate(run.free_until) : '',
      days_left: run.free_until ? String(Math.max(1, Math.ceil((Date.parse(run.free_until) - nowMs) / DAY))) : '',
      free_days: String(runDays(run, automation.free_days)),
      extend_url: extendUrl ? extendUrl(run, property) : '',
      claim_url: claimUrl ? claimUrl(run, property) : '',
      price,
      ...extra,
    };
    const r = await sendTemplated({
      db, automationId: AUTOMATION_ID, runId: run.id, dedupeKey: key, tpl, vars, frame, deliver,
      to: user?.email ? (emailOverride || user.email) : '',
      onError: (msg) => setRun(run.id, { last_error: msg }),
    });
    if (r === 'failed') out.failed++;
    if (r === 'sent' && run.last_error) await setRun(run.id, { last_error: null });
    return r;
  }

  const loadUsers = async (ids) => {
    if (!ids.length) return new Map();
    const rows = await db.select('users', `select=id,email,full_name&id=${inList(ids)}`);
    return new Map(rows.map((u) => [String(u.id), u]));
  };
  const loadUsers2 = async (ids) => {
    const m = new Map();
    const uniq = [...new Set(ids)];
    for (let i = 0; i < uniq.length; i += 100) for (const u of await db.select('users', `select=${USER_COLS}&id=${inList(uniq.slice(i, i + 100))}`)) m.set(String(u.id), u);
    return m;
  };
  const loadProps = async (ids) => {
    if (!ids.length) return new Map();
    const rows = await db.select('properties', `select=id,created_by,created_at,property_type,neighborhood,city,promotion_plan,promotion_expires_at&id=${inList(ids)}`);
    return new Map(rows.map((p) => [String(p.id), p]));
  };

  // ── 1–4: runs already in the flow ─────────────────────────────────────────────
  const active = await db.select('automation_runs', `automation_id=eq.${AUTOMATION_ID}&status=${inList(ACTIVE)}&order=gifted_at.asc&limit=1000`);
  if (active.length) {
    const users = await loadUsers([...new Set(active.map((r) => r.user_id))]);
    const props = await loadProps([...new Set(active.map((r) => r.property_id).filter(Boolean))]);
    const pays = await db.select('payments', `select=property_id,created_at&status=eq.succeeded&property_id=${inList(active.map((r) => r.property_id).filter(Boolean))}`);
    const sentGift = new Set((await db.select('email_log', `select=dedupe_key&dedupe_key=${inList(active.map((r) => `gift:${r.id}`))}`)).map((l) => l.dedupe_key));

    for (const run of active) {
      const paidAfter = pays.some((p) => String(p.property_id) === String(run.property_id) && Date.parse(p.created_at) > Date.parse(run.gifted_at));
      if (paidAfter) { await setRun(run.id, { status: 'converted', converted_at: nowIso }); out.converted++; continue; }
      if (Date.parse(run.free_until) <= nowMs) { await setRun(run.id, { status: 'done' }); out.done++; continue; }
      const user = users.get(String(run.user_id));
      // Selected offer claimed before they had a listing: the badge goes on the first one that goes live.
      if (!run.property_id) {
        const first = await firstLive(db, run.user_id);
        if (!first) continue;
        const days = await daysForListing(db, automation, run.user_id, first.created_at);
        const planned = new Date(nowMs + days * DAY).toISOString();
        try {
          const until = await grant(first.id, days, now);
          await setRun(run.id, { property_id: first.id, first_listed_at: first.created_at, gifted_at: nowIso, free_until: until || planned, last_error: null });
          out.badged = (out.badged || 0) + 1;
        } catch (e) { await setRun(run.id, { last_error: String(e?.message || e).slice(0, 300) }); }
        continue;
      }
      const property = props.get(String(run.property_id));
      if (!property) continue;
      if (run.status === 'gifted' && !sentGift.has(`gift:${run.id}`)) {
        if ((await sendOnce({ key: `gift:${run.id}`, run, tpl: giftTpl, user, property })) === 'sent') out.retried++;
      }
      const remindFrom = Date.parse(run.free_until) - automation.remind_days_before * DAY;
      if (run.status === 'gifted' && nowMs >= remindFrom) {
        const r = await sendOnce({ key: `remind:${run.id}`, run, tpl: remindTpl, user, property });
        if (r === 'sent' || r === 'duplicate') { await setRun(run.id, { status: 'reminded', reminded_at: nowIso }); if (r === 'sent') out.reminded++; }
      }
    }
  }

  // ── open offers (claim mode): resend a failed offer email; expire old offers ──
  const offers = await db.select('automation_runs', `automation_id=eq.${AUTOMATION_ID}&status=eq.skipped&skip_reason=eq.offered&order=created_at.asc&limit=1000`);
  if (offers.length) {
    const users = await loadUsers([...new Set(offers.map((r) => r.user_id))]);
    const props = await loadProps([...new Set(offers.map((r) => r.property_id).filter(Boolean))]);
    const sentGift = new Set((await db.select('email_log', `select=dedupe_key&dedupe_key=${inList(offers.map((r) => `gift:${r.id}`))}`)).map((l) => l.dedupe_key));
    for (const run of offers) {
      if (nowMs - Date.parse(run.created_at) > OFFER_DAYS * DAY) { await setRun(run.id, { skip_reason: 'not_claimed' }); out.expired++; continue; }
      const property = props.get(String(run.property_id));
      if (property && claimUrl && !sentGift.has(`gift:${run.id}`)) {
        const days = await daysForListing(db, automation, run.user_id, run.first_listed_at || property.created_at);
        if ((await sendOnce({ key: `gift:${run.id}`, run, tpl: giftTpl, user: users.get(String(run.user_id)), property, extra: { free_days: String(days) } })) === 'sent') out.retried++;
      }
    }
  }

  // ── selected mode: follow-ups for open offers, then new sign-ups ───────────────
  const sel = selectedConfig(automation);
  let proof;
  const proofOnce = async () => (proof ??= proofLine(await liveListingCount(db)));
  const selOffers = await db.select('automation_runs', `automation_id=eq.${AUTOMATION_ID}&status=eq.skipped&skip_reason=eq.${SELECTED}&order=created_at.asc&limit=2000`);
  if (selOffers.length) {
    const cfg = sel || { creditDays: 30, everyHours: 48, maxSends: 10 };   // switched back to the old flow: finish these
    const users = await loadUsers2(selOffers.map((r) => String(r.user_id)));
    const logs = new Map();
    for (let i = 0; i < selOffers.length; i += 100) {
      const part = selOffers.slice(i, i + 100);
      for (const l of await db.select('email_log', `select=run_id,dedupe_key,created_at&automation_id=eq.${AUTOMATION_ID}&run_id=${inList(part.map((r) => r.id))}`)) {
        if (!/^gift:[^:]+(:\d+)?$/.test(String(l.dedupe_key || ''))) continue;
        const k = String(l.run_id); const cur = logs.get(k) || { n: 0, last: 0 };
        logs.set(k, { n: cur.n + 1, last: Math.max(cur.last, Date.parse(l.created_at) || 0) });
      }
    }
    for (const run of selOffers) {
      if (nowMs - Date.parse(run.created_at) > offerDaysFor(cfg) * DAY) { await setRun(run.id, { skip_reason: 'not_claimed' }); out.expired++; continue; }
      const user = users.get(String(run.user_id));
      if (closedAccount(user)) { await setRun(run.id, { skip_reason: 'closed' }); out.skipped++; continue; }
      const { n, last } = logs.get(String(run.id)) || { n: 0, last: 0 };
      if (n >= cfg.maxSends || (n > 0 && nowMs - last < cfg.everyHours * 3600000)) continue;
      // they may have listed since the last email
      let property = run.property_id ? (await loadProps([run.property_id])).get(String(run.property_id)) : null;
      if (!property) {
        property = await firstLive(db, run.user_id);
        if (property) { await setRun(run.id, { property_id: property.id, first_listed_at: property.created_at }); run.property_id = property.id; }
      }
      const days = await daysForListing(db, automation, run.user_id, property?.created_at || nowIso);
      const key = n === 0 ? `gift:${run.id}` : `gift:${run.id}:${n + 1}`;
      const r = await sendOnce({ key, run, tpl: giftTpl, user, property,
        extra: { free_days: String(days), credit_days: String(cfg.creditDays), listing_line: listingLine({ property, days }), reminder_line: reminderLine(n + 1), proof_line: await proofOnce() } });
      if (r === 'sent') out[n === 0 ? 'offered' : 'followups'] = (out[n === 0 ? 'offered' : 'followups'] || 0) + 1;
    }
  }
  if (sel) {
    // Verified accounts that signed up wait_days ago (up to LATE_GRACE_DAYS more), no run yet.
    const newest = new Date(nowMs - automation.wait_days * DAY).toISOString();
    const oldest = new Date(nowMs - (automation.wait_days + LATE_GRACE_DAYS) * DAY).toISOString();
    const fresh = await db.select('users', `select=${USER_COLS}&verified=eq.true&created_at=lte.${q(newest)}&created_at=gte.${q(oldest)}&order=created_at.asc&limit=2000`);
    if (!fresh.length) return out;
    const known = new Set();
    for (let i = 0; i < fresh.length; i += 100) {
      for (const r of await db.select('automation_runs', `select=user_id&automation_id=eq.${AUTOMATION_ID}&user_id=${inList(fresh.slice(i, i + 100).map((u) => u.id))}`)) known.add(String(r.user_id));
    }
    const marked = await readMarkedTestEmails(db).catch(() => null);
    let made = 0;
    for (const user of fresh) {
      if (made >= limit) break;
      if (known.has(String(user.id)) || closedAccount(user) || isInternalAccount(user, marked)) continue;
      const property = await firstLive(db, user.id);
      let run;
      try {
        [run] = await db.insert('automation_runs', [{ automation_id: AUTOMATION_ID, user_id: user.id, property_id: property?.id || null, first_listed_at: property?.created_at || null, status: 'skipped', skip_reason: SELECTED }]);
      } catch (e) { if (isDup(e)) continue; throw e; }
      made++;
      const days = await daysForListing(db, automation, user.id, property?.created_at || nowIso);
      const r = await sendOnce({ key: `gift:${run.id}`, run, tpl: giftTpl, user, property,
        extra: { free_days: String(days), credit_days: String(sel.creditDays), listing_line: listingLine({ property, days }), reminder_line: '', proof_line: await proofOnce() } });
      if (r === 'sent') out.offered++;
    }
    return out;
  }

  // ── 5: new first listings ─────────────────────────────────────────────────────
  const cutoff = new Date(nowMs - automation.wait_days * DAY).toISOString();
  const candidates = await db.select('properties',
    `select=id,created_by,created_at&origin=eq.user&created_at=gte.${q(automation.enabled_at)}&created_at=lte.${q(cutoff)}&order=created_at.asc&limit=2000`);
  const userIds = [...new Set(candidates.map((p) => p.created_by).filter(Boolean).map(String))];
  if (!userIds.length) return out;
  const known = new Set((await db.select('automation_runs', `select=user_id&automation_id=eq.${AUTOMATION_ID}&user_id=${inList(userIds)}`)).map((r) => String(r.user_id)));
  const todo = userIds.filter((u) => !known.has(u)).slice(0, limit);
  const users = await loadUsers(todo);

  for (const uid of todo) {
    const [first] = await db.select('properties',
      `select=id,created_by,created_at,admin_status,status,is_complete,feature_image_url,property_type,neighborhood,city,promotion_plan,promotion_expires_at&created_by=eq.${q(uid)}&origin=eq.user&order=created_at.asc&limit=1`);
    if (!first) continue;
    // Photos still being checked, or rejected and waiting for the seller to fix them: decide
    // later (a skip is final), once the listing is live or definitely not.
    if (first.status === 'scanning' || first.status === 'rejected') continue;
    const base = { automation_id: AUTOMATION_ID, user_id: uid, property_id: first.id, first_listed_at: first.created_at };
    let reason = null;
    if (Date.parse(first.created_at) < Date.parse(automation.enabled_at)) reason = 'not_first';
    else if (first.admin_status !== 'active' || first.is_complete === false) reason = 'inactive';
    else if (!first.feature_image_url) reason = 'no_photo';
    else if (first.promotion_plan && first.promotion_expires_at && Date.parse(first.promotion_expires_at) > nowMs) reason = 'already_promoted';
    if (reason) {
      try { await db.insert('automation_runs', [{ ...base, status: 'skipped', skip_reason: reason }], { returning: 'minimal' }); out.skipped++; }
      catch (e) { if (!isDup(e)) throw e; }
      continue;
    }

    const days = await daysForListing(db, automation, uid, first.created_at);

    // Claim mode: only offer it — the email's button grants it (claimGift).
    if (claimUrl) {
      let run;
      try {
        [run] = await db.insert('automation_runs', [{ ...base, status: 'skipped', skip_reason: 'offered' }]);
      } catch (e) { if (isDup(e)) continue; throw e; }
      out.offered++;
      await sendOnce({ key: `gift:${run.id}`, run, tpl: giftTpl, user: users.get(uid), property: first, extra: { free_days: String(days) } });
      continue;
    }

    // Claim the user first (unique automation_id+user_id), then grant, then email.
    const freeUntil = new Date(nowMs + days * DAY).toISOString();
    let run;
    try {
      [run] = await db.insert('automation_runs', [{ ...base, status: 'gifted', gifted_at: nowIso, free_until: freeUntil }]);
    } catch (e) { if (isDup(e)) continue; throw e; }
    try {
      const until = await grant(first.id, days, now);
      if (until && until !== freeUntil) { await setRun(run.id, { free_until: until }); run.free_until = until; }
    } catch (e) {
      await setRun(run.id, { status: 'skipped', skip_reason: 'grant_failed', last_error: String(e?.message || e).slice(0, 300) });
      out.skipped++;
      continue;
    }
    out.gifted++;
    await sendOnce({ key: `gift:${run.id}`, run, tpl: giftTpl, user: users.get(uid), property: first });
  }
  return out;
}

// The seller clicked "Verificar mi publicación" in the offer email (/api/gift/claim):
// turn the open offer into the gift — free home display for the days their place in
// line earns — exactly once. → { ok, until, already? } | { ok: false, reason }
//   reason: 'invalid' (no such offer for this user + listing) · 'expired' · 'inactive'
//   (the listing is no longer live) · 'grant_failed'
export async function claimGift({ db, userId, propertyId, grant, now = new Date() }) {
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const [run] = await db.select('automation_runs', `automation_id=eq.${AUTOMATION_ID}&user_id=eq.${q(userId)}&limit=1`);
  if (run && run.skip_reason === SELECTED) return claimSelected({ db, run, grant, now });
  // A selected offer's link carries no listing (pid 'null'): already claimed → fine.
  if (run && run.status !== 'skipped' && (!propertyId || propertyId === 'null')) return { ok: true, already: true, selected: true, runId: run.id, propertyId: run.property_id || null, until: run.free_until };
  if (!run || String(run.property_id) !== String(propertyId)) return { ok: false, reason: 'invalid' };
  if (run.status !== 'skipped') return { ok: true, already: true, until: run.free_until };
  if (run.skip_reason !== 'offered' || nowMs - Date.parse(run.created_at) > OFFER_DAYS * DAY) return { ok: false, reason: 'expired' };

  const [automation] = await db.select('automations', `id=eq.${AUTOMATION_ID}&limit=1`);
  const [p] = await db.select('properties', `select=id,created_at,admin_status,is_complete&id=eq.${q(propertyId)}&limit=1`);
  if (!automation || !p) return { ok: false, reason: 'invalid' };
  if (p.admin_status !== 'active' || p.is_complete === false) return { ok: false, reason: 'inactive' };

  const days = await daysForListing(db, automation, userId, p.created_at);

  // Take the offer (only while it is still open, so a double click grants once).
  const taken = await db.update('automation_runs', `id=eq.${q(run.id)}&status=eq.skipped&skip_reason=eq.offered`,
    { status: 'gifted', skip_reason: null, gifted_at: nowIso, free_until: new Date(nowMs + days * DAY).toISOString(), updated_at: nowIso },
    { returning: 'representation' });
  if (!Array.isArray(taken) || !taken.length) {
    const [again] = await db.select('automation_runs', `id=eq.${q(run.id)}&limit=1`);
    return again?.status === 'skipped' ? { ok: false, reason: 'expired' } : { ok: true, already: true, until: again?.free_until };
  }
  try {
    const until = await grant(propertyId, days, now);
    if (until) await db.update('automation_runs', `id=eq.${q(run.id)}`, { free_until: until, updated_at: nowIso }, { returning: 'minimal' });
    return { ok: true, until: until || taken[0].free_until, days };
  } catch (e) {
    await db.update('automation_runs', `id=eq.${q(run.id)}`, { status: 'skipped', skip_reason: 'offered', gifted_at: null, free_until: null, last_error: String(e?.message || e).slice(0, 300), updated_at: nowIso }, { returning: 'minimal' });
    return { ok: false, reason: 'grant_failed' };
  }
}

// A SELECTED offer claimed (see the header): the free-listing credit for credit_days + the badge
// (home display) on their live listing — or, with no listing yet, on the first one that goes live
// before the credit expires (the hourly run does that). Exactly once, however often it is clicked.
// → { ok, selected: true, runId, propertyId|null, until, days, creditUntil, already? } | { ok: false, reason }
export async function claimSelected({ db, run, grant, now = new Date() }) {
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  if (run.status !== 'skipped') return { ok: true, already: true, selected: true, runId: run.id, propertyId: run.property_id || null, until: run.free_until };
  const [automation] = await db.select('automations', `id=eq.${AUTOMATION_ID}&limit=1`);
  if (!automation) return { ok: false, reason: 'invalid' };
  const sel = selectedConfig(automation) || { creditDays: 30, everyHours: 48, maxSends: 10 };
  if (nowMs - Date.parse(run.created_at) > offerDaysFor(sel) * DAY) return { ok: false, reason: 'expired' };

  // the listing on the run if it is still live, else their first live listing now
  let property = null;
  if (run.property_id) {
    const [p] = await db.select('properties', `select=id,created_at,status,admin_status,is_complete&id=eq.${q(run.property_id)}&limit=1`);
    if (p && p.status === 'published' && p.admin_status === 'active' && p.is_complete !== false) property = p;
  }
  if (!property) property = await firstLive(db, run.user_id);
  const creditUntil = new Date(nowMs + sel.creditDays * DAY).toISOString();
  const days = await daysForListing(db, automation, run.user_id, property?.created_at || nowIso);

  // Take the offer (only while it is still open, so a double click grants once).
  const taken = await db.update('automation_runs', `id=eq.${q(run.id)}&status=eq.skipped&skip_reason=eq.${SELECTED}`, {
    status: 'gifted', skip_reason: null, gifted_at: nowIso, updated_at: nowIso,
    property_id: property?.id || null, first_listed_at: property?.created_at || run.first_listed_at || null,
    free_until: property ? new Date(nowMs + days * DAY).toISOString() : creditUntil,
  }, { returning: 'representation' });
  if (!Array.isArray(taken) || !taken.length) {
    const [again] = await db.select('automation_runs', `id=eq.${q(run.id)}&limit=1`);
    return again?.status === 'skipped' ? { ok: false, reason: 'expired' } : { ok: true, already: true, selected: true, runId: run.id, propertyId: again?.property_id || null, until: again?.free_until };
  }
  const { credit } = await grantCredit(db, { userId: run.user_id, source: 'gift_selected', until: creditUntil, now });
  let until = taken[0].free_until;
  if (property) {
    try {
      const u = await grant(property.id, days, now);
      if (u) { until = u; await db.update('automation_runs', `id=eq.${q(run.id)}`, { free_until: u, updated_at: nowIso }, { returning: 'minimal' }); }
    } catch (e) {
      // the badge didn't go on: hand it to the hourly run (it puts it on their first live listing)
      until = creditUntil;
      await db.update('automation_runs', `id=eq.${q(run.id)}`, { property_id: null, free_until: creditUntil, last_error: String(e?.message || e).slice(0, 300), updated_at: nowIso }, { returning: 'minimal' });
      return { ok: true, selected: true, runId: run.id, propertyId: null, until, days, creditUntil: credit?.highlight_until || creditUntil };
    }
  }
  return { ok: true, selected: true, runId: run.id, propertyId: property?.id || null, until, days, creditUntil: credit?.highlight_until || creditUntil };
}

// The confirmation email after a selected offer was claimed (template_id) — once per run.
export async function sendSelectedConfirmation({ db, result, userId, templates = null, deliver, frame = {}, siteUrl = '', formatDate = (s) => s, emailOverride = '' }) {
  if (!result?.ok || !result.selected || result.already) return 'skipped';
  const [automation] = await db.select('automations', `id=eq.${AUTOMATION_ID}&limit=1`);
  const sel = selectedConfig(automation);
  const tplId = sel?.confirmTemplateId || automation?.template_id;
  if (!tplId) return 'no_template';
  const [tpl] = templates ? templates.filter((t) => String(t.id) === String(tplId)) : await db.select('email_templates', `select=*&id=eq.${q(tplId)}&limit=1`);
  const [user] = await db.select('users', `select=id,email,full_name&id=eq.${q(userId)}&limit=1`);
  let property = null;
  if (result.propertyId) [property] = await db.select('properties', `select=id,created_at,property_type,neighborhood,city&id=eq.${q(result.propertyId)}&limit=1`);
  const freeUntil = property && result.until ? formatDate(result.until) : '';
  return sendTemplated({
    db, automationId: AUTOMATION_ID, runId: result.runId, dedupeKey: `gift-ok:${result.runId}`, tpl, frame, deliver,
    to: user?.email ? (emailOverride || user.email) : '',
    vars: {
      name: firstName(user?.full_name),
      property_title: property ? titleOf(property) : '',
      property_url: property ? `${siteUrl}/propiedad/${property.id}` : '',
      publish_url: `${siteUrl}/publicar`,
      my_listings_url: `${siteUrl}/cuenta/publicaciones`,
      free_days: String(result.days || ''),
      free_until: freeUntil,
      credit_days: String(sel?.creditDays || ''),
      credit_until: result.creditUntil ? formatDate(result.creditUntil) : '',
      listing_line: listingLine({ property, days: result.days, claimed: true, freeUntil }),
      reminder_line: '',
    },
  });
}
