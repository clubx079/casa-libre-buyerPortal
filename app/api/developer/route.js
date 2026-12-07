// Developer area: GET my state · POST "Soy desarrollador" sign-up · PATCH edit my details.
// Sign-up and edits are multipart (logo upload) or JSON.
// Owner 2026-12-07:
//   - exactly ONE WhatsApp sales number at sign-up and on the "needs changes" re-send; more come
//     after the plan is paid (/api/developer/numbers). Every NEW number must be proven: the
//     account's verified WhatsApp, or a code proof from /api/account/listing-phone (phone_proof).
//   - the logo goes through the AI logo check (lib/devpack/logo.js): refused -> 422 wrong_logo and
//     nothing is saved (on sign-up not even the developer row).
//   - the team gets an "approval needed" email (notifyTeam) on sign-up and on the re-send; the
//     developer gets a "we received your details" email.
import { devContext, json, fail } from '@/lib/devpack/http';
import { developerState, getDeveloperByUser, getSubscriptions, uniqueDeveloperSlug, emailTo, syncDeveloperContact } from '@/lib/devpack/account';
import { insert, update } from '@/lib/db';
import { storeFile } from '@/lib/devpack/media';
import { planByCode, currentSubscription, entitlement } from '@/lib/devpack/core';
import { revalidateDevpack } from '@/lib/devpack/data';
import { notifyTeam, adminUrl } from '@/lib/devpack/notify';
import { getUserById } from '@/lib/users';
import { COUNTRY } from '@/lib/country';
import { tr } from '@/lib/i18n';
import { isAccountPhone, checkPhoneProof } from '@/lib/listingPhone';
import { decideNumbers, numbersMax, numbersView, SIGNUP_NUMBERS } from '@/lib/devpack/salesNumbers';
import { checkLogo } from '@/lib/devpack/logo';
import { logoWhatLabel, wrongLogoMessage } from '@/lib/devpack/logoCheck';
import { proposedChanges, changeRows } from '@/lib/devpack/profileChanges';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SECRET = () => process.env.SESSION_SECRET || 'insecure-dev-secret';

export async function GET() {
  const ctx = await devContext('session');
  if (ctx.res) return ctx.res;
  const [{ cfg, ...rest }, user] = await Promise.all([developerState(ctx.session), getUserById(ctx.session.uid).catch(() => null)]);
  const d = rest.developer;
  const numbers = d ? { ...numbersView(d.sales_whatsapp, numbersMax({ status: d.status, plan: rest.plan, live: !!rest.entitlement?.live })), live: !!rest.entitlement?.live } : null;
  return json({
    ...rest, numbers,
    // the account's own WhatsApp: offered first in the sign-up form (verified -> no code)
    me: { phone: user?.phone || null, phoneVerified: !!(user?.phone && user?.phone_verified_at) },
    config: { mode: cfg.mode, plans: cfg.plans, prepay: cfg.prepay, founding: cfg.founding },
  });
}

async function readForm(req) {
  const ct = req.headers.get('content-type') || '';
  if (ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    const get = (k) => { const v = fd.get(k); return typeof v === 'string' ? v : null; };
    const strings = (k) => fd.getAll(k).filter((v) => typeof v === 'string');
    let phones = strings('phones');
    if (phones.length === 1 && phones[0].startsWith('[')) { try { phones = JSON.parse(phones[0]); } catch { /* keep */ } }
    return {
      brand: get('brand'), legal: get('legal'), ruc: get('ruc'), website: get('website'), instagram: get('instagram'), facebook: get('facebook'), about: get('about'), founded: get('founded'), email: get('email'), details: get('details'),
      phones, proofs: strings('phone_proof'), logo: fd.get('logo'), logo_token: get('logo_token'), lang: get('lang'),
    };
  }
  try { return await req.json(); } catch { return {}; }
}
const clip = (s, n) => (s == null ? null : String(s).trim().slice(0, n) || null);
const langOf = (l) => (l === 'en' || l === 'pt' ? l : 'es');
const hasFile = (x) => !!(x && typeof x === 'object' && typeof x.arrayBuffer === 'function' && x.size);
// Columns from later migrations (instagram/facebook: 030, logo_check: 039): on a DB without them, save the rest.
const OPTIONAL = ['instagram', 'facebook', 'logo_check'];
const withoutOptional = (row) => Object.fromEntries(Object.entries(row).filter(([k]) => !OPTIONAL.includes(k)));
const missingColumn = (e) => /instagram|facebook|logo_check|column|PGRST204/i.test(String(e?.message || e));
async function saveWithFallback(fn, row) {
  try { return await fn(row); } catch (e) {
    if (!OPTIONAL.some((k) => k in row) || !missingColumn(e)) throw e;
    return fn(withoutOptional(row));
  }
}

// Is this number proven for the signed-in account? Its own verified WhatsApp, or a code proof.
const provenFor = (user, uid, proofs) => (e164) => isAccountPhone(user, e164)
  || (Array.isArray(proofs) ? proofs : [proofs]).some((p) => checkPhoneProof(SECRET(), p, uid, e164));

const numbersFail = (r) => fail(r.error, 400, { ...(r.limit ? { limit: r.limit } : {}), ...(r.phones ? { phones: r.phones } : {}), ...(r.need ? { need: r.need } : {}) });
const logoFail = (r, lang) => (r.error === 'wrong_logo'
  ? fail('wrong_logo', 422, { what: r.what, label: logoWhatLabel(r.what, lang), message: wrongLogoMessage(r.what, lang) })
  : fail(r.error, 400));

// ── emails ───────────────────────────────────────────────────────────────────────────────────
function teamLines(dev) {
  return [
    `Brand: ${dev.brand}`, `Legal name: ${dev.legal_name}`, `Tax ID: ${dev.tax_id}`,
    `Email: ${dev.contact_email || '-'}`, `WhatsApp: ${(dev.sales_whatsapp || []).join(', ') || '-'}`, `Country: ${COUNTRY.name}`,
  ];
}
const APPROVALS = () => ({ label: 'Open developer approvals', url: adminUrl('/developers') });

async function tellTeamNew(dev) {
  return notifyTeam('new_developer', {
    subject: `Approval needed: new developer ${dev.brand}`,
    title: 'New developer to approve',
    lines: [`${dev.brand} signed up as a developer and is waiting for approval.`, ...teamLines(dev)],
    cta: APPROVALS(),
  }).catch(() => null);
}
async function tellTeamResubmitted(dev, note) {
  return notifyTeam('developer_resubmitted', {
    subject: `Approval needed: ${dev.brand} sent the changes`,
    title: 'Developer sent the requested changes',
    lines: [`${dev.brand} updated the details you asked to change and is waiting for approval again.`, ...(note ? [`Your note was: ${note}`] : []), ...teamLines(dev)],
    cta: APPROVALS(),
  }).catch(() => null);
}

const realEmail = (e) => !!e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !/@deleted\.invalid$/i.test(e);
async function tellDeveloperReceived(dev, lang, { again = false } = {}) {
  if (!realEmail(dev.contact_email)) return null;
  const subject = again
    ? tr(lang, 'Recibimos tus cambios', 'We received your changes', 'Recebemos suas alterações')
    : tr(lang, 'Recibimos tu solicitud de desarrollador', 'We received your developer sign-up', 'Recebemos seu cadastro de incorporadora');
  const lines = [
    again
      ? tr(lang, 'Recibimos los cambios de tus datos de desarrollador.', 'We received the changes to your developer details.', 'Recebemos as alterações dos seus dados de incorporadora.')
      : tr(lang, 'Recibimos tus datos de desarrollador.', 'We received your developer details.', 'Recebemos seus dados de incorporadora.'),
    tr(lang, 'El equipo de Casa-Libre los revisa, normalmente el mismo día, y te avisamos por email cuando tu cuenta esté aprobada.', 'The Casa-Libre team reviews them, usually the same day, and we will email you once your account is approved.', 'A equipe da Casa-Libre revisa, normalmente no mesmo dia, e avisamos por e-mail quando sua conta for aprovada.'),
    tr(lang, 'Después elegís un plan y publicás tu primer proyecto.', 'Then you choose a plan and list your first project.', 'Depois você escolhe um plano e publica seu primeiro projeto.'),
  ];
  return emailTo(dev.contact_email, subject, tr(lang, `Gracias, ${dev.brand}`, `Thank you, ${dev.brand}`, `Obrigado, ${dev.brand}`), lines).catch(() => null);
}

// ── sign-up ──────────────────────────────────────────────────────────────────────────────────
export async function POST(req) {
  const ctx = await devContext('session');
  if (ctx.res) return ctx.res;
  const uid = ctx.session.uid;
  if (await getDeveloperByUser(uid)) return fail('already_registered', 409);
  const f = await readForm(req);
  const lang = langOf(f.lang);
  const phonesIn = (Array.isArray(f.phones) ? f.phones : [f.phones]).filter((x) => String(x || '').trim());
  if (!clip(f.brand, 80) || !clip(f.legal, 120) || !clip(f.ruc, 40) || !phonesIn.length) return fail('missing_fields', 400, { need: ['brand', 'legal', 'ruc', 'phones'] });

  // exactly one number, proven (the account's verified WhatsApp or a code proof)
  const user = await getUserById(uid).catch(() => null);
  const nums = decideNumbers({ next: phonesIn, current: [], max: SIGNUP_NUMBERS, strict: true, proven: provenFor(user, uid, f.proofs), prefix: COUNTRY.phonePrefix });
  if (!nums.ok) return numbersFail(nums);

  // the logo first: a refused logo saves nothing
  let logo = null;
  if (hasFile(f.logo)) {
    logo = await checkLogo({ uid, file: f.logo, token: f.logo_token });
    if (!logo.ok) return logoFail(logo, lang);
  }

  const row = {
    user_id: uid, slug: await uniqueDeveloperSlug(f.brand), brand: clip(f.brand, 80), legal_name: clip(f.legal, 120), tax_id: clip(f.ruc, 40),
    about: clip(f.about, 600), website: clip(f.website, 200), founded_year: Number(f.founded) >= 1900 && Number(f.founded) <= 2100 ? Number(f.founded) : null,
    contact_email: clip(f.email, 200) || ctx.session.email, sales_whatsapp: nums.numbers, status: 'pending',
    ...(clip(f.instagram, 200) ? { instagram: clip(f.instagram, 200) } : {}),
    ...(clip(f.facebook, 200) ? { facebook: clip(f.facebook, 200) } : {}),
  };
  let dev;
  try {
    [dev] = await saveWithFallback((r) => insert('developers', [r]), row);
  } catch (e) {
    // a live developer row for this user already exists (double click / two tabs)
    if (/developers_user_once|duplicate key|23505/i.test(String(e?.message || e))) return fail('already_registered', 409);
    throw e;
  }
  let logoResult = null;
  if (logo) {
    const up = await storeFile(f.logo, `developers/${dev.id}`, 'logo');
    logoResult = up.ok ? 'stored' : up.error;
    if (up.ok) [dev] = await saveWithFallback((r) => update('developers', `id=eq.${dev.id}`, r), { logo_url: up.url, logo_check: logo.check });
  }
  await tellTeamNew(dev);
  await tellDeveloperReceived(dev, lang);
  return json({ ok: true, developer: dev, logo: logoResult }, 201);
}

// The team: an approved developer changed its company details (they wait for approval).
async function tellTeamChanges(dev, rows) {
  const show = (v) => (v == null || v === '' ? '(empty)' : String(v).replace(/\s+/g, ' ').slice(0, 200));
  return notifyTeam('developer_changes', {
    subject: `Approval needed: ${dev.brand} changed its company details`,
    title: 'Developer changed its company details',
    lines: [
      `${dev.brand} edited its company details. The account and its projects stay live with the current details until you approve the changes.`,
      ...rows.map((r) => `${FIELD_LABEL[r.field] || r.field}: ${show(r.from)} -> ${show(r.to)}`),
      `Tax ID now: ${dev.tax_id || '-'}`, `Email: ${dev.contact_email || '-'}`, `Country: ${COUNTRY.name}`,
    ],
    cta: APPROVALS(),
  }).catch(() => null);
}
const FIELD_LABEL = { brand: 'Brand', legal_name: 'Legal name', tax_id: 'Tax ID', founded_year: 'Year founded', website: 'Website', instagram: 'Instagram', facebook: 'Facebook', about: 'About' };
async function tellDeveloperChangesReceived(dev, lang) {
  if (!realEmail(dev.contact_email)) return null;
  return emailTo(dev.contact_email,
    tr(lang, 'Recibimos los cambios de tus datos', 'We received the changes to your details', 'Recebemos as alterações dos seus dados'),
    tr(lang, `Gracias, ${dev.brand}`, `Thank you, ${dev.brand}`, `Obrigado, ${dev.brand}`),
    [
      tr(lang, 'Recibimos los cambios de los datos de tu empresa. El equipo de Casa-Libre los revisa, normalmente el mismo día.', 'We received the changes to your company details. The Casa-Libre team reviews them, usually the same day.', 'Recebemos as alterações dos dados da sua empresa. A equipe da Casa-Libre revisa, normalmente no mesmo dia.'),
      tr(lang, 'Mientras tanto tu cuenta y tus proyectos siguen publicados con los datos actuales. Te avisamos por email cuando los cambios estén aprobados.', 'Meanwhile your account and your projects stay live with the current details. We will email you once the changes are approved.', 'Enquanto isso sua conta e seus projetos continuam publicados com os dados atuais. Avisamos por e-mail quando as alterações forem aprovadas.'),
    ]).catch(() => null);
}

// Edit: pending / needs_changes -> any field (exactly one sales number), and it goes back to review (pending).
// approved -> the company details (brand, legal name, tax ID, year, website, Instagram, Facebook,
// about) are NOT saved on the row: they wait in pending_changes for the team's approval (owner
// 2026-12-07; the account stays approved, its projects are untouched). The logo and the sales
// numbers change at once (up to the plan's maxWhatsapp once the plan is paid; new numbers proven).
// `details=1` (the overview's edit form) with nothing different = withdraw the waiting changes.
export async function PATCH(req) {
  const ctx = await devContext('developer');
  if (ctx.res) return ctx.res;
  const d = ctx.developer;
  const uid = ctx.session.uid;
  if (['rejected', 'suspended'].includes(d.status)) return fail('locked', 409, { status: d.status });
  const f = await readForm(req);
  const lang = langOf(f.lang);
  const approved = d.status === 'approved';
  const patch = { updated_at: new Date().toISOString() };
  const has = (k) => f[k] !== undefined && f[k] !== null;
  let changes = null;
  if (approved) {
    changes = proposedChanges(d, f);
    if (Object.keys(changes).length) Object.assign(patch, { pending_changes: changes, changes_submitted_at: patch.updated_at, changes_note: null });
    else if (String(f.details || '') === '1' && d.pending_changes) Object.assign(patch, { pending_changes: null, changes_submitted_at: null });
  } else {
    if (has('about')) patch.about = clip(f.about, 600);
    if (has('website')) patch.website = clip(f.website, 200);
    for (const k of ['instagram', 'facebook']) if (has(k)) patch[k] = clip(f[k], 200);
    if (has('founded')) patch.founded_year = Number(f.founded) >= 1900 && Number(f.founded) <= 2100 ? Number(f.founded) : null;
  }

  const phonesIn = (Array.isArray(f.phones) ? f.phones : f.phones ? [f.phones] : []).filter((x) => String(x || '').trim());
  if (phonesIn.length) {
    let max = SIGNUP_NUMBERS;
    if (approved) {
      const sub = currentSubscription(await getSubscriptions(d.id));
      max = numbersMax({ status: d.status, plan: planByCode(ctx.cfg, sub?.plan_code), live: entitlement(sub).live });
    }
    const user = await getUserById(uid).catch(() => null);
    const nums = decideNumbers({ next: phonesIn, current: d.sales_whatsapp || [], max, strict: !approved, proven: provenFor(user, uid, f.proofs), prefix: COUNTRY.phonePrefix });
    if (!nums.ok) return numbersFail(nums);
    patch.sales_whatsapp = nums.numbers;
  } else if (!approved && Array.isArray(f.phones)) {
    return fail('missing_fields', 400, { need: ['phones'] });
  }

  if (!approved) {
    if (has('brand') && clip(f.brand, 80)) patch.brand = clip(f.brand, 80);
    if (has('legal') && clip(f.legal, 120)) patch.legal_name = clip(f.legal, 120);
    if (has('ruc') && clip(f.ruc, 40)) patch.tax_id = clip(f.ruc, 40);
    if (has('email') && clip(f.email, 200)) patch.contact_email = clip(f.email, 200);
    patch.status = 'pending';
  }
  if (hasFile(f.logo)) {
    const logo = await checkLogo({ uid, file: f.logo, token: f.logo_token });
    if (!logo.ok) return logoFail(logo, lang);
    const up = await storeFile(f.logo, `developers/${d.id}`, 'logo');
    if (!up.ok) return fail(up.error, 400);
    patch.logo_url = up.url;
    patch.logo_check = logo.check;
  }
  let dev;
  try {
    [dev] = await saveWithFallback((r) => update('developers', `id=eq.${d.id}`, r), patch);
  } catch (e) {
    // migration 040 not run yet: nothing was saved
    if ('pending_changes' in patch && /pending_changes|changes_submitted_at|changes_note|column|PGRST204/i.test(String(e?.message || e))) return fail('migration_needed', 503);
    throw e;
  }
  if (changes && Object.keys(changes).length) {
    await tellTeamChanges(dev, changeRows(dev));
    await tellDeveloperChangesReceived(dev, lang);
  }
  if (d.status === 'needs_changes') {
    await tellTeamResubmitted(dev, d.review_note);
    await tellDeveloperReceived(dev, lang, { again: true });
  }
  if (approved) {
    if (patch.sales_whatsapp && patch.sales_whatsapp[0] !== (d.sales_whatsapp || [])[0]) await syncDeveloperContact(d.id, patch.sales_whatsapp[0]).catch(() => null);
    revalidateDevpack();
  }
  return json({ ok: true, developer: dev });
}
