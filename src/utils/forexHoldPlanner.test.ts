import assert from 'node:assert/strict';
import test from 'node:test';
import type { Candle } from '../types/trading.ts';
import {
  evaluateForexHoldPlan,
  evaluateOneMinuteSniperEntry,
  formatHoldMinutesEn,
} from './forexHoldPlanner.ts';

function buildTrend(
  count: number,
  start: number,
  step: number,
  intervalSec = 60,
  wickRatio = 0.2
): Candle[] {
  const baseTime = 1700000000;
  const out: Candle[] = [];
  let price = start;
  for (let i = 0; i < count; i += 1) {
    const open = price;
    const close = Number((price + step).toFixed(4));
    const high = Math.max(open, close) + Math.abs(step) * wickRatio;
    const low = Math.min(open, close) - Math.abs(step) * wickRatio;
    out.push({ time: baseTime + i * intervalSec, open, high, low, close, volume: 100 });
    price = close;
  }
  return out;
}

test('formatHoldMinutesEn formats minutes, hours, and days cleanly', () => {
  assert.equal(formatHoldMinutesEn(35), '~35m');
  assert.equal(formatHoldMinutesEn(120), '~2h');
  assert.equal(formatHoldMinutesEn(150), '~2h 30m');
  assert.equal(formatHoldMinutesEn(1440), '~1d+');
});

test('evaluateOneMinuteSniperEntry confirms bullish BOS and blocks overextended 1m spikes', () => {
  const base = buildTrend(18, 2600, 0.05, 60, 0.15);
  // Add a clean modest pullback then BOS break above prior swing high
  const bosBars: Candle[] = [
    ...base.slice(0, 14),
    { time: 1700000900, open: 2600.7, high: 2600.75, low: 2600.55, close: 2600.58, volume: 110 },
    { time: 1700000960, open: 2600.58, high: 2600.68, low: 2600.52, close: 2600.66, volume: 120 },
    { time: 1700001020, open: 2600.66, high: 2600.92, low: 2600.64, close: 2600.89, volume: 180 },
  ];
  const bos = evaluateOneMinuteSniperEntry(bosBars, true);
  assert.equal(bos.status, 'READY');
  assert.equal(bos.scoreBoost, 5);

  // Build an extreme 1m vertical spike that shoots far past EMA21
  const spikeBase = buildTrend(15, 2600, 0.1, 60, 0.1);
  const lastPrice = spikeBase[spikeBase.length - 1].close;
  const spikeBars: Candle[] = [
    ...spikeBase,
    { time: 1700001000, open: lastPrice, high: lastPrice + 1.5, low: lastPrice, close: lastPrice + 1.4, volume: 300 },
    { time: 1700001060, open: lastPrice + 1.4, high: lastPrice + 3.0, low: lastPrice + 1.3, close: lastPrice + 2.9, volume: 350 },
    { time: 1700001120, open: lastPrice + 2.9, high: lastPrice + 4.8, low: lastPrice + 2.8, close: lastPrice + 4.6, volume: 420 },
  ];
  const spike = evaluateOneMinuteSniperEntry(spikeBars, true);
  assert.equal(spike.status, 'OVEREXTENDED');
  assert.equal(spike.scoreBoost, -5);
});

test('evaluateForexHoldPlan detects Ending Point exhaustion at resistance and recommends LONG HOLD on aligned swing', () => {
  const upCandles = buildTrend(30, 3600, 0.8, 300, 0.25);
  const top = upCandles[upCandles.length - 1].close;

  // Ending point: price right below resistance at top of range with high RSI
  const exhausted = evaluateForexHoldPlan({
    candles: upCandles,
    currentPrice: top,
    ema21: top - 4.0,
    rsi14: 77,
    atr14: 1.5,
    adx: 32,
    nearestSupport: 3600,
    nearestResistance: top + 0.3,
    isCandidateUp: true,
    expirySeconds: 300,
    confidence: 78,
  });
  assert.equal(exhausted.endingPointTrap, true);
  assert.equal(exhausted.recommendedLot, 0.01);
  assert.ok(exhausted.endingPointReasonEn?.includes('Ending Point'));

  // Fresh aligned 1H swing with plenty of room to resistance -> SWING HOLD with 0.01L–0.1L hint
  const roomy = evaluateForexHoldPlan({
    candles: buildTrend(30, 3600, 0.3, 3600, 0.25),
    currentPrice: 3606,
    ema21: 3605,
    rsi14: 58,
    atr14: 3.0,
    adx: 30,
    nearestSupport: 3598,
    nearestResistance: 3628,
    isCandidateUp: true,
    expirySeconds: 3600,
    confidence: 80,
    mtfMatrix: {
      snapshots: [],
      macroBias: 'UPTREND',
      intradayBias: 'UP',
      bullishCount: 6,
      bearishCount: 0,
      neutralCount: 1,
      alignedDirection: 'UP',
      alignmentScore: 88,
      conflictReasonEn: null,
      conflictReasonUr: null,
    },
  });
  assert.equal(roomy.endingPointTrap, false);
  assert.equal(roomy.holdClass, 'SWING');
  assert.ok(roomy.estimatedHoldMinutes >= 120);
  assert.equal(roomy.recommendedLot, 0.1);
  assert.match(roomy.holdLabelEn, /SWING HOLD/i);
});
