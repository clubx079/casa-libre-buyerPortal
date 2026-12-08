// Developer sales page (/para-desarrolladores, Roland 2026-12-07): the "Contact sales for pricing"
// form. No prices on the page; the lead is saved (dev_sales_leads, migration 042), forwarded to the
// team (env DEVELOPER_CONTACT_EMAILS, comma separated). The developer gets NO email (owner 2026-12-08:
// never send the pricing; followUpEmail below is unused). Bot-looking submissions are saved with is_bot = true and NOT forwarded.
// Server only (node crypto). Tests: tests/devpackSalesLead.test.mjs.
import crypto from 'crypto';
import { tierName } from './salesTiers.js';

export const MIN_FILL_MS = 3000;            // a person needs more than 3 s to fill 4 fields
export const MAX_TOKEN_AGE_MS = 24 * 3600e3; // the page's token is good for a day
export const PER_IP_PER_HOUR = 5;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const URLISH = /(https?:\/\/|www\.|\.(com|net|org|ru|xyz|top|info|biz)\b|<|>|\[url)/i;
const BOT_UA = /bot|crawl|spider|slurp|facebookexternalhit|preview|curl\/|wget|python|httpclient|axios|node-fetch|go-http|java\/|headless|phantom|lighthouse|scrapy/i;
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// "a@x.com, b@y.com; c@z.com" → unique valid lower-case addresses
export function parseEmails(list) {
  return [...new Set(String(list || '').split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter((e) => EMAIL.test(e)))];
}
// The team addresses for these leads: DEVELOPER_CONTACT_EMAILS (the owner adds info@casa-libre.com and
// others). Empty → nobody is emailed (the lead is still saved and shows in the admin).
export const teamRecipients = (env = process.env) => parseEmails(env.DEVELOPER_CONTACT_EMAILS || env.developer_contact_emails || '');

// The form → { ok, lead } | { ok: false, fields: [...] }
export function parseSalesLead(b = {}) {
  const lead = {
    name: clip(b.name, 90), company: clip(b.company, 120), email: clip(b.email, 160).toLowerCase(),
    phone: clip(b.phone, 40), tier: ['proyecto', 'destacado', 'lanzamiento'].includes(b.tier) ? b.tier : null,
    lang: ['es', 'en', 'pt'].includes(b.lang) ? b.lang : 'es', page: clip(b.page, 500) || null,
  };
  const fields = [];
  if (lead.name.length < 2) fields.push('name');
  if (lead.company.length < 2) fields.push('company');
  if (!EMAIL.test(lead.email)) fields.push('email');
  const digits = lead.phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) fields.push('phone');
  return fields.length ? { ok: false, fields } : { ok: true, lead };
}

// ── the page's signed timestamp (proves the form was loaded from our page, and when) ──────────
const secret = (env = process.env) => String(env.SESSION_SECRET || env.CRON_SECRET || 'casa-libre-dev-sales');
export function formToken(now = Date.now(), env = process.env) {
  const ts = String(now);
  return `${ts}.${crypto.createHmac('sha256', secret(env)).update(`dev-sales|${ts}`).digest('hex').slice(0, 24)}`;
}
// → { ok, age } | { ok: false, reason: 'no_token' | 'bad_token' }
export function checkToken(token, now = Date.now(), env = process.env) {
  const m = /^(\d{10,14})\.([0-9a-f]{24})$/.exec(String(token || ''));
  if (!m) return { ok: false, reason: 'no_token' };
  const want = crypto.createHmac('sha256', secret(env)).update(`dev-sales|${m[1]}`).digest('hex').slice(0, 24);
  if (!crypto.timingSafeEqual(Buffer.from(want), Buffer.from(m[2]))) return { ok: false, reason: 'bad_token' };
  return { ok: true, age: now - Number(m[1]) };
}

// Why this submission looks like a bot ([] = a person). Any reason → saved as is_bot, not forwarded.
//   honeypot      the hidden "website" field was filled (people never see it)
//   no_token / bad_token  not sent from our page
//   too_fast      sent less than 3 s after the page loaded
//   stale         the page was opened more than a day ago
//   bot_agent     the browser says it's a crawler / script
//   links         a link typed into the name or company
//   no_js         the form's JS marker is missing (plain HTML posts)
export function botReasons(b = {}, { userAgent = '', now = Date.now(), env = process.env } = {}) {
  const r = [];
  if (String(b.website || '').trim()) r.push('honeypot');
  const t = checkToken(b.token, now, env);
  if (!t.ok) r.push(t.reason);
  else if (t.age < MIN_FILL_MS) r.push('too_fast');
  else if (t.age > MAX_TOKEN_AGE_MS) r.push('stale');
  if (!userAgent || BOT_UA.test(userAgent)) r.push('bot_agent');
  if (URLISH.test(String(b.name || '')) || URLISH.test(String(b.company || ''))) r.push('links');
  if (b.js !== 1 && b.js !== '1') r.push('no_js');
  return r;
}

// Per-instance rate limit: more than 5 forms an hour from one IP → the rest count as bots.
const HITS = new Map();
export function tooMany(ip, now = Date.now()) {
  const key = String(ip || 'unknown');
  const list = (HITS.get(key) || []).filter((t) => now - t < 3600e3);
  list.push(now); HITS.set(key, list);
  if (HITS.size > 5000) HITS.clear();
  return list.length > PER_IP_PER_HOUR;
}
export const _resetHits = () => HITS.clear();

// ── emails ──────────────────────────────────────────────────────────────────────────────────
export const TIER_NAMES = { proyecto: 'Proyecto', destacado: 'Destacado', lanzamiento: 'Lanzamiento' };

// The team's copy (English labels for the team, the lead's own words as typed).
export function teamLines(lead, { country = '', bot = [] } = {}) {
  return [
    `Name: ${lead.name}`, `Company: ${lead.company}`, `Email: ${lead.email}`, `Phone / WhatsApp: ${lead.phone}`,
    ...(lead.tier ? [`Interested in: ${TIER_NAMES[lead.tier]}`] : []),
    ...(country ? [`Site: Casa-Libre ${country}`] : []),
    ...(lead.page ? [`Page: ${lead.page}`] : []),
    ...(bot.length ? [`Bot check: ${bot.join(', ')}`] : []),
  ];
}

const usd = (n) => `US$${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
// The follow-up to the developer: the pricing (from the admin's plans) + an offer of a call. Spanish
// (voseo) / English / Portuguese like the page. No emojis, no unsubscribe line (owner rules).
export function followUpEmail(lead, plans = [], { country = '', whatsapp = '' } = {}) {
  const live = plans.filter((p) => TIER_NAMES[p.code]);
  const L = lead.lang;
  const t = (es, en, pt) => (L === 'en' ? en : L === 'pt' ? pt : es);
  const per = t('/mes', '/month', '/mês');
  const minTxt = (p) => (p.minMonths > 1 ? t(`, mínimo ${p.minMonths} meses`, `, ${p.minMonths}-month minimum`, `, mínimo de ${p.minMonths} meses`) : t(', mes a mes', ', month to month', ', mês a mês'));
  const soon = (p) => (p.comingSoon || p.active === false ? t(' (próximamente)', ' (coming soon)', ' (em breve)') : '');
  const subject = t('Casa-Libre: precios para desarrolladoras', 'Casa-Libre: pricing for developers', 'Casa-Libre: preços para incorporadoras');
  const title = t(`Hola ${lead.name}, estos son nuestros planes`, `Hi ${lead.name}, here is our pricing`, `Olá ${lead.name}, estes são nossos planos`);
  const lines = [
    t(`Gracias por tu interés en publicar los proyectos de ${lead.company} en Casa-Libre${country ? ` ${country}` : ''}.`,
      `Thank you for your interest in listing ${lead.company}'s projects on Casa-Libre${country ? ` ${country}` : ''}.`,
      `Obrigado pelo interesse em anunciar os projetos da ${lead.company} na Casa-Libre${country ? ` ${country}` : ''}.`),
    ...live.map((p) => `${tierName(p.code, p.name, L)}: ${usd(p.priceUsd)}${per}${minTxt(p)}${soon(p)}`),
    t('Todos los precios son en dólares, por mes y por país. Pagando 6 o 12 meses por adelantado tenés descuento.',
      'All prices are in US dollars, per month and per country. Paying 6 or 12 months in advance gets a discount.',
      'Todos os preços são em dólares, por mês e por país. Pagando 6 ou 12 meses adiantado você tem desconto.'),
    t('¿Coordinamos una llamada corta para ver qué plan le conviene a tu proyecto? Respondé este correo con el día y horario que te queden bien' + (whatsapp ? `, o escribinos por WhatsApp al ${whatsapp}.` : '.'),
      'Shall we set up a short call to see which plan fits your project? Reply to this email with a day and time that works for you' + (whatsapp ? `, or message us on WhatsApp at ${whatsapp}.` : '.'),
      'Vamos marcar uma ligação rápida para ver qual plano combina com o seu projeto? Responda este e-mail com o dia e horário que funcionam para você' + (whatsapp ? `, ou fale conosco pelo WhatsApp ${whatsapp}.` : '.')),
  ];
  return { subject, title, lines };
}

// ── one lead per person (owner 2026-12-08: "I submitted once but it shows twice") ─────────────
// The form sends one id per opening (ref); the server skips a send whose id is already saved, or
// whose email / phone already came in during the last REPEAT_MIN minutes (double tap, retry, re-open).
export const REPEAT_MIN = 30;
const q = (v) => `"${String(v).replace(/["\\]/g, '')}"`;
export function repeatQueries({ ref, email, phone }, now = Date.now()) {
  const out = [];
  if (/^[0-9a-f-]{36}$/i.test(String(ref || ''))) out.push(`select=id&id=eq.${ref}&limit=1`);
  const since = new Date(now - REPEAT_MIN * 60e3).toISOString();
  const ors = [email ? `email.eq.${q(email)}` : null, phone ? `phone.eq.${q(phone)}` : null].filter(Boolean);
  if (ors.length) out.push(`select=id&is_bot=eq.false&created_at=gte.${since}&or=(${encodeURIComponent(ors.join(','))})&limit=1`);
  return out;
}
