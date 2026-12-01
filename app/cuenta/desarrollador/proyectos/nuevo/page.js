'use client';
// /cuenta/desarrollador/proyectos/nuevo: new project (draft). The plan limit is checked by the server
// (Proyecto 1, Destacado 3); over it the form shows the upgrade offer.
import { useLang } from '@/lib/useLang';
import ProjectForm from '@/components/developer/ProjectForm';

export default function NewProjectPage() {
  const [lang] = useLang();
  return <ProjectForm lang={lang} />;
}
