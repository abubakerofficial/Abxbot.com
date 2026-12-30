import type { Candle } from '../types/trading.ts';
import type { MultiTimeframeMatrix } from './tradingBrain.ts';

export type ForexHoldClass = 'SCALP' | 'INTRADAY' | 'SWING' | 'POSITION_1D';

export type OneMinuteSniperStatus = 'READY' | 'PULLBACK' | 'OVEREXTENDED' | 'NEUTRAL';

export interface OneMinuteSniperResult {
  status: OneMinuteSniperStatus;
  patternEn: string;
  patternUr: string;
  scoreBoost: number;
  entryPrice: number | null;
}

export interface ForexHoldPlan {
  holdClass: ForexHoldClass;
  estimatedHoldMinutes: number;
  holdLabelEn: string;
  holdLabelUr: string;
  recommendedLot: 0.01 | 0.05 | 0.1;
  lotHintEn: string;
  lotHintUr: string;
  endingPointTrap: boolean;
  endingPointWallPrice: number | null;
  endingPointReasonEn: string | null;
  endingPointReasonUr: string | null;
  moveExtensionPct: number;
  oneMinuteConfirm: OneMinuteSniperResult;
  roadMapSummaryEn: string;
  roadMapSummaryUr: string;
}

function calcEma(values: number[], period: number): number {
  if (values.length === 0) return 0;
  const k = 2 / (period + 1);
  let ema = values[0];
  for (let i = 1; i < values.length; i += 1) {
    ema = values[i] * k + ema * (1 - k);
  }
  return ema;
}

function calcAtr(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const start = Math.max(1, candles.length - period);
  let sum = 0;
  let count = 0;
  for (let i = start; i < candles.length; i += 1) {
    const curr = candles[i];
    const prev = candles[i - 1];
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prev.close),
      Math.abs(curr.low - prev.close)
    );
    sum += tr;
    count += 1;
  }
  return count > 0 ? sum / count : 0;
}

export function formatHoldMinutesEn(mins: number): string {
  if (mins >= 1440) {
    const days = Math.round((mins / 1440) * 10) / 10;
    return `~${days}d+`;
  }
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem >= 15 ? `~${hrs}h ${rem}m` : `~${hrs}h`;
  }
  return `~${Math.max(1, Math.round(mins))}m`;
}

export function formatHoldMinutesUr(mins: number): string {
  if (mins >= 1440) {
    const days = Math.round((mins / 1440) * 10) / 10;
    return `تقریباً ${days} دن+`;
  }
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem >= 15 ? `تقریباً ${hrs} گھنٹے ${rem} منٹ` : `تقریباً ${hrs} گھنٹے`;
  }
  return `تقریباً ${Math.max(1, Math.round(mins))} منٹ`;
}

/**
 * Top-down 1-minute micro-structure sniper entry strategy for Forex long/swing trades.
 * Reads recent 1m bars to time BOS breakouts & EMA9/21 pullback reclaims inside the HTF trend,
 * while flagging stretched 1m spikes so traders never chase the top/bottom of a candle.
 */
export function evaluateOneMinuteSniperEntry(
  lowerTfCandles: Candle[] | undefined,
  isCandidateUp: boolean
): OneMinuteSniperResult {
  if (!lowerTfCandles || lowerTfCandles.length < 10) {
    return {
      status: 'NEUTRAL',
      patternEn: '1m bars loading',
      patternUr: '1 منٹ چارٹ لوڈ ہو رہا ہے',
      scoreBoost: 0,
      entryPrice: null,
    };
  }

  const slice = lowerTfCandles.slice(-24);
  const closes = slice.map((c) => c.close);
  const ema9 = calcEma(closes, 9);
  const ema21 = calcEma(closes, 21);
  const atr1m = Math.max(calcAtr(slice, 12), closes[closes.length - 1] * 0.00005);

  const last = slice[slice.length - 1];
  const prev = slice[slice.length - 2];
  const prior = slice.slice(-12, -2);
  const prevSwingHigh = Math.max(...prior.map((c) => c.high));
  const prevSwingLow = Math.min(...prior.map((c) => c.low));

  const body = Math.abs(last.close - last.open);
  const range = Math.max(last.high - last.low, 1e-9);
  const bodyRatio = body / range;
  const avgBody =
    slice.slice(-11, -1).reduce((acc, c) => acc + Math.abs(c.close - c.open), 0) / 10;

  // Check for 3-bar runaway climax / overextension on 1m
  const b1 = slice[slice.length - 3];
  const b2 = slice[slice.length - 2];
  const b3 = last;
  const threeStrongSameDir = isCandidateUp
    ? b1.close > b1.open &&
      b2.close > b2.open &&
      b3.close > b3.open &&
      body >= Math.max(avgBody * 1.15, atr1m * 0.65)
    : b1.close < b1.open &&
      b2.close < b2.open &&
      b3.close < b3.open &&
      body >= Math.max(avgBody * 1.15, atr1m * 0.65);

  const stretchFromEma21 = isCandidateUp
    ? (last.close - ema21) / atr1m
    : (ema21 - last.close) / atr1m;
  const threeBarSpan = Math.abs(b3.close - b1.open);
  const wideSpikeBar = body >= Math.max(avgBody * 2.2, atr1m * 1.9);

  if (
    (stretchFromEma21 > 3.8 && wideSpikeBar) ||
    (threeStrongSameDir && stretchFromEma21 > 2.6 && threeBarSpan > atr1m * 2.8)
  ) {
    return {
      status: 'OVEREXTENDED',
      patternEn: isCandidateUp
        ? '1m spike overextended — wait pullback'
        : '1m drop overextended — wait bounce',
      patternUr: isCandidateUp
        ? '1 منٹ پر قیمت بہت اوپر نکل چکی — پل بیک کا انتظار کریں'
        : '1 منٹ پر قیمت بہت نیچے آ چکی — ہلکی واپسی کا انتظار کریں',
      scoreBoost: -5,
      entryPrice: null,
    };
  }

  // 1m Break of Structure (BOS) aligned with HTF direction
  const brokeBos = isCandidateUp
    ? last.close > prevSwingHigh && last.close > last.open && bodyRatio >= 0.42
    : last.close < prevSwingLow && last.close < last.open && bodyRatio >= 0.42;

  if (brokeBos) {
    return {
      status: 'READY',
      patternEn: isCandidateUp
        ? '1m BOS Confirmed (Bullish breakout)'
        : '1m BOS Confirmed (Bearish breakdown)',
      patternUr: isCandidateUp
        ? '1 منٹ BOS کنفرم (اوپر بریک آؤٹ)'
        : '1 منٹ BOS کنفرم (نیچے بریک ڈاؤن)',
      scoreBoost: 5,
      entryPrice: last.close,
    };
  }

  // 1m Pullback Reclaim to EMA9 / EMA21 zone with engulfing / rejection wick
  const lowerWick = Math.min(last.open, last.close) - last.low;
  const upperWick = last.high - Math.max(last.open, last.close);
  const touchedPullbackZone = isCandidateUp
    ? Math.min(last.low, prev.low) <= Math.max(ema9, ema21) + atr1m * 0.25 &&
      last.close >= ema9
    : Math.max(last.high, prev.high) >= Math.min(ema9, ema21) - atr1m * 0.25 &&
      last.close <= ema9;
  const reclaimCandle = isCandidateUp
    ? last.close > last.open &&
      (last.close >= prev.high || lowerWick >= body * 0.65 || bodyRatio >= 0.5)
    : last.close < last.open &&
      (last.close <= prev.low || upperWick >= body * 0.65 || bodyRatio >= 0.5);

  if (touchedPullbackZone && reclaimCandle) {
    return {
      status: 'READY',
      patternEn: isCandidateUp
        ? '1m Sniper Pullback Reclaim (EMA)'
        : '1m Sniper Reject & Drop (EMA)',
      patternUr: isCandidateUp
        ? '1 منٹ اسنائپر پل بیک انٹری (EMA سپورٹ)'
        : '1 منٹ اسنائپر پل بیک سیل انٹری (EMA ریزسٹنس)',
      scoreBoost: 5,
      entryPrice: last.close,
    };
  }

  // Retracing softly inside the trend (not ready yet, don't block)
  const pullingBack = isCandidateUp
    ? last.close < prev.close && last.close >= ema21 - atr1m * 0.8
    : last.close > prev.close && last.close <= ema21 + atr1m * 0.8;

  if (pullingBack) {
    return {
      status: 'PULLBACK',
      patternEn: isCandidateUp
        ? '1m Pullback forming — watch reclaim'
        : '1m Bounce forming — watch rejection',
      patternUr: isCandidateUp
        ? '1 منٹ پر پل بیک بن رہا ہے — کنفرمیشن دیکھیں'
        : '1 منٹ پر واپسی بن رہی ہے — ریجیکشن دیکھیں',
      scoreBoost: 0,
      entryPrice: null,
    };
  }

  return {
    status: 'NEUTRAL',
    patternEn: '1m structure neutral',
    patternUr: '1 منٹ سٹرکچر نیوٹرل ہے',
    scoreBoost: 0,
    entryPrice: null,
  };
}

export interface ForexHoldPlannerInput {
  candles: Candle[];
  lowerTfCandles?: Candle[];
  currentPrice: number;
  ema21: number;
  rsi14: number;
  atr14: number;
  adx?: number;
  nearestSupport: number;
  nearestResistance: number;
  isCandidateUp: boolean;
  expirySeconds: number;
  mtfMatrix?: MultiTimeframeMatrix | null;
  confidence?: number;
}

/**
 * Evaluates full Forex Long-Hold duration, Ending-Point Exhaustion Protection,
 * 1m sniper pullback entry, and conservative lot hold guidance (0.01L–0.1L).
 */
export function evaluateForexHoldPlan(input: ForexHoldPlannerInput): ForexHoldPlan {
  const {
    candles,
    lowerTfCandles,
    currentPrice,
    ema21,
    rsi14,
    atr14,
    adx = 20,
    nearestSupport,
    nearestResistance,
    isCandidateUp,
    expirySeconds,
    mtfMatrix,
    confidence = 65,
  } = input;

  const safeAtr = Math.max(atr14, currentPrice * 0.0004, 1e-6);
  const recent = candles.slice(-30);
  const rangeHigh = recent.length > 0 ? Math.max(...recent.map((c) => c.high)) : currentPrice;
  const rangeLow = recent.length > 0 ? Math.min(...recent.map((c) => c.low)) : currentPrice;
  const span = Math.max(rangeHigh - rangeLow, safeAtr * 0.5);

  const rangePositionPct = Math.round(((currentPrice - rangeLow) / span) * 100);
  const moveExtensionPct = Math.max(
    0,
    Math.min(125, isCandidateUp ? rangePositionPct : 100 - rangePositionPct)
  );

  // Check if price is slamming into the Ending Point / Exhaustion Wall
  const wallPrice = isCandidateUp ? nearestResistance : nearestSupport;
  const hasValidWall = Number.isFinite(wallPrice) && wallPrice > 0;
  const distToWall = hasValidWall
    ? isCandidateUp
      ? wallPrice - currentPrice
      : currentPrice - wallPrice
    : Number.POSITIVE_INFINITY;

  // Check consecutive stretched impulse candles on the active Forex chart
  const last3 = candles.slice(-3);
  const threeImpulse =
    last3.length === 3 &&
    last3.every((c) =>
      isCandidateUp
        ? c.close > c.open && c.close - c.open >= safeAtr * 0.45
        : c.close < c.open && c.open - c.close >= safeAtr * 0.45
    );
  const stretchEma = isCandidateUp
    ? (currentPrice - ema21) / safeAtr
    : (ema21 - currentPrice) / safeAtr;

  // Detect Ending Point Exhaustion:
  // 1) Already inside final 0.28 ATR of resistance (for UP) / support (for DOWN) while >= 88% extended
  // 2) Or climax 3-bar stretch >= 3.0 ATR from EMA21 (or single runaway >= 3.8 ATR)
  // 3) Or extreme RSI >= 78 (BUY) / <= 22 (SELL) inside top/bottom 12% of range
  const atMajorWall =
    hasValidWall && distToWall >= 0 && distToWall <= safeAtr * 0.28 && moveExtensionPct >= 88;
  const rsiWarm = isCandidateUp ? rsi14 >= 69 : rsi14 <= 31;
  const climaxStretch = (threeImpulse && rsiWarm && stretchEma >= 3.0) || (rsiWarm && stretchEma >= 3.8);
  const rsiExhausted =
    (isCandidateUp && rsi14 >= 78 && moveExtensionPct >= 88) ||
    (!isCandidateUp && rsi14 <= 22 && moveExtensionPct >= 88);

  const endingPointTrap = Boolean(atMajorWall || climaxStretch || rsiExhausted);

  let endingPointReasonEn: string | null = null;
  let endingPointReasonUr: string | null = null;
  if (endingPointTrap) {
    if (atMajorWall) {
      endingPointReasonEn = isCandidateUp
        ? `Ending Point Reached (${moveExtensionPct}% of range near Resistance) — do NOT open a late BUY; hold existing profit with SL locked at BE+ or wait for pullback.`
        : `Ending Point Reached (${moveExtensionPct}% of range near Support) — do NOT open a late SELL; hold existing profit with SL locked at BE+ or wait for pullback.`;
      endingPointReasonUr = isCandidateUp
        ? `اختتامی پوائنٹ آ گیا (${moveExtensionPct}% موو، ریزسٹنس کے بالکل قریب) — اب نئی لیٹ BUY نہ لگائیں، پرانی پرافٹ ٹریڈ کا SL بریک ایون+ پر رکھیں یا پل بیک کا انتظار کریں۔`
        : `اختتامی پوائنٹ آ گیا (${moveExtensionPct}% موو، سپورٹ کے بالکل قریب) — اب نئی لیٹ SELL نہ لگائیں، پرانی پرافٹ ٹریڈ کا SL بریک ایون+ پر رکھیں یا پل بیک کا انتظار کریں۔`;
    } else if (climaxStretch) {
      endingPointReasonEn = isCandidateUp
        ? `Exhaustion Move (${stretchEma.toFixed(1)}× ATR stretched above EMA21) — avoid chasing the top; wait for 1m/5m pullback before re-entering.`
        : `Exhaustion Move (${stretchEma.toFixed(1)}× ATR stretched below EMA21) — avoid chasing the bottom; wait for 1m/5m bounce before re-entering.`;
      endingPointReasonUr = isCandidateUp
        ? `موو اپنی آخری حد پر پہنچ گئی (${stretchEma.toFixed(1)}× ATR اوپر) — ٹاپ پر انٹری نہ لیں، 1m/5m پل بیک کا انتظار کریں۔`
        : `موو اپنی آخری حد پر پہنچ گئی (${stretchEma.toFixed(1)}× ATR نیچے) — باٹم پر انٹری نہ لیں، پل بیک کا انتظار کریں۔`;
    } else {
      endingPointReasonEn = isCandidateUp
        ? `Ending Zone RSI ${rsi14.toFixed(0)} (${moveExtensionPct}% range) — trend move is exhausted; protect profits & skip late BUY.`
        : `Ending Zone RSI ${rsi14.toFixed(0)} (${moveExtensionPct}% range) — trend move is exhausted; protect profits & skip late SELL.`;
      endingPointReasonUr = isCandidateUp
        ? `اختتامی زون RSI ${rsi14.toFixed(0)} (${moveExtensionPct}% رینج) — یہ موو مکمل ہونے کے قریب ہے، لیٹ BUY نہ لیں۔`
        : `اختتامی زون RSI ${rsi14.toFixed(0)} (${moveExtensionPct}% رینج) — یہ موو مکمل ہونے کے قریب ہے، لیٹ SELL نہ لیں۔`;
    }
  }

  // Evaluate 1m top-down sniper confirmation
  const oneMinuteConfirm = evaluateOneMinuteSniperEntry(lowerTfCandles, isCandidateUp);

  // Determine Hold Duration & Class strictly aligned with user's selected Forex timeframe
  const tfMins = Math.max(1, Math.round(expirySeconds / 60));
  const mtfAligned =
    mtfMatrix &&
    ((isCandidateUp && mtfMatrix.alignedDirection === 'UP') ||
      (!isCandidateUp && mtfMatrix.alignedDirection === 'DOWN'));
  const macroAligned =
    mtfMatrix &&
    ((isCandidateUp && mtfMatrix.macroBias === 'UPTREND') ||
      (!isCandidateUp && mtfMatrix.macroBias === 'DOWNTREND'));
  const strongTrend = Boolean(adx >= 25 && (mtfAligned || macroAligned));
  const trendMult = strongTrend ? 1.5 : mtfAligned ? 1.25 : 1.0;

  let estimatedHoldMinutes = Math.max(1, Math.round(tfMins * trendMult));
  let holdClass: ForexHoldClass = 'INTRADAY';
  if (tfMins >= 240) {
    holdClass = 'POSITION_1D';
    const swingMult = strongTrend ? 2.0 : mtfAligned ? 1.5 : 1.0;
    estimatedHoldMinutes = Math.max(tfMins, Math.min(2880, Math.round(tfMins * swingMult)));
  } else if (tfMins >= 60) {
    holdClass = 'SWING';
    const swingMult = strongTrend ? 2.0 : mtfAligned ? 1.5 : 1.0;
    estimatedHoldMinutes = Math.max(tfMins, Math.min(180, Math.round(tfMins * swingMult)));
  } else if (tfMins >= 15) {
    holdClass = 'INTRADAY';
    // Keep 15m/30m strictly inside intraday bounds (15m -> 15..25m, 30m -> 30..45m — NEVER jump to 1h!)
    estimatedHoldMinutes = Math.max(tfMins, Math.min(tfMins <= 15 ? 25 : 45, estimatedHoldMinutes));
  } else if (tfMins >= 5) {
    holdClass = 'SCALP';
    estimatedHoldMinutes = Math.max(tfMins, Math.min(tfMins <= 5 ? 10 : 18, estimatedHoldMinutes));
  } else {
    holdClass = 'SCALP';
    estimatedHoldMinutes = Math.max(1, Math.min(3, estimatedHoldMinutes));
  }

  const durEn = formatHoldMinutesEn(estimatedHoldMinutes);
  const durUr = formatHoldMinutesUr(estimatedHoldMinutes);
  const dirWordEn = isCandidateUp ? 'BUY' : 'SELL';
  const dirWordUr = isCandidateUp ? 'بائے (اوپر)' : 'سیل (نیچے)';

  const holdLabelEn =
    holdClass === 'POSITION_1D'
      ? `POSITION · ${durEn} (${dirWordEn})`
      : holdClass === 'SWING'
        ? `SWING HOLD · ${durEn}`
        : holdClass === 'INTRADAY'
          ? `DURATION · ${tfMins}m (${durEn})`
          : `SCALP · ${tfMins}m (${durEn})`;
  const holdLabelUr =
    holdClass === 'POSITION_1D'
      ? `لانگ ہولڈ · ${durUr} (${dirWordUr})`
      : holdClass === 'SWING'
        ? `سونگ ہولڈ · ${durUr}`
        : `ٹریڈ دورانیہ · ${tfMins} منٹ (${durUr})`;

  const recommendedLot: 0.01 | 0.05 | 0.1 =
    endingPointTrap
      ? 0.01
      : strongTrend && confidence >= 76 && (holdClass === 'SWING' || holdClass === 'POSITION_1D')
        ? 0.1
        : mtfAligned && confidence >= 70
          ? 0.05
          : 0.01;

  const lotHintEn = endingPointTrap
    ? 'Avoid new entry — protect open profit'
    : recommendedLot >= 0.05
      ? `0.01L–${recommendedLot.toFixed(2)}L Hold → TP2/TP3`
      : '0.01L Safe Hold → TP1 BE+ → TP2';
  const lotHintUr = endingPointTrap
    ? 'نئی انٹری نہ لیں — پرانا پرافٹ محفوظ کریں'
    : recommendedLot >= 0.05
      ? `0.01L تا ${recommendedLot.toFixed(2)}L ہولڈ → TP2/TP3`
      : '0.01L سیف ہولڈ → TP1 لاک → TP2';

  const roadMapSummaryEn = endingPointTrap
    ? endingPointReasonEn!
    : `${holdLabelEn} · ${lotHintEn} · Move SL to Break-Even+ at TP1.`;
  const roadMapSummaryUr = endingPointTrap
    ? endingPointReasonUr!
    : `${holdLabelUr} · ${lotHintUr} · TP1 لگنے پر SL بریک ایون+ پر منتقل کریں۔`;

  return {
    holdClass,
    estimatedHoldMinutes,
    holdLabelEn,
    holdLabelUr,
    recommendedLot,
    lotHintEn,
    lotHintUr,
    endingPointTrap,
    endingPointWallPrice: hasValidWall ? wallPrice : null,
    endingPointReasonEn,
    endingPointReasonUr,
    moveExtensionPct,
    oneMinuteConfirm,
    roadMapSummaryEn,
    roadMapSummaryUr,
  };
}
