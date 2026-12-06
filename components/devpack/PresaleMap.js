'use client';
// /mapa?tipo=preventa — projects-only map (Developer Packages). Leaflet (already a dependency;
// CSS comes from app/globals.css) with OSM tiles. ONLY projects: one pin per project showing its
// available-unit count; plans with logoPin (Destacado) get a bigger pin with the developer logo
// (or initials). Clicking a pin opens a project card.
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { developerOf, availableUnits, projectPath as projectUrl, moneyShort, citiesOf } from '@/lib/devpack/view';
import { Filters, projectMatches, EMPTY_FILTERS, ProjectCard, SponsoredTag, DevLogo, StageChip, WaLink, WaIcon, useDelivery, priceSteps } from './ui';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function pinHtml(p, active) {
  const d = developerOf(p);
  const n = availableUnits(p).length;
  const ring = active ? 'box-shadow:0 0 0 3px #111;' : 'box-shadow:3px 3px 0 #111;';
  if (p.logoPin) {
    return `<div style="display:flex;align-items:center;gap:6px;background:#fff;border:2px solid #111;border-radius:999px;padding:3px 10px 3px 3px;${ring}font:700 13px 'Space Grotesk',sans-serif;color:#111;white-space:nowrap;transform:translate(-50%,-50%)">`
      + (d?.logo
        ? `<img src="${esc(d.logo)}" alt="" style="width:30px;height:30px;border-radius:999px;object-fit:contain;background:#fff;border:1px solid rgba(17,17,17,.12)"/>`
        : `<span style="width:30px;height:30px;border-radius:999px;background:${esc(d?.color || '#111')};color:#fff;display:flex;align-items:center;justify-content:center;font-size:12px">${esc(d?.initials || '')}</span>`)
      + `${n}</div>`;
  }
  return `<div style="min-width:30px;height:30px;padding:0 8px;background:#111;color:#F9F4EE;border:2px solid #F9F4EE;border-radius:999px;${active ? 'box-shadow:0 0 0 3px #111;' : ''}display:flex;align-items:center;justify-content:center;font:700 13px 'Space Grotesk',sans-serif;transform:translate(-50%,-50%)">${n}</div>`;
}

export default function PresaleMap({ initialCity = '', projects: PROJECTS = [] }) {
  const [lang] = useLang();
  const delivery = useDelivery();
  const CITIES = useMemo(() => citiesOf(PROJECTS), [PROJECTS]);
  const steps = useMemo(() => priceSteps(PROJECTS), [PROJECTS]);
  const years = useMemo(() => [...new Set(PROJECTS.map((p) => String(p.delivery || '').slice(0, 4)).filter(Boolean))].sort(), [PROJECTS]);
  const [f, setF] = useState({ ...EMPTY_FILTERS, city: CITIES.some((c) => c.slug === initialCity) ? initialCity : '' });
  const [view, setView] = useState('map');
  const [selected, setSelected] = useState(null);
  const [showFilters, setShowFilters] = useState(false);
  const shown = PROJECTS.filter((p) => p.lat != null && p.lng != null && projectMatches(p, f));
  const listed = [...shown].sort((a, b) => Number(b.sponsored) - Number(a.sponsored));
  const sel = shown.find((p) => p.id === selected) || null;

  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const LRef = useRef(null);
  const [ready, setReady] = useState(false);

  // create the map once
  useEffect(() => {
    let cancelled = false;
    import('leaflet').then((mod) => {
      const L = mod.default || mod;
      if (cancelled || !boxRef.current || mapRef.current) return;
      LRef.current = L;
      const map = L.map(boxRef.current, { zoomControl: true, scrollWheelZoom: true, attributionControl: true });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap' }).addTo(map);
      const pts = PROJECTS.filter((p) => p.lat != null && p.lng != null).map((p) => [p.lat, p.lng]);
      if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.15), { maxZoom: 15 }); else map.setView([-25.29, -57.58], 12);
      map.on('click', () => setSelected(null));
      mapRef.current = map;
      layerRef.current = L.layerGroup().addTo(map);
      setReady(true);
    }).catch(() => {});
    return () => { cancelled = true; if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; } };
  }, []);

  // (re)draw pins whenever the filtered set or the selection changes
  const key = shown.map((p) => p.id).join(',');
  useEffect(() => {
    const L = LRef.current; const layer = layerRef.current;
    if (!ready || !L || !layer) return;
    layer.clearLayers();
    for (const p of shown) {
      const icon = L.divIcon({ className: '', html: pinHtml(p, p.id === selected), iconSize: [0, 0] });
      const m = L.marker([p.lat, p.lng], { icon, title: p.name, zIndexOffset: p.logoPin ? 1000 : 0, keyboard: true });
      m.on('click', (e) => { L.DomEvent.stopPropagation(e); setSelected(p.id); });
      m.addTo(layer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key, selected]);

  // Leaflet needs a size recalc when the map panel becomes visible again
  useEffect(() => { if (view === 'map' && mapRef.current) setTimeout(() => mapRef.current?.invalidateSize(), 0); }, [view]);

  return (
    <div className="px-4 md:px-11 py-6 md:py-8 max-w-[1300px] mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div className="min-w-0">
          <div className="text-[12px] font-semibold uppercase tracking-label text-ink/45 mb-1">{tr(lang, 'Mapa', 'Map', 'Mapa')}</div>
          <h1 className="text-[clamp(26px,4.5vw,40px)] leading-[1.05] tracking-head font-bold">
            {tr(lang, 'Pre-venta y', 'Pre-construction and', 'Pré-venda e')} <span className="font-serif italic font-normal">{tr(lang, 'proyectos nuevos', 'new developments', 'lançamentos')}</span>
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex border border-ink rounded-pill p-[3px] text-[13px] font-semibold" role="tablist">
            {[['map', tr(lang, 'Mapa', 'Map', 'Mapa')], ['list', tr(lang, 'Lista', 'List', 'Lista')]].map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`px-4 py-1.5 rounded-pill ${view === k ? 'bg-ink text-paper' : 'text-ink/60'}`}>{label}</button>
            ))}
          </div>
          <button type="button" onClick={() => setShowFilters((v) => !v)} className="md:hidden px-4 py-2 border border-ink rounded-pill text-[13px] font-semibold bg-card" aria-expanded={showFilters}>
            {tr(lang, 'Filtros', 'Filters', 'Filtros')}
          </button>
        </div>
      </div>

      <div className={`${showFilters ? 'grid' : 'hidden'} md:grid grid-cols-2 md:grid-cols-5 gap-3 mb-4`}>
        <Filters f={f} setF={(next) => { setF(next); setSelected(null); }} cities={CITIES} years={years} steps={steps} currency={PROJECTS[0]?.currency} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-[13.5px]">
        <span className="text-ink/60">{shown.length} {tr(lang, shown.length === 1 ? 'proyecto' : 'proyectos', shown.length === 1 ? 'development' : 'developments', shown.length === 1 ? 'lançamento' : 'lançamentos')}</span>
        <Link href="/propiedades" className="font-semibold underline">{tr(lang, 'Mostrar todas las propiedades', 'Show all properties', 'Mostrar todos os imóveis')}</Link>
      </div>

      {/* map panel (kept mounted so Leaflet keeps its state) */}
      <div className={view === 'map' ? 'relative' : 'hidden'}>
        <div ref={boxRef} className="h-[62vh] min-h-[380px] w-full rounded-card border-[1.5px] border-ink bg-hatch1 overflow-hidden z-0" aria-label={tr(lang, 'Mapa de proyectos', 'Developments map', 'Mapa de lançamentos')} />
        {shown.length === 0 && (
          <div className="absolute inset-x-4 top-4 z-[500] bg-card border border-ink rounded-2xl p-3 text-[13.5px] text-center">
            {tr(lang, 'No hay proyectos con estos filtros.', 'No developments match these filters.', 'Nenhum lançamento com esses filtros.')}
          </div>
        )}
        {sel && <PinCard p={sel} lang={lang} delivery={delivery} onClose={() => setSelected(null)} />}
      </div>

      {view === 'list' && (
        listed.length === 0 ? (
          <div className="border border-dashed border-ink/30 rounded-card p-8 text-center text-[14.5px] text-ink/60">
            {tr(lang, 'No hay proyectos con estos filtros.', 'No developments match these filters.', 'Nenhum lançamento com esses filtros.')}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {listed.map((p) => <ProjectCard key={p.id} project={p} showSponsored />)}
          </div>
        )
      )}
    </div>
  );
}

function PinCard({ p, lang, delivery, onClose }) {
  const d = developerOf(p);
  const n = availableUnits(p).length;
  return (
    <div className="absolute z-[600] left-3 right-3 bottom-3 md:left-auto md:right-4 md:bottom-4 md:w-[340px] bg-card border-2 border-ink rounded-card shadow-hard overflow-hidden">
      <button type="button" onClick={onClose} aria-label={tr(lang, 'Cerrar', 'Close', 'Fechar')} className="absolute top-2 right-2 z-10 w-8 h-8 rounded-full bg-card/95 border border-ink/20 text-[18px] leading-none">×</button>
      <div className="flex gap-3 p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.photos[0] ? <img src={p.photos[0]} alt={p.name} className="w-[96px] h-[96px] flex-none rounded-xl object-cover bg-hatch1" /> : <span className="w-[96px] h-[96px] flex-none rounded-xl bg-hatch1" />}
        <div className="min-w-0 pr-7">
          <div className="flex flex-wrap gap-1 mb-1">{p.sponsored && <SponsoredTag />}<StageChip stage={p.stage} /></div>
          <div className="text-[16px] font-bold tracking-head truncate">{p.name}</div>
          <div className="flex items-center gap-1.5 text-[12.5px] text-ink/60 truncate"><DevLogo developer={d} size={18} />{d?.brand}</div>
          <div className="text-[13.5px] font-bold mt-1">{moneyShort(p.priceFrom, p.currency)} – {moneyShort(p.priceTo, p.currency)}</div>
        </div>
      </div>
      <div className="px-3 text-[12.5px] text-ink/60">
        {tr(lang, 'Entrega', 'Delivery', 'Entrega')} {delivery(p.delivery)} · {n} {tr(lang, 'unidades disponibles', 'units available', 'unidades disponíveis')}
      </div>
      <div className="flex gap-2 p-3">
        <Link href={projectUrl(p)} className="flex-1 inline-flex items-center justify-center h-[42px] bg-ink text-paper rounded-pill text-[14px] font-semibold">{tr(lang, 'Ver proyecto', 'View development', 'Ver projeto')}</Link>
        <WaLink project={p} from="map" className="flex-1 inline-flex items-center justify-center gap-1.5 h-[42px] text-white rounded-pill text-[14px] font-semibold" style={{ background: '#25D366', border: '1.5px solid #111' }}><WaIcon />WhatsApp</WaLink>
      </div>
    </div>
  );
}
