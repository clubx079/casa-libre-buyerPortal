// Compact map pins for the current filter (capped, Paraguay-bounded), cached per
// filter combo. Thin wrapper over lib/marketplace.getPins.
import { NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { getPins } from '@/lib/marketplace';
import { attachPinPhotos } from '@/lib/sellerPhotos';
import { getLiveProjects, searchZoneOf as zoneOf } from '@/lib/devpack/data';
import { rotationSeed } from '@/lib/devpack/core';
import { isProjectsType, projectPins } from '@/lib/devpack/projectSearch';
import { getUsdToLocal } from '@/lib/fx';

export const dynamic = 'force-dynamic';

const cachedPins = unstable_cache(
  async (key, p) => getPins(p),
  ['cl-listing-pins-v4'],
  { revalidate: 120, tags: ['listings'] },
);

export async function GET(req) {
  const sp = req.nextUrl.searchParams;
  const p = Object.fromEntries(['op', 'type', 'beds', 'priceMin', 'priceMax', 'barrio', 'seller', 'q', 'place', 'height', 'verified', 'baths', 'parking', 'areaMin', 'areaMax', 'days', 'photos', 'stage', 'delivery', 'developer'].map((k) => [k, sp.get(k) || '']));
  // Type "Proyectos en desarrollo": one pin per development (lib/devpack/projectSearch.js)
  if (isProjectsType(p.type)) {
    const [projects, rate] = await Promise.all([getLiveProjects().catch(() => []), getUsdToLocal().catch(() => null)]);
    const pins = projectPins(projects, p, { rate, zone: await zoneOf(p), seed: rotationSeed() });
    return NextResponse.json({ pins, count: pins.length });
  }
  // sp = the seller's approved profile photo (map popup), attached after the cache.
  const pins = await attachPinPhotos(await cachedPins(JSON.stringify(p), p));
  return NextResponse.json({ pins, count: pins.length });
}
