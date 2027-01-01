import { GoogleGenAI } from '@google/genai';
import type { Candle, MarketIntelligenceReport } from '../types/trading.ts';
import type { LivePatternReadout } from './patternEngine.ts';
import { TRADING_BOOKS } from '../data/tradingBooks.ts';

export type DualAiDirection = 'UP' | 'DOWN' | 'SKIP';

export type DualAiVerdict =
  | 'DUAL_CONFIRMED'
  | 'DISAGREE_HOLD'
  | 'RISK_HOLD'
  | 'SINGLE_AI_ONLY'
  | 'UNAVAILABLE';

export interface DualAiParticipantOpinion {
  provider: 'PRIMARY_BRAIN' | 'DEEPSEEK';
  labelEn: string;
  labelUr: string;
  model: string;
  configured: boolean;
  ok: boolean;
  latencyMs: number;
  direction: DualAiDirection;
  confidence: number;
  entryZone: string;
  targetPips: string;
  stopLoss: string;
  takeProfit: string;
  entryTiming: string;
  reasonEn: string;
  reasonUr: string;
  riskFlags: string[];
  error?: string;
}

export interface DualAiConsensus {
  verdict: DualAiVerdict;
  direction: DualAiDirection;
  combinedConfidence: number;
  agreeCount: number;
  activeAiCount: number;
  headlineEn: string;
  headlineUr: string;
  summaryEn: string;
  summaryUr: string;
  debateLog: Array<{
    speaker: 'PRIMARY_BRAIN' | 'DEEPSEEK' | 'DESK_ARBITRATOR';
    textEn: string;
    textUr: string;
  }>;
}

export interface DualAiStatus {
  primaryAiConfigured: boolean;
  primaryModel: string;
  deepseekConfigured: boolean;
  deepseekModel: string;
  deepseekProvider: 'OpenRouter' | 'DeepSeek' | 'Custom';
  deepseekEndpointValid: boolean;
  brainBooksCount: number;
}

export interface DualAiDebateResult {
  symbol: string;
  timeframe: string;
  expirySeconds: number;
  isOtcMode: boolean;
  currentPrice: number;
  cached: boolean;
  evaluatedAt: number;
  totalLatencyMs: number;
  status: DualAiStatus;
  primary: DualAiParticipantOpinion;
  deepseek: DualAiParticipantOpinion;
  consensus: DualAiConsensus;
  engineContext: {
    direction: DualAiDirection;
    confirmed: boolean;
    patternName: string;
    confidence: number;
    marketBias: string;
    trapWarning?: string;
  };
}

const DEFAULT_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const DEFAULT_DEEPSEEK_MODEL = 'deepseek-chat';
const AI_REQUEST_TIMEOUT_MS = 12_000;
const DEBATE_CACHE_TTL_MS = 20_000;
const MAX_DEBATE_CACHE_ENTRIES = 60;

const ALLOWED_DEEPSEEK_MODELS = /^[a-zA-Z0-9._:/-]{2,64}$/;

const OPINION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    direction: {
      type: 'string',
      enum: ['UP', 'DOWN', 'SKIP'],
      description: 'Directional trade verdict for the active timeframe and expiry.',
    },
    confidence: {
      type: 'number',
      description: 'Honest probability estimate between 0 and 95.',
    },
    entryZone: {
      type: 'string',
      description: 'Concise price entry zone or timing note.',
    },
    targetPips: {
      type: 'string',
      description: 'Realistic target move in pips or points (for 1m scalping or swing).',
    },
    stopLoss: {
      type: 'string',
      description: 'Invalidation / stop loss price level or N/A for binary expiry.',
    },
    takeProfit: {
      type: 'string',
      description: 'Take profit price level or expiry target note.',
    },
    entryTiming: {
      type: 'string',
      description: 'Exact entry instruction (e.g. next candle open, pullback to EMA, or WAIT).',
    },
    reasonEn: {
      type: 'string',
      description: 'Short plain-English reasoning citing structure, zone, momentum, or risk.',
    },
    reasonUr: {
      type: 'string',
      description: 'Short natural Urdu reasoning matching reasonEn.',
    },
    riskFlags: {
      type: 'array',
      items: { type: 'string' },
      description: 'List of active risks such as trap, whipsaw, news, or stretched candle.',
    },
  },
  required: [
    'direction',
    'confidence',
    'entryZone',
    'targetPips',
    'stopLoss',
    'takeProfit',
    'entryTiming',
    'reasonEn',
    'reasonUr',
    'riskFlags',
  ],
};

function isPrivateOrLocalHostname(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === 'metadata.google.internal' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::'
  ) {
    return true;
  }

  // IPv6 private/link-local/unique-local blocks
  if (host.includes(':')) {
    if (
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80') ||
      host.startsWith('::ffff:127.') ||
      host.startsWith('::ffff:10.') ||
      host.startsWith('::ffff:192.168.') ||
      host.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
  }

  // IPv4 literal checks
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

/**
 * Validates that DEEPSEEK_BASE_URL is a strict public HTTPS URL.
 * Rejects plain HTTP, embedded credentials, loopback, link-local, and private network hosts.
 */
export function validateDeepSeekBaseUrl(raw?: string | null): { valid: boolean; baseUrl: string; error?: string } {
  const trimmed = String(raw ?? '').trim() || DEFAULT_DEEPSEEK_BASE_URL;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, baseUrl: DEFAULT_DEEPSEEK_BASE_URL, error: 'DEEPSEEK_BASE_URL is not a valid URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, baseUrl: DEFAULT_DEEPSEEK_BASE_URL, error: 'DEEPSEEK_BASE_URL must use https://.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, baseUrl: DEFAULT_DEEPSEEK_BASE_URL, error: 'DEEPSEEK_BASE_URL must not contain credentials.' };
  }
  if (isPrivateOrLocalHostname(parsed.hostname)) {
    return {
      valid: false,
      baseUrl: DEFAULT_DEEPSEEK_BASE_URL,
      error: 'DEEPSEEK_BASE_URL must point to a public HTTPS host.',
    };
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return { valid: true, baseUrl: `${parsed.origin}${cleanPath}` };
}

export function normalizeDeepSeekChatUrl(baseUrl: string): string {
  const clean = baseUrl.replace(/\/+$/, '');
  if (clean.endsWith('/chat/completions')) return clean;
  if (clean.endsWith('/v1')) return `${clean}/chat/completions`;
  return `${clean}/chat/completions`;
}

/**
 * Resolves the effective HTTPS endpoint for DeepSeek-compatible requests.
 * If DEEPSEEK_BASE_URL is unset/default AND the user supplied an OpenRouter-style
 * key (sk-or-...) or provider-prefixed model (e.g. "deepseek/deepseek-v4.1-flash-1214"),
 * automatically routes to OpenRouter's public HTTPS endpoint.
 */
export function resolveDeepSeekEndpoint(params: {
  rawBaseUrl?: string | null;
  model?: string | null;
  apiKey?: string | null;
}): {
  valid: boolean;
  baseUrl: string;
  provider: 'OpenRouter' | 'DeepSeek' | 'Custom';
  isOpenRouter: boolean;
  error?: string;
} {
  const rawBase = String(params.rawBaseUrl ?? '').trim();
  const model = String(params.model ?? '').trim();
  const key = String(params.apiKey ?? '').trim();
  const looksLikeOpenRouterKey = key.startsWith('sk-or-');
  const looksLikeOpenRouterModel = model.includes('/');
  const baseIsUnsetOrDefaultDeepSeek =
    !rawBase || rawBase.replace(/\/+$/, '').toLowerCase() === DEFAULT_DEEPSEEK_BASE_URL;

  const effectiveRaw =
    baseIsUnsetOrDefaultDeepSeek && (looksLikeOpenRouterKey || looksLikeOpenRouterModel)
      ? OPENROUTER_BASE_URL
      : rawBase || DEFAULT_DEEPSEEK_BASE_URL;

  const checked = validateDeepSeekBaseUrl(effectiveRaw);
  if (!checked.valid) {
    return { valid: false, baseUrl: checked.baseUrl, provider: 'Custom', isOpenRouter: false, error: checked.error };
  }
  let host = '';
  try {
    host = new URL(checked.baseUrl).hostname.toLowerCase();
  } catch {
    host = '';
  }
  const isOpenRouter = host === 'openrouter.ai' || host.endsWith('.openrouter.ai');
  const provider: 'OpenRouter' | 'DeepSeek' | 'Custom' = isOpenRouter
    ? 'OpenRouter'
    : host === 'api.deepseek.com'
      ? 'DeepSeek'
      : 'Custom';
  return { valid: true, baseUrl: checked.baseUrl, provider, isOpenRouter };
}

export function sanitizeUpstreamErrorMessage(raw: string, apiKey: string): string {
  let clean = raw.replace(/\s+/g, ' ').trim();
  if (apiKey && apiKey.length >= 6) {
    clean = clean.split(apiKey).join('[redacted]');
  }
  clean = clean.replace(/sk-ant-[a-zA-Z0-9_-]{8,}/g, '[redacted]');
  clean = clean.replace(/sk-[a-zA-Z0-9_-]{8,}/g, '[redacted]');
  return cleanShortText(clean, 150, '');
}

function clampConfidence(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 50;
  return Math.max(0, Math.min(95, Math.round(n)));
}

function normalizeDirection(raw: unknown): DualAiDirection {
  const upper = String(raw ?? '').trim().toUpperCase();
  if (upper === 'UP' || upper === 'BUY' || upper === 'CALL' || upper === 'LONG') return 'UP';
  if (upper === 'DOWN' || upper === 'SELL' || upper === 'PUT' || upper === 'SHORT') return 'DOWN';
  return 'SKIP';
}

function cleanShortText(raw: unknown, maxLen: number, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed) return fallback;
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed;
}

export function parseStrictAiOpinion(
  rawText: string | undefined | null,
  meta: {
    provider: 'PRIMARY_BRAIN' | 'DEEPSEEK';
    labelEn: string;
    labelUr: string;
    model: string;
    latencyMs: number;
  }
): DualAiParticipantOpinion | null {
  if (!rawText || typeof rawText !== 'string') return null;
  let candidate = rawText.trim();
  // Strip optional markdown code fences
  const fenceMatch = candidate.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    candidate = fenceMatch[1].trim();
  }
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidate = candidate.slice(firstBrace, lastBrace + 1);
  }
  let parsed: Record<string, unknown>;
  try {
    const obj = JSON.parse(candidate);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    parsed = obj as Record<string, unknown>;
  } catch {
    return null;
  }

  const direction = normalizeDirection(parsed.direction);
  const riskFlags = Array.isArray(parsed.riskFlags)
    ? parsed.riskFlags
        .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
        .slice(0, 6)
        .map((f) => cleanShortText(f, 48, ''))
        .filter(Boolean)
    : [];

  return {
    provider: meta.provider,
    labelEn: meta.labelEn,
    labelUr: meta.labelUr,
    model: meta.model,
    configured: true,
    ok: true,
    latencyMs: meta.latencyMs,
    direction,
    confidence: clampConfidence(parsed.confidence),
    entryZone: cleanShortText(parsed.entryZone, 80, 'Wait for candle confirmation'),
    targetPips: cleanShortText(parsed.targetPips, 40, 'N/A'),
    stopLoss: cleanShortText(parsed.stopLoss, 40, 'N/A'),
    takeProfit: cleanShortText(parsed.takeProfit, 40, 'N/A'),
    entryTiming: cleanShortText(parsed.entryTiming, 80, 'Wait for next candle close'),
    reasonEn: cleanShortText(parsed.reasonEn, 240, 'Structure reviewed without clear edge.'),
    reasonUr: cleanShortText(parsed.reasonUr, 240, 'مارکیٹ اسٹرکچر کا جائزہ لیا گیا۔'),
    riskFlags,
  };
}

export function computeDualAiConsensus(params: {
  primary: DualAiParticipantOpinion;
  deepseek: DualAiParticipantOpinion;
  engineDirection: DualAiDirection;
  engineConfirmed: boolean;
  engineBlockReasonEn?: string;
  engineBlockReasonUr?: string;
}): DualAiConsensus {
  const { primary, deepseek, engineDirection, engineConfirmed, engineBlockReasonEn, engineBlockReasonUr } = params;
  const participants = [primary, deepseek];
  const active = participants.filter((o) => o.configured && o.ok);
  const debateLog: DualAiConsensus['debateLog'] = [];

  for (const p of participants) {
    if (p.ok) {
      debateLog.push({
        speaker: p.provider,
        textEn: `${p.direction} (${p.confidence}%) — ${p.reasonEn}`,
        textUr: `${p.direction} (${p.confidence}%) — ${p.reasonUr}`,
      });
    } else if (p.configured) {
      debateLog.push({
        speaker: p.provider,
        textEn: `Unavailable: ${p.error || 'upstream error'}`,
        textUr: `دستیاب نہیں: ${p.error || 'کنکشن میں مسئلہ'}`,
      });
    }
  }

  // Hard safety rule: never override an active engine block (trap, flat feed, closed market, chop)
  if (!engineConfirmed || engineDirection === 'SKIP') {
    const blockEn = engineBlockReasonEn || 'Primary market engine has no confirmed setup right now.';
    const blockUr = engineBlockReasonUr || 'مین انجن نے اس وقت کوئی کنفرم سیٹ اپ نہیں دیا۔';
    debateLog.push({
      speaker: 'DESK_ARBITRATOR',
      textEn: `RISK HOLD — ${blockEn}`,
      textUr: `رسک ہولڈ — ${blockUr}`,
    });
    return {
      verdict: 'RISK_HOLD',
      direction: 'SKIP',
      combinedConfidence: 0,
      agreeCount: 0,
      activeAiCount: active.length,
      headlineEn: 'RISK HOLD — Wait for Clean Setup',
      headlineUr: 'رسک ہولڈ — صاف سیٹ اپ کا انتظار کریں',
      summaryEn: blockEn,
      summaryUr: blockUr,
      debateLog,
    };
  }

  if (active.length === 0) {
    debateLog.push({
      speaker: 'DESK_ARBITRATOR',
      textEn: 'Neither live AI is connected right now. Using deterministic 43-book engine readout only.',
      textUr: 'اس وقت دونوں میں سے کوئی لائیو AI منسلک نہیں۔ صرف 43 کتابوں کے انجن کا ڈیٹا دکھایا جا رہا ہے۔',
    });
    return {
      verdict: 'UNAVAILABLE',
      direction: 'SKIP',
      combinedConfidence: 0,
      agreeCount: 0,
      activeAiCount: 0,
      headlineEn: 'Dual-AI Pending API Keys',
      headlineUr: 'دونوں AI کے لیے سیکرٹ کیز درکار ہیں',
      summaryEn: 'Add DEEPSEEK_API_KEY (and GEMINI_API_KEY) in Vercel Environment Variables (or Settings > Secrets).',
      summaryUr: 'لائیو Dual-AI کنفرمیشن کے لیے Vercel Environment Variables (یا Settings > Secrets) میں سیکرٹ کیز شامل کریں۔',
      debateLog,
    };
  }

  if (active.length === 1) {
    const only = active[0];
    const matchesEngine = only.direction === engineDirection;
    const verdict: DualAiVerdict = matchesEngine ? 'SINGLE_AI_ONLY' : 'DISAGREE_HOLD';
    const dirLabel = only.direction === 'UP' ? 'BUY' : only.direction === 'DOWN' ? 'SELL' : 'WAIT';
    const combinedConfidence = matchesEngine ? only.confidence : Math.min(45, only.confidence);
    debateLog.push({
      speaker: 'DESK_ARBITRATOR',
      textEn: matchesEngine
        ? `${only.labelEn} aligns with engine ${engineDirection}. Connect the second AI for dual confirmation.`
        : `${only.labelEn} says ${only.direction}, contradicting engine ${engineDirection}. Holding trade.`,
      textUr: matchesEngine
        ? `${only.labelUr} انجن کے ${dirLabel} سگنل سے متفق ہے۔ دوہری کنفرمیشن کے لیے دوسرا AI بھی منسلک کریں۔`
        : `${only.labelUr} نے ${only.direction} کہا جو انجن کے ${engineDirection} کے خلاف ہے، اس لیے انتظار کریں۔`,
    });
    return {
      verdict,
      direction: matchesEngine ? only.direction : 'SKIP',
      combinedConfidence,
      agreeCount: matchesEngine ? 1 : 0,
      activeAiCount: 1,
      headlineEn: matchesEngine
        ? `SINGLE AI READY — ${dirLabel} (${combinedConfidence}%)`
        : 'AI vs Engine Disagree — Hold',
      headlineUr: matchesEngine
        ? `ایک AI کنفرم — ${dirLabel} (${combinedConfidence}%)`
        : 'AI اور انجن میں اختلاف — انتظار کریں',
      summaryEn: matchesEngine
        ? `Only ${only.labelEn} is currently live; add DEEPSEEK_API_KEY in Vercel Environment Variables (or Settings > Secrets) for dual confirmation.`
        : `${only.labelEn} disagreed with the live engine direction, so trade is held for safety.`,
      summaryUr: matchesEngine
        ? `فی الحال صرف ${only.labelUr} لائیو ہے؛ مکمل دوہری کنفرمیشن کے لیے DEEPSEEK_API_KEY لگائیں۔`
        : `${only.labelUr} اور مین انجن ایک سمت میں نہیں ہیں، اس لیے ابھی ٹریڈ روکی گئی ہے۔`,
      debateLog,
    };
  }

  // Both live AIs returned valid opinions
  if (primary.direction === 'SKIP' || deepseek.direction === 'SKIP') {
    const skipper = primary.direction === 'SKIP' ? primary.labelEn : deepseek.labelEn;
    const skipperUr = primary.direction === 'SKIP' ? primary.labelUr : deepseek.labelUr;
    debateLog.push({
      speaker: 'DESK_ARBITRATOR',
      textEn: `${skipper} advised SKIP/WAIT. Holding trade until both AIs agree.`,
      textUr: `${skipperUr} نے انتظار کا مشورہ دیا ہے، اس لیے ٹریڈ روک دی گئی ہے۔`,
    });
    return {
      verdict: 'DISAGREE_HOLD',
      direction: 'SKIP',
      combinedConfidence: Math.round((primary.confidence + deepseek.confidence) / 2),
      agreeCount: 0,
      activeAiCount: 2,
      headlineEn: 'AI Caution — Wait for Alignment',
      headlineUr: 'AI احتیاط — دونوں کی رضامندی کا انتظار کریں',
      summaryEn: `${skipper} flagged uncertainty on this candle. Waiting protects against choppy entries.`,
      summaryUr: `${skipperUr} نے اس کینڈل پر خطرہ دیکھا ہے، اس لیے صاف موقع تک انتظار بہتر ہے۔`,
      debateLog,
    };
  }

  if (primary.direction !== deepseek.direction) {
    debateLog.push({
      speaker: 'DESK_ARBITRATOR',
      textEn: `SPLIT VOTE: Primary says ${primary.direction} vs DeepSeek says ${deepseek.direction}. Holding trade.`,
      textUr: `مختلف رائے: Primary نے ${primary.direction} اور DeepSeek نے ${deepseek.direction} کہا۔ ٹریڈ روک دی گئی۔`,
    });
    return {
      verdict: 'DISAGREE_HOLD',
      direction: 'SKIP',
      combinedConfidence: Math.min(48, Math.round(Math.abs(primary.confidence - deepseek.confidence) + 20)),
      agreeCount: 0,
      activeAiCount: 2,
      headlineEn: 'DISAGREE — HOLD (No Trade)',
      headlineUr: 'اختلاف رائے — ٹریڈ نہ لگائیں',
      summaryEn: `Primary Trading Brain says ${primary.direction} while DeepSeek says ${deepseek.direction}. Skipping conflicted setup.`,
      summaryUr: `Primary Brain کی رائے ${primary.direction} اور DeepSeek کی رائے ${deepseek.direction} ہے، اس لیے ٹریڈ نہ لگائیں۔`,
      debateLog,
    };
  }

  const agreedDir = primary.direction;
  if (agreedDir !== engineDirection) {
    debateLog.push({
      speaker: 'DESK_ARBITRATOR',
      textEn: `Both AIs picked ${agreedDir}, but live engine says ${engineDirection}. Holding for sync.`,
      textUr: `دونوں AI نے ${agreedDir} کہا مگر مین انجن ${engineDirection} کہہ رہا ہے۔ سنک ہونے تک انتظار کریں۔`,
    });
    return {
      verdict: 'DISAGREE_HOLD',
      direction: 'SKIP',
      combinedConfidence: 45,
      agreeCount: 2,
      activeAiCount: 2,
      headlineEn: 'WAIT — Syncing With Live Engine',
      headlineUr: 'انتظار — مین انجن کے ساتھ سنک ہو رہا ہے',
      summaryEn: `Both AIs agree on ${agreedDir}, waiting for live candle engine to confirm the same direction.`,
      summaryUr: `دونوں AI ${agreedDir} پر متفق ہیں، مین انجن کی تصدیق کا انتظار کریں۔`,
      debateLog,
    };
  }

  const avgConf = Math.round(primary.confidence * 0.5 + deepseek.confidence * 0.5);
  const dirLabel = agreedDir === 'UP' ? 'BUY' : 'SELL';
  debateLog.push({
    speaker: 'DESK_ARBITRATOR',
    textEn: `DUAL CONFIRMED ${dirLabel} (${avgConf}%) — Both AIs & live engine aligned. No trade is guaranteed; manage risk.`,
    textUr: `دوہری کنفرمیشن ${dirLabel} (${avgConf}%) — دونوں AI اور مین انجن متفق ہیں۔ رسک مینجمنٹ لازمی رکھیں۔`,
  });
  return {
    verdict: 'DUAL_CONFIRMED',
    direction: agreedDir,
    combinedConfidence: avgConf,
    agreeCount: 2,
    activeAiCount: 2,
    headlineEn: `DUAL CONFIRMED — ${dirLabel} (${avgConf}%)`,
    headlineUr: `دونوں AI کنفرم — ${dirLabel} (${avgConf}%)`,
    summaryEn: `Primary Trading Brain (${primary.confidence}%) and DeepSeek (${deepseek.confidence}%) both align on ${dirLabel} with the live 43-book engine.`,
    summaryUr: `Primary Brain (${primary.confidence}%) اور DeepSeek (${deepseek.confidence}%) دونوں مین انجن کے ساتھ ${dirLabel} پر متفق ہیں۔`,
    debateLog,
  };
}

export function getDualAiStatus(): DualAiStatus {
  const primaryAiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const deepseekKey = process.env.DEEPSEEK_API_KEY?.trim() || '';
  const rawModel = String(process.env.DEEPSEEK_MODEL ?? '').trim() || DEFAULT_DEEPSEEK_MODEL;
  const deepseekModel = ALLOWED_DEEPSEEK_MODELS.test(rawModel) ? rawModel : DEFAULT_DEEPSEEK_MODEL;
  const resolved = resolveDeepSeekEndpoint({
    rawBaseUrl: process.env.DEEPSEEK_BASE_URL,
    model: deepseekModel,
    apiKey: deepseekKey,
  });

  return {
    primaryAiConfigured,
    primaryModel: DEFAULT_PRIMARY_MODEL,
    deepseekConfigured: Boolean(deepseekKey) && resolved.valid,
    deepseekModel,
    deepseekProvider: resolved.provider,
    deepseekEndpointValid: resolved.valid,
    brainBooksCount: TRADING_BOOKS.length,
  };
}

function buildCompactMarketPrompt(params: {
  symbol: string;
  timeframe: string;
  expirySeconds: number;
  isOtcMode: boolean;
  currentPrice: number;
  candles: Candle[];
  livePattern: LivePatternReadout | null;
  marketIntelligence: MarketIntelligenceReport | null;
}): string {
  const recent = params.candles.slice(-16).map((c) => ({
    o: Number(c.open.toFixed(5)),
    h: Number(c.high.toFixed(5)),
    l: Number(c.low.toFixed(5)),
    c: Number(c.close.toFixed(5)),
  }));
  const lp = params.livePattern;
  const intel = params.marketIntelligence;
  const topBooks = TRADING_BOOKS.slice(0, 8).map((b) => b.title).join('; ');

  const summary = {
    symbol: params.symbol,
    marketMode: params.isOtcMode ? 'OTC' : 'FOREX_GOLD_CRYPTO',
    timeframe: params.timeframe,
    expirySeconds: params.expirySeconds,
    currentPrice: params.currentPrice,
    enginePattern: lp
      ? {
          direction: lp.direction,
          confirmed: lp.confirmed,
          patternName: lp.patternName,
          confidence: lp.confidence,
          status: lp.tradeVerdictStatus,
          reasonEn: lp.reasonEn,
          htfTrend: lp.htfTrend ?? null,
          trapWarning: lp.smartMoneyTrap?.activeTrap ? lp.smartMoneyTrap.activeTrap.titleEn : null,
          buyerPressurePct: lp.smartMoneyTrap?.buyerPressurePct ?? null,
          sellerPressurePct: lp.smartMoneyTrap?.sellerPressurePct ?? null,
          buyerZone: lp.smartMoneyTrap?.buyerZone
            ? { low: lp.smartMoneyTrap.buyerZone.low, high: lp.smartMoneyTrap.buyerZone.high }
            : null,
          sellerZone: lp.smartMoneyTrap?.sellerZone
            ? { low: lp.smartMoneyTrap.sellerZone.low, high: lp.smartMoneyTrap.sellerZone.high }
            : null,
          tradeSetup: lp.tradeSetup ?? null,
          tradePlan: lp.tradePlan
            ? { slPips: lp.tradePlan.slPips, tp1Pips: lp.tradePlan.tp1Pips, tp2Pips: lp.tradePlan.tp2Pips }
            : null,
        }
      : null,
    macroBias:
      !params.isOtcMode && intel
        ? {
            sentiment: intel.sentimentLabel,
            bias: intel.newsBias,
            consensus: intel.consensusDirection,
            newsFreezeActive: Boolean(intel.newsFreezeActive),
            nextHighImpactEvent: intel.nextHighImpactEvent?.title ?? null,
          }
        : 'OTC_INDEPENDENT',
    recentCandlesOHLC: recent,
    knowledgeBase: `${TRADING_BOOKS.length} institutional trading books (incl. ${topBooks})`,
  };

  return [
    'Evaluate this live trading setup honestly and concisely.',
    'Rules: Respect traps, flat/choppy feeds, stretched candles, and key support/resistance zones.',
    'If the setup is unclear or risky, return direction "SKIP". Never exaggerate confidence (cap 95).',
    'Provide realistic targetPips, stopLoss, takeProfit, entryZone, entryTiming, plus short reasonEn and reasonUr.',
    `MARKET_SNAPSHOT_JSON=${JSON.stringify(summary)}`,
  ].join('\n');
}

const SYSTEM_INSTRUCTION =
  'You are an institutional market analyst inside the Dual-AI Trading Desk. ' +
  'Analyze structure, liquidity zones, momentum, and trap risk using the provided live OHLC candles and engine snapshot. ' +
  'Respond strictly with a single valid JSON object matching the requested schema. No markdown fences or extra prose.';

let sharedPrimaryAi: GoogleGenAI | null = null;
function getPrimaryAiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  if (!sharedPrimaryAi) {
    sharedPrimaryAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedPrimaryAi;
}

async function queryPrimaryBrain(prompt: string): Promise<DualAiParticipantOpinion> {
  const started = Date.now();
  const client = getPrimaryAiClient();
  const baseMeta = {
    provider: 'PRIMARY_BRAIN' as const,
    labelEn: 'Primary Trading Brain',
    labelUr: 'پرائمری ٹریڈنگ برین',
    model: DEFAULT_PRIMARY_MODEL,
  };
  if (!client) {
    return {
      ...baseMeta,
      configured: false,
      ok: false,
      latencyMs: 0,
      direction: 'SKIP',
      confidence: 0,
      entryZone: '—',
      targetPips: '—',
      stopLoss: '—',
      takeProfit: '—',
      entryTiming: '—',
      reasonEn: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      reasonUr: 'Settings > Secrets میں GEMINI_API_KEY موجود نہیں ہے۔',
      riskFlags: ['KEY_MISSING'],
      error: 'GEMINI_API_KEY not set',
    };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const call = client.interactions.create({
      model: DEFAULT_PRIMARY_MODEL,
      input: prompt,
      system_instruction: SYSTEM_INSTRUCTION,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: OPINION_JSON_SCHEMA,
      },
      store: false,
    });
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Primary AI timeout (12s)')), AI_REQUEST_TIMEOUT_MS);
    });
    const interaction = await Promise.race([call, timeout]);
    const latencyMs = Date.now() - started;
    const parsed = parseStrictAiOpinion(interaction?.output_text, { ...baseMeta, latencyMs });
    if (!parsed) {
      return {
        ...baseMeta,
        configured: true,
        ok: false,
        latencyMs,
        direction: 'SKIP',
        confidence: 0,
        entryZone: '—',
        targetPips: '—',
        stopLoss: '—',
        takeProfit: '—',
        entryTiming: '—',
        reasonEn: 'Primary AI returned an unreadable response.',
        reasonUr: 'پرائمری AI کا جواب صحیح فارمیٹ میں نہیں آیا۔',
        riskFlags: ['PARSE_ERROR'],
        error: 'Invalid JSON response from Primary AI',
      };
    }
    return parsed;
  } catch (err) {
    const latencyMs = Date.now() - started;
    const msg = err instanceof Error ? err.message : 'Primary AI request failed';
    return {
      ...baseMeta,
      configured: true,
      ok: false,
      latencyMs,
      direction: 'SKIP',
      confidence: 0,
      entryZone: '—',
      targetPips: '—',
      stopLoss: '—',
      takeProfit: '—',
      entryTiming: '—',
      reasonEn: `Primary AI error: ${cleanShortText(msg, 120, 'request failed')}`,
      reasonUr: 'پرائمری AI سے رابطہ نہیں ہو سکا۔',
      riskFlags: ['UPSTREAM_ERROR'],
      error: cleanShortText(msg, 140, 'Primary AI error'),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function queryDeepSeek(prompt: string): Promise<DualAiParticipantOpinion> {
  const started = Date.now();
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim() || '';
  const rawModel = String(process.env.DEEPSEEK_MODEL ?? '').trim() || DEFAULT_DEEPSEEK_MODEL;
  const model = ALLOWED_DEEPSEEK_MODELS.test(rawModel) ? rawModel : DEFAULT_DEEPSEEK_MODEL;
  const urlCheck = resolveDeepSeekEndpoint({
    rawBaseUrl: process.env.DEEPSEEK_BASE_URL,
    model,
    apiKey,
  });

  const baseMeta = {
    provider: 'DEEPSEEK' as const,
    labelEn: urlCheck.isOpenRouter ? 'DeepSeek (OpenRouter)' : 'DeepSeek Reasoner',
    labelUr: urlCheck.isOpenRouter ? 'ڈیپ سیک (OpenRouter)' : 'ڈیپ سیک ریزنر',
    model,
  };

  if (!apiKey) {
    return {
      ...baseMeta,
      configured: false,
      ok: false,
      latencyMs: 0,
      direction: 'SKIP',
      confidence: 0,
      entryZone: '—',
      targetPips: '—',
      stopLoss: '—',
      takeProfit: '—',
      entryTiming: '—',
      reasonEn: 'Add DEEPSEEK_API_KEY in Vercel Environment Variables (or Settings > Secrets) to enable live DeepSeek cross-confirmation.',
      reasonUr: 'لائیو ڈیپ سیک کنفرمیشن کے لیے Vercel Environment Variables (یا Settings > Secrets) میں DEEPSEEK_API_KEY لگائیں۔',
      riskFlags: ['KEY_MISSING'],
      error: 'DEEPSEEK_API_KEY not set',
    };
  }

  if (!urlCheck.valid) {
    return {
      ...baseMeta,
      configured: false,
      ok: false,
      latencyMs: 0,
      direction: 'SKIP',
      confidence: 0,
      entryZone: '—',
      targetPips: '—',
      stopLoss: '—',
      takeProfit: '—',
      entryTiming: '—',
      reasonEn: urlCheck.error || 'Invalid DeepSeek endpoint URL.',
      reasonUr: 'DEEPSEEK_BASE_URL درست HTTPS ایڈریس نہیں ہے۔',
      riskFlags: ['CONFIG_ERROR'],
      error: urlCheck.error || 'Invalid endpoint',
    };
  }

  const endpoint = normalizeDeepSeekChatUrl(urlCheck.baseUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS);

  const reqHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (urlCheck.isOpenRouter) {
    reqHeaders['HTTP-Referer'] = 'https://ab-bot-by-abubakar.app';
    reqHeaders['X-Title'] = 'AB Bot by Abubakar';
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: reqHeaders,
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        temperature: 0.15,
        max_tokens: 450,
        messages: [
          {
            role: 'system',
            content:
              `${SYSTEM_INSTRUCTION} Required JSON keys: ` +
              'direction ("UP"|"DOWN"|"SKIP"), confidence (0-95), entryZone, targetPips, stopLoss, takeProfit, entryTiming, reasonEn, reasonUr, riskFlags (string[]).',
          },
          { role: 'user', content: prompt },
        ],
      }),
    });

    const latencyMs = Date.now() - started;
    if (!response.ok) {
      let upstreamMsg = '';
      try {
        const errJson = (await response.json()) as { error?: { message?: string } | string; message?: string };
        const rawErr =
          typeof errJson?.error === 'string'
            ? errJson.error
            : typeof errJson?.error?.message === 'string'
              ? errJson.error.message
              : typeof errJson?.message === 'string'
                ? errJson.message
                : '';
        upstreamMsg = rawErr ? sanitizeUpstreamErrorMessage(rawErr, apiKey) : '';
      } catch {
        upstreamMsg = '';
      }
      const configFixNote =
        urlCheck.provider === 'Custom' || model.includes('/')
          ? ' For official DeepSeek use DEEPSEEK_BASE_URL=https://api.deepseek.com and DEEPSEEK_MODEL=deepseek-chat.'
          : '';
      const baseHint =
        response.status === 401 || response.status === 403
          ? `${urlCheck.provider} API key rejected (${response.status}) — check DEEPSEEK_API_KEY, DEEPSEEK_BASE_URL & DEEPSEEK_MODEL in Vercel Environment Variables / Settings > Secrets.${configFixNote}`
          : response.status === 402
            ? `${urlCheck.provider} account balance/credits required.`
            : response.status === 404
              ? `${urlCheck.provider} model/endpoint not found (${model}).`
              : response.status === 429
                ? `${urlCheck.provider} rate limit reached — retry shortly.`
                : `${urlCheck.provider} HTTP ${response.status}`;
      const hint = upstreamMsg ? `${baseHint} [${upstreamMsg}]` : baseHint;
      return {
        ...baseMeta,
        configured: true,
        ok: false,
        latencyMs,
        direction: 'SKIP',
        confidence: 0,
        entryZone: '—',
        targetPips: '—',
        stopLoss: '—',
        takeProfit: '—',
        entryTiming: '—',
        reasonEn: hint,
        reasonUr:
          response.status === 401 || response.status === 403
            ? `${urlCheck.provider} کی API key ریجیکٹ ہوئی (${response.status})${upstreamMsg ? `: ${upstreamMsg}` : ''} — Vercel Environment Variables / Settings > Secrets میں درست DEEPSEEK_API_KEY, DEEPSEEK_BASE_URL=https://api.deepseek.com اور DEEPSEEK_MODEL=deepseek-chat لگائیں۔`
            : response.status === 429
              ? `${urlCheck.provider} کی رفتار کی حد پوری ہو گئی، کچھ دیر بعد کوشش کریں۔`
              : `${urlCheck.provider} سرور ایرر (${response.status})${upstreamMsg ? `: ${upstreamMsg}` : ''}`,
        riskFlags: ['UPSTREAM_ERROR'],
        error: hint,
      };
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload?.choices?.[0]?.message?.content;
    const parsed = parseStrictAiOpinion(content, { ...baseMeta, latencyMs });
    if (!parsed) {
      return {
        ...baseMeta,
        configured: true,
        ok: false,
        latencyMs,
        direction: 'SKIP',
        confidence: 0,
        entryZone: '—',
        targetPips: '—',
        stopLoss: '—',
        takeProfit: '—',
        entryTiming: '—',
        reasonEn: 'DeepSeek returned an unreadable JSON response.',
        reasonUr: 'DeepSeek کا جواب درست فارمیٹ میں نہیں آیا۔',
        riskFlags: ['PARSE_ERROR'],
        error: 'Invalid JSON response from DeepSeek',
      };
    }
    return parsed;
  } catch (err) {
    const latencyMs = Date.now() - started;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const msg = isAbort ? 'DeepSeek timeout (12s)' : err instanceof Error ? err.message : 'DeepSeek connection error';
    return {
      ...baseMeta,
      configured: true,
      ok: false,
      latencyMs,
      direction: 'SKIP',
      confidence: 0,
      entryZone: '—',
      targetPips: '—',
      stopLoss: '—',
      takeProfit: '—',
      entryTiming: '—',
      reasonEn: cleanShortText(msg, 120, 'DeepSeek error'),
      reasonUr: isAbort ? 'DeepSeek نے وقت پر جواب نہیں دیا۔' : 'DeepSeek سے رابطہ نہیں ہو سکا۔',
      riskFlags: ['NETWORK_ERROR'],
      error: cleanShortText(msg, 140, 'DeepSeek error'),
    };
  } finally {
    clearTimeout(timer);
  }
}

const debateCache = new Map<string, { expiresAt: number; result: DualAiDebateResult }>();
const debateInFlight = new Map<string, Promise<DualAiDebateResult>>();

export async function runDualAiDebate(params: {
  symbol: string;
  timeframe: string;
  expirySeconds: number;
  isOtcMode: boolean;
  candles: Candle[];
  currentPrice: number;
  livePattern: LivePatternReadout | null;
  marketIntelligence: MarketIntelligenceReport | null;
  forceRefresh?: boolean;
}): Promise<DualAiDebateResult> {
  const now = Date.now();
  const status = getDualAiStatus();
  const cacheKey = [
    params.symbol,
    params.timeframe,
    params.expirySeconds,
    params.isOtcMode ? 'OTC' : 'FX',
    params.livePattern?.direction ?? 'NONE',
    status.primaryAiConfigured ? '1' : '0',
    status.deepseekConfigured ? '1' : '0',
  ].join(':');

  if (!params.forceRefresh) {
    const hit = debateCache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      return { ...hit.result, cached: true };
    }
  }

  const inflight = debateInFlight.get(cacheKey);
  if (inflight) {
    return inflight;
  }

  const work = (async (): Promise<DualAiDebateResult> => {
    const startedAll = Date.now();
    const lp = params.livePattern;
    const engineDir: DualAiDirection =
      lp && (lp.direction === 'UP' || lp.direction === 'DOWN') ? lp.direction : 'SKIP';
    const engineConfirmed = Boolean(
      lp && lp.confirmed && (lp.direction === 'UP' || lp.direction === 'DOWN') && lp.tradeVerdictStatus !== 'WRONG_TRADE'
    );
    const engineBlockReasonEn = !lp
      ? 'No live candles or market currently closed.'
      : !engineConfirmed
        ? (lp.smartMoneyTrap?.activeTrap ? lp.smartMoneyTrap.activeTrap.titleEn : undefined) ||
          lp.reasonEn ||
          'Engine flagged wait/risk on this candle.'
        : undefined;
    const engineBlockReasonUr = !lp
      ? 'لائیو کینڈلز دستیاب نہیں یا مارکیٹ بند ہے۔'
      : !engineConfirmed
        ? (lp.smartMoneyTrap?.activeTrap ? lp.smartMoneyTrap.activeTrap.titleUr : undefined) ||
          lp.reasonUr ||
          'انجن نے اس کینڈل پر خطرہ یا انتظار دکھایا ہے۔'
        : undefined;

    const prompt = buildCompactMarketPrompt({
      symbol: params.symbol,
      timeframe: params.timeframe,
      expirySeconds: params.expirySeconds,
      isOtcMode: params.isOtcMode,
      currentPrice: params.currentPrice,
      candles: params.candles,
      livePattern: lp,
      marketIntelligence: params.marketIntelligence,
    });

    const [primary, deepseek] = await Promise.all([queryPrimaryBrain(prompt), queryDeepSeek(prompt)]);

    const consensus = computeDualAiConsensus({
      primary,
      deepseek,
      engineDirection: engineDir,
      engineConfirmed,
      engineBlockReasonEn,
      engineBlockReasonUr,
    });

    const result: DualAiDebateResult = {
      symbol: params.symbol,
      timeframe: params.timeframe,
      expirySeconds: params.expirySeconds,
      isOtcMode: params.isOtcMode,
      currentPrice: params.currentPrice,
      cached: false,
      evaluatedAt: Date.now(),
      totalLatencyMs: Date.now() - startedAll,
      status,
      primary,
      deepseek,
      consensus,
      engineContext: {
        direction: engineDir,
        confirmed: engineConfirmed,
        patternName: lp?.patternName || 'Scanning',
        confidence: lp?.confidence ?? 0,
        marketBias: params.isOtcMode
          ? 'OTC Independent'
          : params.marketIntelligence?.newsBias || 'NEUTRAL',
        trapWarning: lp?.smartMoneyTrap?.activeTrap ? lp.smartMoneyTrap.activeTrap.titleEn : undefined,
      },
    };

    const hasUpstreamFailure = (primary.configured && !primary.ok) || (deepseek.configured && !deepseek.ok);
    if (!hasUpstreamFailure) {
      if (debateCache.size >= MAX_DEBATE_CACHE_ENTRIES) {
        const oldestKey = debateCache.keys().next().value;
        if (oldestKey) debateCache.delete(oldestKey);
      }
      debateCache.set(cacheKey, { expiresAt: Date.now() + DEBATE_CACHE_TTL_MS, result });
    }
    return result;
  })();

  debateInFlight.set(cacheKey, work);
  try {
    return await work;
  } finally {
    debateInFlight.delete(cacheKey);
  }
}
