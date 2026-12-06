// Plan & payment. GET ?plan=&months=&coupon= → the quote (admin prices, FUNDADOR spots counted).
// POST { plan, months, coupon, method: 'card'|'bank', zone, zoneCity, card: 'saved'|'new' }
//   card + saved card → charged now: { paid } | { requiresAction, clientSecret } (3-D Secure) |
//     { declined, clientSecret } (finish with another card); card 'new' → { clientSecret, amountDue }
//   for the Stripe card form; bank → the team sends a US$ invoice.
import { devContext, json, fail, readJson } from '@/lib/devpack/http';
import { startCheckout, priceChoice } from '@/lib/devpack/billing';
import { getUserBillingRow } from '@/lib/billing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const sp = req.nextUrl.searchParams;
  const r = await priceChoice({ planCode: sp.get('plan'), months: Number(sp.get('months') || 1), coupon: sp.get('coupon') || '', developerId: ctx.developer.id, taxId: ctx.developer.tax_id });
  return json(r.ok ? { ok: true, quote: r.quote } : { ok: false, error: r.error, quote: r.quote || null });
}

export async function POST(req) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const b = await readJson(req);
  const user = await getUserBillingRow(ctx.session.uid);
  const r = await startCheckout({ developer: ctx.developer, user, planCode: b.plan, months: Number(b.months) || 1, coupon: b.coupon || '', method: b.method === 'bank' ? 'bank' : 'card', zone: b.zone, zoneCity: b.zoneCity, card: b.card === 'new' ? 'new' : 'saved' });
  if (!r.ok) return fail(r.error, ['already_subscribed', 'zone_full'].includes(r.error) ? 409 : r.error === 'stripe_failed' ? 502 : 400, r.detail ? { detail: String(r.detail).slice(0, 200) } : {});
  return json(r);
}
