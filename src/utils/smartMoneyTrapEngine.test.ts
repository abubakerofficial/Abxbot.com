import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle } from '../types/trading.ts';
import { evaluateSmartMoneyTraps } from './smartMoneyTrapEngine.ts';

function makeBar(
  time: number,
  open: number,
  high: number,
  low: number,
  close: number,
  volume = 100
): Candle {
  return { time, open, high, low, close, volume };
}

test('detects BEAR_TRAP when price sweeps support with lower wick and snaps up', () => {
  const candles: Candle[] = [];
  for (let i = 0; i < 20; i += 1) {
    const base = 100 + (i % 3) * 0.4;
    candles.push(makeBar(i * 60, base, base + 0.8, 99.5, base + 0.3, 100));
  }
  // Sweep below prior low (99.5) down to 97.6, snap back to 100.8 with strong volume
  candles.push(makeBar(20 * 60, 100.0, 101.0, 97.6, 100.8, 220));

  const report = evaluateSmartMoneyTraps({
    candles,
    currentPrice: 100.8,
    ema21: 100.1,
    atr14: 1.0,
    adx: 26,
    expirySeconds: 3600,
    isCandidateUp: false, // Trying to SELL right into a Bear Trap!
  });

  assert.equal(report.activeTrap?.kind, 'BEAR_TRAP');
  assert.equal(report.activeTrap?.expectedDirection, 'UP');
  assert.equal(report.opposesCandidate, true);
  assert.equal(report.longHorizonDirection, 'UP');
  assert.ok(report.longHorizonMinutes >= 120);
  assert.match(report.forecastSummaryEn, /Likely UP/i);
  assert.ok(report.buyerZone !== null);
});

test('detects BULL_TRAP when price spikes above resistance and dumps back down', () => {
  const candles: Candle[] = [];
  for (let i = 0; i < 20; i += 1) {
    const base = 200 - (i % 3) * 0.3;
    candles.push(makeBar(i * 60, base, 201.0, base - 0.8, base - 0.3, 100));
  }
  // Spike above 201.0 to 203.8, dump back to 199.4 with upper wick
  candles.push(makeBar(20 * 60, 200.5, 203.8, 199.1, 199.4, 240));

  const report = evaluateSmartMoneyTraps({
    candles,
    currentPrice: 199.4,
    ema21: 200.2,
    atr14: 1.1,
    adx: 27,
    expirySeconds: 3600,
    isCandidateUp: true, // Trying to BUY right into a Bull Trap!
  });

  assert.equal(report.activeTrap?.kind, 'BULL_TRAP');
  assert.equal(report.activeTrap?.expectedDirection, 'DOWN');
  assert.equal(report.opposesCandidate, true);
  assert.equal(report.longHorizonDirection, 'DOWN');
  assert.match(report.forecastSummaryEn, /Likely DOWN/i);
  assert.ok(report.sellerZone !== null);
});

test('identifies BUYERS_ACTIVE demand impulse cleanly without false trap', () => {
  const candles: Candle[] = [];
  for (let i = 0; i < 22; i += 1) {
    const open = 100 + i * 0.45;
    candles.push(makeBar(i * 60, open, open + 0.7, open - 0.15, open + 0.55, 130));
  }

  const report = evaluateSmartMoneyTraps({
    candles,
    currentPrice: candles[candles.length - 1].close,
    ema21: 106,
    atr14: 0.9,
    adx: 28,
    expirySeconds: 3600,
    isCandidateUp: true,
  });

  assert.equal(report.presence, 'BUYERS_ACTIVE');
  assert.ok(report.buyerPressurePct >= 58);
  assert.equal(report.activeTrap, null);
  assert.equal(report.opposesCandidate, false);
  assert.equal(report.longHorizonDirection, 'UP');
  assert.ok(report.scoreBoost > 0);
});

test('keeps 1m timeframe forecast strictly inside 1-3m (never jumps to 30m or 1-day)', () => {
  const candles: Candle[] = [];
  for (let i = 0; i < 22; i += 1) {
    const open = 100 + i * 0.45;
    candles.push(makeBar(i * 60, open, open + 0.7, open - 0.15, open + 0.55, 130));
  }

  const report = evaluateSmartMoneyTraps({
    candles,
    currentPrice: candles[candles.length - 1].close,
    ema21: 106,
    atr14: 0.9,
    adx: 28,
    expirySeconds: 60,
    isCandidateUp: true,
  });

  assert.ok(
    report.longHorizonMinutes >= 1 && report.longHorizonMinutes <= 3,
    `Expected 1m forecast between 1 and 3 minutes, got ${report.longHorizonMinutes}`
  );
  assert.doesNotMatch(report.longHorizonDurationEn, /d|h/i);
});
