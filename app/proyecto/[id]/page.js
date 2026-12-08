// /proyecto/[id] — project page by its id, like /propiedad/[id] (owner 2026-12-08; the old
// /proyectos/<city>/<slug> address redirects here), built like the property page (own nav; no MarketingShell) (a live project of an approved developer whose plan is on).
import { notFound } from 'next/navigation';
import ProjectDetail from '@/components/devpack/ProjectDetail';
import { getLiveProjectById, getLiveProjects, getConfig } from '@/lib/devpack/data';
import { availableUnits, projectPath } from '@/lib/devpack/view';
import { SITE } from '@/lib/site';
import { COUNTRY } from '@/lib/country';
import { breadcrumbLd } from '@/lib/schema';

export const dynamic = 'force-dynamic';
// '<' inside JSON-LD becomes the 6 characters backslash-u003c: text can never close the <script> tag
const LT_ESC = String.fromCharCode(92) + 'u003c';
const ISO = { py: 'PY', bo: 'BO', uy: 'UY', ve: 'VE', sv: 'SV' };

export async function generateMetadata({ params }) {
  const p = await getLiveProjectById(params.id);
  if (!p) return { title: 'Proyecto no encontrado', robots: { index: false } };
  const cfg = await getConfig();
  const desc = (p.description || `${p.name}, proyecto nuevo en ${p.zone}, ${p.city}.`).slice(0, 160);
  return {
    title: `${p.name} — proyecto en desarrollo en ${p.zone}, ${p.city}`,
    description: desc,
    alternates: { canonical: projectPath(p) },
    openGraph: { title: p.name, description: desc, url: `${SITE}${projectPath(p)}`, images: p.photos.slice(0, 1) },
    robots: cfg.mode === 'on' ? { index: true, follow: true } : { index: false, follow: false },
  };
}

export default async function Page({ params }) {
  const live = await getLiveProjects();
  const p = live.find((x) => x.id === params.id) || null;
  if (!p) notFound();
  const d = p.developer;
  // "Otros proyectos de <desarrollador>" (else "Más proyectos en <ciudad>")
  const others = live.filter((x) => x.id !== p.id && x.developerId === p.developerId);
  const nearby = others.length ? [] : live.filter((x) => x.id !== p.id && x.citySlug === p.citySlug);
  const url = `${SITE}${projectPath(p)}`;
  const ld = [
    {
      '@context': 'https://schema.org', '@type': 'Residence', name: p.name, description: p.description, url, image: p.photos,
      address: { '@type': 'PostalAddress', addressLocality: p.city, addressRegion: p.zone, addressCountry: ISO[COUNTRY.code] || 'PY' },
      ...(p.lat != null ? { geo: { '@type': 'GeoCoordinates', latitude: p.lat, longitude: p.lng } } : {}),
      brand: d ? { '@type': 'Organization', name: d.brand, url: `${SITE}/desarrolladores/${d.slug}`, ...(d.logo ? { logo: d.logo } : {}) } : undefined,
      ...(p.priceFrom ? { offers: { '@type': 'AggregateOffer', priceCurrency: p.currency || COUNTRY.currencyCode, lowPrice: p.priceFrom, highPrice: p.priceTo || p.priceFrom, offerCount: availableUnits(p).length, availability: 'https://schema.org/PreOrder', url } } : {}),
    },
    breadcrumbLd([
      { name: 'Casa Libre', url: SITE },
      { name: 'Proyectos en desarrollo', url: `${SITE}/propiedades?type=proyectos` },
      { name: p.city, url: `${SITE}/propiedades?type=proyectos&q=${encodeURIComponent(p.city)}` },
      { name: p.name, url },
    ]),
  ];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, LT_ESC) }} />
      <ProjectDetail project={p} others={others} nearby={nearby} url={url} />
    </>
  );
}
