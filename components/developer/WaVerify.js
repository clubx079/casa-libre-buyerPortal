'use client';
// "Confirm your WhatsApp" for a developer sales number: the same step as the sell wizard
// (components/SellFlow.js phase 'wacheck') and the same API (/api/account/listing-phone):
//   POST { phone }       -> the account's own verified WhatsApp: a proof at once (no code)
//                           otherwise a 6-digit code goes to that WhatsApp
//   POST { phone, code } -> { proof }
// onProof(e164, proof) once the number is proven; the form sends the proof with the number.
import { useState } from 'react';
import WaDeliveryNote from '@/components/WaDeliveryNote';
import { tr } from '@/lib/i18n';
import { btnPrimary, input } from './DevUi';
import LoadingDots from '@/components/LoadingDots';

const errText = (lang, code) => ({
  invalid_phone: tr(lang, 'Ese número no es válido.', "That number isn't valid.", 'Esse número não é válido.'),
  rate_limited: tr(lang, 'Pediste muchos códigos seguidos. Probá de nuevo en un minuto.', 'You asked for many codes in a row. Try again in a minute.', 'Você pediu muitos códigos seguidos. Tente de novo em um minuto.'),
  expired: tr(lang, 'El código venció. Pedí uno nuevo.', 'The code expired. Ask for a new one.', 'O código expirou. Solicite um novo.'),
  too_many_attempts: tr(lang, 'El código venció. Pedí uno nuevo.', 'The code expired. Ask for a new one.', 'O código expirou. Solicite um novo.'),
  invalid: tr(lang, 'El código no es correcto.', "That code isn't right.", 'Código incorreto.'),
}[code] || tr(lang, 'No se pudo enviar el código. Revisá el número e intentá de nuevo.', "Couldn't send the code. Check the number and try again.", 'Não foi possível enviar o código. Verifique o número e tente novamente.'));

export default function WaVerify({ lang, phone, onProof, testId = 'dev-wa-check' }) {
  const [lp, setLp] = useState({ sent: false, code: '', dev: '', phone: '', at: 0 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const post = async (body) => {
    const r = await fetch('/api/account/listing-phone', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, ...(await r.json().catch(() => ({}))) };
  };
  const send = async () => {
    setBusy(true); setErr('');
    try {
      const j = await post({ phone });
      if (j.proof) { onProof(j.phone, j.proof); return; }   // already the account's own verified WhatsApp
      if (!j.ok || !j.sent) { setErr(errText(lang, j.error)); return; }
      setLp({ sent: true, code: '', dev: j.devCode || '', phone: j.phone, at: Date.now() });
    } catch { setErr(errText(lang)); } finally { setBusy(false); }
  };
  const verify = async () => {
    if (lp.code.length < 4) { setErr(tr(lang, 'Ingresá el código de 6 dígitos.', 'Enter the 6-digit code.', 'Digite o código de 6 dígitos.')); return; }
    setBusy(true); setErr('');
    try {
      const j = await post({ phone: lp.phone || phone, code: lp.code });
      if (!j.ok || !j.proof) { setErr(errText(lang, j.error)); return; }
      onProof(j.phone, j.proof);
    } catch { setErr(errText(lang, 'invalid')); } finally { setBusy(false); }
  };

  return (
    <div className="mt-3 rounded-input border border-ink/15 bg-bone px-4 py-3.5" data-testid={testId}>
      <div className="text-[14px] font-semibold">{tr(lang, 'Confirmá este WhatsApp', 'Confirm this WhatsApp', 'Confirme este WhatsApp')}</div>
      {!lp.sent ? (
        <>
          <p className="text-[13px] text-ink/60 mt-1 mb-3">{tr(lang, `Los compradores te van a escribir al ${phone}. Para que les llegue bien, te enviamos un código de 6 dígitos por WhatsApp a ese número.`, `Buyers will message you at ${phone}. To make sure it reaches you, we'll send a 6-digit code on WhatsApp to that number.`, `Os compradores vão te enviar mensagens no ${phone}. Para garantir que chegue, enviaremos um código de 6 dígitos por WhatsApp para esse número.`)}</p>
          <button type="button" onClick={send} disabled={busy} className={btnPrimary} data-testid={`${testId}-send`}>{busy ? <LoadingDots /> : tr(lang, 'Enviar código por WhatsApp', 'Send code on WhatsApp', 'Enviar código por WhatsApp')}</button>
        </>
      ) : (
        <>
          <p className="text-[13px] text-ink/60 mt-1 mb-3">{tr(lang, `Ingresá el código que enviamos por WhatsApp al ${lp.phone}.`, `Enter the code we sent on WhatsApp to ${lp.phone}.`, `Digite o código que enviamos por WhatsApp para ${lp.phone}.`)}</p>
          {lp.dev && <div className="mb-3 text-[12.5px] font-medium bg-amber-50 border border-amber-200 rounded-[12px] px-3.5 py-2.5">{tr(lang, `Modo de prueba (no se envía WhatsApp): el código es ${lp.dev}`, `Test mode (no WhatsApp is sent): the code is ${lp.dev}`, `Modo de teste (nenhum WhatsApp é enviado): o código é ${lp.dev}`)}</div>}
          <WaDeliveryNote phone={lp.phone} sentAt={lp.at} lang={lang} className="mb-3" />
          <div className="flex gap-2">
            <input value={lp.code} onChange={(e) => setLp((x) => ({ ...x, code: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); verify(); } }}
              placeholder={tr(lang, 'Código de 6 dígitos', '6-digit code', 'Código de 6 dígitos')} inputMode="numeric" autoComplete="one-time-code"
              className={`${input} text-center tracking-[0.3em] font-semibold max-w-[220px]`} data-testid={`${testId}-code`} autoFocus />
            <button type="button" onClick={verify} disabled={busy} className={btnPrimary} data-testid={`${testId}-verify`}>{busy ? <LoadingDots /> : tr(lang, 'Verificar', 'Verify', 'Verificar')}</button>
          </div>
          <button type="button" onClick={send} disabled={busy} className="mt-2 text-[13px] font-medium text-ink/55 hover:text-ink">{tr(lang, 'Reenviar código', 'Resend code', 'Reenviar código')}</button>
        </>
      )}
      {err && <div className="mt-3 text-[13px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-[12px] px-3.5 py-2.5">{err}</div>}
    </div>
  );
}
