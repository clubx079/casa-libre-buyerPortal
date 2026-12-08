'use client';
// A project's units, used by the units page (/cuenta/desarrollador/proyectos/[id]/unidades) and the
// project wizard's "Units" step. Each unit is a normal listing. Availability is editable inline
// (sold -> the listing leaves search and the map at once), "Add unit" adds one, and a spreadsheet
// (CSV) is parsed in the browser (lib/devCsv.js), previewed with row errors and imported
// (POST /api/developer/projects/<id>/units). The plan's unit limit applies.
//   onChange(units) — called with the unit rows after every load / change.
import { useEffect, useState } from 'react';
import { tr } from '@/lib/i18n';
import { AVAILABILITY, money } from '@/lib/devpack/view';
import { parseUnitsCsv, csvTemplateHref, CSV_COLUMNS } from '@/lib/devCsv';
import { card, btnPrimary, btnGhost, eyebrow, input, label, api, ERR, wordList } from '@/components/developer/DevUi';
import LoadingDots from '@/components/LoadingDots';
import { COUNTRY } from '@/lib/country';
import { unitCap } from '@/lib/devpack/core';

// Unit types (owner 2026-12-07: a dropdown, not free text)
export const UNIT_TYPES = ['Departamento', 'Monoambiente', 'Dúplex', 'Penthouse', 'Casa', 'Oficina', 'Local comercial', 'Cochera'];
// Price in the local currency by default (Roland: "unit prices stay in local currency"), US$ can be
// picked; the other currency is shown under the field (owner 2026-12-07)
const LOCAL = COUNTRY.currencyCode || 'PYG';
const CURRENCIES = LOCAL === 'USD' ? ['USD'] : [LOCAL, 'USD'];
// studio = its own tick box (owner 2026-12-08), not "0 bedrooms" typed into the bedrooms box
const EMPTY = { label: '', type: 'Departamento', studio: false, beds: '1', baths: '1', m2: '', price: '', currency: LOCAL, availability: 'available' };
const digitsOnly = (s) => Number(String(s || '').replace(/\D/g, '')) || 0;
// the typed price in the other currency, or ''
export function otherCurrency(price, currency, local, perUsd) {
  if (!(price > 0) || !(perUsd > 0) || local === 'USD') return '';
  return currency === 'USD' ? money(price * perUsd, local) : money(price / perUsd, 'USD');
}
const toView = (r) => ({ id: r.id, label: r.unit_label, type: r.property_type, beds: r.bedrooms, baths: Number(r.bathrooms), m2: Number(r.covered_area), price: Number(r.price), currency: r.currency, availability: r.unit_availability, listed: r.admin_status === 'active' });
const cell = 'px-3 py-2.5 whitespace-nowrap';
// One clean box for every dropdown (Roland 2026-12-07: the availability box looked doubled — the
// browser's own select frame was drawn inside ours): no native frame, our own chevron, one width.
const SELECT = 'cl-select appearance-none pr-8';
// the shared input class is w-full; a fixed-width box beside another must drop it, or it takes the
// whole row and squeezes its neighbour to a sliver (2026-12-08: price amount box vanished)
const inputFixed = input.replace('w-full ', '');
const small = `${SELECT} block rounded-[10px] border border-ink/20 bg-card pl-2.5 py-1.5 text-[13px] leading-5 outline-none focus:border-ink`;

export default function ProjectUnits({ lang, project, plan, onChange }) {
  const [units, setUnits] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState(null);
  const [badNew, setBadNew] = useState([]);   // fields of the new unit to fix (highlighted)
  const [csv, setCsv] = useState(null); // { name, error, rows }
  const [flash, setFlash] = useState('');
  const [perUsd, setPerUsd] = useState(null);
  useEffect(() => { fetch('/api/developer/fx').then((r) => (r.ok ? r.json() : null)).then((j) => setPerUsd(j?.perUsd || null)).catch(() => {}); }, []);
  const load = async () => {
    const r = await api(`/api/developer/projects/${project.id}`);
    const rows = r.ok ? r.units || [] : [];
    setUnits(rows.map(toView)); setLoaded(true);
    onChange?.(rows);
  };
  useEffect(() => { load(); }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!loaded) return <LoadingDots block />;

  const maxUnits = unitCap(plan);              // Infinity = unlimited (Destacado / Lanzamiento)
  const unlimited = maxUnits === Infinity;
  const room = maxUnits - units.length;
  const avLabel = (k) => AVAILABILITY[k][lang] || AVAILABILITY[k].es;
  const post = async (list) => {
    setErr('');
    const r = await api(`/api/developer/projects/${project.id}/units`, { method: 'POST', body: { units: list } });
    if (!r.ok) {
      const fields = (r.rows || []).flatMap((x) => x.errors);
      if (r.error === 'invalid_units') setBadNew(fields);
      setErr(r.error === 'invalid_units' ? ERR(lang, 'invalid', { fields }) : ERR(lang, r.error, r));
      return false;
    }
    await load(); return r.created.length;
  };
  const saveNew = async () => {
    const u = { label: adding.label.trim(), type: adding.type.trim(), beds: adding.studio ? 0 : Number(adding.beds), baths: Number(adding.baths), m2: Number(String(adding.m2).replace(',', '.')), price: digitsOnly(adding.price), currency: adding.currency || LOCAL, availability: adding.availability };
    if (room <= 0) { setErr(ERR(lang, 'unit_limit', { limit: maxUnits, left: 0 })); return; }
    const bad = [];
    if (!u.type) bad.push('tipo');
    if (!adding.studio && (String(adding.beds).trim() === '' || !Number.isInteger(u.beds) || u.beds < 1 || u.beds > 20)) bad.push('dormitorios');
    if (!Number.isInteger(u.baths) || u.baths < 1 || u.baths > 20) bad.push('baños');
    if (!(u.m2 > 0 && u.m2 < 100000)) bad.push('m2');
    if (!(u.price > 0)) bad.push('precio');
    setBadNew(bad);
    if (bad.length) { setErr(ERR(lang, 'invalid', { fields: bad })); return; }
    if (await post([u])) { setAdding(null); setBadNew([]); setErr(''); setFlash(tr(lang, 'Unidad agregada.', 'Unit added.', 'Unidade adicionada.')); }
  };
  const setAvailability = async (u, availability) => {
    const r = await api(`/api/developer/units/${u.id}`, { method: 'PATCH', body: { availability } });
    if (!r.ok) { setErr(ERR(lang, r.error, r)); return; }
    setUnits(units.map((x) => (x.id === u.id ? { ...x, availability, listed: r.listed } : x)));
    setFlash(availability === 'sold' ? tr(lang, 'Marcada como vendida: ya no aparece en el buscador ni en el mapa.', 'Marked sold: it no longer shows in search or on the map.', 'Marcada como vendida: não aparece mais na busca nem no mapa.') : tr(lang, 'Guardado.', 'Saved.', 'Salvo.'));
  };
  const removeUnit = async (u) => {
    if (!window.confirm(tr(lang, '¿Borrar esta unidad?', 'Delete this unit?', 'Excluir esta unidade?'))) return;
    const r = await api(`/api/developer/units/${u.id}`, { method: 'DELETE' });
    if (r.ok) await load(); else setErr(ERR(lang, r.error, r));
  };

  const readCsv = (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    file.text().then((text) => setCsv({ name: file.name, ...parseUnitsCsv(text) }));
  };
  const goodRows = csv?.rows?.filter((r) => !r.errors.length) || [];
  const importN = Math.min(goodRows.length, Math.max(0, room));
  const doImport = async () => {
    const n = await post(goodRows.slice(0, importN).map((r) => r.unit));
    if (n) { setFlash(tr(lang, `${n} unidades importadas.`, `${n} units imported.`, `${n} unidades importadas.`)); setCsv(null); }
  };

  return (
    <div>
      <p className="mb-3 text-[13px] text-ink/55">{unlimited
        ? tr(lang, `${units.length} unidades · unidades ilimitadas en tu plan ${plan?.name || ''}`, `${units.length} units · unlimited units on your ${plan?.name || ''} plan`, `${units.length} unidades · unidades ilimitadas no seu plano ${plan?.name || ''}`)
        : tr(lang, `${units.length} de ${maxUnits} unidades por proyecto en tu plan ${plan?.name || ''}`, `${units.length} of ${maxUnits} units per project on your ${plan?.name || ''} plan`, `${units.length} de ${maxUnits} unidades por projeto no seu plano ${plan?.name || ''}`)}</p>
      {flash && <div className="mb-4 rounded-input bg-[#e3efe6] text-[#24533a] px-3.5 py-2 text-[13px]">{flash}</div>}
      {err && <div className="mb-4 rounded-input bg-[#f5dfdc] text-[#8a2c22] px-3.5 py-2 text-[13px]">{err}</div>}

      {/* Units table: scrolls inside its own box on small screens */}
      <div className={`${card} overflow-hidden mb-5`}>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] min-w-[640px]">
            <thead className="bg-bone text-left text-ink/55">
              <tr>{[tr(lang, 'Tipo', 'Type', 'Tipo'), tr(lang, 'Dorm.', 'Beds', 'Quartos'), tr(lang, 'Baños', 'Baths', 'Banheiros'), 'm²', tr(lang, 'Precio', 'Price', 'Preço'), tr(lang, 'Disponibilidad', 'Availability', 'Disponibilidade'), ''].map((h, i) => <th key={i} className={`${cell} font-semibold`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {units.map((u) => (
                <tr key={u.id} className="border-t border-ink/10">
                  <td className={cell}><div className="font-semibold">{u.label ? `${u.label} · ` : ''}{u.type}</div><div className="text-[11px] text-ink/45">{u.listed ? <a href={`/propiedad/${u.id}`} target="_blank" rel="noopener noreferrer" className="underline">{tr(lang, 'ver aviso', 'view listing', 'ver anúncio')}</a> : tr(lang, 'no publicado', 'not listed', 'não publicado')}</div></td>
                  <td className={cell}>{u.beds === 0 ? tr(lang, 'Mono', 'Studio', 'Studio') : u.beds}</td>
                  <td className={cell}>{u.baths}</td>
                  <td className={cell}>{u.m2}</td>
                  <td className={cell}>{money(u.price, u.currency)}</td>
                  <td className={cell}>
                    <select value={u.availability} onChange={(e) => setAvailability(u, e.target.value)} className={`${small} w-[140px]`} aria-label={tr(lang, 'Disponibilidad', 'Availability', 'Disponibilidade')}>
                      {Object.keys(AVAILABILITY).map((k) => <option key={k} value={k}>{avLabel(k)}</option>)}
                    </select>
                  </td>
                  <td className={cell}><button onClick={() => removeUnit(u)} aria-label={tr(lang, 'Borrar', 'Delete', 'Excluir')} className="w-7 h-7 rounded-pill text-ink/40 hover:bg-ink/5">×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {units.length === 0 && !adding && <p className="px-4 py-4 border-t border-ink/10 text-[13px] text-ink/50">{tr(lang, 'Todavía no hay unidades.', 'No units yet.', 'Ainda não há unidades.')}</p>}
        {adding && (
          <div className="px-4 py-4 border-t border-ink/10 bg-bone/60">
            <div className="font-semibold text-[14px] mb-3">{tr(lang, 'Nueva unidad', 'New unit', 'Nova unidade')}</div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                ['label', tr(lang, 'Unidad (opcional)', 'Unit (optional)', 'Unidade (opcional)'), { placeholder: 'A-101' }],
                ['type', tr(lang, 'Tipo', 'Type', 'Tipo'), { options: UNIT_TYPES, bad: 'tipo' }],
                ['beds', tr(lang, 'Dormitorios', 'Bedrooms', 'Quartos'), { inputMode: 'numeric', bad: 'dormitorios' }],
                ['baths', tr(lang, 'Baños', 'Bathrooms', 'Banheiros'), { inputMode: 'numeric', bad: 'baños' }],
                ['m2', tr(lang, 'Superficie (m²)', 'Size (m²)', 'Área (m²)'), { inputMode: 'decimal', placeholder: tr(lang, 'Ej.: 65', 'e.g. 65', 'ex.: 65'), bad: 'm2' }],
              ].map(([k, l, o]) => (
                <div key={k}>
                  <label className={label}>{l}</label>
                  {k === 'beds' ? (
                    <>
                      <input className={`${input} disabled:bg-bone disabled:text-ink/45 ${badNew.includes('dormitorios') ? 'border-[#8a2c22] bg-[#f5dfdc]/40' : ''}`} inputMode="numeric" disabled={adding.studio}
                        value={adding.studio ? '' : adding.beds} placeholder={adding.studio ? tr(lang, 'Monoambiente', 'Studio', 'Studio') : '1'}
                        onChange={(e) => { setAdding({ ...adding, beds: e.target.value.replace(/\D/g, '') }); setBadNew((b) => b.filter((x) => x !== 'dormitorios')); }} />
                      <label className="mt-1.5 flex items-center gap-2 text-[13px] cursor-pointer select-none">
                        <input type="checkbox" className="h-4 w-4 accent-ink" checked={adding.studio}
                          onChange={(e) => { setAdding({ ...adding, studio: e.target.checked, beds: e.target.checked ? adding.beds : (adding.beds || '1') }); setBadNew((b) => b.filter((x) => x !== 'dormitorios')); }} />
                        {tr(lang, 'Monoambiente (sin dormitorio aparte)', 'Studio (no separate bedroom)', 'Studio (sem quarto separado)')}
                      </label>
                    </>
                  ) : o.options ? (
                    <select className={`${input} ${SELECT} ${o.bad && badNew.includes(o.bad) ? 'border-[#8a2c22] bg-[#f5dfdc]/40' : ''}`} value={adding[k]}
                      onChange={(e) => { const v = e.target.value; setAdding({ ...adding, [k]: v, ...(k === 'type' && v === 'Monoambiente' ? { studio: true } : {}) }); setBadNew((b) => b.filter((x) => x !== o.bad)); }}>
                      {o.options.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  ) : (
                    <input className={`${input} ${o.bad && badNew.includes(o.bad) ? 'border-[#8a2c22] bg-[#f5dfdc]/40' : ''}`} value={adding[k]} inputMode={o.inputMode} placeholder={o.placeholder}
                      onChange={(e) => { setAdding({ ...adding, [k]: e.target.value }); if (o.bad) setBadNew((b) => b.filter((x) => x !== o.bad)); }} />
                  )}
                </div>
              ))}
              {/* price: the local currency by default, or US$; the other one shows underneath */}
              <div className="col-span-2">
                <label className={label}>{tr(lang, 'Precio', 'Price', 'Preço')}</label>
                <div className="flex gap-2">
                  {CURRENCIES.length > 1 && (
                    <select aria-label={tr(lang, 'Moneda', 'Currency', 'Moeda')} className={`${inputFixed} ${SELECT} w-[96px] shrink-0 pl-2.5`} value={adding.currency} onChange={(e) => setAdding({ ...adding, currency: e.target.value })}>
                      {CURRENCIES.map((c) => <option key={c} value={c}>{c === 'USD' ? 'US$' : c}</option>)}
                    </select>
                  )}
                  <input className={`${input} flex-1 min-w-0 ${badNew.includes('precio') ? 'border-[#8a2c22] bg-[#f5dfdc]/40' : ''}`} inputMode="numeric"
                    value={adding.price ? digitsOnly(adding.price).toLocaleString('es-PY') : ''}
                    placeholder={adding.currency === 'USD' ? tr(lang, 'Ej.: 95.000', 'e.g. 95,000', 'ex.: 95.000') : tr(lang, 'Ej.: 650.000.000', 'e.g. 650,000,000', 'ex.: 650.000.000')}
                    onChange={(e) => { setAdding({ ...adding, price: String(digitsOnly(e.target.value) || '') }); setBadNew((b) => b.filter((x) => x !== 'precio')); }} />
                </div>
                {otherCurrency(digitsOnly(adding.price), adding.currency, LOCAL, perUsd) && (
                  <p className="mt-1 text-[12px] text-ink/55">≈ {otherCurrency(digitsOnly(adding.price), adding.currency, LOCAL, perUsd)}</p>
                )}
              </div>
              <div className="col-span-2 md:col-span-1">
                <label className={label}>{tr(lang, 'Disponibilidad', 'Availability', 'Disponibilidade')}</label>
                <select className={`${input} ${SELECT}`} value={adding.availability} onChange={(e) => setAdding({ ...adding, availability: e.target.value })}>{Object.keys(AVAILABILITY).map((k) => <option key={k} value={k}>{avLabel(k)}</option>)}</select>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={saveNew} className={btnPrimary}>{tr(lang, 'Agregar unidad', 'Add unit', 'Adicionar unidade')}</button>
              <button onClick={() => { setAdding(null); setBadNew([]); setErr(''); }} className={btnGhost}>{tr(lang, 'Cancelar', 'Cancel', 'Cancelar')}</button>
            </div>
          </div>
        )}
        <div className="px-4 py-3 border-t border-ink/10 flex flex-wrap items-center justify-between gap-2">
          <button disabled={!!adding || room <= 0} onClick={() => { setFlash(''); setErr(''); setBadNew([]); setAdding({ ...EMPTY }); }} className={btnGhost}>{tr(lang, '+ Agregar unidad', '+ Add unit', '+ Adicionar unidade')}</button>
          {room <= 0 && <span className="text-[12px] text-[#8a2c22]">{tr(lang, `Llegaste al límite de ${maxUnits} unidades de tu plan.`, `You reached your plan's ${maxUnits}-unit limit.`, `Você atingiu o limite de ${maxUnits} unidades do seu plano.`)}</span>}
        </div>
      </div>

      {/* CSV import */}
      <div className={`${card} p-5`}>
        <div className={`${eyebrow} mb-2`}>{tr(lang, 'Importar desde CSV', 'Import from CSV', 'Importar de CSV')}</div>
        <p className="text-[13px] text-ink/60">{tr(lang, 'Columnas:', 'Columns:', 'Colunas:')} <span className="font-mono">{CSV_COLUMNS.join(', ')}</span>. {tr(lang, 'Monoambiente: dormitorios 0. Disponibilidad: disponible, reservada o vendida.', 'Studio: dormitorios 0. Availability: disponible, reservada or vendida.', 'Studio: dormitorios 0. Disponibilidade: disponible, reservada ou vendida.')}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className={`${btnGhost} cursor-pointer`}>{tr(lang, 'Elegir archivo CSV', 'Choose CSV file', 'Escolher arquivo CSV')}<input type="file" accept=".csv,text/csv" className="hidden" onChange={readCsv} /></label>
          <a href={csvTemplateHref()} download="plantilla-unidades.csv" className="text-[13px] font-semibold underline underline-offset-4">{tr(lang, 'Descargar plantilla CSV', 'Download CSV template', 'Baixar modelo CSV')}</a>
        </div>

        {csv && (
          <div className="mt-4">
            <div className="text-[13px] font-semibold mb-2">{csv.name}</div>
            {csv.error ? (
              <p className="text-[13px] text-[#8a2c22]">{csv.error === 'header'
                ? tr(lang, `Faltan columnas en el encabezado: ${(csv.missing || []).join(', ')}. Usá la plantilla.`, `Header is missing columns: ${(csv.missing || []).join(', ')}. Use the template.`, `Faltam colunas no cabeçalho: ${(csv.missing || []).join(', ')}. Use o modelo.`)
                : tr(lang, 'El archivo no tiene filas.', 'The file has no rows.', 'O arquivo não tem linhas.')}</p>
            ) : (
              <>
                <div className="overflow-x-auto rounded-input border border-ink/12">
                  <table className="w-full text-[12px] min-w-[560px]">
                    <thead className="bg-bone text-left text-ink/55"><tr>{[tr(lang, 'Fila', 'Row', 'Linha'), ...CSV_COLUMNS, ''].map((h, i) => <th key={i} className="px-2.5 py-2 font-semibold">{h}</th>)}</tr></thead>
                    <tbody>
                      {csv.rows.map((r) => {
                        const bad = (k) => r.errors.includes(k) ? 'text-[#8a2c22] font-semibold' : '';
                        const show = (v) => (Number.isNaN(v) ? '?' : v === '' ? '—' : v);
                        return (
                          <tr key={r.line} className={`border-t border-ink/10 ${r.errors.length ? 'bg-[#f5dfdc]/40' : ''}`}>
                            <td className="px-2.5 py-1.5 text-ink/45">{r.line}</td>
                            <td className={`px-2.5 py-1.5 ${bad('tipo')}`}>{show(r.unit.type)}</td>
                            <td className={`px-2.5 py-1.5 ${bad('dormitorios')}`}>{show(r.unit.beds)}</td>
                            <td className={`px-2.5 py-1.5 ${bad('baños')}`}>{show(r.unit.baths)}</td>
                            <td className={`px-2.5 py-1.5 ${bad('m2')}`}>{show(r.unit.m2)}</td>
                            <td className={`px-2.5 py-1.5 whitespace-nowrap ${bad('precio')}`}>{r.unit.price > 0 ? money(r.unit.price, r.unit.currency || project.currency) : '?'}</td>
                            <td className={`px-2.5 py-1.5 ${bad('disponibilidad')}`}>{avLabel(r.unit.availability)}</td>
                            <td className="px-2.5 py-1.5 text-[#8a2c22] min-w-[220px]">{r.errors.length ? tr(lang, `Revisá ${wordList(lang, r.errors)}`, `Check ${wordList(lang, r.errors)}`, `Verifique ${wordList(lang, r.errors)}`) : ''}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-[12px] text-ink/55">{tr(lang,
                  `${goodRows.length} filas correctas, ${csv.rows.length - goodRows.length} con errores (no se importan).`,
                  `${goodRows.length} valid rows, ${csv.rows.length - goodRows.length} with errors (not imported).`,
                  `${goodRows.length} linhas corretas, ${csv.rows.length - goodRows.length} com erros (não importadas).`)}
                  {goodRows.length > importN && ` ${tr(lang, `Solo entran ${importN} por el límite de tu plan.`, `Only ${importN} fit your plan limit.`, `Só cabem ${importN} pelo limite do seu plano.`)}`}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button disabled={!importN} onClick={doImport} className={btnPrimary}>{tr(lang, `Importar ${importN} unidades`, `Import ${importN} units`, `Importar ${importN} unidades`)}</button>
                  <button onClick={() => setCsv(null)} className={btnGhost}>{tr(lang, 'Descartar', 'Discard', 'Descartar')}</button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
