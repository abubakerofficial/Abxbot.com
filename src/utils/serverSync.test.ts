import test from 'node:test';
import assert from 'node:assert/strict';
import { computeServerClockOffset, getCanonicalSyncSnapshot } from './serverSync';
import { generateSubSecondOtcTick } from './liveTickEngine';
import type { Candle } from '../types/trading';

test('computeServerClockOffset computes deterministic clock delta between server and device', () => {
  assert.equal(computeServerClockOffset(1_700_000_500_000, 1_700_000_499_200), 800);
  assert.equal(computeServerClockOffset(0, 1_700_000_000_000), 0);
});

test('getCanonicalSyncSnapshot coalesces concurrent calls and returns 100% identical state + strict OTC radar', async () => {
  const [snapA, snapB] = await Promise.all([
    getCanonicalSyncSnapshot('EURUSD_OTC', '1m', 60, true),
    getCanonicalSyncSnapshot('EURUSD_OTC', '1m', 60, true),
  ]);

  assert.equal(snapA.serverNowMs, snapB.serverNowMs);
  assert.equal(snapA.currentPrice, snapB.currentPrice);
  assert.equal(snapA.candles.length, snapB.candles.length);
  assert.deepEqual(snapA.tradeCycle, snapB.tradeCycle);
  assert.deepEqual(snapA.livePattern?.direction, snapB.livePattern?.direction);
  assert.deepEqual(snapA.radarItems, snapB.radarItems);
  assert.ok(snapA.candles.length >= 20);
  assert.ok(snapA.radarItems.length > 0);
  for (const item of snapA.radarItems) {
    assert.ok(item.isOtc || item.symbol.includes('_OTC'), `expected strictly _OTC item, got ${item.symbol}`);
  }
});

test('generateSubSecondOtcTick is wall-clock deterministic across independent mobile clients at the same timestamp', () => {
  const baseCandles: Candle[] = Array.from({ length: 12 }, (_, i) => {
    const open = 1.084 + i * 0.0002;
    const close = open + 0.00015;
    return {
      time: 1_700_000_000 + i * 60,
      open,
      high: close + 0.0001,
      low: open - 0.0001,
      close,
      volume: 100,
    };
  });

  const sharedNowMs = 1_700_000_660_420;
  const tickMobile1 = generateSubSecondOtcTick(baseCandles, 'EURUSD_OTC', sharedNowMs, '1m');
  const tickMobile2 = generateSubSecondOtcTick(baseCandles, 'EURUSD_OTC', sharedNowMs, '1m');

  assert.equal(tickMobile1.price, tickMobile2.price);
  assert.deepEqual(tickMobile1.candles[tickMobile1.candles.length - 1], tickMobile2.candles[tickMobile2.candles.length - 1]);
});
