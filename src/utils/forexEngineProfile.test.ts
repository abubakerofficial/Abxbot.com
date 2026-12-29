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
  assert.equal(pro.scoreBoost, 16);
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

test('evaluateSmartNewsPhase keeps filter OFF outside -5m..+15m, pauses at 6..15m, trades at -5m..+5m (incl. 1m before), and auto-resumes after 5m', () => {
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

  // 1) News is tomorrow (+180m away) -> filter COMPLETELY OFF, just displays schedule
  const distant = evaluateSmartNewsPhase(makeIntel(baseNow + 180 * 60_000), baseNow, tech, candles);
  assert.equal(distant.phase, 'POST_NEWS_RESUME');
  assert.equal(distant.isWindowActive, false);
  assert.equal(distant.pauseNormalTrades, false);
  assert.equal(distant.allowNewsLogicTrade, false);
  assert.equal(distant.nextEventTimeLabel, '6:30 PM PKT');
  assert.ok(distant.labelEn.includes('Filter OFF'));

  // 2) 10 minutes BEFORE release -> pause normal trades, focus on news setup
  const setupPause = evaluateSmartNewsPhase(makeIntel(baseNow + 10 * 60_000), baseNow, tech, candles);
  assert.equal(setupPause.phase, 'PRE_NEWS_FREEZE');
  assert.equal(setupPause.isWindowActive, true);
  assert.equal(setupPause.pauseNormalTrades, true);
  assert.equal(setupPause.allowNewsLogicTrade, false);
  assert.equal(setupPause.suggestedDirection, 'UP');

  // 3) 1 minute BEFORE release -> active news logic trade UP + no fixed SL/TP!
  const oneMinBefore = evaluateSmartNewsPhase(makeIntel(baseNow + 1 * 60_000), baseNow, tech, candles);
  assert.equal(oneMinBefore.phase, 'NEWS_TRADE_ACTIVE');
  assert.equal(oneMinBefore.isWindowActive, true);
  assert.equal(oneMinBefore.newsSpikeNoSlTp, true);
  assert.equal(oneMinBefore.pauseNormalTrades, false);
  assert.equal(oneMinBefore.allowNewsLogicTrade, true);
  assert.equal(oneMinBefore.suggestedDirection, 'UP');

  // 4) 3 minutes AFTER release -> active news logic trade UP!
  const active = evaluateSmartNewsPhase(makeIntel(baseNow - 3 * 60_000), baseNow, tech, candles);
  assert.equal(active.phase, 'NEWS_TRADE_ACTIVE');
  assert.equal(active.isWindowActive, true);
  assert.equal(active.newsSpikeNoSlTp, true);
  assert.equal(active.pauseNormalTrades, false);
  assert.equal(active.allowNewsLogicTrade, true);
  assert.equal(active.suggestedDirection, 'UP');

  // 4b) Symmetric DOWN news event -> fires DOWN!
  const downIntel = makeIntel(baseNow - 2 * 60_000);
  downIntel.upcomingCalendar![0].eventBias = 'DOWN';
  downIntel.newsBias = 'DOWN';
  const downActive = evaluateSmartNewsPhase(downIntel, baseNow, tech, candles, 'DOWN');
  assert.equal(downActive.phase, 'NEWS_TRADE_ACTIVE');
  assert.equal(downActive.suggestedDirection, 'DOWN');
  assert.equal(downActive.newsSpikeNoSlTp, true);

  // 4c) Neutral forecast event -> follows live Brain/psychology direction (UP if Brain UP)
  const neutralIntel = makeIntel(baseNow - 1 * 60_000);
  neutralIntel.upcomingCalendar![0].eventBias = 'NEUTRAL';
  neutralIntel.newsBias = 'NEUTRAL';
  const brainUp = evaluateSmartNewsPhase(neutralIntel, baseNow, tech, candles, 'UP');
  assert.equal(brainUp.phase, 'NEWS_TRADE_ACTIVE');
  assert.equal(brainUp.suggestedDirection, 'UP');

  // 5) 8 minutes AFTER release -> auto-resume normal market routine!
  const resumed = evaluateSmartNewsPhase(makeIntel(baseNow - 8 * 60_000), baseNow, tech, candles);
  assert.equal(resumed.phase, 'POST_NEWS_RESUME');
  assert.equal(resumed.isWindowActive, false);
  assert.equal(resumed.newsSpikeNoSlTp, false);
  assert.equal(resumed.pauseNormalTrades, false);
  assert.equal(resumed.allowNewsLogicTrade, false);
});
