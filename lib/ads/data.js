// Property-page ads — server reads. The country's live ad rows (ad_campaigns, migration 031),
// cached 30 s. Before the migration (table missing) → the built-in fallback (CasaLimpia in PY).
import 'server-only';
import { unstable_cache } from 'next/cache';
import { select } from '../db';
import { COUNTRY } from '../country';
import { FALLBACK_ADS } from './core.js';

const COLS = 'id,name,advertiser,status,priority,placements,target_mode,target_areas,days_of_week,hour_from,hour_to,starts_on,ends_on,label,title,body,cta_label,label_en,title_en,body_en,cta_label_en,link_url,image_url,logo_url';
const missing = (e) => ['42P01', 'PGRST205', 'PGRST204'].includes(e?.code) || e?.status === 404 || /does not exist|schema cache|Could not find the table/i.test(String(e?.message || ''));

async function loadRaw() {
  try {
    return { ads: await select('ad_campaigns', `select=${COLS}&status=eq.active&limit=500`), table: true };
  } catch (e) {
    if (missing(e)) return { ads: FALLBACK_ADS[COUNTRY.code] || [], table: false };
    return { ads: [], table: true, error: String(e?.message || e).slice(0, 200) };
  }
}
const loadCached = unstable_cache(loadRaw, ['cl-ads-v1'], { revalidate: 30, tags: ['ads'] });

export async function getActiveAds({ fresh = false } = {}) {
  return fresh ? loadRaw() : loadCached();
}
