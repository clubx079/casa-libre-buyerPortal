// Developer sales page (/para-desarrolladores, Roland 2026-12-07): form checks, bot detection,
// recipients from DEVELOPER_CONTACT_EMAILS, the follow-up email, and tiers without prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSalesLead, parseEmails, teamRecipients, formToken, checkToken, botReasons, tooMany, _resetHits,
  followUpEmail, teamLines, MIN_FILL_MS,
} from '../lib/devpack/salesLead.js';
import { publicTiers } from '../lib/devpack/salesTiers.js';
import { DEFAULT_PLANS } from '../lib/devpack/core.js';

const ENV = { SESSION_SECRET: 'test-secret' };
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';
const GOOD = { name: 'Ana Pérez', company: 'Torres del Sur S.A.', email: 'Ana@TorresSur.com.py', phone: '+595 981 123 456', tier: 'destacado', lang: 'es' };

test('form: the four fields are required and checked', () => {
  const ok = parseSalesLead(GOOD);
  assert.equal(ok.ok, true);
  assert.equal(ok.lead.email, 'ana@torressur.com.py');
  assert.equal(ok.lead.tier, 'destacado');
  const bad = parseSalesLead({ name: 'A', company: '', email: 'nope', phone: '12', tier: 'gold' });
  assert.deepEqual(bad.fields, ['name', 'company', 'email', 'phone']);
  assert.equal(parseSalesLead({ ...GOOD, tier: 'gold' }).lead.tier, null);
});

test('recipients: DEVELOPER_CONTACT_EMAILS, comma separated, nothing else', () => {
  assert.deepEqual(parseEmails('info@casa-libre.com, Roland@x.co ;bad, info@casa-libre.com'), ['info@casa-libre.com', 'roland@x.co']);
  assert.deepEqual(teamRecipients({ DEVELOPER_CONTACT_EMAILS: 'omar@airosofts.com' }), ['omar@airosofts.com']);
  assert.deepEqual(teamRecipients({ developer_contact_emails: 'a@b.co,c@d.co' }), ['a@b.co', 'c@d.co']);
  assert.deepEqual(teamRecipients({}), []);   // empty → nobody is emailed
});

test('token: signed by us, tampering and garbage are caught', () => {
  const now = 1_765_000_000_000;
  const tok = formToken(now, ENV);
  assert.equal(checkToken(tok, now + 5000, ENV).ok, true);
  assert.equal(checkToken(tok, now + 5000, ENV).age, 5000);
  assert.equal(checkToken(tok.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a')), now, ENV).reason, 'bad_token');
  assert.equal(checkToken(tok, now, { SESSION_SECRET: 'other' }).reason, 'bad_token');
  assert.equal(checkToken('', now, ENV).reason, 'no_token');
});

test('bot check: a person passes; honeypot, speed, no token, crawler, links, no JS are flagged', () => {
  const t0 = 1_765_000_000_000;
  const tok = formToken(t0, ENV);
  const person = { ...GOOD, token: tok, website: '', js: 1 };
  assert.deepEqual(botReasons(person, { userAgent: UA, now: t0 + 20000, env: ENV }), []);
  assert.deepEqual(botReasons({ ...person, website: 'http://spam' }, { userAgent: UA, now: t0 + 20000, env: ENV }), ['honeypot']);
  assert.deepEqual(botReasons(person, { userAgent: UA, now: t0 + MIN_FILL_MS - 1, env: ENV }), ['too_fast']);
  assert.deepEqual(botReasons(person, { userAgent: UA, now: t0 + 2 * 86400e3, env: ENV }), ['stale']);
  assert.deepEqual(botReasons({ ...person, token: '' }, { userAgent: UA, now: t0 + 20000, env: ENV }), ['no_token']);
  assert.deepEqual(botReasons(person, { userAgent: 'python-requests/2.31', now: t0 + 20000, env: ENV }), ['bot_agent']);
  assert.deepEqual(botReasons(person, { userAgent: '', now: t0 + 20000, env: ENV }), ['bot_agent']);
  assert.deepEqual(botReasons({ ...person, company: 'Buy cheap www.spam.ru' }, { userAgent: UA, now: t0 + 20000, env: ENV }), ['links']);
  assert.deepEqual(botReasons({ ...person, js: undefined }, { userAgent: UA, now: t0 + 20000, env: ENV }), ['no_js']);
});

test('rate limit: more than 5 an hour from one IP', () => {
  _resetHits();
  const t = 1_765_000_000_000;
  for (let i = 0; i < 5; i++) assert.equal(tooMany('1.2.3.4', t + i), false);
  assert.equal(tooMany('1.2.3.4', t + 6), true);
  assert.equal(tooMany('5.6.7.8', t + 6), false);
  assert.equal(tooMany('1.2.3.4', t + 3600e3 + 10), false);   // an hour later it starts again
});

test('follow-up email: the admin prices, minimum terms and a call offer; no emojis, no unsubscribe line', () => {
  const lead = parseSalesLead(GOOD).lead;
  const plans = [
    { code: 'proyecto', name: 'Proyecto', priceUsd: 49, minMonths: 1, active: true },
    { code: 'destacado', name: 'Destacado', priceUsd: 129, minMonths: 3, active: true },
    { code: 'lanzamiento', name: 'Lanzamiento', priceUsd: 299, minMonths: 3, active: false, comingSoon: true },
  ];
  const m = followUpEmail(lead, plans, { country: 'Paraguay', whatsapp: '+595 981 000 000' });
  const all = [m.subject, m.title, ...m.lines].join('\n');
  assert.match(all, /Proyecto: US\$49\/mes, mes a mes/);
  assert.match(all, /Destacado: US\$129\/mes, mínimo 3 meses/);
  assert.match(all, /Lanzamiento: US\$299\/mes, mínimo 3 meses \(próximamente\)/);
  assert.match(all, /Torres del Sur S\.A\./);
  assert.match(all, /llamada/);
  assert.match(all, /WhatsApp al \+595 981 000 000/);
  assert.match(m.subject, /^Casa-Libre:/);
  assert.doesNotMatch(all, /baja|unsubscribe|darte de baja|[\u{1F300}-\u{1FAFF}]/iu);
  const en = followUpEmail({ ...lead, lang: 'en' }, plans);
  assert.match(en.lines.join('\n'), /Featured: US\$129\/month, 3-month minimum/);   // plan names in the lead's language
  assert.ok(teamLines(lead, { country: 'Paraguay' }).includes('Interested in: Destacado'));
});

test('sales page tiers: features only, never a price', () => {
  const tiers = publicTiers(DEFAULT_PLANS);
  assert.deepEqual(tiers.map((t) => t.code), ['proyecto', 'destacado', 'lanzamiento']);
  for (const t of tiers) assert.equal('priceUsd' in t, false);
  assert.equal(JSON.stringify(tiers).includes('49'), false);
  assert.equal(tiers[0].maxUnits, 20);
  assert.equal(tiers[1].maxUnits, 0);       // 0 = unlimited on the page
  assert.equal(tiers[2].comingSoon, true);
});

test('plan names follow the page language (cards, dropdown, follow-up email)', async () => {
  const { tierName } = await import('../lib/devpack/salesTiers.js');
  assert.equal(tierName('proyecto', 'Proyecto', 'en'), 'Project');
  assert.equal(tierName('destacado', 'Destacado', 'pt'), 'Destaque');
  assert.equal(tierName('lanzamiento', 'Lanzamiento', 'es'), 'Lanzamiento');
  assert.equal(tierName('destacado', 'Destacado Plus', 'es'), 'Destacado Plus');   // the admin's name stays in Spanish
  assert.equal(tierName('other', 'Other', 'en'), 'Other');
});

test('the developer never gets an email with the pricing (owner 2026-12-08): only the team is emailed', async () => {
  const { readFileSync } = await import('node:fs');
  const route = readFileSync(new URL('../app/api/para-desarrolladores/route.js', import.meta.url), 'utf8');
  assert.doesNotMatch(route, /followUpEmail\(|emailTo\(lead\.email/);
  assert.match(route, /teamRecipients\(\)/);
  const page = readFileSync(new URL('../components/devpack/DeveloperSales.js', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /te enviamos los precios|email you the pricing|emailed you the pricing|send you the pricing/i);
});

// one lead per person (owner 2026-12-08)
import { repeatQueries, REPEAT_MIN } from '../lib/devpack/salesLead.js';
test('repeatQueries: same form id, or same email / phone within the window', () => {
  const now = Date.parse('2026-12-08T20:00:00Z');
  const qs = repeatQueries({ ref: '11111111-2222-4333-8444-555555555555', email: 'a@b.com', phone: '+595 981 000' }, now);
  assert.equal(qs.length, 2);
  assert.equal(qs[0], 'select=id&id=eq.11111111-2222-4333-8444-555555555555&limit=1');
  assert.match(qs[1], /is_bot=eq\.false/);
  assert.ok(qs[1].includes(`created_at=gte.${new Date(now - REPEAT_MIN * 60e3).toISOString()}`));
  assert.ok(decodeURIComponent(qs[1]).includes('or=(email.eq."a@b.com",phone.eq."+595 981 000")'));
  assert.equal(repeatQueries({ ref: 'nope', email: '', phone: '' }).length, 0);
});
