// Developer link from a project page: GET /api/proyectos/<projectId>/go?to=website|instagram|facebook&desde=<card|…>
// Logs who / from where (dev_clicks, migration 037; skipped quietly without it) and sends the visitor on to the
// developer's link WITH our UTM tags (utm_source=casa-libre, utm_medium=new_development, utm_campaign=<project>,
// utm_content=<link>) so the developer's own analytics see Casa-Libre too. Owner 2026-12-06.
import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { insert } from '@/lib/db';
import { getLiveProjectById, projectPath } from '@/lib/devpack/data';
import { getSession } from '@/lib/auth';
import { getClientIP } from '@/lib/ip';
import { publicOrigin } from '@/lib/publicOrigin';
import { visitorInfo, utmLink } from '@/lib/devpack/track';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp\/|preview|curl\/|wget|python-requests|headless/i;
const KINDS = ['website', 'instagram', 'facebook'];

export async function GET(req, { params }) {
  const sp = req.nextUrl.searchParams;
  const to = KINDS.includes(sp.get('to')) ? sp.get('to') : 'website';
  const from = String(sp.get('desde') || 'web').replace(/[^a-z_-]/gi, '').slice(0, 24) || 'web';
  const p = /^[0-9a-f-]{36}$/i.test(params.id) ? await getLiveProjectById(params.id) : null;
  if (!p) return NextResponse.redirect(new URL('/propiedades?type=proyectos', publicOrigin(req)), 302);
  const raw = p.developer?.[to] || null;
  const target = raw ? utmLink(raw, { project: p.slug, content: to }) : null;
  if (!target) return NextResponse.redirect(new URL(projectPath(p), publicOrigin(req)), 302);

  const ua = req.headers.get('user-agent') || '';
  if (!BOT.test(ua)) {
    const day = new Date().toISOString().slice(0, 10);
    const visitor = crypto.createHash('sha256').update(`${getClientIP(req) || ''}|${ua}|${day}`).digest('hex').slice(0, 32);
    let session = null; try { session = getSession(); } catch { /* signed out */ }
    const who = visitorInfo(req.headers, { cl_ft: req.cookies.get('cl_ft')?.value, ph_distinct_id: req.cookies.get('ph_distinct_id')?.value, userId: session?.uid });
    await insert('dev_clicks', [{
      project_id: p.id, developer_id: p.developerId, kind: to, target_url: target.slice(0, 500), source: from,
      platform: from === 'app' ? 'app' : 'web', visitor_hash: visitor, ...who,
    }], { returning: 'minimal' }).catch(() => {});
  }
  const res = NextResponse.redirect(target, 302);
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
}
