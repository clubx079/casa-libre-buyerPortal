import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, AUTOMATION_SCHEMA } from './support/fakePostgrest.mjs';
import { grantCredit, takeCredit, releaseCredit, activeCredits, monthEndIso, creditUntil, CREDIT_KIND } from '../lib/listingCredits.js';
import { withCredits } from '../lib/listingQuota.js';
import { countFreeThisMonth } from '../lib/paidListings.js';
import { publishHeldFree } from '../lib/heldListingFree.js';

const DAY = 86400000;
const NOW = new Date('2026-12-10T15:00:00Z');
const iso = (ms) => new Date(ms).toISOString();

test('grantCredit gives one credit per user and source, ever', async () => {
  const db = createStore(AUTOMATION_SCHEMA);
  const a = await grantCredit(db, { userId: 'u1', source: 'profile_bonus', until: iso(NOW.getTime() + 5 * DAY), now: NOW });
  const b = await grantCredit(db, { userId: 'u1', source: 'profile_bonus', until: iso(NOW.getTime() + 9 * DAY), now: NOW });
  const c = await grantCredit(db, { userId: 'u1', source: 'gift_selected', until: iso(NOW.getTime() + 30 * DAY), now: NOW });
  assert.equal(a.already, false);
  assert.equal(b.already, true);
  assert.equal(c.already, false);
  const rows = await db.select('payments', `kind=eq.${CREDIT_KIND}`);
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => r.status === 'available' && Number(r.amount_usd) === 0));
  await assert.rejects(() => grantCredit(db, { userId: 'u1', source: 'nope', until: iso(NOW.getTime()), now: NOW }));
});

test('activeCredits: only available, not expired, soonest first', async () => {
  const db = createStore(AUTOMATION_SCHEMA);
  db.seed('payments', [
    { id: 'c1', user_id: 'u1', kind: CREDIT_KIND, status: 'available', plan: 'gift_selected', highlight_until: iso(NOW.getTime() + 20 * DAY) },
    { id: 'c2', user_id: 'u1', kind: CREDIT_KIND, status: 'available', plan: 'profile_bonus', highlight_until: iso(NOW.getTime() + 2 * DAY) },
    { id: 'c3', user_id: 'u1', kind: CREDIT_KIND, status: 'used', plan: 'x', highlight_until: iso(NOW.getTime() + 2 * DAY) },
    { id: 'c4', user_id: 'u1', kind: CREDIT_KIND, status: 'available', plan: 'y', highlight_until: iso(NOW.getTime() - DAY) },
    { id: 'c5', user_id: 'u2', kind: CREDIT_KIND, status: 'available', plan: 'y', highlight_until: iso(NOW.getTime() + DAY) },
  ]);
  const list = await activeCredits(db.select, ['u1'], NOW);
  assert.deepEqual(list.map((c) => c.id), ['c2', 'c1']);
});

test('takeCredit spends the soonest one, never the same one twice; releaseCredit gives it back', async () => {
  const db = createStore(AUTOMATION_SCHEMA);
  db.seed('payments', [{ id: 'c1', user_id: 'u1', kind: CREDIT_KIND, status: 'available', plan: 'profile_bonus', highlight_until: iso(NOW.getTime() + 3 * DAY) }]);
  const [x, y] = await Promise.all([takeCredit(db, { userId: 'u1', propertyId: 'p1', now: NOW }), takeCredit(db, { userId: 'u1', propertyId: 'p2', now: NOW })]);
  assert.equal([x, y].filter(Boolean).length, 1);
  const [row] = await db.select('payments', 'id=eq.c1');
  assert.equal(row.status, 'used');
  await releaseCredit(db, 'c1');
  assert.equal((await db.select('payments', 'id=eq.c1'))[0].status, 'available');
  assert.equal(await takeCredit(db, { userId: 'u2', now: NOW }), null);
});

test('withCredits: credits come after the month’s free ones', () => {
  const base = { enabled: true, freeLeft: 1, paymentRequired: false };
  const c = [{ id: 'c1', highlight_until: '2027-01-01T03:00:00.000Z' }];
  assert.deepEqual(
    (({ freeLeft, monthFreeLeft, credits, useCredit, paymentRequired }) => ({ freeLeft, monthFreeLeft, credits, useCredit, paymentRequired }))(withCredits(base, c)),
    { freeLeft: 2, monthFreeLeft: 1, credits: 1, useCredit: false, paymentRequired: false });
  const used = withCredits({ ...base, freeLeft: 0, paymentRequired: true }, c);
  assert.equal(used.useCredit, true);
  assert.equal(used.paymentRequired, false);
  assert.equal(used.creditUntil, '2027-01-01T03:00:00.000Z');
  const none = withCredits({ ...base, freeLeft: 0, paymentRequired: true }, []);
  assert.equal(none.paymentRequired, true);
  assert.equal(none.useCredit, false);
});

test('a listing that spent a credit is not one of the month’s free listings', () => {
  const ms = '2026-12-01T03:00:00.000Z';
  const rows = [
    { created_at: '2026-12-02T10:00:00Z', status: 'published', raw_data: {} },
    { created_at: '2026-12-03T10:00:00Z', status: 'published', raw_data: { listing_credit: { id: 'c1', source: 'profile_bonus' } } },
  ];
  assert.equal(countFreeThisMonth(rows, ms), 1);
});

test('monthEndIso / creditUntil: 0 days = until the end of this month (Paraguay time)', () => {
  assert.equal(monthEndIso('py', NOW), '2027-01-01T03:00:00.000Z');
  assert.equal(creditUntil(0, 'py', NOW), '2027-01-01T03:00:00.000Z');
  assert.equal(creditUntil(30, 'py', NOW), iso(NOW.getTime() + 30 * DAY));
});

test('"Publicar gratis" on a held listing spends a credit when the month’s are used up', async () => {
  const db = createStore(AUTOMATION_SCHEMA);
  db.seed('properties', [{ id: 'p1', created_by: 'u1', created_at: iso(NOW.getTime() - DAY), status: 'payment_pending', raw_data: {} }]);
  db.seed('payments', [{ id: 'c1', user_id: 'u1', kind: CREDIT_KIND, status: 'available', plan: 'profile_bonus', highlight_until: iso(NOW.getTime() + 3 * DAY) }]);
  const quota = withCredits({ enabled: true, freeLeft: 0, paymentRequired: true, days: 60, monthStart: '2026-12-01T03:00:00.000Z' }, [{ id: 'c1', highlight_until: iso(NOW.getTime() + 3 * DAY) }]);
  const r = await publishHeldFree({ db, userId: 'u1', propertyId: 'p1', quota, now: NOW });
  assert.equal(r.ok, true);
  const [p] = await db.select('properties', 'id=eq.p1');
  assert.equal(p.status, 'scanning');
  assert.equal(p.raw_data.listing_credit.id, 'c1');
  const pay = await db.select('payments', '');
  assert.equal(pay.filter((x) => x.kind === 'listing_free').length, 0);
  assert.equal(pay.find((x) => x.id === 'c1').status, 'used');
  assert.equal(pay.find((x) => x.id === 'c1').property_id, 'p1');
});
