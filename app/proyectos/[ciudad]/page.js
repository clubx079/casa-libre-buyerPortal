// /proyectos/<city> — opens the property search with Type = New developments, searched for that city
// (the old per-city hub page is gone; see app/proyectos/page.js). A development's own page stays at
// /proyecto/<id> (the old /proyectos/<city>/<project> redirects there).
import { permanentRedirect } from 'next/navigation';
import { getLiveProjects } from '@/lib/devpack/data';

export const dynamic = 'force-dynamic';

export default async function Page({ params }) {
  const projects = await getLiveProjects().catch(() => []);
  const city = projects.find((p) => p.citySlug === params.ciudad)?.city || String(params.ciudad || '').replace(/-/g, ' ');
  permanentRedirect(`/propiedades?type=proyectos&q=${encodeURIComponent(city)}`);
}
