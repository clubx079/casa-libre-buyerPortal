// Read-only listings feed for the Casa Libre mobile app (React Native / Expo).
// Reuses the same server-side query + shape + completeness gate as the website,
// so the secret AiroBase key never leaves the server. CORS-open (public data).
import { NextResponse } from 'next/server';
import { withAbsolutePlaceholder } from '@/lib/noPhoto';
import { publicOrigin } from '@/lib/publicOrigin';
import { getListings, getMobileSlimListings, getMobileSlimListingsV2 } from '@/lib/listings';
import { attachSellerPhotos } from '@/lib/sellerPhotos';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// No wildcard cross-origin allowance: only the native app (not subject to CORS)
// and the same-origin site consume this. Dropping `Access-Control-Allow-Origin: *`
// blocks browser-based cross-origin scrapers with zero impact on the native app.
const CORS = {
  'Cache-Control': 'public, max-age=120',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function GET(req) {
  try {
    const url = new URL(req.url);
    const modeParam0 = url.searchParams.get('mode');
    const mode0 = modeParam0 === 'venta' || modeParam0 === 'alquiler' ? modeParam0 : undefined;
    // Slim feed (map-first app): the whole catalog, but ONLY card/map fields + cover
    // url — no phone/contact/description/image array. Cached 5 min server-side.
    if (url.searchParams.get('slim') === '1') {
      // v=2 (app OTA 2026-12-06): the website's whole set, land + "Contact seller for price" included
      const v2 = url.searchParams.get('v') === '2';
      const { rate, totalCount, listings } = await (v2 ? getMobileSlimListingsV2 : getMobileSlimListings)(mode0);
      // seller_photo (the seller's approved profile photo) is attached after the cache, as on the website
      const withPhotos = await attachSellerPhotos(listings);
      const origin = publicOrigin(req);   // the no-photo placeholder as an absolute URL (lib/noPhoto.js)
      return NextResponse.json({ rate, count: withPhotos.length, total: totalCount, listings: withPhotos.map((l) => withAbsolutePlaceholder(l, origin)) }, { headers: CORS });
    }
    // Clamp to the app's real need (≤600). Was 5000 — a single call that dumped
    // the whole catalog. The app requests 600, so this is invisible to it.
    const limit = Math.min(parseInt(url.searchParams.get('limit') || '600', 10) || 600, 600);
    const modeParam = url.searchParams.get('mode');
    const mode = modeParam === 'venta' || modeParam === 'alquiler' ? modeParam : undefined;
    // Pass mode so the fetch AND the exact count are per-mode — `totalCount` is the
    // real total for THIS view, not the all-modes total.
    const { rate, listings, totalCount } = await getListings({ limit, mode });
    // `total` = the real active-inventory total for this view (uncapped, count=exact);
    // the app shows it as the "N results" count instead of the load cap (600).
    // The app doesn't show "Contact seller for …" yet (lib/unverified.js): listings with a
    // field we couldn't verify stay website-only for now.
    const shown = listings.filter((l) => !l.unverified);
    const withPhotos = await attachSellerPhotos(shown);
    const origin = publicOrigin(req);
    return NextResponse.json({ rate, count: withPhotos.length, total: totalCount, listings: withPhotos.map((l) => withAbsolutePlaceholder(l, origin)) }, { headers: CORS });
  } catch (e) {
    return NextResponse.json({ error: 'failed', detail: String(e?.message || e) }, { status: 500, headers: CORS });
  }
}
