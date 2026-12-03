// Property-page ads: which ad shows on which listing, when (lib/ads/core.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { norm, localParts, inHours, inDates, onDay, areaMatches, adCheck, pickAd, adHref, publicAd, FALLBACK_ADS, isUuid } from '../lib/ads/core.js';

const TZ = 'America/Asuncion';
// Wednesday 2026-12-02 15:30 in Asunción (UTC-3) = 18:30 UTC
const WED_1530 = Date.parse('2026-12-02T18:30:00Z');
const base = { id: 'a1', status: 'active', priority: 0, placements: ['sidebar', 'mobile'], target_mode: 'all', target_areas: [], days_of_week: [], hour_from: null, hour_to: null, starts_on: null, ends_on: null, title: 'T', link_url: '/x', advertiser: 'Acme' };
const villaMorra = { id: 'p1', city: 'Asunción', barrio: 'Villa Morra' };

test('localParts uses the country time zone', () => {
  assert.deepEqual(localParts(WED_1530, TZ), { date: '2026-12-02', weekday: 3, hour: 15 });
  assert.deepEqual(localParts(Date.parse('2026-12-03T02:00:00Z'), TZ), { date: '2026-12-02', weekday: 3, hour: 23 });
});

test('hours: all day, window, past midnight', () => {
  assert.equal(inHours(null, null, 3), true);
  assert.equal(inHours(8, 20, 15), true);
  assert.equal(inHours(8, 20, 20), false);
  assert.equal(inHours(8, 20, 7), false);
  assert.equal(inHours(22, 6, 23), true);
  assert.equal(inHours(22, 6, 3), true);
  assert.equal(inHours(22, 6, 12), false);
  assert.equal(inHours(8, null, 23), true);   // from 8 to midnight
  assert.equal(inHours(0, 0, 5), true);
});

test('dates and weekdays', () => {
  assert.equal(inDates(null, null, '2026-12-02'), true);
  assert.equal(inDates('2026-12-01', '2026-12-31', '2026-12-02'), true);
  assert.equal(inDates('2026-12-03', null, '2026-12-02'), false);
  assert.equal(inDates(null, '2026-12-01', '2026-12-02'), false);
  assert.equal(inDates('2026-12-02', '2026-12-02', '2026-12-02'), true);
  assert.equal(onDay([], 3), true);
  assert.equal(onDay([1, 3, 5], 3), true);
  assert.equal(onDay([0, 6], 3), false);
});

test('areas: neighbourhood, whole city, accents and case', () => {
  assert.equal(norm('  Asunción  '), 'asuncion');
  assert.equal(areaMatches([{ city: 'asuncion', barrio: 'VILLA MORRA' }], villaMorra), true);
  assert.equal(areaMatches([{ city: 'Asunción', barrio: '' }], villaMorra), true);
  assert.equal(areaMatches([{ city: 'Asunción', barrio: 'Recoleta' }], villaMorra), false);
  assert.equal(areaMatches([{ city: 'Luque', barrio: 'Villa Morra' }], villaMorra), false);
  assert.equal(areaMatches([{ city: '', barrio: 'Villa Morra' }], villaMorra), true);
  assert.equal(areaMatches([{}], villaMorra), false);
  assert.equal(areaMatches([], villaMorra), false);
});

test('adCheck: every rule must pass', () => {
  const ctx = { placement: 'sidebar', listing: villaMorra, now: WED_1530, tz: TZ };
  assert.equal(adCheck(base, ctx).ok, true);
  assert.equal(adCheck({ ...base, status: 'paused' }, ctx).checks.active, false);
  assert.equal(adCheck({ ...base, placements: ['mobile'] }, ctx).checks.placement, false);
  assert.equal(adCheck({ ...base, days_of_week: [0, 6] }, ctx).checks.day, false);
  assert.equal(adCheck({ ...base, hour_from: 18, hour_to: 22 }, ctx).checks.hours, false);
  assert.equal(adCheck({ ...base, ends_on: '2026-12-01' }, ctx).checks.dates, false);
  assert.equal(adCheck({ ...base, target_mode: 'areas', target_areas: [{ city: 'Asunción', barrio: 'Recoleta' }] }, ctx).checks.area, false);
  assert.equal(adCheck({ ...base, target_mode: 'areas', target_areas: [{ city: 'Asunción', barrio: 'Recoleta' }, { city: 'Asunción', barrio: 'Villa Morra' }] }, ctx).ok, true);
});

test('pickAd: priority wins, ties rotate but stay stable for a listing', () => {
  const ctx = { placement: 'mobile', listing: villaMorra, now: WED_1530, tz: TZ };
  const ads = [{ ...base, id: 'low' }, { ...base, id: 'high', priority: 5 }];
  assert.equal(pickAd(ads, ctx).id, 'high');
  const ties = [{ ...base, id: 'x' }, { ...base, id: 'y' }, { ...base, id: 'z' }];
  assert.equal(pickAd(ties, ctx).id, pickAd([...ties].reverse(), ctx).id);
  const seen = new Set(Array.from({ length: 40 }, (_, i) => pickAd(ties, { ...ctx, listing: { ...villaMorra, id: `p${i}` } }).id));
  assert.equal(seen.size, 3);
  assert.equal(pickAd([{ ...base, status: 'paused' }], ctx), null);
  assert.equal(pickAd([], ctx), null);
});

test('adHref adds UTM tags, keeps the admin\'s own, refuses bad links', () => {
  assert.equal(adHref({ ...base, advertiser: 'Casa Limpia', link_url: '/casa-limpia' }, 'sidebar'), '/casa-limpia?utm_source=casa-libre&utm_medium=property_ad&utm_campaign=casa_limpia&utm_content=sidebar');
  assert.equal(adHref({ ...base, link_url: 'https://acme.com/p?utm_campaign=mine' }, 'mobile'), 'https://acme.com/p?utm_campaign=mine&utm_source=casa-libre&utm_medium=property_ad&utm_content=mobile');
  assert.equal(adHref({ ...base, link_url: 'javascript:alert(1)' }, 'mobile'), null);
  assert.equal(adHref({ ...base, link_url: '' }, 'mobile'), null);
});

test('publicAd: browser shape, English falls back to Spanish', () => {
  const a = publicAd({ ...base, title: 'Hola', body: 'Cuerpo', cta_label: 'Ver' }, 'sidebar');
  assert.equal(a.es.title, 'Hola');
  assert.equal(a.en.title, 'Hola');
  assert.equal(a.en.label, 'Sponsored');
  assert.equal(a.external, false);
  assert.equal('target_areas' in a, false);
  assert.equal(publicAd(null, 'sidebar'), null);
  assert.equal(publicAd({ ...base, title: '' }, 'sidebar'), null);
});

test('fallback: Paraguay keeps CasaLimpia before the migration', () => {
  const ad = pickAd(FALLBACK_ADS.py, { placement: 'sidebar', listing: villaMorra, now: WED_1530, tz: TZ });
  assert.equal(ad.advertiser, 'CasaLimpia');
  assert.equal(isUuid(ad.id), false);   // never counted in ad_events
  assert.equal(isUuid('6b1f5f2e-8c0e-4a51-9a2e-ca5a11a0c001'), true);
});
