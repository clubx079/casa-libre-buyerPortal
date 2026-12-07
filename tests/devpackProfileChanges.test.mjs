// Approved developer edits its company details -> they wait for the team's approval (owner 2026-12-07);
// a new project needs a plan in good standing (no paid plan or payment due -> the plan page).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REVIEWED_FIELDS, proposedChanges, detailsWithChanges, changeRows } from '../lib/devpack/profileChanges.js';
import { projectGate } from '../lib/devpack/projectWizard.js';

const DEV = { id: 'd1', status: 'approved', brand: 'Torre SA', legal_name: 'Torre Desarrollos S.A.', tax_id: '800-1', about: 'Edificios', website: 'https://torre.com.py', instagram: null, facebook: null, founded_year: 2010 };

test('reviewed fields: the company details, not the logo or the WhatsApp numbers', () => {
  assert.deepEqual(REVIEWED_FIELDS, ['brand', 'legal_name', 'tax_id', 'founded_year', 'website', 'instagram', 'facebook', 'about']);
});

test('proposedChanges: only what differs, cleaned like the sign-up', () => {
  assert.deepEqual(proposedChanges(DEV, { brand: ' Torre SA ', legal: 'Torre Desarrollos S.A.', ruc: '800-1' }), {});
  assert.deepEqual(proposedChanges(DEV, { brand: 'Torre Nueva', ruc: '800-2', founded: '2011', instagram: '@torre' }),
    { brand: 'Torre Nueva', tax_id: '800-2', founded_year: 2011, instagram: '@torre' });
  // emptied optional field = a change to null; required ones can't be emptied
  assert.deepEqual(proposedChanges(DEV, { website: '', brand: '', legal: '  ' }), { website: null });
  assert.deepEqual(proposedChanges(DEV, { founded: '1800' }), { founded_year: null });
  assert.equal(proposedChanges(DEV, { about: 'x'.repeat(900) }).about.length, 600);
});

test('detailsWithChanges / changeRows: what the developer and the team see', () => {
  const d = { ...DEV, pending_changes: { brand: 'Torre Nueva', website: null } };
  assert.equal(detailsWithChanges(d).brand, 'Torre Nueva');
  assert.equal(detailsWithChanges(d).website, null);
  assert.equal(detailsWithChanges(DEV).brand, 'Torre SA');
  assert.deepEqual(changeRows(d), [
    { field: 'brand', from: 'Torre SA', to: 'Torre Nueva' },
    { field: 'website', from: 'https://torre.com.py', to: null },
  ]);
  assert.deepEqual(changeRows(DEV), []);
});

test('projectGate: no plan / not paid / payment due -> no new project', () => {
  assert.equal(projectGate(null), 'none');
  assert.equal(projectGate({ plan_code: 'proyecto', status: 'incomplete' }), 'unpaid');
  assert.equal(projectGate({ plan_code: 'proyecto', status: 'past_due' }), 'past_due');
  assert.equal(projectGate({ plan_code: 'proyecto', status: 'active' }), 'ok');
  assert.equal(projectGate({ plan_code: 'proyecto', status: 'canceling' }), 'ok');
  assert.equal(projectGate({ plan_code: 'proyecto', status: 'canceled' }), 'none');
});
