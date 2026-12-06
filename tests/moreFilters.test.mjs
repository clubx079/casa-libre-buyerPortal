// The search's "More filters" (Roland 2026-12-02) — lib/moreFilters.js + the developments' own filters
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MORE_DEFAULTS, moreParams, moreCount, optLabel, MORE_OPTIONS, txt } from '../lib/moreFilters.js';
import { matchProjects } from '../lib/devpack/projectSearch.js';

test('nothing set → no params, count 0', () => {
  assert.deepEqual(moreParams(MORE_DEFAULTS), {});
  assert.equal(moreCount(MORE_DEFAULTS), 0);
});

test('listing filters → search params', () => {
  const m = { ...MORE_DEFAULTS, verified: true, photos: true, baths: '2', parking: '1', size: 'm', days: '7', seller: 'owner' };
  assert.deepEqual(moreParams(m), { verified: '1', photos: '1', baths: '2', parking: '1', areaMin: 60, areaMax: 120, days: '7', seller: 'owner' });
  assert.equal(moreCount(m), 7);
  assert.equal(moreCount(m, { height: 'h3' }), 8);   // zoning counts on the button too
});

test('size bands: small has no minimum, extra-large no maximum', () => {
  assert.deepEqual(moreParams({ ...MORE_DEFAULTS, size: 's' }), { areaMax: 60 });
  assert.deepEqual(moreParams({ ...MORE_DEFAULTS, size: 'xl' }), { areaMin: 250 });
});

test('developments mode: only stage + delivery are sent and counted', () => {
  const m = { ...MORE_DEFAULTS, verified: true, baths: '3', stage: 'presale', delivery: '2028+' };
  assert.deepEqual(moreParams(m, { projects: true }), { stage: 'presale', delivery: '2028+' });
  assert.equal(moreCount(m, { projects: true, height: 'h3' }), 2);
});

test('labels exist in every language', () => {
  for (const lang of ['es', 'en', 'pt']) {
    assert.equal(txt('button', lang).length > 0, true);
    for (const k of Object.keys(MORE_OPTIONS)) for (const o of MORE_OPTIONS[k]) assert.equal(typeof optLabel(o, lang), 'string');
  }
  assert.equal(txt('clear', 'en'), 'Clear all');
});

test('developments: stage, delivery year and developer filters', () => {
  const list = [
    { id: 'a', stage: 'presale', delivery: '2026-11', developer: { brand: 'Ñandú Obras' } },
    { id: 'b', stage: 'construction', delivery: '2027-03', developer: { brand: 'Otra' } },
    { id: 'c', stage: 'ready', delivery: '2029-01', developer: { brand: 'Otra' } },
    { id: 'd', stage: 'presale', delivery: null, developer: null },
  ];
  const ids = (p) => matchProjects(list, p).map((x) => x.id);
  assert.deepEqual(ids({ stage: 'presale' }), ['a', 'd']);
  assert.deepEqual(ids({ delivery: '2027' }), ['b']);
  assert.deepEqual(ids({ delivery: '2028+' }), ['c']);
  assert.deepEqual(ids({ developer: 'nandu obras' }), ['a']);
});

test('bedrooms live in the Filters panel too (listings and developments)', () => {
  const m = { ...MORE_DEFAULTS, beds: '3' };
  assert.deepEqual(moreParams(m), { beds: '3' });
  assert.deepEqual(moreParams(m, { projects: true }), { beds: '3' });
  assert.equal(moreCount(m), 1);
  assert.equal(moreCount(m, { projects: true }), 1);
});

test('a draft preview swaps the applied panel filters for the draft ones', async () => {
  const { MORE_PARAM_KEYS } = await import('../lib/moreFilters.js');
  const applied = { op: 'venta', q: 'centro', beds: '2', verified: '1', height: 'h3', page: 1 };
  const out = { ...applied };
  for (const k of MORE_PARAM_KEYS) delete out[k];
  Object.assign(out, moreParams({ ...MORE_DEFAULTS, baths: '2' }));
  assert.deepEqual(out, { op: 'venta', q: 'centro', page: 1, baths: '2' });
});
