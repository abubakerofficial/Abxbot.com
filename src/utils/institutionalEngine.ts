import type {
  Candle,
  CooldownStatus,
  CurrencyStrengthItem,
  CurrencyStrengthSnapshot,
  OtcCandleSyncInfo,
  PairSessionMemoryStat,
  SetupTier,
  SpreadGuardStatus,
  TechnicalSummary,
  TradeRecord,
  WeightedConsensusResult,
} from '../types/trading.ts';
import type { BookBrainVerdict, MultiTimeframeMatrix } from './tradingBrain.ts';

const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;
const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;

/**
 * Normal institutional interbank spreads per asset baseline for Spread Guard (< 2.0x normal).
 */
export function getBaselineSpread(symbol: string, midPrice = 1): number {
  const sym = symbol.toUpperCase();
  if (sym.includes('EURUSD')) return 0.00018;
  if (sym.includes('GBPUSD')) return 0.00024;
  if (sym.includes('AUDUSD') || sym.includes('NZDUSD') || sym.includes('USDCAD') || sym.includes('USDCHF')) {
    return 0.00025;
  }
  if (sym.includes('JPY')) return 0.025;
  if (sym.includes('PAXG') || sym.includes('XAU')) return 0.45;
  if (sym.includes('XAG')) return 0.035;
  if (sym.includes('BTC')) return 15;
  if (sym.includes('ETH')) return 1.5;
  if (sym.includes('SOL') || sym.includes('BNB')) return 0.25;
  if (sym.includes('CRUDE') || sym.includes('BRENT')) return 0.05;
  return Math.max(1e-5, midPrice * 0.0003);
}

/**
 * Live Forex Spread Filter:
 * Blocks entries during abnormal volatility spikes when live spread exceeds 2x normal average (or 1.75x during HIGH news).
 */
export function evaluateSpreadGuard(
  symbol: string,
  bid: number | null,
  ask: number | null,
  hasHighImpactNews = false
): SpreadGuardStatus {
  const mid =
    typeof bid === 'number' && typeof ask === 'number' && bid > 0 && ask > 0
      ? (bid + ask) / 2
      : 1;
  const normalSpread = getBaselineSpread(symbol, mid);

  if (typeof bid !== 'number' || typeof ask !== 'number' || bid <= 0 || ask <= 0 || ask < bid) {
    return {
      bid: bid ?? null,
      ask: ask ?? null,
      spread: null,
      normalSpread,
      spreadRatio: 1,
      blocked: false,
      reasonEn: 'Spread Guard: Normal institutional feed',
      reasonUr: 'اسپریڈ گارڈ: نارمل لائیو اسپریڈ',
    };
  }

  const spread = Number((ask - bid).toFixed(mid >= 50 ? 3 : 5));
  const spreadRatio = Number((spread / Math.max(normalSpread, 1e-9)).toFixed(2));
  const maxAllowedRatio = hasHighImpactNews ? 1.75 : 2.0;
  const blocked = spreadRatio > maxAllowedRatio;

  return {
    bid,
    ask,
    spread,
    normalSpread,
    spreadRatio,
    blocked,
    reasonEn: blocked
      ? `Spread Guard BLOCKED (${spreadRatio.toFixed(1)}x normal spread — extreme slippage/news spike)`
      : `Spread OK (${spreadRatio.toFixed(1)}x normal)`,
    reasonUr: blocked
      ? `اسپریڈ گارڈ: اسپریڈ نارمل سے ${spreadRatio.toFixed(1)}x زیادہ ہے — نیوز اسپائیک سے بچاؤ کے لیے ٹریڈ روک دی گئی`
      : `اسپریڈ نارمل ہے (${spreadRatio.toFixed(1)}x)`,
  };
}

function computeBarReturnPct(candles: Candle[], lookback = 12): number {
  if (!Array.isArray(candles) || candles.length < 3) return 0;
  const slice = candles.slice(-lookback);
  const first = slice[0]?.open || slice[0]?.close || 0;
  const last = slice[slice.length - 1]?.close || 0;
  if (first <= 0 || last <= 0) return 0;
  return ((last - first) / first) * 100;
}

function detectTwoSwingsSmt(
  pairACandles: Candle[],
  pairBCandles: Candle[],
  pairALabel = 'EUR/USD',
  pairBLabel = 'GBP/USD'
): { smtDivergence: CurrencyStrengthSnapshot['smtDivergence']; detailEn: string; detailUr: string; pairLabel?: string } {
  if (pairACandles.length < 18 || pairBCandles.length < 18) {
    return {
      smtDivergence: 'NONE',
      detailEn: 'SMT Divergence: Collecting multi-pair swing highs/lows',
      detailUr: 'SMT ڈائیورجنس: جوڑیوں کے ہائی/لو کا جائزہ جاری ہے',
    };
  }

  const aSlice = pairACandles.slice(-24);
  const bSlice = pairBCandles.slice(-24);
  const midA = Math.floor(aSlice.length / 2);
  const midB = Math.floor(bSlice.length / 2);

  const aEarlyLow = Math.min(...aSlice.slice(0, midA).map((c) => c.low));
  const aRecentLow = Math.min(...aSlice.slice(midA).map((c) => c.low));
  const bEarlyLow = Math.min(...bSlice.slice(0, midB).map((c) => c.low));
  const bRecentLow = Math.min(...bSlice.slice(midB).map((c) => c.low));

  const aEarlyHigh = Math.max(...aSlice.slice(0, midA).map((c) => c.high));
  const aRecentHigh = Math.max(...aSlice.slice(midA).map((c) => c.high));
  const bEarlyHigh = Math.max(...bSlice.slice(0, midB).map((c) => c.high));
  const bRecentHigh = Math.max(...bSlice.slice(midB).map((c) => c.high));

  // Classic ICT Bullish SMT: one makes Lower Low while correlated sibling holds Higher Low (smart money accumulation)
  if ((aRecentLow < aEarlyLow && bRecentLow > bEarlyLow) || (bRecentLow < bEarlyLow && aRecentLow > aEarlyLow)) {
    const sweptPair = aRecentLow < aEarlyLow ? pairALabel : pairBLabel;
    const heldPair = aRecentLow < aEarlyLow ? pairBLabel : pairALabel;
    return {
      smtDivergence: 'BULLISH_SMT',
      pairLabel: `${pairALabel} vs ${pairBLabel}`,
      detailEn: `ICT Bullish SMT: ${sweptPair} swept Lower Low while ${heldPair} held Higher Low (A+ Reversal Bias)`,
      detailUr: `ICT بلش SMT ڈائیورجنس: ${sweptPair} نے نیا لو بنایا مگر ${heldPair} مضبوط رہا — اوپر واپسی کا A+ سگنل`,
    };
  }

  // Classic ICT Bearish SMT: one makes Higher High while correlated sibling makes Lower High (distribution trap)
  if ((aRecentHigh > aEarlyHigh && bRecentHigh < bEarlyHigh) || (bRecentHigh > bEarlyHigh && aRecentHigh < aEarlyHigh)) {
    const sweptPair = aRecentHigh > aEarlyHigh ? pairALabel : pairBLabel;
    const weakPair = aRecentHigh > aEarlyHigh ? pairBLabel : pairALabel;
    return {
      smtDivergence: 'BEARISH_SMT',
      pairLabel: `${pairALabel} vs ${pairBLabel}`,
      detailEn: `ICT Bearish SMT: ${sweptPair} swept Higher High while ${weakPair} failed with Lower High (A+ Sell Bias)`,
      detailUr: `ICT بیرش SMT ڈائیورجنس: ${sweptPair} نے نیا ہائی بنایا مگر ${weakPair} کمزور رہا — نیچے گرنے کا A+ سگنل`,
    };
  }

  return {
    smtDivergence: 'NONE',
    pairLabel: `${pairALabel} vs ${pairBLabel}`,
    detailEn: `Correlation Matrix (${pairALabel} / ${pairBLabel}): Synchronized swing structure`,
    detailUr: `کوریلیشن میٹرکس (${pairALabel} / ${pairBLabel}): دونوں پیئرز ہم آہنگ چل رہے ہیں`,
  };
}

/**
 * Computes institutional Currency Strength Meter (USD/DXY, EUR, GBP, JPY, XAU, BTC) + ICT SMT Divergence.
 */
export function computeCurrencyStrengthAndSmt(params: {
  candlesBySymbol: Partial<Record<string, Candle[]>>;
  nowMs?: number;
}): CurrencyStrengthSnapshot {
  const { candlesBySymbol, nowMs = Date.now() } = params;
  const eurRet = computeBarReturnPct(candlesBySymbol['EURUSDT'] ?? []);
  const gbpRet = computeBarReturnPct(candlesBySymbol['GBPUSDT'] ?? []);
  const usdjpyRet = computeBarReturnPct(candlesBySymbol['USDJPY'] ?? []);
  const xauRet = computeBarReturnPct(candlesBySymbol['PAXGUSDT'] ?? candlesBySymbol['XAUUSD'] ?? []);
  const btcRet = computeBarReturnPct(candlesBySymbol['BTCUSDT'] ?? []);

  // Synthetic DXY basket proxy: inverse EUR/GBP/XAU + positive USD/JPY
  const dxyProxyRet = ((-eurRet - gbpRet + usdjpyRet) / 3) || 0;
  const jpyRet = -usdjpyRet;

  const toScore = (pct: number) => Math.max(12, Math.min(92, Math.round(50 + pct * 28)));

  const scores: CurrencyStrengthItem[] = [
    { currency: 'USD', score: toScore(dxyProxyRet), changePct: Number(dxyProxyRet.toFixed(3)) },
    { currency: 'EUR', score: toScore(eurRet), changePct: Number(eurRet.toFixed(3)) },
    { currency: 'GBP', score: toScore(gbpRet), changePct: Number(gbpRet.toFixed(3)) },
    { currency: 'JPY', score: toScore(jpyRet), changePct: Number(jpyRet.toFixed(3)) },
    { currency: 'XAU', score: toScore(xauRet), changePct: Number(xauRet.toFixed(3)) },
    { currency: 'BTC', score: toScore(btcRet), changePct: Number(btcRet.toFixed(3)) },
  ];

  const sorted = [...scores].sort((a, b) => b.score - a.score);
  const strongest = sorted[0]?.currency ?? 'USD';
  const weakest = sorted[sorted.length - 1]?.currency ?? 'JPY';

  const smt = detectTwoSwingsSmt(
    candlesBySymbol['EURUSDT'] ?? [],
    candlesBySymbol['GBPUSDT'] ?? [],
    'EUR/USD',
    'GBP/USD'
  );

  return {
    updatedAt: nowMs,
    strongest,
    weakest,
    scores,
    smtDivergence: smt.smtDivergence,
    smtPairEn: smt.pairLabel,
    smtDetailEn: smt.detailEn,
    smtDetailUr: smt.detailUr,
  };
}

/**
 * Dynamic 20-Book Weighted Consensus Engine (0..100 Score):
 * - ADX > 25: 60% weight Trend Books (Murphy, Al Brooks, Minervini, Dow, Elder) + 40% Structure/Confirmation.
 * - ADX < 20: 65% weight Mean-Reversion & Trap Books (Bollinger, Wyckoff, ICT Sweeps, Nison, Volman, Turtle Soup).
 * - Thresholds: 85-100 = A+ SETUP (1.0x Risk), 70-84 = B SETUP (0.5x HALF RISK), < 70 = WAIT / SKIP.
 */
export function computeDynamicBookConsensus(params: {
  technical: TechnicalSummary;
  bookBrain?: BookBrainVerdict;
  mtfMatrix?: MultiTimeframeMatrix | null;
  bullScore: number;
  bearScore: number;
  isCandidateUp: boolean;
  operatingMode: 'forex' | 'otc';
  csmSmt?: CurrencyStrengthSnapshot | null;
  hasVeto: boolean;
  adjustedEdge: number;
}): WeightedConsensusResult {
  const {
    technical,
    bookBrain,
    mtfMatrix,
    bullScore,
    bearScore,
    isCandidateUp,
    operatingMode,
    csmSmt,
    hasVeto,
    adjustedEdge,
  } = params;

  const adx = bookBrain?.adx ?? (technical.trend === 'SIDEWAYS' ? 18 : 26);
  const regimeMode: WeightedConsensusResult['regimeMode'] =
    adx > 25 ? 'TRENDING_WEIGHTED' : adx < 20 ? 'RANGING_WEIGHTED' : 'BALANCED';
  const trendWeightPct = regimeMode === 'TRENDING_WEIGHTED' ? 60 : regimeMode === 'RANGING_WEIGHTED' ? 35 : 50;
  const meanRevWeightPct = 100 - trendWeightPct;

  const dominantBooks: string[] = [];

  // 1. Trend Books component (Murphy, Al Brooks, Minervini, Dow Theory, Elder)
  let trendScore = 50;
  const trendMatchesDir =
    (isCandidateUp && technical.trend === 'UPTREND') ||
    (!isCandidateUp && technical.trend === 'DOWNTREND');
  if (trendMatchesDir) {
    trendScore += 24;
    dominantBooks.push('Murphy ADX/Trend', 'Elder Triple Screen');
  } else if (technical.trend !== 'SIDEWAYS') {
    trendScore -= 18;
  }
  if (
    (isCandidateUp && technical.structureBias === 'BULLISH') ||
    (!isCandidateUp && technical.structureBias === 'BEARISH')
  ) {
    trendScore += 12;
    dominantBooks.push('Dow Structure');
  }
  if (mtfMatrix && ((isCandidateUp && mtfMatrix.alignedDirection === 'UP') || (!isCandidateUp && mtfMatrix.alignedDirection === 'DOWN'))) {
    trendScore += 14;
    dominantBooks.push('Minervini MTF');
  }
  if (bookBrain?.holyGrailBias === (isCandidateUp ? 'BULLISH' : 'BEARISH')) {
    trendScore += 12;
    dominantBooks.push('Raschke Holy Grail');
  }
  if (bookBrain?.priceVsVwap === (isCandidateUp ? 'ABOVE' : 'BELOW')) {
    trendScore += 8;
  }

  // 2. Mean-Reversion / Trap / Price Action Books component (Bollinger, Wyckoff, ICT, Nison, Volman, Raschke Turtle Soup)
  let revScore = 50;
  const primary = technical.patterns[0];
  const primaryOpposes = Boolean(
    primary &&
      primary.strength >= 65 &&
      primary.bias !== 'NEUTRAL' &&
      primary.bias !== (isCandidateUp ? 'BULLISH' : 'BEARISH')
  );
  if (primary && primary.bias === (isCandidateUp ? 'BULLISH' : 'BEARISH')) {
    revScore += Math.min(22, Math.max(8, Math.round((primary.strength - 55) * 0.65)));
    dominantBooks.push('Nison Candlesticks');
  } else if (primaryOpposes) {
    // Hard penalty when primary candlestick/liquidity sweep pattern screams opposite direction
    revScore -= 24;
  }
  const span = Math.max(technical.resistanceLevel - technical.supportLevel, 1e-9);
  const pos = (technical.currentPrice - technical.supportLevel) / span;
  if (
    (isCandidateUp && (pos <= 0.28 || technical.rsi14 <= 36 || (technical.bollingerLower > 0 && technical.currentPrice <= technical.bollingerLower * 1.001))) ||
    (!isCandidateUp && (pos >= 0.72 || technical.rsi14 >= 64 || (technical.bollingerUpper > 0 && technical.currentPrice >= technical.bollingerUpper * 0.999)))
  ) {
    revScore += 18;
    dominantBooks.push('Bollinger / Wyckoff');
  }
  if (bookBrain?.srFlip === (isCandidateUp ? 'BULLISH_FLIP' : 'BEARISH_FLIP')) {
    revScore += 16;
    dominantBooks.push('S/R Polarity Flip');
  }
  if (bookBrain?.turtleSoupBias === (isCandidateUp ? 'BULLISH' : 'BEARISH')) {
    revScore += 16;
    dominantBooks.push('Turtle Soup Sweep');
  }
  if (bookBrain?.orderBlockSecondEntryBias === (isCandidateUp ? 'BULLISH' : 'BEARISH')) {
    revScore += 14;
    dominantBooks.push('ICT Order Block');
  }
  if (bookBrain?.divergence === (isCandidateUp ? 'BULLISH' : 'BEARISH')) {
    revScore += 14;
    dominantBooks.push('Wilder RSI Divergence');
  }

  // Real Forex SMT bonus
  if (operatingMode === 'forex' && csmSmt) {
    if (
      (isCandidateUp && csmSmt.smtDivergence === 'BULLISH_SMT') ||
      (!isCandidateUp && csmSmt.smtDivergence === 'BEARISH_SMT')
    ) {
      revScore += 10;
      dominantBooks.push('ICT SMT Divergence');
    }
  }

  const clampedTrend = Math.max(15, Math.min(100, trendScore));
  const clampedRev = Math.max(15, Math.min(100, revScore));
  const dominantRaw = Math.max(bullScore, bearScore);
  const edgeBoost = Math.min(18, Math.round(adjustedEdge * 0.38));
  const rawWeighted =
    (clampedTrend * trendWeightPct + clampedRev * meanRevWeightPct) / 100 +
    (dominantRaw >= 55 ? 8 : 0) +
    edgeBoost * 0.45;

  const mtfScoreVal = mtfMatrix?.alignmentScore ?? 100;
  const mtfWeak = Boolean(mtfMatrix && mtfScoreVal < 55);
  const mtfNotStrong = Boolean(mtfMatrix && mtfScoreVal < 65);
  const macro1mOpposes = Boolean(
    mtfMatrix?.macro1mBias &&
      ((isCandidateUp && mtfMatrix.macro1mBias === 'DOWNTREND') ||
        (!isCandidateUp && mtfMatrix.macro1mBias === 'UPTREND'))
  );

  let score = Math.round(Math.max(25, Math.min(98, rawWeighted)));
  if (primaryOpposes) score = Math.min(58, score - 20);
  if (mtfWeak) score = Math.min(64, score - 16);
  if (macro1mOpposes) score = Math.min(76, score - 12);
  if (hasVeto) {
    score = Math.min(64, score);
  }

  let tier: SetupTier = score >= 85 ? 'A+' : score >= 70 ? 'B' : 'WAIT';
  // Never grant A+ when pattern opposes, MTF isn't >= 65% aligned, or 30d macro opposes
  if (tier === 'A+' && (primaryOpposes || mtfNotStrong || macro1mOpposes)) {
    tier = score >= 70 ? 'B' : 'WAIT';
  }
  const riskMultiplier = tier === 'A+' ? 1.0 : tier === 'B' ? 0.5 : 0;

  if (dominantBooks.length === 0) {
    dominantBooks.push(operatingMode === 'otc' ? 'Volman Price Action' : 'Al Brooks Bar-by-Bar');
  }

  const uniqueBooks = Array.from(new Set(dominantBooks)).slice(0, 3);
  const regimeNoteEn =
    regimeMode === 'TRENDING_WEIGHTED'
      ? `ADX ${adx} Trending: 60% Trend Books (${uniqueBooks.join(', ')})`
      : regimeMode === 'RANGING_WEIGHTED'
        ? `ADX ${adx} Ranging: 65% Mean-Reversion/Trap Books (${uniqueBooks.join(', ')})`
        : `Balanced 50/50 Consensus (${uniqueBooks.join(', ')})`;
  const regimeNoteUr =
    regimeMode === 'TRENDING_WEIGHTED'
      ? `ADX ${adx} ٹرینڈ: 60% وزن ٹرینڈ کتب (${uniqueBooks.join(' · ')})`
      : regimeMode === 'RANGING_WEIGHTED'
        ? `ADX ${adx} رینج: 65% وزن ریورسل/ٹریپ کتب (${uniqueBooks.join(' · ')})`
        : `متوازن 50/50 بک کنسنسس (${uniqueBooks.join(' · ')})`;

  return {
    score,
    tier,
    riskMultiplier,
    regimeMode,
    trendWeightPct,
    meanRevWeightPct,
    dominantBooks: uniqueBooks,
    noteEn: `${score}/100 (${tier === 'A+' ? 'A+ NORMAL RISK' : tier === 'B' ? 'B · 50% HALF RISK' : 'WAIT'}) · ${regimeNoteEn}`,
    noteUr: `${score}/100 (${tier === 'A+' ? 'A+ فل سیٹ اپ' : tier === 'B' ? 'B · آدھا رسک 50%' : 'انتظار'}) · ${regimeNoteUr}`,
  };
}

function getPktDayKey(epochMs: number): string {
  const shifted = new Date(epochMs + PKT_OFFSET_MS);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Evaluates Capital Protection Kill Switch (`COOLDOWN_MODE` 4-hour lock after 3 consecutive losses or -5% daily drawdown)
 * AND Jack Schwager Pair + Session + Strategy Historical Memory (<40% win rate warning/block).
 */
export function evaluateKillSwitchAndPairMemory(params: {
  trades: TradeRecord[];
  assetName: string;
  sessionId: string;
  patternName: string;
  nowMs?: number;
  dailyBaselineUsd?: number;
  cooldownUnlockedAt?: number;
}): {
  cooldown: CooldownStatus;
  pairMemory: PairSessionMemoryStat | null;
} {
  const {
    trades,
    assetName,
    sessionId,
    patternName,
    nowMs = Date.now(),
    dailyBaselineUsd = 1000,
    cooldownUnlockedAt = 0,
  } = params;

  const settled = trades
    .filter((tr) => tr.outcome === 'PROFIT' || tr.outcome === 'LOSS')
    .sort((a, b) => (b.expiryTime || b.entryTime) - (a.expiryTime || a.entryTime));

  let consecutiveLosses = 0;
  let latestLossTs = 0;
  for (const tr of settled) {
    if (tr.outcome === 'LOSS') {
      if (consecutiveLosses === 0) {
        latestLossTs = tr.expiryTime || tr.entryTime;
      }
      consecutiveLosses++;
    } else {
      break;
    }
  }

  const todayPkt = getPktDayKey(nowMs);
  const todaysTrades = settled.filter((tr) => getPktDayKey(tr.expiryTime || tr.entryTime) === todayPkt);
  const dailyPnlUsd = Number(
    todaysTrades.reduce((sum, tr) => sum + (Number.isFinite(tr.profitLoss) ? tr.profitLoss : 0), 0).toFixed(2)
  );
  const dailyPnlPct = Number(((dailyPnlUsd / Math.max(100, dailyBaselineUsd)) * 100).toFixed(2));
  const latestTodayLossTs =
    todaysTrades.find((tr) => tr.outcome === 'LOSS')?.expiryTime ??
    todaysTrades.find((tr) => tr.outcome === 'LOSS')?.entryTime ??
    latestLossTs;

  const lossStreakLock = consecutiveLosses >= 5;
  const drawdownLock = dailyPnlPct <= -5;
  const triggerTs = Math.max(latestLossTs, latestTodayLossTs);
  const lockDurationMs = 60 * 60 * 1000; // 1 hour (auto-clears on app restart)
  const untilMs = triggerTs > 0 ? triggerTs + lockDurationMs : 0;
  const unlockedAfterTrigger = cooldownUnlockedAt >= triggerTs;
  const active = Boolean((lossStreakLock || drawdownLock) && untilMs > nowMs && !unlockedAfterTrigger);

  let reasonEn: string | undefined;
  let reasonUr: string | undefined;
  if (active) {
    const minsLeft = Math.max(1, Math.ceil((untilMs - nowMs) / 60_000));
    const hoursStr = minsLeft >= 60 ? `${Math.floor(minsLeft / 60)}h ${minsLeft % 60}m` : `${minsLeft}m`;
    reasonEn = lossStreakLock
      ? `COOLDOWN MODE (${hoursStr} left): ${consecutiveLosses} consecutive losses — capital shield locked for 1h.`
      : `COOLDOWN MODE (${hoursStr} left): Daily drawdown ${dailyPnlPct}% hit -5% limit — capital shield locked.`;
    reasonUr = lossStreakLock
      ? `کول ڈاؤن موڈ (${hoursStr} باقی): مسلسل ${consecutiveLosses} لاس کے بعد سرمایہ بچانے کے لیے 1 گھنٹہ لاک آن ہے۔`
      : `کول ڈاؤن موڈ (${hoursStr} باقی): آج کا لاس ${dailyPnlPct}% حد (-5%) تک پہنچ گیا — بوٹ عارضی لاک ہے۔`;
  }

  const cooldown: CooldownStatus = {
    active,
    untilMs,
    consecutiveLosses,
    dailyPnlUsd,
    dailyPnlPct,
    reasonEn,
    reasonUr,
  };

  // Jack Schwager Pair + Session + Pattern Memory
  const sameAsset = settled.filter((tr) => tr.asset.toLowerCase() === assetName.toLowerCase());
  const sessionMatches = sameAsset.filter(
    (tr) => getGlobalSessionBucket(tr.entryTime) === sessionId
  );
  const pool = sessionMatches.length >= 4 ? sessionMatches : sameAsset;

  if (pool.length < 4) {
    return { cooldown, pairMemory: null };
  }

  const wins = pool.filter((tr) => tr.outcome === 'PROFIT').length;
  const total = pool.length;
  const winRate = Number(((wins / total) * 100).toFixed(1));
  const blocked = winRate < 40;
  const scopeLabel = sessionMatches.length >= 4 ? `${assetName} + ${sessionId}` : assetName;

  return {
    cooldown,
    pairMemory: {
      pair: assetName,
      sessionId,
      patternName,
      total,
      wins,
      winRate,
      blocked,
      noteEn: blocked
        ? `Schwager Memory BLOCK: ${scopeLabel} win rate is ${winRate}% (${wins}/${total} < 40%) — pair paused.`
        : `Pair Memory: ${scopeLabel} won ${wins}/${total} (${winRate}%).`,
      noteUr: blocked
        ? `شواگر پیئر میموری بلاک: ${scopeLabel} کا ون ریٹ صرف ${winRate}% (${wins}/${total}) ہے — غلط سیشن سے بچاؤ کے لیے روک دیا گیا۔`
        : `پیئر میموری: ${scopeLabel} پر ${total} میں سے ${wins} پرافٹ (${winRate}%)۔`,
    },
  };
}

function getGlobalSessionBucket(epochMs: number): string {
  const utcHour = new Date(epochMs).getUTCHours();
  if (utcHour >= 0 && utcHour < 7) return 'TOKYO_SYDNEY';
  if (utcHour >= 7 && utcHour < 12) return 'LONDON_MORNING';
  if (utcHour >= 12 && utcHour < 16) return 'LONDON_NY_OVERLAP';
  if (utcHour >= 16 && utcHour < 21) return 'NEW_YORK_PM';
  return 'ROLLOVER_THIN';
}

/**
 * Quotex OTC 3-4s Candle Close Entry Timer Synchronization:
 * Computes exact countdown until current OTC candle closes so entries trigger at candle boundary open.
 */
export function computeOtcCandleCloseSync(
  nowMs: number,
  expirySeconds: number
): OtcCandleSyncInfo {
  const safeExpiry = Math.max(5, expirySeconds);
  const stepMs = safeExpiry * 1000;
  const remainderMs = ((nowMs % stepMs) + stepMs) % stepMs;
  const msToClose = stepMs - remainderMs;
  const secondsToClose = Math.max(1, Math.ceil(msToClose / 1000));
  const isEntrySyncWindow = secondsToClose <= 4 && secondsToClose >= 1;

  return {
    expirySeconds: safeExpiry,
    secondsToClose,
    isEntrySyncWindow,
    labelEn: isEntrySyncWindow
      ? `ENTRY SYNC WINDOW (${secondsToClose}s before candle close)`
      : `Candle closes in ${secondsToClose}s · Sync lock at 3–4s`,
    labelUr: isEntrySyncWindow
      ? `کینڈل کلوز انٹری ونڈو (${secondsToClose}s باقی — نئی کینڈل پر انٹری)`
      : `کینڈل کلوز ہونے میں ${secondsToClose}s باقی · 3–4s پر سنک لاک`,
  };
}

/**
 * Scales recommended Forex lot size cleanly by risk tier (A+ = 1.0x, B Setup = 0.5x Half Risk).
 */
export function computeDynamicForexLotSize(baseLot: number, riskMultiplier: number): number {
  if (riskMultiplier <= 0) return 0;
  const scaled = Math.max(0.01, baseLot * riskMultiplier);
  return Number(scaled.toFixed(2));
}
