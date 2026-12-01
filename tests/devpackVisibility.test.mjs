import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { projectView, waHref, money, moneyShort, citiesOf } from '../lib/devpack/view.js';
import { normalizeConfig, planByCode, nearbyProjects, topSponsored } from '../lib/devpack/core.js';
import { parseProject } from '../lib/devpack/projectInput.js';

const cfg = normalizeConfig({ mode: 'on' });
const DAY = 86400000;
const P = { id: 'p1', developer_id: 'd1', slug: 'torre', name: 'Torre', city: 'Asunción', city_slug: 'asuncion', zone: 'Villa Morra', latitude: -25.29, longitude: -57.58, stage: 'preventa', delivery_date: '2028-06-01', photos: [{ url: '/a.jpg' }], renders: ['/r.jpg'], status: 'approved' };
const D = { id: 'd1', slug: 'dev', brand: 'Altura Desarrollos', status: 'approved', founding: true, founding_until: new Date(Date.now() + 30 * DAY).toISOString() };
const units = [
  { id: 'u1', project_id: 'p1', property_type: 'Departamento', bedrooms: 1, bathrooms: 1, covered_area: 48, price: 520000000, currency: 'PYG', unit_availability: 'available', admin_status: 'active' },
  { id: 'u2', project_id: 'p1', property_type: 'Departamento', bedrooms: 2, bathrooms: 2, covered_area: 80, price: 900000000, currency: 'PYG', unit_availability: 'sold', admin_status: 'inactive' },
];
const sub = (x) => [{ developer_id: 'd1', plan_code: 'destacado', zone: 'Villa Morra', created_at: '2026-12-01', current_period_start: '2026-12-01', ...x }];
const view = (subs, plan = 'destacado') => projectView(P, { developer: D, units, plan: planByCode(cfg, plan), subs });

test('Destacado active: badge, logo pin, zone sponsor, nearby box', () => {
  const v = view(sub({ status: 'active' }));
  assert.equal(v.live, true); assert.equal(v.badge, true); assert.equal(v.logoPin, true); assert.equal(v.sponsored, true); assert.equal(v.nearbyBox, true);
  assert.deepEqual(v.sponsorZones, ['Villa Morra']);
  assert.equal(v.stage, 'presale'); assert.equal(v.delivery, '2028-06');
  assert.deepEqual(v.photos, ['/a.jpg', '/r.jpg']);
  assert.equal(v.priceFrom, 520000000);   // sold units don't set the price range
  assert.equal(v.developer.founding, true);
  assert.equal(v.developer.initials, 'AD');
});

test('Proyecto plan: badge yes, no extras (logo pin, top 3, nearby)', () => {
  const v = view(sub({ status: 'active', plan_code: 'proyecto' }), 'proyecto');
  assert.equal(v.badge, true); assert.equal(v.logoPin, false); assert.equal(v.sponsored, false); assert.equal(v.nearbyBox, false);
  assert.deepEqual(v.sponsorZones, []);
});

test('extras only while the plan is active: grace, then off; cancel → on until period end, then off', () => {
  assert.equal(view(sub({ status: 'past_due', past_due_since: new Date(Date.now() - 3 * DAY).toISOString() })).sponsored, true);
  const over = view(sub({ status: 'past_due', past_due_since: new Date(Date.now() - 8 * DAY).toISOString() }));
  assert.equal(over.live, false); assert.equal(over.sponsored, false); assert.equal(over.logoPin, false); assert.equal(over.badge, false);
  assert.equal(view(sub({ status: 'canceling', current_period_end: new Date(Date.now() + DAY).toISOString() })).live, true);
  assert.equal(view(sub({ status: 'canceling', current_period_end: new Date(Date.now() - DAY).toISOString() })).live, false);
  assert.equal(view(sub({ status: 'canceled' })).live, false);
  assert.equal(view([]).live, false);
  // the units themselves are untouched by the plan (they stay listed)
  assert.equal(view(sub({ status: 'canceled' })).units[0].listed, true);
});

test('a lapsed sponsor drops out of the zone top 3 and the nearby box', () => {
  const live = { ...view(sub({ status: 'active' })), id: 'a' };
  const lapsed = { ...view(sub({ status: 'canceled' })), id: 'b' };
  assert.deepEqual(topSponsored([live, lapsed].filter((p) => p.sponsored), 'Villa Morra').map((p) => p.id), ['a']);
  const near = nearbyProjects({ lat: -25.2771, lng: -57.5704 }, [live, lapsed]);
  assert.deepEqual(near.map((p) => p.id), ['a']);
});

test('WhatsApp link goes through the counting endpoint; money in the unit currency', () => {
  assert.equal(waHref({ id: 'p1' }, { id: 'u1' }, 'map'), '/api/proyectos/p1/wa?desde=map&unidad=u1');
  assert.equal(waHref({ id: 'p1' }), '/api/proyectos/p1/wa?desde=web');
  assert.equal(money(520000000, 'PYG'), 'Gs. 520.000.000');
  assert.equal(moneyShort(1450000000, 'PYG'), 'Gs. 1,45 mil M');
  assert.equal(moneyShort(250000, 'USD'), 'US$ 250 mil');
  assert.deepEqual(citiesOf([{ citySlug: 'a', city: 'A' }, { citySlug: 'a', city: 'A' }]), [{ slug: 'a', name: 'A', count: 2 }]);
});

test('project form input: city from the country list, location inside the country', () => {
  const country = { cities: [{ slug: 'asuncion', name: 'Asunción' }], bounds: { latMin: -28, latMax: -19, lngMin: -63, lngMax: -54 }, currencyCode: 'PYG' };
  const ok = parseProject({ name: 'Torre', city: 'Asunción', zone: 'Villa Morra', lat: '-25.29', lng: '-57.58', stage: 'presale', delivery: '2028-06', description: 'x', video: 'https://youtu.be/abc' }, country);
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.row.city_slug, 'asuncion'); assert.equal(ok.row.stage, 'preventa'); assert.equal(ok.row.delivery_date, '2028-06-01'); assert.equal(ok.row.currency, 'PYG');
  const bad = parseProject({ name: '', city: 'Asunción', zone: '', lat: '10', lng: '10', stage: 'x', video: 'http://evil' }, country);
  assert.deepEqual(bad.errors.sort(), ['description', 'location', 'name', 'stage', 'video', 'zone'].sort());
  assert.deepEqual(parseProject({ priceFrom: '900', priceTo: '100' }, country, { partial: true }).errors, ['priceTo']);
});

// ── the 5-minute rule: a sold unit leaves search, the map and the app feed within 5 minutes.
// Marking it sold switches the listing off and drops the 'listings' caches at once; even if that
// revalidation is lost (another server instance), no cache that lists listings lives > 300 s.
test('5-minute rule: every listings cache lives at most 300 s and is dropped on a sale', () => {
  const files = ['app/api/listings/search/route.js', 'app/api/listings/pins/route.js', 'lib/listings.js', 'app/propiedades/page.js', 'lib/devpack/data.js'];
  const caches = [];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/unstable_cache\(([\s\S]*?)\{\s*revalidate:\s*(\d+)\s*,\s*tags:\s*\[([^\]]*)\]/g)) {
      const key = (m[1].match(/\['([^']+)'\]/) || [])[1];
      caches.push({ f, key, ttl: Number(m[2]), tags: m[3] });
    }
  }
  const listingCaches = caches.filter((c) => /listings/.test(c.tags) && c.key !== 'cl-active-count-v1');   // the home counter only shows a number
  assert.ok(listingCaches.length >= 8, `found ${listingCaches.length}`);
  for (const c of listingCaches) assert.ok(c.ttl <= 300, `${c.f} ${c.key} lives ${c.ttl}s`);
  const unitRoute = fs.readFileSync('app/api/developer/units/[id]/route.js', 'utf8');
  assert.match(unitRoute, /unitAdminStatus\(/);
  assert.match(unitRoute, /revalidateDevpack\(\)/);
  const data = fs.readFileSync('lib/devpack/data.js', 'utf8');
  assert.match(data, /revalidateTag\('listings'\)/);
  // the mobile feed answers with at most 120 s of client caching on top
  assert.match(fs.readFileSync('app/api/mobile/listings/route.js', 'utf8'), /max-age=120/);
});
