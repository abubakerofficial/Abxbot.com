import type { Candle } from '../types/trading.ts';
import type { MultiTimeframeMatrix } from './tradingBrain.ts';
import { formatHoldMinutesEn, formatHoldMinutesUr } from './forexHoldPlanner.ts';

export type MarketSidePresence = 'BUYERS_ACTIVE' | 'SELLERS_ACTIVE' | 'BALANCED';

export type LiquidityTrapKind =
  | 'NONE'
  | 'BULL_TRAP'
  | 'BEAR_TRAP'
  | 'FAKEOUT_UP'
  | 'FAKEOUT_DOWN';

export interface BuyerSellerZone {
  side: 'BUYERS' | 'SELLERS';
  low: number;
  high: number;
  strengthPct: number;
  time: number;
  labelEn: string;
  labelUr: string;
}

export interface DetectedTrap {
  kind: LiquidityTrapKind;
  trapPrice: number;
  time: number;
  expectedDirection: 'UP' | 'DOWN';
  strengthPct: number;
  titleEn: string;
  titleUr: string;
  reasonEn: string;
  reasonUr: string;
}

export interface SmartMoneyTrapReport {
  presence: MarketSidePresence;
  buyerPressurePct: number;
  sellerPressurePct: number;
  buyerZone: BuyerSellerZone | null;
  sellerZone: BuyerSellerZone | null;
  activeTrap: DetectedTrap | null;
  longHorizonDirection: 'UP' | 'DOWN' | 'SIDEWAYS';
  longHorizonMinutes: number;
  longHorizonDurationEn: string;
  longHorizonDurationUr: string;
  forecastSummaryEn: string;
  forecastSummaryUr: string;
  opposesCandidate: boolean;
  scoreBoost: number;
  evidenceEn: string[];
  evidenceUr: string[];
}

export interface SmartMoneyTrapInput {
  candles: Candle[];
  currentPrice: number;
  ema21: number;
  ema50?: number;
  structureTrend?: 'BULLISH' | 'BEARISH' | 'RANGING';
  atr14: number;
  adx?: number;
  expirySeconds: number;
  isCandidateUp: boolean;
  mtfMatrix?: MultiTimeframeMatrix | null;
  isOtcMode?: boolean;
}

function calcAvgVolume(candles: Candle[]): number {
  const vols = candles
    .map((c) => (typeof c.volume === 'number' && Number.isFinite(c.volume) ? c.volume : 0))
    .filter((v) => v > 0);
  if (vols.length === 0) return 0;
  return vols.reduce((sum, v) => sum + v, 0) / vols.length;
}

function calcFallbackAtr(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const start = Math.max(1, candles.length - period);
  let sum = 0;
  let count = 0;
  for (let i = start; i < candles.length; i += 1) {
    const curr = candles[i];
    const prev = candles[i - 1];
    sum += Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prev.close),
      Math.abs(curr.low - prev.close)
    );
    count += 1;
  }
  return count > 0 ? sum / count : 0;
}

/**
 * Institutional Smart-Money Footprint & Liquidity Trap Engine.
 * Detects:
 *  1. Where active BUYERS (demand/absorption) and SELLERS (supply/distribution) stepped in.
 *  2. Retail TRAPS (Bull Traps, Bear Traps, Fake Breakouts / Stop-Hunts) where price sweeps liquidity and snaps back.
 *  3. Long-horizon directional outlook (e.g., UP/DOWN for ~1h–2h+) with plain EN/UR guidance.
 */
export function evaluateSmartMoneyTraps(input: SmartMoneyTrapInput): SmartMoneyTrapReport {
  const {
    candles,
    currentPrice,
    ema21,
    atr14,
    adx = 20,
    expirySeconds,
    isCandidateUp,
    mtfMatrix,
  } = input;

  if (!candles || candles.length < 12) {
    return {
      presence: 'BALANCED',
      buyerPressurePct: 50,
      sellerPressurePct: 50,
      buyerZone: null,
      sellerZone: null,
      activeTrap: null,
      longHorizonDirection: 'SIDEWAYS',
      longHorizonMinutes: Math.max(30, Math.round(expirySeconds / 60)),
      longHorizonDurationEn: formatHoldMinutesEn(Math.max(30, Math.round(expirySeconds / 60))),
      longHorizonDurationUr: formatHoldMinutesUr(Math.max(30, Math.round(expirySeconds / 60))),
      forecastSummaryEn: 'Collecting candles to map buyers, sellers & traps',
      forecastSummaryUr: 'بائیر، سیلر اور ٹریپ دیکھنے کے لیے ڈیٹا جمع ہو رہا ہے',
      opposesCandidate: false,
      scoreBoost: 0,
      evidenceEn: [],
      evidenceUr: [],
    };
  }

  const safeAtr = Math.max(atr14, calcFallbackAtr(candles, 14), currentPrice * 0.00035, 1e-6);
  const avgVol = calcAvgVolume(candles.slice(-30));

  // 1. Weighted Buyer vs Seller Pressure (recent 10 bars)
  const pressureSlice = candles.slice(-10);
  let buyWeight = 0;
  let sellWeight = 0;
  for (let i = 0; i < pressureSlice.length; i += 1) {
    const c = pressureSlice[i];
    const range = Math.max(c.high - c.low, safeAtr * 0.15, 1e-9);
    const closePos = Math.max(0, Math.min(1, (c.close - c.low) / range));
    const lowerWick = Math.max(0, Math.min(c.open, c.close) - c.low);
    const upperWick = Math.max(0, c.high - Math.max(c.open, c.close));
    const body = c.close - c.open;

    const recency = 0.75 + (i / Math.max(1, pressureSlice.length - 1)) * 0.85;
    const rawVol = typeof c.volume === 'number' && Number.isFinite(c.volume) ? c.volume : 0;
    const volFactor = avgVol > 0 && rawVol > 0 ? Math.min(2.2, Math.max(0.65, rawVol / avgVol)) : 1;
    const w = recency * volFactor;

    const barBuy =
      closePos * 0.45 +
      (lowerWick / range) * 0.35 +
      (body > 0 ? Math.min(1, Math.abs(body) / range) * 0.2 : 0);
    const barSell =
      (1 - closePos) * 0.45 +
      (upperWick / range) * 0.35 +
      (body < 0 ? Math.min(1, Math.abs(body) / range) * 0.2 : 0);

    buyWeight += barBuy * w;
    sellWeight += barSell * w;
  }

  const totalWeight = Math.max(buyWeight + sellWeight, 1e-9);
  const buyerPressurePct = Math.round((buyWeight / totalWeight) * 100);
  const sellerPressurePct = 100 - buyerPressurePct;
  const presence: MarketSidePresence =
    buyerPressurePct >= 58
      ? 'BUYERS_ACTIVE'
      : sellerPressurePct >= 58
        ? 'SELLERS_ACTIVE'
        : 'BALANCED';

  // 2. Locate Strongest Institutional BUYERS Zone (Demand) & SELLERS Zone (Supply)
  const zoneWindow = candles.slice(-40, -1);
  let bestBuyerScore = 0;
  let buyerZone: BuyerSellerZone | null = null;
  let bestSellerScore = 0;
  let sellerZone: BuyerSellerZone | null = null;

  for (let i = 0; i < zoneWindow.length; i += 1) {
    const c = zoneWindow[i];
    const range = Math.max(c.high - c.low, 1e-9);
    const body = Math.abs(c.close - c.open);
    const lowerWick = Math.max(0, Math.min(c.open, c.close) - c.low);
    const upperWick = Math.max(0, c.high - Math.max(c.open, c.close));
    const ageFactor = 0.65 + (i / Math.max(1, zoneWindow.length - 1)) * 0.5;
    const rawVol = typeof c.volume === 'number' && Number.isFinite(c.volume) ? c.volume : 0;
    const volBonus = avgVol > 0 && rawVol > avgVol * 1.15 ? 1.25 : 1;

    // Buyers stepped in: strong bullish displacement OR deep lower-wick absorption near/below price
    const bullImpulse = c.close > c.open && body >= safeAtr * 0.65;
    const bullAbsorption = lowerWick / range >= 0.48 && range >= safeAtr * 0.55;
    if ((bullImpulse || bullAbsorption) && c.low <= currentPrice + safeAtr * 0.35) {
      const score =
        ((bullImpulse ? body / safeAtr : 0) + (bullAbsorption ? (lowerWick / safeAtr) * 1.2 : 0)) *
        ageFactor *
        volBonus;
      if (score > bestBuyerScore) {
        bestBuyerScore = score;
        const zHigh = Math.min(c.high, Math.max(c.open, c.low + range * 0.45));
        buyerZone = {
          side: 'BUYERS',
          low: c.low,
          high: zHigh > c.low ? zHigh : c.low + safeAtr * 0.2,
          strengthPct: Math.min(96, Math.max(58, Math.round(54 + score * 14))),
          time: c.time,
          labelEn: `BUYERS ZONE (${Math.min(96, Math.max(58, Math.round(54 + score * 14)))}%)`,
          labelUr: 'بائیرز زون',
        };
      }
    }

    // Sellers stepped in: strong bearish displacement OR tall upper-wick rejection near/above price
    const bearImpulse = c.close < c.open && body >= safeAtr * 0.65;
    const bearDistribution = upperWick / range >= 0.48 && range >= safeAtr * 0.55;
    if ((bearImpulse || bearDistribution) && c.high >= currentPrice - safeAtr * 0.35) {
      const score =
        ((bearImpulse ? body / safeAtr : 0) +
          (bearDistribution ? (upperWick / safeAtr) * 1.2 : 0)) *
        ageFactor *
        volBonus;
      if (score > bestSellerScore) {
        bestSellerScore = score;
        const zLow = Math.max(c.low, Math.min(c.open, c.high - range * 0.45));
        sellerZone = {
          side: 'SELLERS',
          low: zLow < c.high ? zLow : c.high - safeAtr * 0.2,
          high: c.high,
          strengthPct: Math.min(96, Math.max(58, Math.round(54 + score * 14))),
          time: c.time,
          labelEn: `SELLERS ZONE (${Math.min(96, Math.max(58, Math.round(54 + score * 14)))}%)`,
          labelUr: 'سیلرز زون',
        };
      }
    }
  }

  // 3. Detect Retail Liquidity Traps (Bull Trap, Bear Trap, Fakeout Reversals)
  let activeTrap: DetectedTrap | null = null;
  const scanCount = Math.min(4, Math.max(1, candles.length - 12));
  for (let offset = scanCount - 1; offset >= 0; offset -= 1) {
    const idx = candles.length - 1 - offset;
    if (idx < 10) continue;
    const c = candles[idx];
    const prev = candles[idx - 1];
    const refSlice = candles.slice(Math.max(0, idx - 18), idx);
    if (refSlice.length < 6) continue;

    const priorHigh = Math.max(...refSlice.map((b) => b.high));
    const priorLow = Math.min(...refSlice.map((b) => b.low));
    const range = Math.max(c.high - c.low, 1e-9);
    const upperWick = Math.max(0, c.high - Math.max(c.open, c.close));
    const lowerWick = Math.max(0, Math.min(c.open, c.close) - c.low);
    const rawVol = typeof c.volume === 'number' && Number.isFinite(c.volume) ? c.volume : 0;
    const highVol = avgVol > 0 && rawVol >= avgVol * 1.1;

    // Bear Trap: swept below swing low to trap sellers, then snapped back above
    if (
      c.low < priorLow - safeAtr * 0.05 &&
      c.close > priorLow &&
      (lowerWick / range >= 0.36 || c.close > c.open)
    ) {
      const strength = Math.min(
        95,
        Math.round(
          64 +
            (lowerWick / range) * 22 +
            (c.close > c.open ? 6 : 0) +
            (highVol ? 6 : 0) -
            offset * 2
        )
      );
      activeTrap = {
        kind: 'BEAR_TRAP',
        trapPrice: c.low,
        time: c.time,
        expectedDirection: 'UP',
        strengthPct: strength,
        titleEn: 'BEAR TRAP · Buyers Took Control',
        titleUr: 'بیئر ٹریپ · سیلرز پھنس گئے، بائیر ایکٹیو',
        reasonEn: 'Price swept below support to trap retail sellers and snapped back up.',
        reasonUr: 'مارکیٹ سپورٹ سے نیچے جا کر سیلرز کو پھنسا کر دوبارہ اوپر آ گئی ہے۔',
      };
      break;
    }

    // Bull Trap: swept above swing high to trap buyers, then dumped back below
    if (
      c.high > priorHigh + safeAtr * 0.05 &&
      c.close < priorHigh &&
      (upperWick / range >= 0.36 || c.close < c.open)
    ) {
      const strength = Math.min(
        95,
        Math.round(
          64 +
            (upperWick / range) * 22 +
            (c.close < c.open ? 6 : 0) +
            (highVol ? 6 : 0) -
            offset * 2
        )
      );
      activeTrap = {
        kind: 'BULL_TRAP',
        trapPrice: c.high,
        time: c.time,
        expectedDirection: 'DOWN',
        strengthPct: strength,
        titleEn: 'BULL TRAP · Sellers Took Control',
        titleUr: 'بل ٹریپ · بائیر پھنس گئے، سیلرز ایکٹیو',
        reasonEn: 'Price spiked above resistance to trap retail buyers and rejected back down.',
        reasonUr: 'مارکیٹ ریزسٹنس سے اوپر جا کر بائیرز کو پھنسا کر دوبارہ نیچے آ گئی ہے۔',
      };
      break;
    }

    // Two-bar Fake Breakout Up -> Engulfing Reversal Down
    if (
      prev.close > priorHigh &&
      prev.close > prev.open &&
      c.close < priorHigh &&
      c.close < prev.open
    ) {
      activeTrap = {
        kind: 'FAKEOUT_UP',
        trapPrice: Math.max(prev.high, c.high),
        time: c.time,
        expectedDirection: 'DOWN',
        strengthPct: Math.min(92, Math.max(66, 74 - offset * 2 + (highVol ? 6 : 0))),
        titleEn: 'FAKEOUT UP · Buyers Trapped',
        titleUr: 'فیک بریک آؤٹ · بائیر پھنس گئے',
        reasonEn: 'Breakout above resistance failed and engulfed back inside the range.',
        reasonUr: 'اوپر کا بریک آؤٹ فیل ہو گیا — واپسی نیچے کی طرف متوقع ہے۔',
      };
      break;
    }

    // Two-bar Fake Breakdown Down -> Engulfing Reversal Up
    if (
      prev.close < priorLow &&
      prev.close < prev.open &&
      c.close > priorLow &&
      c.close > prev.open
    ) {
      activeTrap = {
        kind: 'FAKEOUT_DOWN',
        trapPrice: Math.min(prev.low, c.low),
        time: c.time,
        expectedDirection: 'UP',
        strengthPct: Math.min(92, Math.max(66, 74 - offset * 2 + (highVol ? 6 : 0))),
        titleEn: 'FAKEOUT DOWN · Sellers Trapped',
        titleUr: 'فیک بریک ڈاؤن · سیلرز پھنس گئے',
        reasonEn: 'Breakdown below support failed and reclaimed back inside the range.',
        reasonUr: 'نیچے کا بریک ڈاؤن فیل ہو گیا — واپسی اوپر کی طرف متوقع ہے۔',
      };
      break;
    }
  }

  // 4. Long-Horizon Directional Forecast (1h–2h+ view)
  let dirScore = 0;
  if (presence === 'BUYERS_ACTIVE') dirScore += 2;
  else if (presence === 'SELLERS_ACTIVE') dirScore -= 2;
  if (activeTrap) {
    dirScore += activeTrap.expectedDirection === 'UP' ? 2.5 : -2.5;
  }
  if (currentPrice > ema21 + safeAtr * 0.12) dirScore += 1;
  else if (currentPrice < ema21 - safeAtr * 0.12) dirScore -= 1;
  if (input.ema50 && input.ema50 > 0) {
    if (ema21 > input.ema50 && currentPrice > input.ema50) dirScore += 1.5;
    else if (ema21 < input.ema50 && currentPrice < input.ema50) dirScore -= 1.5;
  }
  if (input.structureTrend === 'BULLISH') dirScore += 1.5;
  else if (input.structureTrend === 'BEARISH') dirScore -= 1.5;
  if (mtfMatrix) {
    if (mtfMatrix.alignedDirection === 'UP') dirScore += 2.5;
    else if (mtfMatrix.alignedDirection === 'DOWN') dirScore -= 2.5;
    if (mtfMatrix.macroBias === 'UPTREND') dirScore += 2;
    else if (mtfMatrix.macroBias === 'DOWNTREND') dirScore -= 2;
  }

  // Hard HTF Direction Guard: never print "Likely UP" during a bearish HTF downtrend (or "Likely DOWN" in bullish HTF uptrend)!
  const strictBearHtf = Boolean(
    mtfMatrix?.macroBias === 'DOWNTREND' &&
      (currentPrice < ema21 || input.structureTrend === 'BEARISH')
  );
  const strictBullHtf = Boolean(
    mtfMatrix?.macroBias === 'UPTREND' &&
      (currentPrice > ema21 || input.structureTrend === 'BULLISH')
  );

  let longHorizonDirection: 'UP' | 'DOWN' | 'SIDEWAYS' =
    dirScore >= 1.75 ? 'UP' : dirScore <= -1.75 ? 'DOWN' : 'SIDEWAYS';
  if (strictBearHtf && longHorizonDirection === 'UP') {
    longHorizonDirection = 'SIDEWAYS';
  } else if (strictBullHtf && longHorizonDirection === 'DOWN') {
    longHorizonDirection = 'SIDEWAYS';
  }

  // Estimate realistic horizon STRICTLY aligned to the user's selected timeframe (never show ~1d+ on 1m!)
  const rawTfMins = Math.max(1, Math.round(expirySeconds / 60));
  const conviction = Math.min(1, Math.abs(dirScore) / 6.5);
  let longHorizonMinutes: number;
  if (rawTfMins >= 240) {
    const base = rawTfMins * 2;
    const scaled = Math.round((base * (0.85 + conviction * 0.65) * (adx >= 25 ? 1.2 : 1)) / 30) * 30;
    longHorizonMinutes = Math.max(rawTfMins, Math.min(1440, scaled));
  } else if (rawTfMins >= 60) {
    const base = Math.max(120, rawTfMins * 2);
    const scaled = Math.round((base * (0.85 + conviction * 0.65) * (adx >= 25 ? 1.2 : 1)) / 15) * 15;
    longHorizonMinutes = Math.max(rawTfMins, Math.min(240, scaled));
  } else if (rawTfMins >= 15) {
    const base = rawTfMins * 2;
    longHorizonMinutes = Math.max(rawTfMins, Math.min(rawTfMins * 3, Math.round(base * (0.9 + conviction * 0.35))));
  } else if (rawTfMins >= 5) {
    longHorizonMinutes = Math.max(rawTfMins, Math.min(rawTfMins * 3, Math.round(rawTfMins * (1.2 + conviction * 0.8))));
  } else {
    // 1m–2m timeframe: strictly keep forecast inside 1m..6m window!
    longHorizonMinutes = Math.max(rawTfMins, Math.min(rawTfMins <= 1 ? 3 : 6, Math.round(rawTfMins * (1.2 + conviction * 1.2))));
  }
  const longHorizonDurationEn = formatHoldMinutesEn(longHorizonMinutes);
  const longHorizonDurationUr = formatHoldMinutesUr(longHorizonMinutes);

  const evidenceEn: string[] = [];
  const evidenceUr: string[] = [];
  if (presence === 'BUYERS_ACTIVE') {
    evidenceEn.push(`Buyers active (${buyerPressurePct}%)`);
    evidenceUr.push(`بائیر ایکٹیو (${buyerPressurePct}%)`);
  } else if (presence === 'SELLERS_ACTIVE') {
    evidenceEn.push(`Sellers active (${sellerPressurePct}%)`);
    evidenceUr.push(`سیلرز ایکٹیو (${sellerPressurePct}%)`);
  } else {
    evidenceEn.push(`Balanced (${buyerPressurePct}%B/${sellerPressurePct}%S)`);
    evidenceUr.push(`متوازن مارکیٹ`);
  }
  if (activeTrap) {
    evidenceEn.push(activeTrap.titleEn);
    evidenceUr.push(activeTrap.titleUr);
  }
  if (buyerZone) {
    evidenceEn.push(`Demand near ${buyerZone.low.toFixed(buyerZone.low >= 100 ? 2 : 4)}`);
    evidenceUr.push('نیچے ڈیمانڈ زون');
  }
  if (sellerZone) {
    evidenceEn.push(`Supply near ${sellerZone.high.toFixed(sellerZone.high >= 100 ? 2 : 4)}`);
    evidenceUr.push('اوپر سپلائی زون');
  }

  let forecastSummaryEn = '';
  let forecastSummaryUr = '';
  if (longHorizonDirection === 'UP') {
    forecastSummaryEn = `Likely UP for ${longHorizonDurationEn} — ${evidenceEn.slice(0, 2).join(' + ')}`;
    forecastSummaryUr = `مارکیٹ ${longHorizonDurationUr} کے لیے اوپر جا سکتی ہے — ${evidenceUr.slice(0, 2).join(' + ')}`;
  } else if (longHorizonDirection === 'DOWN') {
    forecastSummaryEn = `Likely DOWN for ${longHorizonDurationEn} — ${evidenceEn.slice(0, 2).join(' + ')}`;
    forecastSummaryUr = `مارکیٹ ${longHorizonDurationUr} کے لیے نیچے جا سکتی ہے — ${evidenceUr.slice(0, 2).join(' + ')}`;
  } else {
    forecastSummaryEn = `Sideways / Trap Zone — wait for clear buyers or sellers breakout`;
    forecastSummaryUr = `سائیڈ ویز / ٹریپ زون — بائیر یا سیلر کے واضح کنفرمیشن کا انتظار کریں`;
  }

  // Conservative scoring & anti-trap opposition check
  const candidateDir: 'UP' | 'DOWN' = isCandidateUp ? 'UP' : 'DOWN';
  const opposesCandidate = Boolean(
    activeTrap &&
      activeTrap.strengthPct >= 68 &&
      activeTrap.expectedDirection !== candidateDir
  );

  let scoreBoost = 0;
  if (activeTrap) {
    scoreBoost += activeTrap.expectedDirection === candidateDir ? 7 : -9;
  }
  if (presence === 'BUYERS_ACTIVE') {
    scoreBoost += isCandidateUp ? 4 : -3;
  } else if (presence === 'SELLERS_ACTIVE') {
    scoreBoost += !isCandidateUp ? 4 : -3;
  }
  scoreBoost = Math.max(-10, Math.min(8, scoreBoost));

  return {
    presence,
    buyerPressurePct,
    sellerPressurePct,
    buyerZone,
    sellerZone,
    activeTrap,
    longHorizonDirection,
    longHorizonMinutes,
    longHorizonDurationEn,
    longHorizonDurationUr,
    forecastSummaryEn,
    forecastSummaryUr,
    opposesCandidate,
    scoreBoost,
    evidenceEn,
    evidenceUr,
  };
}
