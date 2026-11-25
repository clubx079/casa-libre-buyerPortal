'use client';
// /cuenta/desarrollador/proyectos/nuevo: new project form (front-end only, sample data).
import { useLang } from '@/lib/useLang';
import ProjectForm from '@/components/developer/ProjectForm';

export default function NewProjectPage() {
  const [lang] = useLang();
  return <ProjectForm lang={lang} />;
}
