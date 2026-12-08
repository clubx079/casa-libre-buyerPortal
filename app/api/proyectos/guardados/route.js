// GET /api/proyectos/guardados?ids=<id,id,…> → { projects: [projectRow] } — the browser's saved
// development projects for the Saved page (lib/devpack/savedProjects.js keeps the ids in the browser).
// Only live projects come back; the order of ids is kept.
import { NextResponse } from 'next/server';
import { getLiveProjects, isVisible } from '@/lib/devpack/data';
import { projectRow } from '@/lib/devpack/projectSearch';
import { getUsdToLocal } from '@/lib/fx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const ids = String(req.nextUrl.searchParams.get('ids') || '').split(',').map((x) => x.trim()).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200);
  if (!ids.length) return NextResponse.json({ projects: [] });
  try {
    if (!(await isVisible())) return NextResponse.json({ projects: [] });
    const [all, rate] = await Promise.all([getLiveProjects(), getUsdToLocal().catch(() => null)]);
    const byId = new Map(all.map((p) => [String(p.id), p]));
    const projects = ids.map((id) => byId.get(id)).filter(Boolean).map((p) => projectRow(p, rate));
    return NextResponse.json({ projects }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ projects: [] }, { status: 500 });
  }
}
