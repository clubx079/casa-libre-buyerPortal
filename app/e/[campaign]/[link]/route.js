// /e/<campaign>/<link> — a tracked link in a Casa-Libre email campaign (lib/emailLinks.js).
// Counts the click on our server (link previewers / bots are not counted), then:
//   mailto link → straight to a new email to us: the mail app on phones, Gmail / Outlook's
//                 "new message" on computers (?m= set per recipient), else mailto:
//   ad link     → also a click on the advertiser's ad (ad_events placement 'email', target
//                 'site'), then 302 to their website with the campaign's UTM tags
// PostHog event: email_link_click { campaign, link, site_country } — the admin's Email
// campaigns page reads it (e.g. how many people pressed "Contáctanos").
import { NextResponse } from 'next/server';
import { COUNTRY_CODE } from '@/lib/country';
import { getActiveAds } from '@/lib/ads/data';
import { countAdEvent, isBot } from '@/lib/ads/count';
import { findEmailLink, composeTarget, withCampaignUtm } from '@/lib/emailLinks';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PH_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const PH_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com';
const NO_STORE = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };

function recordClick(req, props) {
  if (!PH_KEY || isBot(req)) return Promise.resolve();
  const ip = (req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0] || '').trim() || undefined;
  return fetch(`${PH_HOST}/capture/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: PH_KEY, event: 'email_link_click', distinct_id: ip || `email:${props.campaign}`,
      properties: { site_country: COUNTRY_CODE, country: COUNTRY_CODE, ...props, utm_source: 'email', utm_campaign: props.campaign, $ip: ip, $useragent: (req.headers.get('user-agent') || '').slice(0, 200) },
    }),
    signal: AbortSignal.timeout(3000),
  }).catch(() => {});
}

export async function GET(req, { params }) {
  const found = findEmailLink(params?.campaign, params?.link);
  if (!found) return NextResponse.redirect(new URL('/', req.nextUrl.origin), { status: 302, headers: NO_STORE });
  const { campaign, link, def, utm } = found;

  if (def.kind === 'mailto') {
    // straight on to a new email (mail app on phones, Gmail / Outlook on computers) — no page
    const provider = String(req.nextUrl.searchParams.get('m') || '').toLowerCase();
    await recordClick(req, { campaign, link, provider: provider || null });
    return NextResponse.redirect(new URL(composeTarget(def, { provider, ua: req.headers.get('user-agent') || '' })), { status: 302, headers: NO_STORE });
  }

  // advertiser link: their current website from the ad row (falls back to the fixed address)
  let ad = (await getActiveAds()).ads.find((a) => String(a.id) === def.adId);
  if (!ad) ad = (await getActiveAds({ fresh: true })).ads.find((a) => String(a.id) === def.adId);
  const dest = withCampaignUtm(ad?.link_url || def.fallback, utm, 'casa_libre_email');
  await Promise.all([
    recordClick(req, { campaign, link }),
    ad ? countAdEvent(req, { adId: ad.id, kind: 'click', target: 'site', placement: 'email' }) : Promise.resolve(false),
  ]);
  return NextResponse.redirect(dest || new URL('/', req.nextUrl.origin), { status: 302, headers: { ...NO_STORE, 'Referrer-Policy': 'no-referrer-when-downgrade' } });
}
