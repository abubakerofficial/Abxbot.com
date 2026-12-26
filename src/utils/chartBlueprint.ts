import type { AssetPair, Candle, Timeframe } from '../types/trading.ts';
import type { GlobalSessionContext } from './marketSessions.ts';
import { computeSmartForexPipPlan } from './forexRiskEngine.ts';
import { isOtcSymbol } from './pairRadar.ts';

export interface SessionPlaybook {
  sessionId: string;
  strategyCode: string;
  strategyNameEn: string;
  strategyNameUr: string;
  focusEn: string;
  focusUr: string;
  avoidEn: string;
  avoidUr: string;
}

export interface BlueprintZoneBox {
  type: 'BULL_OB' | 'BEAR_OB' | 'BULL_FVG' | 'BEAR_FVG';
  label: string;
  startTime: number;
  topPrice: number;
  bottomPrice: number;
}

export interface BlueprintTrendline {
  kind: 'SUPPORT_TREND' | 'RESIST_TREND';
  label: string;
  t1: number;
  p1: number;
  t2: number;
  p2: number;
}

export interface BlueprintLevelLine {
  kind: 'BSL' | 'SSL' | 'SESS_HIGH' | 'SESS_LOW';
  label: string;
  price: number;
}

export interface BlueprintStructureTag {
  label: 'BOS ▲' | 'BOS ▼' | 'CHoCH ▲' | 'CHoCH ▼';
  time: number;
  price: number;
  isBull: boolean;
}

export interface BlueprintTradePlan {
  isConfirmedSignal: boolean;
  direction: 'UP' | 'DOWN' | 'WAIT';
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  riskRewardLabel: string;
  slPips: number;
  tp1Pips: number;
  tp2Pips: number;
  tp3Pips: number;
  slUsd: number;
  tp1Usd: number;
  tp2Usd: number;
  tp3Usd: number;
  lotSize: number;
  summaryEn: string;
  summaryUr: string;
}

export interface SwingHistoryRecord {
  sampleBars: number;
  avgBarPips: number;
  bullBiasPct: number;
  projectedRoomPips: number;
  noteEn: string;
  noteUr: string;
}

export interface ZoneTouchState {
  status: 'APPROACHING' | 'TOUCHED' | 'MITIGATED';
  activeZoneLabel: string;
  nextZoneLabel: string;
  touchedPrice: number;
  nextZonePrice: number | null;
  noteEn: string;
  noteUr: string;
}

export interface ChartBlueprint {
  playbook: SessionPlaybook;
  zones: BlueprintZoneBox[];
  levels: BlueprintLevelLine[];
  trendline: BlueprintTrendline | null;
  structureBreak: BlueprintStructureTag | null;
  plan: BlueprintTradePlan;
  swingRecord: SwingHistoryRecord;
  activeZoneTouch: ZoneTouchState | null;
}

/**
 * Selects the single best institutional strategy tailored to the active global market session
 * instead of blindly piling unrelated indicators together.
 */
export function getSessionPlaybook(
  session: GlobalSessionContext | null | undefined,
  symbol: string
): SessionPlaybook {
  if (isOtcSymbol(symbol) || session?.sessionId === 'OTC_24X7') {
    return {
      sessionId: 'OTC_24X7',
      strategyCode: 'OTC-SR-FLIP',
      strategyNameEn: 'Quotex OTC S/R Flip & Micro-Momentum',
      strategyNameUr: 'کوٹیکس OTC سپورٹ/ریزسٹنس اور مومنٹم',
      focusEn: 'Closed-candle rejection at S/R, tight 5s–1m expiry',
      focusUr: 'S/R پر کینڈل ریجیکشن اور 5s تا 1m ٹریڈ',
      avoidEn: 'Avoid chasing mid-range doji candles',
      avoidUr: 'درمیان میں چھوٹی ڈوجی کینڈلز پر ٹریڈ نہ لیں',
    };
  }

  switch (session?.sessionId) {
    case 'LONDON_NY_OVERLAP':
      return {
        sessionId: 'LONDON_NY_OVERLAP',
        strategyCode: 'LDN-NY-FVG',
        strategyNameEn: 'Silver Bullet · BOS + FVG Retest',
        strategyNameUr: 'لندن-نیویارک اوورلیپ · FVG ری ٹیسٹ',
        focusEn: 'Trade Gold/EUR/GBP breakouts & FVG pullbacks with HTF trend',
        focusUr: 'ٹرینڈ بریک آؤٹ اور FVG پل بیک پر پروفیشنل انٹری',
        avoidEn: 'Respect SL during high-impact US news drops',
        avoidUr: 'امریکی نیوز کے وقت سخت SL کے بغیر ٹریڈ نہ لیں',
      };
    case 'LONDON_EUROPE':
      return {
        sessionId: 'LONDON_EUROPE',
        strategyCode: 'LDN-SWEEP',
        strategyNameEn: 'London Judas Sweep → Order Block',
        strategyNameUr: 'لندن سویپ → آرڈر بلاک ری ٹیسٹ',
        focusEn: 'Wait for Asian High/Low sweep, then CHoCH + OB entry',
        focusUr: 'ایشیائی ہائی/لو کے سویپ کے بعد OB سے انٹری لیں',
        avoidEn: 'Avoid buying right into BSL liquidity highs',
        avoidUr: 'سابقہ ہائی (BSL) کے بالکل اوپر بائے نہ کریں',
      };
    case 'NEW_YORK':
      return {
        sessionId: 'NEW_YORK',
        strategyCode: 'NY-TREND-OB',
        strategyNameEn: 'NY Trend Continuation & News Reclaim',
        strategyNameUr: 'نیویارک ٹرینڈ تسلسل اور نیوز ریکلیم',
        focusEn: 'Follow confirmed post-news direction & Order Block zones',
        focusUr: 'نیوز کے بعد کنفرم کینڈل اور آرڈر بلاک کی سمت چلیں',
        avoidEn: 'Do NOT blindly follow forecast if live candles reverse',
        avoidUr: 'اگر کینڈل نیوز کے خلاف جائے تو اندازے پر ٹریڈ نہ کریں',
      };
    case 'TOKYO_ASIA':
      return {
        sessionId: 'TOKYO_ASIA',
        strategyCode: 'ASIA-RANGE',
        strategyNameEn: 'Asian Range S/R Bounce & Sweep',
        strategyNameUr: 'ایشیائی رینج سپورٹ/ریزسٹنس باؤنس',
        focusEn: 'Fade range edges (SSL/BSL) back to equilibrium',
        focusUr: 'سپورٹ سے بائے اور ریزسٹنس سے سیل کا صاف سیٹ اپ',
        avoidEn: 'Avoid mid-range breakout chasing during thin volume',
        avoidUr: 'سست مارکیٹ میں درمیان سے بریک آؤٹ نہ پکڑیں',
      };
    case 'CRYPTO_24X7':
      return {
        sessionId: 'CRYPTO_24X7',
        strategyCode: 'CRYPTO-BOS',
        strategyNameEn: 'Crypto 24/7 Structure BOS + OB',
        strategyNameUr: 'کرپٹو 24/7 بریک آف اسٹرکچر اور OB',
        focusEn: 'Trade clean BOS pullbacks aligned with live orderbook wall',
        focusUr: 'آرڈر بک اور بریک آؤٹ کے ساتھ ٹرینڈ کی سمت چلیں',
        avoidEn: 'Avoid counter-trend fades into heavy volume spikes',
        avoidUr: 'تیز والیوم اسپائک کے خلاف ٹریڈ نہ لگائیں',
      };
    default:
      return {
        sessionId: 'ROLLOVER_QUIET',
        strategyCode: 'SAFE-SR',
        strategyNameEn: 'Low-Liquidity Guard · Strict A+ S/R',
        strategyNameUr: 'کم لیکویڈیٹی گارڈ · صرف A+ لیولز',
        focusEn: 'Wait for wide spreads to settle or use tight key levels',
        focusUr: 'اسپریڈ زیادہ ہے — صرف واضح سپورٹ/ریزسٹنس پر کام کریں',
        avoidEn: 'Skip noisy candles during NY rollover',
        avoidUr: 'رول اوور کے دوران غیر یقینی کینڈلز چھوڑ دیں',
      };
  }
}

function findSwingPivots(candles: Candle[], lookback = 2): {
  highs: Array<{ idx: number; time: number; price: number }>;
  lows: Array<{ idx: number; time: number; price: number }>;
} {
  const highs: Array<{ idx: number; time: number; price: number }> = [];
  const lows: Array<{ idx: number; time: number; price: number }> = [];
  for (let i = lookback; i < candles.length - lookback; i++) {
    let isHigh = true;
    let isLow = true;
    for (let k = 1; k <= lookback; k++) {
      if (candles[i].high <= candles[i - k].high || candles[i].high < candles[i + k].high) {
        isHigh = false;
      }
      if (candles[i].low >= candles[i - k].low || candles[i].low > candles[i + k].low) {
        isLow = false;
      }
    }
    if (isHigh) highs.push({ idx: i, time: candles[i].time, price: candles[i].high });
    if (isLow) lows.push({ idx: i, time: candles[i].time, price: candles[i].low });
  }
  return { highs, lows };
}

function computeAvgAtr(candles: Candle[], period = 14): number {
  const slice = candles.slice(-(period + 1));
  if (slice.length < 2) {
    const c = candles[candles.length - 1];
    return c ? Math.max(c.high - c.low, c.close * 0.001) : 0.001;
  }
  let sum = 0;
  for (let i = 1; i < slice.length; i++) {
    const cur = slice[i];
    const prev = slice[i - 1];
    sum += Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close)
    );
  }
  return Math.max(sum / (slice.length - 1), slice[slice.length - 1].close * 0.0003);
}

/**
 * Pure deterministic MT5-style chart blueprint builder:
 * marks Session High/Low, BSL/SSL liquidity, Order Blocks, Fair Value Gaps,
 * swing trendline, BOS/CHoCH break, and an Entry/SL/TP1/TP2 roadmap right on the chart.
 */
export function buildChartBlueprint(input: {
  candles: Candle[];
  asset: AssetPair;
  timeframe: Timeframe;
  session: GlobalSessionContext | null | undefined;
  currentPrice?: number;
  signalDirection?: 'UP' | 'DOWN' | 'SKIP' | null;
  signalConfirmed?: boolean;
  atr14?: number;
  lotSize?: number;
  supportLevel?: number;
  resistanceLevel?: number;
  preferredBias?: 'UP' | 'DOWN' | null;
}): ChartBlueprint {
  const { candles, asset, timeframe, session } = input;
  const playbook = getSessionPlaybook(session, asset.symbol);
  const windowBars = candles.slice(-Math.min(72, candles.length));
  const lastBar = windowBars[windowBars.length - 1];
  const spot =
    typeof input.currentPrice === 'number' && input.currentPrice > 0
      ? input.currentPrice
      : lastBar?.close ?? asset.basePrice;
  const atr =
    typeof input.atr14 === 'number' && input.atr14 > 0
      ? input.atr14
      : computeAvgAtr(windowBars, 14);

  const zones: BlueprintZoneBox[] = [];
  const levels: BlueprintLevelLine[] = [];
  let trendline: BlueprintTrendline | null = null;
  let structureBreak: BlueprintStructureTag | null = null;

  if (windowBars.length >= 6) {
    // 1. Session range high/low over recent 24–36 bars
    const sessSlice = windowBars.slice(-Math.min(32, windowBars.length));
    let sessHigh = -Infinity;
    let sessLow = Infinity;
    for (const c of sessSlice) {
      if (c.high > sessHigh) sessHigh = c.high;
      if (c.low < sessLow) sessLow = c.low;
    }
    if (Number.isFinite(sessHigh) && Number.isFinite(sessLow) && sessHigh > sessLow) {
      levels.push({ kind: 'SESS_HIGH', label: 'SESS H', price: sessHigh });
      levels.push({ kind: 'SESS_LOW', label: 'SESS L', price: sessLow });
    }

    // 2. Swing Pivots -> BSL / SSL Liquidity & Dynamic Trendline & BOS/CHoCH
    const { highs, lows } = findSwingPivots(windowBars, 2);
    const recentHigh = highs[highs.length - 1];
    const prevHigh = highs[highs.length - 2];
    const recentLow = lows[lows.length - 1];
    const prevLow = lows[lows.length - 2];

    if (recentHigh && Math.abs(recentHigh.price - sessHigh) > atr * 0.25) {
      levels.push({ kind: 'BSL', label: 'BSL (LQ)', price: recentHigh.price });
    }
    if (recentLow && Math.abs(recentLow.price - sessLow) > atr * 0.25) {
      levels.push({ kind: 'SSL', label: 'SSL (LQ)', price: recentLow.price });
    }

    // Pick cleaner trendline (support ascending or resistance descending)
    if (prevLow && recentLow && recentLow.price > prevLow.price && spot >= recentLow.price) {
      trendline = {
        kind: 'SUPPORT_TREND',
        label: 'TL SUP ▲',
        t1: prevLow.time,
        p1: prevLow.price,
        t2: recentLow.time,
        p2: recentLow.price,
      };
    } else if (
      prevHigh &&
      recentHigh &&
      recentHigh.price < prevHigh.price &&
      spot <= recentHigh.price
    ) {
      trendline = {
        kind: 'RESIST_TREND',
        label: 'TL RES ▼',
        t1: prevHigh.time,
        p1: prevHigh.price,
        t2: recentHigh.time,
        p2: recentHigh.price,
      };
    } else if (prevLow && recentLow) {
      trendline = {
        kind: 'SUPPORT_TREND',
        label: 'TL',
        t1: prevLow.time,
        p1: prevLow.price,
        t2: recentLow.time,
        p2: recentLow.price,
      };
    } else if (prevHigh && recentHigh) {
      trendline = {
        kind: 'RESIST_TREND',
        label: 'TL',
        t1: prevHigh.time,
        p1: prevHigh.price,
        t2: recentHigh.time,
        p2: recentHigh.price,
      };
    }

    // Detect most recent Structure Break (BOS / CHoCH)
    if (recentHigh && lastBar.close > recentHigh.price) {
      const wasDown = prevHigh && recentHigh.price < prevHigh.price;
      structureBreak = {
        label: wasDown ? 'CHoCH ▲' : 'BOS ▲',
        time: recentHigh.time,
        price: recentHigh.price,
        isBull: true,
      };
    } else if (recentLow && lastBar.close < recentLow.price) {
      const wasUp = prevLow && recentLow.price > prevLow.price;
      structureBreak = {
        label: wasUp ? 'CHoCH ▼' : 'BOS ▼',
        time: recentLow.time,
        price: recentLow.price,
        isBull: false,
      };
    }

    // 3. Most recent Bullish & Bearish Order Blocks (last opposing bar before strong impulse)
    let foundBullOb = false;
    let foundBearOb = false;
    for (let i = windowBars.length - 3; i >= 2; i--) {
      const ob = windowBars[i];
      const next = windowBars[i + 1];
      const next2 = windowBars[i + 2];
      const impulseBody = Math.abs(next.close - next.open) + Math.abs(next2.close - next2.open);
      if (!foundBullOb && ob.close < ob.open && next.close > ob.high && impulseBody >= atr * 1.15) {
        zones.push({
          type: 'BULL_OB',
          label: 'BULL OB',
          startTime: ob.time,
          topPrice: ob.high,
          bottomPrice: ob.low,
        });
        foundBullOb = true;
      }
      if (!foundBearOb && ob.close > ob.open && next.close < ob.low && impulseBody >= atr * 1.15) {
        zones.push({
          type: 'BEAR_OB',
          label: 'BEAR OB',
          startTime: ob.time,
          topPrice: ob.high,
          bottomPrice: ob.low,
        });
        foundBearOb = true;
      }
      if (foundBullOb && foundBearOb) break;
    }

    // 4. Most recent Fair Value Gap (3-candle imbalance)
    for (let i = windowBars.length - 2; i >= 2; i--) {
      const c1 = windowBars[i - 2];
      const c3 = windowBars[i];
      if (c3.low > c1.high && c3.low - c1.high >= atr * 0.22) {
        zones.push({
          type: 'BULL_FVG',
          label: 'FVG ▲',
          startTime: c1.time,
          topPrice: c3.low,
          bottomPrice: c1.high,
        });
        break;
      }
      if (c3.high < c1.low && c1.low - c3.high >= atr * 0.22) {
        zones.push({
          type: 'BEAR_FVG',
          label: 'FVG ▼',
          startTime: c1.time,
          topPrice: c1.low,
          bottomPrice: c3.high,
        });
        break;
      }
    }
  }

  // 5. Build clear projected Entry / SL / TP1 / TP2 roadmap anchored on CLOSED candles
  // so SL never jumps above/below randomly on every 1-second forming tick!
  const isConfirmedSignal = Boolean(
    input.signalConfirmed &&
      (input.signalDirection === 'UP' || input.signalDirection === 'DOWN')
  );
  const closedWindow = windowBars.length >= 12 ? windowBars.slice(0, -1) : windowBars;
  const closedRefSpot = closedWindow[closedWindow.length - 1]?.close ?? spot;
  let planDir: 'UP' | 'DOWN' | 'WAIT' = 'WAIT';
  if (isConfirmedSignal && input.signalDirection && input.signalDirection !== 'SKIP') {
    planDir = input.signalDirection;
  } else if (input.preferredBias === 'UP' || input.preferredBias === 'DOWN') {
    planDir = input.preferredBias;
  } else if (structureBreak) {
    planDir = structureBreak.isBull ? 'UP' : 'DOWN';
  } else if (closedWindow.length >= 10) {
    const refClose = closedWindow[closedWindow.length - 10].close;
    if (closedRefSpot > refClose + atr * 0.45) planDir = 'UP';
    else if (closedRefSpot < refClose - atr * 0.45) planDir = 'DOWN';
  }

  const effectiveDir: 'UP' | 'DOWN' = planDir === 'DOWN' ? 'DOWN' : 'UP';
  const lotSize = input.lotSize && input.lotSize > 0 ? input.lotSize : 0.1;
  // Anchor swing target to nearest opposing liquidity pool (BSL/SESS H for BUY, SSL/SESS L for SELL)
  const opposingPrices = levels
    .map((l) => l.price)
    .filter((pr) => (effectiveDir === 'UP' ? pr > spot + atr * 0.8 : pr < spot - atr * 0.8));
  const liquidityPoolTarget =
    opposingPrices.length > 0
      ? effectiveDir === 'UP'
        ? Math.max(...opposingPrices)
        : Math.min(...opposingPrices)
      : undefined;

  const pipPlan = computeSmartForexPipPlan({
    entryPrice: spot,
    direction: effectiveDir,
    symbol: asset.symbol,
    decimals: asset.decimals,
    atr14: atr,
    timeframe,
    supportLevel: input.supportLevel,
    resistanceLevel: input.resistanceLevel,
    liquidityPoolTarget,
    selectedLotSize: lotSize,
  });

  // Pre-read historical swing record across loaded bars (1H/2H/active TF)
  const recordSlice = windowBars.slice(-Math.min(48, windowBars.length));
  const pipSizeSafe = Math.max(pipPlan.pipSize, 1e-9);
  let sumBarPips = 0;
  let bullBars = 0;
  for (const c of recordSlice) {
    sumBarPips += Math.max(0, c.high - c.low) / pipSizeSafe;
    if (c.close >= c.open) bullBars++;
  }
  const sampleBars = recordSlice.length;
  const avgBarPips = sampleBars > 0 ? Math.round((sumBarPips / sampleBars) * 10) / 10 : 0;
  const bullBiasPct = sampleBars > 0 ? Math.round((bullBars / sampleBars) * 100) : 50;
  const projectedRoomPips = Math.round(
    Math.max(pipPlan.tp1Pips, avgBarPips * (timeframe === '2h' ? 1.85 : timeframe === '1h' ? 1.6 : 1.35))
  );
  const tfTag = timeframe.toUpperCase();
  const biasTag = bullBiasPct >= 52 ? `${bullBiasPct}% UP` : `${100 - bullBiasPct}% DN`;
  const swingRecord: SwingHistoryRecord = {
    sampleBars,
    avgBarPips,
    bullBiasPct,
    projectedRoomPips,
    noteEn: `${tfTag} Record (${sampleBars} bars): avg ${avgBarPips}p/bar · ${biasTag} · Room ~${projectedRoomPips}p`,
    noteUr: `${tfTag} ریکارڈ (${sampleBars} کینڈل): اوسط ${avgBarPips}p/بار · ${biasTag} · رینج ~${projectedRoomPips}p`,
  };

  const slDist = Math.abs(spot - pipPlan.slPrice);
  const tp1Dist = Math.abs(pipPlan.tp1Price - spot);
  const rrNum = slDist > 0 ? tp1Dist / slDist : 1.5;

  const summaryEn = isConfirmedSignal
    ? `${playbook.strategyCode}: Confirmed ${effectiveDir === 'UP' ? 'BUY' : 'SELL'} — TP1 +${pipPlan.tp1Pips}p ($${pipPlan.tp1Usd}) · TP2 +${pipPlan.tp2Pips}p ($${pipPlan.tp2Usd}) · TP3 +${pipPlan.tp3Pips}p · SL -${pipPlan.slPips}p`
    : planDir === 'WAIT'
      ? `${playbook.strategyCode}: Mapped ${tfTag} range · ${swingRecord.noteEn}`
      : `${playbook.strategyCode}: ${tfTag} leans ${effectiveDir === 'UP' ? 'BUY' : 'SELL'} — TP1 +${pipPlan.tp1Pips}p / TP2 +${pipPlan.tp2Pips}p / TP3 +${pipPlan.tp3Pips}p`;

  const summaryUr = isConfirmedSignal
    ? `${playbook.strategyCode}: کنفرم ${effectiveDir === 'UP' ? 'بائے (BUY)' : 'سیل (SELL)'} — TP1 +${pipPlan.tp1Pips}p ($${pipPlan.tp1Usd}) · TP2 +${pipPlan.tp2Pips}p ($${pipPlan.tp2Usd}) · TP3 +${pipPlan.tp3Pips}p · SL -${pipPlan.slPips}p`
    : planDir === 'WAIT'
      ? `${playbook.strategyCode}: ${tfTag} گراف تیار · ${swingRecord.noteUr}`
      : `${playbook.strategyCode}: ${tfTag} جھکاؤ ${effectiveDir === 'UP' ? 'اوپر (BUY)' : 'نیچے (SELL)'} — TP1 +${pipPlan.tp1Pips}p / TP2 +${pipPlan.tp2Pips}p`;

  // 6. Live Zone Touch / Retest Detection & Next-Strategy Rotation
  const trimmedZones = zones.slice(0, 3);
  const trimmedLevels = levels.slice(0, 4);
  const touchTolerance = Math.max(atr * 0.15, spot * 0.00015);
  let activeZoneTouch: ZoneTouchState | null = null;

  interface CandidateAnchor {
    label: string;
    midPrice: number;
    top: number;
    bottom: number;
    kind: 'ZONE' | 'LEVEL';
    isBull: boolean;
  }

  const anchors: CandidateAnchor[] = [
    ...trimmedZones.map((z) => ({
      label: z.label,
      midPrice: (z.topPrice + z.bottomPrice) / 2,
      top: z.topPrice,
      bottom: z.bottomPrice,
      kind: 'ZONE' as const,
      isBull: z.type === 'BULL_OB' || z.type === 'BULL_FVG',
    })),
    ...trimmedLevels.map((l) => ({
      label: l.label,
      midPrice: l.price,
      top: l.price,
      bottom: l.price,
      kind: 'LEVEL' as const,
      isBull: l.kind === 'SSL' || l.kind === 'SESS_LOW',
    })),
  ];

  if (anchors.length > 0) {
    const distanceToAnchor = (a: CandidateAnchor, price: number): number => {
      if (price >= a.bottom && price <= a.top) return 0;
      return Math.min(Math.abs(price - a.top), Math.abs(price - a.bottom));
    };

    const sorted = [...anchors].sort(
      (a, b) => distanceToAnchor(a, spot) - distanceToAnchor(b, spot)
    );
    const primary = sorted[0];
    const dist = distanceToAnchor(primary, spot);
    const recentSlice = windowBars.slice(-3);
    const recentlyMitigated =
      primary.kind === 'ZONE' &&
      recentSlice.some((bar) =>
        primary.isBull
          ? bar.close < primary.bottom - touchTolerance * 0.5
          : bar.close > primary.top + touchTolerance * 0.5
      );
    const nextAnchor =
      sorted.find((a) => a.label !== primary.label && Math.abs(a.midPrice - primary.midPrice) > atr * 0.2) ??
      sorted[1] ??
      null;
    const nextLabel = nextAnchor ? nextAnchor.label : playbook.strategyCode;
    const nextPrice = nextAnchor ? nextAnchor.midPrice : null;

    if (recentlyMitigated) {
      activeZoneTouch = {
        status: 'MITIGATED',
        activeZoneLabel: primary.label,
        nextZoneLabel: nextLabel,
        touchedPrice: primary.midPrice,
        nextZonePrice: nextPrice,
        noteEn: `${primary.label} broken → Next strategy: ${nextLabel}`,
        noteUr: `${primary.label} مکمل — اگلی سٹریٹجی: ${nextLabel}`,
      };
    } else if (dist <= touchTolerance) {
      activeZoneTouch = {
        status: 'TOUCHED',
        activeZoneLabel: primary.label,
        nextZoneLabel: nextLabel,
        touchedPrice: spot,
        nextZonePrice: nextPrice,
        noteEn: `ZONE TOUCHED (${primary.label}) → Ready · Next: ${nextLabel}`,
        noteUr: `زون ٹچ (${primary.label}) — اگلی سٹریٹجی مارک ہو گئی: ${nextLabel}`,
      };
    } else {
      activeZoneTouch = {
        status: 'APPROACHING',
        activeZoneLabel: primary.label,
        nextZoneLabel: nextLabel,
        touchedPrice: primary.midPrice,
        nextZonePrice: nextPrice,
        noteEn: `Watching ${primary.label} → Backup: ${nextLabel}`,
        noteUr: `نظر: ${primary.label} · اگلی سٹریٹجی: ${nextLabel}`,
      };
    }
  }

  return {
    playbook,
    zones: trimmedZones,
    levels: trimmedLevels,
    trendline,
    structureBreak,
    swingRecord,
    activeZoneTouch,
    plan: {
      isConfirmedSignal,
      direction: planDir,
      entryPrice: spot,
      stopLoss: pipPlan.slPrice,
      tp1: pipPlan.tp1Price,
      tp2: pipPlan.tp2Price,
      tp3: pipPlan.tp3Price,
      riskRewardLabel: `1:${rrNum.toFixed(1)}`,
      slPips: pipPlan.slPips,
      tp1Pips: pipPlan.tp1Pips,
      tp2Pips: pipPlan.tp2Pips,
      tp3Pips: pipPlan.tp3Pips,
      slUsd: pipPlan.slUsd,
      tp1Usd: pipPlan.tp1Usd,
      tp2Usd: pipPlan.tp2Usd,
      tp3Usd: pipPlan.tp3Usd,
      lotSize,
      summaryEn,
      summaryUr,
    },
  };
}
