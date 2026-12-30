import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OtpStore,
  buildTelegramDeepLink,
  findChatIdInUpdates,
  isLikelyPhoneNumber,
  isValidOtpIdentifier,
  normalizeOtpIdentifier,
} from './otpService';

test('normalizeOtpIdentifier formats Telegram usernames and phone numbers consistently', () => {
  assert.equal(normalizeOtpIdentifier('telegram', '@AlexMorgan'), 'alexmorgan');
  assert.equal(normalizeOtpIdentifier('telegram', 'alex_data'), 'alex_data');
  assert.equal(normalizeOtpIdentifier('telegram', '+1 555 019 2834'), '+15550192834');
  assert.equal(normalizeOtpIdentifier('telegram', '1 (555) 019-2834'), '+15550192834');
});

test('isValidOtpIdentifier and isLikelyPhoneNumber validate Telegram identifiers accurately', () => {
  assert.equal(isValidOtpIdentifier('telegram', 'ab'), false);
  assert.equal(isValidOtpIdentifier('telegram', 'alexmorgan'), true);
  assert.equal(isValidOtpIdentifier('telegram', '+15550192834'), true);
  assert.equal(isLikelyPhoneNumber('+15550192834'), true);
  assert.equal(isLikelyPhoneNumber('123456789'), false);
  assert.equal(isLikelyPhoneNumber('alexmorgan'), false);
});

test('findChatIdInUpdates matches username, deep-link /start parameter, numeric chat id, and contact phone', () => {
  const updates = [
    { message: { text: '/start', chat: { id: 1001, username: 'AliceData' }, from: { id: 1001, username: 'AliceData' } } },
    { message: { text: '/start 237690112233', chat: { id: 2002 }, from: { id: 2002 } } },
    { message: { chat: { id: 300300 }, contact: { phone_number: '15550192834', user_id: 300300 } } },
    { my_chat_member: { chat: { id: 4004, username: 'member_user' }, from: { id: 4004, username: 'member_user' } } },
  ];

  assert.equal(findChatIdInUpdates('alicedata', updates), '1001');
  assert.equal(findChatIdInUpdates('+237690112233', updates), '2002');
  assert.equal(findChatIdInUpdates('+15550192834', updates), '300300');
  assert.equal(findChatIdInUpdates('member_user', updates), '4004');
  assert.equal(findChatIdInUpdates('300300', updates), '300300');
  assert.equal(findChatIdInUpdates('nobody', updates), null);
});

test('buildTelegramDeepLink builds clean t.me start links', () => {
  assert.equal(buildTelegramDeepLink('DataHealthBot', '+237690112233'), 'https://t.me/DataHealthBot?start=237690112233');
  assert.equal(buildTelegramDeepLink('DataHealthBot', 'alex_user'), 'https://t.me/DataHealthBot?start=alex_user');
  assert.equal(buildTelegramDeepLink(undefined, 'alex_user'), undefined);
});

test('OtpStore generates a dynamic 6-digit code, explains unconfigured delivery honestly, and verifies once', async () => {
  const now = 1_700_000_000_000;
  const store = new OtpStore(() => now);

  const sendRes = await store.sendOtp('telegram', '+1 555 019 2834', {});
  assert.equal(sendRes.ok, true);
  assert.equal(sendRes.delivered, false);
  assert.equal(sendRes.issueCode, 'not_configured');
  assert.match(sendRes.setupReason || '', /TELEGRAM_BOT_TOKEN/i);
  assert.match(sendRes.previewCode || '', /^\d{6}$/);

  const wrongRes = store.verifyOtp('telegram', '+15550192834', '000000');
  if (sendRes.previewCode !== '000000') {
    assert.equal(wrongRes.ok, false);
    assert.match(wrongRes.message, /4 attempts remaining/i);
  }

  const okRes = store.verifyOtp('telegram', '+15550192834', sendRes.previewCode!);
  assert.equal(okRes.ok, true);

  // Replay attempt should fail cleanly after verification consumes the challenge
  const replayRes = store.verifyOtp('telegram', '+15550192834', sendRes.previewCode!);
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
