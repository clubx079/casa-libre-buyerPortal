import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from './support/fakePostgrest.mjs';
import { iosBadges, sendPush, sendTokenPushes, cleanInterests } from '../lib/push.js';

const U1 = '11111111-1111-4111-8111-111111111111';
const IOS = 'ExponentPushToken[iiiiiiiiiiiiiiiiiiii]';
const AND = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaa]';
const SCHEMA = { unique: { push_tokens: ['token'], push_log: ['dedupe_key'], notification_prefs: ['user_id'] }, defaults: { push_tokens: { enabled: true } } };

function fakeExpo() {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const msgs = JSON.parse(init.body);
    calls.push(msgs);
    return { ok: true, status: 200, json: async () => ({ data: msgs.map((_, i) => ({ id: `t${i}`, status: 'ok' })) }) };
  };
  return { calls, fetchImpl };
}

function store(lastSeen = new Date(Date.now() - 3600000).toISOString()) {
  const db = createStore(SCHEMA);
  db.tables.push_tokens = [
    { id: 'p1', token: IOS, user_id: U1, platform: 'ios', enabled: true, last_seen_at: lastSeen, interests: { inbox: true } },
    { id: 'p2', token: AND, user_id: U1, platform: 'android', enabled: true, last_seen_at: lastSeen, interests: { inbox: true } },
  ];
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  db.tables.push_log = [
    { id: 'a', token: IOS, status: 'ok', created_at: ago(10) },     // after the app was opened
    { id: 'b', token: IOS, status: 'ok', created_at: ago(20) },
    { id: 'c', token: IOS, status: 'error', created_at: ago(5) },   // not delivered
    { id: 'd', token: IOS, status: 'ok', created_at: ago(120) },    // before the app was opened
  ];
  return db;
}

test('iPhone badge = sends since the app was last opened + this one; Android none', async () => {
  const db = store();
  const b = await iosBadges(db, db.tables.push_tokens);
  assert.equal(b.get(IOS), 3);
  assert.equal(b.has(AND), false);
});

test('an iPhone whose app has no Notifications page yet (no interests.inbox) gets no badge', async () => {
  const db = store();
  db.tables.push_tokens[0].interests = { places: [] };
  assert.equal((await iosBadges(db, db.tables.push_tokens)).size, 0);
  const { calls, fetchImpl } = fakeExpo();
  await sendPush(db, { userIds: [U1], title: 'Hola', body: 'x' }, { fetchImpl });
  assert.equal(calls[0].some((m) => 'badge' in m), false);
});

test('cleanInterests keeps the inbox flag only when the app sends it', () => {
  assert.equal(cleanInterests({ places: [], inbox: true }).inbox, true);
  assert.equal('inbox' in cleanInterests({ places: [] }), false);
  assert.equal('inbox' in cleanInterests({ inbox: 'yes' }), false);
});

test('badge capped at 99, and off with PUSH_BADGE=off', async () => {
  const db = store(new Date(Date.now() - 86400000).toISOString());
  db.tables.push_log = Array.from({ length: 150 }, (_, i) => ({ id: `x${i}`, token: IOS, status: 'ok', created_at: new Date(Date.now() - (i + 1) * 60000).toISOString() }));
  assert.equal((await iosBadges(db, db.tables.push_tokens)).get(IOS), 99);
  process.env.PUSH_BADGE = 'off';
  try { assert.equal((await iosBadges(db, db.tables.push_tokens)).size, 0); } finally { delete process.env.PUSH_BADGE; }
});

test('sendPush and sendTokenPushes put the badge on the iPhone message only', async () => {
  let db = store();
  let { calls, fetchImpl } = fakeExpo();
  await sendPush(db, { userIds: [U1], title: 'Hola', body: 'x', kind: 'test' }, { fetchImpl });
  let byTo = Object.fromEntries(calls[0].map((m) => [m.to, m]));
  assert.equal(byTo[IOS].badge, 3);
  assert.equal('badge' in byTo[AND], false);

  db = store();
  ({ calls, fetchImpl } = fakeExpo());
  await sendTokenPushes(db, [{ token: IOS, title: 'a', body: 'b', channel: 'news', kind: 'k' }, { token: AND, title: 'a', body: 'b', channel: 'news', kind: 'k' }], { fetchImpl });
  byTo = Object.fromEntries(calls[0].map((m) => [m.to, m]));
  assert.equal(byTo[IOS].badge, 3);
  assert.equal('badge' in byTo[AND], false);
});

test('a failing badge lookup never stops the send', async () => {
  const db = store();
  const realSelect = db.select;
  db.select = async (table, query) => { if (table === 'push_log' && query.includes('created_at=gt')) throw new Error('down'); return realSelect(table, query); };
  const { calls, fetchImpl } = fakeExpo();
  const r = await sendPush(db, { userIds: [U1], title: 'Hola', body: 'x' }, { fetchImpl });
  assert.equal(r.sent, 2);
  assert.equal(calls[0].some((m) => 'badge' in m), false);
});
