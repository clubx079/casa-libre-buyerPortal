'use client';
// The developer's project wizard (new + edit), step by step like the sell wizard
// (components/SellFlow.js): 1 basics · 2 location · 3 photos and renders · 4 description ·
// 5 units · 6 review and "Send for review". Rules (steps done, resume step, what blocks sending)
// are in lib/devpack/projectWizard.js.
//   • A new project is created on the server (draft) when steps 1 + 2 are done, so uploads have a
//     project id; until then steps 1-2 are kept in this browser (localStorage) and come back if the
//     developer leaves. A saved draft reopens at its first unfinished step (or ?paso=<step>).
//   • Editing uses the same wizard with every step reachable from the progress bar.
//   • No paid plan → the wizard doesn't start (message + Plan button); over the plan's project
//     limit → the upgrade offer (the server refuses both too: 402 no_plan / 409 project_limit).
//   • Photos: each one is AI-checked (lib/devpack/photoScan.js); the wizard polls while any is
//     'checking' and shows the ones turned down, with the reason.
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { tr } from '@/lib/i18n';
import { COUNTRY } from '@/lib/country';
import { STAGES, priceRangeShort, deliveryLabel } from '@/lib/devpack/view';
import { duplicateOf } from '@/lib/devpack/projectDuplicates';
import { isDeletedProject } from '@/lib/devpack/projectTrash';
import { checkProjectLimit } from '@/lib/devpack/core';
import { STEPS, CREATE_AFTER, formFromProject, bodyFor, createBody, stepErrors, stepDone, resumeStep, stepReachable, canGo, submitBlockers, projectGate } from '@/lib/devpack/projectWizard';
import { useRouter } from 'next/navigation';
import { photoSummary } from '@/lib/devpack/photoCheck';
import { card, btnPrimary, btnGhost, input, label, eyebrow, Pill, PageHead, ReviewPill, api, ERR } from '@/components/developer/DevUi';
import LocationStep from '@/components/developer/ProjectWizardLocation';
import MediaStep from '@/components/developer/ProjectWizardMedia';
import ProjectUnits, { otherCurrency } from '@/components/developer/ProjectUnits';
import LoadingDots from '@/components/LoadingDots';

const MONTHS = { es: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], pt: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'] };
const YEAR0 = new Date().getFullYear();
// project price: the country's currency by default, or US$ (same as the units form)
const LOCAL_CUR = COUNTRY.currencyCode || 'PYG';
const PRICE_CURS = LOCAL_CUR === 'USD' ? ['USD'] : [LOCAL_CUR, 'USD'];
const fmtDigits = (v) => { const d = String(v || '').replace(/\D/g, ''); return d ? Number(d).toLocaleString('es-PY') : ''; };
const YEARS = Array.from({ length: 10 }, (_, i) => YEAR0 - 2 + i);
// ?paso=<slug> (links in emails) ↔ step
const SLUGS = { basics: 'datos', location: 'ubicacion', media: 'fotos', details: 'descripcion', units: 'unidades', review: 'revision' };
const NEW_KEY = 'cl_devproject_new_v1';   // steps 1-2 of a project not created yet: { owner, f, step, at }
const readNew = () => { try { return JSON.parse(localStorage.getItem(NEW_KEY) || 'null'); } catch { return null; } };
const writeNew = (v) => { try { if (v) localStorage.setItem(NEW_KEY, JSON.stringify(v)); else localStorage.removeItem(NEW_KEY); } catch { /* storage blocked */ } };
const POLL_MS = 5000;

const stepTitle = (lang, s) => ({
  basics: tr(lang, 'Datos del proyecto', 'Project basics', 'Dados do projeto'),
  location: tr(lang, 'Ubicación', 'Location', 'Localização'),
  media: tr(lang, 'Fotos y renders', 'Photos and renders', 'Fotos e renders'),
  details: tr(lang, 'Descripción', 'Description', 'Descrição'),
  units: tr(lang, 'Unidades', 'Units', 'Unidades'),
  review: tr(lang, 'Revisar y enviar', 'Review and send', 'Revisar e enviar'),
}[s]);

// What blocks "Send for review", in words, with the step that fixes it.
const blockerText = (lang, b) => ({
  photos: [tr(lang, 'Subí al menos una foto o render.', 'Upload at least one photo or render.', 'Envie pelo menos uma foto ou render.'), 'media'],
  photos_rejected: [tr(lang, 'Hay fotos que no fueron aceptadas: quitalas (podés subir otras).', 'Some photos were not accepted: remove them (you can upload others).', 'Há fotos que não foram aceitas: remova-as (você pode enviar outras).'), 'media'],
  photos_checking: [tr(lang, 'Todavía estamos revisando algunas fotos. Esperá un momento y probá de nuevo.', 'We are still checking some photos. Wait a moment and try again.', 'Ainda estamos verificando algumas fotos. Aguarde um momento e tente de novo.'), 'media'],
  location: [tr(lang, 'Falta la ubicación del proyecto.', 'The project location is missing.', 'Falta a localização do projeto.'), 'location'],
  description: [tr(lang, 'Falta la descripción.', 'The description is missing.', 'Falta a descrição.'), 'details'],
  units: [tr(lang, 'Cargá al menos una unidad.', 'Add at least one unit.', 'Cadastre pelo menos uma unidade.'), 'units'],
  price: [tr(lang, 'Falta el precio del proyecto.', 'The project price is missing.', 'Falta o preço do projeto.'), 'details'],
}[b] || [b, 'review']);

// "You reached your plan limit" with the upgrade the server offered (core.upgradeOffer).
export function UpgradeOffer({ lang, plan, limit, onClose }) {
  const up = limit?.upgrade;
  return (
    <div data-testid="upgrade-offer">
      <h2 className="text-[20px] font-bold tracking-head">{tr(lang, 'Llegaste al límite de tu plan', 'You reached your plan limit', 'Você atingiu o limite do seu plano')}</h2>
      <p className="mt-2 text-[14px] text-ink/65">{tr(lang, `Tu plan ${plan?.name || ''} permite ${limit?.limit} ${limit?.limit === 1 ? 'proyecto' : 'proyectos'}.`, `Your ${plan?.name || ''} plan allows ${limit?.limit} ${limit?.limit === 1 ? 'project' : 'projects'}.`, `Seu plano ${plan?.name || ''} permite ${limit?.limit} ${limit?.limit === 1 ? 'projeto' : 'projetos'}.`)}{' '}
        {up ? (up.comingSoon
          ? tr(lang, `Pasá a ${up.name} para publicar hasta ${up.maxProjects} proyectos (US$${up.priceUsd}/mes, disponible próximamente: escribinos y te avisamos primero).`, `Move to ${up.name} to list up to ${up.maxProjects} projects (US$${up.priceUsd}/month, coming soon: write to us and we'll tell you first).`, `Passe para o ${up.name} para publicar até ${up.maxProjects} projetos (US$${up.priceUsd}/mês, em breve: escreva para nós e avisamos primeiro).`)
          : tr(lang, `Pasá a ${up.name} para publicar hasta ${up.maxProjects} proyectos (US$${up.priceUsd}/mes).`, `Move to ${up.name} to list up to ${up.maxProjects} projects (US$${up.priceUsd}/month).`, `Passe para o ${up.name} para publicar até ${up.maxProjects} projetos (US$${up.priceUsd}/mês).`))
          : ''}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href="/cuenta/desarrollador/plan" className={btnPrimary}>{tr(lang, 'Ver planes', 'See plans', 'Ver planos')}</Link>
        <a href="mailto:hola@casa-libre.com.py?subject=Cambio%20de%20plan" className={btnGhost}>{tr(lang, 'Escribinos', 'Write to us', 'Escreva para nós')}</a>
        {onClose && <button onClick={onClose} className={btnGhost}>{tr(lang, 'Cerrar', 'Close', 'Fechar')}</button>}
      </div>
    </div>
  );
}

// No paid plan yet: the wizard doesn't start.
export function NoPlan({ lang, gate, planName }) {
  return (
    <div className={`${card} p-6 max-w-lg`} data-testid="no-plan">
      <h2 className="text-[20px] font-bold tracking-head">{tr(lang, 'Primero activá tu plan', 'Activate your plan first', 'Primeiro ative seu plano')}</h2>
      <p className="mt-2 text-[14px] text-ink/65">{gate === 'unpaid'
        ? tr(lang, `Elegiste el plan ${planName || ''}, pero el pago todavía no está hecho. Apenas se acredite, podés cargar tus proyectos.`, `You chose the ${planName || ''} plan, but the payment isn't done yet. As soon as it goes through you can add your projects.`, `Você escolheu o plano ${planName || ''}, mas o pagamento ainda não foi feito. Assim que for confirmado, você pode cadastrar seus projetos.`)
        : tr(lang, 'Para cargar un proyecto necesitás un plan pagado. El plan cubre todos tus proyectos hasta su límite.', 'To add a project you need a paid plan. The plan covers all your projects up to its limit.', 'Para cadastrar um projeto você precisa de um plano pago. O plano cobre todos os seus projetos até o limite.')}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href="/cuenta/desarrollador/plan" className={btnPrimary}>{gate === 'unpaid' ? tr(lang, 'Completar el pago', 'Complete the payment', 'Concluir o pagamento') : tr(lang, 'Elegir un plan', 'Choose a plan', 'Escolher um plano')}</Link>
        <Link href="/cuenta/desarrollador/proyectos" className={btnGhost}>{tr(lang, 'Volver', 'Back', 'Voltar')}</Link>
      </div>
    </div>
  );
}

function Progress({ lang, step, project, units, onGo }) {
  return (
    <ol className="mb-5 flex flex-wrap gap-1.5" aria-label={tr(lang, 'Pasos', 'Steps', 'Etapas')}>
      {STEPS.map((s, i) => {
        const on = i === step;
        const done = project && stepDone(s, project, units);
        const can = stepReachable(i, project);
        return (
          <li key={s}>
            <button type="button" disabled={!can || on} onClick={() => onGo(i)} aria-current={on ? 'step' : undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-pill text-[12px] font-semibold border whitespace-nowrap ${on ? 'bg-ink text-paper border-ink' : done ? 'border-ink/30 text-ink' : 'border-ink/15 text-ink/50'} disabled:cursor-default`}>
              <span className={`w-4 h-4 rounded-full grid place-items-center text-[10px] ${on ? 'bg-paper text-ink' : done ? 'bg-ink text-paper' : 'bg-ink/10'}`}>{done && !on ? '✓' : i + 1}</span>
              {stepTitle(lang, s)}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export default function ProjectWizard({ lang, project: initial = null, units: initialUnits = [], dev = null }) {
  const [project, setProject] = useState(initial);
  const [units, setUnits] = useState(initialUnits);
  const [f, setF] = useState(() => formFromProject(initial));
  const [perUsd, setPerUsd] = useState(null);   // exchange rate, for the "≈ other currency" line under the price
  useEffect(() => { fetch('/api/developer/fx').then((r) => (r.ok ? r.json() : null)).then((j) => setPerUsd(j?.perUsd || null)).catch(() => {}); }, []);
  const [step, setStep] = useState(() => resumeStep(initial, initialUnits));
  const [errs, setErrs] = useState([]);
  const [err, setErr] = useState('');
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(null);
  const [blocked, setBlocked] = useState(null);   // server said no_plan
  const [resumedNew, setResumedNew] = useState(false);
  const devId = dev?.developer?.id || null;
  const sname = STEPS[step];
  const editing = !!project;
  const top = useRef(null);

  // ?paso=fotos (email links) opens that step, when reachable
  useEffect(() => {
    let p = null; try { p = new URLSearchParams(window.location.search).get('paso'); } catch { /* none */ }
    const i = STEPS.findIndex((s) => SLUGS[s] === p);
    if (i >= 0 && stepReachable(i, initial)) setStep(i);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // a new project: steps 1-2 typed earlier in this browser come back
  useEffect(() => {
    if (initial || !devId) return;
    const saved = readNew();
    if (saved?.owner === devId && saved.f && Date.now() - (saved.at || 0) < 30 * 86400000) { setF((x) => ({ ...x, ...saved.f })); setStep(Math.min(saved.step || 0, 1)); setResumedNew(true); }
  }, [devId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!project && devId && (f.name || f.addressText)) writeNew({ owner: devId, f, step, at: Date.now() }); }, [project, devId, f, step]);

  // photos being checked → ask again every few seconds (for up to ~10 minutes)
  const summary = project ? photoSummary(project) : { total: 0, ok: 0, rejected: 0, checking: 0 };
  const polls = useRef(0);
  useEffect(() => {
    if (!project?.id || !summary.checking || polls.current > 120) return undefined;
    const t = setTimeout(async () => {
      polls.current++;
      const r = await api(`/api/developer/projects/${project.id}`);
      if (r.ok && r.project) setProject(r.project);
    }, POLL_MS);
    return () => clearTimeout(t);
  }, [project, summary.checking]);

  // units are needed for the review even when the units step wasn't opened
  useEffect(() => {
    if (!project?.id || initialUnits.length) return;
    api(`/api/developer/projects/${project.id}`).then((r) => { if (r.ok) setUnits(r.units || []); });
  }, [project?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new project needs a paid plan in good standing (owner 2026-12-07): not paid yet, or a renewal
  // payment due → straight to the Plan tab to pay (the server refuses too: 402 no_plan / past_due).
  const router = useRouter();
  const gate = !initial && dev ? (blocked ? 'none' : projectGate(dev.subscription)) : 'ok';
  useEffect(() => { if (gate !== 'ok') router.replace('/cuenta/desarrollador/plan'); }, [gate, router]);

  const saved = useMemo(() => formFromProject(project), [project]);
  const dirty = (s) => JSON.stringify(bodyFor(s, f)) !== JSON.stringify(bodyFor(s, saved));

  // Validate + save the current step. → true when the wizard may move on.
  const saveStep = async () => {
    const e = stepErrors(sname, f, { bounds: COUNTRY.bounds });
    setErrs(e);
    if (e.length) return false;
    setErr('');
    if (!project) {
      if (sname !== CREATE_AFTER) return true;   // steps 1-2 are kept locally until the project is created
      setBusy(true);
      const r = await api('/api/developer/projects', { method: 'POST', body: createBody(f, COUNTRY.currencyCode) });
      setBusy(false);
      if (!r.ok) {
        if (r.error === 'project_limit') { setLimit(r); return false; }
        if (r.error === 'no_plan' || r.error === 'past_due') { setBlocked(r); return false; }
        if (r.error === 'invalid') { setErrs(r.fields || []); if ((r.fields || []).some((k) => ['name', 'stage', 'delivery'].includes(k))) setStep(0); }
        setErr(ERR(lang, r.error, r)); return false;
      }
      setProject(r.project); setUnits([]);
      writeNew(null);
      try { window.history.replaceState(null, '', `/cuenta/desarrollador/proyectos/${r.project.id}`); } catch { /* keep the URL */ }
      return true;
    }
    if (!dirty(sname)) return true;
    setBusy(true);
    const r = await api(`/api/developer/projects/${project.id}`, { method: 'PATCH', body: bodyFor(sname, f) });
    setBusy(false);
    if (!r.ok) { if (r.error === 'invalid') setErrs(r.fields || []); setErr(ERR(lang, r.error, r)); return false; }
    setProject(r.project);
    return true;
  };

  const go = async (i) => {
    if (!canGo(step, i, project)) return;
    // forward: the current step must be valid and saved; back: saved when valid, else kept here
    const ok = await saveStep();
    if (!ok && i > step) return;
    if (!ok) { setErrs([]); setErr(''); }
    setFlash(''); setStep(i);
    try { top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch { /* fine */ }
  };

  const submit = async () => {
    setBusy(true); setErr(''); setFlash('');
    const r = await api(`/api/developer/projects/${project.id}/submit`, { method: 'POST', body: { lang } });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'incomplete') { setErr(''); setErrs(r.missing || []); const fresh = await api(`/api/developer/projects/${project.id}`); if (fresh.ok) setProject(fresh.project); return; }
      setErr(ERR(lang, r.error, r)); return;
    }
    setProject(r.project); setErrs([]);
    setFlash(tr(lang, 'Enviado a revisión. Te avisamos por email cuando esté publicado o si hace falta cambiar algo.', "Sent for review. We'll email you when it's live or if something needs to change.", 'Enviado para revisão. Avisamos por e-mail quando for publicado ou se for preciso mudar algo.'));
  };

  // ── gates for a new project ──────────────────────────────────────────────────────────────
  if (!editing && dev) {
    if (gate !== 'ok') return <LoadingDots block />;   // on the way to the Plan tab
    const counted = (dev.projects || []).filter((p) => p.status !== 'rejected').length;
    const lim = limit || (() => { const c = checkProjectLimit(dev.config, dev.plan, counted); return c.ok ? null : c; })();
    if (lim) return <div className={`${card} p-6 max-w-lg`}><UpgradeOffer lang={lang} plan={dev.plan || { name: lim.plan }} limit={lim} /></div>;
  }
  if (limit) return <div className={`${card} p-6 max-w-lg`}><UpgradeOffer lang={lang} plan={dev?.plan || { name: limit.plan }} limit={limit} /></div>;

  const deletedNow = isDeletedProject(project);
  const locked = project && (['rejected', 'suspended'].includes(project.status) || deletedNow);
  // an exact copy of one of the developer's live projects: said, never blocked (owner 2026-12-08)
  const dup = project && !deletedNow ? duplicateOf(project, units, dev?.projects || []) : null;
  const numbers = dev?.developer?.sales_whatsapp || [];
  const blockers = project ? submitBlockers(project, units) : [];
  const shownBlockers = sname === 'review' ? [...new Set([...blockers, ...errs.filter((x) => blockerText(lang, x)[1] !== 'review')])] : [];
  const bad = (k) => errs.includes(k);

  return (
    <div ref={top}>
      <PageHead title={editing ? project.name || tr(lang, 'Proyecto', 'Project', 'Projeto') : tr(lang, 'Nuevo proyecto', 'New project', 'Novo projeto')}
        sub={editing
          ? <span className="inline-flex flex-wrap items-center gap-2"><ReviewPill lang={lang} status={project.status} />{project.status === 'approved' && <span>{tr(lang, 'Los cambios se ven enseguida.', 'Changes show right away.', 'As alterações aparecem na hora.')}</span>}</span>
          : tr(lang, 'Cada proyecto nuevo pasa por revisión antes de publicarse.', 'Every new project is reviewed before it goes live.', 'Cada projeto novo passa por revisão antes de ser publicado.')}
        action={<Link href="/cuenta/desarrollador/proyectos" className={btnGhost}>{tr(lang, 'Mis proyectos', 'My projects', 'Meus projetos')}</Link>} />

      {deletedNow && (
        <div className="mb-4 max-w-3xl rounded-input border border-[#e8c4be] bg-[#f5dfdc] px-4 py-3 text-[13.5px] text-[#8a2c22]" data-testid="project-deleted">
          {tr(lang, 'Este proyecto está en Eliminados: no se ve en el sitio. Recuperalo desde ', 'This project is in Deleted: it is not shown on the site. Recover it from ', 'Este projeto está em Excluídos: não aparece no site. Recupere-o em ')}<Link href="/cuenta/desarrollador/proyectos" className="underline font-semibold">{tr(lang, 'Mis proyectos', 'My projects', 'Meus projetos')}</Link>{tr(lang, ' para editarlo.', ' to edit it.', ' para editá-lo.')}
        </div>
      )}
      {project?.review_note && project.status === 'draft' && (
        <div className="mb-4 max-w-3xl rounded-input border border-[#e7cf9f] bg-[#f6ead2] px-4 py-3 text-[13.5px] text-[#7a5413]" data-testid="review-note">
          <b>{tr(lang, 'El equipo pidió cambios:', 'The team asked for changes:', 'A equipe pediu alterações:')}</b> {project.review_note}
        </div>
      )}
      {locked && <div className="mb-4 max-w-3xl rounded-input bg-[#f5dfdc] text-[#8a2c22] px-4 py-3 text-[13.5px]">{tr(lang, 'Este proyecto no se puede editar. Escribinos si necesitás ayuda.', "This project can't be edited. Write to us if you need help.", 'Este projeto não pode ser editado. Escreva para nós se precisar de ajuda.')}</div>}
      {resumedNew && !project && step <= 1 && <div className="mb-4 max-w-3xl text-[13px] text-ink/55">{tr(lang, 'Seguimos donde lo dejaste.', 'Picking up where you left off.', 'Continuando de onde parou.')} <button type="button" className="underline font-semibold" onClick={() => { writeNew(null); setF(formFromProject(null)); setStep(0); setResumedNew(false); }}>{tr(lang, 'Empezar de nuevo', 'Start over', 'Começar de novo')}</button></div>}

      <div className="max-w-3xl">
        <Progress lang={lang} step={step} project={project} units={units} onGo={go} />
        <div className={eyebrow}>{tr(lang, `Paso ${step + 1} de ${STEPS.length}`, `Step ${step + 1} of ${STEPS.length}`, `Etapa ${step + 1} de ${STEPS.length}`)}</div>
        <h2 className="text-[22px] font-bold tracking-head mt-1 mb-4">{stepTitle(lang, sname)}</h2>

        {/* 1 · basics */}
        {sname === 'basics' && (
          <div className={`${card} p-5 grid gap-4`}>
            <div><label className={label}>{tr(lang, 'Nombre del proyecto', 'Project name', 'Nome do projeto')}</label>
              <input className={`${input} ${bad('name') ? 'border-[#8a2c22]' : ''}`} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Torre Ejemplo" maxLength={90} /></div>
            <div><label className={label}>{tr(lang, 'Etapa', 'Stage', 'Etapa')}</label>
              <div className="grid grid-cols-3 gap-1.5">
                {Object.entries(STAGES).map(([k, v]) => (
                  <button type="button" key={k} onClick={() => setF({ ...f, stage: k })} className={`rounded-input border px-1.5 py-2.5 text-[12.5px] font-semibold leading-tight ${f.stage === k ? 'bg-ink text-paper border-ink' : 'border-ink/20 text-ink/70'}`}>{k === 'ready' ? tr(lang, 'Listo', 'Ready', 'Pronto') : v[lang] || v.es}</button>
                ))}
              </div>
            </div>
            <div><label className={label}>{f.stage === 'ready' ? tr(lang, 'Entregado / entrega', 'Delivered / delivery', 'Entregue / entrega') : tr(lang, 'Entrega estimada', 'Expected delivery', 'Entrega prevista')}</label>
              <div className="grid grid-cols-2 gap-2 max-w-sm">
                <select className={input} value={f.month} onChange={(e) => setF({ ...f, month: e.target.value })}>{(MONTHS[lang] || MONTHS.es).map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}</select>
                <select className={input} value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })}>{[...new Set([...YEARS.map(String), f.year])].sort().map((y) => <option key={y} value={y}>{y}</option>)}</select>
              </div>
            </div>
            {bad('name') && <p className="text-[13px] font-medium text-[#8a2c22]">{tr(lang, 'Escribí el nombre del proyecto.', 'Type the project name.', 'Digite o nome do projeto.')}</p>}
          </div>
        )}

        {/* 2 · location */}
        {sname === 'location' && <div className={`${card} p-5`}><LocationStep lang={lang} f={f} setF={setF} errors={errs} /></div>}

        {/* 3 · photos, renders, brochure, video */}
        {sname === 'media' && project && <MediaStep lang={lang} project={project} setProject={setProject} f={f} setF={setF} setErr={setErr} busy={busy} setBusy={setBusy} errors={errs} />}

        {/* 4 · description */}
        {sname === 'details' && (
          <div className={`${card} p-5 grid gap-4`}>
            <div><label className={label}>{tr(lang, 'Descripción', 'Description', 'Descrição')}</label>
              <textarea className={`${input} min-h-[150px] ${bad('description') ? 'border-[#8a2c22]' : ''}`} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={5000} placeholder={tr(lang, 'Torre de 18 pisos con amenities, a pasos de…', '18-floor tower with amenities, steps from…', 'Torre de 18 andares com amenidades, a poucos passos de…')} />
              {bad('description') && <p className="mt-1 text-[12px] font-medium text-[#8a2c22]">{tr(lang, 'Escribí una descripción del proyecto.', 'Write a description of the project.', 'Escreva uma descrição do projeto.')}</p>}
            </div>
            <div><label className={label}>{tr(lang, 'Amenities (separados por coma)', 'Amenities (comma separated)', 'Amenidades (separadas por vírgula)')}</label>
              <input className={input} value={f.amenities} onChange={(e) => setF({ ...f, amenities: e.target.value })} placeholder={tr(lang, 'Piscina, gimnasio, cowork', 'Pool, gym, cowork', 'Piscina, academia, cowork')} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div><label className={label}>{tr(lang, 'Pisos (opcional)', 'Floors (optional)', 'Andares (opcional)')}</label><input className={`${input} ${bad('floors') ? 'border-[#8a2c22]' : ''}`} inputMode="numeric" value={f.floors} onChange={(e) => setF({ ...f, floors: e.target.value })} placeholder="18" /></div>
              <div><label className={label}>{tr(lang, 'Unidades en total (opcional)', 'Total units (optional)', 'Unidades no total (opcional)')}</label><input className={`${input} ${bad('totalUnits') ? 'border-[#8a2c22]' : ''}`} inputMode="numeric" value={f.totalUnits} onChange={(e) => setF({ ...f, totalUnits: e.target.value })} placeholder="96" /></div>
            </div>
            {(bad('floors') || bad('totalUnits')) && <p className="text-[12px] font-medium text-[#8a2c22]">{tr(lang, 'Pisos y unidades: números enteros (o dejalos vacíos).', 'Floors and units: whole numbers (or leave them empty).', 'Andares e unidades: números inteiros (ou deixe vazio).')}</p>}
            {/* starting price only (owner 2026-12-08: no "to" price; the top price comes from the units) */}
            <div>
              <label className={label}>{tr(lang, 'Precio', 'Price', 'Preço')}</label>
              <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-3">
                {PRICE_CURS.length > 1 ? (
                  <select aria-label={tr(lang, 'Moneda', 'Currency', 'Moeda')} className={`${input} cl-select appearance-none pr-8`} value={f.currency || LOCAL_CUR} onChange={(e) => setF({ ...f, currency: e.target.value })}>
                    {PRICE_CURS.map((c) => <option key={c} value={c}>{c === 'USD' ? 'US$' : c}</option>)}
                  </select>
                ) : <div className={`${input} text-ink/60`}>US$</div>}
                <div>
                  <input className={`${input} ${bad('priceFrom') ? 'border-[#8a2c22]' : ''}`} inputMode="numeric" value={fmtDigits(f.priceFrom)} onChange={(e) => setF({ ...f, priceFrom: e.target.value.replace(/\D/g, '') })}
                    placeholder={tr(lang, 'Desde (obligatorio)', 'From (required)', 'A partir de (obrigatório)')} aria-label={tr(lang, 'Precio desde', 'Price from', 'Preço a partir de')} />
                  {otherCurrency(Number(f.priceFrom), f.currency || LOCAL_CUR, LOCAL_CUR, perUsd) && <p className="mt-1 text-[12px] text-ink/55">≈ {otherCurrency(Number(f.priceFrom), f.currency || LOCAL_CUR, LOCAL_CUR, perUsd)}</p>}
                </div>
              </div>
              {bad('priceFrom') && <p className="mt-1 text-[12px] font-medium text-[#8a2c22]">{tr(lang, 'Escribí el precio desde (el de la unidad más barata).', 'Enter the starting price (the cheapest unit).', 'Informe o preço a partir de (a unidade mais barata).')}</p>}
              <p className="mt-1.5 text-[12px] text-ink/50">{tr(lang, 'Cuando cargues unidades con precio, el precio se actualiza solo con la unidad más barata.', 'Once you add priced units, this price updates from the cheapest unit automatically.', 'Quando você cadastrar unidades com preço, o preço se atualiza sozinho com a unidade mais barata.')}</p>
            </div>
          </div>
        )}

        {/* 5 · units */}
        {sname === 'units' && project && (
          <div>
            <p className="mb-3 text-[13px] text-ink/60">{tr(lang, 'Cada unidad se publica como un aviso. Cargalas una por una o con una planilla.', 'Each unit is published as a listing. Add them one by one or with a spreadsheet.', 'Cada unidade é publicada como um anúncio. Cadastre uma a uma ou com uma planilha.')}</p>
            <ProjectUnits lang={lang} project={project} plan={dev?.plan || null} onChange={setUnits} />
          </div>
        )}

        {/* 6 · review */}
        {sname === 'review' && project && (
          <div className="grid gap-4">
            <div className={`${card} divide-y divide-ink/10`}>
              {[
                ['basics', `${project.name} · ${STAGES[f.stage]?.[lang] || STAGES[f.stage]?.es || ''} · ${tr(lang, 'Entrega', 'Delivery', 'Entrega')} ${deliveryLabel(project.delivery_date ? String(project.delivery_date).slice(0, 7) : null, lang === 'en' ? 'en-US' : lang === 'pt' ? 'pt-BR' : 'es-PY')}`],
                ['location', [project.address, project.zone, project.city].filter(Boolean).join(' · ') || '—'],
                ['media', tr(lang, `${summary.total} fotos y renders · ${summary.ok} aceptadas${summary.checking ? ` · ${summary.checking} en revisión` : ''}${summary.rejected ? ` · ${summary.rejected} no aceptadas` : ''}${project.brochure_url ? ' · brochure' : ''}${project.video_url ? ' · video' : ''}`, `${summary.total} photos and renders · ${summary.ok} accepted${summary.checking ? ` · ${summary.checking} being checked` : ''}${summary.rejected ? ` · ${summary.rejected} not accepted` : ''}${project.brochure_url ? ' · brochure' : ''}${project.video_url ? ' · video' : ''}`, `${summary.total} fotos e renders · ${summary.ok} aceitas${summary.checking ? ` · ${summary.checking} em verificação` : ''}${summary.rejected ? ` · ${summary.rejected} não aceitas` : ''}${project.brochure_url ? ' · folheto' : ''}${project.video_url ? ' · vídeo' : ''}`)],
                ['details', project.description ? `${String(project.description).slice(0, 140)}${project.description.length > 140 ? '…' : ''}` : '—'],
                ['units', `${units.length} ${tr(lang, 'unidades', 'units', 'unidades')}${project.price_from ? ` · ${priceRangeShort({ priceFrom: Number(project.price_from), priceTo: project.price_to != null ? Number(project.price_to) : null, currency: project.currency }, lang)}` : ''}`],
              ].map(([s, text]) => (
                <div key={s} className="px-5 py-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[12px] font-semibold text-ink/50 flex items-center gap-1.5">{stepTitle(lang, s)}{stepDone(s, project, units) ? null : <Pill tone="warn">{tr(lang, 'Falta', 'Missing', 'Falta')}</Pill>}</div>
                    <div className="text-[14px] mt-0.5 break-words">{text}</div>
                  </div>
                  <button type="button" onClick={() => go(STEPS.indexOf(s))} className="text-[13px] font-semibold underline shrink-0">{tr(lang, 'Editar', 'Edit', 'Editar')}</button>
                </div>
              ))}
            </div>

            <div className={`${card} p-5`}>
              <div className={eyebrow}>{tr(lang, 'WhatsApp de ventas', 'Sales WhatsApp', 'WhatsApp de vendas')}</div>
              <div className="font-mono text-[14px] mt-2">{numbers.length ? numbers.join(' · ') : '—'}</div>
              <p className="text-[12px] text-ink/50 mt-1">{tr(lang, 'Las consultas se reparten entre tus números por turno. Los números se gestionan en el ', 'Enquiries are shared between your numbers in turn. Numbers are managed in the ', 'As consultas são divididas entre seus números por vez. Os números são gerenciados no ')}<Link href="/cuenta/desarrollador" className="underline font-semibold">{tr(lang, 'resumen de desarrollador', 'developer overview', 'resumo do desenvolvedor')}</Link>.</p>
            </div>

            {shownBlockers.length > 0 && project.status === 'draft' && (
              <div className="rounded-input border border-[#e7cf9f] bg-[#f6ead2] px-4 py-3 text-[13.5px] text-[#7a5413]" data-testid="submit-blockers">
                <b>{tr(lang, 'Antes de enviar:', 'Before sending:', 'Antes de enviar:')}</b>
                <ul className="mt-1.5 grid gap-1">
                  {shownBlockers.map((b) => { const [text, s] = blockerText(lang, b); return <li key={b}>{text} {s !== 'review' && <button type="button" onClick={() => go(STEPS.indexOf(s))} className="underline font-semibold">{stepTitle(lang, s)}</button>}</li>; })}
                </ul>
              </div>
            )}

            {dup && (
              <div className="rounded-input border border-[#e7cf9f] bg-[#f6ead2] px-4 py-3 text-[13.5px] text-[#7a5413]" data-testid="possible-duplicate">
                <b>{tr(lang, 'Posible duplicado.', 'Possible duplicate.', 'Possível duplicata.')}</b> {tr(lang, `Todos los datos son iguales a tu proyecto publicado «${dup.name}». Igual podés enviarlo a revisión.`, `Every detail is the same as your live project "${dup.name}". You can still send it for review.`, `Todos os dados são iguais ao seu projeto publicado «${dup.name}». Você ainda pode enviá-lo para revisão.`)}
              </div>
            )}
            {project.status === 'draft' && (
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={submit} disabled={busy || blockers.some((b) => b !== 'photos_checking') || locked} className={btnPrimary}>{busy ? <LoadingDots /> : tr(lang, 'Enviar a revisión', 'Send for review', 'Enviar para revisão')}</button>
                <span className="text-[12px] text-ink/50">{tr(lang, 'El equipo revisa el proyecto y te avisa por email.', 'The team reviews the project and lets you know by email.', 'A equipe revisa o projeto e avisa por e-mail.')}</span>
              </div>
            )}
            {project.status === 'pending_review' && <div><Pill tone="warn">{tr(lang, 'En revisión', 'In review', 'Em revisão')}</Pill> <span className="text-[13px] text-ink/55">{tr(lang, 'Te avisamos por email cuando esté publicado.', "We'll email you when it's live.", 'Avisamos por e-mail quando for publicado.')}</span></div>}
          </div>
        )}

        {err && <p className="mt-4 text-[13px] text-[#8a2c22]">{err}</p>}
        {flash && <p className="mt-4 text-[13px] text-[#24533a]">{flash}</p>}

        {/* back / next */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => go(step - 1)} disabled={step === 0 || busy} className={btnGhost}>{tr(lang, 'Atrás', 'Back', 'Voltar')}</button>
          {sname !== 'review' && (
            <button type="button" onClick={() => go(step + 1)} disabled={busy || locked} className={btnPrimary} data-testid="wizard-next">
              {busy ? <LoadingDots /> : !project && sname === CREATE_AFTER ? tr(lang, 'Crear y seguir', 'Create and continue', 'Criar e continuar') : tr(lang, 'Guardar y seguir', 'Save and continue', 'Salvar e continuar')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
