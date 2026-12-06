// Developer sales WhatsApp numbers: the pure rules (tests/devpackSignup.test.mjs).
// Owner 2026-12-07:
//   - Sign-up (and the "needs changes" re-send) takes exactly ONE number.
//   - Once the plan is paid (entitlement live), the developer can have up to plan.maxWhatsapp
//     numbers (Proyecto 1, Destacado 3).
//   - EVERY new number must be proven: the account's own verified WhatsApp, or a WhatsApp code
//     sent to it (/api/account/listing-phone -> a proof, lib/listingPhone.js). A number already
//     saved on the developer row was proven when it was added and is kept as it is.
//   - After a downgrade the extra numbers are kept but left out of the rotation: buyers are sent
//     round robin to the first `max` numbers only (lib/devpack/core.js pickWaNumber).
//   - At least one number must stay.
// Client-safe: no crypto here (the proof check is passed in as `proven`).
import { toE164 } from '../whatsappPhone.js';

export const SIGNUP_NUMBERS = 1;

const e164Of = (raw, prefix) => toE164(raw, prefix);
const uniq = (arr) => [...new Set(arr)];

// How many numbers the developer may have right now: 1 until the plan is live, then the plan's
// maxWhatsapp (never below 1).
export function numbersMax({ status, plan, live }) {
  if (status !== 'approved' || !live || !plan) return SIGNUP_NUMBERS;
  return Math.max(1, Math.floor(Number(plan.maxWhatsapp)) || 1);
}

// The saved numbers with their rotation state, for the overview.
export function numbersView(list, max) {
  const numbers = (Array.isArray(list) ? list : []).filter(Boolean);
  const m = Math.max(1, Number(max) || 1);
  return {
    max: m,
    numbers: numbers.map((phone, i) => ({ phone, inRotation: i < m })),
    canAdd: numbers.length < m,
    over: Math.max(0, numbers.length - m),
  };
}

// Check a requested list of numbers.
//   next     the numbers asked for (as typed)
//   current  the numbers already saved on the developer row (kept without a new check)
//   max      how many are allowed (numbersMax)
//   strict   true for sign-up / re-send: the list may never be longer than max
//   proven   (e164) => bool: the account's verified WhatsApp, or a valid code proof
//   prefix   the country's phone prefix (COUNTRY.phonePrefix)
// -> { ok: true, numbers: [e164...], added: [e164...] }
//  | { ok: false, error: 'missing_fields' | 'invalid_phone' | 'whatsapp_limit' | 'whatsapp_unverified', ... }
export function decideNumbers({ next, current = [], max = SIGNUP_NUMBERS, strict = false, proven = () => false, prefix = '' }) {
  const raw = (Array.isArray(next) ? next : [next]).map((x) => String(x ?? '').trim()).filter(Boolean);
  if (!raw.length) return { ok: false, error: 'missing_fields', need: ['phones'] };
  const bad = raw.filter((x) => !e164Of(x, prefix));
  if (bad.length) return { ok: false, error: 'invalid_phone', phones: bad };
  const numbers = uniq(raw.map((x) => e164Of(x, prefix)));
  const saved = new Set((current || []).map((x) => e164Of(x, prefix)).filter(Boolean));
  const added = numbers.filter((n) => !saved.has(n));
  const limit = Math.max(1, Number(max) || 1);
  // Over the limit is only fine when nothing is added (numbers kept after a downgrade).
  if (numbers.length > limit && (strict || added.length)) return { ok: false, error: 'whatsapp_limit', limit };
  const unproven = added.filter((n) => !proven(n));
  if (unproven.length) return { ok: false, error: 'whatsapp_unverified', phones: unproven };
  return { ok: true, numbers, added };
}

// Add one number to the saved list (the overview's "Add number"), or swap one (`replace` = the
// number it takes the place of, same position: "Change number", allowed with or without a paid plan).
export function addNumber({ current = [], phone, max, proven, prefix, replace = null }) {
  const e = e164Of(phone, prefix);
  if (!e) return { ok: false, error: 'invalid_phone' };
  let list = (current || []).map((x) => e164Of(x, prefix) || x);
  if (replace) {
    const r = e164Of(replace, prefix) || replace;
    const i = list.indexOf(r);
    if (i < 0) return { ok: false, error: 'not_found' };
    if (list.includes(e)) return { ok: false, error: 'duplicate_phone' };
    if (!proven(e)) return { ok: false, error: 'whatsapp_unverified', phones: [e] };
    list = list.slice(); list[i] = e;
    return { ok: true, numbers: list, added: [e], replaced: r };
  }
  if (list.includes(e)) return { ok: false, error: 'duplicate_phone' };
  if (list.length >= Math.max(1, Number(max) || 1)) return { ok: false, error: 'whatsapp_limit', limit: Math.max(1, Number(max) || 1) };
  if (!proven(e)) return { ok: false, error: 'whatsapp_unverified', phones: [e] };
  return { ok: true, numbers: [...list, e], added: [e] };
}

// Remove one number; the last one can't go.
export function removeNumber({ current = [], phone, prefix }) {
  const e = e164Of(phone, prefix);
  const list = (current || []).filter(Boolean);
  const i = list.findIndex((x) => (e164Of(x, prefix) || x) === e || x === phone);
  if (i < 0) return { ok: false, error: 'not_found' };
  if (list.length <= 1) return { ok: false, error: 'last_number' };
  return { ok: true, numbers: list.filter((_, j) => j !== i) };
}
