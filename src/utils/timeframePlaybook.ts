import type { Candle, TechnicalSummary, Timeframe } from '../types/trading.ts';

export type PlaybookSetupId =
  | 'BB_EXTREME_SNAPBACK'
  | 'STREAK_EXHAUSTION_FADE'
  | 'CLIMAX_SPIKE_FADE'
  | 'EMA21_TREND_PULLBACK'
  | 'CONTINUATION_PULLBACK'
  | 'NONE';

export interface TimeframePlaybookResult {
  timeframeBucket: '1m' | '5m' | '10m' | 'SWING';
  setupId: PlaybookSetupId;
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  scoreBoost: number;
  /** True when the last closed candle is chasing an over-extended outer-band/climax move. */
  chaseBlockDirection: 'UP' | 'DOWN' | null;
  /** True when an A+ mean-reversion or EMA21 pullback confirms against noisy macro lag. */
  overridesSoftMtfLag: boolean;
  labelEn: string;
  labelUr: string;
  reasonEn: string;
  reasonUr: string;
}

function computeSmaAndStd(closes: number[], period: number): { mean: number; std: number } | null {
  if (closes.length < period) return null;
  const slice = closes.slice(-period);
  let sum = 0;
  for (const v of slice) sum += v;
  const mean = sum / period;
  let variance = 0;
  for (const v of slice) variance += (v - mean) ** 2;
  return { mean, std: Math.sqrt(variance / period) };
}

function computeAvgRange(bars: Candle[], period = 14): number {
  const slice = bars.slice(-period);
  if (slice.length === 0) return 0;
  let total = 0;
  for (const b of slice) total += Math.max(b.high - b.low, 0);
  return total / slice.length;
}

/**
 * Pure, empirically calibrated timeframe-specific playbook for 1m, 5m, and 10m execution:
 * - 1m (Binary/Scalp Sniper): Mean-reversion at Bollinger ±1.85σ + RSI extreme, 3-bar climax/streak fade,
 *   and hard anti-chase guard against buying extended outer-band spikes.
 * - 5m (Structure/Pullback): EMA21 trend pullback inside aligned EMA9/21/50 + BB/RSI exhaustion fade.
 * - 10m (Continuation): Confirmed multi-bar trend pullback to value zone without chasing climax candles.
 */
export function evaluateTimeframePlaybook(params: {
  candles: Candle[];
  technical: TechnicalSummary;
  timeframe: Timeframe;
  expirySeconds: number;
  isOtcMode: boolean;
}): TimeframePlaybookResult {
  const { candles, technical, timeframe, expirySeconds, isOtcMode } = params;
  const bucket: TimeframePlaybookResult['timeframeBucket'] =
    timeframe === '1m' || expirySeconds <= 90
      ? '1m'
      : timeframe === '5m' || expirySeconds <= 360
        ? '5m'
        : timeframe === '10m' || expirySeconds <= 900
          ? '10m'
          : isOtcMode
            ? '5m'
            : 'SWING';

  const neutral: TimeframePlaybookResult = {
    timeframeBucket: bucket,
    setupId: 'NONE',
    bias: 'NEUTRAL',
    scoreBoost: 0,
    chaseBlockDirection: null,
    overridesSoftMtfLag: false,
    labelEn: `${bucket.toUpperCase()} Playbook Scanning`,
    labelUr: `${bucket.toUpperCase()} پلے بک سکیننگ`,
    reasonEn: 'Waiting for clean value-zone pullback or exhaustion reversal.',
    reasonUr: 'صاف پل بیک یا ایگزاسٹن ریورسل کا انتظار ہے۔',
  };

  if (candles.length < 22) return neutral;

  // Use last completed candle when a live forming bar is present (avoid intrabar repainting flips)
  const closed = candles.length >= 25 ? candles.slice(0, -1) : candles;
  const c1 = closed[closed.length - 1];
  const c2 = closed[closed.length - 2];
  const c3 = closed[closed.length - 3];
  if (!c1 || !c2 || !c3) return neutral;

  const closes = closed.map((c) => c.close);
  const bb = computeSmaAndStd(closes, 20);
  if (!bb || bb.std <= 0) return neutral;

  const zScore = (c1.close - bb.mean) / bb.std;
  const avgRange = Math.max(computeAvgRange(closed.slice(0, -1), 14), technical.atr14 || 0, 1e-12);
  const body = Math.abs(c1.close - c1.open);
  const range = Math.max(c1.high - c1.low, 1e-12);
  const isBull1 = c1.close > c1.open;
  const isBear1 = c1.close < c1.open;
  const isBull2 = c2.close > c2.open;
  const isBear2 = c2.close < c2.open;
  const isBull3 = c3.close > c3.open;
  const isBear3 = c3.close < c3.open;
  const rsi = technical.rsi14;
  const e9 = technical.ema9;
  const e21 = technical.ema21;
  const e50 = technical.ema50;
  const bullEmaStack = e9 > e21 && e21 > e50 && e50 > 0;
  const bearEmaStack = e9 < e21 && e21 < e50 && e50 > 0;

  // Anti-chase detection: only block genuinely overextended outer-band euphoria or climax spikes
  // (never penalize healthy trending OTC breakout candles with RSI 55-64).
  const chaseRsiHigh = isOtcMode ? 66 : 63;
  const chaseRsiLow = isOtcMode ? 34 : 37;
  const climaxMult = isOtcMode ? 1.9 : 1.5;
  let chaseBlockDirection: 'UP' | 'DOWN' | null = null;
  if (
    (zScore >= 1.8 && rsi >= chaseRsiHigh && isBull1) ||
    (isBull1 && body >= avgRange * climaxMult && zScore >= 1.65 && rsi >= (isOtcMode ? 62 : 58)) ||
    (isBull1 && isBull2 && isBull3 && zScore >= 1.55 && rsi >= chaseRsiHigh)
  ) {
    chaseBlockDirection = 'UP';
  } else if (
    (zScore <= -1.8 && rsi <= chaseRsiLow && isBear1) ||
    (isBear1 && body >= avgRange * climaxMult && zScore <= -1.65 && rsi <= (isOtcMode ? 38 : 42)) ||
    (isBear1 && isBear2 && isBear3 && zScore <= -1.55 && rsi <= chaseRsiLow)
  ) {
    chaseBlockDirection = 'DOWN';
  }

  // 1) BB ±1.85σ + RSI genuine exhaustion snapback (avoid fading healthy mid-RSI trends!)
  const snapRsiHigh = isOtcMode ? 66 : 62;
  const snapRsiLow = isOtcMode ? 34 : 38;
  if (zScore >= 1.85 && rsi >= snapRsiHigh && (isBull1 || c1.high > bb.mean + 1.9 * bb.std)) {
    return {
      timeframeBucket: bucket,
      setupId: 'BB_EXTREME_SNAPBACK',
      bias: 'DOWN',
      scoreBoost: bucket === '1m' ? 22 : 18,
      chaseBlockDirection: 'UP',
      overridesSoftMtfLag: true,
      labelEn: `${bucket.toUpperCase()} BB Upper Snapback SELL`,
      labelUr: `${bucket.toUpperCase()} بولنجر اوپری بینڈ ریورسل SELL`,
      reasonEn: `Price stretched +${zScore.toFixed(2)}σ above mean with RSI ${rsi.toFixed(0)} — mean-reversion pullback DOWN favored.`,
      reasonUr: `قیمت اوسط سے +${zScore.toFixed(2)}σ اوپر کھنچ چکی ہے (RSI ${rsi.toFixed(0)}) — اب نیچے واپسی (SELL) مضبوط ہے۔`,
    };
  }
  if (zScore <= -1.85 && rsi <= snapRsiLow && (isBear1 || c1.low < bb.mean - 1.9 * bb.std)) {
    return {
      timeframeBucket: bucket,
      setupId: 'BB_EXTREME_SNAPBACK',
      bias: 'UP',
      scoreBoost: bucket === '1m' ? 22 : 18,
      chaseBlockDirection: 'DOWN',
      overridesSoftMtfLag: true,
      labelEn: `${bucket.toUpperCase()} BB Lower Snapback BUY`,
      labelUr: `${bucket.toUpperCase()} بولنجر نچلے بینڈ ریورسل BUY`,
      reasonEn: `Price stretched ${zScore.toFixed(2)}σ below mean with RSI ${rsi.toFixed(0)} — mean-reversion bounce UP favored.`,
      reasonUr: `قیمت اوسط سے ${zScore.toFixed(2)}σ نیچے کھنچ چکی ہے (RSI ${rsi.toFixed(0)}) — اب اوپر باؤنس (BUY) مضبوط ہے۔`,
    };
  }

  // 2) Giant Climax Spike Fade (only true oversized climax spikes outside BB ±1.65σ)
  if (
    isBull1 &&
    body >= avgRange * climaxMult &&
    body / range >= 0.58 &&
    zScore >= 1.65 &&
    rsi >= (isOtcMode ? 64 : 58)
  ) {
    return {
      timeframeBucket: bucket,
      setupId: 'CLIMAX_SPIKE_FADE',
      bias: 'DOWN',
      scoreBoost: bucket === '1m' ? 20 : 16,
      chaseBlockDirection: 'UP',
      overridesSoftMtfLag: true,
      labelEn: `${bucket.toUpperCase()} Bull Climax Fade SELL`,
      labelUr: `${bucket.toUpperCase()} بڑی سبز سپائیک واپسی SELL`,
      reasonEn: `Oversized green spike (${(body / avgRange).toFixed(1)}x avg bar) stretched +${zScore.toFixed(2)}σ — exhaustion snapback DOWN.`,
      reasonUr: `اچانک بڑی سبز کینڈل (${(body / avgRange).toFixed(1)}x) بہت اوپر نکل گئی — واپسی SELL کا مضبوط امکان ہے۔`,
    };
  }
  if (
    isBear1 &&
    body >= avgRange * climaxMult &&
    body / range >= 0.58 &&
    zScore <= -1.65 &&
    rsi <= (isOtcMode ? 36 : 42)
  ) {
    return {
      timeframeBucket: bucket,
      setupId: 'CLIMAX_SPIKE_FADE',
      bias: 'UP',
      scoreBoost: bucket === '1m' ? 20 : 16,
      chaseBlockDirection: 'DOWN',
      overridesSoftMtfLag: true,
      labelEn: `${bucket.toUpperCase()} Bear Climax Fade BUY`,
      labelUr: `${bucket.toUpperCase()} بڑی سرخ سپائیک واپسی BUY`,
      reasonEn: `Oversized red spike (${(body / avgRange).toFixed(1)}x avg bar) stretched ${zScore.toFixed(2)}σ — exhaustion bounce UP.`,
      reasonUr: `اچانک بڑی سرخ کینڈل (${(body / avgRange).toFixed(1)}x) بہت نیچے گر گئی — باؤنس BUY کا مضبوط امکان ہے۔`,
    };
  }

  // 3) 3-Candle Exhaustion Streak Fade near outer band (only when RSI is genuinely stretched)
  if (isBull1 && isBull2 && isBull3 && zScore >= 1.45 && rsi >= (isOtcMode ? 64 : 60)) {
    return {
      timeframeBucket: bucket,
      setupId: 'STREAK_EXHAUSTION_FADE',
      bias: 'DOWN',
      scoreBoost: bucket === '1m' ? 16 : 14,
      chaseBlockDirection: 'UP',
      overridesSoftMtfLag: false,
      labelEn: `${bucket.toUpperCase()} 3-Bar Exhaustion SELL`,
      labelUr: `${bucket.toUpperCase()} 3-کینڈل تھکاوٹ SELL`,
      reasonEn: `3 consecutive green bars pushed +${zScore.toFixed(2)}σ with RSI ${rsi.toFixed(0)} — short-term pullback DOWN favored.`,
      reasonUr: `لگاتار 3 سبز کینڈلز کے بعد خریدار تھک گئے ہیں (RSI ${rsi.toFixed(0)}) — مختصر واپسی SELL۔`,
    };
  }
  if (isBear1 && isBear2 && isBear3 && zScore <= -1.45 && rsi <= (isOtcMode ? 38 : 40)) {
    return {
      timeframeBucket: bucket,
      setupId: 'STREAK_EXHAUSTION_FADE',
      bias: 'UP',
      scoreBoost: bucket === '1m' ? 16 : 14,
      chaseBlockDirection: 'DOWN',
      overridesSoftMtfLag: false,
      labelEn: `${bucket.toUpperCase()} 3-Bar Exhaustion BUY`,
      labelUr: `${bucket.toUpperCase()} 3-کینڈل تھکاوٹ BUY`,
      reasonEn: `3 consecutive red bars pushed ${zScore.toFixed(2)}σ with RSI ${rsi.toFixed(0)} — short-term bounce UP favored.`,
      reasonUr: `لگاتار 3 سرخ کینڈلز کے بعد بیچنے والے تھک گئے ہیں (RSI ${rsi.toFixed(0)}) — مختصر باؤنس BUY۔`,
    };
  }

  // 4) 5m / 10m / Swing Trend Pullback to EMA21 (counter-color pullback bar holding above EMA50)
  if ((bucket === '5m' || bucket === '10m' || bucket === 'SWING') && bullEmaStack) {
    if (isBear1 && c1.low <= e21 * 1.0008 && c1.close >= e50 && rsi >= 38 && rsi <= 62) {
      return {
        timeframeBucket: bucket,
        setupId: 'EMA21_TREND_PULLBACK',
        bias: 'UP',
        scoreBoost: bucket === '5m' ? 20 : 18,
        chaseBlockDirection,
        overridesSoftMtfLag: true,
        labelEn: `${bucket.toUpperCase()} EMA21 Trend Pullback BUY`,
        labelUr: `${bucket.toUpperCase()} EMA21 ٹرینڈ پل بیک BUY`,
        reasonEn: `Uptrend (EMA9>21>50) red pullback held EMA50 value zone — institutional BUY continuation.`,
        reasonUr: `اپ ٹرینڈ میں سرخ پل بیک EMA21/50 سپورٹ پر رکا — خریداری (BUY) جاری رہنے کا مضبوط موقع۔`,
      };
    }
  }
  if ((bucket === '5m' || bucket === '10m' || bucket === 'SWING') && bearEmaStack) {
    if (isBull1 && c1.high >= e21 * 0.9992 && c1.close <= e50 && rsi >= 38 && rsi <= 62) {
      return {
        timeframeBucket: bucket,
        setupId: 'EMA21_TREND_PULLBACK',
        bias: 'DOWN',
        scoreBoost: bucket === '5m' ? 20 : 18,
        chaseBlockDirection,
        overridesSoftMtfLag: true,
        labelEn: `${bucket.toUpperCase()} EMA21 Trend Pullback SELL`,
        labelUr: `${bucket.toUpperCase()} EMA21 ٹرینڈ پل بیک SELL`,
        reasonEn: `Downtrend (EMA9<21<50) green pullback rejected EMA50 value zone — institutional SELL continuation.`,
        reasonUr: `ڈاؤن ٹرینڈ میں سبز پل بیک EMA21/50 مزاحمت سے رکا — فروخت (SELL) جاری رہنے کا مضبوط موقع۔`,
      };
    }
  }

  // 5) 10m gentle value-zone pullback continuation when price hugs EMA21 in aligned trend
  if (bucket === '10m' && !chaseBlockDirection) {
    if (bullEmaStack && c1.close > e21 && c2.low <= e21 * 1.001 && isBull1 && rsi >= 46 && rsi <= 63) {
      return {
        timeframeBucket: '10m',
        setupId: 'CONTINUATION_PULLBACK',
        bias: 'UP',
        scoreBoost: 15,
        chaseBlockDirection,
        overridesSoftMtfLag: true,
        labelEn: '10M Continuation Pullback BUY',
        labelUr: '10M تسلسل پل بیک BUY',
        reasonEn: '10m uptrend bounced cleanly off EMA21 value zone without climax exhaustion.',
        reasonUr: '10 منٹ کے اپ ٹرینڈ میں EMA21 سے صاف باؤنس ملا ہے۔',
      };
    }
    if (bearEmaStack && c1.close < e21 && c2.high >= e21 * 0.999 && isBear1 && rsi <= 54 && rsi >= 37) {
      return {
        timeframeBucket: '10m',
        setupId: 'CONTINUATION_PULLBACK',
        bias: 'DOWN',
        scoreBoost: 15,
        chaseBlockDirection,
        overridesSoftMtfLag: true,
        labelEn: '10M Continuation Pullback SELL',
        labelUr: '10M تسلسل پل بیک SELL',
        reasonEn: '10m downtrend rejected EMA21 value zone cleanly without climax exhaustion.',
        reasonUr: '10 منٹ کے ڈاؤن ٹرینڈ میں EMA21 سے صاف ریجیکشن ملی ہے۔',
      };
    }
  }

  return { ...neutral, chaseBlockDirection };
}
