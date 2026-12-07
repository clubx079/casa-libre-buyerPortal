// "Proyectos en desarrollo" as a Type IN the property search (Roland, meeting 2026-12-02: "there
// should be a development type so people can see all the developments … search by projects,
// view them on the map, and each project has its own listing"). /propiedades?type=proyectos:
// the list shows one card per development and the map one pin per development; a card / pin
// opens the project's own page. The search's filters still apply: price (from-price), bedrooms,
// the text / place searched and the map area. Developments are for sale only (Alquiler → none).
// Pure — tests/devpackProjectSearch.test.mjs. Server: app/api/listings/search + /pins.
import { projectPath } from './view.js';
import { topSponsored, normZone } from './core.js';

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
    sponsored: !!p.sponsoredHere,   // in the top 3 of THIS neighbourhood search → "Sponsored" label
    hl: !!(p.sponsoredHere || p.logoPin),   // a paid pin stays out of the clusters, like a paid listing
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
// newest published first (or the chosen price order)
function order(list, sort) {
  const by = SORTS[sort] || ((a, b) => (Date.parse(b.publishedAt || b.createdAt || 0) || 0) - (Date.parse(a.publishedAt || a.createdAt || 0) || 0));
  return [...list].sort(by);
}

// Roland's zone priority: "In a search filtered to that zone, sponsored projects fill positions
// 1-3, labeled 'Patrocinado'; organic results follow." zone = the neighbourhood searched
// (lib/devpack/core.js searchZone: the picked place, the barrio, or the typed text). The sponsors
// are the developments whose plan sponsors that neighbourhood (sponsorZones), wherever the
// building is, so the place / text / map-area filters are not applied to them; the buyer's other
// filters (price, bedrooms, stage, delivery, developer) are. Max 3, rotated (core.js topSponsored).
export function zoneSponsors(projects = [], p = {}, { rate = null, zone = '', seed = 0 } = {}) {
  if (!zone || p.op === 'alquiler') return [];
  const { q, place, barrio, n, s, e, w, ...rest } = p;
  const fits = matchProjects(projects.filter((x) => (x.sponsorZones || []).length), rest, { rate });
  // The zone is bought per plan and every project of the developer carries it: one slot per
  // developer, so one developer can't fill all 3. Their project in that neighbourhood wins, else the newest.
  const nz = normZone(zone);
  const pick = new Map();
  for (const x of fits) {
    const k = x.developer?.id || x.developerId || x.developer?.brand || x.id;
    const cur = pick.get(k);
    const score = (y) => [normZone(y.zone) === nz ? 1 : 0, Date.parse(y.publishedAt || y.createdAt || 0) || 0];
    if (!cur) { pick.set(k, x); continue; }
    const [a1, a2] = score(x); const [b1, b2] = score(cur);
    if (a1 > b1 || (a1 === b1 && a2 > b2)) pick.set(k, x);
  }
  return topSponsored([...pick.values()], zone, { seed }).map((x) => ({ ...x, sponsoredHere: true }));
}
// sponsors first, then the other matches in their normal order (a sponsor is never shown twice)
function ranked(projects, p, opts) {
  const top = zoneSponsors(projects, p, opts);
  const ids = new Set(top.map((x) => x.id));
  return [...top, ...order(matchProjects(projects, p, opts), p.sort).filter((x) => !ids.has(x.id))];
}

// → { listings, count, sponsoredCount } like lib/marketplace searchListings
// opts: { rate, zone, seed } — zone/seed from the route (lib/devpack/core.js searchZone / rotationSeed)
export function searchProjects(projects = [], p = {}, opts = {}) {
  const { rate = null } = opts;
  const all = ranked(projects, p, opts);
  const size = Math.min(60, Math.max(1, parseInt(p.pageSize, 10) || 20));
  const page = Math.max(1, parseInt(p.page, 10) || 1);
  return { listings: all.slice((page - 1) * size, page * size).map((x) => projectRow(x, rate)), count: all.length, projects: true, sponsoredCount: all.filter((x) => x.sponsoredHere).length };
}

// → map pins (only developments with a location; the map area is not applied, like listing pins)
export function projectPins(projects = [], p = {}, opts = {}) {
  const { n, s, e, w, ...rest } = p;
  return ranked(projects, rest, opts).map((x) => projectRow(x, opts.rate ?? null)).filter((r) => r.lat != null && r.lng != null);
}
