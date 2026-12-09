import test from 'node:test';
import assert from 'node:assert/strict';
import { isPlaceholderEmail } from '../lib/placeholderAccounts.js';

test('imported developer placeholder addresses are blocked', () => {
  assert.equal(isPlaceholderEmail('omar+dev-py-inversora-corfin@airosofts.com'), true);
  assert.equal(isPlaceholderEmail('omar+dev-bo-sommet@airosofts.com'), true);
  assert.equal(isPlaceholderEmail('omar+tl-wa-torres@airosofts.com'), true);
  assert.equal(isPlaceholderEmail(['x@gmail.com', ' OMAR+TL-zuba@AIROSOFTS.COM ']), true);
});

test('real and team test addresses still get email', () => {
  for (const e of ['omar@airosofts.com', 'omarsap6@gmail.com', 'omar+test@airosofts.com', 'omar+dev-py-x@gmail.com', 'dev-py-x@airosofts.com', '', null, undefined]) {
    assert.equal(isPlaceholderEmail(e), false, String(e));
  }
});
