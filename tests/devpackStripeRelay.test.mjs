// One Stripe webhook for all 5 countries (lib/devpack/stripeRelay.js), owner 2026-12-08.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eventCountry, relayTarget, isEventId } from '../lib/devpack/stripeRelay.js';

const SITES = [
  { code: 'py', url: 'https://casa-libre.com.py' }, { code: 'bo', url: 'https://casa-libre.com.bo' },
  { code: 'uy', url: 'https://uy.casa-libre.com' }, { code: 've', url: 'https://casa-libre.com.ve' }, { code: 'sv', url: 'https://sv.casa-libre.com/' },
];
const ev = (object) => ({ id: 'evt_123456789', data: { object } });

test('country is read from subscription, invoice (old + new API shape) and upgrade payment', () => {
  assert.equal(eventCountry(ev({ object: 'subscription', metadata: { cl_devpack: '1', country: 'bo' } })), 'bo');
  assert.equal(eventCountry(ev({ object: 'invoice', subscription_details: { metadata: { country: 'UY' } } })), 'uy');
  assert.equal(eventCountry(ev({ object: 'invoice', parent: { subscription_details: { metadata: { country: 've' } } } })), 've');
  assert.equal(eventCountry(ev({ object: 'invoice', lines: { data: [{ metadata: { country: 'sv' } }] } })), 'sv');
  assert.equal(eventCountry(ev({ object: 'payment_intent', metadata: { cl_devpack_upgrade: '1', country: 'py' } })), 'py');
  assert.equal(eventCountry(ev({ object: 'invoice' })), '');
  assert.equal(eventCountry({}), '');
});

test('own country or no country → handled here; other country → that site\'s /relay', () => {
  assert.equal(relayTarget(ev({ object: 'subscription', metadata: { country: 'py' } }), 'py', SITES), null);
  assert.equal(relayTarget(ev({ object: 'subscription', metadata: {} }), 'py', SITES), null);   // DeelMap etc.: handler ignores
  assert.deepEqual(relayTarget(ev({ object: 'subscription', metadata: { country: 'bo' } }), 'py', SITES), { country: 'bo', url: 'https://casa-libre.com.bo/api/stripe/devpack-webhook/relay' });
  assert.equal(relayTarget(ev({ object: 'invoice', parent: { subscription_details: { metadata: { country: 'sv' } } } }), 'py', SITES).url, 'https://sv.casa-libre.com/api/stripe/devpack-webhook/relay');
  assert.deepEqual(relayTarget(ev({ object: 'subscription', metadata: { country: 'ar' } }), 'py', SITES), { unknown: 'ar' });
});

test('event ids only', () => {
  assert.equal(isEventId('evt_1QxYzAbCdEf'), true);
  for (const bad of ['', 'evt_', 'cus_123456789', 'evt_123/../x', null, 42]) assert.equal(isEventId(bad), false);
});

test('routes: main endpoint relays before handling; relay fetches the event from Stripe and never relays on', () => {
  const main = readFileSync(new URL('../app/api/stripe/devpack-webhook/route.js', import.meta.url), 'utf8');
  assert.ok(main.indexOf('relayTarget(') < main.indexOf('handleStripeEvent(event)'));
  assert.match(main, /constructEvent/);
  const relay = readFileSync(new URL('../app/api/stripe/devpack-webhook/relay/route.js', import.meta.url), 'utf8');
  assert.match(relay, /stripe\.events\.retrieve\(body\.id\)/);
  assert.match(relay, /eventCountry\(event\) !== COUNTRY\.code/);
  assert.doesNotMatch(relay, /relayTarget|fetch\(/);
});

test('every developer-plan payment carries its country', () => {
  const billing = readFileSync(new URL('../lib/devpack/billing.js', import.meta.url), 'utf8');
  assert.match(billing, /cl_devpack: '1', developer_id: developer\.id, sub_id: row\.id, country: COUNTRY\.code/);
  assert.match(billing, /cl_devpack: '1', cl_devpack_upgrade: '1', developer_id: developer\.id, sub_id: row\.id, country: COUNTRY\.code/);
});

test('project pages live at /proyecto/<id>; the old /proyectos/<city>/<slug> redirects there', async () => {
  const { projectPath } = await import('../lib/devpack/view.js');
  assert.equal(projectPath({ id: 'abc-123', citySlug: 'asuncion', slug: 'torre' }), '/proyecto/abc-123');
  const old = readFileSync(new URL('../app/proyectos/[ciudad]/[proyecto]/page.js', import.meta.url), 'utf8');
  assert.match(old, /permanentRedirect\(/);
  const page = readFileSync(new URL('../app/proyecto/[id]/page.js', import.meta.url), 'utf8');
  assert.match(page, /x\.id === params\.id/);
});
