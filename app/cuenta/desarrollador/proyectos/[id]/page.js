'use client';
// /cuenta/desarrollador/proyectos/[id]: edit one of my projects (GET /api/developer/projects/<id>).
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import ProjectForm from '@/components/developer/ProjectForm';
import { card, btnGhost, api, useDeveloper } from '@/components/developer/DevUi';

export default function EditProjectPage() {
  const [lang] = useLang();
  const { id } = useParams();
  const { data } = useDeveloper();
  const [state, setState] = useState({ loading: true, project: null });
  useEffect(() => { api(`/api/developer/projects/${id}`).then((r) => setState({ loading: false, project: r.ok ? r.project : null })); }, [id]);
  if (state.loading) return <div className="text-ink/40 font-mono text-[13px]">…</div>;
  if (!state.project) {
    return (
      <div className={`${card} p-6 max-w-md`}>
        <p className="text-[14px] text-ink/65">{tr(lang, 'No encontramos ese proyecto en tu cuenta.', "We couldn't find that project in your account.", 'Não encontramos esse projeto na sua conta.')}</p>
        <Link href="/cuenta/desarrollador/proyectos" className={`${btnGhost} mt-4`}>{tr(lang, 'Volver a mis proyectos', 'Back to my projects', 'Voltar aos meus projetos')}</Link>
      </div>
    );
  }
  return <ProjectForm key={state.project.id} lang={lang} project={state.project} numbers={data?.developer?.sales_whatsapp || []} />;
}
