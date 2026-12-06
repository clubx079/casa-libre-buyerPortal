// "Complete your profile → +1 free listing" (owner 2026-12-05; spec
// docs/superpowers/specs/2026-12-05-selected-offer-and-profile-bonus.md).
// Every verified account whose profile isn't COMPLETE gets "you've been selected for 1 extra free
// listing this month: complete your profile", again every `every_hours` until they do it, up to
// `max_sends` emails. The moment the profile is complete: one free-listing credit
// (lib/listingCredits.js, source 'profile_bonus') + a confirmation email with a button to list.
// Once claimed, never again.
//
// Config = the automations row 'profile_bonus' (created by the seed script / admin Automations):
//   enabled / enabled_at · wait_days = days after sign-up before the first email (default 1)
//   milestones = [every_hours (48), max_sends (10), credit_days (0 = until the end of this month)]
//   template_id = first email · reminder_template_id = follow-ups (falls back to the first) ·
//   gift_template_id = the confirmation.
// Complete = photo or logo + first and last name + job title or company (isPersonalized) +
//   confirmed WhatsApp — "photo, phone, all details".
// State: automation_runs (automation_id 'profile_bonus', one per user):
//   skipped/offered = emails going out · gifted = claimed (free_until = the credit's expiry) ·
//   skipped/not_claimed = max_sends reached, no claim · skipped/closed = account closed.
// Emails: pbonus:<uid>:<n> (n = 1..max_sends), pbonus-ok:<uid> (confirmation); run_id = the run.
// Someone who got any other Casa-Libre email in the last SPACING_HOURS waits for the next run, so
// two emails never land together (not with AUTOMATION_EMAIL_OVERRIDE, where all go to one inbox).
// Skipped: team / test accounts, closed accounts, people who unsubscribed or bounced
// (refpromo-stop:<uid>:ev). Night: sendOnce defers (frame.quiet).
// Pure + dependency-injected (tests/profileBonus.test.mjs).
import { sendOnce } from './sendOnce.js';
import { isDeletedEmail } from '../accountDeletion.js';
import { userCompletion, isPersonalized } from '../profileCompletion.js';
import { grantCredit, creditUntil } from '../listingCredits.js';
import { isInternalAccount, readMarkedTestEmails } from '../internalAccounts.js';
import { proofLine, liveListingCount } from './firstListing.js';

export const PROFILE_BONUS_ID = 'profile_bonus';
export const DEFAULTS = Object.freeze({ waitDays: 1, everyHours: 48, maxSends: 10, creditDays: 0 });
export const SPACING_HOURS = 20;
const H = 3600e3;
const enc = encodeURIComponent;
const inList = (ids) => `in.(${ids.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',')})`;
const chunks = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
const norm = (e) => String(e || '').trim().toLowerCase();
const isDup = (e) => e?.status === 409 || e?.code === '23505';
const SEND_KEY = /^pbonus:[^:]+:(\d+)$/;
const STOP_KEY = /^refpromo-stop:([^:]+):ev$/;

export const USER_COLS = 'id,email,full_name,phone,verified,active,blocked,suspended,created_at,first_name,last_name,job_title,company_name,company_website,phone_verified_at,profile_photo_url,profile_photo_status';

const int = (v, min, max, dflt) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : dflt; };
export function profileBonusConfig(row) {
  const m = Array.isArray(row?.milestones) ? row.milestones : [];
  const first = row?.template_id || null;
  return {
    enabled: row?.enabled === true && !!row?.enabled_at,
    waitDays: int(row?.wait_days, 0, 60, DEFAULTS.waitDays),
    everyHours: int(m[0], 1, 720, DEFAULTS.everyHours),
    maxSends: int(m[1], 1, 30, DEFAULTS.maxSends),
    creditDays: int(m[2], 0, 365, DEFAULTS.creditDays),
    templateId: first,
    reminderTemplateId: row?.reminder_template_id || first,
    confirmTemplateId: row?.gift_template_id || null,
  };
}

// "photo, phone, all details"
export const isBonusComplete = (u) => {
  const c = userCompletion(u);
  return isPersonalized(c) && !!c.done.whatsapp;
};
const ITEM_ES = { photo: 'tu foto (o el logo de tu empresa)', name: 'tu nombre y apellido', role: 'tu cargo o tu empresa', whatsapp: 'tu WhatsApp confirmado' };
// What is still missing, in Spanish ("tu foto …, tu WhatsApp confirmado").
export function bonusMissing(u) {
  const d = userCompletion(u).done;
  const miss = [];
  if (!d.photo) miss.push(ITEM_ES.photo);
  if (!(d.first_name && d.last_name)) miss.push(ITEM_ES.name);
  if (!(d.job_title || d.company_name)) miss.push(ITEM_ES.role);
  if (!d.whatsapp) miss.push(ITEM_ES.whatsapp);
  return miss.length > 1 ? `${miss.slice(0, -1).join(', ')} y ${miss[miss.length - 1]}` : (miss[0] || '');
}
const closed = (u) => !u || u.active === false || !!u.blocked || !!u.suspended || !u.email || isDeletedEmail(u.email);
const firstName = (u) => (String(u?.first_name || '').trim() || String(u?.full_name || '').trim()).split(/\s+/)[0] || '';
const settingsLink = (siteUrl, n) => `${String(siteUrl || '').replace(/\/$/, '')}/cuenta/ajustes?${new URLSearchParams({
  utm_source: 'email', utm_medium: 'automation', utm_campaign: PROFILE_BONUS_ID, utm_content: `email${n}`,
})}`;

// What to do for one person now (pure). run = their run or null; sent = { n, last (ms) }.
//   → 'claim' | 'send' | 'expire' | 'wait' | 'skip'
export function nextAction({ user, run, sent = { n: 0, last: 0 }, cfg, nowMs }) {
  if (run && run.status !== 'skipped') return 'skip';                  // claimed already
  if (run && run.skip_reason !== 'offered') return 'skip';            // not_claimed / closed
  if (isBonusComplete(user)) return run ? 'claim' : 'skip';            // complete without the offer: nothing to give
  if (sent.n >= cfg.maxSends) return nowMs - sent.last >= cfg.everyHours * H ? 'expire' : 'wait';
  if (sent.n > 0 && nowMs - sent.last < cfg.everyHours * H) return 'wait';
  return 'send';
}

export async function runProfileBonus(deps) {
  const { db, automation, templates = [], now = new Date(), deliver, frame = {}, siteUrl = '', countryCode = 'py',
    emailOverride = '', limit = 200, onlyUserIds = null, formatDate = (s) => String(s).slice(0, 10) } = deps;
  const out = { checked: 0, sent: 0, followups: 0, claimed: 0, confirmed: 0, expired: 0, spaced: 0, skipped: 0, failed: 0 };
  const cfg = profileBonusConfig(automation);
  if (!cfg.enabled) return { ...out, skippedReason: 'disabled' };
  const tpl = (id) => { const t = templates.find((x) => String(x.id) === String(id)); return t && t.is_active !== false ? t : null; };
  if (!tpl(cfg.templateId)) return { ...out, skippedReason: 'no_template' };
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const setRun = (id, patch) => db.update('automation_runs', `id=eq.${enc(id)}`, { ...patch, updated_at: nowIso }, { returning: 'minimal' });

  // Everyone verified who signed up at least wait_days ago (all sign-up dates).
  const only = Array.isArray(onlyUserIds) && onlyUserIds.length ? `&id=${inList(onlyUserIds)}` : '';
  const newest = new Date(nowMs - cfg.waitDays * 86400000).toISOString();
  const users = await db.select('users', `select=${USER_COLS}&verified=eq.true&created_at=lte.${enc(newest)}${only}&order=created_at.asc&limit=20000`);
  out.checked = users.length;
  if (!users.length) return out;
  const ids = users.map((u) => String(u.id));

  const runs = new Map();
  const sent = new Map();
  const stopped = new Set();
  for (const part of chunks(ids, 100)) {
    const mine = await db.select('automation_runs', `select=*&automation_id=eq.${PROFILE_BONUS_ID}&user_id=${inList(part)}`);
    for (const r of mine) runs.set(String(r.user_id), r);
    const logs = mine.length ? await db.select('email_log', `select=dedupe_key,created_at&automation_id=eq.${PROFILE_BONUS_ID}&run_id=${inList(mine.map((r) => r.id))}&limit=5000`).catch(() => []) : [];
    for (const l of logs) {
      const k = String(l.dedupe_key); const m = SEND_KEY.exec(k);
      if (!m) continue;
      const uid = k.split(':')[1]; const cur = sent.get(uid) || { n: 0, last: 0 };
      sent.set(uid, { n: Math.max(cur.n, Number(m[1])), last: Math.max(cur.last, Date.parse(l.created_at) || 0) });
    }
    for (const l of await db.select('email_log', `select=dedupe_key&dedupe_key=${inList(part.map((id) => `refpromo-stop:${id}:ev`))}`).catch(() => [])) {
      const m = STOP_KEY.exec(String(l.dedupe_key || '')); if (m) stopped.add(m[1]);
    }
  }
  const marked = await readMarkedTestEmails(db).catch(() => null);

  // Who got another Casa-Libre email lately (spacing) — real addresses only.
  const recent = new Set();
  if (!emailOverride) {
    const since = new Date(nowMs - SPACING_HOURS * H).toISOString();
    for (const l of await db.select('email_log', `select=to_email,automation_id&created_at=gte.${enc(since)}&status=in.(sent,sending,delivered,read)&limit=20000`).catch(() => [])) {
      if (l.automation_id !== PROFILE_BONUS_ID) recent.add(norm(l.to_email));
    }
  }

  let proof;
  const send = async (user, run, n) => {
    proof ??= proofLine(await liveListingCount(db));
    const t = n === 1 ? tpl(cfg.templateId) : (tpl(cfg.reminderTemplateId) || tpl(cfg.templateId));
    const c = userCompletion(user);
    return sendOnce({
      db, automationId: PROFILE_BONUS_ID, runId: run.id, dedupeKey: `pbonus:${user.id}:${n}`, tpl: t, frame, deliver,
      to: emailOverride || norm(user.email),
      vars: {
        name: firstName(user), settings_url: settingsLink(siteUrl, n), publish_url: `${siteUrl}/publicar`,
        progress_pct: String(c.pct), progress_line: `Te falta: ${bonusMissing(user)}.`, missing: bonusMissing(user),
        reminder_line: n > 1 ? '**Recordatorio:** tu publicación gratis extra sigue reservada para vos.' : '',
        proof_line: proof,
        credit_days: String(cfg.creditDays || ''),
      },
    });
  };

  let work = 0;
  for (const user of users) {
    if (work >= limit) break;
    const id = String(user.id);
    let run = runs.get(id) || null;
    if (closed(user)) { if (run && run.status === 'skipped' && run.skip_reason === 'offered') await setRun(run.id, { skip_reason: 'closed' }); continue; }
    if (isInternalAccount(user, marked)) continue;
    const act = nextAction({ user, run, sent: sent.get(id) || { n: 0, last: 0 }, cfg, nowMs });
    if (act === 'skip' || act === 'wait') continue;
    if (act === 'expire') { await setRun(run.id, { skip_reason: 'not_claimed' }); out.expired++; continue; }
    if (act === 'claim') {
      work++;
      const taken = await db.update('automation_runs', `id=eq.${enc(run.id)}&status=eq.skipped&skip_reason=eq.offered`,
        { status: 'gifted', skip_reason: null, gifted_at: nowIso, free_until: creditUntil(cfg.creditDays, countryCode, now), updated_at: nowIso }, { returning: 'representation' });
      if (!Array.isArray(taken) || !taken.length) continue;
      const { credit } = await grantCredit(db, { userId: user.id, source: 'profile_bonus', until: taken[0].free_until, now });
      out.claimed++;
      const r = await sendConfirmation({ db, user, run: taken[0], credit, tpl: tpl(cfg.confirmTemplateId), frame, deliver, siteUrl, formatDate, emailOverride });
      if (r === 'sent') out.confirmed++; else if (r === 'failed') out.failed++;
      continue;
    }
    // send
    if (stopped.has(id)) continue;
    if (recent.has(norm(user.email))) { out.spaced++; continue; }
    if (!run) {
      try { [run] = await db.insert('automation_runs', [{ automation_id: PROFILE_BONUS_ID, user_id: user.id, status: 'skipped', skip_reason: 'offered' }]); }
      catch (e) { if (isDup(e)) continue; throw e; }
    }
    work++;
    const n = (sent.get(id)?.n || 0) + 1;
    const r = await send(user, run, n);
    if (r === 'sent') { if (n === 1) out.sent++; else out.followups++; }
    else if (r === 'failed') out.failed++;
    else out.skipped++;
  }

  // Confirmations that didn't go out (a failed send / the night): claimed in the last 3 days.
  if (tpl(cfg.confirmTemplateId)) {
    const since = new Date(nowMs - 3 * 86400000).toISOString();
    const claimed = await db.select('automation_runs', `select=*&automation_id=eq.${PROFILE_BONUS_ID}&status=eq.gifted&gifted_at=gte.${enc(since)}&limit=500`).catch(() => []);
    if (claimed.length) {
      const done = new Set((await db.select('email_log', `select=dedupe_key&dedupe_key=${inList(claimed.map((r) => `pbonus-ok:${r.user_id}`))}`).catch(() => [])).map((l) => l.dedupe_key));
      const byId = new Map(users.map((u) => [String(u.id), u]));
      for (const run of claimed) {
        if (done.has(`pbonus-ok:${run.user_id}`)) continue;
        const user = byId.get(String(run.user_id));
        if (!user) continue;
        const r = await sendConfirmation({ db, user, run, credit: { highlight_until: run.free_until }, tpl: tpl(cfg.confirmTemplateId), frame, deliver, siteUrl, formatDate, emailOverride });
        if (r === 'sent') out.confirmed++;
      }
    }
  }
  return out;
}

function sendConfirmation({ db, user, run, credit, tpl, frame, deliver, siteUrl, formatDate, emailOverride }) {
  if (!tpl) return 'no_template';
  const until = credit?.highlight_until || run.free_until;
  // the last day it can be used (the credit runs until the first instant after it)
  const lastDay = until ? formatDate(new Date(Date.parse(until) - 1).toISOString()) : '';
  return sendOnce({
    db, automationId: PROFILE_BONUS_ID, runId: run.id, dedupeKey: `pbonus-ok:${user.id}`, tpl, frame, deliver,
    to: emailOverride || norm(user.email),
    vars: { name: firstName(user), publish_url: `${siteUrl}/publicar`, my_listings_url: `${siteUrl}/cuenta/publicaciones`, credit_until: lastDay },
  });
}
