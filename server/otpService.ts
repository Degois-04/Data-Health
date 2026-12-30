import crypto from 'crypto';

export type OtpChannel = 'telegram';

export interface OtpChallengeRecord {
  key: string;
  channel: OtpChannel;
  identifier: string;
  salt: string;
  codeHash: string;
  createdAtMs: number;
  expiresAtMs: number;
  attempts: number;
  maxAttempts: number;
}

export interface SendOtpResult {
  ok: boolean;
  delivered: boolean;
  providerName: string;
  channel: OtpChannel;
  normalizedIdentifier: string;
  expiresInSeconds: number;
  message: string;
  setupReason?: string;
  previewCode?: string;
  retryAfterSeconds?: number;
  botUsername?: string;
  deepLinkUrl?: string;
  issueCode?:
    | 'not_configured'
    | 'invalid_token'
    | 'webhook_conflict'
    | 'phone_not_shared'
    | 'not_started'
    | 'api_error';
}

export interface VerifyOtpResult {
  ok: boolean;
  channel: OtpChannel;
  normalizedIdentifier: string;
  message: string;
}

export interface OtpProviderConfig {
  telegramBotToken?: string;
}

export interface TelegramBotStatus {
  configured: boolean;
  tokenValid: boolean;
  botUsername?: string;
  botName?: string;
  webhookActive: boolean;
  recentUpdateCount: number;
  hasUsernamesInUpdates: boolean;
  hasContactsInUpdates: boolean;
  error?: string;
}

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 20 * 1000;
const OTP_MAX_ATTEMPTS = 5;

export function normalizeOtpIdentifier(_channel: OtpChannel, raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Telegram supports numeric chat IDs, phone numbers, or Telegram usernames
  const strippedAt = trimmed.replace(/^@+/, '');
  if (/^\+?\d[\d\s()-]{6,}$/.test(trimmed)) {
    const digits = trimmed.replace(/[^\d+]/g, '');
    return digits.startsWith('+') ? digits : `+${digits}`;
  }
  return strippedAt.toLowerCase();
}

export function isValidOtpIdentifier(_channel: OtpChannel, normalized: string): boolean {
  if (!normalized) return false;
  if (/^\+?\d+$/.test(normalized)) {
    const digits = normalized.replace(/\D/g, '');
    return digits.length >= 5 && digits.length <= 15;
  }
  return /^[a-z0-9_]{3,64}$/i.test(normalized);
}

export function isLikelyPhoneNumber(normalized: string): boolean {
  return normalized.startsWith('+') && /^\+\d{7,15}$/.test(normalized);
}

export function buildTelegramDeepLink(botUsername: string | undefined, normalizedIdentifier: string): string | undefined {
  if (!botUsername) return undefined;
  const safeParam = normalizedIdentifier.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!safeParam) return `https://t.me/${botUsername}`;
  return `https://t.me/${botUsername}?start=${encodeURIComponent(safeParam)}`;
}

export function generateSixDigitCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function hashOtpCode(code: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

export function timingSafeHexEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

export function getProviderConfigFromEnv(env: NodeJS.ProcessEnv = process.env): OtpProviderConfig {
  return {
    telegramBotToken: env.TELEGRAM_BOT_TOKEN?.trim() || undefined,
  };
}

interface TelegramUser {
  id?: number;
  username?: string;
  first_name?: string;
  is_bot?: boolean;
}

interface TelegramMessage {
  text?: string;
  chat?: { id?: number | string; username?: string };
  from?: TelegramUser;
  contact?: { phone_number?: string; user_id?: number };
}

interface TelegramUpdateItem {
  message?: TelegramMessage;
  edited_message?: TelegramMessage;
  my_chat_member?: {
    chat?: { id?: number | string; username?: string };
    from?: TelegramUser;
  };
}

interface TelegramBotInfo {
  ok: boolean;
  username?: string;
  firstName?: string;
  status?: number;
  description?: string;
}

async function fetchTelegramBotInfo(botToken: string): Promise<TelegramBotInfo> {
  const resp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/getMe`);
  const data = (await resp.json().catch(() => null)) as {
    ok?: boolean;
    description?: string;
    result?: { username?: string; first_name?: string };
  } | null;

  if (!resp.ok || !data?.ok) {
    return {
      ok: false,
      status: resp.status,
      description: data?.description || `HTTP ${resp.status}`,
    };
  }
  return {
    ok: true,
    username: data.result?.username,
    firstName: data.result?.first_name,
  };
}

async function fetchTelegramWebhookActive(botToken: string): Promise<boolean> {
  try {
    const resp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/getWebhookInfo`);
    if (!resp.ok) return false;
    const data = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      result?: { url?: string };
    } | null;
    return Boolean(data?.ok && data.result?.url);
  } catch {
    return false;
  }
}

export async function checkTelegramBotStatus(
  config: OtpProviderConfig = getProviderConfigFromEnv(),
): Promise<TelegramBotStatus> {
  if (!config.telegramBotToken) {
    return {
      configured: false,
      tokenValid: false,
      webhookActive: false,
      recentUpdateCount: 0,
      hasUsernamesInUpdates: false,
      hasContactsInUpdates: false,
      error: 'TELEGRAM_BOT_TOKEN is not set in server Secrets.',
    };
  }

  try {
    const botInfo = await fetchTelegramBotInfo(config.telegramBotToken);
    if (!botInfo.ok) {
      return {
        configured: true,
        tokenValid: false,
        webhookActive: false,
        recentUpdateCount: 0,
        hasUsernamesInUpdates: false,
        hasContactsInUpdates: false,
        error:
          botInfo.status === 401
            ? 'TELEGRAM_BOT_TOKEN was rejected by Telegram (401 Unauthorized). Check or regenerate your token in @BotFather.'
            : `Telegram getMe failed: ${botInfo.description || 'Unknown error'}`,
      };
    }

    const webhookActive = await fetchTelegramWebhookActive(config.telegramBotToken);
    if (webhookActive) {
      return {
        configured: true,
        tokenValid: true,
        botUsername: botInfo.username,
        botName: botInfo.firstName,
        webhookActive: true,
        recentUpdateCount: 0,
        hasUsernamesInUpdates: false,
        hasContactsInUpdates: false,
        error:
          'A Telegram webhook is currently set on this bot, which blocks getUpdates from reading /start messages. Clear the webhook via Telegram API deleteWebhook.',
      };
    }

    const updatesResp = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(config.telegramBotToken)}/getUpdates?offset=-100&limit=100`,
    );
    const updatesData = (await updatesResp.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
      result?: TelegramUpdateItem[];
    } | null;

    if (!updatesResp.ok || !updatesData?.ok) {
      return {
        configured: true,
        tokenValid: true,
        botUsername: botInfo.username,
        botName: botInfo.firstName,
        webhookActive: updatesResp.status === 409,
        recentUpdateCount: 0,
        hasUsernamesInUpdates: false,
        hasContactsInUpdates: false,
        error: `Telegram getUpdates failed (HTTP ${updatesResp.status}): ${updatesData?.description || 'Unknown error'}`,
      };
    }

    const items = Array.isArray(updatesData.result) ? updatesData.result : [];
    const hasUsernames = items.some((u) => {
      const m = u.message ?? u.edited_message;
      return Boolean(m?.chat?.username || m?.from?.username || u.my_chat_member?.from?.username);
    });
    const hasContacts = items.some((u) => Boolean(u.message?.contact?.phone_number));

    return {
      configured: true,
      tokenValid: true,
      botUsername: botInfo.username,
      botName: botInfo.firstName,
      webhookActive: false,
      recentUpdateCount: items.length,
      hasUsernamesInUpdates: hasUsernames,
      hasContactsInUpdates: hasContacts,
    };
  } catch (err) {
    return {
      configured: true,
      tokenValid: false,
      webhookActive: false,
      recentUpdateCount: 0,
      hasUsernamesInUpdates: false,
      hasContactsInUpdates: false,
      error: err instanceof Error ? err.message.slice(0, 140) : 'Network error reaching api.telegram.org.',
    };
  }
}

type ResolveChatResult =
  | { status: 'found'; chatId: string; botUsername?: string }
  | { status: 'invalid_token'; reason: string; botUsername?: string }
  | { status: 'webhook_conflict'; reason: string; botUsername?: string }
  | { status: 'phone_not_shared'; reason: string; botUsername?: string }
  | { status: 'not_started'; reason: string; botUsername?: string }
  | { status: 'api_error'; reason: string; botUsername?: string };

export function findChatIdInUpdates(identifier: string, updates: TelegramUpdateItem[]): string | null {
  const targetLower = identifier.replace(/^@+/, '').toLowerCase();
  const targetDigits = identifier.replace(/\D/g, '');
  const targetParam = identifier.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();

  for (let i = updates.length - 1; i >= 0; i--) {
    const item = updates[i];
    const msg = item?.message ?? item?.edited_message;
    const member = item?.my_chat_member;

    const chatId = msg?.chat?.id ?? msg?.from?.id ?? member?.chat?.id ?? member?.from?.id;
    if (!chatId) continue;

    // 1. Exact numeric chat ID match
    if (/^\d{5,}$/.test(identifier) && String(chatId) === identifier) {
      return String(chatId);
    }

    // 2. Deep-link /start <param> match (works even if user has NO @username and did NOT share phone!)
    const text = (msg?.text || '').trim();
    if (text.toLowerCase().startsWith('/start ')) {
      const startArg = text.slice(7).trim().toLowerCase();
      if (startArg && (startArg === targetParam || (targetDigits && startArg.replace(/\D/g, '') === targetDigits))) {
        return String(chatId);
      }
    }

    // 3. Username match (case-insensitive, @ optional)
    const chatUsername = (
      msg?.chat?.username ||
      msg?.from?.username ||
      member?.chat?.username ||
      member?.from?.username ||
      ''
    ).toLowerCase();
    if (chatUsername && targetLower && chatUsername === targetLower) {
      return String(chatId);
    }

    // 4. Shared Telegram Contact card phone number match
    const contactDigits = (msg?.contact?.phone_number || '').replace(/\D/g, '');
    if (
      targetDigits &&
      contactDigits &&
      (contactDigits === targetDigits ||
        contactDigits.endsWith(targetDigits) ||
        targetDigits.endsWith(contactDigits))
    ) {
      return String(msg?.contact?.user_id ?? chatId);
    }
  }

  return null;
}

async function resolveTelegramChatId(
  identifier: string,
  botToken: string,
): Promise<ResolveChatResult> {
  const botInfo = await fetchTelegramBotInfo(botToken);
  if (!botInfo.ok) {
    return {
      status: botInfo.status === 401 ? 'invalid_token' : 'api_error',
      reason:
        botInfo.status === 401
          ? 'Your TELEGRAM_BOT_TOKEN was rejected by Telegram (401 Unauthorized). Copy the exact token from @BotFather into Settings → Secrets.'
          : `Could not reach Telegram Bot API (${botInfo.description || `HTTP ${botInfo.status}`}).`,
    };
  }

  // Raw numeric Telegram user/chat ID (no leading +) can be messaged directly if they started the bot
  if (/^\d{5,}$/.test(identifier)) {
    return { status: 'found', chatId: identifier, botUsername: botInfo.username };
  }

  const webhookActive = await fetchTelegramWebhookActive(botToken);
  if (webhookActive) {
    return {
      status: 'webhook_conflict',
      botUsername: botInfo.username,
      reason: `Bot @${botInfo.username || 'your_bot'} has a webhook active, which blocks Telegram from returning /start messages via getUpdates. Remove the webhook in Telegram (deleteWebhook) so OTP lookups work.`,
    };
  }

  const resp = await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(botToken)}/getUpdates?offset=-100&limit=100`,
  );
  const data = (await resp.json().catch(() => null)) as {
    ok?: boolean;
    description?: string;
    result?: TelegramUpdateItem[];
  } | null;

  if (!resp.ok || !data?.ok) {
    return {
      status: resp.status === 409 ? 'webhook_conflict' : 'api_error',
      botUsername: botInfo.username,
      reason:
        resp.status === 409
          ? `Telegram returned 409 Conflict (${data?.description || 'webhook active or concurrent polling'}). Remove the bot webhook to enable getUpdates.`
          : `Telegram getUpdates failed (HTTP ${resp.status}): ${data?.description || 'Unknown error'}`,
    };
  }

  const updates = Array.isArray(data.result) ? data.result : [];
  const matchedChatId = findChatIdInUpdates(identifier, updates);
  if (matchedChatId) {
    return { status: 'found', chatId: matchedChatId, botUsername: botInfo.username };
  }

  const botLabel = botInfo.username ? `@${botInfo.username}` : 'your Data Health bot';
  if (isLikelyPhoneNumber(identifier)) {
    return {
      status: 'phone_not_shared',
      botUsername: botInfo.username,
      reason: `Telegram hides phone numbers when you send /start to ${botLabel}. Either enter your Telegram @username, OR click "Open ${botLabel} on Telegram" below and press Start so we can link this number automatically.`,
    };
  }

  if (updates.length === 0) {
    return {
      status: 'not_started',
      botUsername: botInfo.username,
      reason: `No messages have been received by ${botLabel} yet. Click "Open ${botLabel} on Telegram" below, press Start, then click Resend.`,
    };
  }

  return {
    status: 'not_started',
    botUsername: botInfo.username,
    reason: `We couldn't find "${identifier}" in ${botLabel}'s recent messages (${updates.length} message${updates.length === 1 ? '' : 's'} checked). Double-check your exact Telegram @username (without typos), or click "Open ${botLabel} on Telegram" below and press Start.`,
  };
}

async function dispatchTelegramMessage(
  identifier: string,
  code: string,
  config: OtpProviderConfig,
): Promise<{
  delivered: boolean;
  providerName: string;
  reason?: string;
  headlineMessage?: string;
  botUsername?: string;
  deepLinkUrl?: string;
  issueCode?: SendOtpResult['issueCode'];
}> {
  if (!config.telegramBotToken) {
    return {
      delivered: false,
      providerName: 'Server Preview Mode',
      issueCode: 'not_configured',
      headlineMessage:
        'Live Telegram delivery is not configured yet (TELEGRAM_BOT_TOKEN is missing). Use the verification code below for testing.',
      reason: 'Add TELEGRAM_BOT_TOKEN from @BotFather in Settings → Secrets to send real Telegram messages.',
    };
  }

  const resolved = await resolveTelegramChatId(identifier, config.telegramBotToken);
  if (resolved.status !== 'found') {
    const deepLinkUrl = buildTelegramDeepLink(resolved.botUsername, identifier);
    const botLabel = resolved.botUsername ? `@${resolved.botUsername}` : 'your Telegram bot';
    const headlineMap: Record<Exclude<ResolveChatResult['status'], 'found'>, string> = {
      invalid_token: 'Telegram bot token was rejected by Telegram.',
      webhook_conflict: `Webhook is blocking ${botLabel} from reading /start messages.`,
      phone_not_shared: `Telegram doesn't share your phone number on /start — link it with ${botLabel} below.`,
      not_started: `Send /start to ${botLabel} first, then tap Resend.`,
      api_error: 'Could not reach the Telegram Bot API right now.',
    };
    return {
      delivered: false,
      providerName: 'Telegram Bot API',
      issueCode: resolved.status,
      botUsername: resolved.botUsername,
      deepLinkUrl,
      headlineMessage: headlineMap[resolved.status],
      reason: resolved.reason,
    };
  }

  const resp = await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(config.telegramBotToken)}/sendMessage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: resolved.chatId,
        text: `Your Data Health verification code is ${code}. It expires in 5 minutes.`,
      }),
    },
  );

  if (resp.ok) {
    return {
      delivered: true,
      providerName: 'Telegram Bot API',
      botUsername: resolved.botUsername,
    };
  }

  const errData = (await resp.json().catch(() => null)) as { description?: string } | null;
  const errDesc = errData?.description || `HTTP ${resp.status}`;
  return {
    delivered: false,
    providerName: 'Telegram Bot API',
    issueCode: 'api_error',
    botUsername: resolved.botUsername,
    deepLinkUrl: buildTelegramDeepLink(resolved.botUsername, identifier),
    headlineMessage: 'Telegram rejected sending the verification message.',
    reason:
      resp.status === 403 || /chat not found/i.test(errDesc)
        ? `Open @${resolved.botUsername || 'your_bot'} on Telegram, press Start (make sure the bot isn't blocked), then tap Resend.`
        : `Telegram Bot API error: ${errDesc.slice(0, 140)}`,
  };
}

export class OtpStore {
  private challenges = new Map<string, OtpChallengeRecord>();

  constructor(private readonly nowFn: () => number = () => Date.now()) {}

  private buildKey(channel: OtpChannel, normalizedIdentifier: string): string {
    return `${channel}:${normalizedIdentifier}`;
  }

  cleanupExpired(): void {
    const now = this.nowFn();
    for (const [k, record] of this.challenges.entries()) {
      if (record.expiresAtMs <= now) {
        this.challenges.delete(k);
      }
    }
  }

  async sendOtp(
    channel: OtpChannel,
    rawIdentifier: string,
    config: OtpProviderConfig = getProviderConfigFromEnv(),
  ): Promise<SendOtpResult> {
    this.cleanupExpired();
    const normalized = normalizeOtpIdentifier(channel, rawIdentifier);
    if (!isValidOtpIdentifier(channel, normalized)) {
      return {
        ok: false,
        delivered: false,
        providerName: 'Validation',
        channel,
        normalizedIdentifier: normalized,
        expiresInSeconds: 0,
        message: 'Enter a valid Telegram phone number, chat ID, or username (at least 3 letters/numbers).',
      };
    }

    const key = this.buildKey(channel, normalized);
    const now = this.nowFn();
    const existing = this.challenges.get(key);
    if (existing) {
      const elapsed = now - existing.createdAtMs;
      if (elapsed < OTP_RESEND_COOLDOWN_MS) {
        const retryAfterSeconds = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
        return {
          ok: false,
          delivered: false,
          providerName: 'Rate Guard',
          channel,
          normalizedIdentifier: normalized,
          expiresInSeconds: Math.max(1, Math.floor((existing.expiresAtMs - now) / 1000)),
          retryAfterSeconds,
          message: `Please wait ${retryAfterSeconds}s before requesting a new code.`,
        };
      }
    }

    const code = generateSixDigitCode();
    const salt = crypto.randomBytes(16).toString('hex');
    const codeHash = hashOtpCode(code, salt);

    this.challenges.set(key, {
      key,
      channel,
      identifier: normalized,
      salt,
      codeHash,
      createdAtMs: now,
      expiresAtMs: now + OTP_TTL_MS,
      attempts: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
    });

    let dispatchResult: Awaited<ReturnType<typeof dispatchTelegramMessage>>;
    try {
      dispatchResult = await dispatchTelegramMessage(normalized, code, config);
    } catch (err) {
      dispatchResult = {
        delivered: false,
        providerName: 'Telegram',
        issueCode: 'api_error',
        headlineMessage: 'Network error reaching the Telegram API.',
        reason: err instanceof Error ? err.message.slice(0, 140) : 'Network error reaching messaging API.',
      };
    }

    if (dispatchResult.delivered) {
      return {
        ok: true,
        delivered: true,
        providerName: dispatchResult.providerName,
        channel,
        normalizedIdentifier: normalized,
        expiresInSeconds: OTP_TTL_MS / 1000,
        botUsername: dispatchResult.botUsername,
        message: `6-digit verification code sent via Telegram${dispatchResult.botUsername ? ` (@${dispatchResult.botUsername})` : ''} to ${normalized}.`,
      };
    }

    return {
      ok: true,
      delivered: false,
      providerName: dispatchResult.providerName,
      channel,
      normalizedIdentifier: normalized,
      expiresInSeconds: OTP_TTL_MS / 1000,
      setupReason: dispatchResult.reason,
      previewCode: code,
      botUsername: dispatchResult.botUsername,
      deepLinkUrl: dispatchResult.deepLinkUrl,
      issueCode: dispatchResult.issueCode,
      message:
        dispatchResult.headlineMessage ||
        'Could not send the code via Telegram yet. Use the temporary code below or follow the step shown.',
    };
  }

  verifyOtp(channel: OtpChannel, rawIdentifier: string, submittedCode: string): VerifyOtpResult {
    this.cleanupExpired();
    const normalized = normalizeOtpIdentifier(channel, rawIdentifier);
    const key = this.buildKey(channel, normalized);
    const challenge = this.challenges.get(key);

    if (!challenge) {
      return {
        ok: false,
        channel,
        normalizedIdentifier: normalized,
        message: 'Verification code not found or expired. Please request a fresh 6-digit code.',
      };
    }

    const cleanedCode = submittedCode.trim();
    if (!/^\d{6}$/.test(cleanedCode)) {
      return {
        ok: false,
        channel,
        normalizedIdentifier: normalized,
        message: 'Please enter the exact 6-digit numeric code.',
      };
    }

    if (challenge.attempts >= challenge.maxAttempts) {
      this.challenges.delete(key);
      return {
        ok: false,
        channel,
        normalizedIdentifier: normalized,
        message: 'Too many incorrect attempts. Please request a new verification code.',
      };
    }

    const candidateHash = hashOtpCode(cleanedCode, challenge.salt);
    if (!timingSafeHexEquals(candidateHash, challenge.codeHash)) {
      challenge.attempts += 1;
      const remaining = challenge.maxAttempts - challenge.attempts;
      if (remaining <= 0) {
        this.challenges.delete(key);
        return {
          ok: false,
          channel,
          normalizedIdentifier: normalized,
          message: 'Too many incorrect attempts. Please request a new verification code.',
        };
      }
      return {
        ok: false,
        channel,
        normalizedIdentifier: normalized,
        message: `Incorrect verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      };
    }

    this.challenges.delete(key);
    return {
      ok: true,
      channel,
      normalizedIdentifier: normalized,
      message: 'Telegram verification confirmed.',
    };
  }
}
