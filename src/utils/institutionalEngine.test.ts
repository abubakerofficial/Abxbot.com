import assert from 'node:assert/strict';
import test from 'node:test';
import type { Candle, TechnicalSummary, TradeRecord } from '../types/trading';
import {
  computeCurrencyStrengthAndSmt,
  computeDynamicBookConsensus,
  computeDynamicForexLotSize,
  computeOtcCandleCloseSync,
  evaluateKillSwitchAndPairMemory,
  evaluateSpreadGuard,
} from './institutionalEngine';
import { computeMultiSourceConsensus } from './marketIntelligence';
import { evaluateLivePattern } from './patternEngine';
import { buildPipWidgetModel } from './pipWidget';

function makeBullTech(price = 1.0845): TechnicalSummary {
  return {
    currentPrice: price,
    priceChangePct: 0.42,
    rsi14: 54,
    ema9: price - 0.0004,
    ema21: price - 0.0009,
    ema50: price - 0.0018,
    stochasticK: 58,
    stochasticD: 52,
    macdLine: 0.0003,
    macdSignal: 0.00015,
    macdHistogram: 0.00015,
    bollingerUpper: price + 0.003,
    bollingerMiddle: price - 0.0005,
    bollingerLower: price - 0.0032,
    supportLevel: price - 0.0012,
    resistanceLevel: price + 0.0045,
    trend: 'UPTREND',
    structureBias: 'BULLISH',
    atr14: 0.0008,
    volumeRatio: 1.4,
    patterns: [
      {
        name: 'Bullish Engulfing',
        nameUr: 'بلش اینگلفنگ',
        bias: 'BULLISH',
        bookReference: 'Steve Nison',
        strength: 86,
        bookAccuracyPct: 68,
      },
    ],
  };
}

function makeSwingSeries(
  base: number,
  earlyLowOffset: number,
  recentLowOffset: number,
  earlyHighOffset = 0.004,
  recentHighOffset = 0.003
): Candle[] {
  const candles: Candle[] = [];
  for (let i = 0; i < 24; i++) {
    const isEarly = i < 12;
    const isLowPivot = i === 6 || i === 18;
    const isHighPivot = i === 3 || i === 15;
    const close = base + (i - 12) * 0.00005;
    const low = isLowPivot
      ? base + (isEarly ? earlyLowOffset : recentLowOffset)
      : close - 0.0004;
    const high = isHighPivot
      ? base + (isEarly ? earlyHighOffset : recentHighOffset)
      : close + 0.0004;
    candles.push({
      time: 1_700_000_000 + i * 60,
      open: close - 0.0001,
      high: Math.max(high, close + 0.0001),
      low: Math.min(low, close - 0.0001),
      close,
      volume: 150,
    });
  }
  return candles;
}

test('computeCurrencyStrengthAndSmt detects ICT Bullish SMT divergence (EUR Lower Low vs GBP Higher Low)', () => {
  const eurCandles = makeSwingSeries(1.08, -0.002, -0.0038, 0.002, 0.002); // Lower Low
  const gbpCandles = makeSwingSeries(1.26, -0.004, -0.0018, 0.002, 0.002); // Higher Low
  const xauCandles = makeSwingSeries(2650, -3, 2, 5, 10);

  const snapshot = computeCurrencyStrengthAndSmt({
    candlesBySymbol: {
      EURUSDT: eurCandles,
      GBPUSDT: gbpCandles,
      PAXGUSDT: xauCandles,
    },
    nowMs: 1_700_000_000_000,
  });

  assert.equal(snapshot.scores.length, 6);
  assert.equal(snapshot.smtDivergence, 'BULLISH_SMT');
  assert.match(snapshot.smtDetailEn, /ICT Bullish SMT/i);
});

test('evaluateSpreadGuard blocks Forex entry when live spread exceeds 2.0x normal (or 1.75x on high news)', () => {
  const normal = evaluateSpreadGuard('EURUSDT', 1.084, 1.0842, false);
  assert.equal(normal.blocked, false);

  const spike = evaluateSpreadGuard('EURUSDT', 1.084, 1.0845, false); // 0.0005 / 0.00018 = 2.78x
  assert.equal(spike.blocked, true);
  assert.match(spike.reasonEn, /BLOCKED/i);

  const newsSpike = evaluateSpreadGuard('EURUSDT', 1.084, 1.08434, true); // ~1.89x > 1.75x
  assert.equal(newsSpike.blocked, true);

  const readout = evaluateLivePattern(
    makeBullTech(),
    'EUR/USD',
    '15m',
    [],
    900,
    [],
    [],
    'UPTREND',
    null,
    null,
    1_700_000_000_000,
    undefined,
    { operatingMode: 'forex', spreadGuard: spike }
  );
  assert.ok(readout);
  assert.equal(readout.direction, 'SKIP');
  assert.equal(readout.confirmed, false);
  assert.match(readout.reasonEn, /Spread Guard/i);
});

test('QUOTEX OTC MODE strictly isolates News Brain & external exchange orderbooks', () => {
  const bearishNews = computeMultiSourceConsensus({
    symbol: 'EURUSD_OTC',
    displayName: 'EUR/USD (OTC)',
    sources: [
      { source: 'Binance Orderbook', category: 'orderbook', status: 'live', bias: 'DOWN', metricText: '20% Bid Depth' },
      { source: 'Coinbase Pro', category: 'exchange', status: 'live', bias: 'DOWN', metricText: '-2.1%' },
    ],
    orderbookBuyPct: 20,
    sentimentValue: 18,
    sentimentLabel: 'Extreme Fear (18)',
    newsBias: 'DOWN',
    citations: [],
  });

  const alignedMinute = Math.floor(1_700_000_000_000 / 60_000) * 60_000;
  const readout = evaluateLivePattern(
    makeBullTech(),
    'EUR/USD (OTC)',
    '1m',
    [],
    60,
    [],
    [],
    'UPTREND',
    null,
    bearishNews,
    alignedMinute + 57_000,
    undefined,
    { operatingMode: 'otc' }
  );

  assert.ok(readout);
  assert.equal(readout.operatingMode, 'otc');
  assert.equal(readout.otcIntelDisabled, true);
  assert.equal(readout.marketIntelligence, undefined);
  assert.equal(readout.spreadGuard, null);
  assert.equal(readout.csmSmt, null);
  // Bearish real-world news MUST NOT veto an OTC trade!
  assert.equal(readout.direction, 'UP');
  assert.equal(readout.confirmed, true);
  assert.ok(readout.otcCandleSync);
  assert.equal(readout.otcCandleSync.isEntrySyncWindow, true);
});

test('computeOtcCandleCloseSync triggers 3-4s candle close entry sync window accurately', () => {
  const inWindow = computeOtcCandleCloseSync(60_000 * 5 - 3_200, 60);
  assert.equal(inWindow.secondsToClose, 4);
  assert.equal(inWindow.isEntrySyncWindow, true);

  const midCandle = computeOtcCandleCloseSync(60_000 * 5 - 25_000, 60);
  assert.equal(midCandle.secondsToClose, 25);
  assert.equal(midCandle.isEntrySyncWindow, false);
});

test('computeDynamicBookConsensus shifts weights by ADX regime and maps tiers (A+, B half-risk, WAIT)', () => {
  const trendTech = makeBullTech();
  const trending = computeDynamicBookConsensus({
    technical: trendTech,
    bookBrain: {
      bias: 'BULLISH',
      scoreDelta: 18,
      veto: false,
      vetoDirection: null,
      vetoReasonEn: '',
      vetoReasonUr: '',
      playbookId: 'HOLY_GRAIL_PULLBACK',
      playbookNameEn: 'Trend Continuation',
      playbookNameUr: 'ٹرینڈ',
      bookCitation: 'Murphy',
      adx: 31,
      plusDI: 29,
      minusDI: 12,
      regime: 'STRONG_TREND',
      vwap: trendTech.currentPrice - 0.0006,
      priceVsVwap: 'ABOVE',
      divergence: 'NONE',
      fvgBias: 'BULLISH',
      fibPullbackAligned: 'BULLISH',
      turtleSoupBias: 'NONE',
      holyGrailBias: 'BULLISH',
      orderBlockSecondEntryBias: 'BULLISH',
      climaxExhaustion: 'NONE',
      srFlip: 'BULLISH_FLIP',
      majorSupport: trendTech.supportLevel,
      majorResistance: trendTech.resistanceLevel,
      backtest: { wins: 6, losses: 2, total: 8, winRate: 75 },
      signals: ['Trend Continuation'],
      summaryEn: 'Trend aligned',
      summaryUr: 'ٹرینڈ متفق',
    },
    bullScore: 76,
    bearScore: 8,
    isCandidateUp: true,
    operatingMode: 'forex',
    hasVeto: false,
    adjustedEdge: 68,
  });

  assert.equal(trending.regimeMode, 'TRENDING_WEIGHTED');
  assert.equal(trending.trendWeightPct, 60);
  assert.equal(trending.tier, 'A+');
  assert.equal(trending.riskMultiplier, 1);
  assert.equal(computeDynamicForexLotSize(0.2, trending.riskMultiplier), 0.2);

  const rangingWeak = computeDynamicBookConsensus({
    technical: { ...trendTech, trend: 'SIDEWAYS', structureBias: 'NEUTRAL', patterns: [] },
    bookBrain: {
      bias: 'NEUTRAL',
      scoreDelta: -10,
      veto: true,
      vetoDirection: 'BOTH',
      vetoReasonEn: 'Chop',
      vetoReasonUr: 'چاپ',
      playbookId: 'NONE',
      playbookNameEn: 'Chop',
      playbookNameUr: 'چاپ',
      bookCitation: 'Bollinger',
      adx: 16,
      plusDI: 14,
      minusDI: 15,
      regime: 'CHOPPY',
      vwap: trendTech.currentPrice + 0.0005,
      priceVsVwap: 'BELOW',
      divergence: 'NONE',
      fvgBias: 'NONE',
      fibPullbackAligned: 'NONE',
      turtleSoupBias: 'NONE',
      holyGrailBias: 'NONE',
      orderBlockSecondEntryBias: 'NONE',
      climaxExhaustion: 'NONE',
      srFlip: 'NONE',
      majorSupport: trendTech.supportLevel,
      majorResistance: trendTech.resistanceLevel,
      backtest: { wins: 2, losses: 4, total: 6, winRate: 33 },
      signals: [],
      summaryEn: 'Chop',
      summaryUr: 'چاپ',
    },
    bullScore: 22,
    bearScore: 18,
    isCandidateUp: true,
    operatingMode: 'otc',
    hasVeto: true,
    adjustedEdge: 4,
  });

  assert.equal(rangingWeak.regimeMode, 'RANGING_WEIGHTED');
  assert.equal(rangingWeak.meanRevWeightPct, 65);
  assert.equal(rangingWeak.tier, 'WAIT');
  assert.equal(rangingWeak.riskMultiplier, 0);
  assert.equal(computeDynamicForexLotSize(0.2, 0.5), 0.1);
});

test('evaluateKillSwitchAndPairMemory enforces 1h COOLDOWN_MODE on 5 consecutive losses or -5% drawdown and flags <40% pair memory', () => {
  const now = Date.UTC(2026, 5, 10, 14, 0, 0);
  const makeTrade = (id: string, offsetMin: number, outcome: 'PROFIT' | 'LOSS', pnl: number, asset = 'EUR/USD'): TradeRecord => ({
    id,
    asset,
    symbol: 'EURUSDT',
    timeframe: '5m',
    direction: 'UP',
    stake: 50,
    payoutRate: 0.89,
    entryPrice: 1.08,
    entryTime: now - offsetMin * 60_000,
    expirySeconds: 300,
    expiryTime: now - (offsetMin - 5) * 60_000,
    outcome,
    profitLoss: pnl,
    patternName: 'Engulfing',
    confidence: 82,
    sourceMode: 'live-chart',
  });

  const threeLosses = [
    makeTrade('l1', 5, 'LOSS', -50),
    makeTrade('l2', 15, 'LOSS', -50),
    makeTrade('l3', 25, 'LOSS', -50),
    makeTrade('w1', 40, 'PROFIT', 44.5),
  ];

  // 3 losses (-$150 = -3% on $5k) should stay unlocked under the relaxed 5-loss shield
  const notLockedYet = evaluateKillSwitchAndPairMemory({
    trades: threeLosses,
    assetName: 'EUR/USD',
    sessionId: 'LONDON_NY_OVERLAP',
    patternName: 'Engulfing',
    nowMs: now,
    dailyBaselineUsd: 5000,
  });
  assert.equal(notLockedYet.cooldown.active, false);
  assert.equal(notLockedYet.cooldown.consecutiveLosses, 3);
  assert.ok(notLockedYet.pairMemory);
  assert.equal(notLockedYet.pairMemory.winRate, 25);
  assert.equal(notLockedYet.pairMemory.blocked, true);

  const fiveLosses = [
    makeTrade('l1', 5, 'LOSS', -50),
    makeTrade('l2', 15, 'LOSS', -50),
    makeTrade('l3', 25, 'LOSS', -50),
    makeTrade('l4', 35, 'LOSS', -50),
    makeTrade('l5', 45, 'LOSS', -50),
    makeTrade('w1', 60, 'PROFIT', 44.5),
  ];

  // 5 consecutive losses trigger 1h COOLDOWN_MODE even before hitting -5% daily drawdown
  const locked = evaluateKillSwitchAndPairMemory({
    trades: fiveLosses,
    assetName: 'EUR/USD',
    sessionId: 'LONDON_NY_OVERLAP',
    patternName: 'Engulfing',
    nowMs: now,
    dailyBaselineUsd: 10000,
  });

  assert.equal(locked.cooldown.active, true);
  assert.equal(locked.cooldown.consecutiveLosses, 5);

  // Manual override or app-reopen unlock timestamp clears cleanly
  const unlocked = evaluateKillSwitchAndPairMemory({
    trades: fiveLosses,
    assetName: 'EUR/USD',
    sessionId: 'LONDON_NY_OVERLAP',
    patternName: 'Engulfing',
    nowMs: now,
    dailyBaselineUsd: 10000,
    cooldownUnlockedAt: now,
  });
  assert.equal(unlocked.cooldown.active, false);

  // Single -5.5% loss triggers daily drawdown lock
  const drawdown = evaluateKillSwitchAndPairMemory({
    trades: [makeTrade('dd1', 10, 'LOSS', -55)],
    assetName: 'GBP/USD',
    sessionId: 'LONDON_NY_OVERLAP',
    patternName: 'Pin Bar',
    nowMs: now,
    dailyBaselineUsd: 1000,
  });
  assert.equal(drawdown.cooldown.active, true);
  assert.match(drawdown.cooldown.reasonEn ?? '', /drawdown/i);
});

test('buildPipWidgetModel shows [OTC] tag and cooldown lock state cleanly', () => {
  const model = buildPipWidgetModel({
    assetName: 'EUR/USD (OTC)',
    timeframe: '1m',
    currentPrice: 1.0842,
    decimals: 5,
    signal: null,
    activeTrade: null,
    lastSettledTrade: null,
    nowMs: 1_700_000_000_000,
    isScanning: false,
    autoScan: true,
    winRate: 62.5,
    lang: 'en',
  });
  assert.equal(model.headerLeft, 'AB Bot · EUR/USD (OTC) (1m)');
  assert.match(model.headerRight, /\[OTC\]/);
});
