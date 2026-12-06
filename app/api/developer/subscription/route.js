// GET → the Plan tab's data: the saved card ("Visa 4242"), the current subscription, when cancel /
// downgrade become possible, a scheduled downgrade (and which projects it pauses), an open bank
// upgrade invoice, and for every other plan the upgrade (prorated amount due today) or downgrade
// (date, projects that would pause) — lib/devpack/billing.js planOptions.
import { devContext, json } from '@/lib/devpack/http';
import { planOptions } from '@/lib/devpack/billing';
import { getUserBillingRow } from '@/lib/billing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const user = await getUserBillingRow(ctx.session.uid);
  return json(await planOptions(ctx.developer, user));
}
