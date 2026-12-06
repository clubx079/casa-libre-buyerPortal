'use client';
// /cuenta/desarrollador/proyectos/nuevo: a new project, step by step (components/developer/ProjectWizard.js).
// Needs a paid plan (else a message + the Plan button) and room in the plan's project limit (Proyecto
// 1, Destacado 3; else the upgrade offer). The server refuses both too.
import { useLang } from '@/lib/useLang';
import ProjectWizard from '@/components/developer/ProjectWizard';
import { card, useDeveloper, ERR } from '@/components/developer/DevUi';

export default function NewProjectPage() {
  const [lang] = useLang();
  const { loading, data, error } = useDeveloper();
  if (loading) return <div className="text-ink/40 font-mono text-[13px]">…</div>;
  if (error || !data) return <div className={`${card} p-6 text-[14px] text-ink/65`}>{ERR(lang, error)}</div>;
  if (data.developer?.status !== 'approved') return <div className={`${card} p-6 max-w-md text-[14px] text-ink/65`}>{ERR(lang, 'not_approved')}</div>;
  return <ProjectWizard lang={lang} dev={data} />;
}
