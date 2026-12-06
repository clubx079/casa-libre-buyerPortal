// Server-side marketplace search: one page of matches + exact count. Thin
// wrapper over lib/marketplace.searchListings (shared with the SSR page).
import { NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { searchListings } from '@/lib/marketplace';
import { withSellerPhotosPage } from '@/lib/sellerPhotos';
import { decorateSearch, getLiveProjects } from '@/lib/devpack/data';
import { isProjectsType, searchProjects } from '@/lib/devpack/projectSearch';
import { getUsdToLocal } from '@/lib/fx';
import { getListingsByIds } from '@/lib/listings';
import { placeById } from '@/lib/placeIndex';

export const dynamic = 'force-dynamic';

// Cached per filter combination for 60 s (and dropped on any listings change via the
// 'listings' tag). Ad traffic lands on a handful of identical searches, so this keeps
// a spike off the database — only the first request per combo per minute queries it.
// n/s/e/w = the visible map area (lib/mapArea.js), rounded to ~100 m by the client.
const SEARCH_KEYS = ['op', 'type', 'beds', 'q', 'place', 'barrio', 'seller', 'height', 'sort', 'page', 'pageSize', 'priceMin', 'priceMax', 'n', 's', 'e', 'w',
  // "More filters" (lib/marketplace.js moreFilterParts) + the developments' own (lib/devpack/projectSearch.js)
  'verified', 'baths', 'parking', 'areaMin', 'areaMax', 'days', 'photos', 'stage', 'delivery', 'developer'];
const cachedSearch = unstable_cache(
  async (key, p) => searchListings(p),
  ['cl-listing-search-v1'],
  { revalidate: 60, tags: ['listings'] },
);

export async function POST(req) {
  let b = {};
  try { b = await req.json(); } catch { b = {}; }
  // Only the known filter fields, in a fixed order → a stable cache key (and nothing
  // arbitrary from the body reaches the query builder).
  const p = {};
  for (const k of SEARCH_KEYS) if (b?.[k] !== undefined && b[k] !== null && b[k] !== '') p[k] = b[k];
  // Type "Proyectos en desarrollo": the developments themselves (lib/devpack/projectSearch.js)
  if (isProjectsType(p.type)) {
    const [projects, rate] = await Promise.all([getLiveProjects().catch(() => []), getUsdToLocal().catch(() => null)]);
    return NextResponse.json(searchProjects(projects, p, { rate }));
  }
  // seller_photo (the owner's approved profile photo) is attached after the cache.
  const r = await withSellerPhotosPage(await cachedSearch(JSON.stringify(p), p));
  // Developer packages (after the cache, per visitor: the country switch can hide them):
  // "Nuevo Proyecto" badge on units + the zone's "Patrocinado" top 3 first on page 1.
  const place = p.place ? await placeById(String(p.place)).catch(() => null) : null;
  return NextResponse.json(await decorateSearch(r, p, { place, getByIds: getListingsByIds }).catch(() => r));
}
