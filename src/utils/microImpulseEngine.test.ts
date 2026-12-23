import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle } from '../types/trading';
import { evaluateMicroImpulse, type MicroTick } from './microImpulseEngine';

function makeBaseCandles(count = 16, base = 1.1, range = 0.001): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      time: 1000 + i * 60,
      open: base,
      high: base + range * 0.5,
      low: base - range * 0.5,
      close: base + (i % 2 === 0 ? range * 0.1 : -range * 0.1),
      volume: 100,
    });
  }
  return out;
}

test('evaluateMicroImpulse blocks chasing a huge 1-second upward spike (IMPULSE_EXHAUSTION_UP)', () => {
  const now = 100_000;
  const candles = makeBaseCandles(16, 1.1, 0.001);
  const ticks: MicroTick[] = [
    { timeMs: now - 3000, price: 1.1 },
    { timeMs: now - 2200, price: 1.10005 },
    { timeMs: now - 1500, price: 1.1001 },
    { timeMs: now - 900, price: 1.10065 },
    { timeMs: now - 400, price: 1.10095 },
    { timeMs: now, price: 1.101 },
  ];
  const res = evaluateMicroImpulse(ticks, candles, now, { expirySeconds: 5, isOtc: true });
  assert.equal(res.state, 'IMPULSE_EXHAUSTION_UP');
  assert.equal(res.blockBuy, true);
  assert.equal(res.blockSell, false);
});

test('evaluateMicroImpulse detects snapback reversal DOWN after a sharp rejection from spike peak', () => {
  const now = 100_000;
  const candles = makeBaseCandles(16, 1.1, 0.001);
  const ticks: MicroTick[] = [
    { timeMs: now - 3000, price: 1.1 },
    { timeMs: now - 2000, price: 1.1005 },
    { timeMs: now - 1200, price: 1.10095 },
    { timeMs: now - 600, price: 1.1007 },
    { timeMs: now, price: 1.10045 },
  ];
  const res = evaluateMicroImpulse(ticks, candles, now, { expirySeconds: 15, isOtc: false });
  assert.equal(res.state, 'SNAPBACK_REVERSAL_DOWN');
  assert.equal(res.bias, 'DOWN');
  assert.equal(res.blockBuy, true);
});

test('evaluateMicroImpulse fast-tracks clean accelerating 1s breakout UP', () => {
  const now = 100_000;
  const candles = makeBaseCandles(16, 1.1, 0.001);
  const ticks: MicroTick[] = [
    { timeMs: now - 4000, price: 1.1 },
    { timeMs: now - 3200, price: 1.10004 },
    { timeMs: now - 2400, price: 1.10008 },
    { timeMs: now - 1600, price: 1.10012 },
    { timeMs: now - 1000, price: 1.10022 },
    { timeMs: now - 500, price: 1.10034 },
    { timeMs: now, price: 1.10048 },
  ];
  const res = evaluateMicroImpulse(ticks, candles, now, { expirySeconds: 15, isOtc: true });
  assert.equal(res.state, 'CLEAN_BREAKOUT_UP');
  assert.equal(res.bias, 'UP');
  assert.equal(res.blockBuy, false);
  assert.ok(res.scoreBoost >= 15);
});

test('evaluateMicroImpulse blocks choppy zig-zag ping-pong noise on 5s/15s/30s scalps', () => {
  const now = 100_000;
  const candles = makeBaseCandles(16, 1.1, 0.001);
  const ticks: MicroTick[] = [
    { timeMs: now - 4000, price: 1.1 },
    { timeMs: now - 3200, price: 1.1002 },
    { timeMs: now - 2600, price: 1.09998 },
    { timeMs: now - 2000, price: 1.10021 },
    { timeMs: now - 1400, price: 1.09999 },
    { timeMs: now - 800, price: 1.10019 },
    { timeMs: now, price: 1.10002 },
  ];
  const res = evaluateMicroImpulse(ticks, candles, now, { expirySeconds: 5, isOtc: true });
  assert.equal(res.state, 'CHOPPY_NOISE');
  assert.equal(res.blockScalpChop, true);
});
