// lib/signinHint.js + lib/userType.js typeUnknown — the app's sign in / create account split (2026-12-05)
import test from 'node:test';
import assert from 'node:assert/strict';
import { wantsSignIn, maskEmail, maskPhone, signinMethod } from '../lib/signinHint.js';
import { typeUnknown } from '../lib/userType.js';

test('only the app sign-in screen asks for "sign in only"', () => {
  assert.equal(wantsSignIn({ intent: 'signin' }), true);
  assert.equal(wantsSignIn({ intent: 'signup' }), false);
  assert.equal(wantsSignIn({}), false);          // older app versions / the website: unchanged
  assert.equal(wantsSignIn(null), false);
});

test('masked hints never show the full email or number', () => {
  assert.equal(maskEmail('omar@gmail.com'), 'o•••@gmail.com');
  assert.equal(maskEmail('x@a.co'), 'x•••@a.co');
  assert.equal(maskEmail('bad'), '');
  assert.equal(maskPhone('+595 981 123 4321'), '•••4321');
  assert.equal(maskPhone('12'), '');
});

test('sign-in method from how the account was made', () => {
  assert.equal(signinMethod({ auth_provider: 'google' }), 'google');
  assert.equal(signinMethod({ auth_provider: 'apple' }), 'apple');
  assert.equal(signinMethod({ auth_provider: 'whatsapp' }), 'whatsapp');
  assert.equal(signinMethod({ auth_provider: 'password' }), 'email');
  assert.equal(signinMethod({ auth_provider: 'pending' }), 'email');
  assert.equal(signinMethod({}), 'email');
});

test('type unknown = no type and never listed (any account age)', () => {
  assert.equal(typeUnknown({ user_type: null, created_at: '2025-01-01T00:00:00Z' }), true);
  assert.equal(typeUnknown({ user_type: 'buyer' }), false);
  assert.equal(typeUnknown({ user_type: 'seller' }), false);
  assert.equal(typeUnknown({ user_type: null, first_listed_at: '2026-01-01T00:00:00Z' }), false);   // listed = seller
  assert.equal(typeUnknown({ email: 'a@b.c' }), false);   // column missing (before migration 023)
  assert.equal(typeUnknown(null), false);
});
