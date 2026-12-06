// "Proyectos en desarrollo" as a Type IN the property search (Roland, meeting 2026-12-02: "there
// should be a development type so people can see all the developments … search by projects,
// view them on the map, and each project has its own listing"). /propiedades?type=proyectos:
// the list shows one card per development and the map one pin per development; a card / pin
// opens the project's own page. The search's filters still apply: price (from-price), bedrooms,
// the text / place searched and the map area. Developments are for sale only (Alquiler → none).
// Pure — tests/devpackProjectSearch.test.mjs. Server: app/api/listings/search + /pins.
import { projectPath } from './view.js';

export const PROJECTS_TYPE = 'proyectos';
export const isProjectsType = (t) => String(t || '') === PROJECTS_TYPE;

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

// The from-price in US$: as is when in US$, else local currency / rate (the site's US$ rate, lib/fx.js)
export function usdFrom(p, rate = null) {
  const v = num(p.priceFrom);
  if (v == null) return null;
  if (String(p.currency || '').toUpperCase() === 'USD') return v;
  return rate > 0 ? Math.round(v / rate) : null;
}

// One development, shaped for the search list / map (keeps the listing fields the cards read).
export function projectRow(p, rate = null) {
  const usd = usdFrom(p, rate);
  return {
    id: p.id, project: true, href: projectPath(p), name: p.name, developer: p.developer?.brand || null,
    city: p.city || null, neighborhood: p.zone || null, address: p.address || null,
    stage: p.stage || 'presale', delivery: p.delivery || null,
    priceFrom: num(p.priceFrom), priceTo: num(p.priceTo), currency: p.currency || null, usd,
    bedsMin: num(p.bedsMin), bedsMax: num(p.bedsMax), totalUnits: num(p.totalUnits), floors: num(p.floors),
    image: p.photos?.[0] || null, lat: num(p.lat), lng: num(p.lng), mode: 'venta',
    hl: !!p.sponsored,   // a sponsored development's pin stays out of the clusters, like a paid listing
  };
}

// p = the search params (op, beds, q, priceMin / priceMax in US$, n/s/e/w = map area); rate = local per US$
export function matchProjects(projects = [], p = {}, { rate = null } = {}) {
  if (p.op === 'alquiler') return [];
  const q = norm(p.q);
  const beds = num(p.beds);
  const min = num(p.priceMin), max = num(p.priceMax);
  const box = ['n', 's', 'e', 'w'].every((k) => num(p[k]) != null) ? { n: num(p.n), s: num(p.s), e: num(p.e), w: num(p.w) } : null;
  return projects.filter((x) => {
    if (q && !norm([x.name, x.city, x.zone, x.address, x.developer?.brand].join(' ')).includes(q)) return false;
    // bedrooms: "3" = has a 3+ bedroom unit (the listing search's beds filter is "at least")
    if (beds != null && x.bedsMax != null && x.bedsMax < beds) return false;
    if ((min != null || max != null)) {
      // the from-price in US$ (the price filter is in US$)
      const usd = usdFrom(x, rate);
      if (usd == null) return false;
      if (min != null && usd < min) return false;
      if (max != null && usd > max) return false;
    }
    // the developments' own filters (the "More filters" panel when the Type is New developments)
    if (p.stage && x.stage !== p.stage) return false;
    if (p.delivery) {
      const y = x.delivery ? Number(String(x.delivery).slice(0, 4)) : null;
      const want = Number(String(p.delivery).replace(/\D/g, ''));
      if (y == null || (String(p.delivery).endsWith('+') ? y < want : y !== want)) return false;
    }
    if (p.developer && norm(x.developer?.brand) !== norm(p.developer)) return false;
    if (box) {
      if (x.lat == null || x.lng == null) return false;
      if (x.lat > box.n || x.lat < box.s || x.lng > box.e || x.lng < box.w) return false;
    }
    return true;
  });
}

const SORTS = {
  price_asc: (a, b) => (a.priceFrom ?? Infinity) - (b.priceFrom ?? Infinity),
  price_desc: (a, b) => (b.priceFrom ?? -Infinity) - (a.priceFrom ?? -Infinity),
};
// sponsored first, then newest published (or the chosen price order)
function order(list, sort) {
  const by = SORTS[sort] || ((a, b) => (Date.parse(b.publishedAt || b.createdAt || 0) || 0) - (Date.parse(a.publishedAt || a.createdAt || 0) || 0));
  return [...list].sort((a, b) => (Number(!!b.sponsored) - Number(!!a.sponsored)) || by(a, b));
}

// → { listings, count } like lib/marketplace searchListings
export function searchProjects(projects = [], p = {}, { rate = null } = {}) {
  const all = order(matchProjects(projects, p, { rate }), p.sort);
  const size = Math.min(60, Math.max(1, parseInt(p.pageSize, 10) || 20));
  const page = Math.max(1, parseInt(p.page, 10) || 1);
  return { listings: all.slice((page - 1) * size, page * size).map((x) => projectRow(x, rate)), count: all.length, projects: true };
}

// → map pins (only developments with a location; the map area is not applied, like listing pins)
export function projectPins(projects = [], p = {}, { rate = null } = {}) {
  const { n, s, e, w, ...rest } = p;
  return order(matchProjects(projects, rest, { rate }), p.sort).map((x) => projectRow(x, rate)).filter((r) => r.lat != null && r.lng != null);
}
