// After the card form succeeded: apply the paid first invoice now (the webhook does it too;
// whichever arrives first wins, the other is a no-op).
import { devContext, json, fail } from '@/lib/devpack/http';
import { confirmCheckout } from '@/lib/devpack/billing';
import { getSubscriptions } from '@/lib/devpack/account';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const row = (await getSubscriptions(ctx.developer.id)).find((s) => s.payment_method === 'card' && s.stripe_subscription_id && ['incomplete', 'active'].includes(s.status));
  if (!row) return fail('no_checkout', 404);
  return json(await confirmCheckout(row));
}
