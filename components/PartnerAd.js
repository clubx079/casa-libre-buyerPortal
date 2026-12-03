'use client';
// Service-partner ad on property pages: a small sponsored card for CasaLimpia that opens its
// Casa-Libre partner page (casa-libre.com.py/casa-limpia — lib/partners.js). Paraguay only
// (the partner pages 404 elsewhere). Two placements, one per screen size:
//   placement="sidebar"  desktop, under the WhatsApp contact card
//   placement="mobile"   phones / narrow screens, under the photos
// PostHog: partner_ad_viewed (once per page view, when half the card is on screen) and
// partner_ad_clicked, with partner, placement and the listing ref; the link carries
// utm_source=casa-libre&utm_medium=property_ad so the partner page's own events see it too.
import { useEffect, useRef } from 'react';
import { COUNTRY } from '@/lib/country';
import { PARTNERS, PARTNER_COUNTRIES } from '@/lib/partners';
import { track } from '@/lib/analytics';

const SLUG = 'casa-limpia';

const TXT = {
  es: {
    label: 'Publicidad · Socio de Casa-Libre',
    title: '¿Te mudás? Dejala impecable',
    body: 'Limpieza de departamentos con precio fijo, desde 209.000 Gs. Productos incluidos y factura legal.',
    cta: 'Ver CasaLimpia',
  },
  en: {
    label: 'Sponsored · Casa-Libre partner',
    title: 'Moving? Get it spotless',
    body: 'Apartment cleaning at a fixed price, from Gs 209,000. Supplies included and an official invoice.',
    cta: 'See CasaLimpia',
  },
};

export default function PartnerAd({ placement = 'sidebar', listingRef = null, lang = 'es', className = '' }) {
  const ref = useRef(null);
  const partner = PARTNERS[SLUG];
  const show = !!partner && PARTNER_COUNTRIES.includes(COUNTRY.code);
  const t = TXT[lang] || TXT.es;
  const props = { partner: SLUG, placement, ref: listingRef || undefined };

  useEffect(() => {
    if (!show || !ref.current || typeof IntersectionObserver === 'undefined') return undefined;
    // the card is display:none on the other screen size → never intersects → never counted
    let done = false;
    const io = new IntersectionObserver((entries) => {
      if (done || !entries.some((e) => e.isIntersecting)) return;
      done = true;
      track('partner_ad_viewed', props);
      io.disconnect();
    }, { threshold: 0.5 });
    io.observe(ref.current);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, placement, listingRef]);

  if (!show) return null;
  const qs = new URLSearchParams({
    utm_source: 'casa-libre', utm_medium: 'property_ad', utm_campaign: 'socios_casa_limpia', utm_content: placement,
  });
  const href = `/${SLUG}?${qs.toString()}`;

  return (
    <aside ref={ref} aria-label={t.label} className={`rounded-[16px] border-[1.5px] border-ink/15 bg-card overflow-hidden ${className}`}>
      <a href={href} target="_blank" rel="noopener sponsored" onClick={() => track('partner_ad_clicked', props)} className="flex items-stretch gap-0 no-underline text-ink group">
        <div className="relative w-[34%] min-w-[104px] max-w-[150px] shrink-0 bg-ink/5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/casa-limpia/svc-apartments.jpg" alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
        </div>
        <div className="min-w-0 flex-1 px-4 py-3.5">
          <div className="font-mono text-[9.5px] tracking-[.1em] uppercase text-ink/45">{t.label}</div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={partner.logo} alt={partner.name} className="h-[18px] w-auto mt-2" />
          <div className="text-[14.5px] font-bold tracking-head leading-snug mt-1.5">{t.title}</div>
          <p className="text-[12.5px] leading-[1.45] text-ink/65 mt-1 mb-2.5">{t.body}</p>
          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold border-[1.5px] border-ink rounded-pill px-3 py-[5px] group-hover:bg-ink group-hover:text-paper transition-colors">
            {t.cta} <span aria-hidden>→</span>
          </span>
        </div>
      </a>
    </aside>
  );
}
