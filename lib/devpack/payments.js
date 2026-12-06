// Developer plan invoices for the account's one Payments page (/cuenta/pagos, GET /api/account/payments).
// Every developer row of the user counts, deleted ones included (payment history stays). Safe on a DB
// without the developer tables (→ []).
import 'server-only';
import { select } from '../db';
import { getConfig, inList } from './data.js';
import { devPaymentRow } from './planChange.js';

const enc = encodeURIComponent;

export async function developerPaymentsOf(userId) {
  if (!userId) return [];
  try {
    const devs = await select('developers', `select=id&user_id=eq.${enc(userId)}&limit=20`);
    if (!devs.length) return [];
    const ids = devs.map((d) => d.id);
    const [invoices, subs, cfg] = await Promise.all([
      select('dev_invoices', `select=*&developer_id=in.${inList(ids)}&status=neq.void&order=created_at.desc&limit=200`),
      select('dev_subscriptions', `select=id,plan_code,term_months,coupon_code&developer_id=in.${inList(ids)}&limit=100`),
      getConfig({ fresh: true }),
    ]);
    return invoices.map((inv) => devPaymentRow(inv, { plans: cfg.plans, subs }));
  } catch { return []; }
}
