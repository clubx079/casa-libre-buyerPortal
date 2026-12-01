// Mobile app: every live pre-sale project of this country (Proyectos screen + pre-sale map pins).
// GET ?ciudad=<citySlug>. { enabled:false } when the country's switch hides developer packages.
import { NextResponse } from 'next/server';
import { getLiveProjects, isVisible } from '@/lib/devpack/data';
import { citiesOf } from '@/lib/devpack/view';
import { mobileProject, sortForApp } from '@/lib/devpack/mobile';
import { publicOrigin } from '@/lib/publicOrigin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'private, max-age=60' };

export async function GET(req) {
  try {
    if (!(await isVisible())) return NextResponse.json({ enabled: false }, { headers: H });
    const origin = publicOrigin(req);
    const all = await getLiveProjects();
    const city = req.nextUrl.searchParams.get('ciudad');
    const list = sortForApp(city ? all.filter((p) => p.citySlug === city) : all);
    return NextResponse.json({ enabled: true, projects: list.map((p) => mobileProject(p, origin)), cities: citiesOf(all) }, { headers: H });
  } catch (e) {
    return NextResponse.json({ enabled: false, error: 'failed' }, { status: 500 });
  }
}
