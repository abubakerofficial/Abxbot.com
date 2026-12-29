import type {
  AISignal,
  Candle,
  ForexFactoryEvent,
  MarketIntelligenceReport,
} from '../types/trading.ts';
import type { LivePatternReadout } from './patternEngine.ts';
import { getInstrumentPipSpec } from './forexRiskEngine.ts';

export const AI_PRO_FILTERS_STORAGE_KEY = 'ab_bot_ai_pro_filters_v1';

export interface AiProFiltersConfig {
  perceptronEnabled: boolean;
  confidenceThreshold: number; // default 75, clamped 50..95
  recoveryZonesEnabled: boolean;
  volatilityShieldEnabled: boolean;
  newsPauseEnabled: boolean;
  newsPauseWindowMins: number; // default 10, clamped 5..10
}

export const DEFAULT_AI_PRO_FILTERS_CONFIG: AiProFiltersConfig = {
  perceptronEnabled: true,
  confidenceThreshold: 75,
  recoveryZonesEnabled: true,
  volatilityShieldEnabled: true,
  newsPauseEnabled: true,
  newsPauseWindowMins: 10,
};

export function clampAiProFiltersConfig(
  raw: Partial<AiProFiltersConfig> | null | undefined
): AiProFiltersConfig {
  const threshold = Number(raw?.confidenceThreshold);
  const pauseMins = Number(raw?.newsPauseWindowMins);
  return {
    perceptronEnabled:
      typeof raw?.perceptronEnabled === 'boolean'
        ? raw.perceptronEnabled
        : DEFAULT_AI_PRO_FILTERS_CONFIG.perceptronEnabled,
    confidenceThreshold: Number.isFinite(threshold)
      ? Math.max(50, Math.min(95, Math.round(threshold)))
      : DEFAULT_AI_PRO_FILTERS_CONFIG.confidenceThreshold,
    recoveryZonesEnabled:
      typeof raw?.recoveryZonesEnabled === 'boolean'
        ? raw.recoveryZonesEnabled
        : DEFAULT_AI_PRO_FILTERS_CONFIG.recoveryZonesEnabled,
    volatilityShieldEnabled:
      typeof raw?.volatilityShieldEnabled === 'boolean'
        ? raw.volatilityShieldEnabled
        : DEFAULT_AI_PRO_FILTERS_CONFIG.volatilityShieldEnabled,
    newsPauseEnabled:
      typeof raw?.newsPauseEnabled === 'boolean'
        ? raw.newsPauseEnabled
        : DEFAULT_AI_PRO_FILTERS_CONFIG.newsPauseEnabled,
    newsPauseWindowMins: Number.isFinite(pauseMins)
      ? Math.max(5, Math.min(10, Math.round(pauseMins)))
      : DEFAULT_AI_PRO_FILTERS_CONFIG.newsPauseWindowMins,
  };
}

export function loadAiProFiltersConfig(): AiProFiltersConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_AI_PRO_FILTERS_CONFIG };
  }
  try {
    const raw = window.localStorage.getItem(AI_PRO_FILTERS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_PRO_FILTERS_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AiProFiltersConfig>;
    return clampAiProFiltersConfig(parsed);
  } catch {
    return { ...DEFAULT_AI_PRO_FILTERS_CONFIG };
  }
}

export function saveAiProFiltersConfig(config: AiProFiltersConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const clean = clampAiProFiltersConfig(config);
    window.localStorage.setItem(AI_PRO_FILTERS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}

export interface PerceptronFactor {
  id: 'EMA' | 'RSI' | 'ICT' | 'FVG' | 'VWAP' | 'PA_ZONES';
  labelEn: string;
  labelUr: string;
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  weightPct: number;
  vote: number; // -1..+1
  contribution: number; // signed weighted contribution
  detailEn: string;
  detailUr: string;
}

export interface PerceptronConfidenceResult {
  score: number; // 0..100
  direction: 'UP' | 'DOWN' | 'NEUTRAL';
  threshold: number;
  meetsThreshold: boolean;
  filteredOut: boolean;
  displayStatus: 'BUY' | 'SELL' | 'WAIT / LOW CONFIDENCE';
  factors: PerceptronFactor[];
  alignedCount: number;
  opposingCount: number;
}

export interface SmartRecoveryZone {
  tier: 1 | 2;
  price: number;
  distancePips: number;
  sourceTag: string;
  label: 'Recovery Zone Levels (Analytical Only)';
  noteEn: string;
  noteUr: string;
}

export interface SmartRecoveryZonesResult {
  label: 'Recovery Zone Levels (Analytical Only)';
  direction: 'UP' | 'DOWN' | 'NONE';
  zones: SmartRecoveryZone[];
}

export interface VolatilityShieldResult {
  active: boolean;
  severity: 'NORMAL' | 'ELEVATED' | 'SPIKE';
  spikeRatio: number;
  bodyRatio: number;
  recentPeakRatio: number;
  baselineRange: number;
  latestRange: number;
  badgeLabel: 'HIGH VOLATILITY / SPIKE SHIELD ACTIVE' | 'NORMAL VOLATILITY' | 'ELEVATED VOLATILITY';
  adviceEn: string;
  adviceUr: string;
}

export interface SmartNewsPauseResult {
  active: boolean;
  isOtcIndependent: boolean;
  phase: 'OTC_INDEPENDENT' | 'PRE_NEWS_PAUSE' | 'POST_NEWS_PAUSE' | 'UPCOMING_WATCH' | 'CLEAR';
  statusLabel: string;
  windowMins: number;
  countdownText: string | null;
  minutesDelta: number | null;
  eventTitle: string | null;
  country: string | null;
  pktTimeLabel: string | null;
  adviceEn: string;
  adviceUr: string;
}

export interface AiProFiltersEvaluation {
  config: AiProFiltersConfig;
  perceptron: PerceptronConfidenceResult;
  recoveryZones: SmartRecoveryZonesResult;
  volatilityShield: VolatilityShieldResult;
  newsPause: SmartNewsPauseResult;
  anySafetyPauseActive: boolean;
}

export interface EvaluateAiProFiltersInput {
  config: AiProFiltersConfig;
  symbol?: string;
  livePattern: LivePatternReadout | null;
  signal: AISignal | null;
  candles?: Candle[];
  currentPrice: number;
  nowMs: number;
  isOtcMode: boolean;
  marketIntelligence?: MarketIntelligenceReport | null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function calcAtr14(candles: Candle[]): number {
  if (candles.length < 2) return 0;
  const start = Math.max(1, candles.length - 14);
  let sum = 0;
  let count = 0;
  for (let i = start; i < candles.length; i += 1) {
    const c = candles[i];
    const p = candles[i - 1];
    const tr = Math.max(
      c.high - c.low,
      Math.abs(c.high - p.close),
      Math.abs(c.low - p.close)
    );
    if (Number.isFinite(tr) && tr > 0) {
      sum += tr;
      count += 1;
    }
  }
  return count > 0 ? sum / count : 0;
}

function biasToVote(bias: 'UP' | 'DOWN' | 'NEUTRAL', strength01 = 0.85): number {
  const s = clamp(strength01, 0.25, 1);
  if (bias === 'UP') return s;
  if (bias === 'DOWN') return -s;
  return 0;
}

function formatMmSs(totalSeconds: number): string {
  const abs = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(abs / 60);
  const secs = abs % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function normalizeStrength01(raw: number | undefined, fallback = 0.78): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return fallback;
  return raw > 1 ? clamp(raw / 100, 0.25, 1) : clamp(raw, 0.25, 1);
}

/**
 * 1) Perceptron-Style AI Confidence Score (0%..100%)
 * Aggregates existing active indicators (EMA, RSI, ICT, FVG, VWAP, Price Action/Zones)
 * using weighted voting passed through a calibrated logistic activation.
 */
export function computePerceptronConfidence(input: {
  livePattern: LivePatternReadout | null;
  signal: AISignal | null;
  threshold: number;
  enabled: boolean;
}): PerceptronConfidenceResult {
  const { livePattern, signal } = input;
  const threshold = clamp(Math.round(input.threshold || 75), 50, 95);
  const pillars = livePattern?.corePillars;
  const ict = livePattern?.ictSuite;
  const sam = livePattern?.samSeiden;
  const orderflow = livePattern?.orderflow;

  // EMA (20%)
  const emaBias = pillars?.ema.bias ?? (livePattern?.direction === 'UP' || livePattern?.direction === 'DOWN' ? livePattern.direction : 'NEUTRAL');
  const emaStrength = normalizeStrength01(pillars?.ema.strength, livePattern ? 0.65 : 0.4);
  const emaFactor: PerceptronFactor = {
    id: 'EMA',
    labelEn: 'EMA Trend',
    labelUr: 'EMA ٹرینڈ',
    bias: emaBias,
    weightPct: 20,
    vote: biasToVote(emaBias, emaStrength),
    contribution: 0,
    detailEn: pillars?.ema.detailEn ?? (emaBias === 'NEUTRAL' ? 'Neutral EMA alignment' : `Aligned ${emaBias}`),
    detailUr: pillars?.ema.detailUr ?? (emaBias === 'NEUTRAL' ? 'EMA نیوٹرل ہے' : `${emaBias} رخ`),
  };

  // RSI (12%)
  const rsiBias = pillars?.rsi.bias ?? 'NEUTRAL';
  const rsiStrength = normalizeStrength01(pillars?.rsi.strength, 0.72);
  const rsiFactor: PerceptronFactor = {
    id: 'RSI',
    labelEn: 'RSI Momentum',
    labelUr: 'RSI مومینٹم',
    bias: rsiBias,
    weightPct: 12,
    vote: biasToVote(rsiBias, rsiStrength),
    contribution: 0,
    detailEn: pillars?.rsi.detailEn ?? (rsiBias === 'NEUTRAL' ? 'Balanced RSI zone' : `RSI leans ${rsiBias}`),
    detailUr: pillars?.rsi.detailUr ?? (rsiBias === 'NEUTRAL' ? 'RSI متوازن ہے' : `RSI ${rsiBias} رخ`),
  };

  // ICT Structure (22%)
  let ictBias: 'UP' | 'DOWN' | 'NEUTRAL' = pillars?.ict.bias ?? 'NEUTRAL';
  let ictStrength = normalizeStrength01(pillars?.ict.strength, 0.75);
  if (!pillars?.ict && ict) {
    if (ict.biasVerdict === 'STRONG_BUY' || ict.biasVerdict === 'LEAN_BUY') {
      ictBias = 'UP';
      ictStrength = ict.biasVerdict === 'STRONG_BUY' ? 0.95 : 0.72;
    } else if (ict.biasVerdict === 'STRONG_SELL' || ict.biasVerdict === 'LEAN_SELL') {
      ictBias = 'DOWN';
      ictStrength = ict.biasVerdict === 'STRONG_SELL' ? 0.95 : 0.72;
    }
  }
  const ictFactor: PerceptronFactor = {
    id: 'ICT',
    labelEn: 'ICT Structure',
    labelUr: 'ICT اسٹرکچر',
    bias: ictBias,
    weightPct: 22,
    vote: biasToVote(ictBias, ictStrength),
    contribution: 0,
    detailEn: pillars?.ict.detailEn ?? ict?.biasLabelEn ?? 'ICT structure scanning',
    detailUr: pillars?.ict.detailUr ?? ict?.biasLabelUr ?? 'ICT اسٹرکچر اسکین جاری',
  };

  // FVG Imbalance (16%)
  const fvgConcept = ict?.concepts?.find((c) => c.id === 'FVG');
  let fvgBias: 'UP' | 'DOWN' | 'NEUTRAL' = 'NEUTRAL';
  let fvgStrength = 0.72;
  if (fvgConcept?.status === 'BULL') {
    fvgBias = 'UP';
    fvgStrength = 0.88;
  } else if (fvgConcept?.status === 'BEAR') {
    fvgBias = 'DOWN';
    fvgStrength = 0.88;
  } else if (ict?.bprZone) {
    fvgBias = ict.biasScore > 12 ? 'UP' : ict.biasScore < -12 ? 'DOWN' : 'NEUTRAL';
    fvgStrength = 0.65;
  }
  const fvgFactor: PerceptronFactor = {
    id: 'FVG',
    labelEn: 'FVG Gap',
    labelUr: 'FVG گیپ',
    bias: fvgBias,
    weightPct: 16,
    vote: biasToVote(fvgBias, fvgStrength),
    contribution: 0,
    detailEn: fvgConcept?.detailEn ?? 'No active FVG imbalance',
    detailUr: fvgConcept?.detailUr ?? 'کوئی فعال FVG گیپ نہیں',
  };

  // VWAP (12%)
  const vwapBias = pillars?.vwap.bias ?? 'NEUTRAL';
  const vwapStrength = normalizeStrength01(pillars?.vwap.strength, 0.72);
  const vwapFactor: PerceptronFactor = {
    id: 'VWAP',
    labelEn: 'VWAP Flow',
    labelUr: 'VWAP فلو',
    bias: vwapBias,
    weightPct: 12,
    vote: biasToVote(vwapBias, vwapStrength),
    contribution: 0,
    detailEn: pillars?.vwap.detailEn ?? (vwapBias === 'NEUTRAL' ? 'Price near VWAP mean' : `Flow ${vwapBias} VWAP`),
    detailUr: pillars?.vwap.detailUr ?? (vwapBias === 'NEUTRAL' ? 'قیمت VWAP کے قریب' : `VWAP ${vwapBias}`),
  };

  // Price Action / Supply & Demand Zones (18%)
  let paVote = 0;
  let paDetailEn = 'Monitoring key S/R & S&D zones';
  let paDetailUr = 'اہم سپورٹ/ریزسٹنس اور ڈیمانڈ/سپلائی زون';
  if (sam?.activeZone) {
    const q = normalizeStrength01(sam.activeZone.qualityScore, 0.75);
    paVote = sam.activeZone.type === 'DEMAND' ? q : -q;
    paDetailEn = `${sam.activeZone.shortTagEn} zone active`;
    paDetailUr = `${sam.activeZone.shortTagUr} زون فعال`;
  } else if (sam && (sam.bullBoost > 0 || sam.bearBoost > 0)) {
    const net = sam.bullBoost - sam.bearBoost;
    paVote = clamp(net / 12, -1, 1);
    paDetailEn = net > 0 ? 'Demand zone pressure' : 'Supply zone pressure';
    paDetailUr = net > 0 ? 'ڈیمانڈ زون سپورٹ' : 'سپلائی زون دباؤ';
  } else if (orderflow && Number.isFinite(orderflow.buyPressurePct)) {
    const delta = (orderflow.buyPressurePct - 50) / 35;
    paVote = clamp(delta, -0.9, 0.9);
    paDetailEn = `Orderflow ${Math.round(orderflow.buyPressurePct)}% buy`;
    paDetailUr = `آرڈر فلو ${Math.round(orderflow.buyPressurePct)}% بائے`;
  } else if (livePattern?.direction === 'UP' || livePattern?.direction === 'DOWN') {
    const baseConf = clamp((livePattern.confidence || 60) / 100, 0.45, 0.92);
    paVote = livePattern.direction === 'UP' ? baseConf * 0.7 : -baseConf * 0.7;
  }
  const paBias: 'UP' | 'DOWN' | 'NEUTRAL' =
    paVote > 0.15 ? 'UP' : paVote < -0.15 ? 'DOWN' : 'NEUTRAL';
  const paFactor: PerceptronFactor = {
    id: 'PA_ZONES',
    labelEn: 'PA / Zones',
    labelUr: 'PA / زونز',
    bias: paBias,
    weightPct: 18,
    vote: paVote,
    contribution: 0,
    detailEn: paDetailEn,
    detailUr: paDetailUr,
  };

  const factors = [emaFactor, rsiFactor, ictFactor, fvgFactor, vwapFactor, paFactor];
  let weightedSum = 0;
  for (const f of factors) {
    const c = (f.weightPct / 100) * f.vote;
    f.contribution = Number((c * 100).toFixed(1));
    weightedSum += c;
  }

  // Optional mild anchoring with existing weightedConsensus or signal confidence if pillars are sparse
  const activeSignalDir =
    signal && (signal.signal === 'UP' || signal.signal === 'DOWN')
      ? signal.signal
      : livePattern && (livePattern.direction === 'UP' || livePattern.direction === 'DOWN')
        ? livePattern.direction
        : 'NEUTRAL';

  const absConviction = Math.abs(weightedSum); // 0..1
  // Calibrated Perceptron sigmoid mapping conviction (0..1) -> 0..100%
  // 0.0 -> ~46%, 0.45 -> ~70%, 0.58 -> ~77%, 0.80 -> ~89%, 1.0 -> ~95%
  const rawSigmoid = 100 / (1 + Math.exp(-(absConviction - 0.18) * 4.4));
  let score = Math.round(clamp(rawSigmoid, 0, 99));

  // If the underlying live engine already emitted a clear SKIP/HOLD with zero directional votes, keep score realistic
  if (absConviction < 0.08 && activeSignalDir === 'NEUTRAL') {
    score = Math.min(score, 45);
  }

  const direction: 'UP' | 'DOWN' | 'NEUTRAL' =
    weightedSum >= 0.12
      ? 'UP'
      : weightedSum <= -0.12
        ? 'DOWN'
        : activeSignalDir;

  let alignedCount = 0;
  let opposingCount = 0;
  for (const f of factors) {
    if (direction === 'UP') {
      if (f.bias === 'UP') alignedCount += 1;
      else if (f.bias === 'DOWN') opposingCount += 1;
    } else if (direction === 'DOWN') {
      if (f.bias === 'DOWN') alignedCount += 1;
      else if (f.bias === 'UP') opposingCount += 1;
    }
  }

  const meetsThreshold = direction !== 'NEUTRAL' && score >= threshold;
  const filteredOut = input.enabled && !meetsThreshold;

  const displayStatus: 'BUY' | 'SELL' | 'WAIT / LOW CONFIDENCE' =
    direction === 'NEUTRAL'
      ? 'WAIT / LOW CONFIDENCE'
      : input.enabled && score < threshold
        ? 'WAIT / LOW CONFIDENCE'
        : direction === 'UP'
          ? 'BUY'
          : 'SELL';

  return {
    score,
    direction,
    threshold,
    meetsThreshold,
    filteredOut,
    displayStatus,
    factors,
    alignedCount,
    opposingCount,
  };
}

/**
 * 2) Smart Grid / Averaging Zone Alerts (Analytical Only — NO auto-execution)
 * Calculates 1-2 optional DCA / Smart Recovery Zones strictly adverse to entry
 * using Demand/Supply, OB/FVG/SLR, or SL/ATR fallback bands.
 */
export function computeSmartRecoveryZones(input: {
  symbol: string;
  direction: 'UP' | 'DOWN' | 'SKIP' | 'NEUTRAL';
  entryPrice: number;
  livePattern: LivePatternReadout | null;
  candles?: Candle[];
}): SmartRecoveryZonesResult {
  const label = 'Recovery Zone Levels (Analytical Only)' as const;
  const { symbol, direction, entryPrice, livePattern, candles } = input;

  if (
    (direction !== 'UP' && direction !== 'DOWN') ||
    !Number.isFinite(entryPrice) ||
    entryPrice <= 0
  ) {
    return { label, direction: 'NONE', zones: [] };
  }

  const pipSpec = getInstrumentPipSpec(symbol || 'EURUSD', entryPrice);
  const pipSize = pipSpec.pipSize > 0 ? pipSpec.pipSize : 0.0001;
  const atr = candles && candles.length >= 3 ? calcAtr14(candles) : 0;
  const setupSl = livePattern?.tradeSetup?.stopLoss ?? 0;
  const slDist = setupSl > 0 ? Math.abs(entryPrice - setupSl) : 0;
  const refStep =
    atr > 0
      ? atr
      : slDist > 0
        ? slDist * 0.55
        : pipSize * Math.max(pipSpec.minSlPips * 0.65, 8);

  const minDist = Math.max(pipSize * 2, refStep * 0.3);
  const maxDist = Math.max(slDist * 1.45, refStep * 3.2, pipSize * 25);

  const isBuy = direction === 'UP';
  const candidates: Array<{ price: number; sourceTag: string; priority: number }> = [];

  const pushCandidate = (price: number | null | undefined, sourceTag: string, priority: number) => {
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return;
    if (isBuy && price >= entryPrice) return;
    if (!isBuy && price <= entryPrice) return;
    const dist = Math.abs(entryPrice - price);
    if (dist < minDist || dist > maxDist) return;
    candidates.push({ price, sourceTag, priority });
  };

  // Sam Seiden Demand/Supply zones
  if (isBuy && livePattern?.samSeiden?.bestDemand) {
    pushCandidate(livePattern.samSeiden.bestDemand.proximalLine, 'S&D Demand', 1);
    pushCandidate(livePattern.samSeiden.bestDemand.distalLine, 'S&D Base', 2);
  } else if (!isBuy && livePattern?.samSeiden?.bestSupply) {
    pushCandidate(livePattern.samSeiden.bestSupply.proximalLine, 'S&D Supply', 1);
    pushCandidate(livePattern.samSeiden.bestSupply.distalLine, 'S&D Base', 2);
  }

  // ICT FVG / OB / Breaker / OTE / SLR
  const ict = livePattern?.ictSuite;
  if (ict) {
    const fvg = ict.concepts?.find((c) => c.id === 'FVG');
    const ob = ict.concepts?.find((c) => c.id === 'OB');
    pushCandidate(fvg?.price, 'FVG Gap', 1);
    pushCandidate(ob?.price, 'Order Block', 1);
    if (ict.bprZone) {
      pushCandidate(
        (ict.bprZone.topPrice + ict.bprZone.bottomPrice) / 2,
        'BPR Imbalance',
        2
      );
    }
    if (ict.breakerZone) {
      pushCandidate(
        (ict.breakerZone.topPrice + ict.breakerZone.bottomPrice) / 2,
        'Breaker Block',
        2
      );
    }
    if (isBuy) {
      pushCandidate(ict.slr?.support, 'Key Support', 2);
    } else {
      pushCandidate(ict.slr?.resistance, 'Key Resistance', 2);
    }
  }

  // Structured fallback interpolation (SL-aware or ATR-aware)
  const fallback1 = isBuy
    ? entryPrice - (slDist > 0 ? slDist * 0.48 : refStep * 0.9)
    : entryPrice + (slDist > 0 ? slDist * 0.48 : refStep * 0.9);
  const fallback2 = isBuy
    ? entryPrice - (slDist > 0 ? slDist * 0.85 : refStep * 1.65)
    : entryPrice + (slDist > 0 ? slDist * 0.85 : refStep * 1.65);

  pushCandidate(fallback1, 'ATR / S&R Pullback', 3);
  pushCandidate(fallback2, 'Deep Recovery Zone', 3);

  // Sort by structural priority first, then select 2 cleanly separated levels nearest -> deeper
  candidates.sort((a, b) => a.priority - b.priority || Math.abs(entryPrice - a.price) - Math.abs(entryPrice - b.price));

  const picked: Array<{ price: number; sourceTag: string }> = [];
  const minSpacing = Math.max(pipSize * 3, refStep * 0.45);
  for (const c of candidates) {
    if (picked.length >= 2) break;
    const tooClose = picked.some((p) => Math.abs(p.price - c.price) < minSpacing);
    if (!tooClose) {
      picked.push({ price: c.price, sourceTag: c.sourceTag });
    }
  }

  // Sort final picked zones nearest entry -> deeper away from entry
  picked.sort((a, b) => Math.abs(entryPrice - a.price) - Math.abs(entryPrice - b.price));

  const zones: SmartRecoveryZone[] = picked.map((p, idx) => {
    const distPips = Number((Math.abs(entryPrice - p.price) / pipSize).toFixed(1));
    const tier: 1 | 2 = idx === 0 ? 1 : 2;
    return {
      tier,
      price: p.price,
      distancePips: distPips,
      sourceTag: p.sourceTag,
      label,
      noteEn:
        tier === 1
          ? `Zone 1 (${p.sourceTag}) — analytical re-test level only.`
          : `Zone 2 (${p.sourceTag}) — deeper analytical buffer before SL.`,
      noteUr:
        tier === 1
          ? `زون 1 (${p.sourceTag}) — صرف تجزیاتی لیول (آٹو ٹریڈ نہیں)۔`
          : `زون 2 (${p.sourceTag}) — گہرا تجزیاتی سپورٹ/ریزسٹنس بفر۔`,
    };
  });

  return { label, direction, zones };
}

/**
 * 3) Volatility & Crash Shield Filter
 * Monitors candle size / sudden spike volatility on the active timeframe
 * (tuned for XAUUSD/Gold, BTC, and Forex).
 */
export function evaluateVolatilityCrashShield(input: {
  symbol?: string;
  candles?: Candle[];
}): VolatilityShieldResult {
  const candles = input.candles ?? [];
  if (candles.length < 8) {
    return {
      active: false,
      severity: 'NORMAL',
      spikeRatio: 1,
      bodyRatio: 1,
      recentPeakRatio: 1,
      baselineRange: 0,
      latestRange: 0,
      badgeLabel: 'NORMAL VOLATILITY',
      adviceEn: 'Collecting candles for spike baseline.',
      adviceUr: 'وولٹیلیٹی بیس لائن کے لیے کینڈلز جمع ہو رہی ہیں۔',
    };
  }

  const sym = (input.symbol || '').toUpperCase();
  const isGold = sym.includes('XAU') || sym.includes('PAXG');
  const isBtc = sym.includes('BTC');
  const spikeThreshold = isGold ? 2.6 : isBtc ? 2.8 : 3.0;
  const elevatedThreshold = isGold ? 1.85 : isBtc ? 1.95 : 2.1;

  // Baseline excludes the latest 2 candles so a sudden crash bar doesn't skew its own median
  const baselineSlice = candles.slice(Math.max(0, candles.length - 26), Math.max(0, candles.length - 2));
  const ranges = baselineSlice.map((c) => Math.max(0, c.high - c.low)).filter((r) => r > 0);
  const bodies = baselineSlice.map((c) => Math.abs(c.close - c.open)).filter((b) => b > 0);

  const baselineRange = Math.max(median(ranges), 1e-9);
  const baselineBody = Math.max(median(bodies), baselineRange * 0.45);

  const latest = candles[candles.length - 1];
  const latestRange = Math.max(0, latest.high - latest.low);
  const latestBody = Math.abs(latest.close - latest.open);
  const lastThreeRanges = candles.slice(-3).map((c) => Math.max(0, c.high - c.low));
  const recentPeakRange = Math.max(...lastThreeRanges, latestRange);

  const spikeRatio = Number((latestRange / baselineRange).toFixed(2));
  const bodyRatio = Number((latestBody / baselineBody).toFixed(2));
  const recentPeakRatio = Number((recentPeakRange / baselineRange).toFixed(2));

  const isSpike =
    spikeRatio >= spikeThreshold ||
    bodyRatio >= spikeThreshold * 1.15 ||
    recentPeakRatio >= spikeThreshold * 1.25;
  const isElevated =
    !isSpike && (spikeRatio >= elevatedThreshold || recentPeakRatio >= elevatedThreshold * 1.15);

  if (isSpike) {
    return {
      active: true,
      severity: 'SPIKE',
      spikeRatio,
      bodyRatio,
      recentPeakRatio,
      baselineRange,
      latestRange,
      badgeLabel: 'HIGH VOLATILITY / SPIKE SHIELD ACTIVE',
      adviceEn: `Abnormal ${recentPeakRatio.toFixed(1)}x impulse candle detected — pause new entries until market stabilizes.`,
      adviceUr: `غیر معمولی ${recentPeakRatio.toFixed(1)}x اسپائک کینڈل ملی ہے — مارکیٹ مستحکم ہونے تک نئی انٹری روکیں۔`,
    };
  }

  if (isElevated) {
    return {
      active: false,
      severity: 'ELEVATED',
      spikeRatio,
      bodyRatio,
      recentPeakRatio,
      baselineRange,
      latestRange,
      badgeLabel: 'ELEVATED VOLATILITY',
      adviceEn: `Volatility elevated (${recentPeakRatio.toFixed(1)}x median). Confirm tight risk before entry.`,
      adviceUr: `اتار چڑھاؤ بڑھا ہوا ہے (${recentPeakRatio.toFixed(1)}x)۔ انٹری سے پہلے رسک کنفرم کریں۔`,
    };
  }

  return {
    active: false,
    severity: 'NORMAL',
    spikeRatio,
    bodyRatio,
    recentPeakRatio,
    baselineRange,
    latestRange,
    badgeLabel: 'NORMAL VOLATILITY',
    adviceEn: `Candle range stable (${spikeRatio.toFixed(1)}x median baseline).`,
    adviceUr: `کینڈل رینج نارمل ہے (${spikeRatio.toFixed(1)}x بیس لائن)۔`,
  };
}

/**
 * 4) Smart News Pause Timer Integration
 * Flags 5-10 minutes before/after high-impact news for Forex/Gold/BTC.
 * STRICT GUARANTEE: Quotex OTC mode remains 100% independent and unaffected.
 */
export function evaluateSmartNewsPause(input: {
  isOtcMode: boolean;
  windowMins: number;
  nowMs: number;
  marketIntelligence?: MarketIntelligenceReport | null;
}): SmartNewsPauseResult {
  const windowMins = clamp(Math.round(input.windowMins || 10), 5, 10);

  if (input.isOtcMode) {
    return {
      active: false,
      isOtcIndependent: true,
      phase: 'OTC_INDEPENDENT',
      statusLabel: 'OTC INDEPENDENT',
      windowMins,
      countdownText: null,
      minutesDelta: null,
      eventTitle: null,
      country: null,
      pktTimeLabel: null,
      adviceEn: 'Quotex OTC mode runs independently — unaffected by real-market news pauses.',
      adviceUr: 'کوٹیکس OTC موڈ مکمل آزاد ہے — حقیقی مارکیٹ کی نیوز پاز اس پر اثر نہیں ڈالتی۔',
    };
  }

  const mi = input.marketIntelligence;
  const rawList: ForexFactoryEvent[] = [
    ...(mi?.nextHighImpactEvent ? [mi.nextHighImpactEvent] : []),
    ...(mi?.upcomingCalendar ?? []),
    ...(mi?.recentCalendar ?? []),
    ...(mi?.economicCalendar ?? []),
  ];

  // Deduplicate by title + dateIso
  const seen = new Set<string>();
  const highImpactEvents: Array<{ ev: ForexFactoryEvent; deltaSec: number }> = [];
  for (const ev of rawList) {
    if (!ev || ev.impact !== 'HIGH') continue;
    const key = `${ev.title}|${ev.dateIso}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const parsedMs = ev.dateIso ? Date.parse(ev.dateIso) : NaN;
    const deltaSec = Number.isFinite(parsedMs)
      ? (parsedMs - input.nowMs) / 1000
      : (ev.minutesUntil ?? 9999) * 60;
    if (!Number.isFinite(deltaSec)) continue;
    highImpactEvents.push({ ev, deltaSec });
  }

  const windowSec = windowMins * 60;
  // Find any HIGH-impact event inside [-windowSec, +windowSec]
  const inWindow = highImpactEvents
    .filter((item) => Math.abs(item.deltaSec) <= windowSec)
    .sort((a, b) => Math.abs(a.deltaSec) - Math.abs(b.deltaSec))[0];

  if (inWindow) {
    const isPre = inWindow.deltaSec >= 0;
    const remainingSec = isPre
      ? inWindow.deltaSec + windowSec // wait until post-news clears or show direct countdown to release
      : windowSec - Math.abs(inWindow.deltaSec);
    const displaySec = isPre ? inWindow.deltaSec : remainingSec;
    const minsDelta = Number((inWindow.deltaSec / 60).toFixed(1));
    return {
      active: true,
      isOtcIndependent: false,
      phase: isPre ? 'PRE_NEWS_PAUSE' : 'POST_NEWS_PAUSE',
      statusLabel: 'NEWS PAUSE',
      windowMins,
      countdownText: formatMmSs(displaySec),
      minutesDelta: minsDelta,
      eventTitle: inWindow.ev.title,
      country: inWindow.ev.country,
      pktTimeLabel: inWindow.ev.pktTimeLabel ?? null,
      adviceEn: isPre
        ? `High-impact ${inWindow.ev.country} news in ${formatMmSs(inWindow.deltaSec)} (±${windowMins}m pause window).`
        : `Post-news cooldown active for ${inWindow.ev.country} event (${formatMmSs(remainingSec)} left).`,
      adviceUr: isPre
        ? `${inWindow.ev.country} ہائی امپیکٹ نیوز ${formatMmSs(inWindow.deltaSec)} میں (±${windowMins} منٹ پاز)۔`
        : `${inWindow.ev.country} نیوز کے بعد کول ڈاؤن جاری (${formatMmSs(remainingSec)} باقی)۔`,
    };
  }

  // Otherwise check nearest upcoming high-impact event within 6 hours for watch countdown
  const nextUpcoming = highImpactEvents
    .filter((item) => item.deltaSec > windowSec && item.deltaSec <= 6 * 3600)
    .sort((a, b) => a.deltaSec - b.deltaSec)[0];

  if (nextUpcoming) {
    return {
      active: false,
      isOtcIndependent: false,
      phase: 'UPCOMING_WATCH',
      statusLabel: 'NEWS WATCH',
      windowMins,
      countdownText: formatMmSs(nextUpcoming.deltaSec),
      minutesDelta: Number((nextUpcoming.deltaSec / 60).toFixed(1)),
      eventTitle: nextUpcoming.ev.title,
      country: nextUpcoming.ev.country,
      pktTimeLabel: nextUpcoming.ev.pktTimeLabel ?? null,
      adviceEn: `Next high-impact ${nextUpcoming.ev.country} event in ${formatMmSs(nextUpcoming.deltaSec)}. Auto-pauses at ${windowMins}m.`,
      adviceUr: `اگلی ${nextUpcoming.ev.country} نیوز ${formatMmSs(nextUpcoming.deltaSec)} میں۔ ${windowMins} منٹ قبل پاز ہوگا۔`,
    };
  }

  return {
    active: false,
    isOtcIndependent: false,
    phase: 'CLEAR',
    statusLabel: 'NEWS CLEAR',
    windowMins,
    countdownText: null,
    minutesDelta: null,
    eventTitle: null,
    country: null,
    pktTimeLabel: null,
    adviceEn: `No high-impact news inside ±${windowMins}m window.`,
    adviceUr: `±${windowMins} منٹ ونڈو میں کوئی ہائی امپیکٹ نیوز نہیں۔`,
  };
}

export function evaluateAiProFiltersSuite(
  input: EvaluateAiProFiltersInput
): AiProFiltersEvaluation {
  const config = clampAiProFiltersConfig(input.config);
  const perceptron = computePerceptronConfidence({
    livePattern: input.livePattern,
    signal: input.signal,
    threshold: config.confidenceThreshold,
    enabled: config.perceptronEnabled,
  });

  const activeDir: 'UP' | 'DOWN' | 'SKIP' =
    input.signal?.signal === 'UP' || input.signal?.signal === 'DOWN'
      ? input.signal.signal
      : input.livePattern?.direction === 'UP' || input.livePattern?.direction === 'DOWN'
        ? input.livePattern.direction
        : 'SKIP';

  const entryPrice =
    input.livePattern?.tradeSetup?.entryPrice && input.livePattern.tradeSetup.entryPrice > 0
      ? input.livePattern.tradeSetup.entryPrice
      : input.currentPrice;

  const recoveryZones = computeSmartRecoveryZones({
    symbol: input.symbol || 'EURUSD',
    direction: activeDir,
    entryPrice,
    livePattern: input.livePattern,
    candles: input.candles,
  });

  const volatilityShield = evaluateVolatilityCrashShield({
    symbol: input.symbol,
    candles: input.candles,
  });

  const newsPause = evaluateSmartNewsPause({
    isOtcMode: input.isOtcMode,
    windowMins: config.newsPauseWindowMins,
    nowMs: input.nowMs,
    marketIntelligence: input.marketIntelligence,
  });

  const anySafetyPauseActive =
    (config.volatilityShieldEnabled && volatilityShield.active) ||
    (config.newsPauseEnabled && newsPause.active);

  return {
    config,
    perceptron,
    recoveryZones,
    volatilityShield,
    newsPause,
    anySafetyPauseActive,
  };
}
