import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from './support/fakePostgrest.mjs';
import { sendTokenPushes } from '../lib/push.js';
import { planBuyerPushes, runBuyerPushes, inPlace, inWindow } from '../lib/buyerPushes.js';

const H = 3600e3, D = 24 * H;
const NOW = new Date('2026-12-07T14:00:00Z');            // 11:00 in Asunción
const ago = (ms) => new Date(NOW.getTime() - ms).toISOString();
const id = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;
const tok = (s) => `ExponentPushToken[${s.padEnd(16, 'x')}]`;
const L = (n, o = {}) => ({ id: id(n), city: 'Villa Morra', province: 'Asunción', neighborhood: null, listing_type: 'rent', property_type: 'Departamento', price_usd: 600, created_at: ago(30 * D), feature_image_url: 'https://x/y.jpg', bedrooms: 2, ...o });

test('send window: 10:00–19:59 local only', () => {
  assert.equal(inWindow(NOW, 'py'), true);
  assert.equal(inWindow(new Date('2026-12-07T06:00:00Z'), 'py'), false);
});

test('inPlace: barrio in city column with Asunción as province', () => {
  assert.equal(inPlace(L(1), { city: 'Asunción', barrio: 'Villa Morra' }), true);
  assert.equal(inPlace(L(1), { city: 'Asunción', barrio: '' }), true);
  assert.equal(inPlace(L(1), { city: 'Luque', barrio: '' }), false);
});

test('price drop on a saved home comes first', () => {
  const listings = [L(1, { price_usd: 500, previous_price: 650, price_changed_at: ago(D) }), L(2, { created_at: ago(D) })];
  const [m] = planBuyerPushes({ phones: [{ token: tok('a'), interests: { saved: [id(1)], places: [{ city: 'Asunción', barrio: 'Villa Morra' }] }, last_seen_at: ago(H) }], listings, now: NOW });
  assert.equal(m.kind, 'buyer_price_drop');
  assert.match(m.body, /US\$ 500\/mes/);
  assert.match(m.body, /650/);
  assert.equal(m.data.url, `/property/${id(1)}`);
});

test('new listings where they searched, rent only when they save rentals', () => {
  const listings = [L(1), L(2, { created_at: ago(D) }), L(3, { created_at: ago(2 * D) }), L(4, { created_at: ago(D), listing_type: 'sale', price_usd: 90000 })];
  const [m] = planBuyerPushes({ phones: [{ token: tok('b'), interests: { saved: [id(1)], places: [{ city: 'Asunción', barrio: 'Villa Morra' }] }, last_seen_at: ago(H) }], listings, now: NOW });
  assert.equal(m.kind, 'buyer_new_in_area');
  assert.match(m.title, /^2 alquileres nuevos en Villa Morra/);
  assert.equal(m.data.ref, id(2));
});

test('a guest with nothing but an IP city still gets something (home of the day)', () => {
  const listings = [L(1), L(2)];
  const [m] = planBuyerPushes({ phones: [{ token: tok('c'), user_id: null, interests: { ipCity: 'Asunción' }, last_seen_at: ago(H) }], listings, now: NOW });
  assert.equal(m.kind, 'buyer_home_of_day');
  assert.equal(m.user_id, null);
});

test('one push a day: a phone already pushed today gets nothing', () => {
  const listings = [L(1), L(2)];
  const out = planBuyerPushes({ phones: [{ token: tok('d'), interests: {} }], listings, history: [{ token: tok('d'), kind: 'contact', status: 'ok', created_at: ago(2 * H) }], now: NOW });
  assert.equal(out.length, 0);
});

test('never the same listing twice, and the same kind not two days running', () => {
  const listings = [L(1, { is_highlighted: true }), L(2)];
  const history = [{ token: tok('e'), kind: 'buyer_home_of_day', data: { ref: id(1) }, status: 'ok', created_at: ago(D + 2 * H) }];
  const out = planBuyerPushes({ phones: [{ token: tok('e'), interests: { ipCity: 'Asunción' }, last_seen_at: ago(H) }], listings, history, now: NOW });
  assert.equal(out.length, 0, 'home of the day was yesterday → skip (market fact needs 5+ listings)');
  const later = new Date(NOW.getTime() + 2 * D);
  const [m] = planBuyerPushes({ phones: [{ token: tok('e'), interests: { ipCity: 'Asunción' }, last_seen_at: ago(H) }], listings, history, now: later });
  assert.equal(m.data.ref, id(2));
});

test('away 7+ days → comeback with the count since', () => {
  const listings = [L(1, { created_at: ago(3 * D) }), L(2, { created_at: ago(2 * D), city: 'Luque', province: 'Central' })];
  const [m] = planBuyerPushes({ phones: [{ token: tok('f'), interests: { ipCity: 'Luque' }, last_seen_at: ago(10 * D) }], listings, history: [{ token: tok('f'), kind: 'buyer_new_in_area', status: 'ok', created_at: ago(D) }], now: NOW });
  assert.equal(m.kind, 'buyer_comeback');
  assert.match(m.title, /^1 propiedad nueva desde tu última visita/);
  assert.match(m.body, /^En Luque/);
});

test('English phone gets English', () => {
  const [m] = planBuyerPushes({ phones: [{ token: tok('g'), interests: { lang: 'en', ipCity: 'Asunción' }, last_seen_at: ago(H) }], listings: [L(1)], now: NOW });
  assert.match(m.title, /Home of the day/);
});

test('sendTokenPushes: per-phone messages, prefs off skipped, dedupe, ref kept in the log only', async () => {
  const db = createStore({ unique: { push_log: ['dedupe_key'] }, defaults: { push_tokens: { enabled: true } } });
  const U = '11111111-1111-4111-8111-111111111111';
  db.seed('notification_prefs', [{ user_id: U, listings: true, saved: true, news: false }]);
  const sent = [];
  const fetchImpl = async (url, init) => { const msgs = JSON.parse(init.body); sent.push(...msgs); return { ok: true, status: 200, json: async () => ({ data: msgs.map(() => ({ status: 'ok', id: 't' })) }) }; };
  const msgs = [
    { token: tok('h'), user_id: null, kind: 'buyer_home_of_day', title: 'A', body: 'a', channel: 'news', data: { url: `/property/${id(1)}`, ref: id(1) }, dedupeKey: 'buyer:2026-12-07:h' },
    { token: tok('i'), user_id: U, kind: 'buyer_home_of_day', title: 'B', body: 'b', channel: 'news', data: { url: '/(tabs)' }, dedupeKey: 'buyer:2026-12-07:i' },
  ];
  const r = await sendTokenPushes(db, msgs, { fetchImpl });
  assert.equal(r.sent, 1); assert.equal(r.skipped, 1);
  assert.equal(sent[0].data.ref, undefined);
  assert.equal(sent[0].data.url, `/property/${id(1)}`);
  const log = db.tables.push_log;
  assert.equal(log[0].data.ref, id(1));
  const again = await sendTokenPushes(db, msgs, { fetchImpl });
  assert.equal(again.duplicate, 1); assert.equal(sent.length, 1);
});

test('runBuyerPushes end to end: guest phone pushed once, second run same day sends nothing', async () => {
  const db = createStore({ unique: { push_log: ['dedupe_key'] }, defaults: { push_tokens: { enabled: true } } });
  db.seed('push_tokens', [{ token: tok('j'), user_id: null, enabled: true, interests: { places: [{ city: 'Asunción', barrio: 'Villa Morra' }] }, last_seen_at: ago(H) }]);
  db.seed('properties', [L(1, { admin_status: 'active', created_at: ago(D) }), L(2, { admin_status: 'active', is_delisted: true, created_at: ago(D) })]);
  const sent = [];
  const fetchImpl = async (url, init) => { const msgs = JSON.parse(init.body); sent.push(...msgs); return { ok: true, status: 200, json: async () => ({ data: msgs.map(() => ({ status: 'ok', id: 't' })) }) }; };
  const send = (m) => sendTokenPushes(db, m, { fetchImpl });
  const r = await runBuyerPushes(db, send, { now: NOW, countryCode: 'py' });
  assert.equal(r.sent, 1);
  assert.match(sent[0].title, /^1 propiedad nueva en Villa Morra/);
  const r2 = await runBuyerPushes(db, send, { now: new Date(NOW.getTime() + H), countryCode: 'py' });
  assert.equal(r2.sent, 0);
});

// ---- admin settings (push_settings, lib/pushCatalog.js) ----
import { mergeSettings, cleanSettingsPatch, fill } from '../lib/pushCatalog.js';

test('settings: a kind switched off is skipped, the next one is used', () => {
  const settings = mergeSettings([{ kind: 'buyer_home_of_day', enabled: false }]);
  const out = planBuyerPushes({ phones: [{ token: tok('s1'), interests: { ipCity: 'Asunción' }, last_seen_at: ago(H) }], listings: [L(1), L(2), L(3), L(4), L(5)], now: NOW, settings });
  assert.equal(out[0].kind, 'buyer_market_fact');
});

test('settings: buyer notifications off → nothing', () => {
  const settings = mergeSettings([{ kind: 'buyer', enabled: false }]);
  assert.equal(planBuyerPushes({ phones: [{ token: tok('s2'), interests: { ipCity: 'Asunción' } }], listings: [L(1)], now: NOW, settings }).length, 0);
});

test('settings: 2 a day allowed → a second one, after the gap only', () => {
  const settings = mergeSettings([{ kind: 'buyer', config: { maxPerDay: 2, minGapHours: 3 } }]);
  const phones = [{ token: tok('s3'), interests: { ipCity: 'Asunción' }, last_seen_at: ago(H) }];
  const recent = [{ token: tok('s3'), kind: 'contact', status: 'ok', created_at: ago(2 * H) }];
  assert.equal(planBuyerPushes({ phones, listings: [L(1)], history: recent, now: NOW, settings }).length, 0, 'gap not reached');
  const older = [{ token: tok('s3'), kind: 'contact', status: 'ok', created_at: ago(3.5 * H) }];
  const [m] = planBuyerPushes({ phones, listings: [L(1)], history: older, now: NOW, settings });
  assert.equal(m.seq, 2);
});

test('settings: own Spanish text with placeholders; English phones keep the built-in text', () => {
  const settings = mergeSettings([{ kind: 'buyer_home_of_day', title: 'Hoy en {city}', body: '{type} a {price}' }]);
  const [es] = planBuyerPushes({ phones: [{ token: tok('s4'), interests: { ipCity: 'Asunción' }, last_seen_at: ago(H) }], listings: [L(1)], now: NOW, settings });
  assert.equal(es.title, 'Hoy en Asunción');
  assert.match(es.body, /^Departamento a US\$ 600\/mes$/);
  const [en] = planBuyerPushes({ phones: [{ token: tok('s5'), interests: { ipCity: 'Asunción', lang: 'en' }, last_seen_at: ago(H) }], listings: [L(1)], now: NOW, settings });
  assert.match(en.title, /Home of the day/);
});

test('cleanSettingsPatch: unknown placeholder, limits, hours order', () => {
  assert.equal(cleanSettingsPatch('views', { title: 'Hola {nombre}' }).ok, false);
  assert.equal(cleanSettingsPatch('views', { title: '{listing}: {n} visitas' }).ok, true);
  assert.equal(cleanSettingsPatch('buyer', { config: { maxPerDay: 9 } }).ok, false);
  assert.equal(cleanSettingsPatch('buyer', { config: { hourFrom: 15, hourTo: 12 } }).ok, false);
  assert.deepEqual(cleanSettingsPatch('drafts', { enabled: false, config: { minDays: 2, maxDays: 5 } }), { ok: true, row: { kind: 'drafts', enabled: false, config: { minDays: 2, maxDays: 5 } } });
  assert.equal(cleanSettingsPatch('nope', {}).ok, false);
  assert.equal(fill('{listing} ya pasó las {n} visitas', { listing: 'Casa · Luque', n: '1.000' }), 'Casa · Luque ya pasó las 1.000 visitas');
});

test('runBuyerPushes respects the saved send hours', async () => {
  const db = createStore({ unique: { push_log: ['dedupe_key'] }, defaults: { push_tokens: { enabled: true } } });
  db.seed('push_settings', [{ kind: 'buyer', enabled: true, config: { hourFrom: 12, hourTo: 18 } }]);
  db.seed('push_tokens', [{ token: tok('s6'), user_id: null, enabled: true, interests: { ipCity: 'Asunción' }, last_seen_at: ago(H) }]);
  db.seed('properties', [L(1, { admin_status: 'active' })]);
  const r = await runBuyerPushes(db, async () => ({ sent: 1 }), { now: NOW, countryCode: 'py' });   // 11:00 local
  assert.equal(r.skipped, 'outside_hours');
});
