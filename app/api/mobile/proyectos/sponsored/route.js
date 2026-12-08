// Mobile app: Roland's zone priority — the up-to-3 developments that sponsor the neighbourhood the
// buyer searched (?zona=<neighbourhood or city typed/picked>), labelled "Patrocinado" first in the
// app's list. Same rule and rotation as the website search (lib/devpack/projectSearch.js
// zoneSponsors + lib/devpack/core.js rotationSeed). The app's other filters can be passed too:
// &op=&beds=&priceMin=&priceMax= (US$).
//   → { enabled, zone, projects: [mobileProject + sponsored:true], items: [] }
//   (items = the old unit-based answer, kept empty for app builds that still read it)
import { NextResponse } from 'next/server';
import { getLiveProjects, isVisible } from '@/lib/devpack/data';
import { normZone, rotationSeed } from '@/lib/devpack/core';
import { zoneSponsors } from '@/lib/devpack/projectSearch';
import { mobileProject } from '@/lib/devpack/mobile';
import { getUsdToLocal } from '@/lib/fx';
import { publicOrigin } from '@/lib/publicOrigin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'private, max-age=60' };

export async function GET(req) {
  try {
    if (!(await isVisible())) return NextResponse.json({ enabled: false }, { headers: H });
    const sp = req.nextUrl.searchParams;
    const zone = normZone(sp.get('zona') || '');
    if (!zone) return NextResponse.json({ enabled: true, zone, projects: [], items: [] }, { headers: H });
    const p = Object.fromEntries(['op', 'beds', 'priceMin', 'priceMax', 'stage', 'delivery'].map((k) => [k, sp.get(k) || '']).filter(([, v]) => v));
    const [projects, rate] = await Promise.all([getLiveProjects(), getUsdToLocal().catch(() => null)]);
    // only developments IN that neighbourhood (or that city), like the website (owner 2026-12-07)
    const top = zoneSponsors(projects, p, { rate, zone, seed: rotationSeed(), area: { name: sp.get('zona') || '', kind: 'city', ring: null } });
    const origin = publicOrigin(req);
    return NextResponse.json({ enabled: true, zone, projects: top.map((x) => ({ ...mobileProject(x, origin, rate), sponsored: true })), items: [] }, { headers: H });
  } catch {
    return NextResponse.json({ enabled: false, error: 'failed' }, { status: 500 });
  }
}
