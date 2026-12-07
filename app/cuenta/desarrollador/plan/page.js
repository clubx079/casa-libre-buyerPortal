'use client';
// /cuenta/desarrollador/plan — the Plan tab.
//  • No plan yet (Roland's order: approved → choose a plan and pay → projects): plans, term, FUNDADOR
//    coupon, order summary in US$, and payment: the account's saved card first ("Visa ending 4242",
//    3-D Secure confirmed in the card form), "Use another card", or a bank-transfer invoice.
//    Prices / terms / coupon from the admin config; maths = lib/devPricing.js quote (the server
//    recomputes the same quote and refuses anything else).
//  • A plan: current plan, renewal date, minimum-term end, change plan (upgrade now with the prorated
//    difference paid today; downgrade at the end of the period, choosing which projects stay live),
//    a scheduled downgrade (undo), cancel (blocked until the minimum term ends). Every payment and
//    invoice is on the account's one Payments page (/cuenta/pagos).
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { COUNTRY } from '@/lib/country';
import { quote, scheduleRanges, usd } from '@/lib/devPricing';
import { card, btnPrimary, btnGhost, input, label, eyebrow, Pill, PageHead, Modal, useDeveloper, api, ERR, fmtDate } from '@/components/developer/DevUi';
import DevCardPayment from '@/components/developer/DevCardPayment';
import LoadingDots from '@/components/LoadingDots';

const PAID = ['active', 'past_due', 'canceling'];
const termLabel = (lang, p) => (p.months === 1 ? tr(lang, 'Mensual', 'Monthly', 'Mensal') : tr(lang, `${p.months} meses`, `${p.months} months`, `${p.months} meses`));
const projectsText = (lang, n) => `${n} ${tr(lang, n === 1 ? 'proyecto' : 'proyectos', n === 1 ? 'project' : 'projects', n === 1 ? 'projeto' : 'projetos')}`;
const perks = (lang, p) => [
  tr(lang, 'Página del proyecto en Desarrollos', 'Project page in Developments', 'Página do projeto em Lançamentos'),
  tr(lang, 'Unidades en la página del proyecto', 'Units on the project page', 'Unidades na página do projeto'),
  tr(lang, 'Consultas por WhatsApp', 'WhatsApp enquiries', 'Consultas pelo WhatsApp'),
  ...(p.logoPin ? [tr(lang, 'Pin con tu logo en el mapa', 'Logo pin on the map', 'Pin com seu logo no mapa')] : []),
  ...(p.zones ? [tr(lang, `Top 3 «Patrocinado» en ${p.zones} ${p.zones === 1 ? 'zona' : 'zonas'}`, `Top 3 "Sponsored" in ${p.zones} ${p.zones === 1 ? 'zone' : 'zones'}`, `Top 3 «Patrocinado» em ${p.zones} ${p.zones === 1 ? 'zona' : 'zonas'}`)] : []),
  ...(p.nearbyBox ? [tr(lang, `«Proyectos nuevos cerca» en avisos de reventa (${p.nearbyKm || 2} km)`, `"New developments nearby" on resale listings (${p.nearbyKm || 2} km)`, `«Lançamentos perto» em anúncios de revenda (${p.nearbyKm || 2} km)`)] : []),
];
const Note = ({ tone = 'warn', children }) => {
  const c = { warn: 'border-[#e7cf9f] bg-[#f6ead2] text-[#7a5413]', bad: 'border-[#e9c4bf] bg-[#f5dfdc] text-[#8a2c22]', ok: 'border-[#bfd8c6] bg-[#e3efe6] text-[#24533a]', neutral: 'border-ink/10 bg-bone text-ink/75' }[tone];
  return <div className={`mb-4 rounded-input border px-4 py-3 text-[13.5px] ${c}`}>{children}</div>;
};

export default function PlanPage() {
  const [lang] = useLang();
  const { loading, data, error, reload } = useDeveloper();
  const [opts, setOpts] = useState(null);
  const approved = data?.developer?.status === 'approved';
  const loadOpts = useCallback(async () => { const r = await api('/api/developer/subscription'); setOpts(r.ok ? r : { card: null, options: [], projects: [], liveProjects: 0 }); }, []);
  useEffect(() => { if (approved) loadOpts(); }, [approved, loadOpts]);
  const refresh = useCallback(() => { reload(); loadOpts(); }, [reload, loadOpts]);
  if (loading) return <LoadingDots block />;
  if (error || !data) return <div className={`${card} p-6 text-[14px] text-ink/65`}>{ERR(lang, error)}</div>;
  if (!approved) {
    return <div className={`${card} p-6 max-w-md text-[14px] text-ink/65`}>{ERR(lang, 'not_approved')} <Link href="/cuenta/desarrollador" className="underline font-semibold">{tr(lang, 'Ver estado', 'See status', 'Ver status')}</Link></div>;
  }
  const sub = data.subscription;
  if (sub && PAID.includes(sub.status)) return opts ? <ManagePlan lang={lang} data={data} opts={opts} refresh={refresh} /> : <LoadingDots block />;
  return <Checkout lang={lang} data={data} savedCard={opts?.card || null} onDone={refresh} />;
}

// ── payment choice (saved card / another card / bank) ─────────────────────────────────────
function PayChoice({ lang, savedCard, method, setMethod, cardChoice, setCardChoice, allowBank = true, disabled }) {
  const row = (key, on, onClick, text, sub) => (
    <label key={key} className={`flex items-center gap-3 rounded-input border px-3.5 py-3 cursor-pointer text-[14px] ${on ? 'border-ink' : 'border-ink/20'}`}>
      <input type="radio" disabled={disabled} checked={on} onChange={onClick} className="accent-[#111]" />
      <span className="min-w-0"><span className="block">{text}</span>{sub && <span className="block text-[12px] text-ink/50">{sub}</span>}</span>
    </label>
  );
  return (
    <div className="grid gap-2">
      {savedCard && row('saved', method === 'card' && cardChoice === 'saved', () => { setMethod('card'); setCardChoice('saved'); },
        tr(lang, `${savedCard.label || 'Tarjeta'} (terminada en ${savedCard.last4})`, `${savedCard.label || 'Card'} (ending ${savedCard.last4})`, `${savedCard.label || 'Cartão'} (final ${savedCard.last4})`),
        tr(lang, 'Tu tarjeta guardada', 'Your saved card', 'Seu cartão salvo'))}
      {row('new', method === 'card' && (cardChoice === 'new' || !savedCard), () => { setMethod('card'); setCardChoice('new'); },
        savedCard ? tr(lang, 'Usar otra tarjeta', 'Use another card', 'Usar outro cartão') : tr(lang, 'Tarjeta de crédito o débito', 'Credit or debit card', 'Cartão de crédito ou débito'),
        savedCard ? tr(lang, 'Pasa a ser tu tarjeta guardada', 'It becomes your saved card', 'Passa a ser seu cartão salvo') : tr(lang, 'Queda guardada en tu cuenta para los próximos cobros', 'It is saved to your account for the next charges', 'Fica salvo na sua conta para as próximas cobranças'))}
      {allowBank && row('bank', method === 'bank', () => setMethod('bank'), tr(lang, 'Pedir factura para transferencia bancaria', 'Request an invoice for bank transfer', 'Pedir fatura para transferência bancária'))}
      {allowBank && method === 'bank' && <p className="text-[13px] text-ink/60">{tr(lang, 'Te enviamos una factura en US$ a tu email con los datos bancarios. El plan se activa cuando se acredita la transferencia.', 'We email you a US$ invoice with the bank details. The plan turns on when the transfer clears.', 'Enviamos uma fatura em US$ para seu e-mail com os dados bancários. O plano é ativado quando a transferência for creditada.')}</p>}
    </div>
  );
}

// ── no plan yet: checkout ─────────────────────────────────────────────────────────────────
function Checkout({ lang, data, savedCard, onDone }) {
  const PLANS = data.config.plans.filter((p) => p.active || p.comingSoon);
  const PREPAY = data.config.prepay;
  const FOUNDING = data.founding;   // { code, pct, months, minTerm, perCountry, used, left, active }
  const pending = data.subscription?.status === 'incomplete' ? data.subscription : null;
  const ended = data.subscription?.status === 'canceled' ? data.subscription : null;
  const [planCode, setPlanCode] = useState(pending?.plan_code || 'destacado');
  const [months, setMonths] = useState(pending?.term_months || 6);
  const [couponText, setCouponText] = useState(pending?.coupon_code || '');
  const [coupon, setCoupon] = useState(pending?.coupon_code || '');
  const [method, setMethod] = useState('card');
  const [cardChoice, setCardChoice] = useState('saved');
  const [zone, setZone] = useState(pending?.zone || '');
  const [zoneCity, setZoneCity] = useState(pending?.zone_city || COUNTRY.cities?.[0]?.name || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pay, setPay] = useState(null);      // { mode: 'form'|'action', clientSecret, amount, card }
  const [done, setDone] = useState(null);    // 'card' | 'bank'

  const plan = PLANS.find((p) => p.code === planCode) || PLANS[0];
  const prepay = PREPAY.find((p) => p.months === months) || PREPAY[0];
  const q = quote(plan, prepay, coupon, FOUNDING.active ? FOUNDING : null);
  const country = COUNTRY.name;
  const useSaved = !!savedCard && cardChoice === 'saved';
  const couponErr = q.error === 'needsTerm' ? tr(lang, `El cupón ${FOUNDING.code} necesita un plazo de ${FOUNDING.minTerm} meses o más. Elegí 6 o 12 meses.`, `Coupon ${FOUNDING.code} needs a term of ${FOUNDING.minTerm} months or more. Pick 6 or 12 months.`, `O cupom ${FOUNDING.code} exige um prazo de ${FOUNDING.minTerm} meses ou mais. Escolha 6 ou 12 meses.`)
    : q.error === 'unknown' ? tr(lang, 'Ese cupón no existe.', "That coupon doesn't exist.", 'Esse cupom não existe.')
      : q.error === 'soldOut' ? tr(lang, `Ya no quedan lugares de Fundador en ${country}.`, `No Founding spots left in ${country}.`, `Não há mais vagas de Fundador em ${country}.`) : '';

  const start = async () => {
    if (plan.zones > 0 && !zone.trim()) { setErr(ERR(lang, 'zone_required')); return; }
    setBusy(true); setErr('');
    const r = await api('/api/developer/checkout', { method: 'POST', body: { plan: plan.code, months: prepay.months, coupon, method, zone, zoneCity, card: useSaved ? 'saved' : 'new' } });
    setBusy(false);
    if (!r.ok) {
      const m = { soldOut: couponErr || tr(lang, 'Ya no quedan lugares de Fundador.', 'No Founding spots left.', 'Não há mais vagas.'), needsTerm: couponErr, unknown: couponErr, already_used: tr(lang, 'El cupón Fundador ya se usó para esta empresa (mismo RUC).', 'The Founding coupon was already used for this company (same tax ID).', 'O cupom Fundador já foi usado para esta empresa.'), already_subscribed: tr(lang, 'Ya tenés un plan activo.', 'You already have an active plan.', 'Você já tem um plano ativo.') }[r.error];
      setErr(m || ERR(lang, r.error, r)); return;
    }
    if (r.method === 'bank') { setDone('bank'); return; }
    if (r.paid || r.processing) { setDone('card'); return; }
    if (r.requiresAction) { setPay({ mode: 'action', clientSecret: r.clientSecret, amount: r.amountDue, card: r.card }); return; }
    if (r.declined) setErr(tr(lang, `Tu tarjeta guardada no se pudo cobrar${r.message ? ` (${r.message})` : ''}. Pagá con otra tarjeta.`, `Your saved card could not be charged${r.message ? ` (${r.message})` : ''}. Pay with another card.`, `Não foi possível cobrar seu cartão salvo${r.message ? ` (${r.message})` : ''}. Pague com outro cartão.`));
    setPay({ mode: 'form', clientSecret: r.clientSecret, amount: r.amountDue });
  };

  if (done) {
    return (
      <div className={`${card} p-6 max-w-lg`}>
        <Pill tone="ok">{done === 'card' ? tr(lang, 'Pago recibido', 'Payment received', 'Pagamento recebido') : tr(lang, 'Factura pedida', 'Invoice requested', 'Fatura solicitada')}</Pill>
        <h1 className="mt-3 text-[26px] font-bold tracking-head leading-tight">{done === 'card' ? tr(lang, `Listo, tu plan ${plan.name} está activo`, `Done, your ${plan.name} plan is active`, `Pronto, seu plano ${plan.name} está ativo`) : tr(lang, 'Te enviamos la factura', 'We will send you the invoice', 'Enviaremos a fatura')}</h1>
        <p className="mt-2 text-[14px] text-ink/60">{done === 'card'
          ? tr(lang, `Cobramos ${usd(q.today)} hoy. El comprobante está en Pagos.`, `We charged ${usd(q.today)} today. The receipt is in Payments.`, `Cobramos ${usd(q.today)} hoje. O comprovante está em Pagamentos.`)
          : tr(lang, `El equipo te envía por email una factura de ${usd(q.today)} en US$ para pagar por transferencia. El plan se activa cuando se acredita el pago.`, `The team emails you a ${usd(q.today)} US$ invoice to pay by bank transfer. The plan turns on when the payment clears.`, `A equipe envia por e-mail uma fatura de ${usd(q.today)} em US$ para pagar por transferência. O plano é ativado quando o pagamento for creditado.`)}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          {done === 'card' && <Link href="/cuenta/desarrollador/proyectos/nuevo" className={btnPrimary}>{tr(lang, 'Cargar mi primer proyecto', 'Add my first project', 'Cadastrar meu primeiro projeto')}</Link>}
          <Link href="/cuenta/pagos" className={btnGhost}>{tr(lang, 'Ver mis pagos', 'See my payments', 'Ver meus pagamentos')}</Link>
          <button onClick={onDone} className={btnGhost}>{tr(lang, 'Volver', 'Back', 'Voltar')}</button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHead title={tr(lang, 'Elegí tu plan', 'Choose your plan', 'Escolha seu plano')} sub={tr(lang, 'Tu cuenta está aprobada. Elegí un plan y pagalo para cargar tus proyectos. Todos los precios en dólares estadounidenses (US$).', 'Your account is approved. Choose a plan and pay for it to add your projects. All prices in US dollars (US$).', 'Sua conta foi aprovada. Escolha um plano e pague para cadastrar seus projetos. Todos os preços em dólares americanos (US$).')} />
      {pending && (
        <Note>{pending.payment_method === 'bank'
          ? tr(lang, 'Pediste pagar por transferencia: el equipo te envía la factura. Podés elegir pagar con tarjeta acá si preferís.', 'You asked to pay by bank transfer: the team sends you the invoice. You can pay by card here instead.', 'Você pediu para pagar por transferência: a equipe envia a fatura. Pode pagar com cartão aqui se preferir.')
          : tr(lang, 'Tu pago anterior no se terminó. Podés intentarlo de nuevo.', "Your previous payment wasn't finished. You can try again.", 'Seu pagamento anterior não foi concluído. Tente de novo.')}</Note>
      )}
      {ended && <Note tone="neutral">{tr(lang, 'Tu plan anterior terminó. Tus proyectos siguen en Desarrollos sin los extras pagos; con un plan nuevo vuelven a tenerlos.', 'Your previous plan ended. Your projects stay in Developments without the paid extras; a new plan brings them back.', 'Seu plano anterior terminou. Seus projetos continuam em Lançamentos sem os extras pagos; um novo plano os traz de volta.')}</Note>}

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
                <li>{projectsText(lang, p.maxProjects)} · {p.maxUnits} {tr(lang, 'unidades c/u', 'units each', 'unidades cada')}</li>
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

          {plan.zones > 0 && <ZoneFields lang={lang} zone={zone} setZone={setZone} zoneCity={zoneCity} setZoneCity={setZoneCity} disabled={!!pay} />}

          <div className={`${card} p-5`}>
            <div className={`${eyebrow} mb-3`}>{tr(lang, 'Cupón', 'Coupon', 'Cupom')}</div>
            <form onSubmit={(e) => { e.preventDefault(); setCoupon(couponText.trim().toUpperCase()); }} className="flex gap-2">
              <input disabled={!!pay} className={`${input} uppercase`} value={couponText} onChange={(e) => setCouponText(e.target.value)} placeholder={FOUNDING.code} />
              <button type="submit" disabled={!!pay} className={btnGhost}>{tr(lang, 'Aplicar', 'Apply', 'Aplicar')}</button>
            </form>
            {coupon && q.coupon && <p className="mt-2 text-[13px] text-[#24533a]">{tr(lang, `${FOUNDING.code} aplicado: ${FOUNDING.pct}% los primeros ${FOUNDING.months} meses.`, `${FOUNDING.code} applied: ${FOUNDING.pct}% off the first ${FOUNDING.months} months.`, `${FOUNDING.code} aplicado: ${FOUNDING.pct}% nos primeiros ${FOUNDING.months} meses.`)}</p>}
            {coupon && couponErr && <p className="mt-2 text-[13px] text-[#8a2c22]">{couponErr}</p>}
            {FOUNDING.active && <p className="mt-2.5 text-[12px] text-ink/50">{tr(lang,
              `Cupón ${FOUNDING.code}: ${FOUNDING.pct}% de descuento los primeros ${FOUNDING.months} meses, con plazo de ${FOUNDING.minTerm} meses o más. Una vez por empresa (RUC). Quedan ${FOUNDING.left} de ${FOUNDING.perCountry} lugares en ${country}.`,
              `Coupon ${FOUNDING.code}: ${FOUNDING.pct}% off the first ${FOUNDING.months} months, on a term of ${FOUNDING.minTerm} months or more. Once per company (tax ID). ${FOUNDING.left} of ${FOUNDING.perCountry} spots left in ${country}.`,
              `Cupom ${FOUNDING.code}: ${FOUNDING.pct}% de desconto nos primeiros ${FOUNDING.months} meses, com prazo de ${FOUNDING.minTerm} meses ou mais. Uma vez por empresa. Restam ${FOUNDING.left} de ${FOUNDING.perCountry} vagas em ${country}.`)}</p>}
          </div>

          <div className={`${card} p-5`}>
            <div className={`${eyebrow} mb-3`}>{tr(lang, 'Forma de pago', 'Payment method', 'Forma de pagamento')}</div>
            {pay ? (
              <DevCardPayment lang={lang} mode={pay.mode} clientSecret={pay.clientSecret} amount={pay.amount} card={pay.card} onPaid={() => setDone('card')}
                onOtherCard={() => setPay({ ...pay, mode: 'form' })} />
            ) : (
              <PayChoice lang={lang} savedCard={savedCard} method={method} setMethod={setMethod} cardChoice={cardChoice} setCardChoice={setCardChoice} />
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
          {!pay && <button disabled={!q.valid || busy} onClick={start} className={`${btnPrimary} w-full mt-4`}>{busy ? <LoadingDots /> : method === 'bank' ? tr(lang, 'Pedir factura', 'Request invoice', 'Pedir fatura') : useSaved ? `${tr(lang, 'Pagar', 'Pay', 'Pagar')} ${q.valid ? usd(q.today) : ''}` : tr(lang, 'Continuar al pago', 'Continue to payment', 'Continuar para o pagamento')}</button>}
          <p className="mt-3 text-[11px] text-ink/45">{tr(lang, 'Todos los precios en dólares estadounidenses (US$).', 'All prices in US dollars (US$).', 'Todos os preços em dólares americanos (US$).')}</p>
        </div>
      </div>
    </div>
  );
}

function ZoneFields({ lang, zone, setZone, zoneCity, setZoneCity, disabled }) {
  return (
    <div className={`${card} p-5`}>
      <div className={`${eyebrow} mb-3`}>{tr(lang, 'Zona patrocinada', 'Sponsored zone', 'Zona patrocinada')}</div>
      <div className="grid sm:grid-cols-2 gap-3">
        <div><label className={label}>{tr(lang, 'Ciudad', 'City', 'Cidade')}</label><select disabled={disabled} className={input} value={zoneCity} onChange={(e) => setZoneCity(e.target.value)}>{(COUNTRY.cities || []).map((c) => <option key={c.slug}>{c.name}</option>)}</select></div>
        <div><label className={label}>{tr(lang, 'Barrio o zona', 'Neighbourhood or area', 'Bairro ou zona')}</label><input disabled={disabled} className={input} value={zone} onChange={(e) => setZone(e.target.value)} placeholder="Villa Morra" /></div>
      </div>
      <p className="mt-2.5 text-[12px] text-ink/50">{tr(lang, 'Cuando alguien busca esa zona, tus proyectos salen entre los 3 primeros como «Patrocinado». Hay lugar para 3 desarrolladores por zona.', 'When someone searches that zone, your projects show in the top 3 as "Sponsored". There is room for 3 developers per zone.', 'Quando alguém busca essa zona, seus projetos aparecem entre os 3 primeiros como «Patrocinado». Há lugar para 3 incorporadoras por zona.')}</p>
    </div>
  );
}

// ── a plan: manage it ─────────────────────────────────────────────────────────────────────
function ManagePlan({ lang, data, opts, refresh }) {
  const sub = data.subscription;
  const plan = data.plan;
  const ent = data.entitlement;
  const [cancelOpen, setCancelOpen] = useState(false);
  const [change, setChange] = useState(null);   // the option being changed to
  const [msg, setMsg] = useState(null);         // { tone, text }
  const [busy, setBusy] = useState(false);
  const allowedFrom = opts.changeAllowedFrom;
  const pending = opts.pending;
  const isBank = sub.payment_method === 'bank';
  const options = opts.options || [];

  // ?cambiar=<plan> (the "limit reached" offer) opens that plan's upgrade right away
  useEffect(() => {
    try {
      const code = new URLSearchParams(window.location.search).get('cambiar');
      const o = code && options.find((x) => x.code === code && x.upgrade && !x.upgrade.error);
      if (o && !opts.bankUpgrade) setChange(o);
    } catch { /* no window */ }
  }, [opts]);   // eslint-disable-line react-hooks/exhaustive-deps

  const cancel = async () => {
    setBusy(true);
    const r = await api('/api/developer/subscription/cancel', { method: 'POST' });
    setBusy(false); setCancelOpen(false);
    if (!r.ok) { setMsg({ tone: 'bad', text: r.error === 'min_term' ? tr(lang, `Tu plazo mínimo termina el ${fmtDate(lang, r.until)}.`, `Your minimum term ends on ${fmtDate(lang, r.until)}.`, `Seu prazo mínimo termina em ${fmtDate(lang, r.until)}.`) : ERR(lang, r.error) }); return; }
    setMsg({ tone: 'ok', text: tr(lang, `Listo: el plan termina el ${fmtDate(lang, r.until)}. Tus proyectos siguen en Desarrollos, sin los extras pagos.`, `Done: the plan ends on ${fmtDate(lang, r.until)}. Your projects stay in Developments, without the paid extras.`, `Pronto: o plano termina em ${fmtDate(lang, r.until)}. Seus projetos continuam em Lançamentos, sem os extras pagos.`) });
    refresh();
  };
  const undo = async () => {
    setBusy(true);
    const r = await api('/api/developer/subscription/undo', { method: 'POST' });
    setBusy(false);
    setMsg(r.ok ? { tone: 'ok', text: tr(lang, `Anulamos el cambio: seguís con ${plan?.name}.`, `Change undone: you stay on ${plan?.name}.`, `Mudança anulada: você continua no ${plan?.name}.`) } : { tone: 'bad', text: ERR(lang, r.error) });
    refresh();
  };

  const statusPill = sub.status === 'active' ? <Pill tone="ok">{tr(lang, 'Activo', 'Active', 'Ativo')}</Pill>
    : sub.status === 'past_due' ? <Pill tone="bad">{tr(lang, 'Pago pendiente', 'Payment due', 'Pagamento pendente')}</Pill>
      : <Pill tone="warn">{tr(lang, 'Termina al fin del período', 'Ends at period end', 'Termina no fim do período')}</Pill>;
  const bankUpName = opts.bankUpgrade ? (options.find((o) => o.code === opts.bankUpgrade.plan_code)?.name || opts.bankUpgrade.plan_code) : '';
  const rows = [
    [tr(lang, 'Precio', 'Price', 'Preço'), `${usd(sub.quote?.termPrice ?? plan?.priceUsd ?? 0)}/${tr(lang, 'mes', 'mo', 'mês')}${sub.term_months > 1 ? ` · ${tr(lang, `plazo de ${sub.term_months} meses`, `${sub.term_months}-month term`, `prazo de ${sub.term_months} meses`)}` : ''}`],
    [sub.status === 'canceling' ? tr(lang, 'Termina el', 'Ends on', 'Termina em') : tr(lang, 'Se renueva el', 'Renews on', 'Renova em'), fmtDate(lang, sub.current_period_end)],
    [tr(lang, 'Plazo mínimo hasta', 'Minimum term until', 'Prazo mínimo até'), sub.commitment_end ? fmtDate(lang, sub.commitment_end) : '—'],
    [tr(lang, 'Forma de pago', 'Payment method', 'Forma de pagamento'), isBank ? tr(lang, 'Transferencia bancaria', 'Bank transfer', 'Transferência bancária') : opts.card?.label || tr(lang, 'Tarjeta', 'Card', 'Cartão')],
    ...(sub.coupon_code ? [[tr(lang, 'Cupón', 'Coupon', 'Cupom'), sub.coupon_code]] : []),
    ...(sub.zone && plan?.zones > 0 ? [[tr(lang, 'Zona patrocinada', 'Sponsored zone', 'Zona patrocinada'), `${sub.zone}${sub.zone_city ? `, ${sub.zone_city}` : ''}`]] : []),
    [tr(lang, 'Proyectos publicados', 'Live projects', 'Projetos publicados'), `${opts.liveProjects ?? 0} / ${plan?.maxProjects ?? '—'}`],
  ];
  const others = options.filter((o) => o.kind && o.kind !== 'same');

  return (
    <div>
      <PageHead title={tr(lang, 'Tu plan', 'Your plan', 'Seu plano')} sub={tr(lang, 'Todos los precios en dólares estadounidenses (US$). Tus pagos y facturas están en Pagos.', 'All prices in US dollars (US$). Your payments and invoices are in Payments.', 'Todos os preços em dólares americanos (US$). Seus pagamentos e faturas estão em Pagamentos.')}
        action={<Link href="/cuenta/pagos" className={btnGhost}>{tr(lang, 'Ver mis pagos', 'See my payments', 'Ver meus pagamentos')}</Link>} />
      {msg && <Note tone={msg.tone}>{msg.text}</Note>}
      {sub.status === 'past_due' && ent?.until && <Note tone="bad">{tr(lang, `No pudimos cobrar tu plan. Tus extras siguen activos hasta el ${fmtDate(lang, ent.until)}; después se apagan (tus proyectos siguen en Desarrollos). Actualizá tu tarjeta en Pagos.`, `We could not charge your plan. Your extras stay on until ${fmtDate(lang, ent.until)}; then they switch off (your projects stay in Developments). Update your card in Payments.`, `Não conseguimos cobrar seu plano. Seus extras continuam até ${fmtDate(lang, ent.until)}; depois são desligados (seus projetos continuam em Lançamentos). Atualize seu cartão em Pagamentos.`)}</Note>}
      {pending && (
        <Note>
          <div>{tr(lang, `Tu plan pasa a ${pending.plan.name} el ${fmtDate(lang, pending.at)}. Hasta esa fecha seguís con ${plan?.name}.`, `Your plan changes to ${pending.plan.name} on ${fmtDate(lang, pending.at)}. Until then you keep ${plan?.name}.`, `Seu plano muda para ${pending.plan.name} em ${fmtDate(lang, pending.at)}. Até lá você continua no ${plan?.name}.`)}
            {pending.pause.length > 0 && ` ${tr(lang, `Ese día se pausan ${projectsText(lang, pending.pause.length)} (no se borran).`, `That day ${projectsText(lang, pending.pause.length)} will be paused (not deleted).`, `Nesse dia ${projectsText(lang, pending.pause.length)} serão pausados (não excluídos).`)}`}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button onClick={undo} disabled={busy} className={btnGhost}>{tr(lang, 'Anular el cambio', 'Undo the change', 'Anular a mudança')}</button>
            {pending.pause.length > 0 && <Link href="/cuenta/desarrollador/proyectos" className={btnGhost}>{tr(lang, 'Elegir qué proyectos siguen', 'Choose which projects stay', 'Escolher quais projetos ficam')}</Link>}
          </div>
        </Note>
      )}
      {opts.bankUpgrade && <Note>{tr(lang, `Pediste pasar a ${bankUpName}: el equipo te envía la factura de ${usd(Number(opts.bankUpgrade.amount_usd))}. El cambio se activa cuando se acredita la transferencia.`, `You asked to move to ${bankUpName}: the team sends you the ${usd(Number(opts.bankUpgrade.amount_usd))} invoice. The change turns on when the transfer clears.`, `Você pediu para passar para ${bankUpName}: a equipe envia a fatura de ${usd(Number(opts.bankUpgrade.amount_usd))}. A mudança é ativada quando a transferência for creditada.`)}</Note>}

      <div className="grid md:grid-cols-[1.3fr_1fr] gap-4 mb-7 items-start">
        <div className={`${card} p-5`}>
          <div className="flex flex-wrap items-center gap-2">{statusPill}{data.developer?.founding && <Pill tone="dark">{tr(lang, 'Fundador', 'Founding', 'Fundador')}</Pill>}</div>
          <h2 className="mt-3 text-[26px] font-bold tracking-head leading-tight">{plan?.name}</h2>
          <dl className="mt-3 grid gap-2.5 text-[14px]">
            {rows.map(([k, v]) => <div key={k} className="grid grid-cols-[minmax(0,160px)_1fr] gap-3"><dt className="text-ink/50">{k}</dt><dd className="min-w-0">{v}</dd></div>)}
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href="/cuenta/desarrollador/proyectos" className={btnPrimary}>{tr(lang, 'Mis proyectos', 'My projects', 'Meus projetos')}</Link>
            {['active', 'past_due'].includes(sub.status) && !sub.cancel_at_period_end && <button onClick={() => setCancelOpen(true)} className={btnGhost}>{tr(lang, 'Cancelar plan', 'Cancel plan', 'Cancelar plano')}</button>}
          </div>
        </div>
        <div className="rounded-card border border-ink/12 bg-bone p-4 text-[12px] text-ink/60 grid gap-2">
          <p><b className="text-ink/80">{tr(lang, 'Subir de plan:', 'Upgrade:', 'Subir de plano:')}</b> {tr(lang, 'es inmediato. Hoy pagás solo la diferencia por los días que quedan del mes; desde la próxima renovación, el precio nuevo.', 'it is immediate. Today you only pay the difference for the days left this month; from the next renewal, the new price.', 'é imediato. Hoje você paga só a diferença dos dias que faltam no mês; a partir da próxima renovação, o preço novo.')}</p>
          <p><b className="text-ink/80">{tr(lang, 'Bajar de plan:', 'Downgrade:', 'Descer de plano:')}</b> {tr(lang, 'se hace al final del período pagado y después del plazo mínimo. Si tenés más proyectos que los que permite el plan nuevo, elegís cuáles siguen; los otros se pausan y vuelven si subís de plan.', 'it happens at the end of the paid period, after the minimum term. If you have more projects than the new plan allows, you choose which stay; the others pause and come back if you upgrade.', 'acontece no fim do período pago, depois do prazo mínimo. Se você tiver mais projetos do que o novo plano permite, escolhe quais ficam; os outros são pausados e voltam se você subir de plano.')}</p>
          <p><b className="text-ink/80">{tr(lang, 'Si un pago falla:', 'If a payment fails:', 'Se um pagamento falhar:')}</b> {tr(lang, 'tenés 7 días para pagar (te avisamos cada día). Después se apagan los extras pagos; tus proyectos siguen en Desarrollos.', 'you have 7 days to pay (we remind you every day). Then the paid extras switch off; your projects stay in Developments.', 'você tem 7 dias para pagar (avisamos todo dia). Depois os extras pagos são desligados; seus projetos continuam em Lançamentos.')}</p>
        </div>
      </div>

      {sub.status !== 'canceling' && others.length > 0 && (
        <>
          <h2 className="text-[20px] font-bold tracking-head mb-3">{tr(lang, 'Cambiar de plan', 'Change plan', 'Mudar de plano')}</h2>
          <div className="grid md:grid-cols-3 gap-4">
            {others.map((o) => <ChangeCard key={o.code} lang={lang} o={o} pending={pending} allowedFrom={allowedFrom} isBank={isBank} bankUpgrade={opts.bankUpgrade} onPick={() => setChange(o)} />)}
          </div>
        </>
      )}

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)}>
        <h2 className="text-[20px] font-bold tracking-head">{tr(lang, 'Cancelar plan', 'Cancel plan', 'Cancelar plano')}</h2>
        {allowedFrom ? (
          <p className="mt-2 text-[14px] text-ink/65">{tr(lang,
            `Todavía no podés cancelar: tu plazo mínimo termina el ${fmtDate(lang, allowedFrom)}. Desde esa fecha podés cancelar cuando quieras y el plan termina al final del período pagado.`,
            `You can't cancel yet: your minimum term ends on ${fmtDate(lang, allowedFrom)}. From then on you can cancel any time and the plan ends at the end of the paid period.`,
            `Você ainda não pode cancelar: seu prazo mínimo termina em ${fmtDate(lang, allowedFrom)}. A partir dessa data você pode cancelar quando quiser e o plano termina no fim do período pago.`)}</p>
        ) : (
          <p className="mt-2 text-[14px] text-ink/65">{tr(lang, `Tu plan sigue hasta el ${fmtDate(lang, sub.current_period_end)}. Después tus proyectos siguen en Desarrollos, pero sin los extras pagos (zona patrocinada, pin con tu logo, proyectos cerca).`, `Your plan stays on until ${fmtDate(lang, sub.current_period_end)}. After that your projects stay in Developments, but without the paid extras (sponsored zone, logo pin, nearby projects).`, `Seu plano continua até ${fmtDate(lang, sub.current_period_end)}. Depois seus projetos continuam em Lançamentos, mas sem os extras pagos (zona patrocinada, pin com seu logo, projetos perto).`)}</p>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          {!allowedFrom && <button onClick={cancel} disabled={busy} className={btnPrimary}>{busy ? <LoadingDots /> : tr(lang, 'Sí, cancelar', 'Yes, cancel', 'Sim, cancelar')}</button>}
          <button onClick={() => setCancelOpen(false)} className={allowedFrom ? btnPrimary : btnGhost}>{allowedFrom ? tr(lang, 'Entendido', 'Got it', 'Entendi') : tr(lang, 'Volver', 'Back', 'Voltar')}</button>
        </div>
      </Modal>

      {change && <ChangePanel lang={lang} o={change} sub={sub} plan={plan} opts={opts} isBank={isBank}
        onClose={() => setChange(null)} onDone={(text) => { setChange(null); setMsg({ tone: 'ok', text }); refresh(); }} />}
    </div>
  );
}

function ChangeCard({ lang, o, pending, allowedFrom, isBank, bankUpgrade, onPick }) {
  const up = o.upgrade; const down = o.downgrade;
  let body = null; let action = null;
  if (o.comingSoon) {
    body = tr(lang, 'Llega pronto.', 'Coming soon.', 'Em breve.');
  } else if (up && !up.error) {
    body = (
      <>
        <div>{tr(lang, 'Hoy pagás', 'You pay today', 'Você paga hoje')} <b>{usd(up.due)}</b>{up.daysLeft != null ? ` ${tr(lang, `(diferencia por ${up.daysLeft} ${up.daysLeft === 1 ? 'día' : 'días'})`, `(difference for ${up.daysLeft} ${up.daysLeft === 1 ? 'day' : 'days'})`, `(diferença por ${up.daysLeft} ${up.daysLeft === 1 ? 'dia' : 'dias'})`)}` : ''}</div>
        {up.nextCharge != null && <div>{tr(lang, 'Después', 'Then', 'Depois')} {usd(up.nextCharge)}/{tr(lang, 'mes', 'mo', 'mês')}{up.foundingMonthsLeft ? ` (${tr(lang, `${up.foundingMonthsLeft} ${up.foundingMonthsLeft === 1 ? 'mes' : 'meses'} más con FUNDADOR`, `${up.foundingMonthsLeft} more ${up.foundingMonthsLeft === 1 ? 'month' : 'months'} with FUNDADOR`, `mais ${up.foundingMonthsLeft} ${up.foundingMonthsLeft === 1 ? 'mês' : 'meses'} com FUNDADOR`)})` : ''}</div>}
        {o.minMonths > 1 && up.commitmentEnd && <div>{tr(lang, `Permanencia mínima hasta el ${fmtDate(lang, up.commitmentEnd)}`, `Minimum term until ${fmtDate(lang, up.commitmentEnd)}`, `Permanência mínima até ${fmtDate(lang, up.commitmentEnd)}`)}</div>}
      </>
    );
    action = bankUpgrade
      ? <button disabled className={btnGhost}>{tr(lang, 'Factura pedida', 'Invoice requested', 'Fatura solicitada')}</button>
      : <button onClick={onPick} className={btnPrimary}>{tr(lang, `Pasar a ${o.name}`, `Move to ${o.name}`, `Passar para ${o.name}`)}</button>;
  } else if (up?.error) {
    body = ERR(lang, up.error);
  } else if (down && !down.error) {
    const isPending = pending?.plan?.code === o.code;
    body = isPending
      ? tr(lang, `Programado para el ${fmtDate(lang, pending.at)}.`, `Scheduled for ${fmtDate(lang, pending.at)}.`, `Agendado para ${fmtDate(lang, pending.at)}.`)
      : <>{tr(lang, `Empieza el ${fmtDate(lang, down.at)}, al final del período pagado.`, `Starts on ${fmtDate(lang, down.at)}, at the end of the paid period.`, `Começa em ${fmtDate(lang, down.at)}, no fim do período pago.`)}{down.pause.length > 0 && ` ${tr(lang, `Elegís qué ${o.maxProjects === 1 ? 'proyecto sigue' : `${o.maxProjects} proyectos siguen`}; los otros se pausan.`, `You choose which ${o.maxProjects === 1 ? 'project stays' : `${o.maxProjects} projects stay`}; the others pause.`, `Você escolhe ${o.maxProjects === 1 ? 'qual projeto fica' : `quais ${o.maxProjects} projetos ficam`}; os outros são pausados.`)}`}</>;
    action = isPending ? null : <button onClick={onPick} disabled={!!pending} className={btnGhost}>{tr(lang, `Bajar a ${o.name}`, `Downgrade to ${o.name}`, `Descer para ${o.name}`)}</button>;
  } else if (down?.error === 'min_term') {
    body = tr(lang, `Podés bajar a ${o.name} desde el ${fmtDate(lang, down.until || allowedFrom)} (fin de tu plazo mínimo).`, `You can move down to ${o.name} from ${fmtDate(lang, down.until || allowedFrom)} (end of your minimum term).`, `Você pode descer para ${o.name} a partir de ${fmtDate(lang, down.until || allowedFrom)} (fim do seu prazo mínimo).`);
  } else if (down?.error) {
    body = ERR(lang, down.error);
  }
  return (
    <div className={`${card} p-5 flex flex-col ${o.comingSoon ? 'opacity-60' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-[18px] tracking-head">{o.name}</span>
        {o.comingSoon ? <Pill>{tr(lang, 'Próximamente', 'Coming soon', 'Em breve')}</Pill> : o.kind === 'upgrade' ? <Pill tone="ok">{tr(lang, 'Subir', 'Upgrade', 'Subir')}</Pill> : <Pill>{tr(lang, 'Bajar', 'Downgrade', 'Descer')}</Pill>}
      </div>
      <div className="mt-1"><span className="text-[22px] font-bold tracking-head">US${o.priceUsd}</span><span className="text-[13px] text-ink/55"> /{tr(lang, 'mes', 'month', 'mês')}</span></div>
      <div className="text-[13px] text-ink/65">{projectsText(lang, o.maxProjects)} · {o.maxWhatsapp} WhatsApp{o.zones ? ` · ${tr(lang, 'zona patrocinada', 'sponsored zone', 'zona patrocinada')}` : ''}</div>
      <div className="mt-3 pt-3 border-t border-ink/10 text-[13px] text-ink/70 grid gap-1 flex-1">{body}</div>
      {action && <div className="mt-4">{action}</div>}
      {o.kind === 'upgrade' && isBank && !o.comingSoon && !bankUpgrade && <p className="mt-2 text-[11.5px] text-ink/45">{tr(lang, 'Pagás por transferencia: te enviamos la factura.', 'You pay by bank transfer: we send you the invoice.', 'Você paga por transferência: enviamos a fatura.')}</p>}
    </div>
  );
}

// Upgrade (zone + payment) or downgrade (projects that stay live) for one plan.
function ChangePanel({ lang, o, sub, plan, opts, isBank, onClose, onDone }) {
  const isUp = o.kind === 'upgrade';
  const savedCard = opts.card;
  const [zone, setZone] = useState(sub.zone || '');
  const [zoneCity, setZoneCity] = useState(sub.zone_city || COUNTRY.cities?.[0]?.name || '');
  const [method, setMethod] = useState('card');
  const [cardChoice, setCardChoice] = useState('saved');
  const live = (opts.projects || []).filter((p) => p.status === 'approved' && !p.paused);
  const [keep, setKeep] = useState(() => live.filter((p) => !(o.downgrade?.pause || []).includes(p.id)).map((p) => p.id));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pay, setPay] = useState(null);   // { mode, clientSecret, amount, card, paymentIntentId }
  const needZone = isUp && o.zones > 0;
  const up = o.upgrade || {};
  const doneUp = () => onDone(tr(lang, `Listo: ya tenés el plan ${o.name}. Te mandamos el detalle por email.`, `Done: you are on the ${o.name} plan now. We emailed you the details.`, `Pronto: você já tem o plano ${o.name}. Enviamos os detalhes por e-mail.`));

  const submit = async (cardOverride) => {
    if (needZone && !zone.trim()) { setErr(ERR(lang, 'zone_required')); return; }
    setBusy(true); setErr('');
    const body = isUp
      ? { plan: o.code, zone, zoneCity, card: cardOverride || (savedCard && cardChoice === 'saved' ? 'saved' : 'new') }
      : { plan: o.code, keep };
    const r = await api('/api/developer/subscription/change', { method: 'POST', body });
    setBusy(false);
    if (!r.ok) {
      setErr(r.error === 'min_term' ? tr(lang, `Podés cambiar desde el ${fmtDate(lang, r.until)}.`, `You can change from ${fmtDate(lang, r.until)}.`, `Você pode mudar a partir de ${fmtDate(lang, r.until)}.`) : `${ERR(lang, r.error, r)}${r.message ? ` (${r.message})` : ''}`);
      return;
    }
    if (!isUp) { onDone(tr(lang, `Listo: tu plan pasa a ${o.name} el ${fmtDate(lang, r.at)}. Podés anularlo hasta esa fecha.`, `Done: your plan changes to ${o.name} on ${fmtDate(lang, r.at)}. You can undo it until then.`, `Pronto: seu plano muda para ${o.name} em ${fmtDate(lang, r.at)}. Você pode anular até essa data.`)); return; }
    if (r.method === 'bank') { onDone(tr(lang, 'Listo: te enviamos la factura del cambio. Se activa cuando se acredita la transferencia.', 'Done: we send you the invoice for the change. It turns on when the transfer clears.', 'Pronto: enviamos a fatura da mudança. É ativada quando a transferência for creditada.')); return; }
    if (r.paid || r.processing) { doneUp(); return; }
    if (r.requiresAction) { setPay({ mode: 'action', clientSecret: r.clientSecret, amount: r.amountDue, card: r.card, paymentIntentId: r.paymentIntentId }); return; }
    if (r.clientSecret) setPay({ mode: 'form', clientSecret: r.clientSecret, amount: r.amountDue, paymentIntentId: r.paymentIntentId });
  };
  const toggle = (id) => setKeep((k) => (k.includes(id) ? k.filter((x) => x !== id) : k.length >= o.maxProjects ? k : [...k, id]));

  return (
    <Modal open onClose={onClose}>
      <h2 className="text-[20px] font-bold tracking-head">{isUp ? tr(lang, `Pasar a ${o.name}`, `Move to ${o.name}`, `Passar para ${o.name}`) : tr(lang, `Bajar a ${o.name}`, `Downgrade to ${o.name}`, `Descer para ${o.name}`)}</h2>
      {isUp ? (
        <div className="mt-3 grid gap-3 text-[14px] max-h-[70vh] overflow-y-auto">
          <div className="rounded-input bg-bone border border-ink/10 px-3.5 py-2.5 text-[13px] grid gap-1">
            <div className="flex justify-between gap-3"><span>{tr(lang, `${o.name} por ${up.daysLeft} ${up.daysLeft === 1 ? 'día' : 'días'}`, `${o.name} for ${up.daysLeft} ${up.daysLeft === 1 ? 'day' : 'days'}`, `${o.name} por ${up.daysLeft} ${up.daysLeft === 1 ? 'dia' : 'dias'}`)}</span><span className="font-mono">{usd(up.charge)}</span></div>
            <div className="flex justify-between gap-3 text-ink/60"><span>{tr(lang, `Ya pagado de ${plan?.name} por esos días`, `Already paid for ${plan?.name} for those days`, `Já pago do ${plan?.name} por esses dias`)}</span><span className="font-mono">−{usd(up.credit)}</span></div>
            <div className="flex justify-between gap-3 font-semibold pt-1 border-t border-ink/10"><span>{tr(lang, 'Hoy pagás', 'You pay today', 'Você paga hoje')}</span><span className="font-mono">{usd(up.due)}</span></div>
            {up.waived && <div className="text-[12px] text-ink/50">{tr(lang, 'Menos de US$0,50: no se cobra.', 'Under US$0.50: not charged.', 'Menos de US$0,50: não é cobrado.')}</div>}
            {up.nextCharge != null && <div className="text-[12px] text-ink/55">{tr(lang, `Desde la próxima renovación: ${usd(up.nextCharge)}/mes.`, `From the next renewal: ${usd(up.nextCharge)}/month.`, `A partir da próxima renovação: ${usd(up.nextCharge)}/mês.`)}</div>}
          </div>
          {needZone && <ZoneFields lang={lang} zone={zone} setZone={setZone} zoneCity={zoneCity} setZoneCity={setZoneCity} disabled={!!pay || busy} />}
          {pay ? (
            <DevCardPayment lang={lang} mode={pay.mode} clientSecret={pay.clientSecret} amount={pay.amount} card={pay.card} onPaid={doneUp}
              confirmPath="/api/developer/subscription/change/confirm" confirmBody={{ paymentIntentId: pay.paymentIntentId }}
              onOtherCard={() => { setPay(null); setCardChoice('new'); submit('new'); }} />
          ) : isBank ? (
            <p className="text-[13px] text-ink/60">{tr(lang, `Pagás por transferencia: te enviamos una factura de ${usd(up.due)}. El cambio se activa cuando se acredita el pago.`, `You pay by bank transfer: we send you a ${usd(up.due)} invoice. The change turns on when the payment clears.`, `Você paga por transferência: enviamos uma fatura de ${usd(up.due)}. A mudança é ativada quando o pagamento for creditado.`)}</p>
          ) : up.due > 0 ? (
            <PayChoice lang={lang} savedCard={savedCard} method={method} setMethod={setMethod} cardChoice={cardChoice} setCardChoice={setCardChoice} allowBank={false} disabled={busy} />
          ) : null}
          <p className="text-[12px] text-ink/50">{tr(lang, 'Si el pago no pasa, no cambia nada.', "If the payment doesn't go through, nothing changes.", 'Se o pagamento não passar, nada muda.')}</p>
        </div>
      ) : (
        <div className="mt-3 grid gap-3 text-[14px]">
          <p className="text-ink/65">{tr(lang, `Tu plan pasa a ${o.name} el ${fmtDate(lang, o.downgrade?.at)}. Hasta ese día seguís con todo lo de ${plan?.name}. Podés anularlo antes.`, `Your plan changes to ${o.name} on ${fmtDate(lang, o.downgrade?.at)}. Until then you keep everything in ${plan?.name}. You can undo it before.`, `Seu plano muda para ${o.name} em ${fmtDate(lang, o.downgrade?.at)}. Até lá você mantém tudo do ${plan?.name}. Pode anular antes.`)}</p>
          {live.length > o.maxProjects && (
            <div>
              <div className="font-semibold text-[13.5px]">{tr(lang, `Elegí ${o.maxProjects === 1 ? 'el proyecto que sigue publicado' : `los ${o.maxProjects} proyectos que siguen publicados`}`, `Choose the ${o.maxProjects === 1 ? 'project that stays live' : `${o.maxProjects} projects that stay live`}`, `Escolha ${o.maxProjects === 1 ? 'o projeto que fica publicado' : `os ${o.maxProjects} projetos que ficam publicados`}`)}</div>
              <div className="text-[12px] text-ink/50 mb-2">{tr(lang, 'Los otros se pausan ese día (no se borran) y vuelven si subís de plan.', 'The others pause that day (not deleted) and come back if you upgrade.', 'Os outros são pausados nesse dia (não excluídos) e voltam se você subir de plano.')}</div>
              <div className="grid gap-1.5">
                {live.map((p) => (
                  <label key={p.id} className={`flex items-center gap-3 rounded-input border px-3 py-2 cursor-pointer ${keep.includes(p.id) ? 'border-ink' : 'border-ink/20'}`}>
                    <input type="checkbox" checked={keep.includes(p.id)} onChange={() => toggle(p.id)} className="accent-[#111]" />
                    <span className="flex-1 min-w-0 truncate">{p.name}</span>
                    {!keep.includes(p.id) && <Pill tone="warn">{tr(lang, 'Se pausa', 'Pauses', 'Pausa')}</Pill>}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {err && <p className="mt-3 text-[13px] text-[#8a2c22]">{err}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        {!pay && <button onClick={() => submit()} disabled={busy} className={btnPrimary}>{busy ? <LoadingDots /> : isUp
          ? (isBank ? tr(lang, 'Pedir factura', 'Request invoice', 'Pedir fatura') : up.due > 0 ? (savedCard && cardChoice === 'saved' ? `${tr(lang, 'Pagar', 'Pay', 'Pagar')} ${usd(up.due)}` : tr(lang, 'Continuar al pago', 'Continue to payment', 'Continuar para o pagamento')) : tr(lang, `Pasar a ${o.name}`, `Move to ${o.name}`, `Passar para ${o.name}`))
          : tr(lang, 'Programar el cambio', 'Schedule the change', 'Agendar a mudança')}</button>}
        <button onClick={onClose} className={btnGhost}>{tr(lang, 'Volver', 'Back', 'Voltar')}</button>
      </div>
    </Modal>
  );
}
