import type { Candle, MarketIntelligenceReport, TechnicalSummary } from '../types/trading.ts';
import type { IctSmcSuiteReport } from './ictSmcSuiteEngine.ts';
import { calculateVWAP, type BookBrainVerdict } from './tradingBrain.ts';

export type ForexEngineProfile = 'PRO_CORE' | 'LEGACY_BACKUP';

export type PillarDirection = 'UP' | 'DOWN' | 'NEUTRAL';

export interface CorePillarSignal {
  id: 'EMA' | 'RSI' | 'ICT' | 'VWAP';
  bias: PillarDirection;
  strength: number;
  detailEn: string;
  detailUr: string;
}

export interface CoreFourPillarsReport {
  profile: ForexEngineProfile;
  pillars: CorePillarSignal[];
  ema: CorePillarSignal;
  rsi: CorePillarSignal;
  ict: CorePillarSignal;
  vwap: CorePillarSignal;
  vwapValue: number;
  bullCount: number;
  bearCount: number;
  alignedCount: number;
  direction: PillarDirection;
  scoreBoost: number;
  relaxSecondaryFilters: boolean;
  summaryEn: string;
  summaryUr: string;
}

export type SmartNewsPhase = 'PRE_NEWS_FREEZE' | 'NEWS_TRADE_ACTIVE' | 'POST_NEWS_RESUME';

export interface SmartNewsPhaseReport {
  phase: SmartNewsPhase;
  isWindowActive: boolean;
  newsSpikeNoSlTp?: boolean;
  eventTitle: string | null;
  country: string | null;
  minutesDelta: number | null;
  nextEventTimeLabel?: string | null;
  suggestedDirection: 'UP' | 'DOWN' | 'WAIT';
  labelEn: string;
  labelUr: string;
  psychologyNoteEn: string;
  psychologyNoteUr: string;
  pauseNormalTrades: boolean;
  allowNewsLogicTrade: boolean;
}

export interface EvaluateCoreFourInput {
  profile: ForexEngineProfile;
  technical: TechnicalSummary;
  candles: Candle[];
  htfTrend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
  bookBrain?: BookBrainVerdict;
  ictSuite?: IctSmcSuiteReport;
}

/**
 * Evaluates the 4 primary Forex/Gold/BTC pillars requested for PRO_CORE:
 * 1) EMA (9/21/50 + HTF alignment)
 * 2) RSI (14 momentum, trend zone & divergence)
 * 3) ICT / SMC (BOS/CHoCH, Order Block, FVG, Liquidity Sweep, Bias Verdict)
 * 4) VWAP (Institutional volume-weighted average price position & reclaim)
 */
export function evaluateCoreFourPillars(input: EvaluateCoreFourInput): CoreFourPillarsReport {
  const { profile, technical, candles, htfTrend, bookBrain, ictSuite } = input;
  const price = technical.currentPrice;

  // 1. EMA Pillar (9 / 21 / 50 + HTF trend)
  let emaBias: PillarDirection = 'NEUTRAL';
  let emaStrength = 50;
  let emaDetailEn = 'EMA flat / crossing';
  let emaDetailUr = 'EMA فلیٹ / کراس ہو رہا ہے';

  const emaBullStack =
    technical.ema9 > technical.ema21 &&
    (technical.ema50 <= 0 || technical.ema21 >= technical.ema50 * 0.9998);
  const emaBearStack =
    technical.ema9 < technical.ema21 &&
    (technical.ema50 <= 0 || technical.ema21 <= technical.ema50 * 1.0002);

  if (technical.trend === 'UPTREND' || (emaBullStack && price >= technical.ema21)) {
    emaBias = 'UP';
    emaStrength = htfTrend === 'UPTREND' ? 92 : emaBullStack ? 84 : 74;
    emaDetailEn =
      htfTrend === 'UPTREND' ? 'EMA 9>21>50 + 1H UP' : 'EMA 9>21 Bullish';
    emaDetailUr =
      htfTrend === 'UPTREND' ? 'EMA 9>21>50 اور 1H اپ ٹرینڈ' : 'EMA 9>21 بلش سپورٹ';
  } else if (technical.trend === 'DOWNTREND' || (emaBearStack && price <= technical.ema21)) {
    emaBias = 'DOWN';
    emaStrength = htfTrend === 'DOWNTREND' ? 92 : emaBearStack ? 84 : 74;
    emaDetailEn =
      htfTrend === 'DOWNTREND' ? 'EMA 9<21<50 + 1H DOWN' : 'EMA 9<21 Bearish';
    emaDetailUr =
      htfTrend === 'DOWNTREND' ? 'EMA 9<21<50 اور 1H ڈاؤن ٹرینڈ' : 'EMA 9<21 بیئرش دباؤ';
  }
  const ema: CorePillarSignal = {
    id: 'EMA',
    bias: emaBias,
    strength: emaStrength,
    detailEn: emaDetailEn,
    detailUr: emaDetailUr,
  };

  // 2. RSI Pillar (14 healthy trend momentum + reversal oversold/overbought + divergence)
  let rsiBias: PillarDirection = 'NEUTRAL';
  let rsiStrength = 50;
  const rsi = technical.rsi14;
  let rsiDetailEn = `RSI ${rsi.toFixed(1)} neutral`;
  let rsiDetailUr = `RSI ${rsi.toFixed(1)} نیوٹرل`;

  if (bookBrain?.divergence === 'BULLISH') {
    rsiBias = 'UP';
    rsiStrength = 88;
    rsiDetailEn = `RSI ${rsi.toFixed(1)} Bull Divergence`;
    rsiDetailUr = `RSI ${rsi.toFixed(1)} بلش ڈائیورجنس`;
  } else if (bookBrain?.divergence === 'BEARISH') {
    rsiBias = 'DOWN';
    rsiStrength = 88;
    rsiDetailEn = `RSI ${rsi.toFixed(1)} Bear Divergence`;
    rsiDetailUr = `RSI ${rsi.toFixed(1)} بیئرش ڈائیورجنس`;
  } else if (rsi >= 52 && rsi <= 68) {
    rsiBias = 'UP';
    rsiStrength = rsi >= 55 && rsi <= 64 ? 82 : 72;
    rsiDetailEn = `RSI ${rsi.toFixed(1)} Bull Zone`;
    rsiDetailUr = `RSI ${rsi.toFixed(1)} بائے مومینٹم زون`;
  } else if (rsi <= 48 && rsi >= 32) {
    rsiBias = 'DOWN';
    rsiStrength = rsi <= 45 && rsi >= 36 ? 82 : 72;
    rsiDetailEn = `RSI ${rsi.toFixed(1)} Bear Zone`;
    rsiDetailUr = `RSI ${rsi.toFixed(1)} سیل مومینٹم زون`;
  } else if (rsi < 32 && emaBias !== 'DOWN') {
    rsiBias = 'UP';
    rsiStrength = 76;
    rsiDetailEn = `RSI ${rsi.toFixed(1)} Oversold Bounce`;
    rsiDetailUr = `RSI ${rsi.toFixed(1)} اوور سولڈ باؤنس`;
  } else if (rsi > 68 && emaBias !== 'UP') {
    rsiBias = 'DOWN';
    rsiStrength = 76;
    rsiDetailEn = `RSI ${rsi.toFixed(1)} Overbought Reject`;
    rsiDetailUr = `RSI ${rsi.toFixed(1)} اوور باٹ ریجیکشن`;
  }
  const rsiPillar: CorePillarSignal = {
    id: 'RSI',
    bias: rsiBias,
    strength: rsiStrength,
    detailEn: rsiDetailEn,
    detailUr: rsiDetailUr,
  };

  // 3. ICT / SMC Pillar (Bias Verdict + Structure BOS/CHoCH + OB/FVG/Sweep)
  let ictBias: PillarDirection = 'NEUTRAL';
  let ictStrength = 50;
  let ictDetailEn = 'ICT ranging';
  let ictDetailUr = 'ICT رینجنگ';

  if (ictSuite) {
    if (ictSuite.biasVerdict === 'STRONG_BUY' || ictSuite.biasVerdict === 'LEAN_BUY') {
      ictBias = 'UP';
      ictStrength = ictSuite.biasVerdict === 'STRONG_BUY' ? 92 : 78;
      ictDetailEn = `${ictSuite.biasVerdict.replace('_', ' ')} (${ictSuite.structureTrend})`;
      ictDetailUr = `ICT بائے · ${ictSuite.structureTrend}`;
    } else if (ictSuite.biasVerdict === 'STRONG_SELL' || ictSuite.biasVerdict === 'LEAN_SELL') {
      ictBias = 'DOWN';
      ictStrength = ictSuite.biasVerdict === 'STRONG_SELL' ? 92 : 78;
      ictDetailEn = `${ictSuite.biasVerdict.replace('_', ' ')} (${ictSuite.structureTrend})`;
      ictDetailUr = `ICT سیل · ${ictSuite.structureTrend}`;
    } else if (bookBrain?.fvgBias === 'BULLISH' || bookBrain?.orderBlockSecondEntryBias === 'BULLISH') {
      ictBias = 'UP';
      ictStrength = 74;
      ictDetailEn = 'ICT FVG / OB Bullish';
      ictDetailUr = 'ICT FVG / آرڈر بلاک بائے';
    } else if (bookBrain?.fvgBias === 'BEARISH' || bookBrain?.orderBlockSecondEntryBias === 'BEARISH') {
      ictBias = 'DOWN';
      ictStrength = 74;
      ictDetailEn = 'ICT FVG / OB Bearish';
      ictDetailUr = 'ICT FVG / آرڈر بلاک سیل';
    }
  } else if (technical.structureBias === 'BULLISH') {
    ictBias = 'UP';
    ictStrength = 70;
    ictDetailEn = 'Bullish BOS / HH';
    ictDetailUr = 'بلش BOS / HH اسٹرکچر';
  } else if (technical.structureBias === 'BEARISH') {
    ictBias = 'DOWN';
    ictStrength = 70;
    ictDetailEn = 'Bearish BOS / LL';
    ictDetailUr = 'بیئرش BOS / LL اسٹرکچر';
  }
  const ict: CorePillarSignal = {
    id: 'ICT',
    bias: ictBias,
    strength: ictStrength,
    detailEn: ictDetailEn,
    detailUr: ictDetailUr,
  };

  // 4. VWAP Pillar (Institutional volume-weighted average price position + reclaim)
  const vwapValue =
    bookBrain && bookBrain.vwap > 0
      ? bookBrain.vwap
      : candles.length >= 6
        ? calculateVWAP(candles.slice(-80))
        : 0;
  let vwapBias: PillarDirection = 'NEUTRAL';
  let vwapStrength = 50;
  let vwapDetailEn = 'VWAP flat';
  let vwapDetailUr = 'VWAP فلیٹ';

  if (vwapValue > 0 && price > 0) {
    const distPct = ((price - vwapValue) / vwapValue) * 100;
    const lastBar = candles[candles.length - 1];
    const reclaimedUp = lastBar && lastBar.low <= vwapValue * 1.0005 && lastBar.close > vwapValue;
    const rejectedDown = lastBar && lastBar.high >= vwapValue * 0.9995 && lastBar.close < vwapValue;

    if (reclaimedUp || distPct >= 0.015) {
      vwapBias = 'UP';
      vwapStrength = reclaimedUp ? 88 : 78;
      vwapDetailEn = reclaimedUp ? 'VWAP Bull Reclaim' : `Above VWAP (+${distPct.toFixed(2)}%)`;
      vwapDetailUr = reclaimedUp ? 'VWAP بائے ری کلیم' : `VWAP کے اوپر (+${distPct.toFixed(2)}%)`;
    } else if (rejectedDown || distPct <= -0.015) {
      vwapBias = 'DOWN';
      vwapStrength = rejectedDown ? 88 : 78;
      vwapDetailEn = rejectedDown ? 'VWAP Bear Reject' : `Below VWAP (${distPct.toFixed(2)}%)`;
      vwapDetailUr = rejectedDown ? 'VWAP سیل ریجیکشن' : `VWAP کے نیچے (${distPct.toFixed(2)}%)`;
    }
  }
  const vwap: CorePillarSignal = {
    id: 'VWAP',
    bias: vwapBias,
    strength: vwapStrength,
    detailEn: vwapDetailEn,
    detailUr: vwapDetailUr,
  };

  const pillars = [ema, rsiPillar, ict, vwap];
  const bullCount = pillars.filter((p) => p.bias === 'UP').length;
  const bearCount = pillars.filter((p) => p.bias === 'DOWN').length;
  const direction: PillarDirection =
    bullCount > bearCount && bullCount >= 2
      ? 'UP'
      : bearCount > bullCount && bearCount >= 2
        ? 'DOWN'
        : 'NEUTRAL';
  const alignedCount = direction === 'UP' ? bullCount : direction === 'DOWN' ? bearCount : 0;

  // Realistic confluence boost (no artificial 89% inflation on weak/ranging charts)
  const scoreBoost =
    profile !== 'PRO_CORE' || direction === 'NEUTRAL'
      ? 0
      : alignedCount === 4
        ? 16
        : alignedCount === 3
          ? 10
          : 4;

  const isRangeOrVetoed = Boolean(
    ictSuite?.autoPlaybook?.vetoesEntry || ictSuite?.biasVerdict === 'NEUTRAL'
  );
  const relaxSecondaryFilters = profile === 'PRO_CORE' && alignedCount === 4 && !isRangeOrVetoed;

  const summaryEn =
    direction === 'NEUTRAL'
      ? `Core 4 Split (${bullCount}▲ / ${bearCount}▼)`
      : `Core 4 ${direction} (${alignedCount}/4: ${pillars
          .filter((p) => p.bias === direction)
          .map((p) => p.id)
          .join('·')})`;
  const summaryUr =
    direction === 'NEUTRAL'
      ? `کور 4 متضاد (${bullCount} اپ / ${bearCount} ڈاؤن)`
      : `کور 4 ${direction === 'UP' ? 'بائے' : 'سیل'} (${alignedCount}/4: ${pillars
          .filter((p) => p.bias === direction)
          .map((p) => p.id)
          .join('·')})`;

  return {
    profile,
    pillars,
    ema,
    rsi: rsiPillar,
    ict,
    vwap,
    vwapValue,
    bullCount,
    bearCount,
    alignedCount,
    direction,
    scoreBoost,
    relaxSecondaryFilters,
    summaryEn,
    summaryUr,
  };
}

/**
 * Smart Time-Bounded News Window Controller (Forex/Gold/BTC only):
 * - Outside (-5m..+15m): POST_NEWS_RESUME (NORMAL ROUTINE — News Filter COMPLETELY OFF, just shows next news time!)
 * - +5m..+15m before high-impact event: PRE_NEWS_FREEZE (News Setup Focus — ordinary trades paused, prepares news UP/DOWN bias)
 * - -5m..+5m around release (including 1m before!): NEWS_TRADE_ACTIVE (Actively signals news UP/DOWN trade with psychology + candle reaction)
 * - After +5m post-release: Immediately returns to normal live routine!
 */
export function evaluateSmartNewsPhase(
  intel: MarketIntelligenceReport | null | undefined,
  nowMs: number,
  technical: TechnicalSummary,
  candles: Candle[],
  brainDirection: PillarDirection = 'NEUTRAL'
): SmartNewsPhaseReport {
  const getEventMs = (ev: { dateIso?: string; minutesUntil?: number }): number => {
    const parsed = ev.dateIso ? Date.parse(ev.dateIso) : NaN;
    if (Number.isFinite(parsed)) return parsed;
    if (typeof ev.minutesUntil === 'number' && Number.isFinite(ev.minutesUntil)) {
      return nowMs + ev.minutesUntil * 60_000;
    }
    return NaN;
  };

  const candidates = [
    ...(intel?.upcomingCalendar ?? []),
    ...(intel?.recentCalendar ?? []),
    ...(intel?.nextHighImpactEvent ? [intel.nextHighImpactEvent] : []),
  ].filter((ev) => ev && ev.impact === 'HIGH' && Number.isFinite(getEventMs(ev)));

  let activeEvent: typeof candidates[number] | null = null;
  let bestAbsMins = Infinity;
  let bestDelta = 0;

  // Track next future high-impact event purely for display when filter is OFF
  let nextFutureEvent: typeof candidates[number] | null = null;
  let nextFutureDelta = Infinity;

  for (const ev of candidates) {
    const evMs = getEventMs(ev);
    const deltaMins = (evMs - nowMs) / 60_000;
    if (deltaMins > 15 && deltaMins < nextFutureDelta) {
      nextFutureDelta = deltaMins;
      nextFutureEvent = ev;
    }
    // Active filter window strictly from 15m BEFORE release through 5m AFTER release!
    if (deltaMins >= -5 && deltaMins <= 15) {
      if (Math.abs(deltaMins) < bestAbsMins) {
        bestAbsMins = Math.abs(deltaMins);
        bestDelta = Math.round(deltaMins);
        activeEvent = ev;
      }
    }
  }

  // Fallback only if Forex Factory explicitly flags pre-release inside the 15m window
  if (!activeEvent && intel?.newsFreezeActive && intel.nextHighImpactEvent) {
    const ev = intel.nextHighImpactEvent;
    const evMs = getEventMs(ev);
    const mins = Number.isFinite(evMs)
      ? Math.round((evMs - nowMs) / 60_000)
      : Math.max(0, ev.minutesUntil ?? 99);
    if (mins >= -5 && mins <= 15) {
      activeEvent = ev;
      bestDelta = mins;
    }
  }

  // OUTSIDE ACTIVE WINDOW (>15m before OR >5m after release): News filter is COMPLETELY OFF!
  if (!activeEvent) {
    const nextLabel = nextFutureEvent
      ? `${nextFutureEvent.country} ${nextFutureEvent.title.slice(0, 22)}${nextFutureEvent.pktTimeLabel ? ` (${nextFutureEvent.pktTimeLabel})` : ''}`
      : null;
    const nextTimeTag = nextFutureEvent?.pktTimeLabel ?? null;
    return {
      phase: 'POST_NEWS_RESUME',
      isWindowActive: false,
      newsSpikeNoSlTp: false,
      eventTitle: nextFutureEvent?.title ?? null,
      country: nextFutureEvent?.country ?? null,
      minutesDelta: nextFutureEvent ? Math.round(nextFutureDelta) : null,
      nextEventTimeLabel: nextTimeTag,
      suggestedDirection: 'WAIT',
      labelEn: nextLabel
        ? `NORMAL LIVE · Filter OFF · Next: ${nextLabel}`
        : 'NORMAL LIVE · News Filter OFF',
      labelUr: nextLabel
        ? `نارمل لائیو ٹریڈنگ · نیوز فلٹر بند · اگلی نیوز: ${nextLabel}`
        : 'نارمل لائیو ٹریڈنگ · نیوز فلٹر بند',
      psychologyNoteEn: nextLabel
        ? 'Filter only turns on 15m before news & turns off 5m after. EMA, RSI, ICT, VWAP & Brain trading normally.'
        : 'No high-impact news within 15m. EMA, RSI, ICT, VWAP & 43-Book Brain running normally.',
      psychologyNoteUr: nextLabel
        ? 'نیوز فلٹر صرف نیوز سے 15 منٹ پہلے آن ہو گا اور 5 منٹ بعد خود بند ہو جائے گا۔ ابھی نارمل ٹریڈنگ جاری ہے۔'
        : 'قریب 15 منٹ میں کوئی بڑی نیوز نہیں — EMA، RSI، ICT، VWAP اور برین نارمل ٹریڈ دے رہے ہیں۔',
      pauseNormalTrades: false,
      allowNewsLogicTrade: false,
    };
  }

  const lastBar = candles[candles.length - 1];
  const prevBar = candles.length >= 2 ? candles[candles.length - 2] : lastBar;
  const barDir: 'UP' | 'DOWN' | 'WAIT' = lastBar
    ? lastBar.close > lastBar.open
      ? 'UP'
      : lastBar.close < lastBar.open
        ? 'DOWN'
        : 'WAIT'
    : 'WAIT';

  // Strictly symmetric UP/DOWN resolution:
  // 1) Actual/Forecast event bias (UP if bullish for pair, DOWN if bearish for pair)
  // 2) Live news target / bias inside active window
  // 3) Brain (EMA/RSI/ICT/VWAP) + live market structure (never defaults to DOWN!)
  const brainFallback: 'UP' | 'DOWN' | 'WAIT' =
    brainDirection === 'UP' || brainDirection === 'DOWN'
      ? brainDirection
      : technical.trend === 'UPTREND'
        ? 'UP'
        : technical.trend === 'DOWNTREND'
          ? 'DOWN'
          : 'WAIT';

  const biasFromEvent: 'UP' | 'DOWN' | 'WAIT' =
    activeEvent.eventBias === 'UP' || activeEvent.eventBias === 'DOWN'
      ? activeEvent.eventBias
      : intel?.newsTarget?.direction === 'UP' || intel?.newsTarget?.direction === 'DOWN'
        ? intel.newsTarget.direction
        : intel?.newsBias === 'UP' || intel?.newsBias === 'DOWN'
          ? intel.newsBias
          : brainFallback;

  // Phase 1: NEWS SETUP FOCUS (6 to 15 min before release)
  // Ordinary background trades pause so bot focuses strictly on preparing the news setup (UP or DOWN).
  if (bestDelta > 5) {
    return {
      phase: 'PRE_NEWS_FREEZE',
      isWindowActive: true,
      newsSpikeNoSlTp: false,
      eventTitle: activeEvent.title,
      country: activeEvent.country,
      minutesDelta: bestDelta,
      nextEventTimeLabel: activeEvent.pktTimeLabel ?? null,
      suggestedDirection: biasFromEvent,
      labelEn: `NEWS SETUP MODE (${bestDelta}m) · ${activeEvent.country} ${activeEvent.title.slice(0, 20)}${biasFromEvent !== 'WAIT' ? ` · Prep ${biasFromEvent}` : ''}`,
      labelUr: `نیوز سیٹ اپ آن (${bestDelta}m) · ${activeEvent.country} ${activeEvent.title.slice(0, 18)}${biasFromEvent !== 'WAIT' ? ` · تیاری ${biasFromEvent === 'UP' ? 'اوپر (UP)' : 'نیچے (DOWN)'}` : ''}`,
      psychologyNoteEn:
        biasFromEvent !== 'WAIT'
          ? `Normal trades paused (15m window). Reading news + Brain + psychology — preparing ${biasFromEvent} setup (no fixed tight SL/TP at release).`
          : 'Normal trades paused (15m window). Reading forecast, Brain & live psychology ahead of release.',
      psychologyNoteUr:
        biasFromEvent !== 'WAIT'
          ? `عام ٹریڈز روک کر صرف نیوز پر فوکس ہے — نیوز، برین اور سائیکالوجی ${biasFromEvent === 'UP' ? 'اوپر (UP)' : 'نیچے (DOWN)'} کی تیاری کر رہے ہیں (ریلیز پر سخت SL/TP نہیں لگے گا)۔`
          : 'عام ٹریڈز روک کر صرف نیوز پر فوکس ہے — ریلیز کے قریب سائیکالوجی اور برین دیکھ کر اپ یا ڈاؤن سمت دی جائے گی۔',
      pauseNormalTrades: true,
      allowNewsLogicTrade: false,
    };
  }

  // Phase 2: ACTIVE NEWS LOGIC TRADE WINDOW (5m BEFORE release through +5m AFTER release!)
  // Symmetrically fires UP or DOWN using news bias + Brain + live candle psychology — NO fixed tight SL/TP/Margin!
  const confirmedNewsDir: 'UP' | 'DOWN' | 'WAIT' =
    bestDelta > 0
      ? // Final 5m–1m before release: confirm UP or DOWN symmetrically when candle/psychology agrees OR inside final 2m
        biasFromEvent !== 'WAIT' && (barDir === biasFromEvent || bestDelta <= 2)
        ? biasFromEvent
        : barDir !== 'WAIT' && barDir === brainFallback
          ? barDir
          : 'WAIT'
      : // 0m to +5m post-release: Actual/forecast bias + reaction candle psychology (both UP & DOWN equal!)
        biasFromEvent !== 'WAIT' && (barDir === biasFromEvent || Math.abs(bestDelta) >= 2)
        ? biasFromEvent
        : barDir !== 'WAIT' &&
            prevBar &&
            Math.abs(lastBar.close - lastBar.open) > (technical.atr14 || 0) * 0.55
          ? barDir
          : brainFallback;

  const timeTag = bestDelta > 0 ? `-${bestDelta}m` : bestDelta === 0 ? 'NOW' : `+${Math.abs(bestDelta)}m`;
  return {
    phase: 'NEWS_TRADE_ACTIVE',
    isWindowActive: true,
    newsSpikeNoSlTp: true,
    eventTitle: activeEvent.title,
    country: activeEvent.country,
    minutesDelta: bestDelta,
    nextEventTimeLabel: activeEvent.pktTimeLabel ?? null,
    suggestedDirection: confirmedNewsDir,
    labelEn: `NEWS TRADE ACTIVE (${timeTag}) · ${confirmedNewsDir === 'WAIT' ? 'READING PSYCHOLOGY' : `NEWS ${confirmedNewsDir}`} · No Fixed SL/TP`,
    labelUr: `نیوز ٹریڈ آن (${timeTag}) · ${confirmedNewsDir === 'WAIT' ? 'سائیکالوجی چیک ہو رہی ہے' : confirmedNewsDir === 'UP' ? 'نیوز بائے (UP)' : 'نیوز سیل (DOWN)'} · فکسڈ SL/TP بند`,
    psychologyNoteEn:
      confirmedNewsDir === 'WAIT'
        ? 'Checking live candle psychology + Brain (no fixed tight SL/TP). Auto-resumes normal market 5m after.'
        : `News, Brain & psychology align ${confirmedNewsDir} (${timeTag}). Fixed Margin/SL/TP skipped for spike — normal market resumes 5m after.`,
    psychologyNoteUr:
      confirmedNewsDir === 'WAIT'
        ? 'نیوز کے وقت کینڈل سائیکالوجی اور برین چیک ہو رہا ہے — 5 منٹ بعد نارمل مارکیٹ واپس آن ہو جائے گی۔'
        : `نیوز، برین اور سائیکالوجی ${confirmedNewsDir === 'UP' ? 'اوپر (UP)' : 'نیچے (DOWN)'} کے حق میں ہیں (${timeTag}) — فکسڈ مارجن/SL/TP بند رکھا گیا ہے، 5 منٹ بعد نارمل روٹین خود آ جائے گی۔`,
    pauseNormalTrades: false,
    allowNewsLogicTrade: true,
  };
}
