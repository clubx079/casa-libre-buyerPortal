'use client';
// Shared bits for the developer area in Mi cuenta (Developer Packages): styles, the sub-nav, and
// useDeveloper() — the signed-in developer's state from GET /api/developer.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { tr, localeFor } from '@/lib/i18n';

// One fetch per page; reload() after an action.
export function useDeveloper() {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/developer', { cache: 'no-store', credentials: 'same-origin' });
      const j = await r.json().catch(() => ({}));
      setState({ loading: false, data: r.ok ? j : null, error: r.ok ? null : j.error || `http_${r.status}` });
    } catch { setState({ loading: false, data: null, error: 'network' }); }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

// fetch JSON helper for the area's actions → { ok, status, ...body }
export async function api(path, { method = 'GET', body, form } = {}) {
  try {
    const r = await fetch(path, { method, credentials: 'same-origin', ...(form ? { body: form } : body !== undefined ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, ...j };
  } catch { return { ok: false, status: 0, error: 'network' }; }
}

export const ERR = (lang, code, x = {}) => ({
  missing_fields: tr(lang, 'Faltan datos obligatorios.', 'Required details are missing.', 'Faltam dados obrigatórios.'),
  not_approved: tr(lang, 'Tu cuenta de desarrollador todavía no está aprobada.', 'Your developer account is not approved yet.', 'Sua conta ainda não foi aprovada.'),
  no_plan: tr(lang, 'Primero elegí un plan.', 'Choose a plan first.', 'Primeiro escolha um plano.'),
  project_limit: tr(lang, `Llegaste al límite de ${x.limit} proyectos de tu plan.`, `You reached your plan's ${x.limit}-project limit.`, `Você atingiu o limite de ${x.limit} projetos do seu plano.`),
  unit_limit: tr(lang, `Tu plan permite ${x.limit} unidades por proyecto (te quedan ${x.left}).`, `Your plan allows ${x.limit} units per project (${x.left} left).`, `Seu plano permite ${x.limit} unidades por projeto (restam ${x.left}).`),
  invalid: tr(lang, `Revisá: ${(x.fields || []).join(', ')}.`, `Check: ${(x.fields || []).join(', ')}.`, `Verifique: ${(x.fields || []).join(', ')}.`),
  incomplete: tr(lang, `Falta: ${(x.missing || []).join(', ')}.`, `Missing: ${(x.missing || []).join(', ')}.`, `Falta: ${(x.missing || []).join(', ')}.`),
  bad_type: tr(lang, 'Ese tipo de archivo no se acepta.', 'That file type is not accepted.', 'Esse tipo de arquivo não é aceito.'),
  too_big: tr(lang, 'El archivo es demasiado grande.', 'The file is too large.', 'O arquivo é grande demais.'),
  min_term: tr(lang, 'Todavía no termina tu plazo mínimo.', 'Your minimum term has not ended yet.', 'Seu prazo mínimo ainda não terminou.'),
  zone_required: tr(lang, 'Elegí la zona patrocinada.', 'Choose the sponsored zone.', 'Escolha a zona patrocinada.'),
  network: tr(lang, 'Sin conexión. Probá de nuevo.', 'No connection. Try again.', 'Sem conexão. Tente de novo.'),
}[code] || tr(lang, 'Algo salió mal. Probá de nuevo.', 'Something went wrong. Try again.', 'Algo deu errado. Tente de novo.'));

export const card = 'bg-card border border-ink/15 rounded-card';
export const btnPrimary = 'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-pill bg-ink text-paper text-[14px] font-semibold shadow-hard-soft disabled:opacity-40 disabled:shadow-none';
export const btnGhost = 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-pill border border-ink/25 text-[13px] font-semibold text-ink hover:bg-ink/5 disabled:opacity-40';
export const input = 'w-full rounded-input border border-ink/20 bg-card px-3.5 py-2.5 text-[14px] outline-none focus:border-ink';
export const label = 'block text-[13px] font-semibold mb-1.5';
export const eyebrow = 'font-mono text-[11px] uppercase tracking-label text-ink/45';

export const fmtDate = (lang, iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  if (!iso) return '—';
  try { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d || 1).toLocaleDateString(localeFor(lang, 'es-PY'), opts); } catch { return iso; }
};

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

// A project's review state for the developer.
export function ReviewPill({ lang, status }) {
  const m = {
    draft: ['neutral', tr(lang, 'Borrador', 'Draft', 'Rascunho')],
    pending_review: ['warn', tr(lang, 'En revisión', 'In review', 'Em revisão')],
    approved: ['ok', tr(lang, 'Publicado', 'Live', 'Publicado')],
    rejected: ['bad', tr(lang, 'Rechazado', 'Rejected', 'Rejeitado')],
    suspended: ['bad', tr(lang, 'Suspendido', 'Suspended', 'Suspenso')],
  }[status] || ['neutral', status];
  return <Pill tone={m[0]}>{m[1]}</Pill>;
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

