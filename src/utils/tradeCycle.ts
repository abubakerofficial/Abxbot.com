import type { AISignal, TradeDirection } from '../types/trading';
import {
  formatExpiryLabel,
  formatExpiryLabelUr,
  type LivePatternReadout,
} from './patternEngine';

export type TradeCyclePhase = 'WAITING' | 'LOCKED' | 'NEXT_READY';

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
  waitStartedAt: number;
  locked: LockedTradeCall | null;
  lastOutcome: CompletedCycleOutcome | null;
  /** Minimum cooldown after settlement before auto-starting next candle wait */
  nextReadyUntil: number;
}

export function createInitialTradeCycle(
  asset: string,
  expirySeconds: number,
  nowMs = Date.now()
): TradeCycleState {
  return {
    phase: 'WAITING',
    asset,
    expirySeconds,
    waitStartedAt: nowMs,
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
  if (exitPrice === entryPrice) return 'TIE';
  if (direction === 'UP') return exitPrice > entryPrice ? 'PROFIT' : 'LOSS';
  return exitPrice < entryPrice ? 'PROFIT' : 'LOSS';
}

/**
 * Explicitly starts hunting the next trade (user clicks "Let's Start New Trade"
 * or the next candle opens after cooldown).
 */
export function startNewTradeCycle(
  state: TradeCycleState,
  nowMs = Date.now()
): TradeCycleState {
  return {
    ...state,
    phase: 'WAITING',
    waitStartedAt: nowMs,
    locked: null,
    nextReadyUntil: 0,
  };
}

/**
 * Locks a Gemini AI deep-scan directional call immediately if not already in a locked trade.
 */
export function lockGeminiSignalCycle(
  state: TradeCycleState,
  signal: AISignal,
  entryPrice: number,
  expirySeconds: number,
  candleTime: number,
  nowMs = Date.now()
): TradeCycleState {
  if (state.phase === 'LOCKED' || signal.signal === 'SKIP' || !signal.shouldTrade) {
    return state;
  }
  if (entryPrice <= 0) return state;

  return {
    ...state,
    phase: 'LOCKED',
    asset: signal.asset,
    expirySeconds,
    locked: {
      id: `cyc-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      asset: signal.asset,
      direction: signal.signal,
      entryPrice,
      lockedAt: nowMs,
      expirySeconds,
      expiresAt: nowMs + expirySeconds * 1000,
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
}

export interface AdvanceCycleResult {
  nextState: TradeCycleState;
  newlyLocked: LockedTradeCall | null;
  newlySettled: CompletedCycleOutcome | null;
  enteredNextReady: boolean;
}

/**
 * Pure, deterministic state machine for the disciplined 4-stage trading cycle:
 *   WAITING  --(confirmed A+ setup)-->  LOCKED (holds full expiry, NEVER flips!)
 *   LOCKED   --(countdown reaches 0)--> NEXT_READY ("Let's Start New Trade!")
 *   NEXT_READY --(next candle or manual click)--> WAITING
 */
export function advanceTradeCycle(input: AdvanceCycleInput): AdvanceCycleResult {
  const { state, asset, expirySeconds, currentPrice, latestCandleTime, livePattern, nowMs } = input;

  // Reset cleanly if user switched asset pair or expiry horizon
  if (state.asset !== asset || state.expirySeconds !== expirySeconds) {
    return {
      nextState: createInitialTradeCycle(asset, expirySeconds, nowMs),
      newlyLocked: null,
      newlySettled: null,
      enteredNextReady: false,
    };
  }

  // Stage 2 & 3: LOCKED — NEVER flip UP/DOWN while countdown is active!
  if (state.phase === 'LOCKED' && state.locked) {
    if (nowMs < state.locked.expiresAt) {
      return {
        nextState: state,
        newlyLocked: null,
        newlySettled: null,
        enteredNextReady: false,
      };
    }

    // Expiry reached -> settle locked trade against real live price
    const exitPrice = currentPrice > 0 ? currentPrice : state.locked.entryPrice;
    const outcome = settleDirectionPrice(
      state.locked.direction,
      state.locked.entryPrice,
      exitPrice
    );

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

    // Show "Let's Start New Trade!" banner cleanly for next candle / 8s cooldown
    const cooldownMs = expirySeconds <= 15 ? 5000 : 9000;
    return {
      nextState: {
        ...state,
        phase: 'NEXT_READY',
        locked: null,
        lastOutcome: completed,
        nextReadyUntil: nowMs + cooldownMs,
      },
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

    if (cooldownDone && (newCandleOpened || expirySeconds <= 30 || nowMs >= state.nextReadyUntil + 8000)) {
      return {
        nextState: {
          ...state,
          phase: 'WAITING',
          waitStartedAt: nowMs,
          nextReadyUntil: 0,
        },
        newlyLocked: null,
        newlySettled: null,
        enteredNextReady: false,
      };
    }

    return {
      nextState: state,
      newlyLocked: null,
      newlySettled: null,
      enteredNextReady: false,
    };
  }

  // Stage 1: WAITING — hold patiently on WAIT until a CONFIRMED directional setup arrives!
  if (
    currentPrice > 0 &&
    livePattern &&
    livePattern.direction !== 'SKIP' &&
    livePattern.confirmed &&
    livePattern.checksPassed >= 3 &&
    livePattern.confidence >= 78
  ) {
    // Require a brief calm wait (2.2s) after starting a new cycle so the user clearly sees WAIT before locking
    const waitedEnough = nowMs - state.waitStartedAt >= 2200;
    if (waitedEnough) {
      const lockedCall: LockedTradeCall = {
        id: `cyc-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
        asset,
        direction: livePattern.direction,
        entryPrice: currentPrice,
        lockedAt: nowMs,
        expirySeconds,
        expiresAt: nowMs + expirySeconds * 1000,
        candleTime: latestCandleTime,
        confidence: livePattern.confidence,
        patternName: livePattern.patternName,
        patternNameUr: livePattern.patternNameUr,
        checksPassed: livePattern.checksPassed,
        totalChecks: livePattern.totalChecks,
        reasonEn: livePattern.reasonEn,
        reasonUr: livePattern.reasonUr,
        experienceNoteEn: livePattern.experienceNoteEn,
        experienceNoteUr: livePattern.experienceNoteUr,
        source: 'engine',
      };

      return {
        nextState: {
          ...state,
          phase: 'LOCKED',
          locked: lockedCall,
        },
        newlyLocked: lockedCall,
        newlySettled: null,
        enteredNextReady: false,
      };
    }
  }

  return {
    nextState: state,
    newlyLocked: null,
    newlySettled: null,
    enteredNextReady: false,
  };
}

export function getCycleRemainingSeconds(state: TradeCycleState, nowMs: number): number {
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

  if (state.phase === 'LOCKED' && state.locked) {
    const rem = getCycleRemainingSeconds(state, nowMs);
    if (state.locked.direction === 'UP') {
      return lang === 'ur'
        ? `کنفرم ٹریڈ لاک: ابھی اپ (UP) لگائیں · ${rem}s باقی`
        : `LOCKED ${expEn} TRADE: TAKE UP (BUY) · ${rem}s LEFT`;
    }
    return lang === 'ur'
      ? `کنفرم ٹریڈ لاک: ابھی ڈاؤن (DOWN) لگائیں · ${rem}s باقی`
      : `LOCKED ${expEn} TRADE: TAKE DOWN (SELL) · ${rem}s LEFT`;
  }

  if (state.phase === 'NEXT_READY') {
    const res = state.lastOutcome?.outcome;
    if (lang === 'ur') {
      const tag = res === 'PROFIT' ? 'پرافٹ ✓' : res === 'LOSS' ? 'لاس ✕' : 'برابر';
      return `${tag} — چلیں نئی ٹریڈ شروع کریں!`;
    }
    const tag = res === 'PROFIT' ? 'WIN ✓' : res === 'LOSS' ? 'LOSS ✕' : 'TIE';
    return `${tag} — LET'S START NEW TRADE!`;
  }

  return lang === 'ur'
    ? `انتظار کریں (WAIT) — ${expUr} کی کنفرم ٹریڈ بن رہی ہے`
    : `WAIT (${expEn}) — HUNTING CONFIRMED TRADE`;
}
