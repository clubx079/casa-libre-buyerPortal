'use client';
// /cuenta/desarrollador/proyectos/[id]/unidades: a project's units — each one is a normal listing.
// Availability is editable inline (sold -> the listing leaves search and the map at once), "Agregar
// unidad" adds one, and a spreadsheet (CSV) is parsed in the browser (lib/devCsv.js), previewed with
// row errors and imported (POST /api/developer/projects/<id>/units). The plan's unit limit applies.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { AVAILABILITY, money } from '@/lib/devpack/view';
import { parseUnitsCsv, csvTemplateHref, CSV_COLUMNS } from '@/lib/devCsv';
import { card, btnPrimary, btnGhost, eyebrow, PageHead, ReviewPill, useDeveloper, api, ERR } from '@/components/developer/DevUi';

const EMPTY = { label: '', type: 'Departamento', beds: '1', baths: '1', m2: '', price: '', availability: 'available' };
const toView = (r) => ({ id: r.id, label: r.unit_label, type: r.property_type, beds: r.bedrooms, baths: Number(r.bathrooms), m2: Number(r.covered_area), price: Number(r.price), currency: r.currency, availability: r.unit_availability, listed: r.admin_status === 'active' });
const cell = 'px-3 py-2.5 whitespace-nowrap';
const small = 'w-full rounded-[10px] border border-ink/20 bg-card px-2 py-1.5 text-[13px] outline-none focus:border-ink';

export default function UnitsPage() {
  const [lang] = useLang();
  const { id } = useParams();
  const { data } = useDeveloper();
  const plan = data?.plan || null;
  const [project, setProject] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [units, setUnits] = useState([]);
  const [err, setErr] = useState('');
  const load = async () => { const r = await api(`/api/developer/projects/${id}`); setProject(r.ok ? r.project : null); setUnits(r.ok ? r.units.map(toView) : []); setLoaded(true); };
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [adding, setAdding] = useState(null);
  const [csv, setCsv] = useState(null); // { name, error, rows }
  const [flash, setFlash] = useState('');

  if (!loaded) return <div className="text-ink/40 font-mono text-[13px]">…</div>;
  if (!project) {
    return <div className={`${card} p-6 max-w-md text-[14px] text-ink/65`}>{tr(lang, 'No encontramos ese proyecto en tu cuenta.', "We couldn't find that project in your account.", 'Não encontramos esse projeto na sua conta.')} <Link href="/cuenta/desarrollador/proyectos" className="underline font-semibold">{tr(lang, 'Volver', 'Back', 'Voltar')}</Link></div>;
  }

  const maxUnits = plan?.maxUnits ?? 0;
  const room = maxUnits - units.length;
  const avLabel = (k) => AVAILABILITY[k][lang] || AVAILABILITY[k].es;
  const post = async (list) => {
    setErr('');
    const r = await api(`/api/developer/projects/${project.id}/units`, { method: 'POST', body: { units: list } });
    if (!r.ok) { setErr(r.error === 'invalid_units' ? ERR(lang, 'invalid', { fields: (r.rows || []).flatMap((x) => x.errors) }) : ERR(lang, r.error, r)); return false; }
    await load(); return r.created.length;
  };
  const saveNew = async () => {
    const u = { label: adding.label.trim(), type: adding.type.trim(), beds: Number(adding.beds), baths: Number(adding.baths), m2: Number(adding.m2), price: Number(String(adding.price).replace(/\D/g, '')), availability: adding.availability };
    if (!u.type || !(u.m2 > 0) || !(u.price > 0) || room <= 0) { setErr(ERR(lang, 'invalid', { fields: ['m2', 'precio'] })); return; }
    if (await post([u])) { setAdding(null); setFlash(tr(lang, 'Unidad agregada.', 'Unit added.', 'Unidade adicionada.')); }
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
    if (r.ok) setUnits(units.filter((x) => x.id !== u.id)); else setErr(ERR(lang, r.error, r));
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
      <PageHead title={tr(lang, `Unidades de ${project.name}`, `${project.name} units`, `Unidades de ${project.name}`)}
        sub={<span className="inline-flex flex-wrap items-center gap-2"><ReviewPill lang={lang} status={project.status} />{tr(lang, `${units.length} de ${maxUnits} unidades por proyecto en tu plan ${plan?.name || ''}`, `${units.length} of ${maxUnits} units per project on your ${plan?.name || ''} plan`, `${units.length} de ${maxUnits} unidades por projeto no seu plano ${plan?.name || ''}`)}</span>}
        action={<Link href="/cuenta/desarrollador/proyectos" className={btnGhost}>{tr(lang, 'Mis proyectos', 'My projects', 'Meus projetos')}</Link>} />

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
                    <select value={u.availability} onChange={(e) => setAvailability(u, e.target.value)} className={`${small} w-[130px]`} aria-label={tr(lang, 'Disponibilidad', 'Availability', 'Disponibilidade')}>
                      {Object.keys(AVAILABILITY).map((k) => <option key={k} value={k}>{avLabel(k)}</option>)}
                    </select>
                  </td>
                  <td className={cell}><button onClick={() => removeUnit(u)} aria-label={tr(lang, 'Borrar', 'Delete', 'Excluir')} className="w-7 h-7 rounded-pill text-ink/40 hover:bg-ink/5">×</button></td>
                </tr>
              ))}
              {adding && (
                <tr className="border-t border-ink/10 bg-bone/60">
                  <td className={cell}><div className="flex gap-1"><input className={`${small} w-16`} value={adding.label} onChange={(e) => setAdding({ ...adding, label: e.target.value })} placeholder="A-101" /><input className={small} value={adding.type} onChange={(e) => setAdding({ ...adding, type: e.target.value })} /></div></td>
                  <td className={cell}><input className={`${small} w-14`} inputMode="numeric" value={adding.beds} onChange={(e) => setAdding({ ...adding, beds: e.target.value })} /></td>
                  <td className={cell}><input className={`${small} w-14`} inputMode="numeric" value={adding.baths} onChange={(e) => setAdding({ ...adding, baths: e.target.value })} /></td>
                  <td className={cell}><input className={`${small} w-16`} inputMode="numeric" value={adding.m2} onChange={(e) => setAdding({ ...adding, m2: e.target.value })} placeholder="m²" /></td>
                  <td className={cell}><input className={`${small} w-32`} inputMode="numeric" value={adding.price} onChange={(e) => setAdding({ ...adding, price: e.target.value })} placeholder={project.currency || 'Gs.'} /></td>
                  <td className={cell}>
                    <div className="flex items-center gap-1.5">
                      <select className={`${small} w-[110px]`} value={adding.availability} onChange={(e) => setAdding({ ...adding, availability: e.target.value })}>{Object.keys(AVAILABILITY).map((k) => <option key={k} value={k}>{avLabel(k)}</option>)}</select>
                      <button onClick={saveNew} className="px-3 py-1.5 rounded-pill bg-ink text-paper text-[12px] font-semibold">{tr(lang, 'Agregar', 'Add', 'Adicionar')}</button>
                      <button onClick={() => setAdding(null)} aria-label={tr(lang, 'Cancelar', 'Cancel', 'Cancelar')} className="w-7 h-7 rounded-pill text-ink/50 hover:bg-ink/5">×</button>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-ink/10 flex flex-wrap items-center justify-between gap-2">
          <button disabled={!!adding || room <= 0} onClick={() => { setFlash(''); setAdding({ ...EMPTY }); }} className={btnGhost}>{tr(lang, '+ Agregar unidad', '+ Add unit', '+ Adicionar unidade')}</button>
          {room <= 0 && <span className="text-[12px] text-[#8a2c22]">{tr(lang, `Llegaste al límite de ${maxUnits} unidades de tu plan.`, `You reached your plan's ${maxUnits}-unit limit.`, `Você atingiu o limite de ${maxUnits} unidades do seu plano.`)}</span>}
        </div>
      </div>

      {/* CSV import */}
      <div className={`${card} p-5`}>
        <div className={`${eyebrow} mb-2`}>{tr(lang, 'Importar desde CSV', 'Import from CSV', 'Importar de CSV')}</div>
        <p className="text-[13px] text-ink/60">{tr(lang, 'Columnas:', 'Columns:', 'Colunas:')} <span className="font-mono">{CSV_COLUMNS.join(', ')}</span>. {tr(lang, 'Disponibilidad: disponible, reservada o vendida.', 'Availability: disponible, reservada or vendida.', 'Disponibilidade: disponible, reservada ou vendida.')}</p>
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
                            <td className={`px-2.5 py-1.5 whitespace-nowrap ${bad('precio')}`}>{r.unit.price > 0 ? money(r.unit.price, project.currency) : '?'}</td>
                            <td className={`px-2.5 py-1.5 ${bad('disponibilidad')}`}>{avLabel(r.unit.availability)}</td>
                            <td className="px-2.5 py-1.5 text-[#8a2c22] whitespace-nowrap">{r.errors.length ? tr(lang, `Revisar: ${r.errors.join(', ')}`, `Check: ${r.errors.join(', ')}`, `Verificar: ${r.errors.join(', ')}`) : ''}</td>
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
