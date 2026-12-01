// Mobile app: the "Patrocinado" top 3 for a zone search (?zona=<neighborhood or city typed/picked>).
// Same rotation as the website (lib/devpack/core.js topSponsored + rotationSeed).
import { NextResponse } from 'next/server';
import { getLiveProjects, isVisible, sponsoredFor } from '@/lib/devpack/data';
import { normZone } from '@/lib/devpack/core';
import { getListingsByIds } from '@/lib/listings';
import { mobileListing } from '@/lib/devpack/mobile';
import { publicOrigin } from '@/lib/publicOrigin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'private, max-age=60' };

export async function GET(req) {
  try {
    if (!(await isVisible())) return NextResponse.json({ enabled: false }, { headers: H });
    const zone = normZone(req.nextUrl.searchParams.get('zona') || '');
    if (!zone) return NextResponse.json({ enabled: true, zone, items: [] }, { headers: H });
    const origin = publicOrigin(req);
    const items = await sponsoredFor(zone, await getLiveProjects(), getListingsByIds);
    return NextResponse.json({
      enabled: true, zone,
      items: items.map((l) => ({ ...mobileListing(l, origin), sponsored: true, project: { id: l.newProject.projectId, name: l.newProject.projectName, url: `${origin}${l.newProject.url}` } })),
    }, { headers: H });
  } catch {
    return NextResponse.json({ enabled: false, error: 'failed' }, { status: 500 });
  }
}
