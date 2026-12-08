// "Proyectos en desarrollo" as a Type in the property search (Roland 2026-12-02) — lib/devpack/projectSearch.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchProjects, projectPins, matchProjects, isProjectsType, projectRow, inPlace } from '../lib/devpack/projectSearch.js';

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
  assert.equal(projectPins([{ ...list[0], logoPin: true }], {})[0].hl, false);   // only sponsored pins get the star (owner 2026-12-07)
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
// (owner 2026-12-07: only developments inside the searched neighbourhood, sponsors included)
const VM = { name: 'Villa Morra', kind: 'barrio', ring: [[-57.60, -25.30], [-57.56, -25.30], [-57.56, -25.28], [-57.60, -25.28]] };   // [lng, lat]
test('neighbourhood search: up to 3 sponsors first, labelled; nothing outside the outline', () => {
  const S = (id, o = {}) => P({ id, developer: { id: 'dev-' + id, brand: 'Dev ' + id }, sponsorZones: ['Villa Morra'], sponsorSince: '2026-11-0' + (o.n || 1), zone: 'Villa Morra', lat: -25.29, lng: -57.58, ...o });
  const all = [
    P({ id: 'org1', publishedAt: '2026-12-05' }),
    P({ id: 'org2', publishedAt: '2026-12-04' }),
    S('s1', { n: 1 }), S('s2', { n: 2 }), S('s3', { n: 3 }), S('s4', { n: 4 }),
    S('far', { n: 0, zone: 'Isla Bogado', city: 'Luque', lat: -25.25, lng: -57.48 }),   // paid for Villa Morra, built in Luque
    P({ id: 'farOrg', zone: 'Recoleta', name: 'Villa Morra Flats', lat: -25.31, lng: -57.59 }),   // name says Villa Morra, built outside
    P({ id: 'edge', zone: 'Villa Morra', lat: -25.40, lng: -57.70 }),   // pin a bit off, but its neighbourhood is Villa Morra
    S('other', { n: 5, sponsorZones: ['Carmelitas'], zone: 'Carmelitas', lat: -25.27, lng: -57.57 }),
    P({ id: 'nextDoor', zone: 'Manorá', lat: -25.29, lng: -57.57 }),   // inside the rough outline, but its neighbourhood is Manorá
    P({ id: 'noZone', zone: null, lat: -25.29, lng: -57.59 }),         // no neighbourhood: the outline decides
  ];
  const r = searchProjects(all, { q: 'Villa Morra', place: 'x' }, { zone: 'villa morra', area: VM, seed: 0 });
  assert.deepEqual(r.listings.slice(0, 3).map((x) => x.id), ['s1', 's2', 's3']);
  assert.ok(r.listings.slice(0, 3).every((x) => x.sponsored && x.hl));
  const ids = r.listings.map((x) => x.id);
  assert.ok(!ids.includes('far') && !ids.includes('farOrg') && !ids.includes('other'));   // nothing outside Villa Morra
  assert.ok(!ids.includes('nextDoor'));   // another neighbourhood, even inside the outline (owner 2026-12-08)
  assert.ok(ids.includes('edge') && ids.includes('noZone'));
  assert.ok(r.listings.slice(3).every((x) => !x.sponsored && !x.hl));   // normal pins: no star
  assert.equal(r.sponsoredCount, 3);
  // more than 3 sponsors: they take turns over time
  assert.deepEqual(searchProjects(all, { place: 'x' }, { zone: 'villa morra', area: VM, seed: 1 }).listings.slice(0, 3).map((x) => x.id), ['s2', 's3', 's4']);
  // the buyer's other filters still apply to sponsors; renting shows none
  assert.equal(searchProjects(all.map((x) => (x.id === 's1' ? { ...x, bedsMax: 1 } : x)), { beds: '3', place: 'x' }, { zone: 'villa morra', area: VM }).listings.filter((x) => x.sponsored).some((x) => x.id === 's1'), false);
  assert.equal(searchProjects(all, { op: 'alquiler' }, { zone: 'villa morra', area: VM }).count, 0);
  // pins follow the same rule
  const pins = projectPins(all, { place: 'x' }, { zone: 'villa morra', area: VM });
  assert.ok(!pins.some((x) => x.id === 'far'));
  assert.deepEqual(pins.filter((x) => x.hl).map((x) => x.id).sort(), ['s1', 's2', 's3']);
});

test('neighbourhood sponsors: one slot per developer (the zone is bought per plan)', () => {
  const D = (id, brand, o = {}) => P({ id, developer: { id: brand, brand }, sponsorZones: ['Villa Morra'], sponsorSince: '2026-11-01', ...o });
  const all = [D('a1', 'A', { zone: 'Lambaré', publishedAt: '2026-12-06' }), D('a2', 'A', { zone: 'Villa Morra', publishedAt: '2026-11-20' }), D('a3', 'A', { zone: 'Lambaré' }), D('b1', 'B', { sponsorSince: '2026-11-02' })];
  const top = searchProjects(all, {}, { zone: 'villa morra' }).listings.filter((x) => x.sponsored).map((x) => x.id);
  assert.deepEqual(top, ['a2', 'b1']);   // developer A's project in Villa Morra, then developer B
});

test('prices read like ordinary listings: US$ main price + local-currency sub line, both ways', () => {
  const gs = projectRow({ id: 'g', name: 'G', priceFrom: 7_400_000_000, currency: 'PYG' }, 7400);
  assert.equal(gs.usd, 1_000_000);
  assert.equal(gs.pyg, 7_400_000_000);
  const us = projectRow({ id: 'u', name: 'U', priceFrom: 152_000, currency: 'USD' }, 7400);
  assert.equal(us.usd, 152_000);
  assert.equal(us.pyg, 1_124_800_000);
  const noRate = projectRow({ id: 'n', name: 'N', priceFrom: 152_000, currency: 'USD' }, null);
  assert.equal(noRate.usd, 152_000);
  assert.equal(noRate.pyg, null);
  const none = projectRow({ id: 'x', name: 'X' }, 7400);
  assert.equal(none.usd, null);
  assert.equal(none.pyg, null);
});

test('neighbourhood / city outlines are rough: the development own neighbourhood or city decides', () => {
  const ring = [[-57.60, -25.30], [-57.56, -25.30], [-57.56, -25.28], [-57.60, -25.28]];
  const VMb = { name: 'Villa Morra', kind: 'barrio', ring };
  assert.equal(inPlace({ zone: 'Villa  Morra', lat: -25.29, lng: -57.58 }, VMb), true);
  assert.equal(inPlace({ zone: 'Manorá', lat: -25.29, lng: -57.58 }, VMb), false);
  assert.equal(inPlace({ zone: 'villa morra', lat: -25.50, lng: -57.90 }, VMb), true);
  assert.equal(inPlace({ zone: '', lat: -25.29, lng: -57.58 }, VMb), true);
  assert.equal(inPlace({ zone: '', lat: -25.50, lng: -57.90 }, VMb), false);
  const ASU = { name: 'Asunción', kind: 'city', ring };
  assert.equal(inPlace({ city: 'Asuncion', zone: 'Manorá', lat: -25.9, lng: -57.9 }, ASU), true);
  assert.equal(inPlace({ city: 'Luque', lat: -25.29, lng: -57.58 }, ASU), false);
  assert.equal(inPlace({ city: '', lat: -25.29, lng: -57.58 }, ASU), true);
});
