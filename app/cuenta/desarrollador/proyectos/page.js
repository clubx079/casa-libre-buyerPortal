'use client';
// /cuenta/desarrollador/proyectos: the developer's projects. At the plan's maxProjects (Proyecto 1,
// Destacado 3), "Nuevo proyecto" opens the upgrade offer instead of the form (the server refuses too).
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLang } from '@/lib/useLang';
import { tr, pickLang } from '@/lib/i18n';
import { STAGES, deliveryLabel } from '@/lib/devpack/view';
import { STAGE_DB_TO_UI, checkProjectLimit } from '@/lib/devpack/core';
import { card, btnPrimary, btnGhost, ReviewPill, PageHead, Modal, useDeveloper, ERR } from '@/components/developer/DevUi';
import { UpgradeOffer } from '@/components/developer/ProjectForm';

export default function ProjectsPage() {
  const [lang] = useLang();
  const router = useRouter();
  const { loading, data, error } = useDeveloper();
  const [upgrade, setUpgrade] = useState(null);
  if (loading) return <div className="text-ink/40 font-mono text-[13px]">…</div>;
  if (error || !data) return <div className={`${card} p-6 text-[14px] text-ink/65`}>{ERR(lang, error)}</div>;
  if (data.developer?.status !== 'approved') return <div className={`${card} p-6 max-w-md text-[14px] text-ink/65`}>{ERR(lang, 'not_approved')}</div>;
  const { plan, projects } = data;
  const counted = projects.filter((p) => p.status !== 'rejected');
  const lim = checkProjectLimit(data.config, plan, counted.length);
  const next = () => (!plan ? router.push('/cuenta/desarrollador/plan') : lim.ok ? router.push('/cuenta/desarrollador/proyectos/nuevo') : setUpgrade(lim));

  return (
    <div>
      <PageHead title={tr(lang, 'Mis proyectos', 'My projects', 'Meus projetos')}
        sub={plan ? tr(lang, `${counted.length} de ${plan.maxProjects} proyectos de tu plan ${plan.name}`, `${counted.length} of ${plan.maxProjects} projects on your ${plan.name} plan`, `${counted.length} de ${plan.maxProjects} projetos do seu plano ${plan.name}`) : tr(lang, 'Elegí un plan para cargar proyectos.', 'Choose a plan to add projects.', 'Escolha um plano para cadastrar projetos.')}
        action={<button onClick={next} className={btnPrimary}>{plan ? tr(lang, 'Nuevo proyecto', 'New project', 'Novo projeto') : tr(lang, 'Elegir un plan', 'Choose a plan', 'Escolher um plano')}</button>} />

      <div className="grid gap-3">
        {projects.length === 0 && <div className={`${card} p-5 text-[14px] text-ink/55`}>{tr(lang, 'Todavía no cargaste proyectos.', "You haven't added projects yet.", 'Você ainda não cadastrou projetos.')}</div>}
        {projects.map((p) => {
          const photo = [...(p.photos || []), ...(p.renders || [])].map((x) => (typeof x === 'string' ? x : x?.url)).find(Boolean);
          const avail = p.units.filter((u) => u.unit_availability === 'available').length;
          return (
            <div key={p.id} className={`${card} p-4 flex flex-col sm:flex-row sm:items-center gap-4`}>
              <div className="flex items-center gap-4 min-w-0 flex-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {photo ? <img src={photo} alt="" className="w-20 h-14 rounded-[10px] object-cover bg-hatch1 shrink-0" /> : <span className="w-20 h-14 rounded-[10px] bg-hatch1 shrink-0" />}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{p.name}</span><ReviewPill lang={lang} status={p.status} /></div>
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
