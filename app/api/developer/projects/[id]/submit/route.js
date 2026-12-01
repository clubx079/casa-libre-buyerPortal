// Send a draft project to the team for review (status pending_review). Needs a photo and a unit.
import { devContext, json, fail } from '@/lib/devpack/http';
import { myProject, getUnitsOf, emailTo, teamEmail } from '@/lib/devpack/account';
import { update } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(_req, { params }) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const p = await myProject(ctx, params.id);
  if (!p) return fail('not_found', 404);
  if (p.status !== 'draft') return fail('not_draft', 409, { status: p.status });
  const missing = [];
  if (!(p.photos || []).length && !(p.renders || []).length) missing.push('photos');
  if (!(await getUnitsOf([p.id])).length) missing.push('units');
  if (!p.description) missing.push('description');
  if (missing.length) return fail('incomplete', 400, { missing });
  const now = new Date().toISOString();
  const [next] = await update('projects', `id=eq.${p.id}&status=eq.draft`, { status: 'pending_review', submitted_at: now, updated_at: now });
  await emailTo(teamEmail(), `Proyecto para revisar: ${p.name}`, 'Nuevo proyecto en revisión', [
    `${ctx.developer.brand} envió ${p.name} (${p.zone}, ${p.city}) para revisión.`, 'Revisalo en el admin → Desarrolladores → Aprobaciones → Proyectos.',
  ]).catch(() => null);
  return json({ ok: true, project: next });
}
