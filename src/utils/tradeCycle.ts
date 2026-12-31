import type { AISignal, TradeDirection } from '../types/trading.ts';
import {
  formatExpiryLabel,
  formatExpiryLabelUr,
  type LivePatternReadout,
} from './patternEngine.ts';

export type TradeCyclePhase = 'WAITING' | 'PRE_ALERT' | 'GET_READY' | 'LOCKED' | 'NEXT_READY';

export interface PreAlertSetup {
  direction: TradeDirection;
  startedAt: number;
  targetEntryAt: number;
  leadSeconds: number;
  patternName: string;
  patternNameUr: string;
  confidence: number;
  checksPassed: number;
  totalChecks: number;
}

export interface PendingTradeSetup {
  direction: TradeDirection;
  startedAt: number;
  verifyUntil: number;
  initialPrice: number;
  patternName: string;
  patternNameUr: string;
  confidence: number;
  checksPassed: number;
  totalChecks: number;
}

export interface LockedTradeCall {
  id: string;
  asset: string;
  direction: TradeDirection;
  entryPrice: number;
  lockedAt: number;
  expirySeconds: number;
  expiresAt: number;
  candleTime: number;
  confidence: number;
  patternName: string;
  patternNameUr: string;
  checksPassed: number;
  totalChecks: number;
  reasonEn: string;
  reasonUr: string;
  experienceNoteEn: string;
  experienceNoteUr: string;
  source: 'engine' | 'gemini';
  mode?: 'binary' | 'forex';
  stopLoss?: number;
  takeProfit?: number;
  takeProfit2?: number;
  takeProfit3?: number;
  tp1Hit?: boolean;
  recommendedMinutes?: number;
  targetWindowEn?: string;
  targetWindowUr?: string;
  exitRuleEn?: string;
  exitRuleUr?: string;
  weightedScore?: number;
  holdLabelEn?: string;
  holdLabelUr?: string;
  estimatedHoldMinutes?: number;
  holdClass?: 'SCALP' | 'INTRADAY' | 'SWING' | 'POSITION_1D';
  oneMinuteStatus?: 'READY' | 'PULLBACK' | 'OVEREXTENDED' | 'NEUTRAL';
  forecastSummaryEn?: string;
  forecastSummaryUr?: string;
  trapTitleEn?: string;
  trapTitleUr?: string;
}

export interface CompletedCycleOutcome {
  id: string;
  asset: string;
  direction: TradeDirection;
  entryPrice: number;
  exitPrice: number;
  expirySeconds: number;
  outcome: 'PROFIT' | 'LOSS' | 'TIE';
  patternName: string;
  patternNameUr: string;
  confidence: number;
  settledAt: number;
  settledCandleTime: number;
}

export interface TradeCycleState {
  phase: TradeCyclePhase;
  asset: string;
  expirySeconds: number;
  mode?: 'binary' | 'forex';
  waitStartedAt: number;
  preAlert: PreAlertSetup | null;
  pending: PendingTradeSetup | null;
  locked: LockedTradeCall | null;
  lastOutcome: CompletedCycleOutcome | null;
  /** Minimum cooldown after settlement before auto-starting next candle wait */
  nextReadyUntil: number;
}

export const GET_READY_VERIFY_MS = 1500;

export function getCycleThresholds(expirySeconds: number, isOtc: boolean) {
  if (isOtc) {
    return {
      minWeightedScore: expirySeconds <= 30 ? 59 : expirySeconds <= 60 ? 61 : 63,
      minConfidence: expirySeconds <= 30 ? 65 : expirySeconds <= 60 ? 67 : 69,
      minChecks: 3,
      verifyMs: expirySeconds <= 30 ? 220 : expirySeconds <= 60 ? 320 : 450,
    };
  }
  if (expirySeconds >= 3600) {
    return {
      minWeightedScore: 63,
      minConfidence: 67,
      minChecks: 3,
      verifyMs: 350,
    };
  }
  return {
    minWeightedScore: expirySeconds >= 300 ? 65 : expirySeconds <= 30 ? 63 : 64,
    minConfidence: 68,
    minChecks: 3,
    verifyMs: expirySeconds <= 30 ? 280 : expirySeconds <= 60 ? 400 : 450,
  };
}

export function createInitialTradeCycle(
  asset: string,
  expirySeconds: number,
  nowMs = Date.now(),
  mode: 'binary' | 'forex' = 'binary'
): TradeCycleState {
  return {
    phase: 'WAITING',
    asset,
    expirySeconds,
    mode,
    waitStartedAt: nowMs,
    preAlert: null,
    pending: null,
    locked: null,
    lastOutcome: null,
    nextReadyUntil: 0,
  };
}

export function settleDirectionPrice(
  direction: TradeDirection,
  entryPrice: number,
  exitPrice: number
): 'PROFIT' | 'LOSS' | 'TIE' {
  const d = entryPrice >= 500 ? 2 : entryPrice >= 20 ? 3 : 5;
  const re = Number(entryPrice.toFixed(d));
  const rx = Number(exitPrice.toFixed(d));
  if (!Number.isFinite(re) || !Number.isFinite(rx) || rx === re) return 'TIE';
  if (direction === 'UP') return rx > re ? 'PROFIT' : 'LOSS';
  return rx < re ? 'PROFIT' : 'LOSS';
}

export function startNewTradeCycle(
  state: TradeCycleState,
  nowMs = Date.now()
): TradeCycleState {
  return {
    ...state,
    phase: 'WAITING',
    waitStartedAt: nowMs,
    preAlert: null,
    pending: null,
    locked: null,
    nextReadyUntil: 0,
  };
}

export function lockGeminiSignalCycle(
  state: TradeCycleState,
  signal: AISignal,
  entryPrice: number,
  expirySeconds: number,
  candleTime: number,
  nowMs = Date.now()
): TradeCycleState {
  const isOtcAsset = /\(OTC\)/i.test(signal.asset);
  const minWeightedScore = isOtcAsset ? 61 : expirySeconds >= 3600 ? 64 : expirySeconds >= 300 ? 67 : 64;
  if (
    state.phase === 'LOCKED' ||
    state.phase === 'GET_READY' ||
    signal.signal === 'SKIP' ||
    !signal.shouldTrade ||
    signal.tradeVerdictStatus === 'WRONG_TRADE' ||
    (typeof signal.weightedScore === 'number' && signal.weightedScore < minWeightedScore)
  ) {
    return state;
  }
  if (entryPrice <= 0) return state;

  return {
    ...state,
    phase: 'LOCKED',
    asset: signal.asset,
    expirySeconds,
    mode: state.mode ?? (isOtcAsset ? 'binary' : 'forex'),
    preAlert: null,
    pending: null,
    locked: {
      id: `cyc-${candleTime || Math.floor(nowMs / Math.max(1000, expirySeconds * 1000))}-${signal.signal}-${expirySeconds}`,
      asset: signal.asset,
      direction: signal.signal,
      entryPrice,
      lockedAt: nowMs,
      expirySeconds,
      expiresAt: nowMs + expirySeconds * 1000,
      mode: state.mode ?? (isOtcAsset ? 'binary' : 'forex'),
      candleTime,
      confidence: signal.confidence,
      patternName: signal.patternDetected,
      patternNameUr: signal.patternDetected,
      checksPassed: 5,
      totalChecks: 6,
      reasonEn: signal.shortVerdictEn || signal.summaryEn,
      reasonUr: signal.shortVerdictUr || signal.summaryUr,
      experienceNoteEn: signal.experienceNote,
      experienceNoteUr: signal.experienceNote,
      source: 'gemini',
      stopLoss: signal.tradeSetup?.stopLoss,
      takeProfit: signal.tradeSetup?.takeProfit1,
      takeProfit2: signal.tradeSetup?.takeProfit2,
      recommendedMinutes:
        signal.recommendedMinutes ?? Number((expirySeconds / 60).toFixed(expirySeconds < 60 ? 2 : 0)),
      targetWindowEn: signal.targetWindowEn,
      targetWindowUr: signal.targetWindowUr,
      exitRuleEn: signal.exitRuleEn,
      exitRuleUr: signal.exitRuleUr,
      weightedScore: signal.weightedScore,
    },
    nextReadyUntil: 0,
  };
}

export interface LockConfirmedRadarInput {
  state: TradeCycleState;
  asset: string;
  direction: TradeDirection;
  entryPrice: number;
  expirySeconds: number;
  candleTime: number;
  confidence: number;
  patternName?: string;
  patternNameUr?: string;
  checksPassed?: number;
  totalChecks?: number;
  weightedScore?: number;
  mode?: 'binary' | 'forex';
  stopLoss?: number;
  takeProfit?: number;
  takeProfit2?: number;
  nowMs?: number;
}

/**
 * Locks a verified, user-clicked top confirmation alert directly into the active trade cycle
 * so clicking OPEN NOW reliably opens and tracks the trade on the chart.
 */
export function lockConfirmedRadarCycle(input: LockConfirmedRadarInput): TradeCycleState {
  const {
    state,
    asset,
    direction,
    entryPrice,
    expirySeconds,
    candleTime,
    confidence,
    patternName = 'Confirmed Setup',
    patternNameUr = 'کنفرم ٹریڈ سیٹ اپ',
    checksPassed = 4,
    totalChecks = 6,
    weightedScore,
    mode = 'binary',
    stopLoss,
    takeProfit,
    takeProfit2,
    nowMs = Date.now(),
  } = input;

  if (!Number.isFinite(entryPrice) || entryPrice <= 0) return state;
  if (state.phase === 'LOCKED' && state.locked && state.locked.asset === asset && state.locked.expiresAt > nowMs) {
    return state;
  }

  return {
    ...state,
    phase: 'LOCKED',
    asset,
    expirySeconds,
    mode,
    preAlert: null,
    pending: null,
    locked: {
      id: `cyc-${candleTime || Math.floor(nowMs / Math.max(1000, expirySeconds * 1000))}-${direction}-${expirySeconds}-rd`,
      asset,
      direction,
      entryPrice,
      lockedAt: nowMs,
      expirySeconds,
      expiresAt: nowMs + expirySeconds * 1000,
      candleTime,
      confidence,
      patternName,
      patternNameUr,
      checksPassed,
      totalChecks,
      reasonEn: `Opened from confirmed ${mode === 'forex' ? 'Forex' : 'Quotex OTC'} alert`,
      reasonUr: `کنفرم ${mode === 'forex' ? 'فوریکس' : 'کوٹیکس OTC'} الرٹ سے ٹریڈ لاک کی گئی`,
      experienceNoteEn: patternName,
      experienceNoteUr: patternNameUr,
      source: 'engine',
      mode,
      stopLoss,
      takeProfit,
      takeProfit2,
      weightedScore,
    },
    nextReadyUntil: 0,
  };
}

export interface AdvanceCycleInput {
  state: TradeCycleState;
  asset: string;
  expirySeconds: number;
  currentPrice: number;
  latestCandleTime: number;
  livePattern: LivePatternReadout | null;
  nowMs: number;
  mode?: 'binary' | 'forex';
  hasExternalActiveTrade?: boolean;
}

export interface AdvanceCycleResult {
  nextState: TradeCycleState;
  enteredPreAlert: PreAlertSetup | null;
  enteredGetReady: PendingTradeSetup | null;
  newlyLocked: LockedTradeCall | null;
  newlySettled: CompletedCycleOutcome | null;
  enteredNextReady: boolean;
}

/**
 * Pure, deterministic 4-stage disciplined state machine:
 *   WAITING    --(confirmed A+ setup)--> GET_READY (Horn/Vibrate + 2s double-check verification!)
 *   GET_READY  --(still confirmed after 2s)--> LOCKED (Entry chime + Vibrate + full expiry/SL-TP, NEVER flips!)
 *              --(invalidates during check)--> WAITING (Trap avoided!)
 *   LOCKED     --(countdown reaches 0 OR TP/SL hit in Forex)--> NEXT_READY ("Let's Start New Trade!")
 *   NEXT_READY --(next candle or manual click)--> WAITING
 */
export function advanceTradeCycle(input: AdvanceCycleInput): AdvanceCycleResult {
  const {
    state,
    asset,
    expirySeconds,
    currentPrice,
    latestCandleTime,
    livePattern,
    nowMs,
    hasExternalActiveTrade = false,
  } = input;
  const activeMode: 'binary' | 'forex' = input.mode ?? state.mode ?? 'binary';

  // Protect active LOCKED trades on the same asset from transient mode/expiry jitter,
  // but NEVER trap a user switching from 1D -> 15m/1m inside an old multi-hour/day timer!
  const lockedFitsSelectedTf = Boolean(
    state.locked &&
      !(state.locked.expirySeconds >= 14400 && expirySeconds <= 1800) &&
      !(state.locked.expirySeconds >= 3600 && expirySeconds <= 120)
  );
  const hasRunningSameAssetLock = Boolean(
    state.phase === 'LOCKED' &&
      state.locked &&
      state.asset === asset &&
      lockedFitsSelectedTf &&
      nowMs < state.locked.expiresAt
  );

  // Reset cleanly if user switched asset pair, timeframe horizon, or mode
  if (
    state.asset !== asset ||
    (!hasRunningSameAssetLock &&
      (state.expirySeconds !== expirySeconds || (state.mode ?? 'binary') !== activeMode))
  ) {
    return {
      nextState: createInitialTradeCycle(asset, expirySeconds, nowMs, activeMode),
      enteredPreAlert: null,
      enteredGetReady: null,
      newlyLocked: null,
      newlySettled: null,
      enteredNextReady: false,
    };
  }

  // Stage 3: LOCKED — NEVER flip UP/DOWN while countdown or Forex SL/TP is active!
  if (state.phase === 'LOCKED' && state.locked) {
    const locked = state.locked;
    const isForexLocked = (locked.mode ?? activeMode) === 'forex';
    // Guard against spread-tick / initial entry flicker triggering SL or TP in the first 4s after locking
    const pastEntryGrace = nowMs - locked.lockedAt >= 4000;
    const hasRunnerTp2 = Boolean(
      isForexLocked &&
        typeof locked.takeProfit2 === 'number' &&
        typeof locked.takeProfit === 'number' &&
        (locked.direction === 'UP'
          ? locked.takeProfit2 > locked.takeProfit
          : locked.takeProfit2 < locked.takeProfit)
    );
    const hitTp1 =
      isForexLocked &&
      pastEntryGrace &&
      typeof locked.takeProfit === 'number' &&
      currentPrice > 0 &&
      (locked.direction === 'UP'
        ? currentPrice >= locked.takeProfit
        : currentPrice <= locked.takeProfit);
    const hitTp2 =
      hasRunnerTp2 &&
      pastEntryGrace &&
      currentPrice > 0 &&
      (locked.direction === 'UP'
        ? currentPrice >= locked.takeProfit2!
        : currentPrice <= locked.takeProfit2!);

    // Real Forex Break-Even Profit-Lock: when TP1 hits on a trade with TP2 runner,
    // lock SL to Entry + 30% of TP1 distance (guaranteed green) and keep running to TP2!
    if (hasRunnerTp2 && hitTp1 && !locked.tp1Hit && !hitTp2) {
      const tp1Span = Math.abs(locked.takeProfit! - locked.entryPrice);
      const lockedProfitSl =
        locked.direction === 'UP'
          ? locked.entryPrice + tp1Span * 0.3
          : locked.entryPrice - tp1Span * 0.3;
      const upgradedState: TradeCycleState = {
        ...state,
        locked: {
          ...locked,
          tp1Hit: true,
          stopLoss: lockedProfitSl,
        },
      };
      return {
        nextState: upgradedState,
        enteredPreAlert: null,
        enteredGetReady: null,
        newlyLocked: null,
        newlySettled: null,
        enteredNextReady: false,
      };
    }

    const hitTp = hasRunnerTp2 ? hitTp2 : hitTp1;
    const hitSl =
      isForexLocked &&
      pastEntryGrace &&
      typeof locked.stopLoss === 'number' &&
      currentPrice > 0 &&
      (locked.direction === 'UP'
        ? currentPrice <= locked.stopLoss
        : currentPrice >= locked.stopLoss);

    if (!hitTp && !hitSl && nowMs < locked.expiresAt) {
      return {
        nextState: state,
        enteredPreAlert: null,
        enteredGetReady: null,
        newlyLocked: null,
        newlySettled: null,
        enteredNextReady: false,
      };
    }

    const exitPrice = currentPrice > 0 ? currentPrice : locked.entryPrice;
    const lockedProfitStopHit = Boolean(hitSl && locked.tp1Hit);
    const outcome =
      hitTp || lockedProfitStopHit
        ? 'PROFIT'
        : hitSl
          ? 'LOSS'
          : settleDirectionPrice(locked.direction, locked.entryPrice, exitPrice);

    const completed: CompletedCycleOutcome = {
      id: state.locked.id,
      asset: state.locked.asset,
      direction: state.locked.direction,
      entryPrice: state.locked.entryPrice,
      exitPrice,
      expirySeconds: state.locked.expirySeconds,
      outcome,
      patternName: state.locked.patternName,
      patternNameUr: state.locked.patternNameUr,
      confidence: state.locked.confidence,
      settledAt: nowMs,
      settledCandleTime: latestCandleTime,
    };

    const cooldownMs = expirySeconds <= 15 ? 550 : expirySeconds <= 30 ? 900 : 3500;
    return {
      nextState: {
        ...state,
        phase: 'NEXT_READY',
        preAlert: null,
        pending: null,
        locked: null,
        lastOutcome: completed,
        nextReadyUntil: nowMs + cooldownMs,
      },
      enteredPreAlert: null,
      enteredGetReady: null,
      newlyLocked: null,
      newlySettled: completed,
      enteredNextReady: true,
    };
  }

  // Stage 4: NEXT_READY — announce result + "Let's Start New Trade!" until cooldown or new candle
  if (state.phase === 'NEXT_READY') {
    const settledCandleTime = state.lastOutcome?.settledCandleTime ?? 0;
    const newCandleOpened =
      latestCandleTime > 0 && settledCandleTime > 0 && latestCandleTime > settledCandleTime;
    const cooldownDone = nowMs >= state.nextReadyUntil;

    if (cooldownDone && (newCandleOpened || expirySeconds < 60 || nowMs >= state.nextReadyUntil + 1500)) {
      return {
        nextState: {
          ...state,
          phase: 'WAITING',
          waitStartedAt: nowMs,
          preAlert: null,
          pending: null,
          nextReadyUntil: 0,
        },
        enteredPreAlert: null,
        enteredGetReady: null,
        newlyLocked: null,
        newlySettled: null,
        enteredNextReady: false,
      };
    }

    return {
      nextState: state,
      enteredPreAlert: null,
      enteredGetReady: null,
      newlyLocked: null,
      newlySettled: null,
      enteredNextReady: false,
    };
  }

  const isOtcLive = livePattern?.operatingMode === 'otc';
  const thresholds = getCycleThresholds(expirySeconds, isOtcLive);
  const minWeightedScore = thresholds.minWeightedScore;

  // Stage 2: GET_READY — fast double-check verification (OTC 5s-1m locks immediately without stalling!)
  if (state.phase === 'GET_READY' && state.pending) {
    const weightedScoreOk =
      typeof livePattern?.weightedConsensus?.score !== 'number' ||
      livePattern.weightedConsensus.score >= minWeightedScore;
    // Fast OTC anti-slip guard: abort immediately if live price snapped against entry direction during verify
    const adverseMovePct =
      isOtcLive && state.pending.initialPrice > 0
        ? state.pending.direction === 'UP'
          ? (state.pending.initialPrice - currentPrice) / state.pending.initialPrice
          : (currentPrice - state.pending.initialPrice) / state.pending.initialPrice
        : 0;
    const maxAllowedSlipPct = expirySeconds <= 60 ? 0.0006 : expirySeconds <= 300 ? 0.00085 : 0.0014;
    const antiSlipOk = !(isOtcLive && adverseMovePct >= maxAllowedSlipPct);
    const stillValid = Boolean(
      currentPrice > 0 &&
        antiSlipOk &&
        livePattern &&
        !livePattern.cooldownStatus?.active &&
        livePattern.direction === state.pending.direction &&
        livePattern.confirmed &&
        livePattern.tradeVerdictStatus !== 'WRONG_TRADE' &&
        weightedScoreOk &&
        livePattern.checksPassed >= thresholds.minChecks &&
        livePattern.confidence >= thresholds.minConfidence
    );

    // If candle whipsaws or setup disappears during double-check -> abort safely to WAITING!
    if (!stillValid) {
      return {
        nextState: {
          ...state,
          phase: 'WAITING',
          waitStartedAt: nowMs,
          preAlert: null,
          pending: null,
        },
        enteredPreAlert: null,
        enteredGetReady: null,
        newlyLocked: null,
        newlySettled: null,
        enteredNextReady: false,
      };
    }

    // Never stall fast OTC (5s/15s/30s/1m) setups with a 2.5s candle-close hold that aborts valid entries
    const shouldHoldForOtcCandleClose = Boolean(
      activeMode === 'binary' &&
        isOtcLive &&
        expirySeconds > 60 &&
        !livePattern?.otcCandleSync?.isEntrySyncWindow &&
        (livePattern?.otcCandleSync?.secondsToClose ?? 99) <= 4 &&
        nowMs < state.pending.verifyUntil + 1500
    );

    if (nowMs < state.pending.verifyUntil || shouldHoldForOtcCandleClose) {
      return {
        nextState: state,
        enteredPreAlert: null,
        enteredGetReady: null,
        newlyLocked: null,
        newlySettled: null,
        enteredNextReady: false,
      };
    }

    // Passed double-check verification -> LOCK THE CONFIRMED TRADE!
    const lp = livePattern!;
    const effectiveHorizonSec = expirySeconds;
    const lockedCall: LockedTradeCall = {
      id: `cyc-${latestCandleTime || Math.floor(nowMs / Math.max(1000, effectiveHorizonSec * 1000))}-${state.pending.direction}-${effectiveHorizonSec}`,
      asset,
      direction: state.pending.direction,
      entryPrice: currentPrice,
      lockedAt: nowMs,
      expirySeconds: effectiveHorizonSec,
      expiresAt: nowMs + effectiveHorizonSec * 1000,
      candleTime: latestCandleTime,
      confidence: lp.confidence,
      patternName: lp.patternName,
      patternNameUr: lp.patternNameUr,
      checksPassed: lp.checksPassed,
      totalChecks: lp.totalChecks,
      reasonEn: lp.reasonEn,
      reasonUr: lp.reasonUr,
      experienceNoteEn: lp.experienceNoteEn,
      experienceNoteUr: lp.experienceNoteUr,
      source: 'engine',
      mode: activeMode,
      stopLoss: lp.tradeSetup?.stopLoss,
      takeProfit: lp.tradeSetup?.takeProfit1,
      takeProfit2: lp.tradeSetup?.takeProfit2,
      takeProfit3: lp.tradePlan?.tp3Price,
      recommendedMinutes: lp.recommendedMinutes,
      targetWindowEn: lp.targetWindowEn,
      targetWindowUr: lp.targetWindowUr,
      exitRuleEn: lp.exitRuleEn,
      exitRuleUr: lp.exitRuleUr,
      weightedScore: lp.weightedConsensus?.score,
      holdLabelEn: lp.forexHoldPlan?.holdLabelEn,
      holdLabelUr: lp.forexHoldPlan?.holdLabelUr,
      estimatedHoldMinutes: lp.forexHoldPlan?.estimatedHoldMinutes,
      holdClass: lp.forexHoldPlan?.holdClass,
      oneMinuteStatus: lp.forexHoldPlan?.oneMinuteConfirm.status,
      forecastSummaryEn: lp.smartMoneyTrap?.forecastSummaryEn,
      forecastSummaryUr: lp.smartMoneyTrap?.forecastSummaryUr,
      trapTitleEn: lp.smartMoneyTrap?.activeTrap?.titleEn,
      trapTitleUr: lp.smartMoneyTrap?.activeTrap?.titleUr,
    };

    return {
      nextState: {
        ...state,
        phase: 'LOCKED',
        preAlert: null,
        pending: null,
        locked: lockedCall,
      },
      enteredPreAlert: null,
      enteredGetReady: null,
      newlyLocked: lockedCall,
      newlySettled: null,
      enteredNextReady: false,
    };
  }

  // Single-Focus Discipline: do not trigger new GET_READY / PRE_ALERT if an open trade is already running!
  if (hasExternalActiveTrade) {
    if (state.phase === 'PRE_ALERT' || state.phase === 'GET_READY') {
      return {
        nextState: {
          ...state,
          phase: 'WAITING',
          waitStartedAt: nowMs,
          preAlert: null,
          pending: null,
        },
        enteredPreAlert: null,
        enteredGetReady: null,
        newlyLocked: null,
        newlySettled: null,
        enteredNextReady: false,
      };
    }
    return {
      nextState: state,
      enteredPreAlert: null,
      enteredGetReady: null,
      newlyLocked: null,
      newlySettled: null,
      enteredNextReady: false,
    };
  }

  // Stage 1B (and immediate promotion from WAITING/PRE_ALERT): confirmed A+ setup -> GET_READY
  const liveWeightedOk =
    typeof livePattern?.weightedConsensus?.score !== 'number' ||
    livePattern.weightedConsensus.score >= minWeightedScore;
  if (
    currentPrice > 0 &&
    livePattern &&
    !livePattern.cooldownStatus?.active &&
    livePattern.direction !== 'SKIP' &&
    livePattern.confirmed &&
    livePattern.tradeVerdictStatus !== 'WRONG_TRADE' &&
    liveWeightedOk &&
    livePattern.checksPassed >= thresholds.minChecks &&
    livePattern.confidence >= thresholds.minConfidence
  ) {
    const isSameAssetLoss = Boolean(
      state.lastOutcome &&
        state.lastOutcome.asset === asset &&
        state.lastOutcome.outcome === 'LOSS'
    );
    const postLossCooldownMs = Math.max(45_000, Math.min(120_000, expirySeconds * 1000));
    const inPostLossCooldown = Boolean(
      isSameAssetLoss &&
        state.lastOutcome &&
        nowMs - state.lastOutcome.settledAt < postLossCooldownMs
    );
    const postLossExtraConfidenceOk = Boolean(
      !isSameAssetLoss ||
        !state.lastOutcome ||
        nowMs - state.lastOutcome.settledAt >= 180_000 ||
        livePattern.confidence >= Math.min(92, thresholds.minConfidence + 5)
    );
    const recentlySettledSameCandle = Boolean(
      state.lastOutcome &&
        state.lastOutcome.asset === asset &&
        state.lastOutcome.expirySeconds === expirySeconds &&
        state.lastOutcome.direction === livePattern.direction &&
        ((latestCandleTime > 0 && state.lastOutcome.settledCandleTime === latestCandleTime) ||
          nowMs - state.lastOutcome.settledAt < Math.max(8_000, Math.min(20_000, expirySeconds * 250)))
    );
    const waitedEnough =
      !recentlySettledSameCandle &&
      !inPostLossCooldown &&
      postLossExtraConfidenceOk &&
      (state.phase === 'PRE_ALERT' ||
        nowMs - state.waitStartedAt >= (expirySeconds <= 30 ? 80 : 120));
    if (waitedEnough) {
      const pendingSetup: PendingTradeSetup = {
        direction: livePattern.direction,
        startedAt: nowMs,
        verifyUntil: nowMs + thresholds.verifyMs,
        initialPrice: currentPrice,
        patternName: livePattern.patternName,
        patternNameUr: livePattern.patternNameUr,
        confidence: livePattern.confidence,
        checksPassed: livePattern.checksPassed,
        totalChecks: livePattern.totalChecks,
      };

      return {
        nextState: {
          ...state,
          phase: 'GET_READY',
          preAlert: null,
          pending: pendingSetup,
        },
        enteredPreAlert: null,
        enteredGetReady: pendingSetup,
        newlyLocked: null,
        newlySettled: null,
        enteredNextReady: false,
      };
    }
  }

  // Stage 1A: PRE_ALERT — crisp 2-6s heads-up for OTC (no 20s stuck "COMING SOON"!), 5-20s for Forex
  const activePre = livePattern?.preAlert;
  if (state.phase === 'PRE_ALERT' && state.preAlert) {
    const staleGraceMs = isOtcLive ? 1000 : 4000;
    const stillLeaningSameWay = Boolean(
      currentPrice > 0 &&
        activePre &&
        activePre.direction === state.preAlert.direction &&
        livePattern?.tradeVerdictStatus !== 'WRONG_TRADE' &&
        (!isOtcLive || (livePattern?.checksPassed ?? 0) >= 3) &&
        !livePattern?.bookBrain?.veto &&
        nowMs <= state.preAlert.targetEntryAt + staleGraceMs
    );

    if (!stillLeaningSameWay) {
      return {
        nextState: {
          ...state,
          phase: 'WAITING',
          waitStartedAt: nowMs,
          preAlert: null,
        },
        enteredPreAlert: null,
        enteredGetReady: null,
        newlyLocked: null,
        newlySettled: null,
        enteredNextReady: false,
      };
    }

    return {
      nextState: state,
      enteredPreAlert: null,
      enteredGetReady: null,
      newlyLocked: null,
      newlySettled: null,
      enteredNextReady: false,
    };
  }

  const preWeightedOk =
    typeof livePattern?.weightedConsensus?.score !== 'number' ||
    livePattern.weightedConsensus.score >=
      (isOtcLive ? minWeightedScore : Math.max(60, minWeightedScore - 5));
  const minPreChecks = isOtcLive ? 3 : 2;
  if (
    state.phase === 'WAITING' &&
    currentPrice > 0 &&
    livePattern &&
    activePre &&
    preWeightedOk &&
    livePattern.tradeVerdictStatus !== 'WRONG_TRADE' &&
    livePattern.checksPassed >= minPreChecks &&
    !livePattern.bookBrain?.veto &&
    nowMs - state.waitStartedAt >= (isOtcLive ? 180 : 300)
  ) {
    const leadSec = isOtcLive
      ? Math.min(6, Math.max(2, activePre.leadSeconds))
      : Math.min(20, Math.max(5, activePre.leadSeconds));
    const preSetup: PreAlertSetup = {
      direction: activePre.direction,
      startedAt: nowMs,
      targetEntryAt: nowMs + leadSec * 1000,
      leadSeconds: leadSec,
      patternName: livePattern.patternName,
      patternNameUr: livePattern.patternNameUr,
      confidence: activePre.confidence,
      checksPassed: livePattern.checksPassed,
      totalChecks: livePattern.totalChecks,
    };

    return {
      nextState: {
        ...state,
        phase: 'PRE_ALERT',
        preAlert: preSetup,
      },
      enteredPreAlert: preSetup,
      enteredGetReady: null,
      newlyLocked: null,
      newlySettled: null,
      enteredNextReady: false,
    };
  }

  return {
    nextState: state,
    enteredPreAlert: null,
    enteredGetReady: null,
    newlyLocked: null,
    newlySettled: null,
    enteredNextReady: false,
  };
}

export function getCycleRemainingSeconds(state: TradeCycleState, nowMs: number): number {
  if (state.phase === 'PRE_ALERT' && state.preAlert) {
    return Math.max(1, Math.ceil((state.preAlert.targetEntryAt - nowMs) / 1000));
  }
  if (state.phase === 'GET_READY' && state.pending) {
    return Math.max(1, Math.ceil((state.pending.verifyUntil - nowMs) / 1000));
  }
  if (state.phase === 'LOCKED' && state.locked) {
    return Math.max(0, Math.ceil((state.locked.expiresAt - nowMs) / 1000));
  }
  if (state.phase === 'NEXT_READY' && state.nextReadyUntil > nowMs) {
    return Math.max(0, Math.ceil((state.nextReadyUntil - nowMs) / 1000));
  }
  return 0;
}

export function formatCycleHeadline(
  state: TradeCycleState,
  lang: 'en' | 'ur',
  nowMs: number
): string {
  const expEn = formatExpiryLabel(state.expirySeconds).toUpperCase();
  const expUr = formatExpiryLabelUr(state.expirySeconds);

  if (state.phase === 'PRE_ALERT' && state.preAlert) {
    const sec = getCycleRemainingSeconds(state, nowMs);
    const dirEn = state.preAlert.direction === 'UP' ? 'UP' : 'DOWN';
    const dirUr = state.preAlert.direction === 'UP' ? 'اپ (UP)' : 'ڈاؤن (DOWN)';
    return lang === 'ur'
      ? `تیار ہو جائیں (~${sec}s میں): ${dirUr} ٹریڈ آنے والی ہے`
      : `UPCOMING IN ~${sec}s: PREPARE ${dirEn} (${expEn})`;
  }

  if (state.phase === 'GET_READY' && state.pending) {
    const sec = getCycleRemainingSeconds(state, nowMs);
    const dirEn = state.pending.direction === 'UP' ? 'UP' : 'DOWN';
    const dirUr = state.pending.direction === 'UP' ? 'اپ (UP)' : 'ڈاؤن (DOWN)';
    return lang === 'ur'
      ? `تیار ہو جائیں! ${dirUr} کنفرم ہو رہی ہے · ${sec}s`
      : `GET READY! VERIFYING ${dirEn} (${expEn}) · ${sec}s`;
  }

  if (state.phase === 'LOCKED' && state.locked) {
    const isFx = (state.locked.mode ?? state.mode ?? 'binary') === 'forex';
    if (isFx) {
      if (state.locked.direction === 'UP') {
        return lang === 'ur'
          ? 'کنفرم فوریکس ٹریڈ: ابھی BUY (خریدیں) لگائیں · TP/SL آن'
          : 'FOREX TRADE ACTIVE: BUY (LONG) · TP / SL TRACKING';
      }
      return lang === 'ur'
        ? 'کنفرم فوریکس ٹریڈ: ابھی SELL (بیچیں) لگائیں · TP/SL آن'
        : 'FOREX TRADE ACTIVE: SELL (SHORT) · TP / SL TRACKING';
    }
    const rem = getCycleRemainingSeconds(state, nowMs);
    const lockedExpEn = formatExpiryLabel(state.locked.expirySeconds).toUpperCase();
    const lockedExpUr = formatExpiryLabelUr(state.locked.expirySeconds);
    if (state.locked.direction === 'UP') {
      return lang === 'ur'
        ? `ٹریڈ لیں (UP) · مدت ${lockedExpUr} · وقت ختم پر بند کریں (${rem}s)`
        : `TAKE UP (${lockedExpEn}) · END AFTER ${rem}s`;
    }
    return lang === 'ur'
      ? `ٹریڈ لیں (DOWN) · مدت ${lockedExpUr} · وقت ختم پر بند کریں (${rem}s)`
      : `TAKE DOWN (${lockedExpEn}) · END AFTER ${rem}s`;
  }

  if (state.phase === 'NEXT_READY') {
    const res = state.lastOutcome?.outcome;
    if (lang === 'ur') {
      const tag = res === 'PROFIT' ? 'پرافٹ ✓' : res === 'LOSS' ? 'لاس ✕' : 'برابر';
      return `ٹریڈ مکمل — بند کریں · ${tag} — چلیں نئی ٹریڈ شروع کریں!`;
    }
    const tag = res === 'PROFIT' ? 'WIN ✓' : res === 'LOSS' ? 'LOSS ✕' : 'TIE';
    return `TRADE ENDED — CLOSE · ${tag} — LET'S START NEW TRADE!`;
  }

  if (state.mode === 'forex') {
    return lang === 'ur'
      ? 'فوریکس سکینر — پورا چارٹ سکین کر کے BUY / SELL سیٹ اپ تلاش ہو رہا ہے'
      : 'FOREX SCANNER — HUNTING A+ BUY / SELL SETUP WITH SL & TP';
  }

  return lang === 'ur'
    ? `انتظار کریں (WAIT) — پورا گراف سکین ہو رہا ہے (${expUr})`
    : `WAIT (${expEn}) — SCANNING FULL GRAPH`;
}

/**
 * Reconciles an incoming backend sync snapshot against the current local trade cycle so
 * a stale WAITING / PRE_ALERT server frame never wipes out an active LOCKED running trade.
 */
export function reconcileActiveTradeCycle(
  prev: TradeCycleState,
  incoming: TradeCycleState,
  nowMs = Date.now(),
  hasExternalActiveTrade = false
): TradeCycleState {
  const sameAsset = prev.asset === incoming.asset;
  const sameContext =
    sameAsset &&
    prev.expirySeconds === incoming.expirySeconds &&
    (prev.mode ?? 'binary') === (incoming.mode ?? 'binary');

  // Preserve running LOCKED trade on the same asset even if a cold lambda / sync snapshot
  // carries a transient mode/expiry mismatch or stale WAITING phase!
  if (sameAsset && prev.phase === 'LOCKED' && prev.locked) {
    if (nowMs < prev.locked.expiresAt) {
      if (
        incoming.phase === 'NEXT_READY' &&
        (incoming.lastOutcome?.id === prev.locked.id ||
          (incoming.lastOutcome?.asset === prev.locked.asset &&
            incoming.lastOutcome?.direction === prev.locked.direction &&
            incoming.lastOutcome?.settledAt >= prev.locked.lockedAt + 1500))
      ) {
        return incoming;
      }
      if (incoming.phase === 'LOCKED' && incoming.locked?.id === prev.locked.id) {
        // Never allow incoming snapshot to push expiresAt forward beyond local locked expiry + 1s
        if (incoming.locked.expiresAt > prev.locked.expiresAt + 1000) {
          return prev;
        }
        return incoming;
      }
      // Preserve the running LOCKED trade until expiry/TP/SL actually finishes (never let cold lambda stop it!)
      return prev;
    }

    // prev.locked HAS EXPIRED (nowMs >= prev.locked.expiresAt)!
    // NEVER allow a stale incoming LOCKED frame (e.g. ~19s remaining from delayed server clock)
    // to resurrect the same expired trade or jump straight back into another running timer!
    if (incoming.phase === 'LOCKED' && incoming.locked) {
      const isSameOrStaleLock =
        incoming.locked.id === prev.locked.id ||
        incoming.locked.expiresAt <= nowMs ||
        incoming.locked.lockedAt <= prev.locked.expiresAt + 1500;
      if (isSameOrStaleLock) {
        const cooldownMs = prev.expirySeconds <= 15 ? 550 : prev.expirySeconds <= 30 ? 900 : 3500;
        return {
          ...prev,
          phase: 'NEXT_READY',
          preAlert: null,
          pending: null,
          locked: null,
          lastOutcome: prev.lastOutcome ?? {
            id: prev.locked.id,
            asset: prev.locked.asset,
            direction: prev.locked.direction,
            entryPrice: prev.locked.entryPrice,
            exitPrice: prev.locked.entryPrice,
            expirySeconds: prev.locked.expirySeconds,
            outcome: 'TIE',
            patternName: prev.locked.patternName,
            patternNameUr: prev.locked.patternNameUr,
            confidence: prev.locked.confidence,
            settledAt: nowMs,
            settledCandleTime: prev.locked.candleTime,
          },
          nextReadyUntil: nowMs + cooldownMs,
        };
      }
    }
  }

  // Reject ANY incoming LOCKED frame that is already expired, malformed, half-elapsed (stale server cache!),
  // or resurrects a recently settled trade so a 1m trade NEVER starts counting down from 30s.
  if (incoming.phase === 'LOCKED' && incoming.locked) {
    const incLocked = incoming.locked;
    const totalDurationMs = incLocked.expirySeconds * 1000;
    const hasValidDuration =
      Number.isFinite(incLocked.expirySeconds) &&
      incLocked.expirySeconds > 0 &&
      Number.isFinite(incLocked.lockedAt) &&
      Number.isFinite(incLocked.expiresAt) &&
      incLocked.expiresAt > incLocked.lockedAt &&
      Math.abs(incLocked.expiresAt - incLocked.lockedAt - totalDurationMs) <= 2500;

    if (!hasValidDuration || incLocked.expiresAt <= nowMs) {
      return prev.phase === 'LOCKED' ? { ...prev, phase: 'WAITING', locked: null } : prev;
    }

    // If this client is NOT already tracking this exact lock, only accept a fresh lock near the start
    // of its countdown (never jump into a 60s trade with only 30s left!).
    const isAlreadySameLock =
      prev.phase === 'LOCKED' && prev.locked?.id === incLocked.id;
    if (!isAlreadySameLock) {
      const maxFreshElapsedMs = Math.min(8000, Math.max(2500, Math.round(totalDurationMs * 0.15)));
      const elapsedMs = nowMs - incLocked.lockedAt;
      const remainingMs = incLocked.expiresAt - nowMs;
      if (elapsedMs > maxFreshElapsedMs || remainingMs < totalDurationMs * 0.85) {
        return prev;
      }
      // Also never let an incoming server lock mismatch the user's selected expiry duration
      if (incLocked.expirySeconds !== prev.expirySeconds && prev.expirySeconds > 0) {
        return prev;
      }
    }

    if (sameAsset && prev.lastOutcome && prev.lastOutcome.asset === incLocked.asset) {
      const isSameSettled = incLocked.id === prev.lastOutcome.id;
      const lockedTooSoonAfterSettle =
        incLocked.lockedAt <= prev.lastOutcome.settledAt + 4000;
      const stalePreSettleLock =
        prev.phase === 'NEXT_READY' && nowMs < prev.nextReadyUntil + 8000;
      if (isSameSettled || lockedTooSoonAfterSettle || stalePreSettleLock) {
        return prev;
      }
    }
  }

  // Protect active GET_READY confirmation check from transient WAITING flicker on serverless cold starts
  if (
    sameContext &&
    prev.phase === 'GET_READY' &&
    prev.pending &&
    nowMs < prev.pending.verifyUntil + 2500 &&
    (incoming.phase === 'WAITING' || incoming.phase === 'PRE_ALERT')
  ) {
    return prev;
  }

  // Protect active PRE_ALERT from transient WAITING flicker during its live countdown window
  if (
    sameContext &&
    prev.phase === 'PRE_ALERT' &&
    prev.preAlert &&
    nowMs < prev.preAlert.targetEntryAt + 2000 &&
    incoming.phase === 'WAITING'
  ) {
    return prev;
  }

  // Ignore incoming WAITING/PRE_ALERT overwriting a fresh local NEXT_READY banner still in cooldown
  if (
    sameContext &&
    prev.phase === 'NEXT_READY' &&
    nowMs < prev.nextReadyUntil &&
    (incoming.phase === 'WAITING' || incoming.phase === 'PRE_ALERT')
  ) {
    return prev;
  }

  if (
    sameContext &&
    hasExternalActiveTrade &&
    (incoming.phase === 'PRE_ALERT' || incoming.phase === 'GET_READY') &&
    prev.phase === 'WAITING'
  ) {
    return prev;
  }

  return incoming;
}
