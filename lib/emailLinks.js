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

// Where the contact button sends the person, with no page in between (owner 2026-12-05):
//   phone (iPhone / Android)            → mailto: (opens their mail app)
//   computer + Gmail / Google Workspace → Gmail's "new message", addressed + subject filled in
//   computer + Outlook.com / Hotmail    → Outlook.com's "new message"
//   computer + Microsoft 365 (work)     → Outlook on the web's "new message"
//   anything else                       → mailto: (like a plain email link)
// The provider comes from the link (?m=…), set per recipient when the email is sent (MX lookup).
export const PROVIDERS = ['gmail', 'outlook', 'o365'];
const MOBILE = /iphone|ipad|ipod|android|mobile/i;

export function composeTarget(def, { provider = '', ua = '' } = {}) {
  const mailto = mailtoHref(def);
  if (MOBILE.test(ua) || !PROVIDERS.includes(provider)) return mailto;
  const to = encodeURIComponent(def.to);
  const su = encodeURIComponent(def.subject || '');
  if (provider === 'gmail') return `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${su}`;
  if (provider === 'outlook') return `https://outlook.live.com/mail/0/deeplink/compose?to=${to}&subject=${su}`;
  return `https://outlook.office.com/mail/deeplink/compose?to=${to}&subject=${su}`;
}
