import assert from 'node:assert/strict';
import test from 'node:test';
import type { Candle } from '../types/trading.ts';
import {
  assessFeedAndPairQuality,
  isExoticFxSymbol,
  isRemovedPairSymbol,
} from './otcQualityGuard.ts';

function makeCandles(closes: number[], flat = false): Candle[] {
  return closes.map((c, idx) => ({
    time: 1700000000 + idx * 60,
    open: flat ? c : c - 0.02,
    high: flat ? c : c + 0.01,
    low: flat ? c : c - 0.03,
    close: c,
    volume: 100,
  }));
}

test('isRemovedPairSymbol marks OTC Gold, OTC BTC, Meta/Facebook, and TRY pairs removed', () => {
  assert.equal(isRemovedPairSymbol('XAUUSD_OTC'), true);
  assert.equal(isRemovedPairSymbol('BTCUSD_OTC'), true);
  assert.equal(isRemovedPairSymbol('BTCXAU_OTC'), true);
  assert.equal(isRemovedPairSymbol('META_OTC'), true);
  assert.equal(isRemovedPairSymbol('USDTRY'), true);
  assert.equal(isRemovedPairSymbol('USDTRY_OTC'), true);
  // Real Forex/Crypto Gold and BTC remain active
  assert.equal(isRemovedPairSymbol('PAXGUSDT'), false);
  assert.equal(isRemovedPairSymbol('BTCUSDT'), false);
  assert.equal(isRemovedPairSymbol('EURUSD_OTC'), false);
});

test('assessFeedAndPairQuality blocks simulated fallback feeds such as USD/PKR without live 1m bars', () => {
  const res = assessFeedAndPairQuality({
    symbol: 'USDPKR_OTC',
    source: 'simulated',
    candles: makeCandles([278.1, 278.2, 278.3, 278.25, 278.4, 278.5, 278.6, 278.55, 278.7, 278.8, 278.9, 279.0]),
    confidence: 89,
  });
  assert.equal(res.tradable, false);
  assert.equal(res.reasonCode, 'SIMULATED_FEED');
  assert.equal(res.isExotic, true);
  assert.match(res.reasonUr, /غلط ٹریڈ/);
});

test('assessFeedAndPairQuality blocks dead flat / frozen candles', () => {
  const flatBars = makeCandles(Array(12).fill(1.0704), true);
  const res = assessFeedAndPairQuality({
    symbol: 'EURUSD_OTC',
    source: 'live',
    candles: flatBars,
    confidence: 84,
  });
  assert.equal(res.tradable, false);
  assert.equal(res.reasonCode, 'DEAD_FLAT_CANDLES');
});

test('assessFeedAndPairQuality enforces higher conviction and active candles on exotic FX pairs', () => {
  assert.equal(isExoticFxSymbol('USDPKR_OTC'), true);
  assert.equal(isExoticFxSymbol('USDBDT_OTC'), true);
  assert.equal(isExoticFxSymbol('EURUSD_OTC'), false);

  const activeBars = makeCandles([
    278.1, 278.18, 278.25, 278.3, 278.22, 278.35, 278.42, 278.48, 278.51, 278.59, 278.64, 278.72,
  ]);
  const lowConv = assessFeedAndPairQuality({
    symbol: 'USDPKR_OTC',
    source: 'live',
    candles: activeBars,
    confidence: 69,
  });
  assert.equal(lowConv.tradable, false);
  assert.equal(lowConv.reasonCode, 'EXOTIC_LOW_CONVICTION');

  const highConv = assessFeedAndPairQuality({
    symbol: 'USDPKR_OTC',
    source: 'live',
    candles: activeBars,
    confidence: 80,
  });
  assert.equal(highConv.tradable, true);
  assert.equal(highConv.reasonCode, 'OK');
});

test('assessFeedAndPairQuality blocks stepped OTC feeds when >=45% of recent candles are flat', () => {
  const mixed = [
    1.0801, 1.0801, 1.0802, 1.0802, 1.0803, 1.0803, 1.0804, 1.0804, 1.0805, 1.0805, 1.0806, 1.0806,
  ].map((c, idx) => {
    const isFlat = idx % 2 === 0;
    return {
      time: 1700000000 + idx * 60,
      open: isFlat ? c : c - 0.0001,
      high: isFlat ? c : c + 0.0001,
      low: isFlat ? c : c - 0.0001,
      close: c,
      volume: 100,
    };
  });
  const res = assessFeedAndPairQuality({
    symbol: 'EURUSD_OTC',
    source: 'live',
    candles: mixed,
    confidence: 85,
  });
  assert.equal(res.tradable, false);
  assert.equal(res.reasonCode, 'DEAD_FLAT_CANDLES');
});

test('assessFeedAndPairQuality guards EURCAD_OTC and EURGBP against stepped low-activity chop and low conviction', () => {
  const steppedCross = [
    1.5306, 1.5306, 1.5306, 1.5307, 1.5307, 1.5307, 1.5308, 1.5308, 1.5308, 1.5306, 1.5306, 1.5307,
  ].map((c, idx) => ({
    time: 1700000000 + idx * 60,
    open: c - 0.00005,
    high: c + 0.00008,
    low: c - 0.00008,
    close: c,
    volume: 100,
  }));
  const steppedRes = assessFeedAndPairQuality({
    symbol: 'EURGBP',
    source: 'live',
    candles: steppedCross,
    confidence: 84,
  });
  assert.equal(steppedRes.tradable, false);
  assert.equal(steppedRes.reasonCode, 'DEAD_FLAT_CANDLES');

  const activeCross = makeCandles([
    1.5301, 1.5303, 1.5302, 1.5305, 1.5307, 1.5306, 1.5309, 1.5311, 1.5310, 1.5313, 1.5315, 1.5314,
  ]);
  const lowOtcCross = assessFeedAndPairQuality({
    symbol: 'EURCAD_OTC',
    source: 'live',
    candles: activeCross,
    confidence: 69,
  });
  assert.equal(lowOtcCross.tradable, false);
  assert.equal(lowOtcCross.reasonCode, 'EXOTIC_LOW_CONVICTION');

  const highOtcCross = assessFeedAndPairQuality({
    symbol: 'EURCAD_OTC',
    source: 'live',
    candles: activeCross,
    confidence: 78,
  });
  assert.equal(highOtcCross.tradable, true);
  assert.equal(highOtcCross.reasonCode, 'OK');
});

test('CADCHF_OTC is protected as tight cross and detectOtcLastSecondReversal blocks opposing wicks & sudden flips', async () => {
  const { detectOtcLastSecondReversal, isTightCrossFxSymbol, isJpyOtcSymbol } = await import(
    './otcQualityGuard.ts'
  );
  assert.equal(isTightCrossFxSymbol('CADCHF_OTC'), true);
  assert.equal(isTightCrossFxSymbol('CHFCAD_OTC'), true);
  assert.equal(isJpyOtcSymbol('USDJPY_OTC'), true);
  assert.equal(isJpyOtcSymbol('USDJPY'), false);

  const lowCadChf = assessFeedAndPairQuality({
    symbol: 'CADCHF_OTC',
    source: 'live',
    candles: makeCandles([
      0.6331, 0.6333, 0.6332, 0.6335, 0.6337, 0.6336, 0.6339, 0.6341, 0.6340, 0.6343, 0.6345, 0.6344,
    ]),
    confidence: 70,
  });
  assert.equal(lowCadChf.tradable, false);
  assert.equal(lowCadChf.reasonCode, 'EXOTIC_LOW_CONVICTION');

  // Heavy upper wick opposing UP entry
  const upperWickBar: Candle[] = [
    { time: 100, open: 153.20, high: 153.26, low: 153.19, close: 153.25, volume: 100 },
    { time: 160, open: 153.25, high: 153.40, low: 153.24, close: 153.27, volume: 110 },
  ];
  const wickRes = detectOtcLastSecondReversal(upperWickBar, 'UP');
  assert.equal(wickRes.blocked, true);
  assert.equal(wickRes.reasonCode, 'OPPOSING_WICK_REJECTION');

  // Sudden red engulfing flip opposing UP entry
  const flipBars: Candle[] = [
    { time: 100, open: 153.20, high: 153.26, low: 153.19, close: 153.25, volume: 100 },
    { time: 160, open: 153.25, high: 153.26, low: 153.18, close: 153.19, volume: 130 },
  ];
  const flipRes = detectOtcLastSecondReversal(flipBars, 'UP');
  assert.equal(flipRes.blocked, true);
  assert.equal(flipRes.reasonCode, 'LAST_CANDLE_FLIP');
});

test('assessFeedAndPairQuality blocks EURJPY giant-wick whipsaw and GBPJPY alternating chop', async () => {
  const { isVolatileJpyCrossSymbol } = await import('./otcQualityGuard.ts');
  assert.equal(isVolatileJpyCrossSymbol('EURJPY'), true);
  assert.equal(isVolatileJpyCrossSymbol('GBPJPY_OTC'), true);
  assert.equal(isVolatileJpyCrossSymbol('EURUSD'), false);

  // Giant-wick bars like the EUR/JPY 1m screenshot (tiny body, huge spikes)
  const spikeWicks: Candle[] = Array.from({ length: 10 }, (_, i) => ({
    time: 1700000000 + i * 60,
    open: 171.68 + i * 0.002,
    high: 171.75 + i * 0.002,
    low: 171.62 + i * 0.002,
    close: 171.69 + i * 0.002,
    volume: 150,
  }));
  const wickChop = assessFeedAndPairQuality({
    symbol: 'EURJPY',
    source: 'live',
    candles: spikeWicks,
    confidence: 84,
  });
  assert.equal(wickChop.tradable, false);
  assert.equal(wickChop.reasonCode, 'WHIPSAW_CHOP');

  // Alternating green-red-green-red ping-pong chop on GBP/JPY with distinct closes
  const pingPong: Candle[] = Array.from({ length: 10 }, (_, i) => {
    const isUp = i % 2 === 0;
    const base = 195.0 + i * 0.008;
    const delta = isUp ? 0.04 : -0.04;
    return {
      time: 1700000000 + i * 60,
      open: base,
      high: Math.max(base, base + delta) + 0.01,
      low: Math.min(base, base + delta) - 0.01,
      close: base + delta,
      volume: 140,
    };
  });
  const flipChop = assessFeedAndPairQuality({
    symbol: 'GBPJPY',
    source: 'live',
    candles: pingPong,
    confidence: 86,
  });
  assert.equal(flipChop.tradable, false);
  assert.equal(flipChop.reasonCode, 'WHIPSAW_CHOP');
});
