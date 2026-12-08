// One Stripe webhook for all 5 countries (owner 2026-12-08). The live Stripe account is shared, but each
// country's site has its own database, so the endpoint (casa-libre.com.py) passes events for another
// country to that country's site. Every developer-plan payment carries metadata.country (billing.js);
// the other site fetches the event from Stripe itself before acting, so the hop needs no shared secret.
// Pure helpers (no server-only imports) so they can be unit tested.

const invMeta = (inv) => inv?.subscription_details?.metadata || inv?.parent?.subscription_details?.metadata || inv?.lines?.data?.[0]?.metadata || {};

// The country code a developer-plan event belongs to ('' when the event carries none).
export function eventCountry(event) {
  const obj = event?.data?.object || {};
  const meta = obj.object === 'invoice' ? invMeta(obj) : (obj.metadata || {});
  return String(meta.country || '').trim().toLowerCase();
}

// Where to send the event: null = handle here (this country, or no country on it).
// countries: [{ code, url }] (lib/country.js ALL_COUNTRIES).
export function relayTarget(event, hereCode, countries = []) {
  const c = eventCountry(event);
  if (!c || c === String(hereCode || '').toLowerCase()) return null;
  const site = countries.find((x) => x.code === c);
  if (!site?.url) return { unknown: c };
  return { country: c, url: `${String(site.url).replace(/\/+$/, '')}/api/stripe/devpack-webhook/relay` };
}

export const isEventId = (id) => typeof id === 'string' && /^evt_[A-Za-z0-9]{8,80}$/.test(id);
