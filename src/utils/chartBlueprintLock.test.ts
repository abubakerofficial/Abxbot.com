import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChartBlueprint } from './chartBlueprint.ts';
import { updateLockedBlueprint } from './chartBlueprintLock.ts';
import { evaluateForexHoldPlan } from './forexHoldPlanner.ts';
import { estimateMarginRequiredUsd } from './forexTradeGuide.ts';
import { alignCandlesToBrokerSpot } from './marketFeed.ts';
import { buildMonthlyMacroWatchEvents, parseForexFactoryCalendar } from './marketIntelligence.ts';
import type { Candle } from '../types/trading.ts';

function makeBlueprint(
  direction: 'UP' | 'DOWN' | 'WAIT',
  entry: number,
  sl: number,
  tp1: number,
  tp2: number,
  tp3: number,
  confirmed = true
): ChartBlueprint {
  return {
    sessionName: 'London',
    sessionFocusEn: 'Breakout & retest',
    sessionFocusUr: 'بریک آؤٹ اور ری ٹیسٹ',
    structureTag: 'BOS_BULL',
    trendLabelEn: 'Uptrend',
    trendLabelUr: 'اوپر کا رجحان',
    trendline: null,
    levels: [],
    zones: [],
    annotations: [],
    activeZoneTouch: null,
    swingRecord: null,
    projectedPath: [],
    plan: {
      direction,
      isConfirmedSignal: confirmed,
      entryPrice: entry,
      stopLoss: sl,
      tp1,
      tp2,
      tp3,
      rrRatio: 2,
      setupTitleEn: 'Test Plan',
      setupTitleUr: 'ٹیسٹ پلان',
    },
  } as unknown as ChartBlueprint;
}

function makeCandles(count: number, start: number, step: number, intervalSec: number): Candle[] {
  const out: Candle[] = [];
  let p = start;
  for (let i = 0; i < count; i += 1) {
    const o = p;
    const c = Number((p + step).toFixed(5));
    out.push({
      time: 1700000000 + i * intervalSec,
      open: o,
      high: Math.max(o, c) + Math.abs(step) * 0.25,
      low: Math.min(o, c) - Math.abs(step) * 0.25,
      close: c,
      volume: 100,
    });
    p = c;
  }
  return out;
}

test('updateLockedBlueprint locks initial plan and ignores minor tick noise inside SL–TP3', () => {
  const first = makeBlueprint('UP', 1.1, 1.098, 1.102, 1.104, 1.106, true);
  const locked1 = updateLockedBlueprint({
    previous: null,
    candidate: first,
    symbol: 'EURUSDT',
    timeframe: '15m',
    modeKey: 'forex',
    currentPrice: 1.1,
    nowMs: 1000,
  });
  assert.ok(locked1);
  assert.equal(locked1.status, 'INITIAL');
  assert.equal(locked1.blueprint.plan.entryPrice, 1.1);

  // Different candidate ticks in while price is still safely inside SL (1.098) and TP3 (1.106)
  const noisy = makeBlueprint('DOWN', 1.1005, 1.103, 1.098, 1.096, 1.094, true);
  const locked2 = updateLockedBlueprint({
    previous: locked1,
    candidate: noisy,
    symbol: 'EURUSDT',
    timeframe: '15m',
    modeKey: 'forex',
    currentPrice: 1.1008,
    nowMs: 2000,
  });
  assert.ok(locked2);
  assert.equal(locked2.status, 'LOCKED');
  assert.equal(locked2.blueprint.plan.direction, 'UP');
  assert.equal(locked2.blueprint.plan.entryPrice, 1.1);
  assert.equal(locked2.blueprint.plan.stopLoss, 1.098);
});

test('updateLockedBlueprint rebuilds on SL breakout, TP3 hit, context change, WAIT upgrade, or manual refresh', () => {
  const first = makeBlueprint('UP', 1.1, 1.098, 1.102, 1.104, 1.106, true);
  const locked = updateLockedBlueprint({
    previous: null,
    candidate: first,
    symbol: 'EURUSDT',
    timeframe: '15m',
    modeKey: 'forex',
    currentPrice: 1.1,
    nowMs: 1000,
  })!;

  const fresh = makeBlueprint('DOWN', 1.097, 1.099, 1.095, 1.093, 1.091, true);

  // SL breakout (risk=0.002, buffer=0.0005 -> <= 1.0975 triggers rebuild)
  const rebuiltSl = updateLockedBlueprint({
    previous: locked,
    candidate: fresh,
    symbol: 'EURUSDT',
    timeframe: '15m',
    modeKey: 'forex',
    currentPrice: 1.097,
    nowMs: 3000,
  })!;
  assert.equal(rebuiltSl.status, 'REBUILT_BREAKOUT');
  assert.equal(rebuiltSl.blueprint.plan.direction, 'DOWN');

  // TP3 completion (>= 1.1065 triggers rebuild)
  const rebuiltTp = updateLockedBlueprint({
    previous: locked,
    candidate: fresh,
    symbol: 'EURUSDT',
    timeframe: '15m',
    modeKey: 'forex',
    currentPrice: 1.107,
    nowMs: 4000,
  })!;
  assert.equal(rebuiltTp.status, 'REBUILT_BREAKOUT');

  // Context switch (15m -> 5m)
  const rebuiltTf = updateLockedBlueprint({
    previous: locked,
    candidate: fresh,
    symbol: 'EURUSDT',
    timeframe: '5m',
    modeKey: 'forex',
    currentPrice: 1.1,
    nowMs: 5000,
  })!;
  assert.equal(rebuiltTf.status, 'REBUILT_NEW_CONTEXT');

  // Manual force refresh
  const rebuiltManual = updateLockedBlueprint({
    previous: locked,
    candidate: fresh,
    symbol: 'EURUSDT',
    timeframe: '15m',
    modeKey: 'forex',
    currentPrice: 1.1,
    forceRefresh: true,
    nowMs: 6000,
  })!;
  assert.equal(rebuiltManual.rebuildCount, 1);

  // WAIT -> confirmed upgrade
  const waitPlan = makeBlueprint('WAIT', 1.1, 1.098, 1.102, 1.104, 1.106, false);
  const waitLocked = updateLockedBlueprint({
    previous: null,
    candidate: waitPlan,
    symbol: 'EURUSDT',
    timeframe: '15m',
    modeKey: 'forex',
    currentPrice: 1.1,
    nowMs: 1000,
  })!;
  const upgraded = updateLockedBlueprint({
    previous: waitLocked,
    candidate: first,
    symbol: 'EURUSDT',
    timeframe: '15m',
    modeKey: 'forex',
    currentPrice: 1.1,
    nowMs: 2000,
  })!;
  assert.equal(upgraded.status, 'REBUILT_CONFIRMED');
  assert.equal(upgraded.blueprint.plan.direction, 'UP');
});

test('evaluateForexHoldPlan keeps 1m, 5m, 15m, and 30m strictly bounded instead of jumping to 1h', () => {
  const mtfAligned = {
    snapshots: [],
    macroBias: 'UPTREND' as const,
    intradayBias: 'UP' as const,
    bullishCount: 6,
    bearishCount: 0,
    neutralCount: 1,
    alignedDirection: 'UP' as const,
    alignmentScore: 90,
    conflictReasonEn: null,
    conflictReasonUr: null,
  };

  for (const [expirySec, maxMins] of [
    [60, 3],
    [300, 10],
    [900, 25],
    [1800, 45],
  ] as const) {
    const plan = evaluateForexHoldPlan({
      candles: makeCandles(30, 1.08, 0.0001, expirySec),
      currentPrice: 1.083,
      ema21: 1.082,
      rsi14: 58,
      atr14: 0.0006,
      adx: 32,
      nearestSupport: 1.079,
      nearestResistance: 1.095,
      isCandidateUp: true,
      expirySeconds: expirySec,
      confidence: 84,
      mtfMatrix: mtfAligned,
    });
    assert.ok(
      plan.estimatedHoldMinutes <= maxMins,
      `Expected expiry ${expirySec}s to stay <= ${maxMins}m, got ${plan.estimatedHoldMinutes}m`
    );
    assert.doesNotMatch(plan.holdLabelEn, /~1h|~2h|~3h/i);
  }
});

test('estimateMarginRequiredUsd computes realistic beginner margin for EURUSD and Gold', () => {
  const eur = estimateMarginRequiredUsd('EURUSDT', 1.08, 0.01, 500);
  assert.ok(eur.marginRequiredUsd >= 2.0 && eur.marginRequiredUsd <= 2.3, `Expected ~$2.16 margin, got ${eur.marginRequiredUsd}`);

  const gold = estimateMarginRequiredUsd('PAXGUSDT', 2650, 0.01, 500);
  assert.ok(gold.marginRequiredUsd >= 5.0 && gold.marginRequiredUsd <= 5.6, `Expected ~$5.30 gold margin, got ${gold.marginRequiredUsd}`);
});

test('parseForexFactoryCalendar sorts upcoming events FIRST and buildMonthlyMacroWatchEvents fills the month', () => {
  const now = Date.parse('2026-05-10T12:00:00Z');
  const raw = [
    {
      title: 'Past CPI',
      country: 'USD',
      date: '2026-05-10T08:00:00Z',
      impact: 'High',
      forecast: '3.1%',
      previous: '3.0%',
      actual: '3.2%',
    },
    {
      title: 'Future NFP',
      country: 'USD',
      date: '2026-05-15T12:30:00Z',
      impact: 'High',
      forecast: '200K',
      previous: '185K',
    },
  ];
  const parsed = parseForexFactoryCalendar(raw, 'EURUSDT', 'EUR/USD', now);
  assert.ok(parsed.upcomingEvents && parsed.upcomingEvents.length >= 1);
  assert.equal(parsed.upcomingEvents[0].title, 'Future NFP');
  assert.equal(parsed.events[0].title, 'Future NFP');
  assert.ok(parsed.recentEvents && parsed.recentEvents[0].title === 'Past CPI');

  const monthly = buildMonthlyMacroWatchEvents('EURUSDT', 'EUR/USD', now, parsed.upcomingEvents);
  assert.ok(monthly.length >= 1);
  assert.ok(monthly.every((ev) => ev.isScheduleEstimate === true));
});

test('alignCandlesToBrokerSpot shifts Gold candles additively without creating a fake crash candle', () => {
  const fapiBars: Candle[] = [
    { time: 1798486200, open: 3594.5, high: 3596.2, low: 3593.8, close: 3595.4, volume: 100 },
    { time: 1798486800, open: 3595.4, high: 3596.0, low: 3594.9, close: 3595.7, volume: 120 },
  ];
  const aligned = alignCandlesToBrokerSpot(fapiBars, 3589.55, 3);
  assert.equal(aligned[1].close, 3589.55);
  // Candle body/wick height MUST stay identical (no fake $6.15 crash candle!)
  const origHeight = Number((fapiBars[1].high - fapiBars[1].low).toFixed(3));
  const alignedHeight = Number((aligned[1].high - aligned[1].low).toFixed(3));
  assert.equal(alignedHeight, origHeight);

  // Blueprint locked on stale higher basis rebuilds cleanly when candidate entry shifts >1.35x risk
  const stalePlan = makeBlueprint('UP', 3600, 3595, 3605, 3610, 3615, true);
  const locked = updateLockedBlueprint({
    previous: null,
    candidate: stalePlan,
    symbol: 'PAXGUSDT',
    timeframe: '10m',
    modeKey: 'forex',
    currentPrice: 3589.55,
    nowMs: 1000,
  })!;
  const cleanPlan = makeBlueprint('DOWN', 3589.55, 3593.55, 3584.55, 3580.55, 3576.55, false);
  const rebuilt = updateLockedBlueprint({
    previous: locked,
    candidate: cleanPlan,
    symbol: 'PAXGUSDT',
    timeframe: '10m',
    modeKey: 'forex',
    currentPrice: 3589.55,
    nowMs: 2000,
  })!;
  assert.equal(rebuilt.status, 'REBUILT_BREAKOUT');
  assert.equal(rebuilt.blueprint.plan.entryPrice, 3589.55);
});
