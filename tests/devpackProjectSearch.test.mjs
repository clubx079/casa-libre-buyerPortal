// "Proyectos en desarrollo" as a Type in the property search (Roland 2026-12-02) — lib/devpack/projectSearch.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchProjects, projectPins, matchProjects, isProjectsType } from '../lib/devpack/projectSearch.js';

const P = (o) => ({ id: o.id, slug: o.id, citySlug: 'asuncion', name: o.name || o.id, city: 'Asunción', zone: o.zone || 'Villa Morra', currency: 'USD', priceFrom: 80000, bedsMin: 1, bedsMax: 3, lat: -25.29, lng: -57.58, photos: ['https://x/1.jpg'], developer: { brand: 'Dev SA' }, stage: 'presale', publishedAt: '2026-12-01', ...o });
const list = [P({ id: 'a', priceFrom: 52800 }), P({ id: 'b', priceFrom: 250000, bedsMax: 2, zone: 'Carmelitas', publishedAt: '2026-12-03' }), P({ id: 'c', currency: 'PYG', priceFrom: 900000000, lat: null, lng: null }), P({ id: 'd', sponsored: true, publishedAt: '2026-11-01' })];

test('the type key', () => { assert.equal(isProjectsType('proyectos'), true); assert.equal(isProjectsType('casa'), false); });

test('one card per development, opening its own page; newest first, nobody sponsored without a neighbourhood', () => {
  const r = searchProjects(list, {});
  assert.equal(r.count, 4);
  assert.deepEqual(r.listings.map((x) => x.id), ['b', 'a', 'c', 'd']);
  assert.equal(r.sponsoredCount, 0);
  assert.ok(r.listings.every((x) => x.sponsored === false));
  assert.equal(r.listings[0].project, true);
  assert.equal(r.listings[0].href, '/proyectos/asuncion/b');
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
  assert.equal(pins.find((x) => x.id === 'd').hl, false);   // a paid plan alone is not a sponsor of every search
  assert.equal(projectPins([{ ...list[0], logoPin: true }], {})[0].hl, true);   // the logo pin is highlighted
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

// Roland's zone priority: a neighbourhood search puts up to 3 developments that sponsor it first
test('neighbourhood search: up to 3 sponsors first, labelled, wherever they are built', () => {
  const S = (id, zones, o = {}) => P({ id, developer: { id: 'dev-' + id, brand: 'Dev ' + id }, sponsorZones: zones, sponsorSince: o.since || '2026-11-0' + (o.n || 1), zone: o.zone || 'Lambaré', lat: -25.34, lng: -57.6, ...o });
  const all = [
    P({ id: 'org1', zone: 'Villa Morra', publishedAt: '2026-12-05' }),
    P({ id: 'org2', zone: 'Villa Morra', publishedAt: '2026-12-04' }),
    S('s1', ['Villa Morra'], { n: 1 }), S('s2', ['villa morra'], { n: 2 }), S('s3', ['Villa Morra'], { n: 3 }), S('s4', ['Villa Morra'], { n: 4 }),
    S('other', ['Carmelitas'], { n: 5 }),
  ];
  const r = searchProjects(all, { q: 'villa morra' }, { zone: 'villa morra', seed: 0 });
  assert.deepEqual(r.listings.slice(0, 3).map((x) => x.id), ['s1', 's2', 's3']);   // max 3, built in Lambaré but sponsoring Villa Morra
  assert.ok(r.listings.slice(0, 3).every((x) => x.sponsored));
  assert.deepEqual(r.listings.slice(3).map((x) => x.id), ['org1', 'org2']);       // organic results follow, unlabelled
  assert.ok(r.listings.slice(3).every((x) => !x.sponsored));
  assert.equal(r.sponsoredCount, 3);
  // more than 3 sponsors: they take turns over time
  assert.deepEqual(searchProjects(all, { q: 'villa morra' }, { zone: 'villa morra', seed: 1 }).listings.slice(0, 3).map((x) => x.id), ['s2', 's3', 's4']);
  // another neighbourhood: only its own sponsor
  assert.deepEqual(searchProjects(all, {}, { zone: 'carmelitas' }).listings.filter((x) => x.sponsored).map((x) => x.id), ['other']);
  // the buyer's other filters still apply to sponsors; renting shows none
  assert.equal(searchProjects(all.map((x) => (x.id === 's1' ? { ...x, bedsMax: 1 } : x)), { beds: '3' }, { zone: 'villa morra' }).listings.filter((x) => x.sponsored).some((x) => x.id === 's1'), false);
  assert.equal(searchProjects(all, { op: 'alquiler' }, { zone: 'villa morra' }).count, 0);
  // a sponsor that also matches organically is shown once
  const both = [...all, P({ id: 'both', zone: 'Villa Morra', sponsorZones: ['Villa Morra'], sponsorSince: '2026-10-01' })];
  const ids = searchProjects(both, { q: 'villa morra' }, { zone: 'villa morra' }).listings.map((x) => x.id);
  assert.equal(ids.filter((x) => x === 'both').length, 1);
  assert.equal(ids[0], 'both');
  // pins: sponsors are highlighted
  assert.ok(projectPins(all, { q: 'villa morra' }, { zone: 'villa morra' }).filter((x) => x.sponsored).every((x) => x.hl));
});

test('neighbourhood sponsors: one slot per developer (the zone is bought per plan)', () => {
  const D = (id, brand, o = {}) => P({ id, developer: { id: brand, brand }, sponsorZones: ['Villa Morra'], sponsorSince: '2026-11-01', ...o });
  const all = [D('a1', 'A', { zone: 'Lambaré', publishedAt: '2026-12-06' }), D('a2', 'A', { zone: 'Villa Morra', publishedAt: '2026-11-20' }), D('a3', 'A', { zone: 'Lambaré' }), D('b1', 'B', { sponsorSince: '2026-11-02' })];
  const top = searchProjects(all, {}, { zone: 'villa morra' }).listings.filter((x) => x.sponsored).map((x) => x.id);
  assert.deepEqual(top, ['a2', 'b1']);   // developer A's project in Villa Morra, then developer B
});
