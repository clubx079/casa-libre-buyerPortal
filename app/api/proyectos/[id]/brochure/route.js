// Brochure download: GET /api/proyectos/<projectId>/brochure[?desde=<web|app|…>]
// Counts it (projects.brochure_downloads) and logs who / from where like the other developer links
// (dev_clicks kind 'brochure', migration 037 — shown in the admin's New development leads), then
// redirects to the PDF. Bots and the developer's own account are not counted (owner 2026-12-07).
import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { publicOrigin } from '@/lib/publicOrigin';
import { select, update, insert } from '@/lib/db';
import { getLiveProjectById, projectPath } from '@/lib/devpack/data';
import { getClientIP } from '@/lib/ip';
import { clickContext } from '@/lib/devpack/clickContext';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp\/|preview|curl\/|wget|python-requests|headless/i;

export async function GET(req, { params }) {
  const p = /^[0-9a-f-]{36}$/i.test(params.id) ? await getLiveProjectById(params.id) : null;
  if (!p?.brochureUrl) return NextResponse.redirect(new URL(p ? projectPath(p) : '/proyectos', publicOrigin(req)), 302);
  const from = String(req.nextUrl.searchParams.get('desde') || 'web').replace(/[^a-z_-]/gi, '').slice(0, 24) || 'web';
  const target = new URL(p.brochureUrl, publicOrigin(req));
  const ua = req.headers.get('user-agent') || '';
  const { who, own } = BOT.test(ua) && from !== 'app' ? { own: true } : await clickContext(req, p.developerId);
  if (!own) {
    const [row] = await select('projects', `select=brochure_downloads&id=eq.${p.id}&limit=1`).catch(() => []);
    await update('projects', `id=eq.${p.id}`, { brochure_downloads: (row?.brochure_downloads || 0) + 1 }, { returning: 'minimal' }).catch(() => {});
    const day = new Date().toISOString().slice(0, 10);
    const visitor = crypto.createHash('sha256').update(`${getClientIP(req) || ''}|${ua}|${day}`).digest('hex').slice(0, 32);
    await insert('dev_clicks', [{
      project_id: p.id, developer_id: p.developerId, kind: 'brochure', target_url: target.toString().slice(0, 500), source: from,
      platform: from === 'app' ? 'app' : 'web', visitor_hash: visitor, ...who,
    }], { returning: 'minimal' }).catch(() => {});
  }
  const res = NextResponse.redirect(target, 302);
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
}
