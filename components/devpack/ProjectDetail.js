'use client';
// /proyectos/[ciudad]/[proyecto] — one development, one full page (Roland, meeting 2026-12-02: "the
// development essentially has its own listing and that listing is a full page … it talks about the
// building"; "simplify it … it just tells you a little bit about the project … verified March 2026";
// "put a WhatsApp message bubble … when they click it, it opens a little form").
// Built on the property page (components/PropertyDetailView.js) so it looks and works the same: the
// same nav, breadcrumb, photo grid + lightbox, kicker / title / price line, specs rail, Google map,
// contact card buttons and phone bottom bar. The WhatsApp tap is counted first, then the small form
// (components/devpack/LeadModal.js) — leads come to Casa-Libre, never straight to the developer.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import ListingDescription from '@/components/ListingDescription';
import { amenityLabels } from '@/lib/devpack/amenities';
import { tr, localeFor } from '@/lib/i18n';
import { track } from '@/lib/analytics';
import { COUNTRY } from '@/lib/country';
import { inCountry } from '@/utils/gmap';
import AuthButton from '@/components/AuthButton';
import ShareButton from '@/components/ShareButton';
import ProjectSaveButton from './ProjectSaveButton';
import { STAGES, AVAILABILITY, unitsOf, groupUnits, availableUnits, money, deliveryLabel, goHref } from '@/lib/devpack/view';
import { DevLogo, bedsLabel } from './ui';
import SponsoredAd from '@/components/SponsoredAd';
import LeadModal from './LeadModal';
import ProjectSearchCard from './ProjectSearchCard';

const stripe = 'repeating-linear-gradient(45deg,#eae6dd,#eae6dd 10px,#f4f1ea 10px,#f4f1ea 20px)';
const STAGE_ORDER = ['presale', 'construction', 'ready'];
const AV_TONE = { available: 'text-[#12876a]', reserved: 'text-[#9a6a12]', sold: 'text-ink/40' };
const TABS = { es: [['Comprar', '/propiedades?op=venta'], ['Alquilar', '/propiedades?op=alquiler'], ['Vender', '/publicar']], en: [['Buy', '/propiedades?op=venta'], ['Rent', '/propiedades?op=alquiler'], ['Sell', '/publicar']], pt: [['Comprar', '/propiedades?op=venta'], ['Alugar', '/propiedades?op=alquiler'], ['Vender', '/publicar']] };
const SEARCH = '/propiedades?type=proyectos';

const WaGlyph = ({ size = 19 }) => (
  <svg viewBox="0 0 32 32" fill="currentColor" width={size} height={size} aria-hidden="true" style={{ flex: 'none' }}>
    <path d="M16.04 3C9.02 3 3.32 8.7 3.32 15.72c0 2.24.59 4.43 1.71 6.36L3.2 28.8l6.89-1.8a12.66 12.66 0 0 0 5.95 1.51h.01c7.01 0 12.72-5.7 12.72-12.72 0-3.4-1.32-6.6-3.72-9A12.65 12.65 0 0 0 16.04 3Zm0 23.36h-.01c-1.9 0-3.76-.51-5.38-1.47l-.39-.23-4.09 1.07 1.09-3.98-.25-.41a10.55 10.55 0 0 1-1.62-5.62c0-5.83 4.75-10.57 10.58-10.57 2.83 0 5.48 1.1 7.48 3.1a10.5 10.5 0 0 1 3.1 7.48c0 5.83-4.75 10.57-10.57 10.57Zm5.8-7.92c-.32-.16-1.88-.93-2.17-1.03-.29-.11-.5-.16-.72.16-.21.32-.82 1.03-1 1.24-.19.21-.37.24-.69.08-.32-.16-1.34-.5-2.56-1.58-.95-.85-1.58-1.9-1.77-2.21-.19-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.72-1.73-.98-2.37-.26-.62-.52-.54-.72-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.12 1.09-1.12 2.66s1.15 3.09 1.31 3.3c.16.21 2.25 3.44 5.46 4.83.76.33 1.36.53 1.82.67.77.24 1.46.21 2.01.13.61-.09 1.88-.77 2.15-1.51.26-.74.26-1.38.19-1.51-.08-.13-.29-.21-.61-.37Z" />
  </svg>
);
const Check = ({ className = 'w-3.5 h-3.5' }) => <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>;

export default function ProjectDetail({ project: p, others = [], nearby = [], url = '' }) {
  const [lang, setLang] = useLang();
  const d = p.developer;
  const photos = (p.photos || []).filter(Boolean);
  const [box, setBox] = useState(-1);              // lightbox index; -1 closed
  const [ask, setAsk] = useState(null);            // lead form: { kind, unit, from }
  const closeAsk = useCallback(() => setAsk(null), []);
  const boxStripRef = useRef(null);
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const hasGeo = inCountry(p.lat, p.lng);
  const locale = localeFor(lang, COUNTRY.locale);
  const stage = STAGES[p.stage] ? tr(lang, STAGES[p.stage].es, STAGES[p.stage].en, STAGES[p.stage].pt) : null;
  const zone = [p.zone, p.city].filter(Boolean).join(', ');
  const kicker = tr(lang, 'Proyecto en desarrollo', 'New development', 'Lançamento');
  const verified = p.verifiedAt ? new Date(p.verifiedAt).toLocaleDateString(locale, { month: 'long', year: 'numeric' }) : null;
  const fromPrice = p.priceFrom != null ? `${tr(lang, 'Desde', 'From', 'A partir de')} ${money(p.priceFrom, p.currency)}` : tr(lang, 'Consultar precio', 'Ask for the price', 'Consultar preço');
  const units = unitsOf(p);
  const avail = availableUnits(p).length;
  const more = others.length ? others : nearby;

  // WhatsApp / "contact me": count the tap first, then the small form (Roland: capture the click, then the lead)
  // no sales WhatsApp → every contact button opens the call-back form instead (owner 2026-12-08)
  const hasWa = d?.hasWhatsapp !== false;
  const adListing = useMemo(() => ({ id: String(p.id), city: p.city || '', barrio: p.zone || '' }), [p.id, p.city, p.zone]);
  const contact = (asked, from, unit = null) => {
    const kind = asked === 'whatsapp' && !hasWa ? 'callback' : asked;
    track('project_contact_click', { project_id: p.id, project_name: p.name, developer_id: p.developerId, unit_id: unit?.id || null, kind, from });
    // Our own count of the tap (before the form), with the id the form's lead will get: tap → form → WhatsApp.
    const ref = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : null;
    try {
      const body = JSON.stringify({ kind, from, unitId: unit?.id || null, ref, page: window.location.href });
      const url = `/api/proyectos/${p.id}/tap`;
      if (!(navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' })))) fetch(url, { method: 'POST', body, keepalive: true }).catch(() => {});
    } catch { /* never blocks the form */ }
    setAsk({ kind, from, unit, ref });
  };

  // Location map — the same Google map as the property page, one pin on the building
  useEffect(() => {
    if (!hasGeo) return undefined;
    let cancelled = false;
    (async () => {
      const { loadGoogleMapsAPI, mapOptions, pinIcon } = await import('@/utils/gmap');
      await loadGoogleMapsAPI();
      if (cancelled || !mapEl.current || mapRef.current || !window.google?.maps) return;
      const google = window.google;
      const map = new google.maps.Map(mapEl.current, mapOptions(google, { center: { lat: p.lat, lng: p.lng }, zoom: 15, gestureHandling: 'cooperative' }));
      new google.maps.Marker({ position: { lat: p.lat, lng: p.lng }, map, icon: pinIcon(google, '•', false) });
      mapRef.current = map;
    })();
    return () => { cancelled = true; mapRef.current = null; };
  }, [hasGeo, p.lat, p.lng]);

  // Lightbox: Esc / arrows, no page scroll, the active thumbnail kept in view
  useEffect(() => {
    if (box < 0) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setBox(-1);
      else if (e.key === 'ArrowRight') setBox((b) => (b + 1) % photos.length);
      else if (e.key === 'ArrowLeft') setBox((b) => (b - 1 + photos.length) % photos.length);
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    boxStripRef.current?.children?.[box]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [box, photos.length]);

  // the phone bottom bar tells the site-wide app bar its height (same as the property page)
  const mbarRef = useRef(null);
  useEffect(() => {
    const el = mbarRef.current;
    if (!el) return undefined;
    const root = document.documentElement;
    const set = () => root.style.setProperty('--cl-bottom-bar', `${el.offsetHeight || 0}px`);
    set();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null;
    ro?.observe(el);
    window.addEventListener('resize', set);
    return () => { ro?.disconnect(); window.removeEventListener('resize', set); root.style.removeProperty('--cl-bottom-bar'); };
  }, []);

  const beds = p.bedsMin == null ? null : p.bedsMin === p.bedsMax ? (p.bedsMax === 0 ? tr(lang, 'Mono', 'Studio', 'Studio') : String(p.bedsMax)) : `${p.bedsMin === 0 ? tr(lang, 'Mono', 'Studio', 'Studio') : p.bedsMin}–${p.bedsMax}`;
  const specs = [
    beds != null && [beds, tr(lang, 'Dormitorios', 'Bedrooms', 'Quartos')],
    p.totalUnits && [p.totalUnits, tr(lang, 'Unidades', 'Units', 'Unidades')],
    p.floors && [p.floors, tr(lang, 'Pisos', 'Floors', 'Andares')],
    p.delivery && [deliveryLabel(p.delivery, locale), tr(lang, 'Entrega', 'Delivery', 'Entrega')],
  ].filter(Boolean);
  const at = Math.max(0, STAGE_ORDER.indexOf(p.stage));
  const paras = String(p.description || '').split(/\n{2,}|\r?\n/).map((s) => s.trim()).filter(Boolean);
  const links = [
    d?.instagram && ['Instagram', d.instagram, 'instagram'],
    d?.facebook && ['Facebook', d.facebook, 'facebook'],
  ].filter(Boolean);

  const Tile = ({ src, i, main }) => (
    <div onClick={src ? () => setBox(i) : undefined}
      className={`relative overflow-hidden border border-ink/15 rounded-[18px] flex items-center justify-center ${main ? '[grid-row:span_2] max-[720px]:[grid-column:span_2] max-[720px]:[grid-row:auto]' : ''} ${src ? 'cursor-zoom-in' : ''}`}
      style={src ? undefined : { background: stripe }}>
      {src
        ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={src} alt={main ? `${p.name}, ${zone}` : ''} className="w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
        : <span className="font-mono text-[11px] text-ink/45 text-center px-2">{tr(lang, 'Foto próximamente', 'Photo coming soon', 'Foto em breve')}</span>}
      {main && <span className="absolute top-2.5 left-2.5 text-[10px] font-semibold bg-ink text-paper px-2.5 py-1 rounded-pill">{kicker}</span>}
      {main && (
        <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <ShareButton url={url} title={p.name} listingId={p.id} variant="pill" className="h-9 px-3.5 bg-paper/90 backdrop-blur" />
          <ProjectSaveButton id={p.id} from="project_page" />
        </div>
      )}
      {main && photos.length > 0 && <span className="absolute bottom-2.5 right-2.5 text-[10px] bg-card border border-ink text-ink px-2.5 py-1 rounded-pill">1 / {photos.length}</span>}
      {main && photos.length > 1 && (
        <button onClick={(e) => { e.stopPropagation(); setBox(0); }} className="absolute bottom-2.5 left-2.5 z-10 inline-flex items-center gap-1.5 text-[11px] font-semibold bg-paper/90 hover:bg-paper text-ink px-3 py-1.5 rounded-pill border border-ink/15 shadow-[3px_3px_0_rgba(17,17,17,0.15)]">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><rect x="0" y="0" width="5" height="5" rx="1" /><rect x="7" y="0" width="5" height="5" rx="1" /><rect x="0" y="7" width="5" height="5" rx="1" /><rect x="7" y="7" width="5" height="5" rx="1" /></svg>
          {tr(lang, `Ver todas las fotos (${photos.length})`, `View all photos (${photos.length})`, `Ver todas as fotos (${photos.length})`)}
        </button>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* ── NAV (same as the property page) ── */}
      <nav className="flex items-center justify-between flex-nowrap md:flex-wrap gap-2 md:gap-3 px-3 min-[400px]:px-4 md:px-9 py-4 border-b border-ink/12">
        <Link href="/" className="text-[17px] min-[400px]:text-[20px] md:text-[22px] font-bold tracking-head whitespace-nowrap shrink-0">casa-libre<em className="font-serif italic font-normal">{COUNTRY.tld}</em></Link>
        <div className="hidden md:flex gap-2">
          {(TABS[lang] || TABS.es).map(([label, href], i) => (
            <Link key={label} href={href} className={`inline-flex items-center h-[40px] px-[18px] rounded-pill text-[14px] font-medium border border-ink ${i === 0 ? 'bg-ink text-paper' : ''}`}>{label}</Link>
          ))}
        </div>
        <div className="flex items-center gap-1 min-[400px]:gap-1.5 md:gap-3.5 shrink-0">
          <div className="flex items-center h-8 min-[400px]:h-9 md:h-[40px] border border-ink/30 rounded-pill p-[2px] min-[400px]:p-[3px] text-[10px] min-[400px]:text-[11px] md:text-[12px] font-semibold">
            {['es', 'en', 'pt'].map((x) => (
              <button key={x} onClick={() => setLang(x)} className={`h-full flex items-center px-2 min-[400px]:px-2.5 md:px-3 rounded-pill ${lang === x ? 'bg-ink text-paper' : 'text-ink/55'}`}>{x.toUpperCase()}</button>
            ))}
          </div>
          <Link href="/publicar" className="inline-flex items-center h-8 min-[400px]:h-9 md:h-[40px] px-2.5 min-[400px]:px-3 md:px-[22px] rounded-pill text-[11.5px] min-[400px]:text-[12.5px] md:text-[14px] font-medium bg-ink text-paper whitespace-nowrap">{tr(lang, 'Publicar gratis', 'List for free', 'Anuncie grátis')}</Link>
          <AuthButton compact />
        </div>
      </nav>

      {/* ── BREADCRUMB ── Home / Listings / Development projects / City / Name */}
      <div className="px-5 md:px-9 pt-4 font-mono text-[12px] text-ink/50 flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <Link href="/" className="hover:underline">{tr(lang, 'Inicio', 'Home', 'Início')}</Link>
        <span className="text-ink/25">/</span>
        <Link href="/propiedades" className="hover:underline">{tr(lang, 'Propiedades', 'Listings', 'Imóveis')}</Link>
        <span className="text-ink/25">/</span>
        <Link href={SEARCH} className="hover:underline">{tr(lang, 'Proyectos en desarrollo', 'Development projects', 'Lançamentos')}</Link>
        {p.city && (<><span className="text-ink/25">/</span><Link href={`${SEARCH}&q=${encodeURIComponent(p.city)}`} className="hover:underline">{p.city}</Link></>)}
        <span className="text-ink/25">/</span>
        <span className="text-ink/70">{p.name}</span>
      </div>

      {/* ── GALLERY ── */}
      <section className="grid gap-3 px-5 md:px-9 pt-4 max-w-[1180px] mx-auto [grid-template-columns:2fr_1fr] [grid-template-rows:180px_180px] max-[720px]:[grid-template-columns:1fr_1fr] max-[720px]:[grid-template-rows:200px_100px]">
        {[0, 1, 2].map((i) => <Tile key={i} src={photos[i] || null} i={i} main={i === 0} />)}
      </section>

      {/* ── LAYOUT ── */}
      <div className="grid gap-9 items-start px-5 md:px-9 pt-7 pb-28 max-w-[1180px] mx-auto [grid-template-columns:minmax(0,1fr)_360px] max-[920px]:grid-cols-1">
        <main className="min-w-0">
          <div className="font-mono text-[11px] tracking-[.1em] uppercase text-ink/50">{kicker}{stage ? ` · ${stage}` : ''}</div>
          <h1 className="text-[clamp(24px,3.4vw,34px)] font-bold tracking-head leading-[1.15] mt-1.5 mb-1">{p.name}</h1>
          <div className="text-[14px] text-ink/55 mb-4">
            {zone}
            {d && <> · {tr(lang, 'por', 'by', 'por')} <Link href={`/desarrolladores/${d.slug}`} className="font-semibold text-ink hover:underline">{d.brand}</Link></>}
          </div>
          <div className="flex items-baseline gap-3.5 flex-wrap mb-1.5">
            <span className="text-[clamp(22px,3vw,28px)] font-bold tracking-head">{fromPrice}</span>
            {avail > 0 && <span className="font-mono text-[13px] text-ink/50">{avail} {tr(lang, avail === 1 ? 'unidad disponible' : 'unidades disponibles', avail === 1 ? 'unit available' : 'units available', avail === 1 ? 'unidade disponível' : 'unidades disponíveis')}</span>}
          </div>
          <div className="flex flex-wrap gap-1.5 mb-1.5">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold bg-card border border-ink/25 rounded-pill px-3 py-[6px] text-ink/80">
              <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#12876a] text-white"><Check className="w-2.5 h-2.5" /></span>
              {tr(lang, 'Proyecto verificado', 'Verified project', 'Projeto verificado')}{verified ? ` · ${verified}` : ''}
            </span>
          </div>

          {specs.length > 0 && (
            <div className="flex flex-wrap border-y border-ink/12 mt-[18px] mb-6">
              {specs.map(([v, k], i) => (
                <div key={i} className="py-3.5 pr-6 mr-6 border-r border-ink/12 last:border-r-0 last:mr-0">
                  <b className="block text-[17px] font-bold">{v}</b>
                  <span className="font-mono text-[10px] tracking-[.08em] uppercase text-ink/50">{k}</span>
                </div>
              ))}
            </div>
          )}

          {/* stage of the building */}
          <h2 className="text-[18px] font-bold tracking-head mt-6 mb-2.5">{tr(lang, 'Etapa del proyecto', 'Project stage', 'Etapa do projeto')}</h2>
          <ol className="grid grid-cols-3 gap-2 max-w-[520px]">
            {STAGE_ORDER.map((s, k) => (
              <li key={s} aria-current={k === at ? 'step' : undefined}>
                <div className={`h-[6px] rounded-full ${k <= at ? 'bg-ink' : 'bg-ink/12'}`} />
                <div className={`mt-1.5 text-[12.5px] leading-tight ${k === at ? 'font-bold text-ink' : 'text-ink/45'}`}>{tr(lang, STAGES[s].es, STAGES[s].en, STAGES[s].pt)}</div>
              </li>
            ))}
          </ol>

          {paras.length > 0 && (
            <>
              <h2 className="text-[18px] font-bold tracking-head mt-7 mb-2.5">{tr(lang, 'Sobre el proyecto', 'About the project', 'Sobre o projeto')}</h2>
              <ListingDescription projectId={p.id} text={p.description} lang={lang} pClass="text-[14.5px] leading-[1.6] text-ink/80 mb-3 max-w-[62ch]" />
            </>
          )}

          {p.amenities?.length > 0 && (
            <>
              <h2 className="text-[18px] font-bold tracking-head mt-6 mb-2.5">{tr(lang, 'Amenities', 'Amenities', 'Comodidades')}</h2>
              <ul className="list-none p-0 m-0 flex flex-wrap gap-2">
                {amenityLabels(p.amenities, lang).map((a) => <li key={a} className="text-[13px] font-medium bg-card border border-ink/30 rounded-pill px-3.5 py-[7px]">{a}</li>)}
              </ul>
            </>
          )}

          {/* CasaLimpia & other advertisers in this project's area, like the property page (owner 2026-12-08) */}
          <SponsoredAd placement="mobile" listing={adListing} lang={lang === 'en' ? 'en' : 'es'} wrapClassName="hidden max-[920px]:block mt-6" />

          {units.length > 0 && (
            <>
              <h2 id="unidades" className="text-[18px] font-bold tracking-head mt-7 mb-2.5 scroll-mt-6">{tr(lang, 'Unidades y precios', 'Units and prices', 'Unidades e preços')}</h2>
              <ul className="list-none p-0 m-0 border border-ink/15 rounded-[16px] bg-card divide-y divide-ink/10 overflow-hidden">
                {groupUnits(units).map((u) => {
                  const a = AVAILABILITY[u.availability];
                  const open = u.availability === 'available';
                  return (
                    <li key={u.id} className="px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                      <div className="min-w-0 flex-1 basis-[170px]">
                        <div className="text-[14.5px] font-semibold flex items-center gap-2">
                          <span>{u.type} · {bedsLabel(lang, u.beds)}</span>
                          {u.count > 1 && <span className="inline-flex items-center rounded-pill bg-ink text-paper px-2 py-0.5 text-[11.5px] font-bold" title={tr(lang, `${u.count} unidades iguales`, `${u.count} identical units`, `${u.count} unidades iguais`)}>×{u.count}</span>}
                        </div>
                        <div className="text-[12.5px] text-ink/55">{u.m2 ? `${u.m2} m² · ` : ''}{u.baths} {tr(lang, u.baths === 1 ? 'baño' : 'baños', u.baths === 1 ? 'bath' : 'baths', u.baths === 1 ? 'banheiro' : 'banheiros')}{u.studios > 0 ? ` · ${u.studios} ${tr(lang, u.studios === 1 ? 'estudio' : 'estudios', u.studios === 1 ? 'studio' : 'studios', u.studios === 1 ? 'estúdio' : 'estúdios')}` : ''}{u.labels.length ? ` · ${u.labels.join(', ')}` : ''}</div>
                      </div>
                      <div className="text-[14.5px] font-bold whitespace-nowrap">{money(u.price, u.currency)}</div>
                      <div className={`text-[12px] font-semibold w-[84px] ${AV_TONE[u.availability] || ''}`}>{a ? tr(lang, a.es, a.en, a.pt) : ''}</div>
                      {open && (
                        <button type="button" onClick={() => contact('whatsapp', 'unit', u)} className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-pill border border-ink bg-card text-[13px] font-medium hover:bg-paper">
                          {tr(lang, 'Consultar', 'Ask', 'Consultar')}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {hasGeo && (
            <>
              <h2 className="text-[18px] font-bold tracking-head mt-7 mb-2.5">{tr(lang, 'Ubicación', 'Location', 'Localização')}</h2>
              {p.address && <p className="text-[13.5px] text-ink/55 mb-2.5">{[p.address, zone].filter(Boolean).join(', ')}</p>}
              <div ref={mapEl} className="relative z-0 w-full h-[320px] rounded-[16px] overflow-hidden border border-ink/15" />
            </>
          )}

          {more.length > 0 && (
            <>
              <h2 className="text-[18px] font-bold tracking-head mt-8 mb-3">
                {others.length ? tr(lang, `Otros proyectos de ${d?.brand || ''}`, `More by ${d?.brand || ''}`, `Outros lançamentos de ${d?.brand || ''}`) : tr(lang, `Más proyectos en ${p.city}`, `More developments in ${p.city}`, `Mais lançamentos em ${p.city}`)}
              </h2>
              <div className="flex flex-col gap-3">
                {more.slice(0, 4).map((x) => <ProjectSearchCard key={x.id} l={{ ...x, href: `/proyecto/${x.id}`, image: x.photos?.[0] || null, neighborhood: x.zone, developer: x.developer?.brand }} lang={lang} onOpen={() => track('project_card_clicked', { project_id: x.id, from: 'project_page' })} />)}
              </div>
            </>
          )}
        </main>

        {/* ── CONTACT CARD (same look as the property page's) ── */}
        <div className="min-[921px]:sticky min-[921px]:top-5">
          <div className="bg-card border-[1.5px] border-ink rounded-[18px] shadow-[5px_4px_0_#111] px-[18px] py-[18px]">
            {d && (
              <div className="flex items-start gap-3 mb-4">
                <DevLogo developer={d} size={48} className="border-[1.5px] border-ink" />
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="text-[11px] font-semibold uppercase tracking-label text-ink/45">{tr(lang, 'Desarrollado por', 'Built by', 'Construído por')}</div>
                  <Link href={`/desarrolladores/${d.slug}`} className="block text-[15px] font-bold leading-tight truncate hover:underline">{d.brand}</Link>
                  <div className="text-[12.5px] text-ink/60 mt-0.5 inline-flex items-center gap-1"><Check className="w-3 h-3 text-[#12876a]" />{tr(lang, 'Desarrollador verificado', 'Verified developer', 'Incorporadora verificada')}</div>
                </div>
              </div>
            )}
            <button type="button" onClick={() => contact('whatsapp', 'card')}
              className="w-full flex items-center justify-center gap-2.5 px-[18px] py-[13px] rounded-pill text-[15px] font-semibold text-white transition-transform active:translate-x-[2px] active:translate-y-[2px]"
              style={{ background: '#25D366', border: '1.5px solid #111', boxShadow: '4px 4px 0 #111' }}>
              {hasWa ? <><WaGlyph /> WhatsApp</> : tr(lang, 'Quiero que me contacten', 'Contact me', 'Quero ser contatado')}
            </button>
            {/* Developer's website (owner 2026-12-06: replaces "I'd rather be contacted"; only when there is one).
                Through /api/proyectos/<id>/go: the visit is logged and the link carries our UTM tags. */}
            {d?.website && (
              <a href={goHref(p, 'website')} target="_blank" rel="noopener nofollow" onClick={() => track('project_link_click', { project_id: p.id, link: 'website' })}
                className="mt-3.5 w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-pill border border-ink bg-card text-[13.5px] font-medium hover:bg-paper transition-colors">
                {tr(lang, 'Visitar sitio web', 'Visit website', 'Visitar site')}
                <span aria-hidden="true">↗</span>
              </a>
            )}
            {p.brochure && (
              <a href={`/api/proyectos/${p.id}/brochure`} target="_blank" rel="noopener noreferrer" className="mt-2.5 w-full flex items-center justify-center px-3 py-2.5 rounded-pill border border-ink bg-card text-[13.5px] font-medium hover:bg-paper">
                {tr(lang, 'Descargar folleto', 'Download brochure', 'Baixar folheto')}
              </a>
            )}
            {links.length > 0 && (
              <div className="mt-4 pt-3.5 border-t border-ink/12 flex flex-wrap justify-center gap-x-5 gap-y-2">
                {links.map(([label, , kind]) => (
                  <a key={kind} href={goHref(p, kind)} target="_blank" rel="noopener nofollow" onClick={() => track('project_link_click', { project_id: p.id, link: kind })}
                    className="text-[12.5px] font-semibold underline underline-offset-2 decoration-ink/30 hover:decoration-ink">{label}</a>
                ))}
              </div>
            )}
          </div>
          <SponsoredAd placement="sidebar" listing={adListing} lang={lang === 'en' ? 'en' : 'es'} className="mt-4 max-[920px]:hidden" />
          <div className="mt-4 text-center">
            <Link href={SEARCH} className="font-mono text-[11.5px] text-ink/55 hover:text-ink/80 underline underline-offset-2 decoration-ink/25">{tr(lang, 'Ver todos los proyectos en el mapa →', 'See all developments on the map →', 'Ver todos os lançamentos no mapa →')}</Link>
          </div>
        </div>
      </div>

      {/* ── PHONE BOTTOM BAR (same as the property page) ── */}
      <div ref={mbarRef} className="hidden max-[920px]:flex fixed left-0 right-0 bottom-0 z-[400] bg-card border-t-[1.5px] border-ink px-3.5 py-2.5 items-center gap-3" style={{ paddingBottom: 'calc(10px + env(safe-area-inset-bottom))' }}>
        <div className="min-w-0">
          <span className="block font-bold text-[15px] leading-tight truncate">{fromPrice}</span>
          <small className="block font-mono text-[10px] text-ink/50 truncate">{p.name} · {p.city}</small>
        </div>
        <button type="button" onClick={() => contact('whatsapp', 'sticky')} className="flex-1 flex items-center justify-center gap-2 px-3.5 py-3 rounded-pill text-[14px] font-semibold text-white" style={{ background: '#25D366', border: '1.5px solid #111' }}>
          {hasWa ? <><WaGlyph /> WhatsApp</> : tr(lang, 'Quiero que me contacten', 'Contact me', 'Quero ser contatado')}
        </button>
      </div>

      {/* ── LIGHTBOX (same as the property page) ── */}
      {box >= 0 && photos[box] && (
        <div className="fixed inset-0 z-[600] bg-[rgba(10,10,10,0.97)] flex flex-col" onClick={() => setBox(-1)}>
          <div className="flex items-center justify-between px-5 py-4" onClick={(e) => e.stopPropagation()}>
            <span className="font-mono text-[12px] text-paper/80">{box + 1} / {photos.length}</span>
            <button aria-label={tr(lang, 'Cerrar', 'Close', 'Fechar')} onClick={() => setBox(-1)} className="w-10 h-10 rounded-pill bg-paper text-ink text-[20px] font-bold flex items-center justify-center">×</button>
          </div>
          <div className="relative flex-1 min-h-0 flex items-center justify-center px-4" onClick={(e) => e.stopPropagation()}>
            {photos.length > 1 && <button aria-label={tr(lang, 'Anterior', 'Previous', 'Anterior')} onClick={() => setBox((box - 1 + photos.length) % photos.length)} className="absolute left-3 md:left-6 w-11 h-11 rounded-pill bg-paper/90 hover:bg-paper text-ink text-[22px] flex items-center justify-center">‹</button>}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photos[box]} alt="" className="max-w-full max-h-full object-contain rounded-[12px]" />
            {photos.length > 1 && <button aria-label={tr(lang, 'Siguiente', 'Next', 'Próxima')} onClick={() => setBox((box + 1) % photos.length)} className="absolute right-3 md:right-6 w-11 h-11 rounded-pill bg-paper/90 hover:bg-paper text-ink text-[22px] flex items-center justify-center">›</button>}
          </div>
          {photos.length > 1 && (
            <div className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
              <div ref={boxStripRef} className="flex gap-2 overflow-x-auto pb-1 md:justify-center [scrollbar-width:thin]">
                {photos.map((im, k) => (
                  <button key={k} onClick={() => setBox(k)} className={`shrink-0 w-[68px] h-[50px] rounded-[8px] overflow-hidden border-2 transition ${k === box ? 'border-paper' : 'border-transparent opacity-55 hover:opacity-100'}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={im} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <LeadModal project={p} ask={ask} onClose={closeAsk} />
    </div>
  );
}
