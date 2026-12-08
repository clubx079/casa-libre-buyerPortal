// Deleted projects (lib/devpack/projectTrash.js) and "possible duplicate" (lib/devpack/projectDuplicates.js), owner 2026-12-08.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDeletedProject, deletePatch, restoreProjectPatch, splitDeleted } from '../lib/devpack/projectTrash.js';
import { duplicateOf, projectSignature, isLiveProject } from '../lib/devpack/projectDuplicates.js';
import { projectListed } from '../lib/devpack/core.js';
import { projectsToUnpause, liveProjectCount } from '../lib/devpack/planChange.js';

const NOW = Date.parse('2026-12-08T12:00:00Z');

test('delete = paused with reason "deleted"; in review goes back to draft; recover clears it', () => {
  const live = { id: 'a', status: 'approved', paused_at: null };
  const d = deletePatch(live, NOW);
  assert.equal(d.paused_reason, 'deleted'); assert.equal(d.paused_at, '2026-12-08T12:00:00.000Z'); assert.equal(d.status, undefined);
  assert.equal(deletePatch({ status: 'pending_review' }, NOW).status, 'draft');
  const gone = { ...live, ...d };
  assert.equal(isDeletedProject(gone), true);
  assert.equal(isDeletedProject({ status: 'approved', paused_at: 'x', paused_reason: 'plan_limit' }), false);
  assert.deepEqual(restoreProjectPatch(gone, NOW), { paused_at: null, paused_reason: null, updated_at: '2026-12-08T12:00:00.000Z' });
  assert.equal(restoreProjectPatch(live, NOW), null);
});

test('a deleted project is never public, never counted live, never un-paused by a plan upgrade', () => {
  const gone = { id: 'a', status: 'approved', paused_at: '2026-12-08', paused_reason: 'deleted' };
  const subs = [{ status: 'active', plan_code: 'destacado', current_period_start: '2026-12-01' }];
  assert.equal(projectListed({ ...gone, paused_at: null, paused_reason: null }, { status: 'approved' }, subs), true);   // the same project, not deleted
  assert.equal(projectListed(gone, { status: 'approved' }, subs), false);
  assert.equal(liveProjectCount([gone]), 0);
  assert.deepEqual(projectsToUnpause([gone], 5), []);
  const [active, deleted] = splitDeleted([gone, { id: 'b', status: 'draft' }, { id: 'c', status: 'approved', paused_at: 'x', paused_reason: 'plan_limit' }]);
  assert.deepEqual(active.map((p) => p.id), ['b', 'c']); assert.deepEqual(deleted.map((p) => p.id), ['a']);
});

const BASE = {
  name: 'Torre Sol', stage: 'presale', delivery_date: '2028-06-01', address: 'Mcal. López 1234', zone: 'Villa Morra', city: 'Asunción',
  latitude: -25.2901234, longitude: -57.5801234, description: 'Lindo proyecto', amenities: ['Piscina', 'Gym'], floors: 12, total_units: 40,
  price_from: 95000, currency: 'USD', video_url: '',
};
const UNITS = [
  { property_type: 'Departamento', bedrooms: 1, bathrooms: 1, studios: 0, covered_area: 42, price: 95000, currency: 'USD', unit_availability: 'available', unit_label: 'A-1' },
  { property_type: 'Departamento', bedrooms: 2, bathrooms: 2, studios: 1, covered_area: 78, price: 150000, currency: 'USD', unit_availability: 'reserved', unit_label: null },
];

test('possible duplicate: every detail the same as a LIVE project (case, accents, spaces and order ignored)', () => {
  const liveTwin = { ...BASE, id: 'live', status: 'approved', paused_at: null, units: [...UNITS].reverse() };
  const draft = { ...BASE, id: 'new', status: 'draft', name: '  torre   SOL ', city: 'Asuncion', amenities: 'Gym, Piscina', latitude: -25.290124 };
  assert.equal(duplicateOf(draft, UNITS, [liveTwin])?.id, 'live');
  // its own row never counts
  assert.equal(duplicateOf(liveTwin, UNITS, [liveTwin]), null);
  // only live projects are compared: drafts, in review, paused and deleted ones are not
  for (const other of [{ status: 'draft' }, { status: 'pending_review' }, { status: 'approved', paused_at: 'x', paused_reason: 'plan_limit' }, { status: 'approved', paused_at: 'x', paused_reason: 'deleted' }]) {
    assert.equal(duplicateOf(draft, UNITS, [{ ...liveTwin, ...other }]), null, JSON.stringify(other));
  }
  assert.equal(isLiveProject(liveTwin), true);
});

test('possible duplicate: any one difference (a detail or a unit) means it is not a duplicate', () => {
  const liveTwin = { ...BASE, id: 'live', status: 'approved', paused_at: null, units: UNITS };
  const draft = { ...BASE, id: 'new', status: 'draft' };
  for (const change of [{ name: 'Torre Luna' }, { floors: 13 }, { description: 'Otro texto' }, { price_from: 96000 }, { delivery_date: '2028-07-01' }, { zone: 'Carmelitas' }, { latitude: -25.3 }]) {
    assert.equal(duplicateOf({ ...draft, ...change }, UNITS, [liveTwin]), null, JSON.stringify(change));
  }
  assert.equal(duplicateOf(draft, [UNITS[0]], [liveTwin]), null);
  assert.equal(duplicateOf(draft, [UNITS[0], { ...UNITS[1], studios: 2 }], [liveTwin]), null);
  assert.equal(duplicateOf(draft, [UNITS[0], { ...UNITS[1], price: 151000 }], [liveTwin]), null);
  // the wizard's unit shape (type/beds/…) and the database's (property_type/bedrooms/…) compare equal
  const asView = UNITS.map((u) => ({ type: u.property_type, beds: u.bedrooms, baths: u.bathrooms, studios: u.studios, m2: u.covered_area, price: u.price, currency: u.currency, availability: u.unit_availability, label: u.unit_label }));
  assert.equal(projectSignature(draft, asView), projectSignature(draft, UNITS));
});

test('a developer without a sales WhatsApp (imported, unclaimed) gets the call-back form (owner 2026-12-08)', async () => {
  const { developerView } = await import('../lib/devpack/view.js');
  assert.equal(developerView({ id: 'd', brand: 'X', sales_whatsapp: [] }).hasWhatsapp, false);
  assert.equal(developerView({ id: 'd', brand: 'X', sales_whatsapp: null }).hasWhatsapp, false);
  assert.equal(developerView({ id: 'd', brand: 'X', sales_whatsapp: ['+595981000000'] }).hasWhatsapp, true);
  assert.equal(developerView({ id: 'd', brand: 'X' }).hasWhatsapp, true);   // column not read
});
