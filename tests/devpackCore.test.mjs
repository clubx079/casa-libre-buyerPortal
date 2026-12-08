import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeConfig, canSee, planByCode, termByMonths, addMonths, entitlement, features, paidPatch, failedPatch, graceDay,
  canCancel, amountForMonth, foundingUsed, checkProjectLimit, checkUnitLimit, upgradeOffer, unitCap, unitAdminStatus, rotate,
  rotationSeed, topSponsored, searchZone, haversineKm, nearbyProjects, pickWaNumber, waMessage, waUrl, currentSubscription,
} from '../lib/devpack/core.js';
import { quote } from '../lib/devPricing.js';

const cfg = normalizeConfig({ mode: 'on', allow_emails: [], plans: null, prepay: null, founding: null });
const DAY = 86400000;

test('config: missing row = off; hidden only for allow_emails', () => {
  assert.equal(normalizeConfig(null).mode, 'off');
  assert.equal(canSee(normalizeConfig(null), 'a@b.c'), false);
  const hidden = normalizeConfig({ mode: 'hidden', allow_emails: ['Omar@Airosofts.com'] });
  assert.equal(canSee(hidden, 'omar@airosofts.com'), true);
  assert.equal(canSee(hidden, 'x@y.z'), false);
  assert.equal(canSee(hidden, null), false);
  assert.equal(canSee(cfg, null), true);
});

test('prices from the config: Destacado 6 months + FUNDADOR = 541.80 up front (3 x 64.50 + 3 x 116.10)', () => {
  const f = { ...cfg.founding, used: 0 };
  const q = quote(planByCode(cfg, 'destacado'), termByMonths(cfg, 6), 'fundador', f);
  assert.equal(q.valid, true);
  assert.equal(q.today, 541.8);
  assert.equal(q.periodPrice, 696.6);
  assert.deepEqual(q.schedule.map((r) => r.amount), [64.5, 64.5, 64.5, 116.1, 116.1, 116.1]);
  assert.equal(amountForMonth(q, 1), 64.5);
  assert.equal(amountForMonth(q, 4), 116.1);
  assert.equal(amountForMonth(q, 9), 116.1);   // after the commitment the term price carries on
  assert.equal(quote(planByCode(cfg, 'destacado'), termByMonths(cfg, 1), 'FUNDADOR', f).today, 64.5);   // Roland's acceptance check
  assert.equal(quote(planByCode(cfg, 'destacado'), termByMonths(cfg, 6), 'FUNDADOR', { ...f, used: 10 }).error, 'soldOut');
  assert.equal(quote(planByCode(cfg, 'proyecto'), termByMonths(cfg, 12), '', f).termPrice, 41.65);
  assert.equal(quote(planByCode(cfg, 'proyecto'), termByMonths(cfg, 12), '', f).today, 499.8);   // 12 x 41.65 up front
});

test('admin-edited prices flow through (no release needed)', () => {
  const c = normalizeConfig({ mode: 'on', plans: [{ code: 'destacado', priceUsd: 450, minMonths: 3, maxProjects: 4 }], prepay: [{ months: 6, pct: 20 }], founding: { code: 'socio', pct: 40 } });
  const q = quote(planByCode(c, 'destacado'), termByMonths(c, 6), 'SOCIO', { ...c.founding, used: 0 });
  assert.equal(q.schedule[0].amount, 270);
  assert.equal(q.schedule[3].amount, 360);
  assert.equal(q.today, 1890);   // 3 x 270 + 3 x 360, up front
  assert.equal(planByCode(c, 'destacado').maxProjects, 4);
  assert.equal(planByCode(c, 'destacado').logoPin, true);   // defaults kept for fields not edited
});

test('entitlement works with now omitted (Date.now) and passed', () => {
  const soon = new Date(Date.now() + 5 * DAY).toISOString();
  const past = new Date(Date.now() - 5 * DAY).toISOString();
  assert.equal(entitlement({ status: 'active' }).live, true);
  assert.equal(entitlement({ status: 'canceling', current_period_end: soon }).live, true);
  assert.equal(entitlement({ status: 'canceling', current_period_end: past }).live, false);
  assert.equal(entitlement({ status: 'past_due', past_due_since: new Date(Date.now() - 2 * DAY).toISOString() }).live, true);
  assert.equal(entitlement({ status: 'past_due', past_due_since: new Date(Date.now() - 8 * DAY).toISOString() }).live, false);
  assert.equal(entitlement({ status: 'incomplete' }).live, false);
  assert.equal(entitlement({ status: 'canceled' }).live, false);
  assert.equal(entitlement(null).live, false);
  assert.equal(entitlement({ status: 'active', extras_off_at: past }).live, false);
  const t = Date.parse('2027-01-01T00:00:00Z');
  assert.equal(entitlement({ status: 'past_due', past_due_since: '2026-12-25T00:00:01Z' }, t).live, true);   // 7 days end 1 s later
  assert.equal(entitlement({ status: 'past_due', past_due_since: '2026-12-24T23:00:00Z' }, t).live, false);
});

test('7-day grace: reminder days 1..7 then extras off', () => {
  const since = Date.parse('2026-12-01T10:00:00Z');
  const sub = { status: 'past_due', past_due_since: new Date(since).toISOString() };
  assert.equal(graceDay(sub, since + 1000), 1);
  assert.equal(graceDay(sub, since + 6 * DAY + 1000), 7);
  assert.equal(graceDay(sub, since + 7 * DAY + 1000), null);
  assert.equal(graceDay(sub), graceDay(sub, Date.now()));
  const destacado = planByCode(cfg, 'destacado');
  assert.equal(features(destacado, sub, since + DAY).logoPin, true);
  assert.equal(features(destacado, sub, since + 8 * DAY).logoPin, false);
  assert.equal(features(destacado, sub, since + 8 * DAY).sponsoredZones, 0);
  const f = failedPatch({ status: 'active' });
  assert.equal(f.status, 'past_due');
  assert.ok(Date.parse(f.past_due_since) <= Date.now());
  assert.equal(failedPatch({ status: 'past_due', past_due_since: '2026-12-01T00:00:00Z' }).past_due_since, '2026-12-01T00:00:00Z');
});

test('paid periods + minimum commitment + cancel at period end', () => {
  const sub = { status: 'incomplete', term_months: 6, quote: { commitMonths: 6 } };
  const p = paidPatch(sub, { periodStart: '2026-12-02T00:00:00Z', periodEnd: '2027-01-02T00:00:00Z' });
  assert.equal(p.status, 'active');
  assert.equal(p.commitment_end, '2027-06-02T00:00:00.000Z');
  assert.ok(p.updated_at);   // default now works
  const renewal = paidPatch({ ...sub, ...p }, { periodStart: '2027-01-02T00:00:00Z' });
  assert.equal(renewal.commitment_end, undefined);   // the commitment counts from the first payment only
  assert.equal(renewal.current_period_end, '2027-07-02T00:00:00.000Z');   // a 6-month term is paid 6 months at a time
  const active = { ...sub, ...p };
  assert.deepEqual(canCancel(active, Date.parse('2027-03-01T00:00:00Z')), { ok: false, error: 'min_term', until: '2027-06-02T00:00:00.000Z' });
  assert.equal(canCancel(active, Date.parse('2027-06-02T00:00:01Z')).ok, true);
  assert.equal(canCancel({ ...active, commitment_end: new Date(Date.now() - DAY).toISOString() }).ok, true);
  assert.equal(canCancel({ ...active, cancel_at_period_end: true }, Date.parse('2027-07-01T00:00:00Z')).error, 'already_canceling');
  assert.equal(paidPatch({ ...active, status: 'canceling', cancel_at_period_end: true }, { periodStart: '2027-06-02T00:00:00Z' }).status, 'canceling');
  // Destacado monthly: the plan minimum (3) wins over a 1-month term
  assert.equal(paidPatch({ status: 'incomplete', term_months: 1, quote: { commitMonths: 3 } }, { periodStart: '2026-01-31T00:00:00Z' }).commitment_end, '2026-04-30T00:00:00.000Z');
  assert.equal(addMonths('2027-01-31T00:00:00Z', 1).toISOString(), '2027-02-28T00:00:00.000Z');
});

test('FUNDADOR: first N per country, counted from subscriptions (distinct developers)', () => {
  const now = Date.now();
  const subs = [
    { developer_id: 'a', coupon_code: 'FUNDADOR', status: 'active', current_period_start: 'x' },
    { developer_id: 'a', coupon_code: 'fundador', status: 'canceled', current_period_start: 'x' },
    { developer_id: 'b', coupon_code: 'FUNDADOR', status: 'canceled', current_period_start: 'x' },   // used it once → counts
    { developer_id: 'c', coupon_code: 'FUNDADOR', status: 'canceled', current_period_start: null },  // never paid → free again
    { developer_id: 'd', coupon_code: 'FUNDADOR', status: 'incomplete', created_at: new Date(now - 5 * 60000).toISOString() }, // holding
    { developer_id: 'e', coupon_code: 'FUNDADOR', status: 'incomplete', created_at: new Date(now - 60 * 60000).toISOString() }, // abandoned
    { developer_id: 'f', coupon_code: null, status: 'active' },
  ];
  assert.equal(foundingUsed(subs, 'FUNDADOR'), 3);
  assert.equal(foundingUsed(subs, 'FUNDADOR', now), 3);
});

test('limits: Proyecto 1 project, Destacado 3; the 4th is blocked with an upgrade offer; unit limits', () => {
  const proyecto = planByCode(cfg, 'proyecto');
  const destacado = planByCode(cfg, 'destacado');
  assert.equal(checkProjectLimit(cfg, proyecto, 0).ok, true);
  const p2 = checkProjectLimit(cfg, proyecto, 1);
  assert.equal(p2.error, 'project_limit');
  assert.equal(p2.upgrade.code, 'destacado');
  assert.equal(checkProjectLimit(cfg, destacado, 2).ok, true);
  const d4 = checkProjectLimit(cfg, destacado, 3);
  assert.equal(d4.ok, false);
  assert.equal(d4.error, 'project_limit');
  assert.equal(d4.limit, 3);
  assert.equal(d4.upgrade.code, 'lanzamiento');
  assert.equal(d4.upgrade.comingSoon, true);
  assert.equal(checkProjectLimit(cfg, null, 0).error, 'no_plan');
  // Roland's pricing: Proyecto 20 units per project, Destacado / Lanzamiento unlimited (maxUnits 0)
  assert.equal(checkUnitLimit(cfg, proyecto, 19, 1).ok, true);
  const u = checkUnitLimit(cfg, proyecto, 15, 10);
  assert.equal(u.error, 'unit_limit');
  assert.equal(u.left, 5);
  assert.equal(upgradeOffer(cfg, 'proyecto', 'units').code, 'destacado');
  const big = checkUnitLimit(cfg, destacado, 5000, 400);
  assert.equal(big.ok, true); assert.equal(big.unlimited, true);
  assert.equal(unitCap(destacado), Infinity); assert.equal(unitCap(proyecto), 20); assert.equal(unitCap(null), 0);
});

test('units stay listed whatever the plan; sold or unapproved → off', () => {
  assert.equal(unitAdminStatus({ projectStatus: 'approved', developerStatus: 'approved', availability: 'available' }), 'active');
  assert.equal(unitAdminStatus({ projectStatus: 'approved', developerStatus: 'approved', availability: 'reserved' }), 'active');
  assert.equal(unitAdminStatus({ projectStatus: 'approved', developerStatus: 'approved', availability: 'sold' }), 'inactive');
  assert.equal(unitAdminStatus({ projectStatus: 'pending_review', developerStatus: 'approved', availability: 'available' }), 'inactive');
  assert.equal(unitAdminStatus({ projectStatus: 'approved', developerStatus: 'suspended', availability: 'available' }), 'inactive');
});

test('rotation + zone top 3', () => {
  assert.deepEqual(rotate([1, 2], 3, 5), [1, 2]);
  assert.deepEqual(rotate([1, 2, 3, 4, 5], 3, 0), [1, 2, 3]);
  assert.deepEqual(rotate([1, 2, 3, 4, 5], 3, 4), [5, 1, 2]);
  assert.deepEqual(rotate([1, 2, 3, 4, 5], 3, 7), [3, 4, 5]);
  assert.equal(typeof rotationSeed(), 'number');
  assert.ok(Number.isFinite(rotationSeed()));
  assert.equal(rotationSeed(0), 0);
  assert.equal(rotationSeed(10 * 60000), 1);
  const P = (id, zone, since) => ({ id, sponsorZones: [zone], sponsorSince: since });
  const all = [P('a', 'Villa Morra', '2026-01-01'), P('b', 'villa morra', '2026-01-02'), P('c', 'Carmelitas', '2026-01-01'),
    P('d', 'VILLA MORRA', '2026-01-03'), P('e', 'Villa Morra', '2026-01-04')];
  assert.deepEqual(topSponsored(all, 'Villa Morra', { seed: 0 }).map((p) => p.id), ['a', 'b', 'd']);
  assert.deepEqual(topSponsored(all, 'villa  morrá', { seed: 1 }).map((p) => p.id), ['b', 'd', 'e']);
  assert.deepEqual(topSponsored(all, 'Villa Morra', { seed: 3 }).map((p) => p.id), ['e', 'a', 'b']);
  // every sponsor of the zone gets shown over a full rotation
  const seen = new Set(); for (let s = 0; s < 4; s++) topSponsored(all, 'Villa Morra', { seed: s }).forEach((p) => seen.add(p.id));
  assert.deepEqual([...seen].sort(), ['a', 'b', 'd', 'e']);
  assert.deepEqual(topSponsored(all, 'Carmelitas').map((p) => p.id), ['c']);
  assert.deepEqual(topSponsored(all, ''), []);
  assert.equal(searchZone({ barrio: 'Villa Morra' }), 'villa morra');
  assert.equal(searchZone({ place: { neighborhood: 'Carmelitas' } }), 'carmelitas');
  assert.equal(searchZone({ q: 'Asunción' }), 'asuncion');
});

test('nearby distance: within plan km, nearest first, max 3, never on a unit', () => {
  const villaMorra = { lat: -25.2905, lng: -57.5786 };
  const carmelitas = { lat: -25.2771242, lng: -57.5704484 };
  const km = haversineKm(villaMorra, carmelitas);
  assert.ok(km > 1.6 && km < 1.8, String(km));
  assert.equal(haversineKm(villaMorra, { lat: null, lng: 1 }), Infinity);
  const projects = [
    { id: 'near', ...villaMorra, nearbyBox: true, nearbyKm: 2 },
    { id: 'nobox', ...villaMorra, nearbyBox: false, nearbyKm: 2 },
    { id: 'far', lat: -25.34, lng: -57.51, nearbyBox: true, nearbyKm: 2 },
    { id: 'wide', lat: -25.30, lng: -57.60, nearbyBox: true, nearbyKm: 5 },
  ];
  const out = nearbyProjects({ ...carmelitas }, projects);
  assert.deepEqual(out.map((p) => p.id), ['near', 'wide']);
  assert.ok(out[0].km < out[1].km);
  assert.deepEqual(nearbyProjects({ ...carmelitas, projectId: 'x' }, projects), []);
});

test('WhatsApp: rotation over sales numbers + ready message naming project and unit', () => {
  const nums = ['+595 981 000 001', '0981-000-002', 'x'];
  assert.equal(pickWaNumber(nums, 0).number, '595981000001');
  assert.equal(pickWaNumber(nums, 1).number, '0981000002');
  assert.equal(pickWaNumber(nums, 2).number, '595981000001');
  assert.equal(pickWaNumber(nums, 5, 1).number, '595981000001');   // plan allows 1 number
  assert.equal(pickWaNumber([], 0).number, null);
  const m = waMessage({ projectName: 'Torre Mirador', unit: { label: 'A-101', type: 'Departamento', m2: 78 }, url: 'https://x/p' });
  assert.match(m, /A-101/); assert.match(m, /Torre Mirador/); assert.match(m, /78 m²/);
  assert.match(waMessage({ projectName: 'Torre Mirador' }), /el proyecto Torre Mirador/);
  assert.equal(waUrl('+595 981', 'a b'), 'https://wa.me/595981?text=a%20b');
});

test('current subscription = the open one, else newest', () => {
  const rows = [
    { id: 1, status: 'canceled', created_at: '2026-01-01' },
    { id: 2, status: 'active', created_at: '2025-01-01' },
    { id: 3, status: 'canceled', created_at: '2026-06-01' },
  ];
  assert.equal(currentSubscription(rows).id, 2);
  assert.equal(currentSubscription(rows.filter((r) => r.id !== 2)).id, 3);
  assert.equal(currentSubscription([]), null);
});
