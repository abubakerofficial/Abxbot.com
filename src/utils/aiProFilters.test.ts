import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampAiProFiltersConfig,
  computePerceptronConfidence,
  computeSmartRecoveryZones,
  DEFAULT_AI_PRO_FILTERS_CONFIG,
  evaluateSmartNewsPause,
  evaluateVolatilityCrashShield,
} from './aiProFilters.ts';
import type { Candle, MarketIntelligenceReport } from '../types/trading.ts';
import type { LivePatternReadout } from './patternEngine.ts';

function makeNormalCandles(count = 22, base = 1.08, range = 0.001): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < count; i += 1) {
    const open = base + (i % 2 === 0 ? -0.0002 : 0.0002);
    const close = open + (i % 2 === 0 ? 0.0004 : -0.0004);
    out.push({
      time: 1_700_000_000 + i * 300,
      open,
      high: Math.max(open, close) + range * 0.3,
      low: Math.min(open, close) - range * 0.3,
      close,
      volume: 100,
    });
  }
  return out;
}

function makePatternStub(
  bias: 'UP' | 'DOWN' | 'NEUTRAL',
  strength = 85
): LivePatternReadout {
  return {
    direction: bias === 'NEUTRAL' ? 'SKIP' : bias,
    confidence: strength,
    patternName: 'Test Pattern',
    patternNameUr: 'ٹیسٹ',
    summaryEn: 'Test summary',
    summaryUr: 'ٹیسٹ',
    entryPrice: 3000,
    supportLevel: 2990,
    resistanceLevel: 3010,
    timeframe: '5m',
    expirySeconds: 300,
    trendLabelEn: 'Trend',
    trendLabelUr: 'ٹرینڈ',
    checksPassed: 6,
    totalChecks: 8,
    tradeSetup: {
      entryPrice: 3000,
      stopLoss: bias === 'DOWN' ? 3006 : 2994,
      takeProfit1: bias === 'DOWN' ? 2994 : 3006,
      takeProfit2: bias === 'DOWN' ? 2990 : 3010,
      riskRewardRatio: '1:1.5',
    },
    corePillars: {
      profile: 'PRO_CORE',
      pillars: [],
      ema: { id: 'EMA', bias, strength, detailEn: 'EMA test', detailUr: 'EMA' },
      rsi: { id: 'RSI', bias, strength, detailEn: 'RSI test', detailUr: 'RSI' },
      ict: { id: 'ICT', bias, strength, detailEn: 'ICT test', detailUr: 'ICT' },
      vwap: { id: 'VWAP', bias, strength, detailEn: 'VWAP test', detailUr: 'VWAP' },
      vwapValue: 3000,
      bullCount: bias === 'UP' ? 4 : 0,
      bearCount: bias === 'DOWN' ? 4 : 0,
      alignedCount: bias === 'NEUTRAL' ? 0 : 4,
      direction: bias,
      scoreBoost: 0,
      relaxSecondaryFilters: false,
      summaryEn: '',
      summaryUr: '',
    },
    orderflow: {
      buyPressurePct: bias === 'UP' ? 76 : bias === 'DOWN' ? 24 : 50,
    } as LivePatternReadout['orderflow'],
  } as unknown as LivePatternReadout;
}

test('clampAiProFiltersConfig enforces defaults and safe bounds', () => {
  const def = clampAiProFiltersConfig(undefined);
  assert.equal(def.confidenceThreshold, DEFAULT_AI_PRO_FILTERS_CONFIG.confidenceThreshold);
  assert.equal(def.confidenceThreshold, 75);
  assert.equal(def.newsPauseWindowMins, 10);

  const clampedLow = clampAiProFiltersConfig({ confidenceThreshold: 12, newsPauseWindowMins: 1 });
  assert.equal(clampedLow.confidenceThreshold, 50);
  assert.equal(clampedLow.newsPauseWindowMins, 5);

  const clampedHigh = clampAiProFiltersConfig({ confidenceThreshold: 120, newsPauseWindowMins: 45 });
  assert.equal(clampedHigh.confidenceThreshold, 95);
  assert.equal(clampedHigh.newsPauseWindowMins, 10);
});

test('computePerceptronConfidence returns BUY/SELL above 75% and WAIT / LOW CONFIDENCE below threshold', () => {
  const strongBuy = computePerceptronConfidence({
    livePattern: makePatternStub('UP', 90),
    signal: null,
    threshold: 75,
    enabled: true,
  });
  assert.equal(strongBuy.direction, 'UP');
  assert.ok(strongBuy.score >= 75, `expected strong buy >= 75, got ${strongBuy.score}`);
  assert.equal(strongBuy.displayStatus, 'BUY');
  assert.equal(strongBuy.factors.length, 6);

  const mixed = makePatternStub('NEUTRAL', 45);
  const lowConf = computePerceptronConfidence({
    livePattern: mixed,
    signal: null,
    threshold: 75,
    enabled: true,
  });
  assert.ok(lowConf.score < 75, `expected mixed score < 75, got ${lowConf.score}`);
  assert.equal(lowConf.displayStatus, 'WAIT / LOW CONFIDENCE');
  assert.equal(lowConf.filteredOut, true);
});

test('computeSmartRecoveryZones outputs 1-2 analytical zones strictly adverse to entry', () => {
  const buyZones = computeSmartRecoveryZones({
    symbol: 'XAUUSD',
    direction: 'UP',
    entryPrice: 3000,
    livePattern: makePatternStub('UP', 85),
    candles: makeNormalCandles(16, 3000, 1.5),
  });
  assert.equal(buyZones.label, 'Recovery Zone Levels (Analytical Only)');
  assert.ok(buyZones.zones.length >= 1 && buyZones.zones.length <= 2);
  for (const z of buyZones.zones) {
    assert.ok(z.price < 3000, `BUY recovery zone ${z.price} must be below entry 3000`);
    assert.equal(z.label, 'Recovery Zone Levels (Analytical Only)');
  }

  const sellZones = computeSmartRecoveryZones({
    symbol: 'XAUUSD',
    direction: 'DOWN',
    entryPrice: 3000,
    livePattern: makePatternStub('DOWN', 85),
    candles: makeNormalCandles(16, 3000, 1.5),
  });
  assert.ok(sellZones.zones.length >= 1 && sellZones.zones.length <= 2);
  for (const z of sellZones.zones) {
    assert.ok(z.price > 3000, `SELL recovery zone ${z.price} must be above entry 3000`);
  }

  const skipZones = computeSmartRecoveryZones({
    symbol: 'EURUSD',
    direction: 'SKIP',
    entryPrice: 1.08,
    livePattern: null,
  });
  assert.equal(skipZones.zones.length, 0);
});

test('evaluateVolatilityCrashShield stays calm on steady bars and flags impulse spikes', () => {
  const calm = evaluateVolatilityCrashShield({
    symbol: 'XAUUSD',
    candles: makeNormalCandles(20, 3000, 1.2),
  });
  assert.equal(calm.active, false);
  assert.equal(calm.severity, 'NORMAL');

  const spiked = makeNormalCandles(20, 3000, 1.2);
  spiked.push({
    time: 1_700_010_000,
    open: 3000,
    high: 3012,
    low: 2999.5,
    close: 3011.2,
    volume: 950,
  });
  const shield = evaluateVolatilityCrashShield({
    symbol: 'XAUUSD',
    candles: spiked,
  });
  assert.equal(shield.active, true);
  assert.equal(shield.severity, 'SPIKE');
  assert.equal(shield.badgeLabel, 'HIGH VOLATILITY / SPIKE SHIELD ACTIVE');
});

test('evaluateSmartNewsPause triggers NEWS PAUSE inside 5-10m and ignores Quotex OTC mode', () => {
  const nowMs = Date.parse('2026-12-29T12:00:00Z');
  const mi = {
    nextHighImpactEvent: {
      title: 'US CPI m/m',
      country: 'USD',
      impact: 'HIGH',
      dateIso: '2026-12-29T12:06:30Z',
      pktTimeLabel: '05:06 PM PKT',
      minutesUntil: 6.5,
      status: 'UPCOMING',
      forecast: '0.3%',
      previous: '0.2%',
      eventBias: 'NEUTRAL',
    },
    upcomingCalendar: [],
    recentCalendar: [],
    economicCalendar: [],
  } as unknown as MarketIntelligenceReport;

  const fxPause = evaluateSmartNewsPause({
    isOtcMode: false,
    windowMins: 10,
    nowMs,
    marketIntelligence: mi,
  });
  assert.equal(fxPause.active, true);
  assert.equal(fxPause.phase, 'PRE_NEWS_PAUSE');
  assert.equal(fxPause.statusLabel, 'NEWS PAUSE');
  assert.equal(fxPause.countdownText, '06:30');

  const fxOutside5m = evaluateSmartNewsPause({
    isOtcMode: false,
    windowMins: 5,
    nowMs,
    marketIntelligence: mi,
  });
  assert.equal(fxOutside5m.active, false);
  assert.equal(fxOutside5m.phase, 'UPCOMING_WATCH');

  const otcResult = evaluateSmartNewsPause({
    isOtcMode: true,
    windowMins: 10,
    nowMs,
    marketIntelligence: mi,
  });
  assert.equal(otcResult.active, false);
  assert.equal(otcResult.isOtcIndependent, true);
  assert.equal(otcResult.phase, 'OTC_INDEPENDENT');
  assert.equal(otcResult.countdownText, null);
});

test('resolveAutoProConfig auto-tunes thresholds by asset class and timeframe', async () => {
  const { resolveAutoProConfig } = await import('./aiProFilters.ts');
  const gold5m = resolveAutoProConfig({ symbol: 'XAUUSD', timeframe: '5m', isOtcMode: false });
  assert.equal(gold5m.autoPreset, 'AUTO_PRO');
  assert.equal(gold5m.confidenceThreshold, 68);
  assert.equal(gold5m.newsPauseWindowMins, 5);

  const fx15m = resolveAutoProConfig({ symbol: 'EURUSD', timeframe: '15m', isOtcMode: false });
  assert.equal(fx15m.confidenceThreshold, 66);

  const fx5m = resolveAutoProConfig({ symbol: 'EURUSD', timeframe: '5m', isOtcMode: false });
  assert.equal(fx5m.confidenceThreshold, 67);
});

test('evaluateSmartNewsPause unlocks POST_NEWS_BREAKOUT after 90s release whipsaw window', () => {
  const nowMs = Date.parse('2026-12-29T12:03:00Z');
  const mi = {
    nextHighImpactEvent: {
      title: 'US CPI m/m',
      country: 'USD',
      impact: 'HIGH',
      dateIso: '2026-12-29T12:00:00Z',
      pktTimeLabel: '05:00 PM PKT',
      minutesUntil: -3,
      status: 'RELEASED',
      forecast: '0.3%',
      previous: '0.2%',
      eventBias: 'BULLISH',
    },
    upcomingCalendar: [],
    recentCalendar: [],
    economicCalendar: [],
  } as unknown as MarketIntelligenceReport;

  const res = evaluateSmartNewsPause({
    isOtcMode: false,
    windowMins: 5,
    nowMs,
    marketIntelligence: mi,
  });
  assert.equal(res.active, false);
  assert.equal(res.phase, 'POST_NEWS_BREAKOUT');
  assert.equal(res.statusLabel, 'NEWS BREAKOUT');
});

test('evaluateAiProFiltersSuite blocks severe MTF conflict and Premium buy traps while passing A+ setups', async () => {
  const { evaluateAiProFiltersSuite, DEFAULT_AI_PRO_FILTERS_CONFIG } = await import('./aiProFilters.ts');
  const nowMs = Date.parse('2026-12-29T12:00:00Z');

  // 1) Counter-trend BUY while 5m, 15m, 1H, 1D, 2D are ALL DOWN -> WAIT — MTF CONFLICT
  const conflict = evaluateAiProFiltersSuite({
    config: DEFAULT_AI_PRO_FILTERS_CONFIG,
    symbol: 'EURUSD',
    timeframe: '5m',
    expirySeconds: 300,
    livePattern: makePatternStub('UP', 90),
    signal: null,
    candles: makeNormalCandles(20, 1.08, 0.001),
    currentPrice: 1.08,
    nowMs,
    isOtcMode: false,
    multiHorizon: {
      horizons: [
        { key: '1m', label: '1m', bias: 'UP', changePct: 0.05, high: 1.09, low: 1.07 },
        { key: '5m', label: '5m', bias: 'DOWN', changePct: -0.1, high: 1.09, low: 1.07 },
        { key: '15m', label: '15m', bias: 'DOWN', changePct: -0.2, high: 1.09, low: 1.07 },
        { key: '1h', label: '1H', bias: 'DOWN', changePct: -0.4, high: 1.09, low: 1.07 },
        { key: '1d', label: '1D', bias: 'DOWN', changePct: -0.8, high: 1.09, low: 1.07 },
        { key: '2d', label: '2D', bias: 'DOWN', changePct: -1.1, high: 1.09, low: 1.07 },
      ],
      alignedCount: 5,
      dominantDirection: 'DOWN',
      pdh: 1.09,
      pdl: 1.07,
      high2d: 1.095,
      low2d: 1.065,
      zone: 'EQUILIBRIUM',
      sweep: 'NONE',
      summaryEn: '',
      summaryUr: '',
    },
  });
  assert.equal(conflict.proReadiness.status, 'WAIT — MTF CONFLICT');
  assert.equal(conflict.proReadiness.shouldBlockForexEntry, true);

  // 2) Buying right at top of PREMIUM/PDH with no sweep -> WAIT — BAD ZONE
  const topTrap = evaluateAiProFiltersSuite({
    config: DEFAULT_AI_PRO_FILTERS_CONFIG,
    symbol: 'EURUSD',
    timeframe: '15m',
    expirySeconds: 900,
    livePattern: makePatternStub('UP', 90),
    signal: null,
    candles: makeNormalCandles(20, 1.088, 0.001),
    currentPrice: 1.089,
    nowMs,
    isOtcMode: false,
    multiHorizon: {
      horizons: [
        { key: '1m', label: '1m', bias: 'UP', changePct: 0.05, high: 1.09, low: 1.07 },
        { key: '5m', label: '5m', bias: 'UP', changePct: 0.1, high: 1.09, low: 1.07 },
        { key: '15m', label: '15m', bias: 'UP', changePct: 0.2, high: 1.09, low: 1.07 },
        { key: '1h', label: '1H', bias: 'UP', changePct: 0.4, high: 1.09, low: 1.07 },
        { key: '1d', label: '1D', bias: 'UP', changePct: 0.8, high: 1.09, low: 1.07 },
        { key: '2d', label: '2D', bias: 'UP', changePct: 1.1, high: 1.09, low: 1.07 },
      ],
      alignedCount: 6,
      dominantDirection: 'UP',
      pdh: 1.09,
      pdl: 1.07,
      high2d: 1.095,
      low2d: 1.065,
      zone: 'PREMIUM',
      sweep: 'NONE',
      summaryEn: '',
      summaryUr: '',
    },
  });
  assert.equal(topTrap.proReadiness.status, 'WAIT — BAD ZONE');
  assert.equal(topTrap.proReadiness.shouldBlockForexEntry, true);

  // 3) Clean Discount BUY with aligned MTF -> A+ TRADE READY
  const ready = evaluateAiProFiltersSuite({
    config: DEFAULT_AI_PRO_FILTERS_CONFIG,
    symbol: 'EURUSD',
    timeframe: '10m',
    expirySeconds: 600,
    livePattern: makePatternStub('UP', 92),
    signal: null,
    candles: makeNormalCandles(20, 1.074, 0.001),
    currentPrice: 1.074,
    nowMs,
    isOtcMode: false,
    multiHorizon: {
      horizons: [
        { key: '1m', label: '1m', bias: 'UP', changePct: 0.05, high: 1.09, low: 1.07 },
        { key: '5m', label: '5m', bias: 'UP', changePct: 0.1, high: 1.09, low: 1.07 },
        { key: '15m', label: '15m', bias: 'UP', changePct: 0.2, high: 1.09, low: 1.07 },
        { key: '1h', label: '1H', bias: 'UP', changePct: 0.4, high: 1.09, low: 1.07 },
        { key: '1d', label: '1D', bias: 'UP', changePct: 0.8, high: 1.09, low: 1.07 },
        { key: '2d', label: '2D', bias: 'UP', changePct: 1.1, high: 1.09, low: 1.07 },
      ],
      alignedCount: 6,
      dominantDirection: 'UP',
      pdh: 1.09,
      pdl: 1.07,
      high2d: 1.095,
      low2d: 1.065,
      zone: 'DISCOUNT',
      sweep: 'BULL_SWEEP',
      summaryEn: '',
      summaryUr: '',
    },
  });
  assert.equal(ready.proReadiness.status, 'A+ TRADE READY');
  assert.equal(ready.proReadiness.shouldBlockForexEntry, false);
  assert.equal(ready.proReadiness.timeframeMatchLabel, '10m → 10m Trade');
});
