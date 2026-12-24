import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle } from '../types/trading';
import {
  GOLD_DEMOTE_MS,
  computeGoldProfitLockPlan,
  createEmptyGoldRotationState,
  detectGoldMarketRegime,
  evaluateGoldTwoStageEntry,
  isGoldRealSymbol,
  recordGoldStrategyOutcome,
  selectGoldActiveAndBackupStrategy,
} from './goldRotationEngine';

function makeBars(closes: number[], wickPad = 0.2): Candle[] {
  return closes.map((close, idx) => {
    const open = idx === 0 ? close - 0.1 : closes[idx - 1];
    return {
      time: 1700000000 + idx * 60,
      open,
      high: Math.max(open, close) + wickPad,
      low: Math.min(open, close) - wickPad,
      close,
      volume: 100 + idx,
    };
  });
}

test('isGoldRealSymbol matches Forex real Gold pairs and excludes Quotex OTC Gold', () => {
  assert.equal(isGoldRealSymbol('PAXGUSDT', false), true);
  assert.equal(isGoldRealSymbol('XAUUSD', false), true);
  assert.equal(isGoldRealSymbol('XAU/USD', false), true);
  assert.equal(isGoldRealSymbol('XAUUSD_OTC', false), false);
  assert.equal(isGoldRealSymbol('PAXGUSDT', true), false);
  assert.equal(isGoldRealSymbol('EURUSDT', false), false);
});

test('detectGoldMarketRegime identifies TRENDING, RANGING, and NEWS_SPIKE cleanly', () => {
  const trendBars = makeBars([2650, 2651, 2652, 2653.5, 2655, 2656.8, 2658, 2659.4, 2661, 2662.5]);
  const trending = detectGoldMarketRegime({
    candles: trendBars,
    adx: 31,
    ema9: 2661,
    ema21: 2657,
    ema50: 2651,
    atr14: 2.0,
  });
  assert.equal(trending.regime, 'TRENDING');
  assert.equal(trending.mutedCategory, 'REVERSAL');

  const rangeBars = makeBars([2650, 2650.4, 2649.8, 2650.3, 2649.9, 2650.2, 2650.0, 2650.3, 2649.9, 2650.1]);
  const ranging = detectGoldMarketRegime({
    candles: rangeBars,
    adx: 15,
    ema9: 2650.1,
    ema21: 2650.0,
    ema50: 2650.05,
    atr14: 1.5,
  });
  assert.equal(ranging.regime, 'RANGING');
  assert.equal(ranging.mutedCategory, 'BREAKOUT');

  const spikeBars = makeBars([2650, 2650.5, 2650.2, 2650.8, 2650.4, 2651.0, 2650.6, 2651.2, 2651.0, 2658.5], 1.2);
  const newsSpike = detectGoldMarketRegime({
    candles: spikeBars,
    atr14: 2.0,
    newsFreezeActive: false,
  });
  assert.equal(newsSpike.regime, 'NEWS_SPIKE');
  assert.equal(newsSpike.holdForPostNewsCandle, true);
});

test('selectGoldActiveAndBackupStrategy enforces 2-loss / 2-miss 15-minute auto-demotion', () => {
  const now = 1_000_000;
  let state = createEmptyGoldRotationState(now);
  const initial = selectGoldActiveAndBackupStrategy('RANGING', state, now);
  assert.equal(initial.active.id, 'liquidity_sweep');
  assert.equal(initial.backup.id, 'ict_fvg');

  // 2 consecutive losses demote liquidity_sweep for 15 minutes
  state = recordGoldStrategyOutcome(state, 'liquidity_sweep', 'LOSS', now);
  state = recordGoldStrategyOutcome(state, 'liquidity_sweep', 'LOSS', now + 1000);
  const afterDemote = selectGoldActiveAndBackupStrategy('RANGING', state, now + 2000);
  assert.notEqual(afterDemote.active.id, 'liquidity_sweep');
  assert.equal(afterDemote.active.id, 'ict_fvg');
  assert.ok(afterDemote.demotedIds.includes('liquidity_sweep'));

  // 2 consecutive misses demote ict_fvg as well
  state = recordGoldStrategyOutcome(state, 'ict_fvg', 'MISS', now + 3000);
  state = recordGoldStrategyOutcome(state, 'ict_fvg', 'MISS', now + 4000);
  const afterMissDemote = selectGoldActiveAndBackupStrategy('RANGING', state, now + 5000);
  assert.equal(afterMissDemote.active.id, 'sr_flip');

  // After 15 minutes expire, Tier 1 restores automatically
  const afterExpiry = selectGoldActiveAndBackupStrategy('RANGING', state, now + GOLD_DEMOTE_MS + 10_000);
  assert.equal(afterExpiry.active.id, 'liquidity_sweep');
});

test('evaluateGoldTwoStageEntry triggers APPROACHING within $0.50-$1.00 and INSTANT_FIRE on micro-wick rejection', () => {
  const zone = {
    type: 'BULL_OB' as const,
    label: 'BULL OB',
    startTime: 1700000000,
    topPrice: 2650.0,
    bottomPrice: 2648.5,
  };
  const baseRegime = {
    regime: 'RANGING' as const,
    adx: 16,
    emaSpreadRatio: 0.2,
    spikeRatio: 1.0,
    holdForPostNewsCandle: false,
    mutedCategory: 'BREAKOUT' as const,
    labelEn: 'RANGING',
    labelUr: 'رینجنگ',
  };

  const bars = makeBars([2653, 2652.5, 2652, 2651.5, 2650.8]);
  const approaching = evaluateGoldTwoStageEntry({
    spot: 2650.75,
    candles: bars,
    zones: [zone],
    levels: [],
    regime: baseRegime,
  });
  assert.equal(approaching.stage, 'APPROACHING');
  assert.equal(approaching.voiceTextEn, 'Gold approaching zone, get ready');

  const rejectionBars: Candle[] = [
    ...bars,
    {
      time: 1700000600,
      open: 2649.6,
      high: 2649.9,
      low: 2648.6,
      close: 2649.8,
      volume: 200,
    },
  ];
  const fired = evaluateGoldTwoStageEntry({
    spot: 2649.8,
    candles: rejectionBars,
    zones: [zone],
    levels: [],
    regime: baseRegime,
  });
  assert.equal(fired.stage, 'INSTANT_FIRE');
  assert.equal(fired.direction, 'UP');
});

test('computeGoldProfitLockPlan enforces 1:1.5 / 1:2.5 / 1:4 R:R and triggers Breakeven at TP1', () => {
  const plan = computeGoldProfitLockPlan({
    direction: 'UP',
    entryPrice: 2650.0,
    currentPrice: 2654.0,
    zone: {
      type: 'BULL_OB',
      label: 'BULL OB',
      startTime: 1700000000,
      topPrice: 2650.2,
      bottomPrice: 2648.45,
    },
  });
  assert.ok(plan.stopLoss < plan.entryPrice);
  const slDist = plan.entryPrice - plan.stopLoss;
  assert.equal(Math.round(((plan.tp1 - plan.entryPrice) / slDist) * 10) / 10, 1.5);
  assert.equal(Math.round(((plan.tp2 - plan.entryPrice) / slDist) * 10) / 10, 2.5);
  assert.equal(Math.round(((plan.tp3 - plan.entryPrice) / slDist) * 10) / 10, 4.0);
  assert.equal(plan.tp1Hit, true);
  assert.equal(plan.breakevenActive, true);
  assert.match(plan.breakevenNoteEn, /Breakeven/i);
});
