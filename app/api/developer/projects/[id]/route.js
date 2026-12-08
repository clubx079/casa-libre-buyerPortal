// One of my projects: GET (with units) · PATCH edit · DELETE (drafts only; its unit listings go with it).
import { devContext, json, fail, readJson } from '@/lib/devpack/http';
import { getUnitsOf, propagateProject, refreshProjectPrices, uniqueProjectSlug, myProject } from '@/lib/devpack/account';
import { parseProject, saveProjectRow } from '@/lib/devpack/projectInput';
import { update, remove } from '@/lib/db';
import { COUNTRY } from '@/lib/country';
import { revalidateDevpack } from '@/lib/devpack/data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req, { params }) {
  const ctx = await devContext('developer');
  if (ctx.res) return ctx.res;
  const p = await myProject(ctx, params.id);
  if (!p) return fail('not_found', 404);
  return json({ project: p, units: await getUnitsOf([p.id]) });
}

export async function PATCH(req, { params }) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const p = await myProject(ctx, params.id);
  if (!p) return fail('not_found', 404);
  if (['rejected', 'suspended'].includes(p.status)) return fail('locked', 409, { status: p.status });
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
  if (p.status !== 'draft') return fail('only_drafts', 409, { status: p.status });
  await remove('properties', `project_id=eq.${p.id}&origin=eq.developer`);
  await remove('projects', `id=eq.${p.id}&status=eq.draft`);
  return json({ ok: true });
}
