// Developer Packages — US$ billing with Stripe (card) and bank invoices.
//
// Card: one Stripe subscription per developer, monthly, priced at the TERM price (list − prepay %).
// FUNDADOR = a Stripe coupon of (term price − coupon price) off for `founding.months` months, so the
// invoices are exactly lib/devPricing.js's schedule (Destacado 6 m + FUNDADOR: 199.50 ×3, then
// 359.10). The commitment (max(term, plan minimum)) is enforced by us: no cancel before it ends.
// Stripe webhooks (/api/stripe/devpack-webhook) keep dev_subscriptions / dev_invoices in step:
//   invoice.paid → active (+ periods); invoice.payment_failed → past_due (7 days of reminders,
//   then extras off — the daily cron); customer.subscription.updated/deleted → canceling / canceled.
import 'server-only';
import Stripe from 'stripe';
import { select, insert, update, remove } from '../db';
import { COUNTRY } from '../country';
import { quote } from '../devPricing';
import { getConfig, revalidateDevpack } from './data.js';
import { planByCode, termByMonths, paidPatch, failedPatch, canCancel, addMonths, normZone } from './core.js';
import { foundingState, getSubscriptions, emailTo, teamEmail } from './account.js';

const enc = encodeURIComponent;
export const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
const cents = (usd) => Math.round(Number(usd) * 100);
const iso = (unix) => (unix ? new Date(unix * 1000).toISOString() : null);
const OPEN = ['incomplete', 'active', 'past_due', 'canceling'];

// Stripe product per plan (fixed ids → created once, reused).
async function ensureProduct(plan) {
  const id = `cl_devpack_${plan.code}`;
  try { return (await stripe.products.retrieve(id)).id; } catch { /* create below */ }
  try { return (await stripe.products.create({ id, name: `Casa-Libre Desarrolladores · ${plan.name}`, metadata: { cl_devpack: '1' } })).id; }
  catch (e) { if (e?.code === 'resource_already_exists') return id; throw e; }
}
// A once-defined coupon per (amount off, months): e.g. 159.60 off for 3 months.
async function ensureCoupon(code, offCents, months) {
  const id = `cl_devpack_${String(code).toLowerCase()}_${offCents}_${months}m`;
  try { return (await stripe.coupons.retrieve(id)).id; } catch { /* create */ }
  try { return (await stripe.coupons.create({ id, name: `${code} (${months} meses)`, amount_off: offCents, currency: 'usd', duration: 'repeating', duration_in_months: months, metadata: { cl_devpack: '1' } })).id; }
  catch (e) { if (e?.code === 'resource_already_exists') return id; throw e; }
}

// Validate a plan choice → { ok, quote, plan, term, coupon } or { ok:false, error }.
export async function priceChoice({ planCode, months, coupon, developerId }) {
  const cfg = await getConfig({ fresh: true });
  const plan = planByCode(cfg, planCode);
  const term = termByMonths(cfg, months);
  if (!plan || !plan.active || plan.comingSoon) return { ok: false, error: 'plan_unavailable' };
  if (!term) return { ok: false, error: 'bad_term' };
  const typed = String(coupon || '').trim().toUpperCase();
  const founding = await foundingState(cfg);
  if (typed && (!cfg.founding.active || typed !== cfg.founding.code)) return { ok: false, error: 'unknown' };
  if (typed && developerId) {
    // one FUNDADOR per developer, ever (a re-subscription doesn't get it again)
    const mine = await select('dev_subscriptions', `select=id,status,current_period_start&developer_id=eq.${enc(developerId)}&coupon_code=ilike.${enc(typed)}&limit=5`);
    if (mine.some((s) => s.current_period_start)) return { ok: false, error: 'already_used' };
  }
  const q = quote(plan, term, typed, founding);
  if (!q.valid) return { ok: false, error: q.error, quote: q };
  return { ok: true, cfg, plan, term, coupon: q.coupon ? typed : null, quote: { ...q, plan: { code: plan.code, name: plan.name, priceUsd: plan.priceUsd, minMonths: plan.minMonths }, prepay: term, coupon: q.coupon ? { code: typed, pct: founding.pct, months: founding.months } : null } };
}

// Drop an abandoned (never paid) checkout so it doesn't hold a FUNDADOR spot or the one-open-row slot.
async function dropIncomplete(devId) {
  const rows = await select('dev_subscriptions', `select=id,stripe_subscription_id,payment_method&developer_id=eq.${enc(devId)}&status=eq.incomplete&limit=5`);
  for (const r of rows) {
    if (r.stripe_subscription_id && stripe) { try { await stripe.subscriptions.cancel(r.stripe_subscription_id); } catch { /* already gone */ } }
    await remove('dev_subscriptions', `id=eq.${enc(r.id)}&status=eq.incomplete`);
  }
}

// Start a subscription. method 'card' → { clientSecret, amountDue }; 'bank' → the team is asked
// to send a bank invoice (admin → Developer accounts).
export async function startCheckout({ developer, user, planCode, months, coupon, method, zone, zoneCity }) {
  const open = (await getSubscriptions(developer.id)).find((s) => ['active', 'past_due', 'canceling'].includes(s.status));
  if (open) return { ok: false, error: 'already_subscribed', subscriptionId: open.id };
  const choice = await priceChoice({ planCode, months, coupon, developerId: developer.id });
  if (!choice.ok) return choice;
  const { plan, quote: q } = choice;
  if (plan.zones > 0 && !String(zone || '').trim()) return { ok: false, error: 'zone_required' };
  await dropIncomplete(developer.id);
  const base = {
    developer_id: developer.id, plan_code: plan.code, term_months: choice.term.months, coupon_code: choice.coupon,
    payment_method: method === 'bank' ? 'bank' : 'card', status: 'incomplete',
    zone: plan.zones > 0 ? String(zone).trim().slice(0, 80) : null, zone_city: plan.zones > 0 ? String(zoneCity || '').trim().slice(0, 80) || null : null,
    quote: q,
  };
  if (method === 'bank') {
    const [row] = await insert('dev_subscriptions', [base]);
    await emailTo(teamEmail(), `Factura bancaria pedida: ${developer.brand}`, 'Un desarrollador pidió pagar por transferencia', [
      `${developer.brand} eligió ${plan.name} · ${choice.term.months} ${choice.term.months === 1 ? 'mes' : 'meses'}${choice.coupon ? ` · ${choice.coupon}` : ''}.`,
      `Primer cobro: US$${q.today.toFixed(2)}. Creá la factura en el admin → Desarrolladores → Cuentas.`,
    ]).catch(() => null);
    return { ok: true, method: 'bank', subscription: row, today: q.today };
  }
  if (!stripe) return { ok: false, error: 'payments_unavailable' };
  let customer = user?.stripe_customer_id || null;
  if (customer) { try { const c = await stripe.customers.retrieve(customer); if (c.deleted) customer = null; } catch { customer = null; } }
  if (!customer) {
    customer = (await stripe.customers.create({ email: user?.email || developer.contact_email || undefined, name: developer.legal_name || developer.brand, metadata: { cl_user_id: developer.user_id, country: COUNTRY.code } })).id;
    await update('users', `id=eq.${enc(developer.user_id)}&stripe_customer_id=is.null`, { stripe_customer_id: customer }, { returning: 'minimal' }).catch(() => {});
  }
  const [row] = await insert('dev_subscriptions', [{ ...base, stripe_customer_id: customer }]);
  try {
    const product = await ensureProduct(plan);
    const termCents = cents(q.termPrice);
    const discounts = q.coupon ? [{ coupon: await ensureCoupon(q.coupon.code, termCents - cents(q.couponPrice), q.coupon.months) }] : [];
    const meta = { cl_devpack: '1', developer_id: developer.id, sub_id: row.id, country: COUNTRY.code, plan: plan.code, term: String(choice.term.months), coupon: choice.coupon || '' };
    const sub = await stripe.subscriptions.create({
      customer, items: [{ price_data: { currency: 'usd', product, recurring: { interval: 'month' }, unit_amount: termCents } }],
      discounts, payment_behavior: 'default_incomplete', payment_settings: { save_default_payment_method: 'on_subscription' },
      expand: ['latest_invoice.payment_intent'], metadata: meta, description: `Casa-Libre ${plan.name} · ${developer.brand}`,
    }, { idempotencyKey: `cl-devpack-sub-${row.id}` });
    const inv = sub.latest_invoice;
    await update('dev_subscriptions', `id=eq.${enc(row.id)}`, { stripe_subscription_id: sub.id, updated_at: new Date().toISOString() }, { returning: 'minimal' });
    return { ok: true, method: 'card', subscriptionRowId: row.id, stripeSubscriptionId: sub.id, clientSecret: inv?.payment_intent?.client_secret || null, amountDue: (inv?.amount_due ?? 0) / 100, today: q.today };
  } catch (e) {
    await remove('dev_subscriptions', `id=eq.${enc(row.id)}`).catch(() => {});
    return { ok: false, error: 'stripe_failed', detail: e?.message };
  }
}

// ── apply Stripe state to our rows ────────────────────────────────────────────────────────
// Webhook payloads come in the endpoint's API version: before 2025-03-31 (acacia) the invoice has
// .subscription / .subscription_details and the subscription has current_period_*; from basil on
// they moved to invoice.parent.subscription_details and subscription.items.data[0]. Read both.
export const invSubId = (inv) => (typeof inv?.subscription === 'string' ? inv.subscription : inv?.subscription?.id) || inv?.parent?.subscription_details?.subscription || null;
export const invSubMeta = (inv) => inv?.subscription_details?.metadata || inv?.parent?.subscription_details?.metadata || inv?.lines?.data?.[0]?.metadata || {};
export const subPeriod = (sub) => ({ start: sub?.current_period_start ?? sub?.items?.data?.[0]?.current_period_start ?? null, end: sub?.current_period_end ?? sub?.items?.data?.[0]?.current_period_end ?? null });
async function rowForStripeSub(stripeSubId, meta = {}) {
  if (meta.sub_id) { const [r] = await select('dev_subscriptions', `select=*&id=eq.${enc(meta.sub_id)}&limit=1`); if (r) return r; }
  if (!stripeSubId) return null;
  const [r] = await select('dev_subscriptions', `select=*&stripe_subscription_id=eq.${enc(stripeSubId)}&limit=1`);
  return r || null;
}

async function upsertInvoice(row, inv, status) {
  const rec = {
    developer_id: row.developer_id, subscription_id: row.id, number: inv.number || null, kind: 'stripe', amount_usd: (inv.amount_paid || inv.amount_due || 0) / 100,
    status, period_start: iso(inv.lines?.data?.[0]?.period?.start), period_end: iso(inv.lines?.data?.[0]?.period?.end),
    due_at: iso(inv.due_date), paid_at: status === 'paid' ? iso(inv.status_transitions?.paid_at) || new Date().toISOString() : null,
    stripe_invoice_id: inv.id, hosted_url: inv.hosted_invoice_url || null, pdf_url: inv.invoice_pdf || null,
  };
  if (status === 'failed') rec.amount_usd = (inv.amount_due || 0) / 100;
  const [hit] = await select('dev_invoices', `select=id,status&stripe_invoice_id=eq.${enc(inv.id)}&limit=1`);
  if (hit) { if (hit.status !== 'paid') await update('dev_invoices', `id=eq.${enc(hit.id)}`, rec, { returning: 'minimal' }); }
  else await insert('dev_invoices', [rec], { returning: 'minimal' });
}

// A paid period (card invoice or bank invoice) → subscription active, founding badge on the first one.
export async function applyPaid(row, { periodStart, periodEnd }, now = Date.now()) {
  const patch = paidPatch(row, { periodStart, periodEnd }, now);
  await update('dev_subscriptions', `id=eq.${enc(row.id)}`, patch, { returning: 'minimal' });
  if (!row.commitment_end && row.coupon_code) {
    const cfg = await getConfig({ fresh: true });
    if (String(row.coupon_code).toUpperCase() === cfg.founding.code) {
      const until = addMonths(new Date(Date.parse(patch.current_period_start)), cfg.founding.badgeMonths).toISOString();
      await update('developers', `id=eq.${enc(row.developer_id)}`, { founding: true, founding_until: until, updated_at: new Date().toISOString() }, { returning: 'minimal' });
    }
  }
  revalidateDevpack();
  return patch;
}

export async function onInvoicePaid(inv) {
  const row = await rowForStripeSub(invSubId(inv), invSubMeta(inv));
  if (!row) return { skipped: 'unknown_subscription' };
  const line = inv.lines?.data?.find((l) => l.type === 'subscription' || l.parent?.type === 'subscription_item_details') || inv.lines?.data?.[0];
  await upsertInvoice(row, inv, 'paid');
  const patch = await applyPaid(row, { periodStart: iso(line?.period?.start), periodEnd: iso(line?.period?.end) });
  return { ok: true, status: patch.status, amount: inv.amount_paid / 100 };
}

export async function onInvoiceFailed(inv) {
  const row = await rowForStripeSub(invSubId(inv), invSubMeta(inv));
  if (!row) return { skipped: 'unknown_subscription' };
  await upsertInvoice(row, inv, 'failed');
  if (row.status === 'incomplete') return { ok: true, status: 'incomplete' };   // a first payment that failed: nothing was on
  const patch = failedPatch(row);
  await update('dev_subscriptions', `id=eq.${enc(row.id)}`, patch, { returning: 'minimal' });
  revalidateDevpack();
  return { ok: true, status: 'past_due' };
}

export async function onSubscriptionUpdated(sub) {
  const row = await rowForStripeSub(sub.id, sub.metadata || {});
  if (!row) return { skipped: 'unknown_subscription' };
  const patch = { updated_at: new Date().toISOString() };
  const per = subPeriod(sub);
  if (per.end && row.status !== 'incomplete') { patch.current_period_start = iso(per.start); patch.current_period_end = iso(per.end); }
  patch.cancel_at_period_end = !!sub.cancel_at_period_end;
  if (sub.status === 'canceled') Object.assign(patch, { status: 'canceled', canceled_at: iso(sub.canceled_at) || patch.updated_at, extras_off_at: iso(sub.ended_at) || patch.updated_at });
  else if (sub.cancel_at_period_end && ['active', 'past_due'].includes(row.status)) Object.assign(patch, { status: 'canceling', canceled_at: iso(sub.canceled_at) || patch.updated_at });
  else if (!sub.cancel_at_period_end && row.status === 'canceling') patch.status = 'active';
  await update('dev_subscriptions', `id=eq.${enc(row.id)}`, patch, { returning: 'minimal' });
  revalidateDevpack();
  return { ok: true, status: patch.status || row.status };
}

export async function onSubscriptionDeleted(sub) {
  const row = await rowForStripeSub(sub.id, sub.metadata || {});
  if (!row) return { skipped: 'unknown_subscription' };
  if (row.status === 'incomplete') { await remove('dev_subscriptions', `id=eq.${enc(row.id)}&status=eq.incomplete`); return { ok: true, status: 'dropped' }; }
  const now = new Date().toISOString();
  await update('dev_subscriptions', `id=eq.${enc(row.id)}`, { status: 'canceled', canceled_at: row.canceled_at || iso(sub.canceled_at) || now, extras_off_at: iso(sub.ended_at) || now, cancel_at_period_end: false, updated_at: now }, { returning: 'minimal' });
  revalidateDevpack();
  return { ok: true, status: 'canceled' };
}

// Webhook entry: idempotent per event id (dev_stripe_events).
export async function handleStripeEvent(event) {
  const obj = event.data?.object || {};
  const meta = obj.object === 'subscription' ? obj.metadata?.cl_devpack : invSubMeta(obj).cl_devpack;
  const relevant = ['invoice.paid', 'invoice.payment_failed', 'customer.subscription.updated', 'customer.subscription.deleted'].includes(event.type);
  if (!relevant) return { ignored: event.type };
  if (meta !== '1') {
    // not tagged → only ours if we know the subscription id
    const sid = obj.object === 'subscription' ? obj.id : invSubId(obj);
    if (!sid || !(await rowForStripeSub(sid))) return { ignored: 'not_devpack' };
  }
  try { await insert('dev_stripe_events', [{ id: event.id, type: event.type }], { returning: 'minimal' }); }
  catch (e) { if (e?.status === 409 || e?.code === '23505') return { duplicate: true }; throw e; }
  try {
    if (event.type === 'invoice.paid') return await onInvoicePaid(obj);
    if (event.type === 'invoice.payment_failed') return await onInvoiceFailed(obj);
    if (event.type === 'customer.subscription.updated') return await onSubscriptionUpdated(obj);
    return await onSubscriptionDeleted(obj);
  } catch (e) {
    await remove('dev_stripe_events', `id=eq.${enc(event.id)}`).catch(() => {});   // let Stripe retry
    throw e;
  }
}

// After the card form: read the subscription from Stripe and apply its paid invoice now (the
// webhook does the same; whichever comes first wins, the other is a no-op).
export async function confirmCheckout(row) {
  if (!stripe || !row?.stripe_subscription_id) return { ok: false, error: 'not_card' };
  const sub = await stripe.subscriptions.retrieve(row.stripe_subscription_id, { expand: ['latest_invoice'] });
  const inv = sub.latest_invoice;
  if (inv?.status === 'paid' && row.status === 'incomplete') { await onInvoicePaid(inv); return { ok: true, status: 'active', amountPaid: inv.amount_paid / 100 }; }
  return { ok: true, status: row.status === 'incomplete' ? (inv?.status === 'paid' ? 'active' : 'incomplete') : row.status, amountPaid: (inv?.amount_paid || 0) / 100 };
}

// Cancel at the end of the paid period (after the minimum commitment only).
export async function cancelSubscription(row, now = Date.now()) {
  const c = canCancel(row, now);
  if (!c.ok) return c;
  if (row.payment_method === 'card' && row.stripe_subscription_id && stripe) {
    await stripe.subscriptions.update(row.stripe_subscription_id, { cancel_at_period_end: true });
  }
  const t = new Date(now).toISOString();
  await update('dev_subscriptions', `id=eq.${enc(row.id)}`, { status: 'canceling', cancel_at_period_end: true, canceled_at: t, updated_at: t }, { returning: 'minimal' });
  revalidateDevpack();
  return { ok: true, status: 'canceling', until: row.current_period_end };
}

export { OPEN, normZone };
