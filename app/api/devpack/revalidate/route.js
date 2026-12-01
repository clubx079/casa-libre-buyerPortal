// The admin calls this after a decision / payment / config change: drop the website caches that
// show projects or listings (website pages, search, map pins, mobile feeds).
// POST, header x-devpack-secret: DEVPACK_REVALIDATE_SECRET (falls back to CRON_SECRET).
import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { revalidateDevpack } from '@/lib/devpack/data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const same = (a, b) => { const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b || '')); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };

export async function POST(req) {
  const secret = process.env.DEVPACK_REVALIDATE_SECRET || process.env.CRON_SECRET;
  if (!secret || !same(req.headers.get('x-devpack-secret'), secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  revalidateDevpack();
  return NextResponse.json({ ok: true, at: new Date().toISOString() });
}
