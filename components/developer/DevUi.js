'use client';
// Shared bits for the developer area in Mi cuenta (Developer Packages, Phase 1, sample data only).
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { tr, localeFor } from '@/lib/i18n';
import { SAMPLE_NOTE, PROJECTS, ME } from '@/lib/devPackagesMock';

export const card = 'bg-card border border-ink/15 rounded-card';
export const btnPrimary = 'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-pill bg-ink text-paper text-[14px] font-semibold shadow-hard-soft disabled:opacity-40 disabled:shadow-none';
export const btnGhost = 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-pill border border-ink/25 text-[13px] font-semibold text-ink hover:bg-ink/5 disabled:opacity-40';
export const input = 'w-full rounded-input border border-ink/20 bg-card px-3.5 py-2.5 text-[14px] outline-none focus:border-ink';
export const label = 'block text-[13px] font-semibold mb-1.5';
export const eyebrow = 'font-mono text-[11px] uppercase tracking-label text-ink/45';

// Sample approval state per project (no DB yet): everything is live except p4, which is in review.
export const REVIEW = { p4: 'review' };
export const myProjects = () => PROJECTS.filter((p) => p.developerId === ME.developer.id);

export const fmtDate = (lang, iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  try { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d || 1).toLocaleDateString(localeFor(lang, 'es-PY'), opts); } catch { return iso; }
};

export function SampleNote({ lang }) {
  return (
    <div className="mb-5 rounded-input border border-dashed border-ink/25 bg-bone px-3.5 py-2 text-[12px] text-ink/60">
      {tr(lang, SAMPLE_NOTE, 'Sample data: test screen, not connected to the database yet.', 'Dados de exemplo: tela de teste, ainda sem conexão com o banco de dados.')}
    </div>
  );
}

export function DevSubNav({ lang }) {
  const path = usePathname() || '';
  const items = [
    ['/cuenta/desarrollador', tr(lang, 'Resumen', 'Overview', 'Resumo')],
    ['/cuenta/desarrollador/proyectos', tr(lang, 'Mis proyectos', 'My projects', 'Meus projetos')],
    ['/cuenta/desarrollador/plan', tr(lang, 'Plan y pago', 'Plan & payment', 'Plano e pagamento')],
    ['/cuenta/desarrollador/facturacion', tr(lang, 'Facturación', 'Billing', 'Faturamento')],
  ];
  return (
    <nav className="-mx-5 md:mx-0 px-5 md:px-0 mb-7 overflow-x-auto">
      <div className="flex gap-2 w-max">
        {items.map(([href, text]) => {
          const on = href === '/cuenta/desarrollador' ? path === href : path.startsWith(href);
          return <Link key={href} href={href} className={`px-4 py-2 rounded-pill text-[13px] font-semibold whitespace-nowrap border ${on ? 'bg-ink text-paper border-ink' : 'border-ink/20 text-ink/70 hover:bg-ink/5'}`}>{text}</Link>;
        })}
      </div>
    </nav>
  );
}

export function Pill({ tone = 'neutral', children }) {
  const tones = { neutral: 'bg-ink/[.06] text-ink/70', ok: 'bg-[#e3efe6] text-[#24533a]', warn: 'bg-[#f6ead2] text-[#7a5413]', bad: 'bg-[#f5dfdc] text-[#8a2c22]', dark: 'bg-ink text-paper' };
  return <span className={`inline-flex items-center px-2.5 py-0.5 rounded-pill text-[11px] font-semibold whitespace-nowrap ${tones[tone]}`}>{children}</span>;
}

export function ReviewPill({ lang, id, status }) {
  const s = status || REVIEW[id] || 'published';
  return s === 'review' ? <Pill tone="warn">{tr(lang, 'En revisión', 'In review', 'Em revisão')}</Pill> : <Pill tone="ok">{tr(lang, 'Publicado', 'Live', 'Publicado')}</Pill>;
}

export function PageHead({ title, sub, action }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[clamp(24px,4vw,32px)] font-bold tracking-display leading-tight">{title}</h1>
        {sub && <p className="text-[14px] text-ink/55 mt-1">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Modal({ open, onClose, children }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[120] bg-ink/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-4" onClick={onClose}>
      <div className={`${card} w-full max-w-md p-6 shadow-hard`} onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

