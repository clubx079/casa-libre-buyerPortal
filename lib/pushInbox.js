// The app's Notifications page (owner 2026-12-10): every push notification this phone / account
// received, newest first, for the bell on the app's Search screen (casa-libre-mobile-app
// lib/notifInbox.js). Read-only: it only reads push_log (lib/push.js logs every send there).
//
// Whose notifications:
//   • signed in (session) → every notification sent to the account (any of its phones), and
//   • this phone's own GUEST notifications (sent while nobody was signed in on it): push_log rows
//     with user_id null whose token is this phone's — the token the app sends, plus every token
//     registered with the app's install id (push_tokens.install_id, migration 034).
//   A phone never sees another account's notifications, not even ones it received while that
//   account was signed in on it (signed out → only its guest notifications).
// Only delivered sends (status 'ok'; lib/push.js checkReceipts turns failed ones into 'error').
// One notification sent to an account with two phones is logged twice → shown once.
import { isExpoToken } from './push.js';

export const INBOX_MAX = 100;
const ID_RE = /^[a-z0-9-]{8,64}$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAME_SEND_MS = 10 * 60 * 1000;   // same kind + title + body within 10 min = one notification
const q = (v) => encodeURIComponent(String(v));
const quoted = (list) => list.map((t) => `"${String(t).replace(/"/g, '')}"`).join(',');

export const validInstallId = (v) => typeof v === 'string' && ID_RE.test(v);

// This phone's push tokens: the one it sent + the ones registered with its install id.
export async function phoneTokens(db, { token, installId } = {}) {
  const out = new Set();
  if (isExpoToken(token)) out.add(token);
  if (validInstallId(installId)) {
    const rows = await db.select('push_tokens', `select=token&install_id=eq.${q(installId)}&order=last_seen_at.desc&limit=10`);
    for (const r of rows) if (isExpoToken(r.token)) out.add(r.token);
  }
  return [...out];
}

// push_log row → what the app shows. data.ref (what a buyer push was about) stays on the server.
function toItem(r) {
  const data = r.data && typeof r.data === 'object' ? r.data : {};
  return {
    id: String(r.id),
    title: r.title || '',
    body: r.body || '',
    kind: r.kind || data.kind || 'generic',
    url: typeof data.url === 'string' ? data.url : null,
    sent_at: r.created_at,
  };
}

// Newest first, one row per notification (an account's phones each get a row per send).
export function mergeRows(rows, limit = INBOX_MAX) {
  const seen = new Map();   // id → true
  const sorted = [...rows].filter((r) => r && r.id && r.created_at && !seen.has(r.id) && seen.set(r.id, true))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const kept = [];
  const lastAt = new Map();   // kind|title|body → time of the kept row
  for (const r of sorted) {
    const key = `${r.kind || ''}|${r.title || ''}|${r.body || ''}`;
    const t = Date.parse(r.created_at);
    const prev = lastAt.get(key);
    if (prev != null && Math.abs(prev - t) <= SAME_SEND_MS) continue;
    lastAt.set(key, t);
    kept.push(toItem(r));
    if (kept.length >= limit) break;
  }
  return kept;
}

// → { items: [{ id, title, body, kind, url, sent_at }], now }
export async function inboxFor(db, { userId = null, token = null, installId = null, limit = INBOX_MAX, now = new Date() } = {}) {
  const max = Math.max(1, Math.min(INBOX_MAX, Number(limit) || INBOX_MAX));
  const cols = 'select=id,kind,title,body,data,created_at';
  const rows = [];
  const uid = userId && UUID_RE.test(String(userId)) ? String(userId) : null;
  if (uid) {
    rows.push(...await db.select('push_log', `${cols}&user_id=eq.${q(uid)}&status=eq.ok&order=created_at.desc&limit=${max * 2}`));
  }
  const tokens = await phoneTokens(db, { token, installId });
  if (tokens.length) {
    rows.push(...await db.select('push_log', `${cols}&token=in.(${q(quoted(tokens))})&user_id=is.null&status=eq.ok&order=created_at.desc&limit=${max * 2}`));
  }
  return { items: mergeRows(rows, max), now: now.toISOString() };
}
