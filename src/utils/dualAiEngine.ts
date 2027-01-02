import { GoogleGenAI } from '@google/genai';
import type { Candle, MarketIntelligenceReport } from '../types/trading.ts';
import type { LivePatternReadout } from './patternEngine.ts';
import { TRADING_BOOKS } from '../data/tradingBooks.ts';

export type DualAiDirection = 'UP' | 'DOWN' | 'SKIP';

export type DualAiVerdict =
  | 'GEMINI_CONFIRMED'
  | 'DISAGREE_HOLD'
  | 'RISK_HOLD'
  | 'UNAVAILABLE';

export interface DualAiParticipantOpinion {
  provider: 'PRIMARY_BRAIN';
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
    speaker: 'PRIMARY_BRAIN' | 'DESK_ARBITRATOR';
    textEn: string;
    textUr: string;
  }>;
}

export interface DualAiStatus {
  primaryAiConfigured: boolean;
  primaryModel: string;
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
const AI_REQUEST_TIMEOUT_MS = 12_000;
const DEBATE_CACHE_TTL_MS = 20_000;
const MAX_DEBATE_CACHE_ENTRIES = 60;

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
    provider: 'PRIMARY_BRAIN';
    labelEn: string;
    labelUr: string;
    model: string;
    latencyMs: number;
  }
): DualAiParticipantOpinion | null {
  if (!rawText || typeof rawText !== 'string') return null;
  let candidate = rawText.trim();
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
        .slice(0, 5)
        .map((f) => cleanShortText(f, 40, ''))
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
    entryZone: cleanShortText(parsed.entryZone, 48, 'Market'),
    targetPips: cleanShortText(parsed.targetPips, 36, 'N/A'),
    stopLoss: cleanShortText(parsed.stopLoss, 36, 'N/A'),
    takeProfit: cleanShortText(parsed.takeProfit, 36, 'N/A'),
    entryTiming: cleanShortText(parsed.entryTiming, 60, direction === 'SKIP' ? 'WAIT' : 'Next candle open'),
    reasonEn: cleanShortText(parsed.reasonEn, 200, 'Live market structure evaluated.'),
    reasonUr: cleanShortText(parsed.reasonUr, 220, 'لائیو مارکیٹ اسٹرکچر کا تجزیہ مکمل۔'),
    riskFlags,
  };
}

export function computeDualAiConsensus(params: {
  primary: DualAiParticipantOpinion;
  engineDirection: DualAiDirection;
  engineConfirmed: boolean;
  engineBlockReasonEn?: string;
  engineBlockReasonUr?: string;
}): DualAiConsensus {
  const { primary, engineDirection, engineConfirmed, engineBlockReasonEn, engineBlockReasonUr } = params;
  const activeCount = primary.configured && primary.ok ? 1 : 0;
  const debateLog: DualAiConsensus['debateLog'] = [];

  if (primary.ok) {
    debateLog.push({
      speaker: 'PRIMARY_BRAIN',
      textEn: `${primary.direction} (${primary.confidence}%) — ${primary.reasonEn}`,
      textUr: `${primary.direction} (${primary.confidence}%) — ${primary.reasonUr}`,
    });
  } else if (primary.configured) {
    debateLog.push({
      speaker: 'PRIMARY_BRAIN',
      textEn: `Unavailable: ${primary.error || 'upstream error'}`,
      textUr: `دستیاب نہیں: ${primary.error || 'کنکشن میں مسئلہ'}`,
    });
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
      activeAiCount: activeCount,
      headlineEn: 'RISK HOLD — Wait for Clean Setup',
      headlineUr: 'رسک ہولڈ — صاف سیٹ اپ کا انتظار کریں',
      summaryEn: blockEn,
      summaryUr: blockUr,
      debateLog,
    };
  }

  if (activeCount === 0) {
    debateLog.push({
      speaker: 'DESK_ARBITRATOR',
      textEn: 'Gemini AI is not connected right now. Using deterministic 43-book engine readout only.',
      textUr: 'اس وقت جیمنائی AI منسلک نہیں۔ صرف 43 کتابوں کے انجن کا ڈیٹا دکھایا جا رہا ہے۔',
    });
    return {
      verdict: 'UNAVAILABLE',
      direction: 'SKIP',
      combinedConfidence: 0,
      agreeCount: 0,
      activeAiCount: 0,
      headlineEn: 'Gemini AI Pending Key',
      headlineUr: 'جیمنائی API کی درکار ہے',
      summaryEn: 'Add GEMINI_API_KEY in Vercel Environment Variables (or Settings > Secrets) to enable live AI confirmation.',
      summaryUr: 'لائیو AI کنفرمیشن کے لیے Vercel Environment Variables (یا Settings > Secrets) میں GEMINI_API_KEY شامل کریں۔',
      debateLog,
    };
  }

  if (primary.direction === 'SKIP') {
    debateLog.push({
      speaker: 'DESK_ARBITRATOR',
      textEn: 'Gemini advised SKIP/WAIT. Holding trade for cleaner price action.',
      textUr: 'جیمنائی نے انتظار کا مشورہ دیا ہے، اس لیے صاف سیٹ اپ تک رک جائیں۔',
    });
    return {
      verdict: 'DISAGREE_HOLD',
      direction: 'SKIP',
      combinedConfidence: primary.confidence,
      agreeCount: 0,
      activeAiCount: 1,
      headlineEn: 'AI Caution — Wait for Clean Entry',
      headlineUr: 'AI احتیاط — صاف انٹری کا انتظار کریں',
      summaryEn: 'Gemini flagged risk or uncertainty on this candle. Waiting protects against choppy entries.',
      summaryUr: 'جیمنائی نے اس کینڈل پر خطرہ دیکھا ہے، اس لیے صاف موقع تک انتظار بہتر ہے۔',
      debateLog,
    };
  }

  if (primary.direction !== engineDirection) {
    debateLog.push({
      speaker: 'DESK_ARBITRATOR',
      textEn: `Gemini says ${primary.direction}, contradicting engine ${engineDirection}. Holding trade.`,
      textUr: `جیمنائی نے ${primary.direction} کہا جو انجن کے ${engineDirection} کے خلاف ہے، اس لیے انتظار کریں۔`,
    });
    return {
      verdict: 'DISAGREE_HOLD',
      direction: 'SKIP',
      combinedConfidence: Math.min(45, primary.confidence),
      agreeCount: 0,
      activeAiCount: 1,
      headlineEn: 'AI vs Engine Disagree — Hold',
      headlineUr: 'AI اور انجن میں اختلاف — انتظار کریں',
      summaryEn: `Gemini disagreed with the live 43-book engine direction (${engineDirection}), so trade is held for safety.`,
      summaryUr: `جیمنائی اور مین انجن (${engineDirection}) ایک سمت میں نہیں ہیں، اس لیے ابھی ٹریڈ روکی گئی ہے۔`,
      debateLog,
    };
  }

  const dirLabel = primary.direction === 'UP' ? 'BUY' : 'SELL';
  debateLog.push({
    speaker: 'DESK_ARBITRATOR',
    textEn: `GEMINI CONFIRMED ${dirLabel} (${primary.confidence}%) — Live engine & 43 books aligned. No trade is guaranteed; manage risk.`,
    textUr: `جیمنائی کنفرم ${dirLabel} (${primary.confidence}%) — لائیو انجن اور 43 کتابیں متفق ہیں۔ رسک مینجمنٹ لازمی رکھیں۔`,
  });
  return {
    verdict: 'GEMINI_CONFIRMED',
    direction: primary.direction,
    combinedConfidence: primary.confidence,
    agreeCount: 1,
    activeAiCount: 1,
    headlineEn: `GEMINI CONFIRMED — ${dirLabel} (${primary.confidence}%)`,
    headlineUr: `جیمنائی کنفرم — ${dirLabel} (${primary.confidence}%)`,
    summaryEn: `Google Gemini (${primary.confidence}%) aligns on ${dirLabel} with the live 43-book engine and indicators.`,
    summaryUr: `گوگل جیمنائی (${primary.confidence}%) اور 43 کتابوں کا انجن دونوں ${dirLabel} پر متفق ہیں۔`,
    debateLog,
  };
}

export function getDualAiStatus(): DualAiStatus {
  const primaryAiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  return {
    primaryAiConfigured,
    primaryModel: DEFAULT_PRIMARY_MODEL,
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
          checksPassed: lp.checksPassed,
          totalChecks: lp.totalChecks,
          smartMoneyTrap: lp.smartMoneyTrap?.activeTrap
            ? {
                title: lp.smartMoneyTrap.activeTrap.titleEn,
              }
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
  'You are the Primary Trading Brain (Google Gemini) for an institutional trading desk. ' +
  'Analyze structure, liquidity zones, momentum, and trap risk using the provided live OHLC candles and 43-book engine snapshot. ' +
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
    labelEn: 'Primary Trading Brain (Gemini)',
    labelUr: 'پرائمری ٹریڈنگ برین (جیمنائی)',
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
      reasonEn: 'GEMINI_API_KEY is not configured in Vercel Environment Variables / Settings > Secrets.',
      reasonUr: 'Vercel Environment Variables / Settings > Secrets میں GEMINI_API_KEY موجود نہیں ہے۔',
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
      timer = setTimeout(() => reject(new Error('Gemini AI timeout (12s)')), AI_REQUEST_TIMEOUT_MS);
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
        reasonEn: 'Gemini AI returned an unreadable response.',
        reasonUr: 'جیمنائی AI کا جواب صحیح فارمیٹ میں نہیں آیا۔',
        riskFlags: ['PARSE_ERROR'],
        error: 'Invalid JSON response from Gemini AI',
      };
    }
    return parsed;
  } catch (err) {
    const latencyMs = Date.now() - started;
    const msg = err instanceof Error ? err.message : 'Gemini AI request failed';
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
      reasonEn: `Gemini AI error: ${cleanShortText(msg, 120, 'request failed')}`,
      reasonUr: 'جیمنائی AI سے رابطہ نہیں ہو سکا۔',
      riskFlags: ['UPSTREAM_ERROR'],
      error: cleanShortText(msg, 140, 'Gemini AI error'),
    };
  } finally {
    if (timer) clearTimeout(timer);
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

    const primary = await queryPrimaryBrain(prompt);

    const consensus = computeDualAiConsensus({
      primary,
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

    const hasUpstreamFailure = primary.configured && !primary.ok;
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
