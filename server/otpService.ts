import crypto from 'crypto';

export type OtpChannel = 'whatsapp' | 'telegram';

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
}

export interface VerifyOtpResult {
  ok: boolean;
  channel: OtpChannel;
  normalizedIdentifier: string;
  message: string;
}

export interface OtpProviderConfig {
  whatsappAccessToken?: string;
  whatsappPhoneNumberId?: string;
  twilioAccountSid?: string;
  twilioAuthToken?: string;
  twilioWhatsappFrom?: string;
  telegramBotToken?: string;
}

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 20 * 1000;
const OTP_MAX_ATTEMPTS = 5;

export function normalizeOtpIdentifier(channel: OtpChannel, raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  if (channel === 'whatsapp') {
    const cleaned = trimmed.replace(/[^\d+]/g, '');
    if (!cleaned) return '';
    return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
  }

  // Telegram supports numeric chat IDs, phone numbers, or Telegram/X usernames
  const strippedAt = trimmed.replace(/^@+/, '');
  if (/^\+?\d[\d\s()-]{6,}$/.test(trimmed)) {
    const digits = trimmed.replace(/[^\d+]/g, '');
    return digits.startsWith('+') ? digits : `+${digits}`;
  }
  return strippedAt.toLowerCase();
}

export function isValidOtpIdentifier(channel: OtpChannel, normalized: string): boolean {
  if (!normalized) return false;
  if (channel === 'whatsapp') {
    const digits = normalized.replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
  }
  if (/^\+?\d+$/.test(normalized)) {
    const digits = normalized.replace(/\D/g, '');
    return digits.length >= 5 && digits.length <= 15;
  }
  return /^[a-z0-9_]{3,64}$/i.test(normalized);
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
    whatsappAccessToken: env.WHATSAPP_ACCESS_TOKEN?.trim() || undefined,
    whatsappPhoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID?.trim() || undefined,
    twilioAccountSid: env.TWILIO_ACCOUNT_SID?.trim() || undefined,
    twilioAuthToken: env.TWILIO_AUTH_TOKEN?.trim() || undefined,
    twilioWhatsappFrom: env.TWILIO_WHATSAPP_FROM?.trim() || undefined,
    telegramBotToken: env.TELEGRAM_BOT_TOKEN?.trim() || undefined,
  };
}

async function dispatchWhatsAppMessage(
  toE164: string,
  code: string,
  config: OtpProviderConfig,
): Promise<{ delivered: boolean; providerName: string; reason?: string }> {
  // Option 1: Meta WhatsApp Cloud API
  if (config.whatsappAccessToken && config.whatsappPhoneNumberId) {
    const recipient = toE164.replace(/^\+/, '');
    const resp = await fetch(
      `https://graph.facebook.com/v20.0/${encodeURIComponent(config.whatsappPhoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.whatsappAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: recipient,
          type: 'text',
          text: {
            preview_url: false,
            body: `Your Data Health verification code is ${code}. It expires in 5 minutes.`,
          },
        }),
      },
    );
    if (resp.ok) {
      return { delivered: true, providerName: 'Meta WhatsApp Cloud API' };
    }
    const errText = await resp.text().catch(() => '');
    return {
      delivered: false,
      providerName: 'Meta WhatsApp Cloud API',
      reason: `WhatsApp API rejected delivery (HTTP ${resp.status}). ${errText.slice(0, 120)}`.trim(),
    };
  }

  // Option 2: Twilio WhatsApp API
  if (config.twilioAccountSid && config.twilioAuthToken && config.twilioWhatsappFrom) {
    const fromVal = config.twilioWhatsappFrom.startsWith('whatsapp:')
      ? config.twilioWhatsappFrom
      : `whatsapp:${config.twilioWhatsappFrom}`;
    const toVal = `whatsapp:${toE164}`;
    const form = new URLSearchParams({
      From: fromVal,
      To: toVal,
      Body: `Your Data Health verification code is ${code}. It expires in 5 minutes.`,
    });
    const authHeader = Buffer.from(`${config.twilioAccountSid}:${config.twilioAuthToken}`).toString('base64');
    const resp = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.twilioAccountSid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      },
    );
    if (resp.ok) {
      return { delivered: true, providerName: 'Twilio WhatsApp' };
    }
    const errText = await resp.text().catch(() => '');
    return {
      delivered: false,
      providerName: 'Twilio WhatsApp',
      reason: `Twilio WhatsApp rejected delivery (HTTP ${resp.status}). ${errText.slice(0, 120)}`.trim(),
    };
  }

  return {
    delivered: false,
    providerName: 'Server Preview Mode',
    reason:
      'WhatsApp messaging credentials are not configured on the server (set WHATSAPP_ACCESS_TOKEN + WHATSAPP_PHONE_NUMBER_ID, or Twilio WhatsApp keys in Secrets).',
  };
}

interface TelegramUpdateItem {
  message?: {
    chat?: { id?: number | string; username?: string };
    from?: { id?: number; username?: string };
    contact?: { phone_number?: string; user_id?: number };
  };
}

async function resolveTelegramChatId(
  identifier: string,
  botToken: string,
): Promise<string | null> {
  if (/^\d{5,}$/.test(identifier)) {
    return identifier;
  }

  const resp = await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(botToken)}/getUpdates?limit=100`,
  );
  if (!resp.ok) return null;

  const data = (await resp.json()) as { ok?: boolean; result?: TelegramUpdateItem[] };
  if (!data.ok || !Array.isArray(data.result)) return null;

  const targetLower = identifier.replace(/^@+/, '').toLowerCase();
  const targetDigits = identifier.replace(/\D/g, '');

  for (let i = data.result.length - 1; i >= 0; i--) {
    const msg = data.result[i]?.message;
    if (!msg) continue;
    const chatId = msg.chat?.id ?? msg.from?.id;
    if (!chatId) continue;

    const chatUsername = (msg.chat?.username || msg.from?.username || '').toLowerCase();
    if (chatUsername && chatUsername === targetLower) {
      return String(chatId);
    }

    const contactDigits = (msg.contact?.phone_number || '').replace(/\D/g, '');
    if (targetDigits && contactDigits && (contactDigits === targetDigits || contactDigits.endsWith(targetDigits))) {
      return String(msg.contact?.user_id ?? chatId);
    }
  }

  return null;
}

async function dispatchTelegramMessage(
  identifier: string,
  code: string,
  config: OtpProviderConfig,
): Promise<{ delivered: boolean; providerName: string; reason?: string }> {
  if (!config.telegramBotToken) {
    return {
      delivered: false,
      providerName: 'Server Preview Mode',
      reason:
        'Telegram bot token is not configured on the server (set TELEGRAM_BOT_TOKEN in Secrets, and send /start to your bot once).',
    };
  }

  const chatId = await resolveTelegramChatId(identifier, config.telegramBotToken);
  if (!chatId) {
    return {
      delivered: false,
      providerName: 'Telegram Bot API',
      reason:
        'Telegram bots cannot initiate chats first. Open your Data Health Telegram bot and send /start from this account, then resend the code.',
    };
  }

  const resp = await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(config.telegramBotToken)}/sendMessage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: `Your Data Health verification code is ${code}. It expires in 5 minutes.`,
      }),
    },
  );

  if (resp.ok) {
    return { delivered: true, providerName: 'Telegram Bot API' };
  }

  const errText = await resp.text().catch(() => '');
  return {
    delivered: false,
    providerName: 'Telegram Bot API',
    reason: `Telegram Bot API rejected delivery (HTTP ${resp.status}). ${errText.slice(0, 120)}`.trim(),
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
        message:
          channel === 'whatsapp'
            ? 'Enter a valid WhatsApp phone number including country code (e.g., +15550192834).'
            : 'Enter a valid Telegram phone number, chat ID, or username (at least 3 letters/numbers).',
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

    let dispatchResult: { delivered: boolean; providerName: string; reason?: string };
    try {
      dispatchResult =
        channel === 'whatsapp'
          ? await dispatchWhatsAppMessage(normalized, code, config)
          : await dispatchTelegramMessage(normalized, code, config);
    } catch (err) {
      dispatchResult = {
        delivered: false,
        providerName: channel === 'whatsapp' ? 'WhatsApp' : 'Telegram',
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
        message: `6-digit verification code sent via ${dispatchResult.providerName} to ${normalized}.`,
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
      message: `Live ${channel === 'whatsapp' ? 'WhatsApp' : 'Telegram'} delivery is not configured yet. Use your server-issued verification code below to continue testing.`,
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
      message: `${channel === 'whatsapp' ? 'WhatsApp' : 'Telegram'} verification confirmed.`,
    };
  }
}
