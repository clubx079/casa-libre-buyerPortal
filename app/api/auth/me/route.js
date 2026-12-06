import { NextResponse } from 'next/server';
import { getSession, clearSessionCookie } from '@/lib/auth';
import { getUserById } from '@/lib/users';
import { normalizeUserType, shouldAskUserType, typeUnknown } from '@/lib/userType';
import { signinMethod } from '@/lib/signinHint';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const s = getSession();
  if (!s) return NextResponse.json({ user: null });
  const u = await getUserById(s.uid).catch(() => null);
  if (!u || u.blocked || u.suspended || u.active === false) {
    try { clearSessionCookie(); } catch {}
    return NextResponse.json({ user: null });
  }
  // phone (own number, WhatsApp sign-in) + signin_method → the app remembers on the phone how this
  // account signs in, for "Last time you signed in with …" after a sign-out (lib/signinHint.js).
  // type_unknown → the app's one-time "buyer or seller?" card (lib/userType.js typeUnknown).
  return NextResponse.json({ user: { id: u.id, email: u.email, full_name: u.full_name || null,
    phone: u.phone_verified_at ? (u.phone || null) : null, signin_method: signinMethod(u),
    user_type: normalizeUserType(u.user_type), ask_user_type: shouldAskUserType(u), type_unknown: typeUnknown(u) } });
}
