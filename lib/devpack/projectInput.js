// Developer Packages — project wizard input → a projects row patch + errors. Pure (country passed in).
// Location comes from the address picker (Google Places + the map pin, like the sell wizard):
// city + zone (= the neighbourhood) + address + the pin's lat/lng. The city can be any city Google
// names (matched to the country's list when it is one of them, accents and case ignored).
import { STAGE_UI_TO_DB, slugify } from './core.js';
import { fold } from '../pinLocate.js';

const clip = (s, n) => (s == null ? null : String(s).trim().slice(0, n) || null);
const numOrNull = (v) => { if (v === '' || v == null) return null; const n = Number(String(v).replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? n : NaN; };

// partial = true for PATCH (only the fields sent are checked).
// draft = true for the wizard's create call (steps 1 + 2): the description comes later, so it is
// not required yet ("Send for review" checks it).
export function parseProject(b = {}, country, { partial = false, draft = false } = {}) {
  const out = {}; const errors = [];
  const has = (k) => b[k] !== undefined;
  if (!partial || has('name')) { out.name = clip(b.name, 90); if (!out.name) errors.push('name'); }
  if (!partial || has('city')) {
    const name = clip(b.city, 80);
    if (!name) errors.push('city');
    else { const known = (country?.cities || []).find((c) => c.name === name || c.slug === name || fold(c.name) === fold(name)); out.city = known?.name || name; out.city_slug = known?.slug || slugify(name); }
  }
  if (!partial || has('zone')) { out.zone = clip(b.zone, 80); if (!out.zone) errors.push('zone'); }
  if (has('address')) out.address = clip(b.address, 160);
  if (!partial || has('lat') || has('lng')) {
    const lat = numOrNull(b.lat); const lng = numOrNull(b.lng); const bx = country?.bounds;
    const inside = Number.isFinite(lat) && Number.isFinite(lng) && lat !== null && lng !== null && (!bx || (lat >= bx.latMin && lat <= bx.latMax && lng >= bx.lngMin && lng <= bx.lngMax));
    if (!inside) errors.push('location'); else { out.latitude = lat; out.longitude = lng; }
  }
  if (!partial || has('stage')) { const st = STAGE_UI_TO_DB[b.stage] || (Object.values(STAGE_UI_TO_DB).includes(b.stage) ? b.stage : null); if (!st) errors.push('stage'); else out.stage = st; }
  if (has('delivery')) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(b.delivery || ''));
    if (b.delivery && !m) errors.push('delivery'); else out.delivery_date = m ? `${m[1]}-${m[2]}-01` : null;
  }
  for (const [k, col] of [['priceFrom', 'price_from'], ['priceTo', 'price_to']]) {
    if (has(k)) { const v = numOrNull(b[k]); if (Number.isNaN(v) || (v !== null && v <= 0)) errors.push(k); else out[col] = v; }
  }
  if (out.price_from && out.price_to && out.price_to < out.price_from) errors.push('priceTo');
  if (!partial || has('currency')) out.currency = clip(b.currency, 3)?.toUpperCase() || country?.currencyCode || 'PYG';
  if (!partial || has('description')) { out.description = clip(b.description, 5000); if (!partial && !draft && !out.description) errors.push('description'); }
  if (has('amenities')) out.amenities = (Array.isArray(b.amenities) ? b.amenities : String(b.amenities || '').split(',')).map((x) => String(x).trim()).filter(Boolean).slice(0, 30);
  // floors / total units (migration 030): whole numbers, blank = not shown
  for (const [k, col, max] of [['floors', 'floors', 200], ['totalUnits', 'total_units', 5000]]) {
    if (has(k)) { const v = numOrNull(b[k]); if (v !== null && (!Number.isInteger(v) || v < 1 || v > max)) errors.push(k); else out[col] = v; }
  }
  if (has('video')) {
    const v = clip(b.video, 300);
    if (v && !/^https:\/\/(www\.)?(youtube\.com|youtu\.be|vimeo\.com)\//i.test(v)) errors.push('video'); else out.video_url = v;
  }
  return { row: out, errors };
}

// Columns added by migration 030. On a DB without them, save the row without them.
export const V030_COLS = ['floors', 'total_units'];
export async function saveProjectRow(fn, row) {
  try { return await fn(row); } catch (e) {
    if (!V030_COLS.some((k) => k in row) || !/floors|total_units|column|PGRST204/i.test(String(e?.message || e))) throw e;
    return fn(Object.fromEntries(Object.entries(row).filter(([k]) => !V030_COLS.includes(k))));
  }
}
