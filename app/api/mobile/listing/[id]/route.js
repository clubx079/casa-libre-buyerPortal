// Single listing for the mobile app. `id` is the property UUID (or slug).
import { NextResponse } from 'next/server';
import { withAbsolutePlaceholder } from '@/lib/noPhoto';
import { publicOrigin } from '@/lib/publicOrigin';
import { getListing } from '@/lib/listings';
import { attachSellerPhoto } from '@/lib/sellerPhotos';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'public, max-age=120',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function GET(req, { params }) {
  try {
    const l = await getListing(params.id);
    // The app doesn't show "Contact seller for …" yet (lib/unverified.js): listings with a
    // field we couldn't verify stay website-only for now.
    // v=2 (app OTA 2026-12-06) shows those fields as "Contact seller for …"; older builds still can't.
    const v2 = new URL(req.url).searchParams.get('v') === '2';
    if (!l || (l.unverified && !v2)) return NextResponse.json({ error: 'not_found' }, { status: 404, headers: CORS });
    // The seller's approved photo and "Perfil profesional" (name, title, company, website), only for
    // listings a seller published, exactly as the website's property page shows them.
    // the no-photo placeholder as an absolute URL the app can load (lib/noPhoto.js)
    return NextResponse.json({ listing: withAbsolutePlaceholder(await attachSellerPhoto(l), publicOrigin(req)) }, { headers: CORS });
  } catch (e) {
    return NextResponse.json({ error: 'failed', detail: String(e?.message || e) }, { status: 500, headers: CORS });
  }
}
