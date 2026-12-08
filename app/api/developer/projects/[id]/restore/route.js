// Recover a deleted project (My projects → Deleted → Recover): it comes back as it was (live,
// draft…) if the plan has a free project slot — lib/devpack/projectTrash.js.
import { devContext, json, fail } from '@/lib/devpack/http';
import { myProject, restoreProject } from '@/lib/devpack/account';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(_req, { params }) {
  const ctx = await devContext('developer');
  if (ctx.res) return ctx.res;
  const p = await myProject(ctx, params.id);
  if (!p) return fail('not_found', 404);
  const r = await restoreProject(p, ctx.developer);
  if (!r.ok) return fail(r.error, r.error === 'project_limit' ? 409 : 400, r);
  return json(r);
}
