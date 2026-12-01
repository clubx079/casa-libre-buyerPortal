// /proyectos — buyer-side pre-sale hub (Developer Packages). Live projects of approved developers
// in this country. 404 while the country switch is off (or hidden for this visitor).
import { notFound } from 'next/navigation';
import MarketingShell from '@/components/MarketingShell';
import PresaleHub from '@/components/devpack/PresaleHub';
import { getLiveProjects, getConfig, isVisible } from '@/lib/devpack/data';
import { projectPath } from '@/lib/devpack/view';
import { SITE } from '@/lib/site';
import { COUNTRY } from '@/lib/country';
import { breadcrumbLd } from '@/lib/schema';

export const dynamic = 'force-dynamic';
const LT_ESC = String.fromCharCode(92) + 'u003c';

export async function generateMetadata() {
  const cfg = await getConfig();
  return {
    title: `Pre-venta y proyectos nuevos en ${COUNTRY.name}`,
    description: `Departamentos, dúplex y monoambientes en preventa y en construcción en ${COUNTRY.name}, con precio por unidad, fecha de entrega y contacto directo con el desarrollador por WhatsApp.`,
    alternates: { canonical: '/proyectos' },
    robots: cfg.mode === 'on' ? { index: true, follow: true } : { index: false, follow: false },
  };
}

export default async function Page() {
  if (!(await isVisible())) notFound();
  const projects = await getLiveProjects();
  const ld = [
    {
      '@context': 'https://schema.org', '@type': 'ItemList', name: `Proyectos nuevos en ${COUNTRY.name}`,
      itemListElement: projects.slice(0, 50).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}${projectPath(p)}`, name: p.name })),
    },
    breadcrumbLd([{ name: 'Casa Libre', url: SITE }, { name: 'Proyectos', url: `${SITE}/proyectos` }]),
  ];
  return (
    <MarketingShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, LT_ESC) }} />
      <PresaleHub projects={projects} />
    </MarketingShell>
  );
}
