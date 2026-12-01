// /desarrolladores/[slug] — developer profile: an approved developer with at least one live project.
import { notFound } from 'next/navigation';
import MarketingShell from '@/components/MarketingShell';
import Bi from '@/components/marketing/Bi';
import { DevLogo, FoundingMark, ProjectCard, CopyLinkButton } from '@/components/devpack/ui';
import { getLiveProjects, getConfig } from '@/lib/devpack/data';
import { SITE } from '@/lib/site';
import { breadcrumbLd } from '@/lib/schema';

export const dynamic = 'force-dynamic';
const LT_ESC = String.fromCharCode(92) + 'u003c';

async function load(slug) {
  const mine = (await getLiveProjects()).filter((p) => p.developer?.slug === slug);
  return { d: mine[0]?.developer || null, mine };
}

export async function generateMetadata({ params }) {
  const { d } = await load(params.slug);
  if (!d) return { title: 'Desarrollador no encontrado', robots: { index: false } };
  const cfg = await getConfig();
  return {
    title: `${d.brand} — proyectos nuevos`,
    description: (d.about || `Proyectos de ${d.brand} en Casa-Libre.`).slice(0, 160),
    alternates: { canonical: `/desarrolladores/${d.slug}` },
    robots: cfg.mode === 'on' ? { index: true, follow: true } : { index: false, follow: false },
  };
}

export default async function Page({ params }) {
  const { d, mine } = await load(params.slug);
  if (!d) notFound();
  const active = mine.filter((p) => p.stage !== 'ready');
  const delivered = mine.filter((p) => p.stage === 'ready');
  const ld = [
    { '@context': 'https://schema.org', '@type': 'Organization', name: d.brand, url: `${SITE}/desarrolladores/${d.slug}`, ...(d.logo ? { logo: d.logo } : {}), ...(d.website ? { sameAs: [d.website] } : {}), ...(d.founded ? { foundingDate: String(d.founded) } : {}), description: d.about || undefined },
    breadcrumbLd([{ name: 'Casa Libre', url: SITE }, { name: 'Proyectos', url: `${SITE}/proyectos` }, { name: d.brand, url: `${SITE}/desarrolladores/${d.slug}` }]),
  ];
  return (
    <MarketingShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, LT_ESC) }} />
      <div className="px-5 md:px-11 py-10 md:py-12 max-w-[1100px] mx-auto">
        <div className="text-[12px] font-semibold uppercase tracking-label text-ink/45 mb-4"><Bi es="Desarrollador" en="Developer" pt="Incorporadora" /></div>
        <header className="flex flex-col sm:flex-row sm:items-center gap-5 mb-10">
          <DevLogo developer={d} size={84} />
          <div className="min-w-0 flex-1">
            <h1 className="text-[clamp(30px,5vw,46px)] leading-[1.04] tracking-head font-bold mb-2">{d.brand}</h1>
            {d.about && <p className="text-[16px] leading-relaxed text-ink/65 max-w-[620px] mb-3">{d.about}</p>}
            <div className="flex flex-wrap items-center gap-2.5 text-[13px] text-ink/55">
              {d.founding && <FoundingMark />}
              {d.founded && <span><Bi es={`Desde ${d.founded}`} en={`Since ${d.founded}`} pt={`Desde ${d.founded}`} /></span>}
              {d.founded && <span aria-hidden="true">·</span>}
              <span>{mine.length} <Bi es={mine.length === 1 ? 'proyecto' : 'proyectos'} en={mine.length === 1 ? 'development' : 'developments'} pt={mine.length === 1 ? 'projeto' : 'projetos'} /></span>
            </div>
          </div>
          <CopyLinkButton className="self-start" />
        </header>

        <section className="mb-12">
          <h2 className="text-[22px] md:text-[26px] font-bold tracking-head mb-4"><Bi es="Proyectos activos" en="Active developments" pt="Projetos ativos" /></h2>
          {active.length ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{active.map((p) => <ProjectCard key={p.id} project={p} />)}</div>
          ) : (
            <p className="text-[14.5px] text-ink/55"><Bi es="No hay proyectos activos por ahora." en="No active developments right now." pt="Nenhum projeto ativo no momento." /></p>
          )}
        </section>

        {delivered.length > 0 && (
          <section className="mb-12">
            <h2 className="text-[22px] md:text-[26px] font-bold tracking-head mb-4"><Bi es="Proyectos entregados" en="Delivered developments" pt="Projetos entregues" /></h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{delivered.map((p) => <ProjectCard key={p.id} project={p} />)}</div>
          </section>
        )}
      </div>
    </MarketingShell>
  );
}
