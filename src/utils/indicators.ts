import type {
  Candle,
  DetectedPattern,
  JournalStats,
  TechnicalSummary,
  TradeDirection,
  TradeOutcome,
  TradeRecord,
} from '../types/trading.ts';

export function calculateEMA(values: number[], period: number): number[] {
  if (values.length === 0 || period <= 0) return [];
  const k = 2 / (period + 1);
  const result: number[] = [];
  let ema = values[0];
  result.push(ema);
  for (let i = 1; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    result.push(ema);
  }
  return result;
}

export function calculateRSI(closes: number[], period = 14): number {
  if (closes.length < 2) return 50;
  const lookback = Math.min(period, closes.length - 1);
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= lookback; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / lookback;
  let avgLoss = losses / lookback;

  for (let i = lookback + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  const rs = avgGain / avgLoss;
  return Number((100 - 100 / (1 + rs)).toFixed(2));
}

export function calculateMACD(closes: number[]): {
  macdLine: number;
  signalLine: number;
  histogram: number;
} {
  if (closes.length < 2) {
    return { macdLine: 0, signalLine: 0, histogram: 0 };
  }
  const ema12 = calculateEMA(closes, 12);
  const ema26 = calculateEMA(closes, 26);
  const macdSeries = ema12.map((v, i) => v - ema26[i]);
  const signalSeries = calculateEMA(macdSeries, 9);
  const last = macdSeries.length - 1;
  const macdLine = macdSeries[last];
  const signalLine = signalSeries[last];
  return {
    macdLine,
    signalLine,
    histogram: macdLine - signalLine,
  };
}

export function calculateBollingerBands(
  closes: number[],
  period = 20,
  multiplier = 2
): { upper: number; middle: number; lower: number } {
  if (closes.length === 0) return { upper: 0, middle: 0, lower: 0 };
  const slice = closes.slice(-period);
  const mean = slice.reduce((acc, v) => acc + v, 0) / slice.length;
  const variance = slice.reduce((acc, v) => acc + (v - mean) ** 2, 0) / slice.length;
  const stdDev = Math.sqrt(variance);
  return {
    upper: mean + multiplier * stdDev,
    middle: mean,
    lower: mean - multiplier * stdDev,
  };
}

export function calculateStochastic(
  candles: Candle[],
  period = 14
): { k: number; d: number } {
  if (candles.length === 0) return { k: 50, d: 50 };
  const kValues: number[] = [];
  for (let i = Math.max(0, candles.length - 3); i < candles.length; i++) {
    const start = Math.max(0, i - period + 1);
    const window = candles.slice(start, i + 1);
    const highest = Math.max(...window.map((c) => c.high));
    const lowest = Math.min(...window.map((c) => c.low));
    const range = highest - lowest;
    const k = range === 0 ? 50 : ((candles[i].close - lowest) / range) * 100;
    kValues.push(k);
  }
  const latestK = kValues[kValues.length - 1] ?? 50;
  const avgD = kValues.reduce((a, b) => a + b, 0) / kValues.length;
  return {
    k: Number(latestK.toFixed(1)),
    d: Number(avgD.toFixed(1)),
  };
}

export function detectCandlestickPatterns(candles: Candle[]): DetectedPattern[] {
  const patterns: DetectedPattern[] = [];
  if (candles.length < 3) return patterns;

  // On live chart streams (10+ bars), anchor candlestick patterns on the LAST CLOSED bar
  // so an unfinished mid-minute candle never triggers fake Engulfing / Pin Bar signals.
  const source = candles.length >= 10 ? candles.slice(0, -1) : candles;
  const c1 = source[source.length - 1];
  const c2 = source[source.length - 2];
  const c3 = source[source.length - 3];
  const c4 = source.length >= 4 ? source[source.length - 4] : null;

  const body1 = Math.abs(c1.close - c1.open);
  const range1 = Math.max(c1.high - c1.low, 1e-9);
  const upperWick1 = c1.high - Math.max(c1.open, c1.close);
  const lowerWick1 = Math.min(c1.open, c1.close) - c1.low;
  const isBull1 = c1.close > c1.open;
  const isBear1 = c1.close < c1.open;

  const body2 = Math.abs(c2.close - c2.open);
  const range2 = Math.max(c2.high - c2.low, 1e-9);
  const isBull2 = c2.close > c2.open;
  const isBear2 = c2.close < c2.open;

  const body3 = Math.abs(c3.close - c3.open);
  const range3 = Math.max(c3.high - c3.low, 1e-9);
  const isBull3 = c3.close > c3.open;
  const isBear3 = c3.close < c3.open;

  const isBull4 = Boolean(c4 && c4.close > c4.open);
  const isBear4 = Boolean(c4 && c4.close < c4.open);
  const avgRange = (range1 + range2 + range3) / 3;

  // 1. Bullish Three-Line Strike (Bulkowski #1 Ranked — ~84% accuracy)
  if (
    c4 &&
    isBear4 &&
    isBear3 &&
    isBear2 &&
    c3.close < c4.close &&
    c2.close < c3.close &&
    isBull1 &&
    c1.open <= c2.close &&
    c1.close >= c4.open
  ) {
    patterns.push({
      name: 'Bullish Three-Line Strike',
      nameUr: 'بلش تھری لائن اسٹرائیک (بلکوسکی #1 بائے ریورسل)',
      bias: 'BULLISH',
      bookReference: 'Encyclopedia of Candlestick Charts — Thomas Bulkowski (84% stat)',
      strength: 92,
      bookAccuracyPct: 84,
      nextCandleEn: 'Three down bars wiped out by 1 massive buyer candle → next candle strongly favors UP.',
      nextCandleUr: 'تین سرخ کینڈلز کو ایک بڑی سبز کینڈل نے نگل لیا — کتابی اصول کے مطابق اگلی کینڈل UP جانے کا مضبوط چانس ہے۔',
    });
  }

  // 2. Bearish Three-Line Strike (Bulkowski — ~65% accuracy)
  if (
    c4 &&
    isBull4 &&
    isBull3 &&
    isBull2 &&
    c3.close > c4.close &&
    c2.close > c3.close &&
    isBear1 &&
    c1.open >= c2.close &&
    c1.close <= c4.open
  ) {
    patterns.push({
      name: 'Bearish Three-Line Strike',
      nameUr: 'بیرش تھری لائن اسٹرائیک (مضبوط سیل ریورسل)',
      bias: 'BEARISH',
      bookReference: 'Encyclopedia of Candlestick Charts — Thomas Bulkowski (65% stat)',
      strength: 86,
      bookAccuracyPct: 65,
      nextCandleEn: 'Three green bars wiped out by 1 strong seller bar → next candle favors DOWN.',
      nextCandleUr: 'تین سبز کینڈلز کو ایک بڑی سرخ کینڈل نے توڑ دیا — اگلی کینڈل DOWN جانے کے مضبوط آثار ہیں۔',
    });
  }

  // 3. Bullish Engulfing (Steve Nison)
  if (isBear2 && isBull1 && c1.open <= c2.close && c1.close >= c2.open && body1 > body2 * 1.05) {
    patterns.push({
      name: 'Bullish Engulfing',
      nameUr: 'بلش اینگلفنگ (مضبوط بائے ریورسل)',
      bias: 'BULLISH',
      bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison',
      strength: 86,
      bookAccuracyPct: 63,
      nextCandleEn: 'Buyers completely engulfed prior red bar → next candle expected UP when aligned with trend/support.',
      nextCandleUr: 'سبز کینڈل نے پچھلی سرخ کینڈل کو پورا ڈھانپ لیا — سپورٹ/ٹرینڈ کے ساتھ اگلی کینڈل UP جاتی ہے۔',
    });
  }

  // 4. Bearish Engulfing (Steve Nison)
  if (isBull2 && isBear1 && c1.open >= c2.close && c1.close <= c2.open && body1 > body2 * 1.05) {
    patterns.push({
      name: 'Bearish Engulfing',
      nameUr: 'بیرش اینگلفنگ (مضبوط سیل ریورسل)',
      bias: 'BEARISH',
      bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison',
      strength: 86,
      bookAccuracyPct: 63,
      nextCandleEn: 'Sellers completely engulfed prior green bar → next candle expected DOWN near resistance/downtrend.',
      nextCandleUr: 'سرخ کینڈل نے پچھلی سبز کینڈل کو پورا ڈھانپ لیا — ریزسٹنس/ڈاؤن ٹرینڈ پر اگلی کینڈل DOWN جاتی ہے۔',
    });
  }

  // 5. Morning Star (3-bar bullish reversal — Nison / Bulkowski ~70%)
  if (
    isBear3 &&
    body2 < body3 * 0.45 &&
    isBull1 &&
    c1.close > (c3.open + c3.close) / 2
  ) {
    patterns.push({
      name: 'Morning Star',
      nameUr: 'مارننگ سٹار (بائے ریورسل پیٹرن)',
      bias: 'BULLISH',
      bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison (70% stat)',
      strength: 88,
      bookAccuracyPct: 70,
      nextCandleEn: '3-candle bottom reversal completed → next candle favors UP continuation.',
      nextCandleUr: '3 کینڈلز کا مارننگ سٹار مکمل ہو گیا — کتابی اصول سے اگلی کینڈل UP جانے کا مضبوط امکان ہے۔',
    });
  }

  // 6. Evening Star (3-bar bearish reversal — Bulkowski ~72%)
  if (
    isBull3 &&
    body2 < body3 * 0.45 &&
    isBear1 &&
    c1.close < (c3.open + c3.close) / 2
  ) {
    patterns.push({
      name: 'Evening Star',
      nameUr: 'ایوننگ سٹار (سیل ریورسل پیٹرن)',
      bias: 'BEARISH',
      bookReference: 'Encyclopedia of Candlestick Charts — Thomas Bulkowski (72% stat)',
      strength: 89,
      bookAccuracyPct: 72,
      nextCandleEn: '3-candle top reversal completed (Bulkowski 72%) → next candle strongly favors DOWN.',
      nextCandleUr: '3 کینڈلز کا ایوننگ سٹار مکمل ہو گیا (72% کتابی ریکارڈ) — اگلی کینڈل DOWN جانے کا قوی امکان ہے۔',
    });
  }

  // 7. Three White Soldiers (Bulkowski ~78%)
  if (
    isBull3 &&
    isBull2 &&
    isBull1 &&
    c2.close > c3.close &&
    c1.close > c2.close &&
    body1 / range1 > 0.55
  ) {
    patterns.push({
      name: 'Three White Soldiers',
      nameUr: 'تھری وائٹ سولجرز (مسلسل بائے مومینٹم)',
      bias: 'BULLISH',
      bookReference: 'Encyclopedia of Candlestick Charts — Thomas Bulkowski (78% stat)',
      strength: 85,
      bookAccuracyPct: 78,
      nextCandleEn: '3 consecutive strong green climbs → bullish momentum favors UP unless overbought at resistance.',
      nextCandleUr: 'تین مضبوط سبز کینڈلز لگاتار بنیں — اگر اوور باٹ نہ ہو تو اگلی کینڈل UP جا سکتی ہے۔',
    });
  }

  // 8. Three Black Crows (Bulkowski ~78%)
  if (
    isBear3 &&
    isBear2 &&
    isBear1 &&
    c2.close < c3.close &&
    c1.close < c2.close &&
    body1 / range1 > 0.55
  ) {
    patterns.push({
      name: 'Three Black Crows',
      nameUr: 'تھری بلیک کروز (مسلسل سیل مومینٹم)',
      bias: 'BEARISH',
      bookReference: 'Encyclopedia of Candlestick Charts — Thomas Bulkowski (78% stat)',
      strength: 85,
      bookAccuracyPct: 78,
      nextCandleEn: '3 consecutive strong red drops (78% stat) → bearish momentum favors DOWN unless oversold at support.',
      nextCandleUr: 'تین مضبوط سرخ کینڈلز لگاتار بنیں (78% کتابی ریکارڈ) — سپورٹ سے پہلے اگلی کینڈل DOWN جا سکتی ہے۔',
    });
  }

  // 9. Three Inside Up (Confirmed Bullish Harami Breakout — Bulkowski ~65%)
  if (
    isBear3 &&
    isBull2 &&
    c2.open >= c3.close &&
    c2.close <= c3.open &&
    body2 < body3 * 0.7 &&
    isBull1 &&
    c1.close > c3.open
  ) {
    patterns.push({
      name: 'Three Inside Up',
      nameUr: 'تھری انسائیڈ اپ (کنفرم حرامی بریک آؤٹ)',
      bias: 'BULLISH',
      bookReference: 'Encyclopedia of Candlestick Charts — Thomas Bulkowski (65% stat)',
      strength: 84,
      bookAccuracyPct: 65,
      nextCandleEn: 'Bullish Harami confirmed by bar-3 breakout above bar-1 → next candle favors UP.',
      nextCandleUr: 'حرامی پیٹرن تیسری کینڈل سے اوپر بریک آؤٹ ہو گیا — اگلی کینڈل UP جانے کا مضبوط سگنل ہے۔',
    });
  }

  // 10. Three Inside Down (Confirmed Bearish Harami Breakdown — Bulkowski ~65%)
  if (
    isBull3 &&
    isBear2 &&
    c2.open <= c3.close &&
    c2.close >= c3.open &&
    body2 < body3 * 0.7 &&
    isBear1 &&
    c1.close < c3.open
  ) {
    patterns.push({
      name: 'Three Inside Down',
      nameUr: 'تھری انسائیڈ ڈاؤن (کنفرم سیل بریک ڈاؤن)',
      bias: 'BEARISH',
      bookReference: 'Encyclopedia of Candlestick Charts — Thomas Bulkowski (65% stat)',
      strength: 84,
      bookAccuracyPct: 65,
      nextCandleEn: 'Bearish Harami confirmed by bar-3 breakdown below bar-1 → next candle favors DOWN.',
      nextCandleUr: 'حرامی پیٹرن تیسری کینڈل سے نیچے بریک ہو گیا — اگلی کینڈل DOWN جانے کا مضبوط سگنل ہے۔',
    });
  }

  // 11. Piercing Line (Steve Nison — ~64% bullish reversal)
  const mid2 = (c2.open + c2.close) / 2;
  if (
    isBear2 &&
    body2 / range2 > 0.45 &&
    isBull1 &&
    c1.open <= c2.close * 1.0005 &&
    c1.close > mid2 &&
    c1.close < c2.open
  ) {
    patterns.push({
      name: 'Piercing Line',
      nameUr: 'پیئرسنگ لائن (50% سے اوپر بائے ریورسل)',
      bias: 'BULLISH',
      bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison (64% stat)',
      strength: 82,
      bookAccuracyPct: 64,
      nextCandleEn: 'Green bar closed >50% into prior red body → buyers reclaiming control for next UP bar.',
      nextCandleUr: 'سبز کینڈل پچھلی سرخ کینڈل کے 50% سے اوپر بند ہوئی — بائرز غالب آ رہے ہیں (اگلی کینڈل UP)۔',
    });
  }

  // 12. Dark Cloud Cover (Steve Nison — ~60% bearish reversal)
  if (
    isBull2 &&
    body2 / range2 > 0.45 &&
    isBear1 &&
    c1.open >= c2.close * 0.9995 &&
    c1.close < mid2 &&
    c1.close > c2.open
  ) {
    patterns.push({
      name: 'Dark Cloud Cover',
      nameUr: 'ڈارک کلاؤڈ کور (50% سے نیچے سیل ریورسل)',
      bias: 'BEARISH',
      bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison (60% stat)',
      strength: 81,
      bookAccuracyPct: 60,
      nextCandleEn: 'Red bar pierced >50% into prior green body → sellers taking over for next DOWN bar.',
      nextCandleUr: 'سرخ کینڈل پچھلی سبز کینڈل کے 50% سے نیچے بند ہوئی — سیلرز غالب آ رہے ہیں (اگلی کینڈل DOWN)۔',
    });
  }

  // 13. Bullish Hammer / Pin Bar (Steve Nison — ~60% reversal)
  if (lowerWick1 >= body1 * 2 && upperWick1 <= body1 * 0.6 && body1 / range1 >= 0.08) {
    patterns.push({
      name: 'Bullish Hammer / Pin Bar',
      nameUr: 'ہیمر / بلش پن بار (نیچے سے ریجیکشن)',
      bias: 'BULLISH',
      bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison (60% stat)',
      strength: 80,
      bookAccuracyPct: 60,
      nextCandleEn: 'Long lower rejection wick shows buyers defending lows → next candle favors UP at Support.',
      nextCandleUr: 'لمبی نچلی وک بتاتی ہے کہ نیچے سے مضبوط خریداری ہوئی — سپورٹ پر اگلی کینڈل UP جا سکتی ہے۔',
    });
  }

  // 14. Shooting Star / Bearish Pin Bar (Al Brooks / Nison — ~59% reversal)
  if (upperWick1 >= body1 * 2 && lowerWick1 <= body1 * 0.6 && body1 / range1 >= 0.08) {
    // Context check: after a bearish drop, upper-wick bar acts as Inverted Hammer (Bulkowski 65% bullish)
    if (isBear2 && isBear3 && c2.close < c3.close) {
      patterns.push({
        name: 'Inverted Hammer',
        nameUr: 'انورٹڈ ہیمر (ڈاؤن ٹرینڈ کے بعد بائے ریورسل)',
        bias: 'BULLISH',
        bookReference: 'Encyclopedia of Candlestick Charts — Thomas Bulkowski (65% stat)',
        strength: 81,
        bookAccuracyPct: 65,
        nextCandleEn: 'Inverted Hammer after downward drop (Bulkowski 65%) → watch for bullish snapback UP.',
        nextCandleUr: 'مسلسل گراوٹ کے بعد انورٹڈ ہیمر بنا (65% کتابی ریکارڈ) — اگلی کینڈل UP پلٹ سکتی ہے۔',
      });
    } else {
      patterns.push({
        name: 'Shooting Star / Bearish Pin Bar',
        nameUr: 'شوٹنگ سٹار / بیرش پن بار (اوپر سے ریجیکشن)',
        bias: 'BEARISH',
        bookReference: 'Reading Price Charts Bar by Bar — Al Brooks',
        strength: 80,
        bookAccuracyPct: 59,
        nextCandleEn: 'Long upper wick rejects higher prices → next candle favors DOWN near Resistance.',
        nextCandleUr: 'لمبی اوپری وک بتاتی ہے کہ اوپر سے سیلرز نے قیمت گرائی — ریزسٹنس پر اگلی کینڈل DOWN جاتی ہے۔',
      });
    }
  }

  // 15. Tweezer Bottom / Matching Low (Bulkowski ~61%) & Tweezer Top (~60%)
  const levelTol = Math.max(avgRange * 0.08, c1.close * 0.00008);
  if (isBear2 && isBull1 && Math.abs(c1.low - c2.low) <= levelTol) {
    patterns.push({
      name: 'Tweezer Bottom / Matching Low',
      nameUr: 'ٹویزر باٹم (ڈبل سپورٹ ریجیکشن)',
      bias: 'BULLISH',
      bookReference: 'Encyclopedia of Candlestick Charts — Thomas Bulkowski (61% stat)',
      strength: 80,
      bookAccuracyPct: 61,
      nextCandleEn: 'Two consecutive bars rejected the exact same floor → Support holding, next bar favors UP.',
      nextCandleUr: 'دو کینڈلز نے ایک ہی سپورٹ لیول سے ریجیکشن لی — اگلی کینڈل UP جانے کا مضبوط چانس ہے۔',
    });
  } else if (isBull2 && isBear1 && Math.abs(c1.high - c2.high) <= levelTol) {
    patterns.push({
      name: 'Tweezer Top / Matching High',
      nameUr: 'ٹویزر ٹاپ (ڈبل ریزسٹنس ریجیکشن)',
      bias: 'BEARISH',
      bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison (60% stat)',
      strength: 80,
      bookAccuracyPct: 60,
      nextCandleEn: 'Two consecutive bars rejected the exact same ceiling → Resistance holding, next bar favors DOWN.',
      nextCandleUr: 'دو کینڈلز نے ایک ہی ریزسٹنس لیول سے ریجیکشن لی — اگلی کینڈل DOWN جانے کا مضبوط چانس ہے۔',
    });
  }

  // 16. Dragonfly Doji & Gravestone Doji (Steve Nison)
  if (patterns.length === 0 && body1 / range1 <= 0.12) {
    if (lowerWick1 >= range1 * 0.62 && upperWick1 <= range1 * 0.18) {
      patterns.push({
        name: 'Dragonfly Doji',
        nameUr: 'ڈریگن فلائی ڈوجی (نیچے سے شدید ریجیکشن)',
        bias: 'BULLISH',
        bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison',
        strength: 79,
        bookAccuracyPct: 58,
        nextCandleEn: 'Price rejected lows and closed at the top → bullish reversal pressure for next candle.',
        nextCandleUr: 'قیمت نیچے جا کر دوبارہ اوپر بند ہوئی — سپورٹ پر اگلی کینڈل UP کا اشارہ ہے۔',
      });
    } else if (upperWick1 >= range1 * 0.62 && lowerWick1 <= range1 * 0.18) {
      patterns.push({
        name: 'Gravestone Doji',
        nameUr: 'گریو سٹون ڈوجی (اوپر سے شدید ریجیکشن)',
        bias: 'BEARISH',
        bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison',
        strength: 79,
        bookAccuracyPct: 58,
        nextCandleEn: 'Price rejected highs and closed at the bottom → bearish reversal pressure for next candle.',
        nextCandleUr: 'قیمت اوپر جا کر دوبارہ نیچے بند ہوئی — ریزسٹنس پر اگلی کینڈل DOWN کا اشارہ ہے۔',
      });
    }
  }

  // 17. ICT / Wyckoff Liquidity Sweep Reversal (Spring / Upthrust)
  if (patterns.length === 0 && source.length >= 6) {
    const recentLow = Math.min(...source.slice(-6, -1).map((c) => c.low));
    const recentHigh = Math.max(...source.slice(-6, -1).map((c) => c.high));
    if (c1.low < recentLow && c1.close > recentLow && lowerWick1 > body1 * 1.1) {
      patterns.push({
        name: 'Wyckoff Spring / Bullish Sweep',
        nameUr: 'وائیکوف سپرنگ / بلش لیکویڈیٹی سویپ',
        bias: 'BULLISH',
        bookReference: 'The Wyckoff Method / Smart Money Concepts',
        strength: 85,
        bookAccuracyPct: 68,
        nextCandleEn: 'Stop-hunt wick swept below support and snapped back inside → institutional UP reversal.',
        nextCandleUr: 'سپورٹ کے نیچے سٹاپ ہنٹ وک کے بعد فوری واپسی — ادارہ جاتی خریداری (اگلی کینڈل UP)۔',
      });
    } else if (c1.high > recentHigh && c1.close < recentHigh && upperWick1 > body1 * 1.1) {
      patterns.push({
        name: 'Wyckoff Upthrust / Bearish Sweep',
        nameUr: 'وائیکوف اپ تھرسٹ / بیرش لیکویڈیٹی سویپ',
        bias: 'BEARISH',
        bookReference: 'The Wyckoff Method / Smart Money Concepts',
        strength: 85,
        bookAccuracyPct: 68,
        nextCandleEn: 'Stop-hunt wick swept above resistance and snapped back below → institutional DOWN reversal.',
        nextCandleUr: 'ریزسٹنس کے اوپر جھوٹا بریک آؤٹ کر کے واپسی — ادارہ جاتی فروخت (اگلی کینڈل DOWN)۔',
      });
    }
  }

  // 18. Bullish / Bearish Marubozu (Full-body institutional conviction candle)
  if (patterns.length === 0 && body1 / range1 >= 0.82) {
    if (isBull1) {
      patterns.push({
        name: 'Bullish Marubozu',
        nameUr: 'بلش ماروبوزو (مکمل بائے طاقت کینڈل)',
        bias: 'BULLISH',
        bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison',
        strength: 81,
        bookAccuracyPct: 62,
        nextCandleEn: 'No-wick green power bar shows buyers dominated open-to-close → favors UP continuation.',
        nextCandleUr: 'بغیر وک کی مکمل سبز کینڈل — اگر کلائمکس نہ ہو تو اگلی کینڈل UP تسلسل دکھاتی ہے۔',
      });
    } else if (isBear1) {
      patterns.push({
        name: 'Bearish Marubozu',
        nameUr: 'بیرش ماروبوزو (مکمل سیل طاقت کینڈل)',
        bias: 'BEARISH',
        bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison',
        strength: 81,
        bookAccuracyPct: 62,
        nextCandleEn: 'No-wick red power bar shows sellers dominated open-to-close → favors DOWN continuation.',
        nextCandleUr: 'بغیر وک کی مکمل سرخ کینڈل — اگر اوور سولڈ نہ ہو تو اگلی کینڈل DOWN تسلسل دکھاتی ہے۔',
      });
    }
  }

  // 19. Doji Indecision & Al Brooks Prior-Bar Continuation
  if (body1 / range1 <= 0.1 && patterns.length === 0) {
    if (body2 / range2 > 0.45 && isBull2) {
      patterns.push({
        name: 'Bullish Momentum Continuation',
        nameUr: 'بلش مومینٹم تسلسل (مضبوط بائے)',
        bias: 'BULLISH',
        bookReference: 'Reading Price Charts Bar by Bar — Al Brooks',
        strength: 76,
        bookAccuracyPct: 58,
        nextCandleEn: 'Pause bar after strong bull bar → trend pullback favors UP.',
        nextCandleUr: 'مضبوط سبز کینڈل کے بعد ہلکا ٹھہراؤ — ٹرینڈ کے ساتھ UP تسلسل۔',
      });
    } else if (body2 / range2 > 0.45 && isBear2) {
      patterns.push({
        name: 'Bearish Momentum Continuation',
        nameUr: 'بیرش مومینٹم تسلسل (مضبوط سیل)',
        bias: 'BEARISH',
        bookReference: 'Reading Price Charts Bar by Bar — Al Brooks',
        strength: 76,
        bookAccuracyPct: 58,
        nextCandleEn: 'Pause bar after strong bear bar → trend pullback favors DOWN.',
        nextCandleUr: 'مضبوط سرخ کینڈل کے بعد ہلکا ٹھہراؤ — ٹرینڈ کے ساتھ DOWN تسلسل۔',
      });
    } else if (body3 / range3 > 0.5 && isBull3 && c1.close >= c3.close) {
      patterns.push({
        name: 'Bullish Structure Hold',
        nameUr: 'بلش سٹرکچر ہولڈ (بائے سپورٹ)',
        bias: 'BULLISH',
        bookReference: 'Dow Theory & Price Action',
        strength: 72,
        bookAccuracyPct: 56,
        nextCandleEn: 'Price holding above prior bullish impulse → favors UP if volume confirms.',
        nextCandleUr: 'قیمت پچھلی سبز کینڈل کے اوپر مضبوط کھڑی ہے — کنفرمیشن پر UP۔',
      });
    } else if (body3 / range3 > 0.5 && isBear3 && c1.close <= c3.close) {
      patterns.push({
        name: 'Bearish Structure Hold',
        nameUr: 'بیرش سٹرکچر ہولڈ (سیل پریشر)',
        bias: 'BEARISH',
        bookReference: 'Dow Theory & Price Action',
        strength: 72,
        bookAccuracyPct: 56,
        nextCandleEn: 'Price holding below prior bearish impulse → favors DOWN if volume confirms.',
        nextCandleUr: 'قیمت پچھلی سرخ کینڈل کے نیچے دباؤ میں ہے — کنفرمیشن پر DOWN۔',
      });
    } else {
      patterns.push({
        name: 'Doji Indecision',
        nameUr: 'ڈوجی کینڈل (مارکیٹ میں ٹھہراؤ / خطرناک)',
        bias: 'NEUTRAL',
        bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison',
        strength: 62,
        bookAccuracyPct: 48,
        nextCandleEn: 'Doji shows buyer/seller stalemate → next candle direction is unreliable (DO NOT TRADE).',
        nextCandleUr: 'ڈوجی کینڈل پر بائرز اور سیلرز برابر ہیں — اگلی کینڈل غیر یقینی ہے، ٹریڈ لگانا غلط ہے۔',
      });
    }
  }

  // 20. Fallback Al Brooks Trend Bar / Consolidation Bar
  if (patterns.length === 0) {
    if (isBull1 && body1 / range1 > 0.5) {
      patterns.push({
        name: 'Bullish Trend Bar',
        nameUr: 'مضبوط بلش ٹرینڈ بار',
        bias: 'BULLISH',
        bookReference: 'Reading Price Charts Bar by Bar — Al Brooks',
        strength: 74,
        bookAccuracyPct: 57,
        nextCandleEn: 'Strong green trend bar closed near high → favors UP when aligned with EMA/VWAP.',
        nextCandleUr: 'مضبوط سبز کینڈل اوپر بند ہوئی — EMA/VWAP کی تائید پر اگلی کینڈل UP جا سکتی ہے۔',
      });
    } else if (isBear1 && body1 / range1 > 0.5) {
      patterns.push({
        name: 'Bearish Trend Bar',
        nameUr: 'مضبوط بیرش ٹرینڈ بار',
        bias: 'BEARISH',
        bookReference: 'Reading Price Charts Bar by Bar — Al Brooks',
        strength: 74,
        bookAccuracyPct: 57,
        nextCandleEn: 'Strong red trend bar closed near low → favors DOWN when aligned with EMA/VWAP.',
        nextCandleUr: 'مضبوط سرخ کینڈل نیچے بند ہوئی — EMA/VWAP کی تائید پر اگلی کینڈل DOWN جا سکتی ہے۔',
      });
    } else {
      patterns.push({
        name: 'Consolidation Bar',
        nameUr: 'سائیڈ ویز / کنسولیڈیشن کینڈل',
        bias: 'NEUTRAL',
        bookReference: 'Trading in the Zone — Mark Douglas',
        strength: 52,
        bookAccuracyPct: 45,
        nextCandleEn: 'Choppy small-body bar inside range → high whipsaw risk, wait for clean breakout candle.',
        nextCandleUr: 'چھوٹی سائیڈ ویز کینڈل — یہاں ٹریڈ لگانے میں لاس کا زیادہ خطرہ ہے، انتظار کریں۔',
      });
    }
  }

  return patterns;
}

export function findSupportResistance(
  candles: Candle[],
  lookback = 30
): { support: number; resistance: number } {
  if (candles.length === 0) return { support: 0, resistance: 0 };
  const window = candles.slice(-lookback);
  const support = Math.min(...window.map((c) => c.low));
  const resistance = Math.max(...window.map((c) => c.high));
  return { support, resistance };
}

export function calculateATR(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const trueRanges: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prevClose),
      Math.abs(cur.low - prevClose)
    );
    trueRanges.push(tr);
  }
  const slice = trueRanges.slice(-period);
  if (slice.length === 0) return 0;
  return slice.reduce((acc, v) => acc + v, 0) / slice.length;
}

export function detectMarketStructure(
  candles: Candle[]
): 'BULLISH' | 'BEARISH' | 'NEUTRAL' {
  if (candles.length < 10) return 'NEUTRAL';
  const prevHalf = candles.slice(-12, -6);
  const recentHalf = candles.slice(-6);
  if (prevHalf.length < 3 || recentHalf.length < 3) return 'NEUTRAL';

  const prevHigh = Math.max(...prevHalf.map((c) => c.high));
  const prevLow = Math.min(...prevHalf.map((c) => c.low));
  const recentHigh = Math.max(...recentHalf.map((c) => c.high));
  const recentLow = Math.min(...recentHalf.map((c) => c.low));

  if (recentHigh > prevHigh && recentLow >= prevLow) return 'BULLISH';
  if (recentLow < prevLow && recentHigh <= prevHigh) return 'BEARISH';
  return 'NEUTRAL';
}

export function computeTechnicalSummary(candles: Candle[]): TechnicalSummary {
  if (candles.length === 0) {
    return {
      currentPrice: 0,
      priceChangePct: 0,
      rsi14: 50,
      ema9: 0,
      ema21: 0,
      ema50: 0,
      macdLine: 0,
      macdSignal: 0,
      macdHistogram: 0,
      bollingerUpper: 0,
      bollingerMiddle: 0,
      bollingerLower: 0,
      stochasticK: 50,
      stochasticD: 50,
      supportLevel: 0,
      resistanceLevel: 0,
      trend: 'SIDEWAYS',
      patterns: [],
      atr14: 0,
      volumeRatio: 1,
      structureBias: 'NEUTRAL',
    };
  }

  const closes = candles.map((c) => c.close);
  const currentPrice = closes[closes.length - 1];
  const firstOpen = candles[0].open || currentPrice;
  const priceChangePct =
    firstOpen !== 0 ? ((currentPrice - firstOpen) / firstOpen) * 100 : 0;

  const ema9Series = calculateEMA(closes, 9);
  const ema21Series = calculateEMA(closes, 21);
  const ema50Series = calculateEMA(closes, 50);

  const ema9 = ema9Series[ema9Series.length - 1];
  const ema21 = ema21Series[ema21Series.length - 1];
  const ema50 = ema50Series[ema50Series.length - 1];

  const rsi14 = calculateRSI(closes, 14);
  const macd = calculateMACD(closes);
  const bb = calculateBollingerBands(closes, 20, 2);
  const stoch = calculateStochastic(candles, 14);
  const sr = findSupportResistance(candles, 30);
  const patterns = detectCandlestickPatterns(candles);
  const atr14 = calculateATR(candles, 14);
  const structureBias = detectMarketStructure(candles);

  // Volume Price Analysis (Anna Coulling): latest closed/live volume vs 15-bar average
  const volSlice = candles.slice(-16, -1).map((c) => c.volume);
  const avgVol =
    volSlice.length > 0 ? volSlice.reduce((a, b) => a + b, 0) / volSlice.length : 0;
  const latestVol = Math.max(
    candles[candles.length - 1]?.volume ?? 0,
    candles[candles.length - 2]?.volume ?? 0
  );
  const volumeRatio = avgVol > 0 ? Number((latestVol / avgVol).toFixed(2)) : 1;

  // ATR-normalized EMA trend detection (accurately handles 1m Forex pips AND Crypto/Gold volatility)
  let trend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS' = 'SIDEWAYS';
  const emaSpread = ema9 - ema21;
  const minSpread = Math.max(atr14 * 0.12, Math.abs(ema21) * 0.00003);
  if (ema9 > ema21 && currentPrice >= ema21 && emaSpread >= minSpread) {
    trend = 'UPTREND';
  } else if (ema9 < ema21 && currentPrice <= ema21 && -emaSpread >= minSpread) {
    trend = 'DOWNTREND';
  } else if (ema9 > ema21 && ema21 > ema50 && structureBias === 'BULLISH') {
    trend = 'UPTREND';
  } else if (ema9 < ema21 && ema21 < ema50 && structureBias === 'BEARISH') {
    trend = 'DOWNTREND';
  }

  return {
    currentPrice,
    priceChangePct: Number(priceChangePct.toFixed(3)),
    rsi14,
    ema9,
    ema21,
    ema50,
    macdLine: macd.macdLine,
    macdSignal: macd.signalLine,
    macdHistogram: macd.histogram,
    bollingerUpper: bb.upper,
    bollingerMiddle: bb.middle,
    bollingerLower: bb.lower,
    stochasticK: stoch.k,
    stochasticD: stoch.d,
    supportLevel: sr.support,
    resistanceLevel: sr.resistance,
    trend,
    patterns,
    atr14,
    volumeRatio,
    structureBias,
  };
}

export function evaluateTradeOutcome(
  direction: TradeDirection,
  entryPrice: number,
  exitPrice: number,
  stake: number,
  payoutRate: number,
  decimals?: number
): { outcome: Exclude<TradeOutcome, 'ACTIVE'>; profitLoss: number } {
  const safeStake = Math.max(0, stake);
  const safePayout = Math.max(0, payoutRate);

  const effectiveDecimals =
    typeof decimals === 'number' && Number.isFinite(decimals)
      ? Math.max(0, Math.min(8, decimals))
      : entryPrice >= 500
        ? 2
        : entryPrice >= 20
          ? 3
          : 5;
  const roundedEntry = Number(entryPrice.toFixed(effectiveDecimals));
  const roundedExit = Number(exitPrice.toFixed(effectiveDecimals));

  if (!Number.isFinite(roundedEntry) || !Number.isFinite(roundedExit) || roundedExit === roundedEntry) {
    return { outcome: 'TIE', profitLoss: 0 };
  }

  const isWin =
    (direction === 'UP' && roundedExit > roundedEntry) ||
    (direction === 'DOWN' && roundedExit < roundedEntry);

  if (isWin) {
    return {
      outcome: 'PROFIT',
      profitLoss: Number((safeStake * safePayout).toFixed(2)),
    };
  }

  return {
    outcome: 'LOSS',
    profitLoss: Number((-safeStake).toFixed(2)),
  };
}

export function computeJournalStats(trades: TradeRecord[]): JournalStats {
  let wins = 0;
  let losses = 0;
  let ties = 0;
  let active = 0;
  let netPnL = 0;
  let totalVolume = 0;

  const patternMap = new Map<string, { wins: number; total: number }>();

  for (const t of trades) {
    totalVolume += t.stake;
    if (t.outcome === 'ACTIVE') {
      active++;
      continue;
    }
    if (t.outcome === 'PROFIT') wins++;
    else if (t.outcome === 'LOSS') losses++;
    else if (t.outcome === 'TIE') ties++;

    netPnL += t.profitLoss;

    if (t.outcome === 'PROFIT' || t.outcome === 'LOSS') {
      const key = t.patternName || 'Price Action Setup';
      const entry = patternMap.get(key) ?? { wins: 0, total: 0 };
      entry.total += 1;
      if (t.outcome === 'PROFIT') entry.wins += 1;
      patternMap.set(key, entry);
    }
  }

  const settledDecisions = wins + losses;
  const winRate =
    settledDecisions > 0 ? Number(((wins / settledDecisions) * 100).toFixed(1)) : 0;

  const settledOrdered = [...trades]
    .filter((t) => t.outcome === 'PROFIT' || t.outcome === 'LOSS')
    .sort((a, b) => b.entryTime - a.entryTime);

  let currentStreak = 0;
  if (settledOrdered.length > 0) {
    const firstOutcome = settledOrdered[0].outcome;
    for (const t of settledOrdered) {
      if (t.outcome === firstOutcome) {
        currentStreak += firstOutcome === 'PROFIT' ? 1 : -1;
      } else {
        break;
      }
    }
  }

  let bestPattern: { name: string; winRate: number; count: number } | null = null;
  for (const [name, data] of patternMap.entries()) {
    const rate = Number(((data.wins / data.total) * 100).toFixed(1));
    if (
      !bestPattern ||
      rate > bestPattern.winRate ||
      (rate === bestPattern.winRate && data.total > bestPattern.count)
    ) {
      bestPattern = { name, winRate: rate, count: data.total };
    }
  }

  return {
    totalTrades: trades.length,
    settledTrades: wins + losses + ties,
    wins,
    losses,
    ties,
    active,
    winRate,
    netPnL: Number(netPnL.toFixed(2)),
    totalVolume: Number(totalVolume.toFixed(2)),
    currentStreak,
    bestPattern,
  };
}

export function formatPrice(price: number, decimals: number): string {
  if (!Number.isFinite(price)) return '0.00';
  return price.toFixed(decimals);
}

export function formatSignedCurrency(amount: number): string {
  const abs = Math.abs(amount).toFixed(2);
  if (amount > 0) return `+$${abs}`;
  if (amount < 0) return `-$${abs}`;
  return `$0.00`;
}
