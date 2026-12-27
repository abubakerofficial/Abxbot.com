import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CandleLruCache,
  formatRemainingSecondsLabel,
  formatTabCountdownTitle,
  getBackgroundRadarIntervalMs,
  getBackgroundSyncIntervalMs,
  shouldEmitTickerTick,
} from './backgroundSyncPolicy';
import type { Candle } from '../types/trading';

function makeCandle(time: number, close: number): Candle {
  return { time, open: close, high: close + 0.001, low: close - 0.001, close, volume: 100 };
}

test('shouldEmitTickerTick keeps background tabs ticking every ~900ms instead of freezing', () => {
  assert.equal(shouldEmitTickerTick(1050, 1000, false), true);
  assert.equal(shouldEmitTickerTick(1050, 0, true), true);
  assert.equal(shouldEmitTickerTick(1500, 1000, true), false);
  assert.equal(shouldEmitTickerTick(1900, 1000, true), true);
  assert.equal(shouldEmitTickerTick(2500, 1000, true), true);
});

test('getBackgroundSyncIntervalMs and getBackgroundRadarIntervalMs keep scanning alive while hidden', () => {
  assert.equal(
    getBackgroundSyncIntervalMs({ isHidden: true, hasOpenPosition: true, autoScan: false }),
    6000
  );
  assert.equal(
    getBackgroundSyncIntervalMs({ isHidden: true, hasOpenPosition: false, autoScan: true }),
    12_000
  );
  assert.equal(
    getBackgroundSyncIntervalMs({ isHidden: true, hasOpenPosition: false, autoScan: false }),
    null
  );
  assert.equal(
    getBackgroundRadarIntervalMs({ isHidden: true, isWaitingForSetup: true }),
    20_000
  );
  assert.equal(
    getBackgroundRadarIntervalMs({ isHidden: false, isWaitingForSetup: true }),
    12_000
  );
});

test('formatTabCountdownTitle renders live countdown seconds for active trades', () => {
  assert.equal(formatRemainingSecondsLabel(42.2), '43s');
  assert.equal(formatRemainingSecondsLabel(75), '1m 15s');
  assert.equal(formatRemainingSecondsLabel(0), '0s');
  assert.equal(
    formatTabCountdownTitle({
      activeDirection: 'UP',
      activeAsset: 'EUR/USD (OTC)',
      expiresAtMs: 10_000 + 42_000,
      nowMs: 10_000,
    }),
    '🟢 BUY EUR/USD (OTC) (42s) · AB Bot v0.5'
  );
  assert.equal(
    formatTabCountdownTitle({
      isGetReady: true,
      readyAsset: 'USD/JPY (OTC)',
      nowMs: 10_000,
    }),
    '⚡ READY USD/JPY (OTC) · AB Bot v0.5'
  );
  assert.equal(formatTabCountdownTitle({ nowMs: 10_000 }), 'AB Bot v0.5 by Abubakar');
});

test('CandleLruCache provides instant cached lookup, enforces TTL, and evicts oldest entry', () => {
  const cache = new CandleLruCache(2, 60_000);
  const c1 = [makeCandle(1, 1.1)];
  const c2 = [makeCandle(2, 1.2)];
  const c3 = [makeCandle(3, 1.3)];

  cache.set('EURUSD_OTC', '1m', c1, 'live', 1000);
  cache.set('GBPUSD_OTC', '1m', c2, 'live', 1000);
  assert.equal(cache.size(), 2);

  // Touch EURUSD_OTC so GBPUSD_OTC becomes oldest
  assert.equal(cache.get('EURUSD_OTC', '1m', 2000)?.candles[0].close, 1.1);
  cache.set('USDJPY_OTC', '1m', c3, 'live', 3000);

  assert.equal(cache.size(), 2);
  assert.equal(cache.get('GBPUSD_OTC', '1m', 3500), null);
  assert.equal(cache.get('EURUSD_OTC', '1m', 3500)?.candles[0].close, 1.1);
  assert.equal(cache.get('USDJPY_OTC', '1m', 3500)?.candles[0].close, 1.3);

  // Expired after TTL
  assert.equal(cache.get('USDJPY_OTC', '1m', 70_000), null);
});
