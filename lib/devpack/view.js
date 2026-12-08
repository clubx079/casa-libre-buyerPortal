// Developer Packages — client-safe view helpers (no server imports): DB rows → the shapes the
// public pages, the developer area and the mobile endpoints use. Pure, so tests can run them.
import { STAGE_DB_TO_UI, entitlement, features, currentSubscription, slugify } from './core.js';
import { publicMediaOf } from './photoCheck.js';

export const STAGES = {
  presale: { es: 'Preventa', en: 'Presale', pt: 'Pré-venda' },
  construction: { es: 'En construcción', en: 'Under construction', pt: 'Em construção' },
  ready: { es: 'Listo para entregar', en: 'Ready', pt: 'Pronto' },
};
export const AVAILABILITY = {
  available: { es: 'Disponible', en: 'Available', pt: 'Disponível' },
  reserved: { es: 'Reservada', en: 'Reserved', pt: 'Reservada' },
  sold: { es: 'Vendida', en: 'Sold', pt: 'Vendida' },
};

const PALETTE = ['#2f5d50', '#2d4f7c', '#8a5a2b', '#6b3f6e', '#3f5f2a', '#7a2f2f', '#2f6b6b', '#5a4a2f'];
export function brandInitials(brand) {
  const w = String(brand || '').trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] || '') + (w[1]?.[0] || w[0]?.[1] || '')).toUpperCase() || 'CL';
}
export function brandColor(seed) {
  let h = 0; for (const c of String(seed || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
// A photo saved through our own media proxy is stored with the host it was uploaded on
// (APP_PUBLIC_URL at that moment, e.g. a test server's http://localhost:3071/api/media/…) —
// served from any other host it breaks. Keep only the path for those, so the page's own host serves it.
export function mediaPath(u) {
  const s = String(u || '').trim();
  if (!s) return null;
  const m = s.match(/^https?:\/\/[^/]+(\/api\/media\/.+)$/i);
  return m ? m[1] : s;
}
const urlOf = (x) => mediaPath(typeof x === 'string' ? x : x?.url || null);
export const mediaList = (arr) => (Array.isArray(arr) ? arr.map(urlOf).filter(Boolean) : []);
const n = (v) => (v == null || v === '' ? null : Number(v));

// Developer links: only http(s) URLs reach the page. A bare Instagram/Facebook handle
// ("@marca" or "marca") becomes the profile URL.
export function webUrl(v) {
  const s = String(v || '').trim();
  if (!s) return null;
  const u = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) && x.hostname.includes('.') ? x.toString() : null; } catch { return null; }
}
export function socialUrl(v, host) {
  const s = String(v || '').trim();
  if (!s) return null;
  if (/^[@\w.]+$/.test(s) && !s.includes('.com')) return `https://${host}/${s.replace(/^@/, '')}`;
  const u = webUrl(s);
  return u && new URL(u).hostname.replace(/^www\./, '').endsWith(host) ? u : null;
}

export function developerView(d, now = Date.now()) {
  if (!d) return null;
  return {
    id: d.id, slug: d.slug, brand: d.brand, legal: d.legal_name || null, logo: mediaPath(d.logo_url),
    initials: brandInitials(d.brand), color: brandColor(d.id || d.brand), about: d.about || '', website: webUrl(d.website),
    instagram: socialUrl(d.instagram, 'instagram.com'), facebook: socialUrl(d.facebook, 'facebook.com'),
    founded: d.founded_year || null, founding: !!(d.founding && (!d.founding_until || Date.parse(d.founding_until) > now)),
    status: d.status,
    // no sales number (e.g. imported, not yet claimed): the page's contact button is the form only
    // and the team calls back (owner 2026-12-08). Unknown (column not read) = has one.
    hasWhatsapp: d.sales_whatsapp === undefined ? true : (Array.isArray(d.sales_whatsapp) ? d.sales_whatsapp : []).some(Boolean),
  };
}

// Unit rows keep their studios count in raw_data.studios (AiroBase can't select a JSON key, so the
// whole raw_data is read): lift it out and drop the rest.
export function withStudios(rows = []) {
  return rows.map(({ raw_data: rd, ...r }) => ({ ...r, studios: Number(rd?.studios) || 0 }));
}

export function unitView(r) {
  return {
    id: r.id, projectId: r.project_id, listingId: r.id, label: r.unit_label || null,
    type: r.property_type || 'Departamento', beds: n(r.bedrooms) ?? 0, baths: n(r.bathrooms) ?? 1, studios: n(r.studios) ?? 0,
    m2: n(r.covered_area) ?? n(r.floor_area), price: n(r.price), currency: r.currency || null,
    availability: r.unit_availability || 'available', listed: r.admin_status === 'active',
  };
}

// A development's page: /proyecto/<id>, like /propiedad/<id> (owner 2026-12-08; old /proyectos/<city>/<slug> redirects).
export const projectPath = (p) => `/proyecto/${p.id}`;

// One project for the public pages. plan + subs decide the extras (computed at `now`).
export function projectView(p, { developer, units = [], plan = null, subs = [], now = Date.now() } = {}) {
  const sub = currentSubscription(subs);
  const f = features(plan, sub, now);
  const unitViews = units.map(unitView);
  const prices = unitViews.filter((u) => u.availability !== 'sold' && u.price > 0).map((u) => u.price);
  // only photos / renders that passed the AI check are public (lib/devpack/photoCheck.js)
  const pubPhotos = publicMediaOf(p.photos, p.photo_check);
  const pubRenders = publicMediaOf(p.renders, p.photo_check);
  const photos = [...mediaList(pubPhotos), ...mediaList(pubRenders)];
  const delivery = p.delivery_date ? String(p.delivery_date).slice(0, 7) : null;
  return {
    id: p.id, slug: p.slug, developerId: p.developer_id, name: p.name, city: p.city, citySlug: p.city_slug, zone: p.zone || '',
    address: p.address || null, lat: n(p.latitude), lng: n(p.longitude), stage: STAGE_DB_TO_UI[p.stage] || 'presale', delivery,
    priceFrom: n(p.price_from) ?? (prices.length ? Math.min(...prices) : null),
    priceTo: n(p.price_to) ?? (prices.length ? Math.max(...prices) : null),
    currency: p.currency || unitViews[0]?.currency || null,
    description: p.description || '', amenities: p.amenities || [], photos, renders: mediaList(pubRenders),
    video: p.video_url || '', brochure: !!p.brochure_url, brochureUrl: p.brochure_url || null,
    status: p.status, publishedAt: p.published_at || null, createdAt: p.created_at || null,
    verifiedAt: p.reviewed_at || p.published_at || null,
    floors: n(p.floors), totalUnits: n(p.total_units) ?? (unitViews.length || null),
    bedsMin: unitViews.length ? Math.min(...unitViews.map((u) => u.beds)) : null,
    bedsMax: unitViews.length ? Math.max(...unitViews.map((u) => u.beds)) : null,
    developer: developerView(developer, now), units: unitViews,
    plan: plan?.code || null, live: f.live, badge: f.badge, sponsored: f.sponsoredZones > 0 && !!sub?.zone, logoPin: f.logoPin,
    nearbyBox: f.nearbyBox, nearbyKm: f.nearbyKm,
    sponsorZones: f.sponsoredZones > 0 && sub?.zone ? [sub.zone] : [], sponsorSince: sub?.current_period_start || sub?.created_at || null,
  };
}

export const unitsOf = (p) => p.units || [];
export const availableUnits = (p) => unitsOf(p).filter((u) => u.availability === 'available');
// Identical units (same type, bedrooms, bathrooms, m², price, currency and availability) shown once
// with a count (owner 2026-12-07: "show one time, add x3"). → [{ ...first unit, count, labels: [] }],
// in the order the first of each appears.
export function groupUnits(units = []) {
  const groups = new Map();
  for (const u of units) {
    const k = [u.type, u.beds, u.baths, u.studios || 0, u.m2, u.price, u.currency, u.availability].join('|');
    const g = groups.get(k);
    if (g) { g.count += 1; if (u.label) g.labels.push(u.label); }
    else groups.set(k, { ...u, count: 1, labels: u.label ? [u.label] : [] });
  }
  return [...groups.values()];
}
export const developerOf = (p) => p.developer;

// Money in the unit's own currency (units stay in local currency; developers pay in US$).
const PREFIX = { PYG: 'Gs. ', BOB: 'Bs ', UYU: '$U ', VES: 'Bs. ', USD: 'US$ ' };
export function money(v, currency) {
  if (v == null) return '—';
  const c = String(currency || 'PYG').toUpperCase();
  return `${PREFIX[c] || `${c} `}${Math.round(v).toLocaleString('es-PY')}`;
}
// A project's price line for cards: "A – B" when the top price is higher, otherwise "From A"
// (owner 2026-12-08: the wizard asks only for the starting price; the top comes from the units).
const FROM_WORD = { es: 'Desde', en: 'From', pt: 'A partir de' };
export function priceRangeShort(p, lang = 'es') {
  if (p?.priceFrom == null) return moneyShort(null);
  const from = moneyShort(p.priceFrom, p.currency);
  if (p.priceTo != null && Number(p.priceTo) > Number(p.priceFrom)) return `${from} – ${moneyShort(p.priceTo, p.currency)}`;
  return `${FROM_WORD[lang] || FROM_WORD.es} ${from}`;
}

export function moneyShort(v, currency) {
  if (v == null) return '—';
  const c = String(currency || 'PYG').toUpperCase();
  const p = PREFIX[c] || `${c} `;
  if (c === 'USD') return v >= 1e6 ? `${p}${(v / 1e6).toLocaleString('es-PY', { maximumFractionDigits: 2 })} M` : `${p}${Math.round(v / 1000).toLocaleString('es-PY')} mil`;
  return v >= 1e9 ? `${p}${(v / 1e9).toLocaleString('es-PY', { maximumFractionDigits: 2 })} mil M` : `${p}${Math.round(v / 1e6).toLocaleString('es-PY')} M`;
}
export function deliveryLabel(ym, locale = 'es-PY') {
  if (!ym) return '—';
  const [y, m] = String(ym).split('-').map(Number);
  return new Date(y, (m || 1) - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
}
export const citiesOf = (projects) => [...new Map(projects.map((p) => [p.citySlug, { slug: p.citySlug, name: p.city }])).values()]
  .map((c) => ({ ...c, count: projects.filter((p) => p.citySlug === c.slug).length }));

// Public WhatsApp-enquiry link (counted server-side, then redirected to wa.me).
// ref = the lead id of the form just filled in (the admin links the WhatsApp open to it)
export const waHref = (p, unit, from = 'web', ref = null) => `/api/proyectos/${p.id}/wa?desde=${encodeURIComponent(from)}${unit ? `&unidad=${encodeURIComponent(unit.id)}` : ''}${ref ? `&ref=${encodeURIComponent(ref)}` : ''}`;
// a developer link through our tracked redirect (who / where + our UTM tags on their link)
export const goHref = (p, to, from = 'card') => `/api/proyectos/${p.id}/go?to=${encodeURIComponent(to)}&desde=${encodeURIComponent(from)}`;
export { slugify, entitlement };

// A project's price_from / price_to (+ currency) from its unsold units (lib/devpack/account.js
// refreshProjectPrices). Units are priced in US$ or the local currency: one currency → that one;
// mixed → US$ (price_usd).
export function priceRange(rows) {
  const live = rows.filter((r) => Number(r.price) > 0);
  if (!live.length) return { price_from: null, price_to: null };
  const curs = [...new Set(live.map((r) => String(r.currency || '').toUpperCase()).filter(Boolean))];
  if (curs.length <= 1) {
    const prices = live.map((r) => Number(r.price));
    return { price_from: Math.min(...prices), price_to: Math.max(...prices), ...(curs[0] ? { currency: curs[0] } : {}) };
  }
  const usd = live.map((r) => Number(r.price_usd)).filter((x) => x > 0);
  return usd.length ? { price_from: Math.min(...usd), price_to: Math.max(...usd), currency: 'USD' } : { price_from: null, price_to: null };
}
