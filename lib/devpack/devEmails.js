// Developer Packages — plan emails to the developer's real address (contact_email, else the
// account email). Spanish (the site's first language), no emojis, no opt-out lines. Each one is sent
// once per dedupe key (email_log.dedupe_key is unique), so a webhook + the cron never send it twice.
// Never throws: a failed email never blocks a billing step.
import 'server-only';
import { select, insert, update } from '../db';
import { siteUrl } from '../email';
import { emailTo } from './account.js';

const enc = encodeURIComponent;
const usd = (n) => `US$${(Math.round(Number(n || 0) * 100) / 100).toFixed(2)}`;
const fecha = (iso) => { try { return new Date(iso).toLocaleDateString('es-PY', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); } catch { return String(iso || '').slice(0, 10); } };
// 'por mes' (monthly) or 'cada 6 meses' (a term charged up front)
const periodWords = (m) => (Number(m) > 1 ? `cada ${Number(m)} meses` : 'por mes');
export const planUrl = () => `${siteUrl()}/cuenta/desarrollador/plan`;
export const paymentsUrl = () => `${siteUrl()}/cuenta/pagos`;

// Claim a dedupe key (true = first time). Without email_log the email still goes (no dedupe).
export async function claimOnce(dedupeKey, to, subject) {
  try { await insert('email_log', [{ automation_id: 'devpack_billing', template_key: dedupeKey.split(':')[1] || 'devpack', to_email: to, subject, status: 'sending', dedupe_key: dedupeKey }], { returning: 'minimal' }); return true; }
  catch (e) { return !(e?.status === 409 || e?.code === '23505'); }
}
export async function markSent(dedupeKey, ok) {
  await update('email_log', `dedupe_key=eq.${enc(dedupeKey)}`, { status: ok ? 'sent' : 'failed' }, { returning: 'minimal' }).catch(() => {});
}

// The developer's address: contact_email, else their account's email.
export async function developerAddress(dev) {
  if (dev?.contact_email) return dev.contact_email;
  if (!dev?.user_id) return null;
  const [u] = await select('users', `select=email&id=eq.${enc(dev.user_id)}&limit=1`).catch(() => []);
  return u?.email || null;
}

async function send(dev, key, subject, title, lines, cta) {
  try {
    if (!dev || dev.status === 'deleted') return { ok: false, skipped: 'no_developer' };
    const to = await developerAddress(dev);
    if (!to) return { ok: false, skipped: 'no_email' };
    if (!(await claimOnce(key, to, subject))) return { ok: true, duplicate: true };
    const r = await emailTo(to, subject, title, lines, cta).catch(() => ({ ok: false }));
    await markSent(key, r?.ok !== false);
    return { ok: r?.ok !== false };
  } catch { return { ok: false }; }
}

export function emailUpgradeDone(dev, { sub, from, to, due, commitmentEnd, nextCharge }) {
  return send(dev, `devpack:upgrade:${sub.id}:${to.code}:${String(sub.plan_changed_at || Date.now()).slice(0, 16)}`, `Tu plan ahora es ${to.name}`, `Listo, ya tenés el plan ${to.name}`, [
    `Hola ${dev.brand}, cambiaste tu plan de ${from?.name || 'desarrollador'} a ${to.name}. El cambio ya está activo.`,
    due > 0 ? `Cobramos hoy ${usd(due)}: la diferencia por los días que quedan del período pagado.` : 'Por los días que quedan del período pagado no hubo nada que cobrar.',
    `Ahora podés publicar hasta ${to.maxProjects} ${to.maxProjects === 1 ? 'proyecto' : 'proyectos'} y usar ${to.maxWhatsapp} ${to.maxWhatsapp === 1 ? 'número' : 'números'} de WhatsApp.`,
    ...(nextCharge ? [`Desde la próxima renovación se cobran ${usd(nextCharge)} ${periodWords(sub?.term_months)}.`] : []),
    ...(commitmentEnd && to.minMonths > 1 ? [`El plan ${to.name} tiene una permanencia mínima: podés cancelar o bajar de plan desde el ${fecha(commitmentEnd)}.`] : []),
  ], { label: 'Ver mi plan', url: planUrl() });
}

export function emailUpgradeRequestedBank(dev, { sub, to, due }) {
  return send(dev, `devpack:upgradebank:${sub.id}:${to.code}:${new Date().toISOString().slice(0, 10)}`, `Pediste pasar al plan ${to.name}`, 'Te enviamos la factura del cambio de plan', [
    `Hola ${dev.brand}, recibimos tu pedido de pasar al plan ${to.name}.`,
    `El equipo te envía una factura de ${usd(due)} (la diferencia por los días que quedan del período pagado) para pagar por transferencia. El cambio se activa cuando se acredita el pago.`,
  ], { label: 'Ver mis pagos', url: paymentsUrl() });
}

export function emailDowngradeScheduled(dev, { sub, to, at, pauseNames = [] }) {
  return send(dev, `devpack:downgrade:${sub.id}:${to.code}:${String(at).slice(0, 10)}:${Date.now().toString(36)}`, `Tu plan pasa a ${to.name} el ${fecha(at)}`, `Tu cambio a ${to.name} está programado`, [
    `Hola ${dev.brand}, tu plan pasa a ${to.name} el ${fecha(at)}, al final del período que ya pagaste. Hasta esa fecha seguís con todo lo de tu plan actual.`,
    `El plan ${to.name} permite ${to.maxProjects} ${to.maxProjects === 1 ? 'proyecto publicado' : 'proyectos publicados'}.`,
    ...(pauseNames.length ? [`Ese día se pausan (no se borran): ${pauseNames.join(', ')}. Podés elegir otros en Mis proyectos, y vuelven solos si subís de plan.`] : []),
    'Si cambiás de idea, podés anular el cambio desde tu plan antes de esa fecha.',
  ], { label: 'Ver mi plan', url: planUrl() });
}

export function emailDowngradeApplied(dev, { sub, to, pausedNames = [] }) {
  return send(dev, `devpack:downgraded:${sub.id}:${to.code}:${String(sub.pending_change_at || '').slice(0, 10)}`, `Tu plan ahora es ${to.name}`, `Tu plan cambió a ${to.name}`, [
    `Hola ${dev.brand}, desde hoy tu plan es ${to.name}.`,
    pausedNames.length
      ? `Para quedar dentro del límite de ${to.maxProjects} ${to.maxProjects === 1 ? 'proyecto' : 'proyectos'} pausamos: ${pausedNames.join(', ')}. No se borró nada: vuelven a publicarse si subís de plan.`
      : 'Todos tus proyectos siguen publicados.',
  ], { label: 'Ver mis proyectos', url: `${siteUrl()}/cuenta/desarrollador/proyectos` });
}

export function emailCancelScheduled(dev, { sub, until }) {
  return send(dev, `devpack:cancel:${sub.id}`, 'Tu plan termina al final del período', 'Cancelaste tu plan', [
    `Hola ${dev.brand}, tu plan sigue activo hasta el ${fecha(until)} y no se renueva después.`,
    'Desde esa fecha tus proyectos siguen en la sección Desarrollos, pero sin los extras pagos (zona patrocinada, pin con tu logo, proyectos cerca).',
    'Podés volver a elegir un plan cuando quieras.',
  ], { label: 'Ver mi plan', url: planUrl() });
}

export function emailPlanEnded(dev, { sub, plan }) {
  return send(dev, `devpack:ended:${sub.id}`, 'Tu plan de desarrollador terminó', 'Tu plan terminó', [
    `Hola ${dev.brand}, tu plan ${plan?.name || ''} terminó.`.replace('  ', ' '),
    'Tus proyectos siguen en la sección Desarrollos, sin los extras pagos (zona patrocinada, pin con tu logo, proyectos cerca).',
    'Para volver a tenerlos, elegí un plan de nuevo.',
  ], { label: 'Elegir un plan', url: planUrl() });
}
