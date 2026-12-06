// Free listing CREDITS — one extra free listing given as a gift, on top of the month's free ones
// (lib/paidListings.js). Owner 2026-12-05: the "selected" offer (badge + 1 free listing, 30 days —
// lib/automations/firstListing.js) and "complete your profile → +1 listing this month"
// (lib/automations/profileBonus.js).
// No table of its own (no DDL): a credit is a `payments` row
//   kind 'listing_credit' · amount_usd 0 · currency 'usd'
//   status 'available' (can be spent) | 'used' (spent on property_id)
//   plan = where it came from ('gift_selected' | 'profile_bonus')
//   highlight_until = when it expires
// One credit per (user, source), ever. Billing, earnings and the admin's money views only read
// status succeeded / failed, so these rows never show up as payments.
// A listing published with a credit keeps raw_data.listing_credit = { id, source } and is NOT one
// of the month's free listings (lib/paidListings.js countFreeThisMonth).
// DB injected ({ select, insert, update }) — tests/listingCredits.test.mjs.
import { monthStartIso } from './paidListings.js';

export const CREDIT_KIND = 'listing_credit';
export const CREDIT_SOURCES = ['gift_selected', 'profile_bonus'];
const DAY = 86400000;
const enc = encodeURIComponent;
const inList = (ids) => `in.(${ids.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',')})`;

// The first instant of NEXT month, local time — "this month only" credits run until then.
export function monthEndIso(countryCode = 'py', now = new Date()) {
  const start = Date.parse(monthStartIso(countryCode, now));
  return monthStartIso(countryCode, new Date(start + 32 * DAY));
}

// When a credit given now expires: `days` from now, or (days 0) the end of this month.
export const creditUntil = (days, countryCode = 'py', now = new Date()) =>
  Number(days) > 0 ? new Date(now.getTime() + Number(days) * DAY).toISOString() : monthEndIso(countryCode, now);

// Credits that can still be spent, soonest to expire first.
export async function activeCredits(select, userIds, now = new Date()) {
  const ids = (Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean);
  if (!ids.length) return [];
  return select('payments', `select=id,user_id,plan,highlight_until,created_at&kind=eq.${CREDIT_KIND}&status=eq.available&user_id=${inList(ids)}&highlight_until=gt.${enc(now.toISOString())}&order=highlight_until.asc&limit=20`).catch(() => []);
}

// Give one credit (once per user + source). → { credit, already }
export async function grantCredit(db, { userId, source, until, now = new Date() }) {
  if (!CREDIT_SOURCES.includes(source)) throw new Error(`unknown credit source ${source}`);
  const [had] = await db.select('payments', `select=id,status,highlight_until,plan&kind=eq.${CREDIT_KIND}&plan=eq.${source}&user_id=eq.${enc(userId)}&limit=1`);
  if (had) return { credit: had, already: true };
  const [credit] = await db.insert('payments', [{ user_id: userId, kind: CREDIT_KIND, plan: source, amount_usd: 0, currency: 'usd', status: 'available', highlight_until: until, created_at: now.toISOString() }]);
  return { credit, already: false };
}

// Spend one credit (the one that expires first). A conditional update, so two publishes at the
// same moment can never spend the same credit. → the credit row, or null (none left).
export async function takeCredit(db, { userId, propertyId = null, now = new Date() }) {
  for (const c of await activeCredits(db.select, [userId], now)) {
    const done = await db.update('payments', `id=eq.${enc(c.id)}&status=eq.available`, { status: 'used', ...(propertyId ? { property_id: propertyId } : {}) }, { returning: 'representation' });
    if (Array.isArray(done) && done.length) return done[0];
  }
  return null;
}

// The listing the credit went to (taken before the listing row existed).
export const attachCredit = (db, creditId, propertyId) =>
  db.update('payments', `id=eq.${enc(creditId)}`, { property_id: propertyId }, { returning: 'minimal' });

// Give a taken credit back (the listing could not be saved).
export const releaseCredit = (db, creditId) =>
  db.update('payments', `id=eq.${enc(creditId)}&status=eq.used`, { status: 'available', property_id: null }, { returning: 'minimal' });

// The record kept on a listing published with a credit.
export const creditRecord = (c) => ({ id: c.id, source: c.plan || null });
export const usedCredit = (p) => (p?.raw_data && typeof p.raw_data.listing_credit === 'object' ? p.raw_data.listing_credit : null);
