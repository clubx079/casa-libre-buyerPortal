'use client';
// A development in the property search (Type "Proyectos en desarrollo", lib/devpack/projectSearch.js):
// the list card, the map pin label and the map pop-up. Opens the project's own page.
import Link from 'next/link';
import { tr } from '@/lib/i18n';
import { STAGES, money, moneyShort, deliveryLabel } from '@/lib/devpack/view';

const LOCALE = { es: 'es-PY', en: 'en-US', pt: 'pt-BR' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const projectBadge = (lang) => tr(lang, 'Proyecto', 'Development', 'Lançamento');
// Roland: sponsored items are always labelled "Patrocinado" ("Sponsored" in EN): the top 3 of a neighbourhood search
export const sponsoredLabel = (lang) => tr(lang, 'Patrocinado', 'Sponsored', 'Patrocinado');
const SponsoredPill = ({ lang, className = '' }) => <span className={`inline-block text-[10.5px] font-semibold uppercase tracking-label px-2 py-0.5 rounded-pill bg-card border border-ink/25 text-ink/70 ${className}`}>{sponsoredLabel(lang)}</span>;
export const projectPrice = (l, lang) => (l.priceFrom != null ? `${tr(lang, 'Desde', 'From', 'A partir de')} ${money(l.priceFrom, l.currency)}` : tr(lang, 'Consultar precio', 'Ask for the price', 'Consultar preço'));
export const projectPill = (l) => (l.priceFrom != null ? moneyShort(l.priceFrom, l.currency) : 'Proyecto');
export function projectMeta(l, lang) {
  const parts = [STAGES[l.stage]?.[lang] || STAGES[l.stage]?.es || null];
  if (l.bedsMin != null && l.bedsMax != null && l.bedsMax > 0) parts.push(`${l.bedsMin === l.bedsMax ? l.bedsMax : `${l.bedsMin}–${l.bedsMax}`} ${tr(lang, 'dorm.', 'bed', 'dorm.')}`);
  if (l.totalUnits) parts.push(`${l.totalUnits} ${tr(lang, 'unidades', 'units', 'unidades')}`);
  if (l.delivery) parts.push(`${tr(lang, 'Entrega', 'Delivery', 'Entrega')} ${deliveryLabel(l.delivery, LOCALE[lang] || 'es-PY')}`);
  return parts.filter(Boolean).join(' · ');
}
const place = (l) => [l.neighborhood, l.city].filter(Boolean).join(', ');

export function projectPopupHtml(l, lang) {
  const img = l.image
    ? `<img src="${esc(l.image)}" alt="" style="width:100%;height:118px;object-fit:cover;display:block" onerror="this.style.display='none'"/>`
    : '';
  return `<a href="${esc(l.href)}" target="_blank" rel="noopener noreferrer" style="display:block;width:220px;text-decoration:none;color:#111">
    ${img}
    <div style="padding:9px 11px 10px">
      <div style="font:600 10px 'IBM Plex Mono',monospace;text-transform:uppercase;letter-spacing:.04em;color:rgba(17,17,17,.55)">${esc(projectBadge(lang))}${l.sponsored ? ` · ${esc(sponsoredLabel(lang))}` : ''}</div>
      <div style="font:700 15px 'Space Grotesk',sans-serif;margin-top:2px">${esc(l.name)}</div>
      <div style="font:600 13px 'Space Grotesk',sans-serif;margin-top:2px">${esc(projectPrice(l, lang))}</div>
      <div style="font:400 11px 'Space Grotesk',sans-serif;color:rgba(17,17,17,.55);margin-top:2px">${esc([place(l), projectMeta(l, lang)].filter(Boolean).join(' · '))}</div>
    </div></a>`;
}

export default function ProjectSearchCard({ l, lang, hot = false, onEnter, onLeave, onOpen }) {
  return (
    <Link
      href={l.href} target="_blank" rel="noopener noreferrer"
      onMouseEnter={onEnter} onMouseLeave={onLeave} onClick={onOpen}
      className={`relative flex items-stretch shrink-0 min-h-[120px] bg-card border rounded-[18px] overflow-hidden transition-all ${hot ? 'border-ink -translate-y-0.5 shadow-hard-sm' : 'border-ink/15'}`}
    >
      <div className="relative w-[150px] max-[560px]:w-[110px] shrink-0 cl-hatch overflow-hidden flex items-center justify-center">
        {l.image
          ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={l.image} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
          : <span className="font-mono text-[10px] text-ink/45 text-center px-2">{l.name}</span>}
        <span className="absolute top-2 left-2 text-[10px] font-semibold bg-ink text-paper px-2.5 py-1 rounded-pill z-10">{projectBadge(lang)}</span>
      </div>
      <div className="flex-1 min-w-0 pt-3.5 pb-4 px-4">
        {l.sponsored && <SponsoredPill lang={lang} className="mb-1" />}
        <div className="text-[17px] font-bold tracking-[-0.02em] line-clamp-1">{l.name}</div>
        <div className="text-[14px] font-semibold mt-[2px] whitespace-nowrap">{projectPrice(l, lang)}</div>
        {place(l) && <div className="text-[13px] font-medium text-ink/70 mt-[3px] line-clamp-1">{place(l)}</div>}
        <div className="text-[12px] text-ink/55 mt-[3px] line-clamp-1">{projectMeta(l, lang)}</div>
        {l.developer && <div className="text-[11.5px] font-medium text-ink/50 mt-1.5 line-clamp-1">{tr(lang, 'Por', 'By', 'Por')} {l.developer}</div>}
      </div>
    </Link>
  );
}

// Phone version (big photo on top, like the phone listing cards)
export function ProjectSearchCardMobile({ l, lang, onOpen }) {
  return (
    <Link href={l.href} target="_blank" rel="noopener noreferrer" onClick={onOpen} className="block bg-card rounded-[18px] overflow-hidden border border-ink/12">
      <div className="relative h-[220px] cl-hatch">
        {l.image && /* eslint-disable-next-line @next/next/no-img-element */ <img src={l.image} alt="" loading="lazy" className="w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
        <span className="absolute top-3 left-3 text-[12px] font-semibold bg-ink text-paper px-3 py-1.5 rounded-pill">{projectBadge(lang)}</span>
      </div>
      <div className="px-4 pt-3.5 pb-4">
        {l.sponsored && <SponsoredPill lang={lang} className="mb-1.5" />}
        <div className="text-[21px] font-bold tracking-[-0.02em] line-clamp-1">{l.name}</div>
        <div className="text-[15px] font-semibold mt-0.5">{projectPrice(l, lang)}</div>
        {place(l) && <div className="text-[13.5px] font-medium text-ink/70 mt-1 line-clamp-1">{place(l)}</div>}
        <div className="text-[13px] text-ink/55 mt-0.5 line-clamp-1">{projectMeta(l, lang)}</div>
        {l.developer && <div className="text-[12px] font-medium text-ink/50 mt-1.5 line-clamp-1">{tr(lang, 'Por', 'By', 'Por')} {l.developer}</div>}
      </div>
    </Link>
  );
}
