'use client';
// Desktop "Filters" button (the sliders icon) + its drop-down panel — Roland, meeting 2026-12-02:
// "that little filter button that drops down and you can see like tons of different filters".
// Options: lib/moreFilters.js (same list as the phone's Filters sheet). Same pills as the search bar.
import { useEffect, useRef, useState } from 'react';
import { MORE_DEFAULTS, MORE_OPTIONS, optLabel, txt, moreCount } from '@/lib/moreFilters';

export const SlidersIcon = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="18" x2="20" y2="18" />
    <circle cx="9" cy="6" r="2.2" fill="var(--paper, #fff)" /><circle cx="15" cy="12" r="2.2" fill="var(--paper, #fff)" /><circle cx="7" cy="18" r="2.2" fill="var(--paper, #fff)" />
  </svg>
);

const pill = (on) => `px-3.5 py-[7px] rounded-pill text-[13px] font-medium border ${on ? 'bg-ink text-paper border-ink' : 'bg-card border-ink/30 hover:border-ink'}`;
const Head = ({ children }) => <div className="font-mono text-[11px] tracking-[.08em] uppercase text-ink/50 mt-4 mb-2 first:mt-0">{children}</div>;

// value = { …MORE_DEFAULTS }, onChange(next) · projects = the Type is New developments
// height / setHeight / zoning = the Asunción zoning filter (moved here from the bar)
export default function MoreFilters({ lang, value = MORE_DEFAULTS, onChange, projects = false, height = 'all', setHeight, zoning = null, count: resultCount = null }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const m = value;
  const n = moreCount(m, { projects, height });
  const set = (k, v) => onChange({ ...m, [k]: v });

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [open]);

  const Row = ({ k }) => (
    <div className="flex flex-wrap gap-2">
      {MORE_OPTIONS[k].map((o) => <button key={o[0]} type="button" onClick={() => set(k, o[0])} className={pill(m[k] === o[0])}>{optLabel(o, lang)}</button>)}
    </div>
  );
  const Toggle = ({ k, label }) => (
    <button type="button" onClick={() => set(k, !m[k])} aria-pressed={!!m[k]} className="flex items-center justify-between gap-3 w-full py-2 text-left">
      <span className="text-[14px] font-medium">{label}</span>
      <span className={`relative w-10 h-6 rounded-pill border transition-colors ${m[k] ? 'bg-ink border-ink' : 'bg-card border-ink/30'}`}>
        <span className={`absolute top-[3px] w-4 h-4 rounded-full transition-all ${m[k] ? 'left-[20px] bg-paper' : 'left-[3px] bg-ink/40'}`} />
      </span>
    </button>
  );

  const clear = () => { onChange({ ...MORE_DEFAULTS }); setHeight?.('all'); };

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className={`inline-flex items-center gap-2 px-4 py-2 rounded-pill text-[13px] font-semibold border ${n ? 'bg-ink text-paper border-ink' : 'bg-card border-ink/30 hover:border-ink'}`}>
        <SlidersIcon /> {txt('button', lang)}
        {n ? <span className="min-w-[18px] h-[18px] rounded-full bg-paper text-ink flex items-center justify-center px-1 font-mono text-[10.5px]">{n}</span> : null}
      </button>
      {open && (
        <div className="absolute right-0 top-[calc(100%+8px)] z-[500] w-[400px] max-h-[70vh] flex flex-col bg-card border-[1.5px] border-ink rounded-[18px] shadow-[5px_4px_0_#111]">
          <div className="px-5 pt-4 pb-2 text-[17px] font-bold tracking-head">{txt('title', lang)}</div>
          <div className="px-5 pb-4 overflow-y-auto">
            {projects ? (
              <>
                <Head>{txt('stage', lang)}</Head><Row k="stage" />
                <Head>{txt('delivery', lang)}</Head><Row k="delivery" />
              </>
            ) : (
              <>
                <div className="border-b border-ink/12 pb-2 mb-1">
                  <Toggle k="verified" label={txt('verified', lang)} />
                  <Toggle k="photos" label={txt('photos', lang)} />
                </div>
                <Head>{txt('baths', lang)}</Head><Row k="baths" />
                <Head>{txt('parking', lang)}</Head><Row k="parking" />
                <Head>{txt('size', lang)}</Head><Row k="size" />
                <Head>{txt('days', lang)}</Head><Row k="days" />
                <Head>{txt('seller', lang)}</Head><Row k="seller" />
                {zoning && (
                  <>
                    <Head>{txt('zoning', lang)}</Head>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => setHeight('all')} className={pill(height === 'all')}>{txt('any', lang)}</button>
                      {zoning.map((c) => <button key={c.id} type="button" onClick={() => setHeight(c.id)} className={pill(height === c.id)}>{c[lang] || c.es}</button>)}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
          <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-ink/12">
            <button type="button" onClick={clear} className="text-[13px] font-semibold underline underline-offset-2 decoration-ink/30 hover:decoration-ink">{txt('clear', lang)}</button>
            <button type="button" onClick={() => setOpen(false)} className="px-5 py-2.5 rounded-pill bg-ink text-paper text-[13px] font-semibold">
              {txt('show', lang)}{resultCount != null ? ` (${Number(resultCount).toLocaleString(lang === 'en' ? 'en-US' : 'es-PY')})` : ''}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
