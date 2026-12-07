'use client';
// /cuenta/desarrollador/proyectos/[id]: one of my projects in the step-by-step wizard
// (components/developer/ProjectWizard.js). A draft opens at its first unfinished step; a project
// already sent or live opens at the review, with every step reachable. ?paso=fotos opens a step.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import ProjectWizard from '@/components/developer/ProjectWizard';
import { card, btnGhost, api, useDeveloper } from '@/components/developer/DevUi';
import LoadingDots from '@/components/LoadingDots';

export default function EditProjectPage() {
  const [lang] = useLang();
  const { id } = useParams();
  const { data, loading } = useDeveloper();
  const [state, setState] = useState({ loading: true, project: null, units: [] });
  useEffect(() => { api(`/api/developer/projects/${id}`).then((r) => setState({ loading: false, project: r.ok ? r.project : null, units: r.ok ? r.units || [] : [] })); }, [id]);
  if (state.loading || loading) return <LoadingDots block />;
  if (!state.project) {
    return (
      <div className={`${card} p-6 max-w-md`}>
        <p className="text-[14px] text-ink/65">{tr(lang, 'No encontramos ese proyecto en tu cuenta.', "We couldn't find that project in your account.", 'Não encontramos esse projeto na sua conta.')}</p>
        <Link href="/cuenta/desarrollador/proyectos" className={`${btnGhost} mt-4`}>{tr(lang, 'Volver a mis proyectos', 'Back to my projects', 'Voltar aos meus projetos')}</Link>
      </div>
    );
  }
  return <ProjectWizard key={state.project.id} lang={lang} project={state.project} units={state.units} dev={data} />;
}
