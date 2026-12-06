// The developer's sales WhatsApp numbers, after the plan is paid (owner 2026-12-07).
//   GET                    -> { numbers: [{ phone, inRotation }], max, canAdd, over, live }
//   POST   { phone, proof } add a number: plan live, under the plan's maxWhatsapp, and proven
//                          (the account's verified WhatsApp, or a code proof from
//                          /api/account/listing-phone; lib/listingPhone.js)
//   DELETE { phone }       remove a number (at least one stays)
// Over the limit after a downgrade: the numbers are kept; only the first `max` are in the rotation
// (lib/devpack/core.js pickWaNumber), the rest show as "not in rotation".
import { devContext, json, fail, readJson } from '@/lib/devpack/http';
import { getSubscriptions, syncDeveloperContact } from '@/lib/devpack/account';
import { update } from '@/lib/db';
import { planByCode, currentSubscription, entitlement } from '@/lib/devpack/core';
import { revalidateDevpack } from '@/lib/devpack/data';
import { getUserById } from '@/lib/users';
import { COUNTRY } from '@/lib/country';
import { isAccountPhone, checkPhoneProof } from '@/lib/listingPhone';
import { numbersMax, numbersView, addNumber, removeNumber } from '@/lib/devpack/salesNumbers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SECRET = () => process.env.SESSION_SECRET || 'insecure-dev-secret';

async function state(ctx) {
  const d = ctx.developer;
  const sub = currentSubscription(await getSubscriptions(d.id));
  const live = !!entitlement(sub).live;
  const max = numbersMax({ status: d.status, plan: planByCode(ctx.cfg, sub?.plan_code), live });
  return { live, max };
}
const view = (list, st) => ({ ...numbersView(list, st.max), live: st.live });

async function save(ctx, numbers) {
  const d = ctx.developer;
  await update('developers', `id=eq.${d.id}`, { sales_whatsapp: numbers, updated_at: new Date().toISOString() }, { returning: 'minimal' });
  if (numbers[0] !== (d.sales_whatsapp || [])[0]) await syncDeveloperContact(d.id, numbers[0]).catch(() => null);
  revalidateDevpack();
}

export async function GET() {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  return json(view(ctx.developer.sales_whatsapp, await state(ctx)));
}

export async function POST(req) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const st = await state(ctx);
  const body = await readJson(req);
  // no paid plan: only "Change number" (swap the one number), never an extra one
  if (!st.live && !body.replace) return fail('no_plan', 409);
  const uid = ctx.session.uid;
  const user = await getUserById(uid).catch(() => null);
  const proven = (e164) => isAccountPhone(user, e164) || checkPhoneProof(SECRET(), body.proof, uid, e164);
  const r = addNumber({ current: ctx.developer.sales_whatsapp || [], phone: body.phone, max: st.max, proven, prefix: COUNTRY.phonePrefix, replace: body.replace || null });
  if (!r.ok) return fail(r.error, 400, { ...(r.limit ? { limit: r.limit } : {}) });
  await save(ctx, r.numbers);
  return json({ ok: true, ...view(r.numbers, st) });
}

export async function DELETE(req) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const body = await readJson(req);
  const r = removeNumber({ current: ctx.developer.sales_whatsapp || [], phone: body.phone, prefix: COUNTRY.phonePrefix });
  if (!r.ok) return fail(r.error, r.error === 'not_found' ? 404 : 400);
  await save(ctx, r.numbers);
  return json({ ok: true, ...view(r.numbers, await state(ctx)) });
}
