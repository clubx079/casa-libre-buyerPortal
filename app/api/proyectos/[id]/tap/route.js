// First tap on a development page's WhatsApp (or "contact me") button — the tap that opens the name + phone
// form, before anything is filled in (Roland, meeting 2026-12-02: "when they click that WhatsApp message, then it
// opens up a little form because we can track those clicks and then we can see what the conversion is").
// POST /api/proyectos/<projectId>/tap { kind: 'whatsapp' | 'callback', from, unitId?, ref, page }
// ref = the id the form's lead will get, so the admin links tap → form → WhatsApp open.
// Saved in dev_clicks as kind whatsapp_tap / callback_tap (migration 038; skipped quietly without it). Bots skipped.
import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { insert } from '@/lib/db';
import { getLiveProjectById } from '@/lib/devpack/data';
import { getSession } from '@/lib/auth';
import { getClientIP } from '@/lib/ip';
import { visitorInfo, isUuid, TAP_KINDS } from '@/lib/devpack/track';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp\/|preview|curl\/|wget|python-requests|headless/i;
const out = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });

export async function POST(req, { params }) {
  let b = {};
  try { b = JSON.parse(await req.text()); } catch { /* sendBeacon body or empty → invalid below */ }
  const kind = TAP_KINDS[b?.kind];
  if (!kind || !/^[0-9a-f-]{36}$/i.test(params.id)) return out({ error: 'bad_request' }, 400);
  const ua = req.headers.get('user-agent') || '';
  if (BOT.test(ua)) return out({ ok: true, counted: false });
  const p = await getLiveProjectById(params.id);
  if (!p) return out({ error: 'not_found' }, 404);
  const unit = b.unitId ? p.units.find((u) => u.id === b.unitId) || null : null;
  const from = String(b.from || 'web').replace(/[^a-z_-]/gi, '').slice(0, 24) || 'web';
  const day = new Date().toISOString().slice(0, 10);
  const visitor = crypto.createHash('sha256').update(`${getClientIP(req) || ''}|${ua}|${day}`).digest('hex').slice(0, 32);
  let session = null; try { session = getSession(); } catch { /* signed out */ }
  const who = visitorInfo(req.headers, {
    cl_ft: req.cookies.get('cl_ft')?.value, ph_distinct_id: req.cookies.get('ph_distinct_id')?.value,
    userId: session?.uid, pageUrl: typeof b.page === 'string' ? b.page : null,
  });
  const saved = await insert('dev_clicks', [{
    project_id: p.id, developer_id: p.developerId, property_id: unit?.id || null, lead_id: isUuid(b.ref) ? b.ref : null,
    kind, target_url: null, source: from, platform: from === 'app' ? 'app' : 'web', visitor_hash: visitor, ...who,
  }], { returning: 'minimal' }).then(() => true).catch(() => false);
  return out({ ok: true, counted: saved });
}
