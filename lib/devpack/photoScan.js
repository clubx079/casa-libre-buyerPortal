// Developer Packages — runs the AI check of project photos and renders (rules: lib/devpack/photoCheck.js).
// The same check as listing photos (lib/imageScan.js scanImage, same daily quota and usage log as
// lib/listingScan.js). Never lets a photo through unchecked: AI down / no key / quota used up →
// the photo stays 'checking' and is asked again by the hourly cron (/api/cron/image-scan →
// scanPendingProjectPhotos) and when the developer sends the project for review.
// A rejected photo: hidden from the public pages, shown with its reason in the wizard, and the
// developer is emailed (once per photo) at their real address.
import 'server-only';
import { select, update, insert } from '../db';
import { getBytes } from '../b2';
import { scanImage } from '../imageScan';
import { unreadableVerdict } from '../scanVerdict';
import { dailyQuota, usedToday, fitsQuota, logScans } from '../scanQuota';
import { readableImage } from '../heicConvert';
import { isHeicBytes } from '../heicPhoto';
import { COUNTRY } from '../country';
import { emailTo, propagateProject } from './account.js';
import { revalidateDevpack } from './data.js';
import { projectMedia, pendingUrls, entryFromVerdict, mergeScan, unnotifiedRejections, markNotified, reasonText } from './photoCheck.js';
import { tr } from '../i18n';

const enc = encodeURIComponent;
const running = new Set();   // project ids being checked in this process (upload + cron + submit can overlap)
const SITE = () => (process.env.APP_PUBLIC_URL || COUNTRY.defaultUrl).replace(/\/$/, '');
const missingCol = (e) => /photo_check|column|PGRST204|42703/i.test(String(e?.message || e?.code || e));

async function readProject(id) {
  const [p] = await select('projects', `select=*&id=eq.${enc(id)}&limit=1`);
  return p || null;
}

// Save a photo_check map. Without migration 039 the column doesn't exist: nothing is saved
// (the project then behaves as before the check: its photos show). → true when saved.
export async function savePhotoCheck(id, check) {
  try {
    await update('projects', `id=eq.${enc(id)}`, { photo_check: check }, { returning: 'minimal' });
    return true;
  } catch (e) {
    if (missingCol(e)) return false;
    throw e;
  }
}

async function bytesOf(m) {
  let bytes = null;
  if (m.key) { try { bytes = await getBytes(m.key); } catch { bytes = null; } }
  if (!bytes && /^https?:\/\//i.test(m.url)) {
    try { const r = await fetch(m.url, { cache: 'no-store' }); if (r.ok) bytes = Buffer.from(await r.arrayBuffer()); } catch { bytes = null; }
  }
  if (!bytes && m.url.startsWith('/')) {
    try { const r = await fetch(`${SITE()}${m.url}`, { cache: 'no-store' }); if (r.ok) bytes = Buffer.from(await r.arrayBuffer()); } catch { bytes = null; }
  }
  return bytes ? readableImage(bytes) : null;
}

// Fire-and-forget from a request (the upload has already answered 'checking').
export function startProjectPhotoScan(id) {
  scanProjectPhotos(id).catch((e) => console.error('[project-photo-scan]', id, e?.message || e));
}

// Check every photo of the project that is still 'checking'. → 'done' | 'retry' | 'queued' | 'skipped'
export async function scanProjectPhotos(id, { passes = 3 } = {}) {
  if (!id || running.has(id)) return 'skipped';
  running.add(id);
  try {
    let outcome = 'done';
    const tried = new Set();
    for (let pass = 0; pass < passes; pass++) {
      const p = await readProject(id);
      if (!p || !p.photo_check || typeof p.photo_check !== 'object') return 'skipped';
      const media = projectMedia(p);
      const pending = new Set(pendingUrls(p.photo_check, media));
      const todo = media.filter((m) => pending.has(m.url) && !tried.has(m.url));
      if (!todo.length) break;
      let used = 0;
      try { used = await usedToday(select, COUNTRY.code); } catch { used = 0; }
      if (!fitsQuota(used, todo.length, dailyQuota())) { outcome = 'queued'; break; }

      const results = {};
      for (let i = 0; i < todo.length; i += 3) {
        await Promise.all(todo.slice(i, i + 3).map(async (m) => {
          tried.add(m.url);
          const prev = p.photo_check[m.url] || { kind: m.kind };
          const bytes = await bytesOf(m);
          const v = !bytes ? { verdict: 'error', error: 'photo_unavailable' }
            : isHeicBytes(bytes) ? { verdict: 'fail', category: 'format' }
              : unreadableVerdict(await scanImage(bytes, { stamped: false, ref: `project:${id}` }), prev.attempts);
          results[m.url] = entryFromVerdict(prev, v);
        }));
      }
      await logScans(insert, todo.length, id, { source: 'project_photo_check', codePath: 'lib/devpack/photoScan.js' });

      // merge into the latest map (an upload or delete may have happened meanwhile)
      const latest = await readProject(id);
      if (!latest) return 'skipped';
      let check = mergeScan(latest.photo_check, results);
      const rejected = unnotifiedRejections(check);
      if (rejected.length) {
        const sent = await emailRejected(latest, rejected).catch((e) => { console.error('[project-photo-scan] email', id, e?.message || e); return false; });
        if (sent) check = markNotified(check, rejected.map((r) => r.url));
      }
      await savePhotoCheck(id, check);
      if (Object.values(results).some((e) => e.state === 'checking')) outcome = 'retry';
      // the cover / unit photo may change once a photo passes or fails
      const fresh = { ...latest, photo_check: check };
      await afterChange(fresh).catch(() => {});
    }
    return outcome;
  } finally {
    running.delete(id);
  }
}

async function afterChange(p) {
  const [developer] = await select('developers', `select=id,user_id,brand,sales_whatsapp,status&id=eq.${enc(p.developer_id)}&limit=1`);
  if (developer) await propagateProject(p, developer);
  if (p.status === 'approved') revalidateDevpack();
}

// The developer's real address: the contact email of the developer account, else the account's email.
export async function developerEmail(developerId) {
  const [d] = await select('developers', `select=id,user_id,brand,contact_email&id=eq.${enc(developerId)}&limit=1`);
  if (!d) return { developer: null, email: null };
  if (d.contact_email) return { developer: d, email: d.contact_email };
  const [u] = await select('users', `select=email&id=eq.${enc(d.user_id)}&limit=1`).catch(() => []);
  return { developer: d, email: u?.email || null };
}

// "A photo of <project> was not accepted" — one email for the photos turned down in this check.
// Language: the one the developer used in the wizard when uploading (Spanish first).
async function emailRejected(p, rejected) {
  const { developer, email } = await developerEmail(p.developer_id);
  if (!email) return false;
  const lang = rejected.find((r) => r.lang)?.lang || 'es';
  const n = rejected.length;
  const kindName = (k) => (k === 'render' ? tr(lang, 'Render', 'Render', 'Render') : tr(lang, 'Foto', 'Photo', 'Foto'));
  const lines = [
    tr(lang,
      `Revisamos las fotos de ${p.name} y ${n === 1 ? 'una no fue aceptada' : `${n} no fueron aceptadas`}. ${n === 1 ? 'No se muestra' : 'No se muestran'} en la página del proyecto.`,
      `We checked the photos of ${p.name} and ${n === 1 ? 'one was not accepted' : `${n} were not accepted`}. ${n === 1 ? 'It is' : 'They are'} not shown on the project page.`,
      `Revisamos as fotos de ${p.name} e ${n === 1 ? 'uma não foi aceita' : `${n} não foram aceitas`}. ${n === 1 ? 'Ela não aparece' : 'Elas não aparecem'} na página do projeto.`),
    ...rejected.map((r, i) => `${kindName(r.kind)} ${i + 1}: ${reasonText(lang, r.reason)}`),
    tr(lang, 'Quitala y subí otra en el paso "Fotos y renders" del proyecto.', 'Remove it and upload another one in the project\'s "Photos and renders" step.', 'Remova e envie outra na etapa "Fotos e renders" do projeto.'),
  ];
  const r = await emailTo(email,
    tr(lang, `Una foto de ${p.name} no fue aceptada`, `A photo of ${p.name} was not accepted`, `Uma foto de ${p.name} não foi aceita`),
    tr(lang, 'Revisá las fotos de tu proyecto', 'Check your project photos', 'Revise as fotos do seu projeto'),
    lines,
    { label: tr(lang, 'Ver el proyecto', 'Open the project', 'Ver o projeto'), url: `${SITE()}/cuenta/desarrollador/proyectos/${p.id}?paso=fotos` });
  if (r?.ok === false) console.error('[project-photo-scan] email failed', developer?.id, r.error);
  return r?.ok !== false;
}

// The hourly retry: projects with a photo still 'checking'. Before migration 039 → nothing to do.
export async function scanPendingProjectPhotos(limit = 30) {
  let rows = [];
  try {
    rows = await select('projects', `select=id,photos,renders,photo_check&photo_check=not.is.null&status=in.(draft,pending_review,approved)&order=updated_at.asc&limit=1000`);
  } catch (e) {
    if (missingCol(e)) return { checked: 0, skipped: 'no_photo_check_column' };
    throw e;
  }
  const waiting = rows.filter((p) => pendingUrls(p.photo_check, projectMedia(p)).length).slice(0, limit);
  const out = { checked: 0, done: 0, retry: 0, queued: 0 };
  for (const p of waiting) {
    const o = await scanProjectPhotos(p.id);
    if (o === 'skipped') continue;
    out.checked++; out[o] = (out[o] || 0) + 1;
    if (o === 'queued') break;
  }
  return out;
}
