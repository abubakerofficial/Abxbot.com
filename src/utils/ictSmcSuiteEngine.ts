import type { Candle, Timeframe } from '../types/trading.ts';
import type { MultiTimeframeMatrix } from './tradingBrain.ts';

export type IctConceptId =
  | 'FVG'
  | 'OB'
  | 'MSS'
  | 'MSB'
  | 'CHoCH'
  | 'CISD'
  | 'TURTLE_SOUP'
  | 'PO3'
  | 'AMD'
  | 'POI'
  | 'BSL'
  | 'SSL'
  | 'IDM'
  | 'BREAKER'
  | 'BPR'
  | 'OTE';

export type IctConceptStatus = 'BULL' | 'BEAR' | 'WAIT' | 'WATCH';

export interface IctConceptReading {
  id: IctConceptId;
  shortLabel: string;
  nameEn: string;
  nameUr: string;
  status: IctConceptStatus;
  price: number | null;
  detailEn: string;
  detailUr: string;
  whenToUseEn: string;
  whenToUseUr: string;
}

export interface StructurePivotPoint {
  idx: number;
  time: number;
  price: number;
  label: 'HH' | 'HL' | 'LH' | 'LL' | 'H' | 'L';
  isHigh: boolean;
}

export interface BuyerSellerOrigin {
  time: number;
  price: number;
  side: 'BUYER' | 'SELLER';
  label: 'B↑' | 'S↓';
}

export interface OtePocketZone {
  direction: 'UP' | 'DOWN';
  topPrice: number;
  bottomPrice: number;
  level618: number;
  level705: number;
  level786: number;
  inZone: boolean;
}

export interface SlrLevels {
  support: number;
  resistance: number;
  liquidityHigh: number;
  liquidityLow: number;
  midpoint: number;
  zoneTag: 'DISCOUNT' | 'PREMIUM' | 'EQUILIBRIUM';
}

export type BiasVerdict =
  | 'STRONG_BUY'
  | 'LEAN_BUY'
  | 'NEUTRAL'
  | 'LEAN_SELL'
  | 'STRONG_SELL';

export interface KeywordContextItem {
  keyword: string;
  tone: 'BULL' | 'BEAR' | 'WARN' | 'INFO';
  meaningEn: string;
  meaningUr: string;
}

export interface IctSmcSuiteReport {
  version: 'v0.4';
  timeframe: Timeframe;
  structureTrend: 'BULLISH' | 'BEARISH' | 'RANGING';
  structureSummaryEn: string;
  structureSummaryUr: string;
  biasVerdict: BiasVerdict;
  biasScore: number; // -100..+100
  biasLabelEn: string;
  biasLabelUr: string;
  biasReasonEn: string;
  biasReasonUr: string;
  po3Phase: 'ACCUMULATION' | 'MANIPULATION' | 'DISTRIBUTION';
  concepts: IctConceptReading[];
  structurePoints: StructurePivotPoint[];
  origins: BuyerSellerOrigin[];
  slr: SlrLevels;
  oteZone: OtePocketZone | null;
  bprZone: { topPrice: number; bottomPrice: number; startTime: number } | null;
  breakerZone: {
    type: 'BULL_BREAKER' | 'BEAR_BREAKER';
    topPrice: number;
    bottomPrice: number;
    startTime: number;
  } | null;
  idmLevel: { price: number; time: number; side: 'HIGH' | 'LOW' } | null;
  activeKeywords: KeywordContextItem[];
  bullConceptCount: number;
  bearConceptCount: number;
  blocksCounterTrendUp: boolean;
  blocksCounterTrendDown: boolean;
}

export interface IctSmcSuiteInput {
  candles: Candle[];
  timeframe: Timeframe;
  currentPrice: number;
  ema21?: number;
  ema50?: number;
  atr14?: number;
  supportLevel?: number;
  resistanceLevel?: number;
  mtfMatrix?: MultiTimeframeMatrix | null;
  newsHeadline?: string | null;
  newsBias?: 'UP' | 'DOWN' | 'NEUTRAL' | null;
}

function calcEma(values: number[], period: number): number {
  if (values.length === 0) return 0;
  const k = 2 / (period + 1);
  let ema = values[0];
  for (let i = 1; i < values.length; i += 1) {
    ema = values[i] * k + ema * (1 - k);
  }
  return ema;
}

function calcAtr(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const start = Math.max(1, candles.length - period);
  let sum = 0;
  let count = 0;
  for (let i = start; i < candles.length; i += 1) {
    const c = candles[i];
    const p = candles[i - 1];
    sum += Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close));
    count += 1;
  }
  return count > 0 ? sum / count : 0;
}

function detectSwings(candles: Candle[], lookback = 2): {
  highs: Array<{ idx: number; time: number; price: number }>;
  lows: Array<{ idx: number; time: number; price: number }>;
} {
  const highs: Array<{ idx: number; time: number; price: number }> = [];
  const lows: Array<{ idx: number; time: number; price: number }> = [];
  for (let i = lookback; i < candles.length - lookback; i += 1) {
    let isH = true;
    let isL = true;
    for (let k = 1; k <= lookback; k += 1) {
      if (candles[i].high <= candles[i - k].high || candles[i].high < candles[i + k].high) {
        isH = false;
      }
      if (candles[i].low >= candles[i - k].low || candles[i].low > candles[i + k].low) {
        isL = false;
      }
    }
    if (isH) highs.push({ idx: i, time: candles[i].time, price: candles[i].high });
    if (isL) lows.push({ idx: i, time: candles[i].time, price: candles[i].low });
  }
  return { highs, lows };
}

function fmtLvl(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p) || p <= 0) return '—';
  if (p >= 1000) return p.toFixed(2);
  if (p >= 10) return p.toFixed(3);
  return p.toFixed(5);
}

/**
 * AB Bot v0.4 — Full 16-Concept ICT/SMC Institutional Suite Engine
 * Computes real OHLC detections for:
 * FVG, OB, MSS, MSB, CHoCH, CISD, Turtle Soup, PO3, AMD, POI, BSL, SSL, IDM, Breaker, BPR, OTE
 * plus timeframe-specific HH/HL/LH/LL Market Structure, S/R + Liquidity (SLR),
 * Buyer/Seller origins (B↑/S↓), News/ICT Keyword context, and strict HTF Bias Lock.
 */
export function evaluateIctSmcSuite(input: IctSmcSuiteInput): IctSmcSuiteReport {
  const { candles, timeframe, currentPrice, mtfMatrix, newsHeadline, newsBias } = input;
  const bars = candles.slice(-Math.min(80, candles.length));
  const last = bars[bars.length - 1];
  const spot =
    Number.isFinite(currentPrice) && currentPrice > 0
      ? currentPrice
      : last?.close ?? 0;

  if (bars.length < 12 || spot <= 0) {
    const emptyConcepts: IctConceptReading[] = [
      'FVG',
      'OB',
      'MSS',
      'MSB',
      'CHoCH',
      'CISD',
      'TURTLE_SOUP',
      'PO3',
      'AMD',
      'POI',
      'BSL',
      'SSL',
      'IDM',
      'BREAKER',
      'BPR',
      'OTE',
    ].map((id) => ({
      id: id as IctConceptId,
      shortLabel: id === 'TURTLE_SOUP' ? 'T-SOUP' : id === 'BREAKER' ? 'BB' : id,
      nameEn: id,
      nameUr: id,
      status: 'WATCH',
      price: null,
      detailEn: 'Loading bars',
      detailUr: 'کینڈلز لوڈ ہو رہی ہیں',
      whenToUseEn: 'Wait for enough OHLC candles.',
      whenToUseUr: 'مکمل کینڈلز آنے کا انتظار کریں۔',
    }));
    return {
      version: 'v0.4',
      timeframe,
      structureTrend: 'RANGING',
      structureSummaryEn: `${timeframe.toUpperCase()} loading structure`,
      structureSummaryUr: `${timeframe.toUpperCase()} اسٹرکچر لوڈ ہو رہا ہے`,
      biasVerdict: 'NEUTRAL',
      biasScore: 0,
      biasLabelEn: 'NEUTRAL BIAS',
      biasLabelUr: 'نیوٹرل بائیس',
      biasReasonEn: 'Waiting for chart data',
      biasReasonUr: 'چارٹ ڈیٹا کا انتظار',
      po3Phase: 'ACCUMULATION',
      concepts: emptyConcepts,
      structurePoints: [],
      origins: [],
      slr: {
        support: spot,
        resistance: spot,
        liquidityHigh: spot,
        liquidityLow: spot,
        midpoint: spot,
        zoneTag: 'EQUILIBRIUM',
      },
      oteZone: null,
      bprZone: null,
      breakerZone: null,
      idmLevel: null,
      activeKeywords: [],
      bullConceptCount: 0,
      bearConceptCount: 0,
      blocksCounterTrendUp: false,
      blocksCounterTrendDown: false,
    };
  }

  const closes = bars.map((c) => c.close);
  const ema21 =
    input.ema21 && input.ema21 > 0 ? input.ema21 : calcEma(closes, Math.min(21, closes.length));
  const ema50 =
    input.ema50 && input.ema50 > 0 ? input.ema50 : calcEma(closes, Math.min(50, closes.length));
  const atr = Math.max(
    input.atr14 && input.atr14 > 0 ? input.atr14 : calcAtr(bars, 14),
    spot * 0.00035,
    1e-6
  );

  // 1. Swing Pivots -> Per-Timeframe HH / HL / LH / LL Structure Zigzag
  const lookback = timeframe === '1m' ? 2 : timeframe === '5m' || timeframe === '10m' ? 2 : 2;
  const { highs, lows } = detectSwings(bars, lookback);

  const labeledHighs: StructurePivotPoint[] = highs.map((h, i) => ({
    ...h,
    isHigh: true,
    label: i === 0 ? 'H' : h.price > highs[i - 1].price ? 'HH' : 'LH',
  }));
  const labeledLows: StructurePivotPoint[] = lows.map((l, i) => ({
    ...l,
    isHigh: false,
    label: i === 0 ? 'L' : l.price > lows[i - 1].price ? 'HL' : 'LL',
  }));
  const structurePoints = [...labeledHighs, ...labeledLows]
    .sort((a, b) => a.idx - b.idx)
    .slice(-10);

  const lastH = labeledHighs[labeledHighs.length - 1];
  const prevH = labeledHighs[labeledHighs.length - 2];
  const lastL = labeledLows[labeledLows.length - 1];
  const prevL = labeledLows[labeledLows.length - 2];

  // Structural trend classification
  const hhCount = labeledHighs.slice(-2).filter((p) => p.label === 'HH').length;
  const hlCount = labeledLows.slice(-2).filter((p) => p.label === 'HL').length;
  const lhCount = labeledHighs.slice(-2).filter((p) => p.label === 'LH').length;
  const llCount = labeledLows.slice(-2).filter((p) => p.label === 'LL').length;

  let structureTrend: 'BULLISH' | 'BEARISH' | 'RANGING' = 'RANGING';
  if (
    (hhCount + hlCount >= 2 && spot >= ema21 - atr * 0.25) ||
    (spot > ema21 && ema21 > ema50 && lhCount + llCount === 0)
  ) {
    structureTrend = 'BULLISH';
  } else if (
    (lhCount + llCount >= 2 && spot <= ema21 + atr * 0.25) ||
    (spot < ema21 && ema21 < ema50 && hhCount + hlCount === 0)
  ) {
    structureTrend = 'BEARISH';
  } else if (spot > ema21 + atr * 0.45 && ema21 >= ema50) {
    structureTrend = 'BULLISH';
  } else if (spot < ema21 - atr * 0.45 && ema21 <= ema50) {
    structureTrend = 'BEARISH';
  }

  const recentHighLabel = lastH?.label ?? '—';
  const recentLowLabel = lastL?.label ?? '—';
  const structureSummaryEn = `${timeframe.toUpperCase()} ${structureTrend} (${recentHighLabel}/${recentLowLabel})`;
  const structureSummaryUr = `${timeframe.toUpperCase()} ${
    structureTrend === 'BULLISH'
      ? 'بُلش (اوپر)'
      : structureTrend === 'BEARISH'
        ? 'بیئرش (نیچے)'
        : 'رینج'
  } (${recentHighLabel}/${recentLowLabel})`;

  // 2. SLR (Support / Liquidity / Resistance) + Premium / Discount
  const rangeBars = bars.slice(-36);
  const rangeHigh = Math.max(...rangeBars.map((c) => c.high));
  const rangeLow = Math.min(...rangeBars.map((c) => c.low));
  const resistance =
    input.resistanceLevel && input.resistanceLevel > 0
      ? Math.max(input.resistanceLevel, lastH?.price ?? rangeHigh)
      : lastH?.price ?? rangeHigh;
  const support =
    input.supportLevel && input.supportLevel > 0
      ? Math.min(input.supportLevel, lastL?.price ?? rangeLow)
      : lastL?.price ?? rangeLow;
  const liquidityHigh = rangeHigh;
  const liquidityLow = rangeLow;
  const midpoint = (liquidityHigh + liquidityLow) / 2;
  const rangeSpan = Math.max(liquidityHigh - liquidityLow, atr * 0.5);
  const pctInRange = ((spot - liquidityLow) / rangeSpan) * 100;
  const zoneTag: SlrLevels['zoneTag'] =
    pctInRange <= 40 ? 'DISCOUNT' : pctInRange >= 60 ? 'PREMIUM' : 'EQUILIBRIUM';
  const slr: SlrLevels = {
    support,
    resistance,
    liquidityHigh,
    liquidityLow,
    midpoint,
    zoneTag,
  };

  // 3. Buyer/Seller Origin Pivots (where buyers stepped in B↑ / sellers pushed down S↓)
  const origins: BuyerSellerOrigin[] = [];
  for (let i = Math.max(1, bars.length - 28); i < bars.length - 1; i += 1) {
    const c = bars[i];
    const next = bars[i + 1];
    const range = Math.max(c.high - c.low, 1e-9);
    const body = Math.abs(c.close - c.open);
    const lowerWick = Math.min(c.open, c.close) - c.low;
    const upperWick = c.high - Math.max(c.open, c.close);
    if (
      (lowerWick >= range * 0.52 && next.close > c.close && range >= atr * 0.55) ||
      (c.close > c.open && body >= atr * 1.15 && next.close > c.close)
    ) {
      origins.push({ time: c.time, price: c.low, side: 'BUYER', label: 'B↑' });
    } else if (
      (upperWick >= range * 0.52 && next.close < c.close && range >= atr * 0.55) ||
      (c.close < c.open && body >= atr * 1.15 && next.close < c.close)
    ) {
      origins.push({ time: c.time, price: c.high, side: 'SELLER', label: 'S↓' });
    }
  }
  const trimmedOrigins = origins.slice(-6);

  // 4. Detect ALL 16 ICT/SMC Concepts
  // 4a. FVG (Fair Value Gap) — track latest bull & bear FVG to also compute BPR!
  let latestBullFvg: { top: number; bottom: number; time: number } | null = null;
  let latestBearFvg: { top: number; bottom: number; time: number } | null = null;
  for (let i = bars.length - 1; i >= 2; i -= 1) {
    const c1 = bars[i - 2];
    const c3 = bars[i];
    if (!latestBullFvg && c3.low > c1.high && c3.low - c1.high >= atr * 0.16) {
      latestBullFvg = { top: c3.low, bottom: c1.high, time: c1.time };
    }
    if (!latestBearFvg && c3.high < c1.low && c1.low - c3.high >= atr * 0.16) {
      latestBearFvg = { top: c1.low, bottom: c3.high, time: c1.time };
    }
    if (latestBullFvg && latestBearFvg) break;
  }

  // 4b. BPR (Balanced Price Range) — overlap of bullish & bearish FVG
  let bprZone: IctSmcSuiteReport['bprZone'] = null;
  if (latestBullFvg && latestBearFvg) {
    const overlapTop = Math.min(latestBullFvg.top, latestBearFvg.top);
    const overlapBot = Math.max(latestBullFvg.bottom, latestBearFvg.bottom);
    if (overlapTop > overlapBot) {
      bprZone = {
        topPrice: overlapTop,
        bottomPrice: overlapBot,
        startTime: Math.min(latestBullFvg.time, latestBearFvg.time),
      };
    }
  }

  const activeFvg =
    latestBullFvg && (!latestBearFvg || latestBullFvg.time >= latestBearFvg.time)
      ? { side: 'BULL' as const, ...latestBullFvg }
      : latestBearFvg
        ? { side: 'BEAR' as const, ...latestBearFvg }
        : null;

  // 4c. OB (Order Block) & BREAKER (Failed Order Block flipped)
  let bullOb: { top: number; bottom: number; time: number; idx: number } | null = null;
  let bearOb: { top: number; bottom: number; time: number; idx: number } | null = null;
  let breakerZone: IctSmcSuiteReport['breakerZone'] = null;
  for (let i = bars.length - 3; i >= 2; i -= 1) {
    const ob = bars[i];
    const n1 = bars[i + 1];
    const n2 = bars[i + 2];
    const disp = Math.abs(n1.close - n1.open) + Math.abs(n2.close - n2.open);
    if (!bullOb && ob.close < ob.open && n1.close > ob.high && disp >= atr * 0.9) {
      bullOb = { top: ob.high, bottom: ob.low, time: ob.time, idx: i };
    }
    if (!bearOb && ob.close > ob.open && n1.close < ob.low && disp >= atr * 0.9) {
      bearOb = { top: ob.high, bottom: ob.low, time: ob.time, idx: i };
    }
    if (bullOb && bearOb) break;
  }
  if (bullOb && last.close < bullOb.bottom - atr * 0.1) {
    breakerZone = {
      type: 'BEAR_BREAKER',
      topPrice: bullOb.top,
      bottomPrice: bullOb.bottom,
      startTime: bullOb.time,
    };
  } else if (bearOb && last.close > bearOb.top + atr * 0.1) {
    breakerZone = {
      type: 'BULL_BREAKER',
      topPrice: bearOb.top,
      bottomPrice: bearOb.bottom,
      startTime: bearOb.time,
    };
  }

  const activeOb =
    bullOb && (!bearOb || bullOb.time >= bearOb.time)
      ? { side: 'BULL' as const, ...bullOb }
      : bearOb
        ? { side: 'BEAR' as const, ...bearOb }
        : null;

  // 4d. MSS (Market Structure Shift) / MSB (Market Structure Break) / CHoCH
  const brokeHigh = Boolean(lastH && last.close > lastH.price);
  const brokeLow = Boolean(lastL && last.close < lastL.price);
  const wasPriorDowntrend = Boolean(prevH && lastH && lastH.price < prevH.price);
  const wasPriorUptrend = Boolean(prevL && lastL && lastL.price > prevL.price);
  const displacementUp = last.close > last.open && last.close - last.open >= atr * 0.65;
  const displacementDown = last.close < last.open && last.open - last.close >= atr * 0.65;

  const mssStatus: IctConceptStatus =
    brokeHigh && wasPriorDowntrend && displacementUp
      ? 'BULL'
      : brokeLow && wasPriorUptrend && displacementDown
        ? 'BEAR'
        : 'WATCH';
  const msbStatus: IctConceptStatus =
    brokeHigh && !wasPriorDowntrend
      ? 'BULL'
      : brokeLow && !wasPriorUptrend
        ? 'BEAR'
        : structureTrend === 'BULLISH'
          ? 'BULL'
          : structureTrend === 'BEARISH'
            ? 'BEAR'
            : 'WATCH';
  const chochStatus: IctConceptStatus =
    brokeHigh && wasPriorDowntrend
      ? 'BULL'
      : brokeLow && wasPriorUptrend
        ? 'BEAR'
        : 'WATCH';

  // 4e. CISD (Change in State of Delivery) — close flips across prior opposing consecutive run open
  let cisdStatus: IctConceptStatus = 'WATCH';
  let cisdPrice: number | null = null;
  if (bars.length >= 6) {
    const prevBars = bars.slice(-6, -1);
    const allRedRun = prevBars.slice(-3).filter((b) => b.close < b.open).length >= 2;
    const allGreenRun = prevBars.slice(-3).filter((b) => b.close > b.open).length >= 2;
    const runRef = prevBars[prevBars.length - 2];
    if (allRedRun && last.close > last.open && last.close > runRef.open) {
      cisdStatus = 'BULL';
      cisdPrice = runRef.open;
    } else if (allGreenRun && last.close < last.open && last.close < runRef.open) {
      cisdStatus = 'BEAR';
      cisdPrice = runRef.open;
    }
  }

  // 4f. Turtle Soup (Liquidity sweep & fake breakout reversal)
  let turtleStatus: IctConceptStatus = 'WATCH';
  let turtlePrice: number | null = null;
  const priorRef = bars.slice(-20, -2);
  if (priorRef.length >= 8) {
    const refH = Math.max(...priorRef.map((b) => b.high));
    const refL = Math.min(...priorRef.map((b) => b.low));
    const recent3 = bars.slice(-3);
    for (const c of recent3) {
      if (c.low < refL - atr * 0.05 && c.close > refL) {
        turtleStatus = 'BULL';
        turtlePrice = c.low;
      } else if (c.high > refH + atr * 0.05 && c.close < refH) {
        turtleStatus = 'BEAR';
        turtlePrice = c.high;
      }
    }
  }

  // 4g. PO3 / AMD (Accumulation -> Manipulation -> Distribution)
  const earlySlice = bars.slice(-24, -12);
  const midSlice = bars.slice(-12, -4);
  const lateSlice = bars.slice(-4);
  const avgRange = (arr: Candle[]) =>
    arr.length > 0 ? arr.reduce((s, b) => s + (b.high - b.low), 0) / arr.length : atr;
  const earlyR = avgRange(earlySlice);
  const lateR = avgRange(lateSlice);
  const po3Phase: IctSmcSuiteReport['po3Phase'] =
    turtleStatus !== 'WATCH'
      ? 'MANIPULATION'
      : lateR >= Math.max(earlyR, avgRange(midSlice)) * 1.25 && structureTrend !== 'RANGING'
        ? 'DISTRIBUTION'
        : 'ACCUMULATION';
  const amdStatus: IctConceptStatus =
    po3Phase === 'DISTRIBUTION'
      ? structureTrend === 'BULLISH'
        ? 'BULL'
        : 'BEAR'
      : po3Phase === 'MANIPULATION'
        ? turtleStatus
        : 'WAIT';

  // 4h. IDM (Inducement) — minor recent internal swing just before POI
  let idmLevel: IctSmcSuiteReport['idmLevel'] = null;
  if (labeledLows.length >= 2 && structureTrend === 'BULLISH') {
    const idmL = labeledLows[labeledLows.length - 1];
    idmLevel = { price: idmL.price, time: idmL.time, side: 'LOW' };
  } else if (labeledHighs.length >= 2 && structureTrend === 'BEARISH') {
    const idmH = labeledHighs[labeledHighs.length - 1];
    idmLevel = { price: idmH.price, time: idmH.time, side: 'HIGH' };
  }

  // 4i. OTE (Optimal Trade Entry — 0.618 to 0.786 retracement of latest swing leg)
  let oteZone: OtePocketZone | null = null;
  if (lastH && lastL && Math.abs(lastH.price - lastL.price) > atr * 0.6) {
    const legUp = lastH.idx > lastL.idx;
    const span = Math.abs(lastH.price - lastL.price);
    if (legUp) {
      const l618 = lastH.price - span * 0.618;
      const l705 = lastH.price - span * 0.705;
      const l786 = lastH.price - span * 0.786;
      oteZone = {
        direction: 'UP',
        topPrice: l618,
        bottomPrice: l786,
        level618: l618,
        level705: l705,
        level786: l786,
        inZone: spot <= l618 && spot >= l786,
      };
    } else {
      const l618 = lastL.price + span * 0.618;
      const l705 = lastL.price + span * 0.705;
      const l786 = lastL.price + span * 0.786;
      oteZone = {
        direction: 'DOWN',
        topPrice: l786,
        bottomPrice: l618,
        level618: l618,
        level705: l705,
        level786: l786,
        inZone: spot >= l618 && spot <= l786,
      };
    }
  }

  // 4j. POI (Point of Interest) — best confluence zone
  const poiPrice =
    bprZone
      ? (bprZone.topPrice + bprZone.bottomPrice) / 2
      : activeOb
        ? (activeOb.top + activeOb.bottom) / 2
        : activeFvg
          ? (activeFvg.top + activeFvg.bottom) / 2
          : oteZone
            ? oteZone.level705
            : midpoint;
  const poiStatus: IctConceptStatus =
    structureTrend === 'BULLISH' && zoneTag === 'DISCOUNT'
      ? 'BULL'
      : structureTrend === 'BEARISH' && zoneTag === 'PREMIUM'
        ? 'BEAR'
        : 'WATCH';

  const bslSwept = last.high > liquidityHigh - atr * 0.05 && last.close < liquidityHigh;
  const sslSwept = last.low < liquidityLow + atr * 0.05 && last.close > liquidityLow;

  const concepts: IctConceptReading[] = [
    {
      id: 'FVG',
      shortLabel: 'FVG',
      nameEn: 'Fair Value Gap',
      nameUr: 'فیئر ویلیو گیپ (FVG)',
      status: activeFvg ? activeFvg.side : 'WATCH',
      price: activeFvg ? (activeFvg.top + activeFvg.bottom) / 2 : null,
      detailEn: activeFvg
        ? `${activeFvg.side} gap ${fmtLvl(activeFvg.bottom)}–${fmtLvl(activeFvg.top)}`
        : 'No fresh gap',
      detailUr: activeFvg ? `${activeFvg.side === 'BULL' ? 'بُلش' : 'بیئرش'} گیپ فعال` : 'کوئی نیا گیپ نہیں',
      whenToUseEn: 'Enter pullbacks when price taps the unfilled 3-bar imbalance in trend direction.',
      whenToUseUr: 'جب قیمت ٹرینڈ کی سمت واپس گیپ (FVG) میں آئے تب انٹری لیں۔',
    },
    {
      id: 'OB',
      shortLabel: 'OB',
      nameEn: 'Order Block',
      nameUr: 'آرڈر بلاک (OB)',
      status: activeOb ? activeOb.side : 'WATCH',
      price: activeOb ? (activeOb.top + activeOb.bottom) / 2 : null,
      detailEn: activeOb
        ? `${activeOb.side} OB ${fmtLvl(activeOb.bottom)}–${fmtLvl(activeOb.top)}`
        : 'Scanning displacement',
      detailUr: activeOb ? `${activeOb.side === 'BULL' ? 'بُلش' : 'بیئرش'} آرڈر بلاک` : 'تلاش جاری',
      whenToUseEn: 'Wait for retest of the last opposing candle before a strong institutional move.',
      whenToUseUr: 'بڑی موو سے پہلے کی آخری مخالف کینڈل کے ری ٹیسٹ پر انٹری لیں۔',
    },
    {
      id: 'MSS',
      shortLabel: 'MSS',
      nameEn: 'Market Structure Shift',
      nameUr: 'مارکیٹ اسٹرکچر شفٹ (MSS)',
      status: mssStatus,
      price: mssStatus === 'BULL' ? lastH?.price ?? null : mssStatus === 'BEAR' ? lastL?.price ?? null : null,
      detailEn: mssStatus === 'WATCH' ? 'No reversal displacement' : `${mssStatus} shift confirmed`,
      detailUr: mssStatus === 'WATCH' ? 'ابھی شفٹ نہیں' : `${mssStatus === 'BULL' ? 'اوپر' : 'نیچے'} شفٹ کنفرم`,
      whenToUseEn: 'Strong reversal confirmation after a liquidity sweep — trade pullback to OB/FVG.',
      whenToUseUr: 'لیکویڈیٹی سویپ کے بعد تیز بریک — ریورسل کی مضبوط نشانی۔',
    },
    {
      id: 'MSB',
      shortLabel: 'MSB',
      nameEn: 'Market Structure Break',
      nameUr: 'مارکیٹ اسٹرکچر بریک (MSB)',
      status: msbStatus,
      price: msbStatus === 'BULL' ? lastH?.price ?? null : msbStatus === 'BEAR' ? lastL?.price ?? null : null,
      detailEn: msbStatus === 'WATCH' ? 'Inside swing range' : `${msbStatus} continuation`,
      detailUr: msbStatus === 'WATCH' ? 'رینج کے اندر' : `${msbStatus === 'BULL' ? 'اوپر' : 'نیچے'} تسلسل`,
      whenToUseEn: 'Follow continuation trades only in the direction of HH/HL (UP) or LH/LL (DOWN).',
      whenToUseUr: 'HH/HL ہو تو بائے اور LH/LL ہو تو سیل کے ساتھ چلیں۔',
    },
    {
      id: 'CHoCH',
      shortLabel: 'CHoCH',
      nameEn: 'Change of Character',
      nameUr: 'چینج آف کریکٹر (CHoCH)',
      status: chochStatus,
      price: chochStatus === 'BULL' ? lastH?.price ?? null : chochStatus === 'BEAR' ? lastL?.price ?? null : null,
      detailEn: chochStatus === 'WATCH' ? 'Trend character intact' : `Early ${chochStatus} flip`,
      detailUr: chochStatus === 'WATCH' ? 'پرانا ٹرینڈ جاری' : 'ٹرینڈ بدلنے کا اشارہ',
      whenToUseEn: 'First warning that trend may flip — stop chasing old direction & wait retest.',
      whenToUseUr: 'پہلا اشارہ کہ ٹرینڈ بدل سکتا ہے — پرانی سمت میں ٹریڈ روک دیں۔',
    },
    {
      id: 'CISD',
      shortLabel: 'CISD',
      nameEn: 'Change in State of Delivery',
      nameUr: 'اسٹیٹ آف ڈلیوری تبدیلی (CISD)',
      status: cisdStatus,
      price: cisdPrice,
      detailEn: cisdStatus === 'WATCH' ? 'Same delivery state' : `${cisdStatus} delivery flipped`,
      detailUr: cisdStatus === 'WATCH' ? 'ڈلیوری تبدیل نہیں' : 'ڈلیوری تبدیل ہو گئی',
      whenToUseEn: 'Candle body closing past the opposing run’s open confirms institutional shift.',
      whenToUseUr: 'جب کینڈل کی باڈی مخالف کینڈلز کے اوپن کے پار بند ہو تب کنفرمیشن ملتی ہے۔',
    },
    {
      id: 'TURTLE_SOUP',
      shortLabel: 'T-SOUP',
      nameEn: 'Turtle Soup (Sweep)',
      nameUr: 'ٹرٹل سوپ / فیک آؤٹ',
      status: turtleStatus,
      price: turtlePrice,
      detailEn: turtleStatus === 'WATCH' ? 'No recent fakeout' : `${turtleStatus} stop-hunt reversal`,
      detailUr: turtleStatus === 'WATCH' ? 'کوئی فیک بریک آؤٹ نہیں' : 'اسٹاپ ہنٹ ریورسل',
      whenToUseEn: 'Fade fake breakouts after price sweeps swing H/L and closes back inside range.',
      whenToUseUr: 'جب قیمت ہائی/لو توڑ کر فورا واپس اندر بند ہو تو مخالف سمت دیکھیں۔',
    },
    {
      id: 'PO3',
      shortLabel: 'PO3',
      nameEn: 'Power of Three',
      nameUr: 'پاور آف تھری (PO3)',
      status: amdStatus,
      price: midpoint,
      detailEn: `Phase: ${po3Phase}`,
      detailUr: `مرحلہ: ${po3Phase}`,
      whenToUseEn: 'Wait past Accumulation & Manipulation sweep — ride the Distribution leg.',
      whenToUseUr: 'رینج اور فیک موو کے بعد اصلی ڈسٹری بیوشن موو پکڑیں۔',
    },
    {
      id: 'AMD',
      shortLabel: 'AMD',
      nameEn: 'Accum. / Manip. / Dist.',
      nameUr: 'AMD سائیکل',
      status: amdStatus,
      price: midpoint,
      detailEn: po3Phase === 'ACCUMULATION' ? 'Building orders' : po3Phase === 'MANIPULATION' ? 'Trap sweep active' : 'Trending leg',
      detailUr: po3Phase === 'ACCUMULATION' ? 'آرڈرز جمع ہو رہے ہیں' : po3Phase === 'MANIPULATION' ? 'ٹریپ سویپ جاری' : 'اصلی ٹرینڈ',
      whenToUseEn: 'Avoid trading choppy Accumulation; trade after Manipulation resolves.',
      whenToUseUr: 'سائیڈ ویز (Accumulation) میں انتظار کریں، سویپ کے بعد انٹری لیں۔',
    },
    {
      id: 'POI',
      shortLabel: 'POI',
      nameEn: 'Point of Interest',
      nameUr: 'پوائنٹ آف انٹرسٹ (POI)',
      status: poiStatus,
      price: poiPrice,
      detailEn: `${zoneTag} · POI ${fmtLvl(poiPrice)}`,
      detailUr: `${zoneTag === 'DISCOUNT' ? 'سستا زون' : zoneTag === 'PREMIUM' ? 'مہنگا زون' : 'درمیانی زون'}`,
      whenToUseEn: 'Buy only at Discount POI; sell only at Premium POI matching HTF bias.',
      whenToUseUr: 'بائے صرف ڈسکاؤنٹ زون اور سیل صرف پریمیم زون میں HTF بائیس کے ساتھ کریں۔',
    },
    {
      id: 'BSL',
      shortLabel: 'BSL',
      nameEn: 'Buy-Side Liquidity',
      nameUr: 'بائے سائیڈ لیکویڈیٹی (BSL)',
      status: bslSwept ? 'BEAR' : 'WATCH',
      price: liquidityHigh,
      detailEn: bslSwept ? `Swept ${fmtLvl(liquidityHigh)}!` : `Target ${fmtLvl(liquidityHigh)}`,
      detailUr: bslSwept ? 'BSL سویپ ہو گئی!' : `ٹارگٹ ${fmtLvl(liquidityHigh)}`,
      whenToUseEn: 'Target BSL for BUY take-profits; watch for reversals right after it sweeps.',
      whenToUseUr: 'BUY کا TP یہاں رکھیں؛ سویپ ہونے پر نئی بائے نہ لگائیں۔',
    },
    {
      id: 'SSL',
      shortLabel: 'SSL',
      nameEn: 'Sell-Side Liquidity',
      nameUr: 'سیل سائیڈ لیکویڈیٹی (SSL)',
      status: sslSwept ? 'BULL' : 'WATCH',
      price: liquidityLow,
      detailEn: sslSwept ? `Swept ${fmtLvl(liquidityLow)}!` : `Target ${fmtLvl(liquidityLow)}`,
      detailUr: sslSwept ? 'SSL سویپ ہو گئی!' : `ٹارگٹ ${fmtLvl(liquidityLow)}`,
      whenToUseEn: 'Target SSL for SELL take-profits; watch for bullish bounces right after sweep.',
      whenToUseUr: 'SELL کا TP یہاں رکھیں؛ سویپ ہونے پر نئی سیل نہ لگائیں۔',
    },
    {
      id: 'IDM',
      shortLabel: 'IDM',
      nameEn: 'Inducement',
      nameUr: 'انڈیوسمنٹ (IDM)',
      status: idmLevel ? (idmLevel.side === 'LOW' ? 'WAIT' : 'WAIT') : 'WATCH',
      price: idmLevel?.price ?? null,
      detailEn: idmLevel ? `${idmLevel.side} bait ${fmtLvl(idmLevel.price)}` : 'No minor trap',
      detailUr: idmLevel ? 'پھنسانے والا لیول' : 'کوئی انڈیوسمنٹ نہیں',
      whenToUseEn: 'Wait for minor Inducement swing to be swept before entering the real OB.',
      whenToUseUr: 'اصلی OB انٹری سے پہلے چھوٹے لیول کے سویپ ہونے کا انتظار کریں۔',
    },
    {
      id: 'BREAKER',
      shortLabel: 'BB',
      nameEn: 'Breaker Block',
      nameUr: 'بریکر بلاک (BB)',
      status: breakerZone ? (breakerZone.type === 'BULL_BREAKER' ? 'BULL' : 'BEAR') : 'WATCH',
      price: breakerZone ? (breakerZone.topPrice + breakerZone.bottomPrice) / 2 : null,
      detailEn: breakerZone
        ? `${breakerZone.type === 'BULL_BREAKER' ? 'Bull' : 'Bear'} flip ${fmtLvl(breakerZone.bottomPrice)}–${fmtLvl(breakerZone.topPrice)}`
        : 'No failed OB',
      detailUr: breakerZone ? 'فیل OB اب نیا زون بن گیا' : 'کوئی بریکر نہیں',
      whenToUseEn: 'When a broken OB gets retested from the opposite side, trade the flip.',
      whenToUseUr: 'جب ٹوٹا ہوا آرڈر بلاک مخالف سمت سے ری ٹیسٹ ہو تب انٹری لیں۔',
    },
    {
      id: 'BPR',
      shortLabel: 'BPR',
      nameEn: 'Balanced Price Range',
      nameUr: 'بیلنسڈ پرائس رینج (BPR)',
      status: bprZone ? (spot >= bprZone.bottomPrice ? 'BULL' : 'BEAR') : 'WATCH',
      price: bprZone ? (bprZone.topPrice + bprZone.bottomPrice) / 2 : null,
      detailEn: bprZone
        ? `Magnet ${fmtLvl(bprZone.bottomPrice)}–${fmtLvl(bprZone.topPrice)}`
        : 'No overlap gap',
      detailUr: bprZone ? 'اوورلیپ گیپ میگنٹ' : 'کوئی BPR نہیں',
      whenToUseEn: 'Overlapping bull+bear FVGs act as strong magnet & high-precision reaction zone.',
      whenToUseUr: 'جہاں اوپر اور نیچے کے FVG آپس میں ٹکرائیں وہاں مضبوط ری ایکشن ملتا ہے۔',
    },
    {
      id: 'OTE',
      shortLabel: 'OTE',
      nameEn: 'Optimal Trade Entry',
      nameUr: 'آپٹیمل ٹریڈ انٹری (OTE)',
      status: oteZone ? (oteZone.inZone ? (oteZone.direction === 'UP' ? 'BULL' : 'BEAR') : 'WAIT') : 'WATCH',
      price: oteZone ? oteZone.level705 : null,
      detailEn: oteZone
        ? `${oteZone.inZone ? 'IN ZONE' : 'WAIT'} 0.705 (${fmtLvl(oteZone.level705)})`
        : 'Need swing leg',
      detailUr: oteZone ? `${oteZone.inZone ? 'زون کے اندر' : 'انتظار'} (${fmtLvl(oteZone.level705)})` : 'سوئنگ لیگ نہیں',
      whenToUseEn: 'Highest R:R pullback entries sit inside the 61.8%–78.6% Fib pocket with trend bias.',
      whenToUseUr: '61.8% تا 78.6% فبوناچی زون میں ٹرینڈ کے ساتھ بہترین انٹری ملتی ہے۔',
    },
  ];

  // 5. Strict Bias Scoring (stops wrong counter-trend 1D / Long trades!)
  let biasScore = 0;
  if (structureTrend === 'BULLISH') biasScore += 28;
  else if (structureTrend === 'BEARISH') biasScore -= 28;

  if (spot > ema21) biasScore += 14;
  else if (spot < ema21) biasScore -= 14;
  if (ema21 > ema50) biasScore += 12;
  else if (ema21 < ema50) biasScore -= 12;

  if (mtfMatrix) {
    if (mtfMatrix.macroBias === 'UPTREND') biasScore += 24;
    else if (mtfMatrix.macroBias === 'DOWNTREND') biasScore -= 24;
    if (mtfMatrix.alignedDirection === 'UP') biasScore += 14;
    else if (mtfMatrix.alignedDirection === 'DOWN') biasScore -= 14;
  }

  const bullConceptCount = concepts.filter((c) => c.status === 'BULL').length;
  const bearConceptCount = concepts.filter((c) => c.status === 'BEAR').length;
  biasScore += Math.max(-16, Math.min(16, (bullConceptCount - bearConceptCount) * 3));

  if (newsBias === 'UP') biasScore += 8;
  else if (newsBias === 'DOWN') biasScore -= 8;

  biasScore = Math.max(-100, Math.min(100, Math.round(biasScore)));

  const biasVerdict: BiasVerdict =
    biasScore >= 42
      ? 'STRONG_BUY'
      : biasScore >= 18
        ? 'LEAN_BUY'
        : biasScore <= -42
          ? 'STRONG_SELL'
          : biasScore <= -18
            ? 'LEAN_SELL'
            : 'NEUTRAL';

  const biasLabelEn =
    biasVerdict === 'STRONG_BUY'
      ? 'STRONG BUY BIAS'
      : biasVerdict === 'LEAN_BUY'
        ? 'BUY BIAS'
        : biasVerdict === 'STRONG_SELL'
          ? 'STRONG SELL BIAS'
          : biasVerdict === 'LEAN_SELL'
            ? 'SELL BIAS'
            : 'NEUTRAL / WAIT';
  const biasLabelUr =
    biasVerdict === 'STRONG_BUY'
      ? 'مضبوط BUY بائیس'
      : biasVerdict === 'LEAN_BUY'
        ? 'BUY بائیس'
        : biasVerdict === 'STRONG_SELL'
          ? 'مضبوط SELL بائیس'
          : biasVerdict === 'LEAN_SELL'
            ? 'SELL بائیس'
            : 'نیوٹرل / انتظار';

  // Hard Anti-Counter-Trend Lock (never open a 1D/Long UP while sellers & HTF trend are DOWN!)
  const htfBearish = Boolean(
    mtfMatrix?.macroBias === 'DOWNTREND' ||
      (structureTrend === 'BEARISH' && spot < ema21 && ema21 <= ema50)
  );
  const htfBullish = Boolean(
    mtfMatrix?.macroBias === 'UPTREND' ||
      (structureTrend === 'BULLISH' && spot > ema21 && ema21 >= ema50)
  );
  const verifiedBullFlip = mssStatus === 'BULL' && cisdStatus === 'BULL' && !htfBearish;
  const verifiedBearFlip = mssStatus === 'BEAR' && cisdStatus === 'BEAR' && !htfBullish;

  const blocksCounterTrendUp = Boolean(
    !verifiedBullFlip && (biasScore <= -20 || (htfBearish && spot < ema21))
  );
  const blocksCounterTrendDown = Boolean(
    !verifiedBearFlip && (biasScore >= 20 || (htfBullish && spot > ema21))
  );

  const biasReasonEn = blocksCounterTrendUp
    ? 'Bearish HTF/Structure Bias locked — BUY blocked to protect account from counter-trend drop.'
    : blocksCounterTrendDown
      ? 'Bullish HTF/Structure Bias locked — SELL blocked to protect account from counter-trend rally.'
      : `Bias ${biasScore > 0 ? '+' : ''}${biasScore} · ${structureSummaryEn} · ${zoneTag}`;
  const biasReasonUr = blocksCounterTrendUp
    ? 'مارکیٹ کا بڑا بائیس DOWN ہے — اکاؤنٹ بچانے کے لیے غلط BUY بلاک ہے۔'
    : blocksCounterTrendDown
      ? 'مارکیٹ کا بڑا بائیس UP ہے — اکاؤنٹ بچانے کے لیے غلط SELL بلاک ہے۔'
      : `بائیس ${biasScore > 0 ? '+' : ''}${biasScore} · ${structureSummaryUr}`;

  // 6. Active Keyword Context (ICT + Macro News keywords & WHEN to use them)
  const activeKeywords: KeywordContextItem[] = [];
  if (mssStatus !== 'WATCH') {
    activeKeywords.push({
      keyword: 'MSS',
      tone: mssStatus === 'BULL' ? 'BULL' : 'BEAR',
      meaningEn: 'Structure flipped with displacement — wait pullback to OB/FVG',
      meaningUr: 'اسٹرکچر شفٹ ہوا — پل بیک پر انٹری دیکھیں',
    });
  }
  if (chochStatus !== 'WATCH') {
    activeKeywords.push({
      keyword: 'CHoCH',
      tone: 'WARN',
      meaningEn: 'Early reversal keyword — do NOT chase old trend',
      meaningUr: 'ٹرینڈ پلٹنے کا اشارہ — پرانی سمت نہ پکڑیں',
    });
  }
  if (turtleStatus !== 'WATCH') {
    activeKeywords.push({
      keyword: 'SWEEP',
      tone: turtleStatus === 'BULL' ? 'BULL' : 'BEAR',
      meaningEn: 'Liquidity swept — retail trapped; look for reversal entry',
      meaningUr: 'لیکویڈیٹی سویپ — مخالف سمت کی کنفرمیشن دیکھیں',
    });
  }
  if (oteZone?.inZone) {
    activeKeywords.push({
      keyword: 'OTE',
      tone: oteZone.direction === 'UP' ? 'BULL' : 'BEAR',
      meaningEn: 'Price inside 61.8%–78.6% Fib pocket — best pullback timing',
      meaningUr: 'بہترین Fib انٹری زون (61.8%–78.6%)',
    });
  }
  if (bprZone) {
    activeKeywords.push({
      keyword: 'BPR',
      tone: 'INFO',
      meaningEn: 'Balanced Price Range active — strong magnet reaction level',
      meaningUr: 'BPR زون فعال — مضبوط ری ایکشن لیول',
    });
  }
  if (newsHeadline && /\b(CPI|FOMC|NFP|FED|RATE|POWELL|INFLATION|GDP|GOLD|WAR|TARIFF)\b/i.test(newsHeadline)) {
    const kwMatch = newsHeadline.match(/\b(CPI|FOMC|NFP|FED|RATE|POWELL|INFLATION|GDP|GOLD|WAR|TARIFF)\b/i);
    activeKeywords.push({
      keyword: kwMatch ? kwMatch[0].toUpperCase() : 'NEWS',
      tone: newsBias === 'UP' ? 'BULL' : newsBias === 'DOWN' ? 'BEAR' : 'WARN',
      meaningEn: 'High-impact news keyword — wait for candle close & use tight SL',
      meaningUr: 'بڑی نیوز کی ورڈ — کینڈل کلوز اور سخت SL کے ساتھ چلیں',
    });
  }
  if (activeKeywords.length === 0) {
    activeKeywords.push({
      keyword: 'BIAS',
      tone: biasScore >= 18 ? 'BULL' : biasScore <= -18 ? 'BEAR' : 'INFO',
      meaningEn: `${biasLabelEn}: trade only in ${zoneTag} zones matching HTF trend`,
      meaningUr: `${biasLabelUr}: ہمیشہ بڑے ٹرینڈ کے ساتھ انٹری لیں`,
    });
  }

  return {
    version: 'v0.4',
    timeframe,
    structureTrend,
    structureSummaryEn,
    structureSummaryUr,
    biasVerdict,
    biasScore,
    biasLabelEn,
    biasLabelUr,
    biasReasonEn,
    biasReasonUr,
    po3Phase,
    concepts,
    structurePoints,
    origins: trimmedOrigins,
    slr,
    oteZone,
    bprZone,
    breakerZone,
    idmLevel,
    activeKeywords,
    bullConceptCount,
    bearConceptCount,
    blocksCounterTrendUp,
    blocksCounterTrendDown,
  };
}
