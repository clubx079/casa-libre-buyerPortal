// Shared by the New developments click routes (/api/proyectos/<id>/wa · go · tap · brochure · lead, /l/<code>):
// who clicked and from where (lib/devpack/track.js visitorInfo, with this visit's UTM from the cl_st cookie),
// and whether it is the developer's own account — Roland's directive: "remove bot traffic and the developer's
// own visits (logged-in owner) from counts" (owner 2026-12-07).
import 'server-only';
import { select } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { visitorInfo } from './track';

export async function isDeveloperOwner(developerId, uid) {
  if (!developerId || !uid) return false;
  const [d] = await select('developers', `select=user_id&id=eq.${encodeURIComponent(developerId)}&limit=1`).catch(() => []);
  return !!d?.user_id && String(d.user_id) === String(uid);
}

// → { session, who, own }
export async function clickContext(req, developerId, { pageUrl = null } = {}) {
  let session = null; try { session = getSession(); } catch { /* signed out */ }
  const who = visitorInfo(req.headers, {
    cl_ft: req.cookies.get('cl_ft')?.value, cl_st: req.cookies.get('cl_st')?.value,
    ph_distinct_id: req.cookies.get('ph_distinct_id')?.value, userId: session?.uid, pageUrl,
  });
  const own = await isDeveloperOwner(developerId, session?.uid);
  return { session, who, own };
}
