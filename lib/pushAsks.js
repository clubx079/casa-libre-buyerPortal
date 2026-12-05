// The app's notifications card / Account switch log (owner 2026-12-06): which moments get phones
// to allow notifications. POST /api/mobile/push/ask → push_ask_events (migration 036).
// Admin → Notifications → Allow reads it.
// os_off / os_on: notifications turned off / on again in the phone's own settings (owner 2026-12-06)
// off_asked / kept_on / app_off: the Account switch turned OFF → the "Turn off notifications?"
// pop-up → "Keep them on" / "Turn off" (owner 2026-12-06: record every step of every user)
// quiet_on: iPhone quiet notifications switched on with no pop-up (Apple provisional, app 2026-12-06)
export const ASK_OUTCOMES = ['shown', 'later', 'allowed', 'denied', 'os_off', 'os_on', 'off_asked', 'kept_on', 'app_off', 'quiet_on'];
export const ASK_MOMENTS = ['login', 'save', 'search', 'browse', 'scroll', 'contact', 'share', 'type', 'zoom', 'pan', 'switch', 'settings'];
const PLANS = ['first', 'quiet', 'ask', 'settings', 'register', 'done'];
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
      plan: PLANS.includes(body?.plan) ? body.plan : null,
      platform: body?.platform === 'ios' ? 'ios' : body?.platform === 'android' ? 'android' : null,
      app_version: body?.appVersion ? String(body.appVersion).slice(0, 20) : null,
      install_id: body?.installId ? String(body.installId).slice(0, 80) : null,
      user_id: userId && UUID.test(String(userId)) ? userId : null,
      times: Number.isInteger(times) && times > 0 && times < 10000 ? times : null,
    },
  };
}

export async function recordAsk(db, userId, body) {
  const r = askRow(body, userId);
  if (r.error) return r;
  await db.insert('push_ask_events', [r.row], { returning: 'minimal' });
  return { ok: true };
}
