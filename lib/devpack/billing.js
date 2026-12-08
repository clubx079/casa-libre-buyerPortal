// Developer Packages — US$ billing with Stripe (card) and bank invoices.
//
// Card: one Stripe subscription per developer. Monthly = every month at the list price. A prepay term
// (6 / 12 months, Roland: "charged up front") = one charge for the whole term at the term price
// (Stripe interval month × interval_count = term months), renewing every 6 / 12 months.
// FUNDADOR on an up-front term = a one-time Stripe coupon on the first charge, so it is exactly
// lib/devPricing.js's quote.today (Destacado 6 m + FUNDADOR: 3 × 199.50 + 3 × 359.10 = 1675.80, then
// 2154.60 every 6 months). The commitment (max(term, plan minimum)) is enforced by us.
// Bank transfer: no longer offered for a NEW plan (owner 2026-12-07); bank plans made before keep working.
// Stripe webhooks (/api/stripe/devpack-webhook) keep dev_subscriptions / dev_invoices in step:
//   invoice.paid → active (+ periods; a scheduled downgrade is applied when its period starts);
//   invoice.payment_failed → past_due (7 days of reminders, then extras off — the cron);
//   customer.subscription.updated/deleted → canceling / canceled; payment_intent.succeeded → a paid
//   upgrade (the same as /api/developer/subscription/change/confirm; whichever comes first wins).
//
// Saved card (owner 2026-12-07): the account's card (users.card_pm_id on users.stripe_customer_id, the
// one /cuenta/pagos shows) pays the plan first, "Use another card" opens the card form; a card used for
// the plan becomes the account's saved card (lib/billing.js saveDefaultCard).
// Plan changes: lib/devpack/planChange.js (the maths and the rules, with the prepay / proration notes).
import 'server-only';
import Stripe from 'stripe';
import { select, insert, update, remove } from '../db';
import { COUNTRY } from '../country';
import { quote } from '../devPricing';
import { saveDefaultCard } from '../billing';
import { getConfig, revalidateDevpack, inList } from './data.js';
import { planByCode, termByMonths, paidPatch, failedPatch, canCancel, addMonths, normZone, unitAdminStatus } from './core.js';
import {
  PAID_STATES, prorateUpgrade, canDowngrade, changeKind, sellable, foundingCouponFor, hasFounding, projectsToPause, projectsToUnpause,
  zoneFull, taxIdUsedCoupon, invoiceDetail, withoutDetail, cardLabel, downgradeDue, planQuote, storedQuote, subStartedAt,
  upgradeCommitmentEnd, changeAllowedFrom, liveProjectCount,
} from './planChange.js';
import { foundingState, getSubscriptions, getProjectsOf } from './account.js';
import { notifyTeam, adminUrl } from './notify.js';
import * as mail from './devEmails.js';

const enc = encodeURIComponent;
export const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
const cents = (usd) => Math.round(Number(usd) * 100);
const iso = (unix) => (unix ? new Date(unix * 1000).toISOString() : null);
const nowIso = () => new Date().toISOString();
const OPEN = ['incomplete', 'active', 'past_due', 'canceling'];
const isUuid = (s) => /^[0-9a-f-]{36}$/i.test(String(s || ''));
const termOf = (cfg, row) => termByMonths(cfg, row?.term_months) || { months: Number(row?.term_months) || 1, pct: Number(row?.quote?.prepay?.pct) || 0 };
const DEV_LITE = 'id,user_id,brand,legal_name,tax_id,contact_email,status';

async function developerById(id) {
  const [d] = await select('developers', `select=${DEV_LITE}&id=eq.${enc(id)}&limit=1`).catch(() => []);
  return d || null;
}

// Stripe product per plan (fixed ids → created once, reused).
async function ensureProduct(plan) {
  const id = `cl_devpack_${plan.code}`;
  try { return (await stripe.products.retrieve(id)).id; } catch { /* create below */ }
  try { return (await stripe.products.create({ id, name: `Casa-Libre Desarrolladores · ${plan.name}`, metadata: { cl_devpack: '1' } })).id; }
  catch (e) { if (e?.code === 'resource_already_exists') return id; throw e; }
}
// A once-defined coupon per (amount off, months): e.g. 159.60 off for 3 months (monthly billing), or
// months 0 = once (one up-front charge): e.g. 478.80 off the first 6-month charge.
async function ensureCoupon(code, offCents, months) {
  const once = !months;
  const id = `cl_devpack_${String(code).toLowerCase()}_${offCents}_${once ? 'once' : `${months}m`}`;
  try { return (await stripe.coupons.retrieve(id)).id; } catch { /* create */ }
  try { return (await stripe.coupons.create({ id, name: once ? `${code} (primer pago)` : `${code} (${months} meses)`, amount_off: offCents, currency: 'usd', ...(once ? { duration: 'once' } : { duration: 'repeating', duration_in_months: months }), metadata: { cl_devpack: '1' } })).id; }
  catch (e) { if (e?.code === 'resource_already_exists') return id; throw e; }
}

// ── saved card ────────────────────────────────────────────────────────────────────────────
// What the plan page shows ("Visa ending 4242"): the account's saved card (lib/billing.js).
export function savedCardView(user) {
  if (!user?.card_last4 || !user?.card_pm_id || !user?.stripe_customer_id) return null;
  return { brand: user.card_brand || null, last4: user.card_last4, exp_month: user.card_exp_month || null, exp_year: user.card_exp_year || null, label: cardLabel({ brand: user.card_brand, last4: user.card_last4 }) };
}
// The saved card, only when Stripe confirms it belongs to this customer (else: use another card).
async function usableSavedCard(user, customer) {
  if (!stripe || !user?.card_pm_id || !customer) return null;
  try {
    const pm = await stripe.paymentMethods.retrieve(user.card_pm_id);
    const owner = typeof pm.customer === 'string' ? pm.customer : pm.customer?.id;
    return owner === customer ? { pm: pm.id, card: pm.card || null } : null;
  } catch { return null; }
}
// A card that paid a plan becomes the account's saved card (same Stripe customer only).
async function rememberCard(row, pmId) {
  if (!pmId || !row?.stripe_customer_id) return null;
  try {
    const dev = await developerById(row.developer_id);
    if (!dev?.user_id) return null;
    const [u] = await select('users', `select=id,stripe_customer_id,card_pm_id&id=eq.${enc(dev.user_id)}&limit=1`);
    if (!u || (u.stripe_customer_id && u.stripe_customer_id !== row.stripe_customer_id)) return null;
    if (u.card_pm_id === pmId) return null;
    return await saveDefaultCard(dev.user_id, row.stripe_customer_id, pmId);
  } catch { return null; }
}
// Card + receipt of a PaymentIntent (best effort).
async function paymentDetails(piId) {
  if (!stripe || !piId) return {};
  try {
    const pi = await stripe.paymentIntents.retrieve(piId, { expand: ['payment_method', 'latest_charge'] });
    const pm = pi.payment_method && typeof pi.payment_method === 'object' ? pi.payment_method : null;
    const ch = pi.latest_charge && typeof pi.latest_charge === 'object' ? pi.latest_charge : null;
    const card = pm?.card || ch?.payment_method_details?.card || null;
    return { card: card ? { brand: card.brand, last4: card.last4 } : null, pmId: pm?.id || (typeof pi.payment_method === 'string' ? pi.payment_method : null), receiptUrl: ch?.receipt_url || null };
  } catch { return {}; }
}

// ── checkout ──────────────────────────────────────────────────────────────────────────────
// Validate a plan choice → { ok, quote, plan, term, coupon } or { ok:false, error }.
// taxId: FUNDADOR is once per tax ID, ever (dev_coupon_redemptions survives a deleted account).
export async function priceChoice({ planCode, months, coupon, developerId, taxId = null }) {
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
  if (typed && taxId) {
    const reds = await select('dev_coupon_redemptions', `select=code,tax_id&code=ilike.${enc(typed)}&limit=5000`).catch(() => []);
    if (taxIdUsedCoupon(reds, taxId, typed)) return { ok: false, error: 'already_used' };
  }
  const q = quote(plan, term, typed, founding);
  if (!q.valid) return { ok: false, error: q.error, quote: q };
  return { ok: true, cfg, plan, term, coupon: q.coupon ? typed : null, quote: { ...q, plan: { code: plan.code, name: plan.name, priceUsd: plan.priceUsd, minMonths: plan.minMonths }, prepay: term, coupon: q.coupon ? { code: typed, pct: founding.pct, months: founding.months } : null } };
}

// Is the sponsored zone already taken by 3 other developers (SPONSORED_SLOTS)?
async function zoneIsFull(cfg, developerId, zone) {
  const subs = await select('dev_subscriptions', `select=developer_id,plan_code,status,zone,created_at&zone=not.is.null&status=in.(incomplete,active,past_due,canceling)&limit=5000`).catch(() => []);
  return zoneFull(subs, zone, { plans: cfg.plans, exceptDeveloperId: developerId });
}

// Drop an abandoned (never paid) checkout so it doesn't hold a FUNDADOR spot or the one-open-row slot.
async function dropIncomplete(devId) {
  const rows = await select('dev_subscriptions', `select=id,stripe_subscription_id,payment_method&developer_id=eq.${enc(devId)}&status=eq.incomplete&limit=5`);
  for (const r of rows) {
    if (r.stripe_subscription_id && stripe) { try { await stripe.subscriptions.cancel(r.stripe_subscription_id); } catch { /* already gone */ } }
    await remove('dev_subscriptions', `id=eq.${enc(r.id)}&status=eq.incomplete`);
  }
}

// Start a subscription. method 'bank' → the team is asked to send a bank invoice (admin → Developer
// accounts). method 'card':
//   card 'saved' (default when the account has one) → charged now with the saved card:
//     { paid: true } | { requiresAction, clientSecret } (3-D Secure: confirm in the card form) |
//     { declined, clientSecret, message } (pay the same invoice with another card)
//   card 'new' → { clientSecret, amountDue } for the card form.
export async function startCheckout({ developer, user, planCode, months, coupon, method, zone, zoneCity, card = 'saved' }) {
  const open = (await getSubscriptions(developer.id)).find((s) => ['active', 'past_due', 'canceling'].includes(s.status));
  if (open) return { ok: false, error: 'already_subscribed', subscriptionId: open.id };
  const choice = await priceChoice({ planCode, months, coupon, developerId: developer.id, taxId: developer.tax_id });
  if (!choice.ok) return choice;
  const { plan, quote: q } = choice;
  if (method === 'bank') return { ok: false, error: 'bank_unavailable' };   // owner 2026-12-07: card only
  if (plan.zones > 0 && !String(zone || '').trim()) return { ok: false, error: 'zone_required' };
  if (plan.zones > 0 && await zoneIsFull(choice.cfg, developer.id, zone)) return { ok: false, error: 'zone_full' };
  await dropIncomplete(developer.id);
  const base = {
    developer_id: developer.id, plan_code: plan.code, term_months: choice.term.months, coupon_code: choice.coupon,
    payment_method: 'card', status: 'incomplete',
    zone: plan.zones > 0 ? String(zone).trim().slice(0, 80) : null, zone_city: plan.zones > 0 ? String(zoneCity || '').trim().slice(0, 80) || null : null,
    quote: q,
  };
  if (!stripe) return { ok: false, error: 'payments_unavailable' };
  let customer = user?.stripe_customer_id || null;
  if (customer) { try { const c = await stripe.customers.retrieve(customer); if (c.deleted) customer = null; } catch { customer = null; } }
  if (!customer) {
    customer = (await stripe.customers.create({ email: user?.email || developer.contact_email || undefined, name: developer.legal_name || developer.brand, metadata: { cl_user_id: developer.user_id, country: COUNTRY.code } })).id;
    await update('users', `id=eq.${enc(developer.user_id)}&stripe_customer_id=is.null`, { stripe_customer_id: customer }, { returning: 'minimal' }).catch(() => {});
  }
  const saved = card === 'new' ? null : await usableSavedCard(user, customer);
  const [row] = await insert('dev_subscriptions', [{ ...base, stripe_customer_id: customer }]);
  let sub;
  try {
    const product = await ensureProduct(plan);
    // one charge covers billingMonths months (1, or the whole 6 / 12-month term up front)
    const N = q.billingMonths || 1;
    const periodCents = cents(q.periodPrice ?? q.termPrice * N);
    const discounts = !q.coupon ? []
      : N > 1 ? [{ coupon: await ensureCoupon(q.coupon.code, periodCents - cents(q.today), 0) }]   // once, on the first charge
        : [{ coupon: await ensureCoupon(q.coupon.code, periodCents - cents(q.couponPrice), q.coupon.months) }];
    const meta = { cl_devpack: '1', developer_id: developer.id, sub_id: row.id, country: COUNTRY.code, plan: plan.code, term: String(choice.term.months), coupon: choice.coupon || '' };
    sub = await stripe.subscriptions.create({
      customer, items: [{ price_data: { currency: 'usd', product, recurring: { interval: 'month', interval_count: N }, unit_amount: periodCents } }],
      discounts,
      // saved card: charge it now (allow_incomplete keeps the subscription when 3-D Secure or a decline
      // stops the payment, so the same invoice can be finished in the card form)
      payment_behavior: saved ? 'allow_incomplete' : 'default_incomplete',
      ...(saved ? { default_payment_method: saved.pm } : {}),
      payment_settings: { save_default_payment_method: 'on_subscription' },
      expand: ['latest_invoice.payment_intent'], metadata: meta, description: `Casa-Libre ${plan.name} · ${developer.brand}`,
    }, { idempotencyKey: `cl-devpack-sub-${row.id}` });
    await update('dev_subscriptions', `id=eq.${enc(row.id)}`, { stripe_subscription_id: sub.id, updated_at: nowIso() }, { returning: 'minimal' });
  } catch (e) {
    await remove('dev_subscriptions', `id=eq.${enc(row.id)}`).catch(() => {});
    return { ok: false, error: 'stripe_failed', detail: e?.message };
  }
  const inv = sub.latest_invoice;
  const pi = inv?.payment_intent && typeof inv.payment_intent === 'object' ? inv.payment_intent : null;
  const out = { ok: true, method: 'card', subscriptionRowId: row.id, stripeSubscriptionId: sub.id, clientSecret: pi?.client_secret || null, amountDue: (inv?.amount_due ?? 0) / 100, today: q.today };
  if (!saved) return out;
  if (inv?.status === 'paid' || pi?.status === 'succeeded') {
    await onInvoicePaid({ ...inv, payment_intent: pi?.id || inv.payment_intent }).catch(() => null);   // the webhook does it too
    return { ...out, paid: true, clientSecret: null, card: cardLabel(saved.card) };
  }
  if (pi?.status === 'requires_action') return { ...out, requiresAction: true, card: cardLabel(saved.card) };
  if (pi?.status === 'processing') return { ...out, processing: true };
  return { ...out, declined: true, message: pi?.last_payment_error?.message || null };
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

// Insert / update one dev_invoices row; on a DB without migration 039, without the detail columns.
async function writeInvoice(hitId, rec) {
  const go = (r) => (hitId ? update('dev_invoices', `id=eq.${enc(hitId)}`, r, { returning: 'minimal' }) : insert('dev_invoices', [r], { returning: 'minimal' }));
  try { await go(rec); }
  catch (e) {
    if (e?.status === 409 || e?.code === '23505') return;   // the same Stripe invoice, written by the other path
    if (!/column|PGRST204|schema cache/i.test(String(e?.message || e))) throw e;
    await go(withoutDetail(rec));
  }
}

// Mirror a Stripe invoice with its detail (reason, plan, term, coupon, discount, card, payment intent).
async function upsertInvoice(row, inv, status) {
  const piId = typeof inv.payment_intent === 'string' ? inv.payment_intent : inv.payment_intent?.id || null;
  const pay = ['paid', 'failed'].includes(status) ? await paymentDetails(piId) : {};
  const detail = invoiceDetail(inv, row, { meta: invSubMeta(inv), card: pay.card });
  if (detail.reason === 'other' && !row.commitment_end) detail.reason = 'first';
  const rec = {
    developer_id: row.developer_id, subscription_id: row.id, number: inv.number || null, kind: 'stripe', amount_usd: (inv.amount_paid || inv.amount_due || 0) / 100,
    status, period_start: iso(inv.lines?.data?.[0]?.period?.start), period_end: iso(inv.lines?.data?.[0]?.period?.end),
    due_at: iso(inv.due_date), paid_at: status === 'paid' ? iso(inv.status_transitions?.paid_at) || nowIso() : null,
    stripe_invoice_id: inv.id, hosted_url: inv.hosted_invoice_url || null, pdf_url: inv.invoice_pdf || null,
    ...detail,
  };
  if (status === 'failed') rec.amount_usd = (inv.amount_due || 0) / 100;
  const [hit] = await select('dev_invoices', `select=id,status&stripe_invoice_id=eq.${enc(inv.id)}&limit=1`);
  if (hit) { if (hit.status !== 'paid') await writeInvoice(hit.id, rec); }
  else await writeInvoice(null, rec);
  return { ...rec, pmId: pay.pmId || null };
}

// FUNDADOR redeemed: one row per subscription, with the company's tax ID (survives a deleted account).
async function recordRedemption(row, code) {
  try {
    const [hit] = await select('dev_coupon_redemptions', `select=id&subscription_id=eq.${enc(row.id)}&limit=1`);
    if (hit) return;
    const dev = await developerById(row.developer_id);
    await insert('dev_coupon_redemptions', [{ code, tax_id: dev?.tax_id || null, developer_id: row.developer_id, subscription_id: row.id }], { returning: 'minimal' });
  } catch { /* before migration 039: the subscriptions still count the spot */ }
}

// A paid period (card invoice or bank invoice) → subscription active, founding badge + redemption on
// the first one, plan-limit pauses back up to the plan's limit.
export async function applyPaid(row, { periodStart, periodEnd }, now = Date.now()) {
  const patch = paidPatch(row, { periodStart, periodEnd }, now);
  const first = !row.commitment_end;
  if (first && row.quote && typeof row.quote === 'object' && !row.quote.startedAt) patch.quote = { ...row.quote, startedAt: patch.current_period_start };
  await update('dev_subscriptions', `id=eq.${enc(row.id)}`, patch, { returning: 'minimal' });
  if (first) {
    const cfg = await getConfig({ fresh: true });
    if (row.coupon_code && String(row.coupon_code).toUpperCase() === cfg.founding.code) {
      const until = addMonths(new Date(Date.parse(patch.current_period_start)), cfg.founding.badgeMonths).toISOString();
      await update('developers', `id=eq.${enc(row.developer_id)}`, { founding: true, founding_until: until, updated_at: nowIso() }, { returning: 'minimal' });
      await recordRedemption(row, cfg.founding.code);
    }
    const plan = planByCode(cfg, row.plan_code);
    if (plan) await unpauseUpTo(row.developer_id, plan.maxProjects).catch(() => null);
  }
  revalidateDevpack();
  return patch;
}

export async function onInvoicePaid(inv) {
  const row = await rowForStripeSub(invSubId(inv), invSubMeta(inv));
  if (!row) return { skipped: 'unknown_subscription' };
  const line = inv.lines?.data?.find((l) => l.type === 'subscription' || l.parent?.type === 'subscription_item_details') || inv.lines?.data?.[0];
  const rec = await upsertInvoice(row, inv, 'paid');
  const first = !row.commitment_end;
  const patch = await applyPaid(row, { periodStart: iso(line?.period?.start), periodEnd: iso(line?.period?.end) });
  if (first && rec.pmId) await rememberCard(row, rec.pmId);
  // the renewal that opens the period a downgrade was scheduled for → the smaller plan starts now
  if (row.pending_plan_code && row.pending_change_at && Date.parse(patch.current_period_start) >= Date.parse(row.pending_change_at) - 6 * 3600000) {
    await applyDowngrade(row.id, Math.max(Date.now(), Date.parse(row.pending_change_at))).catch(() => null);
  }
  return { ok: true, status: patch.status, amount: (inv.amount_paid || 0) / 100 };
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

async function tellEnded(row) {
  if (row.status === 'incomplete') return;
  const [dev, cfg] = await Promise.all([developerById(row.developer_id), getConfig({ fresh: true })]);
  await mail.emailPlanEnded(dev, { sub: row, plan: planByCode(cfg, row.plan_code) });
}

export async function onSubscriptionUpdated(sub) {
  const row = await rowForStripeSub(sub.id, sub.metadata || {});
  if (!row) return { skipped: 'unknown_subscription' };
  const patch = { updated_at: nowIso() };
  const per = subPeriod(sub);
  if (per.end && row.status !== 'incomplete') { patch.current_period_start = iso(per.start); patch.current_period_end = iso(per.end); }
  patch.cancel_at_period_end = !!sub.cancel_at_period_end;
  if (sub.status === 'canceled') Object.assign(patch, { status: 'canceled', canceled_at: iso(sub.canceled_at) || patch.updated_at, extras_off_at: iso(sub.ended_at) || patch.updated_at });
  else if (sub.cancel_at_period_end && ['active', 'past_due'].includes(row.status)) Object.assign(patch, { status: 'canceling', canceled_at: iso(sub.canceled_at) || patch.updated_at });
  else if (!sub.cancel_at_period_end && row.status === 'canceling') patch.status = 'active';
  await update('dev_subscriptions', `id=eq.${enc(row.id)}`, patch, { returning: 'minimal' });
  if (patch.status === 'canceled' && row.status !== 'canceled') await tellEnded(row);
  revalidateDevpack();
  return { ok: true, status: patch.status || row.status };
}

export async function onSubscriptionDeleted(sub) {
  const row = await rowForStripeSub(sub.id, sub.metadata || {});
  if (!row) return { skipped: 'unknown_subscription' };
  if (row.status === 'incomplete') { await remove('dev_subscriptions', `id=eq.${enc(row.id)}&status=eq.incomplete`); return { ok: true, status: 'dropped' }; }
  const now = nowIso();
  await update('dev_subscriptions', `id=eq.${enc(row.id)}`, { status: 'canceled', canceled_at: row.canceled_at || iso(sub.canceled_at) || now, extras_off_at: iso(sub.ended_at) || now, cancel_at_period_end: false, updated_at: now }, { returning: 'minimal' });
  await tellEnded(row);
  revalidateDevpack();
  return { ok: true, status: 'canceled' };
}

// Webhook entry: idempotent per event id (dev_stripe_events).
export async function handleStripeEvent(event) {
  const obj = event.data?.object || {};
  const relevant = ['invoice.paid', 'invoice.payment_failed', 'customer.subscription.updated', 'customer.subscription.deleted', 'payment_intent.succeeded'].includes(event.type);
  if (!relevant) return { ignored: event.type };
  if (event.type === 'payment_intent.succeeded') {
    // only our plan upgrades (subscription invoices' intents arrive as invoice.paid)
    if (obj.metadata?.cl_devpack !== '1' || obj.metadata?.cl_devpack_upgrade !== '1') return { ignored: 'not_devpack_upgrade' };
  } else {
    const meta = obj.object === 'subscription' ? obj.metadata?.cl_devpack : invSubMeta(obj).cl_devpack;
    if (meta !== '1') {
      // not tagged → only ours if we know the subscription id
      const sid = obj.object === 'subscription' ? obj.id : invSubId(obj);
      if (!sid || !(await rowForStripeSub(sid))) return { ignored: 'not_devpack' };
    }
  }
  try { await insert('dev_stripe_events', [{ id: event.id, type: event.type }], { returning: 'minimal' }); }
  catch (e) { if (e?.status === 409 || e?.code === '23505') return { duplicate: true }; throw e; }
  try {
    if (event.type === 'invoice.paid') return await onInvoicePaid(obj);
    if (event.type === 'invoice.payment_failed') return await onInvoiceFailed(obj);
    if (event.type === 'customer.subscription.updated') return await onSubscriptionUpdated(obj);
    if (event.type === 'payment_intent.succeeded') return await applyUpgradeFromIntent(obj);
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

// ── projects paused over the plan limit ───────────────────────────────────────────────────
async function pauseProjects(ids, reason = 'plan_limit') {
  if (!ids.length) return;
  const t = nowIso();
  await update('projects', `id=in.${inList(ids)}&paused_at=is.null`, { paused_at: t, paused_reason: reason, updated_at: t }, { returning: 'minimal' });
  // their units leave the site too (never in ordinary listings anyway; this closes the unit pages)
  await update('properties', `project_id=in.${inList(ids)}`, { admin_status: 'inactive', updated_at: t }, { returning: 'minimal' }).catch(() => {});
}
export async function unpauseUpTo(developerId, maxProjects) {
  const projects = await getProjectsOf(developerId);
  const ids = projectsToUnpause(projects, maxProjects);
  if (!ids.length) return [];
  const t = nowIso();
  await update('projects', `id=in.${inList(ids)}`, { paused_at: null, paused_reason: null, updated_at: t }, { returning: 'minimal' });
  const dev = await developerById(developerId);
  const listed = unitAdminStatus({ projectStatus: 'approved', developerStatus: dev?.status, availability: 'available' });
  await update('properties', `project_id=in.${inList(ids)}&unit_availability=neq.sold`, { admin_status: listed, updated_at: t }, { returning: 'minimal' }).catch(() => {});
  revalidateDevpack();
  return ids;
}

// ── plan changes ──────────────────────────────────────────────────────────────────────────
async function planCtx(developer) {
  const cfg = await getConfig({ fresh: true });
  const subs = await getSubscriptions(developer.id);
  const row = subs.find((s) => PAID_STATES.includes(s.status)) || null;
  return { cfg, subs, row, plan: planByCode(cfg, row?.plan_code) };
}
const lite = (p) => p && { code: p.code, name: p.name, priceUsd: p.priceUsd, maxProjects: p.maxProjects, maxUnits: p.maxUnits, maxWhatsapp: p.maxWhatsapp, zones: p.zones, minMonths: p.minMonths, logoPin: p.logoPin, nearbyBox: p.nearbyBox };
const prorationView = (p) => p && { due: p.due, credit: p.credit, charge: p.charge, fraction: p.fraction, daysLeft: p.daysLeft, oldMonthly: p.oldMonthly, newMonthly: p.newMonthly, billingMonths: p.billingMonths, oldPeriod: p.oldPeriod, newPeriod: p.newPeriod, nextCharge: p.nextCharge, commitmentEnd: p.commitmentEnd, foundingMonthsLeft: p.foundingMonthsLeft, waived: p.waived, periodEnd: p.periodEnd };

// Point the Stripe subscription at `plan` from the next invoice on: its term price, the FUNDADOR
// months still left as a coupon for that plan, no proration (an upgrade's difference is charged by us).
async function setStripePlan(row, plan, cfg, { defaultPm = null } = {}) {
  const sub = await stripe.subscriptions.retrieve(row.stripe_subscription_id);
  const item = sub.items?.data?.[0];
  const term = termOf(cfg, row);
  const q = planQuote(plan, term, row, cfg.founding);
  const params = {
    // same billing period as before (1 month, or the 6 / 12-month term charged up front)
    items: [{ ...(item ? { id: item.id } : {}), price_data: { currency: 'usd', product: await ensureProduct(plan), recurring: { interval: 'month', interval_count: Math.max(1, Number(row.term_months) || 1) }, unit_amount: cents(q.termPrice * Math.max(1, Number(row.term_months) || 1)) } }],
    proration_behavior: 'none',
    metadata: { ...(sub.metadata || {}), plan: plan.code },
  };
  if (hasFounding(row, cfg.founding)) {
    const fc = foundingCouponFor(plan, term, row, cfg.founding);
    params.discounts = fc ? [{ coupon: await ensureCoupon(fc.code, fc.offCents, fc.months) }] : '';
  }
  if (defaultPm) params.default_payment_method = defaultPm;
  return stripe.subscriptions.update(row.stripe_subscription_id, params);
}

// Everything the Plan tab needs to offer changes (GET /api/developer/subscription).
export async function planOptions(developer, user, now = Date.now()) {
  const { cfg, row, plan } = await planCtx(developer);
  const projects = await getProjectsOf(developer.id);
  const pendingPlan = row?.pending_plan_code ? planByCode(cfg, row.pending_plan_code) : null;
  const keep = Array.isArray(row?.quote?.pendingKeep) ? row.quote.pendingKeep : [];
  let bankUpgrade = null;
  if (row?.payment_method === 'bank') {
    const [b] = await select('dev_invoices', `select=id,plan_code,amount_usd,status,created_at&subscription_id=eq.${enc(row.id)}&kind=eq.bank&reason=eq.upgrade&status=eq.open&order=created_at.desc&limit=1`).catch(() => []);
    bankUpgrade = b || null;
  }
  const options = cfg.plans.map((p) => {
    const out = { ...lite(p), comingSoon: !sellable(p), kind: row ? changeKind(plan, p) : null };
    if (!row || out.kind === 'same' || out.comingSoon) return out;
    if (out.kind === 'upgrade') {
      const q = prorateUpgrade({ sub: row, fromPlan: plan, toPlan: p, cfg, now });
      return { ...out, upgrade: q.ok ? prorationView(q) : { error: q.error } };
    }
    const d = canDowngrade(row, p, plan, now);
    return { ...out, downgrade: d.ok ? { at: d.at, pause: projectsToPause(projects, p.maxProjects, keep) } : { error: d.error, until: d.until || null } };
  });
  return {
    ok: true, card: savedCardView(user), plan: lite(plan),
    subscription: row && { id: row.id, status: row.status, payment_method: row.payment_method, term_months: row.term_months, coupon_code: row.coupon_code, zone: row.zone, zone_city: row.zone_city, current_period_start: row.current_period_start, current_period_end: row.current_period_end, commitment_end: row.commitment_end, cancel_at_period_end: row.cancel_at_period_end, previous_plan_code: row.previous_plan_code || null, plan_changed_at: row.plan_changed_at || null },
    changeAllowedFrom: row ? changeAllowedFrom(row, now) : null,
    pending: pendingPlan && ['active', 'past_due'].includes(row.status) ? { plan: lite(pendingPlan), at: row.pending_change_at, keep, pause: projectsToPause(projects, pendingPlan.maxProjects, keep) } : null,
    bankUpgrade, options,
    projects: projects.filter((p) => p.status !== 'rejected' && p.paused_reason !== 'deleted').map((p) => ({ id: p.id, name: p.name, status: p.status, paused: !!p.paused_at, pausedReason: p.paused_reason || null, reviewedAt: p.reviewed_at || p.published_at || null })),
    liveProjects: liveProjectCount(projects),
  };
}

// Upgrade now (Roland): the prorated difference is charged today; only once it is paid the plan
// changes (Stripe price + our row). Bank subscribers get an open bank invoice the admin applies when paid.
//   card 'saved' → { paid } | { requiresAction, clientSecret, paymentIntentId } | { ok:false, error:'card_declined' }
//   card 'new'   → { clientSecret, paymentIntentId } for the card form, then POST …/change/confirm
export async function requestUpgrade({ developer, user, toPlanCode, zone, zoneCity, card = 'saved' }) {
  const { cfg, row, plan } = await planCtx(developer);
  if (!row) return { ok: false, error: 'no_subscription' };
  const to = planByCode(cfg, toPlanCode);
  const p = prorateUpgrade({ sub: row, fromPlan: plan, toPlan: to, cfg });
  if (!p.ok) return p;
  const needZone = to.zones > 0;
  const z = needZone ? String(zone || row.zone || '').trim().slice(0, 80) : '';
  const zc = needZone ? String(zoneCity || row.zone_city || '').trim().slice(0, 80) : '';
  if (needZone && !z) return { ok: false, error: 'zone_required' };
  if (needZone && await zoneIsFull(cfg, developer.id, z)) return { ok: false, error: 'zone_full' };

  if (row.payment_method === 'bank') {
    const open = await select('dev_invoices', `select=id&subscription_id=eq.${enc(row.id)}&kind=eq.bank&reason=eq.upgrade&status=eq.open&limit=1`).catch(() => []);
    if (open.length) return { ok: false, error: 'upgrade_pending' };
    const rec = {
      developer_id: developer.id, subscription_id: row.id, kind: 'bank', status: 'open', amount_usd: p.due,
      reason: 'upgrade', plan_code: to.code, term_months: row.term_months, coupon_code: hasFounding(row, cfg.founding) ? row.coupon_code : null,
      period_start: nowIso(), period_end: row.current_period_end || null, created_by: 'developer',
      note: `Upgrade ${plan.name} -> ${to.name}: prorated difference for the ${p.daysLeft} days left of the current period (US$${p.charge} new - US$${p.credit} already paid). From the next period: US$${p.nextCharge}${(p.billingMonths || 1) > 1 ? ` every ${p.billingMonths} months` : '/month'}.${z ? ` Sponsored zone: ${z}${zc ? `, ${zc}` : ''}.` : ''}${p.commitmentEnd ? ` Minimum term until ${p.commitmentEnd.slice(0, 10)}.` : ''}`,
    };
    let inv;
    try { [inv] = await insert('dev_invoices', [rec]); } catch (e) { return { ok: false, error: 'db_failed', detail: String(e?.message || e).slice(0, 200) }; }
    if (needZone) await update('dev_subscriptions', `id=eq.${enc(row.id)}`, { zone: z, zone_city: zc || null, updated_at: nowIso() }, { returning: 'minimal' }).catch(() => {});
    await notifyTeam('plan_change', {
      subject: `Upgrade by bank transfer: ${developer.brand} to ${to.name}`,
      title: 'A developer asked to upgrade (bank transfer)',
      lines: [
        `${developer.brand} (tax ID ${developer.tax_id || '-'}) wants to move from ${plan.name} to ${to.name}.`,
        `An open bank invoice of US$${p.due.toFixed(2)} was created (the prorated difference for the ${p.daysLeft} days left of this period). Send it; when you mark it paid the plan changes to ${to.name}.`,
        `From the next period the charge is US$${p.nextCharge}${(p.billingMonths || 1) > 1 ? ` every ${p.billingMonths} months` : ' a month'}.${p.commitmentEnd ? ` New minimum term until ${p.commitmentEnd.slice(0, 10)}.` : ''}`,
        ...(z ? [`Sponsored zone: ${z}${zc ? `, ${zc}` : ''}.`] : []),
      ],
      cta: { label: 'Open the admin', url: adminUrl('/developers') },
    }).catch(() => null);
    await mail.emailUpgradeRequestedBank(developer, { sub: row, to, due: p.due });
    return { ok: true, method: 'bank', invoiceId: inv?.id || null, proration: prorationView(p) };
  }

  if (p.due <= 0) { const r = await applyUpgrade(row.id, { to: to.code, zone: z, zoneCity: zc, amount: 0 }); return { ...r, paid: true, proration: prorationView(p) }; }
  if (!stripe) return { ok: false, error: 'payments_unavailable' };
  const customer = row.stripe_customer_id;
  const meta = {
    cl_devpack: '1', cl_devpack_upgrade: '1', developer_id: developer.id, sub_id: row.id, country: COUNTRY.code,
    from_plan: plan.code, to_plan: to.code, zone: z, zone_city: zc, due: String(p.due), credit: String(p.credit), charge: String(p.charge),
  };
  const base = { amount: cents(p.due), currency: 'usd', ...(customer ? { customer } : {}), payment_method_types: ['card'], metadata: meta, description: `Casa-Libre: cambio de plan a ${to.name} (${developer.brand})` };
  const saved = card === 'new' ? null : await usableSavedCard(user, customer);
  if (saved) {
    let pi;
    try { pi = await stripe.paymentIntents.create({ ...base, payment_method: saved.pm, confirm: true }); }
    catch (e) {
      // a decline throws: nothing changed
      return { ok: false, error: e?.type === 'StripeCardError' ? 'card_declined' : 'stripe_failed', message: String(e?.message || '').slice(0, 200) };
    }
    if (pi.status === 'succeeded') { const r = await applyUpgradeFromIntent(pi); return { ...r, paid: true, proration: prorationView(p) }; }
    if (pi.status === 'requires_action') return { ok: true, method: 'card', requiresAction: true, clientSecret: pi.client_secret, paymentIntentId: pi.id, amountDue: p.due, card: cardLabel(saved.card), proration: prorationView(p) };
    if (pi.status === 'processing') return { ok: true, method: 'card', processing: true, paymentIntentId: pi.id };
    return { ok: false, error: 'card_declined', message: pi.last_payment_error?.message || null };
  }
  try {
    const pi = await stripe.paymentIntents.create({ ...base, setup_future_usage: 'off_session' });
    return { ok: true, method: 'card', clientSecret: pi.client_secret, paymentIntentId: pi.id, amountDue: p.due, proration: prorationView(p) };
  } catch (e) { return { ok: false, error: 'stripe_failed', message: String(e?.message || '').slice(0, 200) }; }
}

// After the card form / 3-D Secure: the upgrade's PaymentIntent is paid → apply it.
export async function confirmUpgrade(developer, paymentIntentId) {
  if (!stripe || !/^pi_[A-Za-z0-9]+$/.test(String(paymentIntentId || ''))) return { ok: false, error: 'not_found' };
  let pi;
  try { pi = await stripe.paymentIntents.retrieve(paymentIntentId); } catch { return { ok: false, error: 'not_found' }; }
  if (pi.metadata?.cl_devpack_upgrade !== '1' || pi.metadata?.developer_id !== developer.id) return { ok: false, error: 'not_found' };
  if (pi.status === 'processing') return { ok: true, processing: true };
  if (pi.status !== 'succeeded') return { ok: false, error: 'not_paid', status: pi.status };
  return applyUpgradeFromIntent(pi);
}

// Idempotent: one application per PaymentIntent (the confirm call and the webhook may both arrive).
export async function applyUpgradeFromIntent(pi) {
  const m = pi.metadata || {};
  if (m.cl_devpack_upgrade !== '1' || !isUuid(m.sub_id)) return { skipped: 'not_upgrade' };
  const lock = `upgrade_${pi.id}`;
  try { await insert('dev_stripe_events', [{ id: lock, type: 'devpack.upgrade' }], { returning: 'minimal' }); }
  catch (e) { if (e?.status === 409 || e?.code === '23505') return { ok: true, status: 'applied', duplicate: true }; throw e; }
  try {
    return await applyUpgrade(m.sub_id, { to: m.to_plan, zone: m.zone, zoneCity: m.zone_city, amount: (pi.amount_received || pi.amount || 0) / 100, piId: pi.id });
  } catch (e) {
    await remove('dev_stripe_events', `id=eq.${enc(lock)}`).catch(() => {});
    throw e;
  }
}

// The upgrade itself (paid, or nothing to pay). Bank upgrades are applied by the admin.
export async function applyUpgrade(rowId, { to, zone = '', zoneCity = '', amount = 0, piId = null }) {
  const cfg = await getConfig({ fresh: true });
  const [row] = await select('dev_subscriptions', `select=*&id=eq.${enc(rowId)}&limit=1`);
  if (!row) return { ok: false, error: 'no_subscription' };
  const fromPlan = planByCode(cfg, row.plan_code);
  const toPlan = planByCode(cfg, to);
  if (!toPlan) return { ok: false, error: 'plan_unavailable' };
  if (row.plan_code === toPlan.code) return { ok: true, status: 'applied', plan: toPlan.code };
  const now = Date.now();
  const t = new Date(now).toISOString();
  const term = termOf(cfg, row);
  const p = prorateUpgrade({ sub: row, fromPlan, toPlan, cfg, now });
  const patch = {
    plan_code: toPlan.code, previous_plan_code: row.plan_code, plan_changed_at: t, pending_plan_code: null, pending_change_at: null,
    commitment_end: p.ok ? p.commitmentEnd : upgradeCommitmentEnd(row, toPlan, now),
    quote: p.ok ? p.quote : storedQuote(planQuote(toPlan, term, row, cfg.founding), toPlan, term, { startedAt: subStartedAt(row) }),
    updated_at: t,
    ...(toPlan.zones > 0 ? { zone: zone || row.zone || null, zone_city: zoneCity || row.zone_city || null } : {}),
  };
  const pay = piId ? await paymentDetails(piId) : {};
  let stripeError = null;
  if (row.payment_method === 'card' && row.stripe_subscription_id && stripe) {
    try { await setStripePlan(row, toPlan, cfg, { defaultPm: pay.pmId || null }); }
    catch (e) { stripeError = String(e?.message || e).slice(0, 300); }
  }
  await update('dev_subscriptions', `id=eq.${enc(row.id)}`, patch, { returning: 'minimal' });
  if (piId) {
    await writeInvoice(null, {
      developer_id: row.developer_id, subscription_id: row.id, number: null, kind: 'stripe', status: 'paid', amount_usd: amount,
      period_start: t, period_end: row.current_period_end || null, paid_at: t, hosted_url: pay.receiptUrl || null, pdf_url: null,
      note: `Upgrade ${fromPlan?.name || row.plan_code} -> ${toPlan.name} (prorated)`,
      reason: 'upgrade', plan_code: toPlan.code, term_months: row.term_months, coupon_code: hasFounding(row, cfg.founding) ? row.coupon_code : null,
      discount_usd: null, card: cardLabel(pay.card), stripe_payment_intent_id: piId,
    });
    if (pay.pmId) await rememberCard(row, pay.pmId);
  }
  await unpauseUpTo(row.developer_id, toPlan.maxProjects).catch(() => null);
  const dev = await developerById(row.developer_id);
  if (stripeError) {
    await notifyTeam('plan_change', {
      subject: `Check Stripe: upgrade of ${dev?.brand || row.developer_id}`, title: 'An upgrade was paid but the Stripe price did not change',
      lines: [`${dev?.brand || ''} paid US$${amount} to move to ${toPlan.name}; the plan is on in Casa-Libre, but Stripe answered: ${stripeError}`, `Set the Stripe subscription ${row.stripe_subscription_id} to the ${toPlan.name} price by hand, or the next renewal is charged at the old price.`],
      cta: { label: 'Open the admin', url: adminUrl('/developers') },
    }).catch(() => null);
  }
  await mail.emailUpgradeDone(dev, { sub: { ...row, plan_changed_at: t }, from: fromPlan, to: toPlan, due: amount, commitmentEnd: patch.commitment_end, nextCharge: p.ok ? p.nextCharge : null });
  revalidateDevpack();
  return { ok: true, status: 'applied', plan: toPlan.code, commitmentEnd: patch.commitment_end };
}

const cleanIds = (ids) => [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(isUuid))].slice(0, 50);

// Downgrade at the end of the period (only after the minimum term). The Stripe price changes now with
// no proration, so the renewal invoice is already the smaller plan's; the plan's features stay until then.
export async function scheduleDowngrade({ developer, toPlanCode, keep = [] }) {
  const { cfg, row, plan } = await planCtx(developer);
  if (!row) return { ok: false, error: 'no_subscription' };
  const to = planByCode(cfg, toPlanCode);
  if (!to) return { ok: false, error: 'plan_unavailable' };
  const c = canDowngrade(row, to, plan);
  if (!c.ok) return c;
  if (!row.current_period_end) return { ok: false, error: 'no_period' };
  if (row.payment_method === 'card' && row.stripe_subscription_id && stripe) {
    try { await setStripePlan(row, to, cfg); } catch (e) { return { ok: false, error: 'stripe_failed', message: String(e?.message || '').slice(0, 200) }; }
  }
  const keepIds = cleanIds(keep);
  await update('dev_subscriptions', `id=eq.${enc(row.id)}`, { pending_plan_code: to.code, pending_change_at: row.current_period_end, quote: { ...(row.quote || {}), pendingKeep: keepIds }, updated_at: nowIso() }, { returning: 'minimal' });
  const projects = await getProjectsOf(developer.id);
  const pause = projectsToPause(projects, to.maxProjects, keepIds);
  await mail.emailDowngradeScheduled(developer, { sub: row, to, at: row.current_period_end, pauseNames: projects.filter((p) => pause.includes(p.id)).map((p) => p.name) });
  return { ok: true, at: row.current_period_end, plan: to.code, pause };
}

// Undo a scheduled downgrade (before its date).
export async function undoDowngrade(developer) {
  const { cfg, row, plan } = await planCtx(developer);
  if (!row?.pending_plan_code) return { ok: false, error: 'no_pending_change' };
  if (row.payment_method === 'card' && row.stripe_subscription_id && stripe && plan) {
    try { await setStripePlan(row, plan, cfg); } catch (e) { return { ok: false, error: 'stripe_failed', message: String(e?.message || '').slice(0, 200) }; }
  }
  const { pendingKeep, ...q } = row.quote || {};
  await update('dev_subscriptions', `id=eq.${enc(row.id)}`, { pending_plan_code: null, pending_change_at: null, quote: q, updated_at: nowIso() }, { returning: 'minimal' });
  return { ok: true };
}

// Which projects stay live after a scheduled downgrade (the developer's choice).
export async function setKeepProjects(developer, keep) {
  const { cfg, row } = await planCtx(developer);
  if (!row?.pending_plan_code) return { ok: false, error: 'no_pending_change' };
  const to = planByCode(cfg, row.pending_plan_code);
  const projects = await getProjectsOf(developer.id);
  const keepIds = cleanIds(keep).filter((id) => projects.some((p) => p.id === id));
  if (to && keepIds.length > to.maxProjects) return { ok: false, error: 'too_many', limit: to.maxProjects };
  await update('dev_subscriptions', `id=eq.${enc(row.id)}`, { quote: { ...(row.quote || {}), pendingKeep: keepIds }, updated_at: nowIso() }, { returning: 'minimal' });
  return { ok: true, keep: keepIds, pause: projectsToPause(projects, to?.maxProjects ?? 0, keepIds) };
}

// The date of a scheduled downgrade has come (renewal webhook or the cron): the smaller plan starts,
// projects over its limit are paused (the developer's choice first, else the most recently approved
// stay live), the developer is told which.
export async function applyDowngrade(rowId, now = Date.now()) {
  const cfg = await getConfig({ fresh: true });
  const [row] = await select('dev_subscriptions', `select=*&id=eq.${enc(rowId)}&limit=1`);
  if (!row?.pending_plan_code) return { skipped: 'no_pending_change' };
  if (!PAID_STATES.includes(row.status) || row.cancel_at_period_end) return { skipped: 'not_active' };
  if (!downgradeDue(row, now)) return { skipped: 'not_due' };
  const to = planByCode(cfg, row.pending_plan_code);
  if (!to) {
    await update('dev_subscriptions', `id=eq.${enc(row.id)}`, { pending_plan_code: null, pending_change_at: null, updated_at: nowIso() }, { returning: 'minimal' });
    return { skipped: 'unknown_plan' };
  }
  const term = termOf(cfg, row);
  const keep = Array.isArray(row.quote?.pendingKeep) ? row.quote.pendingKeep : [];
  const t = new Date(now).toISOString();
  const done = await update('dev_subscriptions', `id=eq.${enc(row.id)}&pending_plan_code=eq.${enc(to.code)}`, {
    plan_code: to.code, previous_plan_code: row.plan_code, plan_changed_at: t, pending_plan_code: null, pending_change_at: null,
    quote: storedQuote(planQuote(to, term, row, cfg.founding), to, term, { startedAt: subStartedAt(row) }), updated_at: t,
  });
  if (!done?.length) return { skipped: 'already_applied' };
  const projects = await getProjectsOf(row.developer_id);
  const pauseIds = projectsToPause(projects, to.maxProjects, keep);
  await pauseProjects(pauseIds);
  const dev = await developerById(row.developer_id);
  await mail.emailDowngradeApplied(dev, { sub: row, to, pausedNames: projects.filter((p) => pauseIds.includes(p.id)).map((p) => p.name) });
  revalidateDevpack();
  return { ok: true, plan: to.code, paused: pauseIds };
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
  // a scheduled downgrade has no point any more
  if (row.pending_plan_code) await update('dev_subscriptions', `id=eq.${enc(row.id)}`, { pending_plan_code: null, pending_change_at: null }, { returning: 'minimal' }).catch(() => {});
  const dev = await developerById(row.developer_id);
  await mail.emailCancelScheduled(dev, { sub: row, until: row.current_period_end });
  revalidateDevpack();
  return { ok: true, status: 'canceling', until: row.current_period_end };
}

// Admin (account deleted / suspended): cancel every open subscription of a developer NOW, no proration
// refund. Card: the Stripe subscription is cancelled; bank: only our row. → { ok, canceled, subscriptionId }
export async function adminCancelSubscription(developerId) {
  if (!isUuid(developerId)) return { ok: false, error: 'bad_developer' };
  const rows = await select('dev_subscriptions', `select=*&developer_id=eq.${enc(developerId)}&status=in.(${OPEN.join(',')})&order=created_at.desc&limit=10`);
  if (!rows.length) return { ok: true, canceled: false, subscriptionId: null };
  const t = nowIso();
  for (const r of rows) {
    if (r.payment_method === 'card' && r.stripe_subscription_id) {
      if (!stripe) return { ok: false, error: 'payments_unavailable' };
      try { await stripe.subscriptions.cancel(r.stripe_subscription_id, { prorate: false, invoice_now: false }); }
      catch (e) {
        const gone = e?.code === 'resource_missing' || /cancel/i.test(String(e?.message || ''));
        if (!gone) return { ok: false, error: 'stripe_failed', message: String(e?.message || '').slice(0, 200), subscriptionId: r.id };
      }
    }
    await update('dev_subscriptions', `id=eq.${enc(r.id)}`, { status: 'canceled', canceled_at: t, extras_off_at: t, cancel_at_period_end: false, updated_at: t }, { returning: 'minimal' });
  }
  revalidateDevpack();
  const main = rows.find((r) => r.status !== 'incomplete') || rows[0];
  return { ok: true, canceled: true, subscriptionId: main.id, stripeSubscriptionId: main.stripe_subscription_id || null };
}

export { OPEN, normZone };
