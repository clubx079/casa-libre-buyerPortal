// POST /api/listing-free { propertyId } — "Publicar gratis" on a listing waiting for payment
// while this month still has a free listing left (lib/heldListingFree.js). Signed in, own listing.
// → { ok: true, already? } | { ok: false, reason: 'invalid' | 'unavailable' | 'no_free' | 'error' }
import { NextResponse } from 'next/server';
import * as db from '@/lib/db';
import { getSession } from '@/lib/auth';
import { getClientIP } from '@/lib/ip';
import { listingQuota } from '@/lib/listingQuota';
import { makeSignals } from '@/lib/samePerson';
import { startListingScan } from '@/lib/listingScan';
import { publishHeldFree } from '@/lib/heldListingFree';
import { COUNTRY } from '@/lib/country';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const session = getSession();
  if (!session?.uid) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  if (!/^[0-9a-f-]{36}$/i.test(String(b.propertyId || ''))) return NextResponse.json({ ok: false, reason: 'invalid' }, { status: 400 });
  try {
    const signals = makeSignals({ deviceId: b.device_id || req.cookies?.get?.('cl_did')?.value, fp: b.fp, ip: getClientIP(req) });
    const quota = await listingQuota(db, { uid: session.uid, signals, phonePrefix: COUNTRY.phonePrefix, countryCode: COUNTRY.code });
    const r = await publishHeldFree({ db, userId: session.uid, propertyId: b.propertyId, quota, startScan: (id) => startListingScan(id) });
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  } catch (e) {
    console.error('[listing-free]', b.propertyId, e?.message || e);
    return NextResponse.json({ ok: false, reason: 'error' }, { status: 500 });
  }
}
