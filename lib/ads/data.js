// Property-page ads — server reads. The country's live ad rows (ad_campaigns, migration 031),
// cached 30 s in memory (never served stale: an admin change shows within 30 s). Before the migration (table missing) → no ads.
import 'server-only';
import { select } from '../db';

const COLS = 'id,name,advertiser,status,priority,placements,target_mode,target_areas,days_of_week,hour_from,hour_to,starts_on,ends_on,label,title,body,cta_label,label_en,title_en,body_en,cta_label_en,link_url,image_url,logo_url';
const COLS_032 = `${COLS},whatsapp_url`;   // migration 032
const missing = (e) => ['42P01', 'PGRST205', 'PGRST204'].includes(e?.code) || e?.status === 404 || /does not exist|schema cache|Could not find the table/i.test(String(e?.message || ''));

const noColumn = (e) => ['42703', 'PGRST100', 'PGRST204'].includes(e?.code) || missing(e) || /unknown column|column .* does not exist/i.test(String(e?.message || ''));

async function loadRaw() {
  try {
    return { ads: await select('ad_campaigns', `select=${COLS_032}&status=eq.active&limit=500`), table: true };
  } catch (e0) {
    // before migration 032 (no whatsapp_url column) → the same rows without the WhatsApp button
    if (!noColumn(e0)) return { ads: [], table: true, error: String(e0?.message || e0).slice(0, 200) };
  }
  try {
    return { ads: await select('ad_campaigns', `select=${COLS}&status=eq.active&limit=500`), table: true };
  } catch (e) {
    if (missing(e)) return { ads: [], table: false };   // no built-in ad: ads only come from Admin → Ads
    return { ads: [], table: true, error: String(e?.message || e).slice(0, 200) };
  }
}
const TTL = 30_000;
let cache = null;      // { at, value }
let pending = null;    // one load at a time
async function loadCached() {
  if (cache && Date.now() - cache.at < TTL) return cache.value;
  if (!pending) pending = loadRaw().then((value) => { cache = { at: Date.now(), value }; return value; }).finally(() => { pending = null; });
  return pending;
}

export async function getActiveAds({ fresh = false } = {}) {
  return fresh ? loadRaw() : loadCached();
}

// The listing's own place fields, by id — so /api/ads matches on the province / address too, even
// when the caller (an older app build, the map) only sends city + barrio. 10-minute memory cache.
const PLACE_TTL = 10 * 60_000;
const places = new Map();   // id → { at, value }
export async function getListingPlace(ref) {
  const id = String(ref || '');
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return null;
  const hit = places.get(id);
  if (hit && Date.now() - hit.at < PLACE_TTL) return hit.value;
  let value = null;
  try {
    const [r] = await select('properties', `select=city,neighborhood,province,address,latitude,longitude&id=eq.${id}&limit=1`);
    if (r) value = { city: r.city || '', barrio: r.neighborhood || '', province: r.province || '', address: r.address || '', latitude: r.latitude ?? null, longitude: r.longitude ?? null };
    // a development project's page asks with the project id (owner 2026-12-08: CasaLimpia on projects too)
    else if (/^[0-9a-f-]{36}$/i.test(id)) {
      const [pr] = await select('projects', `select=city,zone,address,latitude,longitude&id=eq.${id}&limit=1`).catch(() => []);
      if (pr) value = { city: pr.city || '', barrio: pr.zone || '', province: '', address: pr.address || '', latitude: pr.latitude ?? null, longitude: pr.longitude ?? null };
    }
  } catch { value = null; }
  if (places.size > 5000) places.clear();
  places.set(id, { at: Date.now(), value });
  return value;
}
