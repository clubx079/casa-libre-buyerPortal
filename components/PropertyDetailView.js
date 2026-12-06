'use client';
// Property detail page — a faithful build of Casa Libre "Detalle" mockup:
// nav · breadcrumb · grid gallery (+ lightbox) · kicker/title/price-line ·
// bordered specs rail · description · features · publish-meta · WhatsApp contact
// card · mobile sticky bar. Bilingual labels (ES default) via useLang; property
// content comes from the DB.
import { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr, localeFor } from '@/lib/i18n';
import ZoningBadge from '@/components/ZoningBadge';
import { UnitProjectBanner, NearbyProjects } from '@/components/devpack/ListingProjectBox';
import { typeLabel } from '@/lib/propertyType';
import { track } from '@/lib/analytics';
import { fmtUsd, fmtPyg, normalizePy, clRef, isUnverified, contactSellerFor, contactShort, unverifiedNote } from '@/lib/ui';
import PropertyContactCard from '@/components/PropertyContactCard';
import SponsoredAd from '@/components/SponsoredAd';
import NoResponseReport from '@/components/NoResponseReport';
import { useSellFlow } from '@/components/SellFlow';
import SaveButton from '@/components/SaveButton';
import ListingDescription from '@/components/ListingDescription';
import ShareButton from '@/components/ShareButton';
import { genToken, shortUrl, trackContact, markOpened } from '@/lib/contactTrack';
import { rememberShareVisit } from '@/lib/shareVisit';
import { COUNTRY } from '@/lib/country';
import { inCountry } from '@/utils/gmap';
import AuthButton from '@/components/AuthButton';

const T = {
  es: {
    tabs: [['Comprar', '/propiedades?op=venta'], ['Alquilar', '/propiedades?op=alquiler'], ['Vender', '/publicar']],
    cta: 'Publicar gratis', crumbHome: 'Inicio', crumbList: 'Propiedades',
    forSale: 'Venta', forRent: 'Alquiler', perMonth: '/mes', bedShort: 'dorm',
    specBeds: 'Dormitorios', specBaths: 'Baños', specBuilt: 'm² construidos', specLot: 'm² terreno', specPark: 'Cocheras',
    descH: 'Descripción', featH: 'Características', locH: 'Ubicación', published: 'Publicado', ref: 'Ref', photoSoon: 'Foto próximamente',
    bizLink: '¿Empresa o inmobiliaria? Publicá tu cartera →', sellCta: '¿Querés vender? Publicá tu propiedad →',
    viewAll: (k) => `Ver todas las fotos (${k})`,
    listedAgo: (n) => (n === 0 ? 'Recién publicado en Casa Libre' : `${n} ${n === 1 ? 'día' : 'días'} en Casa Libre`),
  },
  en: {
    tabs: [['Buy', '/propiedades?op=venta'], ['Rent', '/propiedades?op=alquiler'], ['Sell', '/publicar']],
    cta: 'List for free', crumbHome: 'Home', crumbList: 'Listings',
    forSale: 'For sale', forRent: 'For rent', perMonth: '/mo', bedShort: 'bd',
    specBeds: 'Bedrooms', specBaths: 'Bathrooms', specBuilt: 'm² built', specLot: 'm² lot', specPark: 'Parking',
    descH: 'Description', featH: 'Features', locH: 'Location', published: 'Listed', ref: 'Ref', photoSoon: 'Photo coming soon',
    bizLink: 'Agency or business? List your portfolio →', sellCta: 'Want to sell? List your property →',
    viewAll: (k) => `View all photos (${k})`,
    listedAgo: (n) => (n === 0 ? 'Just listed on Casa Libre' : `${n} ${n === 1 ? 'day' : 'days'} on Casa Libre`),
  },
  pt: {
    tabs: [['Comprar', '/propiedades?op=venta'], ['Alugar', '/propiedades?op=alquiler'], ['Vender', '/publicar']],
    cta: 'Anuncie grátis',
    crumbHome: 'Início',
    crumbList: 'Imóveis',
    forSale: 'À venda',
    forRent: 'Para alugar',
    perMonth: '/mês',
    bedShort: 'qto',
    specBeds: 'Quartos',
    specBaths: 'Banheiros',
    specBuilt: 'm² construídos',
    specLot: 'm² terreno',
    specPark: 'Vagas de garagem',
    descH: 'Descrição',
    featH: 'Características',
    locH: 'Localização',
    published: 'Publicado',
    ref: 'Ref',
    photoSoon: 'Foto em breve',
    bizLink: 'Imobiliária ou empresa? Anuncie seu portfólio →',
    sellCta: 'Quer vender? Anuncie seu imóvel →',
    viewAll: (k) => `Ver todas as fotos (${k})`,
    listedAgo: (n) => (n === 0 ? 'Acabou de ser anunciado no Casa Libre' : `${n} ${n === 1 ? 'dia' : 'dias'} no Casa Libre`),
  },
};

const stripe = 'repeating-linear-gradient(45deg,#eae6dd,#eae6dd 10px,#f4f1ea 10px,#f4f1ea 20px)';

const WaGlyph = ({ size = 19 }) => (
  <svg viewBox="0 0 32 32" fill="currentColor" width={size} height={size} aria-hidden="true" style={{ flex: 'none' }}>
    <path d="M16.04 3C9.02 3 3.32 8.7 3.32 15.72c0 2.24.59 4.43 1.71 6.36L3.2 28.8l6.89-1.8a12.66 12.66 0 0 0 5.95 1.51h.01c7.01 0 12.72-5.7 12.72-12.72 0-3.4-1.32-6.6-3.72-9A12.65 12.65 0 0 0 16.04 3Zm0 23.36h-.01c-1.9 0-3.76-.51-5.38-1.47l-.39-.23-4.09 1.07 1.09-3.98-.25-.41a10.55 10.55 0 0 1-1.62-5.62c0-5.83 4.75-10.57 10.58-10.57 2.83 0 5.48 1.1 7.48 3.1a10.5 10.5 0 0 1 3.1 7.48c0 5.83-4.75 10.57-10.57 10.57Zm5.8-7.92c-.32-.16-1.88-.93-2.17-1.03-.29-.11-.5-.16-.72.16-.21.32-.82 1.03-1 1.24-.19.21-.37.24-.69.08-.32-.16-1.34-.5-2.56-1.58-.95-.85-1.58-1.9-1.77-2.21-.19-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.72-1.73-.98-2.37-.26-.62-.52-.54-.72-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.12 1.09-1.12 2.66s1.15 3.09 1.31 3.3c.16.21 2.25 3.44 5.46 4.83.76.33 1.36.53 1.82.67.77.24 1.46.21 2.01.13.61-.09 1.88-.77 2.15-1.51.26-.74.26-1.38.19-1.51-.08-.13-.29-.21-.61-.37Z" />
  </svg>
);

const fmtDate = (v, lang) => {
  if (!v) return null;
  try {
    return new Date(v).toLocaleDateString(localeFor(lang, COUNTRY.locale), { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  } catch { return null; }
};

export default function PropertyDetailView({ l, url, devpack = null, ads }) {
  const [lang, setLang] = useLang();
  const { openSell } = useSellFlow();
  const [box, setBox] = useState(-1); // lightbox image index; -1 closed
  const t = T[lang] || T.es;
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const boxStripRef = useRef(null);

  // ── derived ──
  // Shared CL ref (tracking + display) — numeric ids render "CL-0002"-style.
  const listingRef = clRef(l.id ?? l.slug);
  // what the ad targeting looks at (admin → Ads → Settings: all listings or chosen neighbourhoods)
  const adListing = useMemo(() => ({ id: String(l.id ?? ''), city: l.city || '', barrio: l.neighborhood || '' }), [l.id, l.city, l.neighborhood]);
  const zone = [l.neighborhood, l.city].filter(Boolean).join(', ') || l.address || '';
  const tp = typeLabel(l.type, lang) || tr(lang, 'Propiedad', 'Property', 'Imóvel');
  const title = `${tp}${l.beds ? ` ${l.beds} ${t.bedShort}` : ''}${l.neighborhood ? ` · ${l.neighborhood}` : l.city ? ` · ${l.city}` : ''}`;
  const modeLabel = l.mode === 'alquiler' ? t.forRent : t.forSale;
  const sfx = l.mode === 'alquiler' ? t.perMonth : '';
  // Nav toggle: only the operation matching THIS listing is selected (not both).
  const navActive = l.mode === 'alquiler' ? 1 : 0;
  // Country bbox — hide the location map for mis-geocoded listings (bad coords abroad).
  const hasGeo = inCountry(l.lat, l.lng);

  // Location map — a single pin at the property's coordinates (Google Maps).
  useEffect(() => {
    if (!hasGeo) return;
    let cancelled = false;
    (async () => {
      const { loadGoogleMapsAPI, mapOptions, pinIcon } = await import('@/utils/gmap');
      await loadGoogleMapsAPI();
      if (cancelled || !mapEl.current || mapRef.current || !window.google?.maps) return;
      const google = window.google;
      const map = new google.maps.Map(mapEl.current, mapOptions(google, { center: { lat: l.lat, lng: l.lng }, zoom: 15, gestureHandling: 'cooperative' }));
      new google.maps.Marker({ position: { lat: l.lat, lng: l.lng }, map, icon: pinIcon(google, '•', false) });
      mapRef.current = map;
    })();
    return () => { cancelled = true; mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [l.lat, l.lng]);

  // Standardized: USD is always the main price; local ₲ is the "≈ …" sub.
  // Fields we couldn't verify (lib/unverified.js) read "Contact seller for …", and one
  // fine-print note under the price names them all.
  const noPrice = isUnverified(l, 'price');
  const bigPrice = noPrice ? contactSellerFor('price', lang) : (fmtUsd(l.usd, lang) || '—');
  const priceSfx = noPrice ? '' : sfx;
  const altVal = noPrice ? null : fmtPyg(l.pyg, lang);
  const altPrice = altVal ? `≈ ${altVal}${sfx}` : '';
  const unverifiedText = unverifiedNote(l.unverified, lang);
  const ask = contactShort(lang);

  const specs = [
    l.beds != null ? [l.beds, t.specBeds] : isUnverified(l, 'bedrooms') && [ask, t.specBeds, contactSellerFor('bedrooms', lang)],
    l.baths != null ? [l.baths, t.specBaths] : isUnverified(l, 'bathrooms') && [ask, t.specBaths, contactSellerFor('bathrooms', lang)],
    l.covered != null ? [`${l.covered}`, t.specBuilt] : isUnverified(l, 'area') && [ask, t.specBuilt, contactSellerFor('area', lang)],
    l.lot != null && [`${l.lot}`, t.specLot],
    l.parking != null ? [l.parking, t.specPark] : isUnverified(l, 'parking') && [ask, t.specPark, contactSellerFor('parking', lang)],
  ].filter(Boolean);

  const paras = (l.description || '').split(/\n{2,}|\r?\n/).map((s) => s.trim()).filter(Boolean);
  // "Listed on Casa Libre" = when WE first scraped it into our ecosystem
  // (first_scraped_at). created_at is unreliable for some sources (e.g. Habitamia
  // carries the source's original 2015-01-01 date → absurd day counts).
  const listedAt = l.first_scraped_at || l.created_at;
  const pubDate = fmtDate(listedAt, lang);
  // Days since we scraped it — mirrors DeelMap's "N days on DeelMap". Computed live
  // from Date.now() on each (force-dynamic) render, so it advances on its own daily.
  const daysListed = listedAt
    ? Math.max(0, Math.floor((Date.now() - new Date(listedAt).getTime()) / 86400000))
    : null;
  const listedLabel = daysListed === null ? null : t.listedAgo(daysListed);

  const imgs = (l.images || []).filter(Boolean);
  const tiles = imgs.slice(0, 4);

  const [shareCh, setShareCh] = useState(null);
  useEffect(() => { setShareCh(rememberShareVisit(l.id)); }, [l.id]);
  const trackProps = {
    property_id: l.id, slug: l.id, address: l.address || null, city: l.city || null,
    neighborhood: l.neighborhood || null, state: l.province || null, price: l.usd ?? null,
    currency: 'USD', mode: l.mode, type: l.type || null, lat: l.lat ?? null, lng: l.lng ?? null,
    // reached through the owner's share link (lib/shareVisit.js) → counted as the link's contact
    ...(shareCh ? { share_channel: shareCh } : {}),
  };

  // wa digits — shared normalization (lib/ui.js) so the card and the mobile
  // bar always agree on the same phone format.
  const waDigits = normalizePy(l.contact_phone);
  // Always Spanish — the message reaches a local seller. Same locked format
  // as the contact card (no buyer name here — the mobile bar has no name field).
  // Trackable mobile-bar WhatsApp (own token; only one WA button shows per
  // viewport, so it never collides with the contact card's).
  const [mbarToken] = useState(genToken);
  // The WhatsApp bar (phones only) tells the site-wide app bar how high it is, so both show:
  // WhatsApp at the very bottom, "get the app" right above it.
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
  const mbarMsg = `Hola! Que tal? Está disponible la propiedad?\n\n${shortUrl(url, mbarToken, l.short_code)}`;
  const mbarWa = waDigits ? `https://wa.me/${waDigits}?text=${encodeURIComponent(mbarMsg)}` : null;
  const recordMbarContact = () =>
    trackContact({ token: mbarToken, channel: 'whatsapp', property_id: l.id, listing_ref: listingRef, seller_name: l.contact_name || null, seller_phone: waDigits || null });

  // If the seller opened the shared link (…?t=<token>), flag that contact opened.
  useEffect(() => {
    try {
      const tok = new URLSearchParams(window.location.search).get('t');
      if (tok) markOpened(tok);
    } catch { /* noop */ }
  }, []);

  // Lightbox: keyboard nav (Esc/←/→), scroll lock, and keep the active
  // thumbnail centered in the bottom scroller.
  useEffect(() => {
    if (box < 0) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setBox(-1);
      else if (e.key === 'ArrowRight') setBox((b) => (b + 1) % imgs.length);
      else if (e.key === 'ArrowLeft') setBox((b) => (b - 1 + imgs.length) % imgs.length);
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    const el = boxStripRef.current?.children?.[box];
    if (el) el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box, imgs.length]);

  const Tile = ({ src, i, main }) => (
    <div
      onClick={src ? () => setBox(i) : undefined}
      className={`relative overflow-hidden border border-ink/15 rounded-[18px] flex items-center justify-center ${main ? '[grid-row:span_2] max-[720px]:[grid-column:span_2] max-[720px]:[grid-row:auto]' : ''} ${src ? 'cursor-zoom-in' : ''}`}
      style={src ? undefined : { background: stripe }}
    >
      {src
        ? <img src={src} alt="" className="w-full h-full object-cover" />
        : <span className="font-mono text-[11px] text-ink/45 text-center px-2">{t.photoSoon}</span>}
      {main && (
        <span className="absolute top-2.5 left-2.5 text-[10px] font-semibold bg-ink text-paper px-2.5 py-1 rounded-pill">{modeLabel}</span>
      )}
      {main && (
        <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
          <ShareButton url={url} title={title} listingId={l.id} variant="pill" className="h-9 px-3.5 bg-paper/90 backdrop-blur" />
          <SaveButton id={l.id} mode={l.mode} />
        </div>
      )}
      {main && imgs.length > 0 && (
        <span className="absolute bottom-2.5 right-2.5 text-[10px] bg-card border border-ink text-ink px-2.5 py-1 rounded-pill">1 / {imgs.length}</span>
      )}
      {main && imgs.length > 1 && (
        <button
          onClick={(e) => { e.stopPropagation(); setBox(0); }}
          className="absolute bottom-2.5 left-2.5 z-10 inline-flex items-center gap-1.5 text-[11px] font-semibold bg-paper/90 hover:bg-paper text-ink px-3 py-1.5 rounded-pill border border-ink/15 shadow-[3px_3px_0_rgba(17,17,17,0.15)]"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><rect x="0" y="0" width="5" height="5" rx="1" /><rect x="7" y="0" width="5" height="5" rx="1" /><rect x="0" y="7" width="5" height="5" rx="1" /><rect x="7" y="7" width="5" height="5" rx="1" /></svg>
          {t.viewAll(imgs.length)}
        </button>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* ── NAV ── */}
      <nav className="flex items-center justify-between flex-nowrap md:flex-wrap gap-2 md:gap-3 px-3 min-[400px]:px-4 md:px-9 py-4 border-b border-ink/12">
        <div className="flex flex-col gap-0.5 leading-none shrink-0">
          <Link href="/" className="text-[17px] min-[400px]:text-[20px] md:text-[22px] font-bold tracking-head whitespace-nowrap">casa-libre<em className="font-serif italic font-normal">{COUNTRY.tld}</em></Link>
        </div>
        <div className="hidden md:flex gap-2">
          {t.tabs.map(([label, href], i) => (
            <Link key={label} href={href} className={`inline-flex items-center h-[40px] px-[18px] rounded-pill text-[14px] font-medium border border-ink ${i === navActive ? 'bg-ink text-paper' : ''}`}>{label}</Link>
          ))}
        </div>
        <div className="flex items-center gap-1 min-[400px]:gap-1.5 md:gap-3.5 shrink-0">
          <div className="flex items-center h-8 min-[400px]:h-9 md:h-[40px] border border-ink/30 rounded-pill p-[2px] min-[400px]:p-[3px] text-[10px] min-[400px]:text-[11px] md:text-[12px] font-semibold">
            {['es', 'en', 'pt'].map((x) => (
              <button key={x} onClick={() => setLang(x)} className={`h-full flex items-center px-2 min-[400px]:px-2.5 md:px-3 rounded-pill ${lang === x ? 'bg-ink text-paper' : 'text-ink/55'}`}>{x.toUpperCase()}</button>
            ))}
          </div>
          <Link href="/publicar" className="inline-flex items-center h-8 min-[400px]:h-9 md:h-[40px] px-2.5 min-[400px]:px-3 md:px-[22px] rounded-pill text-[11.5px] min-[400px]:text-[12.5px] md:text-[14px] font-medium bg-ink text-paper whitespace-nowrap">{t.cta}</Link>
          <AuthButton compact />
        </div>
      </nav>

      {/* ── BREADCRUMB ── Home / Listings / City / Neighborhood / Sale|Rent / Type
          / Title. Each filter crumb opens the marketplace pre-filtered in a new tab. */}
      <div className="px-5 md:px-9 pt-4 font-mono text-[12px] text-ink/50 flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <Link href="/" className="hover:underline">{t.crumbHome}</Link>
        <span className="text-ink/25">/</span>
        <Link href="/propiedades" className="hover:underline">{t.crumbList}</Link>
        {l.city && (
          <>
            <span className="text-ink/25">/</span>
            <a href={`/propiedades?q=${encodeURIComponent(l.city)}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{l.city}</a>
          </>
        )}
        {l.neighborhood && (
          <>
            <span className="text-ink/25">/</span>
            <a href={`/propiedades?q=${encodeURIComponent(l.neighborhood)}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{l.neighborhood}</a>
          </>
        )}
        <span className="text-ink/25">/</span>
        <a href={`/propiedades?op=${l.mode === 'alquiler' ? 'alquiler' : 'venta'}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{modeLabel}</a>
        <span className="text-ink/25">/</span>
        <a href={`/propiedades?q=${encodeURIComponent(tp)}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{tp}</a>
        <span className="text-ink/25">/</span>
        <span className="text-ink/70">{title}</span>
      </div>

      {/* ── GALLERY ── */}
      <section className="grid gap-3 px-5 md:px-9 pt-4 max-w-[1180px] mx-auto [grid-template-columns:2fr_1fr] [grid-template-rows:180px_180px] max-[720px]:[grid-template-columns:1fr_1fr] max-[720px]:[grid-template-rows:200px_100px]">
        {[0, 1, 2].map((i) => (
          <Tile key={i} src={tiles[i] || null} i={i} main={i === 0} />
        ))}
      </section>


      {/* ── LAYOUT ── */}
      <div className="grid gap-9 items-start px-5 md:px-9 pt-7 pb-28 max-w-[1180px] mx-auto [grid-template-columns:minmax(0,1fr)_360px] max-[920px]:grid-cols-1">
        {/* MAIN */}
        <main>
          <UnitProjectBanner newProject={devpack?.newProject} lang={lang} />
          <div className="font-mono text-[11px] tracking-[.1em] uppercase text-ink/50">{modeLabel} · {t.ref} {listingRef}</div>
          <h1 className="text-[clamp(24px,3.4vw,34px)] font-bold tracking-head leading-[1.15] mt-1.5 mb-1">{title}</h1>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="text-[14px] text-ink/55">{zone}</div>
          </div>
          <div className="flex items-baseline gap-3.5 flex-wrap mb-1.5">
            <span className="text-[clamp(22px,3vw,28px)] font-bold tracking-head">{bigPrice}{priceSfx}</span>
            {altPrice && <span className="font-mono text-[13px] text-ink/50">{altPrice}</span>}
          </div>
          {unverifiedText && <p className="text-[12px] leading-snug text-ink/55 mb-2 max-w-[60ch]" data-testid="unverified-note">{unverifiedText}</p>}

          {listedLabel && (
            <div className="mb-1.5">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold bg-card border border-ink/25 rounded-pill px-3 py-[6px] text-ink/80">
                <span className="w-[7px] h-[7px] rounded-full" style={{ background: daysListed <= 7 ? '#12876a' : '#9aa2ad' }} />
                {listedLabel}
              </span>
            </div>
          )}

          {specs.length > 0 && (
            <div className="flex flex-wrap border-y border-ink/12 mt-[18px] mb-6">
              {specs.map(([v, k, contactLine], i) => (
                <div key={i} className="py-3.5 pr-6 mr-6 border-r border-ink/12 last:border-r-0 last:mr-0">
                  {contactLine ? (
                    <b className="block text-[13px] font-semibold leading-snug max-w-[18ch]" data-testid="unverified-spec">{contactLine}</b>
                  ) : (
                    <>
                      <b className="block text-[17px] font-bold">{v}</b>
                      <span className="font-mono text-[10px] tracking-[.08em] uppercase text-ink/50">{k}</span>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}

          {l.zoning && <div className="mb-6 max-w-[62ch]"><ZoningBadge zoning={l.zoning} lang={lang} /></div>}

          <NearbyProjects nearby={devpack?.nearby} lang={lang} />

          {/* ── AD (admin → Ads) — phones / narrow screens: under the property details (price, specs,
              zoning), before the description — same place as the app. Desktop shows it under the contact card. ── */}
          <SponsoredAd placement="mobile" initial={ads ? ads.mobile ?? null : undefined} listing={adListing} listingRef={listingRef} lang={lang} wrapClassName="hidden max-[920px]:block mb-6" />

          {paras.length > 0 && (
            <>
              <h2 className="text-[18px] font-bold tracking-head mt-6 mb-2.5">{t.descH}</h2>
              <ListingDescription id={l.id} text={paras.join('\n')} lang={lang} pClass="text-[14.5px] leading-[1.6] text-ink/80 mb-3 max-w-[62ch]" />
            </>
          )}

          {l.features && l.features.length > 0 && (
            <>
              <h2 className="text-[18px] font-bold tracking-head mt-6 mb-2.5">{t.featH}</h2>
              <ul className="list-none p-0 m-0 flex flex-wrap gap-2">
                {l.features.map((f, i) => {
                  const label = typeof f === 'string' ? f : (f && (f.FeatureName || f.name || f.label)) || '';
                  return label ? (
                    <li key={i} className="text-[13px] font-medium bg-card border border-ink/30 rounded-pill px-3.5 py-[7px]">{label}</li>
                  ) : null;
                })}
              </ul>
            </>
          )}

          {hasGeo && (
            <>
              <h2 className="text-[18px] font-bold tracking-head mt-6 mb-2.5">{t.locH}</h2>
              {/* relative z-0 = own stacking context so Leaflet's z-1000 zoom
                  control can't poke through the fixed mobile WhatsApp bar. */}
              <div ref={mapEl} className="relative z-0 w-full h-[320px] rounded-[16px] overflow-hidden border border-ink/15" />
            </>
          )}

          <div className="mt-7 pt-3.5 border-t border-ink/12 font-mono text-[11px] text-ink/45 flex gap-[18px] flex-wrap">
            {pubDate && <span>{t.published} {pubDate}</span>}
            <span>{t.ref} {listingRef}</span>
          </div>
        </main>

        {/* CONTACT CARD — the whole column sticks on desktop (card, ad and links move together,
            so the card can never slide over the ad under it) */}
        <div className="min-[921px]:sticky min-[921px]:top-5">
          <PropertyContactCard sellerName={l.user_published ? l.contact_name : null} sellerPhoto={l.user_published ? l.seller_photo || null : null} sellerProfile={l.user_published ? l.seller_profile || null : null} listing={l} waDigits={waDigits || null} url={url} listingRef={listingRef} trackProps={trackProps} shortCode={l.short_code} />
          {/* Report + sell + partner funnels — one evenly-spaced column, no divider. */}
          <div className="mt-4 text-center flex flex-col items-center gap-3">
            <NoResponseReport propertyId={l.id} listingRef={listingRef} sellerName={l.contact_name} sellerPhone={l.contact_phone} />
            <button type="button" onClick={openSell} className="font-mono text-[11.5px] text-ink/55 hover:text-ink/80 underline underline-offset-2 decoration-ink/25">{t.sellCta}</button>
            <Link href="/empresas" className="font-mono text-[11.5px] text-ink/55 hover:text-ink/80 underline underline-offset-2 decoration-ink/25">{t.bizLink}</Link>
          </div>
          {/* Ad (admin → Ads) — desktop only, under the report / sell / company links */}
          <SponsoredAd placement="sidebar" initial={ads ? ads.sidebar ?? null : undefined} listing={adListing} listingRef={listingRef} lang={lang} className="mt-5 max-[920px]:hidden" />
        </div>
      </div>

      {/* ── MOBILE STICKY BAR ── (its height → --cl-bottom-bar, so the app bar sits above it) */}
      <div ref={mbarRef} className="hidden max-[920px]:flex fixed left-0 right-0 bottom-0 z-[400] bg-card border-t-[1.5px] border-ink px-3.5 py-2.5 items-center gap-3" style={{ paddingBottom: 'calc(10px + env(safe-area-inset-bottom))' }}>
        <div className="min-w-0">
          <span className="block font-bold text-[15px] leading-tight">{bigPrice}{priceSfx}</span>
          <small className="block font-mono text-[10px] text-ink/50 truncate">{zone} · {t.ref} {listingRef}</small>
        </div>
        {mbarWa && (
          <a href={mbarWa} target="_blank" rel="noopener noreferrer" onClick={() => { track('contact_whatsapp_click', { ref: listingRef, ...(trackProps || {}), contact_token: mbarToken }); recordMbarContact(); }} className="flex-1 flex items-center justify-center gap-2 px-3.5 py-3 rounded-pill text-[14px] font-semibold text-white" style={{ background: '#25D366', border: '1.5px solid #111' }}>
            <WaGlyph /> WhatsApp
          </a>
        )}
      </div>

      {/* ── LIGHTBOX ── full image + bottom thumbnail scroller (tap any to jump) */}
      {box >= 0 && imgs[box] && (
        <div className="fixed inset-0 z-[600] bg-[rgba(10,10,10,0.97)] flex flex-col" onClick={() => setBox(-1)}>
          <div className="flex items-center justify-between px-5 py-4" onClick={(e) => e.stopPropagation()}>
            <span className="font-mono text-[12px] text-paper/80">{box + 1} / {imgs.length}</span>
            <button aria-label="Cerrar" onClick={() => setBox(-1)} className="w-10 h-10 rounded-pill bg-paper text-ink text-[20px] font-bold flex items-center justify-center">×</button>
          </div>
          <div className="relative flex-1 min-h-0 flex items-center justify-center px-4" onClick={(e) => e.stopPropagation()}>
            {imgs.length > 1 && (
              <button aria-label="Anterior" onClick={() => setBox((box - 1 + imgs.length) % imgs.length)} className="absolute left-3 md:left-6 w-11 h-11 rounded-pill bg-paper/90 hover:bg-paper text-ink text-[22px] flex items-center justify-center">‹</button>
            )}
            <img src={imgs[box]} alt="" className="max-w-full max-h-full object-contain rounded-[12px]" />
            {imgs.length > 1 && (
              <button aria-label="Siguiente" onClick={() => setBox((box + 1) % imgs.length)} className="absolute right-3 md:right-6 w-11 h-11 rounded-pill bg-paper/90 hover:bg-paper text-ink text-[22px] flex items-center justify-center">›</button>
            )}
          </div>
          {imgs.length > 1 && (
            <div className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
              <div ref={boxStripRef} className="flex gap-2 overflow-x-auto pb-1 md:justify-center [scrollbar-width:thin]">
                {imgs.map((im, k) => (
                  <button key={k} onClick={() => setBox(k)} className={`shrink-0 w-[68px] h-[50px] rounded-[8px] overflow-hidden border-2 transition ${k === box ? 'border-paper' : 'border-transparent opacity-55 hover:opacity-100'}`}>
                    <img src={im} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
