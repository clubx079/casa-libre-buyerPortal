// Property-page ads: which ad shows on which listing, when (lib/ads/core.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { norm, localParts, inHours, inDates, onDay, areaMatches, adCheck, pickAd, adHref, waHref, publicAd, adsForListing, FALLBACK_ADS, CASA_LIMPIA_CITIES, isUuid } from '../lib/ads/core.js';
import { readFileSync } from 'node:fs';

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
  assert.equal(adHref({ ...base, link_url: 'https://acme.com/?utm_source=google&utm_medium=cpc' }, 'sidebar'), 'https://acme.com/?utm_source=casa-libre&utm_medium=property_ad&utm_campaign=acme&utm_content=sidebar');
  assert.equal(adHref({ ...base, link_url: 'javascript:alert(1)' }, 'mobile'), null);
  assert.equal(adHref({ ...base, link_url: '' }, 'mobile'), null);
});

test('publicAd: browser shape, English falls back to Spanish', () => {
  const a = publicAd({ ...base, title: 'Hola', body: 'Cuerpo', cta_label: 'Ver' }, 'sidebar');
  assert.equal(a.es.title, 'Hola');
  assert.equal(a.en.title, 'Hola');
  assert.equal(a.en.cta, 'Visit website');
  assert.equal(a.wa, null);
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

test('WhatsApp button: only wa.me / api.whatsapp.com; an ad needs WhatsApp or a site', () => {
  const wa = 'https://wa.me/595972993999?text=Hola%20Casa%20Limpia';
  assert.equal(waHref({ whatsapp_url: wa }), wa);
  assert.equal(waHref({ whatsapp_url: 'https://api.whatsapp.com/send?phone=595972993999' }), 'https://api.whatsapp.com/send?phone=595972993999');
  assert.equal(waHref({ whatsapp_url: 'https://evil.com/wa.me/1' }), null);
  assert.equal(waHref({ whatsapp_url: 'http://wa.me/1' }), null);
  assert.equal(waHref({}), null);
  const waOnly = publicAd({ ...base, title: 'X', link_url: '', whatsapp_url: wa }, 'mobile');
  assert.equal(waOnly.wa, wa);
  assert.equal(waOnly.href, null);
  assert.equal(publicAd({ ...base, title: 'X', link_url: '', whatsapp_url: '' }, 'mobile'), null);
});

test('CasaLimpia: its 7 cities (any neighbourhood), WhatsApp first, own website — not our page', () => {
  const at = (city, barrio = '') => pickAd(FALLBACK_ADS.py, { placement: 'mobile', listing: { id: '1', city, barrio }, now: WED_1530, tz: TZ });
  for (const c of CASA_LIMPIA_CITIES) assert.ok(at(c, 'Centro'), c);
  assert.ok(at('Lambare'));                    // accents / case don't matter
  assert.ok(at('fernando de la mora', 'Zona Norte'));
  assert.equal(at('Capiatá'), null);
  assert.equal(at('Encarnación'), null);
  const p = publicAd(at('Luque'), 'sidebar');
  assert.match(p.wa, /^https:\/\/wa\.me\/595972993999\?text=Hola%20Casa%20Limpia%2C%20los%20encontr%C3%A9%20en%20Casa-Libre/);
  assert.equal(decodeURIComponent(new URL(p.wa).searchParams.get('text')), 'Hola Casa Limpia, los encontré en Casa-Libre y quiero consultar por una limpieza');
  assert.match(p.href, /^https:\/\/casa-limpia\.com\.py\/\?utm_source=casa-libre/);
  assert.equal(p.href.includes('casa-libre.com.py/casa-limpia'), false);
  assert.equal(p.es.cta, 'Visitar sitio');
  assert.equal(p.en.cta, 'Visit website');
  assert.equal(p.es.label, 'Limpieza');
  assert.equal(p.en.label, 'Cleaning');
});

test('buttons go through /api/ads/go (server-side visit count); the real links stay on the server side', () => {
  const p = publicAd({ ...FALLBACK_ADS.py[0], id: '6b1f5f2e-8c0e-4a51-9a2e-ca5a11a0c001' }, 'mobile');
  assert.equal(p.go.wa, '/api/ads/go?ad=6b1f5f2e-8c0e-4a51-9a2e-ca5a11a0c001&to=wa&p=mobile');
  assert.equal(p.go.site, '/api/ads/go?ad=6b1f5f2e-8c0e-4a51-9a2e-ca5a11a0c001&to=site&p=mobile');
  assert.match(p.href, /utm_source=casa-libre&utm_medium=property_ad&utm_campaign=casalimpia&utm_content=mobile/);
  const waOnly = publicAd({ ...FALLBACK_ADS.py[0], link_url: '' }, 'mobile');
  assert.equal(waOnly.go.site, null);
  assert.ok(waOnly.go.wa);
});

// ── migration 033: who each view / click was ──
import { deviceOf, visitorFields } from '../lib/ads/visitor.js';

test('adsForListing: both placements at once (server render + /api/ads use the same pick)', () => {
  const ad = { ...FALLBACK_ADS.py[0], id: '6b1f5f2e-8c0e-4a51-9a2e-ca5a11a0c001' };
  const out = adsForListing([ad], { id: 'p1', city: 'Luque', barrio: '' }, { now: WED_1530, tz: TZ });
  assert.deepEqual(Object.keys(out).sort(), ['mobile', 'sidebar']);
  assert.equal(out.sidebar.placement, 'sidebar');
  assert.match(out.mobile.href, /utm_content=mobile/);
  assert.deepEqual(adsForListing([ad], { id: 'p1', city: 'Encarnación' }, { now: WED_1530, tz: TZ }), { sidebar: null, mobile: null });
  assert.deepEqual(adsForListing(null, {}, { now: WED_1530, tz: TZ }), { sidebar: null, mobile: null });
});

test('website button is a direct followed (dofollow) link with UTM; click counted by beacon; WhatsApp keeps the redirect', () => {
  const src = readFileSync(new URL('../components/SponsoredAd.js', import.meta.url), 'utf8');
  const site = src.match(/<a href=\{ad\.href\}[^>]*>/);
  assert.ok(site, 'site button links straight to ad.href');
  assert.match(site[0], /rel="noopener"/);
  assert.doesNotMatch(site[0], /nofollow|sponsored|ugc/);
  assert.match(site[0], /onClick=\{siteClick\}/);
  assert.match(src, /send\(ad, 'click', listing, 'site'\)/);
  assert.match(src, /href=\{via\(ad\.go\.wa\)\}[^>]*rel="noopener sponsored nofollow"/);
  const page = readFileSync(new URL('../app/propiedad/[slug]/page.js', import.meta.url), 'utf8');
  assert.match(page, /<PropertyDetailView l=\{l\} url=\{url\}[^>]*\bads=\{ads\} \/>/);
});

test('deviceOf reads the device family from the user agent', () => {
  assert.equal(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'iPhone');
  assert.equal(deviceOf('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'), 'iPad');
  assert.equal(deviceOf('Mozilla/5.0 (Linux; Android 14; SM-A146M)'), 'Android');
  assert.equal(deviceOf('okhttp/4.12.0'), 'Android');
  assert.equal(deviceOf('CasaLibre/1 CFNetwork/1568 Darwin/24.0.0'), 'iPhone');
  assert.equal(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Windows');
  assert.equal(deviceOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)'), 'Mac');
  assert.equal(deviceOf('Mozilla/5.0 (X11; Linux x86_64)'), 'Linux');
  assert.equal(deviceOf('something'), 'Other');
  assert.equal(deviceOf(''), null);
});

test('visitorFields: IP, Cloudflare location, device and the signed-in account', () => {
  const h = new Headers({ 'cf-connecting-ip': '181.120.5.9', 'cf-ipcountry': 'py', 'cf-ipcity': 'San%20Lorenzo', 'cf-region': 'Central', 'user-agent': 'Mozilla/5.0 (Linux; Android 14)' });
  const uid = '11111111-2222-4333-8444-555555555555';
  assert.deepEqual(visitorFields(h, { uid }), { ip: '181.120.5.9', visitor_country: 'PY', visitor_region: 'Central', visitor_city: 'San Lorenzo', user_id: uid, device: 'Android' });
  const anon = visitorFields(new Headers({ 'x-forwarded-for': '10.0.0.1, 1.1.1.1', 'cf-ipcountry': 'XX' }), { uid: 'not-a-uuid' });
  assert.deepEqual(anon, { ip: '10.0.0.1', visitor_country: null, visitor_region: null, visitor_city: null, user_id: null, device: null });
});

test('areas: the barrio-as-city Asunción listings, "Barrio, City", "D.C." and address-only places all match (2026-12-05)', () => {
  const casaLimpia = CASA_LIMPIA_CITIES.map((city) => ({ city, barrio: '' }));
  // ~960 live Asunción listings carry the barrio in `city` and the capital in `province`
  assert.equal(areaMatches(casaLimpia, { city: 'Recoleta', province: 'Asunción' }), true);
  assert.equal(areaMatches([{ city: 'Asunción', barrio: 'Recoleta' }], { city: 'Recoleta', province: 'Asunción' }), true);
  assert.equal(areaMatches(casaLimpia, { city: 'Mburucuyá, Asunción' }), true);
  assert.equal(areaMatches([{ city: 'Asunción', barrio: 'Mburucuyá' }], { city: 'Mburucuyá, Asunción' }), true);
  assert.equal(areaMatches(casaLimpia, { city: 'Asunción D.c' }), true);
  assert.equal(areaMatches(casaLimpia, { city: '', address: 'Ruta 2, Luque, Paraguay' }), true);
  // still nothing outside the areas
  assert.equal(areaMatches(casaLimpia, { city: 'Ciudad del Este', province: 'Alto Paraná' }), false);
  assert.equal(areaMatches(casaLimpia, { city: 'Nueva Asunción' }), false);
  assert.equal(areaMatches(casaLimpia, { city: 'San Bernardino', province: 'Cordillera', address: 'cerca de Asunción' }), false);
  assert.equal(areaMatches([{ city: 'Asunción', barrio: 'Recoleta' }], { city: 'Villa Morra', province: 'Asunción' }), false);
});

// 2026-12-06 (CasaLimpia: "every listing in our 7 cities"): spellings, listings with no city and no
// province (map pin inside an OSM city boundary, else a city named in the barrio/address text).
import { cityAtPoint, pinOf, listingAreas } from '../lib/ads/core.js';
import { CITY_BOUNDS } from '../lib/ads/cityBounds.js';

test('city boundaries: a pin in each of the 7 cities (real listing pins)', () => {
  const at = (lat, lng) => cityAtPoint({ lat, lng });
  assert.deepEqual(Object.keys(CITY_BOUNDS).sort(), CASA_LIMPIA_CITIES.map(norm).sort());
  assert.equal(at(-25.2808569, -57.6336328), 'asuncion');
  assert.equal(at(-25.2288786, -57.4179805), 'luque');            // Tarumandy, Luque
  assert.equal(at(-25.151037, -57.497498), 'limpio');             // Costa Azul, Limpio
  assert.equal(at(-25.3299718, -57.4598404), null);               // Capiatá — not one of the 7
  assert.equal(at(-25.391247, -57.531663), null);                 // Ñemby
  assert.equal(at(-23.442503, -58.443832), null);                 // the Chaco
  assert.equal(pinOf({ latitude: 0, longitude: 0 }), null);
  assert.equal(pinOf({ latitude: null, longitude: null }), null);
  assert.deepEqual(pinOf({ latitude: '-25.3', longitude: '-57.6' }), { lat: -25.3, lng: -57.6 });
});

test('CasaLimpia: other spellings of the 7 cities', () => {
  const casaLimpia = FALLBACK_ADS.py[0].target_areas;
  assert.equal(areaMatches(casaLimpia, { city: 'Recoleta', province: 'CAPITAL' }), true);
  assert.equal(areaMatches(casaLimpia, { city: 'Sajonia', province: 'Distrito Capital' }), true);
  assert.equal(areaMatches(casaLimpia, { city: 'Lúke', province: 'Central' }), true);
  assert.equal(areaMatches(casaLimpia, { city: 'Colonia Mariano Roque Alonso', province: 'Central' }), true);
});

test('CasaLimpia: no city and no province → the map pin, else the text', () => {
  const casaLimpia = FALLBACK_ADS.py[0].target_areas;
  const asu = { latitude: -25.2808569, longitude: -57.6336328 };
  assert.equal(areaMatches(casaLimpia, { address: 'Casa en venta', ...asu }), true);
  assert.equal(listingAreas({ address: 'x', ...asu }).pinCity, 'asuncion');
  assert.equal(areaMatches([{ city: 'Luque', barrio: '' }], { address: 'Casa en venta', ...asu }), false);
  // a pin in Capiatá: not shown, even if the text names Luque ("cerca de Luque")
  assert.equal(areaMatches(casaLimpia, { address: 'Terreno en Capiata cerca de Luque', latitude: -25.3299718, longitude: -57.4598404 }), false);
  // no pin: the city in the text, whole words only
  assert.equal(areaMatches(casaLimpia, { barrio: 'Amplio Terreno En Tarumandy Luque', address: 'Amplio terreno en Tarumandy Luque' }), true);
  assert.equal(areaMatches(casaLimpia, { address: 'Venta Terreno - Costa Azul Limpio Millones' }), true);
  assert.equal(areaMatches(casaLimpia, { address: 'Terreno en Luquelandia' }), false);
  assert.equal(areaMatches(casaLimpia, { address: 'Terreno en Capiata' }), false);
  // the pin always counts (owner 2026-12-06): typed elsewhere, pinned in one of the 7 cities → shown
  assert.equal(areaMatches(casaLimpia, { city: 'Independencia', province: 'Central', barrio: 'Independencia', address: 'Independencia', ...asu }), true);
  assert.equal(areaMatches(casaLimpia, { city: 'Capiatá', province: 'Central', ...asu }), true);
  // …and a pin outside them doesn't take a typed city away
  assert.equal(areaMatches(casaLimpia, { city: 'Luque', province: 'Central', latitude: -25.3299718, longitude: -57.4598404 }), true);
  assert.equal(areaMatches(casaLimpia, { city: 'Capiatá', province: 'Central', latitude: -25.3299718, longitude: -57.4598404 }), false);
  // barrio targeting with no city/province: barrio named in the text
  assert.equal(areaMatches([{ city: 'Luque', barrio: 'Tarumandy' }], { address: 'Amplio terreno en Tarumandy Luque' }), true);
});
