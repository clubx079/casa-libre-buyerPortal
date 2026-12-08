// Developer Packages, Phase 1: client-side CSV import of a project's units (no upload, no DB).
// Columns: tipo, dormitorios, baños, m2, precio, disponibilidad (+ optional estudios = studios count, unidad = the unit's label, moneda = USD or the local code; comma or semicolon separated,
// header row required, column order free, accents/case ignored).

export const CSV_COLUMNS = ['tipo', 'dormitorios', 'baños', 'estudios', 'm2', 'precio', 'disponibilidad'];
import { COUNTRY } from './country.js';
// sample rows: one in US$, one in the country's own currency (moneda is optional)
export const CSV_TEMPLATE = `tipo,dormitorios,baños,estudios,m2,precio,moneda,disponibilidad\nDepartamento,2,2,1,78,118000,USD,disponible\nMonoambiente,0,1,0,32,${Math.round(42500 * (COUNTRY.fxFallback || 1))},${COUNTRY.currencyCode || 'USD'},reservada\n`;
export const csvTemplateHref = () => `data:text/csv;charset=utf-8,${encodeURIComponent('﻿' + CSV_TEMPLATE)}`;

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/²/g, '2').trim().toLowerCase();
const HEAD = { tipo: 'type', type: 'type', dormitorios: 'beds', beds: 'beds', banos: 'baths', baths: 'baths', estudios: 'studios', estudio: 'studios', studios: 'studios', studio: 'studios', m2: 'm2', 'm 2': 'm2', superficie: 'm2', precio: 'price', price: 'price', disponibilidad: 'availability', availability: 'availability', estado: 'availability', moneda: 'currency', currency: 'currency', unidad: 'label', label: 'label', codigo: 'label', unit: 'label' };
const AVAIL = { disponible: 'available', available: 'available', reservada: 'reserved', reservado: 'reserved', reserved: 'reserved', vendida: 'sold', vendido: 'sold', sold: 'sold' };

// Split one line honouring double quotes.
function splitLine(line, sep) {
  const cells = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { cells.push(cur); cur = ''; }
    else cur += c;
  }
  cells.push(cur);
  return cells.map((x) => x.trim());
}

const num = (s) => { const t = String(s || '').replace(/[^\d.,]/g, ''); if (!t) return NaN; return Number(t.replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.')); };

/** @returns {{ error: string|null, rows: { line:number, unit:object, errors:string[] }[] }} */
export function parseUnitsCsv(text) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { error: 'empty', rows: [] };
  const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';' : ',';
  const head = splitLine(lines[0], sep).map((h) => HEAD[norm(h)] || null);
  const missing = ['type', 'beds', 'baths', 'm2', 'price', 'availability'].filter((k) => !head.includes(k));
  if (missing.length) return { error: 'header', missing, rows: [] };

  const rows = lines.slice(1).map((l, i) => {
    const cells = splitLine(l, sep);
    const get = (k) => cells[head.indexOf(k)] ?? '';
    const errors = [];
    const type = get('type');
    const beds = num(get('beds')); const baths = num(get('baths')); const m2 = num(get('m2')); const price = num(get('price'));
    const availability = AVAIL[norm(get('availability'))] || (get('availability') ? null : 'available');
    if (!type) errors.push('tipo');
    if (!Number.isInteger(beds) || beds < 0 || beds > 20) errors.push('dormitorios');
    if (!Number.isInteger(baths) || baths < 1 || baths > 20) errors.push('baños');
    // optional studios count (owner 2026-12-08): empty or missing column = 0
    const studios = head.includes('studios') && String(get('studios')).trim() ? num(get('studios')) : 0;
    if (!Number.isInteger(studios) || studios < 0 || studios > 10) errors.push('estudios');
    if (!(m2 > 0 && m2 < 100000)) errors.push('m2');
    if (!(price > 0)) errors.push('precio');
    if (!availability) errors.push('disponibilidad');
    const label = head.includes('label') ? String(get('label') || '').trim() || undefined : undefined;
    // optional "moneda" column: USD / US$ / the local code (left out → the project's currency, as before)
    const rawCur = head.includes('currency') ? String(get('currency') || '').trim().toUpperCase().replace(/^US\$$|^U\$S$|^DOLARES?$/, 'USD') : '';
    const currency = rawCur ? (/^[A-Z]{3}$/.test(rawCur) ? rawCur : null) : undefined;
    if (currency === null) errors.push('moneda');
    return { line: i + 2, unit: { ...(label ? { label } : {}), type, beds, baths, studios, m2, price, ...(currency ? { currency } : {}), availability: availability || 'available' }, errors };
  });
  return { error: rows.length ? null : 'empty', rows };
}
