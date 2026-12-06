// First WhatsApp tap counted before the form (Roland 2026-12-02 "we can track those clicks and then we can see
// what the conversion is") — tap endpoint + page wiring.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TAP_KINDS, CLICK_KINDS } from '../lib/devpack/track.js';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

test('tap kinds exist and are allowed by the migrations', () => {
  assert.deepEqual(TAP_KINDS, { whatsapp: 'whatsapp_tap', callback: 'callback_tap' });
  for (const k of Object.values(TAP_KINDS)) assert.ok(CLICK_KINDS.includes(k));
  for (const f of ['../migrations/037_dev_lead_tracking.sql', '../migrations/038_dev_tap_tracking.sql']) {
    assert.match(read(f), /'whatsapp_tap', 'callback_tap'/);
  }
});

test('the page logs the tap with the id the form lead will reuse', () => {
  const pd = read('../components/devpack/ProjectDetail.js');
  assert.match(pd, /\/api\/proyectos\/\$\{p\.id\}\/tap/);
  assert.match(pd, /setAsk\(\{ kind, from, unit, ref \}\)/);
  const lm = read('../components/devpack/LeadModal.js');
  assert.match(lm, /\(!refRef\.current && ask\.ref\)/);
  assert.match(lm, /refRef\.current = null;/);
  const r = read('../app/api/proyectos/[id]/tap/route.js');
  assert.match(r, /kind, target_url: null/);
  assert.match(r, /BOT\.test\(ua\)/);
});

test('contact card: no "I would rather be contacted" button; a Website button only when the developer has one', () => {
  const pd = read('../components/devpack/ProjectDetail.js');
  assert.doesNotMatch(pd, /contact\('callback'/);
  assert.match(pd, /\{d\?\.website && \(\s*<a href=\{goHref\(p, 'website'\)\}/);
  assert.doesNotMatch(pd, /d\?\.website && \[tr\(lang, 'Sitio web'/);   // not repeated in the small links row
});

test('search: Development projects is its own button next to All / For sale / For rent; Type becomes Project stage', () => {
  const d = read('../components/MarketplaceClient.js');
  assert.match(d, /setTypeF\(PROJECTS_TYPE\)/);
  assert.doesNotMatch(d, /<option value=\{PROJECTS_TYPE\}>/);                 // no longer inside the Type menu
  assert.match(d, /isProjects \? \(\s*<select value=\{more\.stage\}/);          // Type menu → stage on developments
  const m = read('../components/MobileMarketplace.js');
  assert.match(m, /tr\(lang, 'Proyectos', 'Projects', 'Lançamentos'\)/);         // third segment on phones
  assert.doesNotMatch(m, /<Pill label=\{tr\(lang, 'Proyectos en desarrollo'/);  // not a type pill any more
  assert.equal((m.match(/<MoreRow k="stage" \/>/g) || []).length, 1);
  const p = read('../components/MoreFilters.js');
  assert.doesNotMatch(p, /<Row k="stage" \/>/);
});
