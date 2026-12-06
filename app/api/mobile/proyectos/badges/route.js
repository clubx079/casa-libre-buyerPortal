// Mobile app: which listing ids get the "Nuevo Proyecto" badge (units of live projects).
import { NextResponse } from 'next/server';
import { isVisible } from '@/lib/devpack/data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'private, max-age=60' };

export async function GET() {
  try {
    if (!(await isVisible())) return NextResponse.json({ enabled: false }, { headers: H });
    // Development units no longer appear among ordinary listings (lib/devpack/scope.js) → nothing to badge.
    const units = {};
    return NextResponse.json({ enabled: true, units }, { headers: H });
  } catch {
    return NextResponse.json({ enabled: false, error: 'failed' }, { status: 500 });
  }
}
