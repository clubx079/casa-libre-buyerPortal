// What a share id points to (owner 2026-12-07): a listing, or else a live new-development project
// (lib/shareProject.js). Used by the share kit API, the share image and the /l/<code> redirect.
import 'server-only';
import { getListing } from './listings';
import { getLiveProjectById, projectPath } from './devpack/data';
import { projectShareable } from './shareProject';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// → a listing (getListing shape), a project shareable ({ kind: 'project', … }), or null
export async function getShareable(id) {
  const l = await getListing(id).catch(() => null);
  if (l) return l;
  if (!UUID.test(String(id || ''))) return null;
  const p = await getLiveProjectById(String(id)).catch(() => null);
  return p ? projectShareable(p, projectPath(p)) : null;
}
