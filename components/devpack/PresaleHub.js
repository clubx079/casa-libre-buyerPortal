'use client';
// /proyectos and /proyectos/[ciudad] — the buyer-side pre-sale hub. Client-side filtering over
// the live projects the server passes in (lib/devpack/data.js). With `citySlug` set, every
// section is limited to that city and the city filter is hidden.
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { availableUnits, projectPath as projectUrl, money, citiesOf } from '@/lib/devpack/view';
import { ProjectCard, Filters, projectMatches, unitMatches, EMPTY_FILTERS, SponsoredTag, bedsLabel, useDelivery, priceSteps } from './ui';

const PAGE = 12;
const UNITS_PAGE = 9;

export default function PresaleHub({ citySlug = '', projects: PROJECTS = [] }) {
  const [lang] = useLang();
  const delivery = useDelivery();
  const CITIES = useMemo(() => citiesOf(PROJECTS), [PROJECTS]);
  const city = CITIES.find((c) => c.slug === citySlug);
  const steps = useMemo(() => priceSteps(PROJECTS), [PROJECTS]);
  const currency = PROJECTS[0]?.currency || null;
  const base = useMemo(() => (citySlug ? PROJECTS.filter((p) => p.citySlug === citySlug) : PROJECTS), [citySlug, PROJECTS]);
  const years = useMemo(() => [...new Set(PROJECTS.map((p) => String(p.delivery || '').slice(0, 4)).filter(Boolean))].sort(), [PROJECTS]);

  const [f, setF] = useState({ ...EMPTY_FILTERS, city: citySlug });
  const [page, setPage] = useState(0);
  const [unitsShown, setUnitsShown] = useState(UNITS_PAGE);
  const setFilters = (next) => { setF(next); setPage(0); setUnitsShown(UNITS_PAGE); };

  const sponsored = base.filter((p) => p.sponsored);
  const projects = base.filter((p) => projectMatches(p, f));
  const pages = Math.max(1, Math.ceil(projects.length / PAGE));
  const pageItems = projects.slice(page * PAGE, page * PAGE + PAGE);

  // Units: only available ones, sponsored projects first, then newest (highest id).
  const units = base
    .filter((p) => projectMatches(p, { ...f, maxPrice: '', beds: '' }))
    .flatMap((p) => availableUnits(p).filter((u) => unitMatches(u, f)).map((u) => ({ u, p })))
    .sort((a, b) => (Number(b.p.sponsored) - Number(a.p.sponsored)) || ((a.u.price ?? 0) - (b.u.price ?? 0)));

  const h1 = city
    ? tr(lang, `Proyectos en desarrollo en ${city.name}`, `Development projects in ${city.name}`, `Lançamentos em ${city.name}`)
    : tr(lang, 'Proyectos en desarrollo', 'Development projects', 'Lançamentos');
  const mapHref = `/mapa?tipo=preventa${citySlug ? `&ciudad=${citySlug}` : ''}`;
  const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="px-5 md:px-11 py-10 md:py-12 max-w-[1200px] mx-auto">
      {/* (a) hero + pre-build search */}
      <section className="mb-12">
        {city ? (
          <nav className="text-[12.5px] text-ink/50 mb-3" aria-label="breadcrumb">
            <Link href="/proyectos" className="hover:text-ink">{tr(lang, 'Proyectos en desarrollo', 'Development projects', 'Lançamentos')}</Link> <span aria-hidden="true">/</span> {city.name}
          </nav>
        ) : (
          <div className="text-[12px] font-semibold uppercase tracking-label text-ink/45 mb-3">{tr(lang, 'Pre-venta y en construcción', 'Pre-sale and under construction', 'Pré-venda e em construção')}</div>
        )}
        <h1 className="text-[clamp(32px,5.5vw,56px)] leading-[1.02] tracking-head font-bold mb-4 max-w-[820px]">
          {h1}
          {!city && <> <span className="font-serif italic font-normal">{tr(lang, 'desde el pozo.', 'from the ground up.', 'na planta.')}</span></>}
        </h1>
        <p className="text-[17px] leading-relaxed text-ink/65 max-w-[620px] mb-7">
          {tr(lang,
            'Departamentos, dúplex y monoambientes en preventa y en construcción, con precio por unidad, fecha de entrega y contacto directo con el desarrollador por WhatsApp.',
            'Apartments, duplexes and studios in pre-sale and under construction, with price per unit, delivery date and direct WhatsApp contact with the developer.',
            'Apartamentos, duplex e studios na planta e em construção, com preço por unidade, data de entrega e contato direto com a incorporadora pelo WhatsApp.')}
        </p>
        <form
          onSubmit={(e) => { e.preventDefault(); scrollTo('todos'); }}
          className="bg-card border-2 border-ink rounded-card shadow-hard p-4 md:p-5 grid grid-cols-2 md:grid-cols-[1fr_1fr_1fr_auto] gap-3 items-end max-w-[860px]"
        >
          <div className={citySlug ? 'hidden' : 'col-span-2 md:col-span-1'}>
            <Filters f={f} setF={setFilters} cities={CITIES} years={years} only={['city']} hideCity={!!citySlug} />
          </div>
          <Filters f={f} setF={setFilters} cities={CITIES} years={years} only={['maxPrice', 'beds']} steps={steps} currency={currency} />
          <button type="submit" className={`col-span-2 md:col-span-1 h-[44px] px-6 bg-ink text-paper rounded-pill font-semibold text-[15px]`}>
            {tr(lang, 'Buscar', 'Search', 'Buscar')}
          </button>
        </form>
        <div className="flex flex-wrap gap-2.5 mt-4">
          <Link href={mapHref} className="inline-flex items-center px-5 py-2.5 border border-ink rounded-pill text-[14px] font-semibold bg-card">
            {tr(lang, 'Ver en el mapa', 'See on the map', 'Ver no mapa')}
          </Link>
        </div>
      </section>

      {/* (b) sponsored */}
      {sponsored.length > 0 && (
        <section className="mb-14">
          <div className="flex items-baseline justify-between gap-3 mb-4">
            <h2 className="text-[24px] md:text-[28px] font-bold tracking-head">{tr(lang, 'Proyectos en desarrollo destacados', 'Featured development projects', 'Lançamentos em destaque')}</h2>
            <SponsoredTag />
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            {sponsored.map((p) => <ProjectCard key={p.id} project={p} big showSponsored />)}
          </div>
        </section>
      )}

      {/* (d) all projects + filters + paging */}
      <section id="todos" className="mb-14 scroll-mt-6">
        <h2 className="text-[24px] md:text-[28px] font-bold tracking-head mb-4">
          {city ? tr(lang, `Todos los proyectos en ${city.name}`, `All developments in ${city.name}`, `Todos os lançamentos em ${city.name}`) : tr(lang, 'Todos los proyectos', 'All developments', 'Todos os lançamentos')}
        </h2>
        <div className={`grid grid-cols-2 gap-3 mb-6 ${citySlug ? 'md:grid-cols-4' : 'md:grid-cols-5'}`}>
          <Filters f={f} setF={setFilters} cities={CITIES} years={years} hideCity={!!citySlug} steps={steps} currency={currency} />
        </div>
        {projects.length === 0 ? (
          <Empty lang={lang} onReset={() => setFilters({ ...EMPTY_FILTERS, city: citySlug })} />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {pageItems.map((p) => <ProjectCard key={p.id} project={p} />)}
            </div>
            {pages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-6 text-[14px]">
                <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className="px-4 py-2 border border-ink rounded-pill disabled:opacity-30">{tr(lang, 'Anterior', 'Previous', 'Anterior')}</button>
                <span className="px-3 text-ink/60">{page + 1} / {pages}</span>
                <button type="button" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="px-4 py-2 border border-ink rounded-pill disabled:opacity-30">{tr(lang, 'Siguiente', 'Next', 'Próxima')}</button>
              </div>
            )}
          </>
        )}
      </section>

      {/* (c) units for sale */}
      <section id="unidades" className="mb-14 scroll-mt-6">
        <h2 className="text-[24px] md:text-[28px] font-bold tracking-head mb-1">{tr(lang, 'Unidades en venta', 'Units for sale', 'Unidades à venda')}</h2>
        <p className="text-[14px] text-ink/55 mb-5">{units.length} {tr(lang, 'unidades disponibles', 'units available', 'unidades disponíveis')}</p>
        {units.length === 0 ? (
          <Empty lang={lang} onReset={() => setFilters({ ...EMPTY_FILTERS, city: citySlug })} />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {units.slice(0, unitsShown).map(({ u, p }) => (
                <Link key={u.id} href={`/propiedad/${u.id}`} className="group block overflow-hidden rounded-2xl border-[1.5px] border-ink bg-card transition-transform hover:-translate-y-0.5">
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-hatch1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.photos[0] || ''} alt={`${u.type} en ${p.name}`} loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]" />
                    {p.sponsored && <SponsoredTag className="absolute top-3 left-3" />}
                  </div>
                  <div className="p-3.5">
                    <div className="text-[16px] font-bold">{money(u.price, u.currency)}</div>
                    <div className="mt-0.5 truncate text-[14px]">{u.type} · {p.name}</div>
                    <div className="mt-1 text-[12.5px] text-ink/55">
                      {bedsLabel(lang, u.beds)} · {u.m2} m² · {tr(lang, 'Entrega', 'Delivery', 'Entrega')} {delivery(p.delivery)}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
            {units.length > unitsShown && (
              <div className="mt-5 text-center">
                <button type="button" onClick={() => setUnitsShown((n) => n + UNITS_PAGE)} className="px-6 py-2.5 border border-ink rounded-pill text-[14px] font-semibold bg-card">
                  {tr(lang, 'Ver más unidades', 'Show more units', 'Ver mais unidades')}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* (e) city pages */}
      <section className="mb-12">
        <h2 className="text-[20px] font-bold tracking-head mb-3">{tr(lang, 'Proyectos en desarrollo por ciudad', 'Development projects by city', 'Lançamentos por cidade')}</h2>
        <div className="flex flex-wrap gap-2.5">
          {CITIES.map((c) => (
            <Link key={c.slug} href={`/proyectos/${c.slug}`} className={`text-[13.5px] font-medium px-4 py-2 border rounded-pill ${c.slug === citySlug ? 'bg-ink text-paper border-ink' : 'bg-card border-ink/25'}`}>
              {c.name} <span className="opacity-60">({PROJECTS.filter((p) => p.citySlug === c.slug).length})</span>
            </Link>
          ))}
        </div>
      </section>

      {/* (f) developer CTA */}
      <section className="bg-ink text-paper rounded-card p-6 md:p-7 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-[20px] md:text-[22px] font-bold tracking-head mb-1">
            {tr(lang, '¿Sos desarrollador?', 'Are you a developer?', 'Você é incorporadora?')} <span className="font-serif italic font-normal">{tr(lang, 'Publicá tu proyecto.', 'List your project.', 'Anuncie seu projeto.')}</span>
          </h2>
          <p className="text-[14.5px] text-paper/70">
            {tr(lang, 'Página del proyecto, todas tus unidades en el mapa y consultas directas por WhatsApp.', 'A project page, all your units on the map and direct WhatsApp enquiries.', 'Página do projeto, todas as unidades no mapa e contatos diretos pelo WhatsApp.')}
          </p>
        </div>
        <Link href="/cuenta/desarrollador" className="inline-block self-start md:self-auto px-6 py-3 bg-paper text-ink rounded-pill font-bold text-[15px] whitespace-nowrap">
          {tr(lang, 'Publicá tu proyecto', 'List your project', 'Anuncie seu projeto')}
        </Link>
      </section>
    </div>
  );
}

function Empty({ lang, onReset }) {
  return (
    <div className="border border-dashed border-ink/30 rounded-card p-8 text-center text-[14.5px] text-ink/60">
      {tr(lang, 'No hay resultados con estos filtros.', 'No results with these filters.', 'Nenhum resultado com esses filtros.')}{' '}
      <button type="button" onClick={onReset} className="underline font-semibold text-ink">{tr(lang, 'Limpiar filtros', 'Clear filters', 'Limpar filtros')}</button>
    </div>
  );
}

