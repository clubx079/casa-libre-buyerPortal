'use client';
// /cuenta/desarrollador: "Soy desarrollador" sign-up → in review (or "changes asked") → overview.
// State from GET /api/developer; sign-up / corrections go to POST / PATCH /api/developer (logo upload).
import { useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr, pickLang } from '@/lib/i18n';
import { STAGES } from '@/lib/devpack/view';
import { STAGE_DB_TO_UI } from '@/lib/devpack/core';
import { card, btnPrimary, btnGhost, input, label, eyebrow, Pill, ReviewPill, PageHead, fmtDate, useDeveloper, api, ERR } from '@/components/developer/DevUi';
import WaVerify from '@/components/developer/WaVerify';
import LogoUpload from '@/components/developer/LogoUpload';
import ConfirmModal from '@/components/ConfirmModal';
import { toE164 } from '@/lib/whatsappPhone';
import { COUNTRY } from '@/lib/country';
import LoadingDots from '@/components/LoadingDots';
import { changeRows, detailsWithChanges } from '@/lib/devpack/profileChanges';

export default function DeveloperPage() {
  const [lang] = useLang();
  const { loading, data, error, reload } = useDeveloper();
  if (loading) return <LoadingDots block />;
  if (error || !data) return <div className={`${card} p-6 text-[14px] text-ink/65`}>{ERR(lang, error)}</div>;
  const d = data.developer;
  if (!d) return <RegisterForm lang={lang} onDone={reload} me={data.me} />;
  if (d.status === 'pending') return <Pending lang={lang} d={d} />;
  if (d.status === 'needs_changes') return <RegisterForm lang={lang} onDone={reload} existing={d} me={data.me} />;
  if (d.status === 'rejected' || d.status === 'suspended') {
    return (
      <div className={`${card} p-6 max-w-2xl`}>
        <Pill tone="bad">{d.status === 'rejected' ? tr(lang, 'No aprobada', 'Not approved', 'Não aprovada') : tr(lang, 'Suspendida', 'Suspended', 'Suspensa')}</Pill>
        <h1 className="mt-3 text-[24px] font-bold tracking-head">{d.brand}</h1>
        <p className="mt-2 text-[14px] text-ink/65">{d.review_note || tr(lang, 'Escribinos si creés que es un error.', 'Write to us if you think this is a mistake.', 'Escreva para nós se achar que é um erro.')}</p>
      </div>
    );
  }
  return <Overview lang={lang} data={data} reload={reload} />;
}

// ── 1. "Soy desarrollador" form (also used to fix what the team asked to change)
// Exactly ONE WhatsApp sales number (owner 2026-12-07): the account's own WhatsApp is offered first
// (verified -> no code; not verified -> a code), or another number -> a code (WaVerify). More numbers
// come after the plan is paid (overview -> "Sales WhatsApp numbers").
function RegisterForm({ lang, onDone, existing = null, me = null }) {
  const [f, setF] = useState({ legal: existing?.legal_name || '', brand: existing?.brand || '', ruc: existing?.tax_id || '', website: existing?.website || '', instagram: existing?.instagram || '', facebook: existing?.facebook || '', about: existing?.about || '', founded: existing?.founded_year || '' });
  const e164 = (x) => toE164(x, COUNTRY.phonePrefix);
  const acct = e164(me?.phone);
  const kept = existing ? e164((existing.sales_whatsapp || [])[0]) : null;   // already on the row (proven when added)
  const [choice, setChoice] = useState(acct && (!kept || kept === acct) ? 'account' : 'other');
  const [other, setOther] = useState(kept && kept !== acct ? kept : '');
  const [proof, setProof] = useState({ phone: '', proof: '' });
  const [logo, setLogo] = useState(existing?.logo_url ? { url: existing.logo_url, file: null, token: '' } : null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const number = choice === 'account' && acct ? acct : e164(other);
  const ready = !!number && ((choice === 'account' && me?.phoneVerified && number === acct) || number === kept || proof.phone === number);

  const submit = async (e) => {
    e.preventDefault();
    if (!f.legal.trim() || !f.brand.trim() || !f.ruc.trim() || !number) { setErr(tr(lang, 'Completá razón social, nombre comercial, RUC y tu WhatsApp de ventas.', 'Fill in legal name, brand name, tax ID and your sales WhatsApp.', 'Preencha razão social, nome comercial, CNPJ/RUC e seu WhatsApp de vendas.')); return; }
    if (!ready) { setErr(tr(lang, 'Confirmá tu WhatsApp de ventas con el código antes de enviar.', 'Confirm your sales WhatsApp with the code before sending.', 'Confirme seu WhatsApp de vendas com o código antes de enviar.')); return; }
    const form = new FormData();
    Object.entries(f).forEach(([k, v]) => form.append(k, String(v ?? '')));
    form.append('phones', number);
    if (proof.phone === number && proof.proof) form.append('phone_proof', proof.proof);
    if (logo?.file) { form.append('logo', logo.file); if (logo.token) form.append('logo_token', logo.token); }
    form.append('lang', lang);
    setBusy(true); setErr('');
    const r = await api('/api/developer', { method: existing ? 'PATCH' : 'POST', form });
    setBusy(false);
    if (!r.ok) { setErr(r.error === 'wrong_logo' ? r.message : signupErr(lang, r.error, r)); return; }
    onDone();
  };

  const radio = (on) => `flex items-start gap-3 rounded-input border px-3.5 py-3 cursor-pointer ${on ? 'border-ink bg-card' : 'border-ink/20 hover:bg-ink/5'}`;
  return (
    <div>
      <PageHead title={existing ? tr(lang, 'Corregí tus datos', 'Fix your details', 'Corrija seus dados') : tr(lang, 'Soy desarrollador', 'I am a developer', 'Sou incorporadora')}
        sub={tr(lang, 'Publicá tus proyectos en Casa-Libre con la misma cuenta. El equipo revisa tus datos antes de activar el área.', 'List your projects on Casa-Libre with the same account. The team checks your details before turning the area on.', 'Publique seus projetos na Casa-Libre com a mesma conta. A equipe revisa seus dados antes de ativar a área.')} />
      {existing?.review_note && (
        <div className="mb-4 max-w-2xl rounded-input border border-[#e7cf9f] bg-[#f6ead2] px-4 py-3 text-[13.5px] text-[#7a5413]">
          <b>{tr(lang, 'El equipo pidió cambios:', 'The team asked for changes:', 'A equipe pediu alterações:')}</b> {existing.review_note}
        </div>
      )}
      <form onSubmit={submit} className={`${card} p-5 md:p-6 grid gap-5 max-w-2xl`}>
        <div className="grid sm:grid-cols-2 gap-4">
          <div><label className={label}>{tr(lang, 'Razón social', 'Company legal name', 'Razão social')}</label><input className={input} value={f.legal} onChange={set('legal')} placeholder="Ejemplo Desarrollos S.A." /></div>
          <div><label className={label}>{tr(lang, 'Nombre comercial', 'Brand name', 'Nome comercial')}</label><input className={input} value={f.brand} onChange={set('brand')} placeholder="Ejemplo Desarrollos" /></div>
          <div><label className={label}>RUC</label><input className={input} value={f.ruc} onChange={set('ruc')} placeholder="80000000-0" /></div>
          <div><label className={label}>{tr(lang, 'Año de fundación (opcional)', 'Year founded (optional)', 'Ano de fundação (opcional)')}</label><input className={input} inputMode="numeric" value={f.founded} onChange={set('founded')} placeholder="2012" /></div>
        </div>

        <div>
          <label className={label}>{tr(lang, 'Logo', 'Logo', 'Logo')}</label>
          <LogoUpload lang={lang} value={logo} onChange={setLogo} />
        </div>

        <div data-testid="dev-signup-whatsapp">
          <label className={label}>{tr(lang, 'WhatsApp de ventas', 'Sales WhatsApp', 'WhatsApp de vendas')}</label>
          <p className="text-[12.5px] text-ink/55 mb-2">{tr(lang, 'Los compradores te escriben a este número. Después de pagar tu plan podés agregar más números (según el plan).', 'Buyers message you at this number. Once your plan is paid you can add more numbers (depending on the plan).', 'Os compradores escrevem para este número. Depois de pagar o plano você pode adicionar mais números (conforme o plano).')}</p>
          {acct ? (
            <div className="grid gap-2">
              <label className={radio(choice === 'account')}>
                <input type="radio" name="wa" className="mt-1 accent-ink" checked={choice === 'account'} onChange={() => setChoice('account')} />
                <span className="min-w-0">
                  <span className="block text-[14px] font-semibold">{tr(lang, 'Mi WhatsApp', 'My WhatsApp', 'Meu WhatsApp')}: {acct}</span>
                  <span className="block text-[12.5px] text-ink/55">{me?.phoneVerified ? tr(lang, 'Ya está verificado en tu cuenta.', 'Already verified on your account.', 'Já está verificado na sua conta.') : tr(lang, 'Te enviamos un código por WhatsApp para confirmarlo.', "We'll send a WhatsApp code to confirm it.", 'Enviaremos um código por WhatsApp para confirmar.')}</span>
                </span>
              </label>
              <label className={radio(choice === 'other')}>
                <input type="radio" name="wa" className="mt-1 accent-ink" checked={choice === 'other'} onChange={() => setChoice('other')} />
                <span className="text-[14px] font-semibold">{tr(lang, 'Otro número', 'Another number', 'Outro número')}</span>
              </label>
            </div>
          ) : null}
          {(!acct || choice === 'other') && (
            <input className={`${input} ${acct ? 'mt-2' : ''}`} value={other} inputMode="tel" placeholder="+595 981 000 000" onChange={(e) => setOther(e.target.value)} data-testid="dev-signup-phone" />
          )}
          {number && ready && <div className="mt-2"><Pill tone="ok">{tr(lang, 'WhatsApp confirmado', 'WhatsApp confirmed', 'WhatsApp confirmado')}: {number}</Pill></div>}
          {number && !ready && <WaVerify key={number} lang={lang} phone={number} onProof={(p, pr) => setProof({ phone: p, proof: pr })} />}
        </div>

        <div><label className={label}>{tr(lang, 'Sitio web (opcional)', 'Website (optional)', 'Site (opcional)')}</label><input className={input} value={f.website} onChange={set('website')} placeholder="https://" /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className={label}>{tr(lang, 'Instagram (opcional)', 'Instagram (optional)', 'Instagram (opcional)')}</label><input className={input} value={f.instagram} onChange={set('instagram')} placeholder="@tuempresa" /></div>
          <div><label className={label}>{tr(lang, 'Facebook (opcional)', 'Facebook (optional)', 'Facebook (opcional)')}</label><input className={input} value={f.facebook} onChange={set('facebook')} placeholder="https://facebook.com/…" /></div>
        </div>
        <div><label className={label}>{tr(lang, 'Descripción breve', 'Short description', 'Descrição breve')}</label><textarea className={`${input} min-h-[96px]`} maxLength={600} value={f.about} onChange={set('about')} placeholder={tr(lang, 'Qué tipo de proyectos hacen y dónde.', 'What kind of projects you build and where.', 'Que tipo de projetos vocês fazem e onde.')} /></div>

        {err && <p className="text-[13px] text-[#8a2c22]">{err}</p>}
        <div><button type="submit" disabled={busy} className={btnPrimary}>{busy ? <LoadingDots /> : tr(lang, 'Enviar para revisión', 'Send for review', 'Enviar para revisão')}</button></div>
      </form>
    </div>
  );
}

// Errors of the sign-up / numbers APIs that the shared ERR (DevUi) doesn't name.
function signupErr(lang, code, x = {}) {
  const own = {
    whatsapp_unverified: tr(lang, 'Confirmá el WhatsApp con el código que te enviamos.', 'Confirm the WhatsApp with the code we sent you.', 'Confirme o WhatsApp com o código que enviamos.'),
    invalid_phone: tr(lang, 'Ese número de WhatsApp no es válido.', "That WhatsApp number isn't valid.", 'Esse número de WhatsApp não é válido.'),
    whatsapp_limit: tr(lang, `Tu plan permite ${x.limit || 1} número(s) de WhatsApp.`, `Your plan allows ${x.limit || 1} WhatsApp number(s).`, `Seu plano permite ${x.limit || 1} número(s) de WhatsApp.`),
    duplicate_phone: tr(lang, 'Ese número ya está en tu lista.', 'That number is already on your list.', 'Esse número já está na sua lista.'),
    last_number: tr(lang, 'Tiene que quedar al menos un número.', 'At least one number must stay.', 'Pelo menos um número precisa ficar.'),
    already_registered: tr(lang, 'Ya tenés una cuenta de desarrollador.', 'You already have a developer account.', 'Você já tem uma conta de incorporadora.'),
  }[code];
  return own || ERR(lang, code, x);
}

// ── 2. In review
function Pending({ lang, d }) {
  const rows = [
    [tr(lang, 'Razón social', 'Legal name', 'Razão social'), d.legal_name], [tr(lang, 'Nombre comercial', 'Brand name', 'Nome comercial'), d.brand], ['RUC', d.tax_id],
    ['WhatsApp', (d.sales_whatsapp || []).join(' · ')], [tr(lang, 'Sitio web', 'Website', 'Site'), d.website || '—'], ['Email', d.contact_email],
  ];
  return (
    <div className="grid gap-5 max-w-2xl">
      <div className={`${card} p-6`}>
        <Pill tone="warn">{tr(lang, 'En revisión', 'In review', 'Em revisão')}</Pill>
        <h1 className="mt-3 text-[clamp(22px,3.6vw,28px)] font-bold tracking-head leading-tight">{tr(lang, 'Tu cuenta de desarrollador está en revisión', 'Your developer account is in review', 'Sua conta de incorporadora está em revisão')}</h1>
        <ol className="mt-4 grid gap-2.5 text-[14px] text-ink/70">
          <li><b className="text-ink">1.</b> {tr(lang, 'El equipo de Casa-Libre revisa tus datos, normalmente el mismo día.', 'The Casa-Libre team checks your details, usually the same day.', 'A equipe da Casa-Libre revisa seus dados, normalmente no mesmo dia.')}</li>
          <li><b className="text-ink">2.</b> {tr(lang, 'Te avisamos por email y por WhatsApp cuando esté aprobada.', "We let you know by email and WhatsApp once it's approved.", 'Avisamos por e-mail e WhatsApp quando for aprovada.')}</li>
          <li><b className="text-ink">3.</b> {tr(lang, 'Elegís un plan, pagás en US$ y cargás tu primer proyecto.', 'You pick a plan, pay in US$ and add your first project.', 'Você escolhe um plano, paga em US$ e cadastra seu primeiro projeto.')}</li>
        </ol>
      </div>
      <div className={`${card} p-5`}>
        <div className={`${eyebrow} mb-3`}>{tr(lang, 'Datos enviados', 'Submitted details', 'Dados enviados')}</div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {d.logo_url && <img src={d.logo_url} alt="" className="w-14 h-14 object-contain rounded-input border border-ink/10 mb-3" />}
        <dl className="grid gap-2 text-[14px]">
          {rows.map(([k, v]) => <div key={k} className="grid grid-cols-[120px_1fr] gap-3"><dt className="text-ink/50">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}
        </dl>
        {d.about && <p className="mt-3 text-[13px] text-ink/60">{d.about}</p>}
      </div>
    </div>
  );
}

// ── 3. Approved: overview
function Overview({ lang, data, reload }) {
  const { developer: d, subscription: sub, plan, projects, enquiries, entitlement } = data;
  const units = projects.reduce((s, p) => s + p.units.length, 0);
  const statusPill = !sub ? null : sub.status === 'active' ? <Pill tone="ok">{tr(lang, 'Activo', 'Active', 'Ativo')}</Pill>
    : sub.status === 'past_due' ? <Pill tone="bad">{tr(lang, 'Pago pendiente', 'Payment due', 'Pagamento pendente')}</Pill>
      : sub.status === 'canceling' ? <Pill tone="warn">{tr(lang, 'Cancelado al fin del período', 'Ends at period end', 'Cancela no fim do período')}</Pill>
        : sub.status === 'incomplete' ? <Pill tone="warn">{sub.payment_method === 'bank' ? tr(lang, 'Esperando la transferencia', 'Waiting for the transfer', 'Aguardando a transferência') : tr(lang, 'Pago sin terminar', 'Payment not finished', 'Pagamento não concluído')}</Pill>
          : <Pill>{tr(lang, 'Cancelado', 'Canceled', 'Cancelado')}</Pill>;
  return (
    <div>
      <PageHead title={d.brand} sub={tr(lang, 'Tu área de desarrollador', 'Your developer area', 'Sua área de incorporadora')}
        action={<div className="flex flex-wrap gap-2">{entitlement?.live && projects.some((p) => p.status === 'approved') && <Link href={`/desarrolladores/${d.slug}`} className={btnGhost}>{tr(lang, 'Ver mi perfil público', 'View my public profile', 'Ver meu perfil público')}</Link>}<Link href="/cuenta/desarrollador/proyectos/nuevo" className={btnPrimary}>{tr(lang, 'Nuevo proyecto', 'New project', 'Novo projeto')}</Link></div>} />

      <div className="grid md:grid-cols-[1.2fr_1fr] gap-4 mb-6">
        <div className={`${card} p-5`}>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className={eyebrow}>{tr(lang, 'Tu plan', 'Your plan', 'Seu plano')}</span>
            {statusPill}
            {sub?.coupon_code && <Pill tone="dark">{sub.coupon_code}</Pill>}
          </div>
          {plan && sub && sub.status !== 'canceled' ? (
            <>
              <div className="text-[26px] font-bold tracking-head">{plan.name}</div>
              <div className="text-[13px] text-ink/60 mt-1">
                {sub.current_period_end ? `${tr(lang, sub.status === 'canceling' ? 'Termina el' : 'Se renueva el', sub.status === 'canceling' ? 'Ends on' : 'Renews on', sub.status === 'canceling' ? 'Termina em' : 'Renova em')} ${fmtDate(lang, sub.current_period_end)} · ` : ''}{sub.term_months > 1 ? tr(lang, `plazo de ${sub.term_months} meses, pagado por adelantado`, `${sub.term_months}-month term, paid up front`, `prazo de ${sub.term_months} meses, pago adiantado`) : `US$${plan.priceUsd}/${tr(lang, 'mes', 'mo', 'mês')}`}
              </div>
              {sub.zone && <div className="text-[13px] text-ink/60 mt-1">{tr(lang, 'Zona patrocinada', 'Sponsored zone', 'Zona patrocinada')}: <b>{sub.zone}{sub.zone_city ? `, ${sub.zone_city}` : ''}</b></div>}
            </>
          ) : (
            <div className="text-[15px] text-ink/65">{tr(lang, 'Todavía no tenés un plan activo.', "You don't have an active plan yet.", 'Você ainda não tem um plano ativo.')}</div>
          )}
          {d.founding && d.founding_until && <div className="mt-3 text-[13px] rounded-input bg-bone border border-ink/10 px-3 py-2">{tr(lang, 'Desarrollador Fundador hasta el', 'Founding Developer until', 'Incorporadora Fundadora até')} <b>{fmtDate(lang, d.founding_until)}</b></div>}
          <div className="mt-4"><Link href="/cuenta/desarrollador/plan" className="text-[13px] font-semibold underline underline-offset-4">{sub && sub.status !== 'canceled' ? tr(lang, 'Ver plan y pago', 'Plan & payment', 'Plano e pagamento') : tr(lang, 'Elegir un plan', 'Choose a plan', 'Escolher um plano')}</Link></div>
        </div>
        <div className="grid grid-cols-3 md:grid-cols-1 gap-3">
          {[[`${projects.filter((p) => p.status !== 'rejected').length} / ${plan?.maxProjects ?? '—'}`, tr(lang, 'Proyectos', 'Projects', 'Projetos')], [units, tr(lang, 'Unidades', 'Units', 'Unidades')], [enquiries?.last30 ?? 0, tr(lang, 'Consultas por WhatsApp (30 días)', 'WhatsApp enquiries (30 days)', 'Consultas no WhatsApp (30 dias)')]].map(([n, l]) => (
            <div key={l} className={`${card} p-4`}><div className="text-[22px] font-bold tracking-head">{n}</div><div className="text-[12px] text-ink/55 leading-snug">{l}</div></div>
          ))}
        </div>
      </div>

      <CompanyDetails lang={lang} developer={d} reload={reload} />
      {data.numbers && <SalesNumbers lang={lang} numbers={data.numbers} reload={reload} />}
      <CompanyLogo lang={lang} developer={d} reload={reload} />

      <div className={`${card} overflow-hidden`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-ink/10">
          <span className="font-semibold">{tr(lang, 'Tus proyectos', 'Your projects', 'Seus projetos')}</span>
          <Link href="/cuenta/desarrollador/proyectos" className="text-[13px] font-semibold underline underline-offset-4">{tr(lang, 'Ver todos', 'See all', 'Ver todos')}</Link>
        </div>
        <ul>
          {projects.length === 0 && <li className="px-5 py-4 text-[14px] text-ink/55">{tr(lang, 'Todavía no cargaste proyectos.', "You haven't added projects yet.", 'Você ainda não cadastrou projetos.')}</li>}
          {projects.map((p) => {
            const photo = [...(p.photos || []), ...(p.renders || [])].map((x) => (typeof x === 'string' ? x : x?.url)).find(Boolean);
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 border-b border-ink/10 last:border-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {photo ? <img src={photo} alt="" className="w-14 h-10 rounded-[8px] object-cover bg-hatch1 shrink-0" /> : <span className="w-14 h-10 rounded-[8px] bg-hatch1 shrink-0" />}
                <div className="min-w-0 flex-1">
                  <div className="font-semibold truncate">{p.name}</div>
                  <div className="text-[12px] text-ink/55">{p.zone}, {p.city} · {pickLang(STAGES[STAGE_DB_TO_UI[p.stage]], lang)} · {p.units.filter((u) => u.unit_availability === 'available').length}/{p.units.length} {tr(lang, 'disponibles', 'available', 'disponíveis')}</div>
                </div>
                <ReviewPill lang={lang} status={p.status} />
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

// ── Company details (approved): shown on the overview with an Edit button. Owner 2026-12-07: an
// edit goes to the team for approval again (PATCH /api/developer → pending_changes); the account
// and its projects stay live with the current details until the team approves the changes.
const DETAIL_LABEL = (lang) => ({
  brand: tr(lang, 'Nombre comercial', 'Brand name', 'Nome comercial'), legal_name: tr(lang, 'Razón social', 'Legal name', 'Razão social'), tax_id: 'RUC',
  founded_year: tr(lang, 'Año de fundación', 'Year founded', 'Ano de fundação'), website: tr(lang, 'Sitio web', 'Website', 'Site'),
  instagram: 'Instagram', facebook: 'Facebook', about: tr(lang, 'Descripción', 'Description', 'Descrição'),
});
function CompanyDetails({ lang, developer: d, reload }) {
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [flash, setFlash] = useState('');
  const L = DETAIL_LABEL(lang);
  const waiting = changeRows(d);
  const show = (v) => (v == null || v === '' ? '—' : String(v));

  const open = () => {
    const x = detailsWithChanges(d);   // start from the waiting changes, if any
    setF({ brand: x.brand || '', legal: x.legal_name || '', ruc: x.tax_id || '', founded: x.founded_year || '', website: x.website || '', instagram: x.instagram || '', facebook: x.facebook || '', about: x.about || '' });
    setErr(''); setFlash(''); setEditing(true);
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    if (!f.legal.trim() || !f.brand.trim() || !f.ruc.trim()) { setErr(tr(lang, 'Razón social, nombre comercial y RUC no pueden quedar vacíos.', "Legal name, brand name and tax ID can't be empty.", 'Razão social, nome comercial e RUC não podem ficar vazios.')); return; }
    setBusy(true); setErr('');
    const r = await api('/api/developer', { method: 'PATCH', body: { ...f, details: '1', lang } });
    setBusy(false);
    if (!r.ok) { setErr(signupErr(lang, r.error, r)); return; }
    setEditing(false);
    setFlash(r.developer?.pending_changes
      ? tr(lang, 'Enviamos tus cambios al equipo para aprobarlos. Tu cuenta y tus proyectos siguen publicados mientras tanto.', 'Your changes were sent to the team for approval. Your account and your projects stay live meanwhile.', 'Suas alterações foram enviadas para aprovação da equipe. Sua conta e seus projetos continuam publicados enquanto isso.')
      : tr(lang, 'No hay cambios para enviar.', 'There are no changes to send.', 'Não há alterações para enviar.'));
    reload();
  };

  const rows = ['brand', 'legal_name', 'tax_id', 'founded_year', 'website', 'instagram', 'facebook'];
  return (
    <div className={`${card} p-5 mb-6`} data-testid="dev-details">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{tr(lang, 'Datos de tu empresa', 'Your company details', 'Dados da sua empresa')}</span>
        {!editing && <button type="button" onClick={open} className={btnGhost} data-testid="dev-details-edit">{tr(lang, 'Editar', 'Edit', 'Editar')}</button>}
      </div>

      {waiting.length > 0 && !editing && (
        <div className="mt-3 rounded-input border border-[#e7cf9f] bg-[#f6ead2] px-4 py-3 text-[13.5px] text-[#7a5413]" data-testid="dev-details-waiting">
          <b>{tr(lang, 'Cambios en revisión', 'Changes in review', 'Alterações em revisão')}</b>{d.changes_submitted_at ? ` · ${fmtDate(lang, d.changes_submitted_at)}` : ''}
          <p className="mt-1">{tr(lang, 'El equipo revisa estos cambios. Mientras tanto tu cuenta y tus proyectos siguen publicados con los datos actuales.', 'The team is reviewing these changes. Meanwhile your account and your projects stay live with the current details.', 'A equipe está revisando estas alterações. Enquanto isso sua conta e seus projetos continuam publicados com os dados atuais.')}</p>
          <ul className="mt-2 grid gap-1">
            {waiting.map((w) => <li key={w.field} className="break-words"><span className="font-semibold">{L[w.field]}:</span> {show(w.from)} <span aria-hidden="true">→</span> <b>{show(w.to)}</b></li>)}
          </ul>
        </div>
      )}
      {!waiting.length && d.changes_note && !editing && (
        <div className="mt-3 rounded-input bg-[#f5dfdc] text-[#8a2c22] px-4 py-3 text-[13.5px]">
          <b>{tr(lang, 'El equipo no aprobó tus últimos cambios:', "The team didn't approve your last changes:", 'A equipe não aprovou suas últimas alterações:')}</b> {d.changes_note}
        </div>
      )}

      {!editing ? (
        <>
          <dl className="mt-3 grid gap-2 text-[14px]">
            {rows.map((k) => <div key={k} className="grid grid-cols-[130px_1fr] gap-3"><dt className="text-ink/50">{L[k]}</dt><dd className="min-w-0 break-words">{show(d[k])}</dd></div>)}
            <div className="grid grid-cols-[130px_1fr] gap-3"><dt className="text-ink/50">Email</dt><dd className="min-w-0 break-words">{show(d.contact_email)}</dd></div>
          </dl>
          {d.about && <p className="mt-3 text-[13px] text-ink/60 whitespace-pre-line">{d.about}</p>}
          {flash && <p className="mt-3 text-[13px] text-[#24533a]">{flash}</p>}
        </>
      ) : (
        <form onSubmit={save} className="mt-4 grid gap-4" data-testid="dev-details-form">
          <p className="text-[13px] text-ink/60">{tr(lang, 'Los cambios se envían al equipo para aprobarlos de nuevo. Tu cuenta y tus proyectos siguen publicados mientras tanto.', 'Changes are sent to the team to approve again. Your account and your projects stay live meanwhile.', 'As alterações são enviadas para a equipe aprovar de novo. Sua conta e seus projetos continuam publicados enquanto isso.')}</p>
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label className={label}>{L.legal_name}</label><input className={input} value={f.legal} onChange={set('legal')} /></div>
            <div><label className={label}>{L.brand}</label><input className={input} value={f.brand} onChange={set('brand')} /></div>
            <div><label className={label}>RUC</label><input className={input} value={f.ruc} onChange={set('ruc')} /></div>
            <div><label className={label}>{tr(lang, 'Año de fundación (opcional)', 'Year founded (optional)', 'Ano de fundação (opcional)')}</label><input className={input} inputMode="numeric" value={f.founded} onChange={set('founded')} placeholder="2012" /></div>
          </div>
          <div><label className={label}>{tr(lang, 'Sitio web (opcional)', 'Website (optional)', 'Site (opcional)')}</label><input className={input} value={f.website} onChange={set('website')} placeholder="https://" /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className={label}>{tr(lang, 'Instagram (opcional)', 'Instagram (optional)', 'Instagram (opcional)')}</label><input className={input} value={f.instagram} onChange={set('instagram')} placeholder="@tuempresa" /></div>
            <div><label className={label}>{tr(lang, 'Facebook (opcional)', 'Facebook (optional)', 'Facebook (opcional)')}</label><input className={input} value={f.facebook} onChange={set('facebook')} placeholder="https://facebook.com/…" /></div>
          </div>
          <div><label className={label}>{tr(lang, 'Descripción breve', 'Short description', 'Descrição breve')}</label><textarea className={`${input} min-h-[96px]`} maxLength={600} value={f.about} onChange={set('about')} /></div>
          {err && <p className="text-[13px] text-[#8a2c22]">{err}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={btnPrimary} data-testid="dev-details-save">{busy ? <LoadingDots /> : tr(lang, 'Enviar cambios para aprobar', 'Send changes for approval', 'Enviar alterações para aprovação')}</button>
            <button type="button" onClick={() => setEditing(false)} disabled={busy} className={btnGhost}>{tr(lang, 'Cancelar', 'Cancel', 'Cancelar')}</button>
          </div>
        </form>
      )}
    </div>
  );
}

// ── Company logo (approved developers can change it any time; same AI check as at sign-up)
function CompanyLogo({ lang, developer, reload }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const value = developer.logo_url ? { url: developer.logo_url, file: null, token: '' } : null;
  const save = async (v) => {
    if (!v?.file) return;
    const form = new FormData();
    form.append('logo', v.file); if (v.token) form.append('logo_token', v.token); form.append('lang', lang);
    setBusy(true); setErr(''); setDone(false);
    const r = await api('/api/developer', { method: 'PATCH', form });
    setBusy(false);
    if (!r.ok) { setErr(r.error === 'wrong_logo' ? r.message : signupErr(lang, r.error, r)); return; }
    setDone(true); reload();
  };
  return (
    <div className={`${card} p-5 mb-6`} data-testid="dev-logo">
      <div className="font-semibold mb-3">{tr(lang, 'Logo de tu empresa', 'Your company logo', 'Logo da sua empresa')}</div>
      <LogoUpload lang={lang} value={value} onChange={save} />
      {busy && <p className="mt-2 text-[13px] text-ink/55"><LoadingDots /></p>}
      {done && !busy && <p className="mt-2 text-[13px] text-[#24533a]">{tr(lang, 'Logo actualizado.', 'Logo updated.', 'Logo atualizado.')}</p>}
      {err && <p className="mt-2 text-[13px] text-[#8a2c22]">{err}</p>}
    </div>
  );
}

// ── 4. Sales WhatsApp numbers (after the plan is paid): up to plan.maxWhatsapp, each confirmed by a
// WhatsApp code (or the account's own verified WhatsApp). Over the limit after a downgrade: kept,
// and buyer enquiries take turns between the numbers the plan allows (Roland: round robin).
function SalesNumbers({ lang, numbers, reload }) {
  const [adding, setAdding] = useState(false);
  const [replacing, setReplacing] = useState(null);   // the number being changed ("Change number")
  const [phone, setPhone] = useState('');
  const [askRemove, setAskRemove] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const e164 = toE164(phone, COUNTRY.phonePrefix);
  const list = numbers.numbers || [];

  const add = async (p, proof) => {
    setBusy(true); setErr('');
    const r = await api('/api/developer/numbers', { method: 'POST', body: { phone: p, proof, ...(replacing ? { replace: replacing } : {}) } });
    setBusy(false);
    if (!r.ok) { setErr(signupErr(lang, r.error, r)); return; }
    setAdding(false); setReplacing(null); setPhone(''); reload();
  };
  const remove = async () => {
    setBusy(true); setErr('');
    const r = await api('/api/developer/numbers', { method: 'DELETE', body: { phone: askRemove } });
    setBusy(false); setAskRemove(null);
    if (!r.ok) { setErr(signupErr(lang, r.error, r)); return; }
    reload();
  };

  return (
    <div className={`${card} p-5 mb-6`} data-testid="dev-numbers">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{tr(lang, 'Números de WhatsApp de ventas', 'Sales WhatsApp numbers', 'Números de WhatsApp de vendas')}</span>
        {numbers.live && <span className="text-[12.5px] text-ink/55">{tr(lang, `Tu plan incluye ${numbers.max}`, `Your plan includes ${numbers.max}`, `Seu plano inclui ${numbers.max}`)}</span>}
      </div>
      <p className="text-[12.5px] text-ink/55 mt-1">{tr(lang, 'Las consultas de los compradores se reparten entre tus números, una a cada número por turno.', 'Buyer enquiries are shared between your numbers, one number after the other.', 'As consultas dos compradores são divididas entre seus números, um número de cada vez.')}</p>
      <ul className="mt-3 grid gap-2">
        {list.map((n) => (
          <li key={n.phone} className="flex flex-wrap items-center gap-3 rounded-input border border-ink/15 px-3.5 py-2.5">
            <span className="font-mono text-[14px]">{n.phone}</span>
            {!n.inRotation && <Pill tone="warn">{tr(lang, 'No recibe consultas', 'Gets no enquiries', 'Não recebe consultas')}</Pill>}
            <button type="button" onClick={() => { setErr(''); setReplacing(n.phone); setAdding(true); setPhone(''); }} disabled={busy} className="ml-auto text-[13px] font-semibold underline underline-offset-4">{tr(lang, 'Cambiar', 'Change', 'Trocar')}</button>
            {list.length > 1 && <button type="button" onClick={() => { setErr(''); setAskRemove(n.phone); }} disabled={busy} className="text-[13px] font-semibold text-[#8a2c22] underline underline-offset-4">{tr(lang, 'Quitar', 'Remove', 'Remover')}</button>}
          </li>
        ))}
      </ul>
      {numbers.over > 0 && <p className="mt-2 text-[12.5px] text-[#7a5413]">{tr(lang, 'Tu plan actual permite menos números: los marcados se guardan pero no reciben consultas. Mejorá tu plan para usarlos.', 'Your current plan allows fewer numbers: the marked ones are kept but get no enquiries. Upgrade your plan to use them.', 'Seu plano atual permite menos números: os marcados ficam guardados mas não recebem consultas. Melhore seu plano para usá-los.')}</p>}
      {numbers.canAdd && numbers.live && !adding && <button type="button" onClick={() => { setErr(''); setReplacing(null); setAdding(true); }} className="mt-3 text-[13px] font-semibold underline underline-offset-4">{tr(lang, '+ Agregar un número', '+ Add a number', '+ Adicionar um número')}</button>}
      {adding && (
        <div className="mt-3">
          {replacing && <p className="mb-2 text-[12.5px] text-ink/60">{tr(lang, `Nuevo número en lugar de ${replacing}:`, `New number instead of ${replacing}:`, `Novo número no lugar de ${replacing}:`)}</p>}
          <div className="flex gap-2">
            <input className={input} value={phone} inputMode="tel" placeholder="+595 981 000 000" onChange={(e) => setPhone(e.target.value)} data-testid="dev-numbers-phone" />
            <button type="button" onClick={() => { setAdding(false); setReplacing(null); setPhone(''); setErr(''); }} className={btnGhost}>{tr(lang, 'Cancelar', 'Cancel', 'Cancelar')}</button>
          </div>
          {e164 && <WaVerify key={e164} lang={lang} phone={e164} onProof={add} testId="dev-numbers-check" />}
        </div>
      )}
      {numbers.live && !numbers.canAdd && numbers.over === 0 && !adding && <p className="mt-3 text-[12.5px] text-ink/50">{tr(lang, 'Llegaste al máximo de números de tu plan.', "You've reached your plan's number limit.", 'Você atingiu o limite de números do seu plano.')}</p>}
      {err && <p className="mt-2 text-[13px] text-[#8a2c22]">{err}</p>}
      <ConfirmModal open={!!askRemove} title={tr(lang, '¿Quitar este número?', 'Remove this number?', 'Remover este número?')}
        message={tr(lang, `${askRemove || ''} deja de recibir consultas de compradores.`, `${askRemove || ''} stops getting buyer enquiries.`, `${askRemove || ''} deixa de receber consultas.`)}
        confirmLabel={busy ? <LoadingDots /> : tr(lang, 'Sí, quitar', 'Yes, remove', 'Sim, remover')} cancelLabel={tr(lang, 'Cancelar', 'Cancel', 'Cancelar')}
        danger busy={busy} onConfirm={remove} onCancel={() => setAskRemove(null)} />
    </div>
  );
}
