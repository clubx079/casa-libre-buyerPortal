'use client';
import { useState, useTransition } from 'react';
import SearchSpinner from '@/components/SearchSpinner';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr, localeFor } from '@/lib/i18n';
import AuthButton from '@/components/AuthButton';
import { useSellFlow } from '@/components/SellFlow';
import VerifiedTag from '@/components/VerifiedTag';
import { useRouter } from 'next/navigation';
import { typeLabel } from '@/lib/propertyType';
import { fmtUsd, fmtPyg, bathWord, isUnverified, contactSellerFor } from '@/lib/ui';
import { COUNTRY, COUNTRY_PT } from '@/lib/country';
import PlaceAutocomplete, { submitSearch } from '@/components/PlaceAutocomplete';
import { usePlaces, placeHref } from '@/lib/placesClient';
import useDevpackVisible from '@/components/devpack/useDevpackVisible';

const DICT = {
  es: {
    navBuy: 'Comprar', navRent: 'Alquilar', navSell: 'Vender', navCta: 'Publicar gratis',
    heroLine1: 'Encontrá tu lugar,', heroLine2: 'libremente.',
    heroSub: `El marketplace inmobiliario de mayor crecimiento en ${COUNTRY.name}: búsqueda en mapa, contacto directo por WhatsApp y app para iPhone y Android. Comprá, alquilá o publicá sin comisión.`,
    seoH2: `Casa Libre, el marketplace inmobiliario de mayor crecimiento en ${COUNTRY.name}: casas, departamentos y terrenos en venta y en alquiler.`,
    searchPlaceholder: '¿Dónde querés vivir? — “Carmelitas”, “Recoleta”…', searchBtn: 'Buscar',
    mascotCaption: '“¡Vamos que se puede!” — Cuate, tu guía',
    listingsTitle: 'Destacadas', listingsTitleSerif: 'de inmobiliarias y dueños', listingsAll: 'Ver todas →',
    forSale: 'En venta', forRent: 'En alquiler', perMonth: '/mes', beds: 'dorm', baths: 'baños',
    stepsTitle: 'Tres pasos y listo',
    steps: [
      { n: '1', t: 'Contanos qué buscás', d: 'Barrio, presupuesto, cantidad de dormitorios. Cuate te muestra solo lo que vale la pena.' },
      { n: '2', t: 'Contactá al publicador', d: 'Escribile por WhatsApp o llamá directo desde el aviso, sea una inmobiliaria o un dueño particular. Sin comisiones ni vueltas.' },
      { n: '3', t: 'Cerrá el trato a tu manera', d: 'Coordinás la visita y la operación directamente con quien publica. Vos manejás los tiempos.' },
    ],
    stats: (c) => [
      { v: `${c.toLocaleString(COUNTRY.locale)}+`, l: 'propiedades activas' }, { v: '0%', l: 'comisión al publicar' },
      { v: 'Al instante', l: 'publicás tu aviso' },
    ],
    ctaTitle: 'Tu casa te está buscando', ctaTitleSerif: 'a vos.',
    ctaSub: 'Gratis para buscar, gratis para publicar. Empezá hoy.',
    ctaBtn1: 'Explorar propiedades', ctaBtn2: 'Publicar gratis',
    chips: COUNTRY.featuredZones,
  },
  en: {
    navBuy: 'Buy', navRent: 'Rent', navSell: 'Sell', navCta: 'List for free',
    heroLine1: 'Find your place,', heroLine2: 'freely.',
    heroSub: `The fastest-growing property marketplace in ${COUNTRY.name}: map search, direct WhatsApp contact and an app for iPhone and Android. Buy, rent or list with no commission.`,
    seoH2: `Casa Libre, the fastest-growing property marketplace in ${COUNTRY.name}: houses, apartments and land for sale and for rent.`,
    searchPlaceholder: 'Where do you want to live? — “Carmelitas”, “Recoleta”…', searchBtn: 'Search',
    mascotCaption: '“Let’s go!” — Cuate, your guide',
    listingsTitle: 'Featured', listingsTitleSerif: 'from agencies and owners', listingsAll: 'View all →',
    forSale: 'For sale', forRent: 'For rent', perMonth: '/mo', beds: 'bd', baths: 'ba',
    stepsTitle: 'Three steps and you’re in',
    steps: [
      { n: '1', t: 'Tell us what you’re after', d: 'Neighborhood, budget, bedrooms. Cuate only shows you what’s worth your time.' },
      { n: '2', t: 'Contact the publisher', d: 'Message them on WhatsApp or call straight from the listing. No middlemen, no runaround.' },
      { n: '3', t: 'Close the deal your way', d: 'Arrange the visit and the deal directly with whoever posted it. You set the pace.' },
    ],
    stats: (c) => [
      { v: `${c.toLocaleString('en-US')}+`, l: 'active listings' }, { v: '0%', l: 'listing commission' },
      { v: 'Instant', l: 'your listing goes live' },
    ],
    ctaTitle: 'Your home is out there looking', ctaTitleSerif: 'for you.',
    ctaSub: 'Free to browse, free to list. Start today.',
    ctaBtn1: 'Explore homes', ctaBtn2: 'List for free',
    chips: COUNTRY.featuredZones,
  },
  pt: {
    navBuy: 'Comprar', navRent: 'Alugar', navSell: 'Vender', navCta: 'Anunciar grátis',
    heroLine1: 'Encontre seu lugar,', heroLine2: 'livremente.',
    heroSub: `O marketplace imobiliário de maior crescimento ${COUNTRY_PT.in}: busca no mapa, contato direto por WhatsApp e app para iPhone e Android. Compre, alugue ou anuncie sem comissão.`,
    seoH2: `Casa Libre, o marketplace imobiliário de maior crescimento ${COUNTRY_PT.in}: casas, apartamentos e terrenos à venda e para aluguel.`,
    searchPlaceholder: 'Onde você quer morar? — “Carmelitas”, “Recoleta”…', searchBtn: 'Buscar',
    mascotCaption: '“Vamos lá!” — Cuate, seu guia',
    listingsTitle: 'Destaques', listingsTitleSerif: 'de imobiliárias e proprietários', listingsAll: 'Ver todas →',
    forSale: 'À venda', forRent: 'Para alugar', perMonth: '/mês', beds: 'quartos', baths: 'banheiros',
    stepsTitle: 'Três passos e pronto',
    steps: [
      { n: '1', t: 'Conte o que você procura', d: 'Bairro, orçamento, quartos. Cuate só mostra o que vale a sua atenção.' },
      { n: '2', t: 'Entre em contato com o anunciante', d: 'Mande mensagem no WhatsApp ou ligue direto pelo anúncio. Sem intermediários, sem enrolação.' },
      { n: '3', t: 'Feche o negócio do seu jeito', d: 'Combine a visita e o negócio direto com quem postou. Você define o ritmo.' },
    ],
    stats: (c) => [
      { v: `${c.toLocaleString('pt-BR')}+`, l: 'imóveis ativos' }, { v: '0%', l: 'comissão de anúncio' },
      { v: 'Instantâneo', l: 'seu anúncio vai ao ar' },
    ],
    ctaTitle: 'Sua casa está procurando', ctaTitleSerif: 'por você.',
    ctaSub: 'Grátis para buscar, grátis para anunciar. Comece hoje.',
    ctaBtn1: 'Explore imóveis', ctaBtn2: 'Anunciar grátis',
    chips: COUNTRY.featuredZones,
  },
};

export default function LandingClient({ featured = [], count = 0, tickerData = [] }) {
  const [lang, setLang] = useLang();
  const { openSell } = useSellFlow();
  const router = useRouter();
  const t = DICT[lang];
  const presaleOn = useDevpackVisible();   // country switch (lib/devpack): off / hidden / on
  const [q, setQ] = useState('');
  // Typing only edits the box; the search runs on the button / Enter. The transition
  // keeps the button busy (spinner) until /propiedades has loaded.
  const [searching, startSearch] = useTransition();
  // Place suggestions (barrio / city / departamento, lib/places.js): loaded on first focus.
  const places = usePlaces();
  const goTo = (href) => { if (searching) return; startSearch(() => router.push(href)); };
  const goText = (text) => goTo(text ? `/propiedades?q=${encodeURIComponent(text)}` : '/propiedades');
  const goSearch = () => submitSearch(places.index, q, { onPick: (p) => goTo(placeHref(p)), onText: goText, lang });

  const price = (l) => (isUnverified(l, 'price') ? contactSellerFor('price', lang) : (fmtUsd(l.usd, lang) || '—') + (l.mode === 'alquiler' ? t.perMonth : ''));
  const title = (l) => `${typeLabel(l.type, lang) || tr(lang, 'Propiedad', 'Property', 'Imóvel')}${l.beds ? ` · ${l.beds} ${t.beds}` : ''}`;
  const place = (l) => [l.neighborhood, l.city].filter(Boolean).join(', ');
  const meta = (l) => [l.area && `${l.area} m²`, l.baths && `${l.baths} ${bathWord(l.baths, lang)}`].filter(Boolean).join(' · ');
  const ticker = tickerData.length ? tickerData : [`CASA LIBRE — PROPIEDADES EN ${(COUNTRY.name || 'Sudamérica').toUpperCase()}`];

  return (
    <div className="max-w-[1920px] mx-auto">
      {/* TICKER */}
      <div className="bg-ink text-paper overflow-hidden whitespace-nowrap font-mono text-[12px] py-2">
        <div className="cl-marquee">
          {[0, 1].map((rep) => (
            <span key={rep} className="pr-10">
              {ticker.map((x, i) => <span key={i} className="px-6 border-r border-paper/30">{x}</span>)}
            </span>
          ))}
        </div>
      </div>

      {/* NAV */}
      <nav className="flex items-center justify-center md:justify-between flex-wrap gap-3 px-5 md:px-11 py-5">
        <span className="flex flex-col gap-0.5 leading-none">
          <span className="font-bold text-[22px] tracking-head">casa-libre<em className="font-serif italic font-normal">{COUNTRY.tld}</em></span>
        </span>
        <div className="flex gap-2 flex-wrap text-[14px] font-medium">
          <Link href="/propiedades?op=venta" className="inline-flex items-center h-[40px] px-[18px] border border-ink rounded-pill">{t.navBuy}</Link>
          <Link href="/propiedades?op=alquiler" className="inline-flex items-center h-[40px] px-[18px] border border-ink rounded-pill">{t.navRent}</Link>
          <button onClick={openSell} className="inline-flex items-center h-[40px] px-[18px] border border-ink rounded-pill">{t.navSell}</button>
        </div>
        <div className="flex items-center gap-3.5">
          <div className="flex items-center h-[40px] border border-ink/30 rounded-pill p-[3px] text-[12px] font-semibold">
            {['es', 'en', 'pt'].map((l) => <button key={l} onClick={() => setLang(l)} className={`h-full flex items-center px-3 rounded-pill ${lang === l ? 'bg-ink text-paper' : 'text-ink/55'}`}>{l.toUpperCase()}</button>)}
          </div>
          <AuthButton />
          <button onClick={openSell} className="inline-flex items-center h-[40px] px-[22px] bg-ink text-paper rounded-pill text-[14px] font-semibold whitespace-nowrap">{t.navCta}</button>
        </div>
      </nav>

      {/* HERO */}
      <div className="grid md:grid-cols-2 gap-2.5 md:gap-6 items-center px-5 md:px-11 pt-6 md:pt-10 pb-11 md:pb-16">
        <div className="text-center md:text-left">
          <h1 className="text-[clamp(46px,7.5vw,92px)] max-[720px]:text-[clamp(38px,11vw,52px)] leading-[0.92] tracking-display font-bold m-0 mb-5">
            {t.heroLine1}<br /><span className="font-serif italic font-normal">{t.heroLine2}</span>
          </h1>
          {/* Keyword-bearing heading for search/AI engines: the visible H1 is the
              brand line, so the inventory claim needs a heading of its own. */}
          <h2 className="sr-only">{t.seoH2}</h2>
          <p className="text-[clamp(16px,2vw,19px)] leading-relaxed text-ink/60 max-w-[460px] mx-auto md:mx-0 mb-7 md:mb-9 max-[720px]:mb-6">{t.heroSub}</p>
          <form role="search" onSubmit={(e) => { e.preventDefault(); goSearch(); }} className="relative flex items-center bg-card border-2 border-ink rounded-pill pl-[26px] pr-1.5 py-1.5 max-w-[560px] mx-auto md:mx-0 shadow-hard">
            <PlaceAutocomplete
              value={q} onChange={setQ} index={places.index} onNeedIndex={places.ensure} lang={lang}
              onPick={(p) => { setQ(p.name); goTo(placeHref(p)); }} onText={(text) => { setQ(text); goText(text); }}
              placeholder={t.searchPlaceholder} ariaLabel={t.searchPlaceholder}
              className="flex-1 min-w-0 bg-transparent outline-none text-[16px] text-ink placeholder:text-ink/40"
            />
            <button
              type="submit" aria-label={t.searchBtn} disabled={searching} aria-busy={searching}
              className="flex-none flex items-center justify-center gap-2 bg-ink text-paper rounded-pill font-semibold whitespace-nowrap w-[46px] h-[46px] sm:w-auto sm:h-auto sm:py-3.5 sm:px-[clamp(18px,3vw,30px)] touch-manipulation disabled:cursor-wait"
              style={{ fontFamily: "'Space Grotesk', sans-serif" }}
            >
              {searching && <SearchSpinner />}
              <span className="hidden sm:inline text-[15px]">{t.searchBtn}</span>
              {!searching && <span className="sm:hidden text-[19px] leading-none" aria-hidden="true">→</span>}
            </button>
          </form>
          <div className="flex gap-2.5 mt-[18px] flex-wrap justify-center md:justify-start">
            {t.chips.map((c) => (
              <Link key={c} href={`/propiedades?q=${encodeURIComponent(c)}`} className="text-[13px] font-medium px-3.5 py-[7px] border border-ink/25 rounded-pill bg-card">{c}</Link>
            ))}
            {presaleOn && <Link href="/propiedades?type=proyectos" className="text-[13px] font-semibold px-3.5 py-[7px] border border-ink rounded-pill bg-card">{tr(lang, 'Pre-venta / Proyectos nuevos', 'Pre-construction / New developments', 'Pré-venda / Lançamentos')}</Link>}
          </div>
        </div>
        <div className="flex flex-row md:flex-col items-center justify-center gap-2.5 md:gap-3.5 mt-1.5 md:mt-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mascot.png" alt="Cuate, la mascota de Casa Libre" className="w-[132px] md:w-[clamp(220px,32vw,420px)] max-w-[40vw] md:max-w-[76vw] max-[720px]:w-[132px] max-[720px]:max-w-[40vw] object-contain" />
          <div className="font-mono text-[10.5px] md:text-[12px] leading-snug text-ink/45 border border-dashed border-ink/30 rounded-pill px-3 md:px-4 py-[5px] md:py-1.5 max-w-[46vw] md:max-w-none text-center md:text-left">{t.mascotCaption}</div>
        </div>
      </div>

      {/* LISTINGS (dark) */}
      <div className="px-5 md:px-11 py-14 bg-ink text-paper rounded-t-section max-[720px]:py-10 max-[720px]:rounded-t-[24px]">
        <div className="flex justify-between items-baseline flex-wrap gap-3.5 mb-[30px]">
          <h2 className="text-[clamp(26px,4vw,34px)] tracking-head font-bold m-0">{t.listingsTitle} <span className="font-serif italic font-normal text-paper/60">{t.listingsTitleSerif}</span></h2>
          <Link href="/propiedades" className="text-paper text-[14px] font-semibold px-5 py-2.5 border border-paper/40 rounded-pill">{t.listingsAll}</Link>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {featured.map((l) => (
            <Link key={l.id} href={`/propiedad/${l.id}`} className={`bg-paper text-ink rounded-card overflow-hidden hover:-translate-y-1 transition-transform block ${l.verified ? 'ring-2 ring-paper ring-offset-2 ring-offset-ink' : ''}`}>
              <div className="h-[180px] cl-hatch relative">
                {l.image && /* eslint-disable-next-line @next/next/no-img-element */ <img src={l.image} alt={title(l)} className="w-full h-full object-cover" />}
                <span className="absolute top-3 left-3 text-[11px] font-semibold bg-ink text-paper px-2.5 py-1 rounded-pill">{l.mode === 'alquiler' ? t.forRent : t.forSale}</span>
              </div>
              <div className="relative p-[18px] pt-4 pb-5">
                {l.verified && <VerifiedTag lang={lang} className="absolute top-4 right-4 text-[9px] px-2 py-0.5" />}
                <div className="text-[21px] font-bold tracking-[-0.02em] mb-1 pr-20">{price(l)}</div>
                <div className="text-[15px] font-medium mb-0.5 line-clamp-1">{title(l)}</div>
                <div className="text-[13px] text-ink/55 line-clamp-1">{place(l)}{meta(l) ? ` · ${meta(l)}` : ''}</div>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* HOW IT WORKS (dark) */}
      <div className="px-5 md:px-11 py-[60px] bg-ink text-paper max-[720px]:py-10">
        <h2 className="text-[clamp(26px,4vw,34px)] tracking-head font-bold m-0 mb-[34px]">{t.stepsTitle}</h2>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {t.steps.map((s) => (
            <div key={s.n} className="border border-paper/25 rounded-card p-[26px] pb-[30px]">
              <div className="text-[44px] font-serif italic mb-3">{s.n}</div>
              <div className="text-[18px] font-semibold mb-2">{s.t}</div>
              <div className="text-[14px] leading-relaxed text-paper/60">{s.d}</div>
            </div>
          ))}
        </div>
        <div className="flex gap-x-10 gap-y-6 flex-wrap mt-11 pt-8 border-t border-paper/20">
          {t.stats(count).map((st, i) => (
            <div key={i}><span className="text-[30px] font-bold tracking-[-0.02em]">{st.v}</span><span className="font-mono text-[12px] text-paper/50 ml-2.5">{st.l}</span></div>
          ))}
        </div>
      </div>

      {/* CTA FOOTER */}
      <div className="px-5 md:px-11 py-[70px] bg-paper text-center max-[720px]:py-10">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/mascot.png" alt="Casa Libre" className="w-24 object-contain mx-auto mb-3.5" />
        <h2 className="text-[clamp(32px,5.5vw,52px)] tracking-[-0.04em] font-bold m-0 mb-3">{t.ctaTitle} <span className="font-serif italic font-normal">{t.ctaTitleSerif}</span></h2>
        <p className="text-[17px] text-ink/55 m-0 mb-[30px]">{t.ctaSub}</p>
        <div className="flex gap-3 justify-center flex-wrap">
          <Link href="/propiedades" className="px-8 py-4 bg-ink text-paper font-semibold text-[16px] rounded-pill shadow-hard-soft">{t.ctaBtn1}</Link>
          <button onClick={openSell} className="px-8 py-4 border-2 border-ink font-semibold text-[16px] rounded-pill">{t.ctaBtn2}</button>
        </div>
      </div>
    </div>
  );
}
