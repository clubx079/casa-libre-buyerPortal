'use client';
// /cuenta/desarrollador: "Soy desarrollador" sign-up → pending review → overview dashboard.
// Phase 1: front-end only. The state switcher ("Vista de prueba") and ?estado=sin-registrar|pendiente|aprobado
// let the team look at the three states; the form only fills local state.
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLang } from '@/lib/useLang';
import { tr, pickLang } from '@/lib/i18n';
import { ME, FOUNDING, STAGES, planOf, unitsOf, availableUnits } from '@/lib/devPackagesMock';
import { card, btnPrimary, btnGhost, input, label, eyebrow, Pill, ReviewPill, PageHead, myProjects, fmtDate } from '@/components/developer/DevUi';

const STATES = ['sin-registrar', 'pendiente', 'aprobado'];
const COUNTRIES = ['Paraguay', 'Argentina', 'Bolivia', 'Uruguay', 'Venezuela', 'El Salvador', 'Brasil', 'Chile', 'Otro'];

export default function DeveloperPage() {
  return <Suspense fallback={null}><DeveloperInner /></Suspense>;
}

function DeveloperInner() {
  const [lang] = useLang();
  const router = useRouter();
  const params = useSearchParams();
  const fromQuery = STATES.includes(params.get('estado')) ? params.get('estado') : 'aprobado';
  const [state, setState] = useState(fromQuery);
  const [submitted, setSubmitted] = useState(null);
  useEffect(() => { setState(fromQuery); }, [fromQuery]);

  const go = (s) => { setState(s); router.replace(`/cuenta/desarrollador?estado=${s}`, { scroll: false }); };
  const names = { 'sin-registrar': tr(lang, 'Sin registrar', 'Not registered', 'Sem cadastro'), pendiente: tr(lang, 'Pendiente', 'Pending', 'Pendente'), aprobado: tr(lang, 'Aprobado', 'Approved', 'Aprovado') };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-2 text-[12px]">
        <span className="text-ink/45">{tr(lang, 'Vista de prueba:', 'Test view:', 'Visualização de teste:')}</span>
        <div className="flex items-center border border-ink/20 rounded-pill p-[3px]">
          {STATES.map((s) => <button key={s} onClick={() => go(s)} className={`px-3 py-1 rounded-pill font-semibold ${state === s ? 'bg-ink text-paper' : 'text-ink/55'}`}>{names[s]}</button>)}
        </div>
      </div>
      {state === 'sin-registrar' && <RegisterForm lang={lang} onSubmit={(d) => { setSubmitted(d); go('pendiente'); }} />}
      {state === 'pendiente' && <Pending lang={lang} data={submitted} />}
      {state === 'aprobado' && <Overview lang={lang} />}
    </div>
  );
}

// ── 1. Not registered: "Soy desarrollador" form
function RegisterForm({ lang, onSubmit }) {
  const [f, setF] = useState({ legal: '', brand: '', ruc: '', country: 'Paraguay', website: '', about: '' });
  const [phones, setPhones] = useState(['']);
  const [logo, setLogo] = useState(null);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const pickLogo = (e) => { const file = e.target.files?.[0]; if (!file) return; setLogo({ name: file.name, url: URL.createObjectURL(file) }); };
  const submit = (e) => {
    e.preventDefault();
    const nums = phones.map((p) => p.trim()).filter(Boolean);
    if (!f.legal.trim() || !f.brand.trim() || !f.ruc.trim() || !nums.length) { setErr(tr(lang, 'Completá razón social, nombre comercial, RUC y al menos un WhatsApp.', 'Fill in legal name, brand name, tax ID and at least one WhatsApp.', 'Preencha razão social, nome comercial, CNPJ/RUC e pelo menos um WhatsApp.')); return; }
    onSubmit({ ...f, phones: nums, logo });
  };

  return (
    <div>
      <PageHead title={tr(lang, 'Soy desarrollador', 'I am a developer', 'Sou incorporadora')}
        sub={tr(lang, 'Publicá tus proyectos en Casa-Libre con la misma cuenta. El equipo revisa tus datos antes de activar el área.', 'List your projects on Casa-Libre with the same account. The team checks your details before turning the area on.', 'Publique seus projetos na Casa-Libre com a mesma conta. A equipe revisa seus dados antes de ativar a área.')} />
      <form onSubmit={submit} className={`${card} p-5 md:p-6 grid gap-5 max-w-2xl`}>
        <div className="grid sm:grid-cols-2 gap-4">
          <div><label className={label}>{tr(lang, 'Razón social', 'Company legal name', 'Razão social')}</label><input className={input} value={f.legal} onChange={set('legal')} placeholder="Ejemplo Desarrollos S.A." /></div>
          <div><label className={label}>{tr(lang, 'Nombre comercial', 'Brand name', 'Nome comercial')}</label><input className={input} value={f.brand} onChange={set('brand')} placeholder="Ejemplo Desarrollos" /></div>
          <div><label className={label}>RUC</label><input className={input} value={f.ruc} onChange={set('ruc')} placeholder="80000000-0" /></div>
          <div><label className={label}>{tr(lang, 'País', 'Country', 'País')}</label>
            <select className={input} value={f.country} onChange={set('country')}>{COUNTRIES.map((c) => <option key={c}>{c}</option>)}</select></div>
        </div>

        <div>
          <label className={label}>{tr(lang, 'Logo', 'Logo', 'Logo')}</label>
          <div className="flex items-center gap-4">
            <span className="w-16 h-16 shrink-0 rounded-input border border-ink/15 bg-bone overflow-hidden grid place-items-center text-[11px] text-ink/40">
              {logo ? <img src={logo.url} alt="" className="w-full h-full object-contain" /> : 'Logo'}
            </span>
            <label className={`${btnGhost} cursor-pointer`}>
              {logo ? tr(lang, 'Cambiar', 'Change', 'Trocar') : tr(lang, 'Subir logo', 'Upload logo', 'Enviar logo')}
              <input type="file" accept="image/*" className="hidden" onChange={pickLogo} />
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
          <p className="text-[12px] text-ink/45 mt-1.5">{tr(lang, 'Las consultas de compradores rotan entre estos números.', 'Buyer enquiries rotate between these numbers.', 'As consultas dos compradores alternam entre estes números.')}</p>
        </div>

        <div><label className={label}>{tr(lang, 'Sitio web (opcional)', 'Website (optional)', 'Site (opcional)')}</label><input className={input} value={f.website} onChange={set('website')} placeholder="https://" /></div>
        <div><label className={label}>{tr(lang, 'Descripción breve', 'Short description', 'Descrição breve')}</label><textarea className={`${input} min-h-[96px]`} maxLength={400} value={f.about} onChange={set('about')} placeholder={tr(lang, 'Qué tipo de proyectos hacen y dónde.', 'What kind of projects you build and where.', 'Que tipo de projetos vocês fazem e onde.')} /></div>

        {err && <p className="text-[13px] text-[#8a2c22]">{err}</p>}
        <div><button type="submit" className={btnPrimary}>{tr(lang, 'Enviar para revisión', 'Send for review', 'Enviar para revisão')}</button></div>
      </form>
    </div>
  );
}

// ── 2. Pending review
function Pending({ lang, data }) {
  const d = data || { legal: ME.developer.legal, brand: ME.developer.brand, ruc: '80012345-6', country: 'Paraguay', phones: ['+595 981 000 001', '+595 981 000 002'], website: '', about: ME.developer.about };
  const rows = [
    [tr(lang, 'Razón social', 'Legal name', 'Razão social'), d.legal], [tr(lang, 'Nombre comercial', 'Brand name', 'Nome comercial'), d.brand], ['RUC', d.ruc],
    [tr(lang, 'País', 'Country', 'País'), d.country], ['WhatsApp', (d.phones || []).join(' · ')], [tr(lang, 'Sitio web', 'Website', 'Site'), d.website || '—'],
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
        {d.logo && <img src={d.logo.url} alt="" className="w-14 h-14 object-contain rounded-input border border-ink/10 mb-3" />}
        <dl className="grid gap-2 text-[14px]">
          {rows.map(([k, v]) => <div key={k} className="grid grid-cols-[120px_1fr] gap-3"><dt className="text-ink/50">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}
        </dl>
        {d.about && <p className="mt-3 text-[13px] text-ink/60">{d.about}</p>}
      </div>
    </div>
  );
}

// ── 3. Approved: overview dashboard
function Overview({ lang }) {
  const sub = ME.subscription;
  const plan = planOf(sub.plan);
  const projects = myProjects();
  const units = projects.reduce((s, p) => s + unitsOf(p).length, 0);
  const foundingUntil = (() => { const [y, m, d] = sub.started.split('-').map(Number); const t = new Date(y, m - 1 + FOUNDING.badgeMonths, d); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; })();
  const waClicks = 128; // sample number, last 30 days

  return (
    <div>
      <PageHead title={ME.developer.brand} sub={tr(lang, 'Tu área de desarrollador', 'Your developer area', 'Sua área de incorporadora')}
        action={<div className="flex flex-wrap gap-2"><Link href={`/desarrolladores/${ME.developer.slug}`} className={btnGhost}>{tr(lang, 'Ver mi perfil público', 'View my public profile', 'Ver meu perfil público')}</Link><Link href="/cuenta/desarrollador/proyectos/nuevo" className={btnPrimary}>{tr(lang, 'Nuevo proyecto', 'New project', 'Novo projeto')}</Link></div>} />

      <div className="grid md:grid-cols-[1.2fr_1fr] gap-4 mb-6">
        <div className={`${card} p-5`}>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className={eyebrow}>{tr(lang, 'Tu plan', 'Your plan', 'Seu plano')}</span>
            {sub.coupon === FOUNDING.code && <Pill tone="dark">FUNDADOR</Pill>}
          </div>
          <div className="text-[26px] font-bold tracking-head">{plan.name}</div>
          <div className="text-[13px] text-ink/60 mt-1">{tr(lang, 'Se renueva el', 'Renews on', 'Renova em')} {fmtDate(lang, sub.renews)} · US${plan.priceUsd}/{tr(lang, 'mes', 'mo', 'mês')}</div>
          {ME.developer.founding && <div className="mt-3 text-[13px] rounded-input bg-bone border border-ink/10 px-3 py-2">{tr(lang, 'Desarrollador Fundador hasta el', 'Founding Developer until', 'Incorporadora Fundadora até')} <b>{fmtDate(lang, foundingUntil)}</b></div>}
          <div className="mt-4"><Link href="/cuenta/desarrollador/plan" className="text-[13px] font-semibold underline underline-offset-4">{tr(lang, 'Cambiar de plan', 'Change plan', 'Mudar de plano')}</Link></div>
        </div>
        <div className="grid grid-cols-3 md:grid-cols-1 gap-3">
          {[[`${projects.length} / ${plan.maxProjects}`, tr(lang, 'Proyectos', 'Projects', 'Projetos')], [units, tr(lang, 'Unidades', 'Units', 'Unidades')], [waClicks, tr(lang, 'Clics a WhatsApp (30 días)', 'WhatsApp clicks (30 days)', 'Cliques no WhatsApp (30 dias)')]].map(([n, l]) => (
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
          {projects.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 border-b border-ink/10 last:border-0">
              <img src={p.photos[0]} alt="" className="w-14 h-10 rounded-[8px] object-cover bg-hatch1 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold truncate">{p.name}</div>
                <div className="text-[12px] text-ink/55">{p.zone}, {p.city} · {pickLang(STAGES[p.stage], lang)} · {availableUnits(p).length}/{unitsOf(p).length} {tr(lang, 'disponibles', 'available', 'disponíveis')}</div>
              </div>
              <ReviewPill lang={lang} id={p.id} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
