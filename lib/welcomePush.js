// "Welcome to Casa-Libre" notification (owner 2026-12-06): sent EVERY time a phone's notifications
// are turned ON — first time, and again after they were turned off and on again.
//
// "Turned on" = a step the app logs (lib/pushAsks.js, push_ask_events):
//   allowed   the card / the Account switch (Apple's or Android's pop-up, or back on in the app),
//             a quiet iPhone allowing full alerts included
//   os_on     turned back on in the phone's own settings
// NOT quiet_on: iPhone quiet notifications (no banner, no sound) count as OFF — owner 2026-12-06
// (the app's switch shows them OFF). Sign-in / sign-out / the daily launch check log no such
// step, so they never send one.
//
// The app logs the step and links the phone (POST /push/register) in either order, so this runs
// after BOTH (the ask route and the register route): it sends once the phone has a linked token,
// once per step (dedupe key welcome:<step id>), for a step at most 10 minutes old.
// On / off and the Spanish text: admin → Notifications → Settings (push_settings kind 'welcome').
import { sendTokenPushes } from './push.js';
import { loadPushSettings, fill, PUSH_DEFAULTS } from './pushCatalog.js';

export const WELCOME_WINDOW_MS = 10 * 60 * 1000;
const TURN_ON = ['allowed', 'os_on'];
const q = (v) => encodeURIComponent(String(v));

export const isTurnOn = (e) => !!e && TURN_ON.includes(e.outcome);

// Built-in texts per phone language. Spanish = pushCatalog (neutral: no vos / tú, right in every country).
export function welcomeText(lang) {
  if (lang === 'en') return ['Welcome to Casa-Libre!', 'Notifications are on. We’ll let you know about new homes, price drops and news on the homes you save, and when someone is interested in your listing.'];
  if (lang === 'pt') return ['Boas-vindas à Casa-Libre!', 'As notificações estão ativadas. Vamos avisar sobre imóveis novos, baixas de preço e novidades dos imóveis que você salvar, e quando alguém se interessar pelo seu anúncio.'];
  return [PUSH_DEFAULTS.welcome.title, PUSH_DEFAULTS.welcome.body];
}

// One run per phone at a time (the ask and register calls often arrive together).
const running = new Map();
export function maybeWelcome(db, installId, opts = {}) {
  const id = installId ? String(installId).slice(0, 80) : '';
  if (!id) return Promise.resolve({ skipped: 'no_install' });
  const prev = running.get(id) || Promise.resolve();
  const next = prev.catch(() => {}).then(() => welcomeOnce(db, id, opts));
  running.set(id, next);
  next.finally(() => { if (running.get(id) === next) running.delete(id); }).catch(() => {});
  return next;
}

// lang: the language the person has selected right now (sent by the app with the step) — wins
// over the one saved with the phone's last registration (owner 2026-12-06: it came in Spanish).
export const RECENT_MS = 10 * 1000;   // one welcome per phone per 10 s: one 'Allow' can be logged twice
async function welcomeOnce(db, installId, { now = Date.now(), send = (msgs) => sendTokenPushes(db, msgs), settings = null, lang: langNow = null } = {}) {
  const events = await db.select('push_ask_events', `select=id,outcome,plan,created_at&install_id=eq.${q(installId)}&outcome=in.(${TURN_ON.join(',')})&order=created_at.desc&limit=5`);
  const ev = (events || []).find(isTurnOn);
  if (!ev) return { skipped: 'no_turn_on' };
  if (now - Date.parse(ev.created_at) > WELCOME_WINDOW_MS) return { skipped: 'old' };
  const dedupeKey = `welcome:${ev.id}`;
  const seen = await db.select('push_log', `select=id&dedupe_key=eq.${q(dedupeKey)}&limit=1`);
  if (seen.length) return { skipped: 'sent' };
  const tokens = await db.select('push_tokens', `select=token,user_id,interests&install_id=eq.${q(installId)}&enabled=is.true&order=last_seen_at.desc&limit=1`);
  const t = tokens[0];
  if (!t) return { skipped: 'no_token' };   // not linked yet — the register call runs this again
  const st = (settings || await loadPushSettings(db)).welcome;
  if (!st?.enabled) return { skipped: 'off' };
  const recent = await db.select('push_log', `select=id&kind=eq.welcome&token=eq.${q(t.token)}&created_at=gte.${q(new Date(now - RECENT_MS).toISOString())}&limit=1`);
  if (recent.length) return { skipped: 'just_sent' };
  const lang = ['es', 'en', 'pt'].includes(langNow) ? langNow : (t.interests?.lang || 'es');
  const [title0, body0] = welcomeText(lang);
  const title = lang === 'es' && st.title ? fill(st.title) : title0;
  const body = lang === 'es' && st.body ? fill(st.body) : body0;
  const r = await send([{ token: t.token, user_id: t.user_id || null, title, body, channel: 'news', kind: 'welcome', data: {}, dedupeKey }]);
  return { sent: r?.sent || 0, failed: r?.failed || 0 };
}
