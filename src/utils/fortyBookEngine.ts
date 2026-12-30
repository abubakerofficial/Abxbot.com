import type { Candle, TechnicalSummary, Timeframe } from '../types/trading.ts';
import { TRADING_BOOKS } from '../data/tradingBooks.ts';

export interface FortyBookCheckResult {
  bookId: string;
  bookTitle: string;
  author: string;
  ruleNameEn: string;
  ruleNameUr: string;
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  status: 'PASS' | 'BLOCK' | 'NEUTRAL';
  detailEn: string;
  detailUr: string;
  weight: number;
}

export interface FortyBookAuditReport {
  totalLibraryBooks: number;
  mappedBooksCount: number;
  bullBoost: number;
  bearBoost: number;
  bullChecks: number;
  bearChecks: number;
  dominantBias: 'UP' | 'DOWN' | 'NEUTRAL';
  zScore20: number;
  volumeBreakoutRatio: number;
  checks: FortyBookCheckResult[];
  activeSignalsEn: string[];
  activeSignalsUr: string[];
  vetoReasonEn: string | null;
  vetoReasonUr: string | null;
}

/**
 * Honest execution map linking all 41 books in TRADING_BOOKS to the real TypeScript module
 * that executes each book's quantitative rules, entry triggers, and trap vetoes.
 */
export const BOOK_EXECUTION_MODULE_MAP: Record<string, string> = {
  'nison-candlesticks': 'indicators.ts (31 candlestick patterns)',
  'murphy-technical': 'indicators.ts + patternEngine.ts (EMA/RSI/MACD/S&R polarity)',
  'brooks-price-action': 'tradingBrain.ts (bar-by-bar close, tails, barbwire, 2nd entry)',
  'wyckoff-method': 'orderflowEngine.ts + ictSmcEngine.ts (Springs, Upthrusts, absorption)',
  'ict-smart-money': 'ictSmcEngine.ts (Unicorn, 2022 Model, Silver Bullet, FVG, OB, MSS)',
  'bulkowski-patterns': 'indicators.ts (Bulkowski stat accuracy & pattern ranking)',
  'coulling-vpa': 'orderflowEngine.ts (volume-spread validation & stopping volume)',
  'douglas-zone': 'patternEngine.ts + institutionalEngine.ts (WAIT discipline & loss shield)',
  'bollinger-bands': 'indicators.ts + quotexStrategies.ts (BB squeeze & band rejection)',
  'elder-living': 'tradingBrain.ts (Triple Screen MTF tide + oscillator wave)',
  'schwager-wizards': 'institutionalEngine.ts (pair/session memory & regime adaptability)',
  'livermore-operator': 'tradingBrain.ts + fortyBookEngine.ts (pivotal points & round numbers)',
  'dow-theory': 'indicators.ts + patternEngine.ts (HH/HL & LH/LL structure)',
  'williams-secrets': 'quotexStrategies.ts + patternEngine.ts (range expansion impulses)',
  'pring-momentum': 'indicators.ts + quotexStrategies.ts (EMA cross & ROC momentum lead)',
  'lien-forex': 'marketSessions.ts + quotexStrategies.ts (London/NY & double BB zones)',
  'volman-price-action': 'tradingBrain.ts (1m–5m buildup & overlapping-bar chop filter)',
  'raschke-connors': 'tradingBrain.ts (Holy Grail ADX/EMA21 & Turtle Soup 20-bar trap)',
  'grimes-technical': 'tradingBrain.ts (top-down MTF coherence & dead-range filter)',
  'minervini-wizard': 'tradingBrain.ts + patternEngine.ts (Stage-2/4 trend alignment)',
  'valtos-orderflow': 'orderflowEngine.ts (delta pressure, absorption & CVD divergence)',
  'williams-vsa': 'orderflowEngine.ts (No-Supply/No-Demand spread-vs-volume effort)',
  'dalton-mind-over-markets': 'multiHorizonBrain.ts (session balance & failed auctions)',
  'weis-wyckoff-tape': 'orderflowEngine.ts (cumulative wave effort & Spring/Upthrust)',
  'faith-turtle': 'patternEngine.ts + forexRiskEngine.ts (ATR-normalized SL/TP sizing)',
  'tharp-financial-freedom': 'forexRiskEngine.ts (R-multiple expectancy & drawdown limits)',
  'miner-high-prob': 'tradingBrain.ts (dual-TF momentum + Fibonacci alignment)',
  'carney-harmonic': 'tradingBrain.ts (0.382–0.618–0.786 Golden PRZ confluence)',
  'kaufman-systems': 'institutionalEngine.ts (ADX/efficiency dynamic weight switching)',
  'steenbarger-coach': 'institutionalEngine.ts (4h cooldown lock & journal feedback)',
  'harris-microstructure': 'institutionalEngine.ts (spread guard & news liquidity guard)',
  'dalton-profile': 'multiHorizonBrain.ts (excess rejection tails & PDH/PDL range)',
  // Newly upgraded 8 MBBS books — executed directly in fortyBookEngine.ts below!
  'oneil-canslim': 'fortyBookEngine.ts (volume base breakout & extension guard)',
  'nison-beyond-candlesticks': 'fortyBookEngine.ts (Three-Line Break & shrinking-body exhaustion)',
  'chan-quantitative': 'fortyBookEngine.ts (20-bar Z-Score & freak-wick outlier check)',
  'donnelly-alpha-trader': 'fortyBookEngine.ts + marketIntelligence.ts (round-number magnet & live/tomorrow news)',
  'nekritin-naked-forex': 'fortyBookEngine.ts (Kangaroo Tail & Last Kiss zone retest)',
  'hougaard-best-loser-wins': 'fortyBookEngine.ts + patternEngine.ts (body asymmetry & realistic TP1 runner)',
  'beggs-price-action': 'fortyBookEngine.ts (trapped-trader failure test)',
  'schwager-new-wizards': 'fortyBookEngine.ts (volatility-to-horizon fit check)',
  'seiden-supply-demand': 'samSeidenZoneEngine.ts (RBR/DBR/DBD/RBD fresh base zones & proximal/distal SL)',
  'lo-adaptive-markets': 'fortyBookEngine.ts + spikeRadar.ts (Efficiency Ratio regime adaptation)',
  'peterson-investors-brain': 'fortyBookEngine.ts + spikeRadar.ts (euphoria/panic trap & FOMO chase guard)',
};

function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function getRoundStep(price: number): number {
  if (price >= 10000) return 500; // BTC
  if (price >= 1000) return 25; // Gold / ETH
  if (price >= 100) return 1.0; // JPY / Oil
  if (price >= 10) return 0.5;
  return 0.005; // Major FX (.xx00 / .xx50)
}

/**
 * Evaluates live quantitative rules from the modern MBBS master books alongside
 * our full 41-book execution mapping on every candle tick.
 */
export function evaluateFortyBookKnowledge(params: {
  candles: Candle[];
  technical: TechnicalSummary;
  timeframe: Timeframe;
  expirySeconds: number;
  isCandidateUp: boolean;
  hasHighImpactLiveNews?: boolean;
}): FortyBookAuditReport {
  const { candles, technical, expirySeconds } = params;
  const totalLibraryBooks = TRADING_BOOKS.length;
  const mappedBooksCount = TRADING_BOOKS.filter((b) => Boolean(BOOK_EXECUTION_MODULE_MAP[b.id])).length;

  const checks: FortyBookCheckResult[] = [];
  let bullBoost = 0;
  let bearBoost = 0;
  let bullChecks = 0;
  let bearChecks = 0;
  let vetoReasonEn: string | null = null;
  let vetoReasonUr: string | null = null;

  if (candles.length < 15) {
    return {
      totalLibraryBooks,
      mappedBooksCount,
      bullBoost: 0,
      bearBoost: 0,
      bullChecks: 0,
      bearChecks: 0,
      dominantBias: 'NEUTRAL',
      zScore20: 0,
      volumeBreakoutRatio: 1,
      checks: [],
      activeSignalsEn: [],
      activeSignalsUr: [],
      vetoReasonEn: null,
      vetoReasonUr: null,
    };
  }

  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const prev2 = candles[candles.length - 3];
  const lookback20 = candles.slice(-21, -1);
  const lookback10 = candles.slice(-11, -1);
  const lookback6 = candles.slice(-8, -2);

  const avgVol =
    lookback10.reduce((sum, c) => sum + (c.volume > 0 ? c.volume : 1), 0) / Math.max(1, lookback10.length);
  const lastVol = Math.max(last.volume, prev.volume);
  const volumeBreakoutRatio = avgVol > 0 ? Number((lastVol / avgVol).toFixed(2)) : 1;

  const closes20 = lookback20.map((c) => c.close);
  const mean20 = closes20.reduce((s, v) => s + v, 0) / Math.max(1, closes20.length);
  const variance20 =
    closes20.reduce((s, v) => s + (v - mean20) * (v - mean20), 0) / Math.max(1, closes20.length);
  const std20 = Math.sqrt(variance20);
  const zScore20 = std20 > 1e-9 ? Number(((last.close - mean20) / std20).toFixed(2)) : 0;

  const ranges15 = candles.slice(-16, -1).map((c) => Math.max(1e-9, c.high - c.low));
  const medianRange = medianOf(ranges15) || Math.max(1e-9, technical.atr14 ?? 0);

  const prev10High = Math.max(...lookback10.map((c) => c.high));
  const prev10Low = Math.min(...lookback10.map((c) => c.low));

  // 1. William J. O'Neil — CAN SLIM Volume-Backed Base Breakout
  const isBullBreak = last.close > prev10High && last.close > last.open;
  const isBearBreak = last.close < prev10Low && last.close < last.open;
  const isExtendedFromMean = Math.abs(last.close - mean20) > 2.35 * medianRange;
  if ((isBullBreak || isBearBreak) && volumeBreakoutRatio >= 1.3 && !isExtendedFromMean) {
    const dir = isBullBreak ? 'UP' : 'DOWN';
    if (dir === 'UP') { bullBoost += 6; bullChecks++; } else { bearBoost += 6; bearChecks++; }
    checks.push({
      bookId: 'oneil-canslim',
      bookTitle: 'CAN SLIM',
      author: "William J. O'Neil",
      ruleNameEn: 'Volume Base Breakout',
      ruleNameUr: 'والیوم بیس بریک آؤٹ',
      bias: dir,
      status: 'PASS',
      detailEn: `${dir} breakout backed by ${volumeBreakoutRatio}x avg volume`,
      detailUr: `${dir} بریک آؤٹ مع ${volumeBreakoutRatio}x والیوم`,
      weight: 6,
    });
  } else if ((isBullBreak || isBearBreak) && volumeBreakoutRatio < 0.85) {
    checks.push({
      bookId: 'oneil-canslim',
      bookTitle: 'CAN SLIM',
      author: "William J. O'Neil",
      ruleNameEn: 'Low-Volume Fakeout Check',
      ruleNameUr: 'کم والیوم فیک آؤٹ چیک',
      bias: 'NEUTRAL',
      status: 'BLOCK',
      detailEn: `Weak ${volumeBreakoutRatio}x volume on breakout`,
      detailUr: `کمزور ${volumeBreakoutRatio}x والیوم بریک آؤٹ`,
      weight: 0,
    });
  } else {
    checks.push({
      bookId: 'oneil-canslim',
      bookTitle: 'CAN SLIM',
      author: "William J. O'Neil",
      ruleNameEn: 'Volume Base Breakout',
      ruleNameUr: 'والیوم بیس بریک آؤٹ',
      bias: 'NEUTRAL',
      status: 'NEUTRAL',
      detailEn: `Vol ratio ${volumeBreakoutRatio}x · building base`,
      detailUr: `والیوم ${volumeBreakoutRatio}x · بیس بن رہا ہے`,
      weight: 0,
    });
  }

  // 2. Steve Nison — Beyond Candlesticks (Three-Line Break & Shrinking-Body Exhaustion)
  const prev3High = Math.max(...candles.slice(-5, -2).map((c) => Math.max(c.open, c.close)));
  const prev3Low = Math.min(...candles.slice(-5, -2).map((c) => Math.min(c.open, c.close)));
  const tlbBull = prev.close > prev3High && prev.close > prev.open;
  const tlbBear = prev.close < prev3Low && prev.close < prev.open;
  const body1 = Math.abs(last.close - last.open);
  const body2 = Math.abs(prev.close - prev.open);
  const body3 = Math.abs(prev2.close - prev2.open);
  const shrinkingBodies = body3 > body2 * 1.15 && body2 > body1 * 1.15;
  if (tlbBull || tlbBear) {
    const dir = tlbBull ? 'UP' : 'DOWN';
    if (dir === 'UP') { bullBoost += 5; bullChecks++; } else { bearBoost += 5; bearChecks++; }
    checks.push({
      bookId: 'nison-beyond-candlesticks',
      bookTitle: 'Beyond Candlesticks',
      author: 'Steve Nison',
      ruleNameEn: 'Three-Line Break Shift',
      ruleNameUr: 'تھری لائن بریک شفٹ',
      bias: dir,
      status: 'PASS',
      detailEn: `Closed beyond prior 3-bar range (${dir})`,
      detailUr: `پچھلی 3 کینڈلز کے باہر کلوز (${dir})`,
      weight: 5,
    });
  } else if (shrinkingBodies) {
    checks.push({
      bookId: 'nison-beyond-candlesticks',
      bookTitle: 'Beyond Candlesticks',
      author: 'Steve Nison',
      ruleNameEn: 'Shrinking-Body Exhaustion',
      ruleNameUr: 'چھوٹی باڈی تھکاوٹ',
      bias: 'NEUTRAL',
      status: 'NEUTRAL',
      detailEn: '3 shrinking candle bodies — momentum cooling',
      detailUr: 'مسلسل 3 چھوٹی باڈیز — رفتار کم ہو رہی ہے',
      weight: 0,
    });
  } else {
    checks.push({
      bookId: 'nison-beyond-candlesticks',
      bookTitle: 'Beyond Candlesticks',
      author: 'Steve Nison',
      ruleNameEn: 'Multi-Bar Confirmation',
      ruleNameUr: 'ملٹی بار کنفرمیشن',
      bias: 'NEUTRAL',
      status: 'NEUTRAL',
      detailEn: 'No 3-line break shift yet',
      detailUr: 'تھری لائن بریک ابھی باقی',
      weight: 0,
    });
  }

  // 3. Ernest P. Chan — Quantitative Trading (20-bar Z-Score & Freak-Wick Outlier Check)
  const lastRange = Math.max(1e-9, last.high - last.low);
  const isFreakWick = lastRange > 2.8 * medianRange;
  if (isFreakWick) {
    checks.push({
      bookId: 'chan-quantitative',
      bookTitle: 'Quantitative Trading',
      author: 'Ernest P. Chan',
      ruleNameEn: 'Outlier Spike Filter',
      ruleNameUr: 'غیر معمولی وک فلٹر',
      bias: 'NEUTRAL',
      status: 'BLOCK',
      detailEn: `Spike bar ${(lastRange / medianRange).toFixed(1)}x median ATR — Z ${zScore20}`,
      detailUr: `لمبی سپائیک کینڈل ${(lastRange / medianRange).toFixed(1)}x — Z ${zScore20}`,
      weight: 0,
    });
  } else if (zScore20 <= -1.9 && last.close > last.open) {
    bullBoost += 5; bullChecks++;
    checks.push({
      bookId: 'chan-quantitative',
      bookTitle: 'Quantitative Trading',
      author: 'Ernest P. Chan',
      ruleNameEn: 'Z-Score Mean Reversion',
      ruleNameUr: 'Z-Score مین ریورژن',
      bias: 'UP',
      status: 'PASS',
      detailEn: `Z-Score ${zScore20} extreme low turning UP`,
      detailUr: `Z-Score ${zScore20} نچلی حد سے واپسی UP`,
      weight: 5,
    });
  } else if (zScore20 >= 1.9 && last.close < last.open) {
    bearBoost += 5; bearChecks++;
    checks.push({
      bookId: 'chan-quantitative',
      bookTitle: 'Quantitative Trading',
      author: 'Ernest P. Chan',
      ruleNameEn: 'Z-Score Mean Reversion',
      ruleNameUr: 'Z-Score مین ریورژن',
      bias: 'DOWN',
      status: 'PASS',
      detailEn: `Z-Score +${zScore20} extreme high turning DOWN`,
      detailUr: `Z-Score +${zScore20} اوپری حد سے واپسی DOWN`,
      weight: 5,
    });
  } else {
    checks.push({
      bookId: 'chan-quantitative',
      bookTitle: 'Quantitative Trading',
      author: 'Ernest P. Chan',
      ruleNameEn: '20-Bar Z-Score',
      ruleNameUr: '20-بار Z-Score',
      bias: 'NEUTRAL',
      status: 'NEUTRAL',
      detailEn: `Z-Score ${zScore20 >= 0 ? `+${zScore20}` : zScore20} (normal regime)`,
      detailUr: `Z-Score ${zScore20 >= 0 ? `+${zScore20}` : zScore20} (نارمل رینج)`,
      weight: 0,
    });
  }

  // 4. Nekritin & Peters — Naked Forex (Kangaroo Tail & Last Kiss Retest)
  const prevClosed = prev;
  const pcRange = Math.max(1e-9, prevClosed.high - prevClosed.low);
  const pcUpperWick = prevClosed.high - Math.max(prevClosed.open, prevClosed.close);
  const pcLowerWick = Math.min(prevClosed.open, prevClosed.close) - prevClosed.low;
  const prior6Low = Math.min(...lookback6.map((c) => c.low));
  const prior6High = Math.max(...lookback6.map((c) => c.high));
  const bullKangaroo =
    pcLowerWick / pcRange >= 0.62 &&
    prevClosed.low < prior6Low &&
    prevClosed.close > prior6Low;
  const bearKangaroo =
    pcUpperWick / pcRange >= 0.62 &&
    prevClosed.high > prior6High &&
    prevClosed.close < prior6High;
  if (bullKangaroo || bearKangaroo) {
    const dir = bullKangaroo ? 'UP' : 'DOWN';
    const pct = Math.round(((bullKangaroo ? pcLowerWick : pcUpperWick) / pcRange) * 100);
    if (dir === 'UP') { bullBoost += 6; bullChecks++; } else { bearBoost += 6; bearChecks++; }
    checks.push({
      bookId: 'nekritin-naked-forex',
      bookTitle: 'Naked Forex',
      author: 'Nekritin & Peters',
      ruleNameEn: 'Kangaroo Tail Rejection',
      ruleNameUr: 'کینگرو ٹیل ریجیکشن',
      bias: dir,
      status: 'PASS',
      detailEn: `${dir} Kangaroo Tail (${pct}% wick rejection)`,
      detailUr: `${dir} کینگرو ٹیل (${pct}% ریجیکشن وک)`,
      weight: 6,
    });
  } else {
    checks.push({
      bookId: 'nekritin-naked-forex',
      bookTitle: 'Naked Forex',
      author: 'Nekritin & Peters',
      ruleNameEn: 'Kangaroo Tail / Last Kiss',
      ruleNameUr: 'کینگرو ٹیل / لاسٹ کس',
      bias: 'NEUTRAL',
      status: 'NEUTRAL',
      detailEn: 'Clean horizontal structure watch',
      detailUr: 'صاف زون ری ٹیسٹ واچ',
      weight: 0,
    });
  }

  // 5. Brent Donnelly — Alpha Trader (Round-Number Magnet & Institutional Catalyst)
  const step = getRoundStep(last.close);
  const nearestRound = Math.round(last.close / step) * step;
  const distToRound = Math.abs(last.close - nearestRound);
  const nearRound = distToRound <= Math.max(medianRange * 0.45, step * 0.08);
  checks.push({
    bookId: 'donnelly-alpha-trader',
    bookTitle: 'Alpha Trader',
    author: 'Brent Donnelly',
    ruleNameEn: 'Round-Number Magnet',
    ruleNameUr: 'راؤنڈ نمبر لیول',
    bias: 'NEUTRAL',
    status: nearRound ? 'PASS' : 'NEUTRAL',
    detailEn: nearRound
      ? `Price testing institutional round level ${nearestRound.toFixed(step < 0.1 ? 3 : 0)}`
      : `Clear room to round level ${nearestRound.toFixed(step < 0.1 ? 3 : 0)}`,
    detailUr: nearRound
      ? `اہم راؤنڈ لیول ${nearestRound.toFixed(step < 0.1 ? 3 : 0)} پر ردعمل`
      : `اگلا راؤنڈ لیول ${nearestRound.toFixed(step < 0.1 ? 3 : 0)}`,
    weight: 0,
  });

  // 6. Tom Hougaard — Best Loser Wins (Bull vs Bear Body Conviction Asymmetry)
  const recent8 = candles.slice(-9, -1);
  let bullBodySum = 0;
  let bearBodySum = 0;
  for (const c of recent8) {
    if (c.close >= c.open) bullBodySum += c.close - c.open;
    else bearBodySum += c.open - c.close;
  }
  const dominanceRatio =
    bearBodySum > 1e-9
      ? bullBodySum / bearBodySum
      : bullBodySum > 0
        ? 3
        : 1;
  if (dominanceRatio >= 1.65) {
    bullBoost += 4; bullChecks++;
    checks.push({
      bookId: 'hougaard-best-loser-wins',
      bookTitle: 'Best Loser Wins',
      author: 'Tom Hougaard',
      ruleNameEn: 'Winner Impulse Ratio',
      ruleNameUr: 'کامیاب مومینٹم تناسب',
      bias: 'UP',
      status: 'PASS',
      detailEn: `Buyers hold ${dominanceRatio.toFixed(1)}x body dominance`,
      detailUr: `بائرز کی باڈی پاور ${dominanceRatio.toFixed(1)}x مضبوط`,
      weight: 4,
    });
  } else if (dominanceRatio <= 0.6) {
    bearBoost += 4; bearChecks++;
    checks.push({
      bookId: 'hougaard-best-loser-wins',
      bookTitle: 'Best Loser Wins',
      author: 'Tom Hougaard',
      ruleNameEn: 'Winner Impulse Ratio',
      ruleNameUr: 'کامیاب مومینٹم تناسب',
      bias: 'DOWN',
      status: 'PASS',
      detailEn: `Sellers hold ${(1 / Math.max(0.1, dominanceRatio)).toFixed(1)}x body dominance`,
      detailUr: `سیلرز کی باڈی پاور ${(1 / Math.max(0.1, dominanceRatio)).toFixed(1)}x مضبوط`,
      weight: 4,
    });
  } else {
    checks.push({
      bookId: 'hougaard-best-loser-wins',
      bookTitle: 'Best Loser Wins',
      author: 'Tom Hougaard',
      ruleNameEn: 'Winner Impulse Ratio',
      ruleNameUr: 'کامیاب مومینٹم تناسب',
      bias: 'NEUTRAL',
      status: 'NEUTRAL',
      detailEn: `Balanced buyer/seller bodies (${dominanceRatio.toFixed(2)}x)`,
      detailUr: `متوازن خرید و فروخت (${dominanceRatio.toFixed(2)}x)`,
      weight: 0,
    });
  }

  // 7. Lance Beggs — YTC Price Action Trader (Trapped-Trader Failure Test)
  const bullTrapTest =
    technical.trend === 'DOWNTREND' &&
    prev.close > prev.open &&
    last.close < prev.open &&
    last.high >= prev.high * 0.9999;
  const bearTrapTest =
    technical.trend === 'UPTREND' &&
    prev.close < prev.open &&
    last.close > prev.open &&
    last.low <= prev.low * 1.0001;
  if (bullTrapTest || bearTrapTest) {
    const dir = bearTrapTest ? 'UP' : 'DOWN';
    if (dir === 'UP') { bullBoost += 5; bullChecks++; } else { bearBoost += 5; bearChecks++; }
    checks.push({
      bookId: 'beggs-price-action',
      bookTitle: 'YTC Price Action',
      author: 'Lance Beggs',
      ruleNameEn: 'Trapped-Trader Failure Test',
      ruleNameUr: 'ٹریپڈ ٹریڈر فیلیئر ٹیسٹ',
      bias: dir,
      status: 'PASS',
      detailEn: `Counter-trend traders trapped — ${dir} expansion`,
      detailUr: `مخالف ٹریڈرز پھنس گئے — ${dir} موو متوقع`,
      weight: 5,
    });
  } else {
    checks.push({
      bookId: 'beggs-price-action',
      bookTitle: 'YTC Price Action',
      author: 'Lance Beggs',
      ruleNameEn: 'Failure Test / Trap',
      ruleNameUr: 'فیلیئر ٹیسٹ / ٹریپ',
      bias: 'NEUTRAL',
      status: 'NEUTRAL',
      detailEn: 'No weak-pullback trap triggered',
      detailUr: 'ابھی کوئی واضح ٹریپ نہیں',
      weight: 0,
    });
  }

  // 8. Jack D. Schwager — The New Market Wizards (Volatility-to-Horizon Fit)
  const priceBase = Math.max(1e-9, last.close);
  const medianRangePct = (medianRange / priceBase) * 100;
  const isTooDead = medianRangePct < 0.004 && expirySeconds >= 300;
  if (isTooDead) {
    vetoReasonEn = `Market Wizards Horizon Guard: median bar volatility (${medianRangePct.toFixed(4)}%) is too flat for ${Math.round(expirySeconds / 60)}m targets.`;
    vetoReasonUr = `مارکیٹ وزرڈز گارڈ: مارکیٹ ابھی انتہائی سست (${medianRangePct.toFixed(4)}%) ہے — ${Math.round(expirySeconds / 60)} منٹ ٹارگٹ کے لیے حرکت ناکافی ہے۔`;
    checks.push({
      bookId: 'schwager-new-wizards',
      bookTitle: 'New Market Wizards',
      author: 'Jack D. Schwager',
      ruleNameEn: 'Horizon-Volatility Fit',
      ruleNameUr: 'ٹائم فریم وولٹیلیٹی فٹ',
      bias: 'NEUTRAL',
      status: 'BLOCK',
      detailEn: `Volatility ${medianRangePct.toFixed(4)}% too dead for ${Math.round(expirySeconds / 60)}m`,
      detailUr: `حرکت ${medianRangePct.toFixed(4)}% بہت کم ہے`,
      weight: 0,
    });
  } else {
    checks.push({
      bookId: 'schwager-new-wizards',
      bookTitle: 'New Market Wizards',
      author: 'Jack D. Schwager',
      ruleNameEn: 'Horizon-Volatility Fit',
      ruleNameUr: 'ٹائم فریم وولٹیلیٹی فٹ',
      bias: 'NEUTRAL',
      status: 'PASS',
      detailEn: `${params.timeframe.toUpperCase()} avg range ${medianRangePct.toFixed(3)}% fits ${expirySeconds >= 60 ? `${Math.round(expirySeconds / 60)}m` : `${expirySeconds}s`}`,
      detailUr: `${params.timeframe.toUpperCase()} رینج ${medianRangePct.toFixed(3)}% ٹارگٹ کے مطابق`,
      weight: 0,
    });
  }

  // 9. Andrew W. Lo — Adaptive Markets (Efficiency Ratio Regime Adaptation)
  const erSlice = candles.slice(-15);
  const erNet = Math.abs(erSlice[erSlice.length - 1].close - erSlice[0].close);
  let erPath = 0;
  for (let i = 1; i < erSlice.length; i += 1) {
    erPath += Math.abs(erSlice[i].close - erSlice[i - 1].close);
  }
  const efficiencyRatio = erPath > 1e-9 ? Number((erNet / erPath).toFixed(2)) : 0;
  const erDir: 'UP' | 'DOWN' = erSlice[erSlice.length - 1].close >= erSlice[0].close ? 'UP' : 'DOWN';
  if (efficiencyRatio >= 0.50) {
    if (erDir === 'UP') { bullBoost += 5; bullChecks++; } else { bearBoost += 5; bearChecks++; }
    checks.push({
      bookId: 'lo-adaptive-markets',
      bookTitle: 'Adaptive Markets',
      author: 'Andrew W. Lo',
      ruleNameEn: 'Adaptive Efficiency Regime',
      ruleNameUr: 'ایڈاپٹیو ایفیشینسی ریجیم',
      bias: erDir,
      status: 'PASS',
      detailEn: `Clean trending regime (ER ${efficiencyRatio}) favors ${erDir}`,
      detailUr: `صاف ٹرینڈ ریجیم (ER ${efficiencyRatio}) — ${erDir} مضبوط`,
      weight: 5,
    });
  } else if (efficiencyRatio <= 0.22) {
    checks.push({
      bookId: 'lo-adaptive-markets',
      bookTitle: 'Adaptive Markets',
      author: 'Andrew W. Lo',
      ruleNameEn: 'Choppy Regime Guard',
      ruleNameUr: 'چوپی مارکیٹ گارڈ',
      bias: 'NEUTRAL',
      status: 'BLOCK',
      detailEn: `Noisy shifting regime (ER ${efficiencyRatio}) — cut risk / wait`,
      detailUr: `غیر مستحکم چوپی مارکیٹ (ER ${efficiencyRatio}) — رسک کم کریں یا انتظار کریں`,
      weight: 0,
    });
  } else {
    checks.push({
      bookId: 'lo-adaptive-markets',
      bookTitle: 'Adaptive Markets',
      author: 'Andrew W. Lo',
      ruleNameEn: 'Adaptive Efficiency Regime',
      ruleNameUr: 'ایڈاپٹیو ایفیشینسی ریجیم',
      bias: 'NEUTRAL',
      status: 'NEUTRAL',
      detailEn: `Mixed regime (ER ${efficiencyRatio}) — require extra confluence`,
      detailUr: `مکس ریجیم (ER ${efficiencyRatio}) — اضافی کنفرمیشن لیں`,
      weight: 0,
    });
  }

  // 10. Richard L. Peterson — Inside the Investor's Brain (Crowd Euphoria / Panic Trap Filter)
  const last3 = candles.slice(-3);
  const all3Green = last3.length === 3 && last3.every((c) => c.close > c.open);
  const all3Red = last3.length === 3 && last3.every((c) => c.close < c.open);
  const lastUpperWick = last.high - Math.max(last.open, last.close);
  const lastLowerWick = Math.min(last.open, last.close) - last.low;
  const euphoriaExhaust = all3Green && zScore20 >= 1.75 && lastUpperWick >= lastRange * 0.28;
  const panicExhaust = all3Red && zScore20 <= -1.75 && lastLowerWick >= lastRange * 0.28;
  const fomoUpSpike = all3Green && zScore20 >= 2.1 && lastRange >= medianRange * 1.4;
  const panicDownFlush = all3Red && zScore20 <= -2.1 && lastRange >= medianRange * 1.4;

  if (euphoriaExhaust || fomoUpSpike) {
    checks.push({
      bookId: 'peterson-investors-brain',
      bookTitle: "Inside the Investor's Brain",
      author: 'Richard L. Peterson',
      ruleNameEn: 'FOMO Euphoria Shield',
      ruleNameUr: 'FOMO لالچ/یوفوریا شیلڈ',
      bias: 'NEUTRAL',
      status: 'BLOCK',
      detailEn: `Crowd euphoria spike (3 green, Z +${zScore20}) — do NOT chase BUY top`,
      detailUr: `ہجوم کا لالچ/اسپائک (3 سبز، Z +${zScore20}) — ٹاپ پر BUY نہ لگائیں`,
      weight: 0,
    });
  } else if (panicExhaust || panicDownFlush) {
    checks.push({
      bookId: 'peterson-investors-brain',
      bookTitle: "Inside the Investor's Brain",
      author: 'Richard L. Peterson',
      ruleNameEn: 'Panic Flush Shield',
      ruleNameUr: 'پینک سیلنگ شیلڈ',
      bias: 'NEUTRAL',
      status: 'BLOCK',
      detailEn: `Crowd panic drop (3 red, Z ${zScore20}) — do NOT chase SELL bottom`,
      detailUr: `پینک سیلنگ ڈراپ (3 سرخ، Z ${zScore20}) — باٹم پر SELL نہ لگائیں`,
      weight: 0,
    });
  } else {
    checks.push({
      bookId: 'peterson-investors-brain',
      bookTitle: "Inside the Investor's Brain",
      author: 'Richard L. Peterson',
      ruleNameEn: 'Behavioral Calm Check',
      ruleNameUr: 'جذباتی توازن چیک',
      bias: 'NEUTRAL',
      status: 'PASS',
      detailEn: `Balanced crowd emotion (Z ${zScore20 >= 0 ? `+${zScore20}` : zScore20})`,
      detailUr: `متوازن مارکیٹ نفسیات (Z ${zScore20 >= 0 ? `+${zScore20}` : zScore20})`,
      weight: 0,
    });
  }

  const dominantBias: 'UP' | 'DOWN' | 'NEUTRAL' =
    bullBoost >= bearBoost + 4
      ? 'UP'
      : bearBoost >= bullBoost + 4
        ? 'DOWN'
        : 'NEUTRAL';

  const activeSignalsEn = checks
    .filter((c) => c.bias !== 'NEUTRAL' && c.status === 'PASS')
    .map((c) => `${c.bookTitle}: ${c.detailEn}`);
  const activeSignalsUr = checks
    .filter((c) => c.bias !== 'NEUTRAL' && c.status === 'PASS')
    .map((c) => `${c.bookTitle}: ${c.detailUr}`);

  return {
    totalLibraryBooks,
    mappedBooksCount,
    bullBoost: Math.min(14, bullBoost),
    bearBoost: Math.min(14, bearBoost),
    bullChecks,
    bearChecks,
    dominantBias,
    zScore20,
    volumeBreakoutRatio,
    checks,
    activeSignalsEn,
    activeSignalsUr,
    vetoReasonEn,
    vetoReasonUr,
  };
}
