// Remote push notifications for the mobile app, sent through Expo's push service
// (which forwards to FCM for Android and APNs for iOS). The app registers its Expo
// push token after sign-in (POST /api/mobile/push/register); anything on the server
// can then call sendPush() — new notification kinds need no app update, as long as
// they open a screen the app already has (see the app's lib/pushRoutes.js).
//
// Every function takes the db module as its first argument (lib/db in production,
// the in-memory store in tests). Tables: migration 011.

// EXPO_PUSH_URL_OVERRIDE: LOCAL end-to-end tests only (a fake push service) — never set in production.
export const EXPO_PUSH_URL = process.env.EXPO_PUSH_URL_OVERRIDE || 'https://exp.host/--/api/v2/push/send';
export const CHANNELS = ['listings', 'saved', 'news'];      // = Android channel ids + notification_prefs columns
const TOKEN_RE = /^Expo(nent)?PushToken\[[^\]\s]{10,200}\]$/;
const BATCH = 100;                                          // Expo accepts up to 100 messages per request

export const isExpoToken = (t) => typeof t === 'string' && TOKEN_RE.test(t);
const q = (v) => encodeURIComponent(String(v));
const now = () => new Date().toISOString();

// ---- tokens --------------------------------------------------------------------

// What a phone looks at, sent by the app with its token (used for buyer notifications):
// places searched ({ city, barrio }, newest first) and saved listing ids. Cleaned + capped here.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const txt = (v, n) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, n));
export function cleanInterests(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const places = (Array.isArray(raw.places) ? raw.places : [])
    .map((p) => ({ city: txt(p?.city, 80), barrio: txt(p?.barrio, 80) }))
    .filter((p) => p.city || p.barrio)
    .slice(0, 10);
  const saved = [...new Set((Array.isArray(raw.saved) ? raw.saved : []).map((v) => String(v)).filter((v) => UUID_RE.test(v)))].slice(0, 100);
  const lang = ['es', 'en', 'pt'].includes(raw.lang) ? raw.lang : null;
  const ipCity = txt(raw.ipCity, 80);   // set by the server from the request (Cloudflare), never trusted from the app
  // inbox: this app version has the Notifications page and keeps the icon number itself
  // (owner 2026-12-10) → its iPhone notifications may carry the icon badge (iosBadges below)
  const inbox = raw.inbox === true || raw.inbox === 1;
  return { places, saved, ...(lang ? { lang } : {}), ...(ipCity ? { ipCity } : {}), ...(inbox ? { inbox: true } : {}) };
}

// Link a device token to the signed-in user (a phone that changes hands moves to the new
// user), or — with no user (guest, migration 034) — keep it as a guest phone so it can get
// buyer notifications. A guest call never takes a phone away from an account it is still
// linked to (enabled): it only refreshes what the phone looks at. Returns { ok } or { error }.
export async function registerToken(db, userId, { token, platform, appVersion, deviceName, installId, interests } = {}) {
  if (!isExpoToken(token)) return { error: 'invalid_token' };
  const plat = platform === 'ios' ? 'ios' : platform === 'android' ? 'android' : null;
  if (!plat) return { error: 'invalid_platform' };
  const extra = {};
  if (installId) extra.install_id = String(installId).slice(0, 80);
  const want = cleanInterests(interests);
  if (want) extra.interests = want;
  const base = {
    platform: plat,
    app_version: appVersion ? String(appVersion).slice(0, 20) : null,
    device_name: deviceName ? String(deviceName).slice(0, 80) : null,
    last_error: null,
    last_seen_at: now(),
  };
  const existing = await db.select('push_tokens', `select=id,user_id,enabled&token=eq.${q(token)}&limit=1`);
  const row = existing[0];
  if (!userId) {
    // guest: still linked to a signed-in account on this phone → leave the account alone
    const linked = !!(row?.user_id && row.enabled !== false);
    const fields = linked ? { ...base, ...extra } : { ...base, ...extra, user_id: null, enabled: true };
    // becoming a guest phone: remember when (guest → account is tracked by linked_at below).
    // A guest phone that signs in, signs out and comes back as a guest gets a new guest_at.
    if (!linked && (!row || row.user_id)) { fields.guest_at = now(); fields.linked_at = null; }
    if (row) await db.update('push_tokens', `id=eq.${row.id}`, fields);
    else await db.insert('push_tokens', [{ token, ...fields }]);
    return { ok: true, guest: !linked };
  }
  const fields = { ...base, ...extra, user_id: userId, enabled: true };
  // a guest phone (no account) now signed in: the moment it became an account's phone.
  // (Only guest rows exist after migration 034, so this column is never written before it.)
  if (row && !row.user_id) fields.linked_at = now();
  if (row) await db.update('push_tokens', `id=eq.${row.id}`, fields);
  else await db.insert('push_tokens', [{ token, ...fields }]);
  return { ok: true };
}

// Stop sending to a device (logout). The token alone identifies the phone.
export async function unregisterToken(db, token) {
  if (!isExpoToken(token)) return { error: 'invalid_token' };
  await db.update('push_tokens', `token=eq.${q(token)}`, { enabled: false, last_seen_at: now() });
  return { ok: true };
}

// ---- preferences -----------------------------------------------------------------

export async function getPrefs(db, userId) {
  const rows = await db.select('notification_prefs', `select=listings,saved,news&user_id=eq.${q(userId)}&limit=1`);
  const r = rows[0] || {};
  return Object.fromEntries(CHANNELS.map((c) => [c, r[c] !== false]));   // default: everything on
}

export async function setPrefs(db, userId, patch = {}) {
  const clean = {};
  for (const c of CHANNELS) if (typeof patch[c] === 'boolean') clean[c] = patch[c];
  if (!Object.keys(clean).length) return { error: 'nothing_to_update' };
  const rows = await db.select('notification_prefs', `select=user_id&user_id=eq.${q(userId)}&limit=1`);
  if (rows.length) await db.update('notification_prefs', `user_id=eq.${q(userId)}`, { ...clean, updated_at: now() });
  else await db.insert('notification_prefs', [{ user_id: userId, ...clean }]);
  return { ok: true, prefs: await getPrefs(db, userId) };
}

// ---- iPhone app-icon badge (owner 2026-12-10) ---------------------------------------------
// The red number on the app icon. While the app is closed only the notification itself can change
// it (APNs aps.badge; Expo's `badge`, iPhone only — Android launchers count the notifications in
// the tray by themselves). Which notifications the person has read is only known on the phone
// (the app's Notifications page), so the server sends a simple stand-in: this notification + every
// notification sent to the phone since the app was last opened (push_tokens.last_seen_at, renewed
// at every app launch by /api/mobile/push/register), capped at 99. When the app opens it sets the
// exact count itself (app lib/notifInbox.js). Only phones whose app says it has the page
// (interests.inbox, sent with every registration) get it: an older app never clears the number,
// so the icon would keep it forever. PUSH_BADGE=off → no badge sent.
const BADGE_DAYS = 30;
export async function iosBadges(db, tokenRows = [], { at = new Date() } = {}) {
  const out = new Map();
  if (process.env.PUSH_BADGE === 'off') return out;
  try {
    const floor = at.getTime() - BADGE_DAYS * 86400000;
    const since = new Map();
    for (const r of tokenRows) {
      if (!r || r.platform !== 'ios' || !isExpoToken(r.token) || r.interests?.inbox !== true) continue;
      const seen = Date.parse(r.last_seen_at || '');
      since.set(r.token, Math.max(floor, Number.isFinite(seen) ? seen : floor));
    }
    const list = [...since.keys()];
    for (let i = 0; i < list.length; i += 80) {
      const chunk = list.slice(i, i + 80);
      const from = new Date(Math.min(...chunk.map((t) => since.get(t)))).toISOString();
      const rows = await db.select('push_log', `select=token,created_at&token=in.(${chunk.map((t) => `"${t}"`).join(',')})&status=eq.ok&created_at=gt.${q(from)}&limit=5000`);
      const n = new Map(chunk.map((t) => [t, 0]));
      for (const r of rows) if (n.has(r.token) && Date.parse(r.created_at) > since.get(r.token)) n.set(r.token, n.get(r.token) + 1);
      for (const [t, c] of n) out.set(t, Math.min(99, c + 1));
    }
    return out;
  } catch { return new Map(); }   // the badge must never stop a send
}
const withBadge = (msg, badges) => (badges.has(msg.to) ? { ...msg, badge: badges.get(msg.to) } : msg);

// ---- sending ---------------------------------------------------------------------

// Only in-app paths the app knows how to open are forwarded (app: lib/pushRoutes.js).
export function cleanData(data = {}) {
  const out = {};
  if (typeof data.url === 'string' && /^\/[A-Za-z0-9/_\-()[\]]{0,120}$/.test(data.url)) out.url = data.url;
  if (typeof data.kind === 'string') out.kind = data.kind.slice(0, 40);
  return out;
}

// Send one notification to one or more users, on every enabled device they have.
//   { userIds, title, body, channel='news', kind='generic', data={url}, dedupeKey }
// Users who switched the channel off are skipped. With dedupeKey the whole send
// happens at most once (push_log unique). Returns a summary; never throws on
// Expo errors (they are logged per message).
export async function sendPush(db, opts, { fetchImpl = globalThis.fetch, accessToken = process.env.EXPO_ACCESS_TOKEN } = {}) {
  const { userIds = [], title, body, channel = 'news', kind = 'generic', data = {}, dedupeKey = null } = opts || {};
  if (!title || !body) return { error: 'title_and_body_required' };
  if (!CHANNELS.includes(channel)) return { error: 'invalid_channel' };
  const ids = [...new Set(userIds.filter(Boolean))];
  const summary = { users: ids.length, sent: 0, failed: 0, skipped: 0, disabledTokens: 0 };
  if (!ids.length) return summary;

  if (dedupeKey) {
    const seen = await db.select('push_log', `select=id&dedupe_key=eq.${q(dedupeKey)}&limit=1`);
    if (seen.length) return { ...summary, duplicate: true };
  }

  // Respect per-user channel switches.
  const prefs = await db.select('notification_prefs', `select=user_id,${channel}&user_id=in.(${ids.map(q).join(',')})`);
  const off = new Set(prefs.filter((p) => p[channel] === false).map((p) => p.user_id));
  const targets = ids.filter((id) => !off.has(id));
  summary.skipped = ids.length - targets.length;
  if (!targets.length) return summary;

  const tokens = await db.select('push_tokens', `select=token,user_id,platform,last_seen_at,interests&enabled=eq.true&user_id=in.(${targets.map(q).join(',')})`);
  if (!tokens.length) return { ...summary, noDevices: true };

  const payloadData = cleanData({ ...data, kind });
  const badges = await iosBadges(db, tokens);
  const messages = tokens.map((t) => withBadge({ to: t.token, title: String(title).slice(0, 120), body: String(body).slice(0, 400), data: payloadData, sound: 'default', channelId: channel, priority: 'high' }, badges));
  const logRows = [];
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  for (let i = 0; i < messages.length; i += BATCH) {
    const batch = messages.slice(i, i + BATCH);
    let tickets = [];
    let batchError = null;
    try {
      const res = await fetchImpl(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(batch) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) batchError = `http_${res.status}:${JSON.stringify(j.errors || j).slice(0, 200)}`;
      tickets = Array.isArray(j.data) ? j.data : [];
    } catch (e) { batchError = `network:${String(e.message || e).slice(0, 200)}`; }

    for (let k = 0; k < batch.length; k++) {
      const m = batch[k];
      const tk = tickets[k];
      const owner = tokens.find((t) => t.token === m.to)?.user_id || null;
      const ok = !batchError && tk?.status === 'ok';
      const err = batchError || (tk ? (tk.details?.error || tk.message || null) : 'no_ticket');
      if (ok) summary.sent++; else summary.failed++;
      logRows.push({ user_id: owner, token: m.to, channel, kind, title: m.title, body: m.body, data: payloadData, status: ok ? 'ok' : 'error', ticket_id: tk?.id || null, error: ok ? null : err });
      // The phone uninstalled the app / revoked permission → stop trying it.
      if (!ok && tk?.details?.error === 'DeviceNotRegistered') {
        await db.update('push_tokens', `token=eq.${q(m.to)}`, { enabled: false, last_error: 'DeviceNotRegistered' });
        summary.disabledTokens++;
      }
    }
  }

  // The dedupe key goes on the first log row only (unique column); the rest share the send.
  if (dedupeKey && logRows.length) logRows[0].dedupe_key = dedupeKey;
  try { await db.insert('push_log', logRows, { returning: 'minimal' }); } catch { /* logging must never fail a send */ }
  return summary;
}

// Send a DIFFERENT notification to each phone (buyer notifications, lib/buyerPushes.js) —
// guest phones (no account) included, so it goes by token, not by user.
//   messages: [{ token, user_id?, title, body, channel, kind, data: { url, ref }, dedupeKey }]
// A phone whose account switched the channel off is skipped; a dedupeKey already in push_log
// is skipped (each message logs its own key). data.ref (what the message was about) is kept in
// push_log only, so the same listing is not sent twice; the phone gets just url + kind.
export async function sendTokenPushes(db, messages = [], { fetchImpl = globalThis.fetch, accessToken = process.env.EXPO_ACCESS_TOKEN } = {}) {
  const summary = { phones: 0, sent: 0, failed: 0, skipped: 0, duplicate: 0, disabledTokens: 0 };
  const list = messages.filter((m) => m && isExpoToken(m.token) && m.title && m.body && CHANNELS.includes(m.channel || 'news'));
  summary.skipped += messages.length - list.length;
  if (!list.length) return summary;

  const keys = list.map((m) => m.dedupeKey).filter(Boolean);
  const seen = new Set();
  for (let i = 0; i < keys.length; i += 80) {
    const rows = await db.select('push_log', `select=dedupe_key&dedupe_key=in.(${keys.slice(i, i + 80).map((k) => `"${String(k).replace(/"/g, '')}"`).join(',')})`);
    for (const r of rows) seen.add(r.dedupe_key);
  }
  const userIds = [...new Set(list.map((m) => m.user_id).filter(Boolean))];
  const prefs = new Map();
  for (let i = 0; i < userIds.length; i += 150) {
    const rows = await db.select('notification_prefs', `select=user_id,listings,saved,news&user_id=in.(${userIds.slice(i, i + 150).map(q).join(',')})`);
    for (const r of rows) prefs.set(String(r.user_id), r);
  }
  const todo = [];
  for (const m of list) {
    if (m.dedupeKey && seen.has(m.dedupeKey)) { summary.duplicate++; continue; }
    const ch = m.channel || 'news';
    if (m.user_id && prefs.get(String(m.user_id))?.[ch] === false) { summary.skipped++; continue; }
    todo.push(m);
  }
  summary.phones = todo.length;
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH);
    // iPhone icon badge: which of these phones are iPhones, and when each last opened the app
    let badges = new Map();
    try {
      const toks = [...new Set(batch.map((m) => m.token))];
      const rows = await db.select('push_tokens', `select=token,platform,last_seen_at,interests&token=in.(${toks.map((t) => `"${t}"`).join(',')})`);
      badges = await iosBadges(db, rows);
    } catch { /* no badge */ }
    const payloads = batch.map((m) => withBadge({ to: m.token, title: String(m.title).slice(0, 120), body: String(m.body).slice(0, 400), data: cleanData({ ...(m.data || {}), kind: m.kind || 'generic' }), sound: 'default', channelId: m.channel || 'news', priority: 'high' }, badges));
    let tickets = [];
    let batchError = null;
    try {
      const res = await fetchImpl(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(payloads) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) batchError = `http_${res.status}:${JSON.stringify(j.errors || j).slice(0, 200)}`;
      tickets = Array.isArray(j.data) ? j.data : [];
    } catch (e) { batchError = `network:${String(e.message || e).slice(0, 200)}`; }
    const logRows = [];
    for (let k = 0; k < batch.length; k++) {
      const m = batch[k];
      const p = payloads[k];
      const tk = tickets[k];
      const ok = !batchError && tk?.status === 'ok';
      const err = batchError || (tk ? (tk.details?.error || tk.message || null) : 'no_ticket');
      if (ok) summary.sent++; else summary.failed++;
      const ref = m.data?.ref ? String(m.data.ref).slice(0, 80) : null;
      logRows.push({ user_id: m.user_id || null, token: m.token, channel: p.channelId, kind: m.kind || 'generic', title: p.title, body: p.body, data: { ...p.data, ...(ref ? { ref } : {}) }, status: ok ? 'ok' : 'error', ticket_id: tk?.id || null, error: ok ? null : err, dedupe_key: m.dedupeKey || null });
      if (!ok && tk?.details?.error === 'DeviceNotRegistered') {
        await db.update('push_tokens', `token=eq.${q(m.token)}`, { enabled: false, last_error: 'DeviceNotRegistered' });
        summary.disabledTokens++;
      }
    }
    try { await db.insert('push_log', logRows, { returning: 'minimal' }); } catch { /* logging must never fail a send */ }
  }
  return summary;
}

// ---- delivery receipts -----------------------------------------------------------
// A ticket 'ok' only means Expo took the message. Whether Apple / Google then delivered it is
// in the RECEIPT (ready ~15 min later, kept 24 h). checkReceipts() reads the receipts of the
// last day's sends: a failed one turns its push_log row into status 'error' (with the reason),
// and a phone that no longer exists (DeviceNotRegistered: app deleted, token gone) is switched
// off so it stops counting as reachable. Run from the automations cron before the sends.
export const EXPO_RECEIPTS_URL = process.env.EXPO_RECEIPTS_URL_OVERRIDE || 'https://exp.host/--/api/v2/push/getReceipts';
const RECEIPT_BATCH = 1000;   // Expo accepts up to 1000 ids per request
export async function checkReceipts(db, { fetchImpl = globalThis.fetch, accessToken = process.env.EXPO_ACCESS_TOKEN, at = new Date(), maxRows = 3000 } = {}) {
  const summary = { checked: 0, delivered: 0, failed: 0, disabledTokens: 0, errors: {} };
  const from = new Date(at.getTime() - 24 * 3600e3).toISOString();
  const to = new Date(at.getTime() - 15 * 60e3).toISOString();
  const rows = await db.select('push_log', `select=id,token,ticket_id&status=eq.ok&ticket_id=not.is.null&created_at=gte.${q(from)}&created_at=lte.${q(to)}&order=created_at.desc&limit=${maxRows}`);
  if (!rows.length) return summary;
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const dead = new Set();
  for (let i = 0; i < rows.length; i += RECEIPT_BATCH) {
    const batch = rows.slice(i, i + RECEIPT_BATCH);
    let receipts = {};
    try {
      const res = await fetchImpl(EXPO_RECEIPTS_URL, { method: 'POST', headers, body: JSON.stringify({ ids: batch.map((r) => r.ticket_id) }) });
      if (!res.ok) { summary.error = `http_${res.status}`; break; }
      receipts = (await res.json().catch(() => ({})))?.data || {};
    } catch (e) { summary.error = `network:${String(e?.message || e).slice(0, 120)}`; break; }
    for (const r of batch) {
      const rc = receipts[r.ticket_id];
      if (!rc) continue;                      // not ready yet / expired
      summary.checked++;
      if (rc.status === 'ok') { summary.delivered++; continue; }
      const why = String(rc.details?.error || rc.message || 'receipt_error').slice(0, 200);
      summary.failed++;
      summary.errors[why] = (summary.errors[why] || 0) + 1;
      try { await db.update('push_log', `id=eq.${q(r.id)}`, { status: 'error', error: why }); } catch { /* keep going */ }
      if (rc.details?.error === 'DeviceNotRegistered' && r.token) dead.add(r.token);
    }
  }
  for (const t of dead) {
    try { await db.update('push_tokens', `token=eq.${q(t)}`, { enabled: false, last_error: 'DeviceNotRegistered' }); summary.disabledTokens++; } catch { /* keep going */ }
  }
  return summary;
}
