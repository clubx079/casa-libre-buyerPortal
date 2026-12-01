// Developer Packages — hourly billing sweep (/api/cron/devpack, via the /api/cron/tick list).
//  • past_due: one reminder email per grace day (days 1..7, deduped in email_log), then on day 8
//    extras_off_at is set and the developer is told the extras are off (units stay listed).
//  • bank subscriptions whose paid period ended without a new paid invoice → past_due.
//  • canceling subscriptions past their period end → canceled + extras off (card ones normally
//    arrive by the Stripe webhook; this is the safety net, and the only path for bank ones).
import 'server-only';
import { select, insert, update } from '../db';
import { GRACE_DAYS, graceDay } from './core.js';
import { emailTo } from './account.js';
import { revalidateDevpack } from './data.js';
import { siteUrl } from '../email';

const enc = encodeURIComponent;
const DAY = 86400000;

async function once(dedupeKey, to, subject) {
  try { await insert('email_log', [{ automation_id: 'devpack_billing', template_key: dedupeKey.split(':')[1], to_email: to, subject, status: 'sending', dedupe_key: dedupeKey }], { returning: 'minimal' }); return true; }
  catch { return false; }   // already sent (unique dedupe_key)
}
async function mark(dedupeKey, ok) {
  await update('email_log', `dedupe_key=eq.${enc(dedupeKey)}`, { status: ok ? 'sent' : 'failed' }, { returning: 'minimal' }).catch(() => {});
}

export async function runDevpackBilling(now = Date.now()) {
  const out = { reminders: 0, extrasOff: 0, bankPastDue: 0, canceled: 0 };
  let subs;
  try { subs = await select('dev_subscriptions', 'select=*&status=in.(active,past_due,canceling)&limit=5000'); }
  catch { return { ...out, skipped: 'no_tables' }; }
  if (!subs.length) return out;
  const devs = await select('developers', `select=id,brand,contact_email&id=in.(${subs.map((s) => `"${s.developer_id}"`).join(',')})`);
  const dev = new Map(devs.map((d) => [d.id, d]));
  const billing = `${siteUrl()}/cuenta/desarrollador/facturacion`;
  let changed = false;
  for (const s of subs) {
    const d = dev.get(s.developer_id);
    const iso = new Date(now).toISOString();
    // bank: the paid month ended and nobody paid the next one → past due from the period end
    if (s.payment_method === 'bank' && s.status === 'active' && s.current_period_end && Date.parse(s.current_period_end) < now) {
      await update('dev_subscriptions', `id=eq.${s.id}&status=eq.active`, { status: 'past_due', past_due_since: s.current_period_end, updated_at: iso }, { returning: 'minimal' });
      Object.assign(s, { status: 'past_due', past_due_since: s.current_period_end });
      out.bankPastDue++; changed = true;
    }
    if (s.status === 'past_due' && d?.contact_email) {
      const day = graceDay(s, now);
      if (day) {
        const key = `devpack:pastdue:${s.id}:${day}`;
        const left = GRACE_DAYS - day;
        if (await once(key, d.contact_email, 'Tu pago no se pudo cobrar')) {
          const r = await emailTo(d.contact_email, 'Tu pago de Casa-Libre no se pudo cobrar', 'No pudimos cobrar tu plan', [
            `Hola ${d.brand}, el último cobro de tu plan de desarrollador no se pudo hacer.`,
            left > 0 ? `Tus proyectos y extras siguen activos ${left} ${left === 1 ? 'día' : 'días'} más. Actualizá tu forma de pago para que no se apaguen.` : 'Hoy es el último día: mañana se apagan los extras (tus unidades siguen publicadas como avisos normales).',
          ], { label: 'Actualizar el pago', url: billing }).catch(() => ({ ok: false }));
          await mark(key, r?.ok); out.reminders++;
        }
      } else if (s.past_due_since && now >= Date.parse(s.past_due_since) + GRACE_DAYS * DAY && !s.extras_off_at) {
        const off = new Date(Date.parse(s.past_due_since) + GRACE_DAYS * DAY).toISOString();
        await update('dev_subscriptions', `id=eq.${s.id}`, { extras_off_at: off, updated_at: iso }, { returning: 'minimal' });
        const key = `devpack:extrasoff:${s.id}:${s.past_due_since.slice(0, 10)}`;
        if (await once(key, d.contact_email, 'Extras apagados')) {
          const r = await emailTo(d.contact_email, 'Apagamos los extras de tu plan', 'Los extras de tu plan están apagados', [
            `Hola ${d.brand}, pasaron ${GRACE_DAYS} días sin poder cobrar tu plan, así que apagamos los extras (página del proyecto, sello, pin con logo, zona patrocinada).`,
            'Tus unidades siguen publicadas como avisos normales. Cuando se cobre el pago, todo vuelve a encenderse.',
          ], { label: 'Pagar ahora', url: billing }).catch(() => ({ ok: false }));
          await mark(key, r?.ok);
        }
        out.extrasOff++; changed = true;
      }
    }
    // canceling: period over → canceled, extras off at the period end (card: Stripe usually did it already)
    const graceForCard = s.payment_method === 'card' ? DAY : 0;
    if (s.status === 'canceling' && s.current_period_end && Date.parse(s.current_period_end) + graceForCard < now) {
      await update('dev_subscriptions', `id=eq.${s.id}&status=eq.canceling`, { status: 'canceled', extras_off_at: s.current_period_end, cancel_at_period_end: false, updated_at: iso }, { returning: 'minimal' });
      out.canceled++; changed = true;
    }
  }
  if (changed) revalidateDevpack();
  return out;
}
