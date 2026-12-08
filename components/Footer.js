'use client';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { CITIES, COMPETITORS } from '@/lib/site';
import { COUNTRY, COUNTRY_PT } from '@/lib/country';
import { displayPhone, supportWhatsAppUrl, supportEmail } from '@/lib/support';
import useDevpackVisible from '@/components/devpack/useDevpackVisible';

// Site-wide footer. The dense internal linking here is the main signal Google
// uses to choose sitelinks, so every marketing page links to every other.
const L = {
  es: {
    tagline: `Comprá, alquilá y publicá propiedades en ${COUNTRY.name} — gratis.`,
    platform: 'Plataforma', company: 'Empresa', cities: 'Ciudades', compare: 'Comparar',
    buy: 'Comprar propiedades', rent: 'Alquilar propiedades', all: 'Ver todas las propiedades', presale: 'Pre-venta / Proyectos nuevos', publish: 'Publicar gratis', getApp: 'Descargá la app',
    story: 'Nuestra historia', newsletter: 'Newsletter', guides: 'Guías', how: 'Cómo funciona', sell: 'Publicá tu propiedad', business: 'Para inversores', developers: 'Para desarrolladoras', pmgmt: 'Administración de propiedades', contact: 'Contacto', faq: 'Preguntas frecuentes',
    cityPrefix: '', vs: (n) => `Casa Libre vs ${n}`,
    terms: 'Términos', privacy: 'Privacidad',
    fxNote: 'Conversión referencial al tipo de cambio del día · fuente open.er-api.com',
  },
  en: {
    tagline: `Buy, rent and list properties in ${COUNTRY.name} — free.`,
    platform: 'Platform', company: 'Company', cities: 'Cities', compare: 'Compare',
    buy: 'Buy properties', rent: 'Rent properties', all: 'Browse all listings', presale: 'Pre-construction / New developments', publish: 'List for free', getApp: 'Get the app',
    story: 'Our story', newsletter: 'Newsletter', guides: 'Guides', how: 'How it works', sell: 'List your property', business: 'For Investors', developers: 'For developers', pmgmt: 'Property management', contact: 'Contact', faq: 'FAQ',
    cityPrefix: '', vs: (n) => `Casa Libre vs ${n}`,
    terms: 'Terms', privacy: 'Privacy',
    fxNote: 'Reference exchange rate of the day · source open.er-api.com',
  },
  pt: {
    tagline: `Compre, alugue e anuncie imóveis ${COUNTRY_PT.in} — grátis.`,
    platform: 'Plataforma', company: 'Empresa', cities: 'Cidades', compare: 'Comparar',
    buy: 'Comprar imóveis', rent: 'Alugar imóveis', all: 'Ver todos os anúncios', presale: 'Pré-venda / Lançamentos', publish: 'Anuncie grátis', getApp: 'Baixe o app',
    story: 'Nossa história', newsletter: 'Newsletter', guides: 'Guias', how: 'Como funciona', sell: 'Anuncie seu imóvel', business: 'Para investidores', developers: 'Para incorporadoras', pmgmt: 'Gestão de imóveis', contact: 'Contato', faq: 'Perguntas frequentes',
    cityPrefix: '', vs: (n) => `Casa Libre vs ${n}`,
    terms: 'Termos', privacy: 'Privacidade',
    fxNote: 'Taxa de câmbio de referência do dia · fonte open.er-api.com',
  },
};

export default function Footer() {
  const [lang] = useLang();
  const t = L[lang];
  const presaleOn = useDevpackVisible();   // country switch (lib/devpack): off / hidden / on
  const sections = [
    { title: t.platform, links: [[t.buy, '/comprar'], [t.rent, '/alquilar'], [t.all, '/propiedades'], ...(presaleOn ? [[t.presale, '/propiedades?type=proyectos']] : []), [t.publish, '/publicar'], [t.getApp, '/descargar']] },
    { title: t.company, links: [[t.story, '/nuestra-historia'], [t.how, '/como-funciona'], [t.guides, '/guias'], [t.newsletter, '/newsletter'], [t.sell, '/vender'], [t.business, '/empresas'], [t.developers, '/para-desarrolladores'], [t.pmgmt, '/administracion-de-propiedades'], [t.contact, '/contacto'], [t.faq, '/preguntas-frecuentes']] },
    { title: t.cities, links: CITIES.slice(0, 8).map((c) => [c.name, `/propiedades-en/${c.slug}`]) },
    { title: t.compare, links: COMPETITORS.map((c) => [t.vs(c.name), `/comparar/${c.slug}`]) },
  ];
  return (
    <footer className="bg-ink text-paper mt-auto">
      <div className="max-w-[1200px] mx-auto px-5 md:px-11 py-14">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-8">
          <div className="col-span-2 md:col-span-1">
            <Link href="/" className="text-[22px] font-bold tracking-head">casa-libre<em className="font-serif italic font-normal">{COUNTRY.tld}</em></Link>
            <p className="text-[13px] text-paper/60 mt-3 leading-relaxed max-w-[220px]">{t.tagline}</p>
            {/* How to reach us (lib/support.js): WhatsApp → admin Inbox, and the support email */}
            <div className="mt-4 flex flex-col gap-1.5 text-[13px]">
              {supportWhatsAppUrl(lang) && <a href={supportWhatsAppUrl(lang)} target="_blank" rel="noopener noreferrer" className="text-paper/80 hover:text-paper">WhatsApp {displayPhone()}</a>}
              {supportEmail() && <a href={`mailto:${supportEmail()}`} className="text-paper/80 hover:text-paper">{supportEmail()}</a>}
            </div>
          </div>
          {sections.map((s) => (
            <div key={s.title}>
              <div className="text-[12px] font-semibold uppercase tracking-label text-paper/50 mb-3">{s.title}</div>
              <ul className="flex flex-col gap-2">
                {s.links.map(([label, href]) => (
                  <li key={href}><Link href={href} className="text-[13.5px] text-paper/80 hover:text-paper">{label}</Link></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-12 pt-6 border-t border-paper/15 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="font-mono text-[11px] text-paper/45">© {new Date().getFullYear()} {COUNTRY.brand} — {COUNTRY.name}</div>
          <div className="flex gap-5 text-[12px] text-paper/60">
            <Link href="/terminos" className="hover:text-paper">{t.terms}</Link>
            <Link href="/privacidad" className="hover:text-paper">{t.privacy}</Link>
            <Link href="/contacto" className="hover:text-paper">{t.contact}</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
