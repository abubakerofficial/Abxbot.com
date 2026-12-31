import assert from 'node:assert/strict';
import test from 'node:test';
import { getAssetBySymbol } from '../data/assets.ts';
import type { Candle } from '../types/trading.ts';
import {
  areFxCandlesHealthy,
  deriveCrossCandles,
  pickHealthiestFxCandles,
} from './marketFeed.ts';

function makeActiveBars(base: number, step = 0.0001): Candle[] {
  return Array.from({ length: 12 }, (_, idx) => {
    const close = Number((base + (idx % 2 === 0 ? idx : idx - 0.5) * step).toFixed(5));
    return {
      time: 1700000000 + idx * 60,
      open: Number((close - step * 0.4).toFixed(5)),
      high: Number((close + step * 0.7).toFixed(5)),
      low: Number((close - step * 0.7).toFixed(5)),
      close,
      volume: 100,
    };
  });
}

function makeFlatBars(price: number): Candle[] {
  return Array.from({ length: 12 }, (_, idx) => ({
    time: 1700000000 + idx * 60,
    open: price,
    high: price,
    low: price,
    close: price,
    volume: idx === 9 ? 298 : 0,
  }));
}

test('EURCAD, EURCAD_OTC, EURGBP and EURGBP_OTC all map directly to live Swissquote interbank pairs', () => {
  assert.equal(getAssetBySymbol('EURCAD').swissquotePair, 'EUR/CAD');
  assert.equal(getAssetBySymbol('EURCAD_OTC').swissquotePair, 'EUR/CAD');
  assert.equal(getAssetBySymbol('EURGBP').swissquotePair, 'EUR/GBP');
  assert.equal(getAssetBySymbol('EURGBP_OTC').swissquotePair, 'EUR/GBP');
});

test('EURUSD_OTC and GBPUSD_OTC use live Swissquote + Kraken FX instead of stale Binance spotBinanceSymbol', () => {
  const eur = getAssetBySymbol('EURUSD_OTC');
  const gbp = getAssetBySymbol('GBPUSD_OTC');
  assert.equal(eur.spotBinanceSymbol, undefined);
  assert.equal(gbp.spotBinanceSymbol, undefined);
  assert.equal(eur.krakenPair, 'EURUSD');
  assert.equal(gbp.krakenPair, 'GBPUSD');
  assert.equal(eur.swissquotePair, 'EUR/USD');
  assert.equal(gbp.swissquotePair, 'GBP/USD');
});

test('areFxCandlesHealthy rejects frozen/flat Kraken 1m FX feeds', () => {
  assert.equal(areFxCandlesHealthy(makeFlatBars(0.83439)), false);
  assert.equal(areFxCandlesHealthy(makeActiveBars(0.83455, 0.00005)), true);
});

test('pickHealthiestFxCandles picks active Yahoo bars over dead-flat offset Kraken bars and aligns cleanly to Swissquote spot', () => {
  const flatKraken = makeFlatBars(0.83439);
  const activeYahoo = makeActiveBars(0.8344, 0.00004);
  const sqMid = 0.83495;

  const picked = pickHealthiestFxCandles(flatKraken, activeYahoo, sqMid, 5);
  assert.equal(picked.length, 12);
  // Final close aligns tightly to live Swissquote spot with zero cliff jump
  assert.ok(Math.abs(picked[picked.length - 1].close - sqMid) < 0.00002);
  // Bar ranges remain intact (not flattened)
  assert.ok(picked[picked.length - 1].high > picked[picked.length - 1].low);
});

test('deriveCrossCandles builds healthy live CADCHF and GBPJPY candles aligned to Swissquote spot', () => {
  const usdChf = makeActiveBars(0.8748, 0.0002);
  const usdCad = makeActiveBars(1.4458, 0.00015);
  const sqCadChf = 0.60495;
  const cadChf = deriveCrossCandles(usdChf, usdCad, 'div', 5, sqCadChf);
  assert.equal(cadChf.length, 12);
  assert.ok(Math.abs(cadChf[cadChf.length - 1].close - sqCadChf) < 0.0001);
  assert.equal(areFxCandlesHealthy(cadChf), true);

  const gbpUsd = makeActiveBars(1.267, 0.0002);
  const usdJpy = makeActiveBars(163.7, 0.04);
  const sqGbpJpy = 206.4;
  const gbpJpy = deriveCrossCandles(gbpUsd, usdJpy, 'mul', 3, sqGbpJpy);
  assert.equal(gbpJpy.length, 12);
  assert.ok(Math.abs(gbpJpy[gbpJpy.length - 1].close - sqGbpJpy) < 0.02);
  assert.equal(areFxCandlesHealthy(gbpJpy), true);
});

