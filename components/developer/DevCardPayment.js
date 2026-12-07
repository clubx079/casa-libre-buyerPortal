'use client';
// Stripe card payment for the developer plan (first payment or an upgrade's prorated difference).
//  • mode 'form'   → the card form (PaymentElement) for a clientSecret → confirmPayment → POST confirmPath.
//  • mode 'action' → the saved card was charged but the bank wants 3-D Secure: Stripe opens the bank's
//                    check (handleNextAction), then POST confirmPath. "Use another card" switches to the form.
// confirmPath: '/api/developer/checkout/confirm' (first payment) or '/api/developer/subscription/change/confirm'
// (upgrade; confirmBody carries { paymentIntentId }).
import { useEffect, useRef, useState } from 'react';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { getStripePromise } from '@/lib/stripeClient';
import { tr } from '@/lib/i18n';
import { api } from './DevUi';
import LoadingDots from '@/components/LoadingDots';

const appearance = {
  theme: 'flat',
  variables: { colorPrimary: '#111111', colorBackground: '#ffffff', colorText: '#111111', colorDanger: '#b91c1c', fontFamily: "'Space Grotesk', system-ui, sans-serif", borderRadius: '12px', spacingUnit: '4px' },
  rules: { '.Input': { border: '1.5px solid rgba(17,17,17,.25)', boxShadow: 'none' }, '.Input:focus': { border: '1.5px solid #111111' } },
};
const failText = (lang) => tr(lang, 'No se pudo cobrar la tarjeta. No cambió nada.', 'The card could not be charged. Nothing changed.', 'Não foi possível cobrar o cartão. Nada mudou.');
const payLabel = (lang, amount) => `${tr(lang, 'Pagar', 'Pay', 'Pagar')} US$${Number(amount || 0).toFixed(2)}`;

async function confirmServer(confirmPath, confirmBody) {
  // the webhook applies it too; a slow answer is retried once
  for (let i = 0; i < 2; i++) {
    const r = await api(confirmPath, { method: 'POST', body: confirmBody || {} });
    if (r.ok || r.error !== 'not_paid') return r;
    await new Promise((res) => setTimeout(res, 1500));
  }
  return { ok: false, error: 'not_paid' };
}

function Inner({ lang, amount, onPaid, confirmPath, confirmBody }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pay = async () => {
    if (!stripe || !elements) return;
    setBusy(true); setErr('');
    const { error, paymentIntent } = await stripe.confirmPayment({ elements, redirect: 'if_required', confirmParams: { return_url: `${window.location.origin}/cuenta/desarrollador/plan?pagado=1` } });
    if (error) { setErr(error.message || failText(lang)); setBusy(false); return; }
    if (paymentIntent && ['succeeded', 'processing'].includes(paymentIntent.status)) {
      await confirmServer(confirmPath, confirmBody);
      onPaid();
    } else { setErr(failText(lang)); setBusy(false); }
  };
  return (
    <div className="grid gap-3">
      <PaymentElement options={{ layout: 'tabs' }} />
      <button onClick={pay} disabled={busy || !stripe} className="w-full py-3 rounded-pill bg-ink text-paper font-bold text-[15px] disabled:opacity-50">{busy ? <LoadingDots /> : payLabel(lang, amount)}</button>
      {err && <div className="text-[12.5px] text-[#8a2c22]">{err}</div>}
    </div>
  );
}

// 3-D Secure for a saved-card payment: opens the bank's check right away (the person just pressed Pay).
function NextAction({ lang, stripeObj, clientSecret, amount, card, onPaid, onOtherCard, confirmPath, confirmBody }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const started = useRef(false);
  const run = async () => {
    setBusy(true); setErr('');
    const fn = stripeObj.handleNextAction ? (x) => stripeObj.handleNextAction(x) : (x) => stripeObj.confirmCardPayment(x.clientSecret);
    const { error, paymentIntent } = await fn({ clientSecret });
    if (error || !paymentIntent || !['succeeded', 'processing'].includes(paymentIntent.status)) { setErr(error?.message || failText(lang)); setBusy(false); return; }
    await confirmServer(confirmPath, confirmBody);
    onPaid();
  };
  useEffect(() => { if (!started.current) { started.current = true; run(); } });   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="grid gap-3">
      <p className="text-[13.5px] text-ink/65">{tr(lang, `Tu banco pide confirmar el pago${card ? ` con ${card}` : ''}.`, `Your bank asks you to confirm the payment${card ? ` with ${card}` : ''}.`, `Seu banco pede para confirmar o pagamento${card ? ` com ${card}` : ''}.`)}</p>
      <button onClick={run} disabled={busy} className="w-full py-3 rounded-pill bg-ink text-paper font-bold text-[15px] disabled:opacity-50">{busy ? <LoadingDots /> : `${tr(lang, 'Confirmar', 'Confirm', 'Confirmar')} US$${Number(amount || 0).toFixed(2)}`}</button>
      {err && <div className="text-[12.5px] text-[#8a2c22]">{err}</div>}
      {onOtherCard && <button onClick={onOtherCard} className="text-[13px] font-semibold underline underline-offset-4 justify-self-start">{tr(lang, 'Usar otra tarjeta', 'Use another card', 'Usar outro cartão')}</button>}
    </div>
  );
}

export default function DevCardPayment({ lang, clientSecret, amount, onPaid, mode = 'form', card = null, onOtherCard = null, confirmPath = '/api/developer/checkout/confirm', confirmBody = undefined }) {
  const [stripeObj, setStripeObj] = useState(undefined);
  useEffect(() => { Promise.resolve(getStripePromise()).then((s) => setStripeObj(s || null)).catch(() => setStripeObj(null)); }, []);
  if (stripeObj === null) return <div className="text-[13px] text-[#8a2c22]">{tr(lang, 'Los pagos con tarjeta no están disponibles ahora.', 'Card payments are not available right now.', 'Pagamentos com cartão indisponíveis agora.')}</div>;
  if (!stripeObj) return <div className="text-[13px] text-ink/50 py-6 text-center"><LoadingDots /></div>;
  if (mode === 'action') return <NextAction lang={lang} stripeObj={stripeObj} clientSecret={clientSecret} amount={amount} card={card} onPaid={onPaid} onOtherCard={onOtherCard} confirmPath={confirmPath} confirmBody={confirmBody} />;
  return <Elements key={clientSecret} stripe={stripeObj} options={{ clientSecret, appearance }}><Inner lang={lang} amount={amount} onPaid={onPaid} confirmPath={confirmPath} confirmBody={confirmBody} /></Elements>;
}
