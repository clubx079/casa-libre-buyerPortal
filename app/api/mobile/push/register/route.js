// POST /api/mobile/push/register { token, platform, appVersion?, deviceName?, installId?, interests? }
// The mobile app calls this on every launch once notifications are allowed:
//   signed in (cl_session cookie) → the token is linked to the account
//   nobody signed in              → a guest phone (migration 034), for buyer notifications
// interests = what the phone looks at (places searched, saved listings) — lib/push.js cleanInterests.
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import * as db from '@/lib/db';
import { registerToken } from '@/lib/push';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const s = getSession();
  const b = await req.json().catch(() => ({}));
  try {
    const r = await registerToken(db, s?.uid || null, b);
    if (r.error) return NextResponse.json(r, { status: 400 });
    return NextResponse.json(r);
  } catch {
    // Before migration 011 (no table) or 034 (guest phones: user_id still required) — the app just carries on.
    return NextResponse.json({ error: 'push_unavailable', pending: true }, { status: 503 });
  }
}
