// Tracked links for email campaigns: /e/<campaign>/<link>. Every destination is fixed here
// (never taken from the URL), so this is not an open redirect.
//   kind 'mailto' → opens a ready email to us (the "Contáctanos" button); the click is counted
//                   in PostHog (email_link_click) for the admin's Email campaigns page.
//   kind 'ad'     → an advertiser's website: counted as a click on their ad (ad_events, placement
//                   'email', target 'site' — admin → Ads → the ad's Analytics, "Email campaign")
//                   and in PostHog, then on to their site with the campaign's UTM tags.

export const EMAIL_CAMPAIGNS = {
  // Roland 2026-12-04: "Casa-Libre se une a Casa Limpia" to all users.
  casa_limpia_partner: {
    utm: { utm_source: 'email', utm_medium: 'blast', utm_campaign: 'casa_limpia_partner' },
    links: {
      contact: { kind: 'mailto', to: 'info@casa-libre.com', subject: 'Quiero anunciar en Casa-Libre' },
      casa_limpia: { kind: 'ad', adId: 'f0236109-0ba2-4f93-93a8-157e149c79c6', fallback: 'https://www.casa-limpia.com.py' },
    },
  },
};

const SLUG = /^[a-z0-9_]{1,60}$/;

// → { campaign, link, def } or null
export function findEmailLink(campaign, link) {
  if (!SLUG.test(String(campaign || '')) || !SLUG.test(String(link || ''))) return null;
  const c = EMAIL_CAMPAIGNS[campaign];
  const def = c?.links?.[link];
  return def ? { campaign, link, def, utm: c.utm } : null;
}

export const mailtoHref = (def) => `mailto:${def.to}${def.subject ? `?subject=${encodeURIComponent(def.subject)}` : ''}`;

// The advertiser's site with the campaign's UTM tags (+ utm_content=<link>); null if not http(s).
export function withCampaignUtm(url, utm, content) {
  let u;
  try { u = new URL(String(url || '').trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  for (const [k, v] of Object.entries(utm || {})) u.searchParams.set(k, v);
  if (content) u.searchParams.set('utm_content', content);
  return u.toString();
}

// The page a mailto link opens: sends the browser straight on to the email app, and shows the
// address + a button in case it doesn't (webmail, no mail app set up).
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function mailtoPage(def) {
  const href = mailtoHref(def);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${esc(href)}"><title>Casa-Libre — Contacto</title></head>
<body style="margin:0;background:#f9f4ee;font-family:Helvetica,Arial,sans-serif;color:#111;display:flex;min-height:100vh;align-items:center;justify-content:center">
<div style="max-width:420px;margin:24px;background:#fff;border:1.5px solid rgba(17,17,17,.12);border-radius:20px;padding:28px;text-align:center">
<div style="font-size:22px;font-weight:700;letter-spacing:-0.03em;margin-bottom:14px">casa-libre</div>
<p style="font-size:15px;line-height:1.55;color:rgba(17,17,17,.7);margin:0 0 18px">Escríbenos a <b style="color:#111">${esc(def.to)}</b>. Con gusto conversamos contigo.</p>
<a href="${esc(href)}" style="display:block;background:#111;color:#f9f4ee;text-decoration:none;font-size:16px;font-weight:700;padding:14px 20px;border-radius:999px">Escribir un email</a>
</div><script>location.href=${JSON.stringify(href)}</script></body></html>`;
}
