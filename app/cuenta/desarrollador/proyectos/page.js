'use client';
// /cuenta/desarrollador/proyectos: the signed-in developer's projects (sample data). When the plan's
// maxProjects is reached, "Nuevo proyecto" opens an upgrade prompt instead of the form.
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLang } from '@/lib/useLang';
import { tr, pickLang } from '@/lib/i18n';
import { ME, STAGES, planOf, unitsOf, availableUnits, deliveryLabel } from '@/lib/devPackagesMock';
import { card, btnPrimary, btnGhost, ReviewPill, PageHead, Modal, myProjects } from '@/components/developer/DevUi';

// Test-only placeholder so the "limit reached" prompt can be seen (ME has 2 of 3 projects).
const FILLER = { id: 'demo-filler', name: 'Proyecto de prueba', city: 'Asunción', zone: 'Las Mercedes', stage: 'presale', delivery: '2029-03', photos: [], whatsapp: [] };

export default function ProjectsPage() {
  const [lang] = useLang();
  const router = useRouter();
  const plan = planOf(ME.subscription.plan);
  const [atLimit, setAtLimit] = useState(false);
  const [upgrade, setUpgrade] = useState(false);
  const projects = atLimit ? [...myProjects(), ...Array.from({ length: Math.max(0, plan.maxProjects - myProjects().length) }, () => FILLER)] : myProjects();
  const full = projects.length >= plan.maxProjects;
  const next = () => (full ? setUpgrade(true) : router.push('/cuenta/desarrollador/proyectos/nuevo'));

  return (
    <div>
      <PageHead title={tr(lang, 'Mis proyectos', 'My projects', 'Meus projetos')}
        sub={tr(lang, `${projects.length} de ${plan.maxProjects} proyectos de tu plan ${plan.name}`, `${projects.length} of ${plan.maxProjects} projects on your ${plan.name} plan`, `${projects.length} de ${plan.maxProjects} projetos do seu plano ${plan.name}`)}
        action={<button onClick={next} className={btnPrimary}>{tr(lang, 'Nuevo proyecto', 'New project', 'Novo projeto')}</button>} />

      <label className="mb-4 inline-flex items-center gap-2 text-[12px] text-ink/50 cursor-pointer">
        <input type="checkbox" checked={atLimit} onChange={(e) => setAtLimit(e.target.checked)} className="accent-[#111]" />
        {tr(lang, 'Vista de prueba: simular límite del plan alcanzado', 'Test view: simulate plan limit reached', 'Visualização de teste: simular limite do plano atingido')}
      </label>

      <div className="grid gap-3">
        {projects.map((p, i) => {
          const total = p.id === FILLER.id ? 0 : unitsOf(p).length;
          const avail = p.id === FILLER.id ? 0 : availableUnits(p).length;
          return (
            <div key={`${p.id}-${i}`} className={`${card} p-4 flex flex-col sm:flex-row sm:items-center gap-4`}>
              <div className="flex items-center gap-4 min-w-0 flex-1">
                {p.photos[0] ? <img src={p.photos[0]} alt="" className="w-20 h-14 rounded-[10px] object-cover bg-hatch1 shrink-0" /> : <span className="w-20 h-14 rounded-[10px] bg-hatch1 shrink-0" />}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{p.name}</span><ReviewPill lang={lang} id={p.id} status={p.id === FILLER.id ? 'review' : undefined} /></div>
                  <div className="text-[13px] text-ink/55 mt-0.5">{p.zone}, {p.city}</div>
                  <div className="text-[12px] text-ink/55 mt-0.5">{pickLang(STAGES[p.stage], lang)} · {tr(lang, 'Entrega', 'Delivery', 'Entrega')} {deliveryLabel(p.delivery)} · {avail}/{total} {tr(lang, 'unidades disponibles', 'units available', 'unidades disponíveis')}</div>
                </div>
              </div>
              {p.id !== FILLER.id && (
                <div className="flex gap-2 shrink-0">
                  <Link href={`/cuenta/desarrollador/proyectos/${p.id}`} className={btnGhost}>{tr(lang, 'Editar', 'Edit', 'Editar')}</Link>
                  <Link href={`/cuenta/desarrollador/proyectos/${p.id}/unidades`} className={btnGhost}>{tr(lang, 'Unidades', 'Units', 'Unidades')}</Link>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Modal open={upgrade} onClose={() => setUpgrade(false)}>
        <h2 className="text-[20px] font-bold tracking-head">{tr(lang, 'Llegaste al límite de tu plan', 'You reached your plan limit', 'Você atingiu o limite do seu plano')}</h2>
        <p className="mt-2 text-[14px] text-ink/65">{tr(lang,
          `Tu plan ${plan.name} permite ${plan.maxProjects} proyectos. Pasá a Lanzamiento para publicar hasta 5 proyectos (disponible próximamente), o pausá uno de tus proyectos actuales.`,
          `Your ${plan.name} plan allows ${plan.maxProjects} projects. Move to Lanzamiento to list up to 5 projects (coming soon), or pause one of your current projects.`,
          `Seu plano ${plan.name} permite ${plan.maxProjects} projetos. Passe para o Lanzamiento para publicar até 5 projetos (em breve), ou pause um dos seus projetos atuais.`)}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/cuenta/desarrollador/plan" className={btnPrimary}>{tr(lang, 'Ver planes', 'See plans', 'Ver planos')}</Link>
          <button onClick={() => setUpgrade(false)} className={btnGhost}>{tr(lang, 'Cerrar', 'Close', 'Fechar')}</button>
        </div>
      </Modal>
    </div>
  );
}
