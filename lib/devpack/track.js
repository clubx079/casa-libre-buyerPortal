// Who / from where, for the New developments tracking (owner 2026-12-06: "which user, from which location,
// contacted on WhatsApp or visited the website link of what new development project").
// Saved on dev_leads (the form before WhatsApp / "contact me") and dev_clicks (WhatsApp opens + developer
// website / Instagram / Facebook visits) — migration 037. The admin's "New development leads" page reads them.
// Pure (tests/devpackTrack.test.mjs): takes headers / cookie values / strings, never reads the request itself.
import { contactGeo } from '../contactGeo.js';
import { attributionFromCookie } from '../attribution.js';

const cut = (v, n) => (v == null || v === '' ? null : String(v).slice(0, n));
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v) => UUID.test(String(v || ''));

export function deviceOf(ua = '') {
  const s = String(ua);
  if (/iPad/i.test(s)) return 'iPad';
  if (/iPhone|iPod/i.test(s)) return 'iPhone';
  if (/Android/i.test(s)) return /Mobile/i.test(s) ? 'Android phone' : 'Android tablet';
  if (/Windows/i.test(s)) return 'Windows computer';
  if (/Macintosh|Mac OS X/i.test(s)) return 'Mac';
  if (/CrOS/i.test(s)) return 'Chromebook';
  if (/Linux/i.test(s)) return 'Linux computer';
  return s ? 'Other' : null;
}
export function browserOf(ua = '') {
  const s = String(ua);
  if (/CasaLibre|Expo|okhttp|CFNetwork/i.test(s)) return 'Casa-Libre app';
  if (/Edg\//.test(s)) return 'Edge';
  if (/OPR\/|Opera/.test(s)) return 'Opera';
  if (/SamsungBrowser/.test(s)) return 'Samsung Internet';
  if (/FBAN|FBAV|Instagram/.test(s)) return 'Facebook/Instagram in-app';
  if (/Firefox\//.test(s)) return 'Firefox';
  if (/Chrome\//.test(s)) return 'Chrome';
  if (/Safari\//.test(s)) return 'Safari';
  return s ? 'Other' : null;
}

// the utm_* of a page URL (the project page the visitor was on), or null
export function utmOf(pageUrl) {
  let u; try { u = new URL(pageUrl); } catch { return null; }
  const out = {};
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid']) {
    const v = u.searchParams.get(k); if (v) out[k.replace(/^utm_/, '')] = cut(v, 120);
  }
  return Object.keys(out).length ? out : null;
}

// The visit's source (cl_st session cookie, lib/attribution.js sessionTouch) as utm fields, or null.
// session: true marks that it came from earlier in the visit, not from the page the click was on.
export function sessionUtm(raw) {
  const t = attributionFromCookie(raw);
  if (!t) return null;
  const out = { source: cut(t.source, 120), medium: cut(t.medium, 120), campaign: cut(t.campaign, 120), content: cut(t.content, 120), term: cut(t.term, 120) };
  for (const k of Object.keys(out)) if (!out[k]) delete out[k];
  if (out.medium === 'none') delete out.medium;
  return out.source && out.source !== 'direct' ? { ...out, session: true } : null;
}

// headers: a Headers object · cookies: { cl_ft, cl_st, ph_distinct_id } raw values · userId: the signed-in account
// utm: the page's own utm_* first; without them, the visit's source (cl_st) — so a click pages after an
// ad landing still shows the ad.
export function visitorInfo(headers, { cl_ft = null, cl_st = null, ph_distinct_id = null, userId = null, pageUrl = null } = {}) {
  const ua = headers.get('user-agent') || '';
  const geo = contactGeo(headers);
  let ref = null; try { ref = headers.get('referer') ? new URL(headers.get('referer')).toString() : null; } catch { ref = null; }
  return {
    user_id: isUuid(userId) ? userId : null,
    ip: geo.buyer_ip, country: geo.buyer_country, city: geo.buyer_city,
    device: deviceOf(ua), browser: browserOf(ua), user_agent: cut(ua, 300),
    referrer: cut(ref, 300), page_url: cut(pageUrl || ref, 300),
    utm: utmOf(pageUrl || ref || '') || sessionUtm(cl_st),
    first_touch: attributionFromCookie(cl_ft),
    ph_distinct_id: cut(ph_distinct_id, 120),
  };
}

// A developer link with our UTM tags (their analytics see Casa-Libre as the source). Keeps their own query;
// an existing utm_* is replaced. Only http(s) links; anything else → null.
export function utmLink(url, { project = '', content = 'website' } = {}) {
  let u; try { u = new URL(url); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  u.searchParams.set('utm_source', 'casa-libre');
  u.searchParams.set('utm_medium', 'new_development');
  if (project) u.searchParams.set('utm_campaign', String(project).slice(0, 80));
  u.searchParams.set('utm_content', content);
  return u.toString();
}

// whatsapp_tap / callback_tap = the first tap on the page's WhatsApp / "contact me" button, which opens the form (migration 038)
export const CLICK_KINDS = ['whatsapp', 'website', 'instagram', 'facebook', 'brochure', 'whatsapp_tap', 'callback_tap'];
export const TAP_KINDS = { whatsapp: 'whatsapp_tap', callback: 'callback_tap' };
