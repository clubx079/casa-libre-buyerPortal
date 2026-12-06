// Project photos, renders and brochure. POST multipart { kind: photo|render|brochure, file(s), lang? }
// DELETE ?kind=photo|render|brochure&url=<url> removes one. PATCH { kind, order: [url…] } reorders
// (the first photo is the cover and the unit listings' photo).
// Every photo / render gets the AI check of listing photos (lib/devpack/photoScan.js): it is
// saved as 'checking' in projects.photo_check, checked in the background, and only shown publicly
// once it passed. The wizard polls GET /api/developer/projects/<id> for the result.
import { devContext, json, fail, readJson } from '@/lib/devpack/http';
import { myProject, propagateProject } from '@/lib/devpack/account';
import { storeFile } from '@/lib/devpack/media';
import { update } from '@/lib/db';
import { revalidateDevpack } from '@/lib/devpack/data';
import { projectMedia, withPending, withoutPhoto, urlOf } from '@/lib/devpack/photoCheck';
import { startProjectPhotoScan } from '@/lib/devpack/photoScan';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX = { photo: 30, render: 20 };
const LANGS = ['es', 'en', 'pt'];
const missingCol = (e) => /photo_check|column|PGRST204|42703/i.test(String(e?.message || e?.code || e));

// Save the patch (photo_check too when migration 039 is there; without it, the rest).
async function save(ctx, p, patch) {
  const row = { ...patch, updated_at: new Date().toISOString() };
  let next;
  try { [next] = await update('projects', `id=eq.${p.id}`, row); } catch (e) {
    if (!('photo_check' in row) || !missingCol(e)) throw e;
    const { photo_check: _skip, ...rest } = row;
    [next] = await update('projects', `id=eq.${p.id}`, rest);
  }
  await propagateProject(next, ctx.developer);
  if (p.status === 'approved') revalidateDevpack();
  return next;
}

export async function POST(req, { params }) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const p = await myProject(ctx, params.id);
  if (!p) return fail('not_found', 404);
  if (['rejected', 'suspended'].includes(p.status)) return fail('locked', 409, { status: p.status });
  let fd; try { fd = await req.formData(); } catch { return fail('bad_form', 400); }
  const kind = String(fd.get('kind') || 'photo');
  const lang = LANGS.includes(String(fd.get('lang'))) ? String(fd.get('lang')) : 'es';
  if (!['photo', 'render', 'brochure'].includes(kind)) return fail('bad_kind', 400);
  const files = fd.getAll('file').filter((f) => f && typeof f === 'object' && f.size);
  if (!files.length) return fail('no_file', 400);
  const prefix = `developers/${ctx.developer.id}/projects/${p.id}`;
  if (kind === 'brochure') {
    const up = await storeFile(files[0], prefix, 'brochure');
    if (!up.ok) return fail(up.error, 400);
    return json({ ok: true, project: await save(ctx, p, { brochure_url: up.url }) });
  }
  const col = kind === 'photo' ? 'photos' : 'renders';
  const list = Array.isArray(p[col]) ? [...p[col]] : [];
  if (list.length + files.length > MAX[kind]) return fail('too_many', 400, { max: MAX[kind] });
  const errors = [];
  for (const f of files) {
    const up = await storeFile(f, prefix, kind);
    if (up.ok) list.push({ url: up.url, key: up.key }); else errors.push({ name: f.name, error: up.error });
  }
  // new photos (and any older one never checked) → 'checking'; checked in the background
  const photo_check = withPending(p.photo_check, projectMedia({ ...p, [col]: list }), { lang });
  const next = await save(ctx, p, { [col]: list, photo_check });
  if (next?.photo_check) startProjectPhotoScan(p.id);
  return json({ ok: true, project: next, errors });
}

// Reorder: { kind: 'photo' | 'render', order: [url, …] } — urls left out keep their order after the others.
export async function PATCH(req, { params }) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const p = await myProject(ctx, params.id);
  if (!p) return fail('not_found', 404);
  if (['rejected', 'suspended'].includes(p.status)) return fail('locked', 409, { status: p.status });
  const b = await readJson(req);
  const col = b.kind === 'render' ? 'renders' : 'photos';
  const list = Array.isArray(p[col]) ? p[col] : [];
  const order = Array.isArray(b.order) ? b.order.map(String) : [];
  const pos = (x, i) => { const k = order.indexOf(urlOf(x)); return k === -1 ? order.length + i : k; };
  const sorted = list.map((x, i) => [x, pos(x, i)]).sort((a, z) => a[1] - z[1]).map(([x]) => x);
  return json({ ok: true, project: await save(ctx, p, { [col]: sorted }) });
}

export async function DELETE(req, { params }) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const p = await myProject(ctx, params.id);
  if (!p) return fail('not_found', 404);
  const sp = req.nextUrl.searchParams;
  const kind = sp.get('kind'); const url = sp.get('url');
  if (kind === 'brochure') return json({ ok: true, project: await save(ctx, p, { brochure_url: null }) });
  const col = kind === 'render' ? 'renders' : 'photos';
  const list = (p[col] || []).filter((x) => urlOf(x) !== url);
  const patch = { [col]: list };
  if (p.photo_check) patch.photo_check = withoutPhoto(p.photo_check, url);
  return json({ ok: true, project: await save(ctx, p, patch) });
}
