import assert from 'node:assert/strict';
import test from 'node:test';
import type { Candle, MarketIntelligenceReport, TechnicalSummary } from '../types/trading.ts';
import {
  evaluateCoreFourPillars,
  evaluateSmartNewsPhase,
} from './forexEngineProfile.ts';

function makeBullCandles(count = 30, start = 3580, step = 0.4): Candle[] {
  const out: Candle[] = [];
  let p = start;
  for (let i = 0; i < count; i += 1) {
    const o = p;
    const c = Number((p + step).toFixed(3));
    out.push({
      time: 1798400000 + i * 60,
      open: o,
      high: c + 0.3,
      low: o - 0.15,
      close: c,
      volume: 100 + i * 2,
    });
    p = c;
  }
  return out;
}

function makeTech(currentPrice: number, overrides: Partial<TechnicalSummary> = {}): TechnicalSummary {
  return {
    currentPrice,
    ema9: currentPrice - 0.6,
    ema21: currentPrice - 1.4,
    ema50: currentPrice - 2.6,
    rsi14: 58,
    macd: 0.4,
    macdSignal: 0.2,
    macdHistogram: 0.2,
    stochasticK: 55,
    stochasticD: 50,
    bollingerUpper: currentPrice + 4,
    bollingerMiddle: currentPrice - 1,
    bollingerLower: currentPrice - 6,
    atr14: 1.5,
    trend: 'UPTREND',
    structureBias: 'BULLISH',
    supportLevel: currentPrice - 5,
    resistanceLevel: currentPrice + 8,
    volumeRatio: 1.25,
    patterns: [],
    ...overrides,
  } as TechnicalSummary;
}

test('evaluateCoreFourPillars boosts EMA+RSI+ICT+VWAP in PRO_CORE and keeps LEGACY_BACKUP neutral', () => {
  const candles = makeBullCandles(30, 3580, 0.4);
  const last = candles[candles.length - 1].close;
  const tech = makeTech(last);

  const pro = evaluateCoreFourPillars({
    profile: 'PRO_CORE',
    technical: tech,
    candles,
    htfTrend: 'UPTREND',
  });
  assert.equal(pro.direction, 'UP');
  assert.equal(pro.alignedCount, 4);
  assert.equal(pro.scoreBoost, 26);
  assert.equal(pro.relaxSecondaryFilters, true);
  assert.ok(pro.vwapValue > 0 && pro.vwapValue < last);

  const backup = evaluateCoreFourPillars({
    profile: 'LEGACY_BACKUP',
    technical: tech,
    candles,
    htfTrend: 'UPTREND',
  });
  assert.equal(backup.alignedCount, 4);
  assert.equal(backup.scoreBoost, 0);
  assert.equal(backup.relaxSecondaryFilters, false);
});

test('evaluateSmartNewsPhase switches cleanly between PRE_NEWS_FREEZE, NEWS_TRADE_ACTIVE, and POST_NEWS_RESUME', () => {
  const candles = makeBullCandles(20, 3580, 0.4);
  const tech = makeTech(candles[candles.length - 1].close);
  const baseNow = Date.parse('2026-12-30T13:30:00Z');

  const makeIntel = (eventTs: number): MarketIntelligenceReport => ({
    symbol: 'PAXGUSDT',
    displayName: 'XAU/USD (Gold)',
    updatedAt: baseNow,
    sourcesVisitedCount: 4,
    consensusDirection: 'UP',
    confidenceBoost: 8,
    orderbookBuyPct: 58,
    sentimentValue: 55,
    sentimentLabel: 'Neutral',
    newsBias: 'UP',
    newsEvents: [],
    citations: [],
    summaryEn: '',
    summaryUr: '',
    sourceBreakdown: [],
    upcomingCalendar: [
      {
        title: 'US NFP Payrolls',
        country: 'USD',
        impact: 'HIGH',
        dateIso: new Date(eventTs).toISOString(),
        pktTimeLabel: '6:30 PM PKT',
        minutesUntil: Math.round((eventTs - baseNow) / 60000),
        eventBias: 'UP',
        forecast: '200K',
        previous: '185K',
        actual: '',
        status: eventTs > baseNow ? 'UPCOMING' : 'RECENT',
      },
    ],
  } as unknown as MarketIntelligenceReport);

  // 1) 8 minutes BEFORE release -> freeze normal trades
  const pre = evaluateSmartNewsPhase(makeIntel(baseNow + 8 * 60_000), baseNow, tech, candles);
  assert.equal(pre.phase, 'PRE_NEWS_FREEZE');
  assert.equal(pre.pauseNormalTrades, true);
  assert.equal(pre.allowNewsLogicTrade, false);

  // 2) 5 minutes AFTER release -> activate news logic & psychology trade
  const active = evaluateSmartNewsPhase(makeIntel(baseNow - 5 * 60_000), baseNow, tech, candles);
  assert.equal(active.phase, 'NEWS_TRADE_ACTIVE');
  assert.equal(active.pauseNormalTrades, false);
  assert.equal(active.allowNewsLogicTrade, true);
  assert.equal(active.suggestedDirection, 'UP');

  // 3) 45 minutes AFTER release -> resume full normal system
  const resumed = evaluateSmartNewsPhase(makeIntel(baseNow - 45 * 60_000), baseNow, tech, candles);
  assert.equal(resumed.phase, 'POST_NEWS_RESUME');
  assert.equal(resumed.pauseNormalTrades, false);
  assert.equal(resumed.allowNewsLogicTrade, false);
});
