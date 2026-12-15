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
