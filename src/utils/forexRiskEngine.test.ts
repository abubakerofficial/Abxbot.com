import assert from 'node:assert/strict';
import test from 'node:test';
import { computeSmartForexPipPlan, getInstrumentPipSpec } from './forexRiskEngine.ts';

test('getInstrumentPipSpec returns accurate pip sizes for FX, JPY, Gold, and BTC', () => {
  assert.equal(getInstrumentPipSpec('EURUSDT', 1.085).pipSize, 0.0001);
  assert.equal(getInstrumentPipSpec('USDJPY', 152.4).pipSize, 0.01);
  assert.equal(getInstrumentPipSpec('PAXGUSDT', 2650.0).pipSize, 0.1);
  assert.equal(getInstrumentPipSpec('BTCUSDT_LIVE', 94000).pipSize, 1.0);
});

test('computeSmartForexPipPlan caps extreme volatility SL to prevent account wash', () => {
  const plan = computeSmartForexPipPlan({
    symbol: 'EURUSDT',
    decimals: 5,
    timeframe: '15m',
    entryPrice: 1.085,
    direction: 'UP',
    atr14: 0.009, // huge 90-pip spike ATR
    supportLevel: 1.075,
    accountBalanceUsd: 1000,
    maxRiskPct: 1,
    selectedLotSize: 0.5,
  });

  assert.equal(plan.wasSlCapped, true);
  assert.ok(plan.slPips <= 26, `expected SL capped <= 26 pips, got ${plan.slPips}`);
  assert.equal(plan.isSelectedLotOverRisk, true);
  assert.ok(plan.recommendedLotSize <= 0.04, `expected safe lot <= 0.04, got ${plan.recommendedLotSize}`);
  assert.ok(plan.slPrice < plan.entryPrice);
  assert.ok(plan.tp1Price > plan.entryPrice);
  assert.ok(plan.tp2Price > plan.tp1Price);
  assert.ok(plan.tp3Price > plan.tp2Price);
});

test('computeSmartForexPipPlan extends TP2/TP3 runner targets on A+ confluence setups', () => {
  const base = computeSmartForexPipPlan({
    symbol: 'PAXGUSDT',
    decimals: 2,
    timeframe: '15m',
    entryPrice: 2650,
    direction: 'DOWN',
    atr14: 2.8,
    confidence: 58,
    adx: 16,
    strategyVotesFor: 0,
    strategyVotesAgainst: 0,
    mtfAligned: false,
    orderflowAligned: false,
    selectedLotSize: 0.05,
  });

  const runner = computeSmartForexPipPlan({
    symbol: 'PAXGUSDT',
    decimals: 2,
    timeframe: '15m',
    entryPrice: 2650,
    direction: 'DOWN',
    atr14: 2.8,
    confidence: 86,
    adx: 34,
    strategyVotesFor: 5,
    strategyVotesAgainst: 0,
    mtfAligned: true,
    orderflowAligned: true,
    selectedLotSize: 0.05,
  });

  assert.equal(base.runnerTier, 'BASE');
  assert.equal(runner.runnerTier, 'A_PLUS_RUNNER');
  assert.ok(runner.tp3Pips > base.tp3Pips);
  assert.equal(runner.riskRewardTp3, '1:4.5');
  assert.ok(runner.slPrice > runner.entryPrice);
  assert.ok(runner.tp3Price < runner.tp2Price && runner.tp2Price < runner.tp1Price);
});

test('computeSmartForexPipPlan calculates clean BTC/USDT pip distances and safe USD risk', () => {
  const btc = computeSmartForexPipPlan({
    symbol: 'BTCUSDT_LIVE',
    decimals: 2,
    timeframe: '1m',
    entryPrice: 46000,
    direction: 'UP',
    atr14: 45,
    confidence: 74,
    adx: 26,
    mtfAligned: true,
    accountBalanceUsd: 1000,
    maxRiskPct: 1,
    selectedLotSize: 0.1,
  });

  assert.ok(btc.slPips >= 25 && btc.slPips <= 110);
  assert.ok(btc.tp3Pips > btc.tp2Pips && btc.tp2Pips > btc.tp1Pips);
  assert.match(btc.voiceSummaryEn, /Safe stop loss/i);
  assert.match(btc.breakEvenRuleUr, /زیرو رسک/);
});
