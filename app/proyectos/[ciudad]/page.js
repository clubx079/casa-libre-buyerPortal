// /proyectos/[ciudad] — pre-sale hub limited to one city (SAMPLE DATA, Phase 1).
import { notFound } from 'next/navigation';
import MarketingShell from '@/components/MarketingShell';
import PresaleHub from '@/components/devpack/PresaleHub';
import { SampleNote } from '@/components/devpack/ui';
import { CITIES } from '@/lib/devPackagesMock';

export function generateMetadata({ params }) {
  const city = CITIES.find((c) => c.slug === params.ciudad);
  if (!city) return {};
  return {
    title: `Proyectos nuevos en ${city.name}`,
    description: `Departamentos y dúplex en preventa y en construcción en ${city.name}: precios por unidad, fecha de entrega y contacto directo por WhatsApp.`,
    alternates: { canonical: `/proyectos/${city.slug}` },
    robots: { index: false, follow: false },
  };
}

export default function Page({ params }) {
  const city = CITIES.find((c) => c.slug === params.ciudad);
  if (!city) notFound();
  return (
    <MarketingShell>
      <SampleNote />
      <PresaleHub citySlug={city.slug} />
    </MarketingShell>
  );
}
