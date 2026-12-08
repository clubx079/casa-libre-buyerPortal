// Mobile app: one live project with its units (each unit id opens the app's listing screen).
import { NextResponse } from 'next/server';
import { getLiveProjectById, isVisible } from '@/lib/devpack/data';
import { mobileProjectDetail } from '@/lib/devpack/mobile';
import { publicOrigin } from '@/lib/publicOrigin';
import { getUsdToLocal } from '@/lib/fx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'private, max-age=60' };

export async function GET(req, { params }) {
  try {
    if (!(await isVisible())) return NextResponse.json({ enabled: false }, { headers: H });
    const [p, rate] = await Promise.all([/^[0-9a-f-]{36}$/i.test(params.id) ? getLiveProjectById(params.id) : null, getUsdToLocal().catch(() => null)]);
    if (!p) return NextResponse.json({ enabled: true, error: 'not_found' }, { status: 404, headers: H });
    return NextResponse.json({ enabled: true, ...mobileProjectDetail(p, publicOrigin(req), rate) }, { headers: H });
  } catch {
    return NextResponse.json({ enabled: false, error: 'failed' }, { status: 500 });
  }
}
