'use client';
// Property-page ad (admin → Ads → Settings decides which ad, where, when). One request per listing
// page (/api/ads, shared by both placements) picks the ad for each placement:
//   placement="sidebar"  desktop, under the WhatsApp contact card
//   placement="mobile"   phones / narrow screens, under the photos
// Counts: ad_events (admin → Ads) via /api/ads/event, and PostHog ad_viewed / ad_clicked.
// A view is counted once per page when half the card is on screen (the hidden copy never is).
import { useEffect, useRef, useState } from 'react';
import { track } from '@/lib/analytics';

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
  const t = ad[lang === 'es' || lang === 'pt' ? 'es' : 'en'] || ad.es;
  const card = (
    <aside ref={ref} aria-label={t.label} className={`rounded-[16px] border-[1.5px] border-ink/15 bg-card overflow-hidden ${className}`}>
      <a href={ad.href} target="_blank" rel={`noopener sponsored${ad.external ? ' noreferrer' : ''}`} onClick={() => { track('ad_clicked', props); send(ad, 'click', listing); }} className="flex items-stretch no-underline text-ink group">
        {ad.image && (
          <div className="relative w-[34%] min-w-[104px] max-w-[150px] shrink-0 bg-ink/5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ad.image} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
          </div>
        )}
        <div className="min-w-0 flex-1 px-4 py-3.5">
          <div className="font-mono text-[9.5px] tracking-[.1em] uppercase text-ink/45">{t.label}</div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {ad.logo ? <img src={ad.logo} alt={ad.advertiser} className="h-[18px] w-auto mt-2" /> : <div className="text-[12px] font-semibold text-ink/60 mt-1.5">{ad.advertiser}</div>}
          <div className="text-[14.5px] font-bold tracking-head leading-snug mt-1.5">{t.title}</div>
          {t.body && <p className="text-[12.5px] leading-[1.45] text-ink/65 mt-1 mb-2.5">{t.body}</p>}
          <span className={`inline-flex items-center gap-1.5 text-[12.5px] font-semibold border-[1.5px] border-ink rounded-pill px-3 py-[5px] group-hover:bg-ink group-hover:text-paper transition-colors ${t.body ? '' : 'mt-2.5'}`}>
            {t.cta} <span aria-hidden>→</span>
          </span>
        </div>
      </a>
    </aside>
  );
  return wrapClassName ? <div className={wrapClassName}>{card}</div> : card;
}
