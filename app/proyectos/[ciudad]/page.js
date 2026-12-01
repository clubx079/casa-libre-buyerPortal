// /proyectos/[ciudad] — pre-sale hub limited to one city (live projects; 404 when none / switched off).
import { notFound } from 'next/navigation';
import MarketingShell from '@/components/MarketingShell';
import PresaleHub from '@/components/devpack/PresaleHub';
import { getLiveProjects, getConfig } from '@/lib/devpack/data';
import { projectPath } from '@/lib/devpack/view';
import { SITE } from '@/lib/site';
import { breadcrumbLd } from '@/lib/schema';

export const dynamic = 'force-dynamic';
const LT_ESC = String.fromCharCode(92) + 'u003c';

async function load(slug) {
  const projects = await getLiveProjects();
  const inCity = projects.filter((p) => p.citySlug === slug);
  return { projects, inCity, city: inCity[0]?.city || null };
}

export async function generateMetadata({ params }) {
  const { city } = await load(params.ciudad);
  if (!city) return {};
  const cfg = await getConfig();
  return {
    title: `Proyectos nuevos en ${city}`,
    description: `Departamentos y dúplex en preventa y en construcción en ${city}: precios por unidad, fecha de entrega y contacto directo por WhatsApp.`,
    alternates: { canonical: `/proyectos/${params.ciudad}` },
    robots: cfg.mode === 'on' ? { index: true, follow: true } : { index: false, follow: false },
  };
}

export default async function Page({ params }) {
  const { projects, inCity, city } = await load(params.ciudad);
  if (!city) notFound();
  const ld = [
    { '@context': 'https://schema.org', '@type': 'ItemList', name: `Proyectos nuevos en ${city}`, itemListElement: inCity.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}${projectPath(p)}`, name: p.name })) },
    breadcrumbLd([{ name: 'Casa Libre', url: SITE }, { name: 'Proyectos', url: `${SITE}/proyectos` }, { name: city, url: `${SITE}/proyectos/${params.ciudad}` }]),
  ];
  return (
    <MarketingShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, LT_ESC) }} />
      <PresaleHub citySlug={params.ciudad} projects={projects} />
    </MarketingShell>
  );
}
