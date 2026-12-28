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
  eventTitle: string | null;
  country: string | null;
  minutesDelta: number | null;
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

  // Boost score heavily in PRO_CORE when the 4 core pillars agree (no boost in LEGACY_BACKUP!)
  const scoreBoost =
    profile !== 'PRO_CORE' || direction === 'NEUTRAL'
      ? 0
      : alignedCount === 4
        ? 26
        : alignedCount === 3
          ? 18
          : 10;

  const relaxSecondaryFilters = profile === 'PRO_CORE' && alignedCount >= 3;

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
 * Smart 3-Phase News Window Controller:
 * 1) PRE_NEWS_FREEZE (15m before high-impact event until release): Pause normal background trades.
 * 2) NEWS_TRADE_ACTIVE (0m release to +20m post-release): Use news bias + market psychology + closed candle reaction.
 * 3) POST_NEWS_RESUME (> +20m or no high-impact event nearby): Resume full EMA+RSI+ICT+VWAP engine.
 */
export function evaluateSmartNewsPhase(
  intel: MarketIntelligenceReport | null | undefined,
  nowMs: number,
  technical: TechnicalSummary,
  candles: Candle[]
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

  for (const ev of candidates) {
    const evMs = getEventMs(ev);
    const deltaMins = (evMs - nowMs) / 60_000;
    // Track window from -20m (just released) to +15m (approaching release)
    if (deltaMins >= -20 && deltaMins <= 15) {
      if (Math.abs(deltaMins) < bestAbsMins) {
        bestAbsMins = Math.abs(deltaMins);
        bestDelta = Math.round(deltaMins);
        activeEvent = ev;
      }
    }
  }

  // Fallback to Forex Factory pre-release flag if event list didn't include it
  if (!activeEvent && intel?.newsFreezeActive && intel.nextHighImpactEvent) {
    const ev = intel.nextHighImpactEvent;
    const evMs = getEventMs(ev);
    const mins = Number.isFinite(evMs) ? Math.round((evMs - nowMs) / 60_000) : Math.max(0, ev.minutesUntil ?? 0);
    activeEvent = ev;
    bestDelta = Math.max(0, mins);
  }

  if (!activeEvent) {
    return {
      phase: 'POST_NEWS_RESUME',
      eventTitle: null,
      country: null,
      minutesDelta: null,
      suggestedDirection: 'WAIT',
      labelEn: 'FULL SYSTEM ACTIVE (No News Freeze)',
      labelUr: 'مکمل سسٹم فعال ہے (نیوز کلیئر)',
      psychologyNoteEn: 'Normal liquidity — EMA, RSI, ICT, VWAP & 41-Book Brain running at full speed.',
      psychologyNoteUr: 'مارکیٹ نارمل ہے — EMA، RSI، ICT، VWAP اور برین مکمل طور پر فعال ہیں۔',
      pauseNormalTrades: false,
      allowNewsLogicTrade: false,
    };
  }

  // Phase 1: PRE-NEWS FREEZE (1 to 15 min before release)
  if (bestDelta > 0) {
    return {
      phase: 'PRE_NEWS_FREEZE',
      eventTitle: activeEvent.title,
      country: activeEvent.country,
      minutesDelta: bestDelta,
      suggestedDirection: 'WAIT',
      labelEn: `PRE-NEWS PAUSE (${bestDelta}m) · ${activeEvent.country} ${activeEvent.title.slice(0, 22)}`,
      labelUr: `نیوز سے پہلے ٹریڈز بند (${bestDelta}m) · ${activeEvent.country} ${activeEvent.title.slice(0, 20)}`,
      psychologyNoteEn:
        'Spread & liquidity whipsaw risk ahead of release. Ordinary technical trades paused until news drops.',
      psychologyNoteUr:
        'نیوز سے پہلے اسپریڈ اور جھوٹے جھٹکوں کا خطرہ ہے — عام ٹریڈز روک دی گئی ہیں، ریلیز کے بعد نیوز ٹریڈ کھلے گی۔',
      pauseNormalTrades: true,
      allowNewsLogicTrade: false,
    };
  }

  // Phase 2: NEWS RELEASE / POST-RELEASE PSYCHOLOGY WINDOW (0 to -20 min)
  const lastBar = candles[candles.length - 1];
  const prevBar = candles.length >= 2 ? candles[candles.length - 2] : lastBar;
  const barDir: 'UP' | 'DOWN' | 'WAIT' = lastBar
    ? lastBar.close > lastBar.open
      ? 'UP'
      : lastBar.close < lastBar.open
        ? 'DOWN'
        : 'WAIT'
    : 'WAIT';

  const biasFromEvent: 'UP' | 'DOWN' | 'WAIT' =
    activeEvent.eventBias === 'UP' || activeEvent.eventBias === 'DOWN'
      ? activeEvent.eventBias
      : intel?.newsBias === 'UP' || intel?.newsBias === 'DOWN'
        ? intel.newsBias
        : intel?.newsTarget?.direction === 'UP' || intel?.newsTarget?.direction === 'DOWN'
          ? intel.newsTarget.direction
          : 'WAIT';

  // Psychology confirmation: align event bias with reaction candle (never chase an opposing spike!)
  const confirmedNewsDir: 'UP' | 'DOWN' | 'WAIT' =
    biasFromEvent !== 'WAIT' && (barDir === biasFromEvent || Math.abs(bestDelta) >= 3)
      ? biasFromEvent
      : barDir !== 'WAIT' && Math.abs(bestDelta) >= 4 && prevBar && Math.abs(lastBar.close - lastBar.open) > (technical.atr14 || 0) * 0.6
        ? barDir
        : 'WAIT';

  const minsPassed = Math.abs(bestDelta);
  return {
    phase: 'NEWS_TRADE_ACTIVE',
    eventTitle: activeEvent.title,
    country: activeEvent.country,
    minutesDelta: bestDelta,
    suggestedDirection: confirmedNewsDir,
    labelEn: `NEWS LOGIC ACTIVE (+${minsPassed}m) · ${confirmedNewsDir === 'WAIT' ? 'WATCH SPIKE' : `NEWS ${confirmedNewsDir}`}`,
    labelUr: `نیوز لاجک ٹریڈ آن (+${minsPassed}m) · ${confirmedNewsDir === 'WAIT' ? 'اسپائک دیکھیں' : confirmedNewsDir === 'UP' ? 'نیوز بائے (UP)' : 'نیوز سیل (DOWN)'}`,
    psychologyNoteEn:
      confirmedNewsDir === 'WAIT'
        ? 'First spike psychology: let initial whipsaw settle (2–3m), then trade confirmed direction with SL.'
        : `News reaction aligns ${confirmedNewsDir}. Trade with tight SL & protect profits as volatility cools.`,
    psychologyNoteUr:
      confirmedNewsDir === 'WAIT'
        ? 'نیوز کا پہلا جھٹکا دیکھ کر صبر کریں — واضح کینڈل بننے پر SL کے ساتھ انٹری لیں۔'
        : `نیوز اور مارکیٹ سائیکالوجی ${confirmedNewsDir === 'UP' ? 'بائے (UP)' : 'سیل (DOWN)'} کے حق میں ہے — SL کے ساتھ ٹریڈ لگائیں۔`,
    pauseNormalTrades: false,
    allowNewsLogicTrade: true,
  };
}
