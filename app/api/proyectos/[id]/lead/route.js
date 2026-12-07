// Project-page lead form: POST /api/proyectos/<projectId>/lead  { name, phone, kind, unitId?, message?, source?, ref?, page? }
// ref = the lead id made by the page (the WhatsApp tap that follows carries it, so the admin links the two);
// page = the project page URL (its utm_*). Who / where / device / first visit (migration 037) are saved with it.
// No account needed. Saves the lead (dev_leads, migration 030), emails the team + info@casa-libre.com
// and counts it in PostHog (project_lead_submitted). For kind 'whatsapp' the page opens WhatsApp
// itself right after (through /api/proyectos/<id>/wa, which counts the tap as before).
// Leads stay with Casa-Libre: nothing is sent to the developer from here.
import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { insert } from '@/lib/db';
import { getLiveProjectById, projectPath } from '@/lib/devpack/data';
import { parseLead, leadEmails, leadLines } from '@/lib/devpack/lead';
import { emailTo, teamEmail } from '@/lib/devpack/account';
import { getSession } from '@/lib/auth';
import { getClientIP } from '@/lib/ip';
import { SITE } from '@/lib/site';
import { COUNTRY } from '@/lib/country';
import { visitorInfo, isUuid } from '@/lib/devpack/track';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PH_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const PH_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com';
const out = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });

// Light abuse guard per server instance: 8 leads per IP per hour.
const HITS = new Map();
function tooMany(ip) {
  const now = Date.now();
  const list = (HITS.get(ip) || []).filter((t) => now - t < 3600e3);
  list.push(now); HITS.set(ip, list);
  if (HITS.size > 5000) HITS.clear();
  return list.length > 8;
}

export async function POST(req, { params }) {
  let b = {};
  try { b = await req.json(); } catch { /* empty body → invalid below */ }
  if (b.website) return out({ ok: true });            // honeypot: bots fill every field
  const parsed = parseLead(b, { prefix: COUNTRY.phonePrefix || '' });
  if (!parsed.ok) return out({ error: 'invalid', fields: parsed.fields }, 400);
  const { lead } = parsed;
  const p = /^[0-9a-f-]{36}$/i.test(params.id) ? await getLiveProjectById(params.id) : null;
  if (!p) return out({ error: 'not_found' }, 404);
  const ip = getClientIP(req) || '';
  if (tooMany(ip)) return out({ error: 'rate_limited' }, 429);

  const unit = lead.unitId ? p.units.find((u) => u.id === lead.unitId) || null : null;
  const ua = req.headers.get('user-agent') || '';
  const day = new Date().toISOString().slice(0, 10);
  const visitor = crypto.createHash('sha256').update(`${ip}|${ua}|${day}`).digest('hex').slice(0, 32);
  let session = null; try { session = getSession(); } catch { /* signed out */ }
  const platform = lead.source === 'app' ? 'app' : 'web';

  // 1) keep it (the table comes with migration 030; without it the email still goes out).
  //    Who / where / device / first visit need migration 037 — without it the row is saved without them.
  const row = {
    ...(isUuid(b.ref) ? { id: b.ref } : {}),
    project_id: p.id, developer_id: p.developerId, property_id: unit?.id || null, kind: lead.kind, name: lead.name, phone: lead.phone,
    message: lead.message, source: lead.source, platform, visitor_hash: visitor, user_id: session?.uid || null,
  };
  const who = visitorInfo(req.headers, {
    cl_ft: req.cookies.get('cl_ft')?.value, cl_st: req.cookies.get('cl_st')?.value, ph_distinct_id: req.cookies.get('ph_distinct_id')?.value,
    userId: session?.uid, pageUrl: typeof b.page === 'string' ? b.page : null,
  });
  const { user_id: _u, ...track } = who;
  const saved = await insert('dev_leads', [{ ...row, ...track }], { returning: 'minimal' }).then(() => true)
    .catch(() => insert('dev_leads', [row], { returning: 'minimal' }).then(() => true).catch(() => false));

  // 2) tell the team (+ info@casa-libre.com)
  const url = `${SITE}${projectPath(p)}`;
  const subject = `${lead.kind === 'callback' ? 'Pedido de contacto' : 'Consulta por WhatsApp'}: ${p.name} — ${lead.name}`;
  const lines = leadLines({ lead, project: p, unit, developer: p.developer, url });
  const sent = await Promise.all(leadEmails(teamEmail()).map((to) => emailTo(to, subject, 'Nuevo interesado en un proyecto', lines, { label: 'Ver el proyecto', url }).catch(() => null)));

  // 3) count it
  if (PH_KEY) {
    await fetch(`${PH_HOST}/capture/`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: PH_KEY, event: 'project_lead_submitted', distinct_id: req.cookies.get('ph_distinct_id')?.value || `visitor:${visitor}`,
        properties: { site_country: COUNTRY.code, project_id: p.id, project_name: p.name, developer_id: p.developerId, unit_id: unit?.id || null, kind: lead.kind, source: lead.source, platform, saved } }),
      signal: AbortSignal.timeout(2500),
    }).catch(() => {});
  }
  return out({ ok: true, saved, emailed: sent.some((r) => r?.ok) });
}
