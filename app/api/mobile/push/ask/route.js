// POST /api/mobile/push/ask { outcome, moment, plan?, platform, appVersion?, installId?, times? }
// The app logs its notifications card (shown / "Ahora no" / allowed / denied) and the Account
// switch, with the moment that opened it — lib/pushAsks.js, migration 036. Signed in → user_id.
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import * as db from '@/lib/db';
import { recordAsk } from '@/lib/pushAsks';
import { maybeWelcome, isTurnOn } from '@/lib/welcomePush';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const s = getSession();
  const b = await req.json().catch(() => ({}));
  try {
    const r = await recordAsk(db, s?.uid || null, b, { session: s, country: req.headers.get('cf-ipcountry') || '' });
    if (r.error) return NextResponse.json(r, { status: 400 });
    // notifications just turned ON → the welcome notification (once the phone is linked)
    if (isTurnOn(b)) maybeWelcome(db, b?.installId, { lang: b?.lang }).catch(() => {});
    return NextResponse.json(r);
  } catch {
    // before migration 036 — the app just carries on
    return NextResponse.json({ error: 'unavailable', pending: true }, { status: 503 });
  }
}
