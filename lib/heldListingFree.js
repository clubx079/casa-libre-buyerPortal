// A listing WAITING FOR PAYMENT can use a free listing of the CURRENT month.
// The free-or-paid decision is made when the listing is saved (app/api/publish). A listing held
// in one month (the free ones of that month were used up) used to stay held forever, even
// after a new month brought new free listings (Daniel, 2026-12-01: saved on Nov 14, asked on
// Dec 1 to use one of December's free ones). Now, while this month still has a free listing
// left (lib/listingQuota.js), "Publicar gratis" on that listing in My listings publishes it
// for free: it counts as one of this month's free listings (the 'listing_free' ledger row),
// goes through the photo check like any new listing and stays live `days` from today.
// DB injected ({ select, update, insert }) — tests/heldListingFree.test.mjs.
import { paidInfo } from './paidListings.js';
import { takeCredit, releaseCredit, creditRecord } from './listingCredits.js';

const enc = encodeURIComponent;
const DAY = 86400000;
const COLS = 'id,created_by,created_at,status,raw_data';

// Can THIS listing use a free one right now? (quota = listingQuota(...) for its owner)
export const canPublishHeldFree = (p, quota) =>
  !!p && p.status === 'payment_pending' && !!quota?.enabled && Number(quota.freeLeft) > 0;

// → { ok: true, already? } | { ok: false, reason: 'invalid' | 'unavailable' | 'no_free' }   (already = clicked twice)
export async function publishHeldFree({ db, userId, propertyId, quota, now = new Date(), startScan = () => {} }) {
  const [p] = await db.select('properties', `select=${COLS}&id=eq.${enc(propertyId)}&limit=1`);
  if (!p || String(p.created_by) !== String(userId)) return { ok: false, reason: 'invalid' };
  if (p.status !== 'payment_pending') return paidInfo(p)?.from_free_month ? { ok: true, already: true } : { ok: false, reason: 'unavailable' };
  if (!canPublishHeldFree(p, quota)) return { ok: false, reason: 'no_free' };
  // The month's free ones are used up but there is a gift credit (lib/listingCredits.js) → spend it.
  let credit = null;
  if (quota.useCredit) {
    credit = await takeCredit(db, { userId: p.created_by, propertyId: p.id, now }).catch(() => null);
    if (!credit) return { ok: false, reason: 'no_free' };
  }
  const at = now.toISOString();
  const days = Number(quota.days) > 0 ? Number(quota.days) : 60;
  const info = paidInfo(p) || {};
  const raw = {
    ...(p.raw_data || {}),
    ...(credit ? { listing_credit: creditRecord(credit) } : {}),
    // a window from today (the listing was saved earlier), marked free so it counts as one of the month's free ones
    paid_listing: { ...info, state: 'active', from_free: true, from_free_month: quota.monthStart || at, until: new Date(now.getTime() + days * DAY).toISOString(), reminded_for: null },
    moderation: { ...(p.raw_data?.moderation || {}), state: 'scanning', started_at: at },
  };
  const done = await db.update('properties', `id=eq.${enc(p.id)}&status=eq.payment_pending`, { status: 'scanning', raw_data: raw }, { returning: 'representation' });
  if (!Array.isArray(done) || !done.length) {   // a parallel click won
    if (credit) await releaseCredit(db, credit.id).catch(() => {});
    return { ok: true, already: true };
  }
  // one of this month's free listings (lib/listingQuota.js reads this ledger) — or the credit row
  if (!credit) try { await db.insert('payments', { user_id: p.created_by, property_id: p.id, kind: 'listing_free', amount_usd: 0, currency: 'usd', status: 'free' }, { returning: 'minimal' }); } catch {}
  await startScan(p.id);
  return { ok: true };
}
