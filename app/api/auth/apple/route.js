// POST /api/auth/apple { identityToken, nonce, fullName? } — Sign in with Apple from
// the iOS app. The token is checked against Apple's keys (lib/appleSignIn.js), the
// user is found or created by the email in it, and the cl_session cookie is set on
// this response (it lands in the app's own cookie jar, like /api/auth/code/verify).
// intent 'signin' (the app's "Sign in" screen): no account with this Apple email → nothing is
// created; 404 { error: 'no_account', hint }. The app then sends the SAME token again without
// the intent when the person taps "Create account" (Apple only gives the name the first time).
import { NextResponse } from 'next/server';
import { verifyAppleIdToken, appleFullName } from '@/lib/appleSignIn';
import { findOrCreateAppleUser, findUserByEmail, publicUser } from '@/lib/users';
import { wantsSignIn, maskEmail } from '@/lib/signinHint';
import { setSessionCookie } from '@/lib/auth';
import { getClientIP } from '@/lib/ip';
import { sendWelcomeEmail } from '@/lib/email';
import { typeFromAuthBody } from '@/lib/userType';
import { applyUserType } from '@/lib/userTypeStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fail = (error, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  if (!body.identityToken || typeof body.identityToken !== 'string') return fail('missing_token');

  let apple;
  try {
    apple = await verifyAppleIdToken(body.identityToken, { nonce: body.nonce ?? undefined });
  } catch (e) {
    console.error('[auth/apple] token refused', e?.message || e);
    return fail(e?.message === 'no_email' ? 'no_email' : 'invalid_token', 401);
  }

  const fullName = appleFullName(body.fullName);
  if (wantsSignIn(body)) {
    const found = await findUserByEmail(apple.email).catch(() => null);
    if (!found?.verified) return NextResponse.json({ error: 'no_account', hint: maskEmail(apple.email) }, { status: 404 });
  }
  let user;
  try {
    user = await findOrCreateAppleUser({ email: apple.email, fullName, ip: getClientIP(req) });
  } catch (e) {
    console.error('[auth/apple] user', e?.message || e);
    return fail('create_failed', 500);
  }
  if (!user?.id) return fail('create_failed', 500);
  if (user.blocked || user.suspended || user.active === false) return fail('account_unavailable', 403);

  if (user._isNew) await sendWelcomeEmail(user.email, user.full_name || fullName).catch(() => {});
  // Buyer or seller (lib/userType.js): the app sends userType (log-in screen) or signupSource.
  const picked = typeFromAuthBody(body);
  if (picked) user = { ...(await applyUserType(user, picked.type, picked.source, { isNew: !!user._isNew })), _isNew: user._isNew };
  setSessionCookie(user);
  return NextResponse.json({ ok: true, mode: user._isNew ? 'signup' : 'login', user: publicUser(user) });
}
