// POST /api/ads/event { adId, kind: 'view'|'click', placement, ref, city, barrio }
// Counts an ad view / click in ad_events (migration 031) for the admin's Ads page. Bots and the
// built-in fallback ad (no DB row) are not counted. Accepts sendBeacon (text/plain JSON). Never fails loudly.
import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { insert } from '@/lib/db';
import { getClientIP } from '@/lib/ip';
import { isUuid, PLACEMENTS } from '@/lib/ads/core';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp\/|preview|curl\/|wget|python-requests|headless|lighthouse/i;
const ok = (extra = {}) => NextResponse.json({ ok: true, ...extra }, { headers: { 'Cache-Control': 'no-store' } });
const clip = (v, n) => (v == null || v === '' ? null : String(v).slice(0, n));

export async function POST(req) {
  let b = {};
  try { b = JSON.parse(await req.text()); } catch { return ok({ counted: false }); }
  const kind = b.kind === 'click' ? 'click' : b.kind === 'view' ? 'view' : null;
  if (!kind || !isUuid(b.adId)) return ok({ counted: false });
  const ua = req.headers.get('user-agent') || '';
  if (BOT.test(ua)) return ok({ counted: false });
  const day = new Date().toISOString().slice(0, 10);
  const visitor = crypto.createHash('sha256').update(`${getClientIP(req) || ''}|${ua}|${day}`).digest('hex').slice(0, 32);
  const counted = await insert('ad_events', [{
    ad_id: b.adId, kind, placement: PLACEMENTS.includes(b.placement) ? b.placement : null,
    property_id: isUuid(b.ref) ? b.ref : null, city: clip(b.city, 80), barrio: clip(b.barrio, 80), visitor_hash: visitor,
  }], { returning: 'minimal' }).then(() => true).catch(() => false);
  return ok({ counted });
}
