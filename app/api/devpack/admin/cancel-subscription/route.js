// The admin portal (developer deleted / plan cancelled by the team): cancel the developer's open
// subscription NOW, no proration refund. Card: the Stripe subscription is cancelled; bank: our row only.
// POST { developerId }, header x-devpack-secret: DEVPACK_REVALIDATE_SECRET (constant-time compare)
//   → { ok, canceled, subscriptionId } (subscriptionId = the dev_subscriptions row; null when none was open)
import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { adminCancelSubscription } from '@/lib/devpack/billing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const same = (a, b) => { const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b || '')); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };

export async function POST(req) {
  const secret = process.env.DEVPACK_REVALIDATE_SECRET;
  if (!secret || !same(req.headers.get('x-devpack-secret'), secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  let b = {};
  try { b = await req.json(); } catch { b = {}; }
  if (!/^[0-9a-f-]{36}$/i.test(String(b.developerId || ''))) return NextResponse.json({ ok: false, error: 'bad_developer' }, { status: 400 });
  try {
    const r = await adminCancelSubscription(b.developerId);
    return NextResponse.json(r, { status: r.ok ? 200 : 502 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: 'failed', detail: String(e?.message || e).slice(0, 200) }, { status: 500 });
  }
}
