// WhatsApp enquiry: GET /api/proyectos/<projectId>/wa?unidad=<propertyId>&desde=<web|app|map|listing|…>&ref=<leadId>
// Also logs who / from where (dev_clicks kind 'whatsapp', migration 037; ref = the form just filled in).
// No account needed. Counts the tap (dev_enquiries + PostHog), picks the next of the developer's
// sales numbers (round robin, up to the plan's maxWhatsapp) and redirects to wa.me with a ready
// message naming the project and the unit.
import { NextResponse } from 'next/server';
import { publicOrigin } from '@/lib/publicOrigin';
import crypto from 'crypto';
import { select, insert, update } from '@/lib/db';
import { getLiveProjectById, projectPath, getConfig } from '@/lib/devpack/data';
import { planByCode, pickWaNumber, waMessage, waUrl } from '@/lib/devpack/core';
import { SITE } from '@/lib/site';
import { COUNTRY } from '@/lib/country';
import { getClientIP } from '@/lib/ip';
import { getSession } from '@/lib/auth';
import { visitorInfo, isUuid } from '@/lib/devpack/track';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp\/|preview|curl\/|wget|python-requests|headless/i;
const PH_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const PH_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com';

export async function GET(req, { params }) {
  const sp = req.nextUrl.searchParams;
  const from = String(sp.get('desde') || 'web').replace(/[^a-z_-]/gi, '').slice(0, 24) || 'web';
  const p = /^[0-9a-f-]{36}$/i.test(params.id) ? await getLiveProjectById(params.id) : null;
  if (!p) return NextResponse.redirect(new URL('/proyectos', publicOrigin(req)), 302);
  const unitId = sp.get('unidad');
  const unit = unitId ? p.units.find((u) => u.id === unitId) || null : null;

  const [dev] = await select('developers', `select=id,sales_whatsapp,wa_rotation&id=eq.${p.developerId}&limit=1`);
  const [sub] = await select('dev_subscriptions', `select=plan_code&developer_id=eq.${p.developerId}&status=in.(active,past_due,canceling)&limit=1`).catch(() => []);
  const plan = planByCode(await getConfig(), sub?.plan_code);
  const pick = pickWaNumber(dev?.sales_whatsapp, dev?.wa_rotation || 0, plan?.maxWhatsapp || 1);
  if (!pick.number) return NextResponse.redirect(new URL(projectPath(p), publicOrigin(req)), 302);

  const url = `${SITE}${projectPath(p)}?utm_source=casa-libre&utm_medium=whatsapp&utm_campaign=new_development&utm_content=${encodeURIComponent(p.slug)}`;
  const ref = isUuid(sp.get('ref')) ? sp.get('ref') : null;
  const text = waMessage({ projectName: p.name, unit: unit && { label: unit.label, type: unit.type, m2: unit.m2 }, url });
  const ua = req.headers.get('user-agent') || '';
  const counted = !BOT.test(ua) || from === 'app';
  if (counted) {
    // optimistic round robin: a lost race just reuses a number, never fails the tap
    await update('developers', `id=eq.${dev.id}&wa_rotation=eq.${dev.wa_rotation || 0}`, { wa_rotation: pick.next }, { returning: 'minimal' }).catch(() => {});
    const day = new Date().toISOString().slice(0, 10);
    const visitor = crypto.createHash('sha256').update(`${getClientIP(req) || ''}|${ua}|${day}`).digest('hex').slice(0, 32);
    await insert('dev_enquiries', [{
      project_id: p.id, property_id: unit?.id || null, developer_id: p.developerId, whatsapp_to: pick.number,
      source: from, platform: from === 'app' ? 'app' : 'web', visitor_hash: visitor,
    }], { returning: 'minimal' }).catch(() => {});
    // who / where (migration 037; skipped quietly without it)
    let session = null; try { session = getSession(); } catch { /* signed out */ }
    const who = visitorInfo(req.headers, { cl_ft: req.cookies.get('cl_ft')?.value, ph_distinct_id: req.cookies.get('ph_distinct_id')?.value, userId: session?.uid });
    await insert('dev_clicks', [{
      project_id: p.id, developer_id: p.developerId, property_id: unit?.id || null, lead_id: ref, kind: 'whatsapp',
      target_url: `wa.me/${pick.number}`, source: from, platform: from === 'app' ? 'app' : 'web', visitor_hash: visitor, ...who,
    }], { returning: 'minimal' }).catch(() => {});
    if (ref) await update('dev_leads', `id=eq.${ref}&whatsapp_opened_at=is.null`, { whatsapp_opened_at: new Date().toISOString() }, { returning: 'minimal' }).catch(() => {});
    if (PH_KEY) {
      await fetch(`${PH_HOST}/capture/`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: PH_KEY, event: 'project_whatsapp_click', distinct_id: req.cookies.get('ph_distinct_id')?.value || `visitor:${visitor}`,
          properties: { site_country: COUNTRY.code, project_id: p.id, project_name: p.name, developer_id: p.developerId, unit_id: unit?.id || null, source: from, sponsored: p.sponsored } }),
        signal: AbortSignal.timeout(2500),
      }).catch(() => {});
    }
  }
  const res = NextResponse.redirect(waUrl(pick.number, text), 302);
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
}
