import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OtpStore,
  isValidOtpIdentifier,
  normalizeOtpIdentifier,
} from './otpService';

test('normalizeOtpIdentifier formats WhatsApp numbers and Telegram usernames/phones consistently', () => {
  assert.equal(normalizeOtpIdentifier('whatsapp', '1 (555) 019-2834'), '+15550192834');
  assert.equal(normalizeOtpIdentifier('whatsapp', '+44 7700 900077'), '+447700900077');
  assert.equal(normalizeOtpIdentifier('telegram', '@AlexMorgan'), 'alexmorgan');
  assert.equal(normalizeOtpIdentifier('telegram', 'alex_data'), 'alex_data');
  assert.equal(normalizeOtpIdentifier('telegram', '+1 555 019 2834'), '+15550192834');
});

test('isValidOtpIdentifier rejects too-short or invalid handles and phone numbers', () => {
  assert.equal(isValidOtpIdentifier('whatsapp', '+12345'), false);
  assert.equal(isValidOtpIdentifier('whatsapp', '+15550192834'), true);
  assert.equal(isValidOtpIdentifier('telegram', 'ab'), false);
  assert.equal(isValidOtpIdentifier('telegram', 'alexmorgan'), true);
});

test('OtpStore generates a dynamic 6-digit code, explains unconfigured delivery honestly, and verifies once', async () => {
  const now = 1_700_000_000_000;
  const store = new OtpStore(() => now);

  const sendRes = await store.sendOtp('whatsapp', '+1 555 019 2834', {});
  assert.equal(sendRes.ok, true);
  assert.equal(sendRes.delivered, false);
  assert.match(sendRes.setupReason || '', /WhatsApp messaging credentials/i);
  assert.match(sendRes.previewCode || '', /^\d{6}$/);

  const wrongRes = store.verifyOtp('whatsapp', '+15550192834', '000000');
  if (sendRes.previewCode !== '000000') {
    assert.equal(wrongRes.ok, false);
    assert.match(wrongRes.message, /4 attempts remaining/i);
  }

  const okRes = store.verifyOtp('whatsapp', '+15550192834', sendRes.previewCode!);
  assert.equal(okRes.ok, true);

  // Replay attempt should fail cleanly after verification consumes the challenge
  const replayRes = store.verifyOtp('whatsapp', '+15550192834', sendRes.previewCode!);
  assert.equal(replayRes.ok, false);
});

test('OtpStore enforces resend cooldown and expires old challenges', async () => {
  let currentNow = 1_700_000_000_000;
  const store = new OtpStore(() => currentNow);

  const first = await store.sendOtp('telegram', '@TestUser', {});
  assert.equal(first.ok, true);

  const tooSoon = await store.sendOtp('telegram', 'testuser', {});
  assert.equal(tooSoon.ok, false);
  assert.ok((tooSoon.retryAfterSeconds ?? 0) > 0);

  // Advance past 5-minute expiry
  currentNow += 6 * 60 * 1000;
  const expiredVerify = store.verifyOtp('telegram', 'testuser', first.previewCode!);
  assert.equal(expiredVerify.ok, false);
  assert.match(expiredVerify.message, /expired/i);
});

test('OtpStore locks out challenge after 5 failed guesses', async () => {
  const store = new OtpStore(() => 1_700_000_000_000);
  const res = await store.sendOtp('telegram', 'alex_user', {});
  const wrongCode = res.previewCode === '999999' ? '111111' : '999999';

  for (let i = 0; i < 4; i++) {
    const attempt = store.verifyOtp('telegram', 'alex_user', wrongCode);
    assert.equal(attempt.ok, false);
  }
  const fifth = store.verifyOtp('telegram', 'alex_user', wrongCode);
  assert.equal(fifth.ok, false);
  assert.match(fifth.message, /Too many incorrect attempts/i);

  // Even the real code should no longer work once locked out
  const afterLockout = store.verifyOtp('telegram', 'alex_user', res.previewCode!);
  assert.equal(afterLockout.ok, false);
});
