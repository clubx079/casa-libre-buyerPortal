// Project photos as ONE list (owner 2026-12-07): older renders join the photos, the first is the
// thumbnail, an adjusted photo takes the place of the one it came from, a new thumbnail goes first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allMedia, orderedMedia, placeMedia, MAX_MEDIA } from '../lib/devpack/mediaOrder.js';

const p = { photos: [{ url: 'a', key: 'ka' }, { url: 'b', key: 'kb' }], renders: [{ url: 'r1', key: 'kr' }, 'r2'] };
const urls = (m) => m.photos.map((x) => (typeof x === 'string' ? x : x.url));

test('one list: photos then older renders', () => {
  assert.deepEqual(allMedia(p).map((x) => (typeof x === 'string' ? x : x.url)), ['a', 'b', 'r1', 'r2']);
  assert.deepEqual(allMedia({}), []);
  assert.equal(MAX_MEDIA, 50);
});

test('reorder: a render can become the thumbnail; renders move into photos', () => {
  const m = orderedMedia(p, ['r1', 'a', 'b', 'r2']);
  assert.deepEqual(urls(m), ['r1', 'a', 'b', 'r2']);
  assert.deepEqual(m.renders, []);
  // urls left out keep their order after the others
  assert.deepEqual(urls(orderedMedia(p, ['b'])), ['b', 'a', 'r1', 'r2']);
});

test('adjusted photo replaces the original in place; new thumbnail goes first; new photo goes last', () => {
  const n = { url: 'n', key: 'kn' };
  assert.deepEqual(urls(placeMedia(p, n, { replace: 'b' })), ['a', 'n', 'r1', 'r2']);
  assert.deepEqual(urls(placeMedia(p, n, { replace: 'r2', cover: true })), ['n', 'a', 'b', 'r1']);
  assert.deepEqual(urls(placeMedia(p, n, { cover: true })), ['n', 'a', 'b', 'r1', 'r2']);
  assert.deepEqual(urls(placeMedia(p, n)), ['a', 'b', 'r1', 'r2', 'n']);
  assert.equal(placeMedia(p, n, { replace: 'missing' }), null);
});

// Identical units on the project page: shown once with ×N (owner 2026-12-07).
import { groupUnits } from '../lib/devpack/view.js';
test('identical units are grouped with a count and their unit numbers', () => {
  const u = (label, price, extra = {}) => ({ id: label, label, type: 'Departamento', beds: 0, baths: 1, m2: 30.75, price, currency: 'USD', availability: 'available', ...extra });
  const g = groupUnits([u('D-F06', 73890), u('H-F08', 76890), u('G-F08', 76890), u('D-F24', 79890), u('H-F15', 79890), u('X-1', 76890, { availability: 'sold' })]);
  assert.deepEqual(g.map((x) => [x.price, x.count, x.labels.join(',')]), [[73890, 1, 'D-F06'], [76890, 2, 'H-F08,G-F08'], [79890, 2, 'D-F24,H-F15'], [76890, 1, 'X-1']]);
  assert.equal(g[1].id, 'H-F08');   // "Ask" asks about the first unit of the group
});
