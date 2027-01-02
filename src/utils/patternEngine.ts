import type {
  Candle,
  CooldownStatus,
  CurrencyStrengthSnapshot,
  MarketIntelligenceReport,
  OperatingMode,
  OtcCandleSyncInfo,
  PairSessionMemoryStat,
  SpreadGuardStatus,
  TechnicalSummary,
  Timeframe,
  TradeRecord,
  WeightedConsensusResult,
} from '../types/trading.ts';
import { computeSmartForexPipPlan } from './forexRiskEngine.ts';
import {
  evaluateForexHoldPlan,
  type ForexHoldPlan,
} from './forexHoldPlanner.ts';
import {
  evaluateSmartMoneyTraps,
  type SmartMoneyTrapReport,
} from './smartMoneyTrapEngine.ts';
import {
  evaluateIctSmcSuite,
  type IctSmcSuiteReport,
} from './ictSmcSuiteEngine.ts';
import {
  evaluateSamSeidenZones,
  type SamSeidenReport,
} from './samSeidenZoneEngine.ts';
import {
  evaluateTradingPsychology,
  type TradingPsychologyReport,
} from './tradingPsychologyEngine.ts';
import {
  evaluateCoreFourPillars,
  evaluateSmartNewsPhase,
  type CoreFourPillarsReport,
  type ForexEngineProfile,
  type SmartNewsPhaseReport,
} from './forexEngineProfile.ts';
import {
  evaluateTimeframePlaybook,
} from './timeframePlaybook.ts';
import { detectOtcLastSecondReversal } from './otcQualityGuard.ts';
import { formatPrice } from './indicators.ts';
import {
  computeDynamicBookConsensus,
  computeOtcCandleCloseSync,
  evaluateKillSwitchAndPairMemory,
} from './institutionalEngine.ts';
import { getGlobalMarketSession, type GlobalSessionContext } from './marketSessions.ts';
import {
  analyzeOrderflow,
  evaluateWorldStrategies,
  type OrderflowAnalysis,
  type WorldStrategyConsensus,
} from './orderflowEngine.ts';
import {
  evaluateTradingBookBrain,
  type BookBrainVerdict,
  type MultiTimeframeMatrix,
} from './tradingBrain.ts';
import {
  evaluateFortyBookKnowledge,
  type FortyBookAuditReport,
} from './fortyBookEngine.ts';
import {
  evaluateMicroImpulse,
  type MicroImpulseReport,
} from './microImpulseEngine.ts';

export interface PriceTick {
  timeMs: number;
  price: number;
}

export interface LivePatternReadout {
  direction: 'UP' | 'DOWN' | 'SKIP';
  confirmed: boolean;
  grade: 'A+ CONFIRMED' | 'STRONG' | 'WAIT';
  checksPassed: number;
  totalChecks: number;
  confidence: number;
  patternName: string;
  patternNameUr: string;
  expirySeconds: number;
  suggestedExpiry: string;
  expiryLabelUr: string;
  horizonType: 'scalp' | 'standard';
  headlineEn: string;
  headlineUr: string;
  reasonEn: string;
  reasonUr: string;
  experienceNoteEn: string;
  experienceNoteUr: string;
  factorsAligned: string[];
  consecutiveLosses: number;
  htfTrend?: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
  mtfMatrix?: MultiTimeframeMatrix;
  marketIntelligence?: MarketIntelligenceReport;
  bookBrain?: BookBrainVerdict;
  wrongTradeRiskPct?: number;
  tradeVerdictStatus?: 'TAKE_TRADE' | 'WRONG_TRADE' | 'WAIT_SETUP';
  nextCandleForecastEn?: string;
  nextCandleForecastUr?: string;
  bookAccuracyPct?: number;
  recommendedMinutes?: number;
  recommendedDurationEn?: string;
  recommendedDurationUr?: string;
  targetWindowEn?: string;
  targetWindowUr?: string;
  exitRuleEn?: string;
  exitRuleUr?: string;
  macroCycle1mEn?: string;
  macroCycle1mUr?: string;
  projectedMoveEn?: string;
  projectedMoveUr?: string;
  projectedPktWindow?: string;
  sessionContext?: GlobalSessionContext;
  operatingMode?: 'forex' | 'otc';
  otcIntelDisabled?: boolean;
  weightedConsensus?: WeightedConsensusResult;
  cooldownStatus?: CooldownStatus;
  pairMemory?: PairSessionMemoryStat | null;
  spreadGuard?: SpreadGuardStatus | null;
  csmSmt?: CurrencyStrengthSnapshot | null;
  otcCandleSync?: OtcCandleSyncInfo | null;
  orderflow?: OrderflowAnalysis;
  strategyConsensus?: WorldStrategyConsensus;
  preAlert?: {
    direction: 'UP' | 'DOWN';
    leadSeconds: number;
    confidence: number;
    headlineEn: string;
    headlineUr: string;
  };
  tradeSetup?: {
    entryPrice: number;
    stopLoss: number;
    takeProfit1: number;
    takeProfit2: number;
    riskRewardRatio: string;
  };
  newsDriven?: boolean;
  tradePlan?: {
    slPips: number;
    tp1Pips: number;
    tp2Pips: number;
    tp3Pips: number;
    tp3Price: number;
    recommendedLotSize: number;
    safeMarginPct: number;
    runnerTierLabelEn: string;
    runnerTierLabelUr: string;
    breakEvenRuleEn: string;
    breakEvenRuleUr: string;
    endTimePkt: string;
  };
  filterAudit?: FilterAuditItem[];
  fortyBookAudit?: FortyBookAuditReport;
  microImpulse?: MicroImpulseReport;
  forexHoldPlan?: ForexHoldPlan;
  smartMoneyTrap?: SmartMoneyTrapReport;
  ictSuite?: IctSmcSuiteReport;
  samSeiden?: SamSeidenReport;
  psychologyBrain?: TradingPsychologyReport;
  corePillars?: CoreFourPillarsReport;
  newsPhase?: SmartNewsPhaseReport;
  forexEngineProfile?: ForexEngineProfile;
}

export interface FilterAuditItem {
  id: string;
  labelEn: string;
  labelUr: string;
  status: 'PASS' | 'BLOCK' | 'WAIT' | 'OFF';
  detailEn: string;
  detailUr: string;
  sourceNote?: string;
}

export interface EvaluateLivePatternOptions {
  operatingMode?: OperatingMode;
  spreadGuard?: SpreadGuardStatus | null;
  csmSmt?: CurrencyStrengthSnapshot | null;
  dailyBaselineUsd?: number;
  cooldownUnlockedAt?: number;
  lowerTfCandles?: Candle[];
  forexEngineProfile?: ForexEngineProfile;
}

/**
 * Inspects real-time 1m trigger bars for an immediate liquidity-sweep rejection,
 * engulfing reversal, or 2-bar momentum bounce opposing a higher-TF signal.
 * Stops 5m/15m SELL entries right when 1m just swept lows & snapped UP (and vice versa).
 */
export function detectLowerTfReversalOpposition(
  lowerTfCandles: Candle[] | undefined,
  candidateIsUp: boolean
): { blocked: boolean; reasonEn: string; reasonUr: string } {
  if (!lowerTfCandles || lowerTfCandles.length < 3) {
    return { blocked: false, reasonEn: '', reasonUr: '' };
  }
  const bars = lowerTfCandles.slice(-3);
  const prev = bars[bars.length - 2];
  const last = bars[bars.length - 1];
  const prev2 = bars[0];
  const lastRange = Math.max(last.high - last.low, 1e-9);
  const prevRange = Math.max(prev.high - prev.low, 1e-9);
  const lastLowerWick = Math.min(last.open, last.close) - last.low;
  const lastUpperWick = last.high - Math.max(last.open, last.close);
  const prevLowerWick = Math.min(prev.open, prev.close) - prev.low;
  const prevUpperWick = prev.high - Math.max(prev.open, prev.close);

  if (!candidateIsUp) {
    // Opposing bullish reversal on 1m while considering SELL
    const bullishPinBar =
      (lastLowerWick / lastRange >= 0.5 && last.close >= last.open) ||
      (prevLowerWick / prevRange >= 0.52 && prev.close >= prev.open);
    const bullishEngulfing =
      prev.close < prev.open &&
      last.close > last.open &&
      last.close >= prev.open &&
      last.low <= prev.low;
    const twoGreenBounce =
      prev.close > prev.open &&
      last.close > last.open &&
      last.close > prev.close &&
      prev.low <= prev2.low;
    if (bullishEngulfing || bullishPinBar || twoGreenBounce) {
      const label = bullishEngulfing
        ? '1m bullish engulfing'
        : bullishPinBar
          ? '1m lower-wick liquidity sweep'
          : '1m 2-bar green bounce';
      return {
        blocked: true,
        reasonEn: `Live 1m Reversal Guard: ${label} just snapped UP against SELL — skipping exhaustion short.`,
        reasonUr: `لائیو 1 منٹ ریورسل گارڈ: 1 منٹ گراف پر اپ کی طرف مضبوط ریجیکشن/باؤنس آ گیا ہے — غلط سیل ٹریڈ روک دی گئی۔`,
      };
    }
  } else {
    // Opposing bearish reversal on 1m while considering BUY
    const bearishPinBar =
      (lastUpperWick / lastRange >= 0.5 && last.close <= last.open) ||
      (prevUpperWick / prevRange >= 0.52 && prev.close <= prev.open);
    const bearishEngulfing =
      prev.close > prev.open &&
      last.close < last.open &&
      last.close <= prev.open &&
      last.high >= prev.high;
    const twoRedDrop =
      prev.close < prev.open &&
      last.close < last.open &&
      last.close < prev.close &&
      prev.high >= prev2.high;
    if (bearishEngulfing || bearishPinBar || twoRedDrop) {
      const label = bearishEngulfing
        ? '1m bearish engulfing'
        : bearishPinBar
          ? '1m upper-wick liquidity sweep'
          : '1m 2-bar red drop';
      return {
        blocked: true,
        reasonEn: `Live 1m Reversal Guard: ${label} just snapped DOWN against BUY — skipping exhaustion long.`,
        reasonUr: `لائیو 1 منٹ ریورسل گارڈ: 1 منٹ گراف پر ڈاؤن کی طرف مضبوط ریجیکشن آ گیا ہے — غلط بائے ٹریڈ روک دی گئی۔`,
      };
    }
  }
  return { blocked: false, reasonEn: '', reasonUr: '' };
}

export function timeframeToSeconds(tf: Timeframe): number {
  switch (tf) {
    case '1m':
      return 60;
    case '2m':
      return 120;
    case '5m':
      return 300;
    case '10m':
      return 600;
    case '15m':
      return 900;
    case '30m':
      return 1800;
    case '1h':
      return 3600;
    case '2h':
      return 7200;
    case '4h':
      return 14400;
    case '1d':
      return 86400;
    default:
      return 60;
  }
}

export function formatExpiryLabel(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds >= 86400) return `${Math.round(seconds / 86400)}d`;
  if (seconds >= 3600) return `${Math.round(seconds / 3600)}h`;
  const mins = Math.round(seconds / 60);
  return `${mins}m`;
}

export function formatExpiryLabelUr(seconds: number): string {
  if (seconds < 60) return `${seconds} سیکنڈ`;
  if (seconds >= 86400) return `${Math.round(seconds / 86400)} دن`;
  if (seconds >= 3600) return `${Math.round(seconds / 3600)} گھنٹہ`;
  const mins = Math.round(seconds / 60);
  return `${mins} منٹ`;
}

/**
 * Drops the top 20% freak-wick / flash-crash outlier true ranges from recent bars
 * so a single abnormal spike candle (like a -$68 ETH crash wick) never inflates ATR
 * or produces unreachable short-horizon targets.
 */
export function computeRobustTrimmedAtr(
  candles: Candle[],
  fallbackAtr?: number
): number {
  const window = candles.slice(-30);
  const ranges: number[] = [];
  for (let i = 0; i < window.length; i++) {
    const c = window[i];
    if (!Number.isFinite(c.high) || !Number.isFinite(c.low) || c.high < c.low) continue;
    const prevClose = i > 0 && Number.isFinite(window[i - 1].close) ? window[i - 1].close : c.open;
    const tr = Math.max(
      c.high - c.low,
      Math.abs(c.high - prevClose),
      Math.abs(c.low - prevClose)
    );
    if (Number.isFinite(tr) && tr > 0) ranges.push(tr);
  }
  const hasFallback = typeof fallbackAtr === 'number' && Number.isFinite(fallbackAtr) && fallbackAtr > 0;
  if (ranges.length === 0) return hasFallback ? fallbackAtr! : 0;

  ranges.sort((a, b) => a - b);
  const trimCount = ranges.length >= 5 ? Math.max(1, Math.floor(ranges.length * 0.2)) : 0;
  const kept = trimCount > 0 ? ranges.slice(0, ranges.length - trimCount) : ranges;
  const trimmedMean = kept.reduce((acc, v) => acc + v, 0) / Math.max(1, kept.length);

  if (hasFallback) {
    return Math.min(fallbackAtr!, trimmedMean);
  }
  return trimmedMean;
}

/**
 * Realistic maximum percentage move for TP1 within the selected trade expiry.
 * Prevents fantasy targets like -1.26% in 15 minutes on ETH or -0.50% in 5 minutes on FX.
 */
export function getRealisticMaxTp1Pct(assetName: string, expirySeconds: number): number {
  const isCrypto = /\b(BTC|ETH|SOL|BNB|XRP|DOGE|LTC|ADA|TRX|TON|AVAX|LINK|MATIC|DOT|SHIB|PEPE|UNI|ATOM|SUI)\b/i.test(
    assetName
  );
  if (expirySeconds <= 60) return isCrypto ? 0.25 : 0.14;
  if (expirySeconds <= 120) return isCrypto ? 0.34 : 0.20;
  if (expirySeconds <= 300) return isCrypto ? 0.48 : 0.30;
  if (expirySeconds <= 600) return isCrypto ? 0.65 : 0.42;
  if (expirySeconds <= 900) return isCrypto ? 0.85 : 0.55;
  if (expirySeconds <= 1800) return isCrypto ? 1.35 : 0.90;
  if (expirySeconds <= 3600) return isCrypto ? 1.85 : 1.25;
  if (expirySeconds <= 7200) return isCrypto ? 2.65 : 1.75;
  if (expirySeconds <= 14400) return isCrypto ? 3.2 : 2.15;
  return isCrypto ? 5.0 : 3.4;
}

export function formatDurationWordsEn(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`;
  if (seconds >= 86400) {
    const d = Math.round(seconds / 86400);
    return `${d} ${d === 1 ? 'day' : 'days'}`;
  }
  if (seconds >= 3600) {
    const h = Math.round(seconds / 3600);
    return `${h} ${h === 1 ? 'hour' : 'hours'}`;
  }
  const m = Math.round(seconds / 60);
  return `${m} ${m === 1 ? 'minute' : 'minutes'}`;
}

function inferPriceDecimals(price: number): number {
  if (price >= 1000) return 2;
  if (price >= 50) return 3;
  if (price >= 5) return 4;
  return 5;
}

export function formatPktClockTime(epochMs: number): string {
  const shifted = new Date(epochMs + 5 * 3600 * 1000);
  const h24 = shifted.getUTCHours();
  const mins = String(shifted.getUTCMinutes()).padStart(2, '0');
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${mins} ${ampm} PKT`;
}

export function evaluateLivePattern(
  technical: TechnicalSummary,
  assetName: string,
  timeframe: Timeframe,
  recentTrades: TradeRecord[],
  expirySeconds = 60,
  recentTicks: PriceTick[] = [],
  recentCandles: Candle[] = [],
  htfTrend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS' = 'SIDEWAYS',
  mtfMatrix: MultiTimeframeMatrix | null = null,
  marketIntelligence: MarketIntelligenceReport | null = null,
  nowMs = Date.now(),
  sessionOverride?: GlobalSessionContext,
  options?: EvaluateLivePatternOptions
): LivePatternReadout | null {
  if (technical.currentPrice <= 0) return null;

  const isOtcPair = /\(OTC\)|_OTC/i.test(assetName);
  const operatingMode: 'forex' | 'otc' =
    options?.operatingMode === 'otc' || (options?.operatingMode !== 'forex' && isOtcPair)
      ? 'otc'
      : 'forex';
  const isOtcMode = operatingMode === 'otc';
  const forexEngineProfile: ForexEngineProfile = options?.forexEngineProfile ?? 'LEGACY_BACKUP';
  const isProCoreForex = !isOtcMode && forexEngineProfile === 'PRO_CORE';
  // STRICT MODE 2 ISOLATION: Quotex OTC MUST ignore real-world News Brain & external exchange orderbooks!
  const effectiveIntel: MarketIntelligenceReport | null = isOtcMode ? null : marketIntelligence;
  const spreadGuard: SpreadGuardStatus | null = isOtcMode ? null : options?.spreadGuard ?? null;
  const csmSmt: CurrencyStrengthSnapshot | null = isOtcMode ? null : options?.csmSmt ?? null;
  const otcCandleSync: OtcCandleSyncInfo | null = isOtcMode
    ? computeOtcCandleCloseSync(nowMs, expirySeconds)
    : null;

  const isScalpHorizon = expirySeconds <= 30;
  const expiryLabel = formatExpiryLabel(expirySeconds);
  const expiryLabelUr = formatExpiryLabelUr(expirySeconds);
  const durationWordsEn = formatDurationWordsEn(expirySeconds);
  const recommendedMinutes = Number((expirySeconds / 60).toFixed(expirySeconds < 60 ? 2 : 0));
  const sessionContext = sessionOverride ?? getGlobalMarketSession(nowMs, assetName);

  const primary = technical.patterns[0] ?? {
    name: 'Price Action Structure',
    nameUr: 'پرائس ایکشن پیٹرن',
    bias: 'NEUTRAL' as const,
    bookReference: 'Technical Analysis',
    strength: 55,
  };

  let bullScore = 0;
  let bearScore = 0;
  let bullChecks = 0;
  let bearChecks = 0;
  const bookBrain =
    recentCandles.length >= 16
      ? evaluateTradingBookBrain(recentCandles, technical, htfTrend, sessionContext, isOtcMode)
      : undefined;
  const orderflow: OrderflowAnalysis | undefined =
    recentCandles.length >= 8
      ? analyzeOrderflow(recentCandles, effectiveIntel?.orderbookBuyPct ?? null, operatingMode)
      : undefined;
  const strategyConsensus: WorldStrategyConsensus | undefined =
    recentCandles.length >= 12
      ? evaluateWorldStrategies({
          candles: recentCandles,
          technical,
          bookBrain,
          orderflow,
          sessionContext,
          timeframe,
          expirySeconds,
          nowMs,
          operatingMode,
        })
      : undefined;
  const hasMtf = Boolean(mtfMatrix && mtfMatrix.snapshots.length >= 3);
  const hasIntel = Boolean(effectiveIntel && effectiveIntel.sourcesVisitedCount >= 2);
  const hasNewsBias = Boolean(
    effectiveIntel && (effectiveIntel.newsBias === 'UP' || effectiveIntel.newsBias === 'DOWN')
  );
  const hasSmtCheck = Boolean(!isOtcMode && csmSmt && csmSmt.smtDivergence !== 'NONE');
  const totalChecks =
    (bookBrain ? 7 : 6) +
    (orderflow ? 1 : 0) +
    (strategyConsensus ? 1 : 0) +
    (hasMtf ? 1 : 0) +
    (hasIntel || hasNewsBias ? 1 : 0) +
    (hasSmtCheck ? 1 : 0);
  const bullReasons: string[] = [];
  const bearReasons: string[] = [];

  // Check 1: Closed-Candle Confirmation & Order-Flow Close Location Value (Steve Nison / Al Brooks / ICT)
  // For 1m+ expiries, anchor on the LAST CLOSED candle so intra-candle green/red flicker never triggers false flips.
  const closedCandle =
    !isScalpHorizon && recentCandles.length >= 2
      ? recentCandles[recentCandles.length - 2]
      : recentCandles[recentCandles.length - 1];
  const priorClosedCandle =
    !isScalpHorizon && recentCandles.length >= 3
      ? recentCandles[recentCandles.length - 3]
      : recentCandles[recentCandles.length - 2];

  let clvBias: 'BULL' | 'BEAR' | 'NEUTRAL' = 'NEUTRAL';
  if (closedCandle) {
    const cRange = Math.max(closedCandle.high - closedCandle.low, 1e-9);
    const clv = (closedCandle.close - closedCandle.low) / cRange; // 0 = closed at low, 1 = closed at high
    if (clv >= 0.7) clvBias = 'BULL';
    else if (clv <= 0.3) clvBias = 'BEAR';
  }

  if (primary.bias === 'BULLISH') {
    bullScore += Math.round((primary.strength - 38) * (isScalpHorizon ? 0.72 : 0.88));
    bullChecks++;
    bullReasons.push(
      primary.bookAccuracyPct
        ? `${primary.name} (${primary.bookAccuracyPct}% book edge)`
        : primary.name
    );
  } else if (primary.bias === 'BEARISH') {
    bearScore += Math.round((primary.strength - 38) * (isScalpHorizon ? 0.72 : 0.88));
    bearChecks++;
    bearReasons.push(
      primary.bookAccuracyPct
        ? `${primary.name} (${primary.bookAccuracyPct}% book edge)`
        : primary.name
    );
  } else if (clvBias === 'BULL') {
    bullScore += isScalpHorizon ? 18 : 10;
    bullChecks++;
    bullReasons.push('Strong Closed-Bar Bull Orderflow');
  } else if (clvBias === 'BEAR') {
    bearScore += isScalpHorizon ? 18 : 10;
    bearChecks++;
    bearReasons.push('Strong Closed-Bar Bear Orderflow');
  }

  // Check 2: Real 1-Second Tick Micro-Impulse, Spike Exhaustion & Snapback Engine (5s/15s/30s) OR Dow Structure
  const microImpulse = evaluateMicroImpulse(recentTicks, recentCandles, nowMs, {
    isOtc: isOtcMode,
    expirySeconds,
    fallbackAtr: technical.atr14,
  });
  const microRange = Math.max(technical.resistanceLevel - technical.supportLevel, 1e-9);
  const microPosInRange = (technical.currentPrice - technical.supportLevel) / microRange;
  if (isScalpHorizon) {
    if (microImpulse.state === 'CLEAN_BREAKOUT_UP') {
      bullScore += microImpulse.scoreBoost;
      bullChecks++;
      bullReasons.push('1s Clean Breakout UP');
    } else if (microImpulse.state === 'CLEAN_BREAKOUT_DOWN') {
      bearScore += microImpulse.scoreBoost;
      bearChecks++;
      bearReasons.push('1s Clean Breakout DOWN');
    } else if (microImpulse.state === 'SNAPBACK_REVERSAL_UP' && (microPosInRange <= 0.45 || technical.rsi14 <= 46)) {
      bullScore += microImpulse.scoreBoost;
      bullChecks++;
      bullReasons.push('1s Spike Snapback UP');
    } else if (microImpulse.state === 'SNAPBACK_REVERSAL_DOWN' && (microPosInRange >= 0.55 || technical.rsi14 >= 54)) {
      bearScore += microImpulse.scoreBoost;
      bearChecks++;
      bearReasons.push('1s Spike Snapback DOWN');
    } else if (
      microImpulse.state === 'WAIT_NEUTRAL' &&
      closedCandle &&
      priorClosedCandle &&
      !microImpulse.blockBuy &&
      !microImpulse.blockSell
    ) {
      if (closedCandle.close > priorClosedCandle.close) {
        bullScore += 10;
        bullChecks++;
        bullReasons.push(`${expiryLabel} Closed-Bar Momentum UP`);
      } else if (closedCandle.close < priorClosedCandle.close) {
        bearScore += 10;
        bearChecks++;
        bearReasons.push(`${expiryLabel} Closed-Bar Momentum DOWN`);
      }
    }
  } else {
    if (microImpulse.state === 'CLEAN_BREAKOUT_UP') {
      bullScore += microImpulse.scoreBoost;
      bullReasons.push('1s Breakout Flow UP');
    } else if (microImpulse.state === 'CLEAN_BREAKOUT_DOWN') {
      bearScore += microImpulse.scoreBoost;
      bearReasons.push('1s Breakout Flow DOWN');
    }
    if (technical.structureBias === 'BULLISH') {
      bullScore += 16;
      bullChecks++;
      bullReasons.push('Higher-High Structure');
    } else if (technical.structureBias === 'BEARISH') {
      bearScore += 16;
      bearChecks++;
      bearReasons.push('Lower-Low Structure');
    }
  }

  // Check 3: Elder Triple Screen EMA 9 / 21 / 50 Trend + 1H Higher-Timeframe Confluence
  if (technical.trend === 'UPTREND') {
    bullScore += isScalpHorizon ? 16 : 22;
    bullChecks++;
    bullReasons.push('EMA 9/21 Uptrend');
    if (technical.ema21 > technical.ema50 && technical.ema50 > 0) {
      bullScore += 6;
    }
  } else if (technical.trend === 'DOWNTREND') {
    bearScore += isScalpHorizon ? 16 : 22;
    bearChecks++;
    bearReasons.push('EMA 9/21 Downtrend');
    if (technical.ema21 < technical.ema50 && technical.ema50 > 0) {
      bearScore += 6;
    }
  }

  if (htfTrend === 'UPTREND') {
    bullScore += 14;
    bullChecks++;
    bullReasons.push('1H HTF Uptrend Aligned');
  } else if (htfTrend === 'DOWNTREND') {
    bearScore += 14;
    bearChecks++;
    bearReasons.push('1H HTF Downtrend Aligned');
  }

  // Check 4: Momentum Confluence (RSI 14 + MACD Histogram + Stochastic %K/%D)
  // Gate counter-trend oversold/overbought bounces behind actual closed-candle or Book Brain reversal proof
  // so falling knives never trigger fake UP signals (and surging uptrends never trigger fake DOWN signals).
  const hasReversalBullConfirm = Boolean(
    primary.bias === 'BULLISH' ||
      clvBias === 'BULL' ||
      bookBrain?.srFlip === 'BULLISH_FLIP' ||
      bookBrain?.turtleSoupBias === 'BULLISH' ||
      bookBrain?.divergence === 'BULLISH' ||
      bookBrain?.candleScan?.nextCandleBias === 'BULLISH'
  );
  const hasReversalBearConfirm = Boolean(
    primary.bias === 'BEARISH' ||
      clvBias === 'BEAR' ||
      bookBrain?.srFlip === 'BEARISH_FLIP' ||
      bookBrain?.turtleSoupBias === 'BEARISH' ||
      bookBrain?.divergence === 'BEARISH' ||
      bookBrain?.candleScan?.nextCandleBias === 'BEARISH'
  );
  const inStrongDowntrend = technical.trend === 'DOWNTREND' || htfTrend === 'DOWNTREND';
  const inStrongUptrend = technical.trend === 'UPTREND' || htfTrend === 'UPTREND';

  if (technical.rsi14 <= 34) {
    if (!inStrongDowntrend || hasReversalBullConfirm) {
      bullScore += hasReversalBullConfirm ? 18 : 8;
      bullChecks++;
      bullReasons.push(`RSI Oversold (${technical.rsi14.toFixed(0)})`);
    }
  } else if (technical.rsi14 >= 66) {
    if (!inStrongUptrend || hasReversalBearConfirm) {
      bearScore += hasReversalBearConfirm ? 18 : 8;
      bearChecks++;
      bearReasons.push(`RSI Overbought (${technical.rsi14.toFixed(0)})`);
    }
  } else if (technical.rsi14 > 52 && technical.macdHistogram > 0) {
    bullScore += 12;
    bullChecks++;
    bullReasons.push('Bullish MACD Momentum');
  } else if (technical.rsi14 < 48 && technical.macdHistogram < 0) {
    bearScore += 12;
    bearChecks++;
    bearReasons.push('Bearish MACD Momentum');
  }

  if (technical.stochasticK <= 28 && technical.stochasticK >= technical.stochasticD) {
    if (!inStrongDowntrend || hasReversalBullConfirm) {
      bullScore += 10;
      bullReasons.push('Stochastic Bull Snap');
    }
  } else if (technical.stochasticK >= 72 && technical.stochasticK <= technical.stochasticD) {
    if (!inStrongUptrend || hasReversalBearConfirm) {
      bearScore += 10;
      bearReasons.push('Stochastic Bear Snap');
    }
  }

  // Check 5: Bollinger Bands & Key Support / Resistance Value Zone (John Bollinger / Wyckoff)
  const range = Math.max(technical.resistanceLevel - technical.supportLevel, 1e-9);
  const posInRange = (technical.currentPrice - technical.supportLevel) / range;
  if (
    posInRange <= 0.25 ||
    (technical.bollingerLower > 0 && technical.currentPrice <= technical.bollingerLower * 1.0006)
  ) {
    if (!inStrongDowntrend || hasReversalBullConfirm) {
      bullScore += 16;
      bullChecks++;
      bullReasons.push('Support / Lower Band Bounce');
    }
  } else if (
    posInRange >= 0.75 ||
    (technical.bollingerUpper > 0 && technical.currentPrice >= technical.bollingerUpper * 0.9994)
  ) {
    if (!inStrongUptrend || hasReversalBearConfirm) {
      bearScore += 16;
      bearChecks++;
      bearReasons.push('Resistance / Upper Band Rejection');
    }
  }

  // Check 6: Volume Price Analysis Confirmation (Anna Coulling VPA)
  // Avoid rewarding climax volume spikes (>=1.85x) or exhausted RSI chase bars!
  const volRatio = technical.volumeRatio ?? 1;
  const volHealthy = volRatio >= 1.15 && volRatio < 1.85;
  if (volHealthy) {
    if (bullScore > bearScore && technical.rsi14 < 62) {
      bullScore += 9;
      bullChecks++;
      bullReasons.push(`Volume Surge (${volRatio.toFixed(1)}x)`);
    } else if (bearScore > bullScore && technical.rsi14 > 38) {
      bearScore += 9;
      bearChecks++;
      bearReasons.push(`Volume Surge (${volRatio.toFixed(1)}x)`);
    }
  } else if (clvBias === 'BULL' && bullScore > bearScore) {
    bullScore += 6;
    bullChecks++;
  } else if (clvBias === 'BEAR' && bearScore > bullScore) {
    bearScore += 6;
    bearChecks++;
  }

  // Check 7: Institutional Trading Book Mastery Brain (Futures/Spot VWAP, ADX, S/R Flip, RSI Divergence, FVG/Fib, Self-Backtest)
  if (bookBrain) {
    const isVwapChase =
      bookBrain.playbookId === 'VWAP_TREND_PULLBACK' &&
      ((bookBrain.bias === 'BULLISH' && technical.rsi14 >= 60) ||
        (bookBrain.bias === 'BEARISH' && technical.rsi14 <= 40));
    const cappedDelta = Math.min(28, isVwapChase ? Math.round(bookBrain.scoreDelta * 0.4) : bookBrain.scoreDelta);
    if (bookBrain.bias === 'BULLISH') {
      bullScore += cappedDelta;
      bullChecks++;
      bullReasons.push(bookBrain.playbookNameEn);
      for (const sig of bookBrain.signals.slice(0, 2)) {
        bullReasons.push(sig);
      }
    } else if (bookBrain.bias === 'BEARISH') {
      bearScore += cappedDelta;
      bearChecks++;
      bearReasons.push(bookBrain.playbookNameEn);
      for (const sig of bookBrain.signals.slice(0, 2)) {
        bearReasons.push(sig);
      }
    }
  }

  // Check 8: Top-Down 5-Timeframe Matrix (1D -> 1H -> 5m -> 2m -> 1m)
  if (hasMtf && mtfMatrix) {
    const mtfBonus = Math.min(16, Math.max(8, Math.round(10 + Math.max(0, mtfMatrix.alignmentScore - 50) * 0.16)));
    if (mtfMatrix.alignedDirection === 'UP') {
      bullScore += mtfBonus;
      bullChecks++;
      bullReasons.unshift(`5-TF Matrix UP (${mtfMatrix.bullishCount}/${mtfMatrix.snapshots.length})`);
    } else if (mtfMatrix.alignedDirection === 'DOWN') {
      bearScore += mtfBonus;
      bearChecks++;
      bearReasons.unshift(`5-TF Matrix DOWN (${mtfMatrix.bearishCount}/${mtfMatrix.snapshots.length})`);
    }
  }

  // Check 9: Live Multi-Exchange, Orderbook Depth & Top-Analyst Breaking News Brain (STRICTLY Forex Real Market Mode ONLY)
  if ((hasIntel || hasNewsBias) && effectiveIntel) {
    const highImpactCount = (effectiveIntel.newsEvents ?? []).filter(
      (e) => e.impact === 'HIGH'
    ).length;
    if (effectiveIntel.consensusDirection === 'UP') {
      bullScore += 12;
      bullChecks++;
      bullReasons.unshift(
        `${effectiveIntel.sourcesVisitedCount}-Source Consensus UP${
          effectiveIntel.orderbookBuyPct !== null
            ? ` (OB ${Math.round(effectiveIntel.orderbookBuyPct)}% Buy)`
            : ''
        }`
      );
    } else if (effectiveIntel.consensusDirection === 'DOWN') {
      bearScore += 12;
      bearChecks++;
      bearReasons.unshift(
        `${effectiveIntel.sourcesVisitedCount}-Source Consensus DOWN${
          effectiveIntel.orderbookBuyPct !== null
            ? ` (OB ${Math.round(100 - effectiveIntel.orderbookBuyPct)}% Sell)`
            : ''
        }`
      );
    }

    const nt = effectiveIntel.newsTarget;
    const ntInActiveWindow =
      Boolean(nt) &&
      nt?.mode === 'LIVE_TARGET' &&
      nt.direction !== 'NEUTRAL' &&
      typeof nt.minutesUntil === 'number' &&
      nt.minutesUntil >= -5 &&
      nt.minutesUntil <= 5;
    if (ntInActiveWindow && nt) {
      const boost = Math.max(14, nt.confidenceBoost || 18);
      if (nt.direction === 'UP') {
        bullScore += boost;
        if (effectiveIntel.consensusDirection !== 'UP') bullChecks++;
        bullReasons.unshift(`LIVE News Target UP${nt.eventTitle ? `: ${nt.eventTitle.slice(0, 32)}` : ''}`);
      } else {
        bearScore += boost;
        if (effectiveIntel.consensusDirection !== 'DOWN') bearChecks++;
        bearReasons.unshift(`LIVE News Target DOWN${nt.eventTitle ? `: ${nt.eventTitle.slice(0, 32)}` : ''}`);
      }
    }
  }

  // Check 10 (Forex Real Market): ICT SMT Divergence & Correlation Matrix
  if (!isOtcMode && csmSmt && csmSmt.smtDivergence !== 'NONE') {
    if (csmSmt.smtDivergence === 'BULLISH_SMT') {
      bullScore += 10;
      bullChecks++;
      bullReasons.unshift('ICT Bullish SMT Divergence');
    } else if (csmSmt.smtDivergence === 'BEARISH_SMT') {
      bearScore += 10;
      bearChecks++;
      bearReasons.unshift('ICT Bearish SMT Divergence');
    }
  }

  // Check 11: Institutional Orderflow Engine (Delta, CVD Divergence, Absorption, Liquidity Sweep, FVG)
  if (orderflow) {
    const ofBoost = Math.min(14, Math.max(7, Math.round((orderflow.orderflowScore - 50) * 0.35)));
    if (orderflow.orderflowBias === 'UP') {
      bullScore += ofBoost;
      bullChecks++;
      bullReasons.push(`Orderflow UP (${orderflow.buyPressurePct}% Buy)`);
    } else if (orderflow.orderflowBias === 'DOWN') {
      bearScore += ofBoost;
      bearChecks++;
      bearReasons.push(`Orderflow DOWN (${orderflow.sellPressurePct}% Sell)`);
    }
  }

  // Check 12: 16 World Strategies (incl. ICT Unicorn, 2022 Model, Silver Bullet, SMC) + Micro-Candle Edge
  if (strategyConsensus) {
    const stBoost = Math.min(14, Math.max(7, Math.round((strategyConsensus.consensusScore - 50) * 0.32)));
    const ict = strategyConsensus.ictSmc;
    const isLongMove = expirySeconds >= 300 || timeframe === '5m' || timeframe === '15m' || timeframe === '30m' || timeframe === '1h';
    if (strategyConsensus.consensusBias === 'UP') {
      bullScore += stBoost;
      bullChecks++;
      bullReasons.push(
        strategyConsensus.bestStrategy
          ? `${strategyConsensus.bestStrategy.name} (${strategyConsensus.bullVotes}/${strategyConsensus.strategies.length})`
          : `Strategies UP (${strategyConsensus.bullVotes})`
      );
      if (ict && ict.dominantBias === 'UP' && ict.bullCount >= 1) {
        bullScore += isLongMove && ict.longHorizonReady ? 8 : 4;
        const activeNames = ict.items
          .filter((x) => x.bias === 'UP')
          .map((x) => x.name.replace(/^ICT\s+/i, ''))
          .slice(0, 2)
          .join(' + ');
        if (activeNames) bullReasons.push(`ICT/SMC: ${activeNames}`);
      }
    } else if (strategyConsensus.consensusBias === 'DOWN') {
      bearScore += stBoost;
      bearChecks++;
      bearReasons.push(
        strategyConsensus.bestStrategy
          ? `${strategyConsensus.bestStrategy.name} (${strategyConsensus.bearVotes}/${strategyConsensus.strategies.length})`
          : `Strategies DOWN (${strategyConsensus.bearVotes})`
      );
      if (ict && ict.dominantBias === 'DOWN' && ict.bearCount >= 1) {
        bearScore += isLongMove && ict.longHorizonReady ? 8 : 4;
        const activeNames = ict.items
          .filter((x) => x.bias === 'DOWN')
          .map((x) => x.name.replace(/^ICT\s+/i, ''))
          .slice(0, 2)
          .join(' + ');
        if (activeNames) bearReasons.push(`ICT/SMC: ${activeNames}`);
      }
    }
  }

  // Check 13: 41-Book MBBS Live Execution Audit (Modern Master Book Quantitative Rules + Sam Seiden Book #41)
  const fortyBookAudit = evaluateFortyBookKnowledge({
    candles: recentCandles,
    technical,
    timeframe,
    expirySeconds,
    isCandidateUp: bullScore >= bearScore,
    hasHighImpactLiveNews: Boolean(!isOtcMode && effectiveIntel?.newsTarget?.mode === 'LIVE_TARGET'),
  });
  const samSeiden: SamSeidenReport | undefined =
    recentCandles.length >= 10
      ? evaluateSamSeidenZones({
          candles: recentCandles,
          timeframe,
          currentPrice: technical.currentPrice,
          atr14: technical.atr14 ?? 0,
        })
      : undefined;
  if (fortyBookAudit.bullBoost > 0) {
    bullScore += Math.min(10, fortyBookAudit.bullBoost);
    bullReasons.push(
      fortyBookAudit.activeSignalsEn[0] ?? `43-Book MBBS +${Math.min(10, fortyBookAudit.bullBoost)}`
    );
  }
  if (fortyBookAudit.bearBoost > 0) {
    bearScore += Math.min(10, fortyBookAudit.bearBoost);
    bearReasons.push(
      fortyBookAudit.activeSignalsEn[0] ?? `43-Book MBBS +${Math.min(10, fortyBookAudit.bearBoost)}`
    );
  }
  if (samSeiden && samSeiden.bullBoost !== 0) {
    bullScore = Math.max(0, bullScore + samSeiden.bullBoost);
    if (samSeiden.bestDemand?.priceAtZone) {
      bullReasons.push(samSeiden.bestDemand.shortTagEn);
    }
  }
  if (samSeiden && samSeiden.bearBoost !== 0) {
    bearScore = Math.max(0, bearScore + samSeiden.bearBoost);
    if (samSeiden.bestSupply?.priceAtZone) {
      bearReasons.push(samSeiden.bestSupply.shortTagEn);
    }
  }

  // Check 14: Empirically Calibrated 1m / 5m / 10m Timeframe Playbook
  // (1m: BB ±1.85σ snapback, climax/3-bar fade, anti-chase; 5m/10m: EMA21 trend pullback + exhaustion fade)
  const timeframePlaybook = evaluateTimeframePlaybook({
    candles: recentCandles,
    technical,
    timeframe,
    expirySeconds,
    isOtcMode,
  });
  if (timeframePlaybook.bias === 'UP' && timeframePlaybook.scoreBoost > 0) {
    bullScore += timeframePlaybook.scoreBoost;
    bullChecks++;
    bullReasons.unshift(timeframePlaybook.labelEn);
  } else if (timeframePlaybook.bias === 'DOWN' && timeframePlaybook.scoreBoost > 0) {
    bearScore += timeframePlaybook.scoreBoost;
    bearChecks++;
    bearReasons.unshift(timeframePlaybook.labelEn);
  }
  // Dampen raw trend-chase bias when price is already stretched into outer-band climax exhaustion
  if (timeframePlaybook.chaseBlockDirection === 'UP') {
    bullScore = Math.max(0, bullScore - 14);
  } else if (timeframePlaybook.chaseBlockDirection === 'DOWN') {
    bearScore = Math.max(0, bearScore - 14);
  }

  // Personal Profit/Loss Experience Memory (Mark Douglas & Live Journal Adaptation)
  const settled = recentTrades
    .filter((tr) => tr.outcome === 'PROFIT' || tr.outcome === 'LOSS')
    .sort((a, b) => b.entryTime - a.entryTime);

  let consecutiveLosses = 0;
  let consecutiveWins = 0;
  for (const tr of settled) {
    if (tr.outcome === 'LOSS' && consecutiveWins === 0) consecutiveLosses++;
    else if (tr.outcome === 'PROFIT' && consecutiveLosses === 0) consecutiveWins++;
    else break;
  }

  const normalizedPattern = primary.name.toLowerCase();
  const samePatternTrades = settled.filter(
    (tr) => tr.patternName && tr.patternName.toLowerCase().includes(normalizedPattern.split(' ')[0])
  );
  const patternWins = samePatternTrades.filter((tr) => tr.outcome === 'PROFIT').length;
  const patternTotal = samePatternTrades.length;
  const patternWinRate = patternTotal > 0 ? patternWins / patternTotal : null;

  const assetTrades = settled.filter((tr) => tr.asset === assetName).slice(0, 6);
  const assetWins = assetTrades.filter((tr) => tr.outcome === 'PROFIT').length;
  const assetLosses = assetTrades.filter((tr) => tr.outcome === 'LOSS').length;

  let experienceBoost = 0;
  let experienceNoteEn =
    settled.length === 0
      ? `Fresh session — 100-year ${expiryLabel} confirmation filters active.`
      : `Experience memory: ${settled.filter((t) => t.outcome === 'PROFIT').length}W / ${settled.filter((t) => t.outcome === 'LOSS').length}L calibrating ${expiryLabel} entries.`;
  let experienceNoteUr =
    settled.length === 0
      ? `نیا سیشن — ${expiryLabelUr} کے لیے 100 سالہ کنفرمیشن فلٹرز فعال ہیں۔`
      : `تجربہ میموری: ${settled.filter((t) => t.outcome === 'PROFIT').length} پرافٹ / ${settled.filter((t) => t.outcome === 'LOSS').length} لاس سے ${expiryLabelUr} سگنل فلٹر ہو رہا ہے۔`;

  if (patternTotal >= 2 && patternWinRate !== null) {
    if (patternWinRate >= 0.65) {
      experienceBoost += 6;
      experienceNoteEn = `Proven setup: ${primary.name} won ${patternWins}/${patternTotal} times in your journal (+${experienceBoost}% edge).`;
      experienceNoteUr = `آزمودہ پیٹرن: ${primary.nameUr} آپ کے ریکارڈ میں ${patternTotal} میں سے ${patternWins} بار پرافٹ دے چکا ہے۔`;
    } else if (patternWinRate <= 0.35) {
      experienceBoost -= 8;
      experienceNoteEn = `History caution: ${primary.name} lost ${patternTotal - patternWins}/${patternTotal} times — tighter filter applied.`;
      experienceNoteUr = `تجربے سے احتیاط: ${primary.nameUr} حالیہ ٹریڈز میں کمزور رہا، سخت کنفرمیشن لاگو ہے۔`;
    }
  } else if (consecutiveLosses >= 4) {
    experienceNoteEn = `Risk shield active after ${consecutiveLosses} losses — only confirming A+ ${expiryLabel} setups.`;
    experienceNoteUr = `مسلسل ${consecutiveLosses} لاس کے بعد حفاظتی فلٹر آن ہے — صرف A+ کنفرم ${expiryLabelUr} ٹریڈ۔`;
  } else if (consecutiveWins >= 2) {
    experienceNoteEn = `${consecutiveWins}-trade profit streak — maintaining disciplined ${expiryLabel} confirmation.`;
    experienceNoteUr = `مسلسل ${consecutiveWins} پرافٹ کا تسلسل — مضبوط ${expiryLabelUr} کنفرمیشن جاری ہے۔`;
  } else if (assetLosses >= 2 && assetWins === 0) {
    experienceBoost -= 5;
    experienceNoteEn = `${assetName} had ${assetLosses} recent losses — tightening ${expiryLabel} threshold.`;
    experienceNoteUr = `${assetName} پر حالیہ ${assetLosses} لاس کی وجہ سے ${expiryLabelUr} فلٹر سخت کر دیا گیا ہے۔`;
  }

  if (sessionContext.scoreModifier > 0) {
    if (bullScore > bearScore) {
      bullScore += sessionContext.scoreModifier;
      bullReasons.push(sessionContext.sessionNameEn);
    } else if (bearScore > bullScore) {
      bearScore += sessionContext.scoreModifier;
      bearReasons.push(sessionContext.sessionNameEn);
    }
  }

  // 6-Candle Multi-Timeframe Chain Confluence (1m -> 5m -> 15m -> 20m -> 30m -> 1H)
  const CHAIN_KEYS = ['1m', '5m', '15m', '20m', '30m', '1h'] as const;
  const chainSnaps = (mtfMatrix?.snapshots ?? []).filter((s) =>
    (CHAIN_KEYS as readonly string[]).includes(s.timeframe)
  );
  const chainUpCount = chainSnaps.filter((s) => s.bias === 'UP').length;
  const chainDnCount = chainSnaps.filter((s) => s.bias === 'DOWN').length;
  const chainMaxAligned = Math.max(chainUpCount, chainDnCount);
  const chainDir: 'UP' | 'DOWN' | 'CONFLICT' =
    chainUpCount >= 4 && chainUpCount > chainDnCount
      ? 'UP'
      : chainDnCount >= 4 && chainDnCount > chainUpCount
        ? 'DOWN'
        : chainUpCount >= 3 && chainDnCount === 0
          ? 'UP'
          : chainDnCount >= 3 && chainUpCount === 0
            ? 'DOWN'
            : 'CONFLICT';
  const chainBonus =
    chainDir === 'CONFLICT'
      ? 0
      : chainMaxAligned >= 5
        ? 7
        : chainMaxAligned >= 4
          ? 4
          : 0;
  if (chainBonus > 0 && chainDir === 'UP') {
    bullScore += chainBonus;
    bullReasons.push(`1m–1H Chain ${chainUpCount}/${chainSnaps.length || 6} UP`);
  } else if (chainBonus > 0 && chainDir === 'DOWN') {
    bearScore += chainBonus;
    bearReasons.push(`1m–1H Chain ${chainDnCount}/${chainSnaps.length || 6} DOWN`);
  }

  // Tighten 5s/15s/30s quality gates (both OTC & Forex) to eliminate noisy 1-win/2-loss coin-flips
  // while keeping fast early triggers on CLEAN_BREAKOUT micro-impulses.
  const isOtcFastScan = isOtcMode && expirySeconds <= 60;
  const isSwingHorizon = !isOtcMode && expirySeconds >= 3600;
  const strongChainAlign = chainDir !== 'CONFLICT' && chainMaxAligned >= 5;
  const chainEdgeRelief = strongChainAlign ? 3 : chainBonus >= 4 ? 2 : 0;
  const cleanBreakoutAligned =
    (bullScore > bearScore && microImpulse.state === 'CLEAN_BREAKOUT_UP') ||
    (bearScore > bullScore && microImpulse.state === 'CLEAN_BREAKOUT_DOWN');
  const isIntradayForexOrBtc = !isOtcMode && expirySeconds < 3600;
  const baseRequiredEdge = isOtcMode
    ? consecutiveLosses >= 3
      ? 19
      : expirySeconds <= 30
        ? cleanBreakoutAligned ? 12 : 13
        : expirySeconds <= 60
          ? cleanBreakoutAligned ? 13 : 14
          : 16
    : consecutiveLosses >= 4
      ? 22
      : experienceBoost < 0
        ? 17
        : isSwingHorizon
          ? 13
          : isIntradayForexOrBtc
            ? cleanBreakoutAligned ? 12 : 14
            : 16;
  const requiredEdge = isOtcMode
    ? Math.max(12, baseRequiredEdge - chainEdgeRelief)
    : Math.max(isSwingHorizon ? 11 : 12, baseRequiredEdge - chainEdgeRelief + sessionContext.minEdgeAdjust);
  const rawEdge = Math.abs(bullScore - bearScore);
  const isCandidateUp = bullScore > bearScore;

  // Forex-only Top-Down Long-Hold Duration Planner, Ending-Point Exhaustion Guard & 1m Sniper Entry
  const forexHoldPlan: ForexHoldPlan | undefined =
    !isOtcMode && recentCandles.length >= 12
      ? evaluateForexHoldPlan({
          candles: recentCandles,
          lowerTfCandles: options?.lowerTfCandles,
          currentPrice: technical.currentPrice,
          ema21: technical.ema21,
          rsi14: technical.rsi14,
          atr14: technical.atr14 ?? 0,
          adx: bookBrain?.adx ?? 20,
          nearestSupport: technical.supportLevel,
          nearestResistance: technical.resistanceLevel,
          isCandidateUp,
          expirySeconds,
          mtfMatrix,
          confidence: Math.min(89, Math.max(58, 56 + Math.round(rawEdge * 0.55))),
        })
      : undefined;
  // v0.4 Full 16-Concept ICT/SMC Suite + Per-TF Structure (HH/HL/LH/LL) + SLR + Strict Bias Lock
  const newsBrainDir: 'UP' | 'DOWN' | 'NEUTRAL' =
    technical.trend === 'UPTREND'
      ? 'UP'
      : technical.trend === 'DOWNTREND'
        ? 'DOWN'
        : bullScore > bearScore + 4
          ? 'UP'
          : bearScore > bullScore + 4
            ? 'DOWN'
            : 'NEUTRAL';
  const newsPhase: SmartNewsPhaseReport | undefined = !isOtcMode
    ? evaluateSmartNewsPhase(effectiveIntel, nowMs, technical, recentCandles, newsBrainDir)
    : undefined;
  const inActiveNewsWindow = Boolean(!isOtcMode && newsPhase?.isWindowActive);
  const newsTradeActiveDir =
    inActiveNewsWindow &&
    newsPhase?.phase === 'NEWS_TRADE_ACTIVE' &&
    (newsPhase.suggestedDirection === 'UP' || newsPhase.suggestedDirection === 'DOWN')
      ? newsPhase.suggestedDirection
      : null;

  const ictSuite: IctSmcSuiteReport | undefined =
    recentCandles.length >= 12
      ? evaluateIctSmcSuite({
          candles: recentCandles,
          timeframe,
          currentPrice: technical.currentPrice,
          ema21: technical.ema21,
          ema50: technical.ema50,
          atr14: technical.atr14 ?? 0,
          supportLevel: technical.supportLevel,
          resistanceLevel: technical.resistanceLevel,
          mtfMatrix,
          newsHeadline: inActiveNewsWindow ? (newsPhase?.eventTitle ?? null) : null,
          newsBias: newsTradeActiveDir,
        })
      : undefined;
  // Smart-Money Buyer/Seller Footprint & Liquidity Trap Detection (strictly guarded against HTF counter-trend flips!)
  const smartMoneyTrap: SmartMoneyTrapReport | undefined =
    recentCandles.length >= 12
      ? evaluateSmartMoneyTraps({
          candles: recentCandles,
          currentPrice: technical.currentPrice,
          ema21: technical.ema21,
          ema50: technical.ema50,
          structureTrend: ictSuite?.structureTrend,
          atr14: technical.atr14 ?? 0,
          adx: bookBrain?.adx ?? 20,
          expirySeconds,
          isCandidateUp,
          mtfMatrix,
          isOtcMode,
        })
      : undefined;
  // PRO_CORE 4-Pillar Boost (EMA + RSI + ICT + VWAP) & Smart 3-Phase News Window Controller (Forex/Gold/BTC only!)
  const corePillars: CoreFourPillarsReport | undefined = !isOtcMode
    ? evaluateCoreFourPillars({
        profile: forexEngineProfile,
        technical,
        candles: recentCandles,
        htfTrend,
        bookBrain,
        ictSuite,
      })
    : undefined;
  const newsTradeBoost = newsTradeActiveDir ? 28 : 0;
  const coreBoostApplied = isProCoreForex && corePillars ? corePillars.scoreBoost : 0;
  const effectiveBullScore =
    bullScore +
    (coreBoostApplied > 0 && corePillars?.direction === 'UP' ? coreBoostApplied : 0) +
    (newsTradeActiveDir === 'UP' ? newsTradeBoost : 0);
  const effectiveBearScore =
    bearScore +
    (coreBoostApplied > 0 && corePillars?.direction === 'DOWN' ? coreBoostApplied : 0) +
    (newsTradeActiveDir === 'DOWN' ? newsTradeBoost : 0);
  const effectiveRawEdge =
    isProCoreForex || newsTradeBoost > 0
      ? Math.abs(effectiveBullScore - effectiveBearScore)
      : rawEdge;
  const coreRelax = Boolean(
    (isProCoreForex && corePillars?.relaxSecondaryFilters) || newsTradeActiveDir
  );
  if (newsTradeActiveDir === 'UP') {
    bullReasons.unshift(`News Psychology UP (${newsPhase?.country ?? 'MACRO'} ${newsPhase?.eventTitle?.slice(0, 22) ?? 'Release'})`);
  } else if (newsTradeActiveDir === 'DOWN') {
    bearReasons.unshift(`News Psychology DOWN (${newsPhase?.country ?? 'MACRO'} ${newsPhase?.eventTitle?.slice(0, 22) ?? 'Release'})`);
  }
  if (isProCoreForex && corePillars && corePillars.direction === 'UP' && corePillars.alignedCount >= 3) {
    bullReasons.unshift(corePillars.summaryEn);
  } else if (isProCoreForex && corePillars && corePillars.direction === 'DOWN' && corePillars.alignedCount >= 3) {
    bearReasons.unshift(corePillars.summaryEn);
  }

  const sniperBoost = forexHoldPlan ? forexHoldPlan.oneMinuteConfirm.scoreBoost : 0;
  const trapBoost = !isOtcMode && smartMoneyTrap ? smartMoneyTrap.scoreBoost : 0;
  const autoPlaybookBoost = !isOtcMode && ictSuite ? ictSuite.autoPlaybook.edgeAdjustment : 0;
  const adjustedEdge = Math.max(0, effectiveRawEdge + experienceBoost + sniperBoost + trapBoost + autoPlaybookBoost);
  const candidateChecks = Math.min(totalChecks, isCandidateUp ? bullChecks : bearChecks);
  const blockedByIndecision = primary.name === 'Doji Indecision' && rawEdge < (isOtcMode ? 26 : 26);
  const blockedByLossShield = consecutiveLosses >= 4 && candidateChecks < 3;

  // 1-Second Spike Exhaustion & Chop Guard (active on ALL 5s/15s/30s/60s trades — OTC AND Forex!)
  const microTrapBlocked = Boolean(
    (isScalpHorizon && microImpulse.blockScalpChop) ||
      ((isScalpHorizon || expirySeconds <= 60) &&
        ((isCandidateUp && microImpulse.blockBuy) ||
          (!isCandidateUp && microImpulse.blockSell)))
  );

  // 100-Year Anti-Trap Exhaustion Guards (Al Brooks / Wyckoff / RSI Mean-Reversion / 30d Range Floor-Ceiling)
  // Never sell into extreme oversold exhaustion or bottom 15% of 30d range; never buy into extreme ceiling >= 85%.
  const macroRangePct =
    typeof mtfMatrix?.macro1mRangePct === 'number' ? mtfMatrix.macro1mRangePct : null;
  const sellingIntoMacroFloor =
    !isCandidateUp &&
    macroRangePct !== null &&
    macroRangePct <= 15 &&
    !(technical.rsi14 >= 60 && posInRange >= 0.65);
  const buyingIntoMacroCeiling =
    isCandidateUp &&
    macroRangePct !== null &&
    macroRangePct >= 85 &&
    !(technical.rsi14 <= 40 && posInRange <= 0.35);

  const sellingIntoOversoldTrap =
    !isCandidateUp &&
    (isOtcMode
      ? technical.rsi14 <= 27 ||
        (posInRange <= 0.14 && technical.rsi14 <= 34) ||
        (technical.bollingerLower > 0 &&
          technical.currentPrice <= technical.bollingerLower * 1.0002 &&
          technical.rsi14 <= 34)
      : technical.rsi14 <= 26 ||
        (posInRange <= 0.12 && technical.rsi14 <= 34) ||
        (technical.bollingerLower > 0 &&
          technical.currentPrice <= technical.bollingerLower * 1.0001 &&
          technical.rsi14 <= 34) ||
        sellingIntoMacroFloor);

  const buyingIntoOverboughtTrap =
    isCandidateUp &&
    (isOtcMode
      ? technical.rsi14 >= 73 ||
        (posInRange >= 0.86 && technical.rsi14 >= 66) ||
        (technical.bollingerUpper > 0 &&
          technical.currentPrice >= technical.bollingerUpper * 0.9998 &&
          technical.rsi14 >= 66)
      : technical.rsi14 >= 74 ||
        (posInRange >= 0.88 && technical.rsi14 >= 66) ||
        (technical.bollingerUpper > 0 &&
          technical.currentPrice >= technical.bollingerUpper * 0.9999 &&
          technical.rsi14 >= 66) ||
        buyingIntoMacroCeiling);

  const lowerTfReversal =
    !isOtcMode && !isOtcFastScan && timeframe !== '1m' && options?.lowerTfCandles?.length
      ? detectLowerTfReversalOpposition(options.lowerTfCandles, isCandidateUp)
      : { blocked: false, reasonEn: '', reasonUr: '' };

  // Elder Triple Screen HTF Conflict Guard: avoid counter-1H-trend entries on Forex 1m+ (disabled in streamlined OTC)
  const atKeyReversalZone =
    posInRange <= 0.22 ||
    posInRange >= 0.78 ||
    technical.rsi14 <= 35 ||
    technical.rsi14 >= 65 ||
    bookBrain?.srFlip !== 'NONE' ||
    bookBrain?.divergence !== 'NONE';
  const edgeForGuards = isProCoreForex ? effectiveRawEdge : rawEdge;
  const counterHtfConflict =
    !isOtcMode &&
    !isOtcFastScan &&
    !(coreRelax && isIntradayForexOrBtc) &&
    ((isCandidateUp && htfTrend === 'DOWNTREND' && edgeForGuards < (atKeyReversalZone ? 20 : 25)) ||
      (!isCandidateUp && htfTrend === 'UPTREND' && edgeForGuards < (atKeyReversalZone ? 20 : 25)));

  // Candle-by-Candle Confirmation Guard (prevents entering when candle explicitly opposes unless a verified breakout/snapback OR playbook reversal confirms!)
  const candleScan = bookBrain?.candleScan;
  const microBreakoutOverride =
    (isCandidateUp && (microImpulse.state === 'CLEAN_BREAKOUT_UP' || microImpulse.state === 'SNAPBACK_REVERSAL_UP')) ||
    (!isCandidateUp && (microImpulse.state === 'CLEAN_BREAKOUT_DOWN' || microImpulse.state === 'SNAPBACK_REVERSAL_DOWN'));
  const playbookReversalOverride =
    timeframePlaybook.setupId !== 'NONE' &&
    timeframePlaybook.setupId !== 'CONTINUATION_PULLBACK' &&
    !(isOtcMode && timeframePlaybook.setupId === 'STREAK_EXHAUSTION_FADE') &&
    ((isCandidateUp && timeframePlaybook.bias === 'UP') ||
      (!isCandidateUp && timeframePlaybook.bias === 'DOWN'));
  const candleOpposes = Boolean(
    !microBreakoutOverride &&
      !playbookReversalOverride &&
      candleScan &&
      ((isCandidateUp && candleScan.nextCandleBias === 'BEARISH') ||
        (!isCandidateUp && candleScan.nextCandleBias === 'BULLISH'))
  );
  const candleNeutralUnconfirmed = Boolean(
    !playbookReversalOverride &&
      candleScan &&
      candleScan.nextCandleBias === 'NEUTRAL' &&
      primary.bias === 'NEUTRAL' &&
      rawEdge < (isOtcMode ? 18 : 14)
  );

  // Outer-band anti-chase guard (blocks chasing giant climax spikes or extended outer-band candles in BOTH modes!)
  const blockedByPlaybookChase = Boolean(
    timeframePlaybook.chaseBlockDirection &&
      ((isCandidateUp && timeframePlaybook.chaseBlockDirection === 'UP') ||
        (!isCandidateUp && timeframePlaybook.chaseBlockDirection === 'DOWN'))
  );

  // EMA21 Stretch Guard (only exempt news spike inside active -5m..+5m news trade window!)
  const hasAlignedHighImpactNews = Boolean(
    !isOtcMode &&
      newsTradeActiveDir &&
      ((isCandidateUp && newsTradeActiveDir === 'UP') ||
        (!isCandidateUp && newsTradeActiveDir === 'DOWN'))
  );
  const atrVal = technical.atr14 ?? 0;
  const distFromEma21 = atrVal > 0 ? (technical.currentPrice - technical.ema21) / atrVal : 0;
  const emaStretchLimit = isOtcMode ? (coreRelax ? 1.95 : 1.65) : coreRelax ? 3.15 : 2.45;
  const rsiSupportsStretchBlock = isCandidateUp ? technical.rsi14 >= 66 : technical.rsi14 <= 34;
  const extremeRunawayStretch = Math.abs(distFromEma21) >= 5.2;
  const blockedByEma21Stretch = Boolean(
    recentCandles.length >= 25 &&
      !playbookReversalOverride &&
      !hasAlignedHighImpactNews &&
      atrVal > 0 &&
      (rsiSupportsStretchBlock || extremeRunawayStretch) &&
      ((isCandidateUp && distFromEma21 >= emaStretchLimit) ||
        (!isCandidateUp && distFromEma21 <= -emaStretchLimit))
  );

  // Value-Zone Discipline for Forex/BTC intraday candles (cuts 35% WR random non-playbook entries)
  const hasRealReversalProof = Boolean(
    bookBrain &&
      (bookBrain.srFlip !== 'NONE' ||
        bookBrain.turtleSoupBias !== 'NONE' ||
        bookBrain.divergence !== 'NONE' ||
        bookBrain.fvgBias !== 'NONE')
  );
  const blockedByNoValueZoneEdge = Boolean(
    !isOtcMode &&
      !isSwingHorizon &&
      recentCandles.length >= 25 &&
      !playbookReversalOverride &&
      !hasAlignedHighImpactNews &&
      timeframePlaybook.setupId === 'NONE' &&
      !hasRealReversalProof &&
      bookBrain?.playbookId !== 'SR_FLIP_RETEST' &&
      bookBrain?.playbookId !== 'FVG_INSTITUTIONAL_FLOW' &&
      !(effectiveRawEdge >= 18 && candidateChecks >= 4)
  );

  // Institutional Book Brain Veto:
  // - Forex Real: hard veto on non-barbwire vetoes (allow intraday clean structure on minor barbwire).
  // - Quotex OTC: KEEP noisy macro ADX/headroom OFF so OTC isn't paralyzed,
  //   BUT ALWAYS enforce real candle-reading safety shields (Barbwire, Alternating Chop,
  //   Opposing Rejection Wick, Climax Spike, EMA Overextension, & OTC Backtest Shield)!
  const isMinorBarbwireVeto = Boolean(
    bookBrain && /barbwire/i.test(bookBrain.vetoReasonEn ?? '')
  );
  const isOtcCandleSafetyVeto = Boolean(
    isOtcMode &&
      !playbookReversalOverride &&
      bookBrain &&
      ((bookBrain.candleScan?.candleVetoDirection === 'BOTH') ||
        (bookBrain.candleScan?.candleVetoDirection === 'UP' && isCandidateUp) ||
        (bookBrain.candleScan?.candleVetoDirection === 'DOWN' && !isCandidateUp) ||
        (bookBrain.climaxExhaustion === 'BULL_CLIMAX' && isCandidateUp) ||
        (bookBrain.climaxExhaustion === 'BEAR_CLIMAX' && !isCandidateUp) ||
        (bookBrain.emaOverextended === 'BULL_STRETCHED' && isCandidateUp) ||
        (bookBrain.emaOverextended === 'BEAR_STRETCHED' && !isCandidateUp) ||
        (bookBrain.backtest.total >= 6 && bookBrain.backtest.winRate < 46))
  );
  const bookVetoTriggered = Boolean(
    isOtcMode
      ? isOtcCandleSafetyVeto
      : bookBrain &&
          bookBrain.veto &&
          !playbookReversalOverride &&
          !(isIntradayForexOrBtc && isMinorBarbwireVeto && rawEdge >= 13) &&
          (bookBrain.vetoDirection === 'BOTH' ||
            (bookBrain.vetoDirection === 'UP' && isCandidateUp) ||
            (bookBrain.vetoDirection === 'DOWN' && !isCandidateUp))
  );
  const bookStrongOpposition = Boolean(
    !isOtcMode &&
      !playbookReversalOverride &&
      bookBrain &&
      bookBrain.scoreDelta >= (isIntradayForexOrBtc ? 19 : 15) &&
      ((isCandidateUp && bookBrain.bias === 'BEARISH') ||
        (!isCandidateUp && bookBrain.bias === 'BULLISH'))
  );

  const hasVerifiedReversal = Boolean(
    bookBrain &&
      (bookBrain.srFlip !== 'NONE' ||
        bookBrain.turtleSoupBias !== 'NONE' ||
        bookBrain.divergence !== 'NONE')
  );

  // Hard Reversal / Liquidity-Sweep Opposition Guard:
  // NEVER fire BUY into a Bearish Wyckoff Upthrust / Sweep / Engulfing (or SELL into a Bullish Spring / Sweep)!
  const opposingReversalPattern = technical.patterns.find(
    (p) =>
      p.strength >= 68 &&
      p.bias !== 'NEUTRAL' &&
      p.bias !== (isCandidateUp ? 'BULLISH' : 'BEARISH') &&
      /Upthrust|Spring|Sweep|Engulfing|Morning Star|Evening Star|Hammer|Shooting Star|Pin Bar|Three-Line|Harami|Dark Cloud|Piercing/i.test(
        p.name
      )
  );
  const blockedByPatternReversal = Boolean(
    opposingReversalPattern ||
      (primary.strength >= 70 &&
        primary.bias !== 'NEUTRAL' &&
        primary.bias !== (isCandidateUp ? 'BULLISH' : 'BEARISH'))
  );
  const patternOppLabel = opposingReversalPattern ?? primary;

  // Trigger Timing & Stagnation Guards (stops entering while 2m+1m reject OR inside flat dead range)
  const snap2m = mtfMatrix?.snapshots?.find((s) => s.timeframe === '2m');
  const snap1m = mtfMatrix?.snapshots?.find((s) => s.timeframe === '1m');
  const snap1d = mtfMatrix?.snapshots?.find((s) => s.timeframe === '1d');
  const triggersBothOppose = Boolean(
    !isSwingHorizon &&
      snap2m &&
      snap1m &&
      ((isCandidateUp && snap2m.bias === 'DOWN' && snap1m.bias === 'DOWN') ||
        (!isCandidateUp && snap2m.bias === 'UP' && snap1m.bias === 'UP'))
  );
  const dailyOpposesCandidate = Boolean(
    !isOtcFastScan &&
      snap1d &&
      !hasVerifiedReversal &&
      rawEdge < 28 &&
      ((isCandidateUp && snap1d.bias === 'DOWN') ||
        (!isCandidateUp && snap1d.bias === 'UP'))
  );
  const mtfWeakAlignment = Boolean(
    !isOtcFastScan && hasMtf && mtfMatrix && mtfMatrix.alignmentScore < 45
  );
  const blockedByDeadRange = Boolean(
    recentCandles.length >= 16 &&
      bookBrain &&
      bookBrain.adx < (isOtcMode ? 12 : 12) &&
      orderflow &&
      orderflow.orderflowBias !== (isCandidateUp ? 'UP' : 'DOWN') &&
      (!strategyConsensus || strategyConsensus.consensusBias !== (isCandidateUp ? 'UP' : 'DOWN'))
  );
  const minOppOrderflowScore = isOtcMode ? 72 : 68;
  const blockedByOrderflowOpposition = Boolean(
    !hasVerifiedReversal &&
      orderflow &&
      orderflow.orderflowScore >= minOppOrderflowScore &&
      ((isCandidateUp && orderflow.orderflowBias === 'DOWN') ||
        (!isCandidateUp && orderflow.orderflowBias === 'UP'))
  );
  const oppVoteMargin = isOtcMode ? 3 : 3;
  const blockedByStrategyOpposition = Boolean(
    !hasVerifiedReversal &&
      strategyConsensus &&
      ((isCandidateUp && strategyConsensus.bearVotes >= strategyConsensus.bullVotes + oppVoteMargin) ||
        (!isCandidateUp && strategyConsensus.bullVotes >= strategyConsensus.bearVotes + oppVoteMargin))
  );
  const qPack = isOtcMode ? strategyConsensus?.quotexPack : undefined;
  const applyFastReversalGuard = isOtcMode || (!isSwingHorizon && expirySeconds <= 120);
  const otcLastSecondGuard = applyFastReversalGuard
    ? detectOtcLastSecondReversal(recentCandles, isCandidateUp ? 'UP' : 'DOWN')
    : null;
  const blockedByOtcAntiTrap = Boolean(
    (applyFastReversalGuard && otcLastSecondGuard?.blocked) ||
      (isOtcMode &&
        qPack &&
        ((isCandidateUp && qPack.exhaustionTrap === 'BULL_EXHAUSTION') ||
          (!isCandidateUp && qPack.exhaustionTrap === 'BEAR_EXHAUSTION') ||
          (isCandidateUp && qPack.dominantBias === 'DOWN') ||
          (!isCandidateUp && qPack.dominantBias === 'UP') ||
          (qPack.bodyDominanceOk === false &&
            !hasVerifiedReversal &&
            rawEdge < 16)))
  );

  // Full 7-Timeframe Top-Down Matrix Guard (Forex Real only — disabled in streamlined OTC so macro charts never cancel 1m binary setups).
  // On 1m/5m/10m intraday setups, allow empirically proven Playbook mean-reversion / EMA21 pullback entries past noisy 1D/1H lag.
  const allowPlaybookIntradayRelief = Boolean(
    !isSwingHorizon &&
      timeframePlaybook.overridesSoftMtfLag &&
      ((isCandidateUp && timeframePlaybook.bias === 'UP') ||
        (!isCandidateUp && timeframePlaybook.bias === 'DOWN'))
  );
  const isFastIntradayHorizon = isScalpHorizon || (!isSwingHorizon && expirySeconds <= 300);
  const blockedByMtfConflict = Boolean(
    !isOtcMode &&
      !allowPlaybookIntradayRelief &&
      hasMtf &&
      mtfMatrix &&
      (isFastIntradayHorizon
        ? (isCandidateUp && mtfMatrix.intradayBias === 'DOWN') ||
          (!isCandidateUp && mtfMatrix.intradayBias === 'UP')
        : isSwingHorizon
          ? mtfWeakAlignment ||
            dailyOpposesCandidate ||
            (isCandidateUp && mtfMatrix.macroBias === 'DOWNTREND') ||
            (!isCandidateUp && mtfMatrix.macroBias === 'UPTREND')
          : mtfMatrix.alignedDirection === 'CONFLICT' ||
            mtfWeakAlignment ||
            triggersBothOppose ||
            dailyOpposesCandidate ||
            (isCandidateUp &&
              (mtfMatrix.alignedDirection === 'DOWN' ||
                mtfMatrix.macroBias === 'DOWNTREND' ||
                mtfMatrix.intradayBias === 'DOWN')) ||
            (!isCandidateUp &&
              (mtfMatrix.alignedDirection === 'UP' ||
                mtfMatrix.macroBias === 'UPTREND' ||
                mtfMatrix.intradayBias === 'UP')))
  );

  // Only block Forex/BTC when external multi-source orderbook strongly opposes (not tiny mixed disagreement on free feeds!)
  const intelOpposesUp = Boolean(
    hasIntel &&
      effectiveIntel &&
      isCandidateUp &&
      (isIntradayForexOrBtc
        ? (effectiveIntel.orderbookBuyPct !== null && effectiveIntel.orderbookBuyPct <= 26) ||
          (effectiveIntel.consensusDirection === 'DOWN' && effectiveIntel.sourcesVisitedCount >= 4 && rawEdge < 20)
        : effectiveIntel.consensusDirection === 'DOWN' ||
          (effectiveIntel.orderbookBuyPct !== null && effectiveIntel.orderbookBuyPct <= 34))
  );
  const intelOpposesDown = Boolean(
    hasIntel &&
      effectiveIntel &&
      !isCandidateUp &&
      (isIntradayForexOrBtc
        ? (effectiveIntel.orderbookBuyPct !== null && effectiveIntel.orderbookBuyPct >= 74) ||
          (effectiveIntel.consensusDirection === 'UP' && effectiveIntel.sourcesVisitedCount >= 4 && rawEdge < 20)
        : effectiveIntel.consensusDirection === 'UP' ||
          (effectiveIntel.orderbookBuyPct !== null && effectiveIntel.orderbookBuyPct >= 66))
  );
  const obNearNeutral =
    effectiveIntel?.orderbookBuyPct === null ||
    effectiveIntel?.orderbookBuyPct === undefined ||
    Math.abs(effectiveIntel.orderbookBuyPct - 50) <= 4;
  const intelHasDivergence = Boolean(
    !isIntradayForexOrBtc &&
      hasIntel &&
      effectiveIntel &&
      effectiveIntel.consensusDirection === 'CONFLICT' &&
      obNearNeutral &&
      rawEdge < 22
  );
  const blockedByIntelligenceConflict = intelOpposesUp || intelOpposesDown || intelHasDivergence;

  // Strict time-bounded news filter: ONLY active from 15m BEFORE high-impact release through 5m AFTER.
  // Outside this window, normal Gold/Forex/BTC trading runs 100% unblocked (news is schedule display only)!
  const blockedByForexFactoryFreeze = Boolean(
    !isOtcMode && inActiveNewsWindow && newsPhase?.pauseNormalTrades
  );
  const liveNewsTarget = !isOtcMode ? effectiveIntel?.newsTarget : undefined;
  const blockedByNewsShock = Boolean(
    !isOtcMode &&
      inActiveNewsWindow &&
      newsTradeActiveDir &&
      ((isCandidateUp && newsTradeActiveDir === 'DOWN') ||
        (!isCandidateUp && newsTradeActiveDir === 'UP'))
  );

  const hasSnapbackInCandidateDir =
    (isCandidateUp && microImpulse.state === 'SNAPBACK_REVERSAL_UP') ||
    (!isCandidateUp && microImpulse.state === 'SNAPBACK_REVERSAL_DOWN');
  const closedBarOpposesCandidate = Boolean(
    !isSwingHorizon &&
      !playbookReversalOverride &&
      !(isOtcMode && expirySeconds < 15) &&
      !(isOtcMode && rawEdge >= 22) &&
      recentCandles.length >= 4 &&
      closedCandle &&
      !hasVerifiedReversal &&
      !(isOtcMode && hasSnapbackInCandidateDir) &&
      ((isCandidateUp && clvBias === 'BEAR' && closedCandle.close < closedCandle.open) ||
        (!isCandidateUp && clvBias === 'BULL' && closedCandle.close > closedCandle.open))
  );
  const twoClosedBarsOpposeCandidate = Boolean(
    !isSwingHorizon &&
      !playbookReversalOverride &&
      recentCandles.length >= 4 &&
      closedCandle &&
      priorClosedCandle &&
      !hasVerifiedReversal &&
      !(isOtcFastScan && hasSnapbackInCandidateDir) &&
      ((isCandidateUp &&
        closedCandle.close < closedCandle.open &&
        priorClosedCandle.close < priorClosedCandle.open &&
        closedCandle.close < priorClosedCandle.close) ||
        (!isCandidateUp &&
          closedCandle.close > closedCandle.open &&
          priorClosedCandle.close > priorClosedCandle.open &&
          closedCandle.close > priorClosedCandle.close))
  );
  const counterPrimaryTrendGuard = Boolean(
    !hasVerifiedReversal &&
      !playbookReversalOverride &&
      !(isOtcMode && hasSnapbackInCandidateDir) &&
      ((isCandidateUp && technical.trend === 'DOWNTREND' && edgeForGuards < (isOtcMode ? 18 : 24)) ||
        (!isCandidateUp && technical.trend === 'UPTREND' && edgeForGuards < (isOtcMode ? 18 : 24)))
  );
  const counter1mMacroGuard = Boolean(
    !isOtcMode &&
      mtfMatrix?.macro1mBias &&
      !hasVerifiedReversal &&
      ((isCandidateUp && mtfMatrix.macro1mBias === 'DOWNTREND' && edgeForGuards < 24) ||
        (!isCandidateUp && mtfMatrix.macro1mBias === 'UPTREND' && edgeForGuards < 24))
  );

  const { cooldown: cooldownStatus, pairMemory } = evaluateKillSwitchAndPairMemory({
    trades: recentTrades,
    assetName,
    sessionId: sessionContext.sessionId,
    patternName: primary.name,
    nowMs,
    dailyBaselineUsd: options?.dailyBaselineUsd,
    cooldownUnlockedAt: options?.cooldownUnlockedAt,
  });

  const blockedBySpread = Boolean(!isOtcMode && spreadGuard?.blocked);
  const blockedByCooldown = false;
  const blockedByPairMemory = Boolean(pairMemory?.blocked);
  const blockedByEndingPoint = Boolean(!isOtcMode && forexHoldPlan?.endingPointTrap);
  // On Gold/Forex PRO CORE, ignore noisy secondary wick traps when 3+/4 core pillars (EMA/RSI/ICT/VWAP)
  // AND live orderflow clearly confirm the move, unless the trap strength is extreme (>= 88%).
  const orderflowSupportsCandidate = Boolean(
    orderflow &&
      ((isCandidateUp && orderflow.buyPressurePct >= 58) ||
        (!isCandidateUp && orderflow.buyPressurePct <= 42))
  );
  const blockedBySmartMoneyTrap = Boolean(
    !isOtcMode &&
      smartMoneyTrap?.opposesCandidate &&
      !(coreRelax && (smartMoneyTrap.activeTrap?.strengthPct ?? 0) < 80)
  );
  // v0.4 Hard Anti-Counter-Trend Bias Lock: strict on 1H/4H/1D swings, relaxed on intraday (<1H) when 3+/4 core pillars align
  const blockedByV04BiasLock = Boolean(
    !isOtcMode &&
      ictSuite &&
      !(coreRelax && isIntradayForexOrBtc) &&
      ((isCandidateUp && ictSuite.blocksCounterTrendUp) ||
        (!isCandidateUp && ictSuite.blocksCounterTrendDown) ||
        (expirySeconds >= 14400 &&
          ((isCandidateUp &&
            ictSuite.biasVerdict !== 'STRONG_BUY' &&
            ictSuite.biasVerdict !== 'LEAN_BUY') ||
            (!isCandidateUp &&
              ictSuite.biasVerdict !== 'STRONG_SELL' &&
              ictSuite.biasVerdict !== 'LEAN_SELL'))))
  );

  const blockedByAutoAccumulation = Boolean(
    !isOtcMode &&
      ictSuite?.autoPlaybook?.vetoesEntry &&
      !newsTradeActiveDir &&
      !coreRelax &&
      !(effectiveRawEdge >= 18 && candidateChecks >= 4)
  );

  // Sam Seiden Demand/Supply Wall Guard:
  // NEVER sell right on top of a nearby fresh Demand zone or buy straight into a Supply wall!
  const dsAtr = technical.atr14 && technical.atr14 > 0 ? technical.atr14 : technical.currentPrice * 0.001;
  const wallTouchFactor = coreRelax ? 0.42 : 0.68;
  const strongCoreBreakout = coreRelax && effectiveRawEdge >= 22;
  const sellingIntoDemandWall = Boolean(
    !isOtcMode &&
      !strongCoreBreakout &&
      !isCandidateUp &&
      samSeiden?.bestDemand &&
      samSeiden.bestDemand.freshness !== 'WEAK_TESTED' &&
      technical.currentPrice >= samSeiden.bestDemand.distalLine &&
      technical.currentPrice - samSeiden.bestDemand.proximalLine <= dsAtr * wallTouchFactor
  );
  const buyingIntoSupplyWall = Boolean(
    !isOtcMode &&
      !strongCoreBreakout &&
      isCandidateUp &&
      samSeiden?.bestSupply &&
      samSeiden.bestSupply.freshness !== 'WEAK_TESTED' &&
      technical.currentPrice <= samSeiden.bestSupply.distalLine &&
      samSeiden.bestSupply.proximalLine - technical.currentPrice <= dsAtr * wallTouchFactor
  );
  const blockedByOpposingDemandSupply = sellingIntoDemandWall || buyingIntoSupplyWall;

  const blockedByTrap =
    microTrapBlocked ||
    blockedByPatternReversal ||
    blockedByPlaybookChase ||
    blockedByEma21Stretch ||
    (!coreRelax && blockedByNoValueZoneEdge) ||
    sellingIntoOversoldTrap ||
    buyingIntoOverboughtTrap ||
    blockedByOpposingDemandSupply ||
    blockedByEndingPoint ||
    blockedBySmartMoneyTrap ||
    blockedByV04BiasLock ||
    blockedByAutoAccumulation ||
    lowerTfReversal.blocked ||
    counterHtfConflict ||
    (!coreRelax && counterPrimaryTrendGuard) ||
    (!coreRelax && counter1mMacroGuard) ||
    (!coreRelax && closedBarOpposesCandidate) ||
    twoClosedBarsOpposeCandidate ||
    (!coreRelax && blockedByMtfConflict) ||
    blockedByDeadRange ||
    blockedByOrderflowOpposition ||
    blockedByStrategyOpposition ||
    blockedByOtcAntiTrap ||
    (!coreRelax && blockedByIntelligenceConflict) ||
    blockedByForexFactoryFreeze ||
    blockedByNewsShock ||
    blockedBySpread ||
    blockedByCooldown ||
    blockedByPairMemory ||
    candleOpposes ||
    candleNeutralUnconfirmed ||
    bookVetoTriggered ||
    (!coreRelax && bookStrongOpposition);

  const weightedConsensus = computeDynamicBookConsensus({
    technical,
    bookBrain,
    mtfMatrix,
    bullScore: effectiveBullScore,
    bearScore: effectiveBearScore,
    isCandidateUp,
    operatingMode,
    csmSmt,
    hasVeto: blockedByTrap || blockedByIndecision || blockedByLossShield,
    adjustedEdge,
    corePillarsAligned: coreRelax,
  });
  const chainScoreRelief = strongChainAlign ? 2 : 0;
  const coreScoreRelief = coreRelax ? 2 : isProCoreForex && corePillars && corePillars.alignedCount >= 2 ? 1 : 0;
  const minWeightedScore = isOtcMode
    ? Math.max(57, (expirySeconds <= 30 ? 59 : expirySeconds <= 60 ? 61 : 63) - chainScoreRelief)
    : Math.max(
        52,
        (isSwingHorizon ? 63 : isIntradayForexOrBtc ? 58 : expirySeconds >= 300 ? 63 : 62) -
          chainScoreRelief -
          coreScoreRelief
      );
  const blockedByWeightedThreshold = Boolean(
    recentCandles.length >= 16 && weightedConsensus.score < minWeightedScore
  );

  const upcomingHighNews = effectiveIntel?.nextHighImpactEvent;
  const filterAudit: FilterAuditItem[] = [
    {
      id: 'mode',
      labelEn: isOtcMode
        ? 'Mode: Quotex OTC (Core 6 Streamlined)'
        : isProCoreForex
          ? 'Mode: Forex PRO CORE (EMA·RSI·ICT·VWAP)'
          : 'Mode: Forex Legacy Backup (Old Setup)',
      labelUr: isOtcMode
        ? 'موڈ: کوٹیکس OTC (کور 6 سٹریٹجیز آن)'
        : isProCoreForex
          ? 'موڈ: فوریکس PRO CORE (EMA·RSI·ICT·VWAP)'
          : 'موڈ: فوریکس بیک اپ (پرانا سیٹ اپ)',
      status: 'PASS',
      detailEn: isOtcMode
        ? 'Core 6 Vote · Conflicting Vetoes OFF'
        : isProCoreForex && corePillars
          ? `${corePillars.summaryEn}${coreRelax ? ' · Soft Filters Eased' : ''}`
          : 'Backup conservative filters active',
      detailUr: isOtcMode
        ? 'کور 6 ووٹ · متضاد رکاوٹیں بند'
        : isProCoreForex && corePillars
          ? `${corePillars.summaryUr}${coreRelax ? ' · بیک فلٹرز نرم' : ''}`
          : 'پرانا سخت فلٹر بیک اپ فعال ہے',
      sourceNote: isProCoreForex ? 'PRO CORE v2 · Instant Backup Available' : 'Dual-Mode Isolation',
    },
    {
      id: 'weighted',
      labelEn: `43-Book MBBS Score`,
      labelUr: `43 کتابوں کا MBBS اسکور`,
      status: blockedByWeightedThreshold ? 'WAIT' : 'PASS',
      detailEn: `${weightedConsensus.score}/100 (min ${minWeightedScore}) · ${weightedConsensus.tier}`,
      detailUr: `${weightedConsensus.score}/100 (حد ${minWeightedScore}) · ${weightedConsensus.tier}`,
      sourceNote: `${fortyBookAudit.mappedBooksCount}/${fortyBookAudit.totalLibraryBooks} Live · ${weightedConsensus.dominantBooks.slice(0, 2).join(', ') || '43 Books Active'}`,
    },
    {
      id: 'chain-1m-1h',
      labelEn: '1s–1H Candle Chain',
      labelUr: '1s تا 1H کینڈل چین',
      status: chainDir === 'CONFLICT' ? 'WAIT' : 'PASS',
      detailEn:
        chainSnaps.length > 0
          ? `${chainMaxAligned}/${chainSnaps.length} ${chainDir}${strongChainAlign ? ' (FAST A+ BOOST)' : ''}`
          : 'Scanning 1m / 5m / 15m / 20m / 30m / 1H',
      detailUr:
        chainSnaps.length > 0
          ? `${chainMaxAligned}/${chainSnaps.length} ${chainDir === 'UP' ? 'اپ (UP)' : chainDir === 'DOWN' ? 'ڈاؤن (DOWN)' : 'متضاد'}${strongChainAlign ? ' (تیز A+ بوسٹ)' : ''}`
          : '1m / 5m / 15m / 20m / 30m / 1H سکین جاری',
      sourceNote: chainSnaps.map((s) => `${s.label}:${s.bias === 'UP' ? '▲' : s.bias === 'DOWN' ? '▼' : '•'}`).join(' '),
    },
    {
      id: 'trend',
      labelEn: 'Trend & Structure (EMA / Dow)',
      labelUr: 'ٹرینڈ اور اسٹرکچر (EMA / Dow)',
      status: counterPrimaryTrendGuard || counterHtfConflict || counter1mMacroGuard ? 'BLOCK' : 'PASS',
      detailEn: `${technical.trend}${htfTrend ? ` · 1H ${htfTrend}` : ''}`,
      detailUr: `${technical.trend}${htfTrend ? ` · 1H ${htfTrend}` : ''}`,
      sourceNote: 'Murphy / Minervini / Dow',
    },
    {
      id: 'candles',
      labelEn: 'Candle Anatomy (Nison / Brooks)',
      labelUr: 'کینڈل پیٹرن (Nison / Brooks)',
      status: candleOpposes || blockedByPatternReversal || twoClosedBarsOpposeCandidate || closedBarOpposesCandidate
        ? 'BLOCK'
        : candleNeutralUnconfirmed
          ? 'WAIT'
          : 'PASS',
      detailEn: `${primary.name} (${primary.strength}%)`,
      detailUr: `${primary.nameUr} (${primary.strength}%)`,
      sourceNote: primary.bookReference,
    },
    {
      id: 'strategies',
      labelEn: isOtcMode ? 'Quotex OTC Core 6 (of 16)' : '16 Forex / ICT / SMC Strategies',
      labelUr: isOtcMode ? 'کوٹیکس OTC کور 6 سٹریٹجیز' : '16 فوریکس / ICT / SMC سٹریٹجیز',
      status: blockedByStrategyOpposition ? 'BLOCK' : 'PASS',
      detailEn: strategyConsensus
        ? `${strategyConsensus.bullVotes} UP / ${strategyConsensus.bearVotes} DOWN (${strategyConsensus.consensusBias})`
        : 'Scanning strategies',
      detailUr: strategyConsensus
        ? `${strategyConsensus.bullVotes} اپ / ${strategyConsensus.bearVotes} ڈاؤن`
        : 'سٹریٹجیز سکین ہو رہی ہیں',
      sourceNote: strategyConsensus?.bestStrategy?.name ?? 'Strategy Engine',
    },
    {
      id: 'orderflow',
      labelEn: 'Orderflow & Delta Pressure',
      labelUr: 'آرڈر فلو اور ڈیلٹا پریشر',
      status: blockedByOrderflowOpposition ? 'BLOCK' : 'PASS',
      detailEn: orderflow
        ? `${orderflow.buyPressurePct}% Buy · ${orderflow.orderflowBias} (${orderflow.orderflowScore})`
        : 'Neutral flow',
      detailUr: orderflow
        ? `${orderflow.buyPressurePct}% بائے · ${orderflow.orderflowBias}`
        : 'نیوٹرل فلو',
      sourceNote: 'Valtos / Coulling VPA',
    },
    {
      id: 'mtf',
      labelEn: isOtcMode ? 'Multi-TF Matrix (Info Only)' : 'Multi-Timeframe Matrix',
      labelUr: isOtcMode ? 'ملٹی ٹائم فریم (صرف معلومات)' : 'ملٹی ٹائم فریم میٹرکس',
      status: isOtcMode ? 'OFF' : blockedByMtfConflict ? 'BLOCK' : mtfMatrix ? 'PASS' : 'WAIT',
      detailEn: isOtcMode
        ? mtfMatrix ? `${mtfMatrix.alignedDirection} (${mtfMatrix.alignmentScore}%) · Non-Blocking` : 'Non-blocking in OTC'
        : mtfMatrix
          ? `${mtfMatrix.alignedDirection} (${mtfMatrix.alignmentScore}%)`
          : 'Loading MTF bars',
      detailUr: isOtcMode
        ? 'OTC ٹریڈ بلاک نہیں کرتا'
        : mtfMatrix
          ? `${mtfMatrix.alignedDirection} (${mtfMatrix.alignmentScore}%)`
          : 'MTF لوڈ ہو رہا ہے',
      sourceNote: 'Elder Triple Screen / Miner',
    },
    {
      id: 'antitrap',
      labelEn: 'Anti-Trap & Range Guard',
      labelUr: 'اینٹی ٹریپ اور سائیڈ ویز گارڈ',
      status:
        sellingIntoOversoldTrap ||
        buyingIntoOverboughtTrap ||
        (!coreRelax && blockedByPlaybookChase) ||
        blockedByEma21Stretch ||
        (!coreRelax && blockedByNoValueZoneEdge) ||
        blockedByEndingPoint ||
        blockedBySmartMoneyTrap ||
        (!coreRelax && blockedByDeadRange) ||
        blockedByOtcAntiTrap ||
        lowerTfReversal.blocked ||
        bookVetoTriggered
          ? 'BLOCK'
          : 'PASS',
      detailEn: !coreRelax && blockedByPlaybookChase
        ? `Anti-Chase Guard: stretched ${timeframePlaybook.chaseBlockDirection} candle blocked`
        : blockedByEma21Stretch
        ? `EMA21 Stretch Guard (${distFromEma21.toFixed(1)}x ATR) — wait for pullback`
        : !coreRelax && blockedByNoValueZoneEdge
        ? `Waiting for ${timeframePlaybook.timeframeBucket.toUpperCase()} playbook or S&D / FVG value zone`
        : blockedBySmartMoneyTrap && smartMoneyTrap?.activeTrap
        ? `${smartMoneyTrap.activeTrap.titleEn} (${smartMoneyTrap.activeTrap.strengthPct}%)`
        : blockedByEndingPoint && forexHoldPlan?.endingPointReasonEn
        ? forexHoldPlan.endingPointReasonEn.slice(0, 62)
        : blockedByOtcAntiTrap && otcLastSecondGuard?.blocked
        ? otcLastSecondGuard.reasonEn
        : blockedByOtcAntiTrap && qPack?.antiTrapNoteEn
        ? qPack.antiTrapNoteEn
        : !coreRelax && blockedByDeadRange
          ? `Flat chop ADX ${bookBrain?.adx ?? 0}`
          : sellingIntoMacroFloor
            ? `30d Floor (${macroRangePct}%)`
            : buyingIntoMacroCeiling
              ? `30d Ceiling (${macroRangePct}%)`
              : sellingIntoOversoldTrap
                ? `Oversold RSI ${technical.rsi14.toFixed(0)}`
                : buyingIntoOverboughtTrap
                  ? `Overbought RSI ${technical.rsi14.toFixed(0)}`
              : lowerTfReversal.blocked
                ? `1m Reversal Guard active`
                : bookVetoTriggered && bookBrain
                  ? bookBrain.vetoReasonEn.slice(0, 44)
                  : `Clear · RSI ${technical.rsi14.toFixed(0)} · ADX ${(bookBrain?.adx ?? 0).toFixed(1)}`,
      detailUr: !coreRelax && blockedByPlaybookChase
        ? `اینٹی چیز گارڈ: کھنچی ہوئی ${timeframePlaybook.chaseBlockDirection === 'UP' ? 'سبز' : 'سرخ'} کینڈل کا پیچھا روک دیا گیا`
        : blockedByEma21Stretch
        ? `EMA21 سٹریچ گارڈ (${distFromEma21.toFixed(1)}x ATR) — پل بیک کا انتظار`
        : !coreRelax && blockedByNoValueZoneEdge
        ? `${timeframePlaybook.timeframeBucket.toUpperCase()} پلے بک یا S&D/FVG ویلیو زون کا انتظار`
        : blockedBySmartMoneyTrap && smartMoneyTrap?.activeTrap
        ? smartMoneyTrap.activeTrap.titleUr
        : blockedByEndingPoint && forexHoldPlan?.endingPointReasonUr
        ? forexHoldPlan.endingPointReasonUr.slice(0, 58)
        : blockedByOtcAntiTrap && otcLastSecondGuard?.blocked
        ? otcLastSecondGuard.reasonUr
        : blockedByOtcAntiTrap && qPack?.antiTrapNoteUr
        ? qPack.antiTrapNoteUr
        : !coreRelax && blockedByDeadRange
          ? `سائیڈ ویز ADX ${bookBrain?.adx ?? 0}`
          : sellingIntoOversoldTrap
            ? `اوور سولڈ RSI ${technical.rsi14.toFixed(0)}`
            : buyingIntoOverboughtTrap
              ? `اوور باٹ RSI ${technical.rsi14.toFixed(0)}`
              : lowerTfReversal.blocked
                ? `1 منٹ ریورسل گارڈ`
                : bookVetoTriggered && bookBrain
                  ? bookBrain.vetoReasonUr.slice(0, 42)
                  : `صاف · RSI ${technical.rsi14.toFixed(0)}`,
      sourceNote: 'Wyckoff / Raschke / Volman',
    },
    {
      id: 'news',
      labelEn: inActiveNewsWindow
        ? 'News Window ACTIVE (15m→+5m)'
        : 'News Filter OFF (Schedule Only)',
      labelUr: inActiveNewsWindow
        ? 'نیوز ونڈو آن ہے (15m تا +5m)'
        : 'نیوز فلٹر بند (صرف ٹائم شو)',
      status: isOtcMode
        ? 'OFF'
        : blockedByForexFactoryFreeze || blockedByNewsShock
          ? 'BLOCK'
          : 'PASS',
      detailEn: isOtcMode
        ? 'AUTO-OFF in OTC'
        : newsPhase?.isWindowActive
          ? newsPhase.labelEn
          : liveNewsTarget && liveNewsTarget.mode === 'UPCOMING_TARGET'
            ? `Next: ${(liveNewsTarget.eventTitle ?? '').slice(0, 22)} (${liveNewsTarget.pktTimeLabel ?? ''}) · Normal Trade ON`
            : upcomingHighNews
              ? `Next: ${upcomingHighNews.country} ${upcomingHighNews.title.slice(0, 20)} (${upcomingHighNews.pktTimeLabel ?? `${upcomingHighNews.minutesUntil}m`})`
              : 'No news in 15m · Normal Trade ON',
      detailUr: isOtcMode
        ? 'OTC میں خودکار بند'
        : newsPhase?.isWindowActive
          ? newsPhase.labelUr
          : liveNewsTarget && liveNewsTarget.mode === 'UPCOMING_TARGET'
            ? `اگلی: ${(liveNewsTarget.eventTitle ?? '').slice(0, 20)} (${liveNewsTarget.pktTimeLabel ?? ''}) · نارمل ٹریڈ آن`
            : upcomingHighNews
              ? `اگلی: ${upcomingHighNews.country} ${upcomingHighNews.title.slice(0, 18)} (${upcomingHighNews.pktTimeLabel ?? `${upcomingHighNews.minutesUntil}m`})`
              : '15 منٹ میں کوئی نیوز نہیں · نارمل ٹریڈ آن',
      sourceNote: 'Active strictly 15m before → 5m after release',
    },
    {
      id: 'multisource',
      labelEn: 'Multi-Source Exchange & OB',
      labelUr: 'عالمی ایکسچینج اور آرڈر بک',
      status: isOtcMode
        ? 'OFF'
        : blockedByIntelligenceConflict
          ? 'BLOCK'
          : effectiveIntel
            ? 'PASS'
            : 'WAIT',
      detailEn: isOtcMode
        ? 'AUTO-OFF in OTC'
        : effectiveIntel
          ? `${effectiveIntel.consensusDirection} · ${effectiveIntel.sourcesVisitedCount} feeds`
          : 'Connecting feeds',
      detailUr: isOtcMode
        ? 'OTC میں خودکار بند'
        : effectiveIntel
          ? `${effectiveIntel.consensusDirection} · ${effectiveIntel.sourcesVisitedCount} فیڈز`
          : 'فیڈز کنیکٹ ہو رہی ہیں',
      sourceNote: 'Binance / Bybit / OKX / Swissquote',
    },
    {
      id: 'spread',
      labelEn: 'Spread & Slippage Guard',
      labelUr: 'اسپریڈ اور سلپیج گارڈ',
      status: isOtcMode ? 'OFF' : blockedBySpread ? 'BLOCK' : 'PASS',
      detailEn: isOtcMode
        ? 'Fixed payout OTC'
        : spreadGuard
          ? `${spreadGuard.spreadRatio.toFixed(1)}x normal spread`
          : 'Normal spread',
      detailUr: isOtcMode
        ? 'فکس پے آؤٹ OTC'
        : spreadGuard
          ? `نارمل کا ${spreadGuard.spreadRatio.toFixed(1)}x`
          : 'نارمل اسپریڈ',
      sourceNote: 'Harris Microstructure',
    },
    {
      id: 'risk',
      labelEn: 'Session Shield (Cooldown OFF)',
      labelUr: 'سیشن شیلڈ (کول ڈاؤن بند)',
      status: blockedByPairMemory || blockedByLossShield ? 'BLOCK' : 'PASS',
      detailEn: `${sessionContext.sessionNameEn}${consecutiveLosses > 0 ? ` · ${consecutiveLosses}L` : ''} · No Lock`,
      detailUr: `${sessionContext.sessionNameUr} · لاک بند`,
      sourceNote: 'Douglas / Steenbarger / Hougaard',
    },
    ...(!isOtcMode && forexHoldPlan
      ? [
          {
            id: 'sniper1m',
            labelEn: '1m Sniper Entry & Long-Hold Plan',
            labelUr: '1 منٹ اسنائپر انٹری اور لانگ ہولڈ پلان',
            status: (forexHoldPlan.endingPointTrap
              ? 'BLOCK'
              : forexHoldPlan.oneMinuteConfirm.status === 'READY'
                ? 'PASS'
                : forexHoldPlan.oneMinuteConfirm.status === 'OVEREXTENDED'
                  ? 'WAIT'
                  : 'PASS') as FilterAuditItem['status'],
            detailEn: `${forexHoldPlan.holdLabelEn} · ${forexHoldPlan.oneMinuteConfirm.patternEn}`,
            detailUr: `${forexHoldPlan.holdLabelUr} · ${forexHoldPlan.oneMinuteConfirm.patternUr}`,
            sourceNote: 'Top-Down 1m BOS/EMA Pullback Engine',
          },
        ]
      : []),
    ...(smartMoneyTrap
      ? [
          {
            id: 'smartmoney',
            labelEn: 'Buyers / Sellers & Trap Radar',
            labelUr: 'بائیر / سیلر اور ٹریپ ریڈار',
            status: (blockedBySmartMoneyTrap
              ? 'BLOCK'
              : smartMoneyTrap.activeTrap
                ? 'PASS'
                : smartMoneyTrap.longHorizonDirection === 'SIDEWAYS'
                  ? 'WAIT'
                  : 'PASS') as FilterAuditItem['status'],
            detailEn: smartMoneyTrap.forecastSummaryEn,
            detailUr: smartMoneyTrap.forecastSummaryUr,
            sourceNote: 'Wyckoff / Liquidity Trap / Demand-Supply',
          },
        ]
      : []),
    ...(ictSuite
      ? [
          {
            id: 'ict_v04',
            labelEn: 'v0.4 Auto ICT/SMC Playbook & Bias Lock',
            labelUr: 'v0.4 آٹو ICT/SMC پلے بک اور بائیس لاک',
            status: (blockedByV04BiasLock || blockedByAutoAccumulation
              ? 'BLOCK'
              : ictSuite.autoPlaybook.action === 'AUTO_WAIT'
                ? 'WAIT'
                : 'PASS') as FilterAuditItem['status'],
            detailEn: blockedByV04BiasLock
              ? ictSuite.biasReasonEn
              : `${ictSuite.autoPlaybook.action.replace('AUTO_', '')} · ${ictSuite.autoPlaybook.sequenceText}`,
            detailUr: blockedByV04BiasLock
              ? ictSuite.biasReasonUr
              : `${ictSuite.autoPlaybook.titleUr} · ${ictSuite.autoPlaybook.targetLabelUr}`,
            sourceNote: `AUTO: ${ictSuite.autoPlaybook.titleEn}`,
          },
        ]
      : []),
    ...(samSeiden
      ? [
          {
            id: 'sam_seiden_b41',
            labelEn: 'Book #41: Sam Seiden S&D Zones',
            labelUr: 'کتاب #41: سیم سیڈن S&D زونز',
            status: (samSeiden.activeZone?.freshness === 'WEAK_TESTED'
              ? 'WAIT'
              : samSeiden.activeZone?.freshness === 'FRESH'
                ? 'PASS'
                : 'PASS') as FilterAuditItem['status'],
            detailEn: samSeiden.summaryEn,
            detailUr: samSeiden.summaryUr,
            sourceNote: 'RBR/DBR Demand · DBD/RBD Supply · Fresh vs Tested',
          },
        ]
      : []),
  ];

  if (
    adjustedEdge < requiredEdge ||
    blockedByIndecision ||
    blockedByLossShield ||
    blockedByTrap ||
    blockedByWeightedThreshold
  ) {
    const isHardWrongTrade =
      blockedByTrap || blockedByIndecision || blockedByLossShield || rawEdge < 12;
    const wrongTradeRiskPct = isHardWrongTrade
      ? Math.min(
          89,
          Math.max(
            70,
            72 +
              (bookVetoTriggered ? 8 : 0) +
              (sellingIntoOversoldTrap || buyingIntoOverboughtTrap ? 6 : 0) +
              (counterHtfConflict ? 5 : 0) +
              (blockedByIntelligenceConflict ? 6 : 0) +
              (blockedByIndecision ? 4 : 0) +
              (bookStrongOpposition ? 5 : 0)
          )
        )
      : Math.min(76, Math.max(58, 74 - Math.round(rawEdge * 0.65)));

    const tradeVerdictStatus: LivePatternReadout['tradeVerdictStatus'] = isHardWrongTrade
      ? 'WRONG_TRADE'
      : 'WAIT_SETUP';

    const nextCandleForecastEn =
      candleScan && (candleOpposes || candleNeutralUnconfirmed)
        ? `WAIT — No confirmed ${expiryLabel} trade yet (do not enter manually): ${candleScan.reasonEn}`
        : `WAIT — No confirmed ${expiryLabel} trade yet (${wrongTradeRiskPct}% loss risk). Do not enter manually until a trade locks.`;
    const nextCandleForecastUr =
      candleScan && (candleOpposes || candleNeutralUnconfirmed)
        ? `انتظار — ابھی ${expiryLabelUr} کی کنفرم ٹریڈ نہیں (خود سے انٹری نہ لیں): ${candleScan.reasonUr}`
        : `انتظار — ابھی ${expiryLabelUr} کی کنفرم ٹریڈ نہیں (${wrongTradeRiskPct}% لاس کا خطرہ)۔ ٹریڈ لاک ہونے تک خود سے انٹری نہ لیں۔`;

    const mtfConflictEn =
      blockedByMtfConflict && mtfMatrix
        ? mtfMatrix.conflictReasonEn ??
          `5-TF Matrix (1D/1H/5m/2m/1m) opposes ${isCandidateUp ? 'UP' : 'DOWN'} on ${assetName} — waiting for full alignment.`
        : null;
    const mtfConflictUr =
      blockedByMtfConflict && mtfMatrix
        ? mtfMatrix.conflictReasonUr ??
          `1D، 1H، 5m، 2m اور 1m کا مجموعی ٹرینڈ ${isCandidateUp ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} کے خلاف ہے — مکمل کنفرمیشن تک انتظار کریں۔`
        : null;

    const intelConflictEn =
      blockedByIntelligenceConflict && effectiveIntel
        ? `Multi-Source Orderflow Guard: ${effectiveIntel.summaryEn}`
        : null;
    const intelConflictUr =
      blockedByIntelligenceConflict && effectiveIntel
        ? `گلوبل آرڈر فلو گارڈ: ${effectiveIntel.summaryUr}`
        : null;

    const newsShockEn =
      blockedByNewsShock && effectiveIntel
        ? effectiveIntel.analystVerdictEn ??
          `Breaking High-Impact News opposes ${isCandidateUp ? 'UP' : 'DOWN'} on ${assetName} (${effectiveIntel.newsBias}) — waiting for dust to settle.`
        : null;
    const newsShockUr =
      blockedByNewsShock && effectiveIntel
        ? effectiveIntel.analystVerdictUr ??
          `اہم بریکنگ نیوز ${isCandidateUp ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} کے خلاف ہے — غلط ٹریڈ سے بچنے کے لیے انتظار کریں۔`
        : null;

    const ffFreezeEn =
      blockedByForexFactoryFreeze && effectiveIntel?.nextHighImpactEvent
        ? `Forex Factory News Freeze: ${effectiveIntel.nextHighImpactEvent.country} ${effectiveIntel.nextHighImpactEvent.title} (${effectiveIntel.nextHighImpactEvent.pktTimeLabel}) — high whipsaw risk.`
        : null;
    const ffFreezeUr =
      blockedByForexFactoryFreeze && effectiveIntel?.nextHighImpactEvent
        ? `فوریکس فیکٹری نیوز فریز: ${effectiveIntel.nextHighImpactEvent.country} ${effectiveIntel.nextHighImpactEvent.title} (${effectiveIntel.nextHighImpactEvent.pktTimeLabel}) — شدید جھٹکے کا خطرہ، ابھی ٹریڈ نہ لیں۔`
        : null;

    const trapReasonEn = blockedByCooldown && cooldownStatus.reasonEn
      ? cooldownStatus.reasonEn
      : blockedByPairMemory && pairMemory
        ? pairMemory.noteEn
        : blockedBySpread && spreadGuard
          ? spreadGuard.reasonEn
          : ffFreezeEn
            ? ffFreezeEn
            : blockedByV04BiasLock && ictSuite
              ? `v0.4 BIAS LOCK: ${ictSuite.biasReasonEn}`
              : blockedByAutoAccumulation && ictSuite
                ? `AUTO ICT PLAYBOOK: ${ictSuite.autoPlaybook.whyNowEn}`
              : blockedByOpposingDemandSupply
                ? sellingIntoDemandWall
                  ? `Demand Zone Guard: ${assetName} is right on top of fresh Demand — refusing to SELL into support.`
                  : `Supply Zone Guard: ${assetName} is right below fresh Supply — refusing to BUY into resistance.`
              : blockedBySmartMoneyTrap && smartMoneyTrap?.activeTrap
                ? `${smartMoneyTrap.activeTrap.titleEn}: ${smartMoneyTrap.activeTrap.reasonEn}`
              : blockedByEndingPoint && forexHoldPlan?.endingPointReasonEn
                ? forexHoldPlan.endingPointReasonEn
                : blockedByEma21Stretch
                  ? `EMA21 Stretch Guard: ${assetName} is ${Math.abs(distFromEma21).toFixed(1)}× ATR away from EMA21 (RSI ${technical.rsi14.toFixed(0)}) — wait for pullback.`
              : bookVetoTriggered && bookBrain
      ? bookBrain.vetoReasonEn
      : mtfConflictEn
        ? mtfConflictEn
        : intelConflictEn
          ? intelConflictEn
          : newsShockEn
            ? newsShockEn
            : microTrapBlocked
              ? microImpulse.reasonEn
              : blockedByPatternReversal
                ? `Institutional Reversal Veto: ${patternOppLabel.name} opposes ${isCandidateUp ? 'BUY' : 'SELL'} on ${assetName} — avoiding fake breakout/liquidity sweep.`
              : triggersBothOppose
                ? `Trigger Timing Guard: both 2m and 1m candles oppose ${isCandidateUp ? 'BUY' : 'SELL'} on ${assetName} — waiting for aligned trigger.`
                : twoClosedBarsOpposeCandidate || closedBarOpposesCandidate
                  ? `Candle Momentum Guard: last 2 closed candles oppose ${isCandidateUp ? 'UP' : 'DOWN'} on ${assetName} — waiting for bullish/bearish reclaim.`
                  : blockedByDeadRange
                    ? `Range Stagnation Guard: ADX ${bookBrain?.adx ?? 0} flat/sideways market with no orderflow push — waiting for real breakout.`
                    : blockedByOrderflowOpposition
                      ? `Orderflow Opposition Guard: live delta (${orderflow?.buyPressurePct ?? 50}% Buy) opposes ${isCandidateUp ? 'BUY' : 'SELL'} — waiting for smart money alignment.`
                      : blockedByStrategyOpposition
                        ? `Strategy Consensus Guard: ${isOtcMode ? '16-Strategy Quotex OTC Pack' : '16-Strategy ICT/SMC Engine'} favors opposite side (${strategyConsensus?.bullVotes ?? 0} UP / ${strategyConsensus?.bearVotes ?? 0} DOWN) — waiting.`
                        : blockedByOtcAntiTrap && otcLastSecondGuard?.blocked
                          ? otcLastSecondGuard.reasonEn
                        : blockedByOtcAntiTrap && qPack?.antiTrapNoteEn
                          ? `Quotex OTC Anti-Trap Guard: ${qPack.antiTrapNoteEn}`
                          : (candleOpposes || candleNeutralUnconfirmed) && candleScan
                          ? `${candleScan.reasonEn} (${assetName} blocked — candle anatomy does not confirm ${isCandidateUp ? 'UP' : 'DOWN'}).`
                          : bookStrongOpposition && bookBrain
                            ? `Book Brain opposes ${isCandidateUp ? 'UP' : 'DOWN'} (${bookBrain.playbookNameEn}: ${bookBrain.signals.slice(0, 2).join(', ')}) — waiting for alignment.`
                            : lowerTfReversal.blocked
                              ? lowerTfReversal.reasonEn
                              : sellingIntoMacroFloor
                                ? `30d Discount Floor Guard: ${assetName} is at ${macroRangePct}% of its 30-day range — refusing to chase SELL right at the bottom floor.`
                                : buyingIntoMacroCeiling
                                  ? `30d Premium Ceiling Guard: ${assetName} is at ${macroRangePct}% of its 30-day range — refusing to chase BUY right at the top ceiling.`
                                  : sellingIntoOversoldTrap
                                    ? `Anti-trap filter blocked SELL on ${assetName}: RSI (${technical.rsi14.toFixed(0)}) is oversold near Support — waiting for clean setup.`
                                    : buyingIntoOverboughtTrap
                                      ? `Anti-trap filter blocked BUY on ${assetName}: RSI (${technical.rsi14.toFixed(0)}) is overbought near Resistance — waiting for pullback.`
                                      : counter1mMacroGuard
                                        ? `1-Month Macro Cycle Guard: 30-day macro trend opposes ${isCandidateUp ? 'UP' : 'DOWN'} on ${assetName} — waiting for alignment.`
                                  : counterHtfConflict || counterPrimaryTrendGuard
                                    ? `1H Higher-Timeframe opposes ${isCandidateUp ? 'UP' : 'DOWN'} on ${assetName} — waiting for full trend alignment.`
                                    : blockedByWeightedThreshold
                                      ? `Weighted Consensus ${weightedConsensus.score}/100 (< ${minWeightedScore} threshold) — waiting for high-probability A+/B confluence.`
                                      : consecutiveLosses >= 2
                                        ? `After ${consecutiveLosses} recent losses, waiting for a strict A+ next-${expiryLabel} confirmation on ${assetName}.`
                                        : `Full graph & candle scan on ${assetName} (${primary.name}): waiting for clean ${expiryLabel} confirmation.`;

    const trapReasonUr = blockedByCooldown && cooldownStatus.reasonUr
      ? cooldownStatus.reasonUr
      : blockedByPairMemory && pairMemory
        ? pairMemory.noteUr
        : blockedBySpread && spreadGuard
          ? spreadGuard.reasonUr
          : ffFreezeUr
            ? ffFreezeUr
            : blockedByV04BiasLock && ictSuite
              ? `v0.4 بائیس لاک: ${ictSuite.biasReasonUr}`
              : blockedByAutoAccumulation && ictSuite
                ? `آٹو ICT پلے بک: ${ictSuite.autoPlaybook.whyNowUr}`
              : blockedByOpposingDemandSupply
                ? sellingIntoDemandWall
                  ? `ڈیمانڈ زون گارڈ: ${assetName} تازہ ڈیمانڈ سپورٹ کے اوپر ہے — یہاں SELL کرنا خطرناک ہے، انتظار کریں۔`
                  : `سپلائی زون گارڈ: ${assetName} تازہ سپلائی ریزسٹنس کے نیچے ہے — یہاں BUY کرنا خطرناک ہے، انتظار کریں۔`
              : blockedBySmartMoneyTrap && smartMoneyTrap?.activeTrap
                ? `${smartMoneyTrap.activeTrap.titleUr}: ${smartMoneyTrap.activeTrap.reasonUr}`
                : blockedByEndingPoint && forexHoldPlan?.endingPointReasonUr
                  ? forexHoldPlan.endingPointReasonUr
              : bookVetoTriggered && bookBrain
      ? bookBrain.vetoReasonUr
      : mtfConflictUr
        ? mtfConflictUr
        : intelConflictUr
          ? intelConflictUr
          : newsShockUr
            ? newsShockUr
            : microTrapBlocked
              ? microImpulse.reasonUr
              : blockedByPatternReversal
                ? `لیکویڈیٹی سویپ / ریورسل گارڈ: ${patternOppLabel.nameUr} ${isCandidateUp ? 'بائے (BUY)' : 'سیل (SELL)'} کے مخالف ہے — غلط ٹریڈ روک دی گئی۔`
              : triggersBothOppose
                ? `ٹائمنگ گارڈ: ${assetName} پر 2 منٹ اور 1 منٹ دونوں کینڈلز ${isCandidateUp ? 'اوپر (UP)' : 'نیچے (DOWN)'} کے خلاف ہیں — صحیح انٹری کا انتظار کریں۔`
                : twoClosedBarsOpposeCandidate || closedBarOpposesCandidate
                  ? `کینڈل مومینٹم گارڈ: آخری بند کینڈلز ${assetName} پر ${isCandidateUp ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} کے خلاف چل رہی ہیں — غلط ٹریڈ روک دی گئی۔`
                  : blockedByDeadRange
                    ? `سائیڈ ویز رینج گارڈ: مارکیٹ ابھی رکی ہوئی ہے (ADX ${bookBrain?.adx ?? 0}) اور آرڈر فلو کمزور ہے — اصلی موو تک انتظار کریں۔`
                    : blockedByOrderflowOpposition
                      ? `آرڈر فلو گارڈ: لائیو آرڈر فلو (${orderflow?.buyPressurePct ?? 50}% بائے) ${isCandidateUp ? 'بائے' : 'سیل'} کے خلاف ہے — انتظار کریں۔`
                      : blockedByStrategyOpposition
                        ? `سٹریٹجی گارڈ: زیادہ تر سٹریٹجیز مخالف سمت میں ہیں (${strategyConsensus?.bullVotes ?? 0} اپ / ${strategyConsensus?.bearVotes ?? 0} ڈاؤن) — انتظار کریں۔`
                        : blockedByOtcAntiTrap && otcLastSecondGuard?.blocked
                          ? otcLastSecondGuard.reasonUr
                        : blockedByOtcAntiTrap && qPack?.antiTrapNoteUr
                          ? `کوٹیکس OTC اینٹی ٹریپ گارڈ: ${qPack.antiTrapNoteUr}`
                          : (candleOpposes || candleNeutralUnconfirmed) && candleScan
                          ? `${candleScan.reasonUr} (${assetName} پر کینڈلز ${isCandidateUp ? 'اپ UP' : 'ڈاؤن DOWN'} کی تائید نہیں کر رہیں)۔`
                          : bookStrongOpposition && bookBrain
                            ? `بک برین فلٹر: ${bookBrain.playbookNameUr} مخالف سمت میں ہے — مکمل کنفرمیشن تک انتظار کریں۔`
                            : lowerTfReversal.blocked
                              ? lowerTfReversal.reasonUr
                              : sellingIntoMacroFloor
                                ? `30 دن ڈسکاؤنٹ فلور گارڈ: ${assetName} اپنی 30 دن کی رینج کے بالکل نچلے حصے (${macroRangePct}%) پر ہے — یہاں ڈاؤن/سیل کرنا خطرناک ہے، انتظار کریں۔`
                                : buyingIntoMacroCeiling
                                  ? `30 دن پریمیم سیلنگ گارڈ: ${assetName} اپنی 30 دن کی رینج کے بالکل اوپری حصے (${macroRangePct}%) پر ہے — یہاں بائے/اپ کرنا خطرناک ہے، انتظار کریں۔`
                                  : sellingIntoOversoldTrap
                                    ? `حفاظتی فلٹر: ${assetName} پر RSI (${technical.rsi14.toFixed(0)}) سپورٹ کے قریب اوور سولڈ ہے، یہاں ڈاؤن لگانا خطرناک ہے — انتظار کریں۔`
                                    : buyingIntoOverboughtTrap
                                      ? `حفاظتی فلٹر: ${assetName} پر RSI (${technical.rsi14.toFixed(0)}) ریزسٹنس پر اوور باٹ ہے، یہاں اپ لگانا خطرناک ہے — انتظار کریں۔`
                                      : counter1mMacroGuard
                                        ? `1 ماہ کا میکرو گارڈ: 30 دن کا بڑا ٹرینڈ ${assetName} پر ${isCandidateUp ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} کے خلاف ہے — انتظار کریں۔`
                                  : counterHtfConflict || counterPrimaryTrendGuard
                                    ? `${assetName} پر ٹرینڈ مخالف سمت میں ہے — مکمل کنفرمیشن تک انتظار کریں۔`
                                    : blockedByWeightedThreshold
                                      ? `ویٹڈ کنسنسس اسکور ${weightedConsensus.score}/100 (< ${minWeightedScore} حد) — A+/B کنفرمیشن تک انتظار کریں۔`
                                      : consecutiveLosses >= 2
                                        ? `مسلسل ${consecutiveLosses} لاس کے بعد ${assetName} پر صرف مضبوط A+ کنفرم ${expiryLabelUr} ٹریڈ کا انتظار ہے۔`
                                        : `${assetName} کا پورا گراف اور کینڈل سکین ہو رہا ہے (${primary.nameUr}) — صاف ${expiryLabelUr} کنفرمیشن تک انتظار کریں۔`;

    const preAlertConf = Math.min(73, Math.max(58, 54 + Math.round(rawEdge * 0.45)));
    const canEarlyWarn =
      !isHardWrongTrade &&
      !blockedByWeightedThreshold &&
      !blockedByIntelligenceConflict &&
      !blockedByOrderflowOpposition &&
      !blockedByStrategyOpposition &&
      !blockedByPlaybookChase &&
      !blockedByEma21Stretch &&
      !(isOtcMode && (blockedByOtcAntiTrap || blockedByTrap)) &&
      weightedConsensus.score >=
        (isOtcMode ? minWeightedScore : Math.max(60, minWeightedScore - 5)) &&
      candidateChecks >= (isOtcMode ? 3 : 2) &&
      rawEdge >= (isOtcMode ? 11 : 13) &&
      preAlertConf >= 60 &&
      (!bookBrain || (!bookBrain.veto && !bookStrongOpposition));
    const earlyDir: 'UP' | 'DOWN' = isCandidateUp ? 'UP' : 'DOWN';
    const leadSeconds = isOtcMode
      ? expirySeconds <= 15
        ? 3
        : expirySeconds <= 30
          ? 4
          : 6
      : expirySeconds <= 15
        ? 7
        : expirySeconds <= 30
          ? 11
          : 15;

    return {
      direction: 'SKIP',
      confirmed: false,
      grade: 'WAIT',
      checksPassed: candidateChecks,
      totalChecks,
      confidence: Math.min(68, Math.max(50, 52 + Math.round(rawEdge * 0.35))),
      patternName: primary.name,
      patternNameUr: primary.nameUr,
      expirySeconds,
      suggestedExpiry: expiryLabel,
      expiryLabelUr,
      horizonType: isScalpHorizon ? 'scalp' : 'standard',
      headlineEn: `WAIT (${expiryLabel}): Book Brain Scanning (${candidateChecks}/${totalChecks})`,
      headlineUr: `انتظار (${expiryLabelUr}): بک برین سکین کر رہا ہے (${candidateChecks}/${totalChecks})`,
      reasonEn: trapReasonEn,
      reasonUr: trapReasonUr,
      experienceNoteEn,
      experienceNoteUr,
      factorsAligned: (isCandidateUp ? bullReasons : bearReasons).slice(0, 3),
      consecutiveLosses,
      htfTrend,
      mtfMatrix: mtfMatrix ?? undefined,
      marketIntelligence: effectiveIntel ?? undefined,
      bookBrain,
      wrongTradeRiskPct,
      tradeVerdictStatus,
      nextCandleForecastEn,
      nextCandleForecastUr,
      bookAccuracyPct: primary.bookAccuracyPct,
      recommendedMinutes,
      recommendedDurationEn: durationWordsEn,
      recommendedDurationUr: expiryLabelUr,
      targetWindowEn: `No target — WAIT (${durationWordsEn} scan)`,
      targetWindowUr: `کوئی ٹارگٹ نہیں — صاف ${expiryLabelUr} کنفرمیشن تک انتظار`,
      exitRuleEn: blockedByCooldown ? 'COOLDOWN MODE — CAPITAL PROTECTED' : 'WAIT — DO NOT TAKE TRADE',
      exitRuleUr: blockedByCooldown ? 'کول ڈاؤن موڈ — ٹریڈنگ لاک ہے' : 'انتظار کریں — ابھی ٹریڈ نہ لیں',
      macroCycle1mEn: mtfMatrix?.macroCycle1mEn,
      macroCycle1mUr: mtfMatrix?.macroCycle1mUr,
      sessionContext,
      operatingMode,
      otcIntelDisabled: isOtcMode,
      weightedConsensus,
      cooldownStatus,
      pairMemory,
      spreadGuard,
      csmSmt,
      otcCandleSync,
      orderflow,
      strategyConsensus,
      filterAudit,
      fortyBookAudit,
      microImpulse,
      forexHoldPlan,
      smartMoneyTrap,
      ictSuite,
      samSeiden,
      corePillars,
      newsPhase,
      forexEngineProfile,
      psychologyBrain: evaluateTradingPsychology({
        recentTrades,
        consecutiveLosses,
        rsi14: technical.rsi14,
        isCandidateUp,
        direction: 'SKIP',
        confirmed: false,
        posInRange,
        expirySeconds,
        rawEdge,
      }),
      preAlert: canEarlyWarn && !blockedByCooldown
        ? {
            direction: earlyDir,
            leadSeconds,
            confidence: preAlertConf,
            headlineEn: `INCOMING IN ~${leadSeconds}s: ${assetName} leaning ${earlyDir} (${candidateChecks}/${totalChecks}) — Open Pair`,
            headlineUr: `تیار رہیں! ~${leadSeconds} سیکنڈ میں ${assetName} پر ${earlyDir === 'UP' ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} ٹریڈ آنے والی ہے`,
          }
        : undefined,
    };
  }

  const isUp = isCandidateUp;
  const checksPassed = candidateChecks;
  const confidence = isOtcMode
    ? Math.min(89, Math.max(60, 56 + Math.round(adjustedEdge * 0.72)))
    : Math.min(89, Math.max(66, 59 + Math.round(adjustedEdge * 0.6)));
  const minConfirmedChecks = isOtcMode
    ? consecutiveLosses >= 3
      ? 4
      : 3
    : consecutiveLosses >= 4
      ? 4
      : 3;
  const minConfirmedConfidence = isOtcMode
    ? expirySeconds <= 30
      ? 65
      : expirySeconds <= 60
        ? 67
        : 69
    : isSwingHorizon
      ? 68
      : isScalpHorizon
        ? 69
        : 72;
  const isConfirmed = checksPassed >= minConfirmedChecks && confidence >= minConfirmedConfidence;
  const grade: LivePatternReadout['grade'] = isConfirmed ? 'A+ CONFIRMED' : 'STRONG';
  const topFactors = (isUp ? bullReasons : bearReasons).slice(0, 4);
  const bookTagEn = bookBrain ? ` [${bookBrain.playbookNameEn}]` : '';
  const bookTagUr = bookBrain ? ` (${bookBrain.playbookNameUr})` : '';
  const wrongTradeRiskPct = Math.max(11, 100 - confidence);
  const tradeVerdictStatus: LivePatternReadout['tradeVerdictStatus'] = isConfirmed
    ? 'TAKE_TRADE'
    : 'WAIT_SETUP';
  const directionalCandleForecastEn =
    candleScan &&
    ((isUp && candleScan.nextCandleBias === 'BULLISH') ||
      (!isUp && candleScan.nextCandleBias === 'BEARISH'))
      ? candleScan.reasonEn
      : undefined;
  const directionalCandleForecastUr =
    candleScan &&
    ((isUp && candleScan.nextCandleBias === 'BULLISH') ||
      (!isUp && candleScan.nextCandleBias === 'BEARISH'))
      ? candleScan.reasonUr
      : undefined;

  const nextCandleForecastEn = !isConfirmed
    ? `WAIT — ${primary.name} is still forming (${confidence}%, not confirmed yet). Do not enter manually until trade locks.`
    : (primary.bias !== 'NEUTRAL' ? primary.nextCandleEn : undefined) ??
      directionalCandleForecastEn ??
      (isUp
        ? `${primary.name}: next ${expiryLabel} candle favors UP continuation with ${confidence}% book confluence.`
        : `${primary.name}: next ${expiryLabel} candle favors DOWN continuation with ${confidence}% book confluence.`);
  const nextCandleForecastUr = !isConfirmed
    ? `انتظار — ${primary.nameUr} ابھی کنفرم نہیں ہوا (${confidence}%)۔ ٹریڈ لاک ہونے تک خود سے انٹری نہ لیں۔`
    : (primary.bias !== 'NEUTRAL' ? primary.nextCandleUr : undefined) ??
      directionalCandleForecastUr ??
      (isUp
        ? `${primary.nameUr}: اگلی ${expiryLabelUr} کینڈل اوپر (UP) جانے کے مضبوط بک آثار (${confidence}%)۔`
        : `${primary.nameUr}: اگلی ${expiryLabelUr} کینڈل نیچے (DOWN) جانے کے مضبوط بک آثار (${confidence}%)۔`);

  // Smart Capped Risk Management (trimmed outlier-free ATR + realistic per-TF TP1 % cap — NEVER freak-wick fantasy targets!)
  const entryPrice = technical.currentPrice;
  const priceDec = inferPriceDecimals(entryPrice);
  const robustAtr14 = computeRobustTrimmedAtr(recentCandles, technical.atr14);
  const liquidityPoolTarget = isUp
    ? Math.max(technical.resistanceLevel, technical.bollingerUpper || 0)
    : Math.min(technical.supportLevel, technical.bollingerLower > 0 ? technical.bollingerLower : technical.supportLevel);
  const swingPlanTf: Timeframe =
    isSwingHorizon && (timeframe === '1m' || timeframe === '2m' || timeframe === '5m' || timeframe === '15m')
      ? expirySeconds >= 7200
        ? '2h'
        : '1h'
      : timeframe;
  const smartPlan = computeSmartForexPipPlan({
    symbol: assetName,
    decimals: priceDec,
    timeframe: swingPlanTf,
    entryPrice,
    direction: isUp ? 'UP' : 'DOWN',
    atr14: robustAtr14 > 0 ? robustAtr14 : technical.atr14,
    supportLevel: technical.supportLevel,
    resistanceLevel: technical.resistanceLevel,
    confidence,
    adx: bookBrain?.adx,
    strategyVotesFor: isUp
      ? (strategyConsensus?.bullVotes ?? 0)
      : (strategyConsensus?.bearVotes ?? 0),
    strategyVotesAgainst: isUp
      ? (strategyConsensus?.bearVotes ?? 0)
      : (strategyConsensus?.bullVotes ?? 0),
    mtfAligned: Boolean(mtfMatrix && mtfMatrix.alignedDirection === (isUp ? 'UP' : 'DOWN')),
    orderflowAligned: Boolean(orderflow && orderflow.orderflowBias === (isUp ? 'UP' : 'DOWN')),
    selectedLotSize: 0.01,
    liquidityPoolTarget: liquidityPoolTarget > 0 ? liquidityPoolTarget : undefined,
    weightedScore: weightedConsensus.score,
  });
  const stopLoss = smartPlan.slPrice;
  const maxTp1Pct = getRealisticMaxTp1Pct(assetName, expirySeconds);
  const maxTp1Delta = entryPrice * (maxTp1Pct / 100);
  const rawTp1Delta = Math.abs(smartPlan.tp1Price - entryPrice);
  const clampedTp1Delta = rawTp1Delta > maxTp1Delta ? maxTp1Delta : rawTp1Delta;
  const factor = Math.pow(10, priceDec);
  const takeProfit1 =
    rawTp1Delta > maxTp1Delta
      ? Math.round((isUp ? entryPrice + clampedTp1Delta : entryPrice - clampedTp1Delta) * factor) / factor
      : smartPlan.tp1Price;
  const tp1PipsDisplay =
    rawTp1Delta > maxTp1Delta && rawTp1Delta > 0
      ? Math.max(0.1, Math.round((clampedTp1Delta / rawTp1Delta) * smartPlan.tp1Pips * 10) / 10)
      : smartPlan.tp1Pips;
  const takeProfit2 = smartPlan.tp2Price;
  const actualSlDist = Math.abs(entryPrice - stopLoss);
  const actualTp1Dist = Math.abs(takeProfit1 - entryPrice);
  const actualTp2Dist = Math.abs(takeProfit2 - entryPrice);
  const honestRrTarget = actualTp2Dist > actualTp1Dist ? actualTp2Dist : actualTp1Dist;
  const honestRiskReward =
    actualSlDist > 0 && honestRrTarget > 0
      ? `1:${(honestRrTarget / actualSlDist).toFixed(1)}`
      : smartPlan.riskRewardTp2;
  const tradeSetup = {
    entryPrice,
    stopLoss,
    takeProfit1,
    takeProfit2,
    riskRewardRatio: honestRiskReward,
  };
  const newsDriven = Boolean(
    !isOtcMode && inActiveNewsWindow && newsTradeActiveDir === (isUp ? 'UP' : 'DOWN')
  );
  const tp1Str = formatPrice(takeProfit1, priceDec);
  const tpDelta = Math.abs(takeProfit1 - entryPrice);
  const tpPct = (tpDelta / Math.max(entryPrice, 1e-9)) * 100;
  const moveSign = isUp ? '+' : '-';
  const moveDeltaStr = `${moveSign}${tpDelta.toFixed(priceDec)} (${moveSign}${tpPct.toFixed(2)}%)`;
  const projectedPktWindow = formatPktClockTime(nowMs + expirySeconds * 1000);
  const tradePlan: LivePatternReadout['tradePlan'] = {
    slPips: smartPlan.slPips,
    tp1Pips: tp1PipsDisplay,
    tp2Pips: smartPlan.tp2Pips,
    tp3Pips: smartPlan.tp3Pips,
    tp3Price: smartPlan.tp3Price,
    recommendedLotSize: smartPlan.recommendedLotSize,
    safeMarginPct: isOtcMode ? 2 : 1,
    runnerTierLabelEn: smartPlan.runnerTierLabelEn,
    runnerTierLabelUr: smartPlan.runnerTierLabelUr,
    breakEvenRuleEn: smartPlan.breakEvenRuleEn,
    breakEvenRuleUr: smartPlan.breakEvenRuleUr,
    endTimePkt: projectedPktWindow,
  };
  const barWindow = expirySeconds >= 3600 ? '1–2 bars' : '1–3 bars';
  const targetWindowEn = newsDriven
    ? `NEWS ${isUp ? 'UP' : 'DOWN'} SPIKE · No fixed tight SL/TP — follow live move (${projectedPktWindow})`
    : isUp
      ? `Target ↑ ${tp1Str} (TP1 ${moveDeltaStr} · ${barWindow} · ${durationWordsEn} · by ${projectedPktWindow})`
      : `Target ↓ ${tp1Str} (TP1 ${moveDeltaStr} · ${barWindow} · ${durationWordsEn} · by ${projectedPktWindow})`;
  const targetWindowUr = newsDriven
    ? `نیوز ${isUp ? 'اوپر (UP)' : 'نیچے (DOWN)'} سپائک · فکسڈ SL/TP بند — لائیو موو دیکھ کر مینوئل بند کریں`
    : isUp
      ? `ٹارگٹ (TP1) اوپر ${tp1Str} (${moveDeltaStr} · ${expiryLabelUr} میں، ${projectedPktWindow} تک)`
      : `ٹارگٹ (TP1) نیچے ${tp1Str} (${moveDeltaStr} · ${expiryLabelUr} میں، ${projectedPktWindow} تک)`;
  const projectedMoveEn = newsDriven
    ? `NEWS ${isUp ? 'UP' : 'DOWN'} (No Fixed Margin/SL/TP during spike)`
    : `${isUp ? 'Realistic UP TP1' : 'Realistic DOWN TP1'}: ${moveDeltaStr} in ${durationWordsEn} (${projectedPktWindow})`;
  const projectedMoveUr = newsDriven
    ? `نیوز ${isUp ? 'اوپر (UP)' : 'نیچے (DOWN)'} (سپائک میں فکسڈ مارجن/SL/TP نہیں)`
    : `${isUp ? 'متوقع اوپر TP1' : 'متوقع نیچے TP1'}: ${moveDeltaStr} · ${expiryLabelUr} میں (${projectedPktWindow})`;
  const exitRuleEn = newsDriven
    ? `NEWS ${isUp ? 'UP' : 'DOWN'} · No fixed Margin/SL/TP during spike — use small lot & close manually when momentum cools`
    : `TAKE ${isUp ? 'UP' : 'DOWN'} · Realistic TP1 ${moveDeltaStr} in ${durationWordsEn} (TP2/TP3 extended runners) — END trade by ${projectedPktWindow}`;
  const exitRuleUr = newsDriven
    ? `نیوز ${isUp ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} ٹریڈ · فکسڈ مارجن، SL اور TP نہیں لگایا گیا — چھوٹا لاٹ رکھیں اور موو پوری ہونے پر مینوئل بند کریں`
    : `${isUp ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} ٹریڈ لیں · محفوظ ٹارگٹ TP1 ${moveDeltaStr} (${expiryLabelUr} / ${projectedPktWindow}) پر بند کریں (TP2/TP3 اضافی ٹارگٹ)`;

  const leadSeconds = isConfirmed
    ? 0
    : isOtcMode
      ? expirySeconds <= 15
        ? 3
        : expirySeconds <= 30
          ? 4
          : 6
      : expirySeconds <= 15
        ? 7
        : expirySeconds <= 30
          ? 10
          : 15;
  const dirLabelUr = isUp ? 'اپ (UP)' : 'ڈاؤن (DOWN)';
  const isOtcPairName = /\bOTC\b|\(OTC\)/i.test(assetName);
  const preAlertObj = {
    direction: (isUp ? 'UP' : 'DOWN') as 'UP' | 'DOWN',
    leadSeconds,
    confidence,
    headlineEn: isConfirmed
      ? `READY NOW: ${assetName} ${isUp ? (isOtcPairName ? 'UP' : 'BUY') : isOtcPairName ? 'DOWN' : 'SELL'} (${confidence}%)`
      : isOtcPairName
        ? `INCOMING IN ~${leadSeconds}s: ${assetName} preparing ${isUp ? 'UP' : 'DOWN'} (${confidence}%) — Open on Quotex`
        : `INCOMING IN ~${leadSeconds}s: ${assetName} preparing ${isUp ? 'BUY' : 'SELL'} (${confidence}%) — Open Forex pair`,
    headlineUr: isConfirmed
      ? `ابھی تیار: ${assetName} ${isOtcPairName ? dirLabelUr : isUp ? 'بائے (BUY)' : 'سیل (SELL)'} (${confidence}%)`
      : isOtcPairName
        ? `~${leadSeconds} سیکنڈ میں ${assetName} پر ${dirLabelUr} ٹریڈ آنے والی ہے — کوٹیکس پر پیئر کھول لیں!`
        : `~${leadSeconds} سیکنڈ میں ${assetName} پر ${isUp ? 'بائے (BUY)' : 'سیل (SELL)'} سیٹ اپ آنے والا ہے — فوریکس پیئر کھول لیں!`,
  };

  if (isUp) {
    return {
      direction: 'UP',
      confirmed: isConfirmed,
      grade,
      checksPassed,
      totalChecks,
      confidence,
      patternName: primary.name,
      patternNameUr: primary.nameUr,
      expirySeconds,
      suggestedExpiry: expiryLabel,
      expiryLabelUr,
      horizonType: isScalpHorizon ? 'scalp' : 'standard',
      headlineEn: isConfirmed
        ? `CONFIRMED NEXT ${expiryLabel.toUpperCase()}: UP (BUY) · ${checksPassed}/${totalChecks} Checks`
        : `NEXT ${expiryLabel.toUpperCase()} FORECAST: UP (BUY) · ${checksPassed}/${totalChecks} Checks`,
      headlineUr: isConfirmed
        ? `کنفرم ٹریڈ — اگلے ${expiryLabelUr} میں اپ (UP) جائے گی (${checksPassed}/${totalChecks})`
        : `اگلے ${expiryLabelUr} میں اپ (UP) کا امکان (${checksPassed}/${totalChecks})`,
      reasonEn: `Next-${expiryLabel} UP forecast on ${assetName}${bookTagEn}: ${topFactors.join(' · ')}${samSeiden?.bestDemand ? ` · ${samSeiden.bestDemand.labelEn} (${samSeiden.bestDemand.pattern}, Proximal ${formatPrice(samSeiden.bestDemand.proximalLine, technical.currentPrice >= 100 ? 2 : 5)})` : ''}.`,
      reasonUr: `${assetName} اگلے ${expiryLabelUr} میں اوپر (UP) جانے کے مضبوط آثار${bookTagUr}: ${primary.nameUr} اور ${topFactors.length} بک فلٹرز ایک ساتھ کنفرم ہیں${samSeiden?.bestDemand ? ` · ${samSeiden.bestDemand.labelUr} (${samSeiden.bestDemand.pattern})` : ''}۔`,
      experienceNoteEn,
      experienceNoteUr,
      factorsAligned: topFactors,
      consecutiveLosses,
      htfTrend,
      mtfMatrix: mtfMatrix ?? undefined,
      marketIntelligence: effectiveIntel ?? undefined,
      bookBrain,
      wrongTradeRiskPct,
      tradeVerdictStatus,
      nextCandleForecastEn,
      nextCandleForecastUr,
      bookAccuracyPct: primary.bookAccuracyPct,
      recommendedMinutes,
      recommendedDurationEn: durationWordsEn,
      recommendedDurationUr: expiryLabelUr,
      targetWindowEn,
      targetWindowUr,
      exitRuleEn,
      exitRuleUr,
      macroCycle1mEn: mtfMatrix?.macroCycle1mEn,
      macroCycle1mUr: mtfMatrix?.macroCycle1mUr,
      projectedMoveEn,
      projectedMoveUr,
      projectedPktWindow,
      sessionContext,
      operatingMode,
      otcIntelDisabled: isOtcMode,
      weightedConsensus,
      cooldownStatus,
      pairMemory,
      spreadGuard,
      csmSmt,
      otcCandleSync,
      orderflow,
      strategyConsensus,
      preAlert: preAlertObj,
      tradeSetup,
      newsDriven,
      tradePlan,
      filterAudit,
      fortyBookAudit,
      microImpulse,
      forexHoldPlan,
      smartMoneyTrap,
      ictSuite,
      samSeiden,
      corePillars,
      newsPhase,
      forexEngineProfile,
      psychologyBrain: evaluateTradingPsychology({
        recentTrades,
        consecutiveLosses,
        rsi14: technical.rsi14,
        isCandidateUp: true,
        direction: 'UP',
        confirmed: isConfirmed,
        posInRange,
        expirySeconds,
        rawEdge,
      }),
    };
  }

  return {
    direction: 'DOWN',
    confirmed: isConfirmed,
    grade,
    checksPassed,
    totalChecks,
    confidence,
    patternName: primary.name,
    patternNameUr: primary.nameUr,
    expirySeconds,
    suggestedExpiry: expiryLabel,
    expiryLabelUr,
    horizonType: isScalpHorizon ? 'scalp' : 'standard',
    headlineEn: isConfirmed
      ? `CONFIRMED NEXT ${expiryLabel.toUpperCase()}: DOWN (SELL) · ${checksPassed}/${totalChecks} Checks`
      : `NEXT ${expiryLabel.toUpperCase()} FORECAST: DOWN (SELL) · ${checksPassed}/${totalChecks} Checks`,
    headlineUr: isConfirmed
      ? `کنفرم ٹریڈ — اگلے ${expiryLabelUr} میں ڈاؤن (DOWN) جائے گی (${checksPassed}/${totalChecks})`
      : `اگلے ${expiryLabelUr} میں ڈاؤن (DOWN) کا امکان (${checksPassed}/${totalChecks})`,
    reasonEn: `Next-${expiryLabel} DOWN forecast on ${assetName}${bookTagEn}: ${topFactors.join(' · ')}${samSeiden?.bestSupply ? ` · ${samSeiden.bestSupply.labelEn} (${samSeiden.bestSupply.pattern}, Proximal ${formatPrice(samSeiden.bestSupply.proximalLine, technical.currentPrice >= 100 ? 2 : 5)})` : ''}.`,
    reasonUr: `${assetName} اگلے ${expiryLabelUr} میں نیچے (DOWN) جانے کے مضبوط آثار${bookTagUr}: ${primary.nameUr} اور ${topFactors.length} بک فلٹرز ایک ساتھ کنفرم ہیں${samSeiden?.bestSupply ? ` · ${samSeiden.bestSupply.labelUr} (${samSeiden.bestSupply.pattern})` : ''}۔`,
    experienceNoteEn,
    experienceNoteUr,
    factorsAligned: topFactors,
    consecutiveLosses,
    htfTrend,
    mtfMatrix: mtfMatrix ?? undefined,
    marketIntelligence: effectiveIntel ?? undefined,
    bookBrain,
    wrongTradeRiskPct,
    tradeVerdictStatus,
    nextCandleForecastEn,
    nextCandleForecastUr,
    bookAccuracyPct: primary.bookAccuracyPct,
    recommendedMinutes,
    recommendedDurationEn: durationWordsEn,
    recommendedDurationUr: expiryLabelUr,
    targetWindowEn,
    targetWindowUr,
    exitRuleEn,
    exitRuleUr,
    macroCycle1mEn: mtfMatrix?.macroCycle1mEn,
    macroCycle1mUr: mtfMatrix?.macroCycle1mUr,
    projectedMoveEn,
    projectedMoveUr,
    projectedPktWindow,
    sessionContext,
    operatingMode,
    otcIntelDisabled: isOtcMode,
    weightedConsensus,
    cooldownStatus,
    pairMemory,
    spreadGuard,
    csmSmt,
    otcCandleSync,
    orderflow,
    strategyConsensus,
    preAlert: preAlertObj,
    tradeSetup,
    newsDriven,
    tradePlan,
    filterAudit,
    fortyBookAudit,
    microImpulse,
    forexHoldPlan,
    smartMoneyTrap,
    ictSuite,
    samSeiden,
    corePillars,
    newsPhase,
    forexEngineProfile,
    psychologyBrain: evaluateTradingPsychology({
      recentTrades,
      consecutiveLosses,
      rsi14: technical.rsi14,
      isCandidateUp: false,
      direction: 'DOWN',
      confirmed: isConfirmed,
      posInRange,
      expirySeconds,
      rawEdge,
    }),
  };
}
