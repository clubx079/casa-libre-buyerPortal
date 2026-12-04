// Email campaign tracked links (lib/emailLinks.js, app/e/[campaign]/[link]/route.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findEmailLink, mailtoHref, withCampaignUtm, mailtoPage } from '../lib/emailLinks.js';

test('only known campaign links resolve (no open redirect)', () => {
  assert.equal(findEmailLink('casa_limpia_partner', 'contact').def.kind, 'mailto');
  assert.equal(findEmailLink('casa_limpia_partner', 'casa_limpia').def.adId, 'f0236109-0ba2-4f93-93a8-157e149c79c6');
  assert.equal(findEmailLink('casa_limpia_partner', 'nope'), null);
  assert.equal(findEmailLink('other', 'contact'), null);
  assert.equal(findEmailLink('../x', 'contact'), null);
  assert.equal(findEmailLink('casa_limpia_partner', 'https://evil.com'), null);
});

test('contact → ready email to info@ with the subject', () => {
  const { def } = findEmailLink('casa_limpia_partner', 'contact');
  assert.equal(mailtoHref(def), 'mailto:info@casa-libre.com?subject=Quiero%20anunciar%20en%20Casa-Libre');
  const page = mailtoPage(def);
  assert.match(page, /http-equiv="refresh" content="0;url=mailto:info@casa-libre\.com/);
  assert.match(page, /info@casa-libre\.com/);
  assert.match(page, /noindex/);
});

test('advertiser link gets Roland\'s UTM tags', () => {
  const { utm } = findEmailLink('casa_limpia_partner', 'casa_limpia');
  const u = new URL(withCampaignUtm('https://www.casa-limpia.com.py', utm, 'casa_libre_email'));
  assert.equal(u.hostname, 'www.casa-limpia.com.py');
  assert.equal(u.searchParams.get('utm_source'), 'email');
  assert.equal(u.searchParams.get('utm_medium'), 'blast');
  assert.equal(u.searchParams.get('utm_campaign'), 'casa_limpia_partner');
  assert.equal(u.searchParams.get('utm_content'), 'casa_libre_email');
  assert.equal(withCampaignUtm('javascript:alert(1)', utm), null);
});

test('route counts the ad click as placement email, target site; count.js accepts email', () => {
  const route = readFileSync(new URL('../app/e/[campaign]/[link]/route.js', import.meta.url), 'utf8');
  assert.match(route, /countAdEvent\(req, \{ adId: ad\.id, kind: 'click', target: 'site', placement: 'email' \}\)/);
  assert.match(route, /event: 'email_link_click'/);
  const count = readFileSync(new URL('../lib/ads/count.js', import.meta.url), 'utf8');
  assert.match(count, /EVENT_PLACES = \[\.\.\.PLACEMENTS, 'app', 'email'\]/);
});
