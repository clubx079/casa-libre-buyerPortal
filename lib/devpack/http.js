// Developer Packages — route helpers: JSON answers + "who is asking" for the developer area.
import 'server-only';
import { NextResponse } from 'next/server';
import { getSession } from '../auth';
import { getConfig } from './data.js';
import { canSee } from './core.js';
import { getDeveloperByUser } from './account.js';

export const json = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
export const fail = (error, status = 400, extra = {}) => json({ error, ...extra }, status);

// → { session, cfg, developer } or { res } (a ready error response).
// need: 'session' | 'developer' (any status) | 'approved'
export async function devContext(need = 'developer') {
  const session = getSession();
  if (!session?.uid) return { res: fail('unauthorized', 401) };
  const cfg = await getConfig({ fresh: true });
  if (!canSee(cfg, session.email)) return { res: fail('not_available', 404) };
  if (need === 'session') return { session, cfg };
  const developer = await getDeveloperByUser(session.uid);
  if (!developer) return { res: fail('not_a_developer', 403) };
  if (need === 'approved' && developer.status !== 'approved') return { res: fail('not_approved', 403, { status: developer.status }) };
  return { session, cfg, developer };
}

export async function readJson(req) {
  try { return await req.json(); } catch { return {}; }
}
