import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSpikeRadar } from './spikeRadar.ts';
import type { Candle } from '../types/trading.ts';

function makeBaseCandles(count: number, start = 3520, step = 1.0): Candle[] {
  return Array.from({ length: count }, (_, i) => {
    const open = start + (i % 2 === 0 ? 0 : step * 0.25);
    const close = open + (i % 2 === 0 ? step * 0.25 : -step * 0.25);
    return {
      time: 1700000000 + i * 60,
      open,
      high: Math.max(open, close) + step * 0.35,
      low: Math.min(open, close) - step * 0.35,
      close,
      volume: 100,
    };
  });
}

test('evaluateSpikeRadar detects vertical UP spike like XAU/USD 3525 -> 3537 and blocks SELL', () => {
  const candles = makeBaseCandles(20, 3524, 1.0);
  // Last 2 bars explode upward +11 dollars
  candles.push({
    time: 1700001200,
    open: 3526,
    high: 3531.5,
    low: 3525.8,
    close: 3531.2,
    volume: 300,
  });
  candles.push({
    time: 1700001260,
    open: 3531.2,
    high: 3537.4,
    low: 3531.0,
    close: 3537.2,
    volume: 550,
  });

  const r = evaluateSpikeRadar({
    candles,
    currentPrice: 3537.2,
    timeframe: '1m',
    decimals: 2,
  });
  assert.equal(r.status, 'ACTIVE_SPIKE_UP');
  assert.equal(r.direction, 'UP');
  assert.equal(r.blocksSell, true);
  assert.equal(r.blocksBuy, false);
  assert.ok(r.toPrice > 3537.2);
  assert.match(r.windowLabelEn, /1–3 min/i);
});

test('evaluateSpikeRadar detects vertical DOWN spike and blocks BUY', () => {
  const candles = makeBaseCandles(20, 3535, 1.0);
  candles.push({
    time: 1700001200,
    open: 3534,
    high: 3534.2,
    low: 3529.0,
    close: 3529.2,
    volume: 300,
  });
  candles.push({
    time: 1700001260,
    open: 3529.2,
    high: 3529.4,
    low: 3523.5,
    close: 3523.8,
    volume: 500,
  });

  const r = evaluateSpikeRadar({
    candles,
    currentPrice: 3523.8,
    timeframe: '1m',
    decimals: 2,
  });
  assert.equal(r.status, 'ACTIVE_SPIKE_DOWN');
  assert.equal(r.direction, 'DOWN');
  assert.equal(r.blocksBuy, true);
  assert.equal(r.blocksSell, false);
  assert.ok(r.toPrice < 3523.8);
});

test('evaluateSpikeRadar detects pre-spike volatility squeeze with range forecast', () => {
  const candles = makeBaseCandles(16, 1.1, 0.002);
  // Last 4 bars compress tightly (0.2x range)
  for (let i = 0; i < 4; i += 1) {
    candles.push({
      time: 1700001000 + i * 300,
      open: 1.1002,
      high: 1.10035,
      low: 1.10005,
      close: 1.10025,
      volume: 40,
    });
  }
  const r = evaluateSpikeRadar({
    candles,
    currentPrice: 1.10025,
    timeframe: '5m',
    decimals: 5,
  });
  assert.equal(r.status, 'COILING_PRE_SPIKE');
  assert.ok(r.compressionRatio <= 0.58);
  assert.ok(r.toPrice !== r.fromPrice);
  assert.match(r.windowLabelEn, /5–12 min/i);
});
