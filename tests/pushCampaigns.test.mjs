import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from './support/fakePostgrest.mjs';
import { sendTokenPushes } from '../lib/push.js';
import { cleanCampaign, pickAudience, sendCampaign, runScheduledCampaigns, audienceTokens } from '../lib/pushCampaigns.js';

const SELLER = '11111111-1111-4111-8111-111111111111';
const BUYER = '22222222-2222-4222-8222-222222222222';
const LISTED = '33333333-3333-4333-8333-333333333333';   // no type, but has a listing
const C1 = 'cccccccc-0000-4000-8000-000000000001';
const tok = (s) => `ExponentPushToken[${s.padEnd(16, 'x')}]`;

function setup() {
  const db = createStore({ unique: { push_log: ['dedupe_key'] }, defaults: { push_tokens: { enabled: true } } });
  db.seed('push_tokens', [
    { token: tok('guest1'), user_id: null }, { token: tok('guest2'), user_id: null },
    { token: tok('seller'), user_id: SELLER }, { token: tok('buyer'), user_id: BUYER }, { token: tok('listed'), user_id: LISTED },
    { token: tok('off'), user_id: null, enabled: false },
  ]);
  db.seed('users', [{ id: SELLER, user_type: 'seller' }, { id: BUYER, user_type: 'buyer' }, { id: LISTED, user_type: null }]);
  db.seed('properties', [{ id: 'p1', created_by: LISTED }]);
  const sent = [];
  const fetchImpl = async (url, init) => { const m = JSON.parse(init.body); sent.push(...m); return { ok: true, status: 200, json: async () => ({ data: m.map(() => ({ status: 'ok', id: 't' })) }) }; };
  return { db, sent, send: (msgs) => sendTokenPushes(db, msgs, { fetchImpl }) };
}

test('cleanCampaign: needs title, text, a known screen and audience', () => {
  assert.equal(cleanCampaign({}).ok, false);
  assert.equal(cleanCampaign({ title: 'Hola', body: 'x', url: 'https://evil.com', audience: 'all' }).ok, false);
  const r = cleanCampaign({ title: 'Nuevo boletín', body: 'Mirá lo nuevo', url: '/(tabs)', audience: 'buyers' });
  assert.deepEqual(r.row, { name: 'Nuevo boletín', title: 'Nuevo boletín', body: 'Mirá lo nuevo', url: '/(tabs)', audience: 'buyers', channel: 'news' });
  assert.equal(cleanCampaign({ title: 'a', body: 'b', url: `/property/${C1}`, audience: 'all' }).ok, true);
});

test('audiences: buyers = guests + non-sellers; sellers = seller type or listed', async () => {
  const { db } = setup();
  const { counts } = await audienceTokens(db, 'all');
  assert.deepEqual(counts, { all: 5, buyers: 3, sellers: 2, accounts: 3, guests: 2 });
  const { tokens } = await audienceTokens(db, 'sellers');
  assert.deepEqual(tokens.map((t) => t.token).sort(), [tok('listed'), tok('seller')].sort());
});

test('send now: every phone of the audience once, logged as campaign with its id; send again = new send', async () => {
  const { db, sent, send } = setup();
  db.seed('push_campaigns', [{ id: C1, title: 'Nuevo', body: 'Texto', url: '/(tabs)', audience: 'guests', channel: 'news', status: 'draft', send_count: 0, stats: {} }]);
  const c = db.tables.push_campaigns[0];
  const r = await sendCampaign(db, send, { ...c });
  assert.equal(r.sent, 2);
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0].data, { url: '/(tabs)', kind: 'campaign' });
  assert.equal(db.tables.push_log[0].data.ref, C1);
  assert.equal(db.tables.push_campaigns[0].status, 'sent');
  assert.equal(db.tables.push_campaigns[0].send_count, 1);
  const again = await sendCampaign(db, send, { ...db.tables.push_campaigns[0] });
  assert.equal(again.sent, 2);
  assert.equal(db.tables.push_campaigns[0].send_count, 2);
  assert.equal(db.tables.push_campaigns[0].stats.totalSent, 4);
});

test('test send: only the chosen account phones, campaign not marked sent', async () => {
  const { db, sent, send } = setup();
  db.seed('push_campaigns', [{ id: C1, title: 'Nuevo', body: 'Texto', url: '/(tabs)', audience: 'all', status: 'draft', send_count: 0 }]);
  const r = await sendCampaign(db, send, db.tables.push_campaigns[0], { test: { userIds: new Set([BUYER]) } });
  assert.equal(r.sent, 1);
  assert.equal(sent[0].to, tok('buyer'));
  assert.equal(db.tables.push_campaigns[0].status, 'draft');
});

test('scheduled: sent once when its time has come, never twice', async () => {
  const { db, sent, send } = setup();
  const now = new Date('2026-12-07T15:00:00Z');
  db.seed('push_campaigns', [
    { id: C1, title: 'Ya', body: 'x', url: '/(tabs)', audience: 'accounts', status: 'scheduled', send_at: '2026-12-07T14:00:00Z', send_count: 0 },
    { id: 'cccccccc-0000-4000-8000-000000000002', title: 'Luego', body: 'x', url: '/(tabs)', audience: 'all', status: 'scheduled', send_at: '2026-12-08T14:00:00Z', send_count: 0 },
  ]);
  const r = await runScheduledCampaigns(db, send, { now });
  assert.equal(r.due, 1); assert.equal(r.sent, 3);
  assert.equal(db.tables.push_campaigns[0].status, 'sent');
  assert.equal(db.tables.push_campaigns[1].status, 'scheduled');
  const r2 = await runScheduledCampaigns(db, send, { now });
  assert.equal(r2.due, 0); assert.equal(sent.length, 3);
});

test('a campaign counts toward the daily limit of buyer notifications', async () => {
  const { planBuyerPushes } = await import('../lib/buyerPushes.js');
  const now = new Date('2026-12-07T15:00:00Z');
  const out = planBuyerPushes({ phones: [{ token: tok('guest1'), interests: { ipCity: 'Asunción' } }], listings: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', city: 'Asunción', listing_type: 'rent', price_usd: 500, created_at: '2026-11-01T00:00:00Z', feature_image_url: 'x' }],
    history: [{ token: tok('guest1'), kind: 'campaign', status: 'ok', data: { ref: C1 }, created_at: '2026-12-07T13:00:00Z' }], now });
  assert.equal(out.length, 0);
});
