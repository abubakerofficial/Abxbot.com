import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle } from '../types/trading.ts';
import { analyzeMultiHorizons } from './multiHorizonBrain.ts';

function buildLinearSeries(count: number, start: number, step: number, baseTime = 1_700_000_000): Candle[] {
  const out: Candle[] = [];
  let price = start;
  for (let i = 0; i < count; i++) {
    const open = price;
    const close = price + step;
    out.push({
      time: baseTime + i * 3600,
      open,
      high: Math.max(open, close) + Math.abs(step) * 0.4,
      low: Math.min(open, close) - Math.abs(step) * 0.4,
      close,
      volume: 1000 + i * 10,
    });
    price = close;
  }
  return out;
}

test('analyzeMultiHorizons aligns 4/4 UP across 5m, 1h, 1d, and 2d uptrend', () => {
  const c5m = buildLinearSeries(30, 100, 0.25);
  const c1h = buildLinearSeries(60, 90, 0.4);
  const c1d = buildLinearSeries(10, 80, 3);
  const lastPrice = c5m[c5m.length - 1].close;

  const report = analyzeMultiHorizons({ '5m': c5m, '1h': c1h, '1d': c1d }, c5m, lastPrice);
  assert.ok(report);
  assert.equal(report.horizons.length, 4);
  assert.equal(report.dominantDirection, 'UP');
  assert.equal(report.alignedCount, 4);
  assert.equal(report.sweep, 'NONE');
});

test('analyzeMultiHorizons detects PDH bearish liquidity sweep when wick pierces PDH and closes back below', () => {
  const c1d: Candle[] = [
    { time: 1, open: 1.07, high: 1.08, low: 1.068, close: 1.075, volume: 100 },
    { time: 2, open: 1.075, high: 1.081, low: 1.072, close: 1.078, volume: 120 },
    { time: 3, open: 1.078, high: 1.082, low: 1.075, close: 1.079, volume: 110 },
  ];
  const c5m: Candle[] = [
    { time: 10, open: 1.079, high: 1.0805, low: 1.0785, close: 1.08, volume: 50 },
    { time: 11, open: 1.08, high: 1.0825, low: 1.0792, close: 1.0795, volume: 80 }, // swept PDH 1.081 and snapped back below
  ];
  const report = analyzeMultiHorizons({ '5m': c5m, '1h': c5m, '1d': c1d }, c5m, 1.0795);
  assert.ok(report);
  assert.equal(report.pdh, 1.081);
  assert.equal(report.sweep, 'BEAR_SWEEP');
});
