'use client';
// /cuenta/desarrollador/facturacion: the subscription (plan, status, periods, minimum term), the
// invoices (Stripe + bank), the next charge from the stored quote, and cancel — refused before the
// minimum term ends; after it, extras switch off at the end of the paid period and units stay listed.
import { useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { usd } from '@/lib/devPricing';
import { amountForMonth } from '@/lib/devpack/core';
import { card, btnPrimary, btnGhost, eyebrow, Pill, PageHead, Modal, fmtDate, useDeveloper, api, ERR } from '@/components/developer/DevUi';

const STATUS = (lang) => ({
  active: ['ok', tr(lang, 'Activo', 'Active', 'Ativo')],
  past_due: ['bad', tr(lang, 'Pago pendiente', 'Payment due', 'Pagamento pendente')],
  canceling: ['warn', tr(lang, 'Termina al fin del período', 'Ends at period end', 'Termina no fim do período')],
  incomplete: ['warn', tr(lang, 'Esperando el pago', 'Waiting for payment', 'Aguardando pagamento')],
  canceled: ['neutral', tr(lang, 'Cancelado', 'Canceled', 'Cancelado')],
});
const INV = (lang) => ({ paid: ['ok', tr(lang, 'Pagada', 'Paid', 'Paga')], open: ['warn', tr(lang, 'Pendiente', 'Open', 'Pendente')], failed: ['bad', tr(lang, 'Falló', 'Failed', 'Falhou')], void: ['neutral', tr(lang, 'Anulada', 'Void', 'Anulada')] });

export default function BillingPage() {
  const [lang] = useLang();
  const { loading, data, error, reload } = useDeveloper();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  if (loading) return <div className="text-ink/40 font-mono text-[13px]">…</div>;
  if (error || !data) return <div className={`${card} p-6 text-[14px] text-ink/65`}>{ERR(lang, error)}</div>;
  const { subscription: sub, plan, invoices = [], entitlement } = data;
  if (!sub) {
    return <div className={`${card} p-6 max-w-md text-[14px] text-ink/65`}>{tr(lang, 'Todavía no tenés un plan.', "You don't have a plan yet.", 'Você ainda não tem um plano.')} <Link href="/cuenta/desarrollador/plan" className="underline font-semibold">{tr(lang, 'Elegir un plan', 'Choose a plan', 'Escolher um plano')}</Link></div>;
  }
  const q = sub.quote || {};
  const paidCount = invoices.filter((i) => i.status === 'paid' && i.subscription_id === sub.id).length;
  const next = ['active', 'past_due'].includes(sub.status) ? amountForMonth(q, paidCount + 1) : null;
  const locked = sub.commitment_end && Date.now() < Date.parse(sub.commitment_end);
  const [tone, text] = STATUS(lang)[sub.status] || ['neutral', sub.status];

  const cancel = async () => {
    setBusy(true);
    const r = await api('/api/developer/subscription/cancel', { method: 'POST' });
    setBusy(false); setCancelOpen(false);
    if (!r.ok) { setMsg(r.error === 'min_term' ? tr(lang, `Tu plazo mínimo termina el ${fmtDate(lang, r.until)}.`, `Your minimum term ends on ${fmtDate(lang, r.until)}.`, `Seu prazo mínimo termina em ${fmtDate(lang, r.until)}.`) : ERR(lang, r.error)); return; }
    setMsg(tr(lang, `Listo: el plan termina el ${fmtDate(lang, r.until)}. Tus unidades siguen publicadas.`, `Done: the plan ends on ${fmtDate(lang, r.until)}. Your units stay listed.`, `Pronto: o plano termina em ${fmtDate(lang, r.until)}. Suas unidades continuam publicadas.`));
    reload();
  };

  const rows = [
    [tr(lang, 'Plan', 'Plan', 'Plano'), `${plan?.name || sub.plan_code} · US$${plan?.priceUsd ?? '—'}/${tr(lang, 'mes', 'mo', 'mês')}`],
    [tr(lang, 'Estado', 'Status', 'Status'), <Pill key="s" tone={tone}>{text}</Pill>],
    [tr(lang, 'Forma de pago', 'Payment method', 'Forma de pagamento'), sub.payment_method === 'bank' ? tr(lang, 'Transferencia bancaria', 'Bank transfer', 'Transferência bancária') : tr(lang, 'Tarjeta', 'Card', 'Cartão')],
    [tr(lang, 'Período actual', 'Current period', 'Período atual'), sub.current_period_start ? `${fmtDate(lang, sub.current_period_start)} – ${fmtDate(lang, sub.current_period_end)}` : '—'],
    [tr(lang, 'Fin del plazo mínimo', 'Minimum term ends', 'Fim do prazo mínimo'), fmtDate(lang, sub.commitment_end)],
    [tr(lang, 'Plazo', 'Term', 'Prazo'), `${sub.term_months} ${tr(lang, sub.term_months === 1 ? 'mes' : 'meses', sub.term_months === 1 ? 'month' : 'months', sub.term_months === 1 ? 'mês' : 'meses')}${q.prepay?.pct ? ` (−${q.prepay.pct}%)` : ''}`],
    [tr(lang, 'Cupón', 'Coupon', 'Cupom'), sub.coupon_code ? `${sub.coupon_code}${q.coupon ? ` · −${q.coupon.pct}% ${tr(lang, `los primeros ${q.coupon.months} meses`, `for the first ${q.coupon.months} months`, `nos primeiros ${q.coupon.months} meses`)}` : ''}` : '—'],
    ...(sub.zone ? [[tr(lang, 'Zona patrocinada', 'Sponsored zone', 'Zona patrocinada'), `${sub.zone}${sub.zone_city ? `, ${sub.zone_city}` : ''}`]] : []),
  ];

  return (
    <div>
      <PageHead title={tr(lang, 'Facturación', 'Billing', 'Faturamento')} sub={tr(lang, 'Tu suscripción de desarrollador, en US$.', 'Your developer subscription, in US$.', 'Sua assinatura de incorporadora, em US$.')} />
      {msg && <div className="mb-4 rounded-input bg-bone border border-ink/10 px-3.5 py-2 text-[13px]">{msg}</div>}
      {sub.status === 'past_due' && entitlement?.until && (
        <div className="mb-4 rounded-input border border-[#e9c4bf] bg-[#f5dfdc] px-4 py-3 text-[13.5px] text-[#8a2c22]">
          {tr(lang, `No pudimos cobrar tu plan. Tus extras siguen activos hasta el ${fmtDate(lang, entitlement.until)}; después se apagan (las unidades siguen publicadas).`, `We could not charge your plan. Your extras stay on until ${fmtDate(lang, entitlement.until)}; then they switch off (units stay listed).`, `Não conseguimos cobrar seu plano. Seus extras continuam até ${fmtDate(lang, entitlement.until)}; depois são desligados (as unidades continuam publicadas).`)}
        </div>
      )}

      <div className="grid md:grid-cols-[1.3fr_1fr] gap-4 mb-5 items-start">
        <div className={`${card} p-5`}>
          <div className={`${eyebrow} mb-3`}>{tr(lang, 'Suscripción', 'Subscription', 'Assinatura')}</div>
          <dl className="grid gap-2.5 text-[14px]">
            {rows.map(([k, v]) => <div key={k} className="grid grid-cols-[minmax(0,150px)_1fr] gap-3"><dt className="text-ink/50">{k}</dt><dd className="min-w-0">{v}</dd></div>)}
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href="/cuenta/desarrollador/plan" className={btnPrimary}>{tr(lang, 'Plan y pago', 'Plan & payment', 'Plano e pagamento')}</Link>
            {['active', 'past_due'].includes(sub.status) && !sub.cancel_at_period_end && <button onClick={() => setCancelOpen(true)} className={btnGhost}>{tr(lang, 'Cancelar suscripción', 'Cancel subscription', 'Cancelar assinatura')}</button>}
          </div>
        </div>
        <div className="rounded-card border border-ink/12 bg-bone p-4 text-[12px] text-ink/60 grid gap-2">
          <p><b className="text-ink/80">{tr(lang, 'Si un pago falla:', 'If a payment fails:', 'Se um pagamento falhar:')}</b> {tr(lang, 'tenés 7 días para pagar (te recordamos cada día); tus proyectos siguen visibles mientras tanto. Después se apagan los extras.', 'you have 7 days to pay (we remind you every day); your projects stay visible meanwhile. Then the extras switch off.', 'você tem 7 dias para pagar (lembramos todo dia); seus projetos continuam visíveis. Depois os extras são desligados.')}</p>
          <p><b className="text-ink/80">{tr(lang, 'Si cancelás:', 'If you cancel:', 'Se cancelar:')}</b> {tr(lang, 'los extras (página del proyecto, sello, pin con logo, zona patrocinada) se apagan al final del período pagado, y tus unidades siguen publicadas como avisos normales.', 'extras (project page, badge, logo pin, sponsored zone) switch off at the end of the paid period, and your units stay listed as normal listings.', 'os extras (página do projeto, selo, pin com logo, zona patrocinada) são desligados no fim do período pago, e suas unidades continuam publicadas como anúncios normais.')}</p>
        </div>
      </div>

      <div className={`${card} overflow-hidden`}>
        <div className="px-5 py-4 border-b border-ink/10 font-semibold">{tr(lang, 'Facturas', 'Invoices', 'Faturas')}</div>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] min-w-[560px]">
            <thead className="bg-bone text-left text-ink/55">
              <tr>{[tr(lang, 'Fecha', 'Date', 'Data'), tr(lang, 'Concepto', 'Concept', 'Descrição'), tr(lang, 'Monto', 'Amount', 'Valor'), tr(lang, 'Estado', 'Status', 'Status'), ''].map((h, i) => <th key={i} className="px-4 py-2.5 font-semibold whitespace-nowrap">{h}</th>)}</tr>
            </thead>
            <tbody>
              {invoices.length === 0 && <tr><td colSpan={5} className="px-4 py-4 text-ink/50">{tr(lang, 'Todavía no hay facturas.', 'No invoices yet.', 'Ainda não há faturas.')}</td></tr>}
              {invoices.map((inv) => {
                const [t2, s2] = INV(lang)[inv.status] || ['neutral', inv.status];
                return (
                  <tr key={inv.id} className="border-t border-ink/10">
                    <td className="px-4 py-3 whitespace-nowrap">{fmtDate(lang, inv.paid_at || inv.created_at)}</td>
                    <td className="px-4 py-3">{plan?.name || ''}{inv.period_start ? ` · ${fmtDate(lang, inv.period_start)} – ${fmtDate(lang, inv.period_end)}` : ''}{inv.kind === 'bank' ? ` · ${tr(lang, 'transferencia', 'bank transfer', 'transferência')}` : ''}<div className="text-[11px] text-ink/45 font-mono">{inv.number || inv.id.slice(0, 8)}</div></td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono">{usd(Number(inv.amount_usd))}</td>
                    <td className="px-4 py-3"><Pill tone={t2}>{s2}</Pill></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">{inv.pdf_url || inv.hosted_url ? <a href={inv.pdf_url || inv.hosted_url} target="_blank" rel="noopener noreferrer" className="text-[12px] font-semibold underline underline-offset-4">{tr(lang, 'Descargar PDF', 'Download PDF', 'Baixar PDF')}</a> : null}</td>
                  </tr>
                );
              })}
              {next != null && sub.current_period_end && (
                <tr className="border-t border-ink/10 text-ink/45">
                  <td className="px-4 py-3 whitespace-nowrap">{fmtDate(lang, sub.current_period_end)}</td>
                  <td className="px-4 py-3">{tr(lang, `Próximo cobro · mes ${paidCount + 1}`, `Next charge · month ${paidCount + 1}`, `Próxima cobrança · mês ${paidCount + 1}`)}</td>
                  <td className="px-4 py-3 whitespace-nowrap font-mono">{usd(next)}</td>
                  <td className="px-4 py-3"><Pill>{tr(lang, 'Programado', 'Scheduled', 'Agendado')}</Pill></td>
                  <td />
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <p className="mt-3 text-[12px] text-ink/45">{tr(lang, 'Todos los precios en dólares estadounidenses (US$).', 'All prices in US dollars (US$).', 'Todos os preços em dólares americanos (US$).')}</p>

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)}>
        <h2 className="text-[20px] font-bold tracking-head">{tr(lang, 'Cancelar suscripción', 'Cancel subscription', 'Cancelar assinatura')}</h2>
        {locked ? (
          <p className="mt-2 text-[14px] text-ink/65">{tr(lang,
            `Todavía no podés cancelar: tu plazo mínimo termina el ${fmtDate(lang, sub.commitment_end)}. Desde esa fecha podés cancelar cuando quieras y los extras se apagan al final del período pagado.`,
            `You can't cancel yet: your minimum term ends on ${fmtDate(lang, sub.commitment_end)}. From then on you can cancel any time and extras switch off at the end of the paid period.`,
            `Você ainda não pode cancelar: seu prazo mínimo termina em ${fmtDate(lang, sub.commitment_end)}. A partir dessa data você pode cancelar quando quiser e os extras são desligados no fim do período pago.`)}</p>
        ) : (
          <p className="mt-2 text-[14px] text-ink/65">{tr(lang, `Los extras se apagan al final del período pagado (${fmtDate(lang, sub.current_period_end)}) y tus unidades siguen publicadas como avisos normales.`, `Extras switch off at the end of the paid period (${fmtDate(lang, sub.current_period_end)}) and your units stay listed as normal listings.`, `Os extras são desligados no fim do período pago (${fmtDate(lang, sub.current_period_end)}) e suas unidades continuam publicadas como anúncios normais.`)}</p>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          {!locked && <button onClick={cancel} disabled={busy} className={btnPrimary}>{busy ? '…' : tr(lang, 'Sí, cancelar', 'Yes, cancel', 'Sim, cancelar')}</button>}
          <button onClick={() => setCancelOpen(false)} className={locked ? btnPrimary : btnGhost}>{locked ? tr(lang, 'Entendido', 'Got it', 'Entendi') : tr(lang, 'Volver', 'Back', 'Voltar')}</button>
        </div>
      </Modal>
    </div>
  );
}
