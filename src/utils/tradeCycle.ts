import type { AISignal, TradeDirection } from '../types/trading';
import {
  formatExpiryLabel,
  formatExpiryLabelUr,
  type LivePatternReadout,
} from './patternEngine';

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
  preAlert: PreAlertSetup | null;
  pending: PendingTradeSetup | null;
  locked: LockedTradeCall | null;
  lastOutcome: CompletedCycleOutcome | null;
  /** Minimum cooldown after settlement before auto-starting next candle wait */
  nextReadyUntil: number;
}

export const GET_READY_VERIFY_MS = 2000;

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
  if (exitPrice === entryPrice) return 'TIE';
  if (direction === 'UP') return exitPrice > entryPrice ? 'PROFIT' : 'LOSS';
  return exitPrice < entryPrice ? 'PROFIT' : 'LOSS';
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
  if (state.phase === 'LOCKED' || signal.signal === 'SKIP' || !signal.shouldTrade) {
    return state;
  }
  if (entryPrice <= 0) return state;

  return {
    ...state,
    phase: 'LOCKED',
    asset: signal.asset,
    expirySeconds,
    preAlert: null,
    pending: null,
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
  enteredPreAlert: PreAlertSetup | null;
  enteredGetReady: PendingTradeSetup | null;
  newlyLocked: LockedTradeCall | null;
  newlySettled: CompletedCycleOutcome | null;
  enteredNextReady: boolean;
}

/**
 * Pure, deterministic 4-stage disciplined state machine:
 *   WAITING    --(confirmed A+ setup)--> GET_READY (Horn/Vibrate + 2s double-check verification!)
 *   GET_READY  --(still confirmed after 2s)--> LOCKED (Entry chime + Vibrate + full expiry countdown, NEVER flips!)
 *              --(invalidates during check)--> WAITING (Trap avoided!)
 *   LOCKED     --(countdown reaches 0)--> NEXT_READY ("Let's Start New Trade!")
 *   NEXT_READY --(next candle or manual click)--> WAITING
 */
export function advanceTradeCycle(input: AdvanceCycleInput): AdvanceCycleResult {
  const { state, asset, expirySeconds, currentPrice, latestCandleTime, livePattern, nowMs } = input;

  // Reset cleanly if user switched asset pair or expiry horizon
  if (state.asset !== asset || state.expirySeconds !== expirySeconds) {
    return {
      nextState: createInitialTradeCycle(asset, expirySeconds, nowMs),
      enteredPreAlert: null,
      enteredGetReady: null,
      newlyLocked: null,
      newlySettled: null,
      enteredNextReady: false,
    };
  }

  // Stage 3: LOCKED — NEVER flip UP/DOWN while countdown is active!
  if (state.phase === 'LOCKED' && state.locked) {
    if (nowMs < state.locked.expiresAt) {
      return {
        nextState: state,
        enteredPreAlert: null,
        enteredGetReady: null,
        newlyLocked: null,
        newlySettled: null,
        enteredNextReady: false,
      };
    }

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

    const cooldownMs = expirySeconds <= 15 ? 5000 : 9000;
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

    if (cooldownDone && (newCandleOpened || expirySeconds <= 30 || nowMs >= state.nextReadyUntil + 8000)) {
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

  // Stage 2: GET_READY — 2-second horn/vibration pre-alert + double-check verification!
  if (state.phase === 'GET_READY' && state.pending) {
    const stillValid = Boolean(
      currentPrice > 0 &&
        livePattern &&
        livePattern.direction === state.pending.direction &&
        livePattern.confirmed &&
        !livePattern.bookBrain?.veto &&
        livePattern.confidence >= 74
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

    if (nowMs < state.pending.verifyUntil) {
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
    const lockedCall: LockedTradeCall = {
      id: `cyc-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      asset,
      direction: state.pending.direction,
      entryPrice: currentPrice,
      lockedAt: nowMs,
      expirySeconds,
      expiresAt: nowMs + expirySeconds * 1000,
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

  // Stage 1B (and immediate promotion from WAITING/PRE_ALERT): confirmed A+ setup -> GET_READY
  if (
    currentPrice > 0 &&
    livePattern &&
    livePattern.direction !== 'SKIP' &&
    livePattern.confirmed &&
    livePattern.checksPassed >= 3 &&
    livePattern.confidence >= 74
  ) {
    const waitedEnough = state.phase === 'PRE_ALERT' || nowMs - state.waitStartedAt >= 2000;
    if (waitedEnough) {
      const pendingSetup: PendingTradeSetup = {
        direction: livePattern.direction,
        startedAt: nowMs,
        verifyUntil: nowMs + GET_READY_VERIFY_MS,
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

  // Stage 1A: PRE_ALERT — 5s to 20s early heads-up BEFORE the setup confirms & locks!
  const activePre = livePattern?.preAlert;
  if (state.phase === 'PRE_ALERT' && state.preAlert) {
    const stillLeaningSameWay = Boolean(
      currentPrice > 0 &&
        activePre &&
        activePre.direction === state.preAlert.direction &&
        !livePattern?.bookBrain?.veto &&
        nowMs <= state.preAlert.targetEntryAt + 4000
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

  if (
    state.phase === 'WAITING' &&
    currentPrice > 0 &&
    livePattern &&
    activePre &&
    livePattern.checksPassed >= 3 &&
    !livePattern.bookBrain?.veto &&
    nowMs - state.waitStartedAt >= 1000
  ) {
    const leadSec = Math.min(20, Math.max(5, activePre.leadSeconds));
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
    ? `انتظار کریں (WAIT) — پورا گراف سکین ہو رہا ہے (${expUr})`
    : `WAIT (${expEn}) — SCANNING FULL GRAPH`;
}
