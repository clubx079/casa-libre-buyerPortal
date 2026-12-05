import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from './support/fakePostgrest.mjs';
import { registerToken, unregisterToken, sendPush, getPrefs, setPrefs, isExpoToken, cleanData, cleanInterests, EXPO_PUSH_URL } from '../lib/push.js';

const SCHEMA = { unique: { push_tokens: ['token'], push_log: ['dedupe_key'], notification_prefs: ['user_id'] }, defaults: { push_tokens: { enabled: true } } };
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const T1 = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaa]';
const T2 = 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbb]';
const T3 = 'ExponentPushToken[cccccccccccccccccccc]';

// Fake Expo push API: records requests, answers one ticket per message.
function fakeExpo(ticketFor = () => ({ status: 'ok', id: 'tkt' })) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const msgs = JSON.parse(init.body);
    calls.push({ url, init, msgs });
    return { ok: true, status: 200, json: async () => ({ data: msgs.map((m, i) => ({ id: `tkt-${i}`, ...ticketFor(m) })) }) };
  };
  return { calls, fetchImpl };
}

test('token format check', () => {
  assert.equal(isExpoToken(T1), true);
  assert.equal(isExpoToken('ExpoPushToken[xxxxxxxxxxxxxxxx]'), true);
  assert.equal(isExpoToken('not-a-token'), false);
  assert.equal(isExpoToken('ExponentPushToken[short]'), false);
});

test('register creates a row, re-register moves the phone to the new user and re-enables it', async () => {
  const db = createStore(SCHEMA);
  assert.deepEqual(await registerToken(db, U1, { token: T1, platform: 'android', appVersion: '1.3.0' }), { ok: true });
  assert.equal(db.tables.push_tokens.length, 1);
  await unregisterToken(db, T1);
  assert.equal(db.tables.push_tokens[0].enabled, false);
  await registerToken(db, U2, { token: T1, platform: 'android' });
  assert.equal(db.tables.push_tokens.length, 1);
  assert.equal(db.tables.push_tokens[0].user_id, U2);
  assert.equal(db.tables.push_tokens[0].enabled, true);
});

test('register rejects bad input', async () => {
  const db = createStore(SCHEMA);
  assert.equal((await registerToken(db, U1, { token: 'x', platform: 'ios' })).error, 'invalid_token');
  assert.equal((await registerToken(db, U1, { token: T1, platform: 'web' })).error, 'invalid_platform');
});

test('sendPush sends to every enabled device of the users, with channel + safe data', async () => {
  const db = createStore(SCHEMA);
  await registerToken(db, U1, { token: T1, platform: 'android' });
  await registerToken(db, U1, { token: T2, platform: 'ios' });
  await registerToken(db, U2, { token: T3, platform: 'android' });
  await unregisterToken(db, T3);
  const { calls, fetchImpl } = fakeExpo();
  const r = await sendPush(db, { userIds: [U1, U2], title: 'Hola', body: 'Prueba', channel: 'listings', kind: 'test', data: { url: '/property/abc', evil: 'x' } }, { fetchImpl, accessToken: 'tok' });
  assert.equal(r.sent, 2);
  assert.equal(r.failed, 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, EXPO_PUSH_URL);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok');
  assert.deepEqual(calls[0].msgs.map((m) => m.to).sort(), [T1, T2].sort());
  assert.equal(calls[0].msgs[0].channelId, 'listings');
  assert.deepEqual(calls[0].msgs[0].data, { url: '/property/abc', kind: 'test' });
  assert.equal(db.tables.push_log.length, 2);
});

test('users who switched the channel off are skipped', async () => {
  const db = createStore(SCHEMA);
  await registerToken(db, U1, { token: T1, platform: 'android' });
  await setPrefs(db, U1, { news: false });
  assert.deepEqual(await getPrefs(db, U1), { listings: true, saved: true, news: false });
  const { calls, fetchImpl } = fakeExpo();
  const r = await sendPush(db, { userIds: [U1], title: 'a', body: 'b', channel: 'news' }, { fetchImpl });
  assert.equal(r.skipped, 1);
  assert.equal(calls.length, 0);
  const r2 = await sendPush(db, { userIds: [U1], title: 'a', body: 'b', channel: 'listings' }, { fetchImpl });
  assert.equal(r2.sent, 1);
});

test('DeviceNotRegistered disables the token', async () => {
  const db = createStore(SCHEMA);
  await registerToken(db, U1, { token: T1, platform: 'android' });
  const { fetchImpl } = fakeExpo(() => ({ status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } }));
  const r = await sendPush(db, { userIds: [U1], title: 'a', body: 'b' }, { fetchImpl });
  assert.equal(r.failed, 1);
  assert.equal(r.disabledTokens, 1);
  assert.equal(db.tables.push_tokens[0].enabled, false);
  assert.equal(db.tables.push_log[0].status, 'error');
});

test('dedupeKey sends at most once', async () => {
  const db = createStore(SCHEMA);
  await registerToken(db, U1, { token: T1, platform: 'android' });
  const { calls, fetchImpl } = fakeExpo();
  await sendPush(db, { userIds: [U1], title: 'a', body: 'b', dedupeKey: 'views:listing-1:50' }, { fetchImpl });
  const again = await sendPush(db, { userIds: [U1], title: 'a', body: 'b', dedupeKey: 'views:listing-1:50' }, { fetchImpl });
  assert.equal(again.duplicate, true);
  assert.equal(calls.length, 1);
});

test('network failure is logged, never thrown', async () => {
  const db = createStore(SCHEMA);
  await registerToken(db, U1, { token: T1, platform: 'android' });
  const r = await sendPush(db, { userIds: [U1], title: 'a', body: 'b' }, { fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(r.failed, 1);
  assert.match(db.tables.push_log[0].error, /network:offline/);
});

test('no devices / missing text / bad channel', async () => {
  const db = createStore(SCHEMA);
  const { fetchImpl } = fakeExpo();
  assert.equal((await sendPush(db, { userIds: [U1], title: 'a', body: 'b' }, { fetchImpl })).noDevices, true);
  assert.equal((await sendPush(db, { userIds: [U1], title: '', body: 'b' }, { fetchImpl })).error, 'title_and_body_required');
  assert.equal((await sendPush(db, { userIds: [U1], title: 'a', body: 'b', channel: 'spam' }, { fetchImpl })).error, 'invalid_channel');
});

test('cleanData only forwards in-app paths', () => {
  assert.deepEqual(cleanData({ url: '/property/abc-123' }), { url: '/property/abc-123' });
  assert.deepEqual(cleanData({ url: '/(tabs)/saved' }), { url: '/(tabs)/saved' });
  assert.deepEqual(cleanData({ url: 'https://evil.com' }), {});
  assert.deepEqual(cleanData({ url: '/x?y=<script>' }), {});
});

// Guest phones (migration 034): the app registers even when nobody is signed in.
test('guest: a phone with nobody signed in is kept without an account, with what it looks at', async () => {
  const db = createStore(SCHEMA);
  const r = await registerToken(db, null, { token: T1, platform: 'ios', installId: 'inst-1', interests: { places: [{ city: 'Luque', barrio: '' }, { city: '', barrio: '' }], saved: ['33333333-3333-4333-8333-333333333333', 'nope'], lang: 'es' } });
  assert.deepEqual(r, { ok: true, guest: true });
  const row = db.tables.push_tokens[0];
  assert.equal(row.user_id, null);
  assert.equal(row.enabled, true);
  assert.equal(row.install_id, 'inst-1');
  assert.deepEqual(row.interests, { places: [{ city: 'Luque', barrio: '' }], saved: ['33333333-3333-4333-8333-333333333333'], lang: 'es' });
});

test('guest → sign in links the same phone to the account; sign out → guest again', async () => {
  const db = createStore(SCHEMA);
  await registerToken(db, null, { token: T1, platform: 'android' });
  const guestAt = db.tables.push_tokens[0].guest_at;
  assert.ok(guestAt, 'guest_at set when the phone first registers without an account');
  assert.equal(db.tables.push_tokens[0].linked_at, null);
  await registerToken(db, null, { token: T1, platform: 'android' });   // next launch, still a guest
  assert.equal(db.tables.push_tokens[0].guest_at, guestAt, 'guest_at is the FIRST time');
  await registerToken(db, U1, { token: T1, platform: 'android' });
  assert.equal(db.tables.push_tokens.length, 1);
  assert.equal(db.tables.push_tokens[0].user_id, U1);
  assert.ok(db.tables.push_tokens[0].linked_at, 'guest → account is recorded');
  assert.equal(db.tables.push_tokens[0].guest_at, guestAt, 'and the guest date is kept');
  const linkedAt = db.tables.push_tokens[0].linked_at;
  await registerToken(db, U1, { token: T1, platform: 'android' });     // next launch signed in
  assert.equal(db.tables.push_tokens[0].linked_at, linkedAt);
  await unregisterToken(db, T1);                       // sign-out
  await registerToken(db, null, { token: T1, platform: 'android' });
  assert.equal(db.tables.push_tokens[0].user_id, null);
  assert.equal(db.tables.push_tokens[0].enabled, true);
  assert.equal(db.tables.push_tokens[0].linked_at, null, 'a guest again → waits for the next link');
});

test('guest call never takes a phone away from an account it is still linked to', async () => {
  const db = createStore(SCHEMA);
  await registerToken(db, U1, { token: T1, platform: 'ios' });
  const r = await registerToken(db, null, { token: T1, platform: 'ios', interests: { places: [{ city: 'Asunción', barrio: 'Villa Morra' }] } });
  assert.equal(r.guest, false);
  assert.equal(db.tables.push_tokens[0].user_id, U1);
  assert.equal(db.tables.push_tokens[0].guest_at, undefined, 'a phone signed in from the start was never a guest');
  assert.equal(db.tables.push_tokens[0].linked_at, undefined);
  assert.deepEqual(db.tables.push_tokens[0].interests.places, [{ city: 'Asunción', barrio: 'Villa Morra' }]);
});

test('cleanInterests caps and cleans', () => {
  assert.equal(cleanInterests(null), null);
  const many = Array.from({ length: 30 }, (_, i) => ({ city: `C${i}`, barrio: '' }));
  assert.equal(cleanInterests({ places: many }).places.length, 10);
  assert.deepEqual(cleanInterests({ places: [{ city: '  San   Lorenzo ' }], lang: 'xx' }), { places: [{ city: 'San Lorenzo', barrio: '' }], saved: [] });
});

test('checkReceipts: failed receipts mark the log row, dead phones are switched off, fresh/old sends are left alone', async () => {
  const { checkReceipts } = await import('../lib/push.js');
  const db = createStore(SCHEMA);
  const at = new Date('2026-12-05T20:00:00Z');
  const ago = (min) => new Date(at.getTime() - min * 60e3).toISOString();
  db.seed('push_tokens', [{ token: T1, enabled: true }, { token: T2, enabled: true }, { token: T3, enabled: true }]);
  db.seed('push_log', [
    { id: 'l1', token: T1, ticket_id: 'k1', status: 'ok', created_at: ago(60) },          // delivered
    { id: 'l2', token: T2, ticket_id: 'k2', status: 'ok', created_at: ago(120) },         // phone gone
    { id: 'l3', token: T3, ticket_id: 'k3', status: 'ok', created_at: ago(5) },           // too fresh: receipt not ready
    { id: 'l4', token: T3, ticket_id: 'k4', status: 'ok', created_at: ago(26 * 60) },     // older than 24 h
    { id: 'l5', token: T3, ticket_id: 'k5', status: 'ok', created_at: ago(90) },          // other failure
  ]);
  const asked = [];
  const fetchImpl = async (url, init) => {
    asked.push(...JSON.parse(init.body).ids);
    return { ok: true, status: 200, json: async () => ({ data: {
      k1: { status: 'ok' },
      k2: { status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } },
      k5: { status: 'error', message: 'too big', details: { error: 'MessageTooBig' } },
    } }) };
  };
  const r = await checkReceipts(db, { fetchImpl, at, accessToken: null });
  assert.deepEqual(asked.sort(), ['k1', 'k2', 'k5']);
  assert.equal(r.checked, 3);
  assert.equal(r.delivered, 1);
  assert.equal(r.failed, 2);
  assert.equal(r.disabledTokens, 1);
  const log = Object.fromEntries(db.tables.push_log.map((x) => [x.id, x]));
  assert.equal(log.l1.status, 'ok');
  assert.equal(log.l2.status, 'error');
  assert.equal(log.l2.error, 'DeviceNotRegistered');
  assert.equal(log.l5.error, 'MessageTooBig');
  const tok = Object.fromEntries(db.tables.push_tokens.map((x) => [x.token, x]));
  assert.equal(tok[T2].enabled, false);
  assert.equal(tok[T1].enabled, true);
  assert.equal(tok[T3].enabled, true);
  // second run: the failed rows are no longer 'ok' → not asked again
  asked.length = 0;
  await checkReceipts(db, { fetchImpl, at, accessToken: null });
  assert.deepEqual(asked, ['k1']);
});
