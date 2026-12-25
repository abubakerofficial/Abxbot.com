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

export type AutoPlaybookId =
  | 'ACCUMULATION_WAIT'
  | 'IDM_WAIT'
  | 'MANIPULATION_REVERSAL'
  | 'BREAKER_FLIP'
  | 'OTE_BPR_PULLBACK'
  | 'DISTRIBUTION_CONTINUATION'
  | 'STANDBY_WAIT';

export interface AutoIctPlaybook {
  id: AutoPlaybookId;
  action: 'AUTO_BUY' | 'AUTO_SELL' | 'AUTO_WAIT';
  grade: 'A+' | 'A' | 'WAIT';
  confidencePct: number;
  titleEn: string;
  titleUr: string;
  sequenceText: string;
  activeConceptIds: IctConceptId[];
  whyNowEn: string;
  whyNowUr: string;
  targetLabelEn: string;
  targetLabelUr: string;
  targetPrice: number | null;
  entryZonePrice: number | null;
  edgeAdjustment: number;
  vetoesEntry: boolean;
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
  autoPlaybook: AutoIctPlaybook;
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
      autoPlaybook: {
        id: 'STANDBY_WAIT',
        action: 'AUTO_WAIT',
        grade: 'WAIT',
        confidencePct: 0,
        titleEn: 'Auto-Pilot Loading Candles',
        titleUr: 'آٹو پائلٹ کینڈلز پڑھ رہا ہے',
        sequenceText: 'PO3 → Loading',
        activeConceptIds: ['PO3', 'AMD', 'BSL', 'SSL'],
        whyNowEn: 'Bot is waiting for enough OHLC candles before choosing the right ICT/SMC setup automatically.',
        whyNowUr: 'مکمل کینڈلز آنے کے بعد بوٹ خودکار طریقے سے صحیح ICT/SMC سیٹ اپ چنے گا۔',
        targetLabelEn: 'Waiting for range',
        targetLabelUr: 'رینج کا انتظار',
        targetPrice: null,
        entryZonePrice: null,
        edgeAdjustment: 0,
        vetoesEntry: false,
      },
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

  // 7. Automatic ICT/SMC Playbook Orchestrator (bot picks WHICH concepts to apply right now!)
  const hasBullSweep = turtleStatus === 'BULL' || sslSwept;
  const hasBearSweep = turtleStatus === 'BEAR' || bslSwept;
  const hasBullShift = mssStatus === 'BULL' || chochStatus === 'BULL' || cisdStatus === 'BULL';
  const hasBearShift = mssStatus === 'BEAR' || chochStatus === 'BEAR' || cisdStatus === 'BEAR';
  const hasBullBreaker = Boolean(breakerZone?.type === 'BULL_BREAKER');
  const hasBearBreaker = Boolean(breakerZone?.type === 'BEAR_BREAKER');
  const nearSpot = (lvl: number | null | undefined) =>
    lvl !== null && lvl !== undefined && Math.abs(spot - lvl) <= atr * 0.9;
  const inBullOte = Boolean(oteZone && oteZone.direction === 'UP' && oteZone.inZone);
  const inBearOte = Boolean(oteZone && oteZone.direction === 'DOWN' && oteZone.inZone);
  const inBpr = Boolean(bprZone && spot >= bprZone.bottomPrice - atr * 0.35 && spot <= bprZone.topPrice + atr * 0.35);
  const idmUnswept = Boolean(
    idmLevel &&
      !hasBullSweep &&
      !hasBearSweep &&
      !inBullOte &&
      !inBearOte &&
      !inBpr &&
      ((idmLevel.side === 'LOW' && structureTrend === 'BULLISH' && last.low > idmLevel.price) ||
        (idmLevel.side === 'HIGH' && structureTrend === 'BEARISH' && last.high < idmLevel.price))
  );
  const isFlatRange =
    rangeSpan <= atr * 4.5 &&
    Math.abs(spot - ema21) <= atr * 0.65 &&
    Math.abs(ema21 - ema50) <= atr * 0.35;
  const rangeTooTight =
    po3Phase === 'ACCUMULATION' &&
    !hasBullSweep &&
    !hasBearSweep &&
    !hasBullShift &&
    !hasBearShift &&
    !displacementUp &&
    !displacementDown &&
    (isFlatRange || (structureTrend === 'RANGING' && Math.abs(biasScore) < 30));
  const bullConfluence = bullConceptCount;
  const bearConfluence = bearConceptCount;
  const honestConfidence = (base: number, bonus: number) =>
    Math.max(35, Math.min(91, Math.round(base + bonus)));

  let autoPlaybook: AutoIctPlaybook;

  // Priority 1: Manipulation / Liquidity Sweep + Shift Reversal (Turtle Soup + BSL/SSL + MSS/CHoCH/CISD)
  if ((hasBullSweep && hasBullShift) || (hasBearSweep && hasBearShift)) {
    const wantsUp = hasBullSweep && hasBullShift && !(hasBearSweep && hasBearShift && bearConfluence > bullConfluence);
    const blocked = wantsUp ? blocksCounterTrendUp : blocksCounterTrendDown;
    const sweepId: IctConceptId = wantsUp ? 'SSL' : 'BSL';
    const shiftId: IctConceptId =
      (wantsUp ? mssStatus === 'BULL' : mssStatus === 'BEAR')
        ? 'MSS'
        : (wantsUp ? cisdStatus === 'BULL' : cisdStatus === 'BEAR')
          ? 'CISD'
          : 'CHoCH';
    const targetP = wantsUp ? liquidityHigh : liquidityLow;
    const entryP = activeOb
      ? (activeOb.top + activeOb.bottom) / 2
      : activeFvg
        ? (activeFvg.top + activeFvg.bottom) / 2
        : spot;
    const activeIds: IctConceptId[] = [
      'TURTLE_SOUP',
      sweepId,
      shiftId,
      ...(cisdStatus !== 'WATCH' && shiftId !== 'CISD' ? (['CISD'] as IctConceptId[]) : []),
      activeOb ? 'OB' : 'FVG',
      wantsUp ? 'BSL' : 'SSL',
    ];
    autoPlaybook = {
      id: 'MANIPULATION_REVERSAL',
      action: blocked ? 'AUTO_WAIT' : wantsUp ? 'AUTO_BUY' : 'AUTO_SELL',
      grade: blocked ? 'WAIT' : 'A+',
      confidencePct: blocked ? 46 : honestConfidence(76, (wantsUp ? bullConfluence : bearConfluence) * 2),
      titleEn: blocked
        ? `Sweep Reversal Held (${wantsUp ? 'BUY' : 'SELL'} Blocked by HTF Bias)`
        : `Auto Liquidity Sweep Reversal (${wantsUp ? 'BUY' : 'SELL'})`,
      titleUr: blocked
        ? `سویپ ریورسل روکا گیا (بڑے بائیس کے خلاف)`
        : `آٹو لیکویڈیٹی سویپ ریورسل (${wantsUp ? 'BUY' : 'SELL'})`,
      sequenceText: `${sweepId} Sweep → T-SOUP → ${shiftId} → ${activeOb ? 'OB' : 'FVG'} → Target ${wantsUp ? 'BSL' : 'SSL'}`,
      activeConceptIds: activeIds,
      whyNowEn: blocked
        ? `Bot detected ${sweepId} sweep + ${shiftId}, but locked the entry because higher-timeframe bias still opposes ${wantsUp ? 'BUY' : 'SELL'}.`
        : `Bot automatically combined ${sweepId} sweep, Turtle Soup, and ${shiftId} — smart money trapped retail traders before reversing toward ${wantsUp ? 'BSL' : 'SSL'}.`,
      whyNowUr: blocked
        ? `بوٹ کو سویپ اور ${shiftId} ملا، لیکن اکاؤنٹ بچانے کے لیے بڑے بائیس کے خلاف ٹریڈ روک دی۔`
        : `بوٹ نے خودکار طریقے سے ${sweepId} سویپ، ٹرٹل سوپ اور ${shiftId} ملا کر ریورسل ٹریڈ پکڑی۔`,
      targetLabelEn: `Target ${wantsUp ? 'BSL' : 'SSL'}: ${fmtLvl(targetP)}`,
      targetLabelUr: `ٹارگٹ ${wantsUp ? 'BSL' : 'SSL'}: ${fmtLvl(targetP)}`,
      targetPrice: targetP,
      entryZonePrice: entryP,
      edgeAdjustment: blocked ? -4 : 6,
      vetoesEntry: false,
    };
  }
  // Priority 2: Breaker Block Flip (failed OB flipped into opposite S/R)
  else if (
    (hasBullBreaker && !blocksCounterTrendUp && nearSpot(breakerZone ? (breakerZone.topPrice + breakerZone.bottomPrice) / 2 : null)) ||
    (hasBearBreaker && !blocksCounterTrendDown && nearSpot(breakerZone ? (breakerZone.topPrice + breakerZone.bottomPrice) / 2 : null))
  ) {
    const wantsUp = hasBullBreaker && !blocksCounterTrendUp;
    const targetP = wantsUp ? liquidityHigh : liquidityLow;
    const entryP = breakerZone ? (breakerZone.topPrice + breakerZone.bottomPrice) / 2 : spot;
    autoPlaybook = {
      id: 'BREAKER_FLIP',
      action: wantsUp ? 'AUTO_BUY' : 'AUTO_SELL',
      grade: 'A',
      confidencePct: honestConfidence(72, (wantsUp ? bullConfluence : bearConfluence) * 2),
      titleEn: `Auto Breaker Block Flip (${wantsUp ? 'BUY' : 'SELL'})`,
      titleUr: `آٹو بریکر بلاک فلپ (${wantsUp ? 'BUY' : 'SELL'})`,
      sequenceText: `Failed OB → BB Flip → ${bprZone ? 'BPR' : 'FVG'} → Target ${wantsUp ? 'BSL' : 'SSL'}`,
      activeConceptIds: ['BREAKER', 'POI', bprZone ? 'BPR' : 'FVG', wantsUp ? 'BSL' : 'SSL', 'MSB'],
      whyNowEn: `Bot automatically switched to Breaker Block mode because a broken Order Block is now being retested as ${wantsUp ? 'support' : 'resistance'} in trend direction.`,
      whyNowUr: `ٹوٹا ہوا آرڈر بلاک اب ${wantsUp ? 'سپورٹ' : 'مزاحمت'} بن گیا ہے — بوٹ نے خود بریکر بلاک اسٹریٹجی لگا دی۔`,
      targetLabelEn: `Target ${wantsUp ? 'BSL' : 'SSL'}: ${fmtLvl(targetP)}`,
      targetLabelUr: `ٹارگٹ ${wantsUp ? 'BSL' : 'SSL'}: ${fmtLvl(targetP)}`,
      targetPrice: targetP,
      entryZonePrice: entryP,
      edgeAdjustment: 5,
      vetoesEntry: false,
    };
  }
  // Priority 3: OTE (61.8–78.6% Fib) / BPR Magnet Pullback in Bias Direction
  else if (
    (inBullOte && !blocksCounterTrendUp && biasScore >= 12) ||
    (inBearOte && !blocksCounterTrendDown && biasScore <= -12) ||
    (inBpr && Math.abs(biasScore) >= 18)
  ) {
    const wantsUp = inBullOte || (!inBearOte && biasScore > 0);
    const blocked = wantsUp ? blocksCounterTrendUp : blocksCounterTrendDown;
    const targetP = wantsUp ? liquidityHigh : liquidityLow;
    const entryP = oteZone?.inZone
      ? oteZone.level705
      : bprZone
        ? (bprZone.topPrice + bprZone.bottomPrice) / 2
        : spot;
    const mainZoneId: IctConceptId = oteZone?.inZone ? 'OTE' : 'BPR';
    autoPlaybook = {
      id: 'OTE_BPR_PULLBACK',
      action: blocked ? 'AUTO_WAIT' : wantsUp ? 'AUTO_BUY' : 'AUTO_SELL',
      grade: blocked ? 'WAIT' : oteZone?.inZone && (activeOb || activeFvg) ? 'A+' : 'A',
      confidencePct: blocked ? 45 : honestConfidence(74, (wantsUp ? bullConfluence : bearConfluence) * 2),
      titleEn: blocked
        ? `${mainZoneId} Pocket Against HTF Bias — Waiting`
        : `Auto ${mainZoneId} Pullback Entry (${wantsUp ? 'BUY' : 'SELL'})`,
      titleUr: blocked
        ? `${mainZoneId} زون بڑے بائیس کے خلاف — انتظار`
        : `آٹو ${mainZoneId} پل بیک انٹری (${wantsUp ? 'BUY' : 'SELL'})`,
      sequenceText: `${zoneTag} → ${mainZoneId} → ${activeOb ? 'OB' : 'FVG'} → Target ${wantsUp ? 'BSL' : 'SSL'}`,
      activeConceptIds: [
        mainZoneId,
        'POI',
        activeOb ? 'OB' : 'FVG',
        ...(bprZone && mainZoneId !== 'BPR' ? (['BPR'] as IctConceptId[]) : []),
        wantsUp ? 'BSL' : 'SSL',
      ],
      whyNowEn: blocked
        ? `Price tapped ${mainZoneId}, but bot holds back because higher-timeframe bias conflicts.`
        : `Bot automatically selected ${mainZoneId} pullback mode: price returned to the ideal ${zoneTag.toLowerCase()} pocket matching the live ${biasLabelEn}.`,
      whyNowUr: blocked
        ? `قیمت ${mainZoneId} پر ہے مگر بڑا ٹرینڈ مخالف ہونے کی وجہ سے بوٹ انتظار کر رہا ہے۔`
        : `قیمت ${zoneTag === 'DISCOUNT' ? 'سستے' : 'مہنگے'} ${mainZoneId} انٹری زون میں ٹرینڈ کے ساتھ آ گئی — بوٹ نے خود بہترین پل بیک چن لیا۔`,
      targetLabelEn: `Target ${wantsUp ? 'BSL' : 'SSL'}: ${fmtLvl(targetP)}`,
      targetLabelUr: `ٹارگٹ ${wantsUp ? 'BSL' : 'SSL'}: ${fmtLvl(targetP)}`,
      targetPrice: targetP,
      entryZonePrice: entryP,
      edgeAdjustment: blocked ? -3 : 6,
      vetoesEntry: false,
    };
  }
  // Priority 4: Pure AMD Accumulation Chop (auto-skip bad sideways trades!)
  else if (rangeTooTight) {
    autoPlaybook = {
      id: 'ACCUMULATION_WAIT',
      action: 'AUTO_WAIT',
      grade: 'WAIT',
      confidencePct: 38,
      titleEn: 'Auto-Skip: AMD Accumulation Range',
      titleUr: 'آٹو اسکیپ: مارکیٹ سائیڈ ویز (Accumulation) ہے',
      sequenceText: 'PO3: ACCUMULATION → Wait BSL/SSL Sweep',
      activeConceptIds: ['PO3', 'AMD', 'BSL', 'SSL'],
      whyNowEn: 'Market is trapped inside a tight sideways range building orders. Bot automatically blocks random entries until Manipulation sweeps BSL or SSL.',
      whyNowUr: 'مارکیٹ ابھی تنگ رینج میں آرڈر جمع کر رہی ہے۔ بوٹ خودکار طریقے سے غلط ٹریڈ روک کر BSL یا SSL سویپ کا انتظار کر رہا ہے۔',
      targetLabelEn: `Watch BSL ${fmtLvl(liquidityHigh)} / SSL ${fmtLvl(liquidityLow)}`,
      targetLabelUr: `BSL ${fmtLvl(liquidityHigh)} / SSL ${fmtLvl(liquidityLow)} پر نظر`,
      targetPrice: null,
      entryZonePrice: midpoint,
      edgeAdjustment: -8,
      vetoesEntry: true,
    };
  }
  // Priority 5: Distribution Trend Continuation (PO3 Distribution + MSB + OB/FVG)
  else if (
    (po3Phase === 'DISTRIBUTION' || msbStatus !== 'WATCH') &&
    ((structureTrend === 'BULLISH' && !blocksCounterTrendUp && biasScore >= 20) ||
      (structureTrend === 'BEARISH' && !blocksCounterTrendDown && biasScore <= -20)) &&
    !idmUnswept
  ) {
    const wantsUp = structureTrend === 'BULLISH' && !blocksCounterTrendUp;
    const targetP = wantsUp ? liquidityHigh : liquidityLow;
    const entryP = activeFvg
      ? (activeFvg.top + activeFvg.bottom) / 2
      : activeOb
        ? (activeOb.top + activeOb.bottom) / 2
        : spot;
    autoPlaybook = {
      id: 'DISTRIBUTION_CONTINUATION',
      action: wantsUp ? 'AUTO_BUY' : 'AUTO_SELL',
      grade: Math.abs(biasScore) >= 42 ? 'A+' : 'A',
      confidencePct: honestConfidence(70, (wantsUp ? bullConfluence : bearConfluence) * 2),
      titleEn: `Auto PO3 Distribution Trend (${wantsUp ? 'BUY' : 'SELL'})`,
      titleUr: `آٹو PO3 ٹرینڈ تسلسل (${wantsUp ? 'BUY' : 'SELL'})`,
      sequenceText: `PO3: ${po3Phase} → MSB → ${activeFvg ? 'FVG' : 'OB'} → Target ${wantsUp ? 'BSL' : 'SSL'}`,
      activeConceptIds: ['PO3', 'MSB', activeFvg ? 'FVG' : 'OB', 'AMD', wantsUp ? 'BSL' : 'SSL'],
      whyNowEn: `Market is in clean ${po3Phase} with ${structureSummaryEn}. Bot automatically rides the trend toward ${wantsUp ? 'BSL' : 'SSL'} liquidity.`,
      whyNowUr: `مارکیٹ صاف ${wantsUp ? 'اوپر' : 'نیچے'} ڈسٹری بیوشن ٹرینڈ میں ہے — بوٹ خود ${wantsUp ? 'BSL' : 'SSL'} ٹارگٹ تک ٹرینڈ کے ساتھ چل رہا ہے۔`,
      targetLabelEn: `Target ${wantsUp ? 'BSL' : 'SSL'}: ${fmtLvl(targetP)}`,
      targetLabelUr: `ٹارگٹ ${wantsUp ? 'BSL' : 'SSL'}: ${fmtLvl(targetP)}`,
      targetPrice: targetP,
      entryZonePrice: entryP,
      edgeAdjustment: 4,
      vetoesEntry: false,
    };
  }
  // Priority 6: Inducement (IDM) Wait — avoid entering right before smart money sweeps minor swing
  else if (idmUnswept && idmLevel) {
    const wantsUp = structureTrend === 'BULLISH';
    autoPlaybook = {
      id: 'IDM_WAIT',
      action: 'AUTO_WAIT',
      grade: 'WAIT',
      confidencePct: 48,
      titleEn: `Auto-Wait: Inducement (IDM) Not Swept`,
      titleUr: `آٹو انتظار: انڈیوسمنٹ (IDM) سویپ باقی ہے`,
      sequenceText: `IDM ${fmtLvl(idmLevel.price)} Sweep → POI/OTE → ${wantsUp ? 'BUY' : 'SELL'}`,
      activeConceptIds: ['IDM', 'POI', 'OB', 'OTE'],
      whyNowEn: `A minor ${idmLevel.side} bait level sits at ${fmtLvl(idmLevel.price)}. Bot waits for smart money to sweep IDM into ${wantsUp ? 'Discount OB/OTE' : 'Premium OB/OTE'} instead of getting trapped early.`,
      whyNowUr: `${fmtLvl(idmLevel.price)} پر پھنسانے والا چھوٹا لیول (IDM) ہے۔ بوٹ جلدی انٹری کے بجائے پہلے سویپ اور پھر صحیح زون کا انتظار کر رہا ہے۔`,
      targetLabelEn: `Watch IDM Sweep: ${fmtLvl(idmLevel.price)}`,
      targetLabelUr: `IDM لیول: ${fmtLvl(idmLevel.price)}`,
      targetPrice: wantsUp ? liquidityHigh : liquidityLow,
      entryZonePrice: poiPrice,
      edgeAdjustment: -4,
      vetoesEntry: false,
    };
  }
  // Priority 7: Standby — align with Bias Lock
  else {
    autoPlaybook = {
      id: 'STANDBY_WAIT',
      action: 'AUTO_WAIT',
      grade: 'WAIT',
      confidencePct: 44,
      titleEn: `Auto-Scanning Best ICT/SMC Setup`,
      titleUr: `بہترین ICT/SMC سیٹ اپ کی خودکار تلاش`,
      sequenceText: `AMD (${po3Phase}) → Wait Sweep / OTE / MSS`,
      activeConceptIds: ['AMD', 'POI', 'BSL', 'SSL'],
      whyNowEn: blocksCounterTrendUp
        ? biasReasonEn
        : blocksCounterTrendDown
          ? biasReasonEn
          : `All 16 concepts are monitored live. Bot waits automatically for a clean Sweep, Breaker, OTE, or MSS aligned with ${biasLabelEn}.`,
      whyNowUr: blocksCounterTrendUp
        ? biasReasonUr
        : blocksCounterTrendDown
          ? biasReasonUr
          : `تمام 16 کونسیپٹس لائیو چل رہے ہیں۔ جیسے ہی سویپ، بریکر، OTE یا MSS بائیس کے ساتھ میچ ہوگا بوٹ خود ٹریڈ چن لے گا۔`,
      targetLabelEn: `S ${fmtLvl(support)} / R ${fmtLvl(resistance)}`,
      targetLabelUr: `سپورٹ ${fmtLvl(support)} / مزاحمت ${fmtLvl(resistance)}`,
      targetPrice: null,
      entryZonePrice: poiPrice,
      edgeAdjustment: 0,
      vetoesEntry: false,
    };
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
    autoPlaybook,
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
