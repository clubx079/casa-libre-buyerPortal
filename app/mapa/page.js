// /mapa?tipo=preventa — pre-sale projects map (Developer Packages, Phase 1, SAMPLE DATA).
// The main property map stays at /propiedades; this route only shows projects and
// always keeps tipo=preventa in the URL.
import { redirect } from 'next/navigation';
import MarketingShell from '@/components/MarketingShell';
import PresaleMap from '@/components/devpack/PresaleMap';
import { SampleNote } from '@/components/devpack/ui';

export const metadata = {
  title: 'Mapa de pre-venta y proyectos nuevos',
  description: 'Proyectos en preventa y en construcción en el mapa, con unidades disponibles, precios y fecha de entrega.',
  robots: { index: false, follow: false },
};

export default function Page({ searchParams }) {
  const tipo = searchParams?.tipo;
  const ciudad = typeof searchParams?.ciudad === 'string' ? searchParams.ciudad : '';
  if (tipo !== 'preventa') redirect(`/mapa?tipo=preventa${ciudad ? `&ciudad=${encodeURIComponent(ciudad)}` : ''}`);
  return (
    <MarketingShell>
      <SampleNote />
      <PresaleMap initialCity={ciudad} />
    </MarketingShell>
  );
}
