// Developer Packages — the step-by-step project wizard's rules (components/developer/ProjectWizard.js).
// Pure (no React, no I/O): which steps are complete, where a saved draft resumes, the form <->
// API body mapping, and what still blocks "Send for review" (the server uses the same rule in
// app/api/developer/projects/[id]/submit). Tests: tests/devpackWizard.test.mjs.
import { STAGE_DB_TO_UI } from './core.js';
import { photoSummary } from './photoCheck.js';

// 1 basics · 2 location · 3 photos · 4 details · 5 units · 6 review
export const STEPS = ['basics', 'location', 'media', 'details', 'units', 'review'];
// The project is created on the server once these are done (uploads need a project id).
export const CREATE_AFTER = 'location';

const str = (v) => (v == null ? '' : String(v));
// a typed price ("650.000.000", "95,000") → digits only, '' when empty
export const priceDigits = (v) => str(v).replace(/\D/g, '');
const num = (v) => (v === '' || v == null ? NaN : Number(v));

// The wizard's form fields from a saved project (or blank for a new one).
export function formFromProject(p, { year = new Date().getFullYear() } = {}) {
  const [y, m] = (p?.delivery_date ? String(p.delivery_date).slice(0, 7) : `${year + 2}-06`).split('-');
  return {
    name: str(p?.name), stage: STAGE_DB_TO_UI[p?.stage] || 'presale', month: m, year: y,
    addressText: str(p?.address), city: str(p?.city), zone: str(p?.zone),
    lat: p?.latitude ?? '', lng: p?.longitude ?? '', pinSource: p?.latitude != null ? 'google' : '',
    video: str(p?.video_url), description: str(p?.description), amenities: (p?.amenities || []).join(', '),
    floors: p?.floors ?? '', totalUnits: p?.total_units ?? '',
    // project price range (owner 2026-12-08: the wizard had no price field). Priced units, once
    // added, keep this range in step with them (lib/devpack/account.js refreshProjectPrices).
    priceFrom: p?.price_from != null ? String(Math.round(Number(p.price_from))) : '',
    priceTo: p?.price_to != null ? String(Math.round(Number(p.price_to))) : '',
    currency: str(p?.currency),
  };
}

// The fields of each step as the API (lib/devpack/projectInput.js parseProject) reads them.
export function bodyFor(step, f) {
  if (step === 'basics') return { name: f.name, stage: f.stage, delivery: `${f.year}-${f.month}` };
  if (step === 'location') return { address: f.addressText, city: f.city, zone: f.zone, lat: f.lat, lng: f.lng };
  if (step === 'media') return { video: f.video };
  if (step === 'details') return { description: f.description, amenities: f.amenities, floors: f.floors, totalUnits: f.totalUnits, priceFrom: priceDigits(f.priceFrom), priceTo: priceDigits(f.priceTo), ...(f.currency ? { currency: f.currency } : {}) };
  return {};
}
// Everything known so far (the create call sends steps 1 + 2 together).
export const createBody = (f, currency) => ({ ...bodyFor('basics', f), ...bodyFor('location', f), currency });

const inBounds = (lat, lng, bx) => Number.isFinite(lat) && Number.isFinite(lng) && (!bx || (lat >= bx.latMin && lat <= bx.latMax && lng >= bx.lngMin && lng <= bx.lngMax));

// Problems with one step's fields (client-side, before saving). [] = fine.
//   basics:   name, stage, delivery
//   location: address (nothing picked), zone (Google gave no neighbourhood: type it), location (no pin / outside the country)
export function stepErrors(step, f, { bounds = null } = {}) {
  const e = [];
  if (step === 'basics') {
    if (!str(f.name).trim()) e.push('name');
    if (!['presale', 'construction', 'ready'].includes(f.stage)) e.push('stage');
    if (!/^\d{4}$/.test(str(f.year)) || !/^\d{2}$/.test(str(f.month))) e.push('delivery');
  }
  if (step === 'location') {
    if (!str(f.city).trim()) e.push('address');
    else if (!str(f.zone).trim()) e.push('zone');
    if (!inBounds(num(f.lat), num(f.lng), bounds)) e.push('location');
  }
  if (step === 'media') {
    const v = str(f.video).trim();
    if (v && !/^https:\/\/(www\.)?(youtube\.com|youtu\.be|vimeo\.com)\//i.test(v)) e.push('video');
  }
  if (step === 'details') {
    if (!str(f.description).trim()) e.push('description');
    const from = Number(priceDigits(f.priceFrom)); const to = Number(priceDigits(f.priceTo));
    if (!(from > 0)) e.push('priceFrom');
    if (priceDigits(f.priceTo) && !(to >= from)) e.push('priceTo');
    for (const [k, max] of [['floors', 200], ['totalUnits', 5000]]) {
      if (str(f[k]).trim() === '') continue;
      const v = Number(f[k]);
      if (!Number.isInteger(v) || v < 1 || v > max) e.push(k);
    }
  }
  return e;
}

// Is a step complete for a SAVED project (p = the projects row, units = its unit rows)?
export function stepDone(step, p, units = []) {
  if (!p) return false;
  if (step === 'basics') return !!p.name && !!p.stage && !!p.delivery_date;
  if (step === 'location') return !!p.city && !!p.zone && p.latitude != null && p.longitude != null;
  if (step === 'media') { const s = photoSummary(p); return s.total > 0; }
  if (step === 'details') return !!str(p.description).trim() && Number(p.price_from) > 0;
  if (step === 'units') return (units || []).length > 0;
  if (step === 'review') return p.status !== 'draft';
  return false;
}

// Where to open a saved project: the first step that isn't done (review when all are).
// A project already sent / live opens at review (every step stays reachable for editing).
export function resumeStep(p, units = []) {
  if (!p) return 0;
  if (p.status && p.status !== 'draft') return STEPS.length - 1;
  const i = STEPS.findIndex((s) => s !== 'review' && !stepDone(s, p, units));
  return i === -1 ? STEPS.length - 1 : i;
}

// Which steps can be opened from the progress bar: once the project exists, all of them;
// before that only basics and location (the rest need a project id).
export const stepReachable = (i, p) => !!p || i <= STEPS.indexOf(CREATE_AFTER);

// May the wizard's Back / Next / progress bar move from step `from` to step `to`? Like
// stepReachable, plus "Create and continue": the next step after CREATE_AFTER isn't reachable
// yet (no project), but moving there is what creates the project, so it must be allowed.
export const canGo = (from, to, p) => to !== from && (stepReachable(to, p) || (!p && STEPS[from] === CREATE_AFTER && to === from + 1));

// What stops "Send for review" (same rule on the server). [] = can be sent.
//   photos           no photo or render at all
//   photos_rejected  a photo failed the AI check (remove it)
//   photos_checking  a photo is still being checked
//   location / description / units
export function submitBlockers(p, units = []) {
  const out = [];
  if (!p) return ['photos', 'units', 'description', 'location'];
  const s = photoSummary(p);
  if (!s.total) out.push('photos');
  if (s.rejected) out.push('photos_rejected');
  if (s.checking) out.push('photos_checking');
  if (!(p.city && p.zone && p.latitude != null && p.longitude != null)) out.push('location');
  if (!str(p.description).trim()) out.push('description');
  if (!(Number(p.price_from) > 0)) out.push('price');
  if (!(units || []).length) out.push('units');
  return out;
}

// Roland: payment comes before the first project. A plan only counts once paid (an 'incomplete'
// subscription = chosen, not paid). → 'ok' | 'unpaid' | 'none'
export const PAID_STATUSES = ['active', 'past_due', 'canceling'];
export function planGate(sub) {
  if (!sub || !sub.plan_code) return 'none';
  return PAID_STATUSES.includes(sub.status) ? 'ok' : sub.status === 'incomplete' ? 'unpaid' : 'none';
}

// May the developer start a NEW project? Owner 2026-12-07: not while the plan isn't paid, and not
// while a renewal payment is due (past_due): both are sent to the plan page to pay first.
// → 'ok' | 'unpaid' | 'none' | 'past_due'
export function projectGate(sub) {
  const g = planGate(sub);
  if (g === 'ok' && sub.status === 'past_due') return 'past_due';
  return g;
}

// Sending again after the team asked for changes (or after an earlier send)?
export const isResubmission = (p) => !!(p?.review_note || p?.submitted_at);
