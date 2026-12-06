// Welcome notification every time notifications are turned ON (owner 2026-12-06): lib/welcomePush.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from './support/fakePostgrest.mjs';
import { maybeWelcome, isTurnOn, welcomeText, WELCOME_WINDOW_MS } from '../lib/welcomePush.js';
import { mergeSettings } from '../lib/pushCatalog.js';

const SCHEMA = { unique: { push_tokens: ['token'], push_log: ['dedupe_key'] }, defaults: { push_tokens: { enabled: true } } };
const T1 = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaa]';
const NOW = Date.parse('2026-12-06T12:00:00Z');
const at = (msAgo) => new Date(NOW - msAgo).toISOString();
const ON = mergeSettings([]);

function setup() {
  const db = createStore(SCHEMA);
  const sent = [];
  const send = async (msgs) => {
    sent.push(...msgs);
    await db.insert('push_log', msgs.map((m) => ({ token: m.token, kind: m.kind, title: m.title, body: m.body, status: 'ok', dedupe_key: m.dedupeKey })));
    return { sent: msgs.length, failed: 0 };
  };
  const run = (iid = 'inst-1', settings = ON) => maybeWelcome(db, iid, { now: NOW, send, settings });
  return { db, sent, run };
}

test('which steps count as turning notifications ON', () => {
  assert.equal(isTurnOn({ outcome: 'allowed', plan: 'ask' }), true);
  assert.equal(isTurnOn({ outcome: 'allowed', plan: 'register' }), true);
  assert.equal(isTurnOn({ outcome: 'os_on' }), true);
  assert.equal(isTurnOn({ outcome: 'allowed', plan: 'quiet' }), true);    // quiet → full alerts = turned on
  assert.equal(isTurnOn({ outcome: 'quiet_on', plan: 'quiet' }), false);  // quiet counts as OFF
  for (const o of ['shown', 'later', 'denied', 'os_off', 'off_asked', 'kept_on', 'app_off']) assert.equal(isTurnOn({ outcome: o }), false);
});

test('turned on (step first, phone linked after) → one welcome, in the phone language', async () => {
  const { db, sent, run } = setup();
  await db.insert('push_ask_events', [{ id: 'e1', outcome: 'allowed', plan: 'ask', install_id: 'inst-1', created_at: at(5000) }]);
  assert.deepEqual(await run(), { skipped: 'no_token' });           // ask route: not linked yet
  await db.insert('push_tokens', [{ token: T1, install_id: 'inst-1', user_id: null, enabled: true, interests: { lang: 'en' }, last_seen_at: at(1000) }]);
  assert.deepEqual(await run(), { sent: 1, failed: 0 });           // register route
  assert.equal(sent[0].token, T1);
  assert.equal(sent[0].kind, 'welcome');
  assert.equal(sent[0].dedupeKey, 'welcome:e1');
  assert.equal(sent[0].title, welcomeText('en')[0]);
  assert.deepEqual(await run(), { skipped: 'sent' });              // every later launch: nothing
  assert.equal(sent.length, 1);
});

test('turned off then on again → welcome again', async () => {
  const { db, sent, run } = setup();
  await db.insert('push_tokens', [{ token: T1, install_id: 'inst-1', enabled: true, last_seen_at: at(1000) }]);
  await db.insert('push_ask_events', [{ id: 'e1', outcome: 'allowed', plan: 'ask', install_id: 'inst-1', created_at: at(60_000) }]);
  await run();
  await db.insert('push_ask_events', [{ id: 'e2', outcome: 'os_off', install_id: 'inst-1', created_at: at(30_000) }, { id: 'e3', outcome: 'os_on', install_id: 'inst-1', created_at: at(10_000) }]);
  await run();
  assert.deepEqual(sent.map((m) => m.dedupeKey), ['welcome:e1', 'welcome:e3']);
  assert.equal(sent[1].title, welcomeText('es')[0]);
});

test('no welcome: unlinked phone, old step, quiet → full, switched off in admin, no install id', async () => {
  const { db, sent, run } = setup();
  await db.insert('push_tokens', [{ token: T1, install_id: 'inst-1', enabled: false, last_seen_at: at(1000) }]);
  await db.insert('push_ask_events', [{ id: 'e1', outcome: 'allowed', plan: 'switch', install_id: 'inst-1', created_at: at(5000) }]);
  assert.deepEqual(await run(), { skipped: 'no_token' });   // turned off in the app: unlinked
  await db.update('push_tokens', 'token=eq.' + encodeURIComponent(T1), { enabled: true });
  assert.deepEqual(await run('inst-1', mergeSettings([{ kind: 'welcome', enabled: false }])), { skipped: 'off' });
  await db.insert('push_ask_events', [{ id: 'e0', outcome: 'os_on', install_id: 'inst-2', created_at: at(WELCOME_WINDOW_MS + 1000) }]);
  await db.insert('push_tokens', [{ token: 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbb]', install_id: 'inst-2', enabled: true, last_seen_at: at(1000) }]);
  assert.deepEqual(await run('inst-2'), { skipped: 'old' });
  await db.insert('push_ask_events', [{ id: 'e9', outcome: 'quiet_on', plan: 'quiet', install_id: 'inst-3', created_at: at(1000) }]);
  assert.deepEqual(await run('inst-3'), { skipped: 'no_turn_on' });
  assert.deepEqual(await run(''), { skipped: 'no_install' });
  assert.equal(sent.length, 0);
});

test('ask + register at the same moment → still one welcome', async () => {
  const { db, sent, run } = setup();
  await db.insert('push_tokens', [{ token: T1, install_id: 'inst-1', enabled: true, last_seen_at: at(1000) }]);
  await db.insert('push_ask_events', [{ id: 'e1', outcome: 'os_on', install_id: 'inst-1', created_at: at(1000) }]);
  await Promise.all([run(), run(), run()]);
  assert.equal(sent.length, 1);
});

test('admin text (Spanish phones only)', async () => {
  const { db, sent, run } = setup();
  await db.insert('push_tokens', [{ token: T1, install_id: 'inst-1', enabled: true, interests: { lang: 'es' }, last_seen_at: at(1000) }]);
  await db.insert('push_ask_events', [{ id: 'e1', outcome: 'allowed', plan: 'ask', install_id: 'inst-1', created_at: at(1000) }]);
  await run('inst-1', mergeSettings([{ kind: 'welcome', title: 'Hola', body: 'Listo' }]));
  assert.deepEqual([sent[0].title, sent[0].body], ['Hola', 'Listo']);
});

test('the language selected NOW wins over the one saved with the phone (owner 2026-12-06)', async () => {
  const { db, sent } = setup();
  const send = async (msgs) => { sent.push(...msgs); return { sent: msgs.length }; };
  await db.insert('push_tokens', [{ token: T1, install_id: 'inst-1', enabled: true, interests: { lang: 'es' }, last_seen_at: at(1000) }]);
  await db.insert('push_ask_events', [{ id: 'e1', outcome: 'allowed', plan: 'quiet', install_id: 'inst-1', created_at: at(1000) }]);
  await maybeWelcome(db, 'inst-1', { now: NOW, send, settings: ON, lang: 'en' });
  assert.equal(sent[0].title, welcomeText('en')[0]);
});

test('one Allow logged twice → one welcome (no second one within 10 s)', async () => {
  const { db, sent, run } = setup();
  await db.insert('push_tokens', [{ token: T1, install_id: 'inst-1', enabled: true, last_seen_at: at(1000) }]);
  await db.insert('push_log', [{ token: T1, kind: 'welcome', status: 'ok', dedupe_key: 'welcome:e1', created_at: at(400) }]);
  await db.insert('push_ask_events', [{ id: 'e2', outcome: 'allowed', plan: 'quiet', install_id: 'inst-1', created_at: at(300) }]);
  assert.deepEqual(await run(), { skipped: 'just_sent' });
  assert.equal(sent.length, 0);
});
