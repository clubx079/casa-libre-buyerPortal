// Project page v2: lead form parsing, lead email recipients, developer links, new project facts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLead, leadEmails, leadLines, LEADS_INBOX } from '../lib/devpack/lead.js';
import { projectView, developerView, webUrl, socialUrl } from '../lib/devpack/view.js';
import { parseProject } from '../lib/devpack/projectInput.js';

test('parseLead: name + phone required', () => {
  assert.deepEqual(parseLead({}).fields, ['name', 'phone']);
  assert.deepEqual(parseLead({ name: 'A', phone: '0981123456' }).fields, ['name']);
  assert.deepEqual(parseLead({ name: 'Ana', phone: '12345' }).fields, ['phone']);
  const r = parseLead({ name: '  Ana   Gómez ', phone: '0981 123 456', kind: 'callback', message: 'Hola' }, { prefix: '595' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.lead, { name: 'Ana Gómez', phone: '+595981123456', email: null, kind: 'callback', message: 'Hola', unitId: null, source: 'web' });
});

test('parseLead: phone normalisation, kind and unit fallbacks', () => {
  assert.equal(parseLead({ name: 'Ana', phone: '+54 9 11 5555 6666' }, { prefix: '595' }).lead.phone, '+5491155556666');
  assert.equal(parseLead({ name: 'Ana', phone: '595981123456' }, { prefix: '595' }).lead.phone, '+595981123456');
  assert.equal(parseLead({ name: 'Ana', phone: '981123456' }, { prefix: '595' }).lead.phone, '981123456');
  const r = parseLead({ name: 'Ana', phone: '0981123456', kind: 'spam', unitId: 'x', source: 'app<script>' });
  assert.equal(r.lead.kind, 'whatsapp');
  assert.equal(r.lead.unitId, null);
  assert.equal(r.lead.source, 'appscript');
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  assert.equal(parseLead({ name: 'Ana', phone: '0981123456', unitId: id }).lead.unitId, id);
});

test('leadEmails: team list + info inbox, no repeats', () => {
  assert.deepEqual(leadEmails(''), [LEADS_INBOX]);
  assert.deepEqual(leadEmails('a@x.com, b@y.com;INFO@casa-libre.com bad'), ['a@x.com', 'b@y.com', 'INFO@casa-libre.com']);
  assert.deepEqual(leadEmails('hola@casa-libre.com.py'), ['hola@casa-libre.com.py', LEADS_INBOX]);
});

test('leadLines: says what happened and who', () => {
  const lines = leadLines({ lead: { kind: 'whatsapp', name: 'Ana', phone: '+595981', message: null }, project: { name: 'Torre', zone: 'Villa Morra', city: 'Asunción' }, unit: { label: '4B', type: 'Departamento', m2: 60 }, developer: { brand: 'Dev' }, url: 'https://x/p' });
  assert.match(lines[0], /WhatsApp/);
  assert.ok(lines.includes('Nombre: Ana'));
  assert.ok(lines.includes('Unidad: 4B · Departamento · 60 m²'));
  assert.ok(lines.includes('Desarrollador: Dev'));
});

test('developer links: only http(s), handles become profile URLs', () => {
  assert.equal(webUrl('miempresa.com.py'), 'https://miempresa.com.py/');
  assert.equal(webUrl('javascript:alert(1)'), null);
  assert.equal(webUrl('nada'), null);
  assert.equal(socialUrl('@marca', 'instagram.com'), 'https://instagram.com/marca');
  assert.equal(socialUrl('https://www.instagram.com/marca', 'instagram.com'), 'https://www.instagram.com/marca');
  assert.equal(socialUrl('https://evil.com/instagram.com', 'instagram.com'), null);
  const d = developerView({ id: '1', brand: 'Dev', website: 'dev.com', instagram: 'dev_py', facebook: null });
  assert.equal(d.website, 'https://dev.com/');
  assert.equal(d.instagram, 'https://instagram.com/dev_py');
  assert.equal(d.facebook, null);
});

test('projectView: floors, total units, bedroom range, verified date', () => {
  const units = [{ id: 'u1', bedrooms: 1, price: 100 }, { id: 'u2', bedrooms: 3, price: 200 }];
  const p = projectView({ id: 'p', name: 'T', stage: 'preventa', floors: 18, reviewed_at: '2026-12-01T10:00:00Z' }, { units });
  assert.equal(p.floors, 18);
  assert.equal(p.totalUnits, 2);           // no total_units → the units loaded
  assert.equal(p.bedsMin, 1);
  assert.equal(p.bedsMax, 3);
  assert.equal(p.verifiedAt, '2026-12-01T10:00:00Z');
  assert.equal(projectView({ id: 'p', total_units: 96 }, { units }).totalUnits, 96);
  assert.equal(projectView({ id: 'p' }, { units: [] }).totalUnits, null);
});

test('parseProject: floors / total units are optional whole numbers', () => {
  assert.deepEqual(parseProject({ floors: '18', totalUnits: '96' }, null, { partial: true }), { row: { floors: 18, total_units: 96 }, errors: [] });
  assert.deepEqual(parseProject({ floors: '', totalUnits: '' }, null, { partial: true }).row, { floors: null, total_units: null });
  assert.deepEqual(parseProject({ floors: '2.5', totalUnits: '0' }, null, { partial: true }).errors, ['floors', 'totalUnits']);
});

test('project-page lead form: saved for the admin only, no email to anyone (owner 2026-12-08)', async () => {
  const { readFileSync } = await import('node:fs');
  const route = readFileSync(new URL('../app/api/proyectos/[id]/lead/route.js', import.meta.url), 'utf8');
  assert.match(route, /insert\('dev_leads'/);
  assert.doesNotMatch(route, /emailTo\(|leadEmails\(|sendRenderedEmail/);
});

test('lead form: optional email (owner 2026-12-08)', async () => {
  const { parseLead } = await import('../lib/devpack/lead.js');
  const base = { name: 'Ana Pérez', phone: '0981 123 456', kind: 'whatsapp', source: 'app' };
  assert.equal(parseLead(base, { prefix: '595' }).lead.email, null);
  assert.equal(parseLead({ ...base, email: ' Ana@Example.com ' }, { prefix: '595' }).lead.email, 'ana@example.com');
  assert.deepEqual(parseLead({ ...base, email: 'not-an-email' }, { prefix: '595' }), { ok: false, fields: ['email'] });
});
