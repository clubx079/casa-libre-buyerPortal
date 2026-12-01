// Project photos, renders and brochure. POST multipart { kind: photo|render|brochure, file(s) }
// DELETE ?kind=photo|render|brochure&url=<url> removes one. The first photo is the cover and the
// unit listings' photo.
import { devContext, json, fail } from '@/lib/devpack/http';
import { myProject, propagateProject } from '@/lib/devpack/account';
import { storeFile } from '@/lib/devpack/media';
import { update } from '@/lib/db';
import { revalidateDevpack } from '@/lib/devpack/data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX = { photo: 30, render: 20 };

async function save(ctx, p, patch) {
  const [next] = await update('projects', `id=eq.${p.id}`, { ...patch, updated_at: new Date().toISOString() });
  await propagateProject(next, ctx.developer);
  if (p.status === 'approved') revalidateDevpack();
  return next;
}

export async function POST(req, { params }) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const p = await myProject(ctx, params.id);
  if (!p) return fail('not_found', 404);
  let fd; try { fd = await req.formData(); } catch { return fail('bad_form', 400); }
  const kind = String(fd.get('kind') || 'photo');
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
  return json({ ok: true, project: await save(ctx, p, { [col]: list }), errors });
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
  const list = (p[col] || []).filter((x) => (typeof x === 'string' ? x : x?.url) !== url);
  return json({ ok: true, project: await save(ctx, p, { [col]: list }) });
}
