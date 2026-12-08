// Developer Packages — the signed-in developer's side: their developer row, subscription,
// projects, units (= properties rows) and the unit → listing sync. Server-only.
import { priceRange, withStudios } from './view.js';
import 'server-only';
import { select, selectWithCount, insert, update, remove } from '../db';
import { COUNTRY } from '../country';
import { getUsdToPyg } from '../fx';
import { getConfig, revalidateDevpack, inList } from './data.js';
import { planByCode, currentSubscription, entitlement, foundingUsed, unitAdminStatus, slugify, checkProjectLimit, checkUnitLimit, digits } from './core.js';
import { sendRenderedEmail } from '../email';
import { publicCover } from './photoCheck.js';
import { foundingSpotsUsed } from './planChange.js';
import { splitDeleted, deletePatch, restoreProjectPatch, isDeletedProject } from './projectTrash.js';
import { duplicateOf, isLiveProject } from './projectDuplicates.js';

const enc = encodeURIComponent;
export const DEV_COLS = 'id,user_id,slug,brand,legal_name,tax_id,logo_url,about,website,founded_year,contact_email,sales_whatsapp,wa_rotation,status,review_note,reviewed_at,founding,founding_until,created_at,updated_at';

// The user's developer account. A DELETED one (status 'deleted', migration 039: the admin deleted
// it) is ignored everywhere on the website: the person has no developer account and can sign up
// again from scratch (a new row). Newest first, in case of several rows.
export async function getDeveloperByUser(uid) {
  if (!uid) return null;
  const q = (cols) => `select=${cols}&user_id=eq.${enc(uid)}&status=neq.deleted&order=created_at.desc&limit=1`;
  // instagram/facebook come with migration 030, logo_check with 039, pending changes with 040
  const [d] = await select('developers', q(`${DEV_COLS},instagram,facebook,logo_check,pending_changes,changes_submitted_at,changes_note`))
    .catch(() => select('developers', q(`${DEV_COLS},instagram,facebook,logo_check`)))
    .catch(() => select('developers', q(`${DEV_COLS},instagram,facebook`)))
    .catch(() => select('developers', q(DEV_COLS)));
  return d || null;
}

// The developer's first sales number is the contact on every unit listing (unitBase): keep them in
// step when that number changes.
export async function syncDeveloperContact(developerId, phone) {
  if (!developerId || !phone) return;
  await update('properties', `developer_id=eq.${enc(developerId)}`, { contact_phone: phone, updated_at: new Date().toISOString() }, { returning: 'minimal' });
}
export async function getSubscriptions(devId) {
  return select('dev_subscriptions', `select=*&developer_id=eq.${enc(devId)}&order=created_at.desc&limit=50`);
}
export async function getProjectsOf(devId) {
  return select('projects', `select=*&developer_id=eq.${enc(devId)}&order=created_at.desc&limit=200`);
}
// One of the developer's own projects (null when the id isn't theirs).
export async function myProject(ctx, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  const [p] = await select('projects', `select=*&id=eq.${id}&developer_id=eq.${ctx.developer.id}&limit=1`);
  return p || null;
}
export async function getUnitsOf(projectIds) {
  if (!projectIds.length) return [];
  return withStudios(await select('properties', `select=id,project_id,unit_label,unit_availability,property_type,bedrooms,bathrooms,raw_data,covered_area,price,currency,admin_status,created_at&project_id=in.${inList(projectIds)}&order=created_at.asc&limit=20000`));
}

// FUNDADOR spots used / left in this country: the subscriptions (as before) plus the redemptions by
// tax ID (dev_coupon_redemptions, migration 039), so a deleted account never frees its spot.
export async function foundingState(cfg) {
  const [rows, reds] = await Promise.all([
    select('dev_subscriptions', `select=developer_id,coupon_code,status,current_period_start,created_at&coupon_code=ilike.${enc(cfg.founding.code)}&limit=5000`).catch(() => []),
    select('dev_coupon_redemptions', `select=code,tax_id,developer_id&code=ilike.${enc(cfg.founding.code)}&limit=5000`).catch(() => []),
  ]);
  const used = Math.max(foundingUsed(rows, cfg.founding.code), foundingSpotsUsed(rows, reds, cfg.founding.code));
  return { ...cfg.founding, used, left: Math.max(0, cfg.founding.perCountry - used) };
}

// Everything the developer area shows, in one read.
export async function developerState(session) {
  const cfg = await getConfig({ fresh: true });
  const developer = await getDeveloperByUser(session.uid);
  const founding = await foundingState(cfg);
  if (!developer) return { cfg, developer: null, founding };
  const [subs, [projects, deleted], invoices] = await Promise.all([
    getSubscriptions(developer.id), getProjectsOf(developer.id).then(splitDeleted),
    select('dev_invoices', `select=*&developer_id=eq.${enc(developer.id)}&order=created_at.desc&limit=100`),
  ]);
  const sub = currentSubscription(subs);
  const plan = planByCode(cfg, sub?.plan_code);
  const units = await getUnitsOf([...projects, ...deleted].map((p) => p.id));
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const { count: enquiries30 } = await selectWithCount('dev_enquiries', `select=id&developer_id=eq.${enc(developer.id)}&created_at=gte.${enc(since)}&limit=1`).catch(() => ({ count: 0 }));
  const { count: enquiriesAll } = await selectWithCount('dev_enquiries', `select=id&developer_id=eq.${enc(developer.id)}&limit=1`).catch(() => ({ count: 0 }));
  return {
    cfg, founding, developer, subscription: sub, plan, entitlement: entitlement(sub), invoices,
    projects: projects.map((p) => ({ ...p, units: units.filter((u) => u.project_id === p.id) })),
    // My projects → Deleted (never counted, never public; Recover brings them back)
    deletedProjects: deleted.map((p) => ({ ...p, units: units.filter((u) => u.project_id === p.id) })),
    enquiries: { last30: enquiries30, total: enquiriesAll },
  };
}

// The subscription that lets a developer manage projects: any open one (incomplete included:
// the plan is chosen, payment pending — projects can be prepared but only go public when paid).
export const openSub = (subs) => (subs || []).find((s) => ['incomplete', 'active', 'past_due', 'canceling'].includes(s.status)) || null;

export async function projectLimitFor(developer) {
  const cfg = await getConfig({ fresh: true });
  const sub = openSub(await getSubscriptions(developer.id));
  const plan = planByCode(cfg, sub?.plan_code);
  // deleted projects (lib/devpack/projectTrash.js) don't take a slot
  const projects = splitDeleted(await getProjectsOf(developer.id))[0].filter((p) => p.status !== 'rejected');
  return { cfg, sub, plan, count: projects.length, check: checkProjectLimit(cfg, plan, projects.length) };
}

export async function uniqueDeveloperSlug(brand) {
  const base = slugify(brand) || 'desarrollador';
  for (let i = 0; i < 20; i++) {
    const s = i ? `${base}-${i + 1}` : base;
    const [hit] = await select('developers', `select=id&slug=eq.${enc(s)}&limit=1`);
    if (!hit) return s;
  }
  return `${base}-${Date.now().toString(36)}`;
}
export async function uniqueProjectSlug(citySlug, name, exceptId = null) {
  const base = slugify(name) || 'proyecto';
  for (let i = 0; i < 20; i++) {
    const s = i ? `${base}-${i + 1}` : base;
    const [hit] = await select('projects', `select=id&city_slug=eq.${enc(citySlug)}&slug=eq.${enc(s)}&limit=1`);
    if (!hit || hit.id === exceptId) return s;
  }
  return `${base}-${Date.now().toString(36)}`;
}

// The developer's live project this one copies exactly ({ id, name, slug, city_slug }) or null
// (lib/devpack/projectDuplicates.js). Only live projects are compared.
export async function duplicateFor(project, units, developerId) {
  const live = (await getProjectsOf(developerId)).filter((p) => p.id !== project.id && isLiveProject(p));
  if (!live.length) return null;
  const liveUnits = await getUnitsOf(live.map((p) => p.id));
  const hit = duplicateOf(project, units, live.map((p) => ({ ...p, units: liveUnits.filter((u) => u.project_id === p.id) })));
  return hit ? { id: hit.id, name: hit.name, slug: hit.slug, city_slug: hit.city_slug } : null;
}

// ── delete / recover (lib/devpack/projectTrash.js) ──────────────────────────────────────────
export async function deleteProject(project, developer) {
  if (isDeletedProject(project)) return { ok: true, project };
  const [next] = await update('projects', `id=eq.${enc(project.id)}`, deletePatch(project));
  await syncProjectUnits(next || { ...project, paused_at: new Date().toISOString() }, developer);
  revalidateDevpack();
  return { ok: true, project: next };
}
// Recover needs a free slot on the plan (deleted projects don't hold one). No plan → it comes back
// anyway: nothing of an unpaid account is public.
export async function restoreProject(project, developer) {
  const patch = restoreProjectPatch(project);
  if (!patch) return { ok: false, error: 'not_deleted' };
  if (project.status !== 'rejected') {
    const { plan, count, check } = await projectLimitFor(developer);
    if (plan && !check.ok) return { ok: false, ...check, count };
  }
  const [next] = await update('projects', `id=eq.${enc(project.id)}`, patch);
  await syncProjectUnits(next || { ...project, ...patch }, developer);
  revalidateDevpack();
  return { ok: true, project: next };
}

// ── units = properties rows ────────────────────────────────────────────────────────────────
// Apply the listing rule (lib/devpack/core.js unitAdminStatus) to every unit of a project.
export async function syncProjectUnits(project, developer) {
  const listed = unitAdminStatus({ projectStatus: project.status, developerStatus: developer.status, availability: 'available', paused: !!project.paused_at });
  const now = new Date().toISOString();
  await update('properties', `project_id=eq.${enc(project.id)}&unit_availability=neq.sold`, { admin_status: listed, updated_at: now }, { returning: 'minimal' });
  await update('properties', `project_id=eq.${enc(project.id)}&unit_availability=eq.sold`, { admin_status: 'inactive', updated_at: now }, { returning: 'minimal' });
}

// Project fields every unit listing copies (location, contact, photo).
function unitBase(project, developer, rate) {
  // only a photo that passed the AI check (lib/devpack/photoCheck.js) becomes the listings' photo
  const photo = publicCover(project);
  return {
    listing_type: 'sale', city: project.city, neighborhood: project.zone || project.city, address: project.address || project.zone || project.city,
    province: COUNTRY.defaultProvince, country: COUNTRY.name,
    latitude: project.latitude, longitude: project.longitude,
    contact_name: developer.brand, contact_phone: (developer.sales_whatsapp || [])[0] || null,
    feature_image_url: photo, seller_type: 'developer', origin: 'developer', is_complete: true, is_delisted: false,
    created_by: developer.user_id, posted_by: developer.user_id, project_id: project.id, developer_id: developer.id,
    status: 'published', _rate: rate,
  };
}
const priceUsdOf = (price, currency, rate) => (String(currency).toUpperCase() === 'USD' ? price : rate ? Math.round((price / rate) * 100) / 100 : null);

export function unitRow(project, developer, u, rate) {
  const base = unitBase(project, developer, rate);
  delete base._rate;
  // US$ or the country's own currency only (anything else → the project's currency)
  const asked = String(u.currency || '').toUpperCase();
  const currency = ['USD', String(COUNTRY.currencyCode || 'PYG').toUpperCase()].includes(asked) ? asked : (project.currency || COUNTRY.currencyCode || 'PYG').toUpperCase();
  const availability = ['available', 'reserved', 'sold'].includes(u.availability) ? u.availability : 'available';
  const label = String(u.label || '').trim().slice(0, 40) || null;
  return {
    ...base,
    slug: `${slugify(`${u.type || 'unidad'}-${project.name}`)}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    property_type: String(u.type || 'Departamento').slice(0, 60), bedrooms: Number(u.beds) || 0, bathrooms: Number(u.baths) || 1,
    covered_area: Number(u.m2) || null, price: Number(u.price), currency, price_usd: priceUsdOf(Number(u.price), currency, rate),
    description: `${label ? `Unidad ${label} · ` : ''}${u.type || 'Unidad'} en ${project.name} (${project.zone || project.city}). ${project.description || ''}`.trim().slice(0, 4000),
    unit_label: label, unit_availability: availability, property_status: availability,
    admin_status: unitAdminStatus({ projectStatus: project.status, developerStatus: developer.status, availability, paused: !!project.paused_at }),
    raw_data: { published_via: 'developer-portal', project_id: project.id, developer_id: developer.id, studios: Number(u.studios) || 0 },
  };
}

export function validUnit(u) {
  const errors = [];
  if (!String(u.type || '').trim()) errors.push('tipo');
  if (!Number.isInteger(Number(u.beds)) || Number(u.beds) < 0 || Number(u.beds) > 20) errors.push('dormitorios');
  if (!Number.isInteger(Number(u.baths)) || Number(u.baths) < 1 || Number(u.baths) > 20) errors.push('baños');
  if (u.studios != null && (!Number.isInteger(Number(u.studios)) || Number(u.studios) < 0 || Number(u.studios) > 10)) errors.push('estudios');
  if (!(Number(u.m2) > 0 && Number(u.m2) < 100000)) errors.push('m2');
  if (!(Number(u.price) > 0)) errors.push('precio');
  if (u.availability && !['available', 'reserved', 'sold'].includes(u.availability)) errors.push('disponibilidad');
  return errors;
}

export async function addUnits(project, developer, plan, cfg, units) {
  const existing = (await getUnitsOf([project.id])).length;
  const lim = checkUnitLimit(cfg, plan, existing, units.length);
  if (!lim.ok) return { ok: false, ...lim };
  const bad = units.map((u, i) => ({ i, errors: validUnit(u) })).filter((x) => x.errors.length);
  if (bad.length) return { ok: false, error: 'invalid_units', rows: bad };
  const rate = await getUsdToPyg().catch(() => null);
  const rows = units.map((u) => unitRow(project, developer, u, rate));
  const created = await insert('properties', rows, { returning: 'representation' });
  await refreshProjectPrices(project.id);
  revalidateDevpack();
  return { ok: true, created: created.map((r) => r.id), left: lim.left };
}

// Keep projects.price_from / price_to (+ currency) in step with the unsold units. Units may be priced
// in US$ or the local currency (owner 2026-12-07): one currency for all → that one; mixed → US$.
export async function refreshProjectPrices(projectId) {
  const rows = await select('properties', `select=price,currency,price_usd&project_id=eq.${enc(projectId)}&unit_availability=neq.sold&price=gt.0&limit=20000`);
  const range = priceRange(rows);
  // no priced unsold units → keep the price the developer typed in the wizard (owner 2026-12-08)
  if (range.price_from == null) return;
  await update('projects', `id=eq.${enc(projectId)}`, { ...range, updated_at: new Date().toISOString() }, { returning: 'minimal' });
}

// Copy project-level changes (location, name, photo, contact) onto its unit listings.
export async function propagateProject(project, developer) {
  const base = unitBase(project, developer, null);
  delete base._rate;
  const patch = { city: base.city, neighborhood: base.neighborhood, address: base.address, latitude: base.latitude, longitude: base.longitude, contact_name: base.contact_name, contact_phone: base.contact_phone, feature_image_url: base.feature_image_url, updated_at: new Date().toISOString() };
  await update('properties', `project_id=eq.${enc(project.id)}`, patch, { returning: 'minimal' });
}

export const cleanPhones = (arr, max = 5) => [...new Set((Array.isArray(arr) ? arr : []).map((x) => String(x || '').trim()).filter((x) => digits(x).length >= 8))].slice(0, max);

// ── emails (developer + team) ──────────────────────────────────────────────────────────────
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function simpleEmail(title, lines, cta) {
  const html = `<!doctype html><html><body style="margin:0;background:#f9f4ee;font-family:'Space Grotesk',Helvetica,Arial,sans-serif;color:#111">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f9f4ee;padding:28px 0"><tr><td align="center">
<table width="460" cellpadding="0" cellspacing="0" style="background:#fff;border:1.5px solid rgba(17,17,17,.12);border-radius:20px">
<tr><td style="padding:26px 30px 6px;font-size:20px;font-weight:700">Casa-Libre</td></tr>
<tr><td style="padding:6px 30px 0;font-size:19px;font-weight:700">${esc(title)}</td></tr>
${lines.map((l) => `<tr><td style="padding:10px 30px 0;font-size:14.5px;line-height:1.5;color:rgba(17,17,17,.75)">${esc(l)}</td></tr>`).join('')}
${cta ? `<tr><td style="padding:20px 30px 0"><a href="${esc(cta.url)}" style="display:inline-block;background:#111;color:#f9f4ee;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px">${esc(cta.label)}</a></td></tr>` : ''}
<tr><td style="padding:24px 30px 26px;font-size:12px;color:rgba(17,17,17,.45)">Casa-Libre · ${esc(COUNTRY.name)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [title, '', ...lines, ...(cta ? ['', `${cta.label}: ${cta.url}`] : [])].join('\n');
  return { html, text };
}
export async function emailTo(to, subject, title, lines, cta) {
  const override = String(process.env.AUTOMATION_EMAIL_OVERRIDE || '').trim();
  const { html, text } = simpleEmail(title, lines, cta);
  return sendRenderedEmail({ to: override || to, subject: override && override !== to ? `[TEST → ${to}] ${subject}` : subject, html, text });
}
export const teamEmail = () => String(process.env.DEVPACK_TEAM_EMAIL || 'hola@casa-libre.com.py').trim();

export { remove };
