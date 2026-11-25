'use client';
// Developer Packages (Phase 1) — shared front-end bits for the public pre-sale
// screens (/proyectos, /desarrolladores, /mapa?tipo=preventa). SAMPLE DATA only:
// everything reads lib/devPackagesMock.js until the real tables exist.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import {
  SAMPLE_NOTE, STAGES, developerOf, availableUnits, projectUrl, gsShort, deliveryLabel, waLink,
} from '@/lib/devPackagesMock';


// ── small, discreet banner: these are test screens
export function SampleNote() {
  const [lang] = useLang();
  return (
    <div className="bg-hatch2 border-b border-ink/10 px-5 md:px-11 py-2 text-[12px] text-ink/55 text-center">
      {tr(lang, SAMPLE_NOTE, 'Sample data: test screen, not connected to the database yet.', 'Dados de exemplo: tela de teste, ainda sem conexão com o banco de dados.')}
    </div>
  );
}

// ── developer "logo": coloured initials circle
export function DevLogo({ developer, size = 44, className = '' }) {
  if (!developer) return null;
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

// Delivery label follows the language (mock helper is Spanish-only).
export function useDelivery() {
  const [lang] = useLang();
  return (ym) => {
    if (lang === 'es') return deliveryLabel(ym);
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString(lang === 'pt' ? 'pt-BR' : 'en-US', { month: 'long', year: 'numeric' });
  };
}

// WhatsApp link. waLink() picks a random number (round-robin stand-in), so it is
// resolved after mount and re-picked on every click — no SSR/hydration mismatch.
export function WaLink({ project, unit, className = '', children, ...rest }) {
  const [href, setHref] = useState(undefined);
  useEffect(() => { setHref(waLink(project, unit)); }, [project, unit]);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => { e.currentTarget.href = waLink(project, unit); }}
      className={className}
      {...rest}
    >
      {children}
    </a>
  );
}

export function WaIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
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
        <img src={p.photos[0]} alt={`${p.name}, ${p.zone}, ${p.city}`} loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]" />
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
        <div className={`${big ? 'mt-3 text-[17px]' : 'mt-2 text-[15px]'} font-bold`}>{gsShort(p.priceFrom)} – {gsShort(p.priceTo)}</div>
        <div className="mt-1 text-[12.5px] text-ink/60">
          {tr(lang, 'Entrega', 'Delivery', 'Entrega')} {delivery(p.delivery)} · {avail} {tr(lang, avail === 1 ? 'unidad disponible' : 'unidades disponibles', avail === 1 ? 'unit available' : 'units available', avail === 1 ? 'unidade disponível' : 'unidades disponíveis')}
        </div>
      </div>
    </Link>
  );
}

export const bedsLabel = (lang, b) => (b === 0 ? tr(lang, 'Monoambiente', 'Studio', 'Studio') : `${b} ${tr(lang, b === 1 ? 'dorm.' : 'dorms.', b === 1 ? 'bed' : 'beds', b === 1 ? 'quarto' : 'quartos')}`);

// ── filters shared by the hub and the map
export const PRICE_STEPS = [300e6, 500e6, 800e6, 1200e6, 2000e6];
export const EMPTY_FILTERS = { city: '', maxPrice: '', beds: '', year: '', stage: '' };

export function projectMatches(p, f) {
  if (f.city && p.citySlug !== f.city) return false;
  if (f.stage && p.stage !== f.stage) return false;
  if (f.year && p.delivery.slice(0, 4) !== String(f.year)) return false;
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
export function Filters({ f, setF, cities, years, only, hideCity = false }) {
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
          {PRICE_STEPS.map((n) => <option key={n} value={n}>{gsShort(n)}</option>)}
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
