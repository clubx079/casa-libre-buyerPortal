// One of my projects: GET (with units + possible live duplicate) · PATCH edit · DELETE = move to
// My projects → Deleted (nothing is removed; POST ./restore brings it back — lib/devpack/projectTrash.js).
import { devContext, json, fail, readJson } from '@/lib/devpack/http';
import { getUnitsOf, propagateProject, refreshProjectPrices, uniqueProjectSlug, myProject, deleteProject, duplicateFor } from '@/lib/devpack/account';
import { isDeletedProject } from '@/lib/devpack/projectTrash';
import { parseProject, saveProjectRow } from '@/lib/devpack/projectInput';
import { update } from '@/lib/db';
import { COUNTRY } from '@/lib/country';
import { revalidateDevpack } from '@/lib/devpack/data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req, { params }) {
  const ctx = await devContext('developer');
  if (ctx.res) return ctx.res;
  const p = await myProject(ctx, params.id);
  if (!p) return fail('not_found', 404);
  const units = await getUnitsOf([p.id]);
  const duplicate = isDeletedProject(p) ? null : await duplicateFor(p, units, ctx.developer.id).catch(() => null);
  return json({ project: p, units, duplicate });
}

export async function PATCH(req, { params }) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const p = await myProject(ctx, params.id);
  if (!p) return fail('not_found', 404);
  if (['rejected', 'suspended'].includes(p.status)) return fail('locked', 409, { status: p.status });
  if (isDeletedProject(p)) return fail('project_deleted', 409);
  const { row, errors } = parseProject(await readJson(req), COUNTRY, { partial: true });
  if (errors.length) return fail('invalid', 400, { fields: errors });
  if ((row.name && row.name !== p.name) || (row.city_slug && row.city_slug !== p.city_slug)) row.slug = await uniqueProjectSlug(row.city_slug || p.city_slug, row.name || p.name, p.id);
  const [next] = await saveProjectRow((r) => update('projects', `id=eq.${p.id}`, r), { ...row, updated_at: new Date().toISOString() });
  await propagateProject(next, ctx.developer);
  // the wizard sends only a starting price ("to" cleared); priced units set the real range
  if ('price_from' in row) await refreshProjectPrices(p.id);
  if (p.status === 'approved') revalidateDevpack();
  return json({ ok: true, project: next });
}

export async function DELETE(_req, { params }) {
  const ctx = await devContext('developer');
  if (ctx.res) return ctx.res;
  const p = await myProject(ctx, params.id);
  if (!p) return fail('not_found', 404);
  const r = await deleteProject(p, ctx.developer);
  return json(r);
}
