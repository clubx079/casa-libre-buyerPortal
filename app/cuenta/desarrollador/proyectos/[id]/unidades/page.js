'use client';
// /cuenta/desarrollador/proyectos/[id]/unidades: a project's units. Availability is editable inline,
// "Agregar unidad" adds a row, and a CSV is parsed in the browser (lib/devCsv.js), previewed with row
// errors and imported into local state. Nothing is saved (Phase 1 sample data).
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { ME, AVAILABILITY, planOf, unitsOf, gs } from '@/lib/devPackagesMock';
import { parseUnitsCsv, csvTemplateHref, CSV_COLUMNS } from '@/lib/devCsv';
import { card, btnPrimary, btnGhost, input, eyebrow, PageHead } from '@/components/developer/DevUi';
import { findMyProject } from '@/components/developer/ProjectForm';

const EMPTY = { type: 'Departamento', beds: '1', baths: '1', m2: '', price: '', availability: 'available' };
const cell = 'px-3 py-2.5 whitespace-nowrap';
const small = 'w-full rounded-[10px] border border-ink/20 bg-card px-2 py-1.5 text-[13px] outline-none focus:border-ink';

export default function UnitsPage() {
  const [lang] = useLang();
  const { id } = useParams();
  const project = findMyProject(id);
  const plan = planOf(ME.subscription.plan);
  const [units, setUnits] = useState(() => (project ? unitsOf(project).map((u) => ({ ...u })) : []));
  const [adding, setAdding] = useState(null);
  const [csv, setCsv] = useState(null); // { name, error, rows }
  const [flash, setFlash] = useState('');

  if (!project) {
    return <div className={`${card} p-6 max-w-md text-[14px] text-ink/65`}>{tr(lang, 'No encontramos ese proyecto en tu cuenta.', "We couldn't find that project in your account.", 'Não encontramos esse projeto na sua conta.')} <Link href="/cuenta/desarrollador/proyectos" className="underline font-semibold">{tr(lang, 'Volver', 'Back', 'Voltar')}</Link></div>;
  }

  const room = plan.maxUnits - units.length;
  const avLabel = (k) => AVAILABILITY[k][lang] || AVAILABILITY[k].es;
  let seq = 0;
  const newId = () => `new-${Date.now()}-${++seq}`;

  const saveNew = () => {
    const u = { type: adding.type.trim(), beds: Number(adding.beds), baths: Number(adding.baths), m2: Number(adding.m2), price: Number(String(adding.price).replace(/\D/g, '')), availability: adding.availability };
    if (!u.type || !(u.m2 > 0) || !(u.price > 0) || room <= 0) return;
    setUnits([...units, { ...u, id: newId(), listingId: tr(lang, 'nueva', 'new', 'nova') }]);
    setAdding(null); setFlash(tr(lang, 'Unidad agregada.', 'Unit added.', 'Unidade adicionada.'));
  };

  const readCsv = (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    file.text().then((text) => setCsv({ name: file.name, ...parseUnitsCsv(text) }));
  };
  const goodRows = csv?.rows?.filter((r) => !r.errors.length) || [];
  const importN = Math.min(goodRows.length, Math.max(0, room));
  const doImport = () => {
    setUnits([...units, ...goodRows.slice(0, importN).map((r) => ({ ...r.unit, id: newId(), listingId: tr(lang, 'nueva', 'new', 'nova') }))]);
    setFlash(tr(lang, `${importN} unidades importadas.`, `${importN} units imported.`, `${importN} unidades importadas.`)); setCsv(null);
  };

  return (
    <div>
      <PageHead title={tr(lang, `Unidades de ${project.name}`, `${project.name} units`, `Unidades de ${project.name}`)}
        sub={tr(lang, `${units.length} de ${plan.maxUnits} unidades por proyecto en tu plan ${plan.name}`, `${units.length} of ${plan.maxUnits} units per project on your ${plan.name} plan`, `${units.length} de ${plan.maxUnits} unidades por projeto no seu plano ${plan.name}`)}
        action={<Link href="/cuenta/desarrollador/proyectos" className={btnGhost}>{tr(lang, 'Mis proyectos', 'My projects', 'Meus projetos')}</Link>} />

      {flash && <div className="mb-4 rounded-input bg-[#e3efe6] text-[#24533a] px-3.5 py-2 text-[13px]">{flash}</div>}

      {/* Units table: scrolls inside its own box on small screens */}
      <div className={`${card} overflow-hidden mb-5`}>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] min-w-[640px]">
            <thead className="bg-bone text-left text-ink/55">
              <tr>{[tr(lang, 'Tipo', 'Type', 'Tipo'), tr(lang, 'Dorm.', 'Beds', 'Quartos'), tr(lang, 'Baños', 'Baths', 'Banheiros'), 'm²', tr(lang, 'Precio', 'Price', 'Preço'), tr(lang, 'Disponibilidad', 'Availability', 'Disponibilidade')].map((h) => <th key={h} className={`${cell} font-semibold`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {units.map((u) => (
                <tr key={u.id} className="border-t border-ink/10">
                  <td className={cell}><div className="font-semibold">{u.type}</div><div className="text-[11px] text-ink/45 font-mono">{u.listingId}</div></td>
                  <td className={cell}>{u.beds === 0 ? tr(lang, 'Mono', 'Studio', 'Studio') : u.beds}</td>
                  <td className={cell}>{u.baths}</td>
                  <td className={cell}>{u.m2}</td>
                  <td className={cell}>{gs(u.price)}</td>
                  <td className={cell}>
                    <select value={u.availability} onChange={(e) => setUnits(units.map((x) => (x.id === u.id ? { ...x, availability: e.target.value } : x)))} className={`${small} w-[130px]`} aria-label={tr(lang, 'Disponibilidad', 'Availability', 'Disponibilidade')}>
                      {Object.keys(AVAILABILITY).map((k) => <option key={k} value={k}>{avLabel(k)}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
              {adding && (
                <tr className="border-t border-ink/10 bg-bone/60">
                  <td className={cell}><input className={small} value={adding.type} onChange={(e) => setAdding({ ...adding, type: e.target.value })} /></td>
                  <td className={cell}><input className={`${small} w-14`} inputMode="numeric" value={adding.beds} onChange={(e) => setAdding({ ...adding, beds: e.target.value })} /></td>
                  <td className={cell}><input className={`${small} w-14`} inputMode="numeric" value={adding.baths} onChange={(e) => setAdding({ ...adding, baths: e.target.value })} /></td>
                  <td className={cell}><input className={`${small} w-16`} inputMode="numeric" value={adding.m2} onChange={(e) => setAdding({ ...adding, m2: e.target.value })} placeholder="m²" /></td>
                  <td className={cell}><input className={`${small} w-32`} inputMode="numeric" value={adding.price} onChange={(e) => setAdding({ ...adding, price: e.target.value })} placeholder="Gs." /></td>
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
          {room <= 0 && <span className="text-[12px] text-[#8a2c22]">{tr(lang, `Llegaste al límite de ${plan.maxUnits} unidades de tu plan.`, `You reached your plan's ${plan.maxUnits}-unit limit.`, `Você atingiu o limite de ${plan.maxUnits} unidades do seu plano.`)}</span>}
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
                            <td className={`px-2.5 py-1.5 whitespace-nowrap ${bad('precio')}`}>{r.unit.price > 0 ? gs(r.unit.price) : '?'}</td>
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
