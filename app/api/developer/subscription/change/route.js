// Change plan. POST { plan, zone, zoneCity, card: 'saved'|'new', keep: [projectId…] }
//   upgrade   → now, the prorated difference charged today (saved card: { paid } | { requiresAction,
//               clientSecret, paymentIntentId }; new card: { clientSecret, paymentIntentId } for the card
//               form, then POST ./confirm). Bank subscribers: an open bank invoice ({ method: 'bank' }).
//               If the payment fails nothing changes.
//   downgrade → at the end of the period ({ at, pause }), only after the minimum term
//               (409 { error: 'min_term', until }). keep = the projects that stay live.
import { devContext, json, fail, readJson } from '@/lib/devpack/http';
import { requestUpgrade, scheduleDowngrade } from '@/lib/devpack/billing';
import { changeKind } from '@/lib/devpack/planChange';
import { planByCode } from '@/lib/devpack/core';
import { getSubscriptions } from '@/lib/devpack/account';
import { getUserBillingRow } from '@/lib/billing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STATUS = { min_term: 409, canceling: 409, past_due: 409, upgrade_pending: 409, zone_full: 409, card_declined: 402, stripe_failed: 502, no_subscription: 404 };

export async function POST(req) {
  const ctx = await devContext('approved');
  if (ctx.res) return ctx.res;
  const b = await readJson(req);
  const row = (await getSubscriptions(ctx.developer.id)).find((s) => ['active', 'past_due', 'canceling'].includes(s.status));
  if (!row) return fail('no_subscription', 404);
  const kind = changeKind(planByCode(ctx.cfg, row.plan_code), planByCode(ctx.cfg, String(b.plan || '')));
  if (!kind || kind === 'same') return fail('plan_unavailable', 400);
  const r = kind === 'upgrade'
    ? await requestUpgrade({ developer: ctx.developer, user: await getUserBillingRow(ctx.session.uid), toPlanCode: b.plan, zone: b.zone, zoneCity: b.zoneCity, card: b.card === 'new' ? 'new' : 'saved' })
    : await scheduleDowngrade({ developer: ctx.developer, toPlanCode: b.plan, keep: b.keep });
  if (!r.ok) {
    const { ok, error, ...extra } = r;
    return fail(error, STATUS[error] || 400, extra);
  }
  return json({ kind, ...r });
}
