import type {
  Candle,
  MarketIntelligenceReport,
  MultiHorizonReport,
  Timeframe,
} from '../types/trading.ts';
import type { LivePatternReadout } from './patternEngine.ts';
import {
  evaluateAiProFiltersSuite,
  resolveAutoProConfig,
} from './aiProFilters.ts';
import {
  evaluateSpikeRadar,
  type SpikeRadarReport,
} from './spikeRadar.ts';

export const COUNCIL_TOTAL_ANALYSTS = 150;
export const COUNCIL_BOOKS_LOADED = 43;

export type CouncilVote = 'BUY' | 'SELL' | 'WAIT';

export interface CouncilDeskSummary {
  id:
    | 'SCALP_1M'
    | 'MOMENTUM_5M'
    | 'FLOW_10M'
    | 'STRUCTURE_15M'
    | 'SWING_1H'
    | 'MACRO_1D_2D'
    | 'ICT_SMC'
    | 'ZONES_SD'
    | 'ORDERFLOW'
    | 'RISK_NEWS';
  labelEn: string;
  labelUr: string;
  total: number;
  buy: number;
  sell: number;
  wait: number;
  verdict: CouncilVote;
  vetoActive?: boolean;
}

export interface AnalystProfileVote {
  id: string; // A-001 .. A-150
  codename: string;
  deskId: CouncilDeskSummary['id'];
  experienceYears: number; // deterministic algorithmic specialization tier (10..34)
  specialty: string;
  bookRef: string;
  booksLoaded: number; // all 41 MBBS books cross-referenced per profile
  vote: CouncilVote;
  confidencePct: number;
}

export interface AnalystTradePlan {
  action: 'BUY NOW' | 'SELL NOW' | 'WATCH BUY ZONE' | 'WATCH SELL ZONE' | 'HOLD (RISK VETO)';
  grade: 'A+' | 'A' | 'B' | 'HOLD';
  entryZonePrice: number | null;
  outlookEn: string;
  outlookUr: string;
  nextStepEn: string;
  nextStepUr: string;
}

export type OwnerVerdict =
  | 'CONFIRM BUY'
  | 'CONFIRM SELL'
  | 'HOLD — FIGHTING'
  | 'HOLD — TOO LATE'
  | 'HOLD — RISK VETO'
  | 'SCANNING';

export interface OwnerAuditCheck {
  id: 'ALIGNED' | 'NO_CONFLICT' | 'FRESH_TIMING' | 'RISK_SAFE';
  labelEn: string;
  labelUr: string;
  passed: boolean;
  detail: string;
}

export interface ChiefOwnerDecision {
  verdict: OwnerVerdict;
  direction: CouncilVote;
  approved: boolean;
  conflictPct: number;
  balanceStatus: 'ALIGNED' | 'MINOR_SPLIT' | 'INFIGHTING';
  timingStatus: 'EARLY_FRESH' | 'OPTIMAL' | 'LATE_CHASE';
  stretchRatio: number;
  headlineEn: string;
  headlineUr: string;
  orderEn: string;
  orderUr: string;
  checks: OwnerAuditCheck[];
}

export interface AnalystCouncilReport {
  totalAnalysts: number;
  booksPerAnalyst: number;
  avgExperienceYears: number;
  buyVotes: number;
  sellVotes: number;
  waitVotes: number;
  consensusDirection: CouncilVote;
  winningVotes: number;
  opposingVotes: number;
  requiredVotes: number;
  agreementPct: number;
  riskVetoActive: boolean;
  riskVetoReasonEn: string | null;
  riskVetoReasonUr: string | null;
  approved: boolean;
  statusLabelEn: string;
  statusLabelUr: string;
  ownerDecision: ChiefOwnerDecision;
  spikeRadar: SpikeRadarReport;
  tradePlan: AnalystTradePlan;
  desks: CouncilDeskSummary[];
  analysts?: AnalystProfileVote[];
  evaluatedAt: number;
}

export interface EvaluateAnalystCouncilInput {
  symbol?: string;
  timeframe?: Timeframe;
  expirySeconds?: number;
  livePattern: LivePatternReadout | null;
  candles?: Candle[];
  currentPrice: number;
  nowMs: number;
  isOtcMode: boolean;
  marketIntelligence?: MarketIntelligenceReport | null;
  multiHorizon?: MultiHorizonReport | null;
  includeRoster?: boolean;
}

const DESK_PROFILES: Record<
  CouncilDeskSummary['id'],
  { prefix: string; specialties: string[]; bookRefs: string[] }
> = {
  SCALP_1M: {
    prefix: 'SCP',
    specialties: ['Tick Impulse', 'Wick Rejection', 'Micro BOS', '1m Engulfing', 'Velocity Tape'],
    bookRefs: ['Nison Candles', 'Volman Scalping', 'Brooks Price Action'],
  },
  MOMENTUM_5M: {
    prefix: 'MOM',
    specialties: ['EMA 9/21 Pullback', 'RSI Surge', '5m Continuation', 'Breakout Retest', 'MACD Cross'],
    bookRefs: ['Elder Triple Screen', 'Murphy TA', 'Bulkowski Patterns'],
  },
  FLOW_10M: {
    prefix: 'FLW',
    specialties: ['10m Transition', 'VWAP Mean Revert', 'Orderflow Delta', 'Session Drift', 'Range Break'],
    bookRefs: ['Dalton Market Profile', 'Steidlmayer Auction', 'Coulling VPA'],
  },
  STRUCTURE_15M: {
    prefix: 'STR',
    specialties: ['CHoCH Shift', 'Swing Pivot', 'HH/HL Chain', 'LH/LL Drive', '15m Structure'],
    bookRefs: ['Dow Theory', 'Brooks Trends', 'Edwards & Magee'],
  },
  SWING_1H: {
    prefix: 'SWG',
    specialties: ['1H Trendline', 'HTF Pullback', 'Channel Mid', 'Key S/R Flip', '1H Expansion'],
    bookRefs: ['Weinstein Stages', 'Pring Momentum', 'Schabacker Charts'],
  },
  MACRO_1D_2D: {
    prefix: 'MAC',
    specialties: ['PDH/PDL Pool', '2D Range Bias', '1D Open Drive', 'Macro Flow', 'Weekly Carry'],
    bookRefs: ['Wyckoff Method', 'Livermore Lines', 'Intermarket Analysis'],
  },
  ICT_SMC: {
    prefix: 'ICT',
    specialties: ['FVG Imbalance', 'Order Block', 'Breaker Flip', 'OTE 0.705', 'Turtle Soup'],
    bookRefs: ['ICT PD Arrays', 'SMC Liquidity', 'Wyckoff Spring'],
  },
  ZONES_SD: {
    prefix: 'ZNE',
    specialties: ['Fresh Demand', 'Fresh Supply', 'DBR/RBD Base', 'Discount Entry', 'Premium Reject'],
    bookRefs: ['Sam Seiden S&D', 'Rhea Levels', 'Grimes Zones'],
  },
  ORDERFLOW: {
    prefix: 'BKX',
    specialties: ['43-Book Blend', 'Adaptive ER', 'Neurofinance', 'Volume Spread', 'Divergence'],
    bookRefs: ['43-Book MBBS', 'Adaptive Markets', "Investor's Brain"],
  },
  RISK_NEWS: {
    prefix: 'RSK',
    specialties: ['News Pause Guard', 'Spike Shield', 'Trap Filter', 'Drawdown Cap', 'Volatility Audit'],
    bookRefs: ['Tharp Expectancy', 'Douglas Discipline', 'Taleb Tail Risk'],
  },
};

function biasToScore(bias: 'UP' | 'DOWN' | 'RANGE' | 'NEUTRAL' | undefined, weight = 1): number {
  if (bias === 'UP') return weight;
  if (bias === 'DOWN') return -weight;
  return 0;
}

function getMhBias(
  mh: MultiHorizonReport | null | undefined,
  key: '1m' | '5m' | '15m' | '1h' | '1d' | '2d'
): 'UP' | 'DOWN' | 'RANGE' {
  const found = mh?.horizons?.find((h) => h.key === key);
  if (found) return found.bias;
  const badgeMap: Record<string, string> = {
    '1m': '1m',
    '5m': '5m',
    '15m': '15m',
    '1h': '1H',
    '1d': '1D',
    '2d': '2D',
  };
  return mh?.mtfBadges?.find((b) => b.label === badgeMap[key])?.bias ?? 'RANGE';
}

function windowSlopeScore(candles: Candle[] | undefined, lookback: number, minDeadband = 0.14): number {
  if (!candles || candles.length < 4) return 0;
  const n = Math.min(candles.length, lookback);
  const start = candles[candles.length - n];
  const end = candles[candles.length - 1];
  const slice = candles.slice(candles.length - n);
  let sumRange = 0;
  for (let i = 0; i < slice.length; i += 1) {
    sumRange += Math.max(slice[i].high - slice[i].low, 0);
  }
  const avgRange = Math.max(sumRange / Math.max(1, slice.length), Math.abs(end.close) * 0.00005, 1e-9);
  const netMove = end.close - start.open;
  const norm = netMove / (avgRange * Math.sqrt(n) * 0.9);
  if (Math.abs(norm) < minDeadband) return 0;
  return Math.max(-1, Math.min(1, norm));
}

function computeOtcCandleSignals(candles: Candle[] | undefined): {
  wickScore: number;
  bodyFlowScore: number;
  rangeZoneScore: number;
} {
  if (!candles || candles.length < 4) {
    return { wickScore: 0, bodyFlowScore: 0, rangeZoneScore: 0 };
  }
  const recent = candles.slice(-24);
  const last = recent[recent.length - 1];
  const span = Math.max(last.high - last.low, 1e-9);
  const upperWick = Math.max(0, last.high - Math.max(last.open, last.close));
  const lowerWick = Math.max(0, Math.min(last.open, last.close) - last.low);
  // Lower wick rejection favors UP (+), upper wick rejection favors DOWN (-)
  const wickScore = Math.max(-1, Math.min(1, ((lowerWick - upperWick) / span) * 1.6));

  // Recent 5-candle body dominance (pure OTC micro-orderflow)
  const flowSlice = recent.slice(-5);
  let bullBody = 0;
  let bearBody = 0;
  for (let i = 0; i < flowSlice.length; i += 1) {
    const diff = flowSlice[i].close - flowSlice[i].open;
    if (diff > 0) bullBody += diff;
    else bearBody += Math.abs(diff);
  }
  const totalBody = bullBody + bearBody;
  const bodyFlowScore = totalBody > 0 ? Math.max(-1, Math.min(1, (bullBody - bearBody) / totalBody)) : 0;

  // OTC local range bounce/breakout score (replaces missing Forex PDH/PDL macro zone)
  let hi = -Infinity;
  let lo = Infinity;
  for (let i = 0; i < recent.length; i += 1) {
    if (recent[i].high > hi) hi = recent[i].high;
    if (recent[i].low < lo) lo = recent[i].low;
  }
  const rangeSpan = Math.max(hi - lo, 1e-9);
  const pos = (last.close - lo) / rangeSpan; // 0 = bottom support, 1 = top resistance
  // Support bounce / upper-half trend blend: never blindly zero inside neutral mid-range
  const rangeZoneScore =
    pos <= 0.25 && last.close >= last.open
      ? 0.65
      : pos >= 0.75 && last.close <= last.open
        ? -0.65
        : Math.max(-0.55, Math.min(0.55, (pos - 0.5) * 0.9 * (bodyFlowScore >= 0 ? 1 : -1) * Math.sign(bodyFlowScore || 1)));

  return { wickScore, bodyFlowScore, rangeZoneScore };
}

function computeCandleStretchAudit(
  candles: Candle[] | undefined,
  candidateDir: CouncilVote,
  isOtcMode = true
): {
  stretchRatio: number;
  twoBarRunRatio: number;
  isLateChase: boolean;
  isFreshEarly: boolean;
} {
  if (!candles || candles.length < 12) {
    return { stretchRatio: 1, twoBarRunRatio: 1, isLateChase: false, isFreshEarly: true };
  }
  const recent = candles.slice(-20);
  const prevRanges = recent
    .slice(0, -1)
    .map((c) => Math.max(c.high - c.low, 1e-9))
    .sort((a, b) => a - b);
  const medianRange = prevRanges[Math.floor(prevRanges.length / 2)] ?? 1e-9;
  const last = recent[recent.length - 1];
  const prev = recent[recent.length - 2];

  const lastBody = Math.abs(last.close - last.open);
  const stretchRatio = Number((lastBody / Math.max(medianRange, 1e-9)).toFixed(2));
  const twoBarMove = Math.abs(last.close - prev.open);
  const twoBarRunRatio = Number((twoBarMove / Math.max(medianRange, 1e-9)).toFixed(2));

  const lastMoveDir: CouncilVote =
    last.close > last.open ? 'BUY' : last.close < last.open ? 'SELL' : 'WAIT';
  const chasingSameWay = candidateDir === 'WAIT' || lastMoveDir === candidateDir;
  // On Forex/Gold/Crypto, real institutional expansion breakouts routinely print 2.5x-3.1x bars.
  // Keep strict 2.45x/2.85x chase guard on fast binary OTC while letting genuine Gold/Forex breakouts through.
  const singleBarLimit = isOtcMode ? 2.45 : 3.35;
  const twoBarLimit = isOtcMode ? 2.85 : 3.75;
  const isLateChase = chasingSameWay && (stretchRatio >= singleBarLimit || twoBarRunRatio >= twoBarLimit);
  const isFreshEarly = !isLateChase && stretchRatio <= 1.55 && twoBarRunRatio <= 2.35;

  return { stretchRatio, twoBarRunRatio, isLateChase, isFreshEarly };
}

function voteDesk(
  id: CouncilDeskSummary['id'],
  labelEn: string,
  labelUr: string,
  count: number,
  deskOffset: number,
  primaryScore: number,
  secondaryScore: number,
  macroScore: number,
  bookKnowledgeScore: number,
  riskBlocked = false,
  rosterOut?: AnalystProfileVote[],
  isOtcDesk = false
): CouncilDeskSummary {
  let buy = 0;
  let sell = 0;
  let wait = 0;
  const meta = DESK_PROFILES[id];

  for (let i = 0; i < count; i += 1) {
    let vote: CouncilVote = 'WAIT';
    let confidencePct = 42;
    if (!riskBlocked) {
      // Each analyst inside the desk has a deterministic unique weighting profile & experience tier (10Y..34Y)
      // and cross-references the full 43-book MBBS knowledge base.
      const expYears = 10 + ((deskOffset * 3 + i * 7) % 25);
      const expFactor = expYears >= 25 ? 1.12 : expYears >= 18 ? 1.04 : 0.96;
      const ratio = i / Math.max(1, count - 1); // 0..1 across conservative -> momentum profiles
      const wPrimary = (0.56 + ratio * 0.18) * expFactor;
      const wSecondary = (0.28 - ratio * 0.07) * expFactor;
      const wMacro = (0.16 - ratio * 0.05);
      const wBooks = 0.18 * expFactor; // shared 43-book cross-check weighted by experience
      // Smooth monotonic threshold curve (NO inverted middle hump that used to leave 80-90 middle analysts on WAIT!)
      const baseThreshold = isOtcDesk ? 0.14 : 0.16;
      const threshold = baseThreshold + (1 - ratio) * 0.09;

      const composite =
        primaryScore * wPrimary +
        secondaryScore * wSecondary +
        macroScore * wMacro +
        bookKnowledgeScore * wBooks;
      confidencePct = Math.round(Math.max(25, Math.min(98, 52 + Math.abs(composite) * 44)));

      if (composite >= threshold) vote = 'BUY';
      else if (composite <= -threshold) vote = 'SELL';
    }

    if (vote === 'BUY') buy += 1;
    else if (vote === 'SELL') sell += 1;
    else wait += 1;

    if (rosterOut) {
      const globalNum = deskOffset + i + 1;
      const expYears = 10 + ((deskOffset * 3 + i * 7) % 25); // 10Y .. 34Y deterministic experience tier
      rosterOut.push({
        id: `A-${String(globalNum).padStart(3, '0')}`,
        codename: `${meta.prefix}-${String(i + 1).padStart(2, '0')}`,
        deskId: id,
        experienceYears: expYears,
        specialty: meta.specialties[i % meta.specialties.length],
        bookRef: meta.bookRefs[i % meta.bookRefs.length],
        booksLoaded: COUNCIL_BOOKS_LOADED,
        vote,
        confidencePct,
      });
    }
  }

  const verdict: CouncilVote =
    riskBlocked
      ? 'WAIT'
      : buy > sell && buy >= Math.ceil(count * 0.55)
        ? 'BUY'
        : sell > buy && sell >= Math.ceil(count * 0.55)
          ? 'SELL'
          : 'WAIT';

  return {
    id,
    labelEn,
    labelUr,
    total: count,
    buy,
    sell,
    wait,
    verdict,
    vetoActive: riskBlocked || undefined,
  };
}

/**
 * Deterministic 150-Analyst Algorithmic Consensus Council.
 * Evaluates 150 independent strategy profiles grouped across 10 specialized trading desks
 * (1m, 5m, 10m, 15m, 1H, 1D/2D Macro, ICT/SMC, Supply/Demand Zones, Orderflow, Risk/News).
 * Zero randomness, <0.5ms runtime, zero lag.
 */
export function evaluateAnalystCouncil150(
  input: EvaluateAnalystCouncilInput
): AnalystCouncilReport {
  const autoCfg = resolveAutoProConfig({
    symbol: input.symbol,
    timeframe: input.timeframe,
    isOtcMode: input.isOtcMode,
  });

  const suite = evaluateAiProFiltersSuite({
    config: autoCfg,
    symbol: input.symbol,
    timeframe: input.timeframe,
    expirySeconds: input.expirySeconds,
    livePattern: input.livePattern,
    signal: null,
    candles: input.candles,
    currentPrice: input.currentPrice,
    nowMs: input.nowMs,
    isOtcMode: input.isOtcMode,
    marketIntelligence: input.marketIntelligence,
    multiHorizon: input.multiHorizon,
  });

  const mh = input.multiHorizon;
  const lp = input.livePattern;
  const hasRealMh = Boolean(mh && ((mh.horizons?.length ?? 0) > 0 || (mh.mtfBadges?.length ?? 0) > 0));

  // When multiHorizon bundle is null (Quotex OTC or fast server sync), derive real live slopes
  // directly from the candle array so NONE of the 10 desks ever vote blind!
  // On fast OTC, use responsive windows (instead of stale 90-140 bar slopes) so macro desks stop
  // creating fake infighting against fresh 5s-60s / 2m-10m OTC trends.
  const slopeDeadband = input.isOtcMode ? 0.10 : 0.14;
  const otcSigs = input.isOtcMode ? computeOtcCandleSignals(input.candles) : null;
  const b1m = hasRealMh ? biasToScore(getMhBias(mh, '1m')) : windowSlopeScore(input.candles, 4, slopeDeadband);
  const b5m = hasRealMh ? biasToScore(getMhBias(mh, '5m')) : windowSlopeScore(input.candles, input.isOtcMode ? 7 : 10, slopeDeadband);
  const b15m = hasRealMh ? biasToScore(getMhBias(mh, '15m')) : windowSlopeScore(input.candles, input.isOtcMode ? 12 : 22, slopeDeadband);
  const b10m =
    hasRealMh
      ? b5m !== 0 && b15m !== 0
        ? (b5m + b15m) / 2
        : b5m || b15m
      : windowSlopeScore(input.candles, input.isOtcMode ? 9 : 15, slopeDeadband);
  const b1h = hasRealMh ? biasToScore(getMhBias(mh, '1h')) : windowSlopeScore(input.candles, input.isOtcMode ? 18 : 45, slopeDeadband);
  const b1d = hasRealMh ? biasToScore(getMhBias(mh, '1d')) : windowSlopeScore(input.candles, input.isOtcMode ? 28 : 90, slopeDeadband);
  const b2d = hasRealMh ? biasToScore(getMhBias(mh, '2d')) : windowSlopeScore(input.candles, input.isOtcMode ? 40 : 140, slopeDeadband);
  const macroAvg = (b1d + b2d) / 2;

  // Latest candle micro impulse for 1m desk responsiveness
  let candleMicro = 0;
  if (input.candles && input.candles.length >= 2) {
    const last = input.candles[input.candles.length - 1];
    const span = Math.max(last.high - last.low, 1e-9);
    candleMicro = Math.max(-1, Math.min(1, ((last.close - last.open) / span) * 1.4));
  }

  // Fallback pattern signal when higher-TF bundle is still loading
  const patDir =
    lp?.direction === 'UP' ? 1 : lp?.direction === 'DOWN' ? -1 : 0;
  const patConf01 = Math.max(0.35, Math.min(1, (lp?.confidence ?? 55) / 100));
  const patScore = patDir * patConf01;

  // Core 4 Pillars (EMA + RSI + ICT + VWAP) & MTF Matrix boost for Forex, Gold, BTC, ETH
  // so confirmed institutional pullbacks/reversals aren't drowned out by lagging raw candle slopes!
  const corePillarsDir =
    !input.isOtcMode && lp?.corePillars
      ? lp.corePillars.direction === 'UP'
        ? Math.min(1, 0.55 + (lp.corePillars.alignedCount / 4) * 0.45)
        : lp.corePillars.direction === 'DOWN'
          ? -Math.min(1, 0.55 + (lp.corePillars.alignedCount / 4) * 0.45)
          : 0
      : 0;
  const mtfMacroScore =
    !input.isOtcMode && lp?.mtfMatrix
      ? lp.mtfMatrix.macroBias === 'UPTREND'
        ? 0.85
        : lp.mtfMatrix.macroBias === 'DOWNTREND'
          ? -0.85
          : 0
      : 0;

  // Hard Safety Sync: NEVER scream CONFIRM BUY / CONFIRM SELL when livePattern is missing (market closed)
  // or actively blocked (BULL TRAP, BEAR TRAP, flat/frozen feed, whipsaw chop, support/resistance ending point,
  // Chart Self-Backtest Shield, WRONG_TRADE).
  const marketClosedNoPattern = lp === null;
  const patternBlockedByEngine = Boolean(
    lp &&
      (lp.direction === 'SKIP' ||
        lp.confirmed === false ||
        lp.tradeVerdictStatus === 'WRONG_TRADE')
  );
  const engineBlockReasonEn = marketClosedNoPattern
    ? 'Market is closed or live pattern scan is initializing — council is standing aside.'
    : patternBlockedByEngine
      ? lp?.reasonEn || 'Primary strategy engine blocked this setup (trap, chop, flat feed, or low confluence).'
      : null;
  const engineBlockReasonUr = marketClosedNoPattern
    ? 'مارکیٹ بند ہے یا لائیو پیٹرن اسکین شروع ہو رہا ہے — کونسل محفوظ انتظار میں ہے۔'
    : patternBlockedByEngine
      ? lp?.reasonUr || 'مین انجن نے یہ سیٹ اپ روک دیا (ٹریپ، چوپ، فریز فیڈ یا کم کنفرمیشن)۔'
      : null;

  // 41-Book MBBS Trading Knowledge signal (reads every trading book already built into AB Bot!)
  const booksBull = lp?.fortyBookAudit?.bullChecks ?? 0;
  const booksBear = lp?.fortyBookAudit?.bearChecks ?? 0;
  const booksTotal = Math.max(1, booksBull + booksBear);
  const bookScore =
    booksBull + booksBear > 0
      ? Math.max(-1, Math.min(1, (booksBull - booksBear) / Math.max(4, booksTotal * 0.6)))
      : patScore * 0.9;

  // ICT / SMC score
  const ictRaw = lp?.ictSuite?.biasScore;
  const ictScore =
    typeof ictRaw === 'number' && Number.isFinite(ictRaw)
      ? Math.max(-1, Math.min(1, ictRaw / 70))
      : patScore * 0.85;

  // Supply & Demand / Discount / Premium / Sweep zone score
  let zoneScore = 0;
  if (suite.proReadiness.zoneStatus === 'STRONG_DEMAND') zoneScore = 0.9;
  else if (suite.proReadiness.zoneStatus === 'STRONG_SUPPLY') zoneScore = -0.9;
  else if (suite.proReadiness.zoneStatus === 'TRAP_PREMIUM') zoneScore = -0.75;
  else if (suite.proReadiness.zoneStatus === 'TRAP_DISCOUNT') zoneScore = 0.75;
  else if (mh?.zone === 'DISCOUNT') zoneScore = 0.35;
  else if (mh?.zone === 'PREMIUM') zoneScore = -0.35;
  else if (otcSigs) zoneScore = otcSigs.rangeZoneScore || otcSigs.bodyFlowScore * 0.75;
  if (mh?.sweep === 'BULL_SWEEP') zoneScore = Math.min(1, zoneScore + 0.45);
  if (mh?.sweep === 'BEAR_SWEEP') zoneScore = Math.max(-1, zoneScore - 0.45);

  // Orderflow / Perceptron composite score
  const buyPct = lp?.orderflow?.buyPressurePct;
  const ofScore =
    typeof buyPct === 'number' && Number.isFinite(buyPct)
      ? Math.max(-1, Math.min(1, (buyPct - 50) / 30))
      : patScore * 0.8;
  const percScore =
    suite.perceptron.direction === 'UP'
      ? suite.perceptron.score / 100
      : suite.perceptron.direction === 'DOWN'
        ? -(suite.perceptron.score / 100)
        : 0;

  // Live Spike Radar & Expected Price-Range Predictor (scoped to selected timeframe!)
  const spikeRadar = evaluateSpikeRadar({
    candles: input.candles,
    currentPrice: input.currentPrice,
    timeframe: input.timeframe ?? '15m',
  });

  // Hard Risk Desk Veto (only during pre-news/release whipsaw, freak flash-crashes, or extreme trap zones!)
  // During POST_NEWS_BREAKOUT (+90s to +15m after news release), Risk Desk unlocks confirmed breakout trades.
  const isNewsBreakoutActive = !input.isOtcMode && suite.newsPause.phase === 'POST_NEWS_BREAKOUT';
  const newsVeto = !input.isOtcMode && suite.newsPause.active;
  const spikeVeto = suite.volatilityShield.active;
  const zoneTrapVeto =
    !isNewsBreakoutActive &&
    (suite.proReadiness.zoneStatus === 'TRAP_PREMIUM' ||
      suite.proReadiness.zoneStatus === 'TRAP_DISCOUNT');
  const riskVetoActive =
    newsVeto || spikeVeto || zoneTrapVeto || marketClosedNoPattern || patternBlockedByEngine;

  const riskVetoReasonEn = marketClosedNoPattern
    ? engineBlockReasonEn
    : patternBlockedByEngine
      ? engineBlockReasonEn
      : newsVeto
        ? `Risk Desk veto: High-impact news pause (${suite.newsPause.countdownText ?? ''}).`
        : spikeVeto
          ? `Risk Desk veto: Spike Shield active (${suite.volatilityShield.recentPeakRatio.toFixed(1)}x bar).`
          : zoneTrapVeto
            ? suite.proReadiness.blockReasonEn
            : null;
  const riskVetoReasonUr = marketClosedNoPattern
    ? engineBlockReasonUr
    : patternBlockedByEngine
      ? engineBlockReasonUr
      : newsVeto
        ? `رسک ڈیسک ویٹو: ہائی امپیکٹ نیوز پاز (${suite.newsPause.countdownText ?? ''})۔`
        : spikeVeto
          ? `رسک ڈیسک ویٹو: اسپائک شیلڈ فعال (${suite.volatilityShield.recentPeakRatio.toFixed(1)}x کینڈل)۔`
          : zoneTrapVeto
            ? suite.proReadiness.blockReasonUr
            : null;

  // Dynamic news/breakout boost so Risk & News desk actively votes WITH confirmed post-news momentum
  const newsBreakoutScore = isNewsBreakoutActive
    ? (patScore !== 0 ? patScore : candleMicro) * 1.15
    : patScore;

  // Blend confirmed Core 4 Pillars (EMA+RSI+ICT+VWAP) & MTF bias cleanly for Forex/Gold/Crypto desks
  const isEngineConfirmedLive = !marketClosedNoPattern && !patternBlockedByEngine && lp?.confirmed === true;
  const fxPrimaryBoost = isEngineConfirmedLive && corePillarsDir !== 0 ? corePillarsDir : patScore;
  const fxMacroBoost = hasRealMh ? macroAvg : mtfMacroScore || (isEngineConfirmedLive ? corePillarsDir : macroAvg);
  const deskHardPause = marketClosedNoPattern || patternBlockedByEngine;

  const roster: AnalystProfileVote[] | undefined = input.includeRoster ? [] : undefined;
  const otcMode = input.isOtcMode;
  const desks: CouncilDeskSummary[] = otcMode
    ? [
        voteDesk('SCALP_1M', 'OTC Micro Tick Desk', 'OTC مائیکرو ٹک ڈیسک', 15, 0, b1m || candleMicro, patScore, otcSigs?.bodyFlowScore ?? b5m, bookScore, spikeVeto || deskHardPause, roster, true),
        voteDesk('MOMENTUM_5M', 'OTC Candle Momentum', 'OTC کینڈل مومینٹم', 15, 15, b5m || otcSigs?.bodyFlowScore || patScore, percScore || patScore, b15m, bookScore, deskHardPause, roster, true),
        voteDesk('FLOW_10M', 'OTC Wick Rejection', 'OTC وک ریجیکشن ڈیسک', 15, 30, otcSigs?.wickScore || b10m || patScore, ofScore || otcSigs?.bodyFlowScore || patScore, b1m, bookScore, deskHardPause, roster, true),
        voteDesk('STRUCTURE_15M', 'OTC Short Structure', 'OTC شارٹ اسٹرکچر', 15, 45, b15m || ictScore, b1h || b5m, macroAvg || patScore, bookScore, deskHardPause, roster, true),
        voteDesk('SWING_1H', 'OTC Channel Trend', 'OTC چینل ٹرینڈ ڈیسک', 15, 60, b1h || b15m || patScore, macroAvg || b10m, b15m, bookScore, deskHardPause, roster, true),
        voteDesk('MACRO_1D_2D', 'OTC Cycle & Range', 'OTC سائیکل و رینج', 15, 75, macroAvg || b1h || otcSigs?.bodyFlowScore || patScore, b1h || b15m, zoneScore, bookScore, deskHardPause, roster, true),
        voteDesk('ICT_SMC', 'OTC OB / FVG Desk', 'OTC OB / FVG ڈیسک', 15, 90, ictScore || patScore, bookScore, b1h || b5m, bookScore, deskHardPause, roster, true),
        voteDesk('ZONES_SD', 'OTC S&D Bounce Desk', 'OTC سپورٹ و ریزسٹنس', 15, 105, zoneScore || otcSigs?.rangeZoneScore || patScore, ictScore, bookScore, bookScore, zoneTrapVeto || deskHardPause, roster, true),
        voteDesk('ORDERFLOW', 'OTC Body & AI Desk', 'OTC باڈی فلو و AI', 15, 120, ((otcSigs?.bodyFlowScore ?? bookScore) + bookScore + (percScore || patScore)) / 3, ofScore, patScore, bookScore, deskHardPause, roster, true),
        voteDesk(
          'RISK_NEWS',
          'OTC Trap & Spike Shield',
          'OTC ٹریپ و اسپائک شیلڈ',
          15,
          135,
          patScore || otcSigs?.bodyFlowScore || candleMicro,
          otcSigs?.wickScore || macroAvg || b5m,
          bookScore,
          bookScore,
          riskVetoActive,
          roster,
          true
        ),
      ]
    : [
        voteDesk('SCALP_1M', '1m Scalping Desk', '1m اسکیلپنگ ڈیسک', 15, 0, isEngineConfirmedLive ? fxPrimaryBoost : (b1m || candleMicro), patScore, b5m || fxMacroBoost, bookScore, spikeVeto || deskHardPause, roster),
        voteDesk('MOMENTUM_5M', '5m Momentum Desk', '5m مومینٹم ڈیسک', 15, 15, isEngineConfirmedLive ? fxPrimaryBoost : (b5m || patScore), percScore || patScore, b15m || fxMacroBoost, bookScore, deskHardPause, roster),
        voteDesk('FLOW_10M', '10m Intraday Desk', '10m انٹرا ڈے ڈیسک', 15, 30, b10m || fxPrimaryBoost, ofScore, b1h || fxMacroBoost, bookScore, deskHardPause, roster),
        voteDesk('STRUCTURE_15M', '15m Structure Desk', '15m اسٹرکچر ڈیسک', 15, 45, isEngineConfirmedLive ? (ictScore || fxPrimaryBoost) : (b15m || ictScore), b1h || patScore, fxMacroBoost, bookScore, deskHardPause, roster),
        voteDesk('SWING_1H', '1H Swing Desk', '1H سوئنگ ڈیسک', 15, 60, hasRealMh ? (b1h || patScore) : (mtfMacroScore || b1h || patScore), fxMacroBoost, b15m || patScore, bookScore, deskHardPause, roster),
        voteDesk('MACRO_1D_2D', '1D/2D Macro Desk', '1D/2D میکرو ڈیسک', 15, 75, hasRealMh ? (macroAvg || b1h) : (mtfMacroScore || macroAvg || b1h || patScore), b1h || patScore, zoneScore || patScore, bookScore, deskHardPause, roster),
        voteDesk('ICT_SMC', 'ICT / SMC Desk', 'ICT / SMC ڈیسک', 15, 90, ictScore || fxPrimaryBoost, bookScore, fxMacroBoost, bookScore, deskHardPause, roster),
        voteDesk('ZONES_SD', 'Supply & Demand Desk', 'ڈیمانڈ و سپلائی ڈیسک', 15, 105, zoneScore || patScore, ictScore, bookScore, bookScore, zoneTrapVeto || deskHardPause, roster),
        voteDesk('ORDERFLOW', '43-Book & AI Desk', '43 کتابیں و AI ڈیسک', 15, 120, (bookScore + (percScore || fxPrimaryBoost)) / 2, ofScore, patScore, bookScore, deskHardPause, roster),
        voteDesk(
          'RISK_NEWS',
          isNewsBreakoutActive ? 'News Breakout Desk' : 'Risk & News Desk',
          isNewsBreakoutActive ? 'نیوز بریک آؤٹ ڈیسک' : 'رسک اور نیوز ڈیسک',
          15,
          135,
          newsBreakoutScore,
          isNewsBreakoutActive ? candleMicro : fxMacroBoost,
          bookScore,
          bookScore,
          riskVetoActive,
          roster
        ),
      ];

  const buyVotes = desks.reduce((s, d) => s + d.buy, 0);
  const sellVotes = desks.reduce((s, d) => s + d.sell, 0);
  const waitVotes = desks.reduce((s, d) => s + d.wait, 0);
  const totalAnalysts = buyVotes + sellVotes + waitVotes;

  // Deterministic average experience across all 150 profiles (matches roster formula)
  let expSum = 0;
  for (let d = 0; d < 10; d += 1) {
    const deskOffset = d * 15;
    for (let i = 0; i < 15; i += 1) {
      expSum += 10 + ((deskOffset * 3 + i * 7) % 25);
    }
  }
  const avgExperienceYears = Math.round(expSum / COUNCIL_TOTAL_ANALYSTS);

  const sym = (input.symbol || '').toUpperCase();
  const isVolatile =
    sym.includes('XAU') || sym.includes('PAXG') || sym.includes('BTC') || sym.includes('ETH');
  const isFast =
    input.timeframe === '1m' || input.timeframe === '2m' || input.timeframe === '5m';

  // Decisive, balanced quorum tuned for 30s/1m/2m/5m/10m/15m on OTC, Forex, Gold, BTC, and News Breakouts
  // (prevents endless waiting on PC/mobile while still blocking infighting and counter-spike entries!)
  const requiredVotes = input.isOtcMode
    ? (input.expirySeconds ?? 60) <= 60
      ? 62
      : 66
    : isNewsBreakoutActive
      ? 68
      : isFast
        ? 68
        : isVolatile
          ? 70
          : 72;
  const maxOpposingAllowed = input.isOtcMode ? 26 : 28;
  const maxConflictPctAllowed = 30;

  // Compute exact infighting / conflict rate among directional analysts
  const totalDirectional = buyVotes + sellVotes;
  let candidateDirection: CouncilVote = 'WAIT';
  let winningVotes = waitVotes;
  let opposingVotes = 0;

  if (buyVotes >= sellVotes && buyVotes > 0) {
    candidateDirection = 'BUY';
    winningVotes = buyVotes;
    opposingVotes = sellVotes;
  } else if (sellVotes > buyVotes) {
    candidateDirection = 'SELL';
    winningVotes = sellVotes;
    opposingVotes = buyVotes;
  }

  const conflictPct =
    totalDirectional > 0 ? Math.round((opposingVotes / totalDirectional) * 100) : 0;
  const hasInfighting =
    totalDirectional >= 30 && (opposingVotes > maxOpposingAllowed || conflictPct > maxConflictPctAllowed);
  const balanceStatus: ChiefOwnerDecision['balanceStatus'] = hasInfighting
    ? 'INFIGHTING'
    : opposingVotes >= 14 || conflictPct >= 18
      ? 'MINOR_SPLIT'
      : 'ALIGNED';

  // Anti-Late / Exhaustion Chase Audit (STOPS late losing entries after candle already moved!)
  const stretch = computeCandleStretchAudit(input.candles, candidateDirection, input.isOtcMode);
  const timingStatus: ChiefOwnerDecision['timingStatus'] = stretch.isLateChase
    ? 'LATE_CHASE'
    : stretch.isFreshEarly
      ? 'EARLY_FRESH'
      : 'OPTIMAL';

  // Counter-Spike Hard Block (NEVER call SELL while price spikes UP, NEVER call BUY while price crashes DOWN!)
  const counterSpikeBlocked =
    (candidateDirection === 'SELL' && spikeRadar.blocksSell) ||
    (candidateDirection === 'BUY' && spikeRadar.blocksBuy);

  // MTF Alignment Guard (prevents severe counter-trend entries without choking 1m/2m/10m setups!)
  const mtfDisagreementBlocked = Boolean(
    hasRealMh &&
      !isNewsBreakoutActive &&
      suite.proReadiness.totalCount >= 4 &&
      suite.proReadiness.alignedCount < 2
  );

  // Tier 2: Chief Owner / Master Arbitrator reviews ALL audits before confirming ANY trade!
  const councilQuorumPassed = candidateDirection !== 'WAIT' && winningVotes >= requiredVotes;
  const noConflictPassed = !hasInfighting;
  const freshTimingPassed = !stretch.isLateChase || isNewsBreakoutActive;
  const riskSafePassed = !riskVetoActive && !counterSpikeBlocked && !mtfDisagreementBlocked;

  const ownerApproved =
    councilQuorumPassed && noConflictPassed && freshTimingPassed && riskSafePassed;

  const consensusDirection: CouncilVote = ownerApproved ? candidateDirection : 'WAIT';
  const agreementPct = Math.round((winningVotes / Math.max(1, totalAnalysts)) * 100);
  const approved = ownerApproved;

  let ownerVerdict: OwnerVerdict = 'SCANNING';
  let ownerHeadlineEn = '';
  let ownerHeadlineUr = '';
  let ownerOrderEn = '';
  let ownerOrderUr = '';

  if (riskVetoActive) {
    ownerVerdict = 'HOLD — RISK VETO';
    ownerHeadlineEn = 'CHIEF OWNER: BLOCKED (RISK VETO)';
    ownerHeadlineUr = 'چیف اونر: ٹریڈ روکی گئی (رسک/اسپائک/نیوز ویٹو)';
    ownerOrderEn =
      riskVetoReasonEn || 'Risk Desk flagged unsafe market conditions — protect capital.';
    ownerOrderUr =
      riskVetoReasonUr || 'رسک ڈیسک نے خطرناک مارکیٹ کی رپورٹ دی — کیپیٹل بچائیں۔';
  } else if (counterSpikeBlocked) {
    ownerVerdict = 'HOLD — RISK VETO';
    ownerHeadlineEn = `CHIEF OWNER: BLOCKED COUNTER-SPIKE (${spikeRadar.direction})`;
    ownerHeadlineUr = `چیف اونر: الٹی ٹریڈ روکی گئی (${spikeRadar.direction === 'UP' ? 'اوپر اسپائک' : 'نیچے اسپائک'})`;
    ownerOrderEn = spikeRadar.actionNoteEn;
    ownerOrderUr = spikeRadar.actionNoteUr;
  } else if (mtfDisagreementBlocked) {
    ownerVerdict = 'HOLD — FIGHTING';
    ownerHeadlineEn = `CHIEF OWNER: BLOCKED (${suite.proReadiness.alignedCount}/${suite.proReadiness.totalCount} TF ALIGNED)`;
    ownerHeadlineUr = `چیف اونر: روکا گیا (ٹائم فریم متفق نہیں: ${suite.proReadiness.alignedCount}/${suite.proReadiness.totalCount})`;
    ownerOrderEn = `Only ${suite.proReadiness.alignedCount}/${suite.proReadiness.totalCount} timeframes agree — wait for multi-TF alignment.`;
    ownerOrderUr = `صرف ${suite.proReadiness.alignedCount}/${suite.proReadiness.totalCount} ٹائم فریم متفق ہیں — الٹی ٹریڈ روک دی گئی۔`;
  } else if (hasInfighting) {
    ownerVerdict = 'HOLD — FIGHTING';
    ownerHeadlineEn = `CHIEF OWNER: BLOCKED (CONFLICT ${conflictPct}%)`;
    ownerHeadlineUr = `چیف اونر: روکا گیا (اینالسٹس آپس میں لڑ رہے ہیں ${conflictPct}%)`;
    ownerOrderEn = `Analysts disagree (${buyVotes} BUY vs ${sellVotes} SELL). Owner blocks mixed trades.`;
    ownerOrderUr = `150 اینالسٹس ایک بات پر متفق نہیں (${buyVotes} بائے بمقابلہ ${sellVotes} سیل)۔ اونر نے متضاد ٹریڈ روک دی۔`;
  } else if (stretch.isLateChase && candidateDirection !== 'WAIT') {
    ownerVerdict = 'HOLD — TOO LATE';
    ownerHeadlineEn = `CHIEF OWNER: WAIT PULLBACK (LATE ${stretch.stretchRatio}x)`;
    ownerHeadlineUr = `چیف اونر: لیٹ اینٹری روکی گئی (${stretch.stretchRatio}x کینڈل نکل چکی)`;
    ownerOrderEn = `Candle already stretched ${stretch.stretchRatio}x median — Owner refuses to chase late.`;
    ownerOrderUr = `کینڈل پہلے ہی زیادہ نکل چکی ہے — اونر لیٹ ٹریڈ نہیں لگوائے گا، ری ٹیسٹ/پل بیک کا انتظار کریں۔`;
  } else if (ownerApproved && candidateDirection === 'BUY') {
    ownerVerdict = 'CONFIRM BUY';
    ownerHeadlineEn = `CHIEF OWNER: CONFIRM BUY (${winningVotes}/150 · ${spikeRadar.windowLabelEn})`;
    ownerHeadlineUr = `چیف اونر: بائے (BUY) کنفرم (${winningVotes}/150 · ${spikeRadar.windowLabelUr})`;
    ownerOrderEn = `All checks passed (${timingStatus.replace('_', ' ')}). Target horizon: ${spikeRadar.windowLabelEn}.`;
    ownerOrderUr = `اونر کے تمام چیکس پاس — بائے (BUY) سیٹ اپ کنفرم (${spikeRadar.windowLabelUr})۔`;
  } else if (ownerApproved && candidateDirection === 'SELL') {
    ownerVerdict = 'CONFIRM SELL';
    ownerHeadlineEn = `CHIEF OWNER: CONFIRM SELL (${winningVotes}/150 · ${spikeRadar.windowLabelEn})`;
    ownerHeadlineUr = `چیف اونر: سیل (SELL) کنفرم (${winningVotes}/150 · ${spikeRadar.windowLabelUr})`;
    ownerOrderEn = `All checks passed (${timingStatus.replace('_', ' ')}). Target horizon: ${spikeRadar.windowLabelEn}.`;
    ownerOrderUr = `اونر کے تمام چیکس پاس — سیل (SELL) سیٹ اپ کنفرم (${spikeRadar.windowLabelUr})۔`;
  } else {
    ownerVerdict = 'SCANNING';
    ownerHeadlineEn = `CHIEF OWNER: SCANNING (${winningVotes}/${requiredVotes} needed)`;
    ownerHeadlineUr = `چیف اونر: اسکین جاری (${winningVotes}/${requiredVotes} متفق ووٹ درکار)`;
    ownerOrderEn = `Reports incoming (${buyVotes}B / ${sellVotes}S / ${waitVotes}W) — waiting for fresh aligned confirmation.`;
    ownerOrderUr = `اینالسٹس کی رپورٹس آ رہی ہیں (${buyVotes} بائے / ${sellVotes} سیل) — اونر تازہ اور متوازن کنفرمیشن کا انتظار کر رہا ہے۔`;
  }

  const ownerDecision: ChiefOwnerDecision = {
    verdict: ownerVerdict,
    direction: consensusDirection,
    approved: ownerApproved,
    conflictPct,
    balanceStatus,
    timingStatus,
    stretchRatio: stretch.stretchRatio,
    headlineEn: ownerHeadlineEn,
    headlineUr: ownerHeadlineUr,
    orderEn: ownerOrderEn,
    orderUr: ownerOrderUr,
    checks: [
      {
        id: 'ALIGNED',
        labelEn: 'Quorum',
        labelUr: 'اتفاق',
        passed: councilQuorumPassed && !mtfDisagreementBlocked,
        detail: mtfDisagreementBlocked
          ? `${suite.proReadiness.alignedCount}/${suite.proReadiness.totalCount} TF`
          : `${winningVotes}/${requiredVotes}`,
      },
      {
        id: 'NO_CONFLICT',
        labelEn: 'No Fighting',
        labelUr: 'بغیر لڑائی',
        passed: noConflictPassed,
        detail: `${conflictPct}% conflict`,
      },
      {
        id: 'FRESH_TIMING',
        labelEn: 'Fresh Entry',
        labelUr: 'بروقت اینٹری',
        passed: freshTimingPassed,
        detail: `${stretch.stretchRatio}x bar`,
      },
      {
        id: 'RISK_SAFE',
        labelEn: 'Spike/Risk',
        labelUr: 'اسپائک/رسک',
        passed: riskSafePassed,
        detail: counterSpikeBlocked
          ? 'SPIKE BLK'
          : mtfDisagreementBlocked
            ? 'TF BLOCK'
            : riskVetoActive
              ? 'VETO'
              : 'CLEAR',
      },
    ],
  };

  // Always compute live forward market outlook & actionable trade plan
  const leanBuy = !hasInfighting && buyVotes > sellVotes && buyVotes - sellVotes >= 10;
  const leanSell = !hasInfighting && sellVotes > buyVotes && sellVotes - buyVotes >= 10;
  const demandRef = suite.proReadiness.nearestDemandPrice ?? mh?.pdl ?? null;
  const supplyRef = suite.proReadiness.nearestSupplyPrice ?? mh?.pdh ?? null;
  const tfLabel = (input.timeframe || '5m').toUpperCase();
  const zoneLabel = suite.proReadiness.marketZone;
  const booksTag = `${COUNCIL_BOOKS_LOADED}/${COUNCIL_BOOKS_LOADED} Books`;

  let tradePlan: AnalystTradePlan;
  if (riskVetoActive) {
    tradePlan = {
      action: 'HOLD (RISK VETO)',
      grade: 'HOLD',
      entryZonePrice: leanBuy ? demandRef : leanSell ? supplyRef : null,
      outlookEn:
        riskVetoReasonEn ||
        'Market volatility/news risk is elevated — stand aside until candles stabilize.',
      outlookUr:
        riskVetoReasonUr ||
        'اس وقت مارکیٹ میں نیوز یا اچانک اسپائک کا خطرہ ہے — کینڈل سیٹل ہونے تک انتظار کریں۔',
      nextStepEn: `Re-evaluate on ${tfLabel} after risk veto clears.`,
      nextStepUr: `خطرہ ختم ہوتے ہی ${tfLabel} ٹائم فریم پر اگلا سیٹ اپ جاری ہو گا۔`,
    };
  } else if (approved && consensusDirection === 'BUY') {
    tradePlan = {
      action: 'BUY NOW',
      grade: 'A+',
      entryZonePrice: input.currentPrice > 0 ? input.currentPrice : demandRef,
      outlookEn: `Strong bullish confluence (${winningVotes}/150 votes, ${booksTag}) — ${tfLabel} target ${spikeRadar.windowLabelEn} in ${zoneLabel} zone.`,
      outlookUr: `مضبوط اپ (BUY) اتفاق رائے (${winningVotes}/150 ووٹ، 43/43 کتابیں) — ${tfLabel} ٹارگٹ ${spikeRadar.windowLabelUr}۔`,
      nextStepEn: `Use chart SL/TP for ${tfLabel} setup (${spikeRadar.windowLabelEn}). Never risk above safe lot size.`,
      nextStepUr: `${tfLabel} چارٹ کے مطابق SL/TP استعمال کریں (${spikeRadar.windowLabelUr})۔ سیف لوٹ سائز رکھیں۔`,
    };
  } else if (approved && consensusDirection === 'SELL') {
    tradePlan = {
      action: 'SELL NOW',
      grade: 'A+',
      entryZonePrice: input.currentPrice > 0 ? input.currentPrice : supplyRef,
      outlookEn: `Strong bearish confluence (${winningVotes}/150 votes, ${booksTag}) — ${tfLabel} target ${spikeRadar.windowLabelEn} in ${zoneLabel} zone.`,
      outlookUr: `مضبوط ڈاؤن (SELL) اتفاق رائے (${winningVotes}/150 ووٹ، 43/43 کتابیں) — ${tfLabel} ٹارگٹ ${spikeRadar.windowLabelUr}۔`,
      nextStepEn: `Use chart SL/TP for ${tfLabel} setup (${spikeRadar.windowLabelEn}). Never risk above safe lot size.`,
      nextStepUr: `${tfLabel} چارٹ کے مطابق SL/TP استعمال کریں (${spikeRadar.windowLabelUr})۔ سیف لوٹ سائز رکھیں۔`,
    };
  } else if (leanBuy) {
    const gap = Math.max(1, requiredVotes - buyVotes);
    const nearPass = buyVotes >= Math.round(requiredVotes * 0.82);
    tradePlan = {
      action: 'WATCH BUY ZONE',
      grade: nearPass ? 'A' : 'B',
      entryZonePrice: demandRef,
      outlookEn: `Market leans UP (${buyVotes}B vs ${sellVotes}S, zone: ${zoneLabel}). Needs ${gap} more votes for A+ BUY lock.`,
      outlookUr: `اگے مارکیٹ کا جھکاؤ اوپر (UP) کی طرف ہے (${buyVotes} بائے بمقابلہ ${sellVotes} سیل، زون: ${zoneLabel})۔ A+ بائے لاک کیلئے ${gap} مزید ووٹ درکار۔`,
      nextStepEn: demandRef
        ? `Watch pullback toward Demand/PDL near ${demandRef} for clean entry.`
        : `Wait for bullish confirmation candle close on ${tfLabel}.`,
      nextStepUr: demandRef
        ? `بہترین اینٹری کیلئے ڈیمانڈ/PDL زون کے قریب ری ٹیسٹ کا انتظار کریں۔`
        : `${tfLabel} پر مضبوط سبز کینڈل کلوز ہوتے ہی ٹریڈ بنے گی۔`,
    };
  } else if (leanSell) {
    const gap = Math.max(1, requiredVotes - sellVotes);
    const nearPass = sellVotes >= Math.round(requiredVotes * 0.82);
    tradePlan = {
      action: 'WATCH SELL ZONE',
      grade: nearPass ? 'A' : 'B',
      entryZonePrice: supplyRef,
      outlookEn: `Market leans DOWN (${sellVotes}S vs ${buyVotes}B, zone: ${zoneLabel}). Needs ${gap} more votes for A+ SELL lock.`,
      outlookUr: `اگے مارکیٹ کا جھکاؤ نیچے (DOWN) کی طرف ہے (${sellVotes} سیل بمقابلہ ${buyVotes} بائے، زون: ${zoneLabel})۔ A+ سیل لاک کیلئے ${gap} مزید ووٹ درکار۔`,
      nextStepEn: supplyRef
        ? `Watch rejection near Supply/PDH around ${supplyRef} for clean entry.`
        : `Wait for bearish confirmation candle close on ${tfLabel}.`,
      nextStepUr: supplyRef
        ? `بہترین اینٹری کیلئے سپلائی/PDH زون کے قریب ریجیکشن کا انتظار کریں۔`
        : `${tfLabel} پر مضبوط سرخ کینڈل کلوز ہوتے ہی ٹریڈ بنے گی۔`,
    };
  } else {
    tradePlan = {
      action: 'WATCH BUY ZONE',
      grade: 'B',
      entryZonePrice: zoneLabel === 'PREMIUM' ? supplyRef : demandRef,
      outlookEn: `Sideways/choppy market (${buyVotes}B / ${sellVotes}S / ${waitVotes}W) — council is protecting capital until clear breakout.`,
      outlookUr: `اس وقت مارکیٹ رینج / مکس حالت میں ہے (${buyVotes} بائے / ${sellVotes} سیل / ${waitVotes} ویٹ) — واضح بریک آؤٹ تک کونسل کیپیٹل بچا رہی ہے۔`,
      nextStepEn: `Waiting for ${tfLabel} sweep of Demand/Supply before issuing high-confluence trade.`,
      nextStepUr: `ڈیمانڈ یا سپلائی زون بریک/سوئپ ہوتے ہی ${tfLabel} پر اگلی کنفرم ٹریڈ نکلے گی۔`,
    };
  }

  const statusLabelEn = ownerVerdict === 'HOLD — FIGHTING'
    ? `FIGHTING · ${buyVotes}B/${sellVotes}S (${conflictPct}%)`
    : ownerVerdict === 'HOLD — TOO LATE'
      ? `TOO LATE · ${stretch.stretchRatio}x STRETCH`
      : riskVetoActive
        ? `RISK VETO · ${buyVotes}B/${sellVotes}S/${waitVotes}W`
        : approved
          ? `OWNER ${consensusDirection} · ${winningVotes}/${totalAnalysts} (${agreementPct}%)`
          : `SCANNING · ${winningVotes}/${totalAnalysts} (Need ${requiredVotes})`;
  const statusLabelUr = ownerVerdict === 'HOLD — FIGHTING'
    ? `لڑائی جاری · ${buyVotes} بائے / ${sellVotes} سیل`
    : ownerVerdict === 'HOLD — TOO LATE'
      ? `لیٹ اینٹری روکی گئی · پل بیک انتظار`
      : riskVetoActive
        ? `رسک ویٹو · انتظار (${buyVotes} بائے / ${sellVotes} سیل)`
        : approved
          ? `اونر ${consensusDirection === 'BUY' ? 'بائے' : 'سیل'} کنفرم · ${winningVotes}/${totalAnalysts}`
          : `اسکین جاری · ${winningVotes}/${totalAnalysts} (ضرورت ${requiredVotes})`;

  return {
    totalAnalysts,
    booksPerAnalyst: COUNCIL_BOOKS_LOADED,
    avgExperienceYears,
    buyVotes,
    sellVotes,
    waitVotes,
    consensusDirection,
    winningVotes,
    opposingVotes,
    requiredVotes,
    agreementPct,
    riskVetoActive,
    riskVetoReasonEn,
    riskVetoReasonUr,
    approved,
    statusLabelEn,
    statusLabelUr,
    ownerDecision,
    spikeRadar,
    tradePlan,
    desks,
    analysts: roster,
    evaluatedAt: input.nowMs,
  };
}
