// Developer logo: the AI check's pure part (tests/devpackSignup.test.mjs).
// Owner 2026-12-07: same check and same upload window as the profile photo
// (lib/profilePhotoKind.js), but a developer logo must be a LOGO: a company mark, wordmark,
// emblem or a sign with the brand. A house, apartment, building render, a person, an object...
// is refused with a reason and nothing is saved. AI down / slow / unclear -> accepted.
//
// The upload is checked as soon as the developer picks and crops it (/api/developer/logo), so the
// form shows the reason at once. An accepted check comes back with a short signed TOKEN tied to the
// image bytes (sha256) and the account; the sign-up / edit then sends the same image with the
// token and is not asked again. Without a valid token the image is checked when the form is sent.
// Stored on developers.logo_check (migration 039): { status: 'logo' | 'unchecked', error?, at }.
import crypto from 'crypto';
import { WRONG_WHAT_LABEL } from '../profilePhotoKind.js';

export const LOGO_WHAT = ['house', 'apartment', 'building', 'room', 'land', 'property', 'face', 'group', 'object', 'animal', 'food', 'vehicle', 'landscape', 'drawing', 'screenshot', 'document', 'other'];

export const LOGO_PROMPT = `This image is the LOGO a real-estate development company (a builder of apartment towers and housing projects) uploads to a property website. It must be the company's logo.
Reply with exactly one line:
LOGO if it is mainly a logo, a brand mark, an emblem or monogram, the company name written as a wordmark, or a sign, banner or business card with the company's name or brand. Any shape, colours or background are fine.
OTHER: <code> for anything else, where <code> is the one that fits best: house, apartment, building, room, land, property, face, group, object, animal, food, vehicle, landscape, drawing, screenshot, document, other
(face = a photo of one person; group = several people; building = a photo or render of a building or tower, even with a small logo in a corner).
When unsure whether it is LOGO or OTHER, reply LOGO.`;

// The model's answer -> { kind: 'logo' } | { kind: 'other', what } | null (unclear -> like an outage).
export function parseLogoKind(text) {
  const s = String(text || '').replace(/<think>[\s\S]*?(<\/think>|$)/gi, '').trim();
  const m = /\b(LOGO|OTHER|FACE)\b\s*[:\-–—]?\s*([a-z_]+)?/i.exec(s);
  if (!m) return null;
  const k = m[1].toUpperCase();
  if (k === 'LOGO') return { kind: 'logo', what: null };
  if (k === 'FACE') return { kind: 'other', what: 'face' };
  const code = String(m[2] || '').toLowerCase();
  return { kind: 'other', what: LOGO_WHAT.includes(code) ? code : 'other' };
}

// The AI result ({ verdict: 'pass', kind, what } | { verdict: 'error', error }) -> the decision:
//   { action: 'accept', check }   check = what is stored on developers.logo_check
//   { action: 'reject', what }
export function logoDecision(v, now = Date.now()) {
  const at = new Date(now).toISOString();
  if (!v || v.verdict !== 'pass' || !['logo', 'other'].includes(v.kind)) {
    return { action: 'accept', check: { status: 'unchecked', error: String(v?.error || 'unclear').slice(0, 120), at } };
  }
  if (v.kind === 'logo') return { action: 'accept', check: { status: 'logo', at } };
  return { action: 'reject', what: LOGO_WHAT.includes(v.what) ? v.what : 'other' };
}

const EXTRA_LABEL = {
  es: { face: 'una persona', other: 'algo que no es un logo' },
  en: { face: 'a person', other: "something that isn't a logo" },
  pt: { face: 'uma pessoa', other: 'algo que não é um logo' },
};
export function logoWhatLabel(what, lang = 'es') {
  const l = EXTRA_LABEL[lang] ? lang : 'es';
  return EXTRA_LABEL[l][what] || (WRONG_WHAT_LABEL[l] || WRONG_WHAT_LABEL.es)[what] || EXTRA_LABEL[l].other;
}

// The reason shown in the form when a logo is turned down.
export function wrongLogoMessage(what, lang = 'es') {
  const w = logoWhatLabel(what, lang);
  if (lang === 'en') return `This image looks like a photo of ${w}. Upload your company's logo (the brand mark or name of your company).`;
  if (lang === 'pt') return `Esta imagem parece ser uma foto de ${w}. Envie o logo da sua empresa (a marca ou o nome da incorporadora).`;
  return `Esta imagen parece ser una foto de ${w}. Subí el logo de tu empresa (la marca o el nombre de la desarrolladora).`;
}

// ── token: "this exact image was checked and accepted for this account" ──────────────────────
export const LOGO_TOKEN_TTL_MS = 2 * 3600 * 1000;
const sign = (secret, p) => crypto.createHmac('sha256', `devpack-logo:${secret}`).update(p).digest('base64url');
export const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

export function makeLogoToken(secret, uid, sha, check, now = Date.now()) {
  const p = Buffer.from(JSON.stringify({ u: String(uid), h: sha, c: check, exp: now + LOGO_TOKEN_TTL_MS })).toString('base64url');
  return `${p}.${sign(secret, p)}`;
}

// -> the stored check when the token is good for this account and these bytes, else null
export function readLogoToken(secret, token, uid, sha, now = Date.now()) {
  if (!token || typeof token !== 'string' || !token.includes('.') || !sha) return null;
  const [p, sig] = token.split('.');
  const good = sign(secret, p);
  if (!sig || sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try {
    const d = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
    if (d.u !== String(uid) || d.h !== sha || !(now <= d.exp) || !d.c || typeof d.c !== 'object') return null;
    return d.c;
  } catch { return null; }
}
