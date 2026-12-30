import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateLivePattern } from './patternEngine';
import type { TechnicalSummary, TradeRecord } from '../types/trading';

function makeTechnical(overrides: Partial<TechnicalSummary> = {}): TechnicalSummary {
  return {
    currentPrice: 1.084,
    priceChangePct: 0.12,
    rsi14: 50,
    ema9: 1.084,
    ema21: 1.0835,
    ema50: 1.083,
    macdLine: 0.0002,
    macdSignal: 0.0001,
    macdHistogram: 0.0001,
    bollingerUpper: 1.086,
    bollingerMiddle: 1.084,
    bollingerLower: 1.082,
    stochasticK: 55,
    stochasticD: 50,
    supportLevel: 1.082,
    resistanceLevel: 1.086,
    trend: 'SIDEWAYS',
    patterns: [],
    ...overrides,
  };
}

test('evaluateLivePattern outputs UP when Bullish Engulfing aligns with uptrend and support', () => {
  const tech = makeTechnical({
    currentPrice: 1.0824,
    trend: 'UPTREND',
    rsi14: 32,
    macdHistogram: 0.0003,
    patterns: [
      {
        name: 'Bullish Engulfing',
        nameUr: 'بلش اینگلفنگ',
        bias: 'BULLISH',
        bookReference: 'Steve Nison',
        strength: 86,
      },
    ],
  });

  const result = evaluateLivePattern(tech, 'EUR/USD', '1m', []);
  assert.ok(result);
  assert.equal(result.direction, 'UP');
  assert.ok(result.confidence >= 75);
  assert.equal(result.patternName, 'Bullish Engulfing');
});

test('evaluateLivePattern outputs DOWN when Shooting Star aligns with downtrend and resistance', () => {
  const tech = makeTechnical({
    currentPrice: 1.0858,
    trend: 'DOWNTREND',
    rsi14: 72,
    macdHistogram: -0.0004,
    patterns: [
      {
        name: 'Shooting Star / Bearish Pin Bar',
        nameUr: 'شوٹنگ سٹار',
        bias: 'BEARISH',
        bookReference: 'Al Brooks',
        strength: 80,
      },
    ],
  });

  const result = evaluateLivePattern(tech, 'EUR/USD', '5m', [], 300);
  assert.ok(result);
  assert.equal(result.direction, 'DOWN');
  assert.equal(result.suggestedExpiry, '5m');
});

test('evaluateLivePattern forecasts next 5s move using live micro-tick impulse and candle orderflow', () => {
  const tech = makeTechnical({
    currentPrice: 1.0848,
    trend: 'UPTREND',
    rsi14: 58,
    macdHistogram: 0.0002,
    patterns: [
      {
        name: 'Bullish Trend Bar',
        nameUr: 'مضبوط بلش ٹرینڈ بار',
        bias: 'BULLISH',
        bookReference: 'Al Brooks',
        strength: 78,
      },
    ],
  });

  const now = Date.now();
  const risingTicks = [
    { timeMs: now - 5000, price: 1.0841 },
    { timeMs: now - 4000, price: 1.0843 },
    { timeMs: now - 3000, price: 1.0845 },
    { timeMs: now - 2000, price: 1.0847 },
    { timeMs: now - 1000, price: 1.0848 },
  ];

  const result = evaluateLivePattern(tech, 'EUR/USD', '1m', [], 5, risingTicks);
  assert.ok(result);
  assert.equal(result.direction, 'UP');
  assert.equal(result.suggestedExpiry, '5s');
  assert.equal(result.horizonType, 'scalp');
  assert.equal(result.confirmed, true);
  assert.match(result.headlineEn, /NEXT 5S: UP/i);
  assert.match(result.headlineUr, /5 سیکنڈ/);
});

test('evaluateLivePattern tightens to SKIP after consecutive losses on weak edge', () => {
  const now = Date.now();
  const losses: TradeRecord[] = [
    {
      id: 'l1',
      asset: 'EUR/USD',
      symbol: 'EURUSDT',
      timeframe: '1m',
      direction: 'UP',
      stake: 50,
      payoutRate: 0.89,
      entryPrice: 1.084,
      exitPrice: 1.083,
      entryTime: now - 1000,
      expirySeconds: 60,
      expiryTime: now - 500,
      outcome: 'LOSS',
      profitLoss: -50,
      patternName: 'Pullback',
      confidence: 70,
      sourceMode: 'live-chart',
    },
    {
      id: 'l2',
      asset: 'EUR/USD',
      symbol: 'EURUSDT',
      timeframe: '1m',
      direction: 'UP',
      stake: 50,
      payoutRate: 0.89,
      entryPrice: 1.084,
      exitPrice: 1.083,
      entryTime: now - 5000,
      expirySeconds: 60,
      expiryTime: now - 4000,
      outcome: 'LOSS',
      profitLoss: -50,
      patternName: 'Pullback',
      confidence: 70,
      sourceMode: 'live-chart',
    },
  ];

  const weakBull = makeTechnical({
    trend: 'UPTREND',
    rsi14: 52,
    patterns: [
      {
        name: 'Consolidation Bar',
        nameUr: 'سائیڈ ویز کینڈل',
        bias: 'NEUTRAL',
        bookReference: 'Mark Douglas',
        strength: 52,
      },
    ],
  });

  const result = evaluateLivePattern(weakBull, 'EUR/USD', '1m', losses);
  assert.ok(result);
  assert.equal(result.direction, 'SKIP');
  assert.equal(result.consecutiveLosses, 2);
});

test('evaluateLivePattern boosts proven winning patterns from journal experience memory', () => {
  const now = Date.now();
  const wins: TradeRecord[] = [
    {
      id: 'w1',
      asset: 'EUR/USD',
      symbol: 'EURUSDT',
      timeframe: '1m',
      direction: 'UP',
      stake: 50,
      payoutRate: 0.89,
      entryPrice: 1.082,
      exitPrice: 1.083,
      entryTime: now - 1000,
      expirySeconds: 60,
      expiryTime: now - 500,
      outcome: 'PROFIT',
      profitLoss: 44.5,
      patternName: 'Bullish Engulfing',
      confidence: 82,
      sourceMode: 'live-chart',
    },
    {
      id: 'w2',
      asset: 'EUR/USD',
      symbol: 'EURUSDT',
      timeframe: '1m',
      direction: 'UP',
      stake: 50,
      payoutRate: 0.89,
      entryPrice: 1.081,
      exitPrice: 1.082,
      entryTime: now - 5000,
      expirySeconds: 60,
      expiryTime: now - 4000,
      outcome: 'PROFIT',
      profitLoss: 44.5,
      patternName: 'Bullish Engulfing',
      confidence: 80,
      sourceMode: 'live-chart',
    },
  ];

  const tech = makeTechnical({
    trend: 'UPTREND',
    structureBias: 'BULLISH',
    volumeRatio: 1.4,
    rsi14: 58,
    macdHistogram: 0.0002,
    patterns: [
      {
        name: 'Bullish Engulfing',
        nameUr: 'بلش اینگلفنگ',
        bias: 'BULLISH',
        bookReference: 'Steve Nison',
        strength: 86,
      },
    ],
  });

  const baseline = evaluateLivePattern(tech, 'EUR/USD', '1m', []);
  const learned = evaluateLivePattern(tech, 'EUR/USD', '1m', wins);
  assert.ok(baseline && learned);
  assert.equal(learned.direction, 'UP');
  assert.ok(learned.confidence >= baseline.confidence);
  assert.match(learned.experienceNoteEn, /won 2\/2/i);
  assert.ok(learned.factorsAligned.length >= 2);
});

test('evaluateLivePattern integrates 1H higher-timeframe trend alignment into confluence checks', () => {
  const tech = makeTechnical({
    trend: 'UPTREND',
    rsi14: 58,
    macdHistogram: 0.0002,
    patterns: [
      {
        name: 'Bullish Trend Bar',
        nameUr: 'مضبوط بلش ٹرینڈ بار',
        bias: 'BULLISH',
        bookReference: 'Al Brooks',
        strength: 76,
      },
    ],
  });

  const withoutHtf = evaluateLivePattern(tech, 'AUD/CHF (OTC)', '1m', [], 60, [], [], 'SIDEWAYS');
  const withHtf = evaluateLivePattern(tech, 'AUD/CHF (OTC)', '1m', [], 60, [], [], 'UPTREND');
  assert.ok(withoutHtf && withHtf);
  assert.equal(withHtf.direction, 'UP');
  assert.equal(withHtf.htfTrend, 'UPTREND');
  assert.ok(withHtf.checksPassed > withoutHtf.checksPassed);
  assert.ok(withHtf.factorsAligned.some((f) => /1H HTF Uptrend/i.test(f)));
});

test('QUOTEX_ASSETS catalog includes NZD/USD, AUD/CHF, USD/IDR, USD/PKR and computes exact FX cross rates', async () => {
  const { QUOTEX_ASSETS } = await import('../data/assets');
  const { computeLiveCrossRate } = await import('./marketFeed');

  const symbols = new Set(QUOTEX_ASSETS.map((a) => a.symbol));
  assert.ok(symbols.has('NZDUSD_OTC'));
  assert.ok(symbols.has('AUDCHF_OTC'));
  assert.ok(symbols.has('USDIDR_OTC'));
  assert.ok(symbols.has('USDPKR_OTC'));
  assert.ok(symbols.has('USDCUSDT'));
  assert.ok(QUOTEX_ASSETS.length >= 55);

  const mockUsdRates = { NZD: 1.68, AUD: 1.52, CHF: 0.88, IDR: 15850, PKR: 278.5 };
  const audChf = computeLiveCrossRate(mockUsdRates, 'AUD', 'CHF');
  const nzdUsd = computeLiveCrossRate(mockUsdRates, 'NZD', 'USD');
  const usdIdr = computeLiveCrossRate(mockUsdRates, 'USD', 'IDR');
  assert.ok(audChf && Math.abs(audChf - 0.88 / 1.52) < 1e-6);
  assert.ok(nzdUsd && Math.abs(nzdUsd - 1 / 1.68) < 1e-6);
  assert.equal(usdIdr, 15850);
});

test('evaluateLivePattern blocks trap SELL into extreme oversold RSI at Support', () => {
  const trapTech = makeTechnical({
    currentPrice: 0.5596,
    supportLevel: 0.5595,
    resistanceLevel: 0.564,
    bollingerLower: 0.5598,
    bollingerUpper: 0.5638,
    trend: 'DOWNTREND',
    rsi14: 17.5,
    macdHistogram: -0.0004,
    patterns: [
      {
        name: 'Three Black Crows',
        nameUr: 'تھری بلیک کروز',
        bias: 'BEARISH',
        bookReference: 'Steve Nison',
        strength: 88,
      },
    ],
  });

  const result = evaluateLivePattern(trapTech, 'AUD/CHF (OTC)', '1m', [], 60, [], [], 'DOWNTREND');
  assert.ok(result);
  assert.equal(result.direction, 'SKIP');
  assert.equal(result.confirmed, false);
  assert.match(result.reasonEn, /oversold/i);
});

test('evaluateLivePattern blocks trap BUY into extreme overbought RSI at Resistance', () => {
  const trapTech = makeTechnical({
    currentPrice: 1.0859,
    supportLevel: 1.081,
    resistanceLevel: 1.086,
    bollingerLower: 1.0812,
    bollingerUpper: 1.0858,
    trend: 'UPTREND',
    rsi14: 78.5,
    macdHistogram: 0.0005,
    patterns: [
      {
        name: 'Three White Soldiers',
        nameUr: 'تھری وائٹ سولجرز',
        bias: 'BULLISH',
        bookReference: 'Steve Nison',
        strength: 88,
      },
    ],
  });

  const result = evaluateLivePattern(trapTech, 'EUR/USD', '1m', [], 60, [], [], 'UPTREND');
  assert.ok(result);
  assert.equal(result.direction, 'SKIP');
  assert.equal(result.confirmed, false);
  assert.match(result.reasonEn, /overbought/i);
  assert.equal(result.tradeVerdictStatus, 'WRONG_TRADE');
  assert.ok((result.wrongTradeRiskPct ?? 0) >= 74);
  assert.ok(result.nextCandleForecastEn && result.nextCandleForecastUr);
});

test('evaluateLivePattern propagates Bulkowski bookAccuracyPct, TAKE_TRADE status, low risk %, and next-candle forecasts on confirmed setup', () => {
  const tech = makeTechnical({
    currentPrice: 1.0825,
    trend: 'UPTREND',
    structureBias: 'BULLISH',
    rsi14: 33,
    macdHistogram: 0.0004,
    volumeRatio: 1.35,
    patterns: [
      {
        name: 'Bullish Three-Line Strike',
        nameUr: 'بلش تھری لائن اسٹرائیک (84%)',
        bias: 'BULLISH',
        bookReference: 'Thomas Bulkowski (84% Reversal)',
        strength: 92,
        bookAccuracyPct: 84,
        nextCandleEn: 'Bulkowski #1 pattern (84%): next candle strongly favors UP reversal.',
        nextCandleUr: 'بلکوسکی #1 پیٹرن (84%): اگلی کینڈل اوپر (UP) جانے کے مضبوط آثار۔',
      },
    ],
  });

  const result = evaluateLivePattern(tech, 'EUR/USD', '1m', [], 60, [], [], 'UPTREND');
  assert.ok(result);
  assert.equal(result.direction, 'UP');
  assert.equal(result.confirmed, true);
  assert.equal(result.tradeVerdictStatus, 'TAKE_TRADE');
  assert.equal(result.bookAccuracyPct, 84);
  assert.ok((result.wrongTradeRiskPct ?? 100) <= 22);
  assert.match(result.nextCandleForecastEn ?? '', /84%/);
  assert.match(result.nextCandleForecastUr ?? '', /84%/);
});

test('evaluateLivePattern enforces 5-timeframe (1D/1H/5m/2m/1m) matrix alignment and blocks counter-matrix entries', async () => {
  const { analyzeMultiTimeframeMatrix } = await import('./tradingBrain');
  const buildSeries = (dir: 'UP' | 'DOWN') => {
    let p = dir === 'UP' ? 100 : 140;
    return Array.from({ length: 38 }, (_, i) => {
      const open = p;
      const close = p + (dir === 'UP' ? 0.45 : -0.45);
      p = close;
      return {
        time: 1_700_000_000 + i * 60,
        open,
        high: Math.max(open, close) + 0.12,
        low: Math.min(open, close) - 0.12,
        close,
        volume: 150,
      };
    });
  };
  const up = buildSeries('UP');
  const down = buildSeries('DOWN');

  const tech = makeTechnical({
    currentPrice: 1.0825,
    trend: 'UPTREND',
    structureBias: 'BULLISH',
    rsi14: 33,
    macdHistogram: 0.0004,
    volumeRatio: 1.35,
    patterns: [
      {
        name: 'Bullish Engulfing',
        nameUr: 'بلش اینگلفنگ',
        bias: 'BULLISH',
        bookReference: 'Steve Nison',
        strength: 86,
      },
    ],
  });

  const conflictMatrix = analyzeMultiTimeframeMatrix({
    '1d': down,
    '1h': down,
    '5m': up,
    '2m': up,
    '1m': up,
  });
  // Forex Real strictly enforces 1D/1H/5m/2m/1m matrix alignment
  const blocked = evaluateLivePattern(tech, 'USD/CAD', '1m', [], 60, [], [], 'UPTREND', conflictMatrix, null, Date.now(), undefined, {
    operatingMode: 'forex',
  });
  assert.ok(blocked);
  assert.equal(blocked.direction, 'SKIP');
  assert.equal(blocked.confirmed, false);
  assert.ok(blocked.mtfMatrix);

  // Streamlined Quotex OTC is NOT blocked by conflicting 1D/1H macro charts on 1m binary entries
  const otcUnblocked = evaluateLivePattern(tech, 'USD/CAD (OTC)', '1m', [], 60, [], [], 'UPTREND', conflictMatrix, null, Date.now(), undefined, {
    operatingMode: 'otc',
  });
  assert.ok(otcUnblocked);
  assert.equal(otcUnblocked.direction, 'UP');
  assert.equal(otcUnblocked.confirmed, true);

  const alignedMatrix = analyzeMultiTimeframeMatrix({
    '1d': up,
    '1h': up,
    '5m': up,
    '2m': up,
    '1m': up,
  });
  const allowed = evaluateLivePattern(tech, 'USD/CAD', '1m', [], 60, [], [], 'UPTREND', alignedMatrix, null, Date.now(), undefined, {
    operatingMode: 'forex',
  });
  assert.ok(allowed);
  assert.equal(allowed.direction, 'UP');
  assert.equal(allowed.confirmed, true);
  assert.ok(allowed.factorsAligned.some((f) => /5-TF Matrix UP/i.test(f)));
});

test('evaluateLivePattern emits 5-20s preAlert heads-up on forming setup before final candle lock', () => {
  const tech = makeTechnical({
    currentPrice: 94150,
    trend: 'UPTREND',
    structureBias: 'NEUTRAL',
    rsi14: 58,
    macdHistogram: 0.0002,
    patterns: [
      {
        name: 'EMA Pullback',
        nameUr: 'ای ایم اے پل بیک',
        bias: 'BULLISH',
        bookReference: 'Al Brooks',
        strength: 66,
      },
    ],
  });

  const forming = evaluateLivePattern(tech, 'BTC/USD (OTC)', '1m', [], 60, [], [], 'UPTREND');
  assert.ok(forming);
  if (forming.preAlert) {
    assert.equal(forming.preAlert.direction, 'UP');
    assert.ok(forming.preAlert.leadSeconds >= 5 && forming.preAlert.leadSeconds <= 20);
    assert.match(forming.preAlert.headlineEn, /BTC\/USD \(OTC\)/);
  }
});

test('evaluateLivePattern confirms fast 5s/15s scalps and neutral 1D/1H MTF matrix setups without endless WAIT', async () => {
  const { analyzeMultiTimeframeMatrix } = await import('./tradingBrain');
  const flatSeries = Array.from({ length: 38 }, (_, i) => ({
    time: 1_700_000_000 + i * 60,
    open: 1.084 + (i % 2 === 0 ? 0.0001 : -0.0001),
    high: 1.0845,
    low: 1.0836,
    close: 1.084 + (i % 2 === 0 ? -0.00005 : 0.00005),
    volume: 100,
  }));
  const neutralMatrix = analyzeMultiTimeframeMatrix({
    '1d': flatSeries,
    '1h': flatSeries,
    '5m': flatSeries,
    '2m': flatSeries,
    '1m': flatSeries,
  });

  const scalpTech = makeTechnical({
    currentPrice: 1.0845,
    trend: 'UPTREND',
    structureBias: 'BULLISH',
    rsi14: 58,
    macdHistogram: 0.00025,
    volumeRatio: 1.25,
    patterns: [
      {
        name: 'Bullish Engulfing',
        nameUr: 'بلش اینگلفنگ',
        bias: 'BULLISH',
        bookReference: 'Steve Nison',
        strength: 82,
      },
    ],
  });

  const now = Date.now();
  const fastTicks = [
    { timeMs: now - 4000, price: 1.0840 },
    { timeMs: now - 3000, price: 1.0842 },
    { timeMs: now - 2000, price: 1.0843 },
    { timeMs: now - 1000, price: 1.0845 },
  ];

  const scalpResult = evaluateLivePattern(
    scalpTech,
    'EUR/USD',
    '1m',
    [],
    15,
    fastTicks,
    [],
    'SIDEWAYS',
    neutralMatrix
  );
  assert.ok(scalpResult);
  assert.equal(scalpResult.direction, 'UP');
  assert.equal(scalpResult.confirmed, true);

  const stdResult = evaluateLivePattern(
    scalpTech,
    'EUR/USD',
    '1m',
    [],
    60,
    fastTicks,
    [],
    'SIDEWAYS',
    neutralMatrix
  );
  assert.ok(stdResult);
  assert.equal(stdResult.direction, 'UP');
  assert.equal(stdResult.confirmed, true);
});

test('evaluateLivePattern integrates Check 9 News Brain bias and blocks counter-news trades on HIGH impact macro catalysts', async () => {
  const { computeMultiSourceConsensus } = await import('./marketIntelligence');
  const tech = makeTechnical({
    currentPrice: 3720,
    trend: 'UPTREND',
    structureBias: 'BULLISH',
    rsi14: 44,
    macdHistogram: 0.4,
    volumeRatio: 1.3,
    patterns: [
      {
        name: 'Bullish Engulfing',
        nameUr: 'بلش اینگلفنگ',
        bias: 'BULLISH',
        bookReference: 'Steve Nison',
        strength: 86,
      },
    ],
  });

  const hawkishGoldBlock = computeMultiSourceConsensus({
    symbol: 'PAXGUSDT',
    displayName: 'XAU/USD (Gold)',
    sources: [
      { source: 'Binance Futures', category: 'exchange', status: 'live', bias: 'DOWN', metricText: '-0.8%' },
    ],
    orderbookBuyPct: 45,
    sentimentValue: 38,
    sentimentLabel: 'Fear (38)',
    newsBias: 'DOWN',
    newsEvents: [
      {
        title: 'Gold slides after hotter US CPI and hawkish Fed rate outlook',
        publisher: 'Reuters',
        impact: 'HIGH',
        bias: 'DOWN',
      },
    ],
    analystVerdictEn: 'News Brain: Bearish News Catalyst (-2.4) for XAU/USD (Gold).',
    analystVerdictUr: 'نیوز برین: منفی خبریں موجود ہیں (DOWN)۔',
    citations: [],
  });

  const blocked = evaluateLivePattern(
    tech,
    'XAU/USD (Gold)',
    '1m',
    [],
    60,
    [],
    [],
    'UPTREND',
    null,
    hawkishGoldBlock
  );
  assert.ok(blocked);
  assert.equal(blocked.direction, 'SKIP');
  assert.equal(blocked.confirmed, false);
  assert.equal(blocked.tradeVerdictStatus, 'WRONG_TRADE');
  assert.match(blocked.reasonEn, /News Brain/i);

  const bullishGoldConfirm = computeMultiSourceConsensus({
    symbol: 'PAXGUSDT',
    displayName: 'XAU/USD (Gold)',
    sources: [
      { source: 'Binance Futures', category: 'exchange', status: 'live', bias: 'UP', metricText: '+0.9%' },
    ],
    orderbookBuyPct: 62,
    sentimentValue: 64,
    sentimentLabel: 'Greed (64)',
    newsBias: 'UP',
    newsEvents: [
      {
        title: 'Gold surges on Fed rate cut bets and weaker dollar',
        publisher: 'Bloomberg',
        impact: 'HIGH',
        bias: 'UP',
      },
    ],
    citations: [],
  });

  const allowed = evaluateLivePattern(
    tech,
    'XAU/USD (Gold)',
    '1m',
    [],
    60,
    [],
    [],
    'UPTREND',
    null,
    bullishGoldConfirm
  );
  assert.ok(allowed);
  assert.equal(allowed.direction, 'UP');
  assert.equal(allowed.confirmed, true);
  assert.ok(allowed.factorsAligned.some((f) => /News Brain UP/i.test(f)));
});

test('evaluateLivePattern refuses to invert falling downtrend into UP signal merely on low RSI without bullish confirmation', () => {
  const fallingTech = makeTechnical({
    currentPrice: 1.0821,
    supportLevel: 1.082,
    resistanceLevel: 1.087,
    bollingerLower: 1.0822,
    bollingerUpper: 1.0868,
    trend: 'DOWNTREND',
    structureBias: 'BEARISH',
    rsi14: 30,
    stochasticK: 18,
    stochasticD: 22,
    macdHistogram: -0.0003,
    patterns: [
      {
        name: 'Consolidation Bar',
        nameUr: 'کنسولیڈیشن بار',
        bias: 'NEUTRAL',
        bookReference: 'Al Brooks',
        strength: 55,
      },
    ],
  });

  const res = evaluateLivePattern(
    fallingTech,
    'EUR/USD',
    '1m',
    [],
    60,
    [],
    [],
    'DOWNTREND',
    null,
    null,
    Date.UTC(2026, 2, 18, 13, 0, 0)
  );
  assert.ok(res);
  assert.notEqual(res.direction, 'UP');
  assert.equal(res.confirmed, false);
});

test('evaluateLivePattern populates recommendedMinutes, targetWindowEn/Ur, exitRuleEn/Ur, and sessionContext', () => {
  const bullTech = makeTechnical({
    currentPrice: 3015.5,
    trend: 'UPTREND',
    structureBias: 'BULLISH',
    rsi14: 58,
    macdHistogram: 0.35,
    volumeRatio: 1.35,
    patterns: [
      {
        name: 'Bullish Engulfing',
        nameUr: 'بلش اینگلفنگ',
        bias: 'BULLISH',
        bookReference: 'Steve Nison',
        strength: 86,
      },
    ],
  });

  const res = evaluateLivePattern(
    bullTech,
    'XAU/USD (Gold)',
    '5m',
    [],
    300,
    [],
    [],
    'UPTREND',
    null,
    null,
    Date.UTC(2026, 2, 18, 13, 15, 0)
  );
  assert.ok(res);
  assert.equal(res.direction, 'UP');
  assert.equal(res.recommendedMinutes, 5);
  assert.equal(res.recommendedDurationEn, '5 minutes');
  assert.match(res.targetWindowEn ?? '', /Target ↑/);
  assert.match(res.exitRuleEn ?? '', /TAKE UP/i);
  assert.match(res.exitRuleEn ?? '', /END trade/i);
  assert.equal(res.sessionContext?.sessionId, 'LONDON_NY_OVERLAP');
  assert.ok(res.projectedPktWindow && /PKT/.test(res.projectedPktWindow));
  assert.ok(res.projectedMoveEn && /\+/.test(res.projectedMoveEn));
  assert.match(res.targetWindowEn ?? '', /PKT/);
});

test('evaluateLivePattern blocks UP signal when last two closed bars are decisively red (2-bar opposing momentum guard)', () => {
  const tech = makeTechnical({
    currentPrice: 1.084,
    trend: 'UPTREND',
    structureBias: 'BULLISH',
    rsi14: 48,
    macdHistogram: 0.0001,
    volumeRatio: 1.25,
    patterns: [
      {
        name: 'Bullish Engulfing',
        nameUr: 'بلش اینگلفنگ',
        bias: 'BULLISH',
        bookReference: 'Steve Nison',
        strength: 85,
      },
    ],
  });

  const twoRedClosedCandles = Array.from({ length: 12 }, (_, i) => {
    const base = 1.085 - i * 0.0002;
    return {
      time: 1_700_000_000 + i * 60,
      open: base,
      high: base + 0.0001,
      low: base - 0.0004,
      close: base - 0.0003,
      volume: 150,
    };
  });

  const res = evaluateLivePattern(
    tech,
    'EUR/USD',
    '1m',
    [],
    60,
    [],
    twoRedClosedCandles,
    'UPTREND',
    null,
    null,
    Date.UTC(2026, 2, 18, 13, 15, 0)
  );
  assert.ok(res);
  assert.equal(res.direction, 'SKIP');
  assert.equal(res.confirmed, false);
  assert.match(res.reasonEn, /last 2 closed candles/i);
});

test('detectLowerTfReversalOpposition blocks SELL on 1m bullish engulfing/sweep and blocks BUY on 1m bearish sweep', async () => {
  const { detectLowerTfReversalOpposition } = await import('./patternEngine');

  const bullSweepBars = [
    { time: 1000, open: 1.2772, high: 1.2773, low: 1.2768, close: 1.2769, volume: 100 },
    { time: 1060, open: 1.2769, high: 1.2770, low: 1.2766, close: 1.2767, volume: 120 },
    // Bullish engulfing sweeping 1.27655 low and closing strongly UP
    { time: 1120, open: 1.2767, high: 1.2772, low: 1.27655, close: 1.2771, volume: 220 },
  ];
  const sellGuard = detectLowerTfReversalOpposition(bullSweepBars, false);
  assert.equal(sellGuard.blocked, true);
  assert.match(sellGuard.reasonEn, /bullish engulfing|liquidity sweep/i);

  const bearSweepPinBars = [
    { time: 1000, open: 1.2765, high: 1.2768, low: 1.2764, close: 1.2767, volume: 100 },
    { time: 1060, open: 1.2767, high: 1.2770, low: 1.2766, close: 1.2769, volume: 110 },
    // Upper-wick liquidity sweep pin bar snapping DOWN
    { time: 1120, open: 1.27695, high: 1.2776, low: 1.2768, close: 1.27685, volume: 210 },
  ];
  const buyGuard = detectLowerTfReversalOpposition(bearSweepPinBars, true);
  assert.equal(buyGuard.blocked, true);
  assert.match(buyGuard.reasonEn, /upper-wick liquidity sweep/i);
});

test('evaluateLivePattern vetoes SELL at 9% of 30d macro floor and blocks 5m SELL when 1m snaps UP', () => {
  const tech = makeTechnical({
    currentPrice: 1.2770,
    supportLevel: 1.2765,
    resistanceLevel: 1.2810,
    bollingerLower: 1.2762,
    bollingerUpper: 1.2805,
    trend: 'DOWNTREND',
    structureBias: 'BEARISH',
    rsi14: 44,
    macdHistogram: -0.0002,
    volumeRatio: 1.2,
    patterns: [
      {
        name: 'Bearish Marubozu',
        nameUr: 'بیرش ماروبوزو',
        bias: 'BEARISH',
        bookReference: 'Steve Nison',
        strength: 82,
      },
    ],
  });

  // 1) 30d macro floor (9% of range) vetoes exhaustion SELL
  const floorRes = evaluateLivePattern(
    tech,
    'GBP/USD',
    '5m',
    [],
    300,
    [],
    [],
    'DOWNTREND',
    {
      snapshots: [],
      macroBias: 'DOWNTREND',
      macro1mBias: 'DOWNTREND',
      macro1mRangePct: 9,
      intradayBias: 'DOWN',
      bullishCount: 0,
      bearishCount: 3,
      neutralCount: 2,
      alignedDirection: 'DOWN',
      alignmentScore: 60,
      conflictReasonEn: null,
      conflictReasonUr: null,
    },
    null,
    Date.UTC(2026, 11, 18, 21, 20, 0)
  );
  assert.ok(floorRes);
  assert.equal(floorRes.direction, 'SKIP');
  assert.equal(floorRes.confirmed, false);
  assert.equal(floorRes.tradeVerdictStatus, 'WRONG_TRADE');

  // 2) Live 1m bullish sweep opposes 5m SELL even without floor
  const sweep1m = [
    { time: 1000, open: 1.2773, high: 1.2774, low: 1.2768, close: 1.2769, volume: 100 },
    { time: 1060, open: 1.2769, high: 1.2770, low: 1.2766, close: 1.2767, volume: 120 },
    { time: 1120, open: 1.2767, high: 1.2772, low: 1.27655, close: 1.2771, volume: 220 },
  ];
  const revRes = evaluateLivePattern(
    tech,
    'GBP/USD',
    '5m',
    [],
    300,
    [],
    [],
    'DOWNTREND',
    null,
    null,
    Date.UTC(2026, 11, 18, 21, 20, 0),
    undefined,
    { lowerTfCandles: sweep1m }
  );
  assert.ok(revRes);
  assert.equal(revRes.direction, 'SKIP');
  assert.equal(revRes.confirmed, false);
  assert.match(revRes.reasonEn, /1m Reversal Guard/i);
});

test('formatPktChartTime formats UTC timestamps strictly in PKT (UTC+5) 12-hour AM/PM', async () => {
  const { formatPktChartTime } = await import('../components/CandlestickChart');
  // 21:13 UTC => 02:13 AM PKT (next day)
  assert.equal(formatPktChartTime(Date.UTC(2026, 11, 18, 21, 13, 0), '1m', false), '2:13 AM');
  // 21:41 UTC => 02:41 AM PKT (next day)
  assert.equal(formatPktChartTime(Date.UTC(2026, 11, 18, 21, 41, 0), '5m', false), '2:41 AM');
  // 19:00 UTC => 12:00 AM PKT (midnight edge case)
  assert.equal(formatPktChartTime(Date.UTC(2026, 11, 18, 19, 0, 0), '1m', false), '12:00 AM');
  // 07:30 UTC => 12:30 PM PKT (noon edge case)
  assert.equal(formatPktChartTime(Date.UTC(2026, 11, 18, 7, 30, 0), '1m', false), '12:30 PM');
});

test('SKIP outcome never emits misleading directional next-candle UP/DOWN forecast text', () => {
  const tech = makeTechnical({
    currentPrice: 1.277,
    ema9: 1.2775,
    ema21: 1.2782,
    ema50: 1.279,
    rsi14: 19,
    macdHistogram: -0.0002,
    bollingerUpper: 1.2795,
    bollingerMiddle: 1.278,
    bollingerLower: 1.2768,
    atr14: 0.0007,
    supportLevel: 1.2769,
    resistanceLevel: 1.2796,
    trend: 'DOWNTREND',
    patterns: [
      {
        name: 'Bearish Engulfing',
        nameUr: 'بیرش اینگلفنگ',
        bias: 'BEARISH',
        bookReference: 'Bulkowski',
        strength: 72,
        nextCandleEn: 'Bearish Engulfing: next 1m candle favors DOWN',
        nextCandleUr: 'بیرش اینگلفنگ: اگلی 1 منٹ کینڈل ڈاؤن جائے گی',
      },
    ],
  });
  const res = evaluateLivePattern(
    tech,
    'GBP/USD (OTC)',
    '1m',
    [],
    60,
    [],
    [],
    'DOWNTREND',
    null,
    null,
    Date.UTC(2026, 11, 18, 21, 20, 0),
    undefined,
    { operatingMode: 'otc' }
  );
  assert.ok(res);
  assert.equal(res.direction, 'SKIP');
  assert.match(res.nextCandleForecastEn ?? '', /^WAIT/i);
  assert.doesNotMatch(res.nextCandleForecastEn ?? '', /favors\s+(UP|DOWN)/i);
  assert.match(res.nextCandleForecastUr ?? '', /^انتظار/);
});
