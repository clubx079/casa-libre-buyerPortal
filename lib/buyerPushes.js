// Daily push notifications for BUYERS (owner 2026-12-05, approved list; Roland: "remind the user
// that you exist… make it relevant — there's three new rentals in your neighborhood").
// Built-in: every phone that allowed notifications gets AT MOST ONE notification a day (owner
// pushes count too), 10:00–19:59 local. Admin → Notifications → Settings can change that (how many a
// day, hours, gap, days, each kind on/off, Spanish texts — lib/pushCatalog.js). Guest phones (no account, migration
// 034) included. What a phone looks at comes from push_tokens.interests (sent by the app): places
// searched, saved listings, the city of its IP. The most relevant kind with something real wins:
//
//   buyer_price_drop    a saved home got cheaper (properties.previous_price / price_changed_at)
//   buyer_saved_gone    a saved home is no longer listed → similar ones
//   buyer_new_in_area   N new listings this week where they searched (rent / sale as they save)
//   buyer_similar       a new listing like one they saved (same city, type, rent / sale)
//   buyer_comeback      away 7+ days → N new listings since
//   buyer_home_of_day   one good listing in their city (photo, price), never the same twice
//   buyer_market_fact   the average rent / price in their area, from live listings
//
// A kind is not repeated two days running (price drops excepted, a new listing each time) and a
// listing is never sent to the same phone twice in 30 days. Pure planner (planBuyerPushes) + a
// loader (runBuyerPushes). Tests: tests/buyerPushes.test.mjs.

import { mergeSettings, loadPushSettings, fill } from './pushCatalog.js';

const TZ = { py: 'America/Asuncion', bo: 'America/La_Paz', uy: 'America/Montevideo', ve: 'America/Caracas', sv: 'America/El_Salvador' };
const COUNTRY_NAME = { py: 'Paraguay', bo: 'Bolivia', uy: 'Uruguay', ve: 'Venezuela', sv: 'El Salvador' };
const VOS = new Set(['py', 'uy']);           // "Mirá" (vos) in Paraguay / Uruguay, "Mira" (tú) elsewhere
const D = 864e5;
const H = 36e5;
export const BUYER_KINDS = ['buyer_price_drop', 'buyer_saved_gone', 'buyer_new_in_area', 'buyer_similar', 'buyer_comeback', 'buyer_home_of_day', 'buyer_market_fact'];
export const BUYER_HOURS = [10, 20];          // send window, local time [from, to)

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const cap = (s) => (s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : '');

export function localParts(now, cc = 'py') {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: TZ[cc] || TZ.py, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}
export const inWindow = (now, cc, from = BUYER_HOURS[0], to = BUYER_HOURS[1]) => { const h = localParts(now, cc).hour; return h >= from && h < to; };

// ---- listings ----------------------------------------------------------------------------------

const isRent = (l) => l.listing_type === 'rent';
export function money(l) {
  const usd = Number(l.price_usd);
  if (!(usd > 0)) return null;
  const n = Math.round(usd).toLocaleString('es-PY');
  return `US$ ${n}${isRent(l) ? '/mes' : ''}`;
}
const TYPE_LABEL = { house: 'Casa', apartment: 'Departamento', land: 'Terreno', commercial: 'Local comercial', office: 'Oficina' };
const typeOf = (l) => cap(TYPE_LABEL[fold(l.property_type)] || l.property_type || 'Propiedad');
const placeOfListing = (l) => l.neighborhood || l.city || l.province || '';

// A place the person searched ({ city, barrio }) → does this listing sit there? In Asunción most
// listings carry the barrio in `city` and "Asunción" in `province` (same rule as the app's places).
export function inPlace(l, p) {
  const city = fold(p?.city); const barrio = fold(p?.barrio);
  const lc = fold(l.city); const ln = fold(l.neighborhood); const lp = fold(l.province);
  if (barrio) return ln === barrio || (lc === barrio && (!city || lp === city || lc === city));
  if (city) return lc === city || lp === city || ln === city;
  return false;
}
const placeName = (p) => p?.barrio || p?.city || '';

// ---- texts (es; en / pt for phones set to those languages) ----------------------------------------

function T(lang, cc) {
  const vos = VOS.has(cc);
  if (lang === 'en') return {
    drop: (t, p, now, before) => [`Price drop 📉`, `${t} in ${p}: now ${now} (was ${before}).`],
    gone: (n, p) => [`A home you saved is gone`, `${n} similar ${n === 1 ? 'home' : 'homes'} in ${p}. Take a look.`],
    newIn: (n, rent, p, t, m) => [`${n} new ${rent === true ? 'rentals' : rent === false ? 'homes for sale' : 'listings'} in ${p}`, `Listed this week. Newest: ${t}${m ? `, ${m}` : ''}.`],
    similar: (t, p, m) => [`Like the one you saved`, `${t} in ${p}${m ? `, ${m}` : ''}. Just listed.`],
    comeback: (n, p) => [`${n} new ${n === 1 ? 'listing' : 'listings'} since your last visit`, `In ${p}. See what's new on Casa-Libre.`],
    day: (city, t, beds, m) => [`Home of the day in ${city} ⭐`, [t, beds ? `${beds} bedrooms` : null, m].filter(Boolean).join(' · ')],
    fact: (p, rent, avg, n) => [rent ? `What does renting in ${p} cost?` : `What do homes in ${p} cost?`, `${rent ? 'Average rent' : 'Average price'}: ${avg} across ${n} live listings. See them.`],
  };
  if (lang === 'pt') return {
    drop: (t, p, now, before) => [`Baixou de preço 📉`, `${t} em ${p}: agora ${now} (antes ${before}).`],
    gone: (n, p) => [`Um imóvel que você salvou saiu`, `${n} ${n === 1 ? 'parecido' : 'parecidos'} em ${p}. Confira.`],
    newIn: (n, rent, p, t, m) => [`${n} ${rent === true ? 'aluguéis novos' : rent === false ? 'imóveis à venda novos' : 'imóveis novos'} em ${p}`, `Publicados esta semana. O mais novo: ${t}${m ? `, ${m}` : ''}.`],
    similar: (t, p, m) => [`Parecido com o que você salvou`, `${t} em ${p}${m ? `, ${m}` : ''}. Acabou de entrar.`],
    comeback: (n, p) => [`${n} ${n === 1 ? 'imóvel novo' : 'imóveis novos'} desde a sua última visita`, `Em ${p}. Veja as novidades na Casa-Libre.`],
    day: (city, t, beds, m) => [`Imóvel do dia em ${city} ⭐`, [t, beds ? `${beds} quartos` : null, m].filter(Boolean).join(' · ')],
    fact: (p, rent, avg, n) => [rent ? `Quanto custa alugar em ${p}?` : `Quanto custa um imóvel em ${p}?`, `${rent ? 'Aluguel médio' : 'Preço médio'}: ${avg} em ${n} anúncios. Confira.`],
  };
  const mira = vos ? 'Mirá' : 'Mira';
  return {
    drop: (t, p, now, before) => [`Bajó de precio 📉`, `${t} en ${p}: ahora ${now} (antes ${before}).`],
    gone: (n, p) => [`Una propiedad que guardaste ya no está`, `${mira} ${n} ${n === 1 ? 'parecida' : 'parecidas'} en ${p}.`],
    newIn: (n, rent, p, t, m) => [`${n} ${rent === true ? (n === 1 ? 'alquiler nuevo' : 'alquileres nuevos') : rent === false ? (n === 1 ? 'propiedad nueva en venta' : 'propiedades nuevas en venta') : (n === 1 ? 'propiedad nueva' : 'propiedades nuevas')} en ${p}`, `Publicadas esta semana. La más nueva: ${t}${m ? `, ${m}` : ''}.`],
    similar: (t, p, m) => [`Parecida a la que guardaste`, `${t} en ${p}${m ? `, ${m}` : ''}. Recién publicada.`],
    comeback: (n, p) => [`${n} ${n === 1 ? 'propiedad nueva' : 'propiedades nuevas'} desde tu última visita`, `En ${p}. ${mira} lo nuevo en Casa-Libre.`],
    day: (city, t, beds, m) => [`Propiedad del día en ${city} ⭐`, [t, beds ? `${beds} dorm.` : null, m].filter(Boolean).join(' · ')],
    fact: (p, rent, avg, n) => [rent ? `¿Cuánto cuesta alquilar en ${p}?` : `¿Cuánto cuesta una propiedad en ${p}?`, `${rent ? 'Alquiler promedio' : 'Precio promedio'}: ${avg} en ${n} publicaciones. ${mira} las opciones.`],
  };
}

// ---- planner -------------------------------------------------------------------------------------

// phones: [{ token, user_id, interests, last_seen_at, created_at }]
// listings: active listings [{ id, city, neighborhood, province, listing_type, property_type, price_usd,
//           previous_price, price_changed_at, created_at, feature_image_url, bedrooms, is_highlighted }]
// goneSaved: Set of saved listing ids that are no longer active
// serverSaved: Map user_id → [listing id] (website favorites of signed-in people)
// history: push_log rows [{ token, kind, data, created_at, status }] (at least listingRepeatDays back)
// settings: lib/pushCatalog.js mergeSettings() — on/off per kind, how many a day, days, texts
// → [{ token, user_id, kind, title, body, channel, data: { url, ref }, seq }]
export function planBuyerPushes({ phones = [], listings = [], goneSaved = new Set(), serverSaved = new Map(), history = [], now = new Date(), countryCode = 'py', settings = mergeSettings([]) } = {}) {
  const cc = countryCode;
  const S = settings;
  const G = S.buyer.config;
  const on = (k) => S.buyer.enabled && S[k]?.enabled;
  const today = localParts(now, cc).date;
  const t = now.getTime();
  const byId = new Map(listings.map((l) => [String(l.id), l]));
  const newest = (days) => listings.filter((l) => t - Date.parse(l.created_at) < days * D).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const fresh7 = newest(S.buyer_new_in_area.config.days);
  const freshSim = newest(S.buyer_similar.config.days);
  const hist = new Map();   // token → { todayCount, lastAt, kinds: Map(kind → last ms), refs: Map(ref → last ms) }
  for (const h of history) {
    if (h.status && h.status !== 'ok') continue;
    const o = hist.get(h.token) || { todayCount: 0, lastAt: 0, kinds: new Map(), refs: new Map() };
    const at = Date.parse(h.created_at);
    if (localParts(new Date(at), cc).date === today) o.todayCount++;
    if (at > o.lastAt) o.lastAt = at;
    if (h.kind && (!o.kinds.has(h.kind) || o.kinds.get(h.kind) < at)) o.kinds.set(h.kind, at);
    const ref = h.data?.ref; if (ref && (!o.refs.has(String(ref)) || o.refs.get(String(ref)) < at)) o.refs.set(String(ref), at);
    hist.set(h.token, o);
  }
  const out = [];
  for (const ph of phones) {
    const h = hist.get(ph.token) || { todayCount: 0, lastAt: 0, kinds: new Map(), refs: new Map() };
    if (h.todayCount >= G.maxPerDay) continue;                                  // N a day, whatever they were
    if (h.lastAt && t - h.lastAt < G.minGapHours * H) continue;                 // and not right after another
    const it = ph.interests || {};
    const lang = ['es', 'en', 'pt'].includes(it.lang) ? it.lang : 'es';
    const tx = T(lang, cc);
    const saved = [...new Set([...(it.saved || []), ...((ph.user_id && serverSaved.get(String(ph.user_id))) || [])].map(String))];
    const savedLive = saved.map((id) => byId.get(id)).filter(Boolean);
    // rent or sale: what they save, else both
    const rents = savedLive.filter(isRent).length;
    // true = rentals, false = for sale, null = both (nothing saved, or a mix)
    const mode = !savedLive.length ? null : rents * 3 >= savedLive.length * 2 ? true : rents * 3 <= savedLive.length ? false : null;
    const places = (it.places || []).filter((p) => p && (p.city || p.barrio));
    const area = places[0] || (it.ipCity ? { city: it.ipCity, barrio: '' } : null);
    const recentKind = (k) => G.repeatDays > 0 && h.kinds.has(k) && t - h.kinds.get(k) < G.repeatDays * D;
    const sentRef = (ref) => h.refs.has(ref) && t - h.refs.get(ref) < G.listingRepeatDays * D;
    const fresh = (l) => l && !sentRef(String(l.id));
    const modeOk = (l) => mode === null || isRent(l) === mode;
    const can = (k) => on(k) && !recentKind(k);
    // built-in [title, body] → the admin's Spanish text instead, when set (other languages keep built-in)
    const msg = (kind, builtIn, vars, l, channel = 'saved', url = null) => {
      const st = S[kind];
      const [title, body] = lang === 'es' && st.custom ? [st.title ? fill(st.title, vars) : builtIn[0], st.body ? fill(st.body, vars) : builtIn[1]] : builtIn;
      return { token: ph.token, user_id: ph.user_id || null, kind, title, body, channel, seq: h.todayCount + 1, data: { url: url || (l ? `/property/${l.id}` : '/(tabs)'), ref: l ? String(l.id) : null } };
    };
    let m = null;

    // 1. price drop on a saved home (last N days) — every new drop, even two days running
    if (!m && on('buyer_price_drop')) {
      const d = savedLive.find((l) => l.previous_price != null && Number(l.price_usd) > 0 && l.price_changed_at && t - Date.parse(l.price_changed_at) < S.buyer_price_drop.config.days * D && fresh(l) && Number(l.previous_price) > Number(l.price_usd));
      const before = d && money({ ...d, price_usd: d.previous_price });
      if (d && before) {
        const v = { type: typeOf(d), place: placeOfListing(d), price: money(d), before };
        m = msg('buyer_price_drop', tx.drop(v.type, v.place, v.price, v.before), v, d);
      }
    }
    // 2. a saved home is gone → similar ones
    if (!m && can('buyer_saved_gone')) {
      const goneId = saved.find((id) => goneSaved.has(id) && !sentRef(`gone:${id}`));
      const anchor = goneId && savedLive[0];
      const near = (anchor ? listings.filter((l) => fold(l.city) === fold(anchor.city) && isRent(l) === isRent(anchor)) : area ? listings.filter((l) => inPlace(l, area) && modeOk(l)) : []).filter(fresh);
      if (goneId && near.length) {
        const v = { n: near.length, place: placeOfListing(near[0]) };
        m = msg('buyer_saved_gone', tx.gone(v.n, v.place), v, near[0]); m.data.ref = `gone:${goneId}`;
      }
    }
    // 3. new listings this week where they searched
    if (!m && can('buyer_new_in_area')) {
      for (const p of (places.length ? places : area ? [area] : [])) {
        const hits = fresh7.filter((l) => inPlace(l, p) && modeOk(l));
        const top = hits.find(fresh);
        if (hits.length && top) {
          const v = { n: hits.length, place: placeName(p), type: typeOf(top), price: money(top) };
          m = msg('buyer_new_in_area', tx.newIn(v.n, mode, v.place, v.type, v.price), v, top); break;
        }
      }
    }
    // 4. a new listing like one they saved
    if (!m && can('buyer_similar') && savedLive.length) {
      for (const s of savedLive) {
        const sim = freshSim.find((l) => String(l.id) !== String(s.id) && !saved.includes(String(l.id)) && fold(l.city) === fold(s.city) && isRent(l) === isRent(s) && fold(l.property_type) === fold(s.property_type) && fresh(l));
        if (sim) {
          const v = { type: typeOf(sim), place: placeOfListing(sim), price: money(sim) };
          m = msg('buyer_similar', tx.similar(v.type, v.place, v.price), v, sim); break;
        }
      }
    }
    // 5. away N days or more
    const lastSeen = Date.parse(ph.last_seen_at || ph.created_at || 0);
    if (!m && can('buyer_comeback') && lastSeen && t - lastSeen >= S.buyer_comeback.config.days * D) {
      const since = listings.filter((l) => Date.parse(l.created_at) > lastSeen && (!area || inPlace(l, area)));
      const where = area && since.length ? placeName(area) : COUNTRY_NAME[cc] || '';
      const n = area && since.length ? since.length : listings.filter((l) => Date.parse(l.created_at) > lastSeen).length;
      if (n > 0) m = msg('buyer_comeback', tx.comeback(n, where), { n, place: where }, null, 'news', '/(tabs)');
    }
    // 6. home of the day in their city (photo + price), never the same twice
    if (!m && can('buyer_home_of_day')) {
      const pool = listings.filter((l) => l.feature_image_url && Number(l.price_usd) > 0 && fresh(l) && modeOk(l));
      const local = area ? pool.filter((l) => inPlace(l, area)) : [];
      const pick = (arr) => arr.sort((a, b) => (Number(b.is_highlighted) - Number(a.is_highlighted)) || (Date.parse(b.created_at) - Date.parse(a.created_at)))[0];
      const d = pick(local.length ? local : pool);
      if (d) {
        const v = { city: local.length ? placeName(area) : (d.city || COUNTRY_NAME[cc] || ''), type: typeOf(d), beds: d.bedrooms || '', price: money(d) };
        m = msg('buyer_home_of_day', tx.day(v.city, v.type, d.bedrooms, v.price), v, d, 'news');
      }
    }
    // 7. average price in their area (N+ live listings)
    if (!m && can('buyer_market_fact') && area) {
      const rent = mode !== false;
      const set = listings.filter((l) => inPlace(l, area) && isRent(l) === rent && Number(l.price_usd) > 0);
      if (set.length >= S.buyer_market_fact.config.minListings) {
        const avg = set.reduce((a, l) => a + Number(l.price_usd), 0) / set.length;
        const mid = [...set].sort((a, b) => Math.abs(a.price_usd - avg) - Math.abs(b.price_usd - avg)).find(fresh) || null;
        const v = { place: placeName(area), avg: money({ price_usd: avg, listing_type: rent ? 'rent' : 'sale' }), n: set.length };
        m = msg('buyer_market_fact', tx.fact(v.place, rent, v.avg, v.n), v, mid, 'news');
      }
    }
    if (m) out.push(m);
  }
  return out;
}

// ---- loader + send ---------------------------------------------------------------------------------

const LISTING_COLS = 'is_delisted,id,city,neighborhood,province,listing_type,property_type,price_usd,previous_price,price_changed_at,created_at,feature_image_url,bedrooms,is_highlighted';
const inList = (ids) => `in.(${ids.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',')})`;

// db: lib/db helpers · send: (messages) => summary (lib/push.js sendTokenPushes bound to the db)
export async function runBuyerPushes(db, send, { now = new Date(), countryCode = 'py', settings = null } = {}) {
  const S = settings || await loadPushSettings(db);
  if (!S.buyer.enabled) return { skipped: 'off' };
  if (!inWindow(now, countryCode, S.buyer.config.hourFrom, S.buyer.config.hourTo)) return { skipped: 'outside_hours' };
  const phones = await db.select('push_tokens', 'select=token,user_id,interests,last_seen_at,created_at&enabled=eq.true&limit=20000');
  if (!phones.length) return { phones: 0, sent: 0 };
  const since = new Date(now.getTime() - Math.max(30, S.buyer.config.listingRepeatDays) * D).toISOString();
  const [listings, history] = await Promise.all([
    selectPaged(db, 'properties', `select=${LISTING_COLS}&admin_status=eq.active`).then((rows) => rows.filter((l) => l.is_delisted !== true)),
    selectPaged(db, 'push_log', `select=token,kind,data,status,created_at&created_at=gte.${encodeURIComponent(since)}`),
  ]);
  const userIds = [...new Set(phones.map((p) => p.user_id).filter(Boolean))];
  const serverSaved = new Map();
  for (let i = 0; i < userIds.length; i += 150) {
    const rows = await db.select('favorites', `select=user_id,property_id&user_id=${inList(userIds.slice(i, i + 150))}&limit=10000`).catch(() => []);
    for (const r of rows) { const k = String(r.user_id); serverSaved.set(k, [...(serverSaved.get(k) || []), String(r.property_id)]); }
  }
  const live = new Set(listings.map((l) => String(l.id)));
  const allSaved = new Set([...phones.flatMap((p) => p.interests?.saved || []), ...[...serverSaved.values()].flat()].map(String));
  const goneSaved = new Set([...allSaved].filter((id) => !live.has(id)));
  const messages = planBuyerPushes({ phones, listings, goneSaved, serverSaved, history, now, countryCode, settings: S });
  if (!messages.length) return { phones: phones.length, sent: 0 };
  const date = localParts(now, countryCode).date;
  const summary = await send(messages.map((m) => ({ ...m, dedupeKey: `buyer:${date}:${m.token}:${m.seq}` })));
  return { phones: phones.length, planned: messages.length, byKind: messages.reduce((a, m) => { a[m.kind] = (a[m.kind] || 0) + 1; return a; }, {}), ...summary };
}

async function selectPaged(db, table, query, page = 1000, max = 50000) {
  const out = [];
  for (let off = 0; off < max; off += page) {
    const rows = await db.select(table, `${query}&order=id.asc&offset=${off}&limit=${page}`);
    out.push(...rows);
    if (rows.length < page) break;
  }
  return out;
}
