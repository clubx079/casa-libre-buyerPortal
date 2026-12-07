'use client';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import AuthButton from '@/components/AuthButton';
import { COUNTRY } from '@/lib/country';
import useDevpackVisible from '@/components/devpack/useDevpackVisible';

const NAV = {
  es: { buy: 'Comprar', rent: 'Alquilar', sell: 'Vender', browse: 'Ver propiedades', presale: 'Pre-venta / Proyectos nuevos', presaleShort: 'Pre-venta' },   // Roland's directive wording
  en: { buy: 'Buy', rent: 'Rent', sell: 'Sell', browse: 'Browse listings', presale: 'Pre-construction / New developments', presaleShort: 'Pre-construction' },
  pt: { buy: 'Comprar', rent: 'Alugar', sell: 'Vender', browse: 'Ver anúncios', presale: 'Pré-venda / Lançamentos', presaleShort: 'Pré-venda' },
};

export default function SiteNav() {
  const [lang, setLang] = useLang();
  const t = NAV[lang];
  const presaleOn = useDevpackVisible();   // country switch (lib/devpack): off / hidden / on
  return (
    <nav className="flex items-center justify-between flex-wrap gap-3 px-5 md:px-11 py-4 border-b border-ink/12">
      <div className="flex flex-col gap-0.5 leading-none">
        <Link href="/" className="text-[22px] font-bold tracking-head">casa-libre<em className="font-serif italic font-normal">{COUNTRY.tld}</em></Link>
      </div>
      <div className="hidden sm:flex gap-2 text-[14px] font-medium">
        <Link href="/propiedades?op=venta" className="px-[18px] py-2.5 border border-ink rounded-pill">{t.buy}</Link>
        <Link href="/propiedades?op=alquiler" className="px-[18px] py-2.5 border border-ink rounded-pill">{t.rent}</Link>
        <Link href="/publicar" className="px-[18px] py-2.5 border border-ink rounded-pill">{t.sell}</Link>
        {presaleOn && <Link href="/propiedades?type=proyectos" className="px-[18px] py-2.5 border border-ink rounded-pill bg-card whitespace-nowrap"><span className="hidden xl:inline">{t.presale}</span><span className="xl:hidden">{t.presaleShort}</span></Link>}
      </div>
      <div className="flex items-center gap-3">
        <div className="hidden sm:flex items-center border border-ink/30 rounded-pill p-[3px] text-[12px] font-semibold">
          {['es', 'en', 'pt'].map((l) => <button key={l} onClick={() => setLang(l)} className={`px-3 py-1.5 rounded-pill ${lang === l ? 'bg-ink text-paper' : 'text-ink/55'}`}>{l.toUpperCase()}</button>)}
        </div>
        <AuthButton />
        <Link href="/propiedades" className="text-[14px] font-semibold px-[18px] py-2.5 bg-ink text-paper rounded-pill">{t.browse}</Link>
      </div>
      {presaleOn && <Link href="/propiedades?type=proyectos" className="sm:hidden w-full text-center text-[13px] font-semibold py-2 border border-ink rounded-pill bg-card">{t.presaleShort}</Link>}
    </nav>
  );
}
