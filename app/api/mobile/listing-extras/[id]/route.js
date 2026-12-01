// Mobile app, existing listing screen: the unit's project ("Nuevo Proyecto") or, for a resale
// listing, "Proyectos nuevos cerca" (projects with the nearby box within their plan's km).
import { NextResponse } from 'next/server';
import { isVisible, listingExtras, getLiveProjects } from '@/lib/devpack/data';
import { getListing } from '@/lib/listings';
import { mobileProject } from '@/lib/devpack/mobile';
import { publicOrigin } from '@/lib/publicOrigin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'private, max-age=60' };

export async function GET(req, { params }) {
  try {
    if (!(await isVisible())) return NextResponse.json({ enabled: false }, { headers: H });
    const l = await getListing(params.id);
    if (!l) return NextResponse.json({ enabled: true, newProject: null, nearby: [] }, { status: 404, headers: H });
    const origin = publicOrigin(req);
    const x = await listingExtras(l);
    const live = await getLiveProjects();
    const nearby = x.nearby.map((p) => ({ ...mobileProject(live.find((q) => q.id === p.id) || p, origin), km: p.km }));
    const np = x.newProject ? { ...x.newProject, url: `${origin}${x.newProject.url}`, developer: { ...x.newProject.developer, logo: x.newProject.developer?.logo ? (x.newProject.developer.logo.startsWith('http') ? x.newProject.developer.logo : `${origin}${x.newProject.developer.logo}`) : null } } : null;
    return NextResponse.json({ enabled: true, newProject: np, nearby }, { headers: H });
  } catch {
    return NextResponse.json({ enabled: false, error: 'failed' }, { status: 500 });
  }
}
