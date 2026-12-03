// My projects: GET list · POST create a draft (plan limit: Proyecto 1, Destacado 3 — a project
// over the limit is refused with an upgrade offer).
import { devContext, json, fail, readJson } from '@/lib/devpack/http';
import { projectLimitFor, getProjectsOf, getUnitsOf, uniqueProjectSlug } from '@/lib/devpack/account';
import { parseProject, saveProjectRow } from '@/lib/devpack/projectInput';
import { insert } from '@/lib/db';
import { COUNTRY } from '@/lib/country';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const ctx = await devContext('developer');
  if (ctx.res) return ctx.res;
  const projects = await getProjectsOf(ctx.developer.id);
  const units = await getUnitsOf(projects.map((p) => p.id));
  const lim = await projectLimitFor(ctx.developer);
  return json({ projects: projects.map((p) => ({ ...p, units: units.filter((u) => u.project_id === p.id) })), limit: lim.check, plan: lim.plan?.code || null });
}

export async function POST(req) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const lim = await projectLimitFor(ctx.developer);
  if (!lim.sub) return fail('no_plan', 402);
  if (!lim.check.ok) return fail(lim.check.error, 409, { limit: lim.check.limit, plan: lim.plan?.code, upgrade: lim.check.upgrade });
  const { row, errors } = parseProject(await readJson(req), COUNTRY);
  if (errors.length) return fail('invalid', 400, { fields: errors });
  const [p] = await saveProjectRow((r) => insert('projects', [r]), { ...row, developer_id: ctx.developer.id, slug: await uniqueProjectSlug(row.city_slug, row.name), status: 'draft' });
  return json({ ok: true, project: p, left: lim.check.left - 1 }, 201);
}
