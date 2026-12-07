'use client';
// /cuenta/desarrollador/proyectos: the developer's projects. At the plan's maxProjects (Proyecto 1,
// Destacado 3), "Nuevo proyecto" opens the upgrade offer instead of the form (the server refuses too).
// A project paused over the plan limit (after a downgrade) shows "Paused (plan limit)": it is not
// public and comes back by itself on an upgrade. Before a scheduled downgrade the developer chooses
// here which projects stay live (POST /api/developer/subscription/keep).
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLang } from '@/lib/useLang';
import { tr, pickLang } from '@/lib/i18n';
import { STAGES, deliveryLabel } from '@/lib/devpack/view';
import { STAGE_DB_TO_UI, checkProjectLimit } from '@/lib/devpack/core';
import { projectsToPause } from '@/lib/devpack/planChange';
import { card, btnPrimary, btnGhost, ReviewPill, Pill, PageHead, Modal, useDeveloper, ERR, api, fmtDate, UpgradeOffer } from '@/components/developer/DevUi';
import LoadingDots from '@/components/LoadingDots';

export default function ProjectsPage() {
  const [lang] = useLang();
  const router = useRouter();
  const { loading, data, error, reload } = useDeveloper();
  const [upgrade, setUpgrade] = useState(null);
  if (loading) return <LoadingDots block />;
  if (error || !data) return <div className={`${card} p-6 text-[14px] text-ink/65`}>{ERR(lang, error)}</div>;
  if (data.developer?.status !== 'approved') return <div className={`${card} p-6 max-w-md text-[14px] text-ink/65`}>{ERR(lang, 'not_approved')}</div>;
  const { plan, projects, subscription: sub } = data;
  const paid = sub && ['active', 'past_due', 'canceling'].includes(sub.status);
  const counted = projects.filter((p) => p.status !== 'rejected');
  const lim = checkProjectLimit(data.config, paid ? plan : null, counted.length);
  const next = () => (!paid ? router.push('/cuenta/desarrollador/plan') : lim.ok ? router.push('/cuenta/desarrollador/proyectos/nuevo') : setUpgrade(lim));
  const pendingPlan = paid && sub.pending_plan_code ? data.config.plans.find((p) => p.code === sub.pending_plan_code) : null;

  return (
    <div>
      <PageHead title={tr(lang, 'Mis proyectos', 'My projects', 'Meus projetos')}
        sub={paid && plan ? tr(lang, `${counted.length} de ${plan.maxProjects} proyectos de tu plan ${plan.name}`, `${counted.length} of ${plan.maxProjects} projects on your ${plan.name} plan`, `${counted.length} de ${plan.maxProjects} projetos do seu plano ${plan.name}`) : tr(lang, 'Elegí un plan para cargar proyectos.', 'Choose a plan to add projects.', 'Escolha um plano para cadastrar projetos.')}
        action={<button onClick={next} className={btnPrimary}>{paid ? tr(lang, 'Nuevo proyecto', 'New project', 'Novo projeto') : tr(lang, 'Elegir un plan', 'Choose a plan', 'Escolher um plano')}</button>} />

      {pendingPlan && <KeepChooser lang={lang} sub={sub} pendingPlan={pendingPlan} projects={projects} onSaved={reload} />}
      {projects.some((p) => p.paused_at) && (
        <div className="mb-4 rounded-input border border-ink/10 bg-bone px-4 py-3 text-[13px] text-ink/70">
          {tr(lang, 'Los proyectos pausados por el límite de tu plan no se ven en el sitio. No se borró nada: vuelven solos si subís de plan.', 'Projects paused by your plan limit are not shown on the site. Nothing was deleted: they come back by themselves if you upgrade.', 'Os projetos pausados pelo limite do seu plano não aparecem no site. Nada foi excluído: voltam sozinhos se você subir de plano.')}{' '}
          <Link href="/cuenta/desarrollador/plan" className="font-semibold underline underline-offset-4">{tr(lang, 'Ver planes', 'See plans', 'Ver planos')}</Link>
        </div>
      )}

      <div className="grid gap-3">
        {projects.length === 0 && <div className={`${card} p-5 text-[14px] text-ink/55`}>{tr(lang, 'Todavía no cargaste proyectos.', "You haven't added projects yet.", 'Você ainda não cadastrou projetos.')}</div>}
        {projects.map((p) => {
          const photo = [...(p.photos || []), ...(p.renders || [])].map((x) => (typeof x === 'string' ? x : x?.url)).find(Boolean);
          const avail = p.units.filter((u) => u.unit_availability === 'available').length;
          return (
            <div key={p.id} className={`${card} p-4 flex flex-col sm:flex-row sm:items-center gap-4 ${p.paused_at ? 'opacity-75' : ''}`}>
              <div className="flex items-center gap-4 min-w-0 flex-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {photo ? <img src={photo} alt="" className="w-20 h-14 rounded-[10px] object-cover bg-hatch1 shrink-0" /> : <span className="w-20 h-14 rounded-[10px] bg-hatch1 shrink-0" />}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{p.name}</span>
                    {p.paused_at ? <Pill tone="warn">{tr(lang, 'Pausado (límite del plan)', 'Paused (plan limit)', 'Pausado (limite do plano)')}</Pill> : <ReviewPill lang={lang} status={p.status} />}
                  </div>
                  <div className="text-[13px] text-ink/55 mt-0.5">{p.zone}, {p.city}</div>
                  <div className="text-[12px] text-ink/55 mt-0.5">{pickLang(STAGES[STAGE_DB_TO_UI[p.stage]], lang)} · {tr(lang, 'Entrega', 'Delivery', 'Entrega')} {deliveryLabel(p.delivery_date ? String(p.delivery_date).slice(0, 7) : null)} · {avail}/{p.units.length} {tr(lang, 'unidades disponibles', 'units available', 'unidades disponíveis')}</div>
                  {p.review_note && p.status === 'draft' && <div className="text-[12px] text-[#7a5413] mt-1">{tr(lang, 'Cambios pedidos:', 'Changes asked:', 'Alterações pedidas:')} {p.review_note}</div>}
                </div>
              </div>
              <div className="flex gap-2 shrink-0">
                <Link href={`/cuenta/desarrollador/proyectos/${p.id}`} className={btnGhost}>{tr(lang, 'Editar', 'Edit', 'Editar')}</Link>
                <Link href={`/cuenta/desarrollador/proyectos/${p.id}/unidades`} className={btnGhost}>{tr(lang, 'Unidades', 'Units', 'Unidades')}</Link>
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={!!upgrade} onClose={() => setUpgrade(null)}>
        <UpgradeOffer lang={lang} plan={plan} limit={upgrade} onClose={() => setUpgrade(null)} />
      </Modal>
    </div>
  );
}

// Before a scheduled downgrade: which live projects stay (the rest pause on the change date).
function KeepChooser({ lang, sub, pendingPlan, projects, onSaved }) {
  const live = projects.filter((p) => p.status === 'approved' && !p.paused_at);
  const savedKeep = Array.isArray(sub.quote?.pendingKeep) ? sub.quote.pendingKeep : [];
  const pause = projectsToPause(projects, pendingPlan.maxProjects, savedKeep);
  const initial = live.filter((p) => !pause.includes(p.id)).map((p) => p.id);
  const [keep, setKeep] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { setKeep(initial); }, [savedKeep.join(',')]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (live.length <= pendingPlan.maxProjects) {
    return <div className="mb-4 rounded-input border border-[#e7cf9f] bg-[#f6ead2] px-4 py-3 text-[13.5px] text-[#7a5413]">{tr(lang, `Tu plan pasa a ${pendingPlan.name} el ${fmtDate(lang, sub.pending_change_at)}. Todos tus proyectos siguen publicados.`, `Your plan changes to ${pendingPlan.name} on ${fmtDate(lang, sub.pending_change_at)}. All your projects stay live.`, `Seu plano muda para ${pendingPlan.name} em ${fmtDate(lang, sub.pending_change_at)}. Todos os seus projetos continuam publicados.`)}</div>;
  }
  const toggle = (id) => setKeep((k) => (k.includes(id) ? k.filter((x) => x !== id) : k.length >= pendingPlan.maxProjects ? k : [...k, id]));
  const save = async () => {
    setBusy(true); setMsg('');
    const r = await api('/api/developer/subscription/keep', { method: 'POST', body: { keep } });
    setBusy(false);
    setMsg(r.ok ? tr(lang, 'Guardado.', 'Saved.', 'Salvo.') : ERR(lang, r.error, r));
    if (r.ok) onSaved();
  };
  const n = pendingPlan.maxProjects;
  return (
    <div className="mb-5 rounded-card border-2 border-[#e7cf9f] bg-[#fbf3e3] p-4">
      <div className="font-semibold text-[15px]">{tr(lang, `El ${fmtDate(lang, sub.pending_change_at)} tu plan pasa a ${pendingPlan.name} (${n} ${n === 1 ? 'proyecto' : 'proyectos'})`, `On ${fmtDate(lang, sub.pending_change_at)} your plan changes to ${pendingPlan.name} (${n} ${n === 1 ? 'project' : 'projects'})`, `Em ${fmtDate(lang, sub.pending_change_at)} seu plano muda para ${pendingPlan.name} (${n} ${n === 1 ? 'projeto' : 'projetos'})`)}</div>
      <div className="text-[13px] text-ink/60 mt-0.5">{tr(lang, 'Elegí cuáles siguen publicados. Los otros se pausan ese día (no se borran) y vuelven si subís de plan. Si no elegís, siguen los aprobados más recientes.', 'Choose which stay live. The others pause that day (not deleted) and come back if you upgrade. If you do not choose, the most recently approved stay.', 'Escolha quais continuam publicados. Os outros são pausados nesse dia (não excluídos) e voltam se você subir de plano. Se não escolher, ficam os aprovados mais recentes.')}</div>
      <div className="grid gap-1.5 mt-3">
        {live.map((p) => (
          <label key={p.id} className={`flex items-center gap-3 rounded-input border bg-card px-3 py-2 cursor-pointer text-[14px] ${keep.includes(p.id) ? 'border-ink' : 'border-ink/20'}`}>
            <input type="checkbox" checked={keep.includes(p.id)} onChange={() => toggle(p.id)} className="accent-[#111]" />
            <span className="flex-1 min-w-0 truncate">{p.name}</span>
            {keep.includes(p.id) ? <Pill tone="ok">{tr(lang, 'Sigue', 'Stays', 'Fica')}</Pill> : <Pill tone="warn">{tr(lang, 'Se pausa', 'Pauses', 'Pausa')}</Pill>}
          </label>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button onClick={save} disabled={busy || keep.length === 0} className={btnPrimary}>{busy ? <LoadingDots /> : tr(lang, 'Guardar mi elección', 'Save my choice', 'Salvar minha escolha')}</button>
        <Link href="/cuenta/desarrollador/plan" className="text-[13px] font-semibold underline underline-offset-4">{tr(lang, 'Anular el cambio de plan', 'Undo the plan change', 'Anular a mudança de plano')}</Link>
        {msg && <span className="text-[13px] text-ink/60">{msg}</span>}
      </div>
    </div>
  );
}
