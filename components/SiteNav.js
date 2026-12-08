'use client';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import AuthButton from '@/components/AuthButton';
import { COUNTRY } from '@/lib/country';

const NAV = {
  es: { buy: 'Comprar', rent: 'Alquilar', sell: 'Vender', browse: 'Ver propiedades' },
  en: { buy: 'Buy', rent: 'Rent', sell: 'Sell', browse: 'Browse listings' },
  pt: { buy: 'Comprar', rent: 'Alugar', sell: 'Vender', browse: 'Ver anúncios' },
};

// Top bar: Buy / Rent / Sell only, same as the home and listings pages (owner 2026-12-08: no
// "Development projects" button here).
export default function SiteNav() {
  const [lang, setLang] = useLang();
  const t = NAV[lang];
  return (
    <nav className="flex items-center justify-between flex-wrap gap-3 px-5 md:px-11 py-4 border-b border-ink/12">
      <div className="flex flex-col gap-0.5 leading-none">
        <Link href="/" className="text-[22px] font-bold tracking-head">casa-libre<em className="font-serif italic font-normal">{COUNTRY.tld}</em></Link>
      </div>
      <div className="hidden sm:flex gap-2 text-[14px] font-medium">
        <Link href="/propiedades?op=venta" className="px-[18px] py-2.5 border border-ink rounded-pill">{t.buy}</Link>
        <Link href="/propiedades?op=alquiler" className="px-[18px] py-2.5 border border-ink rounded-pill">{t.rent}</Link>
        <Link href="/publicar" className="px-[18px] py-2.5 border border-ink rounded-pill">{t.sell}</Link>
      </div>
      <div className="flex items-center gap-3">
        <div className="hidden sm:flex items-center border border-ink/30 rounded-pill p-[3px] text-[12px] font-semibold">
          {['es', 'en', 'pt'].map((l) => <button key={l} onClick={() => setLang(l)} className={`px-3 py-1.5 rounded-pill ${lang === l ? 'bg-ink text-paper' : 'text-ink/55'}`}>{l.toUpperCase()}</button>)}
        </div>
        <AuthButton />
        <Link href="/propiedades" className="text-[14px] font-semibold px-[18px] py-2.5 bg-ink text-paper rounded-pill">{t.browse}</Link>
      </div>
    </nav>
  );
}
