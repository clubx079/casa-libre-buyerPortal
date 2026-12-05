import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, AUTOMATION_SCHEMA } from './support/fakePostgrest.mjs';
import { runProfileBonus, profileBonusConfig, isBonusComplete, bonusMissing, nextAction, PROFILE_BONUS_ID } from '../lib/automations/profileBonus.js';

const DAY = 86400000;
const H = 3600000;
const T0 = Date.now();          // email_log created_at is the real time in the fake store
const iso = (ms) => new Date(ms).toISOString();
const COMPLETE = { first_name: 'Ana', last_name: 'Pérez', job_title: 'Agente', profile_photo_url: 'https://x/p.jpg', phone_verified_at: iso(T0) };

function setup({ milestones = [48, 3, 0], override = '' } = {}) {
  const db = createStore(AUTOMATION_SCHEMA);
  db.seed('email_templates', [
    { id: 't1', key: 'profile-bonus', name: 'First', subject: '{{name}}, 1 publicación extra', heading: 'h', body: 'Te falta: {{missing}}', button_label: 'Completar', button_url: '{{settings_url}}' },
    { id: 't2', key: 'profile-bonus-reminder', name: 'Later', subject: '{{name}}, recordatorio', heading: 'h', body: '{{reminder_line}} {{missing}}', button_label: 'Completar', button_url: '{{settings_url}}' },
    { id: 't3', key: 'profile-bonus-ok', name: 'Confirm', subject: 'Listo', heading: 'h', body: 'hasta el {{credit_until}}', button_label: 'Publicar', button_url: '{{publish_url}}' },
  ]);
  db.seed('automations', [{ id: PROFILE_BONUS_ID, enabled: true, enabled_at: iso(T0 - DAY), wait_days: 1, milestones, template_id: 't1', reminder_template_id: 't2', gift_template_id: 't3' }]);
  db.seed('users', [
    { id: 'u1', email: 'ana@x.com', full_name: 'Ana', verified: true, created_at: iso(T0 - 100 * DAY) },
    { id: 'u2', email: 'bo@x.com', full_name: 'Bo Ra', verified: true, created_at: iso(T0 - 5 * DAY), ...COMPLETE },        // already complete
    { id: 'u3', email: 'cy@x.com', full_name: 'Cy', verified: true, created_at: iso(T0 - 2 * H) },                          // too new
    { id: 'u4', email: 'roland@ableman.co', full_name: 'Roland', verified: true, created_at: iso(T0 - 9 * DAY) },          // team
    { id: 'u5', email: 'di@x.com', full_name: 'Di', verified: false, created_at: iso(T0 - 9 * DAY) },                      // not verified
    { id: 'u6', email: 'ed@x.com', full_name: 'Ed', verified: true, created_at: iso(T0 - 9 * DAY) },                       // unsubscribed
  ]);
  db.seed('email_log', [{ id: 'l0', dedupe_key: 'refpromo-stop:u6:ev', to_email: 'ed@x.com', status: 'sent', created_at: iso(T0 - 50 * DAY) }]);
  const sent = [];
  const deps = { db, deliver: async (m) => { sent.push(m); return { ok: true }; }, frame: {}, siteUrl: 'https://casa-libre.com.py', countryCode: 'py', emailOverride: override, formatDate: (s) => s.slice(0, 10) };
  const run = async (atMs) => {
    const automation = (await db.select('automations', `id=eq.${PROFILE_BONUS_ID}`))[0];
    const templates = await db.select('email_templates', '');
    return runProfileBonus({ ...deps, automation, templates, now: new Date(atMs) });
  };
  return { db, sent, run };
}
const to = (s, e) => s.sent.filter((m) => m.to === e);

test('config defaults + completeness', () => {
  const c = profileBonusConfig({ enabled: true, enabled_at: 'x', template_id: 't1' });
  assert.deepEqual([c.waitDays, c.everyHours, c.maxSends, c.creditDays, c.reminderTemplateId], [1, 48, 10, 0, 't1']);
  assert.equal(isBonusComplete({ ...COMPLETE }), true);
  assert.equal(isBonusComplete({ ...COMPLETE, phone_verified_at: null }), false);   // phone required
  assert.equal(bonusMissing({ full_name: 'Ana' }), 'tu foto (o el logo de tu empresa), tu nombre y apellido, tu cargo o tu empresa y tu WhatsApp confirmado');
  assert.equal(nextAction({ user: {}, run: { status: 'gifted' }, cfg: c, nowMs: 0 }), 'skip');
});

test('emails every incomplete verified account (any sign-up date), not team / unsubscribed / complete / too new', async () => {
  const s = setup();
  const r = await s.run(T0);
  assert.equal(r.sent, 1);
  assert.equal(to(s, 'ana@x.com').length, 1);
  assert.match(to(s, 'ana@x.com')[0].html, /tu WhatsApp confirmado/);
  assert.equal(s.sent.length, 1);
});

test('follow-ups every 48 h with the reminder email, up to max, then not_claimed', async () => {
  const s = setup();
  await s.run(T0);
  await s.run(T0 + 20 * H);
  assert.equal(to(s, 'ana@x.com').length, 1);
  await s.run(T0 + 49 * H);
  assert.equal(to(s, 'ana@x.com').length, 2);
  assert.match(to(s, 'ana@x.com')[1].subject, /recordatorio/);
  await s.run(T0 + 98 * H);
  await s.run(T0 + 147 * H);
  assert.equal(to(s, 'ana@x.com').length, 3);
  const r = await s.run(T0 + 150 * H);
  assert.equal(r.expired, 1);
  const [run] = await s.db.select('automation_runs', 'user_id=eq.u1');
  assert.equal(run.skip_reason, 'not_claimed');
});

test('profile completed → credit until the end of the month + confirmation, once; no more emails', async () => {
  const s = setup();
  await s.run(T0);
  await s.db.update('users', 'id=eq.u1', COMPLETE);
  const r = await s.run(T0 + 2 * H);
  assert.equal(r.claimed, 1);
  assert.equal(r.confirmed, 1);
  const credits = await s.db.select('payments', 'user_id=eq.u1&kind=eq.listing_credit');
  assert.equal(credits.length, 1);
  assert.equal(credits[0].plan, 'profile_bonus');
  assert.equal(credits[0].status, 'available');
  assert.ok(Date.parse(credits[0].highlight_until) > T0);
  assert.match(to(s, 'ana@x.com').at(-1).subject, /Listo/);
  const n = to(s, 'ana@x.com').length;
  await s.run(T0 + 60 * H);
  await s.run(T0 + 120 * H);
  assert.equal(to(s, 'ana@x.com').length, n);
  assert.equal(to(s, 'cy@x.com').length, 2);   // the new sign-up got old enough meanwhile
  assert.equal((await s.db.select('payments', 'user_id=eq.u1&kind=eq.listing_credit')).length, 1);
});

test('spacing: someone emailed by another automation in the last 20 h waits', async () => {
  const s = setup();
  s.db.seed('email_log', [{ id: 'lx', automation_id: 'first_listing_free_home', dedupe_key: 'gift:zz', to_email: 'ana@x.com', status: 'sent' }]);
  const r = await s.run(T0);
  assert.equal(r.spaced, 1);
  assert.equal(to(s, 'ana@x.com').length, 0);
});

test('disabled or no template → nothing', async () => {
  const s = setup();
  await s.db.update('automations', `id=eq.${PROFILE_BONUS_ID}`, { enabled: false });
  assert.equal((await s.run(T0)).skippedReason, 'disabled');
  assert.equal(s.sent.length, 0);
});
