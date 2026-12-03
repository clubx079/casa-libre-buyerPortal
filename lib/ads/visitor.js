// Ads — who saw / tapped an ad: IP, country / region / city (Cloudflare headers), the device
// (from the user agent) and the signed-in account. Pure: takes a Headers object + the verified
// session (tests/ads.test.mjs). Saved on each ad_events row (migration 033).
import { contactGeo } from '../contactGeo.js';

// The device family, from the user agent. The app's own requests say "Expo"/"okhttp"/"CFNetwork".
export function deviceOf(ua = '') {
  const s = String(ua);
  if (/iPad/i.test(s)) return 'iPad';
  if (/iPhone|iPod/i.test(s) || /CFNetwork|Darwin/i.test(s)) return 'iPhone';
  if (/Android|okhttp/i.test(s)) return 'Android';
  if (/Windows/i.test(s)) return 'Windows';
  if (/Macintosh|Mac OS X/i.test(s)) return 'Mac';
  if (/Linux|CrOS/i.test(s)) return 'Linux';
  return s ? 'Other' : null;
}

export const VISITOR_COLS = ['ip', 'visitor_country', 'visitor_region', 'visitor_city', 'user_id', 'device'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function visitorFields(headers, session = null) {
  const g = contactGeo(headers);
  let region = null;
  try { region = decodeURIComponent(headers.get('cf-region') || '').trim().slice(0, 80) || null; } catch { region = null; }
  const uid = session?.uid && UUID.test(String(session.uid)) ? String(session.uid) : null;
  return {
    ip: g.buyer_ip,
    visitor_country: g.buyer_country,
    visitor_region: region,
    visitor_city: g.buyer_city,
    user_id: uid,
    device: deviceOf(headers.get('user-agent') || ''),
  };
}
