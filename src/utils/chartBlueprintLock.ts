import type { ChartBlueprint } from './chartBlueprint.ts';

export type BlueprintLockStatus =
  | 'INITIAL'
  | 'LOCKED'
  | 'ACTIVE_TRADE'
  | 'REBUILT_BREAKOUT'
  | 'REBUILT_NEW_CONTEXT'
  | 'REBUILT_CONFIRMED';

export interface LockedBlueprintState {
  key: string;
  symbol: string;
  timeframe: string;
  blueprint: ChartBlueprint;
  status: BlueprintLockStatus;
  lockedAtMs: number;
  rebuildCount: number;
  reasonEn: string;
  reasonUr: string;
}

export interface UpdateLockedBlueprintInput {
  previous: LockedBlueprintState | null;
  candidate: ChartBlueprint | null;
  symbol: string;
  timeframe: string;
  modeKey: string;
  currentPrice: number;
  hasActiveTrade?: boolean;
  forceRefresh?: boolean;
  nowMs?: number;
}

/**
 * Keeps the chart's Entry / SL / TP / projected trade map rock-solid instead of
 * jumping every second on minor tick noise.
 *
 * Only rebuilds when:
 * 1. Symbol, timeframe, or mode changed (or user clicked Refresh Plan)
 * 2. Price cleanly breaks/invalidates the locked plan (past SL buffer or clears TP3)
 * 3. A passive WAIT/range map upgrades into a real CONFIRMED signal
 */
export function updateLockedBlueprint(
  input: UpdateLockedBlueprintInput
): LockedBlueprintState | null {
  const {
    previous,
    candidate,
    symbol,
    timeframe,
    modeKey,
    currentPrice,
    hasActiveTrade = false,
    forceRefresh = false,
    nowMs = Date.now(),
  } = input;

  if (!candidate) return previous && previous.key === `${symbol}:${timeframe}:${modeKey}` ? previous : null;

  const key = `${symbol}:${timeframe}:${modeKey}`;

  // First build or context switched or manual refresh
  if (!previous || previous.key !== key || forceRefresh) {
    return {
      key,
      symbol,
      timeframe,
      blueprint: candidate,
      status: hasActiveTrade ? 'ACTIVE_TRADE' : previous && !forceRefresh ? 'REBUILT_NEW_CONTEXT' : 'INITIAL',
      lockedAtMs: nowMs,
      rebuildCount: previous && previous.key === key ? previous.rebuildCount + 1 : 0,
      reasonEn: hasActiveTrade
        ? 'Active trade map locked until trade closes.'
        : `Plan locked for ${timeframe.toUpperCase()} — holds steady while price trades inside SL–TP3.`,
      reasonUr: hasActiveTrade
        ? 'فعال ٹریڈ کا نقشہ لاک ہے — ٹریڈ بند ہونے تک مستحکم رہے گا۔'
        : `${timeframe.toUpperCase()} کا نقشہ لاک کر دیا گیا — قیمت SL سے TP3 کے اندر رہے تو نہیں بدلے گا۔`,
    };
  }

  // Never shake/rebuild an active open trade's map mid-trade!
  if (hasActiveTrade) {
    return {
      ...previous,
      status: 'ACTIVE_TRADE',
      reasonEn: 'Active trade in progress — chart plan locked.',
      reasonUr: 'ٹریڈ چل رہی ہے — چارٹ نقشہ لاک ہے۔',
    };
  }

  const prevPlan = previous.blueprint.plan;
  const candPlan = candidate.plan;

  // Upgrade WAIT range map immediately if a genuine confirmed signal triggers
  if (prevPlan.direction === 'WAIT' && candPlan.direction !== 'WAIT' && candPlan.isConfirmedSignal) {
    return {
      key,
      symbol,
      timeframe,
      blueprint: candidate,
      status: 'REBUILT_CONFIRMED',
      lockedAtMs: nowMs,
      rebuildCount: previous.rebuildCount + 1,
      reasonEn: `Confirmed ${candPlan.direction === 'UP' ? 'BUY' : 'SELL'} setup locked on chart.`,
      reasonUr: `کنفرم ${candPlan.direction === 'UP' ? 'BUY' : 'SELL'} سیٹ اپ گراف پر لاک کر دیا گیا۔`,
    };
  }

  // Also upgrade unconfirmed directional plan to confirmed signal of SAME or clean new direction
  if (!prevPlan.isConfirmedSignal && candPlan.isConfirmedSignal) {
    return {
      key,
      symbol,
      timeframe,
      blueprint: candidate,
      status: 'REBUILT_CONFIRMED',
      lockedAtMs: nowMs,
      rebuildCount: previous.rebuildCount + 1,
      reasonEn: `Confirmed ${candPlan.direction === 'UP' ? 'BUY' : 'SELL'} signal locked on ${timeframe.toUpperCase()}.`,
      reasonUr: `${timeframe.toUpperCase()} پر کنفرم ${candPlan.direction === 'UP' ? 'BUY' : 'SELL'} سگنل لاک۔`,
    };
  }

  // Check if price cleanly invalidated / finished the locked directional plan
  if (
    prevPlan.direction !== 'WAIT' &&
    Number.isFinite(currentPrice) &&
    currentPrice > 0 &&
    prevPlan.entryPrice > 0 &&
    prevPlan.stopLoss > 0
  ) {
    const riskSpan = Math.max(Math.abs(prevPlan.entryPrice - prevPlan.stopLoss), prevPlan.entryPrice * 0.00025);
    const targetFar = prevPlan.tp3 > 0 ? prevPlan.tp3 : prevPlan.tp2 > 0 ? prevPlan.tp2 : prevPlan.tp1;
    const tpBuffer = riskSpan * 0.25;
    const slBuffer = riskSpan * 0.25;

    const brokenBeyondSl =
      prevPlan.direction === 'UP'
        ? currentPrice <= prevPlan.stopLoss - slBuffer
        : currentPrice >= prevPlan.stopLoss + slBuffer;
    const completedBeyondTp =
      targetFar > 0 &&
      (prevPlan.direction === 'UP'
        ? currentPrice >= targetFar + tpBuffer
        : currentPrice <= targetFar - tpBuffer);

    const entryDislocated =
      candPlan.entryPrice > 0 &&
      Math.abs(candPlan.entryPrice - prevPlan.entryPrice) > riskSpan * 1.35;

    if (brokenBeyondSl || completedBeyondTp || entryDislocated) {
      return {
        key,
        symbol,
        timeframe,
        blueprint: candidate,
        status: 'REBUILT_BREAKOUT',
        lockedAtMs: nowMs,
        rebuildCount: previous.rebuildCount + 1,
        reasonEn: brokenBeyondSl
          ? 'Price broke past planned SL — new graph structure built.'
          : 'Price completed planned TP3 zone — fresh graph structure built.',
        reasonUr: brokenBeyondSl
          ? 'مارکیٹ پرانے SL سے باہر نکل گئی — نیا گراف نقشہ بنا دیا گیا۔'
          : 'مارکیٹ TP3 ٹارگٹ مکمل کر گئی — نیا گراف نقشہ تیار کر دیا گیا۔',
      };
    }
  }

  // For WAIT/range plans, rebuild only if price escapes the prior range by >15% or after 5 min calm refresh
  if (prevPlan.direction === 'WAIT' && Number.isFinite(currentPrice) && currentPrice > 0) {
    const rangeTop = Math.max(prevPlan.tp1, prevPlan.stopLoss);
    const rangeBot = Math.min(prevPlan.tp1, prevPlan.stopLoss);
    const span = Math.max(rangeTop - rangeBot, currentPrice * 0.0005);
    const escapedRange = currentPrice > rangeTop + span * 0.15 || currentPrice < rangeBot - span * 0.15;
    const staleRange = nowMs - previous.lockedAtMs > 5 * 60_000 && candPlan.direction !== 'WAIT';
    if (escapedRange || staleRange) {
      return {
        key,
        symbol,
        timeframe,
        blueprint: candidate,
        status: 'REBUILT_BREAKOUT',
        lockedAtMs: nowMs,
        rebuildCount: previous.rebuildCount + 1,
        reasonEn: 'Market broke out of range — fresh chart plan locked.',
        reasonUr: 'مارکیٹ رینج سے باہر نکل گئی — نیا نقشہ لاک ہو گیا۔',
      };
    }
  }

  // Otherwise KEEP the locked plan rock-solid (zero 1-second jumping!)
  // Update only live activeZoneTouch text from latest candidate while keeping lines/prices frozen
  return {
    ...previous,
    blueprint: {
      ...previous.blueprint,
      activeZoneTouch: candidate.activeZoneTouch ?? previous.blueprint.activeZoneTouch,
      swingRecord: candidate.swingRecord ?? previous.blueprint.swingRecord,
    },
    status: 'LOCKED',
    reasonEn: `Plan locked (${timeframe.toUpperCase()}) · Holding steady inside SL–TP3.`,
    reasonUr: `نقشہ لاک (${timeframe.toUpperCase()}) · قیمت SL اور TP3 کے اندر چل رہی ہے۔`,
  };
}
