// POST /api/ads/event { adId, kind: 'view'|'click', target?: 'whatsapp'|'site', placement, ref, city, barrio }
// Counts an ad view in ad_events (migration 031) for the admin's Ads page. Clicks normally go
// through GET /api/ads/go (counted there); this still accepts them. Accepts sendBeacon (text/plain JSON).
import { NextResponse } from 'next/server';
import { countAdEvent } from '@/lib/ads/count';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ok = (extra = {}) => NextResponse.json({ ok: true, ...extra }, { headers: { 'Cache-Control': 'no-store' } });

export async function POST(req) {
  let b = {};
  try { b = JSON.parse(await req.text()); } catch { return ok({ counted: false }); }
  const kind = b.kind === 'click' ? 'click' : b.kind === 'view' ? 'view' : null;
  if (!kind) return ok({ counted: false });
  const counted = await countAdEvent(req, { adId: b.adId, kind, target: b.target, placement: b.placement, ref: b.ref, city: b.city, barrio: b.barrio });
  return ok({ counted });
}
