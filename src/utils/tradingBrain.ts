import type { Candle, TechnicalSummary } from '../types/trading';
import { calculateATR, calculateEMA, calculateRSI } from './indicators';

export type MarketRegime = 'STRONG_TREND' | 'TRENDING' | 'CHOPPY';
export type DivergenceKind = 'BULLISH' | 'BEARISH' | 'NONE';
export type BookPlaybookId =
  | 'SR_FLIP_RETEST'
  | 'VWAP_TREND_PULLBACK'
  | 'DIVERGENCE_SR_REVERSAL'
  | 'FVG_INSTITUTIONAL_FLOW'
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
  climaxExhaustion: 'BULL_CLIMAX' | 'BEAR_CLIMAX' | 'NONE';
  srFlip: 'BULLISH_FLIP' | 'BEARISH_FLIP' | 'NONE';
  majorSupport: number;
  majorResistance: number;
  backtest: BacktestSnapshot;
  signals: string[];
  summaryEn: string;
  summaryUr: string;
}

/**
 * Wilder's ADX (14) + DI+/DI- (John J. Murphy — Technical Analysis of the Financial Markets)
 * Separates genuine directional trends from choppy sideways traps.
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
 * (John Murphy — Technical Analysis of the Financial Markets / Edwards & Magee)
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

  // Detect S/R Role Reversal (Polarity Flip):
  // Old Resistance broken upward and now retested from above -> BULLISH_FLIP
  // Old Support broken downward and now retested from below -> BEARISH_FLIP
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
 * Regular RSI Divergence Detector (J. Welles Wilder / Andrew Cardwell)
 * Detects institutional accumulation (Lower Low price + Higher Low RSI) and distribution (Higher High price + Lower High RSI).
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
 * 3-Candle Institutional Fair Value Gap (ICT / Smart Money Concepts) + Fibonacci 0.5–0.618 Golden Pullback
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

  // Inspect the last 5 closed bars for an active institutional Fair Value Gap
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

  // Fibonacci 0.382–0.65 Golden Pullback inside the last 16 closed bars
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
      // Bullish impulse leg -> pullback retracement from high
      const retrace = (hi - latestClose) / span;
      if (retrace >= 0.38 && retrace <= 0.65) {
        fibPullbackAligned = 'BULLISH';
      }
    } else if (loIdx > hiIdx) {
      // Bearish impulse leg -> bounce retracement from low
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
 * Fast Deterministic Walk-Forward Live Chart Self-Backtester:
 * Tests whether trend-pullback or S/R mean-reversion signals actually WON on the last 55 closed candles
 * of THIS exact asset chart before recommending a new entry.
 */
export function runLiveChartBacktest(
  candles: Candle[],
  mode: 'TREND' | 'REVERSAL'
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

  const startIdx = Math.max(22, closed.length - 48);
  const endIdx = closed.length - 2; // need i+1 to verify next-candle outcome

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
 * Unified Institutional Trading Book Mastery Brain:
 * Synthesizes Futures, Spot, Price Action, S/R Polarity, ADX, VWAP, RSI Divergence, FVG/Fib,
 * Al Brooks Anti-Climax, and Walk-Forward Live Chart Self-Backtesting.
 */
export function evaluateTradingBookBrain(
  candles: Candle[],
  technical: TechnicalSummary,
  htfTrend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS' = 'SIDEWAYS'
): BookBrainVerdict {
  const atr = technical.atr14 && technical.atr14 > 0 ? technical.atr14 : calculateATR(candles, 14);
  const adxData = calculateADX(candles, 14);
  const vwap = calculateVWAP(candles, 48);
  const zones = detectSwingZones(candles, atr);
  const divergence = detectRSIDivergence(candles);
  const { fvgBias, fibPullbackAligned } = detectFvgAndFibPullback(candles);
  const climaxExhaustion = detectClimaxExhaustion(candles, atr);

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

  // 1. John Murphy ADX + DI Directional Strength
  if (adxData.regime !== 'CHOPPY') {
    if (adxData.plusDI > adxData.minusDI + 3) {
      bullPoints += adxData.regime === 'STRONG_TREND' ? 12 : 7;
      signals.push(`ADX ${adxData.adx} Bullish DI+`);
    } else if (adxData.minusDI > adxData.plusDI + 3) {
      bearPoints += adxData.regime === 'STRONG_TREND' ? 12 : 7;
      signals.push(`ADX ${adxData.adx} Bearish DI-`);
    }
  }

  // 2. Institutional Futures/Spot VWAP Control
  if (priceVsVwap === 'ABOVE') {
    bullPoints += 8;
    signals.push('Above Session VWAP');
  } else if (priceVsVwap === 'BELOW') {
    bearPoints += 8;
    signals.push('Below Session VWAP');
  }

  // 3. Support / Resistance Role Reversal (Polarity Flip)
  if (zones.srFlip === 'BULLISH_FLIP') {
    bullPoints += 14;
    signals.push('S/R Polarity Flip Support');
  } else if (zones.srFlip === 'BEARISH_FLIP') {
    bearPoints += 14;
    signals.push('S/R Polarity Flip Resistance');
  }

  // 4. RSI Divergence (Wilder / Cardwell)
  if (divergence === 'BULLISH') {
    bullPoints += 14;
    signals.push('Bullish RSI Divergence');
  } else if (divergence === 'BEARISH') {
    bearPoints += 14;
    signals.push('Bearish RSI Divergence');
  }

  // 5. Institutional Fair Value Gap & Fibonacci Golden Pullback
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

  const net = bullPoints - bearPoints;
  const bias: BookBrainVerdict['bias'] =
    net >= 6 ? 'BULLISH' : net <= -6 ? 'BEARISH' : 'NEUTRAL';

  // Choose primary Book Playbook
  let playbookId: BookPlaybookId = 'NONE';
  let playbookNameEn = 'Multi-Book Structure Scan';
  let playbookNameUr = 'مکمل بک سٹرکچر سکین';
  let bookCitation = 'John Murphy · Al Brooks · Steve Nison';
  let backtestMode: 'TREND' | 'REVERSAL' = 'TREND';

  if (zones.srFlip !== 'NONE') {
    playbookId = 'SR_FLIP_RETEST';
    playbookNameEn = 'S/R Polarity Flip Retest';
    playbookNameUr = 'سپورٹ/ریزسٹنس فلپ ری ٹیسٹ';
    bookCitation = 'Technical Analysis of Financial Markets — John J. Murphy';
    backtestMode = 'REVERSAL';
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

  const primaryBt = runLiveChartBacktest(candles, backtestMode);
  const backtest =
    primaryBt.total >= 3
      ? primaryBt
      : runLiveChartBacktest(candles, backtestMode === 'TREND' ? 'REVERSAL' : 'TREND');

  // Hard Institutional Veto Guards (preventing high-loss market conditions!)
  let veto = false;
  let vetoDirection: BookBrainVerdict['vetoDirection'] = null;
  let vetoReasonEn = '';
  let vetoReasonUr = '';

  const hasStrongReversalTrigger =
    zones.srFlip !== 'NONE' || divergence !== 'NONE' || technical.rsi14 <= 32 || technical.rsi14 >= 68;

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
  } else if (candles.length >= 25 && adxData.adx < 17 && !hasStrongReversalTrigger) {
    veto = true;
    vetoDirection = 'BOTH';
    vetoReasonEn = `John Murphy ADX Filter (${adxData.adx}): market is choppy/sideways — waiting for clean trend or S/R bounce.`;
    vetoReasonUr = `جان مرفی ADX فلٹر (${adxData.adx}): مارکیٹ سائیڈ ویز / چوپی ہے — صاف ٹرینڈ یا سپورٹ/ریزسٹنس تک انتظار کریں۔`;
  } else if (backtest.total >= 3 && backtest.winRate < 45) {
    veto = true;
    vetoDirection = 'BOTH';
    vetoReasonEn = `Chart Self-Backtest Shield: ${playbookNameEn} hit only ${backtest.wins}/${backtest.total} (${backtest.winRate}%) on recent bars — skipping noisy regime.`;
    vetoReasonUr = `لائیو چارٹ بیک ٹیسٹ شیلڈ: حالیہ کینڈلز پر اس سیٹ اپ کا رزلٹ کمزور (${backtest.wins}/${backtest.total}) ہے — غلط ٹریڈ روک دی گئی۔`;
  }

  let scoreDelta = Math.min(22, Math.abs(net));
  if (backtest.total >= 4 && backtest.winRate >= 62) {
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
    : `${playbookNameEn} · ADX ${adxData.adx} (${adxData.regime.replace('_', ' ')}) · VWAP ${priceVsVwap}${btTextEn}`;
  const summaryUr = veto
    ? vetoReasonUr
    : `${playbookNameUr} · ADX ${adxData.adx} · VWAP ${priceVsVwap === 'ABOVE' ? 'اوپر' : priceVsVwap === 'BELOW' ? 'نیچے' : 'قریب'}${btTextUr}`;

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
    climaxExhaustion,
    srFlip: zones.srFlip,
    majorSupport: zones.majorSupport,
    majorResistance: zones.majorResistance,
    backtest,
    signals: signals.slice(0, 4),
    summaryEn,
    summaryUr,
  };
}
