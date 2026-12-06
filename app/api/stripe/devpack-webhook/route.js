// Stripe webhooks for developer subscriptions (lib/devpack/billing.js handleStripeEvent).
// Endpoint secret: STRIPE_DEVPACK_WEBHOOK_SECRET (whsec_…), else STRIPE_WEBHOOK_SECRET.
// Events: invoice.paid, invoice.payment_failed, customer.subscription.updated, customer.subscription.deleted,
// payment_intent.succeeded (plan upgrades: the prorated difference). Add that last one to the endpoint
// in the Stripe dashboard (test + live).
import { NextResponse } from 'next/server';
import { stripe, handleStripeEvent } from '@/lib/devpack/billing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const secret = process.env.STRIPE_DEVPACK_WEBHOOK_SECRET || process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return NextResponse.json({ error: 'not_configured' }, { status: 503 });
  const raw = await req.text();
  let event;
  try { event = stripe.webhooks.constructEvent(raw, req.headers.get('stripe-signature') || '', secret); }
  catch { return NextResponse.json({ error: 'bad_signature' }, { status: 400 }); }
  try {
    const result = await handleStripeEvent(event);
    return NextResponse.json({ received: true, result });
  } catch (e) {
    return NextResponse.json({ error: 'handler_failed', detail: String(e?.message || e).slice(0, 200) }, { status: 500 });
  }
}
