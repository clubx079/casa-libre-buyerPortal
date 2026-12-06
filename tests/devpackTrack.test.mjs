// New development tracking (owner 2026-12-06) — lib/devpack/track.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deviceOf, browserOf, utmOf, utmLink, visitorInfo, isUuid } from '../lib/devpack/track.js';

test('device and browser from the user agent', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const android = 'Mozilla/5.0 (Linux; Android 14; SM-A146B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
  const win = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0';
  assert.equal(deviceOf(iphone), 'iPhone');
  assert.equal(browserOf(iphone), 'Safari');
  assert.equal(deviceOf(android), 'Android phone');
  assert.equal(browserOf(android), 'Chrome');
  assert.equal(deviceOf(win), 'Windows computer');
  assert.equal(browserOf(win), 'Edge');
  assert.equal(deviceOf(''), null);
});

test('utm of the page the visitor was on', () => {
  assert.deepEqual(utmOf('https://casa-libre.com.py/proyectos/asuncion/x?utm_source=facebook&utm_medium=cpc&utm_campaign=lanz'), { source: 'facebook', medium: 'cpc', campaign: 'lanz' });
  assert.equal(utmOf('https://casa-libre.com.py/proyectos/asuncion/x'), null);
  assert.equal(utmOf('not a url'), null);
});

test('developer links get our UTM tags, keep their own query, http(s) only', () => {
  const u = new URL(utmLink('https://civis.com.py/aether?lang=es&utm_source=old', { project: 'aether-by-civis', content: 'website' }));
  assert.equal(u.searchParams.get('lang'), 'es');
  assert.equal(u.searchParams.get('utm_source'), 'casa-libre');
  assert.equal(u.searchParams.get('utm_medium'), 'new_development');
  assert.equal(u.searchParams.get('utm_campaign'), 'aether-by-civis');
  assert.equal(u.searchParams.get('utm_content'), 'website');
  assert.equal(utmLink('javascript:alert(1)'), null);
  assert.equal(utmLink('nope'), null);
});

test('visitor info: location from Cloudflare headers, first visit from the cookie', () => {
  const h = new Headers({
    'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1',
    'cf-connecting-ip': '181.120.1.2', 'cf-ipcountry': 'PY', 'cf-ipcity': 'Asunci%C3%B3n',
    referer: 'https://casa-libre.com.py/proyectos/asuncion/x?utm_source=instagram',
  });
  const ft = encodeURIComponent(JSON.stringify({ source: 'google', medium: 'cpc', campaign: 'brand' }));
  const v = visitorInfo(h, { cl_ft: ft, ph_distinct_id: 'ph-1', userId: '5312a657-8ce2-482c-98ad-e37e933d498a' });
  assert.equal(v.ip, '181.120.1.2');
  assert.equal(v.country, 'PY');
  assert.equal(v.city, 'Asunción');
  assert.equal(v.device, 'iPhone');
  assert.deepEqual(v.utm, { source: 'instagram' });
  assert.equal(v.first_touch.source, 'google');
  assert.equal(v.user_id, '5312a657-8ce2-482c-98ad-e37e933d498a');
  assert.equal(visitorInfo(new Headers(), { userId: 'nope' }).user_id, null);
});

test('lead ids must be UUIDs', () => {
  assert.equal(isUuid('5312a657-8ce2-482c-98ad-e37e933d498a'), true);
  assert.equal(isUuid("x' or 1=1"), false);
});
