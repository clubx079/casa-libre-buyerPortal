// GET /api/mobile/notifications?install_id=<app install id>
//   header X-Push-Token: this phone's Expo push token (optional; kept out of the URL and logs)
// → { items: [{ id, title, body, kind, url, sent_at }], now }   newest first, at most 100
// The app's Notifications page and the unread bell on its Search screen (owner 2026-12-10).
// Signed in (cl_session cookie) → the account's notifications + this phone's guest ones;
// otherwise only this phone's guest ones (lib/pushInbox.js). Read-only: push_log is not changed —
// what has been read is kept on the phone.
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import * as db from '@/lib/db';
import { inboxFor } from '@/lib/pushInbox';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEADERS = { 'Cache-Control': 'no-store' };

export async function GET(req) {
  const s = getSession();
  const url = new URL(req.url);
  const installId = url.searchParams.get('install_id') || null;
  const token = req.headers.get('x-push-token') || null;
  try {
    const r = await inboxFor(db, { userId: s?.uid || null, token, installId });
    return NextResponse.json(r, { headers: HEADERS });
  } catch {
    // the app keeps what it already shows
    return NextResponse.json({ error: 'inbox_unavailable' }, { status: 503, headers: HEADERS });
  }
}
