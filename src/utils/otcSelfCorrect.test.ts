import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyOtcSelfCorrectionState,
  diagnoseOtcLoss,
  getLatestOtcLessonForSymbol,
  getOtcSelfCorrectionPenalty,
  recordOtcOutcome,
} from './otcSelfCorrect';
import type { Candle } from '../types/trading';

function bar(time: number, open: number, close: number): Candle {
  return {
    time,
    open,
    close,
    high: Math.max(open, close) + 0.0005,
    low: Math.min(open, close) - 0.0005,
    volume: 100,
  };
}

test('diagnoseOtcLoss identifies overbought RSI chasing and S/R wall mistakes accurately', () => {
  const rsiLoss = diagnoseOtcLoss({
    trade: {
      id: 't1',
      symbol: 'EURUSD_OTC',
      asset: 'EUR/USD (OTC)',
      patternName: 'Momentum Break',
      direction: 'UP',
      entryPrice: 1.08,
      exitPrice: 1.079,
    },
    candles: [bar(1, 1.078, 1.079), bar(2, 1.079, 1.08)],
    technical: { rsi14: 74, ema9: 1.0795, ema21: 1.078 },
  });
  assert.equal(rsiLoss.reasonCode, 'CHASING_EXHAUSTION');

  const wallLoss = diagnoseOtcLoss({
    trade: {
      id: 't2',
      symbol: 'CADJPY_OTC',
      asset: 'CAD/JPY (OTC)',
      patternName: 'Bull Flag',
      direction: 'UP',
      entryPrice: 109.98,
      exitPrice: 109.85,
    },
    candles: [bar(1, 109.8, 109.98)],
    technical: { rsi14: 55, supportLevel: 109.0, resistanceLevel: 110.0 },
  });
  assert.equal(wallLoss.reasonCode, 'INTO_SR_WALL');
});

test('diagnoseOtcLoss identifies counter-trend and choppy whipsaw losses', () => {
  const counterTrend = diagnoseOtcLoss({
    trade: {
      id: 't3',
      symbol: 'USDJPY_OTC',
      asset: 'USD/JPY (OTC)',
      patternName: 'Pin Bar',
      direction: 'UP',
      entryPrice: 155.1,
      exitPrice: 154.9,
    },
    candles: [bar(1, 155.2, 155.1)],
    technical: { rsi14: 48, ema9: 154.95, ema21: 155.15 },
  });
  assert.equal(counterTrend.reasonCode, 'COUNTER_TREND');

  const choppy = diagnoseOtcLoss({
    trade: {
      id: 't4',
      symbol: 'USDCHF_OTC',
      asset: 'USD/CHF (OTC)',
      patternName: 'Engulfing',
      direction: 'DOWN',
      entryPrice: 0.89,
      exitPrice: 0.892,
    },
    candles: [
      bar(1, 0.89, 0.891),
      bar(2, 0.891, 0.89),
      bar(3, 0.89, 0.891),
      bar(4, 0.891, 0.89),
      bar(5, 0.89, 0.891),
      bar(6, 0.891, 0.89),
    ],
    technical: { rsi14: 50, ema9: 0.89, ema21: 0.891 },
  });
  assert.equal(choppy.reasonCode, 'WHIPSAW_CHOP');
});

test('recordOtcOutcome tightens conviction penalty on LOSS and relaxes gradually on PROFIT', () => {
  let state = createEmptyOtcSelfCorrectionState();
  const lesson = diagnoseOtcLoss({
    trade: {
      id: 't10',
      symbol: 'EURUSD_OTC',
      asset: 'EUR/USD (OTC)',
      patternName: 'Hammer',
      direction: 'UP',
      entryPrice: 1.08,
      exitPrice: 1.078,
    },
    candles: [bar(1, 1.079, 1.08)],
    technical: { rsi14: 75 },
    nowMs: 1000,
  });

  state = recordOtcOutcome(state, 'LOSS', lesson);
  assert.equal(getOtcSelfCorrectionPenalty(state, 'EURUSD_OTC', 'Hammer'), 8);
  assert.equal(getLatestOtcLessonForSymbol(state, 'EURUSD_OTC')?.tradeId, 't10');

  state = recordOtcOutcome(state, 'LOSS', { ...lesson, tradeId: 't11', nowMs: 2000 } as typeof lesson);
  assert.equal(getOtcSelfCorrectionPenalty(state, 'EURUSD_OTC', 'Hammer'), 15);

  state = recordOtcOutcome(state, 'PROFIT', { symbol: 'EURUSD_OTC', patternName: 'Hammer', nowMs: 3000 });
  assert.equal(getOtcSelfCorrectionPenalty(state, 'EURUSD_OTC', 'Hammer'), 11);
});

test('escalates to Level 2 rotation and Level 3 cooldown after 3 consecutive losses and merges cross-device states', async () => {
  const {
    evaluateOtcLearningGuard,
    getOtcLearningSummary,
    mergeOtcSelfCorrectionStates,
  } = await import('./otcSelfCorrect');
  let state = createEmptyOtcSelfCorrectionState();
  const baseLesson = diagnoseOtcLoss({
    trade: {
      id: 'loss-1',
      symbol: 'CADJPY_OTC',
      asset: 'CAD/JPY (OTC)',
      patternName: 'Momentum Break',
      direction: 'DOWN',
      entryPrice: 110.2,
      exitPrice: 110.4,
    },
    candles: [bar(1, 110.3, 110.2)],
    technical: { rsi14: 28 },
    nowMs: 10_000,
  });

  // 1st loss -> Level 1
  state = recordOtcOutcome(state, 'LOSS', { ...baseLesson, tradeId: 'loss-1', recordedAt: 10_000 });
  // Duplicate tradeId must NOT double count
  state = recordOtcOutcome(state, 'LOSS', { ...baseLesson, tradeId: 'loss-1', recordedAt: 10_500 });
  assert.equal(getOtcLearningSummary(state, 11_000).totalLosses, 1);

  // 2nd consecutive loss -> Level 2 + 15m strategy rotation block
  state = recordOtcOutcome(state, 'LOSS', { ...baseLesson, tradeId: 'loss-2', recordedAt: 20_000 });
  const lvl2 = evaluateOtcLearningGuard(state, 'CADJPY_OTC', 'Momentum Break', 80, 21_000);
  assert.equal(lvl2.strengthenLevel, 2);
  assert.equal(lvl2.allowed, false);
  assert.ok(lvl2.cooldownRemainingSec >= 800);
  assert.match(lvl2.reasonEn, /Strategy Rotated/i);

  // 3rd consecutive loss -> Level 3 + active 30m pattern cooldown & 15m pair cooldown
  state = recordOtcOutcome(state, 'LOSS', { ...baseLesson, tradeId: 'loss-3', recordedAt: 30_000 });
  const lvl3 = evaluateOtcLearningGuard(state, 'CADJPY_OTC', 'Momentum Break', 95, 31_000);
  assert.equal(lvl3.strengthenLevel, 3);
  assert.equal(lvl3.allowed, false);
  assert.ok(lvl3.cooldownRemainingSec >= 1700);

  // Cross-device merge preserves cooldown & highest totals
  const otherPhone = recordOtcOutcome(createEmptyOtcSelfCorrectionState(), 'PROFIT', {
    symbol: 'EURUSD_OTC',
    patternName: 'Bull Flag',
    tradeId: 'win-9',
    nowMs: 40_000,
  });
  const merged = mergeOtcSelfCorrectionStates(otherPhone, state);
  const summary = getOtcLearningSummary(merged, 41_000);
  assert.equal(summary.totalLosses, 3);
  assert.equal(summary.totalWins, 1);
  assert.ok(summary.activeCooldowns >= 1);
});
