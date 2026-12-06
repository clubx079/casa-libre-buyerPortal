// Property-page ads — count a view / click in ad_events (admin → Ads → Performance + advertiser page).
// Bots and the built-in fallback ad (no DB row) are not counted. Never throws.
// Each row also keeps who it was (migration 033): IP, country / region / city, device and the
// signed-in account (cl_session cookie — the website and the mobile app both send it).
import 'server-only';
import crypto from 'crypto';
import { insert } from '../db';
import { getClientIP } from '../ip';
import { isUuid, PLACEMENTS } from './core.js';
import { visitorFields, VISITOR_COLS } from './visitor.js';
import { verifyToken, COOKIE_NAME } from '../auth';

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp\/|preview|curl\/|wget|python-requests|headless|lighthouse/i;
// where a view / click happened: the website's two places + the mobile app (its own card)
const EVENT_PLACES = [...PLACEMENTS, 'app', 'email'];   // email = an advertiser link in one of our email campaigns (/e/…)
const clip = (v, n) => (v == null || v === '' ? null : String(v).slice(0, n));

export const isBot = (req) => BOT.test(req.headers.get('user-agent') || '');

export async function countAdEvent(req, { adId, kind, target = null, placement, ref, city, barrio }) {
  if (!['view', 'click'].includes(kind) || !isUuid(adId) || isBot(req)) return false;
  const ua = req.headers.get('user-agent') || '';
  const day = new Date().toISOString().slice(0, 10);
  const visitor = crypto.createHash('sha256').update(`${getClientIP(req) || ''}|${ua}|${day}`).digest('hex').slice(0, 32);
  const row = {
    ad_id: adId, kind, placement: EVENT_PLACES.includes(placement) ? placement : null,
    property_id: isUuid(ref) ? ref : null, city: clip(city, 80), barrio: clip(barrio, 80), visitor_hash: visitor,
  };
  const t = kind === 'click' && ['whatsapp', 'site'].includes(target) ? target : null;
  let session = null;
  try { session = verifyToken(req.cookies?.get?.(COOKIE_NAME)?.value); } catch { session = null; }
  const full = { ...row, ...(t ? { target: t } : {}), ...visitorFields(req.headers, session) };
  const without = (r, keys) => Object.fromEntries(Object.entries(r).filter(([k]) => !keys.includes(k)));
  // Older databases: without 033 the visitor columns don't exist, without 032 neither does target —
  // the view / click is still counted with what the table has.
  for (const r of [full, without(full, VISITOR_COLS), without(full, [...VISITOR_COLS, 'target'])]) {
    try { await insert('ad_events', [r], { returning: 'minimal' }); return true; } catch { /* next */ }
  }
  return false;
}
