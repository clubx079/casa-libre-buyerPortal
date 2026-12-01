import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isHeicBytes, looksHeicName, rawStoreType, FORMAT_CATEGORY } from '../lib/heicPhoto.js';
import { unreadableVerdict, UNREADABLE_TRIES } from '../lib/scanVerdict.js';

const box = (major, compat = []) => {
  const brands = [major, '\0\0\0\0', ...compat].join('');
  const len = 8 + brands.length;
  return Buffer.concat([Buffer.from([0, 0, 0, len]), Buffer.from('ftyp' + brands, 'latin1'), Buffer.alloc(16)]);
};
// the real header of the iPhone photo that kept a listing "Checking photos…" (stored as 3.jpg)
const IPHONE = Buffer.from('000000186674797068656963000000006d69663168656963000000016d646174', 'hex');

test('iPhone HEIC is detected, even when named .jpg', () => {
  assert.equal(isHeicBytes(IPHONE), true);
  assert.equal(isHeicBytes(box('heix')), true);
  assert.equal(isHeicBytes(box('mif1', ['heic'])), true);
  assert.deepEqual(rawStoreType(IPHONE, 'IMG_1234.jpg', 'image/jpeg'), { ext: 'heic', ct: 'image/heic' });
});

test('AVIF, JPEG, WebP and junk are not HEIC', () => {
  assert.equal(isHeicBytes(box('avif')), false);
  assert.equal(isHeicBytes(box('mif1', ['avif'])), false);
  assert.equal(isHeicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1])), false);
  assert.equal(isHeicBytes(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1')), false);
  assert.equal(isHeicBytes(null), false);
  assert.deepEqual(rawStoreType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]), 'casa.png', ''), { ext: 'png', ct: 'image/png' });
});

test('HEIC by name / type', () => {
  assert.equal(looksHeicName('IMG_1.HEIC'), true);
  assert.equal(looksHeicName('a.jpg', 'image/heif'), true);
  assert.equal(looksHeicName('a.jpg', 'image/jpeg'), false);
});

test('an unreadable photo stops retrying after a few hours; other errors keep retrying', () => {
  const unreadable = { verdict: 'error', error: 'unreadable_image: bad seek' };
  assert.deepEqual(unreadableVerdict(unreadable, 0), unreadable);
  assert.deepEqual(unreadableVerdict(unreadable, UNREADABLE_TRIES - 1), { verdict: 'fail', category: FORMAT_CATEGORY });
  assert.deepEqual(unreadableVerdict({ verdict: 'error', error: 'groq 503' }, 50), { verdict: 'error', error: 'groq 503' });
  assert.deepEqual(unreadableVerdict({ verdict: 'pass' }, 50), { verdict: 'pass' });
});
