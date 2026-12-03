'use client';
// /proyectos/[ciudad]/[proyecto] — one development, one full page (live project from lib/devpack/data.js).
// Layout (Roland, Dec 2026 — a simpler version of how the big portals present new buildings):
//   title + stage + "Proyecto verificado" · photo grid (1 large + 4) with "Ver todas las fotos"
//   right card: stage progress, delivery, from-price, units, floors, bedrooms, developer links
//   developer card: WhatsApp (form first: name + phone, then WhatsApp) + "Prefiero que me contacten"
//   about · amenities · price list · location + other projects by the same developer
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { track } from '@/lib/analytics';
import { STAGES, AVAILABILITY, developerOf, unitsOf, availableUnits, money, moneyShort } from '@/lib/devpack/view';
import { DevLogo, StageChip, NewBadge, FoundingMark, WaIcon, FilterSelect, ProjectCard, CopyLinkButton, bedsLabel, useDelivery } from './ui';
import LeadModal from './LeadModal';

const AV_TONE = { available: 'text-[#1f6b3a]', reserved: 'text-[#9a6a12]', sold: 'text-ink/40' };
const STAGE_ORDER = ['presale', 'construction', 'ready'];
const ABOUT_CLAMP = 420;

export default function ProjectDetail({ project: p, others = [], nearby = [] }) {
  const [lang] = useLang();
  const delivery = useDelivery();
  const d = developerOf(p);
  const all = unitsOf(p);
  const [ask, setAsk] = useState(null);          // lead form: { kind, unit, from }
  const [viewer, setViewer] = useState(-1);      // photo lightbox index (-1 = closed)
  const closeAsk = useCallback(() => setAsk(null), []);
  const closeViewer = useCallback(() => setViewer(-1), []);

  // WhatsApp / "contact me": count the tap first, then the form (Roland: capture the click, then the lead)
  const contact = (kind, from, unit = null) => {
    track('project_contact_click', { project_id: p.id, project_name: p.name, developer_id: p.developerId, unit_id: unit?.id || null, kind, from });
    setAsk({ kind, from, unit });
  };

  const hasGeo = p.lat != null && p.lng != null;
  const directions = hasGeo ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}` : null;
  const brochure = `/api/proyectos/${p.id}/brochure`;
  const verified = p.verifiedAt ? new Date(p.verifiedAt).toLocaleDateString(lang === 'en' ? 'en-US' : lang === 'pt' ? 'pt-BR' : 'es-PY', { month: 'long', year: 'numeric' }) : null;
  const more = others.length > 0 ? others : nearby;

  return (
    <div className="px-5 md:px-11 pt-6 md:pt-8 pb-28 md:pb-14 max-w-[1200px] mx-auto">
      <nav className="text-[12.5px] text-ink/50 mb-4 truncate" aria-label="breadcrumb">
        <Link href="/proyectos" className="hover:text-ink">{tr(lang, 'Proyectos en desarrollo', 'Developments', 'Lançamentos')}</Link>
        {' / '}<Link href={`/proyectos/${p.citySlug}`} className="hover:text-ink">{p.city}</Link>
        {' / '}<span className="text-ink/70">{p.name}</span>
      </nav>

      {/* title */}
      <header className="mb-5 flex flex-col md:flex-row md:items-end md:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
            {p.badge && <NewBadge />}
            <StageChip stage={p.stage} />
            <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold px-2.5 py-1 rounded-pill border border-[#1f6b3a]/40 text-[#1f6b3a] bg-card">
              <CheckIcon className="w-3.5 h-3.5" />{tr(lang, 'Proyecto verificado', 'Verified project', 'Projeto verificado')}
              {verified ? <span className="font-normal"> · {verified}</span> : null}
            </span>
          </div>
          <h1 className="text-[clamp(30px,5vw,48px)] leading-[1.04] tracking-head font-bold">{p.name}</h1>
          <div className="text-[15px] text-ink/60 mt-1.5">
            {p.zone ? `${p.zone}, ` : ''}{p.city}
            {d && <> · {tr(lang, 'por', 'by', 'por')} <Link href={`/desarrolladores/${d.slug}`} className="font-semibold text-ink hover:underline">{d.brand}</Link></>}
          </div>
        </div>
        <CopyLinkButton className="self-start md:self-auto" />
      </header>

      <Gallery p={p} lang={lang} onOpen={setViewer} />

      <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_350px] items-start">
        {/* right column first in the DOM: on phones the key facts + contact come right after the photos */}
        <aside className="md:order-2 md:sticky md:top-6 grid gap-4">
          <SummaryCard p={p} lang={lang} delivery={delivery} directions={directions} />
          <DeveloperCard p={p} lang={lang} brochure={brochure} onContact={contact} />
        </aside>

        <div className="md:order-1 min-w-0">
          <About text={p.description} lang={lang} />

          {p.amenities?.length > 0 && (
            <section className="mb-10">
              <h2 className="text-[22px] md:text-[26px] font-bold tracking-head mb-4">{tr(lang, 'Amenities', 'Amenities', 'Amenidades')}</h2>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                {p.amenities.map((a) => (
                  <li key={a} className="flex items-center gap-2.5 text-[15px]"><CheckIcon className="w-[18px] h-[18px] flex-none text-ink/60" />{a}</li>
                ))}
              </ul>
            </section>
          )}

          {all.length > 0 && <PriceList p={p} lang={lang} onContact={contact} />}

          {/* location */}
          <section className="mb-10">
            <h2 className="text-[22px] md:text-[26px] font-bold tracking-head mb-1">{tr(lang, 'Ubicación', 'Location', 'Localização')}</h2>
            <p className="text-[14px] text-ink/55 mb-3">{[p.address, p.zone, p.city].filter(Boolean).join(', ')}</p>
            <div className="aspect-[16/10] md:aspect-[2/1] rounded-2xl overflow-hidden border-[1.5px] border-ink bg-hatch1">
              {hasGeo && <iframe title={`${tr(lang, 'Mapa', 'Map', 'Mapa')}: ${p.name}`} src={osmEmbed(p.lat, p.lng)} loading="lazy" className="w-full h-full border-0" />}
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2 mt-3 text-[14px] font-semibold">
              {directions && <a href={directions} target="_blank" rel="noopener noreferrer" className="underline">{tr(lang, 'Cómo llegar', 'Get directions', 'Como chegar')}</a>}
              <Link href={`/mapa?tipo=preventa&ciudad=${p.citySlug}`} className="underline">{tr(lang, 'Ver todos los proyectos en el mapa', 'See all developments on the map', 'Ver todos os lançamentos no mapa')}</Link>
            </div>
          </section>

          {/* other projects by the same developer (else: more in this city) */}
          {more.length > 0 && (
            <section className="mb-6">
              <h2 className="text-[22px] md:text-[26px] font-bold tracking-head mb-4">
                {others.length > 0
                  ? tr(lang, `Otros proyectos de ${d?.brand || ''}`, `Other developments by ${d?.brand || ''}`, `Outros lançamentos de ${d?.brand || ''}`)
                  : tr(lang, `Más proyectos en ${p.city}`, `More developments in ${p.city}`, `Mais lançamentos em ${p.city}`)}
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {more.slice(0, 4).map((x) => <ProjectCard key={x.id} project={x} />)}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* sticky WhatsApp (phones) */}
      <div className="md:hidden fixed inset-x-0 bottom-0 z-40 bg-paper/95 backdrop-blur border-t border-ink/15 px-4 py-3 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-bold truncate">{p.name}</div>
          <div className="text-[12px] text-ink/55 truncate">{tr(lang, 'Desde', 'From', 'A partir de')} {moneyShort(p.priceFrom, p.currency)}</div>
        </div>
        <button type="button" onClick={() => contact('whatsapp', 'sticky')} className="flex-none inline-flex items-center gap-2 h-[46px] px-5 bg-[#1f6b3a] text-white rounded-pill font-semibold text-[14.5px]">
          <WaIcon />WhatsApp
        </button>
      </div>

      <LeadModal project={p} ask={ask} onClose={closeAsk} />
      {viewer >= 0 && <Lightbox photos={p.photos} start={viewer} name={p.name} lang={lang} onClose={closeViewer} />}
    </div>
  );
}

// Desktop photo grid: 1 large tile + up to 4 small (4 columns × 2 rows); the outer box rounds the corners.
export function tileClass(k, count) {
  if (count <= 1) return 'col-span-4 row-span-2';
  if (count === 2) return 'col-span-2 row-span-2';
  if (k === 0) return 'col-span-2 row-span-2';
  if (count === 3) return 'col-span-2 row-span-1';
  if (count === 4) return k === 1 ? 'col-span-2 row-span-1' : 'col-span-1 row-span-1';
  return 'col-span-1 row-span-1';
}

// ── photos: grid on desktop, one photo with arrows on phones, "Ver todas las fotos" → lightbox
function Gallery({ p, lang, onOpen }) {
  const photos = p.photos || [];
  const [i, setI] = useState(0);
  const allLabel = tr(lang, `Ver todas las fotos (${photos.length})`, `Show all photos (${photos.length})`, `Ver todas as fotos (${photos.length})`);
  if (!photos.length) return <div className="mb-7 aspect-[16/7] rounded-card border-[1.5px] border-ink bg-hatch1" aria-hidden="true" />;
  const n = Math.min(photos.length, 5);
  return (
    <div className="mb-7">
      {/* phones */}
      <div className="md:hidden relative aspect-[4/3] overflow-hidden rounded-card border-[1.5px] border-ink bg-hatch1">
        <button type="button" onClick={() => onOpen(i)} className="block w-full h-full" aria-label={allLabel}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photos[i]} alt={`${p.name} — ${tr(lang, 'foto', 'photo', 'foto')} ${i + 1}`} className="h-full w-full object-cover" />
        </button>
        {photos.length > 1 && (
          <>
            <button type="button" onClick={() => setI((i - 1 + photos.length) % photos.length)} aria-label={tr(lang, 'Foto anterior', 'Previous photo', 'Foto anterior')} className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-card/90 border border-ink/20 text-[18px]">‹</button>
            <button type="button" onClick={() => setI((i + 1) % photos.length)} aria-label={tr(lang, 'Foto siguiente', 'Next photo', 'Próxima foto')} className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-card/90 border border-ink/20 text-[18px]">›</button>
          </>
        )}
        <div className="absolute bottom-3 right-3 text-[12px] font-semibold bg-ink/80 text-paper px-2.5 py-1 rounded-pill">{i + 1} / {photos.length}</div>
      </div>

      {/* desktop */}
      <div className="hidden md:block relative">
        <div className="grid grid-cols-4 grid-rows-2 gap-2 h-[min(42vw,460px)] rounded-card overflow-hidden border-[1.5px] border-ink bg-ink">
          {photos.slice(0, 5).map((src, k) => (
            <button key={src + k} type="button" onClick={() => onOpen(k)} className={`relative overflow-hidden bg-hatch1 ${tileClass(k, n)}`} aria-label={`${tr(lang, 'Foto', 'Photo', 'Foto')} ${k + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={k === 0 ? `${p.name}, ${p.zone ? `${p.zone}, ` : ''}${p.city}` : ''} loading={k === 0 ? 'eager' : 'lazy'} className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]" />
            </button>
          ))}
        </div>
        {photos.length > 1 && (
          <button type="button" onClick={() => onOpen(0)} className="absolute bottom-3 right-3 inline-flex items-center gap-2 px-4 py-2 bg-card border-[1.5px] border-ink rounded-pill text-[13.5px] font-semibold shadow-hard-sm">
            <GridIcon className="w-4 h-4" />{allLabel}
          </button>
        )}
      </div>
    </div>
  );
}

function Lightbox({ photos, start, name, lang, onClose }) {
  const [i, setI] = useState(start);
  const n = photos.length;
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setI((x) => (x + 1) % n);
      if (e.key === 'ArrowLeft') setI((x) => (x - 1 + n) % n);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [n, onClose]);
  return (
    <div className="fixed inset-0 z-[650] bg-ink/95 text-paper flex flex-col" role="dialog" aria-modal="true" aria-label={tr(lang, 'Fotos', 'Photos', 'Fotos')}>
      <div className="flex items-center justify-between gap-3 px-4 md:px-6 h-14 flex-none">
        <div className="text-[14px] font-semibold truncate">{name} · {i + 1} / {n}</div>
        <button type="button" onClick={onClose} className="px-4 py-1.5 border border-paper/40 rounded-pill text-[13.5px] font-semibold">{tr(lang, 'Cerrar', 'Close', 'Fechar')}</button>
      </div>
      <div className="relative flex-1 min-h-0 flex items-center justify-center px-2 md:px-16">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photos[i]} alt={`${name} — ${tr(lang, 'foto', 'photo', 'foto')} ${i + 1}`} className="max-h-full max-w-full object-contain" />
        {n > 1 && (
          <>
            <button type="button" onClick={() => setI((i - 1 + n) % n)} aria-label={tr(lang, 'Foto anterior', 'Previous photo', 'Foto anterior')} className="absolute left-2 md:left-5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-paper/15 hover:bg-paper/25 text-[24px]">‹</button>
            <button type="button" onClick={() => setI((i + 1) % n)} aria-label={tr(lang, 'Foto siguiente', 'Next photo', 'Próxima foto')} className="absolute right-2 md:right-5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-paper/15 hover:bg-paper/25 text-[24px]">›</button>
          </>
        )}
      </div>
      {n > 1 && (
        <div className="flex-none flex gap-2 overflow-x-auto px-4 md:px-6 py-3 md:justify-center">
          {photos.map((src, k) => (
            <button key={src + k} type="button" onClick={() => setI(k)} aria-label={`${tr(lang, 'Foto', 'Photo', 'Foto')} ${k + 1}`} className={`flex-none w-16 h-12 overflow-hidden rounded-lg border-2 ${k === i ? 'border-paper' : 'border-transparent opacity-60 hover:opacity-100'}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" loading="lazy" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── right card: stage progress + key facts + links
function SummaryCard({ p, lang, delivery, directions }) {
  const d = p.developer;
  const at = Math.max(0, STAGE_ORDER.indexOf(p.stage));
  const beds = p.bedsMin == null ? null
    : p.bedsMin === p.bedsMax ? bedsLabel(lang, p.bedsMin)
      : `${p.bedsMin === 0 ? tr(lang, 'Mono', 'Studio', 'Studio') : p.bedsMin} – ${p.bedsMax}`;
  const facts = [
    p.totalUnits ? [tr(lang, 'Unidades', 'Units', 'Unidades'), String(p.totalUnits)] : null,
    p.floors ? [tr(lang, 'Pisos', 'Floors', 'Andares'), String(p.floors)] : null,
    beds ? [tr(lang, 'Dormitorios', 'Bedrooms', 'Quartos'), beds] : null,
  ].filter(Boolean);
  const links = [
    d?.website && [tr(lang, 'Sitio web', 'Website', 'Site'), d.website, GlobeIcon, 'website'],
    d?.instagram && ['Instagram', d.instagram, InstagramIcon, 'instagram'],
    d?.facebook && ['Facebook', d.facebook, FacebookIcon, 'facebook'],
    directions && [tr(lang, 'Cómo llegar', 'Directions', 'Como chegar'), directions, PinIcon, 'directions'],
  ].filter(Boolean);
  return (
    <div className="bg-card border-2 border-ink rounded-card shadow-hard p-5">
      <div className="text-[12px] uppercase tracking-label text-ink/45 font-semibold mb-2.5">{tr(lang, 'Etapa del proyecto', 'Project stage', 'Etapa do projeto')}</div>
      <ol className="grid grid-cols-3 gap-1.5 mb-3">
        {STAGE_ORDER.map((s, k) => (
          <li key={s} aria-current={k === at ? 'step' : undefined}>
            <div className={`h-[6px] rounded-full ${k <= at ? 'bg-ink' : 'bg-ink/12'}`} />
            <div className={`mt-1.5 text-[11.5px] leading-tight ${k === at ? 'font-bold text-ink' : 'text-ink/45'}`}>{tr(lang, STAGES[s].es, STAGES[s].en, STAGES[s].pt)}</div>
          </li>
        ))}
      </ol>
      <div className="text-[13.5px] text-ink/65 mb-4">{tr(lang, 'Entrega', 'Delivery', 'Entrega')}: <b className="text-ink">{delivery(p.delivery)}</b></div>

      <div className="border-t border-ink/10 pt-4">
        <div className="text-[12px] uppercase tracking-label text-ink/45 font-semibold">{tr(lang, 'Desde', 'From', 'A partir de')}</div>
        <div className="text-[28px] font-bold tracking-head leading-tight">{moneyShort(p.priceFrom, p.currency)}</div>
        {p.priceFrom != null && <div className="text-[12.5px] text-ink/50">{money(p.priceFrom, p.currency)}</div>}
      </div>

      {facts.length > 0 && (
        <dl className={`grid gap-2 mt-4 ${facts.length === 3 ? 'grid-cols-3' : facts.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {facts.map(([k, v]) => (
            <div key={k} className="bg-paper border border-ink/12 rounded-xl px-2.5 py-2 min-w-0">
              <dt className="text-[10.5px] uppercase tracking-label text-ink/45 font-semibold">{k}</dt>
              <dd className="text-[14.5px] font-bold truncate">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      {links.length > 0 && (
        <ul className="mt-4 pt-4 border-t border-ink/10 grid grid-cols-2 gap-x-3 gap-y-2.5">
          {links.map(([label, href, Icon, kind]) => (
            <li key={kind} className="min-w-0">
              <a href={href} target="_blank" rel="noopener noreferrer nofollow" onClick={() => track('project_link_click', { project_id: p.id, link: kind })}
                className="inline-flex items-center gap-2 text-[13.5px] font-semibold hover:underline max-w-full">
                <Icon className="w-[18px] h-[18px] flex-none text-ink/70" /><span className="truncate">{label}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── developer card: who builds it + the two ways to get in touch
function DeveloperCard({ p, lang, brochure, onContact }) {
  const d = p.developer;
  return (
    <div className="bg-card border-[1.5px] border-ink rounded-card p-5">
      {d && (
        <div className="flex items-center gap-3 mb-4">
          <DevLogo developer={d} size={48} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Link href={`/desarrolladores/${d.slug}`} className="text-[16px] font-bold truncate hover:underline">{d.brand}</Link>
              <span title={tr(lang, 'Desarrollador verificado por Casa-Libre', 'Developer verified by Casa-Libre', 'Incorporadora verificada pela Casa-Libre')} className="flex-none inline-flex items-center justify-center w-[18px] h-[18px] rounded-full bg-[#1f6b3a] text-white">
                <CheckIcon className="w-3 h-3" />
              </span>
            </div>
            <div className="text-[12.5px] text-ink/55">{tr(lang, 'Desarrollador verificado', 'Verified developer', 'Incorporadora verificada')}</div>
          </div>
        </div>
      )}
      {d?.founding && <div className="mb-4"><FoundingMark /></div>}
      <button type="button" onClick={() => onContact('whatsapp', 'card')} className="flex items-center justify-center gap-2 w-full h-[50px] bg-[#1f6b3a] text-white rounded-pill font-semibold text-[15.5px]">
        <WaIcon />{tr(lang, 'Escribir por WhatsApp', 'Message on WhatsApp', 'Mandar mensagem no WhatsApp')}
      </button>
      <button type="button" onClick={() => onContact('callback', 'card')} className="mt-2.5 w-full h-[46px] border border-ink rounded-pill font-semibold text-[14.5px] bg-card hover:bg-ink hover:text-paper transition-colors">
        {tr(lang, 'Prefiero que me contacten', 'I’d rather be contacted', 'Prefiro que entrem em contato')}
      </button>
      {p.brochure && (
        <a href={brochure} target="_blank" rel="noopener noreferrer" className="mt-2.5 flex items-center justify-center w-full h-[40px] text-[14px] font-semibold underline underline-offset-4">
          {tr(lang, 'Descargar brochure', 'Download brochure', 'Baixar folheto')}
        </a>
      )}
    </div>
  );
}

function About({ text, lang }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  const long = text.length > ABOUT_CLAMP;
  const shown = !long || open ? text : `${text.slice(0, ABOUT_CLAMP).replace(/\s+\S*$/, '')}…`;
  return (
    <section className="mb-10">
      <h2 className="text-[22px] md:text-[26px] font-bold tracking-head mb-3">{tr(lang, 'Sobre este proyecto', 'About this project', 'Sobre este projeto')}</h2>
      <p className="text-[16px] leading-relaxed text-ink/75 whitespace-pre-line max-w-[680px]">{shown}</p>
      {long && (
        <button type="button" onClick={() => setOpen(!open)} className="mt-2 text-[14px] font-semibold underline underline-offset-4">
          {open ? tr(lang, 'Ver menos', 'Show less', 'Ver menos') : tr(lang, 'Ver más', 'Show more', 'Ver mais')}
        </button>
      )}
    </section>
  );
}

// ── price list (the units the developer loaded); filters only when the list is long
function PriceList({ p, lang, onContact }) {
  const all = unitsOf(p);
  const avail = availableUnits(p).length;
  const [fType, setFType] = useState('');
  const [fBeds, setFBeds] = useState('');
  const [fAv, setFAv] = useState('');
  const types = useMemo(() => [...new Set(all.map((u) => u.type))], [all]);
  const beds = useMemo(() => [...new Set(all.map((u) => u.beds))].sort((a, b) => a - b), [all]);
  const rows = all.filter((u) => (!fType || u.type === fType) && (fBeds === '' || u.beds === Number(fBeds)) && (!fAv || u.availability === fAv));
  return (
    <section id="unidades" className="mb-10 scroll-mt-6">
      <h2 className="text-[22px] md:text-[26px] font-bold tracking-head mb-1">{tr(lang, 'Lista de precios', 'Price list', 'Tabela de preços')}</h2>
      <p className="text-[14px] text-ink/55 mb-4">{avail} {tr(lang, avail === 1 ? 'unidad disponible' : 'unidades disponibles', avail === 1 ? 'unit available' : 'units available', avail === 1 ? 'unidade disponível' : 'unidades disponíveis')}</p>
      {all.length > 6 && (
        <div className="grid grid-cols-3 gap-2.5 mb-4">
          <FilterSelect label={tr(lang, 'Tipo', 'Type', 'Tipo')} value={fType} onChange={setFType}>
            <option value="">{tr(lang, 'Todos', 'All', 'Todos')}</option>
            {types.map((t) => <option key={t} value={t}>{t}</option>)}
          </FilterSelect>
          <FilterSelect label={tr(lang, 'Dorm.', 'Beds', 'Quartos')} value={fBeds} onChange={setFBeds}>
            <option value="">{tr(lang, 'Todos', 'All', 'Todos')}</option>
            {beds.map((b) => <option key={b} value={b}>{b === 0 ? tr(lang, 'Mono', 'Studio', 'Studio') : b}</option>)}
          </FilterSelect>
          <FilterSelect label={tr(lang, 'Estado', 'Status', 'Status')} value={fAv} onChange={setFAv}>
            <option value="">{tr(lang, 'Todos', 'All', 'Todos')}</option>
            {Object.entries(AVAILABILITY).map(([k, a]) => <option key={k} value={k}>{tr(lang, a.es, a.en, a.pt)}</option>)}
          </FilterSelect>
        </div>
      )}
      <ul className="border-[1.5px] border-ink rounded-2xl bg-card divide-y divide-ink/10 overflow-hidden">
        {rows.length === 0 && <li className="p-5 text-[14px] text-ink/55">{tr(lang, 'No hay unidades con estos filtros.', 'No units match these filters.', 'Nenhuma unidade com esses filtros.')}</li>}
        {rows.map((u) => {
          const a = AVAILABILITY[u.availability];
          const open = u.availability === 'available';
          return (
            <li key={u.id} className={`p-3.5 sm:p-4 flex flex-wrap items-center gap-x-4 gap-y-2 ${open ? '' : 'bg-paper/60'}`}>
              <div className="min-w-0 flex-1 basis-[180px]">
                <div className="text-[15px] font-bold">{u.type} · {bedsLabel(lang, u.beds)}</div>
                <div className="text-[12.5px] text-ink/55">{u.m2 ? `${u.m2} m² · ` : ''}{u.baths} {tr(lang, u.baths === 1 ? 'baño' : 'baños', u.baths === 1 ? 'bath' : 'baths', u.baths === 1 ? 'banheiro' : 'banheiros')}{u.label ? ` · ${u.label}` : ''}</div>
              </div>
              <div className="text-[15px] font-bold whitespace-nowrap">{money(u.price, u.currency)}</div>
              <div className={`text-[12.5px] font-semibold w-[84px] ${AV_TONE[u.availability]}`}>{tr(lang, a.es, a.en, a.pt)}</div>
              <div className="flex gap-2 ml-auto">
                {u.availability !== 'sold' && <Link href={`/propiedad/${u.listingId}`} className="px-3.5 py-1.5 border border-ink rounded-pill text-[13px] font-semibold">{tr(lang, 'Ver', 'View', 'Ver')}</Link>}
                {open && (
                  <button type="button" onClick={() => onContact('whatsapp', 'unit', u)} aria-label={`WhatsApp ${u.label || u.type}`} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1f6b3a] text-white rounded-pill text-[13px] font-semibold">
                    <WaIcon className="w-3.5 h-3.5" />WhatsApp
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function osmEmbed(lat, lng) {
  const bbox = [lng - 0.012, lat - 0.008, lng + 0.012, lat + 0.008].map((v) => v.toFixed(4)).join(',');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lng}`;
}

// ── small icons
const svg = (className, children) => <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
function CheckIcon({ className = 'w-4 h-4' }) { return svg(className, <path d="M20 6 9 17l-5-5" />); }
function GridIcon({ className }) { return svg(className, <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>); }
function GlobeIcon({ className }) { return svg(className, <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>); }
function InstagramIcon({ className }) { return svg(className, <><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r=".6" fill="currentColor" /></>); }
function FacebookIcon({ className }) { return svg(className, <path d="M15 3h-2.5A3.5 3.5 0 0 0 9 6.5V9H7v3.5h2V21h3.5v-8.5H15l.5-3.5h-3V7a1 1 0 0 1 1-1H15z" />); }
function PinIcon({ className }) { return svg(className, <><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></>); }
