// Developer area: GET my state · POST "Soy desarrollador" sign-up · PATCH edit my details.
// Sign-up and edits are multipart (logo upload) or JSON.
import { devContext, json, fail } from '@/lib/devpack/http';
import { developerState, getDeveloperByUser, getSubscriptions, uniqueDeveloperSlug, cleanPhones, emailTo, teamEmail } from '@/lib/devpack/account';
import { insert, update } from '@/lib/db';
import { storeFile } from '@/lib/devpack/media';
import { planByCode, currentSubscription } from '@/lib/devpack/core';
import { revalidateDevpack } from '@/lib/devpack/data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const ctx = await devContext('session');
  if (ctx.res) return ctx.res;
  const { cfg, ...rest } = await developerState(ctx.session);
  return json({ ...rest, config: { mode: cfg.mode, plans: cfg.plans, prepay: cfg.prepay, founding: cfg.founding } });
}

async function readForm(req) {
  const ct = req.headers.get('content-type') || '';
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    const get = (k) => { const v = fd.get(k); return typeof v === 'string' ? v : null; };
    let phones = fd.getAll('phones').filter((v) => typeof v === 'string');
    if (phones.length === 1 && phones[0].startsWith('[')) { try { phones = JSON.parse(phones[0]); } catch { /* keep */ } }
    return { brand: get('brand'), legal: get('legal'), ruc: get('ruc'), website: get('website'), instagram: get('instagram'), facebook: get('facebook'), about: get('about'), founded: get('founded'), email: get('email'), phones, logo: fd.get('logo') };
  }
  try { return await req.json(); } catch { return {}; }
}
const clip = (s, n) => (s == null ? null : String(s).trim().slice(0, n) || null);
// instagram / facebook columns come with migration 030: on a DB without them, save the rest.
const SOCIAL = ['instagram', 'facebook'];
const noSocial = (row) => Object.fromEntries(Object.entries(row).filter(([k]) => !SOCIAL.includes(k)));
const missingColumn = (e) => /instagram|facebook|column|PGRST204/i.test(String(e?.message || e));
async function saveWithFallback(fn, row) {
  try { return await fn(row); } catch (e) {
    if (!SOCIAL.some((k) => k in row) || !missingColumn(e)) throw e;
    return fn(noSocial(row));
  }
}

export async function POST(req) {
  const ctx = await devContext('session');
  if (ctx.res) return ctx.res;
  if (await getDeveloperByUser(ctx.session.uid)) return fail('already_registered', 409);
  const f = await readForm(req);
  const phones = cleanPhones(f.phones);
  if (!clip(f.brand, 80) || !clip(f.legal, 120) || !clip(f.ruc, 40) || !phones.length) return fail('missing_fields', 400, { need: ['brand', 'legal', 'ruc', 'phones'] });
  const row = {
    user_id: ctx.session.uid, slug: await uniqueDeveloperSlug(f.brand), brand: clip(f.brand, 80), legal_name: clip(f.legal, 120), tax_id: clip(f.ruc, 40),
    about: clip(f.about, 600), website: clip(f.website, 200), founded_year: Number(f.founded) >= 1900 && Number(f.founded) <= 2100 ? Number(f.founded) : null,
    contact_email: clip(f.email, 200) || ctx.session.email, sales_whatsapp: phones, status: 'pending',
    ...(clip(f.instagram, 200) ? { instagram: clip(f.instagram, 200) } : {}),
    ...(clip(f.facebook, 200) ? { facebook: clip(f.facebook, 200) } : {}),
  };
  let [dev] = await saveWithFallback((r) => insert('developers', [r]), row);
  let logo = null;
  if (f.logo && typeof f.logo === 'object' && f.logo.size) {
    const up = await storeFile(f.logo, `developers/${dev.id}`, 'logo');
    logo = up.ok ? 'stored' : up.error;
    if (up.ok) [dev] = await update('developers', `id=eq.${dev.id}`, { logo_url: up.url });
  }
  await emailTo(teamEmail(), `Nuevo desarrollador para aprobar: ${dev.brand}`, 'Nuevo desarrollador en revisión', [
    `${dev.brand} (${dev.legal_name}, RUC ${dev.tax_id}) pidió una cuenta de desarrollador.`, `Contacto: ${dev.contact_email} · WhatsApp ${phones.join(', ')}`,
    'Revisalo en el admin → Desarrolladores → Aprobaciones.',
  ]).catch(() => null);
  await emailTo(dev.contact_email, 'Recibimos tu solicitud de desarrollador', `Gracias, ${dev.brand}`, [
    'Recibimos tus datos. El equipo de Casa-Libre los revisa, normalmente el mismo día, y te avisamos por email y por WhatsApp.',
  ]).catch(() => null);
  return json({ ok: true, developer: dev, logo }, 201);
}

// Edit: pending / needs_changes → any field, and it goes back to review (pending).
// approved → only about, website, instagram, facebook, logo, founded year and the sales numbers (up to the plan's maxWhatsapp).
export async function PATCH(req) {
  const ctx = await devContext('developer');
  if (ctx.res) return ctx.res;
  const d = ctx.developer;
  if (['rejected', 'suspended'].includes(d.status)) return fail('locked', 409, { status: d.status });
  const f = await readForm(req);
  const patch = { updated_at: new Date().toISOString() };
  const has = (k) => f[k] !== undefined && f[k] !== null;
  if (has('about')) patch.about = clip(f.about, 600);
  if (has('website')) patch.website = clip(f.website, 200);
  for (const k of SOCIAL) if (has(k)) patch[k] = clip(f[k], 200);
  if (has('founded')) patch.founded_year = Number(f.founded) >= 1900 && Number(f.founded) <= 2100 ? Number(f.founded) : null;
  if (Array.isArray(f.phones) && f.phones.length) {
    const sub = currentSubscription(await getSubscriptions(d.id));
    const max = d.status === 'approved' ? planByCode(ctx.cfg, sub?.plan_code)?.maxWhatsapp || 1 : 5;
    const phones = cleanPhones(f.phones, max);
    if (!phones.length) return fail('missing_fields', 400, { need: ['phones'] });
    patch.sales_whatsapp = phones;
  }
  if (d.status !== 'approved') {
    if (has('brand') && clip(f.brand, 80)) patch.brand = clip(f.brand, 80);
    if (has('legal') && clip(f.legal, 120)) patch.legal_name = clip(f.legal, 120);
    if (has('ruc') && clip(f.ruc, 40)) patch.tax_id = clip(f.ruc, 40);
    if (has('email') && clip(f.email, 200)) patch.contact_email = clip(f.email, 200);
    patch.status = 'pending';
  }
  if (f.logo && typeof f.logo === 'object' && f.logo.size) {
    const up = await storeFile(f.logo, `developers/${d.id}`, 'logo');
    if (!up.ok) return fail(up.error, 400);
    patch.logo_url = up.url;
  }
  const [dev] = await saveWithFallback((r) => update('developers', `id=eq.${d.id}`, r), patch);
  if (d.status === 'needs_changes') {
    await emailTo(teamEmail(), `Desarrollador corregido: ${dev.brand}`, 'Un desarrollador envió los cambios pedidos', [`${dev.brand} actualizó sus datos y volvió a revisión.`]).catch(() => null);
  }
  if (d.status === 'approved') revalidateDevpack();
  return json({ ok: true, developer: dev });
}
