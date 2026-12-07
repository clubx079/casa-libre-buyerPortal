// GET /api/developer/fx -> { local: 'PYG', perUsd: 7300 } — the rate the units form uses to show a
// price in the other currency while it is typed (lib/fx.js: the site's daily rate, env fallback).
import { NextResponse } from 'next/server';
import { COUNTRY } from '@/lib/country';
import { getUsdToLocal } from '@/lib/fx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const perUsd = await getUsdToLocal().catch(() => null);
  return NextResponse.json({ local: COUNTRY.currencyCode, perUsd: perUsd || COUNTRY.fxFallback || null }, { headers: { 'Cache-Control': 'private, max-age=600' } });
}
