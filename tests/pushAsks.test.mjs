// Notifications card log (owner 2026-12-06): lib/pushAsks.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askRow, recordAsk } from '../lib/pushAsks.js';

test('askRow keeps known values only', () => {
  const r = askRow({ outcome: 'allowed', moment: 'zoom', plan: 'ask', platform: 'ios', appVersion: '1.4.0', installId: 'inst-1', times: 2 }, '0b3c1c7e-1111-4222-8333-944455556666');
  assert.deepEqual(r.row, { outcome: 'allowed', moment: 'zoom', plan: 'ask', platform: 'ios', app_version: '1.4.0', install_id: 'inst-1', user_id: '0b3c1c7e-1111-4222-8333-944455556666', times: 2 });
  assert.equal(askRow({ outcome: 'hacked' }).error, 'invalid_outcome');
  const g = askRow({ outcome: 'shown', moment: 'nope', plan: 'x', platform: 'web', times: -1 }, 'not-a-uuid').row;
  assert.equal(g.moment, null); assert.equal(g.plan, null); assert.equal(g.platform, null); assert.equal(g.times, null); assert.equal(g.user_id, null);
  assert.equal(askRow({ outcome: 'allowed', moment: 'switch' }).row.moment, 'switch');
});

test('recordAsk inserts one row', async () => {
  const rows = [];
  const db = { insert: async (t, r) => { assert.equal(t, 'push_ask_events'); rows.push(...r); } };
  assert.deepEqual(await recordAsk(db, null, { outcome: 'later', moment: 'pan' }), { ok: true });
  assert.equal(rows.length, 1);
  assert.equal((await recordAsk(db, null, {})).error, 'invalid_outcome');
  assert.equal(rows.length, 1);
});

test('phone-settings off / on are kept', () => {
  assert.deepEqual([askRow({ outcome: 'os_off', moment: 'settings' }).row.outcome, askRow({ outcome: 'os_off', moment: 'settings' }).row.moment], ['os_off', 'settings']);
  // the turn-off pop-up (owner 2026-12-06)
  for (const o of ['off_asked', 'kept_on', 'app_off']) assert.equal(askRow({ outcome: o, moment: 'switch' }).row.outcome, o);
  // iPhone quiet notifications (no moment, plan quiet)
  assert.deepEqual([askRow({ outcome: 'quiet_on', plan: 'quiet' }).row.outcome, askRow({ outcome: 'quiet_on', plan: 'quiet' }).row.plan], ['quiet_on', 'quiet']);
  assert.equal(askRow({ outcome: 'os_on' }).row.outcome, 'os_on');
});
