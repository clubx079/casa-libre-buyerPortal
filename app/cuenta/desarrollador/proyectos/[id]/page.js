'use client';
// /cuenta/desarrollador/proyectos/[id]: edit a project, prefilled from the sample data.
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import ProjectForm, { findMyProject } from '@/components/developer/ProjectForm';
import { card, btnGhost } from '@/components/developer/DevUi';

export default function EditProjectPage() {
  const [lang] = useLang();
  const { id } = useParams();
  const project = findMyProject(id);
  if (!project) {
    return (
      <div className={`${card} p-6 max-w-md`}>
        <p className="text-[14px] text-ink/65">{tr(lang, 'No encontramos ese proyecto en tu cuenta.', "We couldn't find that project in your account.", 'Não encontramos esse projeto na sua conta.')}</p>
        <Link href="/cuenta/desarrollador/proyectos" className={`${btnGhost} mt-4`}>{tr(lang, 'Volver a mis proyectos', 'Back to my projects', 'Voltar aos meus projetos')}</Link>
      </div>
    );
  }
  return <ProjectForm key={project.id} lang={lang} project={project} />;
}
