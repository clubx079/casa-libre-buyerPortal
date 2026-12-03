'use client';
// Property-page ad (admin → Ads → Settings decides which ad, where, when). One request per listing
// page (/api/ads, shared by both placements) picks the ad for each placement:
//   placement="sidebar"  desktop, under the WhatsApp contact card
//   placement="mobile"   phones / narrow screens, under the photos
// Looks like the partner card on /casa-limpia: logo box, name, small mono line, text, and two
// buttons — "Chatear por WhatsApp" (wa.me with the advertiser's ready message) and "Visitar sitio"
// (their website, with our UTM tags). Users go straight to the advertiser, never to a page of ours.
// Counts: views via /api/ads/event, button clicks via the /api/ads/go redirect (ad_events,
// admin → Ads → Performance), plus PostHog ad_viewed / ad_clicked.
// A view is counted once per page when half the card is on screen (the hidden copy never is).
import { useEffect, useRef, useState } from 'react';
import { track } from '@/lib/analytics';

const UI = {
  es: { sponsored: 'Publicidad', wa: 'Chatear por WhatsApp' },
  en: { sponsored: 'Sponsored', wa: 'Chat on WhatsApp' },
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

function send(ad, kind, listing) {
  const body = JSON.stringify({ adId: ad.id, kind, placement: ad.placement, ref: listing.id || null, city: listing.city || null, barrio: listing.barrio || null });
  try {
    if (navigator.sendBeacon && navigator.sendBeacon('/api/ads/event', new Blob([body], { type: 'text/plain' }))) return;
  } catch { /* fall through */ }
  fetch('/api/ads/event', { method: 'POST', body, keepalive: true }).catch(() => {});
}

function WaIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  );
}

function GlobeIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </svg>
  );
}

export default function SponsoredAd({ placement = 'sidebar', listing = {}, listingRef = null, lang = 'es', className = '', wrapClassName = '' }) {
  const [ad, setAd] = useState(null);
  const ref = useRef(null);
  const props = ad && { ad_id: ad.id, advertiser: ad.advertiser, placement, ref: listingRef || undefined, city: listing.city || undefined, barrio: listing.barrio || undefined };

  useEffect(() => {
    let alive = true;
    adsFor(listing).then((ads) => { if (alive) setAd(ads[placement] || null); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listing.id, listing.city, listing.barrio, placement]);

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
  // Buttons go through /api/ads/go (counts the visit server-side, then on to WhatsApp / the site).
  const click = (target) => () => { track('ad_clicked', { ...props, target }); };
  const via = (base) => `${base}&${new URLSearchParams({ ref: listing.id || '', c: listing.city || '', b: listing.barrio || '' })}`;
  const pill = 'flex-1 min-w-[150px] inline-flex items-center justify-center gap-2 rounded-pill border border-ink px-3 py-2.5 text-[13.5px] font-medium no-underline transition-colors';

  const card = (
    <aside ref={ref} aria-label={`${ui.sponsored} · ${ad.advertiser || t.title}`} className={`rounded-[18px] border-[1.5px] border-ink bg-bone p-4 text-ink ${className}`}>
      <div className="flex items-center gap-3">
        {ad.logo ? (
          <div className="w-16 h-[46px] shrink-0 rounded-[12px] bg-card border border-ink/12 grid place-items-center p-[5px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ad.logo} alt={ad.advertiser} className="w-full h-full object-contain" />
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <b className="text-[16px] leading-tight">{t.title}</b>
            <span className="shrink-0 font-mono text-[9.5px] tracking-[.1em] uppercase text-ink/45 border border-ink/20 rounded-pill px-2 py-[2px]">{ui.sponsored}</span>
          </div>
          {t.label ? <div className="font-mono text-[11.5px] uppercase text-ink/55 mt-0.5">{t.label}</div> : null}
        </div>
      </div>
      {t.body ? <p className="mt-3 mb-0 text-[14px] leading-[1.5] text-ink/70">{t.body}</p> : null}
      <div className="flex flex-wrap gap-2 mt-3.5">
        {ad.go?.wa ? (
          <a href={via(ad.go?.wa || ad.wa)} target="_blank" rel="noopener sponsored nofollow" onClick={click('whatsapp')} className={`${pill} bg-[#25D366] border-[#25D366] text-ink font-semibold hover:brightness-95`}>
            <WaIcon className="w-4 h-4" />{ui.wa}
          </a>
        ) : null}
        {ad.go?.site ? (
          <a href={via(ad.go?.site || ad.href)} target="_blank" rel="noopener sponsored nofollow" onClick={click('site')} className={`${pill} text-ink hover:bg-ink hover:text-paper`}>
            <GlobeIcon className="w-4 h-4" />{t.cta}
          </a>
        ) : null}
      </div>
    </aside>
  );
  return wrapClassName ? <div className={wrapClassName}>{card}</div> : card;
}
