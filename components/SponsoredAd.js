'use client';
// Property-page ad (admin → Ads → Settings decides which ad, where, when). One request per listing
// page (/api/ads, shared by both placements) picks the ad for each placement:
//   placement="sidebar"  desktop, right column under the contact card and its links
//   placement="mobile"   phones / narrow screens, under the property details (price, specs, zoning)
// Looks like the partner card on /casa-limpia: logo box, name, small mono line, text, and two
// buttons — "Chatear por WhatsApp" (wa.me with the advertiser's ready message) and "Visitar sitio"
// (their website, with our UTM tags). Users go straight to the advertiser, never to a page of ours.
// The property page picks the ads on the server and passes them in (`initial`), so the card is in
// the page HTML; without `initial` the card fetches /api/ads itself.
// "Visitar sitio" is a plain followed (dofollow) link straight to the advertiser's site + UTM tags
// (CasaLimpia asked for a dofollow link, 2026-12-03) — its click is counted with a beacon to
// /api/ads/event (target 'site'). WhatsApp still goes through the /api/ads/go counting redirect.
// All counts land in ad_events (admin → Ads → Performance), plus PostHog ad_viewed / ad_clicked.
// A view is counted once per page when half the card is on screen (the hidden copy never is).
import { useEffect, useRef, useState } from 'react';
import { track } from '@/lib/analytics';

const UI = {
  es: { sponsored: 'Publicidad', wa: 'WhatsApp' },
  en: { sponsored: 'Sponsored', wa: 'WhatsApp' },
};

const cache = new Map();   // listing key → Promise<{ sidebar, mobile }>
function adsFor(listing) {
  const key = `${listing.id}|${listing.city}|${listing.barrio}`;
  if (!cache.has(key)) {
    const qs = new URLSearchParams({ ref: listing.id || '', city: listing.city || '', barrio: listing.barrio || '' });
    cache.set(key, fetch(`/api/ads?${qs}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).then((j) => j.ads || {}).catch(() => ({})));
  }
  return cache.get(key);
}

function send(ad, kind, listing, target) {
  const body = JSON.stringify({ adId: ad.id, kind, ...(target ? { target } : {}), placement: ad.placement, ref: listing.id || null, city: listing.city || null, barrio: listing.barrio || null });
  try {
    if (navigator.sendBeacon && navigator.sendBeacon('/api/ads/event', new Blob([body], { type: 'text/plain' }))) return;
  } catch { /* fall through */ }
  fetch('/api/ads/event', { method: 'POST', body, keepalive: true }).catch(() => {});
}

// Same WhatsApp glyph as the contact card's button (components/PropertyContactCard.js).
const WaGlyph = ({ size = 21 }) => (
  <svg viewBox="0 0 32 32" fill="currentColor" width={size} height={size} aria-hidden="true" style={{ flex: 'none' }}>
    <path d="M16.04 3C9.02 3 3.32 8.7 3.32 15.72c0 2.24.59 4.43 1.71 6.36L3.2 28.8l6.89-1.8a12.66 12.66 0 0 0 5.95 1.51h.01c7.01 0 12.72-5.7 12.72-12.72 0-3.4-1.32-6.6-3.72-9A12.65 12.65 0 0 0 16.04 3Zm0 23.36h-.01c-1.9 0-3.76-.51-5.38-1.47l-.39-.23-4.09 1.07 1.09-3.98-.25-.41a10.55 10.55 0 0 1-1.62-5.62c0-5.83 4.75-10.57 10.58-10.57 2.83 0 5.48 1.1 7.48 3.1a10.5 10.5 0 0 1 3.1 7.48c0 5.83-4.75 10.57-10.57 10.57Zm5.8-7.92c-.32-.16-1.88-.93-2.17-1.03-.29-.11-.5-.16-.72.16-.21.32-.82 1.03-1 1.24-.19.21-.37.24-.69.08-.32-.16-1.34-.5-2.56-1.58-.95-.85-1.58-1.9-1.77-2.21-.19-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.72-1.73-.98-2.37-.26-.62-.52-.54-.72-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.12 1.09-1.12 2.66s1.15 3.09 1.31 3.3c.16.21 2.25 3.44 5.46 4.83.76.33 1.36.53 1.82.67.77.24 1.46.21 2.01.13.61-.09 1.88-.77 2.15-1.51.26-.74.26-1.38.19-1.51-.08-.13-.29-.21-.61-.37Z" />
  </svg>
);

function GlobeIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </svg>
  );
}

export default function SponsoredAd({ placement = 'sidebar', initial, listing = {}, listingRef = null, lang = 'es', className = '', wrapClassName = '' }) {
  // initial: the server's pick for this placement (an ad or null); undefined → fetch it here.
  const [fetched, setFetched] = useState(null);
  const ad = initial !== undefined ? initial : fetched;
  const ref = useRef(null);
  const props = ad && { ad_id: ad.id, advertiser: ad.advertiser, placement, ref: listingRef || undefined, city: listing.city || undefined, barrio: listing.barrio || undefined };

  useEffect(() => {
    if (initial !== undefined) return undefined;
    let alive = true;
    adsFor(listing).then((ads) => { if (alive) setFetched(ads[placement] || null); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial === undefined, listing.id, listing.city, listing.barrio, placement]);

  useEffect(() => {
    if (!ad || !ref.current || typeof IntersectionObserver === 'undefined') return undefined;
    let done = false;
    const io = new IntersectionObserver((entries) => {
      if (done || !entries.some((e) => e.isIntersecting)) return;
      done = true;
      track('ad_viewed', props);
      send(ad, 'view', listing);
      io.disconnect();
    }, { threshold: 0.5 });
    io.observe(ref.current);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ad]);

  if (!ad) return null;
  const code = lang === 'es' || lang === 'pt' ? 'es' : 'en';
  const t = ad[code] || ad.es;
  const ui = UI[code];
  // WhatsApp goes through /api/ads/go (counts the visit server-side, then on to wa.me).
  const click = (target) => () => { track('ad_clicked', { ...props, target }); };
  // Website: direct followed link; the click (left or middle button) is counted with a beacon.
  const siteClick = () => { track('ad_clicked', { ...props, target: 'site' }); send(ad, 'click', listing, 'site'); };
  const siteAux = (e) => { if (e.button === 1) siteClick(); };
  const via = (base) => `${base}&${new URLSearchParams({ ref: listing.id || '', c: listing.city || '', b: listing.barrio || '' })}`;
  // Same pills as the contact card's Call / Copy number row; WhatsApp in its green.
  const pill = 'flex-1 min-w-0 inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-pill border-[1.5px] border-ink px-3 py-2.5 text-[14px] no-underline transition-colors';

  const card = (
    <aside ref={ref} aria-label={`${ui.sponsored} · ${ad.advertiser || t.title}`} className={`rounded-[18px] border-[1.5px] border-ink bg-bone p-4 text-ink ${className}`}>
      <div className="flex items-center gap-3">
        {ad.logo ? (
          <div className="w-16 h-[46px] shrink-0 rounded-[12px] bg-card border border-ink/12 grid place-items-center p-[5px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ad.logo} alt={ad.advertiser} translate="no" className="w-full h-full object-contain" />
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <b className="text-[16px] leading-tight" translate="no">{t.title}</b>
            <span className="shrink-0 font-mono text-[9.5px] tracking-[.1em] uppercase text-ink/45 border border-ink/20 rounded-pill px-2 py-[2px]">{ui.sponsored}</span>
          </div>
          {t.label ? <div className="font-mono text-[11.5px] uppercase text-ink/55 mt-0.5">{t.label}</div> : null}
        </div>
      </div>
      {t.body ? <p className="mt-3 mb-0 text-[14px] leading-[1.5] text-ink/70">{t.body}</p> : null}
      <div className="flex gap-2 mt-3.5">
        {ad.go?.wa ? (
          <a href={via(ad.go.wa)} target="_blank" rel="noopener sponsored nofollow" onClick={click('whatsapp')} translate="no"
            className={`${pill} font-semibold text-white active:translate-x-[1px] active:translate-y-[1px]`} style={{ background: '#25D366' }}>
            <WaGlyph size={18} />{ui.wa}
          </a>
        ) : null}
        {ad.href ? (
          <a href={ad.href} target="_blank" rel="noopener" onClick={siteClick} onAuxClick={siteAux} className={`${pill} bg-card font-medium text-ink hover:bg-paper`}>
            <GlobeIcon className="w-[15px] h-[15px] shrink-0" />{t.cta}
          </a>
        ) : null}
      </div>
    </aside>
  );
  return wrapClassName ? <div className={wrapClassName}>{card}</div> : card;
}
