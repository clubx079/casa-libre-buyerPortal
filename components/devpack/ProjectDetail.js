'use client';
// /proyectos/[ciudad]/[proyecto] — project page body (live project from lib/devpack/data.js).
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { AVAILABILITY, developerOf, unitsOf, availableUnits, money, moneyShort } from '@/lib/devpack/view';
import { DevLogo, StageChip, NewBadge, FoundingMark, WaLink, WaIcon, FilterSelect, bedsLabel, useDelivery } from './ui';

const AV_TONE = { available: 'text-[#1f6b3a]', reserved: 'text-[#9a6a12]', sold: 'text-ink/40' };

export default function ProjectDetail({ project: p }) {
  const [lang] = useLang();
  const delivery = useDelivery();
  const d = developerOf(p);
  const all = unitsOf(p);
  const avail = availableUnits(p).length;
  const [photo, setPhoto] = useState(0);
  const [fType, setFType] = useState('');
  const [fBeds, setFBeds] = useState('');
  const [fAv, setFAv] = useState('');
  const types = useMemo(() => [...new Set(all.map((u) => u.type))], [all]);
  const beds = useMemo(() => [...new Set(all.map((u) => u.beds))].sort((a, b) => a - b), [all]);
  const rows = all.filter((u) => (!fType || u.type === fType) && (fBeds === '' || u.beds === Number(fBeds)) && (!fAv || u.availability === fAv));

  const hasGeo = p.lat != null && p.lng != null;
  const bbox = !hasGeo ? '' : [p.lng - 0.012, p.lat - 0.008, p.lng + 0.012, p.lat + 0.008].map((n) => n.toFixed(4)).join(',');
  const osm = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${p.lat},${p.lng}`;
  const brochure = `/api/proyectos/${p.id}/brochure`;
  const waLabel = tr(lang, 'Consultar por WhatsApp', 'Ask on WhatsApp', 'Perguntar pelo WhatsApp');

  return (
    <div className="px-5 md:px-11 pt-6 md:pt-8 pb-28 md:pb-14 max-w-[1200px] mx-auto">
      <nav className="text-[12.5px] text-ink/50 mb-4 truncate" aria-label="breadcrumb">
        <Link href="/proyectos" className="hover:text-ink">{tr(lang, 'Proyectos', 'Developments', 'Lançamentos')}</Link>
        {' / '}<Link href={`/proyectos/${p.citySlug}`} className="hover:text-ink">{p.city}</Link>
        {' / '}<span className="text-ink/70">{p.name}</span>
      </nav>

      {/* hero gallery */}
      <div className="grid gap-2.5 md:grid-cols-[3fr_1fr] mb-7">
        <div className="relative aspect-[16/10] overflow-hidden rounded-card border-[1.5px] border-ink bg-hatch1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.photos[photo] && <img src={p.photos[photo]} alt={`${p.name} — ${tr(lang, 'foto', 'photo', 'foto')} ${photo + 1}`} className="h-full w-full object-cover" />}
          <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">{p.badge && <NewBadge />}<StageChip stage={p.stage} /></div>
          <div className="absolute bottom-3 right-3 text-[12px] font-semibold bg-ink/80 text-paper px-2.5 py-1 rounded-pill">{p.photos.length ? photo + 1 : 0} / {p.photos.length}</div>
        </div>
        <div className="grid grid-cols-4 md:grid-cols-1 gap-2.5 md:content-start">
          {p.photos.map((src, i) => (
            <button key={src} type="button" onClick={() => setPhoto(i)} aria-label={`${tr(lang, 'Foto', 'Photo', 'Foto')} ${i + 1}`}
              className={`aspect-[4/3] overflow-hidden rounded-xl border-2 ${i === photo ? 'border-ink' : 'border-transparent opacity-75 hover:opacity-100'}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-8 md:grid-cols-[1fr_320px] items-start">
        <div className="min-w-0">
          <h1 className="text-[clamp(30px,5vw,48px)] leading-[1.04] tracking-head font-bold mb-2">{p.name}</h1>
          <div className="text-[15px] text-ink/60 mb-4">{p.zone}, {p.city}</div>

          <Link href={`/desarrolladores/${d.slug}`} className="inline-flex items-center gap-3 mb-5 group">
            <DevLogo developer={d} size={42} />
            <span>
              <span className="block text-[12px] uppercase tracking-label text-ink/45 font-semibold">{tr(lang, 'Desarrollador', 'Developer', 'Incorporadora')}</span>
              <span className="block text-[16px] font-bold group-hover:underline">{d.brand}</span>
            </span>
          </Link>
          {d.founding && <div className="mb-5"><FoundingMark /></div>}

          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-7">
            <Fact label={tr(lang, 'Precios', 'Prices', 'Preços')} value={`${moneyShort(p.priceFrom, p.currency)} – ${moneyShort(p.priceTo, p.currency)}`} />
            <Fact label={tr(lang, 'Entrega', 'Delivery', 'Entrega')} value={delivery(p.delivery)} />
            <Fact label={tr(lang, 'Disponibles', 'Available', 'Disponíveis')} value={`${avail} / ${all.length}`} />
          </dl>

          <p className="text-[16.5px] leading-relaxed text-ink/75 mb-9 max-w-[680px]">{p.description}</p>

          {/* unit table */}
          <section id="unidades" className="mb-10">
            <h2 className="text-[22px] md:text-[26px] font-bold tracking-head mb-4">{tr(lang, 'Unidades', 'Units', 'Unidades')}</h2>
            <div className="grid grid-cols-3 gap-2.5 mb-4">
              <FilterSelect label={tr(lang, 'Tipo', 'Type', 'Tipo')} value={fType} onChange={setFType}>
                <option value="">{tr(lang, 'Todos', 'All', 'Todos')}</option>
                {types.map((t) => <option key={t} value={t}>{t}</option>)}
              </FilterSelect>
              <FilterSelect label={tr(lang, 'Dorm.', 'Beds', 'Quartos')} value={fBeds} onChange={setFBeds}>
                <option value="">{tr(lang, 'Todos', 'All', 'Todos')}</option>
                {beds.map((b) => <option key={b} value={b}>{b === 0 ? tr(lang, 'Mono', 'Studio', 'Studio') : b}</option>)}
              </FilterSelect>
              <FilterSelect label={tr(lang, 'Estado', 'Status', 'Status')} value={fAv} onChange={setFAv}>
                <option value="">{tr(lang, 'Todos', 'All', 'Todos')}</option>
                {Object.entries(AVAILABILITY).map(([k, a]) => <option key={k} value={k}>{tr(lang, a.es, a.en, a.pt)}</option>)}
              </FilterSelect>
            </div>
            <ul className="border-[1.5px] border-ink rounded-2xl bg-card divide-y divide-ink/10 overflow-hidden">
              {rows.length === 0 && <li className="p-5 text-[14px] text-ink/55">{tr(lang, 'No hay unidades con estos filtros.', 'No units match these filters.', 'Nenhuma unidade com esses filtros.')}</li>}
              {rows.map((u) => {
                const a = AVAILABILITY[u.availability];
                const open = u.availability === 'available';
                return (
                  <li key={u.id} className={`p-3.5 sm:p-4 flex flex-wrap items-center gap-x-4 gap-y-2 ${open ? '' : 'bg-paper/60'}`}>
                    <div className="min-w-0 flex-1 basis-[180px]">
                      <div className="text-[15px] font-bold">{u.type} · {bedsLabel(lang, u.beds)}</div>
                      <div className="text-[12.5px] text-ink/55">{u.m2} m² · {u.baths} {tr(lang, u.baths === 1 ? 'baño' : 'baños', u.baths === 1 ? 'bath' : 'baths', u.baths === 1 ? 'banheiro' : 'banheiros')}{u.label ? ` · ${u.label}` : ''}</div>
                    </div>
                    <div className="text-[15px] font-bold whitespace-nowrap">{money(u.price, u.currency)}</div>
                    <div className={`text-[12.5px] font-semibold w-[84px] ${AV_TONE[u.availability]}`}>{tr(lang, a.es, a.en, a.pt)}</div>
                    <div className="flex gap-2 ml-auto">
                      {u.availability !== 'sold' && <Link href={`/propiedad/${u.listingId}`} className="px-3.5 py-1.5 border border-ink rounded-pill text-[13px] font-semibold">{tr(lang, 'Ver', 'View', 'Ver')}</Link>}
                      {open && (
                        <WaLink project={p} unit={u} from="unit" aria-label={`${waLabel} ${u.label || u.type}`} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1f6b3a] text-white rounded-pill text-[13px] font-semibold">
                          <WaIcon className="w-3.5 h-3.5" />WhatsApp
                        </WaLink>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* map preview */}
          <section className="mb-8">
            <h2 className="text-[22px] md:text-[26px] font-bold tracking-head mb-1">{tr(lang, 'Ubicación', 'Location', 'Localização')}</h2>
            <p className="text-[14px] text-ink/55 mb-3">{p.zone}, {p.city}</p>
            <div className="aspect-[16/9] md:aspect-[2/1] rounded-2xl overflow-hidden border-[1.5px] border-ink bg-hatch1">
              {hasGeo && <iframe title={`${tr(lang, 'Mapa', 'Map', 'Mapa')}: ${p.name}`} src={osm} loading="lazy" className="w-full h-full border-0" />}
            </div>
            <Link href={`/mapa?tipo=preventa&ciudad=${p.citySlug}`} className="inline-block mt-3 text-[14px] font-semibold underline">
              {tr(lang, 'Ver otros proyectos en el mapa', 'See other developments on the map', 'Ver outros lançamentos no mapa')}
            </Link>
          </section>
        </div>

        {/* sticky contact card (desktop) */}
        <aside className="hidden md:block sticky top-6">
          <div className="bg-card border-2 border-ink rounded-card shadow-hard p-5">
            <div className="text-[12px] uppercase tracking-label text-ink/45 font-semibold mb-1">{tr(lang, 'Desde', 'From', 'A partir de')}</div>
            <div className="text-[24px] font-bold tracking-head mb-1">{moneyShort(p.priceFrom, p.currency)}</div>
            <div className="text-[13px] text-ink/55 mb-4">{avail} {tr(lang, 'unidades disponibles', 'units available', 'unidades disponíveis')} · {delivery(p.delivery)}</div>
            <WaLink project={p} className="flex items-center justify-center gap-2 w-full h-[48px] bg-[#1f6b3a] text-white rounded-pill font-semibold text-[15px]">
              <WaIcon />{waLabel}
            </WaLink>
            <BrochureButton has={p.brochure} href={brochure} lang={lang} className="mt-2.5 w-full" />
            <div className="mt-4 pt-4 border-t border-ink/10 flex items-center gap-2.5">
              <DevLogo developer={d} size={30} />
              <Link href={`/desarrolladores/${d.slug}`} className="text-[14px] font-semibold hover:underline truncate">{d.brand}</Link>
            </div>
          </div>
        </aside>
      </div>

      {/* brochure on mobile */}
      <div className="md:hidden mt-2"><BrochureButton has={p.brochure} href={brochure} lang={lang} className="w-full" /></div>

      {/* sticky WhatsApp (mobile) */}
      <div className="md:hidden fixed inset-x-0 bottom-0 z-40 bg-paper/95 backdrop-blur border-t border-ink/15 px-4 py-3 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-bold truncate">{p.name}</div>
          <div className="text-[12px] text-ink/55 truncate">{tr(lang, 'Desde', 'From', 'A partir de')} {moneyShort(p.priceFrom, p.currency)}</div>
        </div>
        <WaLink project={p} className="flex-none inline-flex items-center gap-2 h-[46px] px-5 bg-[#1f6b3a] text-white rounded-pill font-semibold text-[14.5px]">
          <WaIcon />WhatsApp
        </WaLink>
      </div>
    </div>
  );
}

function Fact({ label, value }) {
  return (
    <div className="bg-card border border-ink/15 rounded-2xl px-3.5 py-3 min-w-0">
      <dt className="text-[11px] uppercase tracking-label text-ink/45 font-semibold">{label}</dt>
      <dd className="text-[14.5px] font-bold mt-0.5">{value}</dd>
    </div>
  );
}

function BrochureButton({ has, href, lang, className = '' }) {
  const cls = `inline-flex items-center justify-center h-[46px] px-5 border border-ink rounded-pill text-[14.5px] font-semibold bg-card ${className}`;
  if (!has) {
    return <button type="button" disabled title={tr(lang, 'Este proyecto todavía no tiene brochure', 'No brochure for this project yet', 'Este projeto ainda não tem folheto')} className={`${cls} opacity-40 cursor-not-allowed border-ink/30`}>{tr(lang, 'Descargar brochure', 'Download brochure', 'Baixar folheto')}</button>;
  }
  return <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>{tr(lang, 'Descargar brochure', 'Download brochure', 'Baixar folheto')}</a>;
}
