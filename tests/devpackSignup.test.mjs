// Developer sign-up v2 (owner 2026-12-07): one proven WhatsApp at sign-up, more after the plan is
// paid (up to plan.maxWhatsapp), extras kept out of the rotation after a downgrade, and the logo check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decideNumbers, numbersMax, numbersView, addNumber, removeNumber, SIGNUP_NUMBERS } from '../lib/devpack/salesNumbers.js';
import { parseLogoKind, logoDecision, wrongLogoMessage, logoWhatLabel, makeLogoToken, readLogoToken, sha256, LOGO_TOKEN_TTL_MS } from '../lib/devpack/logoCheck.js';
import { DEFAULT_PLANS, pickWaNumber } from '../lib/devpack/core.js';
import { isAccountPhone, makePhoneProof, checkPhoneProof } from '../lib/listingPhone.js';

const PX = '595';
const A = '+595981111111';
const B = '+595982222222';
const C = '+595983333333';
const D = '+595984444444';
const proyecto = DEFAULT_PLANS.find((p) => p.code === 'proyecto');
const destacado = DEFAULT_PLANS.find((p) => p.code === 'destacado');

// ── number verification decision ────────────────────────────────────────────────────────────
test('sign-up: one number, proven by the account’s verified WhatsApp → accepted without a code', () => {
  const user = { phone: A, phone_verified_at: '2026-11-01' };
  const r = decideNumbers({ next: ['0981 111 111'], max: SIGNUP_NUMBERS, strict: true, proven: (e) => isAccountPhone(user, e), prefix: PX });
  assert.deepEqual(r, { ok: true, numbers: [A], added: [A] });
});

test('sign-up: the account’s number NOT verified and no code → refused', () => {
  const user = { phone: A };   // typed, never verified
  const r = decideNumbers({ next: [A], max: 1, strict: true, proven: (e) => isAccountPhone(user, e), prefix: PX });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'whatsapp_unverified');
  assert.deepEqual(r.phones, [A]);
});

test('sign-up: another number with a valid code proof → accepted; a proof for a different number/account → refused', () => {
  const S = 'secret';
  const proof = makePhoneProof(S, 'u1', B);
  const ok = decideNumbers({ next: [B], max: 1, strict: true, proven: (e) => checkPhoneProof(S, proof, 'u1', e), prefix: PX });
  assert.equal(ok.ok, true);
  const otherNumber = decideNumbers({ next: [C], max: 1, strict: true, proven: (e) => checkPhoneProof(S, proof, 'u1', e), prefix: PX });
  assert.equal(otherNumber.error, 'whatsapp_unverified');
  const otherAccount = decideNumbers({ next: [B], max: 1, strict: true, proven: (e) => checkPhoneProof(S, proof, 'u2', e), prefix: PX });
  assert.equal(otherAccount.error, 'whatsapp_unverified');
});

test('sign-up takes exactly one number', () => {
  const r = decideNumbers({ next: [A, B], max: 1, strict: true, proven: () => true, prefix: PX });
  assert.equal(r.error, 'whatsapp_limit');
  assert.equal(r.limit, 1);
  assert.equal(decideNumbers({ next: [], max: 1, strict: true, proven: () => true, prefix: PX }).error, 'missing_fields');
  assert.equal(decideNumbers({ next: ['12'], max: 1, strict: true, proven: () => true, prefix: PX }).error, 'invalid_phone');
  // the same number typed twice counts once
  assert.deepEqual(decideNumbers({ next: [A, '0981111111'], max: 1, strict: true, proven: () => true, prefix: PX }).numbers, [A]);
});

test('"needs changes" re-send: the saved number is kept without a code; a new one needs a proof', () => {
  const kept = decideNumbers({ next: ['0981-111-111'], current: [A], max: 1, strict: true, proven: () => false, prefix: PX });
  assert.deepEqual(kept, { ok: true, numbers: [A], added: [] });
  const changed = decideNumbers({ next: [B], current: [A], max: 1, strict: true, proven: () => false, prefix: PX });
  assert.equal(changed.error, 'whatsapp_unverified');
  // strict: an old row with 2 numbers can't be re-sent with both
  assert.equal(decideNumbers({ next: [A, B], current: [A, B], max: 1, strict: true, proven: () => true, prefix: PX }).error, 'whatsapp_limit');
});

test('approved edit: over the limit is fine only when nothing is added (numbers kept after a downgrade)', () => {
  const keep = decideNumbers({ next: [A, B, C], current: [A, B, C], max: 1, proven: () => false, prefix: PX });
  assert.equal(keep.ok, true);
  const addOver = decideNumbers({ next: [A, B, D], current: [A, B, C], max: 1, proven: () => true, prefix: PX });
  assert.equal(addOver.error, 'whatsapp_limit');
  const addUnproven = decideNumbers({ next: [A, B, D], current: [A, B], max: 3, proven: () => false, prefix: PX });
  assert.equal(addUnproven.error, 'whatsapp_unverified');
  assert.deepEqual(addUnproven.phones, [D]);
});

// ── limit logic ──────────────────────────────────────────────────────────────────────────────
test('numbersMax: 1 until the plan is live, then the plan’s maxWhatsapp', () => {
  assert.equal(numbersMax({ status: 'pending', plan: destacado, live: true }), 1);
  assert.equal(numbersMax({ status: 'approved', plan: destacado, live: false }), 1);   // not paid / ended
  assert.equal(numbersMax({ status: 'approved', plan: null, live: true }), 1);
  assert.equal(numbersMax({ status: 'approved', plan: proyecto, live: true }), 1);
  assert.equal(numbersMax({ status: 'approved', plan: destacado, live: true }), 3);
  assert.equal(numbersMax({ status: 'approved', plan: { maxWhatsapp: 0 }, live: true }), 1);
});

test('numbersView: extras after a downgrade are kept and shown as not in rotation, matching pickWaNumber', () => {
  const v = numbersView([A, B, C], 1);
  assert.deepEqual(v.numbers.map((n) => n.inRotation), [true, false, false]);
  assert.equal(v.canAdd, false);
  assert.equal(v.over, 2);
  // the rotation only ever picks the in-rotation numbers
  const picked = new Set([0, 1, 2, 3, 4].map((r) => pickWaNumber([A, B, C], r, 1).number));
  assert.deepEqual([...picked], [A.slice(1)]);
  const d3 = numbersView([A, B], 3);
  assert.equal(d3.canAdd, true);
  assert.equal(d3.over, 0);
});

test('addNumber: under the limit and proven; duplicates and the limit refused', () => {
  assert.deepEqual(addNumber({ current: [A], phone: '0982 222 222', max: 3, proven: () => true, prefix: PX }).numbers, [A, B]);
  assert.equal(addNumber({ current: [A], phone: B, max: 3, proven: () => false, prefix: PX }).error, 'whatsapp_unverified');
  assert.equal(addNumber({ current: [A, B, C], phone: D, max: 3, proven: () => true, prefix: PX }).error, 'whatsapp_limit');
  assert.equal(addNumber({ current: [A], phone: '0981111111', max: 3, proven: () => true, prefix: PX }).error, 'duplicate_phone');
  assert.equal(addNumber({ current: [A], phone: 'x', max: 3, proven: () => true, prefix: PX }).error, 'invalid_phone');
});

test('removeNumber: at least one number stays', () => {
  assert.deepEqual(removeNumber({ current: [A, B], phone: '0981 111 111', prefix: PX }).numbers, [B]);
  assert.equal(removeNumber({ current: [A], phone: A, prefix: PX }).error, 'last_number');
  assert.equal(removeNumber({ current: [A, B], phone: C, prefix: PX }).error, 'not_found');
});

// ── logo decision ────────────────────────────────────────────────────────────────────────────
test('parseLogoKind reads the model’s one line', () => {
  assert.deepEqual(parseLogoKind('LOGO'), { kind: 'logo', what: null });
  assert.deepEqual(parseLogoKind('OTHER: house'), { kind: 'other', what: 'house' });
  assert.deepEqual(parseLogoKind('other - apartment'), { kind: 'other', what: 'apartment' });
  assert.deepEqual(parseLogoKind('FACE'), { kind: 'other', what: 'face' });
  assert.deepEqual(parseLogoKind('OTHER: spaceship'), { kind: 'other', what: 'other' });
  assert.deepEqual(parseLogoKind('<think>hmm</think>LOGO'), { kind: 'logo', what: null });
  assert.equal(parseLogoKind('no idea'), null);
});

test('logoDecision: logo accepted; house / apartment / person refused; AI down, slow or unclear accepted', () => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  assert.deepEqual(logoDecision({ verdict: 'pass', kind: 'logo' }, now), { action: 'accept', check: { status: 'logo', at: '2026-12-07T12:00:00.000Z' } });
  assert.deepEqual(logoDecision({ verdict: 'pass', kind: 'other', what: 'house' }, now), { action: 'reject', what: 'house' });
  assert.deepEqual(logoDecision({ verdict: 'pass', kind: 'other', what: 'apartment' }, now), { action: 'reject', what: 'apartment' });
  assert.deepEqual(logoDecision({ verdict: 'pass', kind: 'other', what: 'face' }, now), { action: 'reject', what: 'face' });
  assert.deepEqual(logoDecision({ verdict: 'pass', kind: 'other', what: 'weird' }, now), { action: 'reject', what: 'other' });
  for (const v of [{ verdict: 'error', error: 'groq_timeout' }, { verdict: 'error', error: 'quota' }, null, { verdict: 'pass', kind: 'face' }]) {
    const d = logoDecision(v, now);
    assert.equal(d.action, 'accept');
    assert.equal(d.check.status, 'unchecked');
  }
});

test('the refusal reason names what the picture looks like, in the site language', () => {
  assert.match(wrongLogoMessage('house', 'es'), /una casa.*Subí el logo de tu empresa/);
  assert.match(wrongLogoMessage('apartment', 'en'), /an apartment.*Upload your company's logo/);
  assert.match(wrongLogoMessage('face', 'pt'), /uma pessoa/);
  assert.equal(logoWhatLabel('other', 'en'), "something that isn't a logo");
  assert.equal(logoWhatLabel('nonsense', 'es'), 'algo que no es un logo');
});

test('logo token: only for the same account and the same image, and only for a while', () => {
  const S = 'secret';
  const bytes = Buffer.from('fake-image-bytes');
  const sha = sha256(bytes);
  const now = Date.now();
  const check = { status: 'logo', at: new Date(now).toISOString() };
  const tok = makeLogoToken(S, 'u1', sha, check, now);
  assert.deepEqual(readLogoToken(S, tok, 'u1', sha, now), check);
  assert.equal(readLogoToken(S, tok, 'u2', sha, now), null);                            // another account
  assert.equal(readLogoToken(S, tok, 'u1', sha256(Buffer.from('other')), now), null);   // another image
  assert.equal(readLogoToken(S, tok, 'u1', sha, now + LOGO_TOKEN_TTL_MS + 1), null);    // expired
  assert.equal(readLogoToken('other-secret', tok, 'u1', sha, now), null);               // forged
  assert.equal(readLogoToken(S, 'garbage', 'u1', sha, now), null);
  assert.equal(readLogoToken(S, null, 'u1', sha, now), null);
});

test('change number: swaps in place, with or without a paid plan; needs proof; no duplicate', () => {
  const proven = (e) => e === '+595981222222';
  const cur = ['+595981111111'];
  const ok = addNumber({ current: cur, phone: '0981 222 222', max: 1, proven, prefix: '595', replace: '+595981111111' });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.numbers, ['+595981222222']);
  assert.equal(addNumber({ current: cur, phone: '0981 333 333', max: 1, proven, prefix: '595', replace: '+595981111111' }).error, 'whatsapp_unverified');
  assert.equal(addNumber({ current: cur, phone: '0981 222 222', max: 1, proven, prefix: '595', replace: '+595981999999' }).error, 'not_found');
  assert.equal(addNumber({ current: ['+595981111111', '+595981222222'], phone: '0981 222 222', max: 3, proven, prefix: '595', replace: '+595981111111' }).error, 'duplicate_phone');
});
