import type { Candle } from '../types/trading.ts';
import type { BlueprintLevelLine, BlueprintZoneBox } from './chartBlueprint.ts';
import { isOtcSymbol } from './pairRadar.ts';

export type GoldMarketRegime = 'TRENDING' | 'RANGING' | 'NEWS_SPIKE';

export type GoldTwoStageState = 'IDLE' | 'NEWS_HOLD' | 'APPROACHING' | 'INSTANT_FIRE';

export interface GoldStrategyMeta {
  id: string;
  label: string;
  labelUr: string;
  tier: 1 | 2 | 3;
  category: 'TREND' | 'REVERSAL' | 'HYBRID';
}

export interface GoldStrategyRecord {
  wins: number;
  losses: number;
  misses: number;
  consecutiveLosses: number;
  consecutiveMisses: number;
  demotedUntilMs: number;
}

export interface GoldRotationState {
  records: Record<string, GoldStrategyRecord>;
  lastUpdatedMs: number;
}

export interface GoldRegimeResult {
  regime: GoldMarketRegime;
  adx: number;
  emaSpreadRatio: number;
  spikeRatio: number;
  holdForPostNewsCandle: boolean;
  mutedCategory: 'REVERSAL' | 'BREAKOUT' | 'ALL_UNTIL_CONFIRM' | 'NONE';
  labelEn: string;
  labelUr: string;
}

export interface GoldActiveStrategySelection {
  active: GoldStrategyMeta;
  backup: GoldStrategyMeta;
  demotedIds: string[];
  mutedCount: number;
  eligibleIds: string[];
}

export interface GoldTwoStageEntryResult {
  stage: GoldTwoStageState;
  direction: 'UP' | 'DOWN' | null;
  zoneLabel: string | null;
  distanceUsd: number | null;
  reasonEn: string;
  reasonUr: string;
  voiceTextEn: string | null;
  voiceTextUr: string | null;
  voiceDedupeKey: string | null;
}

export interface GoldProfitLockPlan {
  direction: 'UP' | 'DOWN';
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  slDistanceUsd: number;
  slPips: number;
  tp1Pips: number;
  tp2Pips: number;
  tp3Pips: number;
  livePips: number;
  tp1Hit: boolean;
  tp2Hit: boolean;
  tp3Hit: boolean;
  slHit: boolean;
  breakevenActive: boolean;
  breakevenNoteEn: string;
  breakevenNoteUr: string;
}

export const GOLD_ROTATION_STORAGE_KEY = 'ab_bot_xau_rotation_v1';
export const GOLD_DEMOTE_MS = 15 * 60 * 1000; // 15 minutes
export const GOLD_PIP_SIZE = 0.1; // 1 pip = $0.10 on XAUUSD ($1.00 = 10 pips)

export const GOLD_STRATEGY_CATALOG: readonly GoldStrategyMeta[] = [
  // Tier 1 (Highest priority)
  {
    id: 'liquidity_sweep',
    label: 'Liquidity Sweep + MSS',
    labelUr: 'لیکویڈیٹی سویپ + MSS',
    tier: 1,
    category: 'REVERSAL',
  },
  {
    id: 'ict_fvg',
    label: 'ICT Fair Value Gap',
    labelUr: 'ICT فیئر ویلیو گیپ',
    tier: 1,
    category: 'HYBRID',
  },
  {
    id: 'orderflow_absorption',
    label: 'Orderflow Absorption',
    labelUr: 'آرڈر فلو ایبزارپشن',
    tier: 1,
    category: 'TREND',
  },
  // Tier 2
  {
    id: 'session_orb',
    label: 'ORB Breakout',
    labelUr: 'سیشن بریک آؤٹ (ORB)',
    tier: 2,
    category: 'TREND',
  },
  {
    id: 'vwap_reclaim',
    label: 'VWAP Bounce/Reclaim',
    labelUr: 'VWAP باؤنس / ریکلیم',
    tier: 2,
    category: 'TREND',
  },
  {
    id: 'sr_flip',
    label: 'S/R Polarity Retest',
    labelUr: 'S/R پولیرٹی ری ٹیسٹ',
    tier: 2,
    category: 'REVERSAL',
  },
  // Tier 3
  {
    id: 'ema_ribbon',
    label: 'EMA 9/21/50 Ribbon',
    labelUr: 'EMA 9/21/50 ربن',
    tier: 3,
    category: 'TREND',
  },
  {
    id: 'holy_grail',
    label: 'Holy Grail Pullback',
    labelUr: 'ہولی گریل پل بیک',
    tier: 3,
    category: 'TREND',
  },
  {
    id: 'micro_candle_extraction',
    label: 'Micro Candle Extraction',
    labelUr: 'مائیکرو کینڈل ایکسٹریکشن',
    tier: 3,
    category: 'HYBRID',
  },
  // Regime specialists
  {
    id: 'bollinger_breakout',
    label: 'Bollinger Expansion',
    labelUr: 'بولنجر ایکسپینشن',
    tier: 2,
    category: 'TREND',
  },
  {
    id: 'turtle_soup',
    label: 'Turtle Soup Sweep',
    labelUr: 'ٹرٹل سوپ سویپ',
    tier: 2,
    category: 'REVERSAL',
  },
  {
    id: 'round_number',
    label: 'Round-Number Bounce',
    labelUr: 'راؤنڈ نمبر باؤنس',
    tier: 3,
    category: 'REVERSAL',
  },
];

const TRENDING_ALLOWED_IDS = new Set([
  'orderflow_absorption',
  'session_orb',
  'vwap_reclaim',
  'ema_ribbon',
  'bollinger_breakout',
  'holy_grail',
  'micro_candle_extraction',
]);

const RANGING_ALLOWED_IDS = new Set([
  'liquidity_sweep',
  'turtle_soup',
  'sr_flip',
  'ict_fvg',
  'round_number',
  'micro_candle_extraction',
]);

/**
 * Matches Forex Real Market XAUUSD / Gold pairs strictly (excludes Quotex OTC Gold).
 */
export function isGoldRealSymbol(symbol: string | null | undefined, otcOnlyMode = false): boolean {
  if (!symbol || otcOnlyMode) return false;
  if (isOtcSymbol(symbol)) return false;
  const upper = symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return upper === 'PAXGUSDT' || upper === 'XAUUSD' || upper === 'XAUUSD247' || upper.startsWith('XAUUSD');
}

export function createEmptyGoldRotationState(nowMs = Date.now()): GoldRotationState {
  return { records: {}, lastUpdatedMs: nowMs };
}

export function loadGoldRotationState(): GoldRotationState {
  if (typeof window === 'undefined') return createEmptyGoldRotationState();
  try {
    const raw = window.localStorage.getItem(GOLD_ROTATION_STORAGE_KEY);
    if (!raw) return createEmptyGoldRotationState();
    const parsed = JSON.parse(raw) as Partial<GoldRotationState>;
    if (!parsed || typeof parsed.records !== 'object' || parsed.records === null) {
      return createEmptyGoldRotationState();
    }
    return {
      records: parsed.records as Record<string, GoldStrategyRecord>,
      lastUpdatedMs: typeof parsed.lastUpdatedMs === 'number' ? parsed.lastUpdatedMs : Date.now(),
    };
  } catch {
    return createEmptyGoldRotationState();
  }
}

export function saveGoldRotationState(state: GoldRotationState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GOLD_ROTATION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function getOrInitRecord(state: GoldRotationState, strategyId: string): GoldStrategyRecord {
  const existing = state.records[strategyId];
  if (existing) return { ...existing };
  return {
    wins: 0,
    losses: 0,
    misses: 0,
    consecutiveLosses: 0,
    consecutiveMisses: 0,
    demotedUntilMs: 0,
  };
}

/**
 * Pure outcome recorder enforcing the 2-consecutive-loss or 2-consecutive-miss
 * 15-minute auto-demotion rule for XAUUSD strategies.
 */
export function recordGoldStrategyOutcome(
  state: GoldRotationState,
  strategyId: string,
  outcome: 'WIN' | 'LOSS' | 'MISS',
  nowMs: number
): GoldRotationState {
  const rec = getOrInitRecord(state, strategyId);
  if (outcome === 'WIN') {
    rec.wins += 1;
    rec.consecutiveLosses = 0;
    rec.consecutiveMisses = 0;
    rec.demotedUntilMs = 0;
  } else if (outcome === 'LOSS') {
    rec.losses += 1;
    rec.consecutiveLosses += 1;
    rec.consecutiveMisses = 0;
    if (rec.consecutiveLosses >= 2) {
      rec.demotedUntilMs = nowMs + GOLD_DEMOTE_MS;
      rec.consecutiveLosses = 0;
    }
  } else {
    rec.misses += 1;
    rec.consecutiveMisses += 1;
    if (rec.consecutiveMisses >= 2) {
      rec.demotedUntilMs = nowMs + GOLD_DEMOTE_MS;
      rec.consecutiveMisses = 0;
    }
  }

  return {
    records: {
      ...state.records,
      [strategyId]: rec,
    },
    lastUpdatedMs: nowMs,
  };
}

function computeAvgAtr(candles: Candle[], period = 14): number {
  const slice = candles.slice(-(period + 1));
  if (slice.length < 2) {
    const c = candles[candles.length - 1];
    return c ? Math.max(c.high - c.low, 0.8) : 1.0;
  }
  let sum = 0;
  for (let i = 1; i < slice.length; i++) {
    const cur = slice[i];
    const prev = slice[i - 1];
    sum += Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close)
    );
  }
  return Math.max(sum / (slice.length - 1), 0.25);
}

/**
 * Lightweight XAUUSD market regime pre-filter for 1m / 5m / 15m:
 * - TRENDING (ADX > 25 or clear EMA 9/21/50 spread)
 * - RANGING (ADX < 20)
 * - NEWS_SPIKE (active news freeze or live range >= 2.2x ATR)
 */
export function detectGoldMarketRegime(input: {
  candles: Candle[];
  adx?: number;
  ema9?: number;
  ema21?: number;
  ema50?: number;
  atr14?: number;
  newsFreezeActive?: boolean;
}): GoldRegimeResult {
  const { candles, newsFreezeActive = false } = input;
  const lastBar = candles[candles.length - 1];
  const prevBar = candles[candles.length - 2];
  const spot = lastBar?.close ?? 2650;
  const atr =
    typeof input.atr14 === 'number' && input.atr14 > 0
      ? input.atr14
      : computeAvgAtr(candles, 14);
  const lastRange = lastBar ? Math.max(0, lastBar.high - lastBar.low) : 0;
  const spikeRatio = atr > 0 ? Math.round((lastRange / atr) * 100) / 100 : 1;

  // Estimate ADX if not supplied
  let adx = typeof input.adx === 'number' && Number.isFinite(input.adx) ? input.adx : 22;
  if (typeof input.adx !== 'number' && candles.length >= 10) {
    const look = candles.slice(-10);
    const netMove = Math.abs(look[look.length - 1].close - look[0].close);
    let pathSum = 0;
    for (let i = 1; i < look.length; i++) {
      pathSum += Math.abs(look[i].close - look[i - 1].close);
    }
    const efficiency = pathSum > 0 ? netMove / pathSum : 0;
    adx = Math.round(10 + efficiency * 35);
  }

  // Clear EMA 9/21/50 separation test
  let emaSpreadRatio = 0;
  let emaAligned = false;
  if (
    typeof input.ema9 === 'number' &&
    typeof input.ema21 === 'number' &&
    typeof input.ema50 === 'number' &&
    spot > 0
  ) {
    emaAligned =
      (input.ema9 > input.ema21 && input.ema21 > input.ema50) ||
      (input.ema9 < input.ema21 && input.ema21 < input.ema50);
    emaSpreadRatio = Math.abs(input.ema9 - input.ema50) / Math.max(atr, 0.25);
  }

  // 1. News Spike / High Volatility Gate
  const postNewsCandleConfirmed = Boolean(
    !newsFreezeActive &&
      prevBar &&
      lastBar &&
      prevBar.high - prevBar.low >= atr * 2.2 &&
      lastRange < atr * 1.8
  );
  if (newsFreezeActive || (spikeRatio >= 2.2 && !postNewsCandleConfirmed)) {
    return {
      regime: 'NEWS_SPIKE',
      adx,
      emaSpreadRatio: Math.round(emaSpreadRatio * 100) / 100,
      spikeRatio,
      holdForPostNewsCandle: true,
      mutedCategory: 'ALL_UNTIL_CONFIRM',
      labelEn: 'NEWS SPIKE · 8-RULE HOLD',
      labelUr: 'نیوز سپائک · پہلی کینڈل کی تصدیق تک رکیں',
    };
  }

  // 2. Trending Market (ADX > 25 OR clear EMA 9/21/50 stacked separation)
  if (adx > 25 || (emaAligned && emaSpreadRatio >= 0.85)) {
    return {
      regime: 'TRENDING',
      adx,
      emaSpreadRatio: Math.round(emaSpreadRatio * 100) / 100,
      spikeRatio,
      holdForPostNewsCandle: false,
      mutedCategory: 'REVERSAL',
      labelEn: `TRENDING · ADX ${Math.round(adx)}`,
      labelUr: `ٹرینڈنگ مارکیٹ · ADX ${Math.round(adx)}`,
    };
  }

  // 3. Ranging / Sideways Market (ADX < 20)
  if (adx < 20 || (!emaAligned && emaSpreadRatio < 0.45)) {
    return {
      regime: 'RANGING',
      adx,
      emaSpreadRatio: Math.round(emaSpreadRatio * 100) / 100,
      spikeRatio,
      holdForPostNewsCandle: false,
      mutedCategory: 'BREAKOUT',
      labelEn: `RANGING · ADX ${Math.round(adx)}`,
      labelUr: `رینجنگ / سائیڈ ویز · ADX ${Math.round(adx)}`,
    };
  }

  // Balanced transition zone (20 <= ADX <= 25): favor Tier 1 & hybrid setups
  return {
    regime: 'TRENDING',
    adx,
    emaSpreadRatio: Math.round(emaSpreadRatio * 100) / 100,
    spikeRatio,
    holdForPostNewsCandle: false,
    mutedCategory: 'NONE',
    labelEn: `ACTIVE · ADX ${Math.round(adx)}`,
    labelUr: `ایکٹو مارکیٹ · ADX ${Math.round(adx)}`,
  };
}

/**
 * Selects the ACTIVE and BACKUP strategies from the Tier 1 -> Tier 2 -> Tier 3
 * priority queue, honoring regime gating and 15-minute auto-demotions.
 */
export function selectGoldActiveAndBackupStrategy(
  regime: GoldMarketRegime,
  rotationState: GoldRotationState,
  nowMs: number
): GoldActiveStrategySelection {
  const allowedSet =
    regime === 'RANGING'
      ? RANGING_ALLOWED_IDS
      : regime === 'TRENDING'
        ? TRENDING_ALLOWED_IDS
        : null;

  const demotedIds = Object.entries(rotationState.records)
    .filter(([, rec]) => rec.demotedUntilMs > nowMs)
    .map(([id]) => id);
  const demotedSet = new Set(demotedIds);

  const sortedCatalog = [...GOLD_STRATEGY_CATALOG].sort((a, b) => a.tier - b.tier);
  const regimeEligible = allowedSet
    ? sortedCatalog.filter((s) => allowedSet.has(s.id))
    : sortedCatalog;
  const healthy = regimeEligible.filter((s) => !demotedSet.has(s.id));

  // If every strategy in the current regime was demoted, gracefully fall back to the full tier queue
  const pool =
    healthy.length >= 2
      ? healthy
      : [...healthy, ...sortedCatalog.filter((s) => !healthy.some((h) => h.id === s.id))];

  const active = pool[0] ?? GOLD_STRATEGY_CATALOG[0];
  const backup = pool[1] ?? GOLD_STRATEGY_CATALOG[1];

  return {
    active,
    backup,
    demotedIds,
    mutedCount: Math.max(0, sortedCatalog.length - regimeEligible.length),
    eligibleIds: regimeEligible.map((s) => s.id),
  };
}

/**
 * Zero-lag 2-stage XAUUSD entry detector:
 * - Stage 1 (APPROACHING): price within $0.50–$1.00 (5–10 pips) of OB/FVG/liquidity zone.
 * - Stage 2 (INSTANT_FIRE): micro-wick rejection or 1-candle confirmation inside zone.
 */
export function evaluateGoldTwoStageEntry(input: {
  spot: number;
  candles: Candle[];
  zones: BlueprintZoneBox[];
  levels: BlueprintLevelLine[];
  regime: GoldRegimeResult;
}): GoldTwoStageEntryResult {
  const { spot, candles, zones, levels, regime } = input;
  const idle: GoldTwoStageEntryResult = {
    stage: 'IDLE',
    direction: null,
    zoneLabel: null,
    distanceUsd: null,
    reasonEn: 'Scanning XAUUSD OB/FVG & liquidity zones.',
    reasonUr: 'گولڈ کے OB/FVG اور لیکویڈیٹی زون اسکین ہو رہے ہیں۔',
    voiceTextEn: null,
    voiceTextUr: null,
    voiceDedupeKey: null,
  };
  if (!Number.isFinite(spot) || spot <= 0 || candles.length < 2) return idle;

  if (regime.holdForPostNewsCandle) {
    return {
      stage: 'NEWS_HOLD',
      direction: null,
      zoneLabel: 'NEWS SPIKE',
      distanceUsd: null,
      reasonEn: 'News spike detected — holding entry until 1st post-news candle confirms.',
      reasonUr: 'نیوز سپائک — پہلی کینڈل کی تصدیق تک انٹری ہولڈ ہے۔',
      voiceTextEn: null,
      voiceTextUr: null,
      voiceDedupeKey: null,
    };
  }

  interface Anchor {
    label: string;
    top: number;
    bottom: number;
    expectedDir: 'UP' | 'DOWN';
  }

  const anchors: Anchor[] = [
    ...zones.map((z) => ({
      label: z.label,
      top: z.topPrice,
      bottom: z.bottomPrice,
      expectedDir: (z.type === 'BULL_OB' || z.type === 'BULL_FVG' ? 'UP' : 'DOWN') as 'UP' | 'DOWN',
    })),
    ...levels.map((l) => ({
      label: l.label,
      top: l.price,
      bottom: l.price,
      expectedDir: (l.kind === 'SSL' || l.kind === 'SESS_LOW' ? 'UP' : 'DOWN') as 'UP' | 'DOWN',
    })),
  ];

  if (anchors.length === 0) return idle;

  const distToAnchor = (a: Anchor): number => {
    if (spot >= a.bottom && spot <= a.top) return 0;
    return Math.min(Math.abs(spot - a.top), Math.abs(spot - a.bottom));
  };

  const nearest = [...anchors].sort((a, b) => distToAnchor(a) - distToAnchor(b))[0];
  const distUsd = Math.round(distToAnchor(nearest) * 100) / 100;
  const lastBar = candles[candles.length - 1];
  const barRange = Math.max(lastBar.high - lastBar.low, 0.05);
  const body = Math.abs(lastBar.close - lastBar.open);
  const lowerWick = Math.max(0, Math.min(lastBar.open, lastBar.close) - lastBar.low);
  const upperWick = Math.max(0, lastBar.high - Math.max(lastBar.open, lastBar.close));

  // Stage 2: INSTANT FIRE inside zone (or within $0.45 touch) with micro-wick rejection OR 1-candle confirm
  if (distUsd <= 0.45) {
    const bullRejection =
      (lowerWick >= body * 1.1 && lowerWick >= barRange * 0.28) ||
      lastBar.close > lastBar.open;
    const bearRejection =
      (upperWick >= body * 1.1 && upperWick >= barRange * 0.28) ||
      lastBar.close < lastBar.open;

    if (nearest.expectedDir === 'UP' && bullRejection) {
      return {
        stage: 'INSTANT_FIRE',
        direction: 'UP',
        zoneLabel: nearest.label,
        distanceUsd: distUsd,
        reasonEn: `INSTANT BUY fired inside ${nearest.label} (wick/1-bar confirm).`,
        reasonUr: `${nearest.label} میں مائیکرو وِک ریجیکشن — فوری BUY انٹری لاک!`,
        voiceTextEn: null,
        voiceTextUr: null,
        voiceDedupeKey: null,
      };
    }
    if (nearest.expectedDir === 'DOWN' && bearRejection) {
      return {
        stage: 'INSTANT_FIRE',
        direction: 'DOWN',
        zoneLabel: nearest.label,
        distanceUsd: distUsd,
        reasonEn: `INSTANT SELL fired inside ${nearest.label} (wick/1-bar confirm).`,
        reasonUr: `${nearest.label} میں مائیکرو وِک ریجیکشن — فوری SELL انٹری لاک!`,
        voiceTextEn: null,
        voiceTextUr: null,
        voiceDedupeKey: null,
      };
    }
  }

  // Stage 1: APPROACHING ($0.50–$1.00 / 5–10 pips window — also catch <= $1.00 so no gap between $0.45 and $0.50)
  if (distUsd <= 1.0) {
    const bucket = Math.round(nearest.top);
    return {
      stage: 'APPROACHING',
      direction: nearest.expectedDir,
      zoneLabel: nearest.label,
      distanceUsd: distUsd,
      reasonEn: `Gold $${distUsd.toFixed(2)} (${(distUsd / GOLD_PIP_SIZE).toFixed(0)}p) from ${nearest.label} — GET READY.`,
      reasonUr: `گولڈ ${nearest.label} سے $${distUsd.toFixed(2)} دور — تیار رہیں!`,
      voiceTextEn: 'Gold approaching zone, get ready',
      voiceTextUr: 'گولڈ زون کے قریب ہے، تیار رہیں',
      voiceDedupeKey: `xau-approach:${nearest.label}:${bucket}`,
    };
  }

  return idle;
}

/**
 * Exness / MT5 XAUUSD Profit-Lock & Risk Plan:
 * - Tight SL strictly outside sweep wick / Order Block
 * - Minimum exact R:R targets: TP1 = 1:1.5, TP2 = 1:2.5, TP3 = 1:4.0
 * - Clear Breakeven cue once TP1 hits
 */
export function computeGoldProfitLockPlan(input: {
  direction: 'UP' | 'DOWN';
  entryPrice: number;
  currentPrice: number;
  zone?: BlueprintZoneBox | null;
  sweepWickPrice?: number | null;
  providedStopLoss?: number | null;
}): GoldProfitLockPlan {
  const { direction, entryPrice, currentPrice, zone, sweepWickPrice, providedStopLoss } = input;
  const dirSign = direction === 'UP' ? 1 : -1;

  // Determine raw tight SL outside sweep wick or Order Block
  let rawSl: number;
  if (typeof sweepWickPrice === 'number' && sweepWickPrice > 0) {
    rawSl = direction === 'UP' ? sweepWickPrice - 0.35 : sweepWickPrice + 0.35;
  } else if (zone) {
    rawSl = direction === 'UP' ? zone.bottomPrice - 0.45 : zone.topPrice + 0.45;
  } else if (typeof providedStopLoss === 'number' && providedStopLoss > 0) {
    rawSl = providedStopLoss;
  } else {
    rawSl = entryPrice - dirSign * 2.5;
  }

  const rawDist = Math.abs(entryPrice - rawSl);
  // Enforce valid directional side and sensible XAUUSD tight SL clamp ($1.20 .. $12.00)
  const clampedDist = Math.min(12.0, Math.max(1.2, rawDist > 0.2 ? rawDist : 2.5));
  const round2 = (v: number) => Math.round(v * 100) / 100;

  const stopLoss = round2(entryPrice - dirSign * clampedDist);
  const tp1 = round2(entryPrice + dirSign * clampedDist * 1.5);
  const tp2 = round2(entryPrice + dirSign * clampedDist * 2.5);
  const tp3 = round2(entryPrice + dirSign * clampedDist * 4.0);

  const livePips = Math.round(((currentPrice - entryPrice) * dirSign) / GOLD_PIP_SIZE * 10) / 10;
  const tp1Hit = direction === 'UP' ? currentPrice >= tp1 : currentPrice <= tp1;
  const tp2Hit = direction === 'UP' ? currentPrice >= tp2 : currentPrice <= tp2;
  const tp3Hit = direction === 'UP' ? currentPrice >= tp3 : currentPrice <= tp3;
  const slHit = direction === 'UP' ? currentPrice <= stopLoss : currentPrice >= stopLoss;
  const breakevenActive = tp1Hit && !slHit;

  return {
    direction,
    entryPrice: round2(entryPrice),
    stopLoss,
    tp1,
    tp2,
    tp3,
    slDistanceUsd: round2(clampedDist),
    slPips: Math.round((clampedDist / GOLD_PIP_SIZE) * 10) / 10,
    tp1Pips: Math.round((clampedDist * 1.5 / GOLD_PIP_SIZE) * 10) / 10,
    tp2Pips: Math.round((clampedDist * 2.5 / GOLD_PIP_SIZE) * 10) / 10,
    tp3Pips: Math.round((clampedDist * 4.0 / GOLD_PIP_SIZE) * 10) / 10,
    livePips,
    tp1Hit,
    tp2Hit,
    tp3Hit,
    slHit,
    breakevenActive,
    breakevenNoteEn: breakevenActive
      ? `TP1 HIT → Move SL to Entry (${round2(entryPrice).toFixed(2)}) Breakeven!`
      : `At TP1 (${tp1.toFixed(2)}) → Move SL to Entry (${round2(entryPrice).toFixed(2)})`,
    breakevenNoteUr: breakevenActive
      ? `TP1 مکمل — اب SL انٹری (${round2(entryPrice).toFixed(2)}) پر لے آئیں (بریک ایون)!`
      : `TP1 (${tp1.toFixed(2)}) ہٹ ہوتے ہی SL انٹری (${round2(entryPrice).toFixed(2)}) پر لے آئیں`,
  };
}
