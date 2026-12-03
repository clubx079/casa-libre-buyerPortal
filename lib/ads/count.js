// Property-page ads — count a view / click in ad_events (admin → Ads → Performance).
// Bots and the built-in fallback ad (no DB row) are not counted. Never throws.
import 'server-only';
import crypto from 'crypto';
import { insert } from '../db';
import { getClientIP } from '../ip';
import { isUuid, PLACEMENTS } from './core.js';

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp\/|preview|curl\/|wget|python-requests|headless|lighthouse/i;
const clip = (v, n) => (v == null || v === '' ? null : String(v).slice(0, n));

export const isBot = (req) => BOT.test(req.headers.get('user-agent') || '');

export async function countAdEvent(req, { adId, kind, target = null, placement, ref, city, barrio }) {
  if (!['view', 'click'].includes(kind) || !isUuid(adId) || isBot(req)) return false;
  const ua = req.headers.get('user-agent') || '';
  const day = new Date().toISOString().slice(0, 10);
  const visitor = crypto.createHash('sha256').update(`${getClientIP(req) || ''}|${ua}|${day}`).digest('hex').slice(0, 32);
  const row = {
    ad_id: adId, kind, placement: PLACEMENTS.includes(placement) ? placement : null,
    property_id: isUuid(ref) ? ref : null, city: clip(city, 80), barrio: clip(barrio, 80), visitor_hash: visitor,
  };
  const t = kind === 'click' && ['whatsapp', 'site'].includes(target) ? target : null;
  const save = (r) => insert('ad_events', [r], { returning: 'minimal' }).then(() => true);
  // target (which button) needs migration 032; before it, the click is still counted without it
  return (t ? save({ ...row, target: t }).catch(() => save(row)) : save(row)).catch(() => false);
}
