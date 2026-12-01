'use client';
// Listing page extras (Developer Packages): a unit shows "Nuevo Proyecto" + a link to its project;
// a resale listing shows "Proyectos nuevos cerca" (projects whose plan has the nearby box, within
// the plan's km). Data: lib/devpack/data.js listingExtras (already filtered by the country switch).
import Link from 'next/link';
import { tr } from '@/lib/i18n';
import { NewProjectTag, SponsoredPill } from './ListingTags';
import { moneyShort, deliveryLabel } from '@/lib/devpack/view';

export function UnitProjectBanner({ newProject, lang }) {
  if (!newProject) return null;
  return (
    <Link href={newProject.url} className="mb-4 flex items-center gap-3 rounded-[14px] border-[1.5px] border-ink bg-card px-3.5 py-2.5 hover:-translate-y-0.5 transition-transform" data-testid="unit-project-banner">
      {newProject.developer?.logo
        ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={newProject.developer.logo} alt="" className="w-9 h-9 rounded-full object-contain bg-paper border border-ink/10 flex-none" />
        : null}
      <span className="min-w-0 flex-1">
        <NewProjectTag lang={lang} />
        <span className="block text-[14px] font-semibold truncate mt-0.5">{newProject.name}{newProject.developer?.brand ? ` · ${newProject.developer.brand}` : ''}</span>
      </span>
      <span className="text-[13px] font-semibold underline whitespace-nowrap">{tr(lang, 'Ver proyecto', 'View development', 'Ver projeto')}</span>
    </Link>
  );
}

export function NearbyProjects({ nearby, lang }) {
  if (!nearby?.length) return null;
  return (
    <section className="mb-7 max-w-[62ch]" data-testid="nearby-projects">
      <div className="flex items-baseline justify-between gap-3 mb-2.5">
        <h2 className="text-[18px] font-bold tracking-head">{tr(lang, 'Proyectos nuevos cerca', 'New developments nearby', 'Lançamentos perto')}</h2>
        <SponsoredPill lang={lang} />
      </div>
      <div className="grid gap-2.5">
        {nearby.map((p) => (
          <Link key={p.id} href={`/proyectos/${p.citySlug}/${p.slug}`} className="flex gap-3 items-center rounded-[14px] border border-ink/15 bg-card p-2.5 hover:border-ink">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.photos?.[0] ? <img src={p.photos[0]} alt="" loading="lazy" className="w-[84px] h-[62px] rounded-[10px] object-cover flex-none bg-hatch1" /> : <span className="w-[84px] h-[62px] rounded-[10px] bg-hatch1 flex-none" />}
            <span className="min-w-0">
              <span className="block text-[14.5px] font-bold truncate">{p.name}</span>
              <span className="block text-[12.5px] text-ink/55 truncate">{p.developer?.brand} · {p.zone} · {p.km} km</span>
              <span className="block text-[12.5px] text-ink/70">{tr(lang, 'Desde', 'From', 'A partir de')} {moneyShort(p.priceFrom, p.currency)} · {tr(lang, 'Entrega', 'Delivery', 'Entrega')} {deliveryLabel(p.delivery)}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
