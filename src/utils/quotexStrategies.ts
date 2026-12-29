import type { Candle, TechnicalSummary, Timeframe } from '../types/trading.ts';

export interface QuotexStrategyItem {
  id: string;
  name: string;
  nameUr: string;
  family: 'Orderflow' | 'ICT / SMC' | 'Price Action' | 'Momentum' | 'Volatility' | 'Micro-Candle';
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  strength: number; // 0..100
  reasonEn: string;
  reasonUr: string;
}

export interface QuotexStrategySummary {
  items: QuotexStrategyItem[];
  alligatorState: 'BULL_AWAKE' | 'BEAR_AWAKE' | 'SLEEPING';
  cci14: number;
  williamsR14: number;
  superTrendBias: 'UP' | 'DOWN' | 'NEUTRAL';
  psarBias: 'UP' | 'DOWN' | 'NEUTRAL';
  threeIndConfluence: 'UP' | 'DOWN' | 'NONE';
  roundNumberMagnet: number | null;
  bullCount: number;
  bearCount: number;
  dominantBias: 'UP' | 'DOWN' | 'NEUTRAL';
  bestItem: QuotexStrategyItem | null;
  emaSlopeBias?: 'UP' | 'DOWN' | 'NEUTRAL';
  bodyDominanceOk?: boolean;
  exhaustionTrap?: 'BULL_EXHAUSTION' | 'BEAR_EXHAUSTION' | 'NONE';
  antiTrapPassedCount?: number;
  antiTrapNoteEn?: string;
  antiTrapNoteUr?: string;
  headlineEn: string;
  headlineUr: string;
}

function calcSma(values: number[], period: number): number {
  if (values.length < period || period <= 0) return values[values.length - 1] ?? 0;
  let sum = 0;
  for (let i = values.length - period; i < values.length; i++) sum += values[i];
  return sum / period;
}

function calcEmaSeries(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const out: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    out.push(values[i] * k + out[i - 1] * (1 - k));
  }
  return out;
}

function calcSmma(values: number[], period: number): number[] {
  if (values.length < period || period <= 0) return values.slice();
  const out: number[] = [];
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  for (let i = 0; i < period - 1; i++) out.push(prev);
  out.push(prev);
  for (let i = period; i < values.length; i++) {
    prev = (prev * (period - 1) + values[i]) / period;
    out.push(prev);
  }
  return out;
}

function calcCci(candles: Candle[], period = 14): { prev: number; curr: number } {
  if (candles.length < period + 1) return { prev: 0, curr: 0 };
  const tps = candles.map((c) => (c.high + c.low + c.close) / 3);
  const computeAt = (endIdx: number): number => {
    const start = Math.max(0, endIdx - period + 1);
    const slice = tps.slice(start, endIdx + 1);
    const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
    const meanDev = slice.reduce((a, b) => a + Math.abs(b - mean), 0) / slice.length;
    if (meanDev <= 1e-12) return 0;
    return (tps[endIdx] - mean) / (0.015 * meanDev);
  };
  return {
    prev: computeAt(candles.length - 2),
    curr: computeAt(candles.length - 1),
  };
}

function calcWilliamsR(candles: Candle[], period = 14): { prev: number; curr: number } {
  if (candles.length < period + 1) return { prev: -50, curr: -50 };
  const computeAt = (endIdx: number): number => {
    const slice = candles.slice(Math.max(0, endIdx - period + 1), endIdx + 1);
    const highest = Math.max(...slice.map((c) => c.high));
    const lowest = Math.min(...slice.map((c) => c.low));
    const denom = Math.max(highest - lowest, 1e-9);
    return ((highest - candles[endIdx].close) / denom) * -100;
  };
  return {
    prev: computeAt(candles.length - 2),
    curr: computeAt(candles.length - 1),
  };
}

function calcSuperTrendBias(
  candles: Candle[],
  atrPeriod = 10,
  mult = 2.5
): 'UP' | 'DOWN' | 'NEUTRAL' {
  if (candles.length < atrPeriod + 4) return 'NEUTRAL';
  const trs: number[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (i === 0) {
      trs.push(candles[i].high - candles[i].low);
    } else {
      const prevClose = candles[i - 1].close;
      trs.push(
        Math.max(
          candles[i].high - candles[i].low,
          Math.abs(candles[i].high - prevClose),
          Math.abs(candles[i].low - prevClose)
        )
      );
    }
  }
  const atr = calcSma(trs.slice(-atrPeriod * 2), atrPeriod);
  const tail = candles.slice(-14);
  const last = tail[tail.length - 1];
  const prev = tail[tail.length - 2];
  const mid = (last.high + last.low) / 2;
  const upper = mid + mult * atr;
  const lower = mid - mult * atr;
  const prevMid = (prev.high + prev.low) / 2;
  if (last.close > prevMid && last.close >= lower && last.close > prev.close) {
    return last.close > prevMid + atr * 0.15 ? 'UP' : 'NEUTRAL';
  }
  if (last.close < prevMid && last.close <= upper && last.close < prev.close) {
    return last.close < prevMid - atr * 0.15 ? 'DOWN' : 'NEUTRAL';
  }
  return 'NEUTRAL';
}

function calcSimplePsarBias(candles: Candle[]): 'UP' | 'DOWN' | 'NEUTRAL' {
  if (candles.length < 10) return 'NEUTRAL';
  let isUp = candles[1].close >= candles[0].close;
  let sar = isUp ? candles[0].low : candles[0].high;
  let ep = isUp ? candles[0].high : candles[0].low;
  let af = 0.02;
  const maxAf = 0.2;

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    sar = sar + af * (ep - sar);
    if (isUp) {
      if (c.low < sar) {
        isUp = false;
        sar = ep;
        ep = c.low;
        af = 0.02;
      } else if (c.high > ep) {
        ep = c.high;
        af = Math.min(maxAf, af + 0.02);
      }
    } else {
      if (c.high > sar) {
        isUp = true;
        sar = ep;
        ep = c.high;
        af = 0.02;
      } else if (c.low < ep) {
        ep = c.low;
        af = Math.min(maxAf, af + 0.02);
      }
    }
  }
  const last = candles[candles.length - 1];
  if (isUp && last.close > sar) return 'UP';
  if (!isUp && last.close < sar) return 'DOWN';
  return 'NEUTRAL';
}

function getNearestRoundNumber(price: number): { level: number; step: number } {
  let step = 0.0005;
  if (price >= 10000) step = 100;
  else if (price >= 1000) step = 5;
  else if (price >= 50) step = 0.5;
  else if (price >= 5) step = 0.05;
  else step = 0.001;
  const level = Math.round(price / step) * step;
  return { level, step };
}

/**
 * Evaluates 12 World-Class Quotex / Binary Options & Top YouTube OTC Strategies:
 * Uses strictly closed candle structure & broker-chart price action (zero external news/OB bleed).
 */
export function evaluateQuotexOtcStrategies(params: {
  candles: Candle[];
  technical: TechnicalSummary;
  timeframe: Timeframe;
}): QuotexStrategySummary {
  const { candles, technical, timeframe } = params;
  const closed = candles.length >= 6 ? candles.slice(0, -1) : candles;
  const c1 = closed[closed.length - 1];
  const c2 = closed[closed.length - 2];
  const medians = closed.map((c) => (c.high + c.low) / 2);
  const closes = closed.map((c) => c.close);

  const items: QuotexStrategyItem[] = [];

  // 1. Bill Williams Alligator Awakening (SMMA 13 / 8 / 5)
  const jawSeries = calcSmma(medians, 13);
  const teethSeries = calcSmma(medians, 8);
  const lipsSeries = calcSmma(medians, 5);
  const jaw = jawSeries[jawSeries.length - 1] ?? c1?.close ?? 0;
  const teeth = teethSeries[teethSeries.length - 1] ?? c1?.close ?? 0;
  const lips = lipsSeries[lipsSeries.length - 1] ?? c1?.close ?? 0;
  const spreadAbs = Math.abs(lips - jaw);
  const atrEst =
    technical.atr14 && technical.atr14 > 0
      ? technical.atr14
      : Math.max((c1?.high ?? 0) - (c1?.low ?? 0), technical.currentPrice * 0.00025);

  let alligatorState: QuotexStrategySummary['alligatorState'] = 'SLEEPING';
  let alligatorBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  if (c1 && lips > teeth && teeth > jaw && spreadAbs >= atrEst * 0.2 && c1.close > lips) {
    alligatorState = 'BULL_AWAKE';
    alligatorBias = 'UP';
  } else if (c1 && lips < teeth && teeth < jaw && spreadAbs >= atrEst * 0.2 && c1.close < lips) {
    alligatorState = 'BEAR_AWAKE';
    alligatorBias = 'DOWN';
  }
  items.push({
    id: 'qx_alligator',
    name: 'Alligator Awakening',
    nameUr: 'ایلیگیٹر بریک آؤٹ',
    family: 'Momentum',
    bias: alligatorBias,
    strength: alligatorBias !== 'NEUTRAL' ? 86 : 42,
    reasonEn:
      alligatorBias === 'UP'
        ? 'Lips > Teeth > Jaw fanning open upward — strong OTC trend impulse.'
        : alligatorBias === 'DOWN'
          ? 'Lips < Teeth < Jaw fanning open downward — strong OTC sell impulse.'
          : 'Alligator lines tangled (sleeping range) — waiting for mouth to open.',
    reasonUr:
      alligatorBias === 'UP'
        ? 'ایلیگیٹر لائنز اوپر کی طرف کھل گئیں — مضبوط UP ٹرینڈ۔'
        : alligatorBias === 'DOWN'
          ? 'ایلیگیٹر لائنز نیچے کی طرف کھل گئیں — مضبوط DOWN ٹرینڈ۔'
          : 'ایلیگیٹر سو رہا ہے (سائیڈ ویز) — بریک آؤٹ کا انتظار۔',
  });

  // 2. CCI-14 + EMA Snipe Reversal (Top YouTube Quotex Strategy)
  const cci = calcCci(closed, 14);
  const priceNearSupport =
    technical.resistanceLevel > technical.supportLevel &&
    (technical.currentPrice - technical.supportLevel) /
      Math.max(technical.resistanceLevel - technical.supportLevel, 1e-9) <=
      0.35;
  const priceNearResist =
    technical.resistanceLevel > technical.supportLevel &&
    (technical.currentPrice - technical.supportLevel) /
      Math.max(technical.resistanceLevel - technical.supportLevel, 1e-9) >=
      0.65;

  let cciBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  if (cci.prev <= -100 && cci.curr > -100 && (priceNearSupport || (c1 && c1.close > c1.open))) {
    cciBias = 'UP';
  } else if (cci.prev >= 100 && cci.curr < 100 && (priceNearResist || (c1 && c1.close < c1.open))) {
    cciBias = 'DOWN';
  } else if (cci.curr > 110 && c1 && c1.close > c1.open && technical.trend === 'UPTREND') {
    cciBias = 'UP';
  } else if (cci.curr < -110 && c1 && c1.close < c1.open && technical.trend === 'DOWNTREND') {
    cciBias = 'DOWN';
  }
  items.push({
    id: 'qx_cci_reversal',
    name: 'CCI-14 Snipe Combo',
    nameUr: 'CCI-14 سنائپ کومبو',
    family: 'Momentum',
    bias: cciBias,
    strength: cciBias !== 'NEUTRAL' ? 84 : 43,
    reasonEn:
      cciBias === 'UP'
        ? `CCI (${Math.round(cci.curr)}) crossed UP with buyer pressure.`
        : cciBias === 'DOWN'
          ? `CCI (${Math.round(cci.curr)}) crossed DOWN with seller pressure.`
          : `CCI (${Math.round(cci.curr)}) neutral between -100/+100.`,
    reasonUr:
      cciBias === 'UP'
        ? `CCI (${Math.round(cci.curr)}) نے اوپر کی طرف کراس دیا — UP کنفرمیشن۔`
        : cciBias === 'DOWN'
          ? `CCI (${Math.round(cci.curr)}) نے نیچے کی طرف کراس دیا — DOWN کنفرمیشن۔`
          : `CCI (${Math.round(cci.curr)}) ابھی درمیانی زون میں ہے۔`,
  });

  // 3. 3-Indicator Confluence (EMA 50 + Bollinger Bands + RSI 14 + Candle Anatomy)
  const c1Range = c1 ? Math.max(c1.high - c1.low, 1e-9) : 1e-9;
  const c1BodyRatio = c1 ? Math.abs(c1.close - c1.open) / c1Range : 0;
  const c1BullClose = Boolean(c1 && c1.close > c1.open && c1BodyRatio >= 0.28);
  const c1BearClose = Boolean(c1 && c1.close < c1.open && c1BodyRatio >= 0.28);
  let threeIndBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  if (
    c1 &&
    technical.ema50 > 0 &&
    c1.low <= technical.bollingerLower * 1.0008 &&
    technical.rsi14 <= 38 &&
    c1BullClose &&
    c1.close >= technical.ema9 * 0.9992
  ) {
    threeIndBias = 'UP';
  } else if (
    c1 &&
    technical.ema50 > 0 &&
    c1.high >= technical.bollingerUpper * 0.9992 &&
    technical.rsi14 >= 62 &&
    c1BearClose &&
    c1.close <= technical.ema9 * 1.0008
  ) {
    threeIndBias = 'DOWN';
  } else if (
    c1 &&
    technical.ema50 > 0 &&
    c1.close > technical.ema50 &&
    c1BullClose &&
    technical.rsi14 > 52 &&
    technical.rsi14 < 68 &&
    technical.macdHistogram > 0
  ) {
    threeIndBias = 'UP';
  } else if (
    c1 &&
    technical.ema50 > 0 &&
    c1.close < technical.ema50 &&
    c1BearClose &&
    technical.rsi14 < 48 &&
    technical.rsi14 > 32 &&
    technical.macdHistogram < 0
  ) {
    threeIndBias = 'DOWN';
  }
  items.push({
    id: 'qx_3_indicator',
    name: '3-Indicator Confluence',
    nameUr: 'تھری انڈیکیٹر کنفرم',
    family: 'Volatility',
    bias: threeIndBias,
    strength: threeIndBias !== 'NEUTRAL' ? 88 : 44,
    reasonEn:
      threeIndBias === 'UP'
        ? 'EMA50 + Bollinger + RSI aligned UP for Quotex entry.'
        : threeIndBias === 'DOWN'
          ? 'EMA50 + Bollinger + RSI aligned DOWN for Quotex entry.'
          : 'Waiting for EMA50, Bollinger & RSI triple align.',
    reasonUr:
      threeIndBias === 'UP'
        ? 'EMA50، بولنجر اور RSI تینوں UP کی تصدیق کر رہے ہیں۔'
        : threeIndBias === 'DOWN'
          ? 'EMA50، بولنجر اور RSI تینوں DOWN کی تصدیق کر رہے ہیں۔'
          : 'تینوں انڈیکیٹرز کے ایک ساتھ ملنے کا انتظار۔',
  });

  // 4. OTC Fakeout Trap Reversal (False Breakout Back Inside Range)
  let fakeoutBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  if (closed.length >= 14 && c1) {
    const prior12 = closed.slice(-14, -2);
    const boxHigh = Math.max(...prior12.map((c) => c.high));
    const boxLow = Math.min(...prior12.map((c) => c.low));
    if (c1.low < boxLow && c1.close > boxLow && c1.close >= c1.open) {
      fakeoutBias = 'UP';
    } else if (c1.high > boxHigh && c1.close < boxHigh && c1.close <= c1.open) {
      fakeoutBias = 'DOWN';
    } else if (c2 && c2.low < boxLow && c1.close > boxLow && c1.close > c1.open) {
      fakeoutBias = 'UP';
    } else if (c2 && c2.high > boxHigh && c1.close < boxHigh && c1.close < c1.open) {
      fakeoutBias = 'DOWN';
    }
  }
  items.push({
    id: 'qx_otc_fakeout',
    name: 'OTC Fakeout Reversal',
    nameUr: 'OTC فیک آؤٹ ریورسل',
    family: 'Price Action',
    bias: fakeoutBias,
    strength: fakeoutBias !== 'NEUTRAL' ? 89 : 40,
    reasonEn:
      fakeoutBias === 'UP'
        ? 'OTC algorithm faked below range low & snapped UP.'
        : fakeoutBias === 'DOWN'
          ? 'OTC algorithm faked above range high & snapped DOWN.'
          : 'No false breakout trap on recent 12 bars.',
    reasonUr:
      fakeoutBias === 'UP'
        ? 'کوٹیکس OTC فیک بریک ڈاؤن کے بعد فوری UP ریورسل۔'
        : fakeoutBias === 'DOWN'
          ? 'کوٹیکس OTC فیک بریک آؤٹ کے بعد فوری DOWN ریورسل۔'
          : 'کوئی فیک آؤٹ ٹریپ ابھی نہیں ملا۔',
  });

  // 5. SNR Pinbar Wick Rejection (ignores tiny dead-chop bars)
  let pinBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  if (c1) {
    const r = Math.max(c1.high - c1.low, 1e-9);
    const upperW = (c1.high - Math.max(c1.open, c1.close)) / r;
    const lowerW = (Math.min(c1.open, c1.close) - c1.low) / r;
    const closeLoc = (c1.close - c1.low) / r;
    const meaningfulRange = r >= atrEst * 0.45;
    if (meaningfulRange && lowerW >= 0.5 && closeLoc >= 0.6 && c1.close >= c1.open - r * 0.1) pinBias = 'UP';
    else if (meaningfulRange && upperW >= 0.5 && closeLoc <= 0.4 && c1.close <= c1.open + r * 0.1) pinBias = 'DOWN';
  }
  items.push({
    id: 'qx_pinbar_snr',
    name: 'SNR Pinbar Rejection',
    nameUr: 'SNR پن بار ریجیکشن',
    family: 'Price Action',
    bias: pinBias,
    strength: pinBias !== 'NEUTRAL' ? 83 : 42,
    reasonEn:
      pinBias === 'UP'
        ? 'Long lower wick rejected support — buyers taking next candle.'
        : pinBias === 'DOWN'
          ? 'Long upper wick rejected resistance — sellers taking next candle.'
          : 'No dominant rejection wick on last closed candle.',
    reasonUr:
      pinBias === 'UP'
        ? 'لمبی نچلی وک نے سپورٹ ریجیکٹ کی — اگلی کینڈل UP۔'
        : pinBias === 'DOWN'
          ? 'لمبی اوپری وک نے ریزسٹنس ریجیکٹ کی — اگلی کینڈل DOWN۔'
          : 'پچھلی کینڈل پر واضح ریجیکشن وک نہیں۔',
  });

  // 6. SuperTrend Momentum Flip
  const superTrendBias = calcSuperTrendBias(closed, 10, 2.2);
  items.push({
    id: 'qx_supertrend',
    name: 'SuperTrend Impulse',
    nameUr: 'سپر ٹرینڈ مومینٹم',
    family: 'Volatility',
    bias: superTrendBias,
    strength: superTrendBias !== 'NEUTRAL' ? 82 : 44,
    reasonEn:
      superTrendBias === 'UP'
        ? 'Price driving cleanly above dynamic ATR SuperTrend floor.'
        : superTrendBias === 'DOWN'
          ? 'Price driving cleanly below dynamic ATR SuperTrend ceiling.'
          : 'SuperTrend neutral / choppy.',
    reasonUr:
      superTrendBias === 'UP'
        ? 'قیمت ATR سپر ٹرینڈ کے اوپر مضبوط UP میں ہے۔'
        : superTrendBias === 'DOWN'
          ? 'قیمت ATR سپر ٹرینڈ کے نیچے مضبوط DOWN میں ہے۔'
          : 'سپر ٹرینڈ غیر واضح ہے۔',
  });

  // 7. Parabolic SAR Reversal Dot
  const psarBias = calcSimplePsarBias(closed);
  items.push({
    id: 'qx_psar',
    name: 'Parabolic SAR Dots',
    nameUr: 'پیرابولک SAR ڈاٹس',
    family: 'Momentum',
    bias: psarBias,
    strength: psarBias !== 'NEUTRAL' ? 78 : 42,
    reasonEn:
      psarBias === 'UP'
        ? 'PSAR dots printed beneath candles — bullish momentum active.'
        : psarBias === 'DOWN'
          ? 'PSAR dots printed above candles — bearish momentum active.'
          : 'PSAR transitioning.',
    reasonUr:
      psarBias === 'UP'
        ? 'SAR ڈاٹس کینڈل کے نیچے ہیں — بلش موو جاری ہے۔'
        : psarBias === 'DOWN'
          ? 'SAR ڈاٹس کینڈل کے اوپر ہیں — بیئرش موو جاری ہے۔'
          : 'SAR ڈاٹس سمت بدل رہے ہیں۔',
  });

  // 8. Dual-EMA 5/13 Sniper Crossover (Classic Quotex 1m/2m)
  const ema5 = calcEmaSeries(closes, 5);
  const ema13 = calcEmaSeries(closes, 13);
  const e5Curr = ema5[ema5.length - 1] ?? 0;
  const e13Curr = ema13[ema13.length - 1] ?? 0;
  const e5Prev = ema5[Math.max(0, ema5.length - 2)] ?? e5Curr;
  const e13Prev = ema13[Math.max(0, ema13.length - 2)] ?? e13Curr;
  let emaCrossBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  const bodyRatioForCross = c1 ? Math.abs(c1.close - c1.open) / Math.max(c1.high - c1.low, 1e-9) : 0;
  const freshCrossUp = e5Prev <= e13Prev && e5Curr > e13Curr;
  const freshCrossDn = e5Prev >= e13Prev && e5Curr < e13Curr;
  if (
    c1 &&
    e5Curr > e13Curr &&
    c1.close > c1.open &&
    bodyRatioForCross >= 0.32 &&
    (freshCrossUp || (c1.close > e5Curr && e5Curr > e5Prev))
  ) {
    emaCrossBias = 'UP';
  } else if (
    c1 &&
    e5Curr < e13Curr &&
    c1.close < c1.open &&
    bodyRatioForCross >= 0.32 &&
    (freshCrossDn || (c1.close < e5Curr && e5Curr < e5Prev))
  ) {
    emaCrossBias = 'DOWN';
  }
  items.push({
    id: 'qx_ema5_13',
    name: 'EMA 5/13 Sniper Cross',
    nameUr: 'EMA 5/13 سنائپر کراس',
    family: 'Momentum',
    bias: emaCrossBias,
    strength: emaCrossBias !== 'NEUTRAL' ? 81 : 43,
    reasonEn:
      emaCrossBias === 'UP'
        ? `Fast EMA5 above EMA13 on ${timeframe} — bullish sniper entry.`
        : emaCrossBias === 'DOWN'
          ? `Fast EMA5 below EMA13 on ${timeframe} — bearish sniper entry.`
          : 'EMA5 and EMA13 flat/crossing.',
    reasonUr:
      emaCrossBias === 'UP'
        ? `${timeframe} پر EMA5 لائن EMA13 سے اوپر ہے — UP انٹری۔`
        : emaCrossBias === 'DOWN'
          ? `${timeframe} پر EMA5 لائن EMA13 سے نیچے ہے — DOWN انٹری۔`
          : 'EMA5 اور EMA13 سائیڈ ویز ہیں۔',
  });

  // 9. Stochastic 5/3/3 Fast Hook (requires closed-candle confirmation to avoid catching falling knives)
  let stochBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  if (
    c1 &&
    c1.close > c1.open &&
    technical.stochasticK <= 32 &&
    technical.stochasticK > technical.stochasticD
  ) {
    stochBias = 'UP';
  } else if (
    c1 &&
    c1.close < c1.open &&
    technical.stochasticK >= 68 &&
    technical.stochasticK < technical.stochasticD
  ) {
    stochBias = 'DOWN';
  }
  items.push({
    id: 'qx_stoch_hook',
    name: 'Stochastic 5/3/3 Hook',
    nameUr: 'اسٹوکاسٹک فاسٹ کراس',
    family: 'Momentum',
    bias: stochBias,
    strength: stochBias !== 'NEUTRAL' ? 79 : 40,
    reasonEn:
      stochBias === 'UP'
        ? `Stochastic %K (${Math.round(technical.stochasticK)}) hooking UP from oversold.`
        : stochBias === 'DOWN'
          ? `Stochastic %K (${Math.round(technical.stochasticK)}) hooking DOWN from overbought.`
          : 'Stochastic mid-range.',
    reasonUr:
      stochBias === 'UP'
        ? `اسٹوکاسٹک (%K ${Math.round(technical.stochasticK)}) اوور سولڈ سے اوپر مڑ رہا ہے۔`
        : stochBias === 'DOWN'
          ? `اسٹوکاسٹک (%K ${Math.round(technical.stochasticK)}) اوور باٹ سے نیچے مڑ رہا ہے۔`
          : 'اسٹوکاسٹک درمیانے زون میں ہے۔',
  });

  // 10. Williams %R (14) Exhaustion Snapback (requires matching closed candle)
  const willR = calcWilliamsR(closed, 14);
  let willBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  if (willR.prev <= -80 && willR.curr > -80 && c1 && c1.close > c1.open) willBias = 'UP';
  else if (willR.prev >= -20 && willR.curr < -20 && c1 && c1.close < c1.open) willBias = 'DOWN';
  items.push({
    id: 'qx_williams_r',
    name: 'Williams %R Snapback',
    nameUr: 'ولیمز %R ریورسل',
    family: 'Momentum',
    bias: willBias,
    strength: willBias !== 'NEUTRAL' ? 80 : 39,
    reasonEn:
      willBias === 'UP'
        ? `Williams %R (${Math.round(willR.curr)}) exiting -80 oversold zone UP.`
        : willBias === 'DOWN'
          ? `Williams %R (${Math.round(willR.curr)}) exiting -20 overbought zone DOWN.`
          : `Williams %R (${Math.round(willR.curr)}) inside range.`,
    reasonUr:
      willBias === 'UP'
        ? `ولیمز %R (${Math.round(willR.curr)}) اوور سولڈ سے اوپر نکل رہا ہے۔`
        : willBias === 'DOWN'
          ? `ولیمز %R (${Math.round(willR.curr)}) اوور باٹ سے نیچے نکل رہا ہے۔`
          : `ولیمز %R (${Math.round(willR.curr)}) عام رینج میں ہے۔`,
  });

  // 11. Donchian 10-Bar Breakout
  let donchianBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  if (closed.length >= 12 && c1) {
    const prev10 = closed.slice(-11, -1);
    const dHigh = Math.max(...prev10.map((c) => c.high));
    const dLow = Math.min(...prev10.map((c) => c.low));
    const body = Math.abs(c1.close - c1.open);
    const full = Math.max(c1.high - c1.low, 1e-9);
    if (c1.close > dHigh && c1.close > c1.open && body / full >= 0.45) donchianBias = 'UP';
    else if (c1.close < dLow && c1.close < c1.open && body / full >= 0.45) donchianBias = 'DOWN';
  }
  items.push({
    id: 'qx_donchian_break',
    name: 'Donchian 10-Bar Break',
    nameUr: 'ڈونچین 10-بار بریک آؤٹ',
    family: 'Volatility',
    bias: donchianBias,
    strength: donchianBias !== 'NEUTRAL' ? 83 : 40,
    reasonEn:
      donchianBias === 'UP'
        ? 'Solid green candle closed above 10-bar Donchian high.'
        : donchianBias === 'DOWN'
          ? 'Solid red candle closed below 10-bar Donchian low.'
          : 'Inside 10-bar Donchian channel.',
    reasonUr:
      donchianBias === 'UP'
        ? 'مضبوط سبز کینڈل 10-بار ہائی کے اوپر بند ہوئی۔'
        : donchianBias === 'DOWN'
          ? 'مضبوط سرخ کینڈل 10-بار لو کے نیچے بند ہوئی۔'
          : 'قیمت 10-بار چینل کے اندر ہے۔',
  });

  // 12. Psychological Round-Number Magnet Bounce
  let roundBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  let roundNumberMagnet: number | null = null;
  if (c1) {
    const { level, step } = getNearestRoundNumber(c1.close);
    roundNumberMagnet = level;
    const dist = Math.abs(c1.close - level);
    if (dist <= step * 0.25) {
      if (c1.low <= level && c1.close > level && c1.close > c1.open) roundBias = 'UP';
      else if (c1.high >= level && c1.close < level && c1.close < c1.open) roundBias = 'DOWN';
    }
  }
  items.push({
    id: 'qx_round_number',
    name: 'Round-Number Bounce',
    nameUr: 'راؤنڈ نمبر سپورٹ/ریزسٹنس',
    family: 'Price Action',
    bias: roundBias,
    strength: roundBias !== 'NEUTRAL' ? 81 : 38,
    reasonEn:
      roundBias === 'UP'
        ? `Clean bounce off psychological level ${roundNumberMagnet ?? ''}.`
        : roundBias === 'DOWN'
          ? `Clean rejection off psychological level ${roundNumberMagnet ?? ''}.`
          : `Watching psychological level ${roundNumberMagnet ?? ''}.`,
    reasonUr:
      roundBias === 'UP'
        ? `اہم راؤنڈ لیول ${roundNumberMagnet ?? ''} سے UP باؤنس۔`
        : roundBias === 'DOWN'
          ? `اہم راؤنڈ لیول ${roundNumberMagnet ?? ''} سے DOWN ریجیکشن۔`
          : `راؤنڈ لیول ${roundNumberMagnet ?? ''} پر نظر ہے۔`,
  });

  // Extra 3-Gate OTC Anti-Trap Confirmation Layer:
  // (A) EMA 9/21 Slope + RSI Sweet-Spot (trend-aligned continuation)
  const ema9Series = calcEmaSeries(closes, 9);
  const ema21Series = calcEmaSeries(closes, 21);
  const e9Now = ema9Series[ema9Series.length - 1] ?? 0;
  const e9Prev = ema9Series[Math.max(0, ema9Series.length - 3)] ?? e9Now;
  const e21Now = ema21Series[ema21Series.length - 1] ?? 0;
  const emaSlopeBias: 'UP' | 'DOWN' | 'NEUTRAL' =
    e9Now > e21Now && e9Now > e9Prev && technical.rsi14 >= 46 && technical.rsi14 <= 69 && c1 && c1.close > c1.open
      ? 'UP'
      : e9Now < e21Now && e9Now < e9Prev && technical.rsi14 >= 31 && technical.rsi14 <= 54 && c1 && c1.close < c1.open
        ? 'DOWN'
        : 'NEUTRAL';

  // (B) Body Dominance / No-Doji & Whipsaw Chop Trap (filters spinning-top & alternating coin-flip bars)
  const isAlternatingSmallChop = (() => {
    if (closed.length < 3 || !c1 || !c2) return false;
    const c3 = closed[closed.length - 3];
    const d1 = c1.close >= c1.open ? 1 : -1;
    const d2 = c2.close >= c2.open ? 1 : -1;
    const d3 = c3.close >= c3.open ? 1 : -1;
    const isAlt = d1 !== d2 && d2 !== d3;
    const r1 = Math.abs(c1.close - c1.open) / Math.max(c1.high - c1.low, 1e-9);
    const r2 = Math.abs(c2.close - c2.open) / Math.max(c2.high - c2.low, 1e-9);
    const r3 = Math.abs(c3.close - c3.open) / Math.max(c3.high - c3.low, 1e-9);
    const avgRatio = (r1 + r2 + r3) / 3;
    return isAlt && avgRatio < 0.45;
  })();
  const bodyDominanceOk = Boolean(
    c1 && c1BodyRatio >= 0.35 && c1Range >= atrEst * 0.42 && !isAlternatingSmallChop
  );

  // (C) 3-Bar Momentum Exhaustion Guard (avoids chasing 3 stretched candles into snapback)
  let exhaustionTrap: 'BULL_EXHAUSTION' | 'BEAR_EXHAUSTION' | 'NONE' = 'NONE';
  if (closed.length >= 4 && c1 && c2) {
    const c3 = closed[closed.length - 3];
    const b1 = c1.close - c1.open;
    const b2 = c2.close - c2.open;
    const b3 = c3.close - c3.open;
    if (b1 > 0 && b2 > 0 && b3 > 0 && b1 >= atrEst * 1.05 && technical.rsi14 >= 66) {
      exhaustionTrap = 'BULL_EXHAUSTION';
    } else if (b1 < 0 && b2 < 0 && b3 < 0 && Math.abs(b1) >= atrEst * 1.05 && technical.rsi14 <= 34) {
      exhaustionTrap = 'BEAR_EXHAUSTION';
    }
  }

  const active = items.filter((i) => i.bias !== 'NEUTRAL');
  const bullCount = active.filter((i) => i.bias === 'UP').length;
  const bearCount = active.filter((i) => i.bias === 'DOWN').length;
  const bestItem = active.sort((a, b) => b.strength - a.strength)[0] ?? null;

  // Strict multi-strategy consensus: 1 solitary strategy NEVER triggers dominant bias.
  const dominantBias: QuotexStrategySummary['dominantBias'] =
    (bullCount >= 3 && bullCount >= bearCount + 2) ||
    (bullCount >= 2 && bearCount === 0 && emaSlopeBias === 'UP')
      ? 'UP'
      : (bearCount >= 3 && bearCount >= bullCount + 2) ||
          (bearCount >= 2 && bullCount === 0 && emaSlopeBias === 'DOWN')
        ? 'DOWN'
        : 'NEUTRAL';

  const antiTrapPassedCount =
    (emaSlopeBias !== 'NEUTRAL' && emaSlopeBias === dominantBias ? 1 : 0) +
    (bodyDominanceOk ? 1 : 0) +
    (exhaustionTrap === 'NONE' ||
    (dominantBias === 'UP' && exhaustionTrap !== 'BULL_EXHAUSTION') ||
    (dominantBias === 'DOWN' && exhaustionTrap !== 'BEAR_EXHAUSTION')
      ? 1
      : 0);

  const antiTrapNoteEn =
    exhaustionTrap === 'BULL_EXHAUSTION'
      ? '3-bar bullish stretch exhaustion — avoid chasing UP'
      : exhaustionTrap === 'BEAR_EXHAUSTION'
        ? '3-bar bearish stretch exhaustion — avoid chasing DOWN'
        : !bodyDominanceOk
          ? 'Weak Doji / tiny OTC candle body — wait for clean bar'
          : emaSlopeBias !== 'NEUTRAL'
            ? `EMA9/21 slope + RSI confirm ${emaSlopeBias}`
            : 'OTC anti-trap filter neutral — waiting for clean slope';
  const antiTrapNoteUr =
    exhaustionTrap === 'BULL_EXHAUSTION'
      ? '3 مسلسل سبز کینڈلز کا کھچاؤ — اوپر کی ٹریڈ کا پیچھا نہ کریں'
      : exhaustionTrap === 'BEAR_EXHAUSTION'
        ? '3 مسلسل سرخ کینڈلز کا کھچاؤ — نیچے کی ٹریڈ کا پیچھا نہ کریں'
        : !bodyDominanceOk
          ? 'کمزور ڈوجی / چھوٹی کینڈل باڈی — صاف کینڈل کا انتظار کریں'
          : emaSlopeBias !== 'NEUTRAL'
            ? `EMA9/21 ڈھلان اور RSI ${emaSlopeBias === 'UP' ? 'UP' : 'DOWN'} کی تصدیق`
            : 'OTC اینٹی ٹریپ فلٹر صاف ڈھلان کے انتظار میں';

  return {
    items,
    alligatorState,
    cci14: Math.round(cci.curr),
    williamsR14: Math.round(willR.curr),
    superTrendBias,
    psarBias,
    threeIndConfluence: threeIndBias === 'NEUTRAL' ? 'NONE' : threeIndBias,
    roundNumberMagnet,
    bullCount,
    bearCount,
    dominantBias,
    bestItem,
    emaSlopeBias,
    bodyDominanceOk,
    exhaustionTrap,
    antiTrapPassedCount,
    antiTrapNoteEn,
    antiTrapNoteUr,
    headlineEn:
      dominantBias === 'UP'
        ? `Quotex Pro Pack: ${bullCount} UP vs ${bearCount} DN (${bestItem?.name ?? 'Aligned'})`
        : dominantBias === 'DOWN'
          ? `Quotex Pro Pack: ${bearCount} DN vs ${bullCount} UP (${bestItem?.name ?? 'Aligned'})`
          : `Quotex Pro Pack: ${bullCount} UP / ${bearCount} DN — scanning OTC setup`,
    headlineUr:
      dominantBias === 'UP'
        ? `کوٹیکس پرو پیک: ${bullCount} اپ بمقابلہ ${bearCount} ڈاؤن (${bestItem?.nameUr ?? 'کنفرم'})`
        : dominantBias === 'DOWN'
          ? `کوٹیکس پرو پیک: ${bearCount} ڈاؤن بمقابلہ ${bullCount} اپ (${bestItem?.nameUr ?? 'کنفرم'})`
          : `کوٹیکس پرو پیک: ${bullCount} UP / ${bearCount} DN — OTC سیٹ اپ سکین ہو رہا ہے`,
  };
}
