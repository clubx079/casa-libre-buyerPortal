// GET /api/ads?city=<listing city>&barrio=<listing neighbourhood>&ref=<listing id>
// → { ads: { sidebar: ad|null, mobile: ad|null } } — the ad for each placement on this listing,
// right now (country local time). Rules: lib/ads/core.js. Rows: lib/ads/data.js (30 s cache).
import { NextResponse } from 'next/server';
import { getActiveAds } from '@/lib/ads/data';
import { pickAd, publicAd, PLACEMENTS, COUNTRY_TZ } from '@/lib/ads/core';
import { COUNTRY } from '@/lib/country';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const sp = req.nextUrl.searchParams;
  const listing = { id: String(sp.get('ref') || '').slice(0, 80), city: String(sp.get('city') || '').slice(0, 80), barrio: String(sp.get('barrio') || '').slice(0, 80) };
  const { ads } = await getActiveAds();
  const tz = COUNTRY_TZ[COUNTRY.code] || COUNTRY_TZ.py;
  const now = Date.now();
  const out = Object.fromEntries(PLACEMENTS.map((placement) => [placement, publicAd(pickAd(ads, { placement, listing, now, tz }), placement)]));
  return NextResponse.json({ ads: out }, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}
