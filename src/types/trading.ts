import type {
  OrderflowAnalysis,
  WorldStrategyConsensus,
} from '../utils/orderflowEngine';

export type SignalDirection = 'UP' | 'DOWN' | 'SKIP';
export type TradeDirection = 'UP' | 'DOWN';
export type TradeOutcome = 'ACTIVE' | 'PROFIT' | 'LOSS' | 'TIE';
export type Timeframe = '1m' | '2m' | '5m' | '10m' | '15m' | '30m' | '1h' | '2h' | '4h' | '1d';
export type Language = 'en' | 'ur';
export type ActiveView = 'desk' | 'quotex' | 'journal';
export type OperatingMode = 'forex' | 'otc' | 'all';
export type SetupTier = 'A+' | 'B' | 'WAIT';

export interface CurrencyStrengthItem {
  currency: 'USD' | 'EUR' | 'GBP' | 'JPY' | 'XAU' | 'BTC';
  score: number; // 0..100
  changePct: number;
}

export interface CurrencyStrengthSnapshot {
  updatedAt: number;
  strongest: CurrencyStrengthItem['currency'];
  weakest: CurrencyStrengthItem['currency'];
  scores: CurrencyStrengthItem[];
  smtDivergence: 'BULLISH_SMT' | 'BEARISH_SMT' | 'NONE';
  smtPairEn?: string;
  smtDetailEn: string;
  smtDetailUr: string;
}

export interface SpreadGuardStatus {
  bid: number | null;
  ask: number | null;
  spread: number | null;
  normalSpread: number;
  spreadRatio: number;
  blocked: boolean;
  reasonEn: string;
  reasonUr: string;
}

export interface WeightedConsensusResult {
  score: number; // 0..100
  tier: SetupTier;
  riskMultiplier: number; // 1.0 (A+), 0.5 (B Half Risk), 0 (WAIT)
  regimeMode: 'TRENDING_WEIGHTED' | 'RANGING_WEIGHTED' | 'BALANCED';
  trendWeightPct: number;
  meanRevWeightPct: number;
  dominantBooks: string[];
  noteEn: string;
  noteUr: string;
}

export interface CooldownStatus {
  active: boolean;
  untilMs: number;
  consecutiveLosses: number;
  dailyPnlUsd: number;
  dailyPnlPct: number;
  reasonEn?: string;
  reasonUr?: string;
}

export interface PairSessionMemoryStat {
  pair: string;
  sessionId: string;
  patternName: string;
  total: number;
  wins: number;
  winRate: number;
  blocked: boolean;
  noteEn: string;
  noteUr: string;
}

export interface OtcCandleSyncInfo {
  expirySeconds: number;
  secondsToClose: number;
  isEntrySyncWindow: boolean;
  labelEn: string;
  labelUr: string;
}

export interface Candle {
  time: number; // unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface AssetPair {
  id: string;
  symbol: string;
  displayName: string;
  category: 'Forex' | 'Forex OTC' | 'Crypto OTC' | 'Crypto' | 'Commodities' | 'Stocks & Indices';
  payout: number;
  decimals: number;
  basePrice: number;
  fxBase?: string;
  fxQuote?: string;
  binanceSymbol?: string;
  binanceFapiSymbol?: string;
  spotBinanceSymbol?: string;
  goldApiSymbol?: 'XAU' | 'XAG';
  swissquotePair?: string;
  krakenPair?: string;
  yahooSymbol?: string;
  coinbasePair?: string;
  bybitSymbol?: string;
  okxInstId?: string;
}

export interface MarketSessionStatus {
  isOpen: boolean;
  marketType: '24/7' | 'forex' | 'metals' | 'equities';
  statusLabelEn: string;
  statusLabelUr: string;
  reasonEn: string;
  reasonUr: string;
}

export interface NewsCatalystEvent {
  title: string;
  publisher: string;
  impact: 'HIGH' | 'MEDIUM' | 'LOW';
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  url?: string;
  publishedAt?: string;
  publishedPktLabel?: string;
}

export interface MarketIntelligenceSource {
  source: string;
  category: 'orderbook' | 'exchange' | 'macro' | 'search';
  status: 'live' | 'unavailable';
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  metricText: string;
  url?: string;
}

export interface ForexFactoryEvent {
  title: string;
  country: string;
  impact: 'HIGH' | 'MEDIUM' | 'LOW';
  dateIso: string;
  pktTimeLabel: string;
  pktDateLabel?: string;
  pktFullDateTimeLabel?: string;
  minutesUntil: number;
  status: 'UPCOMING' | 'LIVE_WINDOW' | 'RECENT';
  forecast: string;
  previous: string;
  actual?: string;
  eventBias: 'UP' | 'DOWN' | 'NEUTRAL';
  isScheduleEstimate?: boolean;
}

export interface NewsTargetPlan {
  mode: 'LIVE_TARGET' | 'PRE_RELEASE_FREEZE' | 'UPCOMING_TARGET' | 'NONE';
  direction: 'UP' | 'DOWN' | 'NEUTRAL';
  eventTitle?: string;
  country?: string;
  impact?: 'HIGH' | 'MEDIUM' | 'LOW';
  minutesUntil?: number;
  pktTimeLabel?: string;
  actual?: string;
  forecast?: string;
  previous?: string;
  headlineEn: string;
  headlineUr: string;
  confidenceBoost: number;
}

export interface HorizonSnapshot {
  key: '4d' | '2d' | '1d' | '4h' | '1h' | '20m' | '15m' | '5m' | '2m' | '1m';
  label: string;
  bias: 'UP' | 'DOWN' | 'RANGE';
  changePct: number;
  high: number;
  low: number;
}

export interface MultiHorizonReport {
  horizons: HorizonSnapshot[];
  alignedCount: number;
  dominantDirection: 'UP' | 'DOWN' | 'CONFLICT';
  pdh: number;
  pdl: number;
  high2d: number;
  low2d: number;
  high4d?: number;
  low4d?: number;
  macroBias?: 'UP' | 'DOWN' | 'RANGE';
  midTermBias?: 'UP' | 'DOWN' | 'RANGE';
  executionBias?: 'UP' | 'DOWN' | 'RANGE';
  marketRegime?: 'TRENDING' | 'RANGING';
  mtfBadges?: Array<{
    label: '4D' | '2D' | '1D' | '1H' | '30m' | '20m' | '15m' | '5m' | '1m';
    bias: 'UP' | 'DOWN' | 'RANGE';
  }>;
  candleChain?: Array<{
    label: '1m' | '5m' | '15m' | '20m' | '30m' | '1H';
    bias: 'UP' | 'DOWN' | 'RANGE';
    changePct: number;
  }>;
  chainAlignedCount?: number;
  chainTotalCount?: number;
  chainDirection?: 'UP' | 'DOWN' | 'CONFLICT';
  chainConfluenceBonus?: number;
  zone: 'DISCOUNT' | 'EQUILIBRIUM' | 'PREMIUM';
  sweep: 'BULL_SWEEP' | 'BEAR_SWEEP' | 'NONE';
  summaryEn: string;
  summaryUr: string;
}

export interface MarketIntelligenceReport {
  symbol: string;
  displayName: string;
  updatedAt: number;
  sourcesVisitedCount: number;
  sources: MarketIntelligenceSource[];
  consensusDirection: 'UP' | 'DOWN' | 'NEUTRAL' | 'CONFLICT';
  consensusScore: number;
  orderbookBuyPct: number | null;
  sentimentLabel: string;
  sentimentValue: number | null;
  newsBias: 'UP' | 'DOWN' | 'NEUTRAL';
  newsEvents?: NewsCatalystEvent[];
  economicCalendar?: ForexFactoryEvent[];
  upcomingCalendar?: ForexFactoryEvent[];
  recentCalendar?: ForexFactoryEvent[];
  monthlyCalendar?: ForexFactoryEvent[];
  nextHighImpactEvent?: ForexFactoryEvent | null;
  newsFreezeActive?: boolean;
  newsTarget?: NewsTargetPlan;
  analystVerdictEn?: string;
  analystVerdictUr?: string;
  summaryEn: string;
  summaryUr: string;
  citations: Array<{ title: string; url: string }>;
}

export interface NewsTradeAnalysisResult {
  symbol: string;
  assetName: string;
  timeframe: string;
  analyzedAt: number;
  usedGoogleSearch: boolean;
  verdict: 'BUY' | 'SELL' | 'WAIT';
  confidence: number;
  entryPrice: number;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  headlineEn: string;
  headlineUr: string;
  psychologyNoteEn: string;
  psychologyNoteUr: string;
  bookBasisEn: string;
  bookBasisUr: string;
  newsSummaryEn: string;
  newsSummaryUr: string;
  upcomingCatalysts: Array<{
    title: string;
    dateLabel: string;
    impact: 'HIGH' | 'MEDIUM' | 'LOW';
    expectedBias: 'UP' | 'DOWN' | 'NEUTRAL';
  }>;
  citations: Array<{ title: string; url: string }>;
}

export interface DetectedPattern {
  name: string;
  nameUr: string;
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  bookReference: string;
  strength: number;
  bookAccuracyPct?: number;
  nextCandleEn?: string;
  nextCandleUr?: string;
}

export interface TechnicalSummary {
  currentPrice: number;
  priceChangePct: number;
  rsi14: number;
  ema9: number;
  ema21: number;
  ema50: number;
  macdLine: number;
  macdSignal: number;
  macdHistogram: number;
  bollingerUpper: number;
  bollingerMiddle: number;
  bollingerLower: number;
  stochasticK: number;
  stochasticD: number;
  supportLevel: number;
  resistanceLevel: number;
  trend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
  patterns: DetectedPattern[];
  atr14?: number;
  volumeRatio?: number;
  structureBias?: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
}

export interface TradingBook {
  id: string;
  title: string;
  author: string;
  year: number;
  category: 'Candlesticks' | 'Technical Analysis' | 'Price Action' | 'Smart Money' | 'Volume' | 'Psychology';
  corePhilosophyEn: string;
  corePhilosophyUr: string;
  keyRules: string[];
  signalBiasNote: string;
}

export interface AISignal {
  id: string;
  timestamp: number;
  asset: string;
  timeframe: string;
  sourceMode: 'live-chart' | 'quotex-vision';
  signal: SignalDirection; // UP (BUY), DOWN (SELL), or SKIP (DO NOT TRADE)
  shouldTrade: boolean;
  confidence: number;
  suggestedExpiry: string;
  recommendedMinutes?: number;
  patternDetected: string;
  shortVerdictEn: string;
  shortVerdictUr: string;
  summaryEn: string;
  summaryUr: string;
  experienceNote: string;
  riskWarning: string;
  wrongTradeRiskPct?: number;
  tradeVerdictStatus?: 'TAKE_TRADE' | 'WRONG_TRADE' | 'WAIT_SETUP';
  nextCandleForecastEn?: string;
  nextCandleForecastUr?: string;
  targetWindowEn?: string;
  targetWindowUr?: string;
  exitRuleEn?: string;
  exitRuleUr?: string;
  newsAnalysisEn?: string;
  newsAnalysisUr?: string;
  macroCycle1mEn?: string;
  macroCycle1mUr?: string;
  projectedPktWindow?: string;
  sessionLabel?: string;
  operatingMode?: OperatingMode;
  weightedScore?: number;
  setupTier?: SetupTier;
  riskMultiplier?: number;
  dominantBooks?: string[];
  spreadGuard?: SpreadGuardStatus;
  csmSmt?: CurrencyStrengthSnapshot;
  orderflow?: OrderflowAnalysis;
  strategyConsensus?: WorldStrategyConsensus;
  tradeSetup?: {
    entryPrice: number;
    stopLoss: number;
    takeProfit1: number;
    takeProfit2: number;
    riskRewardRatio: string;
  };
}

export interface TradeRecord {
  id: string;
  asset: string;
  symbol: string;
  timeframe: Timeframe;
  direction: TradeDirection;
  stake: number;
  payoutRate: number;
  entryPrice: number;
  exitPrice?: number;
  entryTime: number;
  expirySeconds: number;
  expiryTime: number;
  outcome: TradeOutcome;
  profitLoss: number;
  patternName: string;
  confidence: number;
  sourceMode: 'live-chart' | 'quotex-vision';
  tradeMode?: 'binary' | 'forex';
  stopLoss?: number;
  takeProfit?: number;
  takeProfit2?: number;
  tp1Hit?: boolean;
  lotSize?: number;
  holdLabelEn?: string;
  holdLabelUr?: string;
  estimatedHoldMinutes?: number;
  forecastSummaryEn?: string;
  forecastSummaryUr?: string;
}

export interface JournalStats {
  totalTrades: number;
  settledTrades: number;
  wins: number;
  losses: number;
  ties: number;
  active: number;
  winRate: number;
  netPnL: number;
  totalVolume: number;
  currentStreak: number;
  bestPattern: { name: string; winRate: number; count: number } | null;
}
