// Sign in vs create account (app sign-in screen, owner 2026-12-05). Pure — tests/signinHint.test.mjs.
//  · intent 'signin' on /api/auth/code/send, /api/auth/whatsapp/send, /api/auth/google (app) and
//    /api/auth/apple: when there is NO account the site sends no code / creates nothing and answers
//    { error: 'no_account', hint } so the app can offer "Create account" with the value filled in.
//  · no intent (older app versions, the website) → unchanged: the code signs in or creates.
//  · signinMethod: how this account signs in, for the app's "Last time you signed in with …" line.

export const wantsSignIn = (body) => !!body && body.intent === 'signin';

// o•••@gmail.com
export function maskEmail(email) {
  const s = String(email || '').trim();
  const at = s.indexOf('@');
  if (at < 1) return '';
  return `${s[0]}•••${s.slice(at)}`;
}

// •••4321
export function maskPhone(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  return d.length >= 4 ? `•••${d.slice(-4)}` : '';
}

// users.auth_provider → the sign-in option the person uses: google | apple | whatsapp | email
export function signinMethod(u = {}) {
  const p = String(u?.auth_provider || '').toLowerCase();
  if (p === 'google' || p === 'apple' || p === 'whatsapp') return p;
  return 'email';
}
