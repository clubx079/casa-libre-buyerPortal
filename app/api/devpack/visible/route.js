// Should this visitor see developer packages (Pre-venta buttons, badges)? Per-country switch:
// off → nobody · hidden → only the admin's allow list · on → everyone.
import { NextResponse } from 'next/server';
import { isVisible } from '@/lib/devpack/data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ visible: await isVisible() }, { headers: { 'Cache-Control': 'private, no-store' } });
}
