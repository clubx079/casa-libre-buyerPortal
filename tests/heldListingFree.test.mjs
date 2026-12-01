import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publishHeldFree, canPublishHeldFree } from '../lib/heldListingFree.js';

const NOW = new Date('2026-12-01T12:00:00Z');
const held = (o = {}) => ({ id: 'p1', created_by: 'u1', created_at: '2026-11-14T23:23:00Z', status: 'payment_pending', raw_data: { paid_listing: { state: 'pending', days: 60, price_cents: 580 }, moderation: { state: 'awaiting_payment' } }, ...o });
function fakeDb(row) {
  const calls = { update: [], insert: [] };
  return {
    calls,
    select: async () => (row ? [row] : []),
    update: async (t, f, patch) => { calls.update.push({ t, f, patch }); if (row && row.status === 'payment_pending') { Object.assign(row, patch); return [row]; } return []; },
    insert: async (t, r) => { calls.insert.push({ t, r }); },
  };
}
const quota = (freeLeft) => ({ enabled: true, freeLeft, days: 60, monthStart: '2026-12-01T03:00:00.000Z' });

test('a November-held listing uses a December free listing: scanning, ledger row, 60 days from today', async () => {
  const db = fakeDb(held()); let scanned = null;
  const r = await publishHeldFree({ db, userId: 'u1', propertyId: 'p1', quota: quota(2), now: NOW, startScan: (id) => { scanned = id; } });
  assert.deepEqual(r, { ok: true });
  const patch = db.calls.update[0].patch;
  assert.equal(patch.status, 'scanning');
  assert.equal(patch.raw_data.paid_listing.from_free, true);
  assert.equal(patch.raw_data.paid_listing.until, '2027-01-30T12:00:00.000Z');
  assert.equal(patch.raw_data.moderation.state, 'scanning');
  assert.equal(db.calls.insert[0].r.kind, 'listing_free');
  assert.equal(scanned, 'p1');
});

test('no free listing left this month → stays held, nothing written', async () => {
  const db = fakeDb(held());
  const r = await publishHeldFree({ db, userId: 'u1', propertyId: 'p1', quota: quota(0), now: NOW });
  assert.deepEqual(r, { ok: false, reason: 'no_free' });
  assert.equal(db.calls.update.length + db.calls.insert.length, 0);
});

test("someone else's listing / not waiting for payment / clicked twice", async () => {
  assert.equal((await publishHeldFree({ db: fakeDb(held()), userId: 'other', propertyId: 'p1', quota: quota(2) })).reason, 'invalid');
  assert.equal((await publishHeldFree({ db: fakeDb(held({ status: 'published', raw_data: {} })), userId: 'u1', propertyId: 'p1', quota: quota(2) })).reason, 'unavailable');
  const db = fakeDb(held());
  await publishHeldFree({ db, userId: 'u1', propertyId: 'p1', quota: quota(2), now: NOW });
  assert.deepEqual(await publishHeldFree({ db, userId: 'u1', propertyId: 'p1', quota: quota(1), now: NOW }), { ok: true, already: true });
  assert.equal(db.calls.insert.length, 1);
});

test('canPublishHeldFree needs the paywall on and a free listing left', () => {
  assert.equal(canPublishHeldFree(held(), quota(1)), true);
  assert.equal(canPublishHeldFree(held(), { ...quota(1), enabled: false }), false);
  assert.equal(canPublishHeldFree(held({ status: 'scanning' }), quota(1)), false);
});
