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
 * Generates responsive, realistic sub-second Quotex-style micro-ticks for OTC & FX pairs
 * so the active forming candle pulses continuously at ~100ms resolution without frozen gaps.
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

  let seed = 0;
  for (let i = 0; i < symbol.length; i++) {
    seed = (seed * 31 + symbol.charCodeAt(i)) % 100000;
  }

  // Estimate per-bar natural range from recent candles so ticks never wildly overshoot
  const sampleBars = candles.slice(-14);
  const avgRange =
    sampleBars.reduce((sum, c) => sum + Math.max(0, c.high - c.low), 0) /
    Math.max(1, sampleBars.length);
  const minStep = Math.pow(10, -Math.min(asset.decimals, 5));
  const baseRange = Math.max(avgRange, last.close * 0.00025, minStep * 4);

  // Continuous sub-second multi-harmonic tick impulse (updates every millisecond smoothly)
  const tSec = nowMs / 1000;
  const microImpulse =
    Math.sin(tSec * 3.7 + seed * 0.19) * 0.42 +
    Math.cos(tSec * 7.9 + seed * 0.43) * 0.33 +
    Math.sin(tSec * 13.3 + seed * 0.71) * 0.25;

  // Gentle mean-reversion toward forming bar equilibrium + momentum carry from previous bar
  const barAnchor = last.open + (last.close - prev.open) * 0.12;
  const deviation = last.close - barAnchor;
  const pullBack = -deviation * 0.08;

  const tickSize = baseRange * 0.055;
  const rawNext = last.close + microImpulse * tickSize + pullBack;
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
