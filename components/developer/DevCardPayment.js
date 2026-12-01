'use client';
// Stripe card form for a developer subscription: the clientSecret of the subscription's first
// invoice (POST /api/developer/checkout) → confirmPayment → POST /api/developer/checkout/confirm.
import { useEffect, useState } from 'react';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { getStripePromise } from '@/lib/stripeClient';
import { tr } from '@/lib/i18n';
import { api } from './DevUi';

const appearance = {
  theme: 'flat',
  variables: { colorPrimary: '#111111', colorBackground: '#ffffff', colorText: '#111111', colorDanger: '#b91c1c', fontFamily: "'Space Grotesk', system-ui, sans-serif", borderRadius: '12px', spacingUnit: '4px' },
  rules: { '.Input': { border: '1.5px solid rgba(17,17,17,.25)', boxShadow: 'none' }, '.Input:focus': { border: '1.5px solid #111111' } },
};

function Inner({ lang, amount, onPaid }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pay = async () => {
    if (!stripe || !elements) return;
    setBusy(true); setErr('');
    const { error, paymentIntent } = await stripe.confirmPayment({ elements, redirect: 'if_required', confirmParams: { return_url: `${window.location.origin}/cuenta/desarrollador/plan?pagado=1` } });
    if (error) { setErr(error.message || tr(lang, 'No se pudo cobrar la tarjeta.', 'The card could not be charged.', 'Não foi possível cobrar o cartão.')); setBusy(false); return; }
    if (paymentIntent && ['succeeded', 'processing'].includes(paymentIntent.status)) {
      await api('/api/developer/checkout/confirm', { method: 'POST' });
      onPaid();
    } else { setErr(tr(lang, 'No se pudo cobrar la tarjeta.', 'The card could not be charged.', 'Não foi possível cobrar o cartão.')); setBusy(false); }
  };
  return (
    <div className="grid gap-3">
      <PaymentElement options={{ layout: 'tabs' }} />
      <button onClick={pay} disabled={busy || !stripe} className="w-full py-3 rounded-pill bg-ink text-paper font-bold text-[15px] disabled:opacity-50">{busy ? '…' : `${tr(lang, 'Pagar', 'Pay', 'Pagar')} US$${amount.toFixed(2)}`}</button>
      {err && <div className="text-[12.5px] text-[#8a2c22]">{err}</div>}
    </div>
  );
}

export default function DevCardPayment({ lang, clientSecret, amount, onPaid }) {
  const [stripeObj, setStripeObj] = useState(undefined);
  useEffect(() => { Promise.resolve(getStripePromise()).then((s) => setStripeObj(s || null)).catch(() => setStripeObj(null)); }, []);
  if (stripeObj === null) return <div className="text-[13px] text-[#8a2c22]">{tr(lang, 'Los pagos con tarjeta no están disponibles ahora.', 'Card payments are not available right now.', 'Pagamentos com cartão indisponíveis agora.')}</div>;
  if (!stripeObj) return <div className="text-[13px] text-ink/50 py-6 text-center">…</div>;
  return <Elements stripe={stripeObj} options={{ clientSecret, appearance }}><Inner lang={lang} amount={amount} onPaid={onPaid} /></Elements>;
}
