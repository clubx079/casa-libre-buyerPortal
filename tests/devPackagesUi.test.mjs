import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quote, scheduleRanges } from '../lib/devPricing.js';
import { parseUnitsCsv, CSV_TEMPLATE } from '../lib/devCsv.js';
import { DEFAULT_PLANS as PLANS, DEFAULT_PREPAY as PREPAY, DEFAULT_FOUNDING } from '../lib/devpack/core.js';

const FOUNDING = { ...DEFAULT_FOUNDING, used: 3 };

const plan = (c) => PLANS.find((p) => p.code === c);
const term = (m) => PREPAY.find((p) => p.months === m);

test('Destacado monthly with FUNDADOR is invalid (needs 6 months)', () => {
  const q = quote(plan('destacado'), term(1), 'fundador', FOUNDING);
  assert.equal(q.valid, false);
  assert.equal(q.error, 'needsTerm');
});

test('Destacado 6 months with FUNDADOR: first month US$199.50', () => {
  const q = quote(plan('destacado'), term(6), 'FUNDADOR', FOUNDING);
  assert.equal(q.valid, true);
  assert.equal(q.today, 199.5);
  assert.deepEqual(q.schedule.map((r) => r.amount), [199.5, 199.5, 199.5, 359.1, 359.1, 359.1]);
  assert.equal(q.total, 1675.8);
  assert.equal(scheduleRanges(q.schedule).length, 2);
});

test('no coupon: term discount applies every month; minimum term respected', () => {
  assert.equal(quote(plan('destacado'), term(12), '', FOUNDING).today, 339.15);
  assert.equal(quote(plan('destacado'), term(1), '', FOUNDING).schedule.length, 3);
  assert.equal(quote(plan('proyecto'), term(1), '', FOUNDING).today, 149);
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
