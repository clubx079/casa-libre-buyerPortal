// Before a scheduled downgrade: which projects stay live. POST { keep: [projectId…] } →
// { keep, pause } (the projects that will be paused on the change date).
import { devContext, json, fail, readJson } from '@/lib/devpack/http';
import { setKeepProjects } from '@/lib/devpack/billing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const b = await readJson(req);
  const r = await setKeepProjects(ctx.developer, b.keep);
  if (!r.ok) return fail(r.error, 409, r.limit ? { limit: r.limit } : {});
  return json(r);
}
