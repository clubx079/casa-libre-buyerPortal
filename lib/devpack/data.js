// Developer Packages — server data: the country's config (on/off switch), the public catalog
// (approved projects of approved developers, with their units and plan extras), visibility
// per visitor, and cache revalidation. Every read is safe on a DB without migration 028
// (→ mode off, empty catalog), so the live sites never break before the migration is run.
import 'server-only';
import { unstable_cache, revalidateTag } from 'next/cache';
import { select } from '../db';
import { getSession } from '../auth';
import { normalizeConfig, canSee, planByCode, rotationSeed, topSponsored, nearbyProjects, searchZone, currentSubscription, projectListed } from './core.js';
import { projectView, projectPath, withStudios } from './view.js';

const enc = encodeURIComponent;
const inList = (ids) => `(${ids.map((x) => `"${String(x).replace(/"/g, '')}"`).join(',')})`;
export const DEVPACK_TAG = 'devpack';

// `col=in.(…)` in batches: one URL with every id fails once the list is long (2026-12-09: 423 PY
// projects → the units query hit "431 Request Header Fields Too Large", the catalog came back
// empty and every Developments page showed 0). 80 ids ≈ 3.5 KB per request.
export const IN_BATCH = 80;
async function selectIn(table, query, col, ids, size = IN_BATCH) {
  const list = [...new Set(ids)];
  const parts = [];
  for (let i = 0; i < list.length; i += size) parts.push(list.slice(i, i + size));
  const pages = await Promise.all(parts.map((p) => select(table, `${query}&${col}=in.${inList(p)}&limit=20000`)));
  return pages.flat();
}

async function loadConfigRaw() {
  try {
    const [row] = await select('dev_package_config', 'select=*&id=eq.default&limit=1');
    return row || null;
  } catch { return null; }
}
const loadConfigCached = unstable_cache(loadConfigRaw, ['cl-devpack-config-v1'], { revalidate: 60, tags: [DEVPACK_TAG] });
export async function getConfig({ fresh = false } = {}) {
  return normalizeConfig(fresh ? await loadConfigRaw() : await loadConfigCached());
}

// The signed-in visitor's email (or null) → can they see developer packages here?
export function viewerEmail() {
  try { return getSession()?.email || null; } catch { return null; }
}
export async function isVisible(email = viewerEmail()) {
  return canSee(await getConfig(), email);
}

// ── public catalog ─────────────────────────────────────────────────────────────────────────
// Raw rows, cached 60 s (tags devpack + listings: any unit/project/plan change drops it).
async function loadCatalogRaw() {
  try {
    // instagram/facebook come with migration 030; before it, read the older column list
    const cols = 'id,user_id,slug,brand,legal_name,logo_url,about,website,founded_year,founding,founding_until,sales_whatsapp,status,created_at';
    const developers = await select('developers', `select=${cols},instagram,facebook&status=eq.approved&limit=2000`)
      .catch(() => select('developers', `select=${cols}&status=eq.approved&limit=2000`));
    if (!developers.length) return { developers: [], projects: [], subs: [], units: [] };
    const devIds = developers.map((d) => d.id);
    const [projects, subs] = await Promise.all([
      selectIn('projects', 'select=*&status=eq.approved', 'developer_id', devIds)
        .then((rows) => rows.sort((a, b) => (Date.parse(b.published_at) || -Infinity) - (Date.parse(a.published_at) || -Infinity))),
      selectIn('dev_subscriptions', 'select=id,developer_id,plan_code,status,zone,zone_city,current_period_start,current_period_end,commitment_end,past_due_since,extras_off_at,cancel_at_period_end,created_at', 'developer_id', devIds),
    ]);
    const units = projects.length
      ? withStudios((await selectIn('properties', 'select=id,project_id,unit_label,unit_availability,property_type,bedrooms,bathrooms,raw_data,covered_area,floor_area,price,currency,admin_status,feature_image_url', 'project_id', projects.map((p) => p.id)))
        .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity)))
      : [];
    return { developers, projects, subs, units };
  } catch { return { developers: [], projects: [], subs: [], units: [] }; }
}
const loadCatalogCached = unstable_cache(loadCatalogRaw, ['cl-devpack-catalog-v2'], { revalidate: 60, tags: [DEVPACK_TAG, 'listings'] });

// Every approved project of an approved developer, as view objects, extras computed now.
//   p.listed = on the Developments pages (core.js projectListed): approved, not paused over the plan
//              limit, developer approved and paid a plan at least once. A cancelled / ended / unpaid
//              plan keeps the project there (owner 2026-12-07) …
//   p.live   = … but only a plan that is on (active / canceling until period end / ≤7 days past due)
//              gives the paid extras: sponsored zone, logo pin, nearby box, badge.
// `live` (the list) = the listed projects: what every public page shows.
export async function getCatalog({ fresh = false } = {}) {
  const cfg = await getConfig({ fresh });
  if (cfg.mode === 'off') return { cfg, all: [], live: [] };
  const raw = fresh ? await loadCatalogRaw() : await loadCatalogCached();
  const devById = new Map(raw.developers.map((d) => [d.id, d]));
  const now = Date.now();
  const all = raw.projects.map((p) => {
    const subs = raw.subs.filter((s) => s.developer_id === p.developer_id);
    const open = currentSubscription(subs);
    const developer = devById.get(p.developer_id);
    const v = projectView(p, { developer, units: raw.units.filter((u) => u.project_id === p.id), plan: planByCode(cfg, open?.plan_code), subs, now });
    return { ...v, listed: projectListed(p, developer, subs), paused: !!p.paused_at };
  });
  return { cfg, all, live: all.filter((p) => p.listed) };
}

// What a visitor sees: [] when switched off / hidden for them.
export async function getLiveProjects(email = viewerEmail()) {
  const { cfg, live } = await getCatalog();
  return canSee(cfg, email) ? live : [];
}
export async function getLiveProject(citySlug, slug, email) {
  return (await getLiveProjects(email)).find((p) => p.citySlug === citySlug && p.slug === slug) || null;
}
export async function getLiveProjectById(id, email) {
  return (await getLiveProjects(email)).find((p) => p.id === id) || null;
}

// propertyId → { projectId, projectName, url } for every unit of a live project (the "Nuevo Proyecto" badge).
export function unitIndex(projects) {
  const m = new Map();
  for (const p of projects) for (const u of p.units) if (p.badge) m.set(u.id, { projectId: p.id, projectName: p.name, url: projectPath(p) });
  return m;
}

// The neighbourhood a search is about (Roland's zone priority): the picked place (its name, from the
// place index), the barrio filter, or the typed text → normalized ('' when none).
export async function searchZoneOf(p = {}) {
  return (await searchPlaceOf(p)).zone;
}
// → { zone, area }: area = the picked place's outline { name, kind, ring } for lib/devpack/projectSearch.js
export async function searchPlaceOf(p = {}) {
  let place = null; let area = null;
  if (p.place) {
    try {
      const { placeById } = await import('../placeIndex');
      const { placeArea } = await import('../areaGeom');
      place = await placeById(String(p.place));
      const a = place ? placeArea(place) : null;
      if (a) area = { name: a.name, kind: a.kind, ring: a.ring };
    } catch { place = null; }
  }
  return { zone: searchZone({ barrio: p.barrio, place, q: p.q }), area };
}

// ── search decoration: badge + "Patrocinado" top 3 in a zone search ─────────────────────────
// result = searchListings() output; p = the search params; place = the picked place (or null).
// getByIds = lib/listings getListingsByIds (passed in to avoid an import cycle).
export async function decorateSearch(result, p = {}, { place = null, getByIds, email = viewerEmail(), now = Date.now() } = {}) {
  if (!result?.listings) return result;
  const projects = await getLiveProjects(email);
  if (!projects.length) return result;
  const idx = unitIndex(projects);
  const mark = (l) => (idx.has(l.id) ? { ...l, newProject: idx.get(l.id) } : l);
  let listings = result.listings.map(mark);
  const page = Math.max(1, parseInt(p.page, 10) || 1);
  const zone = searchZone({ barrio: p.barrio, place, q: p.q });
  let sponsored = [];
  if (page === 1 && zone && p.op !== 'alquiler' && getByIds) {
    sponsored = await sponsoredFor(zone, projects, getByIds, now);
    const ids = new Set(sponsored.map((l) => l.id));
    listings = [...sponsored, ...listings.filter((l) => !ids.has(l.id))];
  }
  return { ...result, listings, sponsoredCount: sponsored.length };
}

// The up-to-3 sponsored listings for a zone: for each sponsored project (rotated), its cheapest
// available listed unit, shaped like any search result + { sponsored, newProject }.
export async function sponsoredFor(zone, projects, getByIds, now = Date.now()) {
  const top = topSponsored(projects.filter((x) => x.sponsored), zone, { seed: rotationSeed(now) });
  const picks = top.map((pr) => ({ pr, u: pr.units.filter((u) => u.availability === 'available' && u.listed).sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity))[0] })).filter((x) => x.u);
  if (!picks.length) return [];
  const { listings } = await getByIds(picks.map((x) => x.u.id));
  const byId = new Map(listings.map((l) => [l.id, l]));
  return picks.map(({ pr, u }) => byId.get(u.id) && { ...byId.get(u.id), sponsored: true, newProject: { projectId: pr.id, projectName: pr.name, url: projectPath(pr) } }).filter(Boolean);
}

// ── listing page extras ───────────────────────────────────────────────────────────────────
// { newProject (when the listing is a unit of a live project), nearby (resale listings only) }
export async function listingExtras(listing, email = viewerEmail()) {
  const projects = await getLiveProjects(email);
  if (!projects.length || !listing) return { newProject: null, nearby: [] };
  const own = projects.find((p) => p.units.some((u) => u.id === listing.id));
  if (own) return { newProject: { id: own.id, name: own.name, url: projectPath(own), developer: { brand: own.developer?.brand, logo: own.developer?.logo } }, nearby: [] };
  // a unit of a project that isn't live any more is not a resale listing either
  const anyUnit = (await getCatalog()).all.some((p) => p.units.some((u) => u.id === listing.id));
  if (anyUnit) return { newProject: null, nearby: [] };
  const near = nearbyProjects({ lat: listing.lat, lng: listing.lng }, projects);
  return { newProject: null, nearby: near };
}

// Drop every cache that shows listings or projects (website + mobile feeds).
export function revalidateDevpack() {
  try { revalidateTag(DEVPACK_TAG); } catch { /* outside a request: the 60 s caches catch up */ }
  try { revalidateTag('listings'); } catch { /* idem */ }
}

export { projectPath, enc, inList };
