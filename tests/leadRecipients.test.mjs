import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leadRecipients, parseRecipients, LEADS_INBOX } from '../lib/leadRecipients.js';

test('info@casa-libre.com is always added', () => {
  assert.equal(LEADS_INBOX, 'info@casa-libre.com');
  assert.deepEqual(leadRecipients('roland@ableman.co'), ['roland@ableman.co', 'info@casa-libre.com']);
  assert.deepEqual(leadRecipients(undefined, undefined), ['info@casa-libre.com']);
});

test('comma-separated env, first non-empty env wins (old fallback order)', () => {
  assert.deepEqual(leadRecipients('roland@ableman.co, a@b.co;c@d.co', 'x@y.co'), ['roland@ableman.co', 'a@b.co', 'c@d.co', 'info@casa-libre.com']);
  assert.deepEqual(leadRecipients('', 'x@y.co'), ['x@y.co', 'info@casa-libre.com']);
  assert.deepEqual(leadRecipients('not-an-email', 'x@y.co'), ['x@y.co', 'info@casa-libre.com']);
});

test('no duplicates when the env already has info@ (any case)', () => {
  assert.deepEqual(leadRecipients('roland@ableman.co,info@casa-libre.com'), ['roland@ableman.co', 'info@casa-libre.com']);
  assert.deepEqual(leadRecipients('INFO@casa-libre.com'), ['INFO@casa-libre.com']);
  assert.deepEqual(parseRecipients(' <a@b.co> , , a@b.co '), ['a@b.co']);
});
