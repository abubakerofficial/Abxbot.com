import type {
  Candle,
  DetectedPattern,
  JournalStats,
  TechnicalSummary,
  TradeDirection,
  TradeOutcome,
  TradeRecord,
} from '../types/trading';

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

  const body1 = Math.abs(c1.close - c1.open);
  const range1 = Math.max(c1.high - c1.low, 1e-9);
  const upperWick1 = c1.high - Math.max(c1.open, c1.close);
  const lowerWick1 = Math.min(c1.open, c1.close) - c1.low;
  const isBull1 = c1.close > c1.open;
  const isBear1 = c1.close < c1.open;

  const body2 = Math.abs(c2.close - c2.open);
  const isBull2 = c2.close > c2.open;
  const isBear2 = c2.close < c2.open;

  const body3 = Math.abs(c3.close - c3.open);
  const isBull3 = c3.close > c3.open;
  const isBear3 = c3.close < c3.open;

  // Bullish Engulfing
  if (isBear2 && isBull1 && c1.open <= c2.close && c1.close >= c2.open && body1 > body2 * 1.05) {
    patterns.push({
      name: 'Bullish Engulfing',
      nameUr: 'بلش اینگلفنگ (مضبوط بائے ریورسل)',
      bias: 'BULLISH',
      bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison',
      strength: 86,
    });
  }

  // Bearish Engulfing
  if (isBull2 && isBear1 && c1.open >= c2.close && c1.close <= c2.open && body1 > body2 * 1.05) {
    patterns.push({
      name: 'Bearish Engulfing',
      nameUr: 'بیرش اینگلفنگ (مضبوط سیل ریورسل)',
      bias: 'BEARISH',
      bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison',
      strength: 86,
    });
  }

  // Hammer / Bullish Pin Bar
  if (lowerWick1 >= body1 * 2 && upperWick1 <= body1 * 0.6 && body1 / range1 >= 0.08) {
    patterns.push({
      name: 'Bullish Hammer / Pin Bar',
      nameUr: 'ہیمر / بلش پن بار (نیچے سے ریجیکشن)',
      bias: 'BULLISH',
      bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison',
      strength: 80,
    });
  }

  // Shooting Star / Bearish Pin Bar
  if (upperWick1 >= body1 * 2 && lowerWick1 <= body1 * 0.6 && body1 / range1 >= 0.08) {
    patterns.push({
      name: 'Shooting Star / Bearish Pin Bar',
      nameUr: 'شوٹنگ سٹار / بیرش پن بار (اوپر سے ریجیکشن)',
      bias: 'BEARISH',
      bookReference: 'Reading Price Charts Bar by Bar — Al Brooks',
      strength: 80,
    });
  }

  // Morning Star (3-bar bullish reversal)
  if (
    isBear3 &&
    body2 < body3 * 0.45 &&
    isBull1 &&
    c1.close > (c3.open + c3.close) / 2
  ) {
    patterns.push({
      name: 'Morning Star',
      nameUr: 'مارننگ سٹار (بائے ریورسل)',
      bias: 'BULLISH',
      bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison',
      strength: 88,
    });
  }

  // Evening Star (3-bar bearish reversal)
  if (
    isBull3 &&
    body2 < body3 * 0.45 &&
    isBear1 &&
    c1.close < (c3.open + c3.close) / 2
  ) {
    patterns.push({
      name: 'Evening Star',
      nameUr: 'ایوننگ سٹار (سیل ریورسل)',
      bias: 'BEARISH',
      bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison',
      strength: 88,
    });
  }

  // Three White Soldiers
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
      bookReference: 'Encyclopedia of Chart Patterns — Thomas Bulkowski',
      strength: 84,
    });
  }

  // Three Black Crows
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
      bookReference: 'Encyclopedia of Chart Patterns — Thomas Bulkowski',
      strength: 84,
    });
  }

  // ICT / Wyckoff Liquidity Sweep Reversal (wick sweeps prior 2-bar low/high and snaps back)
  if (patterns.length === 0 && candles.length >= 6) {
    const recentLow = Math.min(...candles.slice(-6, -1).map((c) => c.low));
    const recentHigh = Math.max(...candles.slice(-6, -1).map((c) => c.high));
    if (c1.low < recentLow && c1.close > recentLow && lowerWick1 > body1 * 1.1) {
      patterns.push({
        name: 'Bullish Liquidity Sweep',
        nameUr: 'بلش لیکویڈیٹی سویپ (سپورٹ ریجیکشن)',
        bias: 'BULLISH',
        bookReference: 'Smart Money Concepts / Wyckoff Spring',
        strength: 85,
      });
    } else if (c1.high > recentHigh && c1.close < recentHigh && upperWick1 > body1 * 1.1) {
      patterns.push({
        name: 'Bearish Liquidity Sweep',
        nameUr: 'بیرش لیکویڈیٹی سویپ (مزاحمت ریجیکشن)',
        bias: 'BEARISH',
        bookReference: 'Smart Money Concepts / Wyckoff Upthrust',
        strength: 85,
      });
    }
  }

  const range2 = Math.max(c2.high - c2.low, 1e-9);
  const range3 = Math.max(c3.high - c3.low, 1e-9);

  // Doji Indecision (only when live bar and prior 2 closed bars lack clear directional body)
  if (body1 / range1 <= 0.1 && patterns.length === 0) {
    if (body2 / range2 > 0.45 && isBull2) {
      patterns.push({
        name: 'Bullish Momentum Continuation',
        nameUr: 'بلش مومینٹم تسلسل (مضبوط بائے)',
        bias: 'BULLISH',
        bookReference: 'Reading Price Charts Bar by Bar — Al Brooks',
        strength: 76,
      });
    } else if (body2 / range2 > 0.45 && isBear2) {
      patterns.push({
        name: 'Bearish Momentum Continuation',
        nameUr: 'بیرش مومینٹم تسلسل (مضبوط سیل)',
        bias: 'BEARISH',
        bookReference: 'Reading Price Charts Bar by Bar — Al Brooks',
        strength: 76,
      });
    } else if (body3 / range3 > 0.5 && isBull3 && c1.close >= c3.close) {
      patterns.push({
        name: 'Bullish Structure Hold',
        nameUr: 'بلش سٹرکچر ہولڈ (بائے سپورٹ)',
        bias: 'BULLISH',
        bookReference: 'Dow Theory & Price Action',
        strength: 72,
      });
    } else if (body3 / range3 > 0.5 && isBear3 && c1.close <= c3.close) {
      patterns.push({
        name: 'Bearish Structure Hold',
        nameUr: 'بیرش سٹرکچر ہولڈ (سیل پریشر)',
        bias: 'BEARISH',
        bookReference: 'Dow Theory & Price Action',
        strength: 72,
      });
    } else {
      patterns.push({
        name: 'Doji Indecision',
        nameUr: 'ڈوجی کینڈل (مارکیٹ میں ٹھہراؤ / انتظار)',
        bias: 'NEUTRAL',
        bookReference: 'Japanese Candlestick Charting Techniques — Steve Nison',
        strength: 62,
      });
    }
  }

  // Fallback momentum bar
  if (patterns.length === 0) {
    if (isBull1 && body1 / range1 > 0.5) {
      patterns.push({
        name: 'Bullish Trend Bar',
        nameUr: 'مضبوط بلش ٹرینڈ بار',
        bias: 'BULLISH',
        bookReference: 'Reading Price Charts Bar by Bar — Al Brooks',
        strength: 74,
      });
    } else if (isBear1 && body1 / range1 > 0.5) {
      patterns.push({
        name: 'Bearish Trend Bar',
        nameUr: 'مضبوط بیرش ٹرینڈ بار',
        bias: 'BEARISH',
        bookReference: 'Reading Price Charts Bar by Bar — Al Brooks',
        strength: 74,
      });
    } else {
      patterns.push({
        name: 'Consolidation Bar',
        nameUr: 'سائیڈ ویز / کنسولیڈیشن کینڈل',
        bias: 'NEUTRAL',
        bookReference: 'Trading in the Zone — Mark Douglas',
        strength: 52,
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
  payoutRate: number
): { outcome: Exclude<TradeOutcome, 'ACTIVE'>; profitLoss: number } {
  const safeStake = Math.max(0, stake);
  const safePayout = Math.max(0, payoutRate);

  if (exitPrice === entryPrice) {
    return { outcome: 'TIE', profitLoss: 0 };
  }

  const isWin =
    (direction === 'UP' && exitPrice > entryPrice) ||
    (direction === 'DOWN' && exitPrice < entryPrice);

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
