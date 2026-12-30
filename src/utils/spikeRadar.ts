import type { Candle, Timeframe } from '../types/trading.ts';

export type SpikeRadarStatus =
  | 'NORMAL'
  | 'COILING_PRE_SPIKE'
  | 'ACTIVE_SPIKE_UP'
  | 'ACTIVE_SPIKE_DOWN';

export interface SpikeRadarReport {
  status: SpikeRadarStatus;
  direction: 'UP' | 'DOWN' | 'BOTH' | 'NONE';
  /** Strength score 0..100 */
  intensityPct: number;
  /** Latest candle range ÷ median bar range */
  rangeRatio: number;
  /** 2-bar directional surge ÷ median bar range */
  surgeRatio: number;
  /** Volatility compression ratio (recent 4-bar avg ÷ prior 12-bar avg) */
  compressionRatio: number;
  /** Expected move start price */
  fromPrice: number;
  /** Expected move target price (or upper bound for bilateral squeeze) */
  toPrice: number;
  /** For bilateral squeeze, lower breakout bound */
  altToPrice: number | null;
  /** Timeframe-scoped horizon label */
  windowLabelEn: string;
  windowLabelUr: string;
  headlineEn: string;
  headlineUr: string;
  actionNoteEn: string;
  actionNoteUr: string;
  /** True when counter-spike trades MUST be blocked (e.g. block SELL during UP spike) */
  blocksSell: boolean;
  blocksBuy: boolean;
}

function roundTo(val: number, decimals: number): number {
  const f = Math.pow(10, Math.max(0, Math.min(6, decimals)));
  return Math.round(val * f) / f;
}

function inferDecimals(price: number): number {
  if (price >= 1000) return 2;
  if (price >= 20) return 3;
  return 5;
}

function getTimeframeHorizon(timeframe: Timeframe): {
  en: string;
  ur: string;
  rangeMult: number;
} {
  switch (timeframe) {
    case '1m':
      return { en: 'next 1–3 min', ur: 'اگلے 1 سے 3 منٹ میں', rangeMult: 1.8 };
    case '2m':
      return { en: 'next 2–6 min', ur: 'اگلے 2 سے 6 منٹ میں', rangeMult: 1.9 };
    case '5m':
      return { en: 'next 5–12 min', ur: 'اگلے 5 سے 12 منٹ میں', rangeMult: 2.0 };
    case '10m':
      return { en: 'next 10–20 min', ur: 'اگلے 10 سے 20 منٹ میں', rangeMult: 2.0 };
    case '15m':
      return { en: 'next 15–30 min', ur: 'اگلے 15 سے 30 منٹ میں', rangeMult: 2.1 };
    case '30m':
      return { en: 'next 30–60 min', ur: 'اگلے 30 سے 60 منٹ میں', rangeMult: 2.2 };
    case '1h':
      return { en: 'next 1–2 hours', ur: 'اگلے 1 سے 2 گھنٹے میں', rangeMult: 2.3 };
    case '2h':
      return { en: 'next 2–4 hours', ur: 'اگلے 2 سے 4 گھنٹے میں', rangeMult: 2.4 };
    case '4h':
      return { en: 'next 4–8 hours', ur: 'اگلے 4 سے 8 گھنٹے میں', rangeMult: 2.5 };
    case '1d':
      return { en: 'next 1–2 days', ur: 'اگلے 1 سے 2 دن میں', rangeMult: 2.5 };
  }
}

/**
 * Pure, zero-lag Spike Radar & Price-Range Predictor.
 * Detects:
 *  - Active vertical bullish/bearish spikes (blocks suicidal counter-spike entries!)
 *  - Volatility compression coils BEFORE a spike erupts, projecting expected [from → to] range
 * Strictly scoped to the user's selected timeframe (1m never predicts a 1D range!).
 */
export function evaluateSpikeRadar(params: {
  candles: Candle[] | undefined;
  currentPrice: number;
  timeframe: Timeframe;
  decimals?: number;
}): SpikeRadarReport {
  const { candles, currentPrice, timeframe } = params;
  const hz = getTimeframeHorizon(timeframe);
  const px =
    Number.isFinite(currentPrice) && currentPrice > 0
      ? currentPrice
      : candles && candles.length > 0
        ? candles[candles.length - 1].close
        : 0;
  const dec = params.decimals ?? inferDecimals(px);

  if (!candles || candles.length < 14 || px <= 0) {
    return {
      status: 'NORMAL',
      direction: 'NONE',
      intensityPct: 0,
      rangeRatio: 1,
      surgeRatio: 1,
      compressionRatio: 1,
      fromPrice: roundTo(px, dec),
      toPrice: roundTo(px, dec),
      altToPrice: null,
      windowLabelEn: hz.en,
      windowLabelUr: hz.ur,
      headlineEn: 'SPIKE RADAR: Calm',
      headlineUr: 'اسپائک ریڈار: نارمل مارکیٹ',
      actionNoteEn: 'Loading candles to measure spike volatility.',
      actionNoteUr: 'اسپائک چیک کرنے کے لیے کینڈلز لوڈ ہو رہی ہیں۔',
      blocksSell: false,
      blocksBuy: false,
    };
  }

  const recent = candles.slice(-24);
  const prior = recent.slice(0, -1);
  const prevRanges = prior
    .map((c) => Math.max(c.high - c.low, 0))
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  const medianRange = Math.max(
    prevRanges[Math.floor(prevRanges.length / 2)] ?? 0,
    px * 0.00008,
    1e-9
  );

  const last = recent[recent.length - 1];
  const prev = recent[recent.length - 2];
  const prev2 = recent[recent.length - 3];

  const liveHigh = Math.max(last.high, px);
  const liveLow = Math.min(last.low, px);
  const lastRange = Math.max(liveHigh - liveLow, 0);
  const rangeRatio = Number((lastRange / medianRange).toFixed(2));

  const signed1Bar = px - last.open;
  const signed2Bar = px - prev.open;
  const signed3Bar = px - prev2.open;
  const twoBarRatio = Number((Math.abs(signed2Bar) / medianRange).toFixed(2));
  const threeBarRatio = Number((Math.abs(signed3Bar) / medianRange).toFixed(2));
  const surgeRatio = Math.max(twoBarRatio, Number((threeBarRatio * 0.8).toFixed(2)));

  // Detect coil/squeeze BEFORE a spike erupts (last 4 bars tight vs prior 12 bars)
  const coilSlice = recent.slice(-4);
  const baseSlice = recent.slice(-16, -4);
  const coilAvg =
    coilSlice.reduce((s, c) => s + Math.max(c.high - c.low, 0), 0) / Math.max(1, coilSlice.length);
  const baseAvg = Math.max(
    baseSlice.reduce((s, c) => s + Math.max(c.high - c.low, 0), 0) / Math.max(1, baseSlice.length),
    medianRange * 0.65,
    1e-9
  );
  const compressionRatio = Number((coilAvg / baseAvg).toFixed(2));

  // Directional body momentum bias inside coil
  const last4CloseShift = coilSlice[coilSlice.length - 1].close - coilSlice[0].open;
  const isUpSurge =
    (signed2Bar > 0 && (twoBarRatio >= 2.1 || (rangeRatio >= 1.65 && signed1Bar > 0))) ||
    (signed3Bar > 0 && threeBarRatio >= 2.95 && signed1Bar >= 0);
  const isDownSurge =
    (signed2Bar < 0 && (twoBarRatio >= 2.1 || (rangeRatio >= 1.65 && signed1Bar < 0))) ||
    (signed3Bar < 0 && threeBarRatio >= 2.95 && signed1Bar <= 0);

  if (isUpSurge && !isDownSurge) {
    const projectedSpan = Math.max(medianRange * hz.rangeMult, Math.abs(signed2Bar) * 0.6);
    const maxSafeSpan = px * (timeframe === '1m' ? 0.0045 : timeframe === '5m' ? 0.0075 : 0.015);
    const finalSpan = Math.min(projectedSpan, maxSafeSpan);
    const toPrice = roundTo(px + finalSpan, dec);
    const intensityPct = Math.min(99, Math.round(52 + Math.max(rangeRatio, twoBarRatio) * 14));
    return {
      status: 'ACTIVE_SPIKE_UP',
      direction: 'UP',
      intensityPct,
      rangeRatio,
      surgeRatio,
      compressionRatio,
      fromPrice: roundTo(px, dec),
      toPrice,
      altToPrice: null,
      windowLabelEn: hz.en,
      windowLabelUr: hz.ur,
      headlineEn: `SPIKE UP (${rangeRatio}x) · ${roundTo(px, dec)} → ${toPrice}`,
      headlineUr: `اوپر اسپائک (${rangeRatio}x) · ${roundTo(px, dec)} تا ${toPrice} متوقع`,
      actionNoteEn: `Strong UP spike active (${hz.en}). SELL is BLOCKED until momentum cools or rejects.`,
      actionNoteUr: `تیز اپ اسپائک چل رہا ہے (${hz.ur})۔ اس کے خلاف SELL ہرگز نہ لگائیں — پل بیک کا انتظار کریں۔`,
      blocksSell: true,
      blocksBuy: false,
    };
  }

  if (isDownSurge && !isUpSurge) {
    const projectedSpan = Math.max(medianRange * hz.rangeMult, Math.abs(signed2Bar) * 0.6);
    const maxSafeSpan = px * (timeframe === '1m' ? 0.0045 : timeframe === '5m' ? 0.0075 : 0.015);
    const finalSpan = Math.min(projectedSpan, maxSafeSpan);
    const toPrice = roundTo(Math.max(px * 0.01, px - finalSpan), dec);
    const intensityPct = Math.min(99, Math.round(52 + Math.max(rangeRatio, twoBarRatio) * 14));
    return {
      status: 'ACTIVE_SPIKE_DOWN',
      direction: 'DOWN',
      intensityPct,
      rangeRatio,
      surgeRatio,
      compressionRatio,
      fromPrice: roundTo(px, dec),
      toPrice,
      altToPrice: null,
      windowLabelEn: hz.en,
      windowLabelUr: hz.ur,
      headlineEn: `SPIKE DOWN (${rangeRatio}x) · ${roundTo(px, dec)} → ${toPrice}`,
      headlineUr: `نیچے اسپائک (${rangeRatio}x) · ${roundTo(px, dec)} تا ${toPrice} متوقع`,
      actionNoteEn: `Strong DOWN spike active (${hz.en}). BUY is BLOCKED until drop stabilizes.`,
      actionNoteUr: `تیز ڈاؤن اسپائک چل رہا ہے (${hz.ur})۔ اس کے خلاف BUY ہرگز نہ لگائیں — سپورٹ ریجیکشن کا انتظار کریں۔`,
      blocksSell: false,
      blocksBuy: true,
    };
  }

  // Pre-Spike Volatility Squeeze / Coil Warning
  if (compressionRatio <= 0.58 && rangeRatio < 1.5) {
    const expectedSpan = Math.min(
      medianRange * (hz.rangeMult + 0.6),
      px * (timeframe === '1m' ? 0.004 : timeframe === '5m' ? 0.007 : 0.013)
    );
    const coilBias: 'UP' | 'DOWN' | 'BOTH' =
      last4CloseShift > medianRange * 0.25
        ? 'UP'
        : last4CloseShift < -medianRange * 0.25
          ? 'DOWN'
          : 'BOTH';
    const upTarget = roundTo(px + expectedSpan, dec);
    const downTarget = roundTo(Math.max(px * 0.01, px - expectedSpan), dec);
    const intensityPct = Math.min(92, Math.round((1 - compressionRatio) * 125));
    return {
      status: 'COILING_PRE_SPIKE',
      direction: coilBias,
      intensityPct,
      rangeRatio,
      surgeRatio,
      compressionRatio,
      fromPrice: roundTo(px, dec),
      toPrice: coilBias === 'DOWN' ? downTarget : upTarget,
      altToPrice: coilBias === 'BOTH' ? downTarget : null,
      windowLabelEn: hz.en,
      windowLabelUr: hz.ur,
      headlineEn:
        coilBias === 'BOTH'
          ? `PRE-SPIKE SQUEEZE · ${downTarget} ↔ ${upTarget}`
          : coilBias === 'UP'
            ? `SPIKE SOON (UP) · ${roundTo(px, dec)} → ${upTarget}`
            : `SPIKE SOON (DOWN) · ${roundTo(px, dec)} → ${downTarget}`,
      headlineUr:
        coilBias === 'BOTH'
          ? `آگے اسپائک متوقع · ${downTarget} تا ${upTarget} (${hz.ur})`
          : coilBias === 'UP'
            ? `آگے اوپر اسپائک متوقع · ${roundTo(px, dec)} تا ${upTarget}`
            : `آگے نیچے اسپائک متوقع · ${roundTo(px, dec)} تا ${downTarget}`,
      actionNoteEn: `Tight coil (${compressionRatio}x avg range) — breakout spike likely ${hz.en}. Wait for break direction.`,
      actionNoteUr: `مارکیٹ دب چکی ہے (${compressionRatio}x) — ${hz.ur} تیز اسپائک آ سکتا ہے۔ بریک آؤٹ سمت کنفرم ہونے دیں۔`,
      blocksSell: false,
      blocksBuy: false,
    };
  }

  return {
    status: 'NORMAL',
    direction: 'NONE',
    intensityPct: Math.min(45, Math.round(rangeRatio * 20)),
    rangeRatio,
    surgeRatio,
    compressionRatio,
    fromPrice: roundTo(px, dec),
    toPrice: roundTo(px + medianRange * hz.rangeMult, dec),
    altToPrice: roundTo(Math.max(px * 0.01, px - medianRange * hz.rangeMult), dec),
    windowLabelEn: hz.en,
    windowLabelUr: hz.ur,
    headlineEn: `SPIKE RADAR: Calm (${rangeRatio}x bar)`,
    headlineUr: `اسپائک ریڈار: نارمل (${rangeRatio}x کینڈل)`,
    actionNoteEn: `Expected normal ${timeframe.toUpperCase()} swing range ${hz.en}.`,
    actionNoteUr: `${timeframe.toUpperCase()} پر ${hz.ur} نارمل حرکت متوقع ہے۔`,
    blocksSell: false,
    blocksBuy: false,
  };
}
