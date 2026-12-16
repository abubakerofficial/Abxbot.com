import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle } from '../types/trading';
import { applyLiveTickToCandles, generateSubSecondOtcTick } from './liveTickEngine';

function makeSeedCandles(lastBucketTime: number): Candle[] {
  return Array.from({ length: 20 }, (_, idx) => {
    const t = lastBucketTime - (19 - idx) * 60;
    const base = 1.084 + idx * 0.0001;
    return {
      time: t,
      open: Number(base.toFixed(5)),
      high: Number((base + 0.00025).toFixed(5)),
      low: Number((base - 0.00018).toFixed(5)),
      close: Number((base + 0.0001).toFixed(5)),
      volume: 100 + idx,
    };
  });
}

test('applyLiveTickToCandles updates forming bar high/low/close within same bucket and rolls over on new bucket', () => {
  const bucketSec = 1700000040;
  const candles = makeSeedCandles(bucketSec);

  const sameBucketMs = bucketSec * 1000 + 450;
  const updated = applyLiveTickToCandles(candles, 1.0885, sameBucketMs, '1m', 5);
  assert.equal(updated.length, candles.length);
  const lastUpdated = updated[updated.length - 1];
  assert.equal(lastUpdated.time, bucketSec);
  assert.equal(lastUpdated.close, 1.0885);
  assert.equal(lastUpdated.high, 1.0885);

  const nextBucketMs = (bucketSec + 60) * 1000 + 120;
  const rolled = applyLiveTickToCandles(updated, 1.0891, nextBucketMs, '1m', 5, 20);
  assert.equal(rolled.length, 20);
  const newest = rolled[rolled.length - 1];
  assert.equal(newest.time, bucketSec + 60);
  assert.equal(newest.open, 1.0885);
  assert.equal(newest.close, 1.0891);
});

test('generateSubSecondOtcTick produces continuous live sub-second price motion without frozen 1s steps', () => {
  const nowMs = Math.floor(Date.now() / 60000) * 60000 + 25000;
  const bucketSec = Math.floor(nowMs / 1000 / 60) * 60;
  const seed = makeSeedCandles(bucketSec);

  const prices = new Set<number>();
  let curr = seed;
  for (let offset = 0; offset <= 1200; offset += 120) {
    const tick = generateSubSecondOtcTick(curr, 'EURUSD_OTC', nowMs + offset, '1m');
    assert.ok(tick.price > 0);
    prices.add(tick.price);
    curr = tick.candles;
  }

  assert.ok(prices.size >= 4, `Expected sub-second live motion, got ${prices.size} unique prices`);
});
