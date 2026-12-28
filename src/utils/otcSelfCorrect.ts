import type { Candle, TechnicalSummary, TradeDirection, TradeRecord } from '../types/trading.ts';

export const OTC_SELF_CORRECT_STORAGE_KEY = 'ab_bot_otc_self_correct_v2';
export const OTC_PATTERN_ROTATE_COOLDOWN_MS = 15 * 60_000; // 15 min strategy rotation after 2 consecutive losses on same pattern
export const OTC_PATTERN_COOLDOWN_MS = 30 * 60_000; // 30 min cooldown after 3+ consecutive losses on same pattern
export const OTC_PAIR_COOLDOWN_MS = 15 * 60_000; // 15 min cooldown after 3+ consecutive losses on same pair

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
  strengthenLevel?: 1 | 2 | 3;
  lessonEn: string;
  lessonUr: string;
  recordedAt: number;
  deviceCount?: number;
}

export interface OtcPatternPenalty {
  losses: number;
  wins: number;
  consecutiveLosses?: number;
  penaltyPct: number;
  cooldownUntilMs?: number;
  lastReason: OtcLossReasonCode;
  updatedAt: number;
}

export interface OtcPairPenalty {
  losses: number;
  wins: number;
  consecutiveLosses: number;
  penaltyPct: number;
  cooldownUntilMs: number;
  updatedAt: number;
}

export interface OtcSelfCorrectionState {
  penalties: Record<string, OtcPatternPenalty>;
  pairStats?: Record<string, OtcPairPenalty>;
  lessons: OtcLessonEntry[];
  recordedTradeIds?: string[];
  totalWins?: number;
  totalLosses?: number;
  updatedAt?: number;
}

export interface OtcLearningGuardDecision {
  allowed: boolean;
  penaltyPct: number;
  effectiveConfidence: number;
  consecutiveLosses: number;
  cooldownRemainingSec: number;
  strengthenLevel: 0 | 1 | 2 | 3;
  minRequiredConfidence: number;
  reasonEn: string;
  reasonUr: string;
}

export interface OtcLearningSummary {
  totalWins: number;
  totalLosses: number;
  activeGuards: number;
  activeCooldowns: number;
  maxLevel: 0 | 1 | 2 | 3;
  updatedAt: number;
}

export function createEmptyOtcSelfCorrectionState(): OtcSelfCorrectionState {
  return {
    penalties: {},
    pairStats: {},
    lessons: [],
    recordedTradeIds: [],
    totalWins: 0,
    totalLosses: 0,
    updatedAt: 0,
  };
}

function penaltyKey(symbol: string, patternName: string): string {
  const sym = (symbol || 'UNKNOWN').toUpperCase();
  const pat = (patternName || 'Price Action Setup').trim().toLowerCase();
  return `${sym}::${pat}`;
}

function computeStrengthenLevel(consecutiveLosses: number): 0 | 1 | 2 | 3 {
  if (consecutiveLosses >= 3) return 3;
  if (consecutiveLosses === 2) return 2;
  if (consecutiveLosses === 1) return 1;
  return 0;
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
    penaltyPct: 8,
    strengthenLevel: 1,
    lessonEn,
    lessonUr,
    recordedAt: nowMs,
  };
}

/**
 * Escalating shared OTC learning update:
 * - 1st consecutive loss: +8% pattern penalty (+4% pair) — Level 1 (>=76% guard)
 * - 2nd consecutive loss: +15% pattern penalty (+10% pair) + 15m pattern rotation block — Level 2 (>=82% guard)
 * - 3rd+ consecutive loss: +22% pattern penalty (cap 28%) + 30m pattern cooldown & 15m pair cooldown — Level 3 (>=86% guard)
 * - PROFIT resets consecutive losses and gradually relaxes penalty (-4% pattern / -3% pair).
 */
export function recordOtcOutcome(
  state: OtcSelfCorrectionState,
  outcome: 'PROFIT' | 'LOSS' | 'TIE',
  lessonOrMeta:
    | OtcLessonEntry
    | { symbol: string; patternName: string; tradeId?: string; nowMs?: number }
): OtcSelfCorrectionState {
  if (outcome === 'TIE') return state;

  const tradeId = 'tradeId' in lessonOrMeta ? lessonOrMeta.tradeId : undefined;
  const recordedIds = state.recordedTradeIds ?? [];
  if (tradeId && recordedIds.includes(tradeId)) {
    return state;
  }

  const symbolUpper = (lessonOrMeta.symbol || 'UNKNOWN').toUpperCase();
  const key = penaltyKey(symbolUpper, lessonOrMeta.patternName);
  const nowMs =
    'recordedAt' in lessonOrMeta
      ? lessonOrMeta.recordedAt
      : lessonOrMeta.nowMs ?? Date.now();

  const existing: OtcPatternPenalty = state.penalties[key] ?? {
    losses: 0,
    wins: 0,
    consecutiveLosses: 0,
    penaltyPct: 0,
    cooldownUntilMs: 0,
    lastReason: 'MOMENTUM_REVERSAL',
    updatedAt: 0,
  };

  const pairStatsMap = state.pairStats ?? {};
  const existingPair: OtcPairPenalty = pairStatsMap[symbolUpper] ?? {
    losses: 0,
    wins: 0,
    consecutiveLosses: 0,
    penaltyPct: 0,
    cooldownUntilMs: 0,
    updatedAt: 0,
  };

  const nextRecordedIds = tradeId
    ? [tradeId, ...recordedIds.filter((id) => id !== tradeId)].slice(0, 120)
    : recordedIds;

  if (outcome === 'LOSS' && 'reasonCode' in lessonOrMeta) {
    const nextConsec = (existing.consecutiveLosses ?? 0) + 1;
    const level = computeStrengthenLevel(nextConsec);
    const nextPenalty =
      nextConsec === 1
        ? Math.min(28, Math.max(8, existing.penaltyPct + 8))
        : nextConsec === 2
          ? Math.min(28, Math.max(15, existing.penaltyPct + 7))
          : Math.min(28, Math.max(22, existing.penaltyPct + 8));

    const nextCooldown =
      nextConsec >= 3
        ? Math.max(existing.cooldownUntilMs ?? 0, nowMs + OTC_PATTERN_COOLDOWN_MS)
        : nextConsec === 2
          ? Math.max(existing.cooldownUntilMs ?? 0, nowMs + OTC_PATTERN_ROTATE_COOLDOWN_MS)
          : existing.cooldownUntilMs ?? 0;

    const nextPairConsec = existingPair.consecutiveLosses + 1;
    const nextPairPenalty =
      nextPairConsec === 1
        ? Math.min(20, Math.max(4, existingPair.penaltyPct + 4))
        : nextPairConsec === 2
          ? Math.min(20, Math.max(10, existingPair.penaltyPct + 6))
          : Math.min(20, Math.max(16, existingPair.penaltyPct + 6));
    const nextPairCooldown =
      nextPairConsec >= 3
        ? Math.max(existingPair.cooldownUntilMs, nowMs + OTC_PAIR_COOLDOWN_MS)
        : existingPair.cooldownUntilMs;

    const levelTagEn =
      level === 3
        ? ' [LVL 3: 30m pattern & 15m pair cooldown — switching setup]'
        : level === 2
          ? ' [LVL 2: strategy rotated — 15m block on losing pattern]'
          : ' [LVL 1: stricter >=76% guard active]';
    const levelTagUr =
      level === 3
        ? ' [لیول 3: 30 منٹ پیٹرن اور 15 منٹ پیئر کول ڈاؤن — نئی سٹریٹجی]'
        : level === 2
          ? ' [لیول 2: سٹریٹجی تبدیل — لاس پیٹرن 15 منٹ کے لیے بلاک]'
          : ' [لیول 1: سخت >=76% گارڈ آن]';

    const baseEn = lessonOrMeta.lessonEn.replace(/\s*\[LVL \d:[^\]]*\]$/, '');
    const baseUr = lessonOrMeta.lessonUr.replace(/\s*\[لیول \d:[^\]]*\]$/, '');

    const updatedLesson: OtcLessonEntry = {
      ...lessonOrMeta,
      penaltyPct: nextPenalty,
      strengthenLevel: level === 0 ? 1 : level,
      lessonEn: `${baseEn}${levelTagEn}`,
      lessonUr: `${baseUr}${levelTagUr}`,
      recordedAt: nowMs,
    };

    return {
      penalties: {
        ...state.penalties,
        [key]: {
          losses: existing.losses + 1,
          wins: existing.wins,
          consecutiveLosses: nextConsec,
          penaltyPct: nextPenalty,
          cooldownUntilMs: nextCooldown,
          lastReason: lessonOrMeta.reasonCode,
          updatedAt: nowMs,
        },
      },
      pairStats: {
        ...pairStatsMap,
        [symbolUpper]: {
          losses: existingPair.losses + 1,
          wins: existingPair.wins,
          consecutiveLosses: nextPairConsec,
          penaltyPct: nextPairPenalty,
          cooldownUntilMs: nextPairCooldown,
          updatedAt: nowMs,
        },
      },
      lessons: [
        updatedLesson,
        ...state.lessons.filter((l) => l.tradeId !== updatedLesson.tradeId),
      ].slice(0, 25),
      recordedTradeIds: nextRecordedIds,
      totalWins: state.totalWins ?? 0,
      totalLosses: (state.totalLosses ?? 0) + 1,
      updatedAt: nowMs,
    };
  }

  // PROFIT relaxes penalty gradually back toward baseline & resets consecutive loss streak
  if (outcome === 'PROFIT') {
    const nextPenalty = Math.max(0, existing.penaltyPct - 4);
    const nextPairPenalty = Math.max(0, existingPair.penaltyPct - 3);
    return {
      penalties: {
        ...state.penalties,
        [key]: {
          ...existing,
          wins: existing.wins + 1,
          consecutiveLosses: 0,
          penaltyPct: nextPenalty,
          cooldownUntilMs: 0,
          updatedAt: nowMs,
        },
      },
      pairStats: {
        ...pairStatsMap,
        [symbolUpper]: {
          ...existingPair,
          wins: existingPair.wins + 1,
          consecutiveLosses: 0,
          penaltyPct: nextPairPenalty,
          cooldownUntilMs: 0,
          updatedAt: nowMs,
        },
      },
      lessons: state.lessons,
      recordedTradeIds: nextRecordedIds,
      totalWins: (state.totalWins ?? 0) + 1,
      totalLosses: state.totalLosses ?? 0,
      updatedAt: nowMs,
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

/**
 * Full shared OTC guard evaluator used across client chart, server sync, and pair radar
 * so 1/2/3+ consecutive losses automatically raise required conviction or temporarily cool down.
 */
export function evaluateOtcLearningGuard(
  state: OtcSelfCorrectionState | null | undefined,
  symbol: string,
  patternName: string,
  rawConfidence: number,
  nowMs = Date.now()
): OtcLearningGuardDecision {
  if (!state) {
    return {
      allowed: true,
      penaltyPct: 0,
      effectiveConfidence: rawConfidence,
      consecutiveLosses: 0,
      cooldownRemainingSec: 0,
      strengthenLevel: 0,
      minRequiredConfidence: 70,
      reasonEn: '',
      reasonUr: '',
    };
  }

  const sym = (symbol || 'UNKNOWN').toUpperCase();
  const pat = state.penalties[penaltyKey(sym, patternName)];
  const pair = state.pairStats?.[sym];

  const patPenalty = pat?.penaltyPct ?? 0;
  const pairPenalty = pair?.penaltyPct ?? 0;
  const combinedPenalty = Math.min(28, Math.max(patPenalty, pairPenalty + Math.round(patPenalty * 0.6)));
  const consecutiveLosses = Math.max(pat?.consecutiveLosses ?? 0, pair?.consecutiveLosses ?? 0);
  const strengthenLevel = computeStrengthenLevel(consecutiveLosses);

  const patCooldownRem = pat?.cooldownUntilMs && pat.cooldownUntilMs > nowMs
    ? Math.ceil((pat.cooldownUntilMs - nowMs) / 1000)
    : 0;
  const pairCooldownRem = pair?.cooldownUntilMs && pair.cooldownUntilMs > nowMs
    ? Math.ceil((pair.cooldownUntilMs - nowMs) / 1000)
    : 0;
  const cooldownRemainingSec = Math.max(patCooldownRem, pairCooldownRem);

  // Higher consecutive loss level raises minimum required confidence bar & forces strategy rotation
  const minRequiredConfidence =
    strengthenLevel >= 3 ? 86 : strengthenLevel === 2 ? 82 : strengthenLevel === 1 ? 76 : 70;
  const effectiveConfidence = Math.max(35, rawConfidence - combinedPenalty);

  if (cooldownRemainingSec > 0) {
    const mins = Math.max(1, Math.ceil(cooldownRemainingSec / 60));
    const scopeEn = patCooldownRem >= pairCooldownRem ? `"${patternName}"` : sym;
    const scopeUr = patCooldownRem >= pairCooldownRem ? `"${patternName}"` : sym;
    const isRotation = strengthenLevel === 2 && pairCooldownRem === 0;
    return {
      allowed: false,
      penaltyPct: combinedPenalty,
      effectiveConfidence,
      consecutiveLosses,
      cooldownRemainingSec,
      strengthenLevel: isRotation ? 2 : 3,
      minRequiredConfidence,
      reasonEn: isRotation
        ? `Strategy Rotated (LVL 2): ${scopeEn} lost ${consecutiveLosses}x — blocked for ~${mins}m so bot picks a stronger candle/book setup.`
        : `Shared Auto-Learn Shield (LVL 3): ${scopeEn} lost ${consecutiveLosses}x in a row — paused for ~${mins}m so bot avoids repeating losses.`,
      reasonUr: isRotation
        ? `سٹریٹجی تبدیل (لیول 2): ${scopeUr} لگاتار ${consecutiveLosses} بار لاس دے چکا ہے — ~${mins} منٹ کے لیے بلاک، بوٹ اب بہتر بک/کینڈل سٹریٹجی تلاش کر رہا ہے۔`
        : `شیئرڈ آٹو لرن شیلڈ (لیول 3): ${scopeUr} لگاتار ${consecutiveLosses} بار لاس دے چکا ہے — بوٹ نے ~${mins} منٹ کے لیے اسے روک دیا تاکہ دوبارہ غلطی نہ ہو۔`,
    };
  }

  if (combinedPenalty > 0 && effectiveConfidence < minRequiredConfidence) {
    return {
      allowed: false,
      penaltyPct: combinedPenalty,
      effectiveConfidence,
      consecutiveLosses,
      cooldownRemainingSec: 0,
      strengthenLevel,
      minRequiredConfidence,
      reasonEn: `Shared Self-Fix (LVL ${strengthenLevel}, -${combinedPenalty}%): "${patternName}" needs stronger A+ confirmation (${effectiveConfidence}% < ${minRequiredConfidence}%) on ${sym}.`,
      reasonUr: `شیئرڈ سیلف فکس (لیول ${strengthenLevel}، -${combinedPenalty}%): "${patternName}" پر مضبوط A+ کنفرمیشن چاہیے (${effectiveConfidence}% < ${minRequiredConfidence}%)۔`,
    };
  }

  return {
    allowed: true,
    penaltyPct: combinedPenalty,
    effectiveConfidence,
    consecutiveLosses,
    cooldownRemainingSec: 0,
    strengthenLevel,
    minRequiredConfidence,
    reasonEn: '',
    reasonUr: '',
  };
}

/**
 * Merges local device learning state with shared server learning state across 100+ phones.
 * Keeps the strongest learned penalty/cooldown and newest timestamp without dropping lessons.
 */
export function mergeOtcSelfCorrectionStates(
  local: OtcSelfCorrectionState,
  remote: OtcSelfCorrectionState
): OtcSelfCorrectionState {
  const penalties: Record<string, OtcPatternPenalty> = { ...local.penalties };
  for (const [k, r] of Object.entries(remote.penalties || {})) {
    const l = penalties[k];
    if (!l) {
      penalties[k] = r;
    } else if ((r.updatedAt ?? 0) > (l.updatedAt ?? 0)) {
      penalties[k] = {
        losses: Math.max(l.losses, r.losses),
        wins: Math.max(l.wins, r.wins),
        consecutiveLosses: r.consecutiveLosses ?? l.consecutiveLosses ?? 0,
        penaltyPct: Math.max(l.penaltyPct, r.penaltyPct) === r.penaltyPct ? r.penaltyPct : r.updatedAt - l.updatedAt > 60_000 ? r.penaltyPct : l.penaltyPct,
        cooldownUntilMs: Math.max(l.cooldownUntilMs ?? 0, r.cooldownUntilMs ?? 0),
        lastReason: r.lastReason ?? l.lastReason,
        updatedAt: Math.max(l.updatedAt ?? 0, r.updatedAt ?? 0),
      };
    } else {
      penalties[k] = {
        ...l,
        losses: Math.max(l.losses, r.losses),
        wins: Math.max(l.wins, r.wins),
        cooldownUntilMs: Math.max(l.cooldownUntilMs ?? 0, r.cooldownUntilMs ?? 0),
      };
    }
  }

  const pairStats: Record<string, OtcPairPenalty> = { ...(local.pairStats ?? {}) };
  for (const [sym, r] of Object.entries(remote.pairStats ?? {})) {
    const l = pairStats[sym];
    if (!l) {
      pairStats[sym] = r;
    } else if (r.updatedAt >= l.updatedAt) {
      pairStats[sym] = {
        losses: Math.max(l.losses, r.losses),
        wins: Math.max(l.wins, r.wins),
        consecutiveLosses: r.consecutiveLosses,
        penaltyPct: r.updatedAt - l.updatedAt > 60_000 ? r.penaltyPct : Math.max(l.penaltyPct, r.penaltyPct),
        cooldownUntilMs: Math.max(l.cooldownUntilMs, r.cooldownUntilMs),
        updatedAt: Math.max(l.updatedAt, r.updatedAt),
      };
    } else {
      pairStats[sym] = {
        ...l,
        losses: Math.max(l.losses, r.losses),
        wins: Math.max(l.wins, r.wins),
        cooldownUntilMs: Math.max(l.cooldownUntilMs, r.cooldownUntilMs),
      };
    }
  }

  const lessonMap = new Map<string, OtcLessonEntry>();
  for (const entry of [...(remote.lessons ?? []), ...(local.lessons ?? [])]) {
    if (!entry?.tradeId) continue;
    const prev = lessonMap.get(entry.tradeId);
    if (!prev || entry.recordedAt >= prev.recordedAt) {
      lessonMap.set(entry.tradeId, entry);
    }
  }
  const lessons = Array.from(lessonMap.values())
    .sort((a, b) => b.recordedAt - a.recordedAt)
    .slice(0, 25);

  const recordedSet = new Set<string>([
    ...(remote.recordedTradeIds ?? []),
    ...(local.recordedTradeIds ?? []),
  ]);

  return {
    penalties,
    pairStats,
    lessons,
    recordedTradeIds: Array.from(recordedSet).slice(0, 120),
    totalWins: Math.max(local.totalWins ?? 0, remote.totalWins ?? 0),
    totalLosses: Math.max(local.totalLosses ?? 0, remote.totalLosses ?? 0),
    updatedAt: Math.max(local.updatedAt ?? 0, remote.updatedAt ?? 0),
  };
}

export function getOtcLearningSummary(
  state: OtcSelfCorrectionState,
  nowMs = Date.now()
): OtcLearningSummary {
  let activeGuards = 0;
  let activeCooldowns = 0;
  let maxLevel: 0 | 1 | 2 | 3 = 0;

  for (const entry of Object.values(state.penalties ?? {})) {
    if ((entry.penaltyPct ?? 0) > 0) activeGuards++;
    if ((entry.cooldownUntilMs ?? 0) > nowMs) activeCooldowns++;
    const lvl = computeStrengthenLevel(entry.consecutiveLosses ?? 0);
    if (lvl > maxLevel) maxLevel = lvl;
  }
  for (const pair of Object.values(state.pairStats ?? {})) {
    if ((pair.cooldownUntilMs ?? 0) > nowMs) activeCooldowns++;
    const lvl = computeStrengthenLevel(pair.consecutiveLosses ?? 0);
    if (lvl > maxLevel) maxLevel = lvl;
  }

  return {
    totalWins: state.totalWins ?? 0,
    totalLosses: state.totalLosses ?? 0,
    activeGuards,
    activeCooldowns,
    maxLevel,
    updatedAt: state.updatedAt ?? 0,
  };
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
    const raw =
      localStorage.getItem(OTC_SELF_CORRECT_STORAGE_KEY) ??
      localStorage.getItem('ab_bot_otc_self_correct_v1');
    if (!raw) return createEmptyOtcSelfCorrectionState();
    const parsed = JSON.parse(raw) as Partial<OtcSelfCorrectionState>;
    if (!parsed || typeof parsed !== 'object') return createEmptyOtcSelfCorrectionState();
    return {
      penalties: parsed.penalties && typeof parsed.penalties === 'object' ? parsed.penalties : {},
      pairStats: parsed.pairStats && typeof parsed.pairStats === 'object' ? parsed.pairStats : {},
      lessons: Array.isArray(parsed.lessons) ? parsed.lessons.slice(0, 25) : [],
      recordedTradeIds: Array.isArray(parsed.recordedTradeIds) ? parsed.recordedTradeIds.slice(0, 120) : [],
      totalWins: typeof parsed.totalWins === 'number' ? parsed.totalWins : 0,
      totalLosses: typeof parsed.totalLosses === 'number' ? parsed.totalLosses : 0,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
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
