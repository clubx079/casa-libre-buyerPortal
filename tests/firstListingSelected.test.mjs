// "Selected" mode of the first-listing automation (owner 2026-12-05): 7 days after sign-up,
// badge + 1 free listing, follow-ups until claimed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, AUTOMATION_SCHEMA } from './support/fakePostgrest.mjs';
import { runFirstListing, claimGift, sendSelectedConfirmation, selectedConfig, offerDaysFor, AUTOMATION_ID, SELECTED } from '../lib/automations/firstListing.js';

const DAY = 86400000;
const H = 3600000;
// email_log rows get the REAL time as created_at (fake store) → simulate from now.
const T0 = Date.now();
const iso = (ms) => new Date(ms).toISOString();

function setup({ milestones = [30, 48, 3] } = {}) {
  const db = createStore(AUTOMATION_SCHEMA);
  db.seed('email_templates', [
    { id: 'tg', key: 'gift-selected', name: 'Offer', subject: '{{name}}, fuiste elegido', heading: 'Elegido', body: '{{reminder_line}} {{listing_line}} credit {{credit_days}}', button_label: 'Activar', button_url: '{{claim_url}}' },
    { id: 'tr', key: 'first-listing-ending', name: 'Ending', subject: 'Termina', heading: 'x', body: 'x' },
    { id: 'tc', key: 'gift-selected-ok', name: 'Confirm', subject: 'Activado', heading: 'Listo', body: '{{listing_line}} hasta {{credit_until}}', button_label: 'Publicar', button_url: '{{publish_url}}' },
  ]);
  db.seed('automations', [{ id: AUTOMATION_ID, enabled: true, enabled_at: iso(T0 - 90 * DAY), wait_days: 7, free_days: 15, first_tier_count: 25, later_free_days: 7, remind_days_before: 1, milestones, gift_template_id: 'tg', reminder_template_id: 'tr', template_id: 'tc' }]);
  db.seed('users', [
    { id: 'u1', email: 'ana@x.com', full_name: 'Ana Pérez', verified: true, created_at: iso(T0 - 8 * DAY) },     // 8 days → due
    { id: 'u2', email: 'bo@x.com', full_name: 'Bo', verified: true, created_at: iso(T0 - 3 * DAY) },              // too new
    { id: 'u3', email: 'cy@x.com', full_name: 'Cy', verified: true, created_at: iso(T0 - 40 * DAY) },             // too old (grace 14)
    { id: 'u4', email: 'omar@airosofts.com', full_name: 'Omar', verified: true, created_at: iso(T0 - 8 * DAY) },   // team
    { id: 'u5', email: 'di@x.com', full_name: 'Di', verified: true, created_at: iso(T0 - 9 * DAY) },              // has a listing
    { id: 'u6', email: 'ed@x.com', full_name: 'Ed', verified: true, created_at: iso(T0 - 9 * DAY) },              // old-flow run
  ]);
  db.seed('properties', [{ id: 'p5', created_by: 'u5', origin: 'user', created_at: iso(T0 - 8 * DAY), status: 'published', admin_status: 'active', is_complete: true, property_type: 'Casa', neighborhood: 'Villa Morra' }]);
  db.seed('automation_runs', [{ id: 'r6', automation_id: AUTOMATION_ID, user_id: 'u6', property_id: null, status: 'skipped', skip_reason: 'offered', created_at: iso(T0 - DAY) }]);
  const sent = [];
  const grants = [];
  const deps = {
    db,
    deliver: async (m) => { sent.push(m); return { ok: true, id: `re_${sent.length}` }; },
    grant: async (pid, days, now) => { grants.push([pid, days]); return iso(now.getTime() + days * DAY); },
    frame: { brand: 'Casa Libre', tld: '.py', countryName: 'Paraguay' },
    siteUrl: 'https://casa-libre.com.py',
    claimUrl: (run) => `https://casa-libre.com.py/api/gift/claim?token=tok-${run.user_id}`,
    formatDate: (s) => s.slice(0, 10),
  };
  const run = async (atMs) => {
    const automation = (await db.select('automations', `id=eq.${AUTOMATION_ID}`))[0];
    const templates = await db.select('email_templates', '');
    return runFirstListing({ ...deps, automation, templates, now: new Date(atMs) });
  };
  return { db, sent, grants, run, deps };
}
const to = (s, email) => s.sent.filter((m) => m.to === email);

test('selectedConfig / offerDaysFor', () => {
  assert.equal(selectedConfig({ milestones: null }), null);
  assert.deepEqual(selectedConfig({ milestones: [30, 48, 10], template_id: 'tc' }), { creditDays: 30, everyHours: 48, maxSends: 10, confirmTemplateId: 'tc' });
  assert.equal(offerDaysFor({ everyHours: 48, maxSends: 10 }), 18 + 14);
});

test('7 days after sign-up: the selected offer, to listed and unlisted accounts — not team, not too new/old, not old-flow runs', async () => {
  const s = setup();
  const r = await s.run(T0);
  assert.equal(r.offered, 2);
  assert.equal(to(s, 'ana@x.com').length, 1);
  assert.match(to(s, 'ana@x.com')[0].html, /Publicá tu propiedad/);
  assert.match(to(s, 'di@x.com')[0].html, /Casa · Villa Morra/);
  for (const e of ['bo@x.com', 'cy@x.com', 'omar@airosofts.com', 'ed@x.com']) assert.equal(to(s, e).length, 0, e);
  const runs = await s.db.select('automation_runs', `skip_reason=eq.${SELECTED}`);
  assert.equal(runs.length, 2);
  assert.equal(runs.find((x) => x.user_id === 'u5').property_id, 'p5');
  assert.equal(s.grants.length, 0);   // only offered
});

test('follow-ups every every_hours up to max_sends, then the offer ends', async () => {
  const s = setup();
  await s.run(T0);
  await s.run(T0 + 10 * H);                       // too soon
  assert.equal(to(s, 'ana@x.com').length, 1);
  const r2 = await s.run(T0 + 49 * H);
  assert.equal(r2.followups, 2);
  assert.match(to(s, 'ana@x.com')[1].html, /Te lo recordamos/);
  await s.run(T0 + 98 * H);
  await s.run(T0 + 150 * H);                      // max 3 reached
  assert.equal(to(s, 'ana@x.com').length, 3);
  const r = await s.run(T0 + 40 * DAY);
  assert.ok(r.expired >= 2);
  const [run] = await s.db.select('automation_runs', 'user_id=eq.u1');
  assert.equal(run.skip_reason, 'not_claimed');
});

test('claim without a listing: credit now, badge on the first listing that goes live', async () => {
  const s = setup();
  await s.run(T0);
  const r = await claimGift({ db: s.db, userId: 'u1', propertyId: 'null', grant: s.deps.grant, now: new Date(T0 + DAY) });
  assert.equal(r.ok, true);
  assert.equal(r.selected, true);
  assert.equal(r.propertyId, null);
  const credits = await s.db.select('payments', 'user_id=eq.u1&kind=eq.listing_credit');
  assert.equal(credits.length, 1);
  assert.equal(credits[0].plan, 'gift_selected');
  assert.equal(Date.parse(credits[0].highlight_until), T0 + DAY + 30 * DAY);
  // clicked again
  const again = await claimGift({ db: s.db, userId: 'u1', propertyId: 'null', grant: s.deps.grant, now: new Date(T0 + DAY + H) });
  assert.equal(again.already, true);
  assert.equal((await s.db.select('payments', 'user_id=eq.u1&kind=eq.listing_credit')).length, 1);
  // the confirmation, once
  const c1 = await sendSelectedConfirmation({ db: s.db, result: r, userId: 'u1', deliver: s.deps.deliver, frame: s.deps.frame, siteUrl: s.deps.siteUrl, formatDate: s.deps.formatDate });
  const c2 = await sendSelectedConfirmation({ db: s.db, result: r, userId: 'u1', deliver: s.deps.deliver, frame: s.deps.frame, siteUrl: s.deps.siteUrl, formatDate: s.deps.formatDate });
  assert.equal(c1, 'sent');
  assert.equal(c2, 'duplicate');
  assert.match(to(s, 'ana@x.com').at(-1).html, /Tu próxima publicación recibe la insignia Verificada/);
  // no more follow-ups after claiming
  const n = to(s, 'ana@x.com').length;
  await s.run(T0 + 60 * H);
  assert.equal(to(s, 'ana@x.com').length, n);
  // they publish → the next run puts the badge on it
  s.db.seed('properties', [{ id: 'p1', created_by: 'u1', origin: 'user', created_at: iso(T0 + 2 * DAY), status: 'published', admin_status: 'active', is_complete: true, property_type: 'Depto' }]);
  const r3 = await s.run(T0 + 3 * DAY);
  assert.equal(r3.badged, 1);
  assert.deepEqual(s.grants.at(-1)[0], 'p1');
  const [run] = await s.db.select('automation_runs', 'user_id=eq.u1');
  assert.equal(run.property_id, 'p1');
  assert.equal(run.status, 'gifted');
});

test('claim with a live listing: badge + credit at once', async () => {
  const s = setup();
  await s.run(T0);
  const r = await claimGift({ db: s.db, userId: 'u5', propertyId: 'p5', grant: s.deps.grant, now: new Date(T0 + DAY) });
  assert.equal(r.ok, true);
  assert.equal(r.propertyId, 'p5');
  assert.deepEqual(s.grants, [['p5', 15]]);
  assert.equal((await s.db.select('payments', 'user_id=eq.u5&kind=eq.listing_credit')).length, 1);
});

test('a claim after the offer ended is refused', async () => {
  const s = setup();
  await s.run(T0);
  const r = await claimGift({ db: s.db, userId: 'u1', propertyId: 'null', grant: s.deps.grant, now: new Date(T0 + 60 * DAY) });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'expired');
});

test('milestones null keeps the old first-listing flow (no sign-up offers)', async () => {
  const s = setup({ milestones: null });
  const r = await s.run(T0);
  assert.equal(to(s, 'ana@x.com').length, 0);
  assert.equal((await s.db.select('automation_runs', `skip_reason=eq.${SELECTED}`)).length, 0);
  assert.ok(r);
});
