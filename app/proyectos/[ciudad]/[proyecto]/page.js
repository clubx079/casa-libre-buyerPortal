// /proyectos/[ciudad]/[proyecto] — the old project address: permanently redirects to /proyecto/<id>
// (owner 2026-12-08: project pages use the id, like /propiedad/<id>). Keeps shared links and search results working.
import { notFound, permanentRedirect } from 'next/navigation';
import { getLiveProject } from '@/lib/devpack/data';
import { projectPath } from '@/lib/devpack/view';

export const dynamic = 'force-dynamic';

export default async function Page({ params, searchParams }) {
  const p = await getLiveProject(params.ciudad, params.proyecto);
  if (!p) notFound();
  const qs = new URLSearchParams(Object.entries(searchParams || {}).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]]))).toString();
  permanentRedirect(`${projectPath(p)}${qs ? `?${qs}` : ''}`);
}
