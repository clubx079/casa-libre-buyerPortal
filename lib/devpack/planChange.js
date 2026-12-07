// Developer Packages v2 — pure plan-change rules (no I/O): upgrade proration, downgrade / cancel
// dates, which projects pause over a smaller plan's limit, the sponsored-zone cap, FUNDADOR by tax ID,
// and the invoice detail that the Payments page and the admin Earnings page show. Tests:
// tests/devpackPlanChange.test.mjs.
//
// How prepay + proration work (Roland's directive; owner 2026-12-07):
//  • Monthly: charged every month. A prepay term (6 / 12 months, −10% / −15%) is CHARGED UP FRONT:
//    one Stripe price = term months × term price, interval_count = term months (lib/devpack/billing.js
//    startCheckout). The paid period = the whole term.
//  • Upgrade = now. Due today = (new plan's charge for the current paid period − the charge already
//    paid for it) × the share of that period still to run. Each period's charge comes from each plan's
//    schedule for the subscription's term and coupon (lib/devPricing.js quote, summed over the period's
//    months: lib/devpack/core.js periodAmount), so the term discount carries to the new plan and a
//    FUNDADOR month is compared with a FUNDADOR month. Under US$0.50 (Stripe's minimum charge)
//    nothing is charged. We charge it ourselves (one PaymentIntent) and only after it is paid switch
//    the Stripe price with proration_behavior 'none': if the payment fails, nothing changes.
//  • From the next renewal the new plan's price is charged; FUNDADOR months still left after the
//    current period carry over (monthly billing only: an up-front term used them in its first charge).
//  • An upgrade to a plan with a minimum (Destacado: 3 months) starts a new minimum term counted from the
//    current period's start (this month = month 1): commitment_end = the later of the old one and that.
//  • Downgrade = at the end of the current period, and only once the minimum term is over (same rule as
//    cancel). It can be undone until then.
import { addMonths, termByMonths, amountForMonth, periodAmount, normZone, SPONSORED_SLOTS, FOUNDING_HOLD_MINUTES } from './core.js';
import { quote as priceQuote } from '../devPricing.js';

const ms = (v) => (v == null ? null : v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Date.parse(v));
export const round2 = (n) => Math.round(Number(n) * 100) / 100;
export const MIN_CHARGE_USD = 0.5;                     // Stripe's smallest USD charge
export const PAID_STATES = ['active', 'past_due', 'canceling'];
const DAY = 86400000;

// ── plans ─────────────────────────────────────────────────────────────────────────────────
// 'upgrade' | 'downgrade' | 'same' | null — by monthly list price, then project limit.
export function changeKind(fromPlan, toPlan) {
  if (!fromPlan || !toPlan) return null;
  if (fromPlan.code === toPlan.code) return 'same';
  const d = (toPlan.priceUsd - fromPlan.priceUsd) || (toPlan.maxProjects - fromPlan.maxProjects);
  return d > 0 ? 'upgrade' : 'downgrade';
}
// A plan a developer can move to right now (Lanzamiento: coming soon, not sellable).
export const sellable = (plan) => !!(plan && plan.active && !plan.comingSoon);

// ── subscription months ───────────────────────────────────────────────────────────────────
// When the subscription's first paid period started (month 1).
export function subStartedAt(sub) {
  if (sub?.quote?.startedAt) return ms(sub.quote.startedAt);
  const commit = Number(sub?.quote?.commitMonths) || 0;
  if (sub?.commitment_end && commit && !sub?.plan_changed_at) return addMonths(new Date(ms(sub.commitment_end)), -commit).getTime();
  return ms(sub?.current_period_start) || ms(sub?.created_at) || null;
}
// Whole calendar months from a to b (a renewal a few hours early still counts).
export function monthsBetween(a, b) {
  const x = ms(a); const y = ms(b);
  if (x == null || y == null || y <= x) return 0;
  let n = 0;
  while (n < 600 && addMonths(new Date(x), n + 1).getTime() <= y + DAY / 2) n++;
  return n;
}
// Which month of the subscription the current period is (1-based).
export function monthNumber(sub, now = Date.now()) {
  const start = subStartedAt(sub);
  if (start == null) return 1;
  return monthsBetween(start, ms(sub.current_period_start) || ms(now)) + 1;
}
export const hasFounding = (sub, founding) => !!(founding && sub?.coupon_code && String(sub.coupon_code).toUpperCase() === String(founding.code).toUpperCase());
// Months one charge covers (1 = monthly; 6 / 12 = the term, charged up front).
export const billingMonths = (sub) => Math.max(1, Number(sub?.term_months) || 1);
// FUNDADOR months still to come after the current paid period.
export function foundingMonthsLeft(sub, founding, now = Date.now()) {
  if (!hasFounding(sub, founding)) return 0;
  return Math.max(0, (Number(founding.months) || 0) - (monthNumber(sub, now) + billingMonths(sub) - 1));
}

// The month-by-month schedule of `plan` on this subscription's term + coupon (the spot is already
// held, so the per-country count is not checked again).
export function planQuote(plan, term, sub, founding) {
  const p = { ...plan, comingSoon: false };
  const f = hasFounding(sub, founding) ? { ...founding, used: 0 } : null;
  let q = priceQuote(p, term, f ? f.code : '', f);
  if (!q.valid) q = priceQuote(p, term, '', null);
  return q;
}
// The shape dev_subscriptions.quote keeps (same as lib/devpack/billing.js priceChoice).
export function storedQuote(q, plan, term, { startedAt = null } = {}) {
  const { plan: _p, prepay: _t, coupon, ...rest } = q;
  return {
    ...rest, plan: { code: plan.code, name: plan.name, priceUsd: plan.priceUsd, minMonths: plan.minMonths }, prepay: term,
    coupon: coupon ? { code: coupon.code, pct: coupon.pct, months: coupon.months } : null,
    ...(startedAt ? { startedAt: new Date(ms(startedAt)).toISOString() } : {}),
  };
}
const termOf = (cfg, sub) => termByMonths(cfg, sub?.term_months) || { months: Number(sub?.term_months) || 1, pct: Number(sub?.quote?.prepay?.pct) || 0 };

// ── upgrade ───────────────────────────────────────────────────────────────────────────────
export function upgradeCommitmentEnd(sub, toPlan, now = Date.now()) {
  const cur = ms(sub?.commitment_end) || 0;
  const base = ms(sub?.current_period_start) || ms(now);
  const fresh = (Number(toPlan?.minMonths) || 1) > 1 ? addMonths(new Date(base), Number(toPlan.minMonths)).getTime() : 0;
  const end = Math.max(cur, fresh);
  return end ? new Date(end).toISOString() : null;
}

// → { ok, due, credit, charge, fraction, daysLeft, oldMonthly, newMonthly, monthNumber, foundingMonthsLeft,
//     newTermPrice, newCouponPrice, nextCharge, commitmentEnd, quote } or { ok:false, error }
export function prorateUpgrade({ sub, fromPlan, toPlan, cfg, now = Date.now() }) {
  if (!sub || !PAID_STATES.includes(sub.status)) return { ok: false, error: 'not_active' };
  if (sub.status === 'canceling' || sub.cancel_at_period_end) return { ok: false, error: 'canceling' };
  if (sub.status === 'past_due') return { ok: false, error: 'past_due' };
  if (!sellable(toPlan)) return { ok: false, error: 'plan_unavailable' };
  if (changeKind(fromPlan, toPlan) !== 'upgrade') return { ok: false, error: 'not_upgrade' };
  const t = ms(now);
  const term = termOf(cfg, sub);
  const n = monthNumber(sub, t);
  const oldQ = sub.quote?.schedule?.length ? sub.quote : planQuote(fromPlan, term, sub, cfg?.founding);
  const newQ = planQuote(toPlan, term, sub, cfg?.founding);
  const N = billingMonths(sub);
  const oldMonthly = amountForMonth(oldQ, n) ?? 0;
  const newMonthly = amountForMonth(newQ, n) ?? 0;
  // what the current paid period costs on each plan (monthly: this month; up front: the whole term)
  const oldPeriod = periodAmount(oldQ, n, N) ?? 0;
  const newPeriod = periodAmount(newQ, n, N) ?? 0;
  const start = ms(sub.current_period_start); const end = ms(sub.current_period_end);
  const fraction = start != null && end != null && end > start ? Math.min(1, Math.max(0, (end - t) / (end - start))) : 1;
  const credit = round2(oldPeriod * fraction);
  const charge = round2(newPeriod * fraction);
  const raw = Math.max(0, round2(charge - credit));
  const due = raw < MIN_CHARGE_USD ? 0 : raw;
  const startedAt = subStartedAt(sub);
  return {
    ok: true, kind: 'upgrade', from: fromPlan.code, to: toPlan.code,
    monthNumber: n, fraction: Math.round(fraction * 10000) / 10000, daysLeft: end != null ? Math.max(0, Math.ceil((end - t) / DAY)) : null,
    oldMonthly, newMonthly, billingMonths: N, oldPeriod, newPeriod, credit, charge, due, waived: raw > 0 && due === 0,
    foundingMonthsLeft: foundingMonthsLeft(sub, cfg?.founding, t),
    newTermPrice: newQ.termPrice, newCouponPrice: newQ.couponPrice ?? null, nextCharge: periodAmount(newQ, n + N, N),
    commitmentEnd: upgradeCommitmentEnd(sub, toPlan, t), periodEnd: sub.current_period_end || null,
    quote: storedQuote(newQ, toPlan, term, { startedAt }),
  };
}

// The Stripe coupon a FUNDADOR subscription needs on `plan` for the months still left:
// amount off = term price − coupon price (same rule as the checkout). null when none is left.
export function foundingCouponFor(plan, term, sub, founding, now = Date.now()) {
  const left = foundingMonthsLeft(sub, founding, now);
  if (!left) return null;
  const q = planQuote(plan, term, sub, founding);
  if (q.couponPrice == null || !(q.couponPrice < q.termPrice)) return null;
  return { code: founding.code, offCents: Math.round(q.termPrice * 100) - Math.round(q.couponPrice * 100), months: left };
}

// ── downgrade / cancel ────────────────────────────────────────────────────────────────────
// Minimum term: no downgrade and no cancel before commitment_end (the date is shown to the developer).
export function canDowngrade(sub, toPlan, fromPlan, now = Date.now()) {
  if (!sub || !['active', 'past_due'].includes(sub.status)) return { ok: false, error: 'not_active' };
  if (sub.cancel_at_period_end) return { ok: false, error: 'canceling' };
  if (toPlan && fromPlan && changeKind(fromPlan, toPlan) !== 'downgrade') return { ok: false, error: 'not_downgrade' };
  if (toPlan && !sellable(toPlan)) return { ok: false, error: 'plan_unavailable' };
  const end = ms(sub.commitment_end);
  if (end && ms(now) < end) return { ok: false, error: 'min_term', until: new Date(end).toISOString() };
  return { ok: true, at: sub.current_period_end || null };
}
// The date cancel / downgrade become possible (null = already possible).
export function changeAllowedFrom(sub, now = Date.now()) {
  const end = ms(sub?.commitment_end);
  return end && ms(now) < end ? new Date(end).toISOString() : null;
}
// A scheduled downgrade whose date has come.
export const downgradeDue = (sub, now = Date.now()) => !!(sub?.pending_plan_code && sub.pending_change_at && ms(sub.pending_change_at) <= ms(now));

// ── projects over the limit ───────────────────────────────────────────────────────────────
const approvedAt = (p) => ms(p.reviewed_at) || ms(p.published_at) || ms(p.created_at) || 0;
const isLive = (p) => p.status === 'approved' && !p.paused_at;
// Over a smaller plan's limit: the developer's choice (keepIds) stays live first, then the most
// recently approved; the other approved projects are paused. Drafts / in-review are not touched
// (they count toward the limit when creating projects anyway).
export function projectsToPause(projects, maxProjects, keepIds = []) {
  const live = (projects || []).filter(isLive);
  const max = Math.max(0, Number(maxProjects) || 0);
  if (live.length <= max) return [];
  const keep = [];
  for (const id of keepIds || []) if (keep.length < max && live.some((p) => p.id === id) && !keep.includes(id)) keep.push(id);
  for (const p of [...live].sort((a, b) => approvedAt(b) - approvedAt(a))) { if (keep.length >= max) break; if (!keep.includes(p.id)) keep.push(p.id); }
  return live.filter((p) => !keep.includes(p.id)).map((p) => p.id);
}
// After an upgrade (or a paid bank upgrade): plan-limit pauses come back, most recently approved
// first, up to the new limit.
export function projectsToUnpause(projects, maxProjects) {
  const list = projects || [];
  const slots = Math.max(0, (Number(maxProjects) || 0) - list.filter(isLive).length);
  return list.filter((p) => p.status === 'approved' && p.paused_at && (p.paused_reason || 'plan_limit') === 'plan_limit')
    .sort((a, b) => approvedAt(b) - approvedAt(a)).slice(0, slots).map((p) => p.id);
}
export const liveProjectCount = (projects) => (projects || []).filter(isLive).length;

// ── sponsored zone cap ────────────────────────────────────────────────────────────────────
// Open paid subscriptions (another developer's) on a plan with zones whose zone is `zone`.
export function zoneTakenCount(subs, zone, { plans = [], exceptDeveloperId = null, now = Date.now() } = {}) {
  const z = normZone(zone);
  if (!z) return 0;
  const zonesOf = (code) => (plans.find((p) => p.code === code)?.zones || 0);
  const devs = new Set();
  for (const s of subs || []) {
    if (s.developer_id === exceptDeveloperId || !zonesOf(s.plan_code) || normZone(s.zone) !== z) continue;
    const holding = s.status === 'incomplete' && ms(now) - ms(s.created_at) < FOUNDING_HOLD_MINUTES * 60000;
    if (PAID_STATES.includes(s.status) || holding) devs.add(s.developer_id);
  }
  return devs.size;
}
export const zoneFull = (subs, zone, opts) => zoneTakenCount(subs, zone, opts) >= SPONSORED_SLOTS;

// ── FUNDADOR by tax ID ────────────────────────────────────────────────────────────────────
export const normTaxId = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
// Has this tax ID ever redeemed the coupon (whatever developer account, deleted ones included)?
export function taxIdUsedCoupon(redemptions, taxId, code) {
  const t = normTaxId(taxId); const c = String(code || '').toUpperCase();
  return !!t && (redemptions || []).some((r) => String(r.code || '').toUpperCase() === c && normTaxId(r.tax_id) === t);
}
// Spots used in this country: the redemptions (one per tax ID, they survive a deleted account) plus
// the subscriptions counted the old way (paid once, or a checkout holding its spot), one per company.
export function foundingSpotsUsed(subs, redemptions, code, now = Date.now()) {
  const c = String(code || '').toUpperCase();
  const keys = new Set();
  const devKey = new Map();
  for (const r of redemptions || []) {
    if (String(r.code || '').toUpperCase() !== c) continue;
    const k = normTaxId(r.tax_id) ? `tax:${normTaxId(r.tax_id)}` : `dev:${r.developer_id}`;
    keys.add(k);
    if (r.developer_id) devKey.set(r.developer_id, k);
  }
  for (const s of subs || []) {
    if (String(s.coupon_code || '').toUpperCase() !== c) continue;
    const paidOnce = ['active', 'past_due', 'canceling', 'canceled'].includes(s.status) && (s.status !== 'canceled' || s.current_period_start);
    const holding = s.status === 'incomplete' && ms(now) - ms(s.created_at) < FOUNDING_HOLD_MINUTES * 60000;
    if (paidOnce || holding) keys.add(devKey.get(s.developer_id) || (s.tax_id && normTaxId(s.tax_id) ? `tax:${normTaxId(s.tax_id)}` : `dev:${s.developer_id}`));
  }
  return keys.size;
}

// ── invoices ──────────────────────────────────────────────────────────────────────────────
const BRANDS = { visa: 'Visa', mastercard: 'Mastercard', amex: 'Amex', american_express: 'Amex', discover: 'Discover', diners: 'Diners', jcb: 'JCB', unionpay: 'UnionPay' };
export function cardLabel(card) {
  if (!card?.last4) return null;
  const b = String(card.brand || '').toLowerCase();
  return `${BRANDS[b] || (b ? b[0].toUpperCase() + b.slice(1) : 'Card')} ${card.last4}`;
}
// Stripe billing_reason → our dev_invoices.reason
export function invoiceReason(inv) {
  const r = inv?.billing_reason;
  if (r === 'subscription_create') return 'first';
  if (r === 'subscription_cycle') return 'renewal';
  if (r === 'subscription_update') return 'upgrade';
  return inv?.metadata?.cl_reason || 'other';
}
// The detail columns (migration 039) of a mirrored Stripe invoice.
// meta = the subscription's metadata at invoice time; card = { brand, last4 } of the payment.
export function invoiceDetail(inv, row = {}, { meta = {}, card = null } = {}) {
  const discount = round2((inv?.total_discount_amounts || []).reduce((s, d) => s + (Number(d.amount) || 0), 0) / 100);
  const pi = typeof inv?.payment_intent === 'string' ? inv.payment_intent : inv?.payment_intent?.id || null;
  return {
    reason: invoiceReason(inv),
    plan_code: meta.plan || row.plan_code || null,
    term_months: Number(meta.term) || Number(row.term_months) || null,
    coupon_code: discount > 0 ? (row.coupon_code || meta.coupon || null) : null,
    discount_usd: discount,
    card: cardLabel(card),
    stripe_payment_intent_id: pi,
  };
}
export const DETAIL_COLS = ['reason', 'plan_code', 'term_months', 'coupon_code', 'discount_usd', 'card', 'stripe_payment_intent_id', 'refunded_usd'];
export const withoutDetail = (rec) => Object.fromEntries(Object.entries(rec).filter(([k]) => !DETAIL_COLS.includes(k)));

// One developer invoice as a row of the account's Payments page (/cuenta/pagos).
export function devPaymentRow(inv, { plans = [], subs = [] } = {}) {
  const sub = subs.find((s) => s.id === inv.subscription_id) || null;
  const code = inv.plan_code || sub?.plan_code || null;
  const plan = plans.find((p) => p.code === code) || null;
  return {
    id: `dev:${inv.id}`, source: 'developer', created_at: inv.paid_at || inv.created_at,
    plan_code: code, plan_name: plan?.name || (code ? code[0].toUpperCase() + code.slice(1) : null),
    term_months: inv.term_months || sub?.term_months || null,
    coupon_code: inv.coupon_code || null, discount_usd: inv.discount_usd != null ? Number(inv.discount_usd) : null,
    reason: inv.reason || (inv.kind === 'bank' ? 'bank' : null),
    kind: inv.kind, method: inv.kind === 'bank' ? 'bank' : 'card',
    amount_usd: Number(inv.amount_usd) || 0, refunded_usd: inv.refunded_usd != null ? Number(inv.refunded_usd) : null,
    status: inv.status, card: inv.card || null, number: inv.number || null,
    url: inv.pdf_url || inv.hosted_url || null, period_start: inv.period_start || null, period_end: inv.period_end || null,
  };
}
