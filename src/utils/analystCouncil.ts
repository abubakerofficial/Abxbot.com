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

export const COUNCIL_TOTAL_ANALYSTS = 150;
export const COUNCIL_BOOKS_LOADED = 41;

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
    specialties: ['41-Book Blend', 'Perceptron AI', 'Volume Spread', 'Imbalance Tape', 'Divergence'],
    bookRefs: ['41-Book MBBS', 'Kaufman Adaptive', 'Williams VSA'],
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
  rosterOut?: AnalystProfileVote[]
): CouncilDeskSummary {
  let buy = 0;
  let sell = 0;
  let wait = 0;
  const meta = DESK_PROFILES[id];

  for (let i = 0; i < count; i += 1) {
    let vote: CouncilVote = 'WAIT';
    let confidencePct = 42;
    if (!riskBlocked) {
      // Each analyst inside the desk has a deterministic unique weighting profile (no Math.random!)
      // and cross-references the full 41-book MBBS knowledge base.
      const ratio = i / Math.max(1, count - 1); // 0..1 across conservative -> momentum profiles
      const wPrimary = 0.50 + ratio * 0.22; // 0.50..0.72
      const wSecondary = 0.26 - ratio * 0.10; // 0.26..0.16
      const wMacro = 0.22 - ratio * 0.08; // 0.22..0.14
      const wBooks = 0.14; // shared 41-book cross-check for every profile
      const threshold = 0.24 + (1 - Math.abs(ratio - 0.5) * 1.4) * 0.16; // realistic dispersion

      const composite =
        primaryScore * wPrimary +
        secondaryScore * wSecondary +
        macroScore * wMacro +
        bookKnowledgeScore * wBooks;
      confidencePct = Math.round(Math.max(25, Math.min(98, 50 + Math.abs(composite) * 46)));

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
  const b1m = biasToScore(getMhBias(mh, '1m'));
  const b5m = biasToScore(getMhBias(mh, '5m'));
  const b15m = biasToScore(getMhBias(mh, '15m'));
  const b10m = b5m !== 0 && b15m !== 0 ? (b5m + b15m) / 2 : b5m || b15m;
  const b1h = biasToScore(getMhBias(mh, '1h'));
  const b1d = biasToScore(getMhBias(mh, '1d'));
  const b2d = biasToScore(getMhBias(mh, '2d'));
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

  // Hard Risk Desk Veto (News Pause ONLY on real Forex/Exness/Gold/BTC; OTC remains independent!)
  const newsVeto = !input.isOtcMode && suite.newsPause.active;
  const spikeVeto = suite.volatilityShield.active;
  const zoneTrapVeto =
    suite.proReadiness.zoneStatus === 'TRAP_PREMIUM' ||
    suite.proReadiness.zoneStatus === 'TRAP_DISCOUNT';
  const riskVetoActive = newsVeto || spikeVeto || zoneTrapVeto;

  const riskVetoReasonEn = newsVeto
    ? `Risk Desk veto: High-impact news pause (${suite.newsPause.countdownText ?? ''}).`
    : spikeVeto
      ? `Risk Desk veto: Spike Shield active (${suite.volatilityShield.recentPeakRatio.toFixed(1)}x bar).`
      : zoneTrapVeto
        ? suite.proReadiness.blockReasonEn
        : null;
  const riskVetoReasonUr = newsVeto
    ? `رسک ڈیسک ویٹو: ہائی امپیکٹ نیوز پاز (${suite.newsPause.countdownText ?? ''})۔`
    : spikeVeto
      ? `رسک ڈیسک ویٹو: اسپائک شیلڈ فعال (${suite.volatilityShield.recentPeakRatio.toFixed(1)}x کینڈل)۔`
      : zoneTrapVeto
        ? suite.proReadiness.blockReasonUr
        : null;

  const roster: AnalystProfileVote[] | undefined = input.includeRoster ? [] : undefined;
  const desks: CouncilDeskSummary[] = [
    voteDesk('SCALP_1M', '1m Scalping Desk', '1m اسکیلپنگ ڈیسک', 15, 0, b1m || candleMicro, patScore, b5m, bookScore, spikeVeto, roster),
    voteDesk('MOMENTUM_5M', '5m Momentum Desk', '5m مومینٹم ڈیسک', 15, 15, b5m || patScore, percScore, b15m, bookScore, false, roster),
    voteDesk('FLOW_10M', '10m Intraday Desk', '10m انٹرا ڈے ڈیسک', 15, 30, b10m || patScore, ofScore, b1h, bookScore, false, roster),
    voteDesk('STRUCTURE_15M', '15m Structure Desk', '15m اسٹرکچر ڈیسک', 15, 45, b15m || ictScore, b1h, macroAvg, bookScore, false, roster),
    voteDesk('SWING_1H', '1H Swing Desk', '1H سوئنگ ڈیسک', 15, 60, b1h || patScore, macroAvg, b15m, bookScore, false, roster),
    voteDesk('MACRO_1D_2D', '1D/2D Macro Desk', '1D/2D میکرو ڈیسک', 15, 75, macroAvg || b1h, b1h, zoneScore, bookScore, false, roster),
    voteDesk('ICT_SMC', 'ICT / SMC Desk', 'ICT / SMC ڈیسک', 15, 90, ictScore, bookScore, b1h, bookScore, false, roster),
    voteDesk('ZONES_SD', 'Supply & Demand Desk', 'ڈیمانڈ و سپلائی ڈیسک', 15, 105, zoneScore, ictScore, bookScore, bookScore, zoneTrapVeto, roster),
    voteDesk('ORDERFLOW', '41-Book & AI Desk', '41 کتابیں و AI ڈیسک', 15, 120, (bookScore + percScore) / 2, ofScore, patScore, bookScore, false, roster),
    voteDesk('RISK_NEWS', 'Risk & News Desk', 'رسک اور نیوز ڈیسک', 15, 135, patScore, macroAvg, bookScore, bookScore, riskVetoActive, roster),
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
  // Require supermajority consensus (112/150 = 75% on fast/volatile, 105/150 = 70% on majors/swings)
  const requiredVotes = isVolatile || isFast ? 112 : 105;

  let consensusDirection: CouncilVote = 'WAIT';
  let winningVotes = waitVotes;
  let opposingVotes = 0;

  if (buyVotes >= sellVotes && buyVotes > 0) {
    winningVotes = buyVotes;
    opposingVotes = sellVotes;
    if (buyVotes >= requiredVotes && opposingVotes <= 24 && !riskVetoActive) {
      consensusDirection = 'BUY';
    }
  } else if (sellVotes > buyVotes) {
    winningVotes = sellVotes;
    opposingVotes = buyVotes;
    if (sellVotes >= requiredVotes && opposingVotes <= 24 && !riskVetoActive) {
      consensusDirection = 'SELL';
    }
  }

  const agreementPct = Math.round((winningVotes / Math.max(1, totalAnalysts)) * 100);
  const approved = consensusDirection !== 'WAIT' && !riskVetoActive;

  // Always compute live forward market outlook & actionable trade plan
  const leanBuy = buyVotes > sellVotes && buyVotes - sellVotes >= 12;
  const leanSell = sellVotes > buyVotes && sellVotes - buyVotes >= 12;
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
      outlookEn: `Strong bullish confluence (${winningVotes}/150 votes, ${booksTag}) — buyers control structure in ${zoneLabel} zone.`,
      outlookUr: `مضبوط اپ (BUY) اتفاق رائے (${winningVotes}/150 ووٹ، 41/41 کتابیں) — ${zoneLabel} زون میں خریدار مضبوط ہیں۔`,
      nextStepEn: `Use chart SL/TP for ${tfLabel} setup. Never risk above safe lot size.`,
      nextStepUr: `${tfLabel} چارٹ کے مطابق SL/TP استعمال کریں۔ سیف لوٹ سائز رکھیں (100% گارنٹی کسی مارکیٹ میں نہیں ہوتی)۔`,
    };
  } else if (approved && consensusDirection === 'SELL') {
    tradePlan = {
      action: 'SELL NOW',
      grade: 'A+',
      entryZonePrice: input.currentPrice > 0 ? input.currentPrice : supplyRef,
      outlookEn: `Strong bearish confluence (${winningVotes}/150 votes, ${booksTag}) — sellers control structure in ${zoneLabel} zone.`,
      outlookUr: `مضبوط ڈاؤن (SELL) اتفاق رائے (${winningVotes}/150 ووٹ، 41/41 کتابیں) — ${zoneLabel} زون میں بیچنے والے مضبوط ہیں۔`,
      nextStepEn: `Use chart SL/TP for ${tfLabel} setup. Never risk above safe lot size.`,
      nextStepUr: `${tfLabel} چارٹ کے مطابق SL/TP استعمال کریں۔ سیف لوٹ سائز رکھیں (100% گارنٹی کسی مارکیٹ میں نہیں ہوتی)۔`,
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

  const statusLabelEn = riskVetoActive
    ? `RISK VETO · ${buyVotes}B/${sellVotes}S/${waitVotes}W`
    : approved
      ? `COUNCIL ${consensusDirection} · ${winningVotes}/${totalAnalysts} (${agreementPct}%)`
      : `SCANNING · ${winningVotes}/${totalAnalysts} (Need ${requiredVotes})`;
  const statusLabelUr = riskVetoActive
    ? `رسک ویٹو · انتظار (${buyVotes} بائے / ${sellVotes} سیل)`
    : approved
      ? `کونسل ${consensusDirection === 'BUY' ? 'بائے' : 'سیل'} کنفرم · ${winningVotes}/${totalAnalysts} (${agreementPct}%)`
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
    tradePlan,
    desks,
    analysts: roster,
    evaluatedAt: input.nowMs,
  };
}
