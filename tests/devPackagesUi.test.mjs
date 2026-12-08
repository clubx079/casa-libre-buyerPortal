import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quote, scheduleRanges } from '../lib/devPricing.js';
import { parseUnitsCsv, CSV_TEMPLATE } from '../lib/devCsv.js';
import { priceRange } from '../lib/devpack/view.js';
import { DEFAULT_PLANS as PLANS, DEFAULT_PREPAY as PREPAY, DEFAULT_FOUNDING } from '../lib/devpack/core.js';

const FOUNDING = { ...DEFAULT_FOUNDING, used: 3 };

const plan = (c) => PLANS.find((p) => p.code === c);
const term = (m) => PREPAY.find((p) => p.months === m);

// Roland's acceptance check, on his 24 Nov pricing (Destacado US$129): with FUNDADOR it "starts at
// US$64.50 a month".
test('Destacado monthly with FUNDADOR: charged US$64.50 today, 6-month commitment billed monthly (Roland)', () => {
  const q = quote(plan('destacado'), term(1), 'fundador', FOUNDING);
  assert.equal(q.valid, true);
  assert.equal(q.today, 64.5);
  assert.equal(q.upfront, false);
  assert.equal(q.billingMonths, 1);
  assert.equal(q.commitMonths, 6);   // "It needs a 6-month term"
  assert.deepEqual(q.schedule.map((r) => r.amount), [64.5, 64.5, 64.5, 129, 129, 129]);
  assert.equal(q.total, 580.5);
  // without the coupon Destacado monthly keeps its own 3-month minimum
  assert.equal(quote(plan('destacado'), term(1), '', FOUNDING).commitMonths, 3);
});

test('Destacado 6 months with FUNDADOR: charged up front, 3 x 64.50 + 3 x 116.10 today (Roland)', () => {
  const q = quote(plan('destacado'), term(6), 'FUNDADOR', FOUNDING);
  assert.equal(q.valid, true);
  assert.equal(q.upfront, true);
  assert.equal(q.billingMonths, 6);
  assert.equal(q.today, 541.8);
  assert.equal(q.periodPrice, 696.6);   // every 6 months after that: 6 x 116.10
  assert.deepEqual(q.schedule.map((r) => r.amount), [64.5, 64.5, 64.5, 116.1, 116.1, 116.1]);
  assert.equal(q.total, 541.8);
  assert.equal(scheduleRanges(q.schedule).length, 2);
});

test('no coupon: a 6 / 12-month term is charged up front at the term price; monthly = one month', () => {
  const y = quote(plan('destacado'), term(12), '', FOUNDING);
  assert.equal(y.termPrice, 109.65);
  assert.equal(y.today, 1315.8);          // 12 x 109.65, up front
  assert.equal(y.periodPrice, 1315.8);    // renews every 12 months
  assert.equal(quote(plan('destacado'), term(6), '', FOUNDING).today, 696.6);
  const m = quote(plan('destacado'), term(1), '', FOUNDING);
  assert.equal(m.schedule.length, 3);     // 3-month minimum, billed month by month
  assert.equal(m.today, 129);
  assert.equal(m.upfront, false);
  assert.equal(quote(plan('proyecto'), term(1), '', FOUNDING).today, 49);
  assert.equal(quote(plan('lanzamiento'), term(6), '', FOUNDING).error, 'unavailable');
  assert.equal(quote(plan('destacado'), term(6), 'XYZ', FOUNDING).error, 'unknown');
});

test('CSV import: template parses, bad rows flagged', () => {
  const ok = parseUnitsCsv(CSV_TEMPLATE);
  assert.equal(ok.error, null);
  assert.equal(ok.rows.length, 2);
  assert.ok(ok.rows.every((r) => r.errors.length === 0));
  assert.equal(ok.rows[1].unit.availability, 'reserved');
  const bad = parseUnitsCsv('Tipo;Dormitorios;Baños;M2;Precio;Disponibilidad\nDepto;dos;1;40;"300.000.000";vendida\n;1;1;0;;quizas');
  assert.deepEqual(bad.rows[0].errors, ['dormitorios']);
  assert.equal(bad.rows[0].unit.price, 300000000);
  assert.deepEqual(bad.rows[1].errors, ['tipo', 'm2', 'precio', 'disponibilidad']);
  assert.equal(parseUnitsCsv('a,b\n1,2').error, 'header');
});

test('CSV import: optional currency column (moneda)', () => {
  const r = parseUnitsCsv(CSV_TEMPLATE);
  assert.equal(r.rows[0].unit.currency, 'USD');
  assert.equal(r.rows[1].unit.currency, 'PYG');
  const old = parseUnitsCsv('tipo,dormitorios,baños,m2,precio,disponibilidad\nCasa,3,2,120,900000000,disponible');
  assert.equal(old.rows[0].unit.currency, undefined);   // no column → the project's currency, as before
  const us = parseUnitsCsv('tipo,dormitorios,baños,m2,precio,moneda,disponibilidad\nCasa,3,2,120,90000,US$,disponible\nCasa,3,2,120,90000,dolares,disponible\nCasa,3,2,120,90000,xx,disponible');
  assert.equal(us.rows[0].unit.currency, 'USD');
  assert.equal(us.rows[1].unit.currency, 'USD');
  assert.deepEqual(us.rows[2].errors, ['moneda']);
});

test('project price range: one currency keeps it, mixed currencies use US$', () => {
  assert.deepEqual(priceRange([]), { price_from: null, price_to: null });
  assert.deepEqual(priceRange([{ price: 90000, currency: 'USD' }, { price: 120000, currency: 'usd' }]), { price_from: 90000, price_to: 120000, currency: 'USD' });
  assert.deepEqual(priceRange([{ price: 700000000, currency: 'PYG' }, { price: 900000000, currency: 'PYG' }]), { price_from: 700000000, price_to: 900000000, currency: 'PYG' });
  assert.deepEqual(priceRange([{ price: 90000, currency: 'USD', price_usd: 90000 }, { price: 730000000, currency: 'PYG', price_usd: 100000 }]), { price_from: 90000, price_to: 100000, currency: 'USD' });
});

test('studios count (owner 2026-12-08): optional CSV column, read back and grouped', async () => {
  const { unitView, groupUnits, withStudios } = await import('../lib/devpack/view.js');
  assert.deepEqual(withStudios([{ id: 1, raw_data: { studios: 2, project_id: 'p' } }, { id: 2, raw_data: null }]), [{ id: 1, studios: 2 }, { id: 2, studios: 0 }]);
  const old = parseUnitsCsv('tipo,dormitorios,baños,m2,precio,disponibilidad\nCasa,3,2,120,900000000,disponible');
  assert.equal(old.rows[0].unit.studios, 0);
  const csv = parseUnitsCsv('tipo,dormitorios,baños,estudios,m2,precio,disponibilidad\nCasa,3,2,1,120,900000000,disponible\nCasa,3,2,,120,900000000,disponible\nCasa,3,2,x,120,900000000,disponible');
  assert.deepEqual(csv.rows.map((r) => r.unit.studios), [1, 0, NaN]);
  assert.deepEqual(csv.rows[2].errors, ['estudios']);
  const a = unitView({ id: 1, bedrooms: 2, bathrooms: 1, studios: 1, price: 5, covered_area: 50 });
  const b = unitView({ id: 2, bedrooms: 2, bathrooms: 1, studios: null, price: 5, covered_area: 50 });
  assert.equal(a.studios, 1); assert.equal(b.studios, 0);
  assert.equal(groupUnits([a, b]).length, 2);
});
