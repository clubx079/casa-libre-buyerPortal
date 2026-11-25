'use client';
// /cuenta/desarrollador/facturacion: subscription details, sample invoices, payment method, change plan,
// and cancel (blocked until the minimum term ends). Phase 1 sample data, nothing is charged or saved.
import { useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { ME, FOUNDING, PREPAY, planOf } from '@/lib/devPackagesMock';
import { usd } from '@/lib/devPricing';
import { card, btnPrimary, btnGhost, eyebrow, Pill, PageHead, Modal, fmtDate } from '@/components/developer/DevUi';

// Sample invoices (Destacado, 6-month term, FUNDADOR: 399 × 0.5 = 199.50 for months 1-3).
const INVOICES = [
  { id: 'F-0001', date: '2026-11-10', concept: { es: 'Plan Destacado · mes 1 de 6 · FUNDADOR −50%', en: 'Destacado plan · month 1 of 6 · FUNDADOR −50%', pt: 'Plano Destacado · mês 1 de 6 · FUNDADOR −50%' }, amount: 199.5, status: 'paid' },
];

export default function BillingPage() {
  const [lang] = useLang();
  const sub = ME.subscription;
  const plan = planOf(sub.plan);
  const prepay = PREPAY.find((p) => p.months === sub.prepayMonths);
  const [cancelOpen, setCancelOpen] = useState(false);
  const locked = new Date().toISOString().slice(0, 10) < sub.minTermEnd;

  const rows = [
    [tr(lang, 'Plan', 'Plan', 'Plano'), <span key="p" className="inline-flex items-center gap-2">{plan.name} · US${plan.priceUsd}/{tr(lang, 'mes', 'mo', 'mês')}</span>],
    [tr(lang, 'Estado', 'Status', 'Status'), <Pill key="s" tone="ok">{tr(lang, 'Activo', 'Active', 'Ativo')}</Pill>],
    [tr(lang, 'Inicio', 'Started', 'Início'), fmtDate(lang, sub.started)],
    [tr(lang, 'Próxima renovación', 'Next renewal', 'Próxima renovação'), fmtDate(lang, sub.renews)],
    [tr(lang, 'Fin del plazo mínimo', 'Minimum term ends', 'Fim do prazo mínimo'), fmtDate(lang, sub.minTermEnd)],
    [tr(lang, 'Plazo', 'Term', 'Prazo'), tr(lang, `${prepay.months} meses (−${prepay.pct}%)`, `${prepay.months} months (−${prepay.pct}%)`, `${prepay.months} meses (−${prepay.pct}%)`)],
    [tr(lang, 'Cupón', 'Coupon', 'Cupom'), sub.coupon ? tr(lang, `${sub.coupon}: −${FOUNDING.pct}% los primeros ${FOUNDING.months} meses`, `${sub.coupon}: −${FOUNDING.pct}% for the first ${FOUNDING.months} months`, `${sub.coupon}: −${FOUNDING.pct}% nos primeiros ${FOUNDING.months} meses`) : '—'],
  ];

  return (
    <div>
      <PageHead title={tr(lang, 'Facturación', 'Billing', 'Faturamento')} sub={tr(lang, 'Tu suscripción de desarrollador, en US$.', 'Your developer subscription, in US$.', 'Sua assinatura de incorporadora, em US$.')} />

      <div className="grid md:grid-cols-[1.3fr_1fr] gap-4 mb-5 items-start">
        <div className={`${card} p-5`}>
          <div className={`${eyebrow} mb-3`}>{tr(lang, 'Suscripción', 'Subscription', 'Assinatura')}</div>
          <dl className="grid gap-2.5 text-[14px]">
            {rows.map(([k, v]) => <div key={k} className="grid grid-cols-[minmax(0,140px)_1fr] gap-3"><dt className="text-ink/50">{k}</dt><dd className="min-w-0">{v}</dd></div>)}
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href="/cuenta/desarrollador/plan" className={btnPrimary}>{tr(lang, 'Cambiar de plan', 'Change plan', 'Mudar de plano')}</Link>
            <button onClick={() => setCancelOpen(true)} className={btnGhost}>{tr(lang, 'Cancelar suscripción', 'Cancel subscription', 'Cancelar assinatura')}</button>
          </div>
        </div>

        <div className="grid gap-4">
          <div className={`${card} p-5`}>
            <div className={`${eyebrow} mb-3`}>{tr(lang, 'Forma de pago', 'Payment method', 'Forma de pagamento')}</div>
            <div className="flex items-center gap-3">
              <span className="w-11 h-8 rounded-[6px] bg-ink text-paper grid place-items-center text-[9px] font-bold uppercase tracking-wide">Visa</span>
              <div><div className="font-semibold tracking-head">•••• 4242</div><div className="text-[11px] text-ink/50">{tr(lang, 'Vence', 'Expires', 'Validade')} 08/29</div></div>
            </div>
          </div>
          <div className="rounded-card border border-ink/12 bg-bone p-4 text-[12px] text-ink/60 grid gap-2">
            <p><b className="text-ink/80">{tr(lang, 'Si un pago falla:', 'If a payment fails:', 'Se um pagamento falhar:')}</b> {tr(lang, 'tenés 7 días de gracia para actualizar la tarjeta; tus proyectos siguen visibles mientras tanto.', 'you have a 7-day grace period to update the card; your projects stay visible meanwhile.', 'você tem 7 dias de carência para atualizar o cartão; seus projetos continuam visíveis enquanto isso.')}</p>
            <p><b className="text-ink/80">{tr(lang, 'Si cancelás:', 'If you cancel:', 'Se cancelar:')}</b> {tr(lang, 'los extras (pin con logo, zona patrocinada, sello) se apagan al final del período pagado, y tus unidades siguen publicadas como avisos normales.', 'extras (logo pin, sponsored zone, badge) switch off at the end of the paid period, and your units stay listed as normal listings.', 'os extras (pin com logo, zona patrocinada, selo) são desligados no fim do período pago, e suas unidades continuam publicadas como anúncios normais.')}</p>
          </div>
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
              {INVOICES.map((inv) => (
                <tr key={inv.id} className="border-t border-ink/10">
                  <td className="px-4 py-3 whitespace-nowrap">{fmtDate(lang, inv.date)}</td>
                  <td className="px-4 py-3">{inv.concept[lang] || inv.concept.es}<div className="text-[11px] text-ink/45 font-mono">{inv.id}</div></td>
                  <td className="px-4 py-3 whitespace-nowrap font-mono">{usd(inv.amount)}</td>
                  <td className="px-4 py-3"><Pill tone="ok">{tr(lang, 'Pagada', 'Paid', 'Paga')}</Pill></td>
                  <td className="px-4 py-3 text-right"><button disabled title={tr(lang, 'Disponible cuando se conecte la facturación', 'Available once billing is connected', 'Disponível quando o faturamento for conectado')} className="text-[12px] font-semibold text-ink/35 underline underline-offset-4 cursor-not-allowed whitespace-nowrap">{tr(lang, 'Descargar PDF', 'Download PDF', 'Baixar PDF')}</button></td>
                </tr>
              ))}
              <tr className="border-t border-ink/10 text-ink/45">
                <td className="px-4 py-3 whitespace-nowrap">{fmtDate(lang, sub.renews)}</td>
                <td className="px-4 py-3">{tr(lang, 'Próximo cobro · mes 2 de 6 · FUNDADOR −50%', 'Next charge · month 2 of 6 · FUNDADOR −50%', 'Próxima cobrança · mês 2 de 6 · FUNDADOR −50%')}</td>
                <td className="px-4 py-3 whitespace-nowrap font-mono">{usd(199.5)}</td>
                <td className="px-4 py-3"><Pill>{tr(lang, 'Programado', 'Scheduled', 'Agendado')}</Pill></td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <p className="mt-3 text-[12px] text-ink/45">{tr(lang, 'Todos los precios en dólares estadounidenses (US$).', 'All prices in US dollars (US$).', 'Todos os preços em dólares americanos (US$).')}</p>

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)}>
        <h2 className="text-[20px] font-bold tracking-head">{tr(lang, 'Cancelar suscripción', 'Cancel subscription', 'Cancelar assinatura')}</h2>
        {locked ? (
          <p className="mt-2 text-[14px] text-ink/65">{tr(lang,
            `Todavía no podés cancelar: tu plazo mínimo termina el ${fmtDate(lang, sub.minTermEnd)}. Desde esa fecha podés cancelar cuando quieras y los extras se apagan al final del período pagado.`,
            `You can't cancel yet: your minimum term ends on ${fmtDate(lang, sub.minTermEnd)}. From then on you can cancel any time and extras switch off at the end of the paid period.`,
            `Você ainda não pode cancelar: seu prazo mínimo termina em ${fmtDate(lang, sub.minTermEnd)}. A partir dessa data você pode cancelar quando quiser e os extras são desligados no fim do período pago.`)}</p>
        ) : (
          <p className="mt-2 text-[14px] text-ink/65">{tr(lang, 'Los extras se apagan al final del período pagado y tus unidades siguen publicadas como avisos normales.', 'Extras switch off at the end of the paid period and your units stay listed as normal listings.', 'Os extras são desligados no fim do período pago e suas unidades continuam publicadas como anúncios normais.')}</p>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <button onClick={() => setCancelOpen(false)} className={btnPrimary}>{tr(lang, 'Entendido', 'Got it', 'Entendi')}</button>
        </div>
      </Modal>
    </div>
  );
}
