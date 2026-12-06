// POST multipart { logo } — check a developer logo while the developer waits (sign-up form and
// edits), like the profile photo's upload check (lib/devpack/logo.js, lib/devpack/logoCheck.js).
//   accepted -> { ok, token, check }  the form sends the same image + token with the sign-up / edit
//   refused  -> 422 { error: 'wrong_logo', what, label, message }  nothing is saved
// ?lang=en|pt for the reason's language (Spanish by default).
import { devContext, json, fail } from '@/lib/devpack/http';
import { checkLogo, logoToken } from '@/lib/devpack/logo';
import { logoWhatLabel, wrongLogoMessage } from '@/lib/devpack/logoCheck';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// A few checks per person per 10 minutes (each one is an AI call).
const CHECKS = new Map();
function tooMany(uid) {
  const now = Date.now();
  const recent = (CHECKS.get(uid) || []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 8) { CHECKS.set(uid, recent); return true; }
  recent.push(now); CHECKS.set(uid, recent);
  return false;
}

export async function POST(req) {
  const ctx = await devContext('session');
  if (ctx.res) return ctx.res;
  const l = new URL(req.url).searchParams.get('lang');
  const lang = l === 'en' || l === 'pt' ? l : 'es';
  let form;
  try { form = await req.formData(); } catch { return fail('invalid_form', 400); }
  const file = form.get('logo');
  if (!file || typeof file === 'string' || !file.size) return fail('no_file', 400);
  if (tooMany(ctx.session.uid)) return fail('too_many', 429);
  const r = await checkLogo({ uid: ctx.session.uid, file });
  if (!r.ok && r.error === 'wrong_logo') {
    return fail('wrong_logo', 422, { what: r.what, label: logoWhatLabel(r.what, lang), message: wrongLogoMessage(r.what, lang) });
  }
  if (!r.ok) return fail(r.error, 400);
  return json({ ok: true, token: logoToken(ctx.session.uid, r.sha, r.check), check: { status: r.check.status } });
}
