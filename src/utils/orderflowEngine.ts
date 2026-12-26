import type {
  Candle,
  OperatingMode,
  TechnicalSummary,
  Timeframe,
} from '../types/trading.ts';
import type { GlobalSessionContext } from './marketSessions.ts';
import type { BookBrainVerdict } from './tradingBrain.ts';
import { evaluateIctSmcModels, type IctSmcSummary } from './ictSmcEngine.ts';
import {
  evaluateQuotexOtcStrategies,
  type QuotexStrategySummary,
} from './quotexStrategies.ts';

export interface OrderflowAnalysis {
  buyPressurePct: number; // 0..100
  sellPressurePct: number; // 0..100
  lastBarDelta: number;
  cumulativeDelta: number;
  deltaTrend: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  imbalance: 'BUY_IMBALANCE' | 'SELL_IMBALANCE' | 'NONE';
  absorption: 'BULL_ABSORPTION' | 'BEAR_ABSORPTION' | 'NONE';
  cvdDivergence: 'BULLISH' | 'BEARISH' | 'NONE';
  microLiquiditySweep: 'BULL_SWEEP' | 'BEAR_SWEEP' | 'NONE';
  activeFvg: 'BULLISH' | 'BEARISH' | 'NONE';
  orderflowBias: 'UP' | 'DOWN' | 'NEUTRAL';
  orderflowScore: number; // 0..100
  usedExchangeDepth: boolean;
  signals: string[];
  headlineEn: string;
  headlineUr: string;
}

export interface WorldStrategyResult {
  id: string;
  name: string;
  nameUr: string;
  family: 'Orderflow' | 'ICT / SMC' | 'Price Action' | 'Momentum' | 'Volatility' | 'Micro-Candle';
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  strength: number; // 0..100
  reasonEn: string;
  reasonUr: string;
}

export interface WorldStrategyConsensus {
  strategies: WorldStrategyResult[];
  activeCount: number;
  bullVotes: number;
  bearVotes: number;
  bestStrategy: WorldStrategyResult | null;
  consensusBias: 'UP' | 'DOWN' | 'NEUTRAL';
  consensusScore: number; // 0..100
  microCandleBias: 'UP' | 'DOWN' | 'NEUTRAL';
  microCandleSignalEn: string;
  microCandleSignalUr: string;
  summaryEn: string;
  summaryUr: string;
  packMode?: 'forex' | 'otc';
  ictSmc?: IctSmcSummary;
  quotexPack?: QuotexStrategySummary;
}

function estimateBarDelta(candle: Candle): {
  buyVol: number;
  sellVol: number;
  delta: number;
  closeLoc: number;
  bodyRatio: number;
  upperWickRatio: number;
  lowerWickRatio: number;
} {
  const vol = candle.volume > 0 ? candle.volume : 1;
  const range = Math.max(candle.high - candle.low, 1e-9);
  const closeLoc = Math.max(0, Math.min(1, (candle.close - candle.low) / range));
  const body = Math.abs(candle.close - candle.open);
  const bodyRatio = body / range;
  const upperWickRatio = (candle.high - Math.max(candle.open, candle.close)) / range;
  const lowerWickRatio = (Math.min(candle.open, candle.close) - candle.low) / range;

  // Institutional CLV-weighted delta proxy (smoothly captures intra-bar absorption vs aggression)
  const dirBoost = candle.close > candle.open ? 0.12 : candle.close < candle.open ? -0.12 : 0;
  const buyShare = Math.max(0.05, Math.min(0.95, closeLoc * 0.78 + 0.11 + dirBoost));
  const buyVol = vol * buyShare;
  const sellVol = vol - buyVol;

  return {
    buyVol,
    sellVol,
    delta: buyVol - sellVol,
    closeLoc,
    bodyRatio,
    upperWickRatio,
    lowerWickRatio,
  };
}

/**
 * Pure deterministic Orderflow & Microstructure Analyzer:
 * Extracts per-bar delta proxy, Cumulative Volume Delta (CVD), CVD divergence,
 * institutional absorption, stacked imbalance, micro-liquidity sweeps, and FVGs.
 * Blends live 20-level exchange orderbook depth STRICTLY in Forex Real Market mode.
 */
export function analyzeOrderflow(
  candles: Candle[],
  orderbookBuyPct: number | null = null,
  operatingMode: OperatingMode = 'forex'
): OrderflowAnalysis {
  if (!candles || candles.length < 8) {
    const cleanOb =
      operatingMode !== 'otc' && typeof orderbookBuyPct === 'number' && Number.isFinite(orderbookBuyPct)
        ? Math.max(0, Math.min(100, Math.round(orderbookBuyPct)))
        : 50;
    return {
      buyPressurePct: cleanOb,
      sellPressurePct: 100 - cleanOb,
      lastBarDelta: 0,
      cumulativeDelta: 0,
      deltaTrend: 'NEUTRAL',
      imbalance: 'NONE',
      absorption: 'NONE',
      cvdDivergence: 'NONE',
      microLiquiditySweep: 'NONE',
      activeFvg: 'NONE',
      orderflowBias: cleanOb >= 60 ? 'UP' : cleanOb <= 40 ? 'DOWN' : 'NEUTRAL',
      orderflowScore: 50,
      usedExchangeDepth: operatingMode !== 'otc' && orderbookBuyPct !== null,
      signals: [],
      headlineEn: 'Orderflow: building candle volume profile',
      headlineUr: 'آرڈر فلو: کینڈل والیوم ڈیٹا جمع ہو رہا ہے',
    };
  }

  const windowSlice = candles.slice(-24);
  const metrics = windowSlice.map((c) => estimateBarDelta(c));
  const avgVol =
    windowSlice.reduce((sum, c) => sum + (c.volume > 0 ? c.volume : 1), 0) /
    windowSlice.length;

  let cvd = 0;
  const cvdSeries: number[] = [];
  for (const m of metrics) {
    cvd += m.delta;
    cvdSeries.push(cvd);
  }

  // Recent 6-bar buy vs sell volume ratio
  const recentN = Math.min(6, windowSlice.length);
  const recentMetrics = metrics.slice(-recentN);
  const recentBuy = recentMetrics.reduce((s, m) => s + m.buyVol, 0);
  const recentSell = recentMetrics.reduce((s, m) => s + m.sellVol, 0);
  const recentTotal = Math.max(recentBuy + recentSell, 1e-9);
  const candleBuyPct = (recentBuy / recentTotal) * 100;

  const isOtc = operatingMode === 'otc';
  const hasExchangeDepth =
    !isOtc && typeof orderbookBuyPct === 'number' && Number.isFinite(orderbookBuyPct);
  const blendedBuyPct = hasExchangeDepth
    ? Math.max(5, Math.min(95, Math.round(candleBuyPct * 0.62 + orderbookBuyPct * 0.38)))
    : Math.max(5, Math.min(95, Math.round(candleBuyPct)));

  // Closed bar preferred for reliable absorption & imbalance signals
  const lastClosedIdx = windowSlice.length >= 2 ? windowSlice.length - 2 : windowSlice.length - 1;
  const lastClosed = windowSlice[lastClosedIdx];
  const lastM = metrics[lastClosedIdx];
  const prevM = metrics[Math.max(0, lastClosedIdx - 1)];
  const prev2M = metrics[Math.max(0, lastClosedIdx - 2)];

  const lastVol = lastClosed.volume > 0 ? lastClosed.volume : 1;
  const relVol = avgVol > 0 ? lastVol / avgVol : 1;

  // Stacked Buy / Sell Imbalance
  let imbalance: OrderflowAnalysis['imbalance'] = 'NONE';
  if (lastM.delta > 0 && prevM.delta > 0 && prev2M.delta > 0 && blendedBuyPct >= 58) {
    imbalance = 'BUY_IMBALANCE';
  } else if (lastM.delta < 0 && prevM.delta < 0 && prev2M.delta < 0 && blendedBuyPct <= 42) {
    imbalance = 'SELL_IMBALANCE';
  } else if (relVol >= 1.4 && lastM.closeLoc >= 0.72) {
    imbalance = 'BUY_IMBALANCE';
  } else if (relVol >= 1.4 && lastM.closeLoc <= 0.28) {
    imbalance = 'SELL_IMBALANCE';
  }

  // Institutional Absorption (high effort/volume + rejection wick + trapped sellers/buyers)
  let absorption: OrderflowAnalysis['absorption'] = 'NONE';
  if (relVol >= 1.15 && lastM.lowerWickRatio >= 0.42 && lastM.closeLoc >= 0.56) {
    absorption = 'BULL_ABSORPTION';
  } else if (relVol >= 1.15 && lastM.upperWickRatio >= 0.42 && lastM.closeLoc <= 0.44) {
    absorption = 'BEAR_ABSORPTION';
  }

  // CVD Trend (compare last 5 closed bars vs earlier 5 bars)
  const cvdTail = cvdSeries[lastClosedIdx];
  const cvdMid = cvdSeries[Math.max(0, lastClosedIdx - 5)];
  const avgAbsDelta =
    metrics.reduce((s, m) => s + Math.abs(m.delta), 0) / Math.max(metrics.length, 1);
  const deltaTrend: OrderflowAnalysis['deltaTrend'] =
    cvdTail > cvdMid + avgAbsDelta * 0.8
      ? 'BULLISH'
      : cvdTail < cvdMid - avgAbsDelta * 0.8
        ? 'BEARISH'
        : 'NEUTRAL';

  // Cumulative Volume Delta (CVD) Divergence (institutional reversal footprint)
  let cvdDivergence: OrderflowAnalysis['cvdDivergence'] = 'NONE';
  if (windowSlice.length >= 14) {
    const mid = Math.floor(lastClosedIdx / 2);
    let earlyLowIdx = 0;
    let earlyHighIdx = 0;
    for (let i = 1; i <= mid; i++) {
      if (windowSlice[i].low < windowSlice[earlyLowIdx].low) earlyLowIdx = i;
      if (windowSlice[i].high > windowSlice[earlyHighIdx].high) earlyHighIdx = i;
    }
    let lateLowIdx = mid + 1;
    let lateHighIdx = mid + 1;
    for (let i = mid + 2; i <= lastClosedIdx; i++) {
      if (windowSlice[i].low < windowSlice[lateLowIdx].low) lateLowIdx = i;
      if (windowSlice[i].high > windowSlice[lateHighIdx].high) lateHighIdx = i;
    }

    if (
      windowSlice[lateLowIdx].low < windowSlice[earlyLowIdx].low &&
      cvdSeries[lateLowIdx] > cvdSeries[earlyLowIdx] + avgAbsDelta * 0.5
    ) {
      cvdDivergence = 'BULLISH';
    } else if (
      windowSlice[lateHighIdx].high > windowSlice[earlyHighIdx].high &&
      cvdSeries[lateHighIdx] < cvdSeries[earlyHighIdx] - avgAbsDelta * 0.5
    ) {
      cvdDivergence = 'BEARISH';
    }
  }

  // Micro-Liquidity Sweep on recent 10 closed bars
  let microLiquiditySweep: OrderflowAnalysis['microLiquiditySweep'] = 'NONE';
  if (lastClosedIdx >= 8) {
    const prior10 = windowSlice.slice(Math.max(0, lastClosedIdx - 10), lastClosedIdx);
    const priorHigh = Math.max(...prior10.map((c) => c.high));
    const priorLow = Math.min(...prior10.map((c) => c.low));
    if (lastClosed.low < priorLow && lastClosed.close > priorLow && lastM.closeLoc >= 0.52) {
      microLiquiditySweep = 'BULL_SWEEP';
    } else if (lastClosed.high > priorHigh && lastClosed.close < priorHigh && lastM.closeLoc <= 0.48) {
      microLiquiditySweep = 'BEAR_SWEEP';
    }
  }

  // Active 3-Candle Fair Value Gap (FVG)
  let activeFvg: OrderflowAnalysis['activeFvg'] = 'NONE';
  const curClose = windowSlice[windowSlice.length - 1].close;
  for (let i = lastClosedIdx; i >= Math.max(2, lastClosedIdx - 4); i--) {
    const left = windowSlice[i - 2];
    const right = windowSlice[i];
    if (left.high < right.low && curClose >= left.high) {
      activeFvg = 'BULLISH';
      break;
    }
    if (left.low > right.high && curClose <= left.low) {
      activeFvg = 'BEARISH';
      break;
    }
  }

  // Weighted Orderflow Bias Score
  let bullPts = 0;
  let bearPts = 0;
  const signals: string[] = [];

  if (blendedBuyPct >= 58) {
    bullPts += blendedBuyPct >= 66 ? 20 : 12;
    signals.push(`Buy Pressure ${blendedBuyPct}%`);
  } else if (blendedBuyPct <= 42) {
    bearPts += blendedBuyPct <= 34 ? 20 : 12;
    signals.push(`Sell Pressure ${100 - blendedBuyPct}%`);
  }

  if (deltaTrend === 'BULLISH') {
    bullPts += 14;
    signals.push('CVD Rising');
  } else if (deltaTrend === 'BEARISH') {
    bearPts += 14;
    signals.push('CVD Falling');
  }

  if (imbalance === 'BUY_IMBALANCE') {
    bullPts += 16;
    signals.push('Stacked Buy Imbalance');
  } else if (imbalance === 'SELL_IMBALANCE') {
    bearPts += 16;
    signals.push('Stacked Sell Imbalance');
  }

  if (absorption === 'BULL_ABSORPTION') {
    bullPts += 20;
    signals.push('Buyer Absorption Wick');
  } else if (absorption === 'BEAR_ABSORPTION') {
    bearPts += 20;
    signals.push('Seller Absorption Wick');
  }

  if (cvdDivergence === 'BULLISH') {
    bullPts += 22;
    signals.push('Bullish CVD Divergence');
  } else if (cvdDivergence === 'BEARISH') {
    bearPts += 22;
    signals.push('Bearish CVD Divergence');
  }

  if (microLiquiditySweep === 'BULL_SWEEP') {
    bullPts += 18;
    signals.push('Sell-Side Liquidity Sweep');
  } else if (microLiquiditySweep === 'BEAR_SWEEP') {
    bearPts += 18;
    signals.push('Buy-Side Liquidity Sweep');
  }

  if (activeFvg === 'BULLISH') {
    bullPts += 12;
    signals.push('Bullish FVG Flow');
  } else if (activeFvg === 'BEARISH') {
    bearPts += 12;
    signals.push('Bearish FVG Flow');
  }

  const net = bullPts - bearPts;
  const orderflowBias: OrderflowAnalysis['orderflowBias'] =
    net >= 14 ? 'UP' : net <= -14 ? 'DOWN' : 'NEUTRAL';
  const orderflowScore = Math.max(50, Math.min(96, 50 + Math.round(Math.abs(net) * 0.65)));

  const depthTagEn = hasExchangeDepth ? ` · OB ${Math.round(orderbookBuyPct!)}%` : '';
  const headlineEn =
    orderflowBias === 'UP'
      ? `Orderflow UP (${blendedBuyPct}% Buy${depthTagEn}): ${signals.slice(0, 2).join(' + ')}`
      : orderflowBias === 'DOWN'
        ? `Orderflow DOWN (${100 - blendedBuyPct}% Sell${depthTagEn}): ${signals.slice(0, 2).join(' + ')}`
        : `Orderflow Balanced (${blendedBuyPct}% Buy / ${100 - blendedBuyPct}% Sell)`;

  const headlineUr =
    orderflowBias === 'UP'
      ? `آرڈر فلو اپ (${blendedBuyPct}% خریدار${depthTagEn}): ${signals[0] ?? 'CVD مضبوط'}`
      : orderflowBias === 'DOWN'
        ? `آرڈر فلو ڈاؤن (${100 - blendedBuyPct}% بیچنے والے${depthTagEn}): ${signals[0] ?? 'سیلنگ دباؤ'}`
        : `آرڈر فلو متوازن (${blendedBuyPct}% خرید / ${100 - blendedBuyPct}% فروخت)`;

  return {
    buyPressurePct: blendedBuyPct,
    sellPressurePct: 100 - blendedBuyPct,
    lastBarDelta: Number(lastM.delta.toFixed(2)),
    cumulativeDelta: Number(cvd.toFixed(2)),
    deltaTrend,
    imbalance,
    absorption,
    cvdDivergence,
    microLiquiditySweep,
    activeFvg,
    orderflowBias,
    orderflowScore,
    usedExchangeDepth: hasExchangeDepth,
    signals: signals.slice(0, 4),
    headlineEn,
    headlineUr,
  };
}

/**
 * Evaluates 16 World-Class Institutional Strategies (including ICT Unicorn, 2022 Model,
 * Silver Bullet, and SMC Method BOS/CHoCH) + 1m/5m/15m Micro-Candle Precision Extraction.
 */
export function evaluateWorldStrategies(params: {
  candles: Candle[];
  technical: TechnicalSummary;
  bookBrain?: BookBrainVerdict;
  orderflow?: OrderflowAnalysis;
  sessionContext?: GlobalSessionContext;
  timeframe: Timeframe;
  expirySeconds: number;
  nowMs?: number;
  operatingMode?: OperatingMode;
}): WorldStrategyConsensus {
  const {
    candles,
    technical,
    bookBrain,
    orderflow,
    sessionContext,
    timeframe,
    nowMs,
    operatingMode = 'forex',
  } = params;
  const isOtcMode = operatingMode === 'otc';
  const closed = candles.length >= 4 ? candles.slice(0, -1) : candles;
  const c1 = closed[closed.length - 1];
  const c2 = closed[closed.length - 2];
  const c3 = closed[closed.length - 3];
  const atr =
    technical.atr14 && technical.atr14 > 0
      ? technical.atr14
      : Math.max((technical.resistanceLevel - technical.supportLevel) * 0.14, technical.currentPrice * 0.0003);

  const strategies: WorldStrategyResult[] = [];

  // 1. Orderflow Absorption Reversal (Valtos / Coulling VSA)
  strategies.push({
    id: 'orderflow_absorption',
    name: 'Orderflow Absorption',
    nameUr: 'آرڈر فلو ایبزارپشن',
    family: 'Orderflow',
    bias:
      orderflow?.absorption === 'BULL_ABSORPTION'
        ? 'UP'
        : orderflow?.absorption === 'BEAR_ABSORPTION'
          ? 'DOWN'
          : 'NEUTRAL',
    strength: orderflow?.absorption !== 'NONE' && orderflow?.absorption ? 86 : 45,
    reasonEn:
      orderflow?.absorption === 'BULL_ABSORPTION'
        ? 'High-volume sellers absorbed at low — buyers defending.'
        : orderflow?.absorption === 'BEAR_ABSORPTION'
          ? 'High-volume buyers absorbed at high — sellers capping.'
          : 'No absorption trap detected.',
    reasonUr:
      orderflow?.absorption === 'BULL_ABSORPTION'
        ? 'زیادہ والیوم پر سیلرز جذب ہو گئے — خریدار مضبوط ہیں۔'
        : orderflow?.absorption === 'BEAR_ABSORPTION'
          ? 'زیادہ والیوم پر بائرز جذب ہو گئے — سیلرز حاوی ہیں۔'
          : 'ابھی کوئی ایبزارپشن نہیں ملی۔',
  });

  // 2. Cumulative Delta (CVD) Divergence
  strategies.push({
    id: 'cvd_divergence',
    name: 'CVD Delta Divergence',
    nameUr: 'CVD ڈیلٹا ڈائیورجنس',
    family: 'Orderflow',
    bias:
      orderflow?.cvdDivergence === 'BULLISH'
        ? 'UP'
        : orderflow?.cvdDivergence === 'BEARISH'
          ? 'DOWN'
          : 'NEUTRAL',
    strength: orderflow?.cvdDivergence !== 'NONE' && orderflow?.cvdDivergence ? 88 : 44,
    reasonEn:
      orderflow?.cvdDivergence === 'BULLISH'
        ? 'Price lower low while delta rises — hidden accumulation.'
        : orderflow?.cvdDivergence === 'BEARISH'
          ? 'Price higher high while delta drops — hidden distribution.'
          : 'Delta aligned with price swing.',
    reasonUr:
      orderflow?.cvdDivergence === 'BULLISH'
        ? 'قیمت نیچے مگر ڈیلٹا اوپر — اندرونی خریداری جاری ہے۔'
        : orderflow?.cvdDivergence === 'BEARISH'
          ? 'قیمت اوپر مگر ڈیلٹا نیچے — اندرونی فروخت جاری ہے۔'
          : 'ڈیلٹا قیمت کے مطابق چل رہا ہے۔',
  });

  // 3. ICT Fair Value Gap (FVG) Retest
  const fvgBias = orderflow?.activeFvg !== 'NONE' && orderflow?.activeFvg
    ? orderflow.activeFvg
    : bookBrain?.fvgBias ?? 'NONE';
  strategies.push({
    id: 'ict_fvg',
    name: 'ICT Fair Value Gap',
    nameUr: 'ICT فیئر ویلیو گیپ (FVG)',
    family: 'ICT / SMC',
    bias: fvgBias === 'BULLISH' ? 'UP' : fvgBias === 'BEARISH' ? 'DOWN' : 'NEUTRAL',
    strength: fvgBias !== 'NONE' ? 82 : 42,
    reasonEn:
      fvgBias === 'BULLISH'
        ? 'Institutional 3-candle bullish imbalance supports continuation UP.'
        : fvgBias === 'BEARISH'
          ? 'Institutional 3-candle bearish imbalance supports continuation DOWN.'
          : 'No unmitigated nearby FVG.',
    reasonUr:
      fvgBias === 'BULLISH'
        ? 'بلش فیئر ویلیو گیپ اوپر (UP) کی تائید کر رہا ہے۔'
        : fvgBias === 'BEARISH'
          ? 'بیئرش فیئر ویلیو گیپ نیچے (DOWN) کی تائید کر رہا ہے۔'
          : 'قریبی FVG موجود نہیں۔',
  });

  // 4. ICT Liquidity Sweep + MSS
  const sweepBias =
    orderflow?.microLiquiditySweep === 'BULL_SWEEP' || bookBrain?.turtleSoupBias === 'BULLISH'
      ? 'UP'
      : orderflow?.microLiquiditySweep === 'BEAR_SWEEP' || bookBrain?.turtleSoupBias === 'BEARISH'
        ? 'DOWN'
        : 'NEUTRAL';
  strategies.push({
    id: 'liquidity_sweep',
    name: 'Liquidity Sweep + MSS',
    nameUr: 'لیکویڈیٹی سویپ + MSS',
    family: 'ICT / SMC',
    bias: sweepBias,
    strength: sweepBias !== 'NEUTRAL' ? 87 : 45,
    reasonEn:
      sweepBias === 'UP'
        ? 'Stop-hunt below swing low reclaimed sharply — smart money UP.'
        : sweepBias === 'DOWN'
          ? 'Stop-hunt above swing high rejected sharply — smart money DOWN.'
          : 'No liquidity stop-hunt sweep active.',
    reasonUr:
      sweepBias === 'UP'
        ? 'سپورٹ کے نیچے سٹاپ ہنٹ کے بعد واپسی — سمارٹ منی اپ۔'
        : sweepBias === 'DOWN'
          ? 'ریزسٹنس کے اوپر سٹاپ ہنٹ کے بعد ریجیکشن — سمارٹ منی ڈاؤن۔'
          : 'ابھی کوئی لیکویڈیٹی سویپ نہیں ہے۔',
  });

  // 5. Session Opening Range Breakout (London / NY / Overlap)
  let orbBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  if (closed.length >= 16 && c1) {
    const orSlice = closed.slice(-16, -2);
    const orHigh = Math.max(...orSlice.map((c) => c.high));
    const orLow = Math.min(...orSlice.map((c) => c.low));
    const activeBreakoutSession =
      !sessionContext ||
      sessionContext.regime === 'OVERLAP_BREAKOUT' ||
      sessionContext.regime === 'TREND_MOMENTUM';
    if (activeBreakoutSession && c1.close > orHigh && c1.close > c1.open) orbBias = 'UP';
    else if (activeBreakoutSession && c1.close < orLow && c1.close < c1.open) orbBias = 'DOWN';
  }
  strategies.push({
    id: 'session_orb',
    name: 'Session Range Breakout',
    nameUr: 'سیشن بریک آؤٹ (ORB)',
    family: 'Volatility',
    bias: orbBias,
    strength: orbBias !== 'NEUTRAL' ? 81 : 42,
    reasonEn:
      orbBias === 'UP'
        ? 'Clean breakout above recent session box high.'
        : orbBias === 'DOWN'
          ? 'Clean breakdown below recent session box low.'
          : 'Price still inside session range box.',
    reasonUr:
      orbBias === 'UP'
        ? 'سیشن رینج سے اوپر صاف بریک آؤٹ۔'
        : orbBias === 'DOWN'
          ? 'سیشن رینج سے نیچے صاف بریک ڈاؤن۔'
          : 'قیمت ابھی رینج کے اندر ہے۔',
  });

  // 6. VWAP Reclaim / Bounce (Brian Shannon)
  let vwapBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  if (bookBrain && bookBrain.vwap > 0 && c1) {
    if (bookBrain.priceVsVwap === 'ABOVE' && c1.low <= bookBrain.vwap + atr * 0.45 && c1.close > c1.open) {
      vwapBias = 'UP';
    } else if (
      bookBrain.priceVsVwap === 'BELOW' &&
      c1.high >= bookBrain.vwap - atr * 0.45 &&
      c1.close < c1.open
    ) {
      vwapBias = 'DOWN';
    } else if (bookBrain.priceVsVwap === 'ABOVE' && technical.trend === 'UPTREND') {
      vwapBias = 'UP';
    } else if (bookBrain.priceVsVwap === 'BELOW' && technical.trend === 'DOWNTREND') {
      vwapBias = 'DOWN';
    }
  }
  strategies.push({
    id: 'vwap_reclaim',
    name: 'VWAP Bounce / Reclaim',
    nameUr: 'VWAP باؤنس / ری کلیم',
    family: 'Orderflow',
    bias: vwapBias,
    strength: vwapBias !== 'NEUTRAL' ? 80 : 45,
    reasonEn:
      vwapBias === 'UP'
        ? 'Institutions holding price above session VWAP.'
        : vwapBias === 'DOWN'
          ? 'Institutions capping price below session VWAP.'
          : 'Price chopping right on VWAP.',
    reasonUr:
      vwapBias === 'UP'
        ? 'قیمت سیشن VWAP کے اوپر مضبوط سپورٹ پر ہے۔'
        : vwapBias === 'DOWN'
          ? 'قیمت سیشن VWAP کے نیچے دباؤ میں ہے۔'
          : 'قیمت VWAP کے قریب سائیڈ ویز ہے۔',
  });

  // 7. EMA 9/21/50 Ribbon Pullback (Murphy / Al Brooks)
  let ribbonBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  if (technical.ema9 > technical.ema21 && technical.ema21 >= technical.ema50 && technical.currentPrice >= technical.ema21) {
    ribbonBias = 'UP';
  } else if (
    technical.ema9 < technical.ema21 &&
    technical.ema21 <= technical.ema50 &&
    technical.currentPrice <= technical.ema21
  ) {
    ribbonBias = 'DOWN';
  }
  strategies.push({
    id: 'ema_ribbon',
    name: 'EMA 9/21/50 Ribbon',
    nameUr: 'EMA 9/21/50 ربن ٹرینڈ',
    family: 'Momentum',
    bias: ribbonBias,
    strength: ribbonBias !== 'NEUTRAL' ? 79 : 45,
    reasonEn:
      ribbonBias === 'UP'
        ? 'Bullish EMA ribbon stacked cleanly upward.'
        : ribbonBias === 'DOWN'
          ? 'Bearish EMA ribbon stacked cleanly downward.'
          : 'EMA ribbon tangled / flat.',
    reasonUr:
      ribbonBias === 'UP'
        ? 'EMA 9/21/50 لائنز اوپر کی ترتیب میں ہیں۔'
        : ribbonBias === 'DOWN'
          ? 'EMA 9/21/50 لائنز نیچے کی ترتیب میں ہیں۔'
          : 'EMA لائنز آپس میں الجھی ہوئی ہیں۔',
  });

  // 8. Bollinger Squeeze Breakout (John Bollinger)
  let bbBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  const bbWidth = Math.max(0, technical.bollingerUpper - technical.bollingerLower);
  if (bbWidth > 0 && c1) {
    if (c1.close >= technical.bollingerUpper && c1.close > c1.open && technical.rsi14 < 76) {
      bbBias = 'UP';
    } else if (c1.close <= technical.bollingerLower && c1.close < c1.open && technical.rsi14 > 24) {
      bbBias = 'DOWN';
    }
  }
  strategies.push({
    id: 'bollinger_breakout',
    name: 'Bollinger Expansion',
    nameUr: 'بولنجر ایکسپینشن بریک آؤٹ',
    family: 'Volatility',
    bias: bbBias,
    strength: bbBias !== 'NEUTRAL' ? 76 : 44,
    reasonEn:
      bbBias === 'UP'
        ? 'Expanding above upper Bollinger Band with momentum.'
        : bbBias === 'DOWN'
          ? 'Expanding below lower Bollinger Band with momentum.'
          : 'Inside normal Bollinger envelope.',
    reasonUr:
      bbBias === 'UP'
        ? 'بولنجر اپر بینڈ سے مضبوط اوپر بریک آؤٹ۔'
        : bbBias === 'DOWN'
          ? 'بولنجر لوئر بینڈ سے مضبوط نیچے بریک ڈاؤن۔'
          : 'قیمت بولنجر بینڈز کے اندر ہے۔',
  });

  // 9. S/R Polarity Break-and-Retest
  const srBias: 'UP' | 'DOWN' | 'NEUTRAL' =
    bookBrain?.srFlip === 'BULLISH_FLIP'
      ? 'UP'
      : bookBrain?.srFlip === 'BEARISH_FLIP'
        ? 'DOWN'
        : 'NEUTRAL';
  strategies.push({
    id: 'sr_flip',
    name: 'S/R Polarity Retest',
    nameUr: 'S/R پولارٹی ری ٹیسٹ',
    family: 'Price Action',
    bias: srBias,
    strength: srBias !== 'NEUTRAL' ? 89 : 45,
    reasonEn:
      srBias === 'UP'
        ? 'Broken resistance flipped into fresh demand support.'
        : srBias === 'DOWN'
          ? 'Broken support flipped into fresh supply resistance.'
          : 'No S/R polarity flip retest.',
    reasonUr:
      srBias === 'UP'
        ? 'پرانی ریزسٹنس اب مضبوط سپورٹ بن چکی ہے۔'
        : srBias === 'DOWN'
          ? 'پرانی سپورٹ اب مضبوط ریزسٹنس بن چکی ہے۔'
          : 'S/R فلپ ری ٹیسٹ موجود نہیں۔',
  });

  // 10. Turtle Soup 20-Bar False Breakout (Raschke & Connors)
  const tsBias: 'UP' | 'DOWN' | 'NEUTRAL' =
    bookBrain?.turtleSoupBias === 'BULLISH'
      ? 'UP'
      : bookBrain?.turtleSoupBias === 'BEARISH'
        ? 'DOWN'
        : 'NEUTRAL';
  strategies.push({
    id: 'turtle_soup',
    name: 'Turtle Soup Sweep',
    nameUr: 'ٹرٹل سوپ فالس بریک آؤٹ',
    family: 'Price Action',
    bias: tsBias,
    strength: tsBias !== 'NEUTRAL' ? 84 : 42,
    reasonEn:
      tsBias === 'UP'
        ? 'Failed 20-bar breakdown trapping late sellers.'
        : tsBias === 'DOWN'
          ? 'Failed 20-bar breakout trapping late buyers.'
          : 'No 20-bar trap active.',
    reasonUr:
      tsBias === 'UP'
        ? '20 کینڈلز کا لو توڑ کر فوری واپسی — اپ ریورسل۔'
        : tsBias === 'DOWN'
          ? '20 کینڈلز کا ہائی توڑ کر فوری واپسی — ڈاؤن ریورسل۔'
          : 'کوئی 20-بار ٹریپ موجود نہیں۔',
  });

  // 11. Holy Grail ADX > 24 Pullback (Raschke & Connors)
  const hgBias: 'UP' | 'DOWN' | 'NEUTRAL' =
    bookBrain?.holyGrailBias === 'BULLISH'
      ? 'UP'
      : bookBrain?.holyGrailBias === 'BEARISH'
        ? 'DOWN'
        : 'NEUTRAL';
  strategies.push({
    id: 'holy_grail',
    name: 'Holy Grail Pullback',
    nameUr: 'ہولی گریل پل بیک',
    family: 'Momentum',
    bias: hgBias,
    strength: hgBias !== 'NEUTRAL' ? 85 : 43,
    reasonEn:
      hgBias === 'UP'
        ? 'Strong ADX uptrend reclaiming EMA21 pullback.'
        : hgBias === 'DOWN'
          ? 'Strong ADX downtrend rejecting EMA21 pullback.'
          : 'No high-ADX EMA21 pullback.',
    reasonUr:
      hgBias === 'UP'
        ? 'مضبوط ADX اپ ٹرینڈ میں EMA21 پل بیک باؤنس۔'
        : hgBias === 'DOWN'
          ? 'مضبوط ADX ڈاؤن ٹرینڈ میں EMA21 پل بیک ریجیکشن۔'
          : 'ہولی گریل پل بیک ابھی نہیں۔',
  });

  // 12. 1m/5m Micro-Candle Precision Extraction (Volman Buildup + Nison Dominance + Engulfing)
  let microBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  let microStrength = 45;
  let microEn = `${timeframe} Micro-Candle: waiting for clean body & wick dominance.`;
  let microUr = `${timeframe} مائیکرو کینڈل: صاف باڈی اور وک کنفرمیشن کا انتظار ہے۔`;

  if (c1 && c2) {
    const m1 = estimateBarDelta(c1);
    const m2 = estimateBarDelta(c2);
    const range1 = Math.max(c1.high - c1.low, 1e-9);
    const bullEngulf =
      c1.close > c1.open && c2.close < c2.open && c1.close >= c2.open && c1.open <= c2.close;
    const bearEngulf =
      c1.close < c1.open && c2.close > c2.open && c1.close <= c2.open && c1.open >= c2.close;
    const bullPinbar = m1.lowerWickRatio >= 0.5 && m1.closeLoc >= 0.62 && c1.close >= c1.open;
    const bearPinbar = m1.upperWickRatio >= 0.5 && m1.closeLoc <= 0.38 && c1.close <= c1.open;
    const microMomUp =
      c1.close > c1.open &&
      m1.bodyRatio >= 0.52 &&
      m1.closeLoc >= 0.72 &&
      m1.upperWickRatio <= 0.24 &&
      c1.close > c2.high &&
      (!c3 || c2.low >= c3.low - atr * 0.25);
    const microMomDown =
      c1.close < c1.open &&
      m1.bodyRatio >= 0.52 &&
      m1.closeLoc <= 0.28 &&
      m1.lowerWickRatio <= 0.24 &&
      c1.close < c2.low &&
      (!c3 || c2.high <= c3.high + atr * 0.25);
    const buildupBreakUp =
      c3 &&
      Math.abs(c2.close - c2.open) < Math.max(c2.high - c2.low, 1e-9) * 0.5 &&
      m2.bodyRatio < 0.5 &&
      c1.close > Math.max(c2.high, c3.high) &&
      range1 >= atr * 0.55 &&
      c1.close > c1.open;
    const buildupBreakDown =
      c3 &&
      m2.bodyRatio < 0.5 &&
      c1.close < Math.min(c2.low, c3.low) &&
      range1 >= atr * 0.55 &&
      c1.close < c1.open;

    if (bullEngulf) {
      microBias = 'UP';
      microStrength = 86;
      microEn = `${timeframe} Micro Bullish Engulfing: buyers fully erased prior red bar.`;
      microUr = `${timeframe} بلش اینگلفنگ: خریداروں نے پچھلی سرخ کینڈل مکمل نگل لی۔`;
    } else if (bearEngulf) {
      microBias = 'DOWN';
      microStrength = 86;
      microEn = `${timeframe} Micro Bearish Engulfing: sellers fully erased prior green bar.`;
      microUr = `${timeframe} بیئرش اینگلفنگ: سیلرز نے پچھلی سبز کینڈل مکمل نگل لی۔`;
    } else if (buildupBreakUp) {
      microBias = 'UP';
      microStrength = 84;
      microEn = `${timeframe} Volman Micro-Buildup Breakout UP (${Math.round(m1.bodyRatio * 100)}% body).`;
      microUr = `${timeframe} وولمین مائیکرو بریک آؤٹ UP (${Math.round(m1.bodyRatio * 100)}% باڈی)۔`;
    } else if (buildupBreakDown) {
      microBias = 'DOWN';
      microStrength = 84;
      microEn = `${timeframe} Volman Micro-Buildup Breakdown DOWN (${Math.round(m1.bodyRatio * 100)}% body).`;
      microUr = `${timeframe} وولمین مائیکرو بریک ڈاؤن DOWN (${Math.round(m1.bodyRatio * 100)}% باڈی)۔`;
    } else if (bullPinbar) {
      microBias = 'UP';
      microStrength = 80;
      microEn = `${timeframe} Micro Pinbar Rejection UP (${Math.round(m1.lowerWickRatio * 100)}% lower wick).`;
      microUr = `${timeframe} مائیکرو پن بار ریجیکشن UP (${Math.round(m1.lowerWickRatio * 100)}% نچلی وک)۔`;
    } else if (bearPinbar) {
      microBias = 'DOWN';
      microStrength = 80;
      microEn = `${timeframe} Micro Pinbar Rejection DOWN (${Math.round(m1.upperWickRatio * 100)}% upper wick).`;
      microUr = `${timeframe} مائیکرو پن بار ریجیکشن DOWN (${Math.round(m1.upperWickRatio * 100)}% اوپری وک)۔`;
    } else if (microMomUp) {
      microBias = 'UP';
      microStrength = 82;
      microEn = `${timeframe} Micro Momentum Ignition UP (close ${Math.round(m1.closeLoc * 100)}% near high).`;
      microUr = `${timeframe} مائیکرو مومینٹم اگنیٹ UP (مضبوط سبز کلوزنگ)۔`;
    } else if (microMomDown) {
      microBias = 'DOWN';
      microStrength = 82;
      microEn = `${timeframe} Micro Momentum Ignition DOWN (close ${Math.round(m1.closeLoc * 100)}% near low).`;
      microUr = `${timeframe} مائیکرو مومینٹم اگنیٹ DOWN (مضبوط سرخ کلوزنگ)۔`;
    }
  }

  strategies.push({
    id: 'micro_candle_extraction',
    name: `${timeframe} Micro-Candle Edge`,
    nameUr: `${timeframe} مائیکرو کینڈل انٹری`,
    family: 'Micro-Candle',
    bias: microBias,
    strength: microStrength,
    reasonEn: microEn,
    reasonUr: microUr,
  });

  // Mode-isolated Strategy Packs:
  // - Quotex OTC Mode: 12 dedicated Quotex/Binary Pro YouTube strategies + 4 core price-action/micro edge = 16 Quotex Strategies
  // - Forex Real Mode: 12 Institutional strategies + 4 ICT/SMC models (Unicorn, 2022, Silver Bullet, SMC) = 16 Forex Strategies
  if (isOtcMode) {
    const quotexPack = evaluateQuotexOtcStrategies({ candles, technical, timeframe });
    const coreOtcIds = new Set(['sr_flip', 'turtle_soup', 'ict_fvg', 'micro_candle_extraction']);
    const coreOtcItems = strategies.filter((s) => coreOtcIds.has(s.id));
    const otcStrategies: WorldStrategyResult[] = [
      ...quotexPack.items,
      ...coreOtcItems,
    ];
    // Streamlined Core 6 Voting Set: removes noisy overlapping oscillator conflicts
    // while keeping all 16 strategy diagnostics visible for full transparency.
    const CORE_OTC_VOTE_IDS = new Set([
      'qx_alligator',
      'qx_3_indicator',
      'qx_otc_fakeout',
      'qx_pinbar_snr',
      'qx_donchian_break',
      'sr_flip',
    ]);
    const coreVotes = otcStrategies.filter(
      (s) => CORE_OTC_VOTE_IDS.has(s.id) && s.bias !== 'NEUTRAL'
    );
    const activeOtc = coreVotes;
    const qBull = coreVotes.filter((s) => s.bias === 'UP').length;
    const qBear = coreVotes.filter((s) => s.bias === 'DOWN').length;
    const qBest = [...coreVotes].sort((a, b) => b.strength - a.strength)[0] ?? null;
    const qNet = qBull - qBear;
    const rawQBias: WorldStrategyConsensus['consensusBias'] =
      (qBull >= 2 && qBear === 0) || (qBull >= 3 && qNet >= 2)
        ? 'UP'
        : (qBear >= 2 && qBull === 0) || (qBear >= 3 && qNet <= -2)
          ? 'DOWN'
          : 'NEUTRAL';
    const exhaustionBlocksDir =
      (rawQBias === 'UP' && quotexPack.exhaustionTrap === 'BULL_EXHAUSTION') ||
      (rawQBias === 'DOWN' && quotexPack.exhaustionTrap === 'BEAR_EXHAUSTION');
    const qBias: WorldStrategyConsensus['consensusBias'] =
      exhaustionBlocksDir || (rawQBias !== 'NEUTRAL' && quotexPack.bodyDominanceOk === false && Math.abs(qNet) < 3)
        ? 'NEUTRAL'
        : rawQBias;
    const qScore = Math.max(
      48,
      Math.min(
        96,
        (qBias === 'NEUTRAL' ? 50 : 58) +
          Math.abs(qNet) * 7 +
          (qBest && qBias !== 'NEUTRAL' ? Math.round((qBest.strength - 70) * 0.45) : 0) +
          (qBias !== 'NEUTRAL' && quotexPack.emaSlopeBias === qBias ? 5 : 0) -
          (exhaustionBlocksDir ? 12 : 0)
      )
    );
    return {
      strategies: otcStrategies,
      activeCount: activeOtc.length,
      bullVotes: qBull,
      bearVotes: qBear,
      bestStrategy: qBest,
      consensusBias: qBias,
      consensusScore: qScore,
      microCandleBias: microBias,
      microCandleSignalEn: microEn,
      microCandleSignalUr: microUr,
      summaryEn:
        qBias === 'UP'
          ? `OTC Core 6: ${qBull} UP vs ${qBear} DN (${qBest?.name ?? 'Aligned'})`
          : qBias === 'DOWN'
            ? `OTC Core 6: ${qBear} DN vs ${qBull} UP (${qBest?.name ?? 'Aligned'})`
            : `OTC Core 6: ${qBull} UP / ${qBear} DN — scanning clean entry`,
      summaryUr:
        qBias === 'UP'
          ? `OTC کور 6: ${qBull} اپ بمقابلہ ${qBear} ڈاؤن (${qBest?.nameUr ?? 'کنفرم'})`
          : qBias === 'DOWN'
            ? `OTC کور 6: ${qBear} ڈاؤن بمقابلہ ${qBull} اپ (${qBest?.nameUr ?? 'کنفرم'})`
            : `OTC کور 6: ${qBull} UP / ${qBear} DN — صاف انٹری سکین جاری`,
      packMode: 'otc',
      quotexPack,
    };
  }

  // 13-16. ICT Unicorn Setup, ICT 2022 Model, ICT Silver Bullet & SMC Method (BOS/CHoCH + OB)
  const ictSmc = evaluateIctSmcModels({
    candles,
    timeframe,
    nowMs: nowMs ?? (candles[candles.length - 1]?.time ? candles[candles.length - 1].time * 1000 : Date.now()),
  });
  for (const item of ictSmc.items) {
    strategies.push({
      id: item.id,
      name: item.name,
      nameUr: item.nameUr,
      family: 'ICT / SMC',
      bias: item.bias,
      strength: item.strength,
      reasonEn: item.reasonEn,
      reasonUr: item.reasonUr,
    });
  }

  const activeStrategies = strategies.filter((s) => s.bias !== 'NEUTRAL');
  const bullVotes = activeStrategies.filter((s) => s.bias === 'UP').length;
  const bearVotes = activeStrategies.filter((s) => s.bias === 'DOWN').length;
  const bestStrategy =
    activeStrategies.sort((a, b) => b.strength - a.strength)[0] ?? null;

  const netVotes = bullVotes - bearVotes;
  const consensusBias: WorldStrategyConsensus['consensusBias'] =
    netVotes >= 2 ||
    (bullVotes >= 1 && bearVotes === 0 && bestStrategy?.strength && bestStrategy.strength >= 82) ||
    (ictSmc.dominantBias === 'UP' && ictSmc.bullCount >= 2 && bearVotes <= 1)
      ? 'UP'
      : netVotes <= -2 ||
          (bearVotes >= 1 && bullVotes === 0 && bestStrategy?.strength && bestStrategy.strength >= 82) ||
          (ictSmc.dominantBias === 'DOWN' && ictSmc.bearCount >= 2 && bullVotes <= 1)
        ? 'DOWN'
        : 'NEUTRAL';

  const consensusScore = Math.max(
    50,
    Math.min(
      95,
      50 +
        Math.abs(netVotes) * 9 +
        (bestStrategy ? Math.round((bestStrategy.strength - 70) * 0.6) : 0) +
        (ictSmc.longHorizonReady ? 6 : 0)
    )
  );

  const summaryEn =
    consensusBias === 'UP'
      ? `Strategies: ${bullVotes} UP vs ${bearVotes} DN (${bestStrategy?.name ?? 'Aligned'})`
      : consensusBias === 'DOWN'
        ? `Strategies: ${bearVotes} DN vs ${bullVotes} UP (${bestStrategy?.name ?? 'Aligned'})`
        : `Strategies: Mixed (${bullVotes} UP / ${bearVotes} DN) — waiting for edge`;

  const summaryUr =
    consensusBias === 'UP'
      ? `ٹریڈنگ سٹریٹجیز: ${bullVotes} اپ بمقابلہ ${bearVotes} ڈاؤن (${bestStrategy?.nameUr ?? 'کنفرم'})`
      : consensusBias === 'DOWN'
        ? `ٹریڈنگ سٹریٹجیز: ${bearVotes} ڈاؤن بمقابلہ ${bullVotes} اپ (${bestStrategy?.nameUr ?? 'کنفرم'})`
        : `ٹریڈنگ سٹریٹجیز: ملی جلی (${bullVotes} UP / ${bearVotes} DN) — انتظار کریں`;

  return {
    strategies,
    activeCount: activeStrategies.length,
    bullVotes,
    bearVotes,
    bestStrategy,
    consensusBias,
    consensusScore,
    microCandleBias: microBias,
    microCandleSignalEn: microEn,
    microCandleSignalUr: microUr,
    summaryEn,
    summaryUr,
    packMode: 'forex',
    ictSmc,
  };
}
