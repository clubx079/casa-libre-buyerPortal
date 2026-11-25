// /proyectos/[ciudad]/[proyecto] — project page (Developer Packages, Phase 1, SAMPLE DATA).
import { notFound } from 'next/navigation';
import MarketingShell from '@/components/MarketingShell';
import ProjectDetail from '@/components/devpack/ProjectDetail';
import { SampleNote } from '@/components/devpack/ui';
import { projectBySlug, developerOf, availableUnits, projectUrl } from '@/lib/devPackagesMock';
import { SITE } from '@/lib/site';
import { breadcrumbLd } from '@/lib/schema';

// '<' inside JSON-LD becomes the 6 characters backslash-u003c: text can never close the <script> tag
const LT_ESC = String.fromCharCode(92) + 'u003c';

export function generateMetadata({ params }) {
  const p = projectBySlug(params.ciudad, params.proyecto);
  if (!p) return {};
  return {
    title: `${p.name} — proyecto nuevo en ${p.zone}, ${p.city}`,
    description: p.description,
    alternates: { canonical: projectUrl(p) },
    openGraph: { images: [p.photos[0]] },
    robots: { index: false, follow: false },
  };
}

export default function Page({ params }) {
  const p = projectBySlug(params.ciudad, params.proyecto);
  if (!p) notFound();
  const d = developerOf(p);
  const url = `${SITE}${projectUrl(p)}`;
  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'Residence',
      name: p.name,
      description: p.description,
      url,
      image: p.photos,
      address: { '@type': 'PostalAddress', addressLocality: p.city, addressRegion: p.zone, addressCountry: 'PY' },
      geo: { '@type': 'GeoCoordinates', latitude: p.lat, longitude: p.lng },
      brand: d ? { '@type': 'Organization', name: d.brand, url: `${SITE}/desarrolladores/${d.slug}` } : undefined,
      offers: {
        '@type': 'AggregateOffer',
        priceCurrency: 'PYG',
        lowPrice: p.priceFrom,
        highPrice: p.priceTo,
        offerCount: availableUnits(p).length,
        availability: 'https://schema.org/PreOrder',
        url,
      },
    },
    breadcrumbLd([
      { name: 'Casa Libre', url: SITE },
      { name: 'Proyectos', url: `${SITE}/proyectos` },
      { name: p.city, url: `${SITE}/proyectos/${p.citySlug}` },
      { name: p.name, url },
    ]),
  ];
  return (
    <MarketingShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, LT_ESC) }} />
      <SampleNote />
      <ProjectDetail project={p} />
    </MarketingShell>
  );
}
