import type {
  Candle,
  MarketIntelligenceReport,
  TechnicalSummary,
  Timeframe,
  TradeRecord,
} from '../types/trading';
import { formatPrice } from './indicators';
import { getGlobalMarketSession, type GlobalSessionContext } from './marketSessions';
import {
  evaluateTradingBookBrain,
  type BookBrainVerdict,
  type MultiTimeframeMatrix,
} from './tradingBrain';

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
}

export function timeframeToSeconds(tf: Timeframe): number {
  switch (tf) {
    case '1m':
      return 60;
    case '2m':
      return 120;
    case '5m':
      return 300;
    case '15m':
      return 900;
    case '1h':
      return 3600;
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
  sessionOverride?: GlobalSessionContext
): LivePatternReadout | null {
  if (technical.currentPrice <= 0) return null;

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
      ? evaluateTradingBookBrain(recentCandles, technical, htfTrend, sessionContext)
      : undefined;
  const hasMtf = Boolean(mtfMatrix && mtfMatrix.snapshots.length >= 3);
  const hasIntel = Boolean(marketIntelligence && marketIntelligence.sourcesVisitedCount >= 2);
  const hasNewsBias = Boolean(
    marketIntelligence &&
      (marketIntelligence.newsBias === 'UP' || marketIntelligence.newsBias === 'DOWN')
  );
  const totalChecks =
    (bookBrain ? 7 : 6) + (hasMtf ? 1 : 0) + (hasIntel || hasNewsBias ? 1 : 0);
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

  // Check 2: Horizon-Specific Persistent Micro-Tick Velocity (5s/15s/30s) OR Dow Market Structure (1m/2m/5m)
  if (isScalpHorizon) {
    const windowTicks = recentTicks.slice(-6);
    if (windowTicks.length >= 3) {
      const firstTick = windowTicks[0].price;
      const lastTick = windowTicks[windowTicks.length - 1].price;
      let upSteps = 0;
      let downSteps = 0;
      for (let i = 1; i < windowTicks.length; i++) {
        if (windowTicks[i].price > windowTicks[i - 1].price) upSteps++;
        else if (windowTicks[i].price < windowTicks[i - 1].price) downSteps++;
      }
      if (lastTick > firstTick && upSteps >= downSteps + 1) {
        bullScore += 22;
        bullChecks++;
        bullReasons.push(`${expiryLabel} Confirmed Impulse UP`);
      } else if (lastTick < firstTick && downSteps >= upSteps + 1) {
        bearScore += 22;
        bearChecks++;
        bearReasons.push(`${expiryLabel} Confirmed Impulse DOWN`);
      }
    } else if (closedCandle && priorClosedCandle) {
      if (closedCandle.close > priorClosedCandle.close) {
        bullScore += 14;
        bullChecks++;
        bullReasons.push(`${expiryLabel} Closed-Bar Momentum UP`);
      } else if (closedCandle.close < priorClosedCandle.close) {
        bearScore += 14;
        bearChecks++;
        bearReasons.push(`${expiryLabel} Closed-Bar Momentum DOWN`);
      }
    }
  } else {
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
  const volRatio = technical.volumeRatio ?? 1;
  if (volRatio >= 1.15) {
    if (bullScore > bearScore) {
      bullScore += 9;
      bullChecks++;
      bullReasons.push(`Volume Surge (${volRatio.toFixed(1)}x)`);
    } else if (bearScore > bullScore) {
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
    const cappedDelta = Math.min(28, bookBrain.scoreDelta);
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

  // Check 9: Live Multi-Exchange, Orderbook Depth & Top-Analyst Breaking News Brain
  if ((hasIntel || hasNewsBias) && marketIntelligence) {
    const highImpactCount = (marketIntelligence.newsEvents ?? []).filter(
      (e) => e.impact === 'HIGH'
    ).length;
    if (marketIntelligence.consensusDirection === 'UP') {
      bullScore += 12;
      bullChecks++;
      bullReasons.unshift(
        `${marketIntelligence.sourcesVisitedCount}-Source Consensus UP${
          marketIntelligence.orderbookBuyPct !== null
            ? ` (OB ${Math.round(marketIntelligence.orderbookBuyPct)}% Buy)`
            : ''
        }`
      );
    } else if (marketIntelligence.consensusDirection === 'DOWN') {
      bearScore += 12;
      bearChecks++;
      bearReasons.unshift(
        `${marketIntelligence.sourcesVisitedCount}-Source Consensus DOWN${
          marketIntelligence.orderbookBuyPct !== null
            ? ` (OB ${Math.round(100 - marketIntelligence.orderbookBuyPct)}% Sell)`
            : ''
        }`
      );
    }

    if (marketIntelligence.newsBias === 'UP') {
      bullScore += highImpactCount > 0 ? 13 : 9;
      if (marketIntelligence.consensusDirection !== 'UP') bullChecks++;
      bullReasons.unshift(`News Brain UP${highImpactCount > 0 ? ' (High-Impact)' : ''}`);
    } else if (marketIntelligence.newsBias === 'DOWN') {
      bearScore += highImpactCount > 0 ? 13 : 9;
      if (marketIntelligence.consensusDirection !== 'DOWN') bearChecks++;
      bearReasons.unshift(`News Brain DOWN${highImpactCount > 0 ? ' (High-Impact)' : ''}`);
    }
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
  } else if (consecutiveLosses >= 2) {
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

  const baseRequiredEdge = consecutiveLosses >= 2 ? 32 : experienceBoost < 0 ? 25 : isScalpHorizon ? 15 : 18;
  const requiredEdge = Math.max(14, baseRequiredEdge + sessionContext.minEdgeAdjust);
  const rawEdge = Math.abs(bullScore - bearScore);
  const adjustedEdge = Math.max(0, rawEdge + experienceBoost);
  const isCandidateUp = bullScore > bearScore;
  const candidateChecks = Math.min(totalChecks, isCandidateUp ? bullChecks : bearChecks);
  const blockedByIndecision = primary.name === 'Doji Indecision' && rawEdge < 26;
  const blockedByLossShield = consecutiveLosses >= 2 && candidateChecks < 3;

  // 100-Year Anti-Trap Exhaustion Guards (Al Brooks / Wyckoff / RSI Mean-Reversion)
  // Never sell into extreme oversold exhaustion right on Support; never buy into extreme overbought right at Resistance.
  const sellingIntoOversoldTrap =
    !isCandidateUp &&
    (technical.rsi14 <= 26 ||
      (posInRange <= 0.12 && technical.rsi14 <= 34) ||
      (technical.bollingerLower > 0 &&
        technical.currentPrice <= technical.bollingerLower * 1.0001 &&
        technical.rsi14 <= 34));

  const buyingIntoOverboughtTrap =
    isCandidateUp &&
    (technical.rsi14 >= 74 ||
      (posInRange >= 0.88 && technical.rsi14 >= 66) ||
      (technical.bollingerUpper > 0 &&
        technical.currentPrice >= technical.bollingerUpper * 0.9999 &&
        technical.rsi14 >= 66));

  // Elder Triple Screen HTF Conflict Guard: avoid counter-1H-trend entries on 1m+ unless strong key-level setup
  const atKeyReversalZone =
    posInRange <= 0.22 ||
    posInRange >= 0.78 ||
    technical.rsi14 <= 35 ||
    technical.rsi14 >= 65 ||
    bookBrain?.srFlip !== 'NONE' ||
    bookBrain?.divergence !== 'NONE';
  const counterHtfConflict =
    !isScalpHorizon &&
    ((isCandidateUp && htfTrend === 'DOWNTREND' && rawEdge < (atKeyReversalZone ? 20 : 25)) ||
      (!isCandidateUp && htfTrend === 'UPTREND' && rawEdge < (atKeyReversalZone ? 20 : 25)));

  // Candle-by-Candle Confirmation Guard (prevents entering when candle explicitly opposes or edge is weak!)
  const candleScan = bookBrain?.candleScan;
  const candleOpposes = Boolean(
    !isScalpHorizon &&
      candleScan &&
      ((isCandidateUp && candleScan.nextCandleBias === 'BEARISH') ||
        (!isCandidateUp && candleScan.nextCandleBias === 'BULLISH'))
  );
  const candleNeutralUnconfirmed = Boolean(
    !isScalpHorizon &&
      candleScan &&
      candleScan.nextCandleBias === 'NEUTRAL' &&
      primary.bias === 'NEUTRAL' &&
      rawEdge < 18
  );

  // Institutional Book Brain Veto (ADX Choppy Filter, Al Brooks Climax Exhaustion, Walk-Forward Chart Backtest Shield, Candle Guard, or Strong Institutional Opposition)
  const bookVetoTriggered = Boolean(
    bookBrain &&
      bookBrain.veto &&
      (bookBrain.vetoDirection === 'BOTH' ||
        (bookBrain.vetoDirection === 'UP' && isCandidateUp) ||
        (bookBrain.vetoDirection === 'DOWN' && !isCandidateUp))
  );
  const bookStrongOpposition = Boolean(
    bookBrain &&
      bookBrain.scoreDelta >= 15 &&
      ((isCandidateUp && bookBrain.bias === 'BEARISH') ||
        (!isCandidateUp && bookBrain.bias === 'BULLISH'))
  );

  // Full 5-Timeframe Top-Down Matrix Guard (1D -> 1H -> 5m -> 2m -> 1m)
  // Allows neutral higher-TF consolidation (alignedDirection === 'NEUTRAL') while strictly blocking true multi-TF conflicts or opposite trends
  const blockedByMtfConflict = Boolean(
    hasMtf &&
      mtfMatrix &&
      (isScalpHorizon
        ? (isCandidateUp && mtfMatrix.intradayBias === 'DOWN') ||
          (!isCandidateUp && mtfMatrix.intradayBias === 'UP')
        : mtfMatrix.alignedDirection === 'CONFLICT' ||
          (isCandidateUp &&
            (mtfMatrix.alignedDirection === 'DOWN' ||
              mtfMatrix.macroBias === 'DOWNTREND' ||
              mtfMatrix.intradayBias === 'DOWN')) ||
          (!isCandidateUp &&
            (mtfMatrix.alignedDirection === 'UP' ||
              mtfMatrix.macroBias === 'UPTREND' ||
              mtfMatrix.intradayBias === 'UP')))
  );

  const intelOpposesUp = Boolean(
    hasIntel &&
      marketIntelligence &&
      isCandidateUp &&
      (marketIntelligence.consensusDirection === 'DOWN' ||
        (marketIntelligence.orderbookBuyPct !== null && marketIntelligence.orderbookBuyPct <= 34))
  );
  const intelOpposesDown = Boolean(
    hasIntel &&
      marketIntelligence &&
      !isCandidateUp &&
      (marketIntelligence.consensusDirection === 'UP' ||
        (marketIntelligence.orderbookBuyPct !== null && marketIntelligence.orderbookBuyPct >= 66))
  );
  const blockedByIntelligenceConflict = intelOpposesUp || intelOpposesDown;

  const hasHighImpactNews = Boolean(
    marketIntelligence?.newsEvents?.some((ev) => ev.impact === 'HIGH')
  );
  const blockedByNewsShock = Boolean(
    !isScalpHorizon &&
      hasHighImpactNews &&
      marketIntelligence &&
      ((isCandidateUp && marketIntelligence.newsBias === 'DOWN') ||
        (!isCandidateUp && marketIntelligence.newsBias === 'UP'))
  );

  const hasVerifiedReversal = Boolean(
    bookBrain &&
      (bookBrain.srFlip !== 'NONE' ||
        bookBrain.turtleSoupBias !== 'NONE' ||
        bookBrain.divergence !== 'NONE')
  );
  const closedBarOpposesCandidate = Boolean(
    !isScalpHorizon &&
      recentCandles.length >= 4 &&
      closedCandle &&
      !hasVerifiedReversal &&
      ((isCandidateUp && clvBias === 'BEAR' && closedCandle.close < closedCandle.open) ||
        (!isCandidateUp && clvBias === 'BULL' && closedCandle.close > closedCandle.open))
  );
  const twoClosedBarsOpposeCandidate = Boolean(
    !isScalpHorizon &&
      recentCandles.length >= 4 &&
      closedCandle &&
      priorClosedCandle &&
      !hasVerifiedReversal &&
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
    !isScalpHorizon &&
      !hasVerifiedReversal &&
      ((isCandidateUp && technical.trend === 'DOWNTREND' && rawEdge < 24) ||
        (!isCandidateUp && technical.trend === 'UPTREND' && rawEdge < 24))
  );
  const counter1mMacroGuard = Boolean(
    !isScalpHorizon &&
      mtfMatrix?.macro1mBias &&
      !hasVerifiedReversal &&
      ((isCandidateUp && mtfMatrix.macro1mBias === 'DOWNTREND' && rawEdge < 24) ||
        (!isCandidateUp && mtfMatrix.macro1mBias === 'UPTREND' && rawEdge < 24))
  );

  const blockedByTrap =
    sellingIntoOversoldTrap ||
    buyingIntoOverboughtTrap ||
    counterHtfConflict ||
    counterPrimaryTrendGuard ||
    counter1mMacroGuard ||
    closedBarOpposesCandidate ||
    twoClosedBarsOpposeCandidate ||
    blockedByMtfConflict ||
    blockedByIntelligenceConflict ||
    blockedByNewsShock ||
    candleOpposes ||
    candleNeutralUnconfirmed ||
    bookVetoTriggered ||
    bookStrongOpposition;

  if (adjustedEdge < requiredEdge || blockedByIndecision || blockedByLossShield || blockedByTrap) {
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
        ? candleScan.reasonEn
        : primary.nextCandleEn ??
          candleScan?.reasonEn ??
          `Candlestick Book (${primary.name}): no high-probability next-${expiryLabel} edge yet (${wrongTradeRiskPct}% loss risk) — wait for clean confirmation.`;
    const nextCandleForecastUr =
      candleScan && (candleOpposes || candleNeutralUnconfirmed)
        ? candleScan.reasonUr
        : primary.nextCandleUr ??
          candleScan?.reasonUr ??
          `کینڈل بک نالج (${primary.nameUr}): ابھی اگلی ${expiryLabelUr} کینڈل کی صاف کنفرمیشن نہیں (${wrongTradeRiskPct}% لاس کا خطرہ) — انتظار کریں۔`;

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
      blockedByIntelligenceConflict && marketIntelligence
        ? `Multi-Source Orderflow Guard: ${marketIntelligence.summaryEn}`
        : null;
    const intelConflictUr =
      blockedByIntelligenceConflict && marketIntelligence
        ? `گلوبل آرڈر فلو گارڈ: ${marketIntelligence.summaryUr}`
        : null;

    const newsShockEn =
      blockedByNewsShock && marketIntelligence
        ? marketIntelligence.analystVerdictEn ??
          `Breaking High-Impact News opposes ${isCandidateUp ? 'UP' : 'DOWN'} on ${assetName} (${marketIntelligence.newsBias}) — waiting for dust to settle.`
        : null;
    const newsShockUr =
      blockedByNewsShock && marketIntelligence
        ? marketIntelligence.analystVerdictUr ??
          `اہم بریکنگ نیوز ${isCandidateUp ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} کے خلاف ہے — غلط ٹریڈ سے بچنے کے لیے انتظار کریں۔`
        : null;

    const trapReasonEn = bookVetoTriggered && bookBrain
      ? bookBrain.vetoReasonEn
      : mtfConflictEn
        ? mtfConflictEn
        : intelConflictEn
          ? intelConflictEn
          : newsShockEn
            ? newsShockEn
            : (candleOpposes || candleNeutralUnconfirmed) && candleScan
              ? `${candleScan.reasonEn} (${assetName} blocked — candle anatomy does not confirm ${isCandidateUp ? 'UP' : 'DOWN'}).`
              : bookStrongOpposition && bookBrain
                ? `Book Brain opposes ${isCandidateUp ? 'UP' : 'DOWN'} (${bookBrain.playbookNameEn}: ${bookBrain.signals.slice(0, 2).join(', ')}) — waiting for alignment.`
                : sellingIntoOversoldTrap
                  ? `Anti-trap filter blocked SELL on ${assetName}: RSI (${technical.rsi14.toFixed(0)}) is oversold near Support — waiting for clean setup.`
                  : buyingIntoOverboughtTrap
                    ? `Anti-trap filter blocked BUY on ${assetName}: RSI (${technical.rsi14.toFixed(0)}) is overbought near Resistance — waiting for pullback.`
                    : twoClosedBarsOpposeCandidate || closedBarOpposesCandidate
                      ? `Candle Momentum Guard: last 2 closed candles oppose ${isCandidateUp ? 'UP' : 'DOWN'} on ${assetName} — waiting for bullish/bearish reclaim.`
                      : counter1mMacroGuard
                        ? `1-Month Macro Cycle Guard: 30-day macro trend opposes ${isCandidateUp ? 'UP' : 'DOWN'} on ${assetName} — waiting for alignment.`
                        : counterHtfConflict || counterPrimaryTrendGuard
                          ? `1H Higher-Timeframe opposes ${isCandidateUp ? 'UP' : 'DOWN'} on ${assetName} — waiting for full trend alignment.`
                          : consecutiveLosses >= 2
                            ? `After ${consecutiveLosses} recent losses, waiting for a strict A+ next-${expiryLabel} confirmation on ${assetName}.`
                            : `Full graph & candle scan on ${assetName} (${primary.name}): waiting for clean ${expiryLabel} confirmation.`;

    const trapReasonUr = bookVetoTriggered && bookBrain
      ? bookBrain.vetoReasonUr
      : mtfConflictUr
        ? mtfConflictUr
        : intelConflictUr
          ? intelConflictUr
          : newsShockUr
            ? newsShockUr
            : (candleOpposes || candleNeutralUnconfirmed) && candleScan
              ? `${candleScan.reasonUr} (${assetName} پر کینڈلز ${isCandidateUp ? 'اپ UP' : 'ڈاؤن DOWN'} کی تائید نہیں کر رہیں)۔`
              : bookStrongOpposition && bookBrain
                ? `بک برین فلٹر: ${bookBrain.playbookNameUr} مخالف سمت میں ہے — مکمل کنفرمیشن تک انتظار کریں۔`
                : sellingIntoOversoldTrap
                  ? `حفاظتی فلٹر: ${assetName} پر RSI (${technical.rsi14.toFixed(0)}) سپورٹ کے قریب اوور سولڈ ہے، یہاں ڈاؤن لگانا خطرناک ہے — انتظار کریں۔`
                  : buyingIntoOverboughtTrap
                    ? `حفاظتی فلٹر: ${assetName} پر RSI (${technical.rsi14.toFixed(0)}) ریزسٹنس پر اوور باٹ ہے، یہاں اپ لگانا خطرناک ہے — انتظار کریں۔`
                    : twoClosedBarsOpposeCandidate || closedBarOpposesCandidate
                      ? `کینڈل مومینٹم گارڈ: آخری بند کینڈلز ${assetName} پر ${isCandidateUp ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} کے خلاف چل رہی ہیں — غلط ٹریڈ روک دی گئی۔`
                      : counter1mMacroGuard
                        ? `1 ماہ کا میکرو گارڈ: 30 دن کا بڑا ٹرینڈ ${assetName} پر ${isCandidateUp ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} کے خلاف ہے — انتظار کریں۔`
                        : counterHtfConflict || counterPrimaryTrendGuard
                          ? `${assetName} پر ٹرینڈ مخالف سمت میں ہے — مکمل کنفرمیشن تک انتظار کریں۔`
                          : consecutiveLosses >= 2
                            ? `مسلسل ${consecutiveLosses} لاس کے بعد ${assetName} پر صرف مضبوط A+ کنفرم ${expiryLabelUr} ٹریڈ کا انتظار ہے۔`
                            : `${assetName} کا پورا گراف اور کینڈل سکین ہو رہا ہے (${primary.nameUr}) — صاف ${expiryLabelUr} کنفرمیشن تک انتظار کریں۔`;

    const preAlertConf = Math.min(73, Math.max(58, 54 + Math.round(rawEdge * 0.45)));
    const canEarlyWarn =
      !isHardWrongTrade &&
      candidateChecks >= 2 &&
      rawEdge >= 12 &&
      preAlertConf >= 58 &&
      (!bookBrain || (!bookBrain.veto && !bookStrongOpposition));
    const earlyDir: 'UP' | 'DOWN' = isCandidateUp ? 'UP' : 'DOWN';
    const leadSeconds = expirySeconds <= 15 ? 7 : expirySeconds <= 30 ? 11 : 15;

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
      marketIntelligence: marketIntelligence ?? undefined,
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
      exitRuleEn: 'WAIT — DO NOT TAKE TRADE',
      exitRuleUr: 'انتظار کریں — ابھی ٹریڈ نہ لیں',
      macroCycle1mEn: mtfMatrix?.macroCycle1mEn,
      macroCycle1mUr: mtfMatrix?.macroCycle1mUr,
      sessionContext,
      preAlert: canEarlyWarn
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
  const confidence = Math.min(91, Math.max(69, 61 + Math.round(adjustedEdge * 0.65)));
  const minConfirmedChecks = consecutiveLosses >= 2 ? 4 : 3;
  const minConfirmedConfidence = isScalpHorizon ? 68 : 70;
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

  const nextCandleForecastEn =
    (primary.bias !== 'NEUTRAL' ? primary.nextCandleEn : undefined) ??
    directionalCandleForecastEn ??
    (isUp
      ? `${primary.name}: next ${expiryLabel} candle favors UP continuation with ${confidence}% book confluence.`
      : `${primary.name}: next ${expiryLabel} candle favors DOWN continuation with ${confidence}% book confluence.`);
  const nextCandleForecastUr =
    (primary.bias !== 'NEUTRAL' ? primary.nextCandleUr : undefined) ??
    directionalCandleForecastUr ??
    (isUp
      ? `${primary.nameUr}: اگلی ${expiryLabelUr} کینڈل اوپر (UP) جانے کے مضبوط بک آثار (${confidence}%)۔`
      : `${primary.nameUr}: اگلی ${expiryLabelUr} کینڈل نیچے (DOWN) جانے کے مضبوط بک آثار (${confidence}%)۔`);

  // Strict Risk Management (1:2+ R:R with logical Stop-Loss beyond swing/ATR invalidation)
  const atrUnit =
    technical.atr14 && technical.atr14 > 0
      ? technical.atr14
      : Math.max(range * 0.14, technical.currentPrice * 0.0004);
  const entryPrice = technical.currentPrice;
  const rawRisk = Math.max(
    atrUnit * 1.35,
    isUp
      ? Math.min(atrUnit * 2.5, Math.max(0, entryPrice - technical.supportLevel) + atrUnit * 0.35)
      : Math.min(atrUnit * 2.5, Math.max(0, technical.resistanceLevel - entryPrice) + atrUnit * 0.35)
  );
  const stopLoss = isUp ? entryPrice - rawRisk : entryPrice + rawRisk;
  const takeProfit1 = isUp ? entryPrice + rawRisk * 1.5 : entryPrice - rawRisk * 1.5;
  const takeProfit2 = isUp ? entryPrice + rawRisk * 2.3 : entryPrice - rawRisk * 2.3;
  const tradeSetup = {
    entryPrice,
    stopLoss,
    takeProfit1,
    takeProfit2,
    riskRewardRatio: '1:2.3',
  };

  const priceDec = inferPriceDecimals(entryPrice);
  const tp1Str = formatPrice(takeProfit1, priceDec);
  const tpDelta = Math.abs(takeProfit1 - entryPrice);
  const tpPct = (tpDelta / Math.max(entryPrice, 1e-9)) * 100;
  const moveSign = isUp ? '+' : '-';
  const moveDeltaStr = `${moveSign}${tpDelta.toFixed(priceDec)} (${moveSign}${tpPct.toFixed(2)}%)`;
  const projectedPktWindow = formatPktClockTime(nowMs + expirySeconds * 1000);
  const barWindow = expirySeconds >= 3600 ? '1–2 bars' : '1–3 bars';
  const targetWindowEn = isUp
    ? `Target ↑ ${tp1Str} (${moveDeltaStr} · ${barWindow} · ${durationWordsEn} · by ${projectedPktWindow})`
    : `Target ↓ ${tp1Str} (${moveDeltaStr} · ${barWindow} · ${durationWordsEn} · by ${projectedPktWindow})`;
  const targetWindowUr = isUp
    ? `ٹارگٹ اوپر ${tp1Str} (${moveDeltaStr} · ${expiryLabelUr} میں، ${projectedPktWindow} تک)`
    : `ٹارگٹ نیچے ${tp1Str} (${moveDeltaStr} · ${expiryLabelUr} میں، ${projectedPktWindow} تک)`;
  const projectedMoveEn = `${isUp ? 'Expected UP Move' : 'Expected DOWN Move'}: ${moveDeltaStr} in ${durationWordsEn} (${projectedPktWindow})`;
  const projectedMoveUr = `${isUp ? 'متوقع اوپر موو' : 'متوقع نیچے موو'}: ${moveDeltaStr} · ${expiryLabelUr} میں (${projectedPktWindow})`;
  const exitRuleEn = `TAKE ${isUp ? 'UP' : 'DOWN'} · Target ${moveDeltaStr} in ${durationWordsEn} — END trade by ${projectedPktWindow} or TP1`;
  const exitRuleUr = `${isUp ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} ٹریڈ لیں · ${moveDeltaStr} پرافٹ (${expiryLabelUr} / ${projectedPktWindow}) پر بند کریں`;

  const leadSeconds = expirySeconds <= 15 ? 7 : expirySeconds <= 30 ? 10 : 15;
  const dirLabelUr = isUp ? 'اپ (UP)' : 'ڈاؤن (DOWN)';
  const preAlertObj = {
    direction: (isUp ? 'UP' : 'DOWN') as 'UP' | 'DOWN',
    leadSeconds,
    confidence,
    headlineEn: isConfirmed
      ? `READY NOW: ${assetName} ${isUp ? 'UP' : 'DOWN'} (${confidence}%)`
      : `INCOMING IN ~${leadSeconds}s: ${assetName} preparing ${isUp ? 'UP' : 'DOWN'} (${confidence}%) — Open on Quotex`,
    headlineUr: isConfirmed
      ? `ابھی تیار: ${assetName} ${dirLabelUr} (${confidence}%)`
      : `~${leadSeconds} سیکنڈ میں ${assetName} پر ${dirLabelUr} ٹریڈ آنے والی ہے — کوٹیکس پر پیئر کھول لیں!`,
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
      reasonEn: `Next-${expiryLabel} UP forecast on ${assetName}${bookTagEn}: ${topFactors.join(' · ')}.`,
      reasonUr: `${assetName} اگلے ${expiryLabelUr} میں اوپر (UP) جانے کے مضبوط آثار${bookTagUr}: ${primary.nameUr} اور ${topFactors.length} بک فلٹرز ایک ساتھ کنفرم ہیں۔`,
      experienceNoteEn,
      experienceNoteUr,
      factorsAligned: topFactors,
      consecutiveLosses,
      htfTrend,
      mtfMatrix: mtfMatrix ?? undefined,
      marketIntelligence: marketIntelligence ?? undefined,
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
      preAlert: preAlertObj,
      tradeSetup,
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
    reasonEn: `Next-${expiryLabel} DOWN forecast on ${assetName}${bookTagEn}: ${topFactors.join(' · ')}.`,
    reasonUr: `${assetName} اگلے ${expiryLabelUr} میں نیچے (DOWN) جانے کے مضبوط آثار${bookTagUr}: ${primary.nameUr} اور ${topFactors.length} بک فلٹرز ایک ساتھ کنفرم ہیں۔`,
    experienceNoteEn,
    experienceNoteUr,
    factorsAligned: topFactors,
    consecutiveLosses,
    htfTrend,
    mtfMatrix: mtfMatrix ?? undefined,
    marketIntelligence: marketIntelligence ?? undefined,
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
    preAlert: preAlertObj,
    tradeSetup,
  };
}
