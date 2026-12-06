// Development units stay out of ordinary listings (owner 2026-12-06) — lib/devpack/scope.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NOT_DEV_UNIT, isDevUnit } from '../lib/devpack/scope.js';

test('the filter keeps scraped/owner listings (origin null or anything else) and drops developer units', () => {
  assert.equal(NOT_DEV_UNIT, 'or=(origin.is.null,origin.neq.developer)');
  assert.equal(isDevUnit({ origin: 'developer' }), true);
  assert.equal(isDevUnit({ origin: 'scraper' }), false);
  assert.equal(isDevUnit({}), false);
});

test('search, pins, home/app feeds and the active count all use it; no badge decoration left', () => {
  const m = fs.readFileSync(new URL('../lib/marketplace.js', import.meta.url), 'utf8');
  assert.match(m, /'admin_status=eq\.active', NOT_DEV_UNIT\]/);
  const l = fs.readFileSync(new URL('../lib/listings.js', import.meta.url), 'utf8');
  assert.equal((l.match(/NOT_DEV_UNIT,/g) || []).length, 2);
  for (const f of ['../app/api/listings/search/route.js', '../app/propiedades/page.js']) {
    assert.doesNotMatch(fs.readFileSync(new URL(f, import.meta.url), 'utf8'), /decorateSearch\(/);
  }
  for (const f of ['../components/MarketplaceClient.js', '../components/MobileMarketplace.js']) {
    assert.doesNotMatch(fs.readFileSync(new URL(f, import.meta.url), 'utf8'), /<ListingTags/);
  }
});
