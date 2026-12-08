import { SITE, CITIES, COMPETITORS } from '@/lib/site';
import { allEditions } from '@/lib/newsletter/editionStore';
import { guideSlugs } from '@/lib/guias';
import { select } from '@/lib/db';
import { indexableCombos, indexableBarrioCombos, MIN_LISTINGS } from '@/lib/matrix';
import { enabledVariantPaths, pageStats, dbGuides } from '@/lib/seo';
import { getCatalog } from '@/lib/devpack/data';

// Rendered on request from live data: the Docker build has no database, so a prerendered
// sitemap would ship without listings/matrix pages.
export const dynamic = 'force-dynamic';

export default async function sitemap() {
  const now = new Date();
  const entries = [];
  const editions = await allEditions();   // the weekly generated + the hand-made ones, newest first
  const staticPaths = [
    ['', 1.0, 'daily'], ['/propiedades', 0.9, 'daily'], ['/comprar', 0.8, 'daily'], ['/alquilar', 0.8, 'daily'],
    ['/vender', 0.8, 'monthly'], ['/publicar', 0.7, 'monthly'], ['/nuestra-historia', 0.6, 'monthly'], ['/newsletter', 0.6, 'weekly'], ...editions.slice(1).map((e) => [`/newsletter/${e.date}`, 0.4, 'yearly']),
    ['/como-funciona', 0.6, 'monthly'], ['/preguntas-frecuentes', 0.6, 'monthly'], ['/guias', 0.7, 'weekly'], ['/contacto', 0.5, 'monthly'],
    ['/terminos', 0.3, 'yearly'], ['/privacidad', 0.3, 'yearly'],
    ['/empresas', 0.7, 'monthly'], ['/para-desarrolladores', 0.7, 'monthly'], ['/administracion-de-propiedades', 0.6, 'monthly'], ['/descargar', 0.6, 'monthly'],
  ];
  staticPaths.forEach(([p, priority, changeFrequency]) => entries.push({ url: `${SITE}${p}`, lastModified: now, changeFrequency, priority }));
  CITIES.forEach((c) => entries.push({ url: `${SITE}/propiedades-en/${c.slug}`, lastModified: now, changeFrequency: 'daily', priority: 0.6 }));
  COMPETITORS.forEach((c) => entries.push({ url: `${SITE}/comparar/${c.slug}`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 }));
  guideSlugs().forEach((slug) => entries.push({ url: `${SITE}/guias/${slug}`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 }));
  try {
    // EVERY live listing page (published + active), not only the complete-with-price ones the
    // marketplace grid shows: each one is a real, indexable page (2026-11-13: 1,180 PY listings were missing).
    const live = await select('properties', 'select=id,updated_at&status=eq.published&admin_status=eq.active&order=updated_at.desc&limit=50000');
    live.forEach((l) => entries.push({ url: `${SITE}/propiedad/${l.id}`, lastModified: l.updated_at ? new Date(l.updated_at) : now, changeFrequency: 'weekly', priority: 0.5 }));
  } catch { /* DB blip — ship the static + programmatic entries anyway */ }
  // Operation × type × city matrix — only combos that clear the min-listing gate.
  try {
    const combos = await indexableCombos();
    combos.forEach((x) => entries.push({ url: `${SITE}/${x.op}/${x.tipo}/${x.ciudad}`, lastModified: now, changeFrequency: 'daily', priority: 0.7 }));
  } catch { /* inventory blip — ship the rest */ }
  // Operation × type × city × NEIGHBORHOOD matrix (Level 4) — gated combos only.
  try {
    const barrioCombos = await indexableBarrioCombos();
    barrioCombos.forEach((x) => entries.push({ url: `${SITE}/${x.op}/${x.tipo}/${x.ciudad}/${x.barrio}`, lastModified: now, changeFrequency: 'daily', priority: 0.6 }));
  } catch { /* inventory blip — ship the rest */ }
  // SEO pipeline (Admin → SEO): page variants switched on that clear the 5-listing gate, and approved guides.
  try {
    for (const x of await enabledVariantPaths()) {
      if ((await pageStats(x.path)).count >= MIN_LISTINGS) entries.push({ url: `${SITE}${x.path}`, lastModified: now, changeFrequency: 'daily', priority: 0.6 });
    }
    const builtIn = new Set(guideSlugs());
    for (const g of await dbGuides()) if (!builtIn.has(g.slug)) entries.push({ url: `${SITE}/guias/${g.slug}`, lastModified: g.updated_at ? new Date(g.updated_at) : now, changeFrequency: 'monthly', priority: 0.6 });
  } catch { /* SEO tables missing / blip — ship the rest */ }
  // Developer packages (only when the country switch is fully ON — not while "hidden"):
  // /proyectos, each city with live projects, each live project and its developer's profile.
  try {
    const { cfg, live } = await getCatalog();
    if (cfg.mode === 'on' && live.length) {
      entries.push({ url: `${SITE}/proyectos`, lastModified: now, changeFrequency: 'daily', priority: 0.8 });
      entries.push({ url: `${SITE}/mapa?tipo=preventa`, lastModified: now, changeFrequency: 'daily', priority: 0.6 });
      for (const c of new Set(live.map((p) => p.citySlug))) entries.push({ url: `${SITE}/proyectos/${c}`, lastModified: now, changeFrequency: 'daily', priority: 0.7 });
      for (const p of live) entries.push({ url: `${SITE}/proyectos/${p.citySlug}/${p.slug}`, lastModified: p.publishedAt ? new Date(p.publishedAt) : now, changeFrequency: 'weekly', priority: 0.7 });
      for (const slug of new Set(live.map((p) => p.developer?.slug).filter(Boolean))) entries.push({ url: `${SITE}/desarrolladores/${slug}`, lastModified: now, changeFrequency: 'weekly', priority: 0.5 });
    }
  } catch { /* developer tables missing — ship the rest */ }
  return entries;
}
