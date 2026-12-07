'use client';
// /cuenta/desarrollador/proyectos/[id]/unidades: a project's units — each one is a normal listing.
// The table, "Add unit" and the spreadsheet import are components/developer/ProjectUnits.js (also
// the "Units" step of the project wizard). The plan's unit limit applies.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import ProjectUnits from '@/components/developer/ProjectUnits';
import { card, btnGhost, PageHead, ReviewPill, useDeveloper, api } from '@/components/developer/DevUi';
import LoadingDots from '@/components/LoadingDots';

export default function UnitsPage() {
  const [lang] = useLang();
  const { id } = useParams();
  const { data } = useDeveloper();
  const [project, setProject] = useState(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { api(`/api/developer/projects/${id}`).then((r) => { setProject(r.ok ? r.project : null); setLoaded(true); }); }, [id]);

  if (!loaded) return <LoadingDots block />;
  if (!project) {
    return <div className={`${card} p-6 max-w-md text-[14px] text-ink/65`}>{tr(lang, 'No encontramos ese proyecto en tu cuenta.', "We couldn't find that project in your account.", 'Não encontramos esse projeto na sua conta.')} <Link href="/cuenta/desarrollador/proyectos" className="underline font-semibold">{tr(lang, 'Volver', 'Back', 'Voltar')}</Link></div>;
  }

  return (
    <div>
      <PageHead title={tr(lang, `Unidades de ${project.name}`, `${project.name} units`, `Unidades de ${project.name}`)}
        sub={<span className="inline-flex flex-wrap items-center gap-2"><ReviewPill lang={lang} status={project.status} /></span>}
        action={<div className="flex gap-2"><Link href={`/cuenta/desarrollador/proyectos/${project.id}`} className={btnGhost}>{tr(lang, 'Editar proyecto', 'Edit project', 'Editar projeto')}</Link><Link href="/cuenta/desarrollador/proyectos" className={btnGhost}>{tr(lang, 'Mis proyectos', 'My projects', 'Meus projetos')}</Link></div>} />
      <ProjectUnits lang={lang} project={project} plan={data?.plan || null} />
    </div>
  );
}
