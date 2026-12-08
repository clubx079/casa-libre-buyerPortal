// Receives a developer-plan Stripe event passed on by the main endpoint (casa-libre.com.py) for THIS
// country. Only the event id is trusted from the caller: the event itself is fetched from Stripe with
// this site's key, so a forged call can at most re-apply a real event (idempotent per event id).
// Never relays further (no loops).
import { NextResponse } from 'next/server';
import { stripe, handleStripeEvent } from '@/lib/devpack/billing';
import { COUNTRY } from '@/lib/country';
import { eventCountry, isEventId } from '@/lib/devpack/stripeRelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  if (!stripe) return NextResponse.json({ error: 'not_configured' }, { status: 503 });
  const body = await req.json().catch(() => null);
  if (!isEventId(body?.id)) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  let event;
  try { event = await stripe.events.retrieve(body.id); }
  catch (e) { return NextResponse.json({ error: 'event_not_found' }, { status: e?.statusCode === 404 ? 404 : 502 }); }
  if (eventCountry(event) !== COUNTRY.code) return NextResponse.json({ received: true, result: { ignored: 'other_country' } });
  try {
    const result = await handleStripeEvent(event);
    return NextResponse.json({ received: true, result });
  } catch (e) {
    return NextResponse.json({ error: 'handler_failed', detail: String(e?.message || e).slice(0, 200) }, { status: 500 });
  }
}
