import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from './support/fakePostgrest.mjs';
import { inboxFor, phoneTokens, mergeRows, INBOX_MAX } from '../lib/pushInbox.js';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const T1 = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaa]';
const T2 = 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbb]';
const T3 = 'ExponentPushToken[cccccccccccccccccccc]';
const INSTALL = 'mk3abc-1234567890abcdef';

function store() {
  const db = createStore({ unique: { push_tokens: ['token'], push_log: ['dedupe_key'] } });
  db.tables.push_tokens = [
    { id: 'pt1', token: T1, install_id: INSTALL, user_id: null, last_seen_at: '2026-12-09T10:00:00Z' },
    { id: 'pt2', token: T2, install_id: 'other-install-xyz', user_id: U2, last_seen_at: '2026-12-09T10:00:00Z' },
  ];
  let n = 0;
  const log = (over) => ({ id: `l${++n}`, user_id: null, token: T1, channel: 'news', kind: 'new_in_area', title: 't', body: 'b', data: { url: '/property/x', kind: 'new_in_area', ref: 'secret-ref' }, status: 'ok', created_at: '2026-12-09T12:00:00Z', ...over });
  db.tables.push_log = [
    log({ title: 'Guest 1', created_at: '2026-12-08T12:00:00Z' }),
    log({ title: 'Guest 2', created_at: '2026-12-09T12:00:00Z' }),
    log({ title: 'Failed', status: 'error' }),
    log({ title: 'Old account on this phone', user_id: U2, token: T1 }),
    log({ title: 'Account', user_id: U1, token: T3, created_at: '2026-12-09T13:00:00Z', data: { url: '/my-listings', kind: 'contact' }, kind: 'contact' }),
    // the same send to the account's second phone
    log({ title: 'Account', user_id: U1, token: T2, created_at: '2026-12-09T13:00:01Z', data: { url: '/my-listings', kind: 'contact' }, kind: 'contact' }),
    log({ title: 'Other phone guest', token: T2 }),
  ];
  return db;
}

test('guest phone: its own guest notifications by install id, newest first; never failed or another account\'s', async () => {
  const r = await inboxFor(store(), { installId: INSTALL, now: new Date('2026-12-10T00:00:00Z') });
  assert.deepEqual(r.items.map((i) => i.title), ['Guest 2', 'Guest 1']);
  assert.equal(r.now, '2026-12-10T00:00:00.000Z');
  const it = r.items[0];
  assert.deepEqual(Object.keys(it).sort(), ['body', 'id', 'kind', 'sent_at', 'title', 'url']);
  assert.equal(it.url, '/property/x');
  assert.equal(JSON.stringify(r).includes('secret-ref'), false);
});

test('the token header alone finds the phone too', async () => {
  const r = await inboxFor(store(), { token: T1 });
  assert.deepEqual(r.items.map((i) => i.title), ['Guest 2', 'Guest 1']);
});

test('signed in: the account\'s notifications (one per send) + this phone\'s guest ones', async () => {
  const r = await inboxFor(store(), { userId: U1, installId: INSTALL });
  assert.deepEqual(r.items.map((i) => i.title), ['Account', 'Guest 2', 'Guest 1']);
  assert.equal(r.items[0].url, '/my-listings');
  assert.equal(r.items[0].kind, 'contact');
});

test('nothing to identify the phone → empty, no query on push_log by token', async () => {
  assert.deepEqual((await inboxFor(store(), {})).items, []);
  assert.deepEqual((await inboxFor(store(), { installId: 'bad id!', token: 'nope', userId: 'not-a-uuid' })).items, []);
  assert.deepEqual(await phoneTokens(store(), { installId: 'unknown-install-1' }), []);
});

test('mergeRows: same text far apart in time stays twice; cap', () => {
  const rows = [
    { id: 'a', kind: 'k', title: 'x', body: 'y', created_at: '2026-12-09T10:00:00Z', data: {} },
    { id: 'b', kind: 'k', title: 'x', body: 'y', created_at: '2026-12-08T10:00:00Z', data: {} },
    { id: 'a', kind: 'k', title: 'x', body: 'y', created_at: '2026-12-09T10:00:00Z', data: {} },
  ];
  assert.deepEqual(mergeRows(rows).map((i) => i.id), ['a', 'b']);
  const many = Array.from({ length: 150 }, (_, i) => ({ id: `r${i}`, kind: 'k', title: `t${i}`, body: '', created_at: new Date(Date.UTC(2026, 10, 1) + i * 60000).toISOString(), data: {} }));
  const out = mergeRows(many);
  assert.equal(out.length, INBOX_MAX);
  assert.equal(out[0].id, 'r149');
});
