'use client';
// Developer Packages tags on ordinary listing cards: "Patrocinado" (zone top 3 of a Destacado
// project) and "Nuevo Proyecto" (a unit of a live project). Both come from the server already
// filtered by the country switch (lib/devpack/data.js decorateSearch).
import { tr } from '@/lib/i18n';

export function NewProjectTag({ lang, className = '' }) {
  return <span className={`inline-block text-[10.5px] font-bold uppercase tracking-label px-2 py-0.5 rounded-pill bg-ink text-paper ${className}`}>{tr(lang, 'Nuevo Proyecto', 'New Development', 'Novo Projeto')}</span>;
}
export function SponsoredPill({ lang, className = '' }) {
  return <span className={`inline-block text-[10.5px] font-semibold uppercase tracking-label px-2 py-0.5 rounded-pill bg-card border border-ink/30 text-ink/70 ${className}`}>{tr(lang, 'Patrocinado', 'Sponsored', 'Patrocinado')}</span>;
}

export default function ListingTags({ l, lang, className = 'mt-2' }) {
  if (!l?.sponsored && !l?.newProject) return null;
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`} data-testid="devpack-tags">
      {l.sponsored && <SponsoredPill lang={lang} />}
      {l.newProject && <NewProjectTag lang={lang} />}
      {l.newProject?.projectName && <span className="text-[11.5px] text-ink/55 truncate">{l.newProject.projectName}</span>}
    </div>
  );
}
