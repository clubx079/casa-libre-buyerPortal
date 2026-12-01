// /mapa?tipo=preventa — pre-sale map: ONLY projects (one pin per project, logo pin for plans with
// logoPin). The main property map stays at /propiedades; this route always keeps tipo=preventa.
import { notFound, redirect } from 'next/navigation';
import MarketingShell from '@/components/MarketingShell';
import PresaleMap from '@/components/devpack/PresaleMap';
import { getLiveProjects, isVisible, getConfig } from '@/lib/devpack/data';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const cfg = await getConfig();
  return {
    title: 'Mapa de pre-venta y proyectos nuevos',
    description: 'Proyectos en preventa y en construcción en el mapa, con unidades disponibles, precios y fecha de entrega.',
    alternates: { canonical: '/mapa?tipo=preventa' },
    robots: cfg.mode === 'on' ? { index: true, follow: true } : { index: false, follow: false },
  };
}

export default async function Page({ searchParams }) {
  const tipo = searchParams?.tipo;
  const ciudad = typeof searchParams?.ciudad === 'string' ? searchParams.ciudad : '';
  if (tipo !== 'preventa') redirect(`/mapa?tipo=preventa${ciudad ? `&ciudad=${encodeURIComponent(ciudad)}` : ''}`);
  if (!(await isVisible())) notFound();
  const projects = await getLiveProjects();
  return (
    <MarketingShell>
      <PresaleMap initialCity={ciudad} projects={projects} />
    </MarketingShell>
  );
}
