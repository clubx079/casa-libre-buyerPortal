'use client';
// Project-page contact form (Roland: "when they click the WhatsApp bubble, open a little form").
// The tap is counted first (project_contact_click), then the visitor leaves name + phone:
//   kind 'whatsapp' → lead saved (POST /api/proyectos/<id>/lead) and WhatsApp opens right away
//                     through /api/proyectos/<id>/wa (that redirect counts the enquiry as before)
//   kind 'callback' → "Prefiero que me contacten": lead saved, the team gets in touch
// Name + phone are remembered on this device so a second enquiry is one tap.
import { useEffect, useRef, useState } from 'react';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { track } from '@/lib/analytics';
import { COUNTRY } from '@/lib/country';
import { waHref } from '@/lib/devpack/view';
import { EMAIL_RE } from '@/lib/devpack/lead';
import { DevLogo, WaIcon } from './ui';
import LoadingDots from '@/components/LoadingDots';

const SAVED = 'cl.projectLead.v1';
const readSaved = () => { try { return JSON.parse(localStorage.getItem(SAVED) || '{}') || {}; } catch { return {}; } };

// ask = { kind: 'whatsapp' | 'callback', unit?, from } or null
export default function LeadModal({ project: p, ask, onClose }) {
  const [lang] = useLang();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');   // optional (owner 2026-12-08)
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const first = useRef(null);
  const refRef = useRef(null);      // this lead's id (also sent with the WhatsApp open)
  const open = !!ask;
  const kind = ask?.kind || 'whatsapp';
  const unit = ask?.unit || null;
  const d = p.developer;

  useEffect(() => {
    if (!open) return undefined;
    const s = readSaved();
    setName(s.name || ''); setPhone(s.phone || ''); setEmail(s.email || ''); setMessage(''); setErr(''); setDone(false); setBusy(false);
    refRef.current = null;   // a new open = a new tap (ask.ref) = a new lead
    const t = setTimeout(() => first.current?.focus(), 60);
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);

  if (!open) return null;

  const props = { project_id: p.id, project_name: p.name, developer_id: p.developerId, unit_id: unit?.id || null, kind, from: ask.from || 'page' };
  const submit = async (e) => {
    e.preventDefault();
    if (name.trim().length < 2) { setErr(tr(lang, 'Escribí tu nombre.', 'Enter your name.', 'Digite seu nome.')); return; }
    if (phone.replace(/\D/g, '').length < 7) { setErr(tr(lang, 'Escribí un número válido.', 'Enter a valid number.', 'Digite um número válido.')); return; }
    if (email.trim() && !EMAIL_RE.test(email.trim())) { setErr(tr(lang, 'Revisá tu email.', 'Check your email.', 'Confira seu email.')); return; }
    setErr('');
    try { localStorage.setItem(SAVED, JSON.stringify({ name: name.trim(), phone: phone.trim(), email: email.trim() })); } catch { /* private mode */ }
    // one id for this lead: made at the tap that opened this form (ask.ref, logged by the page), and carried by
    // the WhatsApp open too, so the admin's New development leads links tap → form → WhatsApp.
    // A second send from the same open form gets a fresh id (one lead row per id).
    const ref = (!refRef.current && ask.ref) || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : null);
    refRef.current = ref;
    const body = JSON.stringify({ name, phone, email: email.trim() || null, kind, unitId: unit?.id || null, message: message || null, source: ask.from || 'web', ref, page: window.location.href });
    track('project_lead_form_submitted', props);
    if (kind === 'whatsapp') {
      // open WhatsApp inside the tap (popup blockers) and let the lead POST finish in the background
      fetch(`/api/proyectos/${p.id}/lead`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
      const w = window.open(waHref(p, unit, 'form', ref), '_blank', 'noopener');
      if (!w) window.location.href = waHref(p, unit, 'form', ref);
      setDone(true);
      return;
    }
    setBusy(true);
    const r = await fetch(`/api/proyectos/${p.id}/lead`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).then((x) => x.json()).catch(() => null);
    setBusy(false);
    if (!r?.ok) { setErr(r?.error === 'rate_limited' ? tr(lang, 'Ya recibimos tus datos. Probá de nuevo más tarde.', 'We already have your details. Try again later.', 'Já recebemos seus dados. Tente mais tarde.') : tr(lang, 'No se pudo enviar. Probá de nuevo.', 'Could not send. Please try again.', 'Não foi possível enviar. Tente de novo.')); return; }
    setDone(true);
  };

  const input = 'w-full h-[48px] px-3.5 bg-paper border border-ink/25 rounded-input text-[15px] outline-none focus:border-ink';
  const title = kind === 'callback'
    ? tr(lang, 'Te contactamos', 'We will contact you', 'Entramos em contato')
    : tr(lang, 'Escribile por WhatsApp', 'Message on WhatsApp', 'Mande mensagem no WhatsApp');

  return (
    <div className="fixed inset-0 z-[600] flex items-end sm:items-center justify-center bg-ink/45 p-0 sm:p-4" onClick={onClose} role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="lead-title" onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[420px] bg-card border-t-2 sm:border-2 border-ink rounded-t-[24px] sm:rounded-card shadow-hard p-5 sm:p-6 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start gap-3 mb-4">
          <DevLogo developer={d} size={40} />
          <div className="min-w-0 flex-1">
            <h2 id="lead-title" className="text-[19px] font-bold tracking-head leading-tight">{title}</h2>
            <p className="text-[13px] text-ink/60 truncate">{p.name}{unit ? ` · ${unit.label || unit.type}` : ''}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={tr(lang, 'Cerrar', 'Close', 'Fechar')} className="w-9 h-9 -mr-1 -mt-1 rounded-full text-[22px] leading-none text-ink/50 hover:bg-ink/5">×</button>
        </div>

        {done ? (
          <div className="py-2">
            <p className="text-[15px] font-semibold mb-1">
              {kind === 'callback'
                ? tr(lang, '¡Listo! Recibimos tus datos.', 'Done! We have your details.', 'Pronto! Recebemos seus dados.')
                : tr(lang, '¡Listo! Abrimos WhatsApp.', 'Done! WhatsApp is opening.', 'Pronto! Abrimos o WhatsApp.')}
            </p>
            <p className="text-[14px] text-ink/65 mb-4">
              {kind === 'callback'
                ? tr(lang, 'Te escribimos o te llamamos al número que dejaste para contarte más del proyecto.', 'We will message or call you on the number you left to tell you more about the project.', 'Vamos mandar mensagem ou ligar no número que você deixou.')
                : tr(lang, 'Si WhatsApp no se abrió, tocá el botón.', 'If WhatsApp did not open, tap the button.', 'Se o WhatsApp não abriu, toque no botão.')}
            </p>
            {kind === 'whatsapp' && (
              <a href={waHref(p, unit, 'form', refRef.current)} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center justify-center gap-2 w-full h-[48px] text-white rounded-pill font-semibold text-[15px] mb-3.5 active:translate-x-[2px] active:translate-y-[2px]" style={{ background: '#25D366', border: '1.5px solid #111', boxShadow: '4px 4px 0 #111' }}>
                <WaIcon className="w-[19px] h-[19px]" />{tr(lang, 'Abrir WhatsApp', 'Open WhatsApp', 'Abrir WhatsApp')}
              </a>
            )}
            <button type="button" onClick={onClose} className="w-full h-[44px] border border-ink rounded-pill text-[14.5px] font-semibold">{tr(lang, 'Volver al proyecto', 'Back to the project', 'Voltar ao projeto')}</button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="grid gap-3">
            <p className="text-[13.5px] text-ink/65 -mt-1">
              {kind === 'callback'
                ? tr(lang, 'Dejanos tu nombre y tu número y te contactamos.', 'Leave your name and number and we will contact you.', 'Deixe seu nome e número que entramos em contato.')
                : tr(lang, 'Dejanos tu nombre y tu número y te conectamos con el equipo de ventas.', 'Leave your name and number and we will connect you with the sales team.', 'Deixe seu nome e número e conectamos você com a equipe de vendas.')}
            </p>
            <label className="block">
              <span className="block text-[12px] font-semibold uppercase tracking-label text-ink/50 mb-1">{tr(lang, 'Nombre', 'Name', 'Nome')}</span>
              <input ref={first} className={input} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} required />
            </label>
            <label className="block">
              <span className="block text-[12px] font-semibold uppercase tracking-label text-ink/50 mb-1">{tr(lang, 'Teléfono / WhatsApp', 'Phone / WhatsApp', 'Telefone / WhatsApp')}</span>
              <input className={input} value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" maxLength={30} placeholder={COUNTRY.phonePrefix ? `+${COUNTRY.phonePrefix} …` : ''} required />
            </label>
            <label className="block">
              <span className="block text-[12px] font-semibold uppercase tracking-label text-ink/50 mb-1">{tr(lang, 'Email (opcional)', 'Email (optional)', 'Email (opcional)')}</span>
              <input className={input} value={email} onChange={(e) => setEmail(e.target.value)} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={120} placeholder="nombre@email.com" />
            </label>
            {kind === 'callback' && (
              <label className="block">
                <span className="block text-[12px] font-semibold uppercase tracking-label text-ink/50 mb-1">{tr(lang, 'Mensaje (opcional)', 'Message (optional)', 'Mensagem (opcional)')}</span>
                <textarea className={`${input} h-auto min-h-[80px] py-2.5`} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} />
              </label>
            )}
            {err && <p className="text-[13px] text-[#8a2c22]" role="alert">{err}</p>}
            <button type="submit" disabled={busy} className={`flex items-center justify-center gap-2 w-full h-[50px] rounded-pill font-semibold text-[15.5px] disabled:opacity-60 ${kind === 'whatsapp' ? 'text-white active:translate-x-[2px] active:translate-y-[2px]' : 'bg-ink text-paper'}`} style={kind === 'whatsapp' ? { background: '#25D366', border: '1.5px solid #111', boxShadow: '4px 4px 0 #111' } : undefined}>
              {kind === 'whatsapp' && <WaIcon className="w-[19px] h-[19px]" />}
              {busy ? <LoadingDots /> : kind === 'whatsapp' ? tr(lang, 'Continuar a WhatsApp', 'Continue to WhatsApp', 'Continuar no WhatsApp') : tr(lang, 'Enviar', 'Send', 'Enviar')}
            </button>
            <p className="text-[11.5px] text-ink/45 leading-snug">
              {tr(lang, 'Usamos tus datos solo para responder sobre este proyecto.', 'We only use your details to reply about this project.', 'Usamos seus dados só para responder sobre este projeto.')}
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
