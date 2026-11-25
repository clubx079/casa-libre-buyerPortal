'use client';
// /cuenta/desarrollador/plan: plans, term, FUNDADOR coupon, order summary in US$ and a visual-only payment form.
// Phase 1: no real payment. The math lives in lib/devPricing.js (quote): e.g. Destacado, 6-month term,
// FUNDADOR → months 1-3 charged 399 × 0.5 = US$199.50 each ("Hoy pagás" US$199.50), months 4-6 399 × 0.9 = US$359.10.
import { useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { PLANS, PREPAY, FOUNDING, ME } from '@/lib/devPackagesMock';
import { quote, scheduleRanges, usd } from '@/lib/devPricing';
import { card, btnPrimary, btnGhost, input, label, eyebrow, Pill, PageHead } from '@/components/developer/DevUi';

const termLabel = (lang, p) => (p.months === 1 ? tr(lang, 'Mensual', 'Monthly', 'Mensal') : tr(lang, `${p.months} meses`, `${p.months} months`, `${p.months} meses`));

export default function PlanPage() {
  const [lang] = useLang();
  const [planCode, setPlanCode] = useState(ME.subscription.plan);
  const [months, setMonths] = useState(6);
  const [couponText, setCouponText] = useState('');
  const [coupon, setCoupon] = useState('');
  const [method, setMethod] = useState('card');
  const [cardF, setCardF] = useState({ name: '', number: '', exp: '', cvc: '' });
  const [done, setDone] = useState(false);

  const plan = PLANS.find((p) => p.code === planCode);
  const prepay = PREPAY.find((p) => p.months === months);
  const q = quote(plan, prepay, coupon, FOUNDING);
  const left = FOUNDING.perCountry - FOUNDING.used;
  const couponErr = q.error === 'needsTerm' ? tr(lang, `El cupón ${FOUNDING.code} necesita un plazo de ${FOUNDING.minTerm} meses o más. Elegí 6 o 12 meses.`, `Coupon ${FOUNDING.code} needs a term of ${FOUNDING.minTerm} months or more. Pick 6 or 12 months.`, `O cupom ${FOUNDING.code} exige um prazo de ${FOUNDING.minTerm} meses ou mais. Escolha 6 ou 12 meses.`)
    : q.error === 'unknown' ? tr(lang, 'Ese cupón no existe.', "That coupon doesn't exist.", 'Esse cupom não existe.')
      : q.error === 'soldOut' ? tr(lang, 'Ya no quedan lugares de Fundador en Paraguay.', 'No Founding spots left in Paraguay.', 'Não há mais vagas de Fundador no Paraguai.') : '';

  if (done) {
    return (
      <div className={`${card} p-6 max-w-lg`}>
        <Pill tone="ok">{tr(lang, 'Pago recibido', 'Payment received', 'Pagamento recebido')}</Pill>
        <h1 className="mt-3 text-[26px] font-bold tracking-head leading-tight">{tr(lang, `Listo, tu plan ${plan.name} está activo`, `Done, your ${plan.name} plan is active`, `Pronto, seu plano ${plan.name} está ativo`)}</h1>
        <p className="mt-2 text-[14px] text-ink/60">{method === 'card'
          ? tr(lang, `Cobramos ${usd(q.today)} hoy. Te enviamos el comprobante por email.`, `We charged ${usd(q.today)} today. The receipt is on its way by email.`, `Cobramos ${usd(q.today)} hoje. Enviamos o comprovante por e-mail.`)
          : tr(lang, `Te enviamos la factura por ${usd(q.today)} para pagar por transferencia. El plan se activa cuando llega el pago.`, `We sent you the ${usd(q.today)} invoice to pay by bank transfer. The plan turns on when the payment arrives.`, `Enviamos a fatura de ${usd(q.today)} para pagar por transferência. O plano é ativado quando o pagamento chegar.`)}</p>
        <p className="mt-2 text-[12px] text-ink/45">{tr(lang, 'Pantalla de prueba: no se hizo ningún cobro.', 'Test screen: nothing was charged.', 'Tela de teste: nada foi cobrado.')}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/cuenta/desarrollador/proyectos/nuevo" className={btnPrimary}>{tr(lang, 'Cargar un proyecto', 'Add a project', 'Cadastrar um projeto')}</Link>
          <button onClick={() => setDone(false)} className={btnGhost}>{tr(lang, 'Volver', 'Back', 'Voltar')}</button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHead title={tr(lang, 'Plan y pago', 'Plan & payment', 'Plano e pagamento')} sub={tr(lang, 'Todos los precios en dólares estadounidenses (US$).', 'All prices in US dollars (US$).', 'Todos os preços em dólares americanos (US$).')} />

      {/* Plans */}
      <div className="grid md:grid-cols-3 gap-4 mb-7">
        {PLANS.map((p) => {
          const on = p.code === planCode;
          return (
            <div key={p.code} className={`${card} p-5 flex flex-col ${on ? 'border-ink border-2 shadow-hard-sm' : ''} ${p.comingSoon ? 'opacity-60' : ''}`}>
              <div className="flex items-center justify-between gap-2 min-h-[24px]">
                <span className="font-bold text-[18px] tracking-head">{p.name}</span>
                {p.popular && <Pill tone="dark">{tr(lang, 'Más elegido', 'Most chosen', 'Mais escolhido')}</Pill>}
                {p.comingSoon && <Pill>{tr(lang, 'Próximamente', 'Coming soon', 'Em breve')}</Pill>}
              </div>
              <div className="mt-2"><span className="text-[28px] font-bold tracking-head">US${p.priceUsd}</span><span className="text-[13px] text-ink/55"> /{tr(lang, 'mes', 'month', 'mês')}</span></div>
              <div className="text-[12px] text-ink/55">{tr(lang, `Permanencia mínima: ${p.minMonths} ${p.minMonths === 1 ? 'mes' : 'meses'}`, `Minimum term: ${p.minMonths} ${p.minMonths === 1 ? 'month' : 'months'}`, `Permanência mínima: ${p.minMonths} ${p.minMonths === 1 ? 'mês' : 'meses'}`)}</div>
              <ul className="mt-3 text-[13px] text-ink/70 grid gap-1">
                <li>{p.maxProjects} {tr(lang, p.maxProjects === 1 ? 'proyecto' : 'proyectos', p.maxProjects === 1 ? 'project' : 'projects', p.maxProjects === 1 ? 'projeto' : 'projetos')} · {p.maxUnits} {tr(lang, 'unidades c/u', 'units each', 'unidades cada')}</li>
                <li>{p.maxWhatsapp} WhatsApp{p.zones ? ` · ${p.zones} ${tr(lang, p.zones === 1 ? 'zona patrocinada' : 'zonas patrocinadas', p.zones === 1 ? 'sponsored zone' : 'sponsored zones', p.zones === 1 ? 'zona patrocinada' : 'zonas patrocinadas')}` : ''}</li>
              </ul>
              <ul className="mt-3 pt-3 border-t border-ink/10 text-[13px] text-ink/70 grid gap-1.5 flex-1">
                {p.perks.map((x) => <li key={x} className="flex gap-2"><span className="text-ink/35">–</span><span>{x}</span></li>)}
              </ul>
              <button disabled={p.comingSoon} onClick={() => setPlanCode(p.code)} className={`mt-4 ${on ? btnPrimary : btnGhost}`}>
                {p.comingSoon ? tr(lang, 'Próximamente', 'Coming soon', 'Em breve') : on ? tr(lang, 'Elegido', 'Selected', 'Escolhido') : tr(lang, 'Elegir', 'Choose', 'Escolher')}
              </button>
            </div>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-[1fr_380px] gap-5 items-start">
        <div className="grid gap-5">
          {/* Term */}
          <div className={`${card} p-5`}>
            <div className={`${eyebrow} mb-3`}>{tr(lang, 'Plazo', 'Term', 'Prazo')}</div>
            <div className="grid grid-cols-3 gap-2">
              {PREPAY.map((p) => (
                <button key={p.months} onClick={() => setMonths(p.months)} className={`rounded-input border px-2 py-3 text-center ${months === p.months ? 'border-ink bg-ink text-paper' : 'border-ink/20 hover:bg-ink/5'}`}>
                  <div className="text-[14px] font-semibold">{termLabel(lang, p)}</div>
                  <div className={`text-[12px] ${months === p.months ? 'text-paper/70' : 'text-ink/50'}`}>{p.pct ? `−${p.pct}%` : tr(lang, 'sin descuento', 'no discount', 'sem desconto')}</div>
                </button>
              ))}
            </div>
            <p className="mt-2.5 text-[12px] text-ink/50">{tr(lang, 'Se cobra mes a mes; el plazo es tu compromiso y define el descuento.', 'Charged month by month; the term is your commitment and sets the discount.', 'Cobrado mês a mês; o prazo é o seu compromisso e define o desconto.')}</p>
          </div>

          {/* Coupon */}
          <div className={`${card} p-5`}>
            <div className={`${eyebrow} mb-3`}>{tr(lang, 'Cupón', 'Coupon', 'Cupom')}</div>
            <form onSubmit={(e) => { e.preventDefault(); setCoupon(couponText); }} className="flex gap-2">
              <input className={`${input} uppercase`} value={couponText} onChange={(e) => setCouponText(e.target.value)} placeholder="FUNDADOR" />
              <button type="submit" className={btnGhost}>{tr(lang, 'Aplicar', 'Apply', 'Aplicar')}</button>
            </form>
            {coupon && q.coupon && <p className="mt-2 text-[13px] text-[#24533a]">{tr(lang, `${FOUNDING.code} aplicado: ${FOUNDING.pct}% los primeros ${FOUNDING.months} meses.`, `${FOUNDING.code} applied: ${FOUNDING.pct}% off the first ${FOUNDING.months} months.`, `${FOUNDING.code} aplicado: ${FOUNDING.pct}% nos primeiros ${FOUNDING.months} meses.`)}</p>}
            {coupon && couponErr && <p className="mt-2 text-[13px] text-[#8a2c22]">{couponErr}</p>}
            <p className="mt-2.5 text-[12px] text-ink/50">{tr(lang,
              `Cupón ${FOUNDING.code}: ${FOUNDING.pct}% de descuento los primeros ${FOUNDING.months} meses, con plazo de ${FOUNDING.minTerm} meses o más. Quedan ${left} de ${FOUNDING.perCountry} lugares en Paraguay.`,
              `Coupon ${FOUNDING.code}: ${FOUNDING.pct}% off the first ${FOUNDING.months} months, on a term of ${FOUNDING.minTerm} months or more. ${left} of ${FOUNDING.perCountry} spots left in Paraguay.`,
              `Cupom ${FOUNDING.code}: ${FOUNDING.pct}% de desconto nos primeiros ${FOUNDING.months} meses, com prazo de ${FOUNDING.minTerm} meses ou mais. Restam ${left} de ${FOUNDING.perCountry} vagas no Paraguai.`)}</p>
          </div>

          {/* Payment method */}
          <div className={`${card} p-5`}>
            <div className={`${eyebrow} mb-3`}>{tr(lang, 'Forma de pago', 'Payment method', 'Forma de pagamento')}</div>
            <div className="grid gap-2 mb-4">
              {[['card', tr(lang, 'Tarjeta de crédito o débito', 'Credit or debit card', 'Cartão de crédito ou débito')], ['invoice', tr(lang, 'Pedir factura para transferencia bancaria', 'Request an invoice for bank transfer', 'Pedir fatura para transferência bancária')]].map(([k, t]) => (
                <label key={k} className={`flex items-center gap-3 rounded-input border px-3.5 py-3 cursor-pointer text-[14px] ${method === k ? 'border-ink' : 'border-ink/20'}`}>
                  <input type="radio" name="method" checked={method === k} onChange={() => setMethod(k)} className="accent-[#111]" />{t}
                </label>
              ))}
            </div>
            {method === 'card' ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2"><label className={label}>{tr(lang, 'Nombre en la tarjeta', 'Name on card', 'Nome no cartão')}</label><input className={input} value={cardF.name} onChange={(e) => setCardF({ ...cardF, name: e.target.value })} autoComplete="off" /></div>
                <div className="col-span-2"><label className={label}>{tr(lang, 'Número', 'Number', 'Número')}</label><input className={input} inputMode="numeric" placeholder="4242 4242 4242 4242" value={cardF.number} onChange={(e) => setCardF({ ...cardF, number: e.target.value })} autoComplete="off" /></div>
                <div><label className={label}>{tr(lang, 'Vence', 'Expiry', 'Validade')}</label><input className={input} placeholder="MM/AA" value={cardF.exp} onChange={(e) => setCardF({ ...cardF, exp: e.target.value })} autoComplete="off" /></div>
                <div><label className={label}>CVC</label><input className={input} inputMode="numeric" placeholder="123" value={cardF.cvc} onChange={(e) => setCardF({ ...cardF, cvc: e.target.value })} autoComplete="off" /></div>
                <p className="col-span-2 text-[12px] text-ink/45">{tr(lang, 'Formulario de prueba: no se guarda ni se envía.', 'Test form: nothing is saved or sent.', 'Formulário de teste: nada é salvo ou enviado.')}</p>
              </div>
            ) : (
              <p className="text-[13px] text-ink/60">{tr(lang, 'Te enviamos una factura en US$ a tu email con los datos bancarios. El plan se activa cuando se acredita la transferencia.', 'We email you a US$ invoice with the bank details. The plan turns on when the transfer clears.', 'Enviamos uma fatura em US$ para seu e-mail com os dados bancários. O plano é ativado quando a transferência for creditada.')}</p>
            )}
          </div>
        </div>

        {/* Order summary */}
        <div className={`${card} p-5 lg:sticky lg:top-6`}>
          <div className={`${eyebrow} mb-3`}>{tr(lang, 'Resumen', 'Summary', 'Resumo')}</div>
          <div className="flex justify-between text-[14px]"><span>{plan.name} · {termLabel(lang, prepay)}</span><span>{usd(plan.priceUsd)}/{tr(lang, 'mes', 'mo', 'mês')}</span></div>
          {prepay.pct > 0 && <div className="flex justify-between text-[13px] text-ink/60 mt-1.5"><span>{tr(lang, `Descuento por plazo −${prepay.pct}%`, `Term discount −${prepay.pct}%`, `Desconto por prazo −${prepay.pct}%`)}</span><span>−{usd(plan.priceUsd - q.termPrice)}/{tr(lang, 'mes', 'mo', 'mês')}</span></div>}
          {q.coupon && <div className="flex justify-between text-[13px] text-ink/60 mt-1.5"><span>{tr(lang, `${FOUNDING.code} −${FOUNDING.pct}% (meses 1 a ${FOUNDING.months})`, `${FOUNDING.code} −${FOUNDING.pct}% (months 1 to ${FOUNDING.months})`, `${FOUNDING.code} −${FOUNDING.pct}% (meses 1 a ${FOUNDING.months})`)}</span><span>−{usd(plan.priceUsd - q.couponPrice)}/{tr(lang, 'mes', 'mo', 'mês')}</span></div>}

          <div className="mt-4 pt-3 border-t border-ink/10">
            <div className="text-[12px] text-ink/50 mb-1.5">{tr(lang, `Cobro mes a mes (${q.commitMonths} meses de compromiso)`, `Monthly charges (${q.commitMonths}-month commitment)`, `Cobrança mês a mês (${q.commitMonths} meses de compromisso)`)}</div>
            {scheduleRanges(q.schedule).map((r) => (
              <div key={r.from} className="flex justify-between text-[13px] py-0.5">
                <span className="text-ink/70">{r.from === r.to ? tr(lang, `Mes ${r.from}`, `Month ${r.from}`, `Mês ${r.from}`) : tr(lang, `Meses ${r.from} a ${r.to}`, `Months ${r.from} to ${r.to}`, `Meses ${r.from} a ${r.to}`)}</span>
                <span className="font-mono">{usd(r.amount)} {r.to > r.from ? tr(lang, 'c/u', 'each', 'cada') : ''}</span>
              </div>
            ))}
            <div className="flex justify-between text-[12px] text-ink/50 mt-1"><span>{tr(lang, 'Total del compromiso', 'Commitment total', 'Total do compromisso')}</span><span className="font-mono">{usd(q.total)}</span></div>
          </div>

          <div className="mt-4 pt-3 border-t border-ink/10 flex items-baseline justify-between">
            <span className="font-semibold">{tr(lang, 'Hoy pagás', 'You pay today', 'Você paga hoje')}</span>
            <span className="text-[26px] font-bold tracking-head">{q.valid ? usd(q.today) : '—'}</span>
          </div>
          {!q.valid && <p className="mt-2 text-[12px] text-[#8a2c22]">{couponErr || tr(lang, 'Este plan todavía no está disponible.', "This plan isn't available yet.", 'Este plano ainda não está disponível.')}</p>}
          <button disabled={!q.valid} onClick={() => setDone(true)} className={`${btnPrimary} w-full mt-4`}>{method === 'card' ? tr(lang, 'Pagar', 'Pay', 'Pagar') : tr(lang, 'Pedir factura', 'Request invoice', 'Pedir fatura')}</button>
          <p className="mt-3 text-[11px] text-ink/45">{tr(lang, 'Todos los precios en dólares estadounidenses (US$).', 'All prices in US dollars (US$).', 'Todos os preços em dólares americanos (US$).')}</p>
        </div>
      </div>
    </div>
  );
}
