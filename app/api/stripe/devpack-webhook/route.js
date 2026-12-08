// Stripe webhooks for developer subscriptions (lib/devpack/billing.js handleStripeEvent).
// Endpoint secret: STRIPE_DEVPACK_WEBHOOK_SECRET (whsec_…), else STRIPE_WEBHOOK_SECRET.
// Events: invoice.paid, invoice.payment_failed, customer.subscription.updated, customer.subscription.deleted,
// payment_intent.succeeded (plan upgrades: the prorated difference).
// ONE endpoint for all 5 countries (live: https://casa-libre.com.py/api/stripe/devpack-webhook): an event
// whose metadata.country is another country is passed to that site's /relay (lib/devpack/stripeRelay.js).
import { NextResponse } from 'next/server';
import { stripe, handleStripeEvent } from '@/lib/devpack/billing';
import { COUNTRY, ALL_COUNTRIES } from '@/lib/country';
import { relayTarget } from '@/lib/devpack/stripeRelay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const secret = process.env.STRIPE_DEVPACK_WEBHOOK_SECRET || process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return NextResponse.json({ error: 'not_configured' }, { status: 503 });
  const raw = await req.text();
  let event;
  try { event = stripe.webhooks.constructEvent(raw, req.headers.get('stripe-signature') || '', secret); }
  catch { return NextResponse.json({ error: 'bad_signature' }, { status: 400 }); }

  const target = relayTarget(event, COUNTRY.code, ALL_COUNTRIES);
  if (target?.unknown) return NextResponse.json({ received: true, result: { ignored: `unknown_country_${target.unknown}` } });
  if (target) {
    // another country's developer → that site fetches the event from Stripe and applies it to its own DB
    try {
      const r = await fetch(target.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: event.id }), signal: AbortSignal.timeout(9000), cache: 'no-store' });
      const body = await r.json().catch(() => null);
      if (!r.ok) return NextResponse.json({ error: 'relay_failed', country: target.country, status: r.status, body }, { status: 502 });   // Stripe retries
      return NextResponse.json({ received: true, relayed: target.country, result: body?.result ?? null });
    } catch (e) {
      return NextResponse.json({ error: 'relay_failed', country: target.country, detail: String(e?.message || e).slice(0, 200) }, { status: 502 });
    }
  }

  try {
    const result = await handleStripeEvent(event);
    return NextResponse.json({ received: true, result });
  } catch (e) {
    return NextResponse.json({ error: 'handler_failed', detail: String(e?.message || e).slice(0, 200) }, { status: 500 });
  }
}
