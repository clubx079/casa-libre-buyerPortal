// /desarrolladores/[slug] — developer profile (Developer Packages, Phase 1, SAMPLE DATA).
import { notFound } from 'next/navigation';
import MarketingShell from '@/components/MarketingShell';
import Bi from '@/components/marketing/Bi';
import { SampleNote, DevLogo, FoundingMark, ProjectCard, CopyLinkButton } from '@/components/devpack/ui';
import { developerBySlug, projectsOf } from '@/lib/devPackagesMock';

export function generateMetadata({ params }) {
  const d = developerBySlug(params.slug);
  if (!d) return {};
  return {
    title: `${d.brand} — proyectos nuevos`,
    description: d.about,
    alternates: { canonical: `/desarrolladores/${d.slug}` },
    robots: { index: false, follow: false },
  };
}

export default function Page({ params }) {
  const d = developerBySlug(params.slug);
  if (!d) notFound();
  const mine = projectsOf(d);
  const active = mine.filter((p) => p.stage !== 'ready');
  const delivered = mine.filter((p) => p.stage === 'ready');
  return (
    <MarketingShell>
      <SampleNote />
      <div className="px-5 md:px-11 py-10 md:py-12 max-w-[1100px] mx-auto">
        <div className="text-[12px] font-semibold uppercase tracking-label text-ink/45 mb-4"><Bi es="Desarrollador" en="Developer" pt="Incorporadora" /></div>
        <header className="flex flex-col sm:flex-row sm:items-center gap-5 mb-10">
          <DevLogo developer={d} size={84} />
          <div className="min-w-0 flex-1">
            <h1 className="text-[clamp(30px,5vw,46px)] leading-[1.04] tracking-head font-bold mb-2">{d.brand}</h1>
            <p className="text-[16px] leading-relaxed text-ink/65 max-w-[620px] mb-3">{d.about}</p>
            <div className="flex flex-wrap items-center gap-2.5 text-[13px] text-ink/55">
              {d.founding && <FoundingMark />}
              <span><Bi es={`Desde ${d.founded}`} en={`Since ${d.founded}`} pt={`Desde ${d.founded}`} /></span>
              <span aria-hidden="true">·</span>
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
