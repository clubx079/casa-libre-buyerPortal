// Add units to a project: POST { units: [{ label, type, beds, baths, m2, price, currency ('USD' | local), availability }] }
// or { csv: "<spreadsheet text>" } (lib/devCsv.js columns). Each unit becomes a normal listing
// (properties row, origin 'developer'). The plan's unit limit applies.
import { devContext, json, fail, readJson } from '@/lib/devpack/http';
import { myProject, addUnits, getSubscriptions, openSub } from '@/lib/devpack/account';
import { planByCode } from '@/lib/devpack/core';
import { isDeletedProject } from '@/lib/devpack/projectTrash';
import { parseUnitsCsv } from '@/lib/devCsv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req, { params }) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const p = await myProject(ctx, params.id);
  if (!p) return fail('not_found', 404);
  if (['rejected', 'suspended'].includes(p.status)) return fail('locked', 409, { status: p.status });
  if (isDeletedProject(p)) return fail('project_deleted', 409);
  const sub = openSub(await getSubscriptions(ctx.developer.id));
  const plan = planByCode(ctx.cfg, sub?.plan_code);
  if (!plan) return fail('no_plan', 402);
  const b = await readJson(req);
  let units = Array.isArray(b.units) ? b.units : null;
  if (!units && typeof b.csv === 'string') {
    const parsed = parseUnitsCsv(b.csv);
    if (parsed.error) return fail(`csv_${parsed.error}`, 400, { missing: parsed.missing || [] });
    const bad = parsed.rows.filter((r) => r.errors.length);
    if (bad.length) return fail('invalid_units', 400, { rows: bad.map((r) => ({ line: r.line, errors: r.errors })) });
    units = parsed.rows.map((r) => r.unit);
  }
  if (!units?.length) return fail('no_units', 400);
  if (units.length > 500) return fail('too_many', 400, { max: 500 });
  const r = await addUnits(p, ctx.developer, plan, ctx.cfg, units);
  if (!r.ok) return fail(r.error, r.error === 'unit_limit' ? 409 : 400, r);
  return json(r, 201);
}
