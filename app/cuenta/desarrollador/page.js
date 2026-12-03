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

export default function DeveloperPage() {
  const [lang] = useLang();
  const { loading, data, error, reload } = useDeveloper();
  if (loading) return <div className="text-ink/40 font-mono text-[13px]">…</div>;
  if (error || !data) return <div className={`${card} p-6 text-[14px] text-ink/65`}>{ERR(lang, error)}</div>;
  const d = data.developer;
  if (!d) return <RegisterForm lang={lang} onDone={reload} />;
  if (d.status === 'pending') return <Pending lang={lang} d={d} />;
  if (d.status === 'needs_changes') return <RegisterForm lang={lang} onDone={reload} existing={d} />;
  if (d.status === 'rejected' || d.status === 'suspended') {
    return (
      <div className={`${card} p-6 max-w-2xl`}>
        <Pill tone="bad">{d.status === 'rejected' ? tr(lang, 'No aprobada', 'Not approved', 'Não aprovada') : tr(lang, 'Suspendida', 'Suspended', 'Suspensa')}</Pill>
        <h1 className="mt-3 text-[24px] font-bold tracking-head">{d.brand}</h1>
        <p className="mt-2 text-[14px] text-ink/65">{d.review_note || tr(lang, 'Escribinos si creés que es un error.', 'Write to us if you think this is a mistake.', 'Escreva para nós se achar que é um erro.')}</p>
      </div>
    );
  }
  return <Overview lang={lang} data={data} />;
}

// ── 1. "Soy desarrollador" form (also used to fix what the team asked to change)
function RegisterForm({ lang, onDone, existing = null }) {
  const [f, setF] = useState({ legal: existing?.legal_name || '', brand: existing?.brand || '', ruc: existing?.tax_id || '', website: existing?.website || '', instagram: existing?.instagram || '', facebook: existing?.facebook || '', about: existing?.about || '', founded: existing?.founded_year || '' });
  const [phones, setPhones] = useState(existing?.sales_whatsapp?.length ? existing.sales_whatsapp : ['']);
  const [logo, setLogo] = useState(existing?.logo_url ? { url: existing.logo_url, file: null } : null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const pickLogo = (e) => { const file = e.target.files?.[0]; if (!file) return; setLogo({ url: URL.createObjectURL(file), file }); };
  const submit = async (e) => {
    e.preventDefault();
    const nums = phones.map((p) => p.trim()).filter(Boolean);
    if (!f.legal.trim() || !f.brand.trim() || !f.ruc.trim() || !nums.length) { setErr(tr(lang, 'Completá razón social, nombre comercial, RUC y al menos un WhatsApp.', 'Fill in legal name, brand name, tax ID and at least one WhatsApp.', 'Preencha razão social, nome comercial, CNPJ/RUC e pelo menos um WhatsApp.')); return; }
    const form = new FormData();
    Object.entries(f).forEach(([k, v]) => form.append(k, String(v ?? '')));
    nums.forEach((n) => form.append('phones', n));
    if (logo?.file) form.append('logo', logo.file);
    setBusy(true); setErr('');
    const r = await api('/api/developer', { method: existing ? 'PATCH' : 'POST', form });
    setBusy(false);
    if (!r.ok) { setErr(ERR(lang, r.error, r)); return; }
    onDone();
  };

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
          <div className="flex items-center gap-4">
            <span className="w-16 h-16 shrink-0 rounded-input border border-ink/15 bg-bone overflow-hidden grid place-items-center text-[11px] text-ink/40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {logo ? <img src={logo.url} alt="" className="w-full h-full object-contain" /> : 'Logo'}
            </span>
            <label className={`${btnGhost} cursor-pointer`}>
              {logo ? tr(lang, 'Cambiar', 'Change', 'Trocar') : tr(lang, 'Subir logo', 'Upload logo', 'Enviar logo')}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={pickLogo} />
            </label>
          </div>
        </div>

        <div>
          <label className={label}>{tr(lang, 'WhatsApp de ventas (1 a 5)', 'Sales WhatsApp numbers (1 to 5)', 'WhatsApp de vendas (1 a 5)')}</label>
          <div className="grid gap-2">
            {phones.map((p, i) => (
              <div key={i} className="flex gap-2">
                <input className={input} value={p} inputMode="tel" placeholder="+595 981 000 000" onChange={(e) => setPhones(phones.map((x, j) => (j === i ? e.target.value : x)))} />
                {phones.length > 1 && <button type="button" onClick={() => setPhones(phones.filter((_, j) => j !== i))} aria-label={tr(lang, 'Quitar', 'Remove', 'Remover')} className="w-11 shrink-0 rounded-input border border-ink/20 text-ink/50 hover:bg-ink/5">×</button>}
              </div>
            ))}
          </div>
          {phones.length < 5 && <button type="button" onClick={() => setPhones([...phones, ''])} className="mt-2 text-[13px] font-semibold underline underline-offset-4">{tr(lang, '+ Agregar otro número', '+ Add another number', '+ Adicionar outro número')}</button>}
          <p className="text-[12px] text-ink/45 mt-1.5">{tr(lang, 'Las consultas de compradores rotan entre estos números (tu plan define cuántos se usan).', 'Buyer enquiries rotate between these numbers (your plan sets how many are used).', 'As consultas alternam entre estes números (seu plano define quantos são usados).')}</p>
        </div>

        <div><label className={label}>{tr(lang, 'Sitio web (opcional)', 'Website (optional)', 'Site (opcional)')}</label><input className={input} value={f.website} onChange={set('website')} placeholder="https://" /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className={label}>{tr(lang, 'Instagram (opcional)', 'Instagram (optional)', 'Instagram (opcional)')}</label><input className={input} value={f.instagram} onChange={set('instagram')} placeholder="@tuempresa" /></div>
          <div><label className={label}>{tr(lang, 'Facebook (opcional)', 'Facebook (optional)', 'Facebook (opcional)')}</label><input className={input} value={f.facebook} onChange={set('facebook')} placeholder="https://facebook.com/…" /></div>
        </div>
        <div><label className={label}>{tr(lang, 'Descripción breve', 'Short description', 'Descrição breve')}</label><textarea className={`${input} min-h-[96px]`} maxLength={600} value={f.about} onChange={set('about')} placeholder={tr(lang, 'Qué tipo de proyectos hacen y dónde.', 'What kind of projects you build and where.', 'Que tipo de projetos vocês fazem e onde.')} /></div>

        {err && <p className="text-[13px] text-[#8a2c22]">{err}</p>}
        <div><button type="submit" disabled={busy} className={btnPrimary}>{busy ? '…' : tr(lang, 'Enviar para revisión', 'Send for review', 'Enviar para revisão')}</button></div>
      </form>
    </div>
  );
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
function Overview({ lang, data }) {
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
                {sub.current_period_end ? `${tr(lang, sub.status === 'canceling' ? 'Termina el' : 'Se renueva el', sub.status === 'canceling' ? 'Ends on' : 'Renews on', sub.status === 'canceling' ? 'Termina em' : 'Renova em')} ${fmtDate(lang, sub.current_period_end)} · ` : ''}US${plan.priceUsd}/{tr(lang, 'mes', 'mo', 'mês')}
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
