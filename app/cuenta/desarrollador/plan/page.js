'use client';
// /cuenta/desarrollador/plan: plans, term, FUNDADOR coupon, order summary in US$ and payment
// (card via Stripe, or a bank-transfer invoice the team sends). Prices, terms and the coupon come
// from the admin config (dev_package_config); the maths is lib/devPricing.js quote — e.g. Destacado,
// 6-month term, FUNDADOR → months 1-3 US$199.50 ("Hoy pagás"), months 4-6 US$359.10. The server
// recomputes the same quote and refuses anything else (FUNDADOR used up / no 6-month term).
import { useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { COUNTRY } from '@/lib/country';
import { quote, scheduleRanges, usd } from '@/lib/devPricing';
import { card, btnPrimary, btnGhost, input, label, eyebrow, Pill, PageHead, useDeveloper, api, ERR, fmtDate } from '@/components/developer/DevUi';
import DevCardPayment from '@/components/developer/DevCardPayment';

const termLabel = (lang, p) => (p.months === 1 ? tr(lang, 'Mensual', 'Monthly', 'Mensal') : tr(lang, `${p.months} meses`, `${p.months} months`, `${p.months} meses`));
const perks = (lang, p) => [
  tr(lang, 'Página del proyecto', 'Project page', 'Página do projeto'),
  tr(lang, 'Todas las unidades en el buscador y el mapa', 'All units in search and on the map', 'Todas as unidades na busca e no mapa'),
  tr(lang, 'Sello «Nuevo Proyecto»', '"New Development" badge', 'Selo «Novo Projeto»'),
  tr(lang, 'Consultas por WhatsApp', 'WhatsApp enquiries', 'Consultas pelo WhatsApp'),
  ...(p.logoPin ? [tr(lang, 'Pin con tu logo en el mapa', 'Logo pin on the map', 'Pin com seu logo no mapa')] : []),
  ...(p.zones ? [tr(lang, `Top 3 «Patrocinado» en ${p.zones} ${p.zones === 1 ? 'zona' : 'zonas'}`, `Top 3 "Sponsored" in ${p.zones} ${p.zones === 1 ? 'zone' : 'zones'}`, `Top 3 «Patrocinado» em ${p.zones} ${p.zones === 1 ? 'zona' : 'zonas'}`)] : []),
  ...(p.nearbyBox ? [tr(lang, `«Proyectos nuevos cerca» en avisos de reventa (${p.nearbyKm} km)`, `"New developments nearby" on resale listings (${p.nearbyKm} km)`, `«Lançamentos perto» em anúncios de revenda (${p.nearbyKm} km)`)] : []),
];

export default function PlanPage() {
  const [lang] = useLang();
  const { loading, data, error, reload } = useDeveloper();
  if (loading) return <div className="text-ink/40 font-mono text-[13px]">…</div>;
  if (error || !data) return <div className={`${card} p-6 text-[14px] text-ink/65`}>{ERR(lang, error)}</div>;
  if (data.developer?.status !== 'approved') {
    return <div className={`${card} p-6 max-w-md text-[14px] text-ink/65`}>{ERR(lang, 'not_approved')} <Link href="/cuenta/desarrollador" className="underline font-semibold">{tr(lang, 'Ver estado', 'See status', 'Ver status')}</Link></div>;
  }
  const sub = data.subscription;
  if (sub && ['active', 'past_due', 'canceling'].includes(sub.status)) return <CurrentPlan lang={lang} data={data} />;
  return <Checkout lang={lang} data={data} onDone={reload} />;
}

function CurrentPlan({ lang, data }) {
  const { subscription: sub, plan } = data;
  return (
    <div className={`${card} p-6 max-w-lg`}>
      <Pill tone={sub.status === 'active' ? 'ok' : 'warn'}>{sub.status === 'active' ? tr(lang, 'Activo', 'Active', 'Ativo') : sub.status === 'past_due' ? tr(lang, 'Pago pendiente', 'Payment due', 'Pagamento pendente') : tr(lang, 'Termina al fin del período', 'Ends at period end', 'Termina no fim do período')}</Pill>
      <h1 className="mt-3 text-[26px] font-bold tracking-head leading-tight">{tr(lang, `Tu plan ${plan?.name || ''}`, `Your ${plan?.name || ''} plan`, `Seu plano ${plan?.name || ''}`)}</h1>
      <p className="mt-2 text-[14px] text-ink/60">{tr(lang, 'Período actual hasta el', 'Current period until', 'Período atual até')} {fmtDate(lang, sub.current_period_end)} · {tr(lang, 'plazo mínimo hasta el', 'minimum term until', 'prazo mínimo até')} {fmtDate(lang, sub.commitment_end)}.</p>
      <p className="mt-2 text-[13px] text-ink/55">{tr(lang, 'Para cambiar de plan escribinos: lo hacemos sin perder tus proyectos.', 'To change plan, write to us: we do it without losing your projects.', 'Para mudar de plano, escreva para nós: fazemos sem perder seus projetos.')}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href="/cuenta/desarrollador/facturacion" className={btnPrimary}>{tr(lang, 'Facturación', 'Billing', 'Faturamento')}</Link>
        <Link href="/cuenta/desarrollador/proyectos" className={btnGhost}>{tr(lang, 'Mis proyectos', 'My projects', 'Meus projetos')}</Link>
      </div>
    </div>
  );
}

function Checkout({ lang, data, onDone }) {
  const PLANS = data.config.plans.filter((p) => p.active || p.comingSoon);
  const PREPAY = data.config.prepay;
  const FOUNDING = data.founding;   // { code, pct, months, minTerm, perCountry, used, left, active }
  const pending = data.subscription?.status === 'incomplete' ? data.subscription : null;
  const [planCode, setPlanCode] = useState(pending?.plan_code || 'destacado');
  const [months, setMonths] = useState(pending?.term_months || 6);
  const [couponText, setCouponText] = useState(pending?.coupon_code || '');
  const [coupon, setCoupon] = useState(pending?.coupon_code || '');
  const [method, setMethod] = useState('card');
  const [zone, setZone] = useState(pending?.zone || '');
  const [zoneCity, setZoneCity] = useState(pending?.zone_city || COUNTRY.cities?.[0]?.name || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pay, setPay] = useState(null);      // { clientSecret, amount }
  const [done, setDone] = useState(null);    // 'card' | 'bank'

  const plan = PLANS.find((p) => p.code === planCode) || PLANS[0];
  const prepay = PREPAY.find((p) => p.months === months) || PREPAY[0];
  const q = quote(plan, prepay, coupon, FOUNDING.active ? FOUNDING : null);
  const country = COUNTRY.name;
  const couponErr = q.error === 'needsTerm' ? tr(lang, `El cupón ${FOUNDING.code} necesita un plazo de ${FOUNDING.minTerm} meses o más. Elegí 6 o 12 meses.`, `Coupon ${FOUNDING.code} needs a term of ${FOUNDING.minTerm} months or more. Pick 6 or 12 months.`, `O cupom ${FOUNDING.code} exige um prazo de ${FOUNDING.minTerm} meses ou mais. Escolha 6 ou 12 meses.`)
    : q.error === 'unknown' ? tr(lang, 'Ese cupón no existe.', "That coupon doesn't exist.", 'Esse cupom não existe.')
      : q.error === 'soldOut' ? tr(lang, `Ya no quedan lugares de Fundador en ${country}.`, `No Founding spots left in ${country}.`, `Não há mais vagas de Fundador em ${country}.`) : '';

  const start = async () => {
    if (plan.zones > 0 && !zone.trim()) { setErr(ERR(lang, 'zone_required')); return; }
    setBusy(true); setErr('');
    const r = await api('/api/developer/checkout', { method: 'POST', body: { plan: plan.code, months: prepay.months, coupon, method, zone, zoneCity } });
    setBusy(false);
    if (!r.ok) {
      const m = { soldOut: couponErr || tr(lang, 'Ya no quedan lugares de Fundador.', 'No Founding spots left.', 'Não há mais vagas.'), needsTerm: couponErr, unknown: couponErr, already_used: tr(lang, 'Ya usaste el cupón Fundador.', 'You already used the Founding coupon.', 'Você já usou o cupom Fundador.'), already_subscribed: tr(lang, 'Ya tenés un plan activo.', 'You already have an active plan.', 'Você já tem um plano ativo.') }[r.error];
      setErr(m || ERR(lang, r.error, r)); return;
    }
    if (r.method === 'bank') { setDone('bank'); return; }
    setPay({ clientSecret: r.clientSecret, amount: r.amountDue });
  };

  if (done) {
    return (
      <div className={`${card} p-6 max-w-lg`}>
        <Pill tone="ok">{done === 'card' ? tr(lang, 'Pago recibido', 'Payment received', 'Pagamento recebido') : tr(lang, 'Factura pedida', 'Invoice requested', 'Fatura solicitada')}</Pill>
        <h1 className="mt-3 text-[26px] font-bold tracking-head leading-tight">{done === 'card' ? tr(lang, `Listo, tu plan ${plan.name} está activo`, `Done, your ${plan.name} plan is active`, `Pronto, seu plano ${plan.name} está ativo`) : tr(lang, 'Te enviamos la factura', 'We will send you the invoice', 'Enviaremos a fatura')}</h1>
        <p className="mt-2 text-[14px] text-ink/60">{done === 'card'
          ? tr(lang, `Cobramos ${usd(q.today)} hoy. El comprobante está en Facturación.`, `We charged ${usd(q.today)} today. The receipt is in Billing.`, `Cobramos ${usd(q.today)} hoje. O comprovante está em Faturamento.`)
          : tr(lang, `El equipo te envía por email una factura de ${usd(q.today)} en US$ para pagar por transferencia. El plan se activa cuando se acredita el pago.`, `The team emails you a ${usd(q.today)} US$ invoice to pay by bank transfer. The plan turns on when the payment clears.`, `A equipe envia por e-mail uma fatura de ${usd(q.today)} em US$ para pagar por transferência. O plano é ativado quando o pagamento for creditado.`)}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/cuenta/desarrollador/proyectos/nuevo" className={btnPrimary}>{tr(lang, 'Cargar un proyecto', 'Add a project', 'Cadastrar um projeto')}</Link>
          <button onClick={onDone} className={btnGhost}>{tr(lang, 'Volver', 'Back', 'Voltar')}</button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHead title={tr(lang, 'Plan y pago', 'Plan & payment', 'Plano e pagamento')} sub={tr(lang, 'Todos los precios en dólares estadounidenses (US$).', 'All prices in US dollars (US$).', 'Todos os preços em dólares americanos (US$).')} />
      {pending && (
        <div className="mb-5 max-w-3xl rounded-input border border-[#e7cf9f] bg-[#f6ead2] px-4 py-3 text-[13.5px] text-[#7a5413]">
          {pending.payment_method === 'bank'
            ? tr(lang, 'Pediste pagar por transferencia: el equipo te envía la factura. Podés elegir pagar con tarjeta acá si preferís.', 'You asked to pay by bank transfer: the team sends you the invoice. You can pay by card here instead.', 'Você pediu para pagar por transferência: a equipe envia a fatura. Pode pagar com cartão aqui se preferir.')
            : tr(lang, 'Tu pago anterior no se terminó. Podés intentarlo de nuevo.', "Your previous payment wasn't finished. You can try again.", 'Seu pagamento anterior não foi concluído. Tente de novo.')}
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-4 mb-7">
        {PLANS.map((p) => {
          const on = p.code === planCode;
          const soon = p.comingSoon || !p.active;
          return (
            <div key={p.code} className={`${card} p-5 flex flex-col ${on ? 'border-ink border-2 shadow-hard-sm' : ''} ${soon ? 'opacity-60' : ''}`}>
              <div className="flex items-center justify-between gap-2 min-h-[24px]">
                <span className="font-bold text-[18px] tracking-head">{p.name}</span>
                {p.code === 'destacado' && !soon && <Pill tone="dark">{tr(lang, 'Más elegido', 'Most chosen', 'Mais escolhido')}</Pill>}
                {soon && <Pill>{tr(lang, 'Próximamente', 'Coming soon', 'Em breve')}</Pill>}
              </div>
              <div className="mt-2"><span className="text-[28px] font-bold tracking-head">US${p.priceUsd}</span><span className="text-[13px] text-ink/55"> /{tr(lang, 'mes', 'month', 'mês')}</span></div>
              <div className="text-[12px] text-ink/55">{tr(lang, `Permanencia mínima: ${p.minMonths} ${p.minMonths === 1 ? 'mes' : 'meses'}`, `Minimum term: ${p.minMonths} ${p.minMonths === 1 ? 'month' : 'months'}`, `Permanência mínima: ${p.minMonths} ${p.minMonths === 1 ? 'mês' : 'meses'}`)}</div>
              <ul className="mt-3 text-[13px] text-ink/70 grid gap-1">
                <li>{p.maxProjects} {tr(lang, p.maxProjects === 1 ? 'proyecto' : 'proyectos', p.maxProjects === 1 ? 'project' : 'projects', p.maxProjects === 1 ? 'projeto' : 'projetos')} · {p.maxUnits} {tr(lang, 'unidades c/u', 'units each', 'unidades cada')}</li>
                <li>{p.maxWhatsapp} WhatsApp</li>
              </ul>
              <ul className="mt-3 pt-3 border-t border-ink/10 text-[13px] text-ink/70 grid gap-1.5 flex-1">
                {perks(lang, p).map((x) => <li key={x} className="flex gap-2"><span className="text-ink/35">–</span><span>{x}</span></li>)}
              </ul>
              <button disabled={soon || !!pay} onClick={() => setPlanCode(p.code)} className={`mt-4 ${on ? btnPrimary : btnGhost}`}>
                {soon ? tr(lang, 'Próximamente', 'Coming soon', 'Em breve') : on ? tr(lang, 'Elegido', 'Selected', 'Escolhido') : tr(lang, 'Elegir', 'Choose', 'Escolher')}
              </button>
            </div>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-[1fr_380px] gap-5 items-start">
        <div className="grid gap-5">
          <div className={`${card} p-5`}>
            <div className={`${eyebrow} mb-3`}>{tr(lang, 'Plazo', 'Term', 'Prazo')}</div>
            <div className="grid grid-cols-3 gap-2">
              {PREPAY.map((p) => (
                <button key={p.months} disabled={!!pay} onClick={() => setMonths(p.months)} className={`rounded-input border px-2 py-3 text-center ${months === p.months ? 'border-ink bg-ink text-paper' : 'border-ink/20 hover:bg-ink/5'}`}>
                  <div className="text-[14px] font-semibold">{termLabel(lang, p)}</div>
                  <div className={`text-[12px] ${months === p.months ? 'text-paper/70' : 'text-ink/50'}`}>{p.pct ? `−${p.pct}%` : tr(lang, 'sin descuento', 'no discount', 'sem desconto')}</div>
                </button>
              ))}
            </div>
            <p className="mt-2.5 text-[12px] text-ink/50">{tr(lang, 'Se cobra mes a mes; el plazo es tu compromiso y define el descuento.', 'Charged month by month; the term is your commitment and sets the discount.', 'Cobrado mês a mês; o prazo é o seu compromisso e define o desconto.')}</p>
          </div>

          {plan.zones > 0 && (
            <div className={`${card} p-5`}>
              <div className={`${eyebrow} mb-3`}>{tr(lang, 'Zona patrocinada', 'Sponsored zone', 'Zona patrocinada')}</div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div><label className={label}>{tr(lang, 'Ciudad', 'City', 'Cidade')}</label><select disabled={!!pay} className={input} value={zoneCity} onChange={(e) => setZoneCity(e.target.value)}>{(COUNTRY.cities || []).map((c) => <option key={c.slug}>{c.name}</option>)}</select></div>
                <div><label className={label}>{tr(lang, 'Barrio o zona', 'Neighbourhood or area', 'Bairro ou zona')}</label><input disabled={!!pay} className={input} value={zone} onChange={(e) => setZone(e.target.value)} placeholder="Villa Morra" /></div>
              </div>
              <p className="mt-2.5 text-[12px] text-ink/50">{tr(lang, 'Cuando alguien busca esa zona, tus proyectos salen entre los 3 primeros como «Patrocinado».', 'When someone searches that zone, your projects show in the top 3 as "Sponsored".', 'Quando alguém busca essa zona, seus projetos aparecem entre os 3 primeiros como «Patrocinado».')}</p>
            </div>
          )}

          <div className={`${card} p-5`}>
            <div className={`${eyebrow} mb-3`}>{tr(lang, 'Cupón', 'Coupon', 'Cupom')}</div>
            <form onSubmit={(e) => { e.preventDefault(); setCoupon(couponText.trim().toUpperCase()); }} className="flex gap-2">
              <input disabled={!!pay} className={`${input} uppercase`} value={couponText} onChange={(e) => setCouponText(e.target.value)} placeholder={FOUNDING.code} />
              <button type="submit" disabled={!!pay} className={btnGhost}>{tr(lang, 'Aplicar', 'Apply', 'Aplicar')}</button>
            </form>
            {coupon && q.coupon && <p className="mt-2 text-[13px] text-[#24533a]">{tr(lang, `${FOUNDING.code} aplicado: ${FOUNDING.pct}% los primeros ${FOUNDING.months} meses.`, `${FOUNDING.code} applied: ${FOUNDING.pct}% off the first ${FOUNDING.months} months.`, `${FOUNDING.code} aplicado: ${FOUNDING.pct}% nos primeiros ${FOUNDING.months} meses.`)}</p>}
            {coupon && couponErr && <p className="mt-2 text-[13px] text-[#8a2c22]">{couponErr}</p>}
            {FOUNDING.active && <p className="mt-2.5 text-[12px] text-ink/50">{tr(lang,
              `Cupón ${FOUNDING.code}: ${FOUNDING.pct}% de descuento los primeros ${FOUNDING.months} meses, con plazo de ${FOUNDING.minTerm} meses o más. Quedan ${FOUNDING.left} de ${FOUNDING.perCountry} lugares en ${country}.`,
              `Coupon ${FOUNDING.code}: ${FOUNDING.pct}% off the first ${FOUNDING.months} months, on a term of ${FOUNDING.minTerm} months or more. ${FOUNDING.left} of ${FOUNDING.perCountry} spots left in ${country}.`,
              `Cupom ${FOUNDING.code}: ${FOUNDING.pct}% de desconto nos primeiros ${FOUNDING.months} meses, com prazo de ${FOUNDING.minTerm} meses ou mais. Restam ${FOUNDING.left} de ${FOUNDING.perCountry} vagas em ${country}.`)}</p>}
          </div>

          <div className={`${card} p-5`}>
            <div className={`${eyebrow} mb-3`}>{tr(lang, 'Forma de pago', 'Payment method', 'Forma de pagamento')}</div>
            {pay ? (
              <DevCardPayment lang={lang} clientSecret={pay.clientSecret} amount={pay.amount} onPaid={() => setDone('card')} />
            ) : (
              <div className="grid gap-2">
                {[['card', tr(lang, 'Tarjeta de crédito o débito', 'Credit or debit card', 'Cartão de crédito ou débito')], ['bank', tr(lang, 'Pedir factura para transferencia bancaria', 'Request an invoice for bank transfer', 'Pedir fatura para transferência bancária')]].map(([k, t]) => (
                  <label key={k} className={`flex items-center gap-3 rounded-input border px-3.5 py-3 cursor-pointer text-[14px] ${method === k ? 'border-ink' : 'border-ink/20'}`}>
                    <input type="radio" name="method" checked={method === k} onChange={() => setMethod(k)} className="accent-[#111]" />{t}
                  </label>
                ))}
                {method === 'bank' && <p className="text-[13px] text-ink/60">{tr(lang, 'Te enviamos una factura en US$ a tu email con los datos bancarios. El plan se activa cuando se acredita la transferencia.', 'We email you a US$ invoice with the bank details. The plan turns on when the transfer clears.', 'Enviamos uma fatura em US$ para seu e-mail com os dados bancários. O plano é ativado quando a transferência for creditada.')}</p>}
              </div>
            )}
          </div>
        </div>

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
          {err && <p className="mt-2 text-[12px] text-[#8a2c22]">{err}</p>}
          {!pay && <button disabled={!q.valid || busy} onClick={start} className={`${btnPrimary} w-full mt-4`}>{busy ? '…' : method === 'card' ? tr(lang, 'Continuar al pago', 'Continue to payment', 'Continuar para o pagamento') : tr(lang, 'Pedir factura', 'Request invoice', 'Pedir fatura')}</button>}
          <p className="mt-3 text-[11px] text-ink/45">{tr(lang, 'Todos los precios en dólares estadounidenses (US$).', 'All prices in US dollars (US$).', 'Todos os preços em dólares americanos (US$).')}</p>
        </div>
      </div>
    </div>
  );
}
