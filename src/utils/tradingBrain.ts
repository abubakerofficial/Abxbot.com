import type { Candle, TechnicalSummary } from '../types/trading.ts';
import {
  calculateATR,
  calculateEMA,
  calculateRSI,
  computeTechnicalSummary,
} from './indicators.ts';
import type { GlobalSessionContext } from './marketSessions.ts';

export type MarketRegime = 'STRONG_TREND' | 'TRENDING' | 'CHOPPY';
export type DivergenceKind = 'BULLISH' | 'BEARISH' | 'NONE';
export type ScanTimeframeKey = '1d' | '4h' | '1h' | '30m' | '20m' | '15m' | '5m' | '2m' | '1m';
export type BookPlaybookId =
  | 'SR_FLIP_RETEST'
  | 'TURTLE_SOUP_SWEEP'
  | 'HOLY_GRAIL_PULLBACK'
  | 'ORDER_BLOCK_2ND_ENTRY'
  | 'DIVERGENCE_SR_REVERSAL'
  | 'FVG_INSTITUTIONAL_FLOW'
  | 'VWAP_TREND_PULLBACK'
  | 'TREND_MOMENTUM'
  | 'NONE';

export interface ADXResult {
  adx: number;
  plusDI: number;
  minusDI: number;
  regime: MarketRegime;
}

export interface SwingZonesResult {
  majorSupport: number;
  majorResistance: number;
  supportTouches: number;
  resistanceTouches: number;
  srFlip: 'BULLISH_FLIP' | 'BEARISH_FLIP' | 'NONE';
}

export interface BacktestSnapshot {
  wins: number;
  losses: number;
  total: number;
  winRate: number;
}

export interface CandleScanVerdict {
  nextCandleBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  candleScore: number;
  bodyRatio: number;
  upperWickRatio: number;
  lowerWickRatio: number;
  isAlternatingChop: boolean;
  isBarbwireOverlap: boolean;
  opposingWickTrap: 'UP_TRAP' | 'DOWN_TRAP' | 'NONE';
  streakExhaustion: 'BULL_EXTENDED' | 'BEAR_EXTENDED' | 'NONE';
  candleVetoDirection: 'UP' | 'DOWN' | 'BOTH' | null;
  reasonEn: string;
  reasonUr: string;
}

export interface TimeframeBiasSnapshot {
  timeframe: ScanTimeframeKey;
  label: string;
  trend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
  structureBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  candleBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  rsi14: number;
  adx: number;
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  keyLevelProximity: 'AT_SUPPORT' | 'AT_RESISTANCE' | 'MID_RANGE';
}

export interface MultiTimeframeMatrix {
  snapshots: TimeframeBiasSnapshot[];
  macroBias: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
  macro1mBias?: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
  macro1mRangePct?: number;
  macroCycle1mEn?: string;
  macroCycle1mUr?: string;
  intradayBias: 'UP' | 'DOWN' | 'NEUTRAL';
  bullishCount: number;
  bearishCount: number;
  neutralCount: number;
  alignedDirection: 'UP' | 'DOWN' | 'CONFLICT';
  alignmentScore: number;
  conflictReasonEn: string | null;
  conflictReasonUr: string | null;
}

export interface BookBrainVerdict {
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  scoreDelta: number;
  veto: boolean;
  vetoDirection: 'UP' | 'DOWN' | 'BOTH' | null;
  vetoReasonEn: string;
  vetoReasonUr: string;
  playbookId: BookPlaybookId;
  playbookNameEn: string;
  playbookNameUr: string;
  bookCitation: string;
  adx: number;
  plusDI: number;
  minusDI: number;
  regime: MarketRegime;
  vwap: number;
  priceVsVwap: 'ABOVE' | 'BELOW' | 'AT';
  divergence: DivergenceKind;
  fvgBias: 'BULLISH' | 'BEARISH' | 'NONE';
  fibPullbackAligned: 'BULLISH' | 'BEARISH' | 'NONE';
  turtleSoupBias: 'BULLISH' | 'BEARISH' | 'NONE';
  holyGrailBias: 'BULLISH' | 'BEARISH' | 'NONE';
  orderBlockSecondEntryBias?: 'BULLISH' | 'BEARISH' | 'NONE';
  roundNumberTrap?: 'UP_TRAP' | 'DOWN_TRAP' | 'NONE';
  emaOverextended?: 'BULL_STRETCHED' | 'BEAR_STRETCHED' | 'NONE';
  deadZoneChop?: boolean;
  climaxExhaustion: 'BULL_CLIMAX' | 'BEAR_CLIMAX' | 'NONE';
  srFlip: 'BULLISH_FLIP' | 'BEARISH_FLIP' | 'NONE';
  majorSupport: number;
  majorResistance: number;
  backtest: BacktestSnapshot;
  candleScan?: CandleScanVerdict;
  session?: GlobalSessionContext;
  softPenaltyPts?: number;
  softPenaltyNotes?: string[];
  signals: string[];
  summaryEn: string;
  summaryUr: string;
}

export interface WeightedTradeScoreInput {
  trendMtfAligned: boolean;
  mtfAlignmentScore?: number; // 0..100
  macroMatches?: boolean; // 4D/2D/1D matches direction
  midTermMatches?: boolean; // 20m/1H matches direction
  atKeyZone: boolean; // S/R, OB, FVG, VWAP, Round Number
  hasOrderBlockOrFvg?: boolean;
  hasVwapSupport?: boolean;
  hasPatternOrCandleConfirm: boolean;
  hasOrderflowConfirm?: boolean;
  hasOscillatorConfirm?: boolean; // RSI / Stoch / CCI
  sessionRegime?: GlobalSessionContext['regime'];
  backtestWinRate?: number;
  backtestTotal?: number;
  memoryWinRate?: number;
  strategyVotesFor?: number;
  strategyVotesAgainst?: number;
  deadZonePenalty?: boolean; // 0.28-0.42x ATR
  overextensionPenalty?: boolean; // 2.45-3.2x ATR
  extremeBlockReason?: string | null;
}

export interface WeightedTradeScoreResult {
  score: number; // 0..100
  grade: 'STRONG' | 'VALID' | 'SKIP';
  riskTag: 'NORMAL' | 'LOW_MODERATE' | 'NONE';
  targetInstruction: 'TP2/TP3' | 'TP1/TP2' | 'WAIT';
  breakdown: {
    trendMtfPts: number; // max 30
    keyZonePts: number; // max 30
    entryTriggerPts: number; // max 25
    sessionAndEdgePts: number; // max 15
    penalties: number; // negative or 0
  };
  debugReasons: string[];
}

/**
 * Pure deterministic 0–100 Weighted Trade Scoring Engine (eliminates brittle AND-blocking):
 * - Trend & MTF Structure (4D/2D/1D/20m/5m): Max 30 pts
 * - Key Zone (S/R, OB, FVG, VWAP, Round Number): Max 30 pts
 * - Entry Trigger (Patterns, Orderflow/CVD, RSI/Stoch/CCI): Max 25 pts
 * - Session Timing + Live Backtest + Strategy Memory Bonus: Max 15 pts
 * Thresholds: >=75 STRONG, 62–74 VALID, <62 SKIP.
 */
export function computeWeightedTradeScore(
  input: WeightedTradeScoreInput
): WeightedTradeScoreResult {
  const debugReasons: string[] = [];

  // 1. Trend & MTF Structure (max 30)
  let trendMtfPts = 6;
  if (typeof input.mtfAlignmentScore === 'number') {
    trendMtfPts = Math.round(Math.min(18, Math.max(0, (input.mtfAlignmentScore / 100) * 18)));
  } else if (input.trendMtfAligned) {
    trendMtfPts = 18;
  }
  if (input.macroMatches) trendMtfPts += 7;
  if (input.midTermMatches) trendMtfPts += 5;
  trendMtfPts = Math.min(30, trendMtfPts);
  if (trendMtfPts < 15) debugReasons.push(`Weak MTF alignment (${trendMtfPts}/30)`);

  // 2. Key Zone (max 30)
  let keyZonePts = 8;
  if (input.atKeyZone) keyZonePts += 10;
  if (input.hasOrderBlockOrFvg) keyZonePts += 7;
  if (input.hasVwapSupport) keyZonePts += 5;
  keyZonePts = Math.min(30, keyZonePts);
  if (keyZonePts < 16) debugReasons.push(`Price mid-range away from key zone (${keyZonePts}/30)`);

  // 3. Entry Trigger (max 25)
  let entryTriggerPts = 4;
  if (input.hasPatternOrCandleConfirm) entryTriggerPts += 10;
  if (input.hasOrderflowConfirm) entryTriggerPts += 6;
  if (input.hasOscillatorConfirm) entryTriggerPts += 5;
  const netVotes = (input.strategyVotesFor ?? 0) - (input.strategyVotesAgainst ?? 0);
  if (netVotes >= 3) entryTriggerPts += 4;
  else if (netVotes >= 1) entryTriggerPts += 2;
  entryTriggerPts = Math.min(25, entryTriggerPts);
  if (entryTriggerPts < 12) debugReasons.push(`Missing strong trigger candle/orderflow (${entryTriggerPts}/25)`);

  // 4. Session Timing + Live Backtest + Strategy Memory (max 15)
  let sessionAndEdgePts = 5;
  if (input.sessionRegime === 'OVERLAP_BREAKOUT' || input.sessionRegime === 'TREND_MOMENTUM') {
    sessionAndEdgePts += 4;
  } else if (input.sessionRegime === 'LOW_LIQUIDITY') {
    sessionAndEdgePts -= 3;
    debugReasons.push('Low-liquidity session window (-3)');
  }
  if ((input.backtestTotal ?? 0) >= 5 && typeof input.backtestWinRate === 'number') {
    if (input.backtestWinRate >= 60) sessionAndEdgePts += 4;
    else if (input.backtestWinRate >= 52) sessionAndEdgePts += 2;
  }
  if (typeof input.memoryWinRate === 'number' && input.memoryWinRate >= 58) {
    sessionAndEdgePts += 2;
  }
  sessionAndEdgePts = Math.max(0, Math.min(15, sessionAndEdgePts));

  // Soft penalties instead of hard vetos
  let penalties = 0;
  if (input.deadZonePenalty) {
    penalties -= 15;
    debugReasons.push('Grimes soft dead-zone (0.28–0.42x ATR): -15 pts');
  }
  if (input.overextensionPenalty) {
    penalties -= 10;
    debugReasons.push('Minervini soft overextension (2.45–3.2x ATR): -10 pts');
  }
  if (
    (input.backtestTotal ?? 0) >= 5 &&
    typeof input.backtestWinRate === 'number' &&
    input.backtestWinRate >= 48 &&
    input.backtestWinRate < 52
  ) {
    penalties -= 8;
    debugReasons.push(`Borderline backtest ${input.backtestWinRate}% (48–52%): -8 pts`);
  }

  let score = Math.max(0, Math.min(100, trendMtfPts + keyZonePts + entryTriggerPts + sessionAndEdgePts + penalties));
  if (input.extremeBlockReason) {
    score = Math.min(score, 45);
    debugReasons.unshift(input.extremeBlockReason);
  }

  const grade: WeightedTradeScoreResult['grade'] =
    !input.extremeBlockReason && score >= 75
      ? 'STRONG'
      : !input.extremeBlockReason && score >= 62
        ? 'VALID'
        : 'SKIP';

  return {
    score,
    grade,
    riskTag: grade === 'STRONG' ? 'NORMAL' : grade === 'VALID' ? 'LOW_MODERATE' : 'NONE',
    targetInstruction: grade === 'STRONG' ? 'TP2/TP3' : grade === 'VALID' ? 'TP1/TP2' : 'WAIT',
    breakdown: {
      trendMtfPts,
      keyZonePts,
      entryTriggerPts,
      sessionAndEdgePts,
      penalties,
    },
    debugReasons,
  };
}

/**
 * Wilder's ADX (14) + DI+/DI- (John J. Murphy — Technical Analysis of the Financial Markets)
 */
export function calculateADX(candles: Candle[], period = 14): ADXResult {
  if (candles.length < period + 2) {
    return { adx: 20, plusDI: 20, minusDI: 20, regime: 'TRENDING' };
  }

  const trList: number[] = [];
  const plusDMList: number[] = [];
  const minusDMList: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prev = candles[i - 1];
    const upMove = cur.high - prev.high;
    const downMove = prev.low - cur.low;

    const plusDM = upMove > downMove && upMove > 0 ? upMove : 0;
    const minusDM = downMove > upMove && downMove > 0 ? downMove : 0;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close)
    );

    trList.push(tr);
    plusDMList.push(plusDM);
    minusDMList.push(minusDM);
  }

  let smoothTR = trList.slice(0, period).reduce((a, b) => a + b, 0);
  let smoothPlusDM = plusDMList.slice(0, period).reduce((a, b) => a + b, 0);
  let smoothMinusDM = minusDMList.slice(0, period).reduce((a, b) => a + b, 0);

  const dxValues: number[] = [];
  let latestPlusDI = 0;
  let latestMinusDI = 0;

  for (let i = period; i < trList.length; i++) {
    smoothTR = smoothTR - smoothTR / period + trList[i];
    smoothPlusDM = smoothPlusDM - smoothPlusDM / period + plusDMList[i];
    smoothMinusDM = smoothMinusDM - smoothMinusDM / period + minusDMList[i];

    const plusDI = smoothTR > 0 ? (smoothPlusDM / smoothTR) * 100 : 0;
    const minusDI = smoothTR > 0 ? (smoothMinusDM / smoothTR) * 100 : 0;
    const diSum = plusDI + minusDI;
    const dx = diSum > 0 ? (Math.abs(plusDI - minusDI) / diSum) * 100 : 0;

    dxValues.push(dx);
    latestPlusDI = plusDI;
    latestMinusDI = minusDI;
  }

  if (dxValues.length === 0) {
    return { adx: 20, plusDI: 20, minusDI: 20, regime: 'TRENDING' };
  }

  let adx =
    dxValues.slice(0, Math.min(period, dxValues.length)).reduce((a, b) => a + b, 0) /
    Math.min(period, dxValues.length);
  for (let i = period; i < dxValues.length; i++) {
    adx = (adx * (period - 1) + dxValues[i]) / period;
  }

  const roundedAdx = Number(adx.toFixed(1));
  const regime: MarketRegime =
    roundedAdx >= 26 ? 'STRONG_TREND' : roundedAdx >= 18 ? 'TRENDING' : 'CHOPPY';

  return {
    adx: roundedAdx,
    plusDI: Number(latestPlusDI.toFixed(1)),
    minusDI: Number(latestMinusDI.toFixed(1)),
    regime,
  };
}

/**
 * Institutional Session VWAP (Futures & Spot Orderflow Standard — Brian Shannon / Wyckoff)
 */
export function calculateVWAP(candles: Candle[], lookback = 48): number {
  const slice = candles.slice(-lookback);
  if (slice.length === 0) return 0;

  let pvSum = 0;
  let volSum = 0;
  for (const c of slice) {
    const typical = (c.high + c.low + c.close) / 3;
    const vol = c.volume > 0 ? c.volume : 1;
    pvSum += typical * vol;
    volSum += vol;
  }
  return volSum > 0 ? pvSum / volSum : slice[slice.length - 1].close;
}

/**
 * Multi-Touch Institutional Support & Resistance Zones + S/R Polarity Flip
 */
export function detectSwingZones(candles: Candle[], atr: number): SwingZonesResult {
  if (candles.length < 12) {
    const last = candles[candles.length - 1];
    return {
      majorSupport: last?.low ?? 0,
      majorResistance: last?.high ?? 0,
      supportTouches: 1,
      resistanceTouches: 1,
      srFlip: 'NONE',
    };
  }

  const slice = candles.slice(-50);
  const swingHighs: number[] = [];
  const swingLows: number[] = [];

  for (let i = 2; i < slice.length - 2; i++) {
    const cur = slice[i];
    if (
      cur.high >= slice[i - 1].high &&
      cur.high >= slice[i - 2].high &&
      cur.high >= slice[i + 1].high &&
      cur.high >= slice[i + 2].high
    ) {
      swingHighs.push(cur.high);
    }
    if (
      cur.low <= slice[i - 1].low &&
      cur.low <= slice[i - 2].low &&
      cur.low <= slice[i + 1].low &&
      cur.low <= slice[i + 2].low
    ) {
      swingLows.push(cur.low);
    }
  }

  const tol = Math.max(atr * 0.45, slice[slice.length - 1].close * 0.00025);

  const pickStrongestCluster = (levels: number[], fallback: number) => {
    if (levels.length === 0) return { level: fallback, touches: 1 };
    let bestLevel = levels[levels.length - 1];
    let bestTouches = 1;
    for (const lvl of levels) {
      const cluster = levels.filter((other) => Math.abs(other - lvl) <= tol);
      if (cluster.length > bestTouches) {
        bestTouches = cluster.length;
        bestLevel = cluster.reduce((a, b) => a + b, 0) / cluster.length;
      }
    }
    return { level: bestLevel, touches: bestTouches };
  };

  const fallbackSupport = Math.min(...slice.slice(-30).map((c) => c.low));
  const fallbackResist = Math.max(...slice.slice(-30).map((c) => c.high));

  const sup = pickStrongestCluster(swingLows, fallbackSupport);
  const res = pickStrongestCluster(swingHighs, fallbackResist);

  let srFlip: SwingZonesResult['srFlip'] = 'NONE';
  const latest = slice[slice.length - 1];
  const prevClosed = slice[slice.length - 2];

  const priorHighs = swingHighs.slice(0, -1);
  const priorLows = swingLows.slice(0, -1);

  for (const oldRes of priorHighs.slice(-3)) {
    if (
      prevClosed.close > oldRes &&
      latest.low <= oldRes + tol * 0.85 &&
      latest.close >= oldRes
    ) {
      srFlip = 'BULLISH_FLIP';
      break;
    }
  }

  if (srFlip === 'NONE') {
    for (const oldSup of priorLows.slice(-3)) {
      if (
        prevClosed.close < oldSup &&
        latest.high >= oldSup - tol * 0.85 &&
        latest.close <= oldSup
      ) {
        srFlip = 'BEARISH_FLIP';
        break;
      }
    }
  }

  return {
    majorSupport: sup.level,
    majorResistance: res.level,
    supportTouches: sup.touches,
    resistanceTouches: res.touches,
    srFlip,
  };
}

/**
 * Raschke & Connors "Turtle Soup" 20-Bar Failed Breakout Reversal
 * + "Holy Grail" High-ADX EMA21 Pullback Reclaim
 */
export function detectRaschkeSetups(
  candles: Candle[],
  technical: TechnicalSummary,
  adx: number,
  atr: number
): { turtleSoupBias: 'BULLISH' | 'BEARISH' | 'NONE'; holyGrailBias: 'BULLISH' | 'BEARISH' | 'NONE' } {
  const closed = candles.length >= 22 ? candles.slice(0, -1) : candles;
  if (closed.length < 20) {
    return { turtleSoupBias: 'NONE', holyGrailBias: 'NONE' };
  }

  const c1 = closed[closed.length - 1];
  const priorWindow = closed.slice(-21, -1);
  const priorHigh20 = Math.max(...priorWindow.map((c) => c.high));
  const priorLow20 = Math.min(...priorWindow.map((c) => c.low));

  let turtleSoupBias: 'BULLISH' | 'BEARISH' | 'NONE' = 'NONE';
  if (c1.low < priorLow20 && c1.close > priorLow20 && c1.close > c1.open) {
    turtleSoupBias = 'BULLISH';
  } else if (c1.high > priorHigh20 && c1.close < priorHigh20 && c1.close < c1.open) {
    turtleSoupBias = 'BEARISH';
  }

  let holyGrailBias: 'BULLISH' | 'BEARISH' | 'NONE' = 'NONE';
  const emaTol = Math.max(atr * 0.65, c1.close * 0.00025);
  if (adx >= 24 && technical.ema21 > 0) {
    if (
      technical.trend === 'UPTREND' &&
      c1.low <= technical.ema21 + emaTol &&
      c1.close > technical.ema21 &&
      c1.close > c1.open
    ) {
      holyGrailBias = 'BULLISH';
    } else if (
      technical.trend === 'DOWNTREND' &&
      c1.high >= technical.ema21 - emaTol &&
      c1.close < technical.ema21 &&
      c1.close < c1.open
    ) {
      holyGrailBias = 'BEARISH';
    }
  }

  return { turtleSoupBias, holyGrailBias };
}

/**
 * Regular RSI Divergence Detector (J. Welles Wilder / Andrew Cardwell)
 */
export function detectRSIDivergence(candles: Candle[]): DivergenceKind {
  if (candles.length < 28) return 'NONE';
  const closed = candles.slice(0, -1);
  if (closed.length < 24) return 'NONE';

  const closes = closed.map((c) => c.close);
  const midpoint = closed.length - 10;
  const earlierSlice = closed.slice(Math.max(0, midpoint - 12), midpoint);
  const recentSlice = closed.slice(midpoint);

  if (earlierSlice.length < 5 || recentSlice.length < 5) return 'NONE';

  let earlyLowIdx = 0;
  let earlyHighIdx = 0;
  for (let i = 1; i < earlierSlice.length; i++) {
    if (earlierSlice[i].low < earlierSlice[earlyLowIdx].low) earlyLowIdx = i;
    if (earlierSlice[i].high > earlierSlice[earlyHighIdx].high) earlyHighIdx = i;
  }

  let recentLowIdx = 0;
  let recentHighIdx = 0;
  for (let i = 1; i < recentSlice.length; i++) {
    if (recentSlice[i].low < recentSlice[recentLowIdx].low) recentLowIdx = i;
    if (recentSlice[i].high > recentSlice[recentHighIdx].high) recentHighIdx = i;
  }

  const earlyStart = Math.max(0, midpoint - 12);
  const earlyLowGlobal = earlyStart + earlyLowIdx;
  const earlyHighGlobal = earlyStart + earlyHighIdx;
  const recentLowGlobal = midpoint + recentLowIdx;
  const recentHighGlobal = midpoint + recentHighIdx;

  const rsiAt = (idx: number) => calculateRSI(closes.slice(0, Math.max(15, idx + 1)), 14);

  const earlyLowPrice = closed[earlyLowGlobal].low;
  const recentLowPrice = closed[recentLowGlobal].low;
  const earlyLowRsi = rsiAt(earlyLowGlobal);
  const recentLowRsi = rsiAt(recentLowGlobal);

  if (recentLowPrice < earlyLowPrice && recentLowRsi >= earlyLowRsi + 3.5 && recentLowRsi <= 45) {
    return 'BULLISH';
  }

  const earlyHighPrice = closed[earlyHighGlobal].high;
  const recentHighPrice = closed[recentHighGlobal].high;
  const earlyHighRsi = rsiAt(earlyHighGlobal);
  const recentHighRsi = rsiAt(recentHighGlobal);

  if (recentHighPrice > earlyHighPrice && recentHighRsi <= earlyHighRsi - 3.5 && recentHighRsi >= 55) {
    return 'BEARISH';
  }

  return 'NONE';
}

/**
 * 3-Candle Institutional Fair Value Gap (ICT) + Fibonacci 0.5–0.618 Golden Pullback
 */
export function detectFvgAndFibPullback(
  candles: Candle[]
): { fvgBias: 'BULLISH' | 'BEARISH' | 'NONE'; fibPullbackAligned: 'BULLISH' | 'BEARISH' | 'NONE' } {
  if (candles.length < 16) {
    return { fvgBias: 'NONE', fibPullbackAligned: 'NONE' };
  }

  const closed = candles.slice(0, -1);
  let fvgBias: 'BULLISH' | 'BEARISH' | 'NONE' = 'NONE';
  const latestClose = closed[closed.length - 1].close;

  for (let i = closed.length - 1; i >= Math.max(2, closed.length - 5); i--) {
    const cLeft = closed[i - 2];
    const cRight = closed[i];
    if (cLeft.high < cRight.low && latestClose >= cLeft.high) {
      fvgBias = 'BULLISH';
      break;
    }
    if (cLeft.low > cRight.high && latestClose <= cLeft.low) {
      fvgBias = 'BEARISH';
      break;
    }
  }

  const impulseSlice = closed.slice(-16);
  let hi = -Infinity;
  let lo = Infinity;
  let hiIdx = 0;
  let loIdx = 0;
  for (let i = 0; i < impulseSlice.length; i++) {
    if (impulseSlice[i].high > hi) {
      hi = impulseSlice[i].high;
      hiIdx = i;
    }
    if (impulseSlice[i].low < lo) {
      lo = impulseSlice[i].low;
      loIdx = i;
    }
  }

  let fibPullbackAligned: 'BULLISH' | 'BEARISH' | 'NONE' = 'NONE';
  const span = hi - lo;
  if (span > 0) {
    if (hiIdx > loIdx) {
      const retrace = (hi - latestClose) / span;
      if (retrace >= 0.38 && retrace <= 0.65) {
        fibPullbackAligned = 'BULLISH';
      }
    } else if (loIdx > hiIdx) {
      const retrace = (latestClose - lo) / span;
      if (retrace >= 0.38 && retrace <= 0.65) {
        fibPullbackAligned = 'BEARISH';
      }
    }
  }

  return { fvgBias, fibPullbackAligned };
}

/**
 * Al Brooks Climax Exhaustion Filter:
 * Rejects chasing giant climax bars (body >= 2.1x ATR) which snap back immediately on the next bar.
 */
export function detectClimaxExhaustion(
  candles: Candle[],
  atr14: number
): 'BULL_CLIMAX' | 'BEAR_CLIMAX' | 'NONE' {
  if (candles.length < 4 || atr14 <= 0) return 'NONE';
  const closed = candles[candles.length - 2];
  const body = Math.abs(closed.close - closed.open);
  if (body < atr14 * 2.1) return 'NONE';
  return closed.close > closed.open ? 'BULL_CLIMAX' : 'BEAR_CLIMAX';
}

/**
 * Kathy Lien / Jesse Livermore Psychological Round-Number Trap Detector:
 * Prevents buying directly underneath major .00/.50/000 liquidity ceilings or selling right onto major round floors.
 */
export function detectRoundNumberTrap(
  price: number,
  atr14: number,
  volRatio: number,
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL'
): 'UP_TRAP' | 'DOWN_TRAP' | 'NONE' {
  if (!Number.isFinite(price) || price <= 0 || atr14 <= 0 || bias === 'NEUTRAL' || volRatio >= 1.25) {
    return 'NONE';
  }

  let step = 0.005;
  if (price >= 10_000) step = 500;
  else if (price >= 1_000) step = 50;
  else if (price >= 200) step = 5;
  else if (price >= 50) step = 1;
  else if (price >= 5) step = 0.5;

  if (step < atr14 * 1.6) return 'NONE';

  const nearestAbove = Math.ceil(price / step) * step;
  const nearestBelow = Math.floor(price / step) * step;
  const distAbove = nearestAbove - price;
  const distBelow = price - nearestBelow;
  const tol = atr14 * 0.32;

  if (bias === 'BULLISH' && distAbove > 0 && distAbove <= tol) {
    return 'UP_TRAP';
  }
  if (bias === 'BEARISH' && distBelow > 0 && distBelow <= tol) {
    return 'DOWN_TRAP';
  }
  return 'NONE';
}

/**
 * Mark Minervini / Raschke EMA9 Rubber-Band Overextension Guard:
 * Hard-blocks only extreme blow-offs (>3.2x ATR, or >3.7x for Gold/Crypto);
 * 2.45–3.2x ATR is handled as a soft -10 pt weighted penalty.
 */
export function detectEmaOverextension(
  price: number,
  ema9: number,
  atr14: number,
  rsi14: number,
  isHighVolAsset = false,
  hardMultOverride?: number
): 'BULL_STRETCHED' | 'BEAR_STRETCHED' | 'NONE' {
  if (atr14 <= 0 || ema9 <= 0 || price <= 0) return 'NONE';
  const dist = price - ema9;
  const hardMult =
    typeof hardMultOverride === 'number' && hardMultOverride > 0
      ? hardMultOverride
      : isHighVolAsset
        ? 3.7
        : 2.45;
  if (dist > atr14 * hardMult && rsi14 >= 72) return 'BULL_STRETCHED';
  if (dist < -atr14 * hardMult && rsi14 <= 28) return 'BEAR_STRETCHED';
  return 'NONE';
}

export function detectSoftEmaOverextension(
  price: number,
  ema9: number,
  atr14: number,
  rsi14: number
): boolean {
  if (atr14 <= 0 || ema9 <= 0 || price <= 0) return false;
  const dist = Math.abs(price - ema9);
  return dist > atr14 * 2.45 && dist <= atr14 * 3.7 && (rsi14 >= 68 || rsi14 <= 32);
}

/**
 * Adam Grimes Dead-Zone Low-Body Coin-Flip Guard:
 * Hard-blocks only extreme dead flatlines (<0.28x ATR);
 * 0.28–0.42x ATR is converted into a soft -15 pt weighted penalty.
 */
export function detectDeadZoneChop(candles: Candle[], atr14: number): boolean {
  if (candles.length < 8 || atr14 <= 0) return false;
  const closed = candles.slice(-6, -1);
  if (closed.length < 5) return false;
  let totalRange = 0;
  let totalBodyRatio = 0;
  for (const c of closed) {
    const r = Math.max(c.high - c.low, 0);
    const b = Math.abs(c.close - c.open);
    totalRange += r;
    totalBodyRatio += r > 0 ? b / r : 0;
  }
  const avgRange = totalRange / closed.length;
  const avgBodyRatio = totalBodyRatio / closed.length;
  return avgRange < atr14 * 0.28 && avgBodyRatio < 0.28;
}

export function detectSoftDeadZone(candles: Candle[], atr14: number): boolean {
  if (candles.length < 8 || atr14 <= 0) return false;
  const closed = candles.slice(-6, -1);
  if (closed.length < 5) return false;
  let totalRange = 0;
  let totalBodyRatio = 0;
  for (const c of closed) {
    const r = Math.max(c.high - c.low, 0);
    const b = Math.abs(c.close - c.open);
    totalRange += r;
    totalBodyRatio += r > 0 ? b / r : 0;
  }
  const avgRange = totalRange / closed.length;
  const avgBodyRatio = totalBodyRatio / closed.length;
  return avgRange >= atr14 * 0.28 && avgRange < atr14 * 0.42 && avgBodyRatio < 0.34;
}

/**
 * ICT Institutional Order Block Mitigation + Al Brooks 2nd-Entry Pullback (H2/L2) Detector
 */
export function detectOrderBlockAndSecondEntry(
  candles: Candle[],
  ema21: number,
  atr14: number
): 'BULLISH' | 'BEARISH' | 'NONE' {
  if (candles.length < 12 || atr14 <= 0 || ema21 <= 0) return 'NONE';
  const closed = candles.slice(0, -1);
  const c1 = closed[closed.length - 1];
  if (!c1) return 'NONE';

  const tol = Math.max(atr14 * 0.45, c1.close * 0.0002);
  // Look back 3..9 closed bars for an opposite-color Order Block before strong >=1.3x ATR displacement
  const start = Math.max(1, closed.length - 9);
  for (let i = closed.length - 3; i >= start; i--) {
    const ob = closed[i];
    const disp = closed[i + 1];
    if (!ob || !disp) continue;
    const dispBody = disp.close - disp.open;

    // Bullish Order Block (last bearish bar before explosive bullish displacement) retested cleanly
    if (
      ob.close < ob.open &&
      dispBody >= atr14 * 1.25 &&
      c1.low <= ob.high + tol &&
      c1.close >= ob.low &&
      c1.close > c1.open &&
      c1.close >= ema21 - tol * 0.5
    ) {
      return 'BULLISH';
    }

    // Bearish Order Block (last bullish bar before explosive bearish displacement) retested cleanly
    if (
      ob.close > ob.open &&
      dispBody <= -atr14 * 1.25 &&
      c1.high >= ob.low - tol &&
      c1.close <= ob.high &&
      c1.close < c1.open &&
      c1.close <= ema21 + tol * 0.5
    ) {
      return 'BEARISH';
    }
  }
  return 'NONE';
}

/**
 * 100-Year Candle-by-Candle Anatomy & Next-Candle Sequence Scanner
 * (Steve Nison + Al Brooks + Bob Volman + Thomas Bulkowski):
 */
export function analyzeNextCandleSetup(candles: Candle[], atr14: number): CandleScanVerdict {
  const closed = candles.length >= 6 ? candles.slice(0, -1) : candles;
  const c1 = closed[closed.length - 1];
  const c2 = closed[closed.length - 2];
  const c3 = closed[closed.length - 3];

  if (!c1 || !c2) {
    return {
      nextCandleBias: 'NEUTRAL',
      candleScore: 0,
      bodyRatio: 0,
      upperWickRatio: 0,
      lowerWickRatio: 0,
      isAlternatingChop: false,
      isBarbwireOverlap: false,
      opposingWickTrap: 'NONE',
      streakExhaustion: 'NONE',
      candleVetoDirection: null,
      reasonEn: 'Waiting for closed candle sequence.',
      reasonUr: 'کینڈلز مکمل ہونے کا انتظار ہے۔',
    };
  }

  const range1 = Math.max(c1.high - c1.low, 1e-9);
  const body1 = Math.abs(c1.close - c1.open);
  const upperWick1 = c1.high - Math.max(c1.open, c1.close);
  const lowerWick1 = Math.min(c1.open, c1.close) - c1.low;
  const bodyRatio = Number((body1 / range1).toFixed(2));
  const upperWickRatio = Number((upperWick1 / range1).toFixed(2));
  const lowerWickRatio = Number((lowerWick1 / range1).toFixed(2));
  const closeLoc = (c1.close - c1.low) / range1;

  const isBull1 = c1.close > c1.open;
  const isBear1 = c1.close < c1.open;
  const isBull2 = c2.close > c2.open;
  const isBear2 = c2.close < c2.open;

  // 1. Alternating Color Chop Check over last 6 closed candles (prevents 1-win / 1-loss ping-pong!)
  const recent6 = closed.slice(-6);
  let flips = 0;
  for (let i = 1; i < recent6.length; i++) {
    const prevBull = recent6[i - 1].close >= recent6[i - 1].open;
    const curBull = recent6[i].close >= recent6[i].open;
    if (prevBull !== curBull) flips++;
  }
  const isAlternatingChop = recent6.length >= 6 && flips >= 5;

  // 1b. Bob Volman / Al Brooks Barbwire Overlapping Doji/Spinning-Top Noise Check
  const recent4 = closed.slice(-4);
  let smallWickyBars = 0;
  for (const bar of recent4) {
    const r = Math.max(bar.high - bar.low, 1e-9);
    const b = Math.abs(bar.close - bar.open);
    if (b / r <= 0.34) smallWickyBars++;
  }
  const isBarbwireOverlap = recent4.length >= 4 && smallWickyBars >= 3 && bodyRatio < 0.48;

  // 2. Opposing Rejection Wick Trap on closed signal candle
  let opposingWickTrap: CandleScanVerdict['opposingWickTrap'] = 'NONE';
  if (upperWickRatio >= 0.42 && upperWick1 > body1 * 1.1) {
    opposingWickTrap = 'UP_TRAP';
  } else if (lowerWickRatio >= 0.42 && lowerWick1 > body1 * 1.1) {
    opposingWickTrap = 'DOWN_TRAP';
  }

  // 3. Over-extended same-color candle streak (5+ straight candles without pullback)
  let bullStreak = 0;
  let bearStreak = 0;
  for (let i = closed.length - 1; i >= 0; i--) {
    const bar = closed[i];
    if (bar.close > bar.open && bearStreak === 0) bullStreak++;
    else if (bar.close < bar.open && bullStreak === 0) bearStreak++;
    else break;
  }
  const streakExhaustion: CandleScanVerdict['streakExhaustion'] =
    bullStreak >= 5 ? 'BULL_EXTENDED' : bearStreak >= 5 ? 'BEAR_EXTENDED' : 'NONE';

  // 4. Live forming candle internal extraction (intrabar rejection & reclaim pressure)
  const forming = candles.length >= 6 ? candles[candles.length - 1] : null;
  const formingBody = forming ? forming.close - forming.open : 0;
  const formingRange = forming ? Math.max(forming.high - forming.low, 1e-9) : 1e-9;
  const formingUpperWickRatio = forming
    ? (forming.high - Math.max(forming.open, forming.close)) / formingRange
    : 0;
  const formingLowerWickRatio = forming
    ? (Math.min(forming.open, forming.close) - forming.low) / formingRange
    : 0;
  const formingCloseLoc = forming ? (forming.close - forming.low) / formingRange : 0.5;

  const sharpLiveDrop = Boolean(atr14 > 0 && formingBody < -atr14 * 1.35);
  const sharpLiveSpike = Boolean(atr14 > 0 && formingBody > atr14 * 1.35);
  const formingUpperTrap = Boolean(
    forming &&
      atr14 > 0 &&
      formingRange > atr14 * 0.28 &&
      formingUpperWickRatio >= 0.5 &&
      formingCloseLoc <= 0.42
  );
  const formingLowerTrap = Boolean(
    forming &&
      atr14 > 0 &&
      formingRange > atr14 * 0.28 &&
      formingLowerWickRatio >= 0.5 &&
      formingCloseLoc >= 0.58
  );

  let candleVetoDirection: CandleScanVerdict['candleVetoDirection'] = null;
  if ((isAlternatingChop && bodyRatio < 0.62) || isBarbwireOverlap) {
    candleVetoDirection = 'BOTH';
  } else if (
    opposingWickTrap === 'UP_TRAP' ||
    streakExhaustion === 'BULL_EXTENDED' ||
    sharpLiveDrop ||
    formingUpperTrap
  ) {
    candleVetoDirection = 'UP';
  } else if (
    opposingWickTrap === 'DOWN_TRAP' ||
    streakExhaustion === 'BEAR_EXTENDED' ||
    sharpLiveSpike ||
    formingLowerTrap
  ) {
    candleVetoDirection = 'DOWN';
  }

  // 5. Score Next-Candle Direction from Pure Candle Structure + Inside-Candle Absorption
  let bullPts = 0;
  let bearPts = 0;

  if (isBull1 && bodyRatio >= 0.42 && closeLoc >= 0.65 && upperWickRatio <= 0.3) {
    bullPts += 12;
  } else if (isBull1 && bodyRatio >= 0.34 && closeLoc >= 0.6 && upperWickRatio <= 0.36) {
    bullPts += 9;
  }
  if (isBear1 && bodyRatio >= 0.42 && closeLoc <= 0.35 && lowerWickRatio <= 0.3) {
    bearPts += 12;
  } else if (isBear1 && bodyRatio >= 0.34 && closeLoc <= 0.4 && lowerWickRatio <= 0.36) {
    bearPts += 9;
  }

  if (isBull1 && c1.close > c2.high && c1.low >= c2.low * 0.9995) {
    bullPts += 8;
  } else if (isBull1 && c1.close > c2.close && c1.low >= c2.low * 0.999) {
    bullPts += 5;
  }
  if (isBear1 && c1.close < c2.low && c1.high <= c2.high * 1.0005) {
    bearPts += 8;
  } else if (isBear1 && c1.close < c2.close && c1.high <= c2.high * 1.001) {
    bearPts += 5;
  }

  if (lowerWickRatio >= 0.46 && closeLoc >= 0.62 && isBear2) {
    bullPts += 10;
  }
  if (upperWickRatio >= 0.46 && closeLoc <= 0.38 && isBull2) {
    bearPts += 10;
  }

  if (c3 && c1.low > c2.low && c2.low > c3.low && isBull1) {
    bullPts += 4;
  }
  if (c3 && c1.high < c2.high && c2.high < c3.high && isBear1) {
    bearPts += 4;
  }

  if (forming && atr14 > 0) {
    if (formingBody > atr14 * 0.14 && !sharpLiveSpike) bullPts += 3;
    else if (formingBody < -atr14 * 0.14 && !sharpLiveDrop) bearPts += 3;

    // Live inside-candle wick rejection & close-reclaim scoring
    if (formingLowerWickRatio >= 0.36 && formingCloseLoc >= 0.65 && !formingUpperTrap) {
      bullPts += 4;
    } else if (formingUpperWickRatio >= 0.36 && formingCloseLoc <= 0.35 && !formingLowerTrap) {
      bearPts += 4;
    }
  }

  const net = bullPts - bearPts;
  const nextCandleBias: CandleScanVerdict['nextCandleBias'] =
    candleVetoDirection === 'BOTH'
      ? 'NEUTRAL'
      : net >= 8 && candleVetoDirection !== 'UP'
        ? 'BULLISH'
        : net <= -8 && candleVetoDirection !== 'DOWN'
          ? 'BEARISH'
          : 'NEUTRAL';

  const candleScore = Math.max(0, Math.abs(net));

  let reasonEn = `Candle Scan: ${isBull1 ? 'Bull' : isBear1 ? 'Bear' : 'Neutral'} body ${Math.round(bodyRatio * 100)}%, close loc ${Math.round(closeLoc * 100)}%.`;
  let reasonUr = `کینڈل سکین: ${isBull1 ? 'سبز' : isBear1 ? 'سرخ' : 'نیوٹرل'} باڈی ${Math.round(bodyRatio * 100)}%۔`;

  if (isBarbwireOverlap) {
    reasonEn = `Volman Barbwire Guard: overlapping wicky spinning tops detected (${smallWickyBars}/4) — skipping trap range.`;
    reasonUr = `وولمین بارب وائر گارڈ: لگاتار اوورلیپنگ ڈوجی/وک کینڈلز بن رہی ہیں — غلط ٹریڈ روک دی گئی۔`;
  } else if (candleVetoDirection === 'BOTH') {
    reasonEn = `Candle Chop Guard: ${flips}/5 alternating red-green bars detected — skipping coin-flip chop.`;
    reasonUr = `کینڈل چوپ گارڈ: لگاتار سرخ-سبز کینڈلز الٹ پلٹ ہو رہی ہیں (${flips}/5) — غلط ٹریڈ روک دی گئی۔`;
  } else if (opposingWickTrap === 'UP_TRAP') {
    reasonEn = `Candle Wick Guard: ${Math.round(upperWickRatio * 100)}% upper selling rejection wick blocks buying UP.`;
    reasonUr = `کینڈل وک گارڈ: اوپر سے ${Math.round(upperWickRatio * 100)}% ریجیکشن وک موجود ہے — اپ (UP) لگانا خطرناک ہے۔`;
  } else if (opposingWickTrap === 'DOWN_TRAP') {
    reasonEn = `Candle Wick Guard: ${Math.round(lowerWickRatio * 100)}% lower buying rejection wick blocks selling DOWN.`;
    reasonUr = `کینڈل وک گارڈ: نیچے سے ${Math.round(lowerWickRatio * 100)}% بائے ریجیکشن وک موجود ہے — ڈاؤن (DOWN) لگانا خطرناک ہے۔`;
  } else if (streakExhaustion === 'BULL_EXTENDED') {
    reasonEn = `Candle Streak Guard: ${bullStreak} consecutive green bars risk immediate red pullback.`;
    reasonUr = `کینڈل سٹریک گارڈ: لگاتار ${bullStreak} سبز کینڈلز بن چکی ہیں — اب سرخ واپسی کا خطرہ ہے۔`;
  } else if (streakExhaustion === 'BEAR_EXTENDED') {
    reasonEn = `Candle Streak Guard: ${bearStreak} consecutive red bars risk immediate green bounce.`;
    reasonUr = `کینڈل سٹریک گارڈ: لگاتار ${bearStreak} سرخ کینڈلز بن چکی ہیں — اب سبز باؤنس کا خطرہ ہے۔`;
  } else if (nextCandleBias === 'BULLISH') {
    reasonEn = `Candle Brain CONFIRMS next candle UP: clean bullish close (${Math.round(closeLoc * 100)}% of bar range) with low upper resistance.`;
    reasonUr = `کینڈل برین کنفرمیشن: مضبوط سبز کلوزنگ (${Math.round(closeLoc * 100)}%) — اگلی کینڈل UP جانے کی مضبوط تیاری ہے۔`;
  } else if (nextCandleBias === 'BEARISH') {
    reasonEn = `Candle Brain CONFIRMS next candle DOWN: clean bearish close with seller control and low lower rejection.`;
    reasonUr = `کینڈل برین کنفرمیشن: مضبوط سرخ کلوزنگ — سیلرز کے دباؤ سے اگلی کینڈل DOWN جانے کی مضبوط تیاری ہے۔`;
  }

  return {
    nextCandleBias,
    candleScore,
    bodyRatio,
    upperWickRatio,
    lowerWickRatio,
    isAlternatingChop,
    isBarbwireOverlap,
    opposingWickTrap,
    streakExhaustion,
    candleVetoDirection,
    reasonEn,
    reasonUr,
  };
}

/**
 * Top-Down 5-Timeframe Confluence Analyzer (1D -> 1H -> 5m -> 2m -> 1m)
 * (Dow Theory + John Murphy + Adam Grimes + Mark Minervini)
 */
const MTF_ORDER: Array<{ key: ScanTimeframeKey; label: string; weight: number }> = [
  { key: '1d', label: '1D', weight: 3.0 },
  { key: '4h', label: '4H', weight: 2.3 },
  { key: '1h', label: '1H', weight: 2.5 },
  { key: '30m', label: '30M', weight: 2.2 },
  { key: '20m', label: '20M', weight: 2.1 },
  { key: '15m', label: '15M', weight: 2.1 },
  { key: '5m', label: '5M', weight: 2.0 },
  { key: '2m', label: '2M', weight: 1.5 },
  { key: '1m', label: '1M', weight: 1.5 },
];

export function computeOneMonthMacroCycle(dailyCandles: Candle[] | undefined): {
  macro1mBias: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
  macro1mRangePct: number;
  macroCycle1mEn: string;
  macroCycle1mUr: string;
} {
  if (!dailyCandles || dailyCandles.length < 15) {
    return {
      macro1mBias: 'SIDEWAYS',
      macro1mRangePct: 50,
      macroCycle1mEn: '1M Cycle: Collecting 30-day macro range',
      macroCycle1mUr: '1 ماہ کا میکرو سائیکل: 30 دن کا ڈیٹا جمع ہو رہا ہے',
    };
  }

  const monthSlice = dailyCandles.slice(-30);
  const firstClose = monthSlice[0].close;
  const lastClose = monthSlice[monthSlice.length - 1].close;
  const high30 = Math.max(...monthSlice.map((c) => c.high));
  const low30 = Math.min(...monthSlice.map((c) => c.low));
  const span30 = Math.max(high30 - low30, 1e-9);
  const posPct = Math.max(0, Math.min(100, Math.round(((lastClose - low30) / span30) * 100)));
  const netReturnPct = ((lastClose - firstClose) / Math.max(firstClose, 1e-9)) * 100;

  const tech1m = computeTechnicalSummary(monthSlice);
  let macro1mBias: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS' = tech1m.trend;
  if (macro1mBias === 'SIDEWAYS') {
    if (netReturnPct >= 1.2 && posPct >= 58) macro1mBias = 'UPTREND';
    else if (netReturnPct <= -1.2 && posPct <= 42) macro1mBias = 'DOWNTREND';
  }

  const dirLabelEn =
    macro1mBias === 'UPTREND' ? 'BULLISH' : macro1mBias === 'DOWNTREND' ? 'BEARISH' : 'RANGE';
  const dirLabelUr =
    macro1mBias === 'UPTREND' ? 'اوپر (BULLISH)' : macro1mBias === 'DOWNTREND' ? 'نیچے (BEARISH)' : 'سائیڈ ویز';
  const sign = netReturnPct >= 0 ? '+' : '';

  return {
    macro1mBias,
    macro1mRangePct: posPct,
    macroCycle1mEn: `1M Macro Cycle: ${dirLabelEn} (${sign}${netReturnPct.toFixed(2)}% · ${posPct}% of 30d range)`,
    macroCycle1mUr: `1 ماہ کا میکرو سائیکل: ${dirLabelUr} (${sign}${netReturnPct.toFixed(2)}% · 30 دن کی رینج میں ${posPct}%)`,
  };
}

export function analyzeMultiTimeframeMatrix(
  bundle: Partial<Record<ScanTimeframeKey, Candle[]>>
): MultiTimeframeMatrix {
  const snapshots: TimeframeBiasSnapshot[] = [];
  let bullWeight = 0;
  let bearWeight = 0;
  let totalWeight = 0;
  let bullishCount = 0;
  let bearishCount = 0;
  let neutralCount = 0;

  for (const cfg of MTF_ORDER) {
    const tfCandles = bundle[cfg.key];
    if (!tfCandles || tfCandles.length < 12) continue;

    const tech = computeTechnicalSummary(tfCandles);
    const adxData = calculateADX(tfCandles, 14);
    const atr = tech.atr14 && tech.atr14 > 0 ? tech.atr14 : calculateATR(tfCandles, 14);
    const candleScan = analyzeNextCandleSetup(tfCandles, atr);

    const span = Math.max(tech.resistanceLevel - tech.supportLevel, 1e-9);
    const pos = (tech.currentPrice - tech.supportLevel) / span;
    const keyLevelProximity: TimeframeBiasSnapshot['keyLevelProximity'] =
      pos <= 0.24 ? 'AT_SUPPORT' : pos >= 0.76 ? 'AT_RESISTANCE' : 'MID_RANGE';

    let pts = 0;
    if (tech.trend === 'UPTREND') pts += 2;
    else if (tech.trend === 'DOWNTREND') pts -= 2;

    if (tech.structureBias === 'BULLISH') pts += 1;
    else if (tech.structureBias === 'BEARISH') pts -= 1;

    if (tech.ema9 > tech.ema21 && tech.currentPrice > tech.ema21) pts += 1;
    else if (tech.ema9 < tech.ema21 && tech.currentPrice < tech.ema21) pts -= 1;

    if (tech.macdHistogram > 0 && tech.rsi14 >= 51) pts += 1;
    else if (tech.macdHistogram < 0 && tech.rsi14 <= 49) pts -= 1;

    if (candleScan.nextCandleBias === 'BULLISH') pts += 1;
    else if (candleScan.nextCandleBias === 'BEARISH') pts -= 1;

    const bias: TimeframeBiasSnapshot['bias'] =
      pts >= 2 ? 'UP' : pts <= -2 ? 'DOWN' : 'NEUTRAL';

    totalWeight += cfg.weight;
    if (bias === 'UP') {
      bullWeight += cfg.weight;
      bullishCount++;
    } else if (bias === 'DOWN') {
      bearWeight += cfg.weight;
      bearishCount++;
    } else {
      neutralCount++;
    }

    snapshots.push({
      timeframe: cfg.key,
      label: cfg.label,
      trend: tech.trend,
      structureBias: tech.structureBias ?? 'NEUTRAL',
      candleBias: candleScan.nextCandleBias,
      rsi14: tech.rsi14,
      adx: adxData.adx,
      bias,
      keyLevelProximity,
    });
  }

  const macro1m = computeOneMonthMacroCycle(bundle['1d']);
  const snap1d = snapshots.find((s) => s.timeframe === '1d');
  const snap4h = snapshots.find((s) => s.timeframe === '4h');
  const snap1h = snapshots.find((s) => s.timeframe === '1h');
  const snap5m = snapshots.find((s) => s.timeframe === '5m');
  const snap2m = snapshots.find((s) => s.timeframe === '2m');
  const snap1m = snapshots.find((s) => s.timeframe === '1m');

  let macroBias: MultiTimeframeMatrix['macroBias'] = 'SIDEWAYS';
  const htfUpVotes = [
    snap1d?.bias === 'UP',
    snap4h?.bias === 'UP',
    snap1h?.bias === 'UP',
  ].filter(Boolean).length;
  const htfDownVotes = [
    snap1d?.bias === 'DOWN',
    snap4h?.bias === 'DOWN',
    snap1h?.bias === 'DOWN',
  ].filter(Boolean).length;

  if (htfUpVotes > 0 && htfDownVotes === 0 && macro1m.macro1mBias !== 'DOWNTREND') {
    macroBias = 'UPTREND';
  } else if (htfDownVotes > 0 && htfUpVotes === 0 && macro1m.macro1mBias !== 'UPTREND') {
    macroBias = 'DOWNTREND';
  } else if (
    (snap1d?.bias === 'UP' && snap1h?.bias !== 'DOWN' && snap4h?.bias !== 'DOWN') ||
    (snap1h?.bias === 'UP' && snap1d?.bias !== 'DOWN' && snap4h?.bias !== 'DOWN')
  ) {
    macroBias = 'UPTREND';
  } else if (
    (snap1d?.bias === 'DOWN' && snap1h?.bias !== 'UP' && snap4h?.bias !== 'UP') ||
    (snap1h?.bias === 'DOWN' && snap1d?.bias !== 'UP' && snap4h?.bias !== 'UP')
  ) {
    macroBias = 'DOWNTREND';
  }

  const intradayVotes = [snap5m?.bias, snap2m?.bias, snap1m?.bias].filter(Boolean);
  const intraUp = intradayVotes.filter((v) => v === 'UP').length;
  const intraDown = intradayVotes.filter((v) => v === 'DOWN').length;
  const intradayBias: MultiTimeframeMatrix['intradayBias'] =
    intraUp >= 2 && intraDown === 0
      ? 'UP'
      : intraDown >= 2 && intraUp === 0
        ? 'DOWN'
        : 'NEUTRAL';

  let alignedDirection: MultiTimeframeMatrix['alignedDirection'] = 'CONFLICT';
  if (
    bullWeight > bearWeight &&
    bullishCount >= 3 &&
    macroBias !== 'DOWNTREND' &&
    intradayBias !== 'DOWN' &&
    !(snap1d?.bias === 'DOWN' && snap4h?.bias === 'DOWN')
  ) {
    alignedDirection = 'UP';
  } else if (
    bearWeight > bullWeight &&
    bearishCount >= 3 &&
    macroBias !== 'UPTREND' &&
    intradayBias !== 'UP' &&
    !(snap1d?.bias === 'UP' && snap4h?.bias === 'UP')
  ) {
    alignedDirection = 'DOWN';
  }

  const dominantWeight = Math.max(bullWeight, bearWeight);
  const alignmentScore =
    totalWeight > 0 ? Math.round((dominantWeight / totalWeight) * 100) : 0;

  let conflictReasonEn: string | null = null;
  let conflictReasonUr: string | null = null;
  if (alignedDirection === 'CONFLICT' && snapshots.length >= 3) {
    const upLabels = snapshots.filter((s) => s.bias === 'UP').map((s) => s.label).join('/');
    const downLabels = snapshots.filter((s) => s.bias === 'DOWN').map((s) => s.label).join('/');
    if (upLabels && downLabels) {
      conflictReasonEn = `1M–1m Macro Conflict (${upLabels} UP vs ${downLabels} DOWN) — waiting for alignment.`;
      conflictReasonUr = `میکرو ٹائم فریم اختلاف (${upLabels} اوپر جبکہ ${downLabels} نیچے) — 1D سے 1m کی مکمل مطابقت تک انتظار کریں۔`;
    } else {
      conflictReasonEn = `MTF Matrix lacks clean consensus (${macro1m.macroCycle1mEn}) — holding safely on WAIT.`;
      conflictReasonUr = `ملٹی ٹائم فریم میٹرکس ابھی متفق نہیں (${macro1m.macroCycle1mUr}) — غلط ٹریڈ روک دی گئی۔`;
    }
  }

  return {
    snapshots,
    macroBias,
    macro1mBias: macro1m.macro1mBias,
    macro1mRangePct: macro1m.macro1mRangePct,
    macroCycle1mEn: macro1m.macroCycle1mEn,
    macroCycle1mUr: macro1m.macroCycle1mUr,
    intradayBias,
    bullishCount,
    bearishCount,
    neutralCount,
    alignedDirection,
    alignmentScore,
    conflictReasonEn,
    conflictReasonUr,
  };
}

/**
 * Fast Deterministic Walk-Forward Live Chart Self-Backtester:
 */
export function runLiveChartBacktest(
  candles: Candle[],
  mode: 'TREND' | 'REVERSAL',
  lookbackBars = 48
): BacktestSnapshot {
  const closed = candles.slice(0, -1);
  if (closed.length < 30) {
    return { wins: 0, losses: 0, total: 0, winRate: 50 };
  }

  const closes = closed.map((c) => c.close);
  const ema9 = calculateEMA(closes, 9);
  const ema21 = calculateEMA(closes, 21);

  let wins = 0;
  let losses = 0;

  const startIdx = Math.max(22, closed.length - Math.max(30, lookbackBars));
  const endIdx = closed.length - 2;

  for (let i = startIdx; i <= endIdx; i++) {
    const cur = closed[i];
    const next = closed[i + 1];
    const body = cur.close - cur.open;
    const range = Math.max(cur.high - cur.low, 1e-9);
    const rsi = calculateRSI(closes.slice(0, i + 1), 14);

    let call: 'UP' | 'DOWN' | null = null;

    if (mode === 'TREND') {
      const bullTrend = ema9[i] > ema21[i] && cur.close > ema21[i];
      const bearTrend = ema9[i] < ema21[i] && cur.close < ema21[i];
      if (bullTrend && body > 0 && body / range >= 0.42 && rsi > 45 && rsi < 71) {
        call = 'UP';
      } else if (bearTrend && body < 0 && -body / range >= 0.42 && rsi < 55 && rsi > 29) {
        call = 'DOWN';
      }
    } else {
      const windowSlice = closed.slice(i - 15, i + 1);
      const localLow = Math.min(...windowSlice.map((c) => c.low));
      const localHigh = Math.max(...windowSlice.map((c) => c.high));
      const span = Math.max(localHigh - localLow, 1e-9);
      const pos = (cur.close - localLow) / span;
      if (pos <= 0.22 && rsi <= 36 && cur.close >= cur.open) {
        call = 'UP';
      } else if (pos >= 0.78 && rsi >= 64 && cur.close <= cur.open) {
        call = 'DOWN';
      }
    }

    if (!call) continue;
    if (next.close === cur.close) continue;

    const won =
      (call === 'UP' && next.close > cur.close) ||
      (call === 'DOWN' && next.close < cur.close);
    if (won) wins++;
    else losses++;
  }

  const total = wins + losses;
  const winRate = total > 0 ? Number(((wins / total) * 100).toFixed(1)) : 50;
  return { wins, losses, total, winRate };
}

/**
 * Unified 20-Book Institutional Trading Brain:
 * Steve Nison, John Murphy, Al Brooks, Thomas Bulkowski, Richard Wyckoff, ICT,
 * Brian Shannon VWAP, Linda Raschke & Connors, Bob Volman, Adam Grimes, Mark Minervini, Mark Douglas.
 */
export function evaluateTradingBookBrain(
  candles: Candle[],
  technical: TechnicalSummary,
  htfTrend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS' = 'SIDEWAYS',
  sessionContext?: GlobalSessionContext,
  otcIsolated = false
): BookBrainVerdict {
  const atr = technical.atr14 && technical.atr14 > 0 ? technical.atr14 : calculateATR(candles, 14);
  const adxData = calculateADX(candles, 14);
  const vwap = calculateVWAP(candles, 48);
  const zones = detectSwingZones(candles, atr);
  const divergence = detectRSIDivergence(candles);
  const { fvgBias, fibPullbackAligned } = detectFvgAndFibPullback(candles);
  const { turtleSoupBias, holyGrailBias } = detectRaschkeSetups(
    candles,
    technical,
    adxData.adx,
    atr
  );
  const climaxExhaustion = detectClimaxExhaustion(candles, atr);
  const deadZoneChop = detectDeadZoneChop(candles, atr);
  const orderBlockSecondEntryBias = detectOrderBlockAndSecondEntry(candles, technical.ema21, atr);
  const emaOverextended = detectEmaOverextension(
    technical.currentPrice,
    technical.ema9,
    atr,
    technical.rsi14,
    false,
    3.2
  );
  const candleScan = analyzeNextCandleSetup(candles, atr);

  const price = technical.currentPrice;
  const vwapTol = Math.max(atr * 0.12, price * 0.0001);
  const priceVsVwap: 'ABOVE' | 'BELOW' | 'AT' =
    vwap <= 0
      ? 'AT'
      : price > vwap + vwapTol
        ? 'ABOVE'
        : price < vwap - vwapTol
          ? 'BELOW'
          : 'AT';

  let bullPoints = 0;
  let bearPoints = 0;
  const signals: string[] = [];

  if (adxData.regime !== 'CHOPPY') {
    if (adxData.plusDI > adxData.minusDI + 3) {
      bullPoints += adxData.regime === 'STRONG_TREND' ? 12 : 7;
      signals.push(`ADX ${adxData.adx} Bullish DI+`);
    } else if (adxData.minusDI > adxData.plusDI + 3) {
      bearPoints += adxData.regime === 'STRONG_TREND' ? 12 : 7;
      signals.push(`ADX ${adxData.adx} Bearish DI-`);
    }
  }

  if (priceVsVwap === 'ABOVE') {
    bullPoints += 8;
    signals.push('Above Session VWAP');
  } else if (priceVsVwap === 'BELOW') {
    bearPoints += 8;
    signals.push('Below Session VWAP');
  }

  if (zones.srFlip === 'BULLISH_FLIP') {
    bullPoints += 14;
    signals.push('S/R Polarity Flip Support');
  } else if (zones.srFlip === 'BEARISH_FLIP') {
    bearPoints += 14;
    signals.push('S/R Polarity Flip Resistance');
  }

  if (turtleSoupBias === 'BULLISH') {
    bullPoints += 13;
    signals.push('Turtle Soup Bull Sweep');
  } else if (turtleSoupBias === 'BEARISH') {
    bearPoints += 13;
    signals.push('Turtle Soup Bear Sweep');
  }

  if (holyGrailBias === 'BULLISH') {
    bullPoints += 11;
    signals.push('Holy Grail EMA21 Pullback UP');
  } else if (holyGrailBias === 'BEARISH') {
    bearPoints += 11;
    signals.push('Holy Grail EMA21 Pullback DOWN');
  }

  if (divergence === 'BULLISH') {
    bullPoints += 14;
    signals.push('Bullish RSI Divergence');
  } else if (divergence === 'BEARISH') {
    bearPoints += 14;
    signals.push('Bearish RSI Divergence');
  }

  if (fvgBias === 'BULLISH') {
    bullPoints += 9;
    signals.push('Bullish Fair Value Gap');
  } else if (fvgBias === 'BEARISH') {
    bearPoints += 9;
    signals.push('Bearish Fair Value Gap');
  }

  if (fibPullbackAligned === 'BULLISH') {
    bullPoints += 8;
    signals.push('Fib 0.50–0.618 Bull Pullback');
  } else if (fibPullbackAligned === 'BEARISH') {
    bearPoints += 8;
    signals.push('Fib 0.50–0.618 Bear Pullback');
  }

  if (candleScan.nextCandleBias === 'BULLISH') {
    bullPoints += Math.min(10, Math.round(candleScan.candleScore * 0.5));
    signals.push('Candle Anatomy UP');
  } else if (candleScan.nextCandleBias === 'BEARISH') {
    bearPoints += Math.min(10, Math.round(candleScan.candleScore * 0.5));
    signals.push('Candle Anatomy DOWN');
  }

  if (orderBlockSecondEntryBias === 'BULLISH') {
    bullPoints += 11;
    signals.push('ICT Order Block + 2nd Entry UP');
  } else if (orderBlockSecondEntryBias === 'BEARISH') {
    bearPoints += 11;
    signals.push('ICT Order Block + 2nd Entry DOWN');
  }

  const net = bullPoints - bearPoints;
  const bias: BookBrainVerdict['bias'] =
    net >= 6 ? 'BULLISH' : net <= -6 ? 'BEARISH' : 'NEUTRAL';
  const roundNumberTrap = detectRoundNumberTrap(price, atr, technical.volumeRatio ?? 1, bias);

  let playbookId: BookPlaybookId = 'NONE';
  let playbookNameEn = '20-Book Institutional Scan';
  let playbookNameUr = '20 بکس انسٹی ٹیوشنل سکین';
  let bookCitation = 'Murphy · Nison · Brooks · Raschke · Volman';
  let backtestMode: 'TREND' | 'REVERSAL' = 'TREND';

  if (zones.srFlip !== 'NONE') {
    playbookId = 'SR_FLIP_RETEST';
    playbookNameEn = 'S/R Polarity Flip Retest';
    playbookNameUr = 'سپورٹ/ریزسٹنس فلپ ری ٹیسٹ';
    bookCitation = 'Technical Analysis of Financial Markets — John J. Murphy';
    backtestMode = 'REVERSAL';
  } else if (turtleSoupBias !== 'NONE') {
    playbookId = 'TURTLE_SOUP_SWEEP';
    playbookNameEn = 'Turtle Soup 20-Bar Sweep';
    playbookNameUr = 'ٹرٹل سوپ فالس بریک آؤٹ ریورسل';
    bookCitation = 'Street Smarts — Raschke & Connors';
    backtestMode = 'REVERSAL';
  } else if (orderBlockSecondEntryBias !== 'NONE') {
    playbookId = 'ORDER_BLOCK_2ND_ENTRY';
    playbookNameEn = 'ICT Order Block + 2nd Entry Pullback';
    playbookNameUr = 'آرڈر بلاک + ال بروکس دوسری انٹری';
    bookCitation = 'ICT Smart Money · Al Brooks Bar-by-Bar';
    backtestMode = 'TREND';
  } else if (holyGrailBias !== 'NONE') {
    playbookId = 'HOLY_GRAIL_PULLBACK';
    playbookNameEn = 'Holy Grail ADX + EMA21 Pullback';
    playbookNameUr = 'ہولی گریل ADX + EMA پل بیک';
    bookCitation = 'Street Smarts — Raschke & Connors';
    backtestMode = 'TREND';
  } else if (divergence !== 'NONE') {
    playbookId = 'DIVERGENCE_SR_REVERSAL';
    playbookNameEn = 'Institutional RSI Divergence Reversal';
    playbookNameUr = 'RSI ڈائیورجنس ریورسل';
    bookCitation = 'New Concepts in Technical Trading — J. Welles Wilder';
    backtestMode = 'REVERSAL';
  } else if (fvgBias !== 'NONE' && fibPullbackAligned !== 'NONE') {
    playbookId = 'FVG_INSTITUTIONAL_FLOW';
    playbookNameEn = 'FVG + Fibonacci Golden Pullback';
    playbookNameUr = 'FVG + فیبوناچی گولڈن پل بیک';
    bookCitation = 'Smart Money Concepts · Wyckoff Methodology';
    backtestMode = 'TREND';
  } else if (priceVsVwap !== 'AT' && adxData.regime !== 'CHOPPY') {
    playbookId = 'VWAP_TREND_PULLBACK';
    playbookNameEn = 'VWAP + ADX Institutional Trend';
    playbookNameUr = 'VWAP + ADX ٹرینڈ کنفرمیشن';
    bookCitation = 'Anchored VWAP — Brian Shannon · Elder Triple Screen';
    backtestMode = 'TREND';
  } else if (adxData.regime === 'STRONG_TREND') {
    playbookId = 'TREND_MOMENTUM';
    playbookNameEn = 'ADX Strong Trend Continuation';
    playbookNameUr = 'مضبوط ADX ٹرینڈ تسلسل';
    bookCitation = 'Reading Price Charts Bar by Bar — Al Brooks';
    backtestMode = 'TREND';
  }

  const btLookback = otcIsolated ? 100 : 48;
  const primaryBt = runLiveChartBacktest(candles, backtestMode, btLookback);
  const backtest =
    primaryBt.total >= 3
      ? primaryBt
      : runLiveChartBacktest(candles, backtestMode === 'TREND' ? 'REVERSAL' : 'TREND', btLookback);

  let veto = false;
  let vetoDirection: BookBrainVerdict['vetoDirection'] = null;
  let vetoReasonEn = '';
  let vetoReasonUr = '';

  const rangeSpan = Math.max(technical.resistanceLevel - technical.supportLevel, 1e-9);
  const posInRange = (price - technical.supportLevel) / rangeSpan;
  const hasStrongReversalTrigger =
    zones.srFlip !== 'NONE' ||
    turtleSoupBias !== 'NONE' ||
    divergence !== 'NONE' ||
    technical.rsi14 <= 34 ||
    technical.rsi14 >= 66 ||
    posInRange <= 0.22 ||
    posInRange >= 0.78;

  // Bollinger Mid-Band Compression Squeeze Guard (John Bollinger / Adam Grimes)
  const bbSpan = Math.max(0, technical.bollingerUpper - technical.bollingerLower);
  const isBollingerSqueezeMidChop =
    candles.length >= 25 &&
    atr > 0 &&
    bbSpan > 0 &&
    bbSpan < atr * 2.25 &&
    posInRange > 0.34 &&
    posInRange < 0.66 &&
    adxData.adx < 21 &&
    !hasStrongReversalTrigger;

  // Volman S/R Headroom Wall Check: never buy right into Resistance ceiling or sell right onto Support floor
  const volRatio = technical.volumeRatio ?? 1;
  const distToRes = zones.majorResistance - price;
  const distToSup = price - zones.majorSupport;
  const blockedByResistanceCeiling =
    candles.length >= 25 &&
    atr > 0 &&
    distToRes > 0 &&
    distToRes < atr * 0.4 &&
    posInRange >= 0.75 &&
    volRatio < 1.25 &&
    bias === 'BULLISH' &&
    zones.srFlip !== 'BULLISH_FLIP';
  const blockedBySupportFloor =
    candles.length >= 25 &&
    atr > 0 &&
    distToSup > 0 &&
    distToSup < atr * 0.4 &&
    posInRange <= 0.25 &&
    volRatio < 1.25 &&
    bias === 'BEARISH' &&
    zones.srFlip !== 'BEARISH_FLIP';

  if (climaxExhaustion === 'BULL_CLIMAX') {
    veto = true;
    vetoDirection = 'UP';
    vetoReasonEn =
      'Al Brooks Climax Filter: giant bullish spike (>2.1x ATR) risks immediate snapback — blocking UP chase.';
    vetoReasonUr =
      'ال بروکس کلائمکس فلٹر: اچانک بہت بڑی سبز کینڈل کے بعد واپسی کا خطرہ ہے — اپ (UP) روک دیا گیا۔';
  } else if (climaxExhaustion === 'BEAR_CLIMAX') {
    veto = true;
    vetoDirection = 'DOWN';
    vetoReasonEn =
      'Al Brooks Climax Filter: giant bearish spike (>2.1x ATR) risks immediate bounce — blocking DOWN chase.';
    vetoReasonUr =
      'ال بروکس کلائمکس فلٹر: اچانک بہت بڑی سرخ کینڈل کے بعد باؤنس کا خطرہ ہے — ڈاؤن (DOWN) روک دیا گیا۔';
  } else if (
    candles.length >= 25 &&
    (adxData.adx < 9.5 || (adxData.adx < 13.5 && !hasStrongReversalTrigger))
  ) {
    veto = true;
    vetoDirection = 'BOTH';
    vetoReasonEn = `John Murphy ADX Filter (${adxData.adx}): market is choppy/sideways — waiting for clean trend or S/R bounce.`;
    vetoReasonUr = `جان مرفی ADX فلٹر (${adxData.adx}): مارکیٹ سائیڈ ویز / چوپی ہے — صاف ٹرینڈ یا سپورٹ/ریزسٹنس تک انتظار کریں۔`;
  } else if (isBollingerSqueezeMidChop) {
    veto = true;
    vetoDirection = 'BOTH';
    vetoReasonEn =
      'Bollinger Squeeze + Grimes Filter: price is compressed in mid-range chop — waiting for decisive breakout.';
    vetoReasonUr =
      'بولنجر سکویز فلٹر: قیمت درمیان میں پھنسی ہوئی ہے — بریک آؤٹ تک ٹریڈ نہ لگائیں۔';
  } else if (candleScan.candleVetoDirection === 'BOTH') {
    veto = true;
    vetoDirection = 'BOTH';
    vetoReasonEn = candleScan.reasonEn;
    vetoReasonUr = candleScan.reasonUr;
  } else if (deadZoneChop) {
    veto = true;
    vetoDirection = 'BOTH';
    vetoReasonEn =
      'Grimes Dead-Zone Filter: micro-body illiquid bars (<0.42x ATR) — skipping coin-flip noise.';
    vetoReasonUr =
      'گرائمز ڈیڈ زون فلٹر: کینڈلز بہت چھوٹی اور سست ہیں — غلط ٹریڈ روک دی گئی۔';
  } else if (emaOverextended === 'BULL_STRETCHED' && zones.srFlip !== 'BULLISH_FLIP') {
    veto = true;
    vetoDirection = 'UP';
    vetoReasonEn =
      'Minervini Overextension Filter: price stretched >2.45x ATR above EMA9 — blocking extended UP chase.';
    vetoReasonUr =
      'منیروینی فلٹر: قیمت EMA9 سے بہت دور اوپر کھنچ چکی ہے — یہاں UP لگانا خطرناک ہے۔';
  } else if (emaOverextended === 'BEAR_STRETCHED' && zones.srFlip !== 'BEARISH_FLIP') {
    veto = true;
    vetoDirection = 'DOWN';
    vetoReasonEn =
      'Minervini Overextension Filter: price stretched >2.45x ATR below EMA9 — blocking extended DOWN chase.';
    vetoReasonUr =
      'منیروینی فلٹر: قیمت EMA9 سے بہت دور نیچے جا چکی ہے — یہاں DOWN لگانا خطرناک ہے۔';
  } else if (roundNumberTrap === 'UP_TRAP' && zones.srFlip !== 'BULLISH_FLIP') {
    veto = true;
    vetoDirection = 'UP';
    vetoReasonEn =
      'Lien Round-Number Trap: price sits directly below a major psychological level without breakout volume — blocking UP.';
    vetoReasonUr =
      'راؤنڈ نمبر فلٹر: قیمت بڑے نفسیاتی لیول کے عین نیچے ہے — یہاں UP ریجیکشن کا خطرہ ہے۔';
  } else if (roundNumberTrap === 'DOWN_TRAP' && zones.srFlip !== 'BEARISH_FLIP') {
    veto = true;
    vetoDirection = 'DOWN';
    vetoReasonEn =
      'Lien Round-Number Trap: price sits directly above a major psychological floor without breakdown volume — blocking DOWN.';
    vetoReasonUr =
      'راؤنڈ نمبر فلٹر: قیمت بڑے نفسیاتی سپورٹ کے عین اوپر ہے — یہاں DOWN ریجیکشن کا خطرہ ہے۔';
  } else if (blockedByResistanceCeiling) {
    veto = true;
    vetoDirection = 'UP';
    vetoReasonEn =
      'Volman Headroom Filter: price is directly beneath Major Resistance ceiling without breakout volume — blocking UP trap.';
    vetoReasonUr =
      'وولمین ہیڈ روم فلٹر: قیمت عین ریزسٹنس کی دیوار کے نیچے ہے — یہاں UP لگانا لاس کا ٹریپ ہے۔';
  } else if (blockedBySupportFloor) {
    veto = true;
    vetoDirection = 'DOWN';
    vetoReasonEn =
      'Volman Headroom Filter: price is directly above Major Support floor without breakdown volume — blocking DOWN trap.';
    vetoReasonUr =
      'وولمین ہیڈ روم فلٹر: قیمت عین سپورٹ کے اوپر ہے — یہاں DOWN لگانا لاس کا ٹریپ ہے۔';
  } else if (backtest.total >= 8 && backtest.winRate < (otcIsolated ? 38 : 36)) {
    const minWinPct = otcIsolated ? 38 : 36;
    veto = true;
    vetoDirection = 'BOTH';
    vetoReasonEn = `${otcIsolated ? 'OTC Pattern Backtest Shield' : 'Chart Self-Backtest Shield'}: ${playbookNameEn} hit only ${backtest.wins}/${backtest.total} (${backtest.winRate}%) on recent bars — skipping low-edge trap (<${minWinPct}%).`;
    vetoReasonUr = `${otcIsolated ? 'کوٹیکس OTC بیک ٹیسٹ شیلڈ' : 'لائیو چارٹ بیک ٹیسٹ شیلڈ'}: حالیہ کینڈلز پر اس سیٹ اپ کا رزلٹ کمزور (${backtest.wins}/${backtest.total} · ${backtest.winRate}%) ہے — غلط ٹریڈ روک دی گئی۔`;
  } else if (candleScan.candleVetoDirection) {
    veto = true;
    vetoDirection = candleScan.candleVetoDirection;
    vetoReasonEn = candleScan.reasonEn;
    vetoReasonUr = candleScan.reasonUr;
  }

  let scoreDelta = Math.min(22, Math.abs(net));
  if (backtest.total >= 4 && backtest.winRate >= 55) {
    scoreDelta += 6;
    signals.push(`Chart Backtest ${backtest.wins}/${backtest.total} (${backtest.winRate}%)`);
  }
  if (htfTrend === 'UPTREND' && bias === 'BULLISH') {
    scoreDelta += 4;
  } else if (htfTrend === 'DOWNTREND' && bias === 'BEARISH') {
    scoreDelta += 4;
  }

  const btTextEn =
    backtest.total >= 3 ? ` · Backtest ${backtest.wins}/${backtest.total} (${backtest.winRate}%)` : '';
  const btTextUr =
    backtest.total >= 3 ? ` · بیک ٹیسٹ ${backtest.wins}/${backtest.total} (${backtest.winRate}%)` : '';

  const summaryEn = veto
    ? vetoReasonEn
    : `${playbookNameEn} · ${candleScan.reasonEn} · ADX ${adxData.adx} · VWAP ${priceVsVwap}${btTextEn}`;
  const summaryUr = veto
    ? vetoReasonUr
    : `${playbookNameUr} · ${candleScan.reasonUr} · ADX ${adxData.adx}${btTextUr}`;

  if (sessionContext && sessionContext.regime === 'OVERLAP_BREAKOUT' && bias !== 'NEUTRAL') {
    scoreDelta += 3;
    signals.push(sessionContext.sessionNameEn);
  } else if (sessionContext && sessionContext.regime === 'LOW_LIQUIDITY' && signals.length < 2 && !veto) {
    veto = true;
    vetoDirection = 'BOTH';
    vetoReasonEn = `${sessionContext.sessionNameEn}: thin rollover liquidity — waiting for London/NY/OTC volume or A+ confluence.`;
    vetoReasonUr = `${sessionContext.sessionNameUr}: کم لیکویڈیٹی والا وقت — لندن/نیویارک یا OTC صاف سیٹ اپ کا انتظار کریں۔`;
  }

  const softPenaltyNotes: string[] = [];
  let softPenaltyPts = 0;
  if (detectSoftDeadZone(candles, atr)) {
    softPenaltyPts -= 15;
    softPenaltyNotes.push('Grimes soft dead-zone (0.28–0.42x ATR): -15 pts');
  }
  if (detectSoftEmaOverextension(price, technical.ema9, atr, technical.rsi14)) {
    softPenaltyPts -= 10;
    softPenaltyNotes.push('Minervini soft overextension (2.45–3.2x ATR): -10 pts');
  }
  if (backtest.total >= 8 && backtest.winRate >= 38 && backtest.winRate < 48) {
    softPenaltyPts -= 8;
    softPenaltyNotes.push(`Borderline backtest ${backtest.winRate}% (38–48%): -8 pts`);
  }

  return {
    bias,
    scoreDelta,
    veto,
    vetoDirection,
    vetoReasonEn,
    vetoReasonUr,
    playbookId,
    playbookNameEn,
    playbookNameUr,
    bookCitation,
    adx: adxData.adx,
    plusDI: adxData.plusDI,
    minusDI: adxData.minusDI,
    regime: adxData.regime,
    vwap,
    priceVsVwap,
    divergence,
    fvgBias,
    fibPullbackAligned,
    turtleSoupBias,
    holyGrailBias,
    orderBlockSecondEntryBias,
    roundNumberTrap,
    emaOverextended,
    deadZoneChop,
    climaxExhaustion,
    srFlip: zones.srFlip,
    majorSupport: zones.majorSupport,
    majorResistance: zones.majorResistance,
    backtest,
    candleScan,
    session: sessionContext,
    softPenaltyPts,
    softPenaltyNotes,
    signals: signals.slice(0, 4),
    summaryEn,
    summaryUr,
  };
}

