import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import http from 'http';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { z } from 'zod';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { WebSocketServer } from 'ws';
import {
  buildFallbackBestChartTitle,
  buildFallbackChartExplanation,
  crawlVisualizationGuides,
  EChartsChartType,
  extractSearchCitationsFromSteps,
  getEChartsSeriesLabel,
  scoreEChartsCandidates,
} from './server/chartCrawler';
import { OtpStore, checkTelegramBotStatus } from './server/otpService';
import { VisitorTracker } from './server/visitorTracker';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client (API key stays strictly on the server)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta Live API client for real-time speech-to-speech translation
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const app = express();
app.set('trust proxy', 1);

// Hardened HTTP security headers (iframe-compatible for AI Studio preview)
app.use(
  helmet({
    contentSecurityPolicy: false, // Allows Vite inline module bootstrap in dev preview
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // Needed for Google Sign-In popup
    frameguard: false, // Preview environment renders inside iframe
    hsts: IS_PROD ? { maxAge: 31536000, includeSubDomains: true } : false,
  }),
);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=()');
  next();
});

// Strict same-origin / allowed-origin check for API mutations
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
  if (origin && host && req.method !== 'GET' && req.method !== 'HEAD') {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host && !originHost.startsWith('localhost:')) {
        res.status(403).json({ error: 'Cross-origin request rejected.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Invalid Origin header.' });
      return;
    }
  }
  next();
});

app.use(express.json({ limit: '2mb' }));

// Rate limiting on API routes
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please wait a moment and try again.' },
});

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'AI request limit reached. Please wait a minute before trying again.' },
});

const otpLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many OTP requests. Please wait a few minutes before trying again.' },
});

const otpStore = new OtpStore();
setInterval(() => otpStore.cleanupExpired(), 5 * 60 * 1000).unref();
const visitorTracker = new VisitorTracker();

app.use('/api', apiLimiter);

// Safe in-memory upload validator (no 20 MB cap, never writes to public web root)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 1,
  },
});

// In-memory idempotency ledger preventing double-charge / duplicate checkout actions
const idempotencyStore = new Map<string, { status: string; plan: string; billingCycle: string; createdAt: number }>();

setInterval(() => {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const [k, v] of idempotencyStore.entries()) {
    if (v.createdAt < cutoff) idempotencyStore.delete(k);
  }
}, 60 * 60 * 1000).unref();

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'data-health' });
});

// Real privacy-safe visitor analytics (anonymous session/visitor IDs only; starts at 0)
const visitSchema = z.object({
  visitorId: z.string().trim().min(4).max(80).regex(/^[a-zA-Z0-9_-]+$/),
  sessionId: z.string().trim().min(4).max(80).regex(/^[a-zA-Z0-9_-]+$/),
});

app.post('/api/analytics/visit', (req, res) => {
  const parsed = visitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid visitor identifier.' });
    return;
  }
  visitorTracker.recordVisit(parsed.data.visitorId, parsed.data.sessionId);
  res.json({ ok: true });
});

app.get('/api/analytics/stats', (_req, res) => {
  res.json(visitorTracker.getStats());
});

// Real OTP dispatch & verification routes for Telegram
const otpSendSchema = z.object({
  channel: z.enum(['telegram']),
  identifier: z.string().trim().min(3).max(120),
});

const otpVerifySchema = z.object({
  channel: z.enum(['telegram']),
  identifier: z.string().trim().min(3).max(120),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit verification code.'),
});

app.get('/api/auth/otp/status', async (_req, res) => {
  const status = await checkTelegramBotStatus();
  res.json(status);
});

app.post('/api/auth/otp/send', otpLimiter, async (req, res) => {
  const parsed = otpSendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid Telegram username or phone number.' });
    return;
  }

  const result = await otpStore.sendOtp(parsed.data.channel, parsed.data.identifier);
  if (!result.ok) {
    const statusCode = result.retryAfterSeconds ? 429 : 400;
    res.status(statusCode).json({ error: result.message, retryAfterSeconds: result.retryAfterSeconds });
    return;
  }

  console.info(
    JSON.stringify({
      event: 'otp_issued',
      channel: result.channel,
      delivered: result.delivered,
      provider: result.providerName,
    }),
  );

  res.json(result);
});

app.post('/api/auth/otp/verify', otpLimiter, (req, res) => {
  const parsed = otpVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid 6-digit verification code and account identifier.' });
    return;
  }

  const result = otpStore.verifyOtp(parsed.data.channel, parsed.data.identifier, parsed.data.code);
  if (!result.ok) {
    res.status(400).json({ error: result.message });
    return;
  }

  res.json(result);
});

// Server-side upload integrity check (magic bytes + SHA-256 checksum)
app.post('/api/files/validate', upload.single('file'), (req, res) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'No file received.' });
    return;
  }

  const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
  if (!['xlsx', 'xls', 'csv'].includes(ext)) {
    res.status(400).json({ error: `Unsupported file extension ".${ext}". Use .xlsx, .xls, or .csv.` });
    return;
  }

  const buf = file.buffer;
  if (buf.length === 0) {
    res.status(400).json({ error: 'Uploaded file is empty.' });
    return;
  }

  // Block Windows PE / Linux ELF executables regardless of extension
  const isPe = buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a;
  const isElf = buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46;
  if (isPe || isElf) {
    res.status(400).json({ error: 'File rejected: content does not match a valid spreadsheet.' });
    return;
  }

  const isZip = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  const isOle = buf.length >= 4 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;

  if (ext === 'xlsx' && isOle) {
    res.status(400).json({ error: 'File appears password-protected or encrypted.' });
    return;
  }
  if (ext === 'xlsx' && !isZip) {
    res.status(400).json({ error: 'Invalid .xlsx structure.' });
    return;
  }
  if (ext === 'xls' && !isOle && !isZip) {
    res.status(400).json({ error: 'Invalid .xls structure.' });
    return;
  }

  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  // Log event metadata ONLY — never log cell contents or filenames with PII
  console.info(JSON.stringify({ event: 'file_validated', ext, sizeBytes: buf.length, sha256Prefix: sha256.slice(0, 12) }));

  res.json({
    valid: true,
    sha256,
    sizeBytes: buf.length,
    ext,
    expiresAtIso: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  });
});

// Idempotent plan change guard (prevents double-charging on rapid clicks/retries)
const checkoutSchema = z.object({
  plan: z.enum(['free', 'starter', 'medium', 'master']),
  billingCycle: z.enum(['monthly', 'annual']),
  idempotencyKey: z.string().min(8).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  userId: z.string().min(1).max(128),
});

const PLAN_PRICES: Record<string, { monthly: number; annual: number }> = {
  free: { monthly: 0, annual: 0 },
  starter: { monthly: 19, annual: 15 },
  medium: { monthly: 49, annual: 39 },
  master: { monthly: 129, annual: 99 },
};

app.post('/api/plans/checkout', (req, res) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid plan request.', details: parsed.error.flatten() });
    return;
  }

  const { plan, billingCycle, idempotencyKey, userId } = parsed.data;
  const scopedKey = `${userId}:${idempotencyKey}`;
  const existing = idempotencyStore.get(scopedKey);
  if (existing) {
    res.json({
      ok: true,
      duplicatePrevented: true,
      plan: existing.plan,
      billingCycle: existing.billingCycle,
      amountUsd: PLAN_PRICES[existing.plan][existing.billingCycle as 'monthly' | 'annual'],
      note: 'Duplicate submission safely prevented; no second charge created.',
    });
    return;
  }

  idempotencyStore.set(scopedKey, {
    status: 'confirmed',
    plan,
    billingCycle,
    createdAt: Date.now(),
  });

  console.info(JSON.stringify({ event: 'plan_checkout_recorded', plan, billingCycle }));

  res.json({
    ok: true,
    duplicatePrevented: false,
    plan,
    billingCycle,
    amountUsd: PLAN_PRICES[plan][billingCycle],
    previewMode: true,
    note: 'Preview billing mode: plan tier recorded without charging a payment card.',
  });
});

// Consent-gated Gemini plain-language explanation (fast model: gemini-3.5-flash-lite)
const geminiExplainSchema = z.object({
  consentConfirmed: z.literal(true),
  healthScore: z.number().min(0).max(100),
  rowCount: z.number().min(0).max(100000),
  columnCount: z.number().min(0).max(500),
  issueBreakdown: z.array(
    z.object({
      rule: z.string().max(80),
      severity: z.enum(['critical', 'warning', 'info']),
      count: z.number().min(0).max(100000),
    }),
  ).max(30),
});

app.post('/api/gemini/explain', aiLimiter, async (req, res) => {
  const parsed = geminiExplainSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Explicit consent and valid issue summary are required before contacting the AI service.' });
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'Gemini API key is not configured in Settings > Secrets.' });
    return;
  }

  try {
    const { healthScore, rowCount, columnCount, issueBreakdown } = parsed.data;
    const summaryText = issueBreakdown
      .map((i) => `- ${i.severity.toUpperCase()} · ${i.rule}: ${i.count} item(s)`)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction:
        'You are a calm, plain-language spreadsheet coach for non-experts. Explain data quality findings clearly in 3 to 5 short bullet points. Never invent numbers, never suggest automatic unapproved edits, and never make causal claims.',
      input: `Summarise this spreadsheet check report (aggregated counts only, no raw rows):\nHealth score: ${healthScore}/100\nRows: ${rowCount}, Columns: ${columnCount}\nFlagged rules:\n${summaryText || 'No issues flagged.'}\n\nExplain what each top issue means in plain English and what the user should review first.`,
      store: false,
    });

    res.json({
      text: interaction.output_text ?? 'No explanation returned.',
      modelLabel: 'Fast plain-language summary',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI service error';
    console.error(JSON.stringify({ event: 'gemini_explain_error', message: msg.slice(0, 120) }));
    res.status(502).json({ error: 'Could not generate explanation right now. Please try again.' });
  }
});

// Consent-gated deep reasoning review (gemini-helium with high thinking level)
const geminiAnalyzeSchema = z.object({
  consentConfirmed: z.literal(true),
  question: z.string().min(4).max(500),
  metricsSummary: z.array(
    z.object({
      column: z.string().max(120),
      includedRows: z.number(),
      excludedRows: z.number(),
      sum: z.number().nullable(),
      average: z.number().nullable(),
      median: z.number().nullable(),
      warning: z.string().max(240).nullable(),
    }),
  ).max(20),
  unresolvedCriticalCount: z.number().min(0),
});

app.post('/api/gemini/analyze', aiLimiter, async (req, res) => {
  const parsed = geminiAnalyzeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Explicit consent, a short question, and aggregated metrics are required.' });
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'Gemini API key is not configured in Settings > Secrets.' });
    return;
  }

  try {
    const { question, metricsSummary, unresolvedCriticalCount } = parsed.data;
    const statsText = metricsSummary
      .map(
        (m) =>
          `- ${m.column}: included=${m.includedRows}, excluded=${m.excludedRows}, sum=${m.sum ?? 'n/a'}, avg=${m.average ?? 'n/a'}, median=${m.median ?? 'n/a'}${m.warning ? ` (warning: ${m.warning})` : ''}`,
      )
      .join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a careful financial and operations analyst writing for non-experts. Answer using ONLY the provided aggregated numbers. Never invent causes, never fabricate missing values, and explicitly mention unresolved critical issues or excluded rows when they affect confidence.',
      input: `Aggregated spreadsheet statistics:\n${statsText}\nUnresolved critical issues: ${unresolvedCriticalCount}\n\nUser question: ${question}`,
      generation_config: { thinking_level: 'high' },
      store: false,
    });

    res.json({
      text: interaction.output_text ?? 'No analysis returned.',
      modelLabel: 'Deep reasoning review',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI service error';
    console.error(JSON.stringify({ event: 'gemini_analyze_error', message: msg.slice(0, 120) }));
    res.status(502).json({ error: 'Could not complete deep analysis right now. Please try again.' });
  }
});

// Online ECharts recommendation engine: crawls allowlisted visualization guides
// + optional Gemini Google Search & URL Context grounding (metadata only — never raw cell values)
const chartRecommendSchema = z.object({
  rowCount: z.number().min(0).max(5_000_000),
  forceRefresh: z.boolean().optional(),
  userGoal: z.string().max(1200).optional(),
  columns: z.array(
    z.object({
      name: z.string().max(120),
      type: z.string().max(40),
      uniqueCount: z.number().min(0),
      avgLabelLength: z.number().min(0).max(500).optional(),
      hasNegativeValues: z.boolean().optional(),
    }),
  ).min(1).max(80),
});

app.post('/api/charts/recommend', aiLimiter, async (req, res) => {
  const parsed = chartRecommendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid column metadata is required.' });
    return;
  }

  const { rowCount, columns, forceRefresh, userGoal } = parsed.data;
  const crawledGuides = await crawlVisualizationGuides(Boolean(forceRefresh));
  const candidates = scoreEChartsCandidates(rowCount, columns, crawledGuides, userGoal);
  const top = candidates[0];

  if (!top) {
    res.json({ recommendation: null });
    return;
  }

  const anyLiveCrawled = crawledGuides.some((g) => g.status === 'crawled' || g.status === 'cached');
  const liveCount = crawledGuides.filter((g) => g.status === 'crawled' || g.status === 'cached').length;
  const baseSources = crawledGuides.map((g) => ({ title: g.title, url: g.url }));
  const baseResponse = {
    type: top.type,
    echartsSeries: top.echartsSeries,
    categoryColumn: top.categoryColumn,
    valueColumn: top.valueColumn,
    title: top.label,
    rationale: top.reason,
    sourceLabel: anyLiveCrawled
      ? `Crawled ${liveCount} online visualization guide${liveCount === 1 ? '' : 's'}`
      : 'Data-to-Viz & FT Visual Vocabulary rules (offline fallback)',
    mode: (anyLiveCrawled ? 'web-crawled' : 'best-practice') as 'web-grounded' | 'web-crawled' | 'best-practice',
    confidence: top.score,
    crawledAt: crawledGuides[0]?.fetchedAt ?? new Date().toISOString(),
    sources: baseSources,
    crawledGuides,
    candidates: candidates.slice(0, 5),
  };

  if (!process.env.GEMINI_API_KEY) {
    res.json({ recommendation: baseResponse });
    return;
  }

  try {
    const colSummary = columns
      .slice(0, 18)
      .map(
        (c) =>
          `${c.name} (${c.type}, ${c.uniqueCount} unique${c.avgLabelLength ? `, avgLen=${Math.round(c.avgLabelLength)}` : ''}${c.hasNegativeValues ? ', hasNegatives' : ''})`,
      )
      .join('; ');
    const guideSummary = crawledGuides
      .map((g) => `- ${g.title} (${g.host}, ${g.status}): ${g.excerpt.slice(0, 200)}`)
      .join('\n');
    const candidateSummary = candidates
      .slice(0, 4)
      .map((c) => `${c.type} [${c.score}]: ${c.categoryColumn} -> ${c.valueColumn}`)
      .join(' | ');
    const goalSection = userGoal?.trim() ? `\nUser's stated goal & desired graphs: ${userGoal.trim()}` : '';

    const interaction = await Promise.race([
      ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        tools: [{ type: 'google_search' }, { type: 'url_context' }],
        system_instruction:
          'You are an Apache ECharts visualization expert. Use Google Search, the user goal if provided, and the crawled reference notes to select the SINGLE best ECharts chart type from: line, bar, horizontal_bar, pie, scatter, histogram, treemap. Reply ONLY with compact JSON: {"type":"line|bar|horizontal_bar|pie|scatter|histogram|treemap","categoryColumn":"exact column name","valueColumn":"exact column name","title":"short title","rationale":"one concise plain-English sentence citing why this ECharts visualization fits best","confidence":92}',
        input: `Dataset: ${rowCount} rows.\nColumns (metadata only): ${colSummary}${goalSection}\nPre-scored candidates: ${candidateSummary}\nCrawled online guides:\n${guideSummary}\nChoose the single best ECharts visualization and exact column names.`,
        store: false,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('recommendation_timeout')), 6500),
      ),
    ]);

    let fullOutput = '';
    for (const step of interaction.steps ?? []) {
      if (step && step.type === 'model_output' && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part.type === 'text' && part.text) fullOutput += part.text;
        }
      }
    }
    const raw = (fullOutput || interaction.output_text || '').trim();
    const jsonMatch = raw.match(/```json\s*([\s\S]*?)\s*```/) || raw.match(/(\{[\s\S]*\})/);
    if (jsonMatch) {
      const obj = JSON.parse(jsonMatch[1]) as {
        type?: string;
        categoryColumn?: string;
        valueColumn?: string;
        title?: string;
        rationale?: string;
        confidence?: number;
      };
      const validTypes = new Set<EChartsChartType>([
        'line',
        'bar',
        'horizontal_bar',
        'pie',
        'scatter',
        'histogram',
        'treemap',
      ]);
      const colNames = new Set(columns.map((c) => c.name));
      if (
        obj.type &&
        validTypes.has(obj.type as EChartsChartType) &&
        obj.categoryColumn &&
        colNames.has(obj.categoryColumn) &&
        obj.valueColumn &&
        colNames.has(obj.valueColumn)
      ) {
        const pickedType = obj.type as EChartsChartType;
        const groundedCitations = extractSearchCitationsFromSteps(interaction.steps);
        const mergedSources = [
          ...groundedCitations,
          ...baseSources.filter((b) => !groundedCitations.some((g) => g.url === b.url)),
        ].slice(0, 6);
        const pickedConfidence =
          typeof obj.confidence === 'number' && obj.confidence >= 50 && obj.confidence <= 99
            ? Math.round(obj.confidence)
            : top.score;

        res.json({
          recommendation: {
            type: pickedType,
            echartsSeries: getEChartsSeriesLabel(pickedType),
            categoryColumn: obj.categoryColumn,
            valueColumn: obj.valueColumn,
            title: (obj.title || `${obj.valueColumn} by ${obj.categoryColumn}`).slice(0, 80),
            rationale: (obj.rationale || top.reason).slice(0, 280),
            sourceLabel: 'Live web search + crawled visualization guides',
            mode: 'web-grounded',
            confidence: pickedConfidence,
            crawledAt: crawledGuides[0]?.fetchedAt ?? new Date().toISOString(),
            sources: mergedSources,
            crawledGuides,
            candidates: candidates.slice(0, 5),
          },
        });
        return;
      }
    }
  } catch (err) {
    console.info(JSON.stringify({ event: 'chart_recommend_fallback', msg: (err instanceof Error ? err.message : '').slice(0, 90) }));
  }

  res.json({ recommendation: baseResponse });
});

// Web-crawled best chart naming & plain-English graph story generator (metadata & aggregate summary only)
const chartDescribeSchema = z.object({
  type: z.enum(['line', 'bar', 'horizontal_bar', 'pie', 'scatter', 'histogram', 'treemap']),
  categoryColumn: z.string().min(1).max(120),
  valueColumn: z.string().min(1).max(120),
  secondaryColumn: z.string().max(120).optional(),
  statsSummary: z.string().max(600).optional(),
  userGoal: z.string().max(600).optional(),
});

app.post('/api/charts/describe', aiLimiter, async (req, res) => {
  const parsed = chartDescribeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid chart details are required.' });
    return;
  }

  const { type, categoryColumn, valueColumn, secondaryColumn, statsSummary, userGoal } = parsed.data;
  const crawledGuides = await crawlVisualizationGuides(false);
  const fallbackTitle = buildFallbackBestChartTitle(type, categoryColumn, valueColumn, secondaryColumn);
  const fallbackExplanation = buildFallbackChartExplanation({
    type,
    categoryColumn,
    valueColumn,
    secondaryColumn,
    statsSummary,
    crawledGuides,
  });
  const anyLiveCrawled = crawledGuides.some((g) => g.status === 'crawled' || g.status === 'cached');
  const fallbackSource = anyLiveCrawled
    ? 'Web-crawled visualization guides (Data-to-Viz & FT Visual Vocabulary)'
    : 'Visualization guide rules';

  if (!process.env.GEMINI_API_KEY) {
    res.json({
      bestTitle: fallbackTitle,
      detailedExplanation: fallbackExplanation,
      namingSource: fallbackSource,
    });
    return;
  }

  try {
    const guideHints = crawledGuides.map((g) => `${g.title}: ${g.excerpt.slice(0, 140)}`).join(' | ');
    const interaction = await Promise.race([
      ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        tools: [{ type: 'google_search' }, { type: 'url_context' }],
        system_instruction:
          'You write clear, finding-first headline chart titles and everyday plain-English explanations for non-technical readers. The title should state the key takeaway or pattern under 65 characters (e.g., "Region A drives 42% of total sales"), never a generic label. Never use technical jargon (avoid OLS, Pearson r, IQR, Tukey). Use ONLY the provided column names and aggregate stats. Reply ONLY with compact JSON: {"bestTitle":"finding-first chart headline under 65 chars","detailedExplanation":"2 to 3 clear plain-English sentences explaining what is happening in this graph and what stands out"}',
        input: `Chart type: ${type}\nX/Group column: ${secondaryColumn ?? categoryColumn}\nY/Measure column: ${valueColumn}\nKey computed findings: ${statsSummary || 'N/A'}\nUser context: ${userGoal || 'General business review'}\nCrawled naming principles: ${guideHints}`,
        store: false,
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('describe_timeout')), 5500)),
    ]);

    const raw = (interaction.output_text || '').trim();
    const match = raw.match(/```json\s*([\s\S]*?)\s*```/) || raw.match(/(\{[\s\S]*\})/);
    if (match) {
      const obj = JSON.parse(match[1]) as { bestTitle?: string; detailedExplanation?: string };
      const cleanTitle = typeof obj.bestTitle === 'string' && obj.bestTitle.trim().length >= 4
        ? obj.bestTitle.trim().slice(0, 80)
        : fallbackTitle;
      const cleanDesc = typeof obj.detailedExplanation === 'string' && obj.detailedExplanation.trim().length >= 20
        ? obj.detailedExplanation.trim().slice(0, 480)
        : fallbackExplanation;
      res.json({
        bestTitle: cleanTitle,
        detailedExplanation: cleanDesc,
        namingSource: 'Live web search + crawled visualization guides',
      });
      return;
    }
  } catch (err) {
    console.info(JSON.stringify({ event: 'chart_describe_fallback', msg: (err instanceof Error ? err.message : '').slice(0, 90) }));
  }

  res.json({
    bestTitle: fallbackTitle,
    detailedExplanation: fallbackExplanation,
    namingSource: fallbackSource,
  });
});

// Return explicit 404 JSON for unknown /api/* routes instead of SPA HTML fallback
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Consistent JSON error handler for API routes
app.use('/api', (err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err && /File too large/i.test(err.message)) {
    res.status(413).json({ error: 'Uploaded file could not be buffered in server memory.' });
    return;
  }
  console.error(JSON.stringify({ event: 'api_error', message: err?.message?.slice(0, 120) || 'unknown' }));
  res.status(500).json({ error: 'Unexpected server error.' });
});

async function start() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/api/live-translate' });

  wss.on('connection', async (clientWs, req) => {
    const reqUrl = new URL(req.url || '/api/live-translate', 'http://localhost');
    const targetLangRaw = (reqUrl.searchParams.get('target') || 'fr').toLowerCase();
    const allowedLangs = new Set(['es', 'fr', 'de', 'pt', 'it', 'ja', 'ar', 'zh', 'en']);
    const targetLanguageCode = allowedLangs.has(targetLangRaw) ? targetLangRaw : 'fr';

    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(JSON.stringify({ error: 'Gemini API key is not configured on the server.' }));
      clientWs.close();
      return;
    }

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    try {
      session = await liveAi.live.connect({
        model: 'gemini-4-live-translate',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          translationConfig: {
            targetLanguageCode,
            echoTargetLanguage: false,
          },
        } as any,
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.inputTranscription?.text && clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ inputTranscript: content.inputTranscription.text }));
            }
            if (content?.outputTranscription?.text && clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ outputTranscript: content.outputTranscription.text }));
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data && clientWs.readyState === clientWs.OPEN) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (content?.interrupted && clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
          },
          onerror: () => {
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ error: 'Live translation stream interrupted.' }));
            }
          },
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start live translation';
      console.error(JSON.stringify({ event: 'live_translate_connect_error', message: msg.slice(0, 120) }));
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify({ error: 'Live translation is unavailable with the current API key or model access.' }));
      }
      clientWs.close();
      return;
    }

    clientWs.on('message', (data) => {
      try {
        const parsed = JSON.parse(data.toString());
        if (parsed?.audio && typeof parsed.audio === 'string' && session) {
          session.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on('close', () => {
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.info(JSON.stringify({ event: 'server_started', port: PORT, env: IS_PROD ? 'production' : 'development' }));
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
