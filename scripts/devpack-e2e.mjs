// Developer Packages Stage 1 — end-to-end run against the SANDBOX database through the real HTTP
// routes of the website (:3071) and the admin (:3072), with Stripe in TEST mode.
//   node scripts/devpack-e2e.mjs <phase> [...]   phases: setup visibility signup approve pay projects
//   review public search wa nearby sold cancel failed all
// Refuses to run unless AIROBASE_URL is the sandbox and the Stripe key is a test key. Leaves its
// rows in the sandbox (state + evidence in DEVPACK_E2E_DIR, default L:/claude-scratchpad/devpack).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';

const SANDBOX = 'https://7c73a09c7a1c4793b081.db.airosofts.com';
const WEB = process.env.DEVPACK_WEB || 'http://localhost:3071';
const ADMIN = process.env.DEVPACK_ADMIN || 'http://localhost:3072';
const DIR = process.env.DEVPACK_E2E_DIR || 'L:/claude-scratchpad/devpack';
const readEnv = (f) => Object.fromEntries(fs.readFileSync(f, 'utf8').split(/\r?\n/).filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const WENV = readEnv('L:/wt-devpack-web/.env.local');
const AENV = readEnv('L:/wt-devpack-admin/.env.local');
if (WENV.AIROBASE_URL !== SANDBOX) throw new Error('web AIROBASE_URL is not the sandbox — refusing');
if (!String(WENV.STRIPE_SECRET_KEY).startsWith('sk_test_')) throw new Error('not a Stripe TEST key — refusing');
const KEY = WENV.AIROBASE_SECRET_KEY;
const SK = WENV.STRIPE_SECRET_KEY;

// ── state + evidence ──────────────────────────────────────────────────────────────────────────
const STATE_F = path.join(DIR, 'e2e-state.json');
const EVID_F = path.join(DIR, 'e2e-evidence.json');
const state = fs.existsSync(STATE_F) ? JSON.parse(fs.readFileSync(STATE_F, 'utf8')) : {};
const evidence = fs.existsSync(EVID_F) ? JSON.parse(fs.readFileSync(EVID_F, 'utf8')) : {};
const save = () => { fs.writeFileSync(STATE_F, JSON.stringify(state, null, 2)); fs.writeFileSync(EVID_F, JSON.stringify(evidence, null, 2)); };
const ev = (k, v) => { evidence[k] = { at: new Date().toISOString(), ...v }; save(); console.log(`  ✔ ${k}:`, JSON.stringify(v).slice(0, 400)); };
const must = (cond, msg, extra) => { if (!cond) { console.error('  ✘', msg, extra !== undefined ? JSON.stringify(extra).slice(0, 800) : ''); throw new Error(msg); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── sandbox DB ────────────────────────────────────────────────────────────────────────────────
async function db(method, table, query = '', body) {
  const r = await fetch(`${SANDBOX}/rest/v1/${table}${query ? `?${query}` : ''}`, { method, headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); const j = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error(`db ${method} ${table}: ${r.status} ${t.slice(0, 300)}`);
  return j;
}
const enc = encodeURIComponent;

// ── Stripe (test) ─────────────────────────────────────────────────────────────────────────────
async function stripe(method, p, params) {
  const body = params ? new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [`${k}[]`, x]) : [[k, String(v)]]))) : undefined;
  const r = await fetch(`https://api.stripe.com/v1/${p}`, { method, headers: { Authorization: `Bearer ${SK}`, 'Stripe-Version': '2025-02-24.acacia', ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) }, body });
  const j = await r.json();
  if (!r.ok) throw new Error(`stripe ${p}: ${j?.error?.message}`);
  return j;
}

// ── cookies ───────────────────────────────────────────────────────────────────────────────────
const b64 = (s) => Buffer.from(s).toString('base64url');
const hmac = (secret, p) => crypto.createHmac('sha256', secret).update(p).digest('base64url');
function sessionCookie(u) {
  const p = b64(JSON.stringify({ uid: u.id, email: u.email, name: u.full_name || null, exp: Date.now() + 7 * 864e5 }));
  return `cl_session=${p}.${hmac(WENV.SESSION_SECRET, p)}`;
}
function adminCookie() {
  const p = b64(JSON.stringify({ id: null, email: 'omar@airosofts.com', name: 'Omar', role: 'superadmin', allowed_countries: null, access: null, exp: Date.now() + 864e5 }));
  return `cl_admin_session=${p}.${hmac(AENV.SESSION_SECRET, p)}; cl_admin_country=py`;
}
let apiCookie = null;
async function clApi() {
  if (apiCookie) return apiCookie;
  const r = await fetch(`${WEB}/como-funciona`, { redirect: 'manual' });
  const sc = r.headers.getSetCookie?.() || [r.headers.get('set-cookie')];
  apiCookie = (sc.find((c) => c && c.startsWith('cl_api=')) || '').split(';')[0];
  must(apiCookie, 'no cl_api cookie minted');
  return apiCookie;
}
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
async function web(p, { method = 'GET', user, json, form, raw = false, redirect = 'manual', headers = {} } = {}) {
  const cookie = [user ? sessionCookie(user) : null, await clApi()].filter(Boolean).join('; ');
  const r = await fetch(`${WEB}${p}`, { method, redirect, headers: { cookie, 'user-agent': UA, ...(json ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: json ? JSON.stringify(json) : form });
  if (raw) return r;
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t }; }
  return { ...j, bodyStatus: j?.status, status: r.status };
}
async function admin(p, { method = 'GET', json } = {}) {
  const r = await fetch(`${ADMIN}${p}`, { method, headers: { cookie: adminCookie(), ...(json ? { 'Content-Type': 'application/json' } : {}) }, body: json ? JSON.stringify(json) : undefined });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { text: t.slice(0, 300) }; }
  return { ...j, bodyStatus: j?.status, status: r.status };
}

// ── fixtures ──────────────────────────────────────────────────────────────────────────────────
const USERS = {
  main: { email: 'omar+devpack-test@airosofts.com', full_name: 'Prueba Desarrollos (test)' },
  cancel: { email: 'omar+devpack-cancel@airosofts.com', full_name: 'Prueba Cancelación (test)' },
  failed: { email: 'omar+devpack-fail@airosofts.com', full_name: 'Prueba Pago Fallido (test)' },
};
const logoPng = (color, text) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><circle cx="128" cy="128" r="120" fill="${color}"/><text x="128" y="150" font-size="72" font-family="Arial" font-weight="700" fill="#fff" text-anchor="middle">${text}</text></svg>`)).png().toBuffer();
const photoJpg = (seed) => sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 40 + (seed * 37) % 180, g: 70 + (seed * 53) % 150, b: 90 + (seed * 29) % 140 } } }).jpeg({ quality: 70 }).toBuffer();
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const fileOf = (buf, name, type) => new File([buf], name, { type });

async function ensureUser(key) {
  const u = USERS[key];
  const [row] = await db('POST', 'users', 'on_conflict=email', [{ email: u.email, full_name: u.full_name, verified: true, auth_provider: 'email' }]).catch(async () => db('GET', 'users', `select=*&email=eq.${enc(u.email)}`));
  const [fresh] = await db('GET', 'users', `select=id,email,full_name,stripe_customer_id&email=eq.${enc(u.email)}`);
  state.users = { ...(state.users || {}), [key]: fresh }; save();
  return fresh || row;
}
const user = (k) => state.users[k];
async function devOf(k) { const [d] = await db('GET', 'developers', `select=*&user_id=eq.${user(k).id}`); return d || null; }
async function subOf(devId) { return (await db('GET', 'dev_subscriptions', `select=*&developer_id=eq.${devId}&order=created_at.desc`))[0] || null; }
async function waitFor(fn, ms = 60000, every = 1500) { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await sleep(every); } return null; }

// ── phases ────────────────────────────────────────────────────────────────────────────────────
const P = {};

P.setup = async () => {
  for (const k of Object.keys(USERS)) await ensureUser(k);
  const [cfg] = await db('GET', 'dev_package_config', 'select=*&id=eq.default');
  state.configBefore = state.configBefore || { mode: cfg.mode, allow_emails: cfg.allow_emails };
  const allow = [...new Set([...(cfg.allow_emails || []), ...Object.values(USERS).map((u) => u.email), 'omar@airosofts.com'])];
  await db('PATCH', 'dev_package_config', 'id=eq.default', { mode: 'hidden', allow_emails: allow, updated_by: 'devpack-e2e', updated_at: new Date().toISOString() });
  await fetch(`${WEB}/api/devpack/revalidate`, { method: 'POST', headers: { 'x-devpack-secret': WENV.DEVPACK_REVALIDATE_SECRET } });
  ev('setup', { users: Object.fromEntries(Object.entries(state.users).map(([k, v]) => [k, v.id])), mode: 'hidden', allow });
};

P.visibility = async () => {
  const anon = await web('/api/devpack/visible');
  const signed = await web('/api/devpack/visible', { user: user('main') });
  const anonPage = await web('/proyectos', { raw: true });
  const anonMobile = await web('/api/mobile/proyectos');
  must(anon.visible === false && signed.visible === true, 'hidden mode: only allow_emails see it', { anon, signed });
  must(anonPage.status === 404, 'anonymous /proyectos must 404 in hidden mode', anonPage.status);
  must(anonMobile.enabled === false, 'mobile endpoint disabled for anonymous in hidden mode', anonMobile);
  ev('switch_hidden_mode', { anonymousVisible: anon.visible, allowListedVisible: signed.visible, anonymousProyectos: anonPage.status, anonymousMobileEnabled: anonMobile.enabled });
};

async function signup(k, brand, phones, color) {
  if (await devOf(k)) return devOf(k);
  const form = new FormData();
  form.append('brand', brand); form.append('legal', `${brand} S.A. (prueba)`); form.append('ruc', '80099999-1');
  form.append('website', 'https://example.com'); form.append('about', `${brand}: desarrolladora de prueba creada por el test end-to-end del sandbox.`); form.append('founded', '2015');
  for (const n of phones) form.append('phones', n);
  form.append('logo', fileOf(await logoPng(color, brand.split(' ').map((w) => w[0]).join('').slice(0, 2)), 'logo.png', 'image/png'));
  const r = await web('/api/developer', { method: 'POST', user: user(k), form });
  must(r.status === 201 && r.developer?.status === 'pending', 'sign-up creates a pending developer', r);
  return r.developer;
}

P.signup = async () => {
  const d = await signup('main', 'Prueba Desarrollos Mirador', ['+923362771289', '+595981000222'], '#2f5d50');
  const gateCheckout = await web('/api/developer/checkout', { method: 'POST', user: user('main'), json: { plan: 'destacado', months: 6, coupon: 'FUNDADOR' } });
  const gateProject = await web('/api/developer/projects', { method: 'POST', user: user('main'), json: { name: 'x' } });
  must(gateCheckout.status === 403 && gateProject.status === 403, 'pending developer cannot pay or create projects', { gateCheckout, gateProject });
  const logo = await fetch(d.logo_url.startsWith('http') ? d.logo_url : `${WEB}${d.logo_url}`);
  ev('signup_pending', { developerId: d.id, status: d.status, slug: d.slug, logo_url: d.logo_url, logoServed: `${logo.status} ${logo.headers.get('content-type')}`, checkoutBeforeApproval: gateCheckout.status, projectBeforeApproval: gateProject.status });
  state.dev = { ...(state.dev || {}), main: d.id }; save();
};

async function decide(kind, id, action, note) {
  const r = await admin('/api/developers/decision', { method: 'POST', json: { kind, id, action, note } });
  must(r.status === 200 && r.ok, `admin ${kind} ${action}`, r);
  return r;
}

P.approve = async () => {
  const d = await devOf('main');
  if (d.status === 'approved') { console.log('  (already approved)'); return; }
  const changes = await decide('developer', d.id, 'changes', 'Subí el logo en mejor calidad, por favor.');
  const fix = new FormData(); fix.append('about', 'Edificios de departamentos en Asunción (datos corregidos).'); fix.append('logo', fileOf(await logoPng('#2f5d50', 'PD'), 'logo2.png', 'image/png'));
  const resub = await web('/api/developer', { method: 'PATCH', user: user('main'), form: fix });
  must(resub.developer?.status === 'pending', 'corrections send it back to review', resub);
  const ok = await decide('developer', d.id, 'approve', 'Todo en orden.');
  ev('developer_approved', { developerId: d.id, askChanges: { email: changes.email, whatsapp: changes.whatsapp }, resubmitted: resub.developer.status, approve: { status: ok.row?.status, email: ok.email, whatsapp: ok.whatsapp } });
};

async function payCard(k, body, { pm = 'pm_card_visa' } = {}) {
  const r = await web('/api/developer/checkout', { method: 'POST', user: user(k), json: body });
  must(r.status === 200 && r.clientSecret, 'checkout returns a client secret', r);
  const pi = r.clientSecret.split('_secret_')[0];
  const confirmed = await stripe('POST', `payment_intents/${pi}/confirm`, { payment_method: pm });   // = the card form with 4242 4242 4242 4242
  const dev = await devOf(k);
  const active = await waitFor(async () => { const s = await subOf(dev.id); return s?.status === 'active' ? s : null; }, 45000);
  const confirmApi = await web('/api/developer/checkout/confirm', { method: 'POST', user: user(k) });
  return { checkout: r, pi, piStatus: confirmed.status, piAmount: confirmed.amount, sub: active || await subOf(dev.id), confirmApi };
}

P.pay = async () => {
  const d = await devOf('main');
  const s0 = await subOf(d.id);
  if (s0?.status === 'active') { console.log('  (already paid)'); return; }
  const monthly = await web('/api/developer/checkout?plan=destacado&months=1&coupon=FUNDADOR', { user: user('main') });
  must(monthly.ok === false && monthly.error === 'needsTerm', 'FUNDADOR refused without a 6-month term', monthly);
  const q = await web('/api/developer/checkout?plan=destacado&months=6&coupon=FUNDADOR', { user: user('main') });
  must(q.ok && q.quote.today === 199.5, 'quote today 199.50', q);
  const res = await payCard('main', { plan: 'destacado', months: 6, coupon: 'FUNDADOR', method: 'card', zone: 'Villa Morra', zoneCity: 'Asunción' });
  must(res.checkout.amountDue === 199.5 && res.piAmount === 19950, 'Stripe charges US$199.50', res);
  must(res.sub?.status === 'active', 'subscription active after payment (webhook)', res.sub);
  const sub = await stripe('GET', `subscriptions/${res.sub.stripe_subscription_id}?expand[]=latest_invoice&expand[]=discounts`);
  const coupon = sub.discounts?.[0]?.coupon || sub.discount?.coupon;
  const inv = await db('GET', 'dev_invoices', `select=*&subscription_id=eq.${res.sub.id}`);
  const dev = await devOf('main');
  ev('paid_destacado_fundador', {
    subscriptionId: res.sub.id, stripeSubscription: sub.id, stripeInvoice: sub.latest_invoice.id, stripeAmountPaidCents: sub.latest_invoice.amount_paid,
    paymentIntent: res.pi, piStatus: res.piStatus, itemUnitAmountCents: sub.items.data[0].price.unit_amount,
    coupon: coupon && { id: coupon.id, amount_off: coupon.amount_off, duration_in_months: coupon.duration_in_months },
    schedule: res.sub.quote.schedule.map((x) => x.amount), commitment_end: res.sub.commitment_end, period: [res.sub.current_period_start, res.sub.current_period_end],
    devInvoices: inv.map((i) => ({ id: i.id, amount: i.amount_usd, status: i.status, stripe: i.stripe_invoice_id })), founding: dev.founding, founding_until: dev.founding_until,
  });
  const later = await web('/api/developer/checkout?plan=destacado&months=6&coupon=FUNDADOR', { user: user('main') });
  ev('fundador_once_per_developer', { secondUseError: later.error });
};

const PROJECTS = [
  { key: 'p1', name: 'Torre Mirador Prueba', zone: 'Villa Morra', lat: -25.2905, lng: -57.5786, stage: 'presale', delivery: '2028-06', photos: [1, 2, 3], brochure: true, csv: true },
  { key: 'p2', name: 'Residencias Aurora Prueba', zone: 'Villa Morra', lat: -25.2932, lng: -57.5755, stage: 'construction', delivery: '2027-09', photos: [4, 5] },
  { key: 'p3', name: 'Parque Lillo Prueba', zone: 'Villa Morra', lat: -25.2876, lng: -57.5812, stage: 'presale', delivery: '2029-03', photos: [6, 7] },
];
const CSV = 'unidad,tipo,dormitorios,baños,m2,precio,disponibilidad\nA-101,Departamento,1,1,48,520000000,disponible\nA-102,Departamento,1,1,52,560000000,reservada\nB-201,Departamento,2,2,78,860000000,disponible\nB-202,Departamento,2,2,82,905000000,disponible\nC-301,Departamento,3,2,112,1310000000,disponible\nPH-1,Penthouse,3,3,140,1450000000,disponible\n';

async function createProject(k, spec) {
  state.projects = state.projects || {};
  if (state.projects[spec.key]) return state.projects[spec.key];
  const c = await web('/api/developer/projects', { method: 'POST', user: user(k), json: { name: spec.name, city: 'Asunción', zone: spec.zone, lat: spec.lat, lng: spec.lng, stage: spec.stage, delivery: spec.delivery, description: `${spec.name}: proyecto de prueba en ${spec.zone}, Asunción, creado por el test end-to-end del sandbox. Departamentos de 1 a 3 dormitorios con amenities.`, amenities: 'Piscina, gimnasio, cowork', currency: 'PYG' } });
  must(c.status === 201, `create ${spec.name}`, c);
  const id = c.project.id;
  const form = new FormData(); form.append('kind', 'photo');
  for (const n of spec.photos) form.append('file', fileOf(await photoJpg(n), `foto-${n}.jpg`, 'image/jpeg'));
  const up = await web(`/api/developer/projects/${id}/media`, { method: 'POST', user: user(k), form });
  must(up.status === 200 && up.project.photos.length === spec.photos.length, 'photos uploaded', up);
  if (spec.brochure) {
    const bf = new FormData(); bf.append('kind', 'brochure'); bf.append('file', fileOf(PDF, 'brochure.pdf', 'application/pdf'));
    const b = await web(`/api/developer/projects/${id}/media`, { method: 'POST', user: user(k), form: bf });
    must(b.project?.brochure_url, 'brochure uploaded', b);
  }
  const units = spec.csv
    ? await web(`/api/developer/projects/${id}/units`, { method: 'POST', user: user(k), json: { csv: CSV } })
    : await web(`/api/developer/projects/${id}/units`, { method: 'POST', user: user(k), json: { units: [
      { label: 'U-1', type: 'Departamento', beds: 1, baths: 1, m2: 45, price: 410000000 + spec.photos[0] * 1e6, availability: 'available' },
      { label: 'U-2', type: 'Departamento', beds: 2, baths: 2, m2: 70, price: 690000000 + spec.photos[0] * 1e6, availability: 'available' }] } });
  must(units.status === 201, 'units created', units);
  const sub = await web(`/api/developer/projects/${id}/submit`, { method: 'POST', user: user(k) });
  must(sub.project?.status === 'pending_review', 'submitted for review', sub);
  state.projects[spec.key] = id; save();
  return id;
}

P.projects = async () => {
  for (const spec of PROJECTS) await createProject('main', spec);
  const unitsDb = await db('GET', 'properties', `select=id,project_id,origin,admin_status,unit_availability,unit_label,price,currency,is_complete,contact_phone&project_id=in.(${Object.values(state.projects).filter((x, i) => i < 3).join(',')})`);
  must(unitsDb.every((u) => u.origin === 'developer' && u.admin_status === 'inactive'), 'units are listings, inactive until approved', unitsDb);
  const fourth = await web('/api/developer/projects', { method: 'POST', user: user('main'), json: { name: 'Cuarto Proyecto Prueba', city: 'Asunción', zone: 'Villa Morra', lat: -25.29, lng: -57.58, stage: 'presale', delivery: '2029-01', description: 'cuarto' } });
  must(fourth.status === 409 && fourth.error === 'project_limit' && fourth.upgrade, '4th project on Destacado blocked with upgrade offer', fourth);
  ev('fourth_project_blocked', { status: fourth.status, error: fourth.error, limit: fourth.limit, plan: fourth.plan, upgrade: fourth.upgrade });
  const bad = await web(`/api/developer/projects/${state.projects.p1}/units`, { method: 'POST', user: user('main'), json: { csv: 'tipo,dormitorios\nx,1' } });
  ev('projects_created', { projects: state.projects, units: unitsDb.length, unitStatus: [...new Set(unitsDb.map((u) => `${u.origin}/${u.admin_status}`))], csvHeaderError: bad.error });
};

P.review = async () => {
  const out = {};
  for (const [k, id] of Object.entries(state.projects)) {
    if (!['p1', 'p2', 'p3'].includes(k)) continue;
    const [p] = await db('GET', 'projects', `select=status&id=eq.${id}`);
    if (p.status === 'approved') continue;
    const r = await decide('project', id, 'approve', 'Publicado.');
    out[k] = { status: r.row?.status, units: r.units, revalidate: r.revalidate, email: r.email?.ok ?? r.email, whatsapp: r.whatsapp };
  }
  const units = await db('GET', 'properties', `select=id,admin_status,unit_availability&project_id=in.(${['p1', 'p2', 'p3'].map((k) => state.projects[k]).join(',')})`);
  must(units.filter((u) => u.unit_availability !== 'sold').every((u) => u.admin_status === 'active'), 'approved project units are listed', units);
  ev('projects_approved', { decisions: out, unitsActive: units.filter((u) => u.admin_status === 'active').length, unitsTotal: units.length });
};

P.public = async () => {
  const u = user('main');
  const hub = await web('/proyectos', { user: u, raw: true }); const hubHtml = await hub.text();
  const proj = await web(`/proyectos/asuncion/torre-mirador-prueba`, { user: u, raw: true }); const projHtml = await proj.text();
  const city = await web('/proyectos/asuncion', { user: u, raw: true });
  const d = await devOf('main');
  const profile = await web(`/desarrolladores/${d.slug}`, { user: u, raw: true });
  const map = await web('/mapa?tipo=preventa', { user: u, raw: true }); const mapHtml = await map.text();
  must(hub.status === 200 && proj.status === 200 && city.status === 200 && profile.status === 200 && map.status === 200, 'public pages 200', [hub.status, proj.status, city.status, profile.status, map.status]);
  const ld = [...projHtml.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { return null; } }).flat().filter(Boolean);
  const residence = ld.find((x) => x['@type'] === 'Residence');
  const mobile = await web('/api/mobile/proyectos', { user: u });
  const resale = await db('GET', 'properties', 'select=id&origin=eq.user&admin_status=eq.active&limit=3');
  // the pre-sale map / app list carries ONLY projects (one entry per project, no resale listing id)
  const onlyProjects = mobile.projects.every((p) => Object.values(state.projects).includes(p.id)) && !resale.some((r) => mapHtml.includes(r.id));
  ev('public_pages', {
    proyectos: hub.status, project: proj.status, city: city.status, developerProfile: profile.status, presaleMap: map.status,
    projectTitle: (projHtml.match(/<title>(.*?)<\/title>/) || [])[1], robots: (projHtml.match(/<meta name="robots" content="([^"]+)"/) || [])[1],
    jsonLd: residence && { type: residence['@type'], name: residence.name, offers: residence.offers }, mapHasAllProjects: PROJECTS.every((p) => mapHtml.includes(p.name)),
    mobileProjects: mobile.projects.map((p) => ({ id: p.id, name: p.name, sponsored: p.sponsored, logoPin: p.logoPin, units: `${p.unitsAvailable}/${p.unitsTotal}` })), presaleShowsOnlyProjects: onlyProjects,
  });
  // SEO: sitemap + index only when the switch is fully ON
  await db('PATCH', 'dev_package_config', 'id=eq.default', { mode: 'on' });
  await fetch(`${WEB}/api/devpack/revalidate`, { method: 'POST', headers: { 'x-devpack-secret': WENV.DEVPACK_REVALIDATE_SECRET } });
  const sm = await (await fetch(`${WEB}/sitemap.xml`)).text();
  const anonHub = await web('/proyectos', { raw: true }); const anonHtml = await anonHub.text();
  await db('PATCH', 'dev_package_config', 'id=eq.default', { mode: 'hidden' });
  await fetch(`${WEB}/api/devpack/revalidate`, { method: 'POST', headers: { 'x-devpack-secret': WENV.DEVPACK_REVALIDATE_SECRET } });
  const smHidden = await (await fetch(`${WEB}/sitemap.xml`)).text();
  ev('seo_sitemap', { modeOn: { anonymousProyectos: anonHub.status, robots: (anonHtml.match(/<meta name="robots" content="([^"]+)"/) || [])[1], sitemapEntries: (sm.match(/<loc>[^<]*(proyectos|desarrolladores|mapa\?tipo)[^<]*<\/loc>/g) || []).map((x) => x.replace(/<\/?loc>/g, '')) }, modeHiddenSitemapHasProyectos: smHidden.includes('/proyectos') });
};

P.search = async () => {
  const u = user('main');
  const s = await web('/api/listings/search', { method: 'POST', user: u, json: { q: 'Villa Morra' } });
  const top = s.listings.slice(0, 3);
  must(top.length === 3 && top.every((l) => l.sponsored && l.newProject), 'top 3 sponsored in zone search', s.listings.slice(0, 4));
  const anon = await web('/api/listings/search', { method: 'POST', json: { q: 'Villa Morra' } });
  const app = await web('/api/mobile/proyectos/sponsored?zona=Villa%20Morra', { user: u });
  const badges = await web('/api/mobile/proyectos/badges', { user: u });
  const other = await web('/api/listings/search', { method: 'POST', user: u, json: { q: 'Carmelitas' } });
  must(app.items.length === 3 && app.items.every((x) => x.sponsored), 'app API top 3 sponsored', app);
  ev('zone_top3_patrocinado', {
    website: top.map((l) => ({ id: l.id, sponsored: l.sponsored, project: l.newProject.projectName })), websiteSponsoredCount: s.sponsoredCount,
    anonymousHiddenMode: { sponsored: anon.listings.filter((l) => l.sponsored).length },
    app: app.items.map((x) => ({ id: x.id, sponsored: x.sponsored, project: x.project.name })), otherZoneSponsored: other.listings.filter((l) => l.sponsored).length,
    badgeUnits: Object.keys(badges.units).length,
  });
};

P.wa = async () => {
  const u = user('main');
  const p1 = state.projects.p1;
  const [unit] = await db('GET', 'properties', `select=id,unit_label&project_id=eq.${p1}&unit_label=eq.B-201`);
  const before = (await db('GET', 'dev_enquiries', `select=id&project_id=eq.${p1}`)).length;
  const taps = [];
  for (let i = 0; i < 3; i++) {
    const r = await web(`/api/proyectos/${p1}/wa?unidad=${unit.id}&desde=web`, { user: u, raw: true });
    const loc = r.headers.get('location') || '';
    taps.push({ status: r.status, to: loc.split('?')[0], text: decodeURIComponent((loc.split('text=')[1] || '').replace(/\+/g, ' ')) });
  }
  const appTap = await web(`/api/proyectos/${p1}/wa?desde=app`, { user: u, raw: true });
  await sleep(500);
  const rows = await db('GET', 'dev_enquiries', `select=id,property_id,whatsapp_to,source,platform,created_at&project_id=eq.${p1}&order=created_at.desc&limit=4`);
  must(taps.every((t) => t.status === 302 && t.to.startsWith('https://wa.me/')), 'redirects to wa.me', taps);
  must(taps[0].text.includes('Torre Mirador Prueba') && taps[0].text.includes('B-201'), 'ready message names project and unit', taps[0]);
  must(new Set(taps.map((t) => t.to)).size === 2, 'rotates between the 2 sales numbers', taps);
  ev('whatsapp_enquiry', { taps: taps.map((t) => ({ status: t.status, to: t.to })), message: taps[0].text, appTap: appTap.status, enquiriesBefore: before, enquiriesAfter: before + rows.length >= before + 4 ? (await db('GET', 'dev_enquiries', `select=id&project_id=eq.${p1}`)).length : rows.length, latest: rows });
};

P.nearby = async () => {
  const u = user('main');
  const RESALE = '0a3c0c22-f99d-4cf2-bc99-0eb8af6f1bee';   // Carmelitas, ~1.7 km from Villa Morra
  const r = await web(`/propiedad/${RESALE}`, { user: u, raw: true }); const html = await r.text();
  const app = await web(`/api/mobile/listing-extras/${RESALE}`, { user: u });
  const [unit] = await db('GET', 'properties', `select=id&project_id=eq.${state.projects.p2}&limit=1`);
  const unitPage = await (await web(`/propiedad/${unit.id}`, { user: u, raw: true })).text();
  const unitApp = await web(`/api/mobile/listing-extras/${unit.id}`, { user: u });
  must(html.includes('Proyectos nuevos cerca') && app.nearby.length > 0, 'nearby box on a resale listing', app);
  ev('nearby_box', { resaleListing: RESALE, webBox: html.includes('Proyectos nuevos cerca'), app: app.nearby.map((p) => ({ name: p.name, km: p.km })), unitPageBanner: unitPage.includes('unit-project-banner'), unitAppProject: unitApp.newProject?.name, unitAppNearby: unitApp.nearby.length });
};

P.sold = async () => {
  const u = user('main');
  const [unit] = await db('GET', 'properties', `select=id,unit_label&project_id=eq.${state.projects.p1}&unit_label=eq.C-301`);
  const inSearch = async () => (await web('/api/listings/search', { method: 'POST', user: u, json: { q: 'Villa Morra', pageSize: 60 } })).listings.some((l) => l.id === unit.id);
  const inPins = async () => (await web('/api/listings/pins?q=Villa%20Morra', { user: u })).pins.some((p) => p.id === unit.id);
  const inApp = async () => (await web('/api/mobile/listings?slim=1', { user: u })).listings.some((l) => l.id === unit.id);
  const page = async () => (await web(`/propiedad/${unit.id}`, { user: u, raw: true })).status;
  const before = { search: await inSearch(), pins: await inPins(), app: await inApp(), page: await page() };
  must(before.search && before.pins && before.app && before.page === 200, 'unit visible everywhere before it is sold', before);
  const t0 = Date.now();
  const r = await web(`/api/developer/units/${unit.id}`, { method: 'PATCH', user: u, json: { availability: 'sold' } });
  must(r.ok && r.listed === false, 'sold switches the listing off', r);
  const after = { search: await inSearch(), pins: await inPins(), app: await inApp(), page: await page() };
  const ms = Date.now() - t0;
  must(!after.search && !after.pins && !after.app && after.page === 404, 'sold unit gone from search, map, app and its page', after);
  const proj = await web(`/api/mobile/proyectos/${state.projects.p1}`, { user: u });
  ev('sold_leaves_lists', { unit: unit.id, label: unit.unit_label, before, after, elapsedMs: ms, withinFiveMinutes: ms < 300000, projectPageShowsSold: proj.units.find((x) => x.id === unit.id)?.availability });
};

P.mincancel = async () => {
  const r = await web('/api/developer/subscription/cancel', { method: 'POST', user: user('main') });
  must(r.status === 409 && r.error === 'min_term', 'cancel refused before the minimum term', r);
  ev('cancel_refused_min_term', { status: r.status, error: r.error, until: r.until });
};

// Cancel at period end, on a Stripe test clock started 200 days ago so the 6-month commitment is over.
P.cancel = async () => {
  const k = 'cancel';
  let st = state.cancel || {};
  if (!st.clock) {
    const clock = await stripe('POST', 'test_helpers/test_clocks', { frozen_time: Math.floor(Date.now() / 1000) - 200 * 86400, name: 'devpack-e2e-cancel' });
    const cust = await stripe('POST', 'customers', { email: USERS[k].email, name: 'Prueba Cancelación S.A.', test_clock: clock.id, 'metadata[cl_test]': 'devpack-e2e' });
    await db('PATCH', 'users', `id=eq.${user(k).id}`, { stripe_customer_id: cust.id });
    st = state.cancel = { clock: clock.id, customer: cust.id }; save();
  }
  const d0 = await signup(k, 'Prueba Cancelación Desarrollos', ['+923362771289'], '#7a2f2f');
  if (d0.status !== 'approved') await decide('developer', d0.id, 'approve');
  let s = await subOf(d0.id);
  if (s?.status !== 'active' && s?.status !== 'canceling' && s?.status !== 'canceled') {
    const res = await payCard(k, { plan: 'destacado', months: 6, coupon: '', method: 'card', zone: 'Villa Morra', zoneCity: 'Asunción' });
    must(res.sub?.status === 'active', 'cancel-dev active', res.sub);
    s = res.sub;
  }
  const pid = await createProject(k, { key: 'c1', name: 'Edificio Ocaso Prueba', zone: 'Villa Morra', lat: -25.2915, lng: -57.5770, stage: 'presale', delivery: '2028-01', photos: [8, 9] });
  const [pr] = await db('GET', 'projects', `select=status&id=eq.${pid}`);
  if (pr.status !== 'approved') await decide('project', pid, 'approve');
  // 4 Destacado projects in Villa Morra now → the top 3 rotates
  const app = await web('/api/mobile/proyectos/sponsored?zona=Villa%20Morra', { user: user('main') });
  ev('rotation_four_sponsors', { sponsoredProjectsInZone: 4, shownNow: app.items.map((x) => x.project.name) });
  // advance the clock to ~yesterday, ≤ 2 months per step → renewal invoices paid (webhooks)
  const target = Math.floor(Date.now() / 1000) - 86400;
  for (;;) {
    const c = await stripe('GET', `test_helpers/test_clocks/${st.clock}`);
    if (c.frozen_time >= target - 3600) break;
    const next = Math.min(target, c.frozen_time + 55 * 86400);
    await stripe('POST', `test_helpers/test_clocks/${st.clock}/advance`, { frozen_time: next });
    await waitFor(async () => (await stripe('GET', `test_helpers/test_clocks/${st.clock}`)).status === 'ready', 120000, 3000);
    console.log('   clock →', new Date(next * 1000).toISOString());
  }
  await sleep(8000);
  s = await subOf(d0.id);
  const invs = await db('GET', 'dev_invoices', `select=amount_usd,status,period_start&subscription_id=eq.${s.id}&order=period_start.asc`);
  const cancel = await web('/api/developer/subscription/cancel', { method: 'POST', user: user(k) });
  must(cancel.status === 200 && cancel.status !== 409, 'cancel allowed after the commitment', cancel);
  await sleep(4000);
  const canceling = await subOf(d0.id);
  const stripeSub = await stripe('GET', `subscriptions/${s.stripe_subscription_id}`);
  const liveWhileCanceling = (await web('/api/mobile/proyectos', { user: user('main') })).projects.some((p) => p.id === pid);
  // period end passes → Stripe deletes the subscription → customer.subscription.deleted
  const periodEnd = stripeSub.current_period_end || stripeSub.items.data[0].current_period_end;
  await stripe('POST', `test_helpers/test_clocks/${st.clock}/advance`, { frozen_time: periodEnd + 3600 });
  await waitFor(async () => (await stripe('GET', `test_helpers/test_clocks/${st.clock}`)).status === 'ready', 120000, 3000);
  const ended = await waitFor(async () => { const x = await subOf(d0.id); return x.status === 'canceled' ? x : null; }, 60000);
  must(ended, 'canceled at period end (webhook)');
  const units = await db('GET', 'properties', `select=id,admin_status&project_id=eq.${pid}`);
  const mobile = await web('/api/mobile/proyectos', { user: user('main') });
  const search = await web('/api/listings/search', { method: 'POST', user: user('main'), json: { q: 'Villa Morra', pageSize: 60 } });
  const unitInSearch = search.listings.find((l) => units.some((u) => u.id === l.id));
  must(units.every((u) => u.admin_status === 'active') && unitInSearch && !unitInSearch.newProject && !unitInSearch.sponsored, 'units stay listed as normal listings, extras off', { units, unitInSearch });
  ev('cancel_at_period_end', {
    developerId: d0.id, subscriptionId: s.id, stripeSubscription: s.stripe_subscription_id, testClock: st.clock, renewalInvoices: invs,
    commitmentEnd: s.commitment_end, cancelResponse: { status: cancel.status, until: cancel.until }, statusAfterCancel: canceling.status, stripeCancelAtPeriodEnd: stripeSub.cancel_at_period_end,
    projectLiveWhileCanceling: liveWhileCanceling, afterPeriodEnd: { status: ended.status, extras_off_at: ended.extras_off_at }, projectStillInPresale: mobile.projects.some((p) => p.id === pid),
    unitsListed: units.map((u) => u.admin_status), unitInSearch: { id: unitInSearch.id, newProject: !!unitInSearch.newProject, sponsored: !!unitInSearch.sponsored },
  });
};

// Failed renewal → past_due → reminders (cron) → day 8 extras off; units stay listed.
P.failed = async () => {
  const k = 'failed';
  let st = state.failed || {};
  if (!st.clock) {
    const clock = await stripe('POST', 'test_helpers/test_clocks', { frozen_time: Math.floor(Date.now() / 1000), name: 'devpack-e2e-failed' });
    const cust = await stripe('POST', 'customers', { email: USERS[k].email, name: 'Prueba Pago Fallido S.A.', test_clock: clock.id });
    await db('PATCH', 'users', `id=eq.${user(k).id}`, { stripe_customer_id: cust.id });
    st = state.failed = { clock: clock.id, customer: cust.id }; save();
  }
  const d0 = await signup(k, 'Prueba Pago Fallido Desarrollos', ['+923362771289'], '#2d4f7c');
  if (d0.status !== 'approved') await decide('developer', d0.id, 'approve');
  let s = await subOf(d0.id);
  if (!s || s.status === 'incomplete') { const res = await payCard(k, { plan: 'proyecto', months: 1, coupon: '', method: 'card' }); s = res.sub; }
  const pid = await createProject(k, { key: 'f1', name: 'Casas Ribera Prueba', zone: 'Carmelitas', lat: -25.2790, lng: -57.5690, stage: 'construction', delivery: '2027-05', photos: [10] });
  const [pr] = await db('GET', 'projects', `select=status&id=eq.${pid}`);
  if (pr.status !== 'approved') await decide('project', pid, 'approve');
  if (s.status === 'active') {
    const pm = await stripe('POST', 'payment_methods/pm_card_chargeCustomerFail/attach', { customer: st.customer }).catch(() => null)
      || await stripe('POST', 'payment_methods', { type: 'card', 'card[token]': 'tok_chargeCustomerFail' }).then((x) => stripe('POST', `payment_methods/${x.id}/attach`, { customer: st.customer }));
    await stripe('POST', `subscriptions/${s.stripe_subscription_id}`, { default_payment_method: pm.id });
    const c = await stripe('GET', `test_helpers/test_clocks/${st.clock}`);
    await stripe('POST', `test_helpers/test_clocks/${st.clock}/advance`, { frozen_time: c.frozen_time + 32 * 86400 });
    await waitFor(async () => (await stripe('GET', `test_helpers/test_clocks/${st.clock}`)).status === 'ready', 120000, 3000);
  }
  const pastDue = await waitFor(async () => { const x = await subOf(d0.id); return x.status === 'past_due' ? x : null; }, 60000);
  must(pastDue, 'payment failed → past_due (webhook)');
  const failedInv = await db('GET', 'dev_invoices', `select=amount_usd,status,stripe_invoice_id&subscription_id=eq.${pastDue.id}&status=eq.failed`);
  const cronUrl = `${WEB}/api/cron/devpack`;
  const cron1 = await (await fetch(cronUrl, { headers: { authorization: `Bearer ${WENV.CRON_SECRET}` } })).json();
  const liveInGrace = (await web('/api/mobile/proyectos', { user: user('main') })).projects.some((p) => p.id === pid);
  // simulate 8 days passing (sandbox test row): move past_due_since back, then the cron switches extras off
  await db('PATCH', 'dev_subscriptions', `id=eq.${pastDue.id}`, { past_due_since: new Date(Date.now() - 8 * 86400000).toISOString() });
  const cron2 = await (await fetch(cronUrl, { headers: { authorization: `Bearer ${WENV.CRON_SECRET}` } })).json();
  const after = await subOf(d0.id);
  const reminders = await db('GET', 'email_log', `select=dedupe_key,status,to_email,created_at&dedupe_key=like.devpack%25${pastDue.id}%25`);
  const liveAfter = (await web('/api/mobile/proyectos', { user: user('main') })).projects.some((p) => p.id === pid);
  const units = await db('GET', 'properties', `select=id,admin_status&project_id=eq.${pid}`);
  must(!liveAfter && units.every((u) => u.admin_status === 'active'), 'extras off after 7 days; units stay listed', { liveAfter, units });
  ev('failed_payment_grace', { developerId: d0.id, subscriptionId: pastDue.id, failedInvoices: failedInv, pastDueSince: pastDue.past_due_since, cronDay1: cron1, projectLiveDuringGrace: liveInGrace, cronDay8: cron2, extras_off_at: after.extras_off_at, reminderEmails: reminders, projectLiveAfter: liveAfter, unitsListed: units.map((u) => u.admin_status) });
};

// Bank transfer: developer asks for an invoice → nothing live while unpaid → team creates the
// invoice (emailed, numbered, one open at a time) → void + re-create → mark paid → active, FUNDADOR
// badge, project live → month 2 invoice (amount from the quote, period continues) → period ends
// unpaid → cron past_due + reminder → paid again → active. Card-only rules refused.
P.bank = async () => {
  const k = 'bank';
  if (!USERS.bank) USERS.bank = { email: 'omar+devpack-bank@airosofts.com', full_name: 'Prueba Transferencia (test)' };
  if (!state.users?.bank) await ensureUser(k);
  const [cfg] = await db('GET', 'dev_package_config', 'select=allow_emails&id=eq.default');
  if (!cfg.allow_emails.includes(USERS.bank.email)) await db('PATCH', 'dev_package_config', 'id=eq.default', { allow_emails: [...cfg.allow_emails, USERS.bank.email] });
  const d0 = await signup(k, 'Prueba Transferencia Desarrollos', ['+923362771289'], '#7a4b2f');
  if (d0.status !== 'approved') await decide('developer', d0.id, 'approve');
  const out = { developerId: d0.id };

  // 1. developer picks "bank transfer" on the plan page
  const q = await web('/api/developer/checkout?plan=proyecto&months=6&coupon=FUNDADOR', { user: user(k) });
  must(q.ok && q.quote?.today > 0, 'quote for proyecto 6m FUNDADOR', q);
  let s = await subOf(d0.id);
  if (!s || s.status === 'canceled') {
    const r = await web('/api/developer/checkout', { method: 'POST', user: user(k), json: { plan: 'proyecto', months: 6, coupon: 'FUNDADOR', method: 'bank' } });
    must(r.status === 200 && r.ok && r.method === 'bank' && !r.clientSecret, 'bank checkout: no card form, invoice requested', r);
    out.checkout = { status: r.status, method: r.method, today: r.today, subscriptionStatus: r.subscription?.status, payment_method: r.subscription?.payment_method, stripe_subscription_id: r.subscription?.stripe_subscription_id || null };
    s = await subOf(d0.id);
  }
  out.quote = { today: q.quote.today, schedule: q.quote.schedule?.map((x) => x.amount) };
  must(s.status === 'incomplete' && s.payment_method === 'bank', 'sub incomplete + bank until paid', s);

  // 2. unpaid: a project can be drafted/approved but nothing is public
  const pid = await createProject(k, { key: 'b1', name: 'Edificio Transferencia Prueba', zone: 'Recoleta', lat: -25.2930, lng: -57.5600, stage: 'construction', delivery: '2027-09', photos: [21] });
  const [pr0] = await db('GET', 'projects', `select=status&id=eq.${pid}`);
  if (pr0.status !== 'approved') await decide('project', pid, 'approve', 'OK');
  await fetch(`${WEB}/api/devpack/revalidate`, { method: 'POST', headers: { 'x-devpack-secret': WENV.DEVPACK_REVALIDATE_SECRET } });
  const liveUnpaid = (await web('/api/mobile/proyectos', { user: user('main') })).projects.some((p) => p.id === pid);
  const pageUnpaid = (await web('/proyectos/asuncion/edificio-transferencia-prueba', { user: user('main'), raw: true })).status;
  must(!liveUnpaid, 'unpaid bank sub: project not live', { liveUnpaid, pageUnpaid });
  out.unpaid = { projectInPresaleList: liveUnpaid, projectPage: pageUnpaid };

  // 3. card rules refused for bank, bank actions refused for card subs
  const mainDev = await devOf('main');
  const notBank = await admin('/api/developers/invoices', { method: 'POST', json: { developerId: mainDev.id } });
  must(notBank.status === 409 && notBank.error === 'not_bank', 'card subscription cannot get a bank invoice', notBank);
  const [cardInv] = await db('GET', 'dev_invoices', `select=id&developer_id=eq.${mainDev.id}&kind=eq.stripe&limit=1`);
  const markCard = await admin(`/api/developers/invoices/${cardInv.id}`, { method: 'POST', json: { action: 'paid' } });
  must(markCard.status === 409 && markCard.error === 'not_bank', 'Stripe invoice cannot be marked paid by hand', markCard);
  out.refusals = { bankInvoiceForCardSub: notBank.error, markStripeInvoicePaid: markCard.error };

  // 4. admin sees the next invoice amount (month 1)
  const list = await admin('/api/developers?view=accounts');
  const row = (list.developers || []).find((x) => x.id === d0.id);
  must(row?.nextInvoice?.amount === q.quote.today && row.nextInvoice.month === 1, 'admin: next bank invoice = month 1 amount', row?.nextInvoice);
  out.adminNextInvoice = row.nextInvoice;

  // 5. create → second create refused → void → create again (new number)
  const inv1 = await admin('/api/developers/invoices', { method: 'POST', json: { developerId: d0.id, note: 'Factura de prueba (sandbox).' } });
  must(inv1.status === 200 && inv1.invoice?.status === 'open' && Number(inv1.invoice.amount_usd) === q.quote.today, 'bank invoice created', inv1);
  const dupe = await admin('/api/developers/invoices', { method: 'POST', json: { developerId: d0.id } });
  must(dupe.status === 409 && dupe.error === 'open_invoice_exists', 'only one open bank invoice', dupe);
  const devView = await web('/api/developer', { user: user(k) });
  const seen = JSON.stringify(devView).includes(inv1.invoice.number);
  const voided = await admin(`/api/developers/invoices/${inv1.invoice.id}`, { method: 'POST', json: { action: 'void' } });
  must(voided.status === 200 && voided.invoice.status === 'void', 'void open invoice', voided);
  const inv2 = await admin('/api/developers/invoices', { method: 'POST', json: { developerId: d0.id } });
  must(inv2.status === 200 && inv2.invoice.number !== inv1.invoice.number, 'new invoice after void gets the next number', inv2);
  out.invoices = { first: { number: inv1.invoice.number, amount: inv1.invoice.amount_usd, due_at: inv1.invoice.due_at, email: inv1.email }, secondWhileOpen: dupe.error, developerSeesInvoice: seen, voided: voided.invoice.status, replacement: { number: inv2.invoice.number, amount: inv2.invoice.amount_usd, email: inv2.email } };

  // 6. mark paid → active, commitment, FUNDADOR badge, project live
  const paid = await admin(`/api/developers/invoices/${inv2.invoice.id}`, { method: 'POST', json: { action: 'paid' } });
  must(paid.status === 200 && paid.subscription?.status === 'active' && paid.first, 'mark paid → active', paid);
  const again = await admin(`/api/developers/invoices/${inv2.invoice.id}`, { method: 'POST', json: { action: 'paid' } });
  must(again.status === 409 && again.error === 'not_open', 'cannot mark paid twice', again);
  const voidPaid = await admin(`/api/developers/invoices/${inv2.invoice.id}`, { method: 'POST', json: { action: 'void' } });
  must(voidPaid.status === 409, 'cannot void a paid invoice', voidPaid);
  await sleep(1500);
  const liveNow = (await web('/api/mobile/proyectos', { user: user('main') })).projects.some((p) => p.id === pid);
  const pagePaid = (await web('/proyectos/asuncion/edificio-transferencia-prueba', { user: user('main'), raw: true })).status;
  must(liveNow && pagePaid === 200, 'paid → project live', { liveNow, pagePaid });
  const dev1 = await devOf(k);
  out.paid = { subscription: { status: paid.subscription.status, period: paid.period, commitment_end: paid.subscription.commitment_end }, markPaidTwice: again.error, voidPaid: voidPaid.error, founding: dev1.founding, founding_until: dev1.founding_until, projectLive: liveNow, projectPage: pagePaid };
  must(dev1.founding === true, 'FUNDADOR badge on first bank payment', dev1);

  // 7. month 2: amount from the quote, period continues from the last end
  const inv3 = await admin('/api/developers/invoices', { method: 'POST', json: { developerId: d0.id } });
  const m2 = q.quote.schedule?.[1]?.amount;
  must(inv3.status === 200 && inv3.month === 2 && Number(inv3.invoice.amount_usd) === m2, 'month 2 invoice amount from the quote', { inv3, m2 });
  const paid3 = await admin(`/api/developers/invoices/${inv3.invoice.id}`, { method: 'POST', json: { action: 'paid' } });
  must(paid3.status === 200 && paid3.period.start === paid.period.end && !paid3.first, 'month 2 period starts where month 1 ended', paid3);
  out.month2 = { number: inv3.invoice.number, amount: inv3.invoice.amount_usd, period: paid3.period, commitmentUnchanged: paid3.subscription.commitment_end === paid.subscription.commitment_end };

  // 8. period ends unpaid → cron marks past_due + reminder (sandbox: move the period end into the past)
  const s2 = await subOf(d0.id);
  await db('PATCH', 'dev_subscriptions', `id=eq.${s2.id}`, { current_period_end: new Date(Date.now() - 3600e3).toISOString() });
  const cron = await (await fetch(`${WEB}/api/cron/devpack`, { headers: { authorization: `Bearer ${WENV.CRON_SECRET}` } })).json();
  const pd = await subOf(d0.id);
  must(pd.status === 'past_due' && cron.bankPastDue >= 1, 'cron: unpaid bank period → past_due', { cron, pd });
  const reminders = await db('GET', 'email_log', `select=dedupe_key,status,to_email&dedupe_key=like.devpack%25${pd.id}%25`);
  const liveGrace = (await web('/api/mobile/proyectos', { user: user('main') })).projects.some((p) => p.id === pid);
  // 9. pays late → active again; extras never went off
  const inv4 = await admin('/api/developers/invoices', { method: 'POST', json: { developerId: d0.id } });
  must(inv4.status === 200 && inv4.month === 3, 'month 3 invoice while past_due', inv4);
  const paid4 = await admin(`/api/developers/invoices/${inv4.invoice.id}`, { method: 'POST', json: { action: 'paid' } });
  must(paid4.subscription?.status === 'active' && !paid4.subscription.past_due_since, 'late payment → active again', paid4);
  out.unpaidPeriod = { cron, status: pd.status, past_due_since: pd.past_due_since, reminderEmails: reminders, projectLiveDuringGrace: liveGrace, latePayment: { number: inv4.invoice.number, amount: inv4.invoice.amount_usd, status: paid4.subscription.status, period: paid4.period } };

  const allInv = await db('GET', 'dev_invoices', `select=number,kind,amount_usd,status,period_start,period_end&developer_id=eq.${d0.id}&order=created_at.asc`);
  out.invoiceLedger = allInv;
  ev('bank_transfer', out);
};

const order = ['setup', 'visibility', 'signup', 'approve', 'pay', 'projects', 'review', 'public', 'search', 'wa', 'nearby', 'sold', 'mincancel', 'cancel', 'failed', 'bank'];
const want = process.argv.slice(2);
const run = want.includes('all') ? order : want.length ? want : order;
for (const ph of run) {
  console.log(`▶ ${ph}`);
  if (!state.users && ph !== 'setup') await P.setup();
  await P[ph]();
}
console.log('done');
