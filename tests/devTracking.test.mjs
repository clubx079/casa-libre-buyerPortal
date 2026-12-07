// New developments tracking (owner 2026-12-07, "fix all 4"): the visit's UTM kept for the whole
// session (cl_st), and project sharing like listings (captions, tracked /l/<code> link to the project).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionTouch } from '../lib/attribution.js';
import { sessionUtm, visitorInfo } from '../lib/devpack/track.js';
import { projectShareable, projectCaptions } from '../lib/shareProject.js';
import { projectShareTarget, shareLinks, shareCode, PROJECT_SHARE_CAMPAIGN } from '../lib/shareLinks.js';

const cookieOf = (t) => encodeURIComponent(JSON.stringify(t));

test('session touch: a tagged landing is kept, an untagged page after it does not replace it', () => {
  const ad = sessionTouch('https://casa-libre.com.py/proyectos/x?utm_source=facebook&utm_medium=cpc&utm_campaign=torres', '', 'casa-libre.com.py', false);
  assert.equal(ad.source, 'facebook');
  assert.equal(ad.campaign, 'torres');
  // next page of the same visit, cookie already there, no tags → keep the cookie
  assert.equal(sessionTouch('https://casa-libre.com.py/proyectos/x/unidades', 'https://casa-libre.com.py/proyectos/x', 'casa-libre.com.py', true), null);
  // a new tagged link in the same visit wins
  assert.equal(sessionTouch('https://casa-libre.com.py/?utm_source=whatsapp', '', 'casa-libre.com.py', true).source, 'whatsapp');
  // first page without a cookie: the referrer
  assert.equal(sessionTouch('https://casa-libre.com.py/proyectos', 'https://www.google.com/', 'casa-libre.com.py', false).source, 'google.com');
});

test('session utm: the visit source as utm fields; direct visits give nothing', () => {
  const st = sessionTouch('https://casa-libre.com.py/p?utm_source=instagram&utm_medium=share&utm_campaign=project_share&utm_content=abc12', '', 'casa-libre.com.py', false);
  assert.deepEqual(sessionUtm(cookieOf(st)), { source: 'instagram', medium: 'share', campaign: 'project_share', content: 'abc12', session: true });
  const direct = sessionTouch('https://casa-libre.com.py/p', '', 'casa-libre.com.py', false);
  assert.equal(sessionUtm(cookieOf(direct)), null);
  assert.equal(sessionUtm(null), null);
});

test('click info: the page UTM first, else the visit source from cl_st', () => {
  const headers = new Headers({ 'user-agent': 'Mozilla/5.0 (iPhone)', referer: 'https://casa-libre.com.py/proyectos/x' });
  const st = cookieOf(sessionTouch('https://casa-libre.com.py/proyectos/x?utm_source=google&utm_medium=cpc', '', 'casa-libre.com.py', false));
  assert.equal(visitorInfo(headers, { cl_st: st }).utm.source, 'google');
  assert.equal(visitorInfo(headers, { cl_st: st, pageUrl: 'https://casa-libre.com.py/proyectos/x?utm_source=tiktok' }).utm.source, 'tiktok');
  assert.equal(visitorInfo(headers, {}).utm, null);
});

const project = {
  id: '3f2a9c1e-7b44-4d2a-9f1e-0a1b2c3d4e5f', name: 'Torre  Mburucuyá', zone: 'Villa Morra', city: 'Asunción',
  photos: ['/media/p1.jpg', '/media/p2.jpg'], priceFrom: 95000, currency: 'USD', developer: { brand: 'Grupo Lar' }, developerId: 'd1',
};

test('project shareable: the fields the share kit and image use', () => {
  const s = projectShareable(project, '/proyectos/torre-mburucuya');
  assert.equal(s.kind, 'project');
  assert.equal(s.name, 'Torre Mburucuyá');
  assert.equal(s.image, '/media/p1.jpg');
  assert.equal(s.neighborhood, 'Villa Morra');
  assert.equal(s.developer, 'Grupo Lar');
  assert.ok(s.priceText && s.priceLong);
  assert.equal(projectShareable({ ...project, priceFrom: null }).priceText, '');
  assert.equal(projectShareable(null), null);
});

test('project captions: every network, its own tracked link, no emojis, in 3 languages', () => {
  const s = projectShareable(project, '/proyectos/torre-mburucuya');
  const links = shareLinks('https://casa-libre.com.py', project.id);
  for (const lang of ['es', 'en', 'pt']) {
    const c = projectCaptions(s, links, lang);
    for (const net of ['wa', 'fb', 'ig', 'tt', 'x', 'li']) {
      assert.ok(c[net].includes(links[net]), `${lang} ${net} has its link`);
      assert.ok(!/\p{Extended_Pictographic}/u.test(c[net]), `${lang} ${net} has no emoji`);
      assert.ok(c[net].includes('Torre Mburucuyá'), `${lang} ${net} names the project`);
    }
    assert.ok(c.x.length <= 280);
    assert.ok(c.ig.includes('#CasaLibre') && c.ig.includes('#Asuncion'));
  }
  assert.ok(projectCaptions(s, links, 'es').wa.includes('Grupo Lar'));
});

test('a shared project link → the project page with the share UTM and who shared', () => {
  const code = shareCode(project.id);
  const url = new URL(projectShareTarget('https://casa-libre.com.py/', '/proyectos/torre', { code, channel: 'ig', sharer: 'abcd1234' }));
  assert.equal(url.pathname, '/proyectos/torre');
  assert.equal(url.searchParams.get('utm_source'), 'instagram');
  assert.equal(url.searchParams.get('utm_medium'), 'share');
  assert.equal(url.searchParams.get('utm_campaign'), PROJECT_SHARE_CAMPAIGN);
  assert.equal(url.searchParams.get('utm_content'), code);
  assert.equal(url.searchParams.get('utm_term'), 'abcd1234');
  // unknown network → copy; a bad sharer code is dropped
  const u2 = new URL(projectShareTarget('https://casa-libre.com.py', 'proyectos/torre', { code, channel: '???', sharer: 'NOPE!' }));
  assert.equal(u2.searchParams.get('utm_source'), 'copy');
  assert.equal(u2.searchParams.get('utm_term'), null);
});
