// Everything the developer pays comes from the admin's "Plans, prices & coupons" page
// (dev_package_config): plan prices, the 6 / 12-month discounts and the coupon (code, % off, months,
// minimum term, spots, on/off). Here: a row as the admin saves it → the website's prices + coupon.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, planByCode, termByMonths } from '../lib/devpack/core.js';
import { quote } from '../lib/devPricing.js';

// what the admin saved: new prices, 20 % / 30 % terms, coupon renamed SOCIO (40 % off, 2 months, from 6 months, 5 spots)
const ROW = {
  mode: 'on',
  plans: [
    { code: 'proyecto', name: 'Proyecto', priceUsd: 200, minMonths: 1, maxProjects: 2, maxUnits: 60, maxWhatsapp: 2, zones: 0, active: true },
    { code: 'destacado', name: 'Destacado', priceUsd: 500, minMonths: 3, maxProjects: 4, maxUnits: 150, maxWhatsapp: 3, zones: 1, active: true },
    { code: 'lanzamiento', name: 'Lanzamiento', priceUsd: 999, minMonths: 3, active: false, comingSoon: true },
  ],
  prepay: [{ months: 1, pct: 0 }, { months: 6, pct: 20 }, { months: 12, pct: 30 }],
  founding: { code: 'socio', pct: 40, months: 2, minTerm: 6, perCountry: 5, badgeMonths: 12, active: true },
};
const cfg = normalizeConfig(ROW);
const F = (used = 0) => ({ ...cfg.founding, used });
const Q = (plan, months, code = '', f = F()) => quote(planByCode(cfg, plan), termByMonths(cfg, months), code, f);

test('admin prices and limits reach the website', () => {
  assert.equal(planByCode(cfg, 'proyecto').priceUsd, 200);
  assert.equal(planByCode(cfg, 'proyecto').maxProjects, 2);
  assert.equal(planByCode(cfg, 'destacado').maxProjects, 4);
  assert.equal(cfg.founding.code, 'SOCIO');   // codes are kept upper-case
});

test('admin 6 / 12-month discounts: charged up front for the whole term', () => {
  assert.deepEqual(cfg.prepay.map((t) => [t.months, t.pct]), [[1, 0], [6, 20], [12, 30]]);
  const m = Q('proyecto', 1);
  assert.equal(m.today, 200); assert.equal(m.upfront, false);
  const six = Q('proyecto', 6);
  assert.equal(six.termPrice, 160); assert.equal(six.today, 960); assert.equal(six.periodPrice, 960);
  const year = Q('destacado', 12);
  assert.equal(year.termPrice, 350); assert.equal(year.today, 4200); assert.equal(year.periodPrice, 4200);
});

test('coupon: the admin code works, typed in any case, on the first up-front charge', () => {
  const q = Q('destacado', 6, ' socio ');
  assert.equal(q.valid, true);
  // months 1-2 at 40 % off the list (300), months 3-6 at the 6-month price (400)
  assert.deepEqual(q.schedule.map((r) => r.amount), [300, 300, 400, 400, 400, 400]);
  assert.equal(q.today, 2200);
  assert.equal(q.periodPrice, 2400);   // the next 6 months: no coupon
});

test('coupon errors: wrong code, old code, spots gone, coupon switched off', () => {
  assert.equal(Q('destacado', 6, 'FUNDADOR').error, 'unknown');   // renamed in the admin
  assert.equal(Q('destacado', 6, 'NOPE').error, 'unknown');
  assert.equal(Q('proyecto', 1, 'SOCIO').valid, true);   // monthly is fine: the coupon's minimum term becomes the commitment
  assert.equal(Q('proyecto', 1, 'SOCIO').commitMonths >= 6, true);
  assert.equal(Q('destacado', 6, 'SOCIO', F(5)).error, 'soldOut');
  // switched off in the admin: the website passes no coupon config → unknown
  const off = normalizeConfig({ ...ROW, founding: { ...ROW.founding, active: false } });
  assert.equal(off.founding.active, false);
  assert.equal(quote(planByCode(off, 'destacado'), termByMonths(off, 6), 'SOCIO', off.founding.active ? off.founding : null).error, 'unknown');
});

test('coupon from 1 month (admin min. term 1): monthly gets it month by month', () => {
  const c = normalizeConfig({ ...ROW, founding: { ...ROW.founding, minTerm: 1 } });
  const q = quote(planByCode(c, 'proyecto'), termByMonths(c, 1), 'SOCIO', { ...c.founding, used: 0 });
  assert.equal(q.valid, true);
  assert.equal(q.today, 120);   // month 1: 200 − 40 %
  assert.equal(q.schedule.length, 1);
});

test('a coupon longer than the up-front charge only covers the months that charge pays for', () => {
  const c = normalizeConfig({ ...ROW, founding: { ...ROW.founding, months: 9 } });
  const q = quote(planByCode(c, 'destacado'), termByMonths(c, 6), 'SOCIO', { ...c.founding, used: 0 });
  assert.equal(q.today, 1800);        // 6 × 300: the whole first charge discounted
  assert.equal(q.periodPrice, 2400);  // what the next charge is: matches the one-time Stripe coupon
});
