// "Proyectos en desarrollo" as a Type in the property search (Roland 2026-12-02) — lib/devpack/projectSearch.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchProjects, projectPins, matchProjects, isProjectsType } from '../lib/devpack/projectSearch.js';

const P = (o) => ({ id: o.id, slug: o.id, citySlug: 'asuncion', name: o.name || o.id, city: 'Asunción', zone: o.zone || 'Villa Morra', currency: 'USD', priceFrom: 80000, bedsMin: 1, bedsMax: 3, lat: -25.29, lng: -57.58, photos: ['https://x/1.jpg'], developer: { brand: 'Dev SA' }, stage: 'presale', publishedAt: '2026-12-01', ...o });
const list = [P({ id: 'a', priceFrom: 52800 }), P({ id: 'b', priceFrom: 250000, bedsMax: 2, zone: 'Carmelitas', publishedAt: '2026-12-03' }), P({ id: 'c', currency: 'PYG', priceFrom: 900000000, lat: null, lng: null }), P({ id: 'd', sponsored: true, publishedAt: '2026-11-01' })];

test('the type key', () => { assert.equal(isProjectsType('proyectos'), true); assert.equal(isProjectsType('casa'), false); });

test('one card per development, opening its own page; sponsored first then newest', () => {
  const r = searchProjects(list, {});
  assert.equal(r.count, 4);
  assert.deepEqual(r.listings.map((x) => x.id), ['d', 'b', 'a', 'c']);
  assert.equal(r.listings[0].project, true);
  assert.equal(r.listings[0].href, '/proyectos/asuncion/d');
  assert.equal(r.listings[1].image, 'https://x/1.jpg');
});

test('for sale only, and the search filters apply', () => {
  assert.equal(searchProjects(list, { op: 'alquiler' }).count, 0);
  assert.deepEqual(matchProjects(list, { q: 'carmelitas' }).map((x) => x.id), ['b']);
  assert.deepEqual(matchProjects(list, { beds: '3' }).map((x) => x.id).sort(), ['a', 'c', 'd']);
  assert.deepEqual(matchProjects(list, { priceMax: 100000 }).map((x) => x.id).sort(), ['a', 'd']);   // PYG from-price left out of a US$ band
  assert.deepEqual(matchProjects(list, { n: -25, s: -25.5, e: -57.5, w: -57.7 }).map((x) => x.id).sort(), ['a', 'b', 'd']);
});

test('pins: only located developments, map area not applied', () => {
  const pins = projectPins(list, { n: 0, s: -1, e: 0, w: -1 });
  assert.deepEqual(pins.map((x) => x.id).sort(), ['a', 'b', 'd']);
  assert.equal(pins.find((x) => x.id === 'd').hl, true);
});

test('pages', () => {
  const r = searchProjects(list, { page: 2, pageSize: 3 });
  assert.equal(r.listings.length, 1);
  assert.equal(r.count, 4);
});

test('a local-currency from-price is compared in US$ with the site rate', () => {
  const ids = (r) => matchProjects(list, { priceMax: 150000 }, { rate: r }).map((x) => x.id).sort();
  assert.deepEqual(ids(7300), ['a', 'c', 'd']);   // Gs. 900.000.000 / 7300 ≈ US$ 123k
  assert.deepEqual(ids(null), ['a', 'd']);        // no rate → left out of a price band
  assert.equal(searchProjects(list, {}, { rate: 7300 }).listings.find((x) => x.id === 'c').usd, 123288);
});
