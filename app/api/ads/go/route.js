// GET /api/ads/go?ad=<id>&to=wa|site&p=<placement>&ref=<listing id>&c=<city>&b=<barrio>
// Every ad button goes through here: we count the visit (ad_events, kind 'click', target
// 'whatsapp' | 'site') on our own server — so it is counted even with ad blockers, and for
// WhatsApp, where UTM tags can't travel — then send the person on with a 302:
//   to=wa   → the ad's wa.me link (with the advertiser's ready message)
//   to=site → the ad's website with our UTM tags (utm_source=casa-libre, utm_medium=property_ad,
//             utm_campaign=<advertiser>, utm_content=<placement>), always on
// The destination comes from the ad row, never from the URL, so this is not an open redirect.
import { NextResponse } from 'next/server';
import { getActiveAds } from '@/lib/ads/data';
import { adHref, waHref, PLACEMENTS } from '@/lib/ads/core';
import { countAdEvent } from '@/lib/ads/count';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const go = (req, to) => NextResponse.redirect(new URL(to, req.nextUrl.origin), { status: 302, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer-when-downgrade' } });

export async function GET(req) {
  const sp = req.nextUrl.searchParams;
  const id = String(sp.get('ad') || '').slice(0, 80);
  const wantWa = sp.get('to') === 'wa';
  const placement = [...PLACEMENTS, 'app'].includes(sp.get('p')) ? sp.get('p') : 'sidebar';   // app = the mobile app's card
  let ad = (await getActiveAds()).ads.find((a) => String(a.id) === id);
  if (!ad && id) ad = (await getActiveAds({ fresh: true })).ads.find((a) => String(a.id) === id);   // just created
  if (!ad) return go(req, '/');
  const wa = waHref(ad); const site = adHref(ad, placement);
  const dest = wantWa ? wa || site : site || wa;
  if (!dest) return go(req, '/');
  await countAdEvent(req, {
    adId: ad.id, kind: 'click', target: dest === wa ? 'whatsapp' : 'site', placement,
    ref: sp.get('ref'), city: sp.get('c'), barrio: sp.get('b'),
  });
  return go(req, dest);
}
