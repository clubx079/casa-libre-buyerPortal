// My projects: GET list · POST create a draft (plan limit: Proyecto 1, Destacado 3 — a project
// over the limit is refused with an upgrade offer; no paid plan → 'no_plan' 402).
import { devContext, json, fail, readJson } from '@/lib/devpack/http';
import { projectLimitFor, getProjectsOf, getUnitsOf, uniqueProjectSlug } from '@/lib/devpack/account';
import { parseProject, saveProjectRow } from '@/lib/devpack/projectInput';
import { projectGate } from '@/lib/devpack/projectWizard';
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
  // the plan must be paid before the first project (an 'incomplete' subscription is not)
  // ...and no new project while a renewal payment is due (owner 2026-12-07)
  const gate = projectGate(lim.sub);
  if (gate === 'past_due') return fail('past_due', 402, { plan: lim.sub?.plan_code || null, status: 'past_due' });
  if (gate !== 'ok') return fail('no_plan', 402, { plan: lim.sub?.plan_code || null, status: lim.sub?.status || null });
  if (!lim.check.ok) return fail(lim.check.error, 409, { limit: lim.check.limit, plan: lim.plan?.code, upgrade: lim.check.upgrade });
  // the wizard creates the draft after step 2 (basics + location); the rest is checked on "Send for review"
  const { row, errors } = parseProject(await readJson(req), COUNTRY, { draft: true });
  if (errors.length) return fail('invalid', 400, { fields: errors });
  const [p] = await saveProjectRow((r) => insert('projects', [r]), { ...row, developer_id: ctx.developer.id, slug: await uniqueProjectSlug(row.city_slug, row.name), status: 'draft' });
  return json({ ok: true, project: p, left: lim.check.left - 1 }, 201);
}
