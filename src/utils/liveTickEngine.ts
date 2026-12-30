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
  maxLength = 260
): Candle[] {
  if (!Number.isFinite(spotPrice) || spotPrice <= 0 || candles.length === 0) {
    return candles;
  }

  const roundedSpot = Number(spotPrice.toFixed(decimals));
  const stepSeconds = getIntervalStepSeconds(interval);
  const currentBucket = Math.floor(nowMs / 1000 / stepSeconds) * stepSeconds;
  const last = candles[candles.length - 1];

  if (currentBucket > last.time) {
    const next = [...candles];
    const missingSteps = Math.floor((currentBucket - last.time) / stepSeconds);
    if (missingSteps > 1 && missingSteps <= 5) {
      for (let step = 1; step < missingSteps; step++) {
        next.push({
          time: last.time + step * stepSeconds,
          open: last.close,
          high: last.close,
          low: last.close,
          close: last.close,
          volume: 0,
        });
      }
    }
    const newBar: Candle = {
      time: currentBucket,
      open: last.close,
      high: Number(Math.max(last.close, roundedSpot).toFixed(decimals)),
      low: Number(Math.min(last.close, roundedSpot).toFixed(decimals)),
      close: roundedSpot,
      volume: 12,
    };
    next.push(newBar);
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
 * Generates wall-clock deterministic, market-accurate micro-ticks tailored by asset class:
 * - Forex: crisp interbank pip fluctuations & institutional bid/ask micro-pulses
 * - Crypto / Crypto OTC: higher-energy 24/7 momentum waves & liquidity bursts
 * - Quotex OTC: smooth continuous broker progression
 * 100% wall-clock deterministic so 100+ devices stay locked on the exact same live price.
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

  const isForexSpot = asset.category === 'Forex';
  const isCryptoMarket = asset.category === 'Crypto' || asset.category === 'Crypto OTC';

  // Estimate natural bar range from completed prior bars so wave amplitude stays faithful to market volatility
  const completedSample = candles.length >= 3 ? candles.slice(-15, -1) : candles.slice(-14);
  const avgRange =
    completedSample.reduce((sum, c) => sum + Math.max(0, c.high - c.low), 0) /
    Math.max(1, completedSample.length);
  const minStep = Math.pow(10, -Math.min(asset.decimals, 5));
  const minVolRatio = isForexSpot ? 0.00018 : isCryptoMarket ? 0.00042 : 0.00025;
  const baseRange = Math.max(avgRange, last.open * minVolRatio, minStep * 4);

  const tSec = nowMs / 1000;
  const elapsedFrac = Math.min(1, Math.max(0.02, (tSec - last.time) / Math.max(1, stepSeconds)));

  // Distinct harmonic cadence per market type (OTC stays anchored smoothly to closed-bar momentum
  // instead of violent sine-wave reversals that trigger mistimed peak/trough entries).
  const microWave = isForexSpot
    ? Math.sin(tSec * 2.1 + seed * 0.19) * 0.45 +
      Math.cos(tSec * 4.4 + seed * 0.43) * 0.35 +
      Math.sin(tSec * 7.6 + seed * 0.71) * 0.20
    : isCryptoMarket
      ? Math.sin(tSec * 1.4 + seed * 0.19) * 0.50 +
        Math.cos(tSec * 3.1 + seed * 0.43) * 0.32 +
        Math.sin(tSec * 5.8 + seed * 0.71) * 0.18
      : Math.sin(tSec * 0.85 + seed * 0.19) * 0.50 +
        Math.cos(tSec * 1.9 + seed * 0.43) * 0.28 +
        Math.sin(tSec * 3.7 + seed * 0.71) * 0.14 +
        Math.sin(tSec * 6.4 + seed * 0.91) * 0.08;

  // Anchor deterministically to invariant forming-bar open + prior closed impulse (never stateful random walk)
  const closedBodyImpulse = prev.close - prev.open;
  const openStepImpulse = last.open - prev.open;
  const blendedImpulse =
    !isForexSpot && !isCryptoMarket
      ? closedBodyImpulse * 0.65 + openStepImpulse * 0.35
      : openStepImpulse;
  const driftBias = Math.max(
    -baseRange * 1.0,
    Math.min(baseRange * 1.0, blendedImpulse * (isCryptoMarket ? 0.52 : isForexSpot ? 0.58 : 0.62))
  );
  const ampScale = isForexSpot ? 0.34 : isCryptoMarket ? 0.42 : 0.14;
  const amplitude = Math.max(baseRange * ampScale, minStep * (isForexSpot ? 5 : 4));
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
