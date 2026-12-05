// POST /api/mobile/push/register { token, platform, appVersion?, deviceName?, installId?, interests? }
// The mobile app calls this on every launch once notifications are allowed:
//   signed in (cl_session cookie) → the token is linked to the account
//   nobody signed in              → a guest phone (migration 034), for buyer notifications
// interests = what the phone looks at (places searched, saved listings) — lib/push.js cleanInterests.
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import * as db from '@/lib/db';
import { registerToken } from '@/lib/push';
import { maybeWelcome } from '@/lib/welcomePush';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const s = getSession();
  const b = await req.json().catch(() => ({}));
  // the city of the phone's IP (Cloudflare) — buyer notifications fall back to it when the person
  // has not searched a place yet. Only the server sets it.
  let ipCity = '';
  try { ipCity = decodeURIComponent(req.headers.get('cf-ipcity') || '').trim().slice(0, 80); } catch { ipCity = ''; }
  if (b && typeof b === 'object') b.interests = { ...(b.interests && typeof b.interests === 'object' ? b.interests : {}), ipCity };
  try {
    const r = await registerToken(db, s?.uid || null, b);
    if (r.error) return NextResponse.json(r, { status: 400 });
    // linked after a turn-on step (lib/welcomePush.js) → the welcome notification
    maybeWelcome(db, b?.installId, { lang: b?.interests?.lang }).catch(() => {});
    return NextResponse.json(r);
  } catch {
    // Before migration 011 (no table) or 034 (guest phones: user_id still required) — the app just carries on.
    return NextResponse.json({ error: 'push_unavailable', pending: true }, { status: 503 });
  }
}
