// Undo a scheduled downgrade (before its date): POST → { ok }.
import { devContext, json, fail } from '@/lib/devpack/http';
import { undoDowngrade } from '@/lib/devpack/billing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const r = await undoDowngrade(ctx.developer);
  if (!r.ok) return fail(r.error, r.error === 'stripe_failed' ? 502 : 409);
  return json(r);
}
