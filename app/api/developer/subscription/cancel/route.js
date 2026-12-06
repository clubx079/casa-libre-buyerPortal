// Cancel the plan at the end of the paid period — only after the minimum commitment (else 409
// { error: 'min_term', until }). The paid extras switch off at period end; the projects stay on the
// Developments pages. The developer gets the "cancel scheduled" email.
import { devContext, json, fail } from '@/lib/devpack/http';
import { cancelSubscription } from '@/lib/devpack/billing';
import { getSubscriptions } from '@/lib/devpack/account';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  const ctx = await devContext('developer');
  if (ctx.res) return ctx.res;
  const row = (await getSubscriptions(ctx.developer.id)).find((s) => ['active', 'past_due', 'canceling'].includes(s.status));
  if (!row) return fail('no_subscription', 404);
  const r = await cancelSubscription(row);
  if (!r.ok) return fail(r.error, 409, r.until ? { until: r.until } : {});
  return json(r);
}
