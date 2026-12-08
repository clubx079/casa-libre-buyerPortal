// POST /api/para-desarrolladores — the "Contact sales for pricing" form on /para-desarrolladores
// { name, company, email, phone, tier?, lang, page, token, website (honeypot), js }
// 1) bot check (lib/devpack/salesLead.js botReasons + per-IP limit) → bots get the same "ok" answer,
//    are saved with is_bot = true and are NOT forwarded anywhere;
// 2) saved in dev_sales_leads (migration 042; without the table the emails still go out);
// 3) forwarded to the team: env DEVELOPER_CONTACT_EMAILS (comma separated) — nothing else;
// 4) follow-up to the developer with the pricing (admin plans) and an offer of a call.
import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { insert, update } from '@/lib/db';
import { getClientIP } from '@/lib/ip';
import { COUNTRY } from '@/lib/country';
import { displayPhone } from '@/lib/support';
import { getConfig } from '@/lib/devpack/data';
import { emailTo } from '@/lib/devpack/account';
import { parseSalesLead, botReasons, tooMany, teamRecipients, teamLines, followUpEmail, formToken, TIER_NAMES } from '@/lib/devpack/salesLead';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const out = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });

// GET → { token }: the page asks for it when it loads (the page itself stays cacheable); the POST
// checks it was signed by us and how long the visitor took.
export async function GET() {
  return out({ token: formToken() });
}

export async function POST(req) {
  let b = {};
  try { b = await req.json(); } catch { /* empty → invalid below */ }
  const parsed = parseSalesLead(b);
  // a filled honeypot never sees field errors (bots learn nothing)
  if (!parsed.ok && !String(b.website || '').trim()) return out({ error: 'invalid', fields: parsed.fields }, 400);

  const ip = getClientIP(req) || '';
  const userAgent = req.headers.get('user-agent') || '';
  const bot = botReasons(b, { userAgent });
  if (tooMany(ip)) bot.push('rate_limited');
  const lead = parsed.ok ? parsed.lead : { name: String(b.name || '').slice(0, 90), company: String(b.company || '').slice(0, 120), email: String(b.email || '').slice(0, 160), phone: String(b.phone || '').slice(0, 40), tier: null, lang: 'es', page: null };

  const row = {
    id: crypto.randomUUID(), name: lead.name || '-', company: lead.company || '-', email: lead.email || '-', phone: lead.phone || '-',
    tier: lead.tier, lang: lead.lang, page_url: lead.page,
    ip_hash: ip ? crypto.createHash('sha256').update(`dev-sales|${ip}`).digest('hex').slice(0, 32) : null,
    user_agent: userAgent.slice(0, 300) || null, is_bot: bot.length > 0, bot_reasons: bot,
  };
  const saved = await insert('dev_sales_leads', [row], { returning: 'minimal' }).then(() => true).catch(() => false);

  // bots: same answer as a person, nothing forwarded
  if (bot.length) return out({ ok: true });

  // forward to the team (DEVELOPER_CONTACT_EMAILS only)
  const to = teamRecipients();
  const tierTxt = lead.tier ? ` (${TIER_NAMES[lead.tier]})` : '';
  const sentTeam = await Promise.all(to.map((addr) => emailTo(addr, `Developer sales lead: ${lead.company} - ${lead.name}${tierTxt}`, 'New developer asking for pricing', teamLines(lead, { country: COUNTRY.name }))
    .then((r) => !!r?.ok).catch(() => false)));

  // follow-up to the developer: pricing + an offer of a call
  let followed = false;
  if (String(process.env.DEV_SALES_FOLLOWUP || 'on').toLowerCase() !== 'off') {
    const cfg = await getConfig().catch(() => null);
    const mail = followUpEmail(lead, cfg?.plans || [], { country: COUNTRY.name, whatsapp: COUNTRY.businessWhatsApp ? displayPhone() : '' });
    followed = await emailTo(lead.email, mail.subject, mail.title, mail.lines).then((r) => !!r?.ok).catch(() => false);
  }

  if (saved) await update('dev_sales_leads', `id=eq.${row.id}`, { emailed_team: sentTeam.some(Boolean), followed_up: followed }, { returning: 'minimal' }).catch(() => {});
  return out({ ok: true });
}
