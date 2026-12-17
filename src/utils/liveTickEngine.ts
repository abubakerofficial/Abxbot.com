import { getAssetBySymbol } from '../data/assets.ts';
import type { Candle } from '../types/trading.ts';
import { getIntervalStepSeconds } from './marketFeed.ts';

/**
 * Applies a live millisecond-fresh price tick directly onto the candle series,
 * updating the forming candle or cleanly rolling over into the next timeframe bar.
 */
export function applyLiveTickToCandles(
  candles: Candle[],
  spotPrice: number,
  nowMs: number,
  interval: string,
  decimals: number,
  maxLength = 80
): Candle[] {
  if (!Number.isFinite(spotPrice) || spotPrice <= 0 || candles.length === 0) {
    return candles;
  }

  const roundedSpot = Number(spotPrice.toFixed(decimals));
  const stepSeconds = getIntervalStepSeconds(interval);
  const currentBucket = Math.floor(nowMs / 1000 / stepSeconds) * stepSeconds;
  const last = candles[candles.length - 1];

  if (currentBucket > last.time) {
    const newBar: Candle = {
      time: currentBucket,
      open: last.close,
      high: Number(Math.max(last.close, roundedSpot).toFixed(decimals)),
      low: Number(Math.min(last.close, roundedSpot).toFixed(decimals)),
      close: roundedSpot,
      volume: 12,
    };
    const next = [...candles, newBar];
    return next.length > maxLength ? next.slice(next.length - maxLength) : next;
  }

  const nextHigh = Math.max(last.high, roundedSpot);
  const nextLow = Math.min(last.low, roundedSpot);
  if (last.close === roundedSpot && last.high === nextHigh && last.low === nextLow) {
    return candles;
  }

  const updatedLast: Candle = {
    ...last,
    high: Number(nextHigh.toFixed(decimals)),
    low: Number(nextLow.toFixed(decimals)),
    close: roundedSpot,
    volume: Number((last.volume + 0.35).toFixed(2)),
  };

  return [...candles.slice(0, -1), updatedLast];
}

/**
 * Generates wall-clock deterministic, responsive Quotex-style micro-ticks for OTC & FX pairs
 * so the active forming candle pulses continuously at ~100ms resolution and stays identical across all devices.
 */
export function generateSubSecondOtcTick(
  candles: Candle[],
  symbol: string,
  nowMs: number,
  interval: string
): { price: number; candles: Candle[] } {
  if (candles.length === 0) {
    return { price: 0, candles };
  }

  const asset = getAssetBySymbol(symbol);
  const last = candles[candles.length - 1];
  const prev = candles.length >= 2 ? candles[candles.length - 2] : last;
  const stepSeconds = getIntervalStepSeconds(interval);

  let seed = 0;
  for (let i = 0; i < symbol.length; i++) {
    seed = (seed * 31 + symbol.charCodeAt(i)) % 100000;
  }

  // Estimate natural bar range from completed prior bars so wave amplitude stays constant within the forming bar
  const completedSample = candles.length >= 3 ? candles.slice(-15, -1) : candles.slice(-14);
  const avgRange =
    completedSample.reduce((sum, c) => sum + Math.max(0, c.high - c.low), 0) /
    Math.max(1, completedSample.length);
  const minStep = Math.pow(10, -Math.min(asset.decimals, 5));
  const baseRange = Math.max(avgRange, last.open * 0.00025, minStep * 4);

  const tSec = nowMs / 1000;
  const elapsedFrac = Math.min(1, Math.max(0.02, (tSec - last.time) / Math.max(1, stepSeconds)));
  const microWave =
    Math.sin(tSec * 2.1 + seed * 0.19) * 0.45 +
    Math.cos(tSec * 4.3 + seed * 0.43) * 0.35 +
    Math.sin(tSec * 7.1 + seed * 0.71) * 0.2;

  // Anchor deterministically to invariant forming-bar open + prior closed impulse (never stateful random walk)
  const driftBias = Math.max(
    -baseRange * 0.9,
    Math.min(baseRange * 0.9, (last.open - prev.open) * 0.35)
  );
  const amplitude = Math.max(baseRange * 0.55, minStep * 10);
  const rawNext = last.open + driftBias * elapsedFrac + microWave * amplitude;

  const clampedNext = Math.max(
    last.open - baseRange * 2.2,
    Math.min(last.open + baseRange * 2.2, rawNext)
  );
  const nextPrice = Number(Math.max(minStep, clampedNext).toFixed(asset.decimals));
  const updatedCandles = applyLiveTickToCandles(candles, nextPrice, nowMs, interval, asset.decimals);

  return {
    price: nextPrice,
    candles: updatedCandles,
  };
}
