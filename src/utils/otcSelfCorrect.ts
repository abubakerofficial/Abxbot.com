import type { Candle, TechnicalSummary, TradeDirection, TradeRecord } from '../types/trading.ts';

export const OTC_SELF_CORRECT_STORAGE_KEY = 'ab_bot_otc_self_correct_v1';

export type OtcLossReasonCode =
  | 'COUNTER_TREND'
  | 'CHASING_EXHAUSTION'
  | 'INTO_SR_WALL'
  | 'WHIPSAW_CHOP'
  | 'MOMENTUM_REVERSAL';

export interface OtcLessonEntry {
  tradeId: string;
  symbol: string;
  asset: string;
  patternName: string;
  direction: TradeDirection;
  entryPrice: number;
  exitPrice: number;
  reasonCode: OtcLossReasonCode;
  penaltyPct: number;
  lessonEn: string;
  lessonUr: string;
  recordedAt: number;
}

export interface OtcPatternPenalty {
  losses: number;
  wins: number;
  penaltyPct: number;
  lastReason: OtcLossReasonCode;
  updatedAt: number;
}

export interface OtcSelfCorrectionState {
  penalties: Record<string, OtcPatternPenalty>;
  lessons: OtcLessonEntry[];
}

export function createEmptyOtcSelfCorrectionState(): OtcSelfCorrectionState {
  return { penalties: {}, lessons: [] };
}

function penaltyKey(symbol: string, patternName: string): string {
  const sym = (symbol || 'UNKNOWN').toUpperCase();
  const pat = (patternName || 'Price Action Setup').trim().toLowerCase();
  return `${sym}::${pat}`;
}

/**
 * Diagnoses WHY a settled OTC trade lost using real candle structure,
 * EMA trend alignment, RSI exhaustion, S/R proximity, and recent chop.
 */
export function diagnoseOtcLoss(params: {
  trade: Pick<
    TradeRecord,
    'id' | 'symbol' | 'asset' | 'patternName' | 'direction' | 'entryPrice' | 'exitPrice'
  >;
  candles: Candle[];
  technical?: Partial<
    Pick<TechnicalSummary, 'rsi14' | 'ema9' | 'ema21' | 'supportLevel' | 'resistanceLevel'>
  > | null;
  nowMs?: number;
}): OtcLessonEntry {
  const { trade, candles, technical, nowMs = Date.now() } = params;
  const exitPrice = trade.exitPrice ?? trade.entryPrice;
  const dir = trade.direction;
  const rsi = technical?.rsi14;
  const ema9 = technical?.ema9;
  const ema21 = technical?.ema21;
  const support = technical?.supportLevel;
  const resist = technical?.resistanceLevel;

  const recent = candles.slice(-8);
  let flips = 0;
  for (let i = 1; i < recent.length; i++) {
    const prevUp = recent[i - 1].close >= recent[i - 1].open;
    const currUp = recent[i].close >= recent[i].open;
    if (prevUp !== currUp) flips++;
  }

  let reasonCode: OtcLossReasonCode = 'MOMENTUM_REVERSAL';
  let lessonEn = '';
  let lessonUr = '';

  const span =
    typeof support === 'number' && typeof resist === 'number' && resist > support
      ? resist - support
      : 0;
  const nearResist =
    span > 0 && typeof resist === 'number' && Math.abs(resist - trade.entryPrice) <= span * 0.14;
  const nearSupport =
    span > 0 && typeof support === 'number' && Math.abs(trade.entryPrice - support) <= span * 0.14;

  if (
    typeof rsi === 'number' &&
    ((dir === 'UP' && rsi >= 68) || (dir === 'DOWN' && rsi <= 32))
  ) {
    reasonCode = 'CHASING_EXHAUSTION';
    lessonEn =
      dir === 'UP'
        ? `Lost because BUY chased overbought RSI (${rsi.toFixed(0)}) — auto-raised conviction guard so bot waits for pullback.`
        : `Lost because SELL chased oversold RSI (${rsi.toFixed(0)}) — auto-raised conviction guard so bot waits for bounce.`;
    lessonUr =
      dir === 'UP'
        ? `غلطی کی وجہ: اوورباٹ RSI (${rsi.toFixed(0)}) پر UP ٹریڈ لی گئی — بوٹ نے خود فلٹر سخت کر دیا، اب پُل بیک کا انتظار کرے گا۔`
        : `غلطی کی وجہ: اوورسولڈ RSI (${rsi.toFixed(0)}) پر DOWN ٹریڈ لی گئی — بوٹ نے خود فلٹر سخت کر دیا، اب باؤنس کا انتظار کرے گا۔`;
  } else if ((dir === 'UP' && nearResist) || (dir === 'DOWN' && nearSupport)) {
    reasonCode = 'INTO_SR_WALL';
    lessonEn =
      dir === 'UP'
        ? 'Lost because BUY entered directly into a Resistance wall — bot now demands stronger breakout confirmation.'
        : 'Lost because SELL entered directly into a Support floor — bot now demands stronger breakdown confirmation.';
    lessonUr =
      dir === 'UP'
        ? 'غلطی کی وجہ: رزسٹنس دیوار کے بالکل قریب UP انٹری لی گئی — بوٹ اب بریک آؤٹ کنفرمیشن سخت مانگے گا۔'
        : 'غلطی کی وجہ: سپورٹ فلور کے بالکل قریب DOWN انٹری لی گئی — بوٹ اب بریک ڈاؤن کنفرمیشن سخت مانگے گا۔';
  } else if (
    typeof ema9 === 'number' &&
    typeof ema21 === 'number' &&
    ((dir === 'UP' && ema9 < ema21) || (dir === 'DOWN' && ema9 > ema21))
  ) {
    reasonCode = 'COUNTER_TREND';
    lessonEn = `Lost due to counter-trend ${dir === 'UP' ? 'BUY' : 'SELL'} against EMA 9/21 trend — bot tightened trend-alignment filter on ${trade.asset}.`;
    lessonUr = `غلطی کی وجہ: EMA 9/21 ٹرینڈ کے خلاف ${dir === 'UP' ? 'UP' : 'DOWN'} ٹریڈ لگی — بوٹ نے ${trade.asset} پر ٹرینڈ فلٹر مزید سخت کر دیا۔`;
  } else if (recent.length >= 6 && flips >= 4) {
    reasonCode = 'WHIPSAW_CHOP';
    lessonEn = `Lost in choppy back-and-forth OTC candles (${flips} color flips) — bot raised minimum score on ${trade.asset} to skip noise.`;
    lessonUr = `غلطی کی وجہ: مارکیٹ میں تیز اُلٹ پھیر (${flips} بار رنگ بدلا) — بوٹ نے ${trade.asset} پر شور والی کینڈلز سے بچنے کے لیے فلٹر بڑھا دیا۔`;
  } else {
    lessonEn = `Short-term OTC reversal hit ${trade.patternName || 'this setup'} — bot automatically raised conviction bar on ${trade.asset} before re-entering.`;
    lessonUr = `${trade.patternName || 'اس سیٹ اپ'} پر اچانک ریورسل آیا — بوٹ نے خود بخود ${trade.asset} پر اگلی ٹریڈ کا معیار بڑھا دیا۔`;
  }

  return {
    tradeId: trade.id,
    symbol: trade.symbol,
    asset: trade.asset,
    patternName: trade.patternName || 'Price Action Setup',
    direction: dir,
    entryPrice: trade.entryPrice,
    exitPrice,
    reasonCode,
    penaltyPct: 6,
    lessonEn,
    lessonUr,
    recordedAt: nowMs,
  };
}

export function recordOtcOutcome(
  state: OtcSelfCorrectionState,
  outcome: 'PROFIT' | 'LOSS' | 'TIE',
  lessonOrMeta:
    | OtcLessonEntry
    | { symbol: string; patternName: string; nowMs?: number }
): OtcSelfCorrectionState {
  if (outcome === 'TIE') return state;
  const key = penaltyKey(lessonOrMeta.symbol, lessonOrMeta.patternName);
  const existing = state.penalties[key] ?? {
    losses: 0,
    wins: 0,
    penaltyPct: 0,
    lastReason: 'MOMENTUM_REVERSAL' as OtcLossReasonCode,
    updatedAt: 0,
  };

  if (outcome === 'LOSS' && 'reasonCode' in lessonOrMeta) {
    const nextPenalty = Math.min(18, existing.penaltyPct + 6);
    const updatedLesson: OtcLessonEntry = { ...lessonOrMeta, penaltyPct: nextPenalty };
    return {
      penalties: {
        ...state.penalties,
        [key]: {
          losses: existing.losses + 1,
          wins: existing.wins,
          penaltyPct: nextPenalty,
          lastReason: lessonOrMeta.reasonCode,
          updatedAt: lessonOrMeta.recordedAt,
        },
      },
      lessons: [
        updatedLesson,
        ...state.lessons.filter((l) => l.tradeId !== updatedLesson.tradeId),
      ].slice(0, 20),
    };
  }

  // PROFIT relaxes penalty gradually back toward baseline so good setups resume
  if (outcome === 'PROFIT') {
    const nextPenalty = Math.max(0, existing.penaltyPct - 4);
    return {
      penalties: {
        ...state.penalties,
        [key]: {
          ...existing,
          wins: existing.wins + 1,
          penaltyPct: nextPenalty,
          updatedAt: 'recordedAt' in lessonOrMeta ? lessonOrMeta.recordedAt : lessonOrMeta.nowMs ?? Date.now(),
        },
      },
      lessons: state.lessons,
    };
  }

  return state;
}

export function getOtcSelfCorrectionPenalty(
  state: OtcSelfCorrectionState,
  symbol: string,
  patternName: string
): number {
  const key = penaltyKey(symbol, patternName);
  return state.penalties[key]?.penaltyPct ?? 0;
}

export function getLatestOtcLessonForSymbol(
  state: OtcSelfCorrectionState,
  symbol: string
): OtcLessonEntry | null {
  const upper = (symbol || '').toUpperCase();
  const specific = state.lessons.find((l) => l.symbol.toUpperCase() === upper);
  return specific ?? state.lessons[0] ?? null;
}

export function loadOtcSelfCorrectionState(): OtcSelfCorrectionState {
  if (typeof window === 'undefined') return createEmptyOtcSelfCorrectionState();
  try {
    const raw = localStorage.getItem(OTC_SELF_CORRECT_STORAGE_KEY);
    if (!raw) return createEmptyOtcSelfCorrectionState();
    const parsed = JSON.parse(raw) as Partial<OtcSelfCorrectionState>;
    if (!parsed || typeof parsed !== 'object') return createEmptyOtcSelfCorrectionState();
    return {
      penalties: parsed.penalties && typeof parsed.penalties === 'object' ? parsed.penalties : {},
      lessons: Array.isArray(parsed.lessons) ? parsed.lessons.slice(0, 20) : [],
    };
  } catch {
    return createEmptyOtcSelfCorrectionState();
  }
}

export function saveOtcSelfCorrectionState(state: OtcSelfCorrectionState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(OTC_SELF_CORRECT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}
