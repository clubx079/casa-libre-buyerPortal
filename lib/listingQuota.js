// Is the next listing free or paid? (lib/paidListings.js has the rules.)
// Free listings used this month = the larger of
//   • this person's listings created this month that weren't paid for, and
//   • the free-listing ledger (payments rows kind 'listing_free', one per free publish —
//     so deleting a free listing doesn't give the free slot back),
// where "this person" = the account + any account that looks like the same person
// (lib/samePerson.js), incl. the same contact phone / verified WhatsApp. DB injected
// (select) — tests/listingQuota.test.mjs.
import { paidConfig, decide, monthStartIso, countFreeThisMonth, priceCents, PAID_LISTINGS_ID } from './paidListings.js';
import { linkedAccounts, listingPhone } from './samePerson.js';
import { toE164 } from './whatsappPhone.js';
import { activeCredits } from './listingCredits.js';

const LOOKBACK_DAYS = 180;
const isUuid = (v) => /^[0-9a-f-]{36}$/i.test(String(v || ''));
const inList = (ids) => `in.(${ids.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',')})`;

export async function loadPaidConfig(select) {
  try {
    const [row] = await select('automations', `select=*&id=eq.${PAID_LISTINGS_ID}&limit=1`);
    return paidConfig(row || null);
  } catch { return paidConfig(null); }
}

// Gift credits (lib/listingCredits.js) come on top: freeLeft = the month's free ones left +
// this account's credits; useCredit = the month's are used up, so the next free one spends a credit.
// → { cfg, enabled, paymentRequired, freePerMonth, freeUsed, freeLeft, monthFreeLeft, credits,
//     creditUntil, useCredit, linked, priceCents, … }
export async function listingQuota({ select, selectWithCount }, { uid, signals = {}, phone = null, phonePrefix = '', countryCode = 'py', now = new Date(), cfg: given } = {}) {
  const cfg = given || await loadPaidConfig(select);
  const base = { cfg, enabled: cfg.enabled, freePerMonth: cfg.freePerMonth, priceCents: priceCents(cfg), listCents: cfg.listCents, discountPct: cfg.discountPct, days: cfg.days, extendCents: cfg.extendCents, extendDays: cfg.extendDays };
  if (!cfg.enabled || !isUuid(uid)) return { ...base, paymentRequired: false, freeUsed: 0, freeLeft: null, linked: [] };

  const monthStart = monthStartIso(countryCode, now);
  const since = new Date(now.getTime() - LOOKBACK_DAYS * 86400000).toISOString();
  const recent = await select('properties', `select=id,created_by,created_at,status,raw_data,contact_phone&origin=eq.user&status=neq.deleted&created_at=gte.${encodeURIComponent(since)}&order=created_at.desc&limit=5000`).catch(() => []);
  // This person's numbers: the listing being published, their verified WhatsApp and the
  // contact phones on their own listings — plus other accounts verified on any of them.
  const [me] = await select('users', `select=id,phone,phone_verified_at&id=eq.${encodeURIComponent(uid)}&limit=1`).catch(() => []);
  const phones = [...new Set([
    toE164(phone, phonePrefix),
    me?.phone_verified_at ? toE164(me.phone, phonePrefix) : null,
    ...recent.filter((p) => String(p.created_by) === String(uid)).map((p) => listingPhone(p, phonePrefix)),
  ].filter(Boolean))];
  const verified = phones.length
    ? (await select('users', `select=id,phone&phone_verified_at=not.is.null&phone=in.(${phones.map((x) => `"${x}"`).join(',')})&limit=50`).catch(() => []))
      .map((u) => ({ id: u.id, phone: toE164(u.phone, phonePrefix) }))
    : [];
  const linked = linkedAccounts(uid, signals, recent, cfg.samePersonMin, { phones, prefix: phonePrefix, verified });
  const people = [String(uid), ...linked.map((l) => l.userId)];
  const mine = recent.filter((p) => people.includes(String(p.created_by)));
  const fromListings = countFreeThisMonth(mine, monthStart);
  let fromLedger = 0;
  try {
    const { count } = await selectWithCount('payments', `select=id&kind=eq.listing_free&user_id=${inList(people)}&created_at=gte.${encodeURIComponent(monthStart)}&limit=1`);
    fromLedger = Number(count) || 0;
  } catch { fromLedger = 0; }
  const d = decide(cfg, Math.max(fromListings, fromLedger));
  const credits = await activeCredits(select, [uid], now);
  return withCredits({ ...base, ...d, monthStart, linked }, credits);
}

// Adds the gift credits to a quota decision (pure — tests/listingCredits.test.mjs).
export function withCredits(q, credits = []) {
  const n = Array.isArray(credits) ? credits.length : 0;
  const monthFreeLeft = Number(q.freeLeft) || 0;
  const freeLeft = monthFreeLeft + n;
  return { ...q, monthFreeLeft, credits: n, creditUntil: n ? credits[0].highlight_until : null, freeLeft, paymentRequired: freeLeft === 0, useCredit: monthFreeLeft === 0 && n > 0 };
}
