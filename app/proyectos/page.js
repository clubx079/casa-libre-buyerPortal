// /proyectos — buyer-side pre-sale hub (Developer Packages, Phase 1).
// SAMPLE DATA only (lib/devPackagesMock.js): kept out of the index until real data exists.
import MarketingShell from '@/components/MarketingShell';
import PresaleHub from '@/components/devpack/PresaleHub';
import { SampleNote } from '@/components/devpack/ui';

export const metadata = {
  title: 'Pre-venta y proyectos nuevos',
  description: 'Departamentos, dúplex y monoambientes en preventa y en construcción, con precio por unidad, fecha de entrega y contacto directo por WhatsApp.',
  alternates: { canonical: '/proyectos' },
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <MarketingShell>
      <SampleNote />
      <PresaleHub />
    </MarketingShell>
  );
}
