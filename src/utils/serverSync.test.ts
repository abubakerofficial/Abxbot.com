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

test('getCanonicalSyncSnapshot supports strict forex mode with full live Forex radar and distinct market tick dynamics', async () => {
  const snapForex = await getCanonicalSyncSnapshot('PAXGUSDT', '15m', 60, 'forex');
  assert.equal(snapForex.marketFilter, 'forex');
  assert.equal(snapForex.tradeCycle.mode, 'forex');
  assert.equal(snapForex.tradeCycle.expirySeconds, 900);
  assert.ok(snapForex.currentPrice > 2500, `expected live XAU/USD Gold spot (>2500), got ${snapForex.currentPrice}`);
  assert.ok(snapForex.radarItems.length >= 20, `expected broad Forex universe, got ${snapForex.radarItems.length}`);
  const forexSyms = new Set(snapForex.radarItems.map((item) => item.symbol));
  assert.ok(snapForex.marketStatus, 'expected authoritative marketStatus on canonical sync snapshot');
  assert.ok(forexSyms.has('PAXGUSDT'), 'expected Gold (PAXGUSDT) inside Forex radar');
  assert.ok(!forexSyms.has('BTCXAU'), 'expected combined BTC/Gold (BTCXAU) excluded from Forex radar');
  assert.ok(forexSyms.has('BTCUSDT'), 'expected BTC/USD inside Forex radar');
  for (const item of snapForex.radarItems) {
    assert.ok(item.isForex, `expected strictly live Forex item, got ${item.symbol}`);
    assert.ok(!item.symbol.includes('_OTC'), `expected non-OTC symbol in forex mode, got ${item.symbol}`);
  }

  const fxCandles: Candle[] = Array.from({ length: 12 }, (_, i) => ({
    time: 1_700_000_000 + i * 60,
    open: 1.084 + i * 0.0001,
    high: 1.0843 + i * 0.0001,
    low: 1.0838 + i * 0.0001,
    close: 1.0842 + i * 0.0001,
    volume: 100,
  }));
  const sharedNow = 1_700_000_660_420;
  const fxTickA = generateSubSecondOtcTick(fxCandles, 'EURCHF', sharedNow, '1m');
  const fxTickB = generateSubSecondOtcTick(fxCandles, 'EURCHF', sharedNow, '1m');
  const cryptoTick = generateSubSecondOtcTick(fxCandles, 'BTCUSD_OTC', sharedNow, '1m');
  assert.equal(fxTickA.price, fxTickB.price);
  assert.notEqual(fxTickA.price, cryptoTick.price);
});

test('getCanonicalSyncSnapshot stale-while-revalidate refresh does not recurse or overflow stack', async () => {
  const first = await getCanonicalSyncSnapshot('EURUSD_OTC', '1m', 60, 'otc');
  assert.ok(first.candles.length > 0);
  // Advance past SYNC_CACHE_TTL_MS (2500ms) into the stale-while-revalidate window (<25s)
  await new Promise((resolve) => setTimeout(resolve, 2650));
  const second = await getCanonicalSyncSnapshot('EURUSD_OTC', '1m', 60, 'otc');
  assert.ok(second.candles.length > 0);
  assert.equal(second.symbol, 'EURUSD_OTC');
});


