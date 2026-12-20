import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRobustTrimmedAtr,
  evaluateLivePattern,
  getRealisticMaxTp1Pct,
  type LivePatternReadout,
} from './patternEngine';
import {
  advanceTradeCycle,
  createInitialTradeCycle,
  lockGeminiSignalCycle,
} from './tradeCycle';
import type {
  AISignal,
  Candle,
  MarketIntelligenceReport,
  TechnicalSummary,
} from '../types/trading';

function makeEthCandlesWithFreakCrash(): Candle[] {
  const baseTime = 1_700_000_000;
  const candles: Candle[] = [];
  for (let i = 0; i < 20; i++) {
    const base = 1542 + (i % 4) * 0.6;
    candles.push({
      time: baseTime + i * 900,
      open: base,
      high: base + 3.2,
      low: base - 2.1,
      close: base + 1.1,
      volume: 100,
    });
  }
  // Insert single freak crash candle similar to IMG_4837 ($1582 -> $1514 = $68 wick)
  candles[8] = {
    time: baseTime + 8 * 900,
    open: 1560,
    high: 1582.45,
    low: 1514.14,
    close: 1538,
    volume: 950,
  };
  return candles;
}

function makeTech(overrides: Partial<TechnicalSummary> = {}): TechnicalSummary {
  return {
    currentPrice: 1544.19,
    priceChangePct: -0.2,
    rsi14: 48,
    ema9: 1543,
    ema21: 1545,
    ema50: 1549,
    macdLine: -0.8,
    macdSignal: -0.5,
    macdHistogram: -0.3,
    bollingerUpper: 1556,
    bollingerMiddle: 1546,
    bollingerLower: 1534,
    stochasticK: 42,
    stochasticD: 45,
    supportLevel: 1532,
    resistanceLevel: 1556,
    atr14: 16.5,
    trend: 'DOWNTREND',
    patterns: [
      {
        name: 'Bearish Engulfing',
        nameUr: 'بیرش اینگلفنگ',
        bias: 'BEARISH',
        bookReference: 'Steve Nison',
        strength: 82,
      },
    ],
    ...overrides,
  };
}

test('computeRobustTrimmedAtr drops single freak-wick crash outlier candle', () => {
  const candles = makeEthCandlesWithFreakCrash();
  const trimmed = computeRobustTrimmedAtr(candles, 16.5);
  assert.ok(trimmed > 0, 'trimmed ATR must remain positive');
  assert.ok(trimmed < 8, `expected trimmed ATR < $8 without spike outlier, got ${trimmed}`);
});

test('getRealisticMaxTp1Pct enforces tight realistic per-timeframe caps for crypto and FX', () => {
  assert.equal(getRealisticMaxTp1Pct('ETH/USD', 900), 0.55);
  assert.equal(getRealisticMaxTp1Pct('ETH/USD', 600), 0.48);
  assert.equal(getRealisticMaxTp1Pct('ETH/USD', 300), 0.38);
  assert.equal(getRealisticMaxTp1Pct('EUR/USD', 900), 0.38);
  assert.equal(getRealisticMaxTp1Pct('EUR/USD', 300), 0.24);
});

test('evaluateLivePattern blocks multi-source divergence CONFLICT and suppresses preAlert', () => {
  const candles = makeEthCandlesWithFreakCrash();
  const conflictIntel: MarketIntelligenceReport = {
    symbol: 'ETHUSDT',
    displayName: 'ETH/USD',
    updatedAt: Date.now(),
    sourcesVisitedCount: 6,
    sources: [],
    consensusDirection: 'CONFLICT',
    consensusScore: 50,
    orderbookBuyPct: 50,
    sentimentLabel: 'Neutral',
    sentimentValue: 50,
    newsBias: 'NEUTRAL',
    summaryEn: 'Multi-source divergence (2 UP vs 2 DOWN across 6 feeds) — hold for clarity.',
    summaryUr: 'ملٹی سورس فرق — انتظار کریں۔',
    citations: [],
  };

  const result = evaluateLivePattern(
    makeTech(),
    'ETH/USD',
    '15m',
    [],
    900,
    [],
    candles,
    'DOWNTREND',
    null,
    conflictIntel
  );

  assert.ok(result);
  assert.equal(result.direction, 'SKIP');
  assert.equal(result.confirmed, false);
  assert.equal(result.preAlert, undefined, 'preAlert must be suppressed during divergence conflict');
});

test('tradeCycle rejects weak weightedScore (64) and WRONG_TRADE verdict, locks strong >=72 15m setup with frozen score and levels', () => {
  const t0 = 1_700_000_000_000;
  const init = createInitialTradeCycle('ETH/USD', 900, t0, 'forex');

  const weakScoreSignal: AISignal = {
    id: 'sig-weak',
    timestamp: t0,
    asset: 'ETH/USD',
    timeframe: '15m',
    sourceMode: 'live-chart',
    signal: 'DOWN',
    shouldTrade: true,
    confidence: 72,
    suggestedExpiry: '15m',
    patternDetected: 'Bearish Engulfing',
    shortVerdictEn: 'SELL',
    shortVerdictUr: 'سیل',
    summaryEn: 'SELL ETH',
    summaryUr: 'سیل ETH',
    experienceNote: '',
    riskWarning: '',
    weightedScore: 64,
    tradeSetup: {
      entryPrice: 1544.19,
      stopLoss: 1551.0,
      takeProfit1: 1537.5,
      takeProfit2: 1531.0,
      riskRewardRatio: '1:2.0',
    },
  };

  const rejectedGemini = lockGeminiSignalCycle(init, weakScoreSignal, 1544.19, 900, 1000, t0 + 5000);
  assert.equal(rejectedGemini.phase, 'WAITING', '64/100 must NEVER lock a 15m trade');

  const wrongVerdictSignal: AISignal = {
    ...weakScoreSignal,
    weightedScore: 80,
    tradeVerdictStatus: 'WRONG_TRADE',
  };
  const rejectedWrong = lockGeminiSignalCycle(init, wrongVerdictSignal, 1544.19, 900, 1000, t0 + 5000);
  assert.equal(rejectedWrong.phase, 'WAITING', 'WRONG_TRADE must NEVER lock');

  const strongSignal: AISignal = {
    ...weakScoreSignal,
    weightedScore: 76,
    tradeVerdictStatus: 'TAKE_TRADE',
    shortVerdictEn: 'Frozen entry reason for ETH SELL.',
    summaryEn: 'Frozen entry reason for ETH SELL.',
  };
  const locked = lockGeminiSignalCycle(init, strongSignal, 1544.19, 900, 1000, t0 + 5000);
  assert.equal(locked.phase, 'LOCKED');
  assert.equal(locked.locked?.weightedScore, 76);
  assert.equal(locked.locked?.stopLoss, 1551.0);
  assert.equal(locked.locked?.takeProfit, 1537.5);
  assert.equal(locked.locked?.takeProfit2, 1531.0);
  assert.equal(locked.locked?.reasonEn, 'Frozen entry reason for ETH SELL.');

  // Advance engine state machine checks: score 64 must stay WAITING on 10m (600s)
  const init10m = createInitialTradeCycle('ETH/USD', 600, t0, 'forex');
  const weakEnginePattern: LivePatternReadout = {
    direction: 'DOWN',
    confirmed: true,
    grade: 'A+ CONFIRMED',
    checksPassed: 4,
    totalChecks: 6,
    confidence: 74,
    patternName: 'Bearish Engulfing',
    patternNameUr: 'بیرش اینگلفنگ',
    expirySeconds: 600,
    suggestedExpiry: '10m',
    expiryLabelUr: '10 منٹ',
    horizonType: 'standard',
    headlineEn: 'CONFIRMED',
    headlineUr: 'کنفرم',
    reasonEn: 'test',
    reasonUr: 'ٹیسٹ',
    experienceNoteEn: '',
    experienceNoteUr: '',
    factorsAligned: [],
    consecutiveLosses: 0,
    weightedConsensus: {
      score: 64,
      tier: 'WAIT',
      riskMultiplier: 0,
      regimeMode: 'BALANCED',
      trendWeightPct: 50,
      meanRevWeightPct: 50,
      dominantBooks: [],
      noteEn: 'WAIT',
      noteUr: 'انتظار',
    },
  };

  const stepWeak = advanceTradeCycle({
    state: init10m,
    asset: 'ETH/USD',
    expirySeconds: 600,
    currentPrice: 1544.19,
    latestCandleTime: 1000,
    livePattern: weakEnginePattern,
    nowMs: t0 + 3000,
  });
  assert.equal(stepWeak.nextState.phase, 'WAITING', 'advanceTradeCycle must reject 64/100 on 10m');
});
