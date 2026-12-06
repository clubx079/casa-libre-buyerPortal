'use client';
// Developer Packages — shared front-end bits for the public pre-sale screens (/proyectos,
// /desarrolladores, /mapa?tipo=preventa). Data comes from the server (lib/devpack/data.js:
// approved projects of approved developers in this country, extras computed from their plan).
import { useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { STAGES, developerOf, availableUnits, projectPath as projectUrl, moneyShort, deliveryLabel, waHref } from '@/lib/devpack/view';

// ── developer logo: the uploaded logo, else a coloured initials circle
export function DevLogo({ developer, size = 44, className = '' }) {
  if (!developer) return null;
  if (developer.logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={developer.logo} alt={developer.brand} width={size} height={size} className={`inline-block flex-none rounded-full object-contain bg-paper border border-ink/10 ${className}`} style={{ width: size, height: size }} />;
  }
  return (
    <span
      aria-hidden="true"
      className={`inline-flex flex-none items-center justify-center rounded-full font-bold text-white tracking-head ${className}`}
      style={{ width: size, height: size, background: developer.color, fontSize: Math.round(size * 0.38) }}
    >
      {developer.initials}
    </span>
  );
}

export function StageChip({ stage, className = '' }) {
  const [lang] = useLang();
  const s = STAGES[stage];
  if (!s) return null;
  const tone = stage === 'ready' ? 'bg-ink text-paper border-ink' : stage === 'construction' ? 'bg-hatch1 text-ink border-ink/20' : 'bg-card text-ink border-ink';
  return <span className={`inline-block text-[11.5px] font-semibold px-2.5 py-1 rounded-pill border ${tone} ${className}`}>{tr(lang, s.es, s.en, s.pt)}</span>;
}

export function NewBadge({ className = '' }) {
  const [lang] = useLang();
  return <span className={`inline-block text-[11px] font-bold uppercase tracking-label px-2.5 py-1 rounded-pill bg-ink text-paper ${className}`}>{tr(lang, 'Nuevo Proyecto', 'New Development', 'Novo Projeto')}</span>;
}

export function SponsoredTag({ className = '' }) {
  const [lang] = useLang();
  return <span className={`inline-block text-[10.5px] font-semibold uppercase tracking-label px-2 py-0.5 rounded-pill bg-card/95 border border-ink/25 text-ink/70 ${className}`}>{tr(lang, 'Patrocinado', 'Sponsored', 'Patrocinado')}</span>;
}

export function FoundingMark({ className = '' }) {
  const [lang] = useLang();
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11.5px] font-semibold px-2.5 py-1 rounded-pill border border-ink/30 bg-paper ${className}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-ink" aria-hidden="true" />
      {tr(lang, 'Desarrollador Fundador', 'Founding Developer', 'Incorporadora Fundadora')}
    </span>
  );
}

// Delivery label follows the language.
export function useDelivery() {
  const [lang] = useLang();
  return (ym) => {
    if (!ym) return tr(lang, 'a confirmar', 'to be confirmed', 'a confirmar');
    if (lang === 'es') return deliveryLabel(ym);
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString(lang === 'pt' ? 'pt-BR' : 'en-US', { month: 'long', year: 'numeric' });
  };
}

// WhatsApp link: our counting redirect (/api/proyectos/<id>/wa) → wa.me with the ready message
// and the next of the developer's sales numbers.
export function WaLink({ project, unit, from = 'web', className = '', children, ...rest }) {
  return (
    <a href={waHref(project, unit, from)} target="_blank" rel="noopener noreferrer nofollow" className={className} {...rest}>
      {children}
    </a>
  );
}

export function WaIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="currentColor" aria-hidden="true">
      <path d="M16.04 3C9.02 3 3.32 8.7 3.32 15.72c0 2.24.59 4.43 1.71 6.36L3.2 28.8l6.89-1.8a12.66 12.66 0 0 0 5.95 1.51h.01c7.01 0 12.72-5.7 12.72-12.72 0-3.4-1.32-6.6-3.72-9A12.65 12.65 0 0 0 16.04 3Zm0 23.36h-.01c-1.9 0-3.76-.51-5.38-1.47l-.39-.23-4.09 1.07 1.09-3.98-.25-.41a10.55 10.55 0 0 1-1.62-5.62c0-5.83 4.75-10.57 10.58-10.57 2.83 0 5.48 1.1 7.48 3.1a10.5 10.5 0 0 1 3.1 7.48c0 5.83-4.75 10.57-10.57 10.57Zm5.8-7.92c-.32-.16-1.88-.93-2.17-1.03-.29-.11-.5-.16-.72.16-.21.32-.82 1.03-1 1.24-.19.21-.37.24-.69.08-.32-.16-1.34-.5-2.56-1.58-.95-.85-1.58-1.9-1.77-2.21-.19-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.72-1.73-.98-2.37-.26-.62-.52-.54-.72-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.12 1.09-1.12 2.66s1.15 3.09 1.31 3.3c.16.21 2.25 3.44 5.46 4.83.76.33 1.36.53 1.82.67.77.24 1.46.21 2.01.13.61-.09 1.88-.77 2.15-1.51.26-.74.26-1.38.19-1.51-.08-.13-.29-.21-.61-.37Z" />
    </svg>
  );
}

// ── project card (grids, developer profile, map list)
export function ProjectCard({ project: p, big = false, showSponsored = false }) {
  const [lang] = useLang();
  const delivery = useDelivery();
  const d = developerOf(p);
  const avail = availableUnits(p).length;
  return (
    <Link
      href={projectUrl(p)}
      className={`group block overflow-hidden rounded-2xl border-[1.5px] border-ink bg-card transition-transform hover:-translate-y-0.5 ${big ? 'shadow-hard-sm' : ''}`}
    >
      <div className={`relative w-full overflow-hidden bg-hatch1 ${big ? 'aspect-[16/10]' : 'aspect-[4/3]'}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.photos[0] && <img src={p.photos[0]} alt={`${p.name}, ${p.zone}, ${p.city}`} loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]" />}
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          {showSponsored && p.sponsored ? <SponsoredTag /> : null}
          <StageChip stage={p.stage} />
        </div>
      </div>
      <div className={big ? 'p-5' : 'p-3.5'}>
        <div className="flex items-center gap-2.5">
          <DevLogo developer={d} size={big ? 34 : 26} />
          <div className="min-w-0">
            <div className={`${big ? 'text-[20px]' : 'text-[16px]'} font-bold tracking-head truncate`}>{p.name}</div>
            <div className="text-[12.5px] text-ink/55 truncate">{d?.brand} · {p.zone}, {p.city}</div>
          </div>
        </div>
        <div className={`${big ? 'mt-3 text-[17px]' : 'mt-2 text-[15px]'} font-bold`}>{moneyShort(p.priceFrom, p.currency)} – {moneyShort(p.priceTo, p.currency)}</div>
        <div className="mt-1 text-[12.5px] text-ink/60">
          {tr(lang, 'Entrega', 'Delivery', 'Entrega')} {delivery(p.delivery)} · {avail} {tr(lang, avail === 1 ? 'unidad disponible' : 'unidades disponibles', avail === 1 ? 'unit available' : 'units available', avail === 1 ? 'unidade disponível' : 'unidades disponíveis')}
        </div>
      </div>
    </Link>
  );
}

export const bedsLabel = (lang, b) => (b === 0 ? tr(lang, 'Monoambiente', 'Studio', 'Studio') : `${b} ${tr(lang, b === 1 ? 'dorm.' : 'dorms.', b === 1 ? 'bed' : 'beds', b === 1 ? 'quarto' : 'quartos')}`);

// ── filters shared by the hub and the map
// Price steps in the units' own currency: 5 round values spread over the prices on offer.
export function priceSteps(projects) {
  const prices = projects.flatMap((p) => availableUnits(p).map((u) => u.price)).filter((x) => x > 0).sort((a, b) => a - b);
  if (!prices.length) return [];
  const round = (v) => { const m = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); return Math.ceil(v / m) * m; };
  return [...new Set([0.2, 0.4, 0.6, 0.8, 1].map((q) => round(prices[Math.min(prices.length - 1, Math.floor(q * (prices.length - 1)))])))];
}
export const EMPTY_FILTERS = { city: '', maxPrice: '', beds: '', year: '', stage: '' };

export function projectMatches(p, f) {
  if (f.city && p.citySlug !== f.city) return false;
  if (f.stage && p.stage !== f.stage) return false;
  if (f.year && String(p.delivery || '').slice(0, 4) !== String(f.year)) return false;
  if (f.maxPrice || f.beds !== '') {
    // a project matches when at least one available unit fits price + bedrooms
    const ok = availableUnits(p).some((u) => unitMatches(u, f));
    if (!ok) return false;
  }
  return true;
}

export function unitMatches(u, f) {
  if (f.maxPrice && u.price > Number(f.maxPrice)) return false;
  if (f.beds !== '' && f.beds != null) {
    const b = Number(f.beds);
    if (b === 3 ? u.beds < 3 : u.beds !== b) return false;
  }
  return true;
}

const selectCls = 'w-full min-w-0 h-[44px] px-3 bg-card border border-ink/25 rounded-input text-[14px] text-ink outline-none focus:border-ink';

export function FilterSelect({ label, value, onChange, children }) {
  return (
    <label className="block min-w-0">
      <span className="block text-[11px] font-semibold uppercase tracking-label text-ink/45 mb-1">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={selectCls}>{children}</select>
    </label>
  );
}

// The five filters; `only` limits which to show (e.g. hero shows city/price/beds).
export function Filters({ f, setF, cities, years, only, hideCity = false, steps = [], currency = null }) {
  const [lang] = useLang();
  const show = (k) => (!only || only.includes(k)) && !(k === 'city' && hideCity);
  const set = (k) => (v) => setF({ ...f, [k]: v });
  const any = tr(lang, 'Todas', 'Any', 'Todas');
  return (
    <>
      {show('city') && (
        <FilterSelect label={tr(lang, 'Ciudad', 'City', 'Cidade')} value={f.city} onChange={set('city')}>
          <option value="">{any}</option>
          {cities.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </FilterSelect>
      )}
      {show('maxPrice') && (
        <FilterSelect label={tr(lang, 'Precio hasta', 'Max price', 'Preço até')} value={f.maxPrice} onChange={set('maxPrice')}>
          <option value="">{tr(lang, 'Sin límite', 'No limit', 'Sem limite')}</option>
          {steps.map((n) => <option key={n} value={n}>{moneyShort(n, currency)}</option>)}
        </FilterSelect>
      )}
      {show('beds') && (
        <FilterSelect label={tr(lang, 'Dormitorios', 'Bedrooms', 'Quartos')} value={f.beds} onChange={set('beds')}>
          <option value="">{tr(lang, 'Cualquiera', 'Any', 'Qualquer')}</option>
          <option value="0">{tr(lang, 'Monoambiente', 'Studio', 'Studio')}</option>
          <option value="1">1</option>
          <option value="2">2</option>
          <option value="3">3+</option>
        </FilterSelect>
      )}
      {show('year') && (
        <FilterSelect label={tr(lang, 'Entrega', 'Delivery', 'Entrega')} value={f.year} onChange={set('year')}>
          <option value="">{tr(lang, 'Cualquier año', 'Any year', 'Qualquer ano')}</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </FilterSelect>
      )}
      {show('stage') && (
        <FilterSelect label={tr(lang, 'Etapa', 'Stage', 'Etapa')} value={f.stage} onChange={set('stage')}>
          <option value="">{any}</option>
          {Object.entries(STAGES).map(([k, s]) => <option key={k} value={k}>{tr(lang, s.es, s.en, s.pt)}</option>)}
        </FilterSelect>
      )}
    </>
  );
}

// "Copiar enlace" — developer profile share
export function CopyLinkButton({ className = '' }) {
  const [lang] = useLang();
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setDone(true); setTimeout(() => setDone(false), 2000); } catch {}
  };
  return (
    <button type="button" onClick={copy} className={`px-4 py-2 border border-ink rounded-pill text-[13.5px] font-semibold bg-card ${className}`}>
      {done ? tr(lang, 'Enlace copiado', 'Link copied', 'Link copiado') : tr(lang, 'Compartir', 'Share', 'Compartilhar')}
    </button>
  );
}
