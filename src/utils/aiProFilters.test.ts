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
