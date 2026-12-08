// Developer Packages v2: plan changes (upgrade proration, downgrade / cancel dates, projects paused over
// the limit), entitlement after a cancelled plan, the sponsored-zone cap, FUNDADOR by tax ID, and the
// invoice detail. Pure logic only: no Stripe, no database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  changeKind, prorateUpgrade, upgradeCommitmentEnd, foundingMonthsLeft, foundingCouponFor, monthNumber, monthsBetween,
  canDowngrade, changeAllowedFrom, downgradeDue, projectsToPause, projectsToUnpause, zoneFull, zoneTakenCount,
  normTaxId, taxIdUsedCoupon, foundingSpotsUsed, invoiceDetail, invoiceReason, cardLabel, devPaymentRow, withoutDetail, planQuote, MIN_CHARGE_USD,
} from '../lib/devpack/planChange.js';
import { normalizeConfig, planByCode, termByMonths, canCancel, projectListed, everPaid, unitListed, foundingUsed } from '../lib/devpack/core.js';
import { projectView, developerView } from '../lib/devpack/view.js';
import { quote } from '../lib/devPricing.js';

const cfg = normalizeConfig({ mode: 'on', plans: null, prepay: null, founding: null });
const P = (c) => planByCode(cfg, c);
const DAY = 86400000;
// a 31-day period: Dec 1 → Jan 1; the 16th at noon = exactly half of it left
const START = '2026-12-01T00:00:00.000Z';
const END = '2027-01-01T00:00:00.000Z';
const HALF = Date.parse('2026-12-16T12:00:00.000Z');

function sub(over = {}) {
  const plan = P(over.plan_code || 'proyecto');
  const term = termByMonths(cfg, over.term_months || 1);
  const q = quote(plan, term, over.coupon_code || '', { ...cfg.founding, used: 0 });
  return {
    id: 's1', developer_id: 'd1', plan_code: plan.code, term_months: term.months, coupon_code: over.coupon_code || null, status: 'active', payment_method: 'card',
    current_period_start: START, current_period_end: END, commitment_end: '2027-01-01T00:00:00.000Z', cancel_at_period_end: false,
    quote: { ...q, startedAt: START }, ...over,
  };
}

test('changeKind: by price; same plan = same', () => {
  assert.equal(changeKind(P('proyecto'), P('destacado')), 'upgrade');
  assert.equal(changeKind(P('destacado'), P('proyecto')), 'downgrade');
  assert.equal(changeKind(P('destacado'), P('destacado')), 'same');
  assert.equal(changeKind(null, P('destacado')), null);
});

test('upgrade, monthly: half the month left → pay half the price difference', () => {
  const p = prorateUpgrade({ sub: sub(), fromPlan: P('proyecto'), toPlan: P('destacado'), cfg, now: HALF });
  assert.equal(p.ok, true);
  assert.equal(p.fraction, 0.5);
  assert.equal(p.oldMonthly, 49); assert.equal(p.newMonthly, 129);
  assert.equal(p.credit, 24.5);     // unused half of what was paid for December
  assert.equal(p.charge, 64.5);     // half a month of Destacado
  assert.equal(p.due, 40);
  assert.equal(p.nextCharge, 129);
  assert.equal(p.daysLeft, 16);
});

// A 6 / 12-month term is paid up front (Roland: "charged up front"), so its paid period is the whole term.
const SIX_END = '2027-06-01T00:00:00.000Z';            // Dec 1 → Jun 1 = 182 days
const SIX_HALF = Date.parse('2027-03-02T00:00:00.000Z'); // 91 days in = exactly half left

test('upgrade, 6-month term paid up front: the unused part of the paid 6 months is credited', () => {
  const s = sub({ term_months: 6, current_period_end: SIX_END, commitment_end: SIX_END });
  const p = prorateUpgrade({ sub: s, fromPlan: P('proyecto'), toPlan: P('destacado'), cfg, now: SIX_HALF });
  assert.equal(p.fraction, 0.5);
  assert.equal(p.billingMonths, 6);
  assert.equal(p.oldMonthly, 44.1);    // 49 − 10 %
  assert.equal(p.newMonthly, 116.1);   // 129 − 10 %
  assert.equal(p.oldPeriod, 264.6);    // 6 × 44.10 paid up front
  assert.equal(p.newPeriod, 696.6);    // 6 × 116.10
  assert.equal(p.credit, 132.3);
  assert.equal(p.charge, 348.3);
  assert.equal(p.due, 216);
  assert.equal(p.nextCharge, 696.6);   // next renewal: the next 6 months on Destacado
  // Destacado's 3-month minimum ends before the 6-month term: the term commitment stays
  assert.equal(p.commitmentEnd, SIX_END);
});

test('upgrade, 12-month term at the very start of the period = the whole year difference', () => {
  const s = sub({ term_months: 12, current_period_end: '2027-12-01T00:00:00.000Z', commitment_end: '2027-12-01T00:00:00.000Z' });
  const p = prorateUpgrade({ sub: s, fromPlan: P('proyecto'), toPlan: P('destacado'), cfg, now: Date.parse(START) });
  assert.equal(p.fraction, 1);
  assert.equal(p.due, 816);            // 12 × (109.65 − 41.65)
  assert.equal(p.nextCharge, 1315.8);  // 12 × 109.65
});

test('upgrade with FUNDADOR: the paid 6 months (3 discounted + 3 term price) are compared plan for plan', () => {
  const s = sub({ term_months: 6, coupon_code: 'FUNDADOR', current_period_end: SIX_END, commitment_end: SIX_END });
  assert.equal(monthNumber(s, SIX_HALF), 1);   // the first paid period starts at month 1
  assert.equal(foundingMonthsLeft(s, cfg.founding, SIX_HALF), 0);   // all 3 FUNDADOR months were in this payment
  const p = prorateUpgrade({ sub: s, fromPlan: P('proyecto'), toPlan: P('destacado'), cfg, now: SIX_HALF });
  assert.equal(p.oldPeriod, 205.8);    // 3 × 24.50 + 3 × 44.10
  assert.equal(p.newPeriod, 541.8);    // 3 × 64.50 + 3 × 116.10
  assert.equal(p.due, 168);            // half of the difference
  assert.equal(p.nextCharge, 696.6);  // after the first 6 months: the term price, no coupon
  assert.equal(p.foundingMonthsLeft, 0);
  assert.equal(foundingCouponFor(P('destacado'), termByMonths(cfg, 6), s, cfg.founding, SIX_HALF), null);
  // the stored quote of the new plan keeps the start (month numbering) and the coupon
  assert.equal(p.quote.plan.code, 'destacado');
  assert.equal(p.quote.startedAt, START);
  assert.equal(p.quote.coupon.code, 'FUNDADOR');
  // the second period starts at month 7
  const later = { ...s, current_period_start: SIX_END, current_period_end: '2027-12-01T00:00:00.000Z' };
  assert.equal(monthNumber(later), 7);
  assert.equal(foundingMonthsLeft(later, cfg.founding), 0);
});

test('upgrade: under US$0.50 nothing is charged; refused while ending, unpaid, or to a coming-soon plan', () => {
  const lastMinute = Date.parse(END) - 4 * 3600000;   // 4 h left: 0.69 - 0.26 = US$0.43 < 0.50
  const p = prorateUpgrade({ sub: sub(), fromPlan: P('proyecto'), toPlan: P('destacado'), cfg, now: lastMinute });
  assert.ok(p.due < MIN_CHARGE_USD);
  assert.equal(p.due, 0); assert.equal(p.waived, true);
  assert.equal(prorateUpgrade({ sub: sub({ status: 'canceling', cancel_at_period_end: true }), fromPlan: P('proyecto'), toPlan: P('destacado'), cfg, now: HALF }).error, 'canceling');
  assert.equal(prorateUpgrade({ sub: sub({ status: 'past_due' }), fromPlan: P('proyecto'), toPlan: P('destacado'), cfg, now: HALF }).error, 'past_due');
  assert.equal(prorateUpgrade({ sub: sub({ plan_code: 'destacado' }), fromPlan: P('destacado'), toPlan: P('lanzamiento'), cfg, now: HALF }).error, 'plan_unavailable');
  assert.equal(prorateUpgrade({ sub: sub({ plan_code: 'destacado' }), fromPlan: P('destacado'), toPlan: P('proyecto'), cfg, now: HALF }).error, 'not_upgrade');
  assert.equal(prorateUpgrade({ sub: null, fromPlan: P('proyecto'), toPlan: P('destacado'), cfg }).error, 'not_active');
});

test('upgrade to a plan with a minimum starts a new minimum term (this month = month 1)', () => {
  assert.equal(upgradeCommitmentEnd(sub(), P('destacado'), HALF), '2027-03-01T00:00:00.000Z');
  // a longer commitment already running is kept
  assert.equal(upgradeCommitmentEnd(sub({ commitment_end: '2027-11-01T00:00:00.000Z' }), P('destacado'), HALF), '2027-11-01T00:00:00.000Z');
  // a plan without a minimum leaves it as it was
  assert.equal(upgradeCommitmentEnd(sub(), P('proyecto'), HALF), '2027-01-01T00:00:00.000Z');
});

test('months between dates: calendar months, an early renewal still counts', () => {
  assert.equal(monthsBetween('2026-01-31T00:00:00Z', '2026-02-28T00:00:00Z'), 1);
  assert.equal(monthsBetween('2026-11-01T00:00:00Z', '2026-12-01T00:00:00Z'), 1);
  assert.equal(monthsBetween('2026-11-01T00:00:00Z', '2026-11-30T20:00:00Z'), 1);   // renewal 4 h early
  assert.equal(monthsBetween('2026-11-01T00:00:00Z', '2026-11-20T00:00:00Z'), 0);
  // without a stored start: from the commitment end minus the commitment months
  const s = sub({ term_months: 6, commitment_end: '2027-05-01T00:00:00.000Z' });
  delete s.quote.startedAt;
  assert.equal(monthNumber(s), 2);
});

test('downgrade and cancel: blocked during the minimum term (date shown), then at the period end', () => {
  const locked = sub({ plan_code: 'destacado', commitment_end: '2027-03-01T00:00:00.000Z' });
  const d = canDowngrade(locked, P('proyecto'), P('destacado'), HALF);
  assert.deepEqual(d, { ok: false, error: 'min_term', until: '2027-03-01T00:00:00.000Z' });
  assert.equal(canCancel(locked, HALF).error, 'min_term');
  assert.equal(changeAllowedFrom(locked, HALF), '2027-03-01T00:00:00.000Z');
  const free = sub({ plan_code: 'destacado', commitment_end: '2026-12-01T00:00:00.000Z' });
  assert.deepEqual(canDowngrade(free, P('proyecto'), P('destacado'), HALF), { ok: true, at: END });
  assert.equal(canCancel(free, HALF).ok, true);
  assert.equal(changeAllowedFrom(free, HALF), null);
  assert.equal(canDowngrade({ ...free, cancel_at_period_end: true }, P('proyecto'), P('destacado'), HALF).error, 'canceling');
  assert.equal(canDowngrade(free, P('lanzamiento'), P('destacado'), HALF).error, 'not_downgrade');
  assert.equal(canDowngrade({ ...free, status: 'canceled' }, P('proyecto'), P('destacado'), HALF).error, 'not_active');
  // the scheduled change is due once its date has come
  const pending = { ...free, pending_plan_code: 'proyecto', pending_change_at: END };
  assert.equal(downgradeDue(pending, HALF), false);
  assert.equal(downgradeDue(pending, Date.parse(END) + 1000), true);
  assert.equal(downgradeDue(free, Date.parse(END) + 1000), false);
});

test('over the limit after a downgrade: the choice stays, else the most recently approved; drafts untouched', () => {
  const projects = [
    { id: 'a', status: 'approved', reviewed_at: '2026-09-01T00:00:00Z' },
    { id: 'b', status: 'approved', reviewed_at: '2026-11-01T00:00:00Z' },
    { id: 'c', status: 'approved', reviewed_at: '2026-10-01T00:00:00Z' },
    { id: 'd', status: 'draft', created_at: '2026-12-01T00:00:00Z' },
    { id: 'e', status: 'approved', reviewed_at: '2026-12-01T00:00:00Z', paused_at: '2026-12-02T00:00:00Z', paused_reason: 'plan_limit' },
  ];
  assert.deepEqual(projectsToPause(projects, 1).sort(), ['a', 'c']);           // b = newest approved stays
  assert.deepEqual(projectsToPause(projects, 1, ['a']).sort(), ['b', 'c']);    // the developer kept a
  assert.deepEqual(projectsToPause(projects, 2, ['a', 'x']).sort(), ['c']);    // unknown ids ignored, b fills
  assert.deepEqual(projectsToPause(projects, 3), []);
  assert.deepEqual(projectsToPause(projects, 1, ['a', 'b']), ['b', 'c']);      // never more than the limit kept
});

test('upgrade brings plan-limit pauses back up to the new limit, newest first', () => {
  const projects = [
    { id: 'a', status: 'approved', reviewed_at: '2026-09-01T00:00:00Z' },
    { id: 'b', status: 'approved', reviewed_at: '2026-11-01T00:00:00Z', paused_at: 'x', paused_reason: 'plan_limit' },
    { id: 'c', status: 'approved', reviewed_at: '2026-10-01T00:00:00Z', paused_at: 'x', paused_reason: 'plan_limit' },
    { id: 'd', status: 'approved', reviewed_at: '2026-12-01T00:00:00Z', paused_at: 'x', paused_reason: 'other' },
  ];
  assert.deepEqual(projectsToUnpause(projects, 3), ['b', 'c']);
  assert.deepEqual(projectsToUnpause(projects, 2), ['b']);
  assert.deepEqual(projectsToUnpause(projects, 1), []);
});

test('cancelled / ended / unpaid plan: the project stays on Developments, without paid features', () => {
  const developer = { id: 'd1', slug: 'acme', brand: 'Acme', status: 'approved', founding: true, founding_until: '2026-01-01T00:00:00Z' };
  const project = { id: 'p1', developer_id: 'd1', slug: 'torre', name: 'Torre', city: 'Asunción', city_slug: 'asuncion', status: 'approved', stage: 'preventa', latitude: -25.3, longitude: -57.6 };
  const canceled = [{ status: 'canceled', plan_code: 'destacado', zone: 'Villa Morra', commitment_end: '2026-10-01T00:00:00Z', current_period_start: '2026-09-01T00:00:00Z', created_at: '2026-06-01T00:00:00Z' }];
  const v = projectView(project, { developer, plan: P('destacado'), subs: canceled });
  assert.equal(projectListed(project, developer, canceled), true);   // still on the Developments pages
  assert.equal(v.live, false); assert.equal(v.sponsored, false); assert.equal(v.logoPin, false); assert.equal(v.nearbyBox, false);
  assert.deepEqual(v.sponsorZones, []);
  assert.equal(developerView(developer).founding, false);            // the founding badge expired
  // unpaid after the 7 days of grace: same
  const overdue = [{ status: 'past_due', plan_code: 'destacado', past_due_since: new Date(Date.now() - 9 * DAY).toISOString(), commitment_end: '2027-01-01T00:00:00Z', current_period_start: '2026-11-01T00:00:00Z', created_at: '2026-06-01T00:00:00Z' }];
  assert.equal(projectListed(project, developer, overdue), true);
  assert.equal(projectView(project, { developer, plan: P('destacado'), subs: overdue }).sponsored, false);
  // active plan: everything on
  const active = [{ ...overdue[0], status: 'active', past_due_since: null, zone: 'Villa Morra' }];
  const on = projectView(project, { developer, plan: P('destacado'), subs: active });
  assert.equal(on.live && on.sponsored && on.logoPin && on.nearbyBox, true);
  // a plan with a sponsored zone but none chosen (e.g. the imported developers): never "Sponsored" (owner 2026-12-08)
  const noZone = projectView(project, { developer, plan: P('destacado'), subs: [{ ...active[0], zone: null }] });
  assert.equal(noZone.sponsored, false); assert.equal(noZone.live, true);
  // not on the pages: never paid, paused over the limit, developer deleted, project not approved
  assert.equal(everPaid([{ status: 'incomplete', created_at: 'x' }]), false);
  assert.equal(projectListed(project, developer, [{ status: 'incomplete' }]), false);
  assert.equal(projectListed({ ...project, paused_at: '2026-12-01T00:00:00Z' }, developer, active), false);
  assert.equal(projectListed(project, { ...developer, status: 'deleted' }, active), false);
  assert.equal(projectListed({ ...project, status: 'pending_review' }, developer, active), false);
  // a paused project's units are off as well
  assert.equal(unitListed({ projectStatus: 'approved', developerStatus: 'approved', availability: 'available', paused: true }), false);
  assert.equal(unitListed({ projectStatus: 'approved', developerStatus: 'approved', availability: 'available' }), true);
});

test('sponsored zone: 3 developers per zone (accents / case ignored); own row, ended plans and no-zone plans do not count', () => {
  const s = (developer_id, zone, status = 'active', plan_code = 'destacado') => ({ developer_id, zone, status, plan_code, created_at: new Date().toISOString() });
  const subs = [s('a', 'Villa Morra'), s('b', 'villa  morra'), s('c', 'VILLA MORRA', 'past_due'), s('d', 'Villa Morra', 'canceled'), s('e', 'Villa Morra', 'active', 'proyecto'), s('f', 'Carmelitas')];
  const opts = { plans: cfg.plans };
  assert.equal(zoneTakenCount(subs, 'Villa Morrá', opts), 3);
  assert.equal(zoneFull(subs, 'Villa Morra', opts), true);
  assert.equal(zoneFull(subs, 'Villa Morra', { ...opts, exceptDeveloperId: 'a' }), false);   // a re-picking its own zone
  assert.equal(zoneFull(subs, 'Carmelitas', opts), false);
  // an old unpaid checkout no longer holds a place
  assert.equal(zoneTakenCount([s('x', 'Recoleta', 'incomplete'), { ...s('y', 'Recoleta', 'incomplete'), created_at: '2020-01-01T00:00:00Z' }], 'Recoleta', opts), 1);
});

test('FUNDADOR by tax ID: once per company, even after the account was deleted; spots never freed', () => {
  assert.equal(normTaxId('80.012.345-6'), '800123456');
  const reds = [{ code: 'FUNDADOR', tax_id: '80012345-6', developer_id: 'old-deleted', subscription_id: 's-old' }];
  assert.equal(taxIdUsedCoupon(reds, '80.012.345-6', 'fundador'), true);
  assert.equal(taxIdUsedCoupon(reds, '80099999-1', 'FUNDADOR'), false);
  assert.equal(taxIdUsedCoupon(reds, '', 'FUNDADOR'), false);
  assert.equal(taxIdUsedCoupon([{ code: 'OTRO', tax_id: '800123456' }], '800123456', 'FUNDADOR'), false);
  // the deleted developer's subscription is gone from the count the old way, the redemption keeps the spot
  assert.equal(foundingUsed([], 'FUNDADOR'), 0);
  assert.equal(foundingSpotsUsed([], reds, 'FUNDADOR'), 1);
  // the same company: its live subscription and its redemption are one spot
  const subs = [
    { developer_id: 'old-deleted', coupon_code: 'FUNDADOR', status: 'canceled', current_period_start: '2026-11-01T00:00:00Z' },
    { developer_id: 'd2', coupon_code: 'FUNDADOR', status: 'active', current_period_start: '2026-11-01T00:00:00Z' },
    { developer_id: 'd3', coupon_code: 'FUNDADOR', status: 'incomplete', created_at: new Date().toISOString() },   // holding its spot
    { developer_id: 'd4', coupon_code: 'FUNDADOR', status: 'incomplete', created_at: '2020-01-01T00:00:00Z' },    // abandoned
  ];
  const reds2 = [...reds, { code: 'FUNDADOR', tax_id: '80022222-2', developer_id: 'd2', subscription_id: 's2' }];
  assert.equal(foundingSpotsUsed(subs, reds2, 'FUNDADOR'), 3);   // old company, d2, d3
  // two developer accounts of one tax ID (signed up again) = one spot
  const twice = [{ code: 'FUNDADOR', tax_id: '800123456', developer_id: 'x1' }, { code: 'FUNDADOR', tax_id: '80.012.345-6', developer_id: 'x2' }];
  assert.equal(foundingSpotsUsed([], twice, 'FUNDADOR'), 1);
});

test('invoice detail for the admin Earnings page and the Payments page', () => {
  assert.equal(invoiceReason({ billing_reason: 'subscription_create' }), 'first');
  assert.equal(invoiceReason({ billing_reason: 'subscription_cycle' }), 'renewal');
  assert.equal(invoiceReason({ billing_reason: 'subscription_update' }), 'upgrade');
  assert.equal(invoiceReason({ billing_reason: 'manual' }), 'other');
  assert.equal(cardLabel({ brand: 'visa', last4: '4242' }), 'Visa 4242');
  assert.equal(cardLabel({ brand: 'mastercard', last4: '4444' }), 'Mastercard 4444');
  assert.equal(cardLabel(null), null);
  const inv = { id: 'in_1', billing_reason: 'subscription_create', total_discount_amounts: [{ amount: 15960, discount: 'di_1' }], payment_intent: 'pi_123' };
  const row = { plan_code: 'destacado', term_months: 6, coupon_code: 'FUNDADOR' };
  assert.deepEqual(invoiceDetail(inv, row, { meta: { plan: 'destacado', term: '6', coupon: 'FUNDADOR' }, card: { brand: 'visa', last4: '4242' } }), {
    reason: 'first', plan_code: 'destacado', term_months: 6, coupon_code: 'FUNDADOR', discount_usd: 159.6, card: 'Visa 4242', stripe_payment_intent_id: 'pi_123',
  });
  // a renewal without a discount: no coupon on the line; the plan from the subscription's metadata
  // (a scheduled downgrade already points Stripe at the smaller plan)
  const renewal = invoiceDetail({ billing_reason: 'subscription_cycle', payment_intent: { id: 'pi_9' } }, row, { meta: { plan: 'proyecto' } });
  assert.equal(renewal.plan_code, 'proyecto'); assert.equal(renewal.coupon_code, null); assert.equal(renewal.discount_usd, 0); assert.equal(renewal.stripe_payment_intent_id, 'pi_9');
  // without migration 039 the detail columns are dropped
  assert.deepEqual(withoutDetail({ amount_usd: 1, reason: 'first', card: 'Visa 4242', plan_code: 'x' }), { amount_usd: 1 });
  // a Payments page row
  const r = devPaymentRow({ id: 'i1', subscription_id: 's1', kind: 'stripe', status: 'paid', amount_usd: '199.50', paid_at: '2026-12-01T00:00:00Z', reason: 'first', plan_code: 'destacado', term_months: 6, coupon_code: 'FUNDADOR', discount_usd: '159.60', card: 'Visa 4242', pdf_url: 'https://pay.stripe.com/invoice/x/pdf' }, { plans: cfg.plans, subs: [] });
  assert.equal(r.id, 'dev:i1'); assert.equal(r.source, 'developer'); assert.equal(r.plan_name, 'Destacado'); assert.equal(r.amount_usd, 199.5); assert.equal(r.discount_usd, 159.6);
  assert.equal(r.created_at, '2026-12-01T00:00:00Z'); assert.equal(r.url, 'https://pay.stripe.com/invoice/x/pdf'); assert.equal(r.method, 'card');
  const bank = devPaymentRow({ id: 'i2', subscription_id: 's1', kind: 'bank', status: 'open', amount_usd: 125, created_at: '2026-12-16T00:00:00Z', reason: 'upgrade', plan_code: 'destacado' }, { plans: cfg.plans, subs: [{ id: 's1', plan_code: 'proyecto', term_months: 1 }] });
  assert.equal(bank.method, 'bank'); assert.equal(bank.status, 'open'); assert.equal(bank.reason, 'upgrade'); assert.equal(bank.plan_name, 'Destacado'); assert.equal(bank.term_months, 1);
});

test('planQuote: the plan on the subscription\'s own term + coupon (spot already held)', () => {
  const s = sub({ term_months: 6, coupon_code: 'FUNDADOR' });
  const q = planQuote(P('destacado'), termByMonths(cfg, 6), s, { ...cfg.founding, used: 99 });   // sold out now: still applies
  assert.deepEqual(q.schedule.map((x) => x.amount), [64.5, 64.5, 64.5, 116.1, 116.1, 116.1]);
  const noCoupon = planQuote(P('destacado'), termByMonths(cfg, 1), sub(), cfg.founding);
  assert.equal(noCoupon.today, 129);
});
