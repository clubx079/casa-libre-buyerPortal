'use client';
// Sign in / sign up with an emailed 6-digit code — no passwords (same as the mobile
// app). /api/auth/code/send emails the code and says whether it will sign in an
// existing account ('login') or create one ('signup'); /api/auth/code/verify checks
// it and starts the session. New people also give their name (+ optional phone) and
// accept the Terms. Google sign-in stays.
// WhatsApp (NEXT_PUBLIC_WHATSAPP_LOGIN=1): the same two steps with the code sent to
// WhatsApp by Relay — /api/auth/whatsapp/send + /verify. New people then give their
// name and email instead of a phone.
// Buyer or seller (lib/userType.js): the first screen offers "¿Sos vendedor o comprador?"
// (optional, sent with the code as userType); a NEW account that didn't pick gets the
// question as one more step ('type') before the modal closes. Google sign-ups keep the
// pick in localStorage and are asked on the page they land on (UserTypePrompt).
import { useEffect, useRef, useState } from 'react';
import { useLang } from '@/lib/useLang';
import { track } from '@/lib/analytics';
import { COUNTRY } from '@/lib/country';
import WaDeliveryNote from './WaDeliveryNote';
import UserTypePick, { TYPE_DICT, savePick, postUserType, LATER_KEY } from './UserTypePick';

const DICT = {
  es: {
    emailTitle: 'Ingresá o creá tu cuenta', emailSub: 'Te enviamos un código a tu email. Sin contraseñas.',
    email: 'Email', emailPh: 'tu@email.com', continue: 'Enviar código', googleBtn: 'Continuar con Google', orText: 'o',
    loginTitle: 'Ingresá el código', signupTitle: 'Creá tu cuenta',
    codeSub: (e) => `Enviamos un código de 6 dígitos a ${e}.`,
    name: 'Nombre completo', namePh: 'Ana Giménez', phone: 'WhatsApp / teléfono', phonePh: '0981 123 456',
    code: 'Código', login: 'Ingresar', create: 'Crear cuenta', resend: 'Reenviar código', resent: 'Código reenviado ✓',
    changeEmail: '← Cambiar email', close: 'Cerrar',
    errEmail: 'Ingresá un email válido', errName: 'Ingresá tu nombre',
    googleTerms: 'Al continuar con Google aceptás los ', termsPre: 'Acepto los ', termsLink: 'Términos y Condiciones', termsMid: ' y la ', privacyLink: 'Política de Privacidad', errTerms: 'Para continuar, aceptá los Términos y Condiciones.',
    errCode: 'Código incorrecto o vencido', errSend: 'No se pudo enviar el código. Intentá de nuevo.',
    errRate: 'Demasiados intentos. Esperá un momento e intentá de nuevo.',
    errBlocked: 'Esta cuenta no está disponible. Escribinos desde la página de contacto.',
    errGeneric: 'Algo salió mal. Intentá de nuevo.',
    sending: 'Enviando…', verifying: 'Verificando…',
    byEmail: 'Email', byWhatsApp: 'WhatsApp', waSub: 'Te enviamos un código por WhatsApp. Sin contraseñas.',
    waPhone: 'Tu número de WhatsApp', waCodeSub: (p) => `Enviamos un código de 6 dígitos por WhatsApp al ${p}.`,
    changePhone: '← Cambiar número', errPhone: 'Ingresá un número de WhatsApp válido',
    errEmailTaken: 'Ese email ya tiene una cuenta. Ingresá con tu email y agregá tu WhatsApp en Ajustes: así tenés una sola cuenta.', errWaSend: 'No se pudo enviar el código por WhatsApp. Probá con tu email.',
    testCode: (c) => `Modo de prueba (no se envía WhatsApp): el código es ${c}`,
  },
  en: {
    emailTitle: 'Log in or sign up', emailSub: "We'll email you a code. No passwords.",
    email: 'Email', emailPh: 'you@email.com', continue: 'Send code', googleBtn: 'Continue with Google', orText: 'or',
    loginTitle: 'Enter the code', signupTitle: 'Create your account',
    codeSub: (e) => `We sent a 6-digit code to ${e}.`,
    name: 'Full name', namePh: 'Ana Giménez', phone: 'WhatsApp / phone', phonePh: '0981 123 456',
    code: 'Code', login: 'Log in', create: 'Create account', resend: 'Resend code', resent: 'Code resent ✓',
    changeEmail: '← Change email', close: 'Close',
    errEmail: 'Enter a valid email', errName: 'Enter your name',
    googleTerms: 'By continuing with Google you agree to the ', termsPre: 'I agree to the ', termsLink: 'Terms of Service', termsMid: ' and the ', privacyLink: 'Privacy Policy', errTerms: 'To continue, please accept the Terms of Service.',
    errCode: 'Wrong or expired code', errSend: 'Could not send the code. Try again.',
    errRate: 'Too many attempts. Please wait a moment and try again.',
    errBlocked: 'This account is unavailable. Write to us from the contact page.',
    errGeneric: 'Something went wrong. Try again.',
    sending: 'Sending…', verifying: 'Verifying…',
    byEmail: 'Email', byWhatsApp: 'WhatsApp', waSub: "We'll send you a code on WhatsApp. No passwords.",
    waPhone: 'Your WhatsApp number', waCodeSub: (p) => `We sent a 6-digit code on WhatsApp to ${p}.`,
    changePhone: '← Change number', errPhone: 'Enter a valid WhatsApp number',
    errEmailTaken: 'That email already has an account. Log in with your email and add your WhatsApp in Settings, so you keep one account.', errWaSend: 'Could not send the WhatsApp code. Try with your email.',
    testCode: (c) => `Test mode (no WhatsApp is sent): the code is ${c}`,
  },
  pt: {
    emailTitle: 'Entrar ou criar conta', emailSub: 'Enviaremos um código por e‑mail. Sem senhas.',
    email: 'E-mail', emailPh: 'seu@email.com', continue: 'Enviar código', googleBtn: 'Continuar com Google', orText: 'ou',
    loginTitle: 'Digite o código', signupTitle: 'Criar sua conta',
    codeSub: (e) => `Enviamos um código de 6 dígitos para ${e}.`,
    name: 'Nome completo', namePh: 'Ana Giménez', phone: 'WhatsApp / telefone', phonePh: '0981 123 456',
    code: 'Código', login: 'Entrar', create: 'Criar conta', resend: 'Reenviar código', resent: 'Código reenviado ✓',
    changeEmail: '← Alterar e‑mail', close: 'Fechar',
    errEmail: 'Informe um e‑mail válido', errName: 'Informe seu nome',
    googleTerms: 'Ao continuar com o Google, você aceita os ', termsPre: 'Concordo com os ', termsLink: 'Termos de Uso', termsMid: ' e a ', privacyLink: 'Política de Privacidade', errTerms: 'Para continuar, aceite os Termos de Uso.',
    errCode: 'Código errado ou expirado', errSend: 'Não foi possível enviar o código. Tente novamente.',
    errRate: 'Muitas tentativas. Aguarde um momento e tente novamente.',
    errBlocked: 'Esta conta está indisponível. Entre em contato pela página de contato.',
    errGeneric: 'Algo deu errado. Tente novamente.',
    sending: 'Enviando…', verifying: 'Verificando…',
    byEmail: 'E-mail', byWhatsApp: 'WhatsApp', waSub: 'Enviaremos um código pelo WhatsApp. Sem senhas.',
    waPhone: 'Seu número de WhatsApp', waCodeSub: (p) => `Enviamos um código de 6 dígitos pelo WhatsApp para ${p}.`,
    changePhone: '← Alterar número', errPhone: 'Informe um número de WhatsApp válido',
    errEmailTaken: 'Esse e‑mail já tem uma conta. Entre com ele e adicione seu WhatsApp nas Configurações, para manter uma única conta.', errWaSend: 'Não foi possível enviar o código pelo WhatsApp. Tente com seu e‑mail.',
    testCode: (c) => `Modo de teste (não envia WhatsApp): o código é ${c}`,
  },
};
const WHATSAPP_LOGIN = process.env.NEXT_PUBLIC_WHATSAPP_LOGIN === '1';

const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim());
const inputCls = 'w-full px-4 py-[13px] border-[1.5px] border-ink/30 rounded-input bg-card font-medium text-[15px] outline-none focus:border-ink';
const btnCls = 'w-full py-3.5 bg-ink text-paper rounded-pill font-bold text-[15px] shadow-hard-soft disabled:opacity-60';

// next = where "Continue with Google" comes back to (lib/returnPath.js); default /cuenta.
export default function AuthModal({ onAuthed, onClose, next = null }) {
  const [lang] = useLang();
  const t = DICT[lang];
  // role → email → code (· type). "¿Sos vendedor o comprador?" comes FIRST and is required
  // (Omar, Nov 22): the log-in options only show once one is picked; "Cambiar" goes back to it,
  // where the pick can be switched but never cleared.
  const [step, setStep] = useState('role'); // role | email | code | type
  const [userType, setUserType] = useState(null);       // picked on the first screen (required)
  const [pendingUser, setPendingUser] = useState(null); // signed up, being asked buyer/seller
  const [typeWhere, setTypeWhere] = useState('after_signup'); // after_signup | after_login (analytics + source)
  const tt = TYPE_DICT[lang] || TYPE_DICT.es;
  const [method, setMethod] = useState(WHATSAPP_LOGIN ? 'whatsapp' : 'email'); // email | whatsapp — WhatsApp first when it's on
  const [waSentAt, setWaSentAt] = useState(0);   // when the WhatsApp code went out (WaDeliveryNote)
  const [waPhone, setWaPhone] = useState('');    // E.164 the code went to (from the server)
  const [devCode, setDevCode] = useState('');    // test key only
  const [mode, setMode] = useState('login'); // what the code will do: login | signup
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [termsOk, setTermsOk] = useState(false);   // Terms of Service opt-in (sign-up)
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [resent, setResent] = useState(false);
  const firstField = useRef(null);

  useEffect(() => { savePick(null); }, []);   // a fresh modal: no pick carried over

  // Closing on the buyer/seller step keeps the new session (the question is just skipped).
  const finishWithout = () => {
    try { sessionStorage.setItem(LATER_KEY, '1'); } catch {}
    savePick(null);
    onAuthed(pendingUser);
  };
  const close = () => (step === 'type' && pendingUser ? finishWithout() : onClose());
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { firstField.current?.focus(); }, [step, mode]);

  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  const googleSignIn = async () => {
    setErr('');
    track('oauth_login_clicked', { provider: 'google' });
    try {
      const r = next ? await post('/api/auth/google', { next }) : await fetch('/api/auth/google', { method: 'POST' });
      const j = await r.json();
      if (j.url) window.location.href = j.url;
      else setErr(t.errGeneric);
    } catch { setErr(t.errGeneric); }
  };

  const googleBtn = (
    <>
      <button type="button" onClick={googleSignIn} className="w-full flex items-center justify-center gap-2.5 py-3 border-[1.5px] border-ink/25 rounded-pill font-semibold text-[14px] bg-card hover:border-ink transition-colors">
        <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.4 5.4 2.5 13.2l7.9 6.1C12.2 13.2 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.5 3-2.2 5.5-4.7 7.2l7.3 5.7c4.3-4 6.9-9.9 6.9-17.4z"/><path fill="#FBBC05" d="M10.4 28.3c-.5-1.4-.8-2.9-.8-4.3s.3-3 .8-4.3l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.5 10.6l7.9-6.3z"/><path fill="#34A853" d="M24 48c6.2 0 11.5-2 15.3-5.6l-7.3-5.7c-2 1.4-4.6 2.3-8 2.3-6.4 0-11.8-3.7-13.6-9.1l-7.9 6.3C6.4 42.6 14.6 48 24 48z"/></svg>
        {t.googleBtn}
      </button>
      <p className="mt-2 text-center text-[11.5px] leading-snug text-ink/50">{t.googleTerms}<a href="/terminos" target="_blank" rel="noopener" className="underline">{t.termsLink}</a>{t.termsMid}<a href="/privacidad" target="_blank" rel="noopener" className="underline">{t.privacyLink}</a>.</p>
      <div className="flex items-center gap-3 my-4">
        <span className="flex-1 h-px bg-ink/12" /><span className="text-[12px] text-ink/40 font-mono">{t.orText}</span><span className="flex-1 h-px bg-ink/12" />
      </div>
    </>
  );

  // Send the code (email or WhatsApp). The reply says whether it signs in or creates the account.
  const sendCode = async () => {
    const wa = method === 'whatsapp';
    const r = await post(wa ? '/api/auth/whatsapp/send' : '/api/auth/code/send', wa ? { phone: phone.trim() } : { email: email.trim() });
    const j = await r.json().catch(() => ({}));
    if (r.status === 429 || j.error === 'rate_limited' || j.error === 'cooldown') return { error: t.errRate };
    if (wa && j.error === 'invalid_phone') return { error: t.errPhone };
    if (!r.ok || !j.ok) return { error: wa ? t.errWaSend : t.errSend };
    if (wa) { setWaPhone(j.phone || phone.trim()); setDevCode(j.devCode || ''); setWaSentAt(Date.now()); }
    return { mode: j.mode === 'signup' ? 'signup' : 'login' };
  };

  const submitEmail = async (e) => {
    e.preventDefault(); setErr('');
    if (method === 'whatsapp') { if (phone.replace(/\D/g, '').length < 6) { setErr(t.errPhone); return; } }
    else if (!emailOk(email)) { setErr(t.errEmail); return; }
    setBusy(true);
    try {
      const res = await sendCode();
      if (res.error) { setErr(res.error); return; }
      setMode(res.mode); setCode(''); setStep('code');
      track(res.mode === 'signup' ? 'sign_up_code_sent' : 'login_code_sent', {});
    } catch { setErr(t.errSend); } finally { setBusy(false); }
  };

  const submitCode = async (e) => {
    e.preventDefault(); setErr('');
    const wa = method === 'whatsapp';
    if (mode === 'signup') {
      if (!fullName.trim()) { setErr(t.errName); return; }
      if (wa && !emailOk(email)) { setErr(t.errEmail); return; }
      if (!termsOk) { setErr(t.errTerms); return; }
    }
    setBusy(true);
    try {
      const r = wa
        ? await post('/api/auth/whatsapp/verify', { phone: waPhone, code, ...(userType ? { userType } : {}), ...(mode === 'signup' ? { fullName: fullName.trim(), email: email.trim() } : {}) })
        : await post('/api/auth/code/verify', {
          email: email.trim(), code, ...(userType ? { userType } : {}),
          ...(mode === 'signup' ? { fullName: fullName.trim(), phone: phone.trim() || undefined } : {}),
        });
      const j = await r.json().catch(() => ({}));
      if (r.status === 403) { setErr(t.errBlocked); return; }
      if (j.error === 'email_taken') { setErr(t.errEmailTaken); return; }
      if (j.error === 'invalid_email') { setErr(t.errEmail); return; }
      if (!r.ok || !j.ok) { setErr(j.error === 'too_many_attempts' ? t.errRate : t.errCode); return; }
      const m = wa ? 'whatsapp_otp' : 'email_otp';
      if (j.mode === 'signup') track('user_signed_up', { method: m });   // value agreed with the ads agency
      else track('user_logged_in', { method: m });
      if (userType) track('user_type_chosen', { type: userType, where: 'login_screen' });
      // New account, no pick on the first screen → ask before closing. Signing in to an account
      // we don't know as buyer or seller (type_unknown, any age — owner 2026-12-05) → ask too.
      if (!userType && (j.mode === 'signup' ? j.user?.ask_user_type : j.user?.type_unknown)) { setPendingUser(j.user); setTypeWhere(j.mode === 'signup' ? 'after_signup' : 'after_login'); setErr(''); setStep('type'); return; }
      savePick(null);
      onAuthed(j.user);
    } catch { setErr(t.errGeneric); } finally { setBusy(false); }
  };

  const chooseType = async (v) => {
    setBusy(true);
    await postUserType(v, typeWhere === 'after_login' ? 'login_choice' : 'signup_choice');
    track('user_type_chosen', { type: v, where: typeWhere });
    setBusy(false);
    savePick(null);
    onAuthed({ ...pendingUser, user_type: v, ask_user_type: false, type_unknown: false });
  };

  const resend = async () => {
    setErr(''); setResent(false);
    try {
      const res = await sendCode();
      if (res.error) { setErr(res.error); return; }
      setResent(true); setTimeout(() => setResent(false), 3000);
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={close} />
      <div className="relative w-full max-w-[420px] max-h-[92vh] overflow-y-auto bg-paper border-[1.5px] border-ink rounded-[24px] shadow-hard p-7 md:p-8">
        <button onClick={close} aria-label={t.close} className="absolute top-4 right-4 w-8 h-8 rounded-pill border border-ink/25 flex items-center justify-center text-ink/60 hover:border-ink hover:text-ink">×</button>
        <div className="text-[22px] font-bold tracking-head mb-5">casa-libre<em className="font-serif italic font-normal">{COUNTRY.tld}</em></div>

        {step === 'role' && (
          <div data-testid="auth-role-step">
            <UserTypePick showHint={false} value={userType} onPick={(v) => { setUserType(v); savePick(v); setErr(''); }} />
            <button type="button" disabled={!userType} onClick={() => { savePick(userType); setStep('email'); }} className={`${btnCls} mt-5`} data-testid="auth-role-continue">{tt.cont}</button>
          </div>
        )}

        {step === 'email' && (
          <form onSubmit={submitEmail}>
            <h2 className="text-[24px] font-bold tracking-head leading-tight">{t.emailTitle}</h2>
            <p className="text-[14px] text-ink/55 mt-1 mb-5">{method === 'whatsapp' ? t.waSub : t.emailSub}</p>
            <div className="mb-5 flex items-center justify-between gap-3 rounded-[12px] border border-ink/15 bg-card px-3.5 py-2.5 text-[13.5px]" data-testid="auth-role-chosen">
              <span>{tt.youAre} <b>{userType === 'buyer' ? tt.buyer : tt.seller}</b></span>
              <button type="button" onClick={() => { setStep('role'); setErr(''); }} className="font-semibold underline underline-offset-2 text-ink/70 hover:text-ink">{tt.change}</button>
            </div>
            {googleBtn}
            {WHATSAPP_LOGIN && (
              <div className="grid grid-cols-2 gap-1 p-1 mb-4 rounded-pill border-[1.5px] border-ink/20" data-testid="auth-method">
                {[['email', t.byEmail], ['whatsapp', t.byWhatsApp]].map(([v, l]) => (
                  <button key={v} type="button" onClick={() => { setMethod(v); setErr(''); }}
                    className={`py-2 rounded-pill text-[13.5px] font-semibold ${method === v ? 'bg-ink text-paper' : 'text-ink/60 hover:text-ink'}`}>{l}</button>
                ))}
              </div>
            )}
            {method === 'whatsapp' ? (
              <>
                <label className="block text-[13px] font-semibold mb-1.5">{t.waPhone}</label>
                <input ref={firstField} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={`+${COUNTRY.phonePrefix} ${(COUNTRY.phonePlaceholder || '').replace(/^0/, '')}`} className={inputCls} autoComplete="tel" data-testid="auth-phone" />
              </>
            ) : (
              <>
                <label className="block text-[13px] font-semibold mb-1.5">{t.email}</label>
                <input ref={firstField} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t.emailPh} className={inputCls} autoComplete="email" />
              </>
            )}
            <button type="submit" disabled={busy} className={`${btnCls} mt-5`}>{busy ? t.sending : t.continue}</button>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={submitCode}>
            <h2 className="text-[24px] font-bold tracking-head leading-tight">{mode === 'signup' ? t.signupTitle : t.loginTitle}</h2>
            <p className="text-[14px] text-ink/55 mt-1 mb-5">{method === 'whatsapp' ? t.waCodeSub(waPhone) : t.codeSub(email.trim())}</p>
            {devCode && <div className="mb-4 text-[12.5px] font-medium bg-amber-50 border border-amber-200 rounded-[12px] px-3.5 py-2.5" data-testid="auth-dev-code">{t.testCode(devCode)}</div>}
            {method === 'whatsapp' && <WaDeliveryNote phone={waPhone} sentAt={waSentAt} lang={lang} className="mb-4" />}
            {mode === 'signup' && (
              <div className="flex flex-col gap-3 mb-3">
                <div>
                  <label htmlFor="auth-name" className="block text-[13px] font-semibold mb-1.5">{t.name} <span className="text-[#B23A3A]" aria-hidden>*</span></label>
                  <input
                    id="auth-name" ref={firstField} value={fullName}
                    onChange={(e) => { setFullName(e.target.value); if (err === t.errName) setErr(''); }}
                    placeholder={t.namePh} className={`${inputCls}${err === t.errName ? ' !border-[#B23A3A]' : ''}`} autoComplete="name"
                    aria-required="true" aria-invalid={err === t.errName} aria-describedby={err === t.errName ? 'auth-name-err' : undefined} data-testid="auth-name"
                  />
                  {err === t.errName && <p id="auth-name-err" role="alert" className="text-[12.5px] font-medium text-[#B23A3A] mt-1.5">{t.errName}</p>}
                </div>
                {method === 'whatsapp' ? (
                  <div>
                    <label className="block text-[13px] font-semibold mb-1.5">{t.email} <span className="text-[#B23A3A]" aria-hidden>*</span></label>
                    <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t.emailPh} className={inputCls} autoComplete="email" />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[13px] font-semibold mb-1.5">{t.phone}</label>
                    <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t.phonePh} className={inputCls} autoComplete="tel" />
                  </div>
                )}
              </div>
            )}
            <label className="block text-[13px] font-semibold mb-1.5">{t.code}</label>
            <input ref={mode === 'signup' ? undefined : firstField} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" className={`${inputCls} tracking-[8px] text-center font-mono text-[20px]`} data-testid="auth-code" />
            {mode === 'signup' && (
              <label className="mt-4 flex items-start gap-2.5 text-[13px] leading-snug text-ink/75 cursor-pointer select-none">
                <input type="checkbox" checked={termsOk} onChange={(e) => { setTermsOk(e.target.checked); if (e.target.checked && err === t.errTerms) setErr(''); }} className="mt-[2px] w-4 h-4 accent-ink shrink-0 cursor-pointer" data-testid="signup-terms" />
                <span>{t.termsPre}<a href="/terminos" target="_blank" rel="noopener" className="underline font-semibold text-ink">{t.termsLink}</a>{t.termsMid}<a href="/privacidad" target="_blank" rel="noopener" className="underline font-semibold text-ink">{t.privacyLink}</a></span>
              </label>
            )}

            <button type="submit" disabled={busy || code.length !== 6} className={`${btnCls} mt-5`}>{busy ? t.verifying : (mode === 'signup' ? t.create : t.login)}</button>
            <div className="flex items-center justify-between mt-4">
              <button type="button" onClick={() => { setStep('email'); setErr(''); setCode(''); setDevCode(''); }} className="text-[13px] font-medium text-ink/55 hover:text-ink">{method === 'whatsapp' ? t.changePhone : t.changeEmail}</button>
              <button type="button" onClick={resend} className="text-[13px] font-medium text-ink/55 hover:text-ink">{resent ? t.resent : t.resend}</button>
            </div>
          </form>
        )}

        {step === 'type' && (
          <div data-testid="auth-type-step">
            <UserTypePick value={null} onPick={chooseType} disabled={busy} />
            <p className="text-[13px] text-ink/55 mt-3">{busy ? tt.saving : tt.sub}</p>
            <button type="button" onClick={finishWithout} className="mt-4 text-[13px] font-medium text-ink/55 hover:text-ink">{tt.later}</button>
          </div>
        )}

        {err && err !== t.errName && <div className="mt-4 text-[13px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-[12px] px-3.5 py-2.5">{err}</div>}
      </div>
    </div>
  );
}
