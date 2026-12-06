// After the card form / 3-D Secure of an upgrade: POST { paymentIntentId } → the upgrade is applied
// (the Stripe webhook payment_intent.succeeded does the same; whichever comes first wins).
import { devContext, json, fail, readJson } from '@/lib/devpack/http';
import { confirmUpgrade } from '@/lib/devpack/billing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const b = await readJson(req);
  const r = await confirmUpgrade(ctx.developer, b.paymentIntentId);
  if (!r.ok) return fail(r.error || 'failed', r.error === 'not_found' ? 404 : 409, r.status ? { status: r.status } : {});
  return json(r);
}
