// Developer project wizard (owner 2026-12-07): step completeness / resume step, the picker's
// location input, the plan gate, and the AI photo check states (lib/devpack/photoCheck.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, formFromProject, bodyFor, createBody, stepErrors, stepDone, resumeStep, stepReachable, canGo, submitBlockers, planGate, isResubmission } from '../lib/devpack/projectWizard.js';
import { parseProject } from '../lib/devpack/projectInput.js';
import { projectView, priceRangeShort } from '../lib/devpack/view.js';
import {
  PHOTO_STATE, projectMedia, photoState, publicMediaOf, publicCover, withPending, withoutPhoto, entryFromVerdict,
  pendingUrls, photoSummary, unnotifiedRejections, markNotified, mergeScan, reasonText,
} from '../lib/devpack/photoCheck.js';

const country = { code: 'py', currencyCode: 'PYG', cities: [{ name: 'Asunción', slug: 'asuncion' }, { name: 'San Lorenzo', slug: 'san-lorenzo' }], bounds: { latMin: -27.7, latMax: -19.2, lngMin: -62.7, lngMax: -54.2 } };
const A = 'https://x/api/media/a.jpg'; const B = 'https://x/api/media/b.jpg'; const R = 'https://x/api/media/r.jpg';
const ok = { state: 'ok', kind: 'photo' }; const checking = { state: 'checking', kind: 'photo' };
const DRAFT = { id: 'p1', status: 'draft', name: 'Torre', stage: 'preventa', delivery_date: '2028-06-01', city: 'Asunción', zone: 'Villa Morra', latitude: -25.29, longitude: -57.58 };

// ── steps ──────────────────────────────────────────────────────────────────────────────────
test('wizard: six steps in the owner order', () => {
  assert.deepEqual(STEPS, ['basics', 'location', 'media', 'details', 'units', 'review']);
});

test('resumeStep: a draft opens at its first unfinished step', () => {
  assert.equal(resumeStep(null), 0);
  assert.equal(resumeStep(DRAFT, []), 2);   // created after location → photos next
  const withPhoto = { ...DRAFT, photos: [{ url: A }], photo_check: { [A]: ok } };
  assert.equal(resumeStep(withPhoto, []), 3);   // description
  assert.equal(resumeStep({ ...withPhoto, description: 'x' }, []), 3);   // description done but no price yet (owner 2026-12-08)
  assert.equal(resumeStep({ ...withPhoto, description: 'x', price_from: 650000000 }, []), 4);   // units
  assert.equal(resumeStep({ ...withPhoto, description: 'x', price_from: 650000000 }, [{ id: 'u' }]), 5);   // review
  // sent / live → review (every step reachable)
  assert.equal(resumeStep({ ...DRAFT, status: 'approved' }, []), 5);
  assert.equal(resumeStep({ ...DRAFT, status: 'pending_review' }, []), 5);
});

test('stepDone: a rejected photo still counts as uploaded (the review step blocks it)', () => {
  assert.equal(stepDone('media', { ...DRAFT, photos: [{ url: A }], photo_check: { [A]: { state: 'rejected' } } }), true);
  assert.equal(stepDone('media', DRAFT), false);
  assert.equal(stepDone('location', { ...DRAFT, latitude: null }), false);
  assert.equal(stepDone('basics', null), false);
});

test('stepReachable: before the project exists only basics + location', () => {
  assert.deepEqual(STEPS.map((_, i) => stepReachable(i, null)), [true, true, false, false, false, false]);
  assert.ok(STEPS.every((_, i) => stepReachable(i, DRAFT)));
});

test('canGo: "Create and continue" on location moves on (the project is created on the way)', () => {
  const loc = STEPS.indexOf('location');
  assert.ok(canGo(loc, loc + 1, null), 'location → photos with no project yet must run the create');
  assert.ok(canGo(0, 1, null));
  assert.ok(canGo(1, 0, null));
  assert.ok(!canGo(0, 2, null), 'basics cannot jump past location');
  assert.ok(!canGo(loc, loc + 2, null));
  assert.ok(!canGo(loc, loc, null));
  assert.ok(canGo(loc, 4, DRAFT));
  assert.ok(canGo(5, 0, DRAFT));
});

test('stepErrors: basics, location from the picker, details', () => {
  const f = formFromProject(null, { year: 2026 });
  assert.equal(f.year, '2028'); assert.equal(f.month, '06'); assert.equal(f.stage, 'presale');
  assert.deepEqual(stepErrors('basics', f), ['name']);
  assert.deepEqual(stepErrors('basics', { ...f, name: 'Torre' }), []);
  // nothing picked yet
  assert.deepEqual(stepErrors('location', f, { bounds: country.bounds }), ['address', 'location']);
  // Google gave the city + pin but no barrio → the developer types it
  const picked = { ...f, city: 'Asunción', zone: '', lat: -25.29, lng: -57.58 };
  assert.deepEqual(stepErrors('location', picked, { bounds: country.bounds }), ['zone']);
  assert.deepEqual(stepErrors('location', { ...picked, zone: 'Villa Morra' }, { bounds: country.bounds }), []);
  // a pin outside the country
  assert.deepEqual(stepErrors('location', { ...picked, zone: 'X', lat: 40, lng: -3 }, { bounds: country.bounds }), ['location']);
  assert.deepEqual(stepErrors('details', { description: '', floors: '2.5', totalUnits: '' }), ['description', 'priceFrom', 'floors']);
  // project price (owner 2026-12-08): only a starting price, required; no "to" field any more
  assert.deepEqual(stepErrors('details', { description: 'x', priceFrom: '650.000.000' }), []);
  assert.deepEqual(stepErrors('details', { description: 'x', priceFrom: '650.000.000', priceTo: '500.000.000' }), []);
  assert.deepEqual(stepErrors('media', { video: 'http://evil' }), ['video']);
  assert.deepEqual(stepErrors('media', { video: 'https://youtu.be/abc' }), []);
});

test('formFromProject / bodyFor round trip', () => {
  const f = formFromProject({ ...DRAFT, address: 'Mcal. López 1234', amenities: ['Piscina', 'Gym'], floors: 18 });
  assert.equal(f.pinSource, 'google'); assert.equal(f.amenities, 'Piscina, Gym');
  assert.deepEqual(bodyFor('basics', f), { name: 'Torre', stage: 'presale', delivery: '2028-06' });
  assert.deepEqual(bodyFor('location', f), { address: 'Mcal. López 1234', city: 'Asunción', zone: 'Villa Morra', lat: -25.29, lng: -57.58 });
  assert.deepEqual(bodyFor('units', f), {});
  const priced = formFromProject({ ...DRAFT, description: 'x', price_from: 95000, price_to: 180000, currency: 'USD' });
  assert.equal(priced.priceFrom, '95000'); assert.equal(priced.currency, 'USD'); assert.equal(priced.priceTo, undefined);
  // the old typed "to" is cleared, so a stale one can never block saving a new starting price
  const body = bodyFor('details', { ...priced, priceFrom: '250.000' });
  assert.equal(body.priceFrom, '250000'); assert.equal(body.priceTo, ''); assert.equal(body.currency, 'USD');
  const parsed = parseProject(body, country, { partial: true });
  assert.deepEqual(parsed.errors, []); assert.equal(parsed.row.price_from, 250000); assert.equal(parsed.row.price_to, null); assert.equal(parsed.row.currency, 'USD');
  assert.equal(createBody(f, 'PYG').currency, 'PYG');
});

test('submitBlockers: photos must all have passed; units, description, location', () => {
  assert.deepEqual(submitBlockers(DRAFT, []).sort(), ['description', 'photos', 'price', 'units'].sort());
  const full = { ...DRAFT, description: 'x', price_from: 95000, photos: [{ url: A }, { url: B }], photo_check: { [A]: ok, [B]: checking } };
  assert.deepEqual(submitBlockers(full, [{ id: 'u' }]), ['photos_checking']);
  assert.deepEqual(submitBlockers({ ...full, photo_check: { [A]: ok, [B]: { state: 'rejected', reason: 'adult' } } }, [{ id: 'u' }]), ['photos_rejected']);
  assert.deepEqual(submitBlockers({ ...full, photo_check: { [A]: ok, [B]: ok } }, [{ id: 'u' }]), []);
  // a photo with no entry in a checked project is still being checked
  assert.deepEqual(submitBlockers({ ...full, photo_check: { [A]: ok } }, [{ id: 'u' }]), ['photos_checking']);
});

test('planGate: a project needs a PAID plan', () => {
  assert.equal(planGate(null), 'none');
  assert.equal(planGate({ plan_code: 'proyecto', status: 'incomplete' }), 'unpaid');
  assert.equal(planGate({ plan_code: 'proyecto', status: 'active' }), 'ok');
  assert.equal(planGate({ plan_code: 'destacado', status: 'canceling' }), 'ok');
  assert.equal(planGate({ plan_code: 'proyecto', status: 'canceled' }), 'none');
});

test('isResubmission: after the team asked for changes', () => {
  assert.equal(isResubmission(DRAFT), false);
  assert.equal(isResubmission({ ...DRAFT, review_note: 'Add renders' }), true);
  assert.equal(isResubmission({ ...DRAFT, submitted_at: '2026-12-01' }), true);
});

// ── server input from the picker ───────────────────────────────────────────────────────────
test('parseProject draft: created after steps 1 + 2, description not needed yet', () => {
  const body = { name: 'Torre', stage: 'presale', delivery: '2028-06', address: 'Mcal. López 1234, Asunción', city: 'Asuncion', zone: 'Villa Morra', lat: -25.29, lng: -57.58, currency: 'PYG' };
  const r = parseProject(body, country, { draft: true });
  assert.deepEqual(r.errors, []);
  assert.equal(r.row.city, 'Asunción'); assert.equal(r.row.city_slug, 'asuncion');   // accents from Google don't matter
  assert.equal(r.row.latitude, -25.29); assert.equal(r.row.address, 'Mcal. López 1234, Asunción');
  // the full (non-draft) parse still wants the description
  assert.deepEqual(parseProject(body, country).errors, ['description']);
  // a city Google names that isn't in our list is kept as is
  const other = parseProject({ ...body, city: 'Luque' }, country, { draft: true });
  assert.equal(other.row.city, 'Luque'); assert.equal(other.row.city_slug, 'luque');
  // no pin / no barrio
  assert.deepEqual(parseProject({ ...body, zone: '', lat: '', lng: '' }, country, { draft: true }).errors.sort(), ['location', 'zone']);
});

// ── photo check ────────────────────────────────────────────────────────────────────────────
test('photoCheck: legacy project (no check recorded) shows its photos', () => {
  const p = { photos: [{ url: A }], renders: [R] };
  assert.equal(photoState(null, A), PHOTO_STATE.ok);
  assert.deepEqual(publicMediaOf(p.photos, null), [{ url: A }]);
  assert.equal(publicCover(p), A);
});

test('photoCheck: only photos that passed are public; the cover skips the others', () => {
  const p = { photos: [{ url: A }, { url: B }], renders: [R], photo_check: { [A]: { state: 'rejected', reason: 'adult' }, [B]: ok, [R]: checking } };
  assert.deepEqual(publicMediaOf(p.photos, p.photo_check).map((x) => x.url), [B]);
  assert.deepEqual(publicMediaOf(p.renders, p.photo_check), []);
  assert.equal(publicCover(p), B);
  assert.equal(publicCover({ ...p, photo_check: { [A]: checking } }), null);
  // the public view uses the same filter
  const v = projectView({ id: 'p', ...p }, { units: [] });
  assert.deepEqual(v.photos, ['/api/media/b.jpg']); assert.deepEqual(v.renders, []);
});

test('photoCheck: uploads start as checking, older unchecked ones too; removed photos drop out', () => {
  const media = projectMedia({ photos: [{ url: A, key: 'k/a' }, { url: B }], renders: [R] });
  assert.deepEqual(media.map((m) => m.kind), ['photo', 'photo', 'render']);
  assert.equal(media[0].key, 'k/a');
  const c = withPending({ [A]: ok, 'gone.jpg': ok }, media, { now: 'T', lang: 'en' });
  assert.equal(c[A], ok);
  assert.deepEqual(c[B], { state: 'checking', kind: 'photo', at: 'T', lang: 'en' });
  assert.equal(c[R].kind, 'render');
  assert.equal(c['gone.jpg'], undefined);
  assert.deepEqual(pendingUrls(c, media), [B, R]);
  assert.deepEqual(Object.keys(withoutPhoto(c, B)), [A, R]);
  assert.equal(withoutPhoto(null, B), null);
});

test('photoCheck: verdicts → states (AI down stays checking, never passes)', () => {
  assert.deepEqual(entryFromVerdict({ state: 'checking', kind: 'photo' }, { verdict: 'pass' }, 'T'), { state: 'ok', kind: 'photo', at: 'T', attempts: 1 });
  assert.deepEqual(entryFromVerdict({ kind: 'render', attempts: 2 }, { verdict: 'fail', category: 'adult' }, 'T'), { state: 'rejected', kind: 'render', at: 'T', attempts: 3, reason: 'adult' });
  assert.equal(entryFromVerdict({}, { verdict: 'fail', category: 'weird' }).reason, 'unrelated');
  const down = entryFromVerdict({ state: 'checking' }, { verdict: 'error', error: 'groq_http_503' }, 'T');
  assert.equal(down.state, 'checking'); assert.equal(down.error, 'groq_http_503'); assert.equal(down.attempts, 1);
  // a later pass clears the error
  assert.equal(entryFromVerdict(down, { verdict: 'pass' }).error, undefined);
});

test('photoCheck: summary, emails once, merge keeps uploads made meanwhile', () => {
  const p = { photos: [{ url: A }, { url: B }], renders: [R], photo_check: { [A]: ok, [B]: { state: 'rejected', reason: 'hate', kind: 'photo', lang: 'en' }, [R]: checking } };
  assert.deepEqual(photoSummary(p), { total: 3, ok: 1, rejected: 1, checking: 1 });
  const rej = unnotifiedRejections(p.photo_check);
  assert.deepEqual(rej, [{ url: B, kind: 'photo', reason: 'hate', lang: 'en' }]);
  assert.deepEqual(unnotifiedRejections(markNotified(p.photo_check, [B], 'T')), []);
  // scan results apply only to entries still there and still checking
  const latest = { [A]: ok, [R]: checking, 'new.jpg': checking };
  const merged = mergeScan(latest, { [R]: { state: 'ok' }, [B]: { state: 'rejected' }, [A]: { state: 'rejected' } });
  assert.equal(merged[R].state, 'ok'); assert.equal(merged[A], ok); assert.equal(merged[B], undefined); assert.equal(merged['new.jpg'].state, 'checking');
});

test('photoCheck: the reason in the developer\'s language', () => {
  assert.match(reasonText('es', 'adult'), /18\+/);
  assert.match(reasonText('en', 'unrelated'), /related to the project/);
  assert.match(reasonText('pt', 'format'), /JPG/);
  assert.ok(reasonText('en', 'something-new').length > 10);
});

test('priceRangeShort: "From X" without a higher top price, "X – Y" with one', () => {
  assert.equal(priceRangeShort({ priceFrom: 95000, priceTo: null, currency: 'USD' }, 'en'), 'From US$ 95 mil');
  assert.equal(priceRangeShort({ priceFrom: 95000, priceTo: 95000, currency: 'USD' }, 'es'), 'Desde US$ 95 mil');
  assert.equal(priceRangeShort({ priceFrom: 95000, priceTo: 180000, currency: 'USD' }, 'en'), 'US$ 95 mil – US$ 180 mil');
  assert.equal(priceRangeShort({ priceFrom: null }, 'en'), '—');
});
