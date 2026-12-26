import type { Candle } from '../types/trading.ts';

export interface MicroTick {
  timeMs: number;
  price: number;
}

export type MicroImpulseState =
  | 'CLEAN_BREAKOUT_UP'
  | 'CLEAN_BREAKOUT_DOWN'
  | 'IMPULSE_EXHAUSTION_UP'
  | 'IMPULSE_EXHAUSTION_DOWN'
  | 'SNAPBACK_REVERSAL_UP'
  | 'SNAPBACK_REVERSAL_DOWN'
  | 'CHOPPY_NOISE'
  | 'WAIT_NEUTRAL';

export interface MicroImpulseReport {
  state: MicroImpulseState;
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  scoreBoost: number;
  blockBuy: boolean;
  blockSell: boolean;
  blockScalpChop: boolean;
  impulseRatio1s: number;
  efficiencyRatio: number;
  retraceFromPeakRatio: number;
  accelerating: boolean;
  reasonEn: string;
  reasonUr: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function computeAvgBarRange(candles: Candle[]): number {
  const sample = candles.length >= 4 ? candles.slice(-16, -1) : candles.slice(-12);
  if (sample.length === 0) return 0;
  let total = 0;
  for (const c of sample) {
    total += Math.max(0, c.high - c.low);
  }
  return total / sample.length;
}

/**
 * Computes real 1-second & sub-second tick microstructure:
 * 1. Detects huge sudden 1-second spikes (impulse exhaustion) so the bot
 *    stops chasing the top/bottom right before a snapback kills 5s/15s/30s trades.
 * 2. Detects clean, accelerating, high-efficiency breakouts so strong trades
 *    trigger FAST instead of waiting 30+ seconds for a 1m close.
 * 3. Detects ping-pong chop (low efficiency ratio) and blocks noisy 5s/15s/30s entries.
 */
export function evaluateMicroImpulse(
  ticks: MicroTick[],
  candles: Candle[],
  nowMs: number,
  options?: { isOtc?: boolean; expirySeconds?: number; fallbackAtr?: number }
): MicroImpulseReport {
  const expirySeconds = options?.expirySeconds ?? 60;
  const isScalp = expirySeconds <= 30;
  const fallbackRefPrice =
    candles.length > 0
      ? candles[candles.length - 1].close
      : ticks.length > 0
        ? ticks[ticks.length - 1].price
        : 1;
  const atrFallback =
    options?.fallbackAtr && Number.isFinite(options.fallbackAtr) && options.fallbackAtr > 0
      ? options.fallbackAtr
      : 0;
  const avgRange = Math.max(
    computeAvgBarRange(candles),
    atrFallback,
    fallbackRefPrice * 0.00035,
    1e-6
  );

  const lastCandle = candles.length > 0 ? candles[candles.length - 1] : null;
  const formingSpan = lastCandle ? Math.max(0, lastCandle.high - lastCandle.low) : 0;
  const formingBody = lastCandle ? lastCandle.close - lastCandle.open : 0;
  const formingUpperWick = lastCandle
    ? lastCandle.high - Math.max(lastCandle.open, lastCandle.close)
    : 0;
  const formingLowerWick = lastCandle
    ? Math.min(lastCandle.open, lastCandle.close) - lastCandle.low
    : 0;
  const upperWickRatio = formingSpan > 0 ? formingUpperWick / formingSpan : 0;
  const lowerWickRatio = formingSpan > 0 ? formingLowerWick / formingSpan : 0;

  // Keep fresh ticks inside the last 10 seconds
  const recent = ticks
    .filter((t) => Number.isFinite(t.price) && t.price > 0 && nowMs - t.timeMs <= 10_000)
    .sort((a, b) => a.timeMs - b.timeMs);

  // Fallback when fewer than 5 live ticks are available (e.g. cold radar scan / SSR)
  if (recent.length < 5) {
    if (lastCandle && formingSpan > avgRange * 1.45) {
      if (formingBody > 0 && upperWickRatio >= 0.34) {
        return {
          state: 'IMPULSE_EXHAUSTION_UP',
          bias: 'NEUTRAL',
          scoreBoost: 0,
          blockBuy: true,
          blockSell: false,
          blockScalpChop: false,
          impulseRatio1s: Number((formingSpan / avgRange).toFixed(2)),
          efficiencyRatio: 0.5,
          retraceFromPeakRatio: Number(upperWickRatio.toFixed(2)),
          accelerating: false,
          reasonEn: `1s Spike Guard: stretched bullish bar (${(formingSpan / avgRange).toFixed(1)}x avg) rejecting high — blocking BUY top-chase.`,
          reasonUr: `1 سیکنڈ اسپائک گارڈ: بڑی سبز کینڈل (${(formingSpan / avgRange).toFixed(1)}x) اوپر سے ریجیکٹ ہو رہی ہے — ٹاپ پر بائے روک دیا گیا۔`,
        };
      }
      if (formingBody < 0 && lowerWickRatio >= 0.34) {
        return {
          state: 'IMPULSE_EXHAUSTION_DOWN',
          bias: 'NEUTRAL',
          scoreBoost: 0,
          blockBuy: false,
          blockSell: true,
          blockScalpChop: false,
          impulseRatio1s: Number((formingSpan / avgRange).toFixed(2)),
          efficiencyRatio: 0.5,
          retraceFromPeakRatio: Number(lowerWickRatio.toFixed(2)),
          accelerating: false,
          reasonEn: `1s Spike Guard: stretched bearish bar (${(formingSpan / avgRange).toFixed(1)}x avg) rejecting low — blocking SELL bottom-chase.`,
          reasonUr: `1 سیکنڈ اسپائک گارڈ: بڑی سرخ کینڈل (${(formingSpan / avgRange).toFixed(1)}x) نیچے سے ریجیکٹ ہو رہی ہے — باٹم پر سیل روک دیا گیا۔`,
        };
      }
    }
    return {
      state: 'WAIT_NEUTRAL',
      bias: 'NEUTRAL',
      scoreBoost: 0,
      blockBuy: false,
      blockSell: false,
      blockScalpChop: false,
      impulseRatio1s: 0,
      efficiencyRatio: 0.5,
      retraceFromPeakRatio: 0,
      accelerating: false,
      reasonEn: 'Micro-tick buffer warming up.',
      reasonUr: 'مائیکرو ٹک ڈیٹا جمع ہو رہا ہے۔',
    };
  }

  const latest = recent[recent.length - 1];
  const latestMs = latest.timeMs;

  // Anchor the ~1.4s impulse window to the latest tick at or before the cutoff so we never clip the start of a sudden 1s spike
  const cutoff1s = latestMs - 1400;
  let start1sIdx = 0;
  for (let i = 0; i < recent.length - 1; i++) {
    if (recent[i].timeMs <= cutoff1s) {
      start1sIdx = i;
    } else {
      break;
    }
  }
  const start1s = recent[start1sIdx];
  const prevWindowTicks = recent.filter(
    (t) => t.timeMs <= start1s.timeMs && latestMs - t.timeMs <= 4200
  );
  const effTicks = recent.filter((t) => latestMs - t.timeMs <= 6500);
  const usedEffTicks = effTicks.length >= 4 ? effTicks : recent;

  const net1s = latest.price - start1s.price;
  const dt1s = Math.max(0.25, (latest.timeMs - start1s.timeMs) / 1000);
  const speed1s = Math.abs(net1s) / dt1s;
  const normalized1sMove = Math.abs(net1s) / Math.max(1, dt1s / 1.2);
  const impulseRatio1s = normalized1sMove / avgRange;

  let speedPrev = speed1s;
  if (prevWindowTicks.length >= 2) {
    const pFirst = prevWindowTicks[0];
    const pLast = prevWindowTicks[prevWindowTicks.length - 1];
    const dtPrev = Math.max(0.3, (pLast.timeMs - pFirst.timeMs) / 1000);
    speedPrev = Math.abs(pLast.price - pFirst.price) / dtPrev;
  }
  const accelerating = speed1s >= speedPrev * 0.9;

  // Peak/trough inside the last 3.5 seconds to measure immediate snapback / retrace
  const peakWindow = recent.filter((t) => latestMs - t.timeMs <= 3500);
  const win = peakWindow.length >= 3 ? peakWindow : recent;
  let winHigh = -Infinity;
  let winLow = Infinity;
  for (const t of win) {
    if (t.price > winHigh) winHigh = t.price;
    if (t.price < winLow) winLow = t.price;
  }
  const winSpan = Math.max(0, winHigh - winLow);
  const winSpanRatio = winSpan / avgRange;
  const retraceFromHigh = winSpan > 0 ? clamp((winHigh - latest.price) / winSpan, 0, 1) : 0;
  const retraceFromLow = winSpan > 0 ? clamp((latest.price - winLow) / winSpan, 0, 1) : 0;

  // Kaufman-style directional efficiency ratio across last ~6.5s
  let pathLen = 0;
  let upSteps = 0;
  let downSteps = 0;
  for (let i = 1; i < usedEffTicks.length; i++) {
    const diff = usedEffTicks[i].price - usedEffTicks[i - 1].price;
    pathLen += Math.abs(diff);
    if (diff > 0) upSteps++;
    else if (diff < 0) downSteps++;
  }
  const netEff = usedEffTicks[usedEffTicks.length - 1].price - usedEffTicks[0].price;
  const efficiencyRatio = pathLen > 0 ? Math.abs(netEff) / pathLen : 0;

  const isUpSpike = winSpanRatio >= 0.72 && winHigh - win[0].price >= winSpan * 0.6;
  const isDownSpike = winSpanRatio >= 0.72 && win[0].price - winLow >= winSpan * 0.6;

  // 1. Snapback Reversal: huge 1s spike ALREADY sharply snapped back (> 35% retrace)
  if (isUpSpike && retraceFromHigh >= 0.38 && net1s < 0) {
    return {
      state: 'SNAPBACK_REVERSAL_DOWN',
      bias: 'DOWN',
      scoreBoost: 12,
      blockBuy: true,
      blockSell: false,
      blockScalpChop: false,
      impulseRatio1s: Number(impulseRatio1s.toFixed(2)),
      efficiencyRatio: Number(efficiencyRatio.toFixed(2)),
      retraceFromPeakRatio: Number(retraceFromHigh.toFixed(2)),
      accelerating: false,
      reasonEn: `1s Snapback DOWN: big spike UP (${winSpanRatio.toFixed(2)}x bar) rejected ${Math.round(retraceFromHigh * 100)}% from peak — blocking BUY, favoring quick pullback DOWN.`,
      reasonUr: `1 سیکنڈ اسنیپ بیک ڈاؤن: بڑی اوپر کی اسپائک (${winSpanRatio.toFixed(2)}x) پیک سے ${Math.round(retraceFromHigh * 100)}% گر گئی — بائے روک کر ڈاؤن ریورسل دیکھا جا رہا ہے۔`,
    };
  }
  if (isDownSpike && retraceFromLow >= 0.38 && net1s > 0) {
    return {
      state: 'SNAPBACK_REVERSAL_UP',
      bias: 'UP',
      scoreBoost: 12,
      blockBuy: false,
      blockSell: true,
      blockScalpChop: false,
      impulseRatio1s: Number(impulseRatio1s.toFixed(2)),
      efficiencyRatio: Number(efficiencyRatio.toFixed(2)),
      retraceFromPeakRatio: Number(retraceFromLow.toFixed(2)),
      accelerating: false,
      reasonEn: `1s Snapback UP: big drop (${winSpanRatio.toFixed(2)}x bar) bounced ${Math.round(retraceFromLow * 100)}% off low — blocking SELL, favoring bounce UP.`,
      reasonUr: `1 سیکنڈ اسنیپ بیک اپ: بڑی نیچے کی اسپائک (${winSpanRatio.toFixed(2)}x) لو سے ${Math.round(retraceFromLow * 100)}% اوپر آ گئی — سیل روک کر اپ باؤنس دیکھا جا رہا ہے۔`,
    };
  }

  // 2. Impulse Exhaustion: huge 1s spike still stretched/decelerating near peak or bottom — DO NOT CHASE!
  const stretchedBarUp = formingSpan >= avgRange * 1.35 && formingBody > 0 && upperWickRatio >= 0.25;
  const stretchedBarDown = formingSpan >= avgRange * 1.35 && formingBody < 0 && lowerWickRatio >= 0.25;

  const stallAfterSpikeUp = isUpSpike && (retraceFromHigh >= 0.2 || (!accelerating && (efficiencyRatio < 0.88 || winSpanRatio >= 1.45)));
  const stallAfterSpikeDown = isDownSpike && (retraceFromLow >= 0.2 || (!accelerating && (efficiencyRatio < 0.88 || winSpanRatio >= 1.45)));

  if (
    (impulseRatio1s >= 0.72 && net1s > 0) ||
    stallAfterSpikeUp ||
    stretchedBarUp
  ) {
    return {
      state: 'IMPULSE_EXHAUSTION_UP',
      bias: 'NEUTRAL',
      scoreBoost: 0,
      blockBuy: true,
      blockSell: false,
      blockScalpChop: false,
      impulseRatio1s: Number(Math.max(impulseRatio1s, winSpanRatio).toFixed(2)),
      efficiencyRatio: Number(efficiencyRatio.toFixed(2)),
      retraceFromPeakRatio: Number(retraceFromHigh.toFixed(2)),
      accelerating,
      reasonEn: `1s Exhaustion Guard: huge jump UP (${Math.max(impulseRatio1s, winSpanRatio).toFixed(2)}x avg bar) risks instant snapback — blocking top-chase BUY.`,
      reasonUr: `1 سیکنڈ ایگزاسشن گارڈ: اچانک بڑی کینڈل اوپر گئی (${Math.max(impulseRatio1s, winSpanRatio).toFixed(2)}x) — ریورس جھٹکے سے بچنے کے لیے ٹاپ پر بائے روک دیا گیا۔`,
    };
  }

  if (
    (impulseRatio1s >= 0.72 && net1s < 0) ||
    stallAfterSpikeDown ||
    stretchedBarDown
  ) {
    return {
      state: 'IMPULSE_EXHAUSTION_DOWN',
      bias: 'NEUTRAL',
      scoreBoost: 0,
      blockBuy: false,
      blockSell: true,
      blockScalpChop: false,
      impulseRatio1s: Number(Math.max(impulseRatio1s, winSpanRatio).toFixed(2)),
      efficiencyRatio: Number(efficiencyRatio.toFixed(2)),
      retraceFromPeakRatio: Number(retraceFromLow.toFixed(2)),
      accelerating,
      reasonEn: `1s Exhaustion Guard: huge drop DOWN (${Math.max(impulseRatio1s, winSpanRatio).toFixed(2)}x avg bar) risks instant bounce — blocking bottom-chase SELL.`,
      reasonUr: `1 سیکنڈ ایگزاسشن گارڈ: اچانک بڑی کینڈل نیچے گری (${Math.max(impulseRatio1s, winSpanRatio).toFixed(2)}x) — باؤنس سے بچنے کے لیے باٹم پر سیل روک دیا گیا۔`,
    };
  }

  // 3. Choppy Noise Guard: random zig-zag destroys 5s / 15s / 30s win rate
  const minEffForClean = options?.isOtc ? 0.56 : 0.52;
  if (isScalp && usedEffTicks.length >= 6 && efficiencyRatio < 0.34) {
    return {
      state: 'CHOPPY_NOISE',
      bias: 'NEUTRAL',
      scoreBoost: 0,
      blockBuy: false,
      blockSell: false,
      blockScalpChop: true,
      impulseRatio1s: Number(impulseRatio1s.toFixed(2)),
      efficiencyRatio: Number(efficiencyRatio.toFixed(2)),
      retraceFromPeakRatio: 0,
      accelerating: false,
      reasonEn: `Micro-Chop Guard: noisy back-and-forth ticks (efficiency ${Math.round(efficiencyRatio * 100)}%) — skipping ${expirySeconds}s coin-flip.`,
      reasonUr: `مائیکرو چوپ گارڈ: مارکیٹ تیز آگے پیچھے ہل رہی ہے (${Math.round(efficiencyRatio * 100)}%) — ${expirySeconds}s کی غلط ٹریڈ روک دی گئی۔`,
    };
  }

  // 4. Clean Accelerating Institutional Micro-Breakout (FAST early signal!)
  if (
    impulseRatio1s >= 0.14 &&
    impulseRatio1s < 0.72 &&
    efficiencyRatio >= minEffForClean &&
    accelerating
  ) {
    const upperWickBlocking = formingBody > 0 && upperWickRatio > 0.38;
    const lowerWickBlocking = formingBody < 0 && lowerWickRatio > 0.38;
    if (net1s > 0 && netEff > 0 && upSteps >= downSteps + 1 && retraceFromHigh <= 0.18 && !upperWickBlocking) {
      return {
        state: 'CLEAN_BREAKOUT_UP',
        bias: 'UP',
        scoreBoost: isScalp ? 18 : 11,
        blockBuy: false,
        blockSell: true,
        blockScalpChop: false,
        impulseRatio1s: Number(impulseRatio1s.toFixed(2)),
        efficiencyRatio: Number(efficiencyRatio.toFixed(2)),
        retraceFromPeakRatio: Number(retraceFromHigh.toFixed(2)),
        accelerating: true,
        reasonEn: `Clean 1s Breakout UP (${Math.round(efficiencyRatio * 100)}% smooth flow, ${impulseRatio1s.toFixed(2)}x bar) — early momentum entry ready.`,
        reasonUr: `صاف 1 سیکنڈ بریک آؤٹ اپ (${Math.round(efficiencyRatio * 100)}% سمت ایک جیسی) — تیز مومینٹم کنفرم ہے۔`,
      };
    }
    if (net1s < 0 && netEff < 0 && downSteps >= upSteps + 1 && retraceFromLow <= 0.18 && !lowerWickBlocking) {
      return {
        state: 'CLEAN_BREAKOUT_DOWN',
        bias: 'DOWN',
        scoreBoost: isScalp ? 18 : 11,
        blockBuy: true,
        blockSell: false,
        blockScalpChop: false,
        impulseRatio1s: Number(impulseRatio1s.toFixed(2)),
        efficiencyRatio: Number(efficiencyRatio.toFixed(2)),
        retraceFromPeakRatio: Number(retraceFromLow.toFixed(2)),
        accelerating: true,
        reasonEn: `Clean 1s Breakout DOWN (${Math.round(efficiencyRatio * 100)}% smooth flow, ${impulseRatio1s.toFixed(2)}x bar) — early momentum entry ready.`,
        reasonUr: `صاف 1 سیکنڈ بریک آؤٹ ڈاؤن (${Math.round(efficiencyRatio * 100)}% سمت ایک جیسی) — تیز مومینٹم کنفرم ہے۔`,
      };
    }
  }

  return {
    state: 'WAIT_NEUTRAL',
    bias: 'NEUTRAL',
    scoreBoost: 0,
    blockBuy: false,
    blockSell: false,
    blockScalpChop: false,
    impulseRatio1s: Number(impulseRatio1s.toFixed(2)),
    efficiencyRatio: Number(efficiencyRatio.toFixed(2)),
    retraceFromPeakRatio: Number(Math.max(retraceFromHigh, retraceFromLow).toFixed(2)),
    accelerating,
    reasonEn: 'Micro-ticks balanced — waiting for clean breakout or rejection.',
    reasonUr: 'مائیکرو ٹکس متوازن ہیں — صاف بریک آؤٹ یا ریجیکشن کا انتظار۔',
  };
}
