// The app's notifications card / Account switch log (owner 2026-12-06): which moments get phones
// to allow notifications. POST /api/mobile/push/ask → push_ask_events (migration 036).
// Admin → Notifications → Allow reads it.
// os_off / os_on: notifications turned off / on again in the phone's own settings (owner 2026-12-06)
// off_asked / kept_on / app_off: the Account switch turned OFF → the "Turn off notifications?"
// pop-up → "Keep them on" / "Turn off" (owner 2026-12-06: record every step of every user)
// quiet_on: iPhone quiet notifications switched on with no pop-up (Apple provisional, app 2026-12-06)
// off_reason: right after turning them off in the app, the reason card (owner 2026-12-06) — the
//   reason key goes in plan, and the same moment becomes a Feedback row (source
//   'notifications_off', no stars) with their words. Both get the SAME created_at, so admin
//   finds the words for the phone's step (no extra column needed).
export const ASK_OUTCOMES = ['shown', 'later', 'allowed', 'denied', 'os_off', 'os_on', 'off_asked', 'kept_on', 'app_off', 'quiet_on', 'off_reason'];
export const ASK_MOMENTS = ['login', 'save', 'search', 'browse', 'scroll', 'contact', 'share', 'type', 'zoom', 'pan', 'switch', 'settings'];
const PLANS = ['first', 'quiet', 'ask', 'settings', 'register', 'done'];
// why they turned notifications off → what admin reads (English)
export const OFF_REASONS = {
  too_many: 'Too many notifications',
  not_useful: 'Not useful / not for me',
  found: 'Already found what I was looking for',
  other_way: 'I prefer WhatsApp or email',
  other: 'Other reason',
};
const TEAM_DOMAINS = ['airosofts.com', 'ableman.co'];   // = app/api/feedback: team tests are never saved as feedback
const isTeamEmail = (e) => TEAM_DOMAINS.includes(String(e || '').trim().toLowerCase().split('@')[1] || '');
export function offReasonMessage(key, text) {
  const label = OFF_REASONS[key] || null;
  const words = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 1000);
  return [`Turned off notifications${label ? ` — ${label}` : ''}.`, words].filter(Boolean).join(' ');
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// body from the app → the row, or { error }
export function askRow(body = {}, userId = null) {
  const outcome = String(body?.outcome || '');
  if (!ASK_OUTCOMES.includes(outcome)) return { error: 'invalid_outcome' };
  const moment = ASK_MOMENTS.includes(body?.moment) ? body.moment : null;
  const times = Number(body?.times);
  return {
    row: {
      outcome, moment,
      plan: outcome === 'off_reason' ? (OFF_REASONS[body?.plan] ? body.plan : null) : PLANS.includes(body?.plan) ? body.plan : null,
      platform: body?.platform === 'ios' ? 'ios' : body?.platform === 'android' ? 'android' : null,
      app_version: body?.appVersion ? String(body.appVersion).slice(0, 20) : null,
      install_id: body?.installId ? String(body.installId).slice(0, 80) : null,
      user_id: userId && UUID.test(String(userId)) ? userId : null,
      times: Number.isInteger(times) && times > 0 && times < 10000 ? times : null,
    },
  };
}

// country: the request's country (Cloudflare cf-ipcountry). PK = our team testing (owner
// 2026-12-06) → the step is kept, no Feedback row.
export async function recordAsk(db, userId, body, { session = null, now = new Date(), country = '' } = {}) {
  const r = askRow(body, userId);
  if (r.error) return r;
  if (r.row.outcome !== 'off_reason') {
    await db.insert('push_ask_events', [r.row], { returning: 'minimal' });
    return { ok: true };
  }
  const text = String(body?.text || '').trim();
  if (!r.row.plan && !text) return { error: 'reason_required' };
  const at = now.toISOString();
  await db.insert('push_ask_events', [{ ...r.row, created_at: at }], { returning: 'minimal' });
  if (!isTeamEmail(session?.email) && String(country).toUpperCase() !== 'PK') {
    await db.insert('feedback', [{
      user_id: r.row.user_id, name: session?.name || null, email: session?.email || null, rating: null,
      message: offReasonMessage(r.row.plan, text), source: 'notifications_off', created_at: at,
    }], { returning: 'minimal' });
  }
  return { ok: true };
}
