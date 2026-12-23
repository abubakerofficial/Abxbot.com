import assert from 'node:assert/strict';
import test from 'node:test';
import type { Candle } from '../types/trading.ts';
import { computeSmartForexPipPlan } from './forexRiskEngine.ts';
import { evaluateOpenTradeReversal } from './reversalGuard.ts';
import { rankAndQueueIncomingSignals } from './signalQueue.ts';

function bar(open: number, high: number, low: number, close: number, time: number): Candle {
  return { time, open, high, low, close, volume: 100 };
}

test('evaluateOpenTradeReversal ignores entry grace period and minor flickers', () => {
  const res = evaluateOpenTradeReversal({
    assetName: 'EUR/USD',
    direction: 'UP',
    entryPrice: 1.08,
    currentPrice: 1.0792,
    stopLoss: 1.0785,
    elapsedMs: 1500,
    expirySeconds: 900,
    decimals: 5,
    recentCandles: [bar(1.08, 1.0801, 1.079, 1.0792, 1)],
  });
  assert.equal(res.level, 'NONE');
});

test('evaluateOpenTradeReversal fires REVERSE_EXIT on confirmed adverse move with opposing candles', () => {
  const res = evaluateOpenTradeReversal({
    assetName: 'XAU/USD',
    direction: 'UP',
    entryPrice: 2650.0,
    currentPrice: 2642.5,
    stopLoss: 2640.0, // $10 SL -> $7.50 adverse = 75% toward SL
    atr14: 3.5,
    elapsedMs: 25_000,
    expirySeconds: 900,
    decimals: 2,
    recentCandles: [
      bar(2650.2, 2650.4, 2647.5, 2647.8, 1),
      bar(2647.8, 2648.0, 2644.8, 2645.1, 2),
      bar(2645.1, 2645.3, 2642.1, 2642.5, 3),
    ],
  });
  assert.equal(res.level, 'REVERSE_EXIT');
  assert.ok(res.adversePctOfSl >= 65);
  assert.ok(res.opposingCandles >= 2);
  assert.match(res.reasonEn, /REVERSAL ALERT/i);
  assert.match(res.reasonUr, /مارکیٹ الٹ گئی/);
});

test('rankAndQueueIncomingSignals puts VIP GOLD ahead of BTC and standard pairs without duplicates', () => {
  const ranked = rankAndQueueIncomingSignals([
    { symbol: 'EURUSDT', displayName: 'EUR/USD', direction: 'UP', confidence: 84, confirmed: true, vipTier: null, detectedAt: 10 },
    { symbol: 'BTCUSDT', displayName: 'BTC/USD', direction: 'DOWN', confidence: 78, confirmed: true, vipTier: 'BTC', detectedAt: 12 },
    { symbol: 'PAXGUSDT', displayName: 'XAU/USD', direction: 'UP', confidence: 75, confirmed: true, vipTier: 'GOLD', detectedAt: 15 },
    { symbol: 'PAXGUSDT', displayName: 'XAU/USD', direction: 'UP', confidence: 81, confirmed: true, vipTier: 'GOLD', detectedAt: 18 },
  ]);
  assert.equal(ranked.totalCount, 3);
  assert.equal(ranked.primary?.symbol, 'PAXGUSDT');
  assert.equal(ranked.primary?.confidence, 81);
  assert.equal(ranked.queued[0]?.symbol, 'BTCUSDT');
  assert.equal(ranked.queued[1]?.symbol, 'EURUSDT');
});

test('computeSmartForexPipPlan expands TP1/TP2 toward genuine 30m swing structure instead of chopping low', () => {
  const plan = computeSmartForexPipPlan({
    symbol: 'EURUSDT',
    decimals: 5,
    timeframe: '30m',
    entryPrice: 1.0800,
    direction: 'UP',
    atr14: 0.0012,
    supportLevel: 1.0785,
    resistanceLevel: 1.0890, // +90 pips real swing target
    confidence: 72,
    adx: 24,
    mtfAligned: true,
    selectedLotSize: 0.1,
  });
  assert.ok(plan.tp2Pips >= 70, `expected structure-expanded 30m TP2 >= 70 pips, got ${plan.tp2Pips}`);
  assert.ok(plan.tp1Pips >= 35, `expected realistic 30m TP1 >= 35 pips, got ${plan.tp1Pips}`);
  assert.ok(plan.tp3Pips > plan.tp2Pips);
});

test('evaluateOpenTradeReversal triggers early CANCEL alert on 1H Forex DOWN trade when market flips UP', () => {
  const res = evaluateOpenTradeReversal({
    assetName: 'EUR/USD',
    direction: 'DOWN',
    entryPrice: 1.0850,
    currentPrice: 1.0865, // 15 pips against DOWN on a 50-pip SL = 30%
    stopLoss: 1.0900,
    atr14: 0.0020,
    elapsedMs: 25_000,
    expirySeconds: 3600,
    decimals: 5,
    marketSignalFlip: 'UP',
    recentCandles: [
      bar(1.0850, 1.0858, 1.0849, 1.0857, 1),
      bar(1.0857, 1.0866, 1.0856, 1.0865, 2),
    ],
  });
  assert.equal(res.level, 'REVERSE_EXIT');
  assert.equal(res.oppositeDirection, 'UP');
  assert.match(res.headlineEn, /CANCEL \/ CLOSE/i);
  assert.match(res.headlineUr, /کینسل \/ کلوز/);
  assert.match(res.voiceEn, /Cancel your trade now/i);
});

test('evaluateOpenTradeReversal never interrupts Quotex OTC / short binary trades mid-trade', () => {
  const res = evaluateOpenTradeReversal({
    assetName: 'EUR/USD (OTC)',
    mode: 'binary',
    direction: 'UP',
    entryPrice: 1.085,
    currentPrice: 1.082,
    atr14: 0.001,
    elapsedMs: 15_000,
    expirySeconds: 60,
    decimals: 5,
    marketSignalFlip: 'DOWN',
    recentCandles: [
      bar(1.085, 1.0851, 1.0835, 1.0836, 1),
      bar(1.0836, 1.0837, 1.0819, 1.082, 2),
    ],
  });
  assert.equal(res.level, 'NONE');
});

test('evaluateOpenTradeReversal ignores 1-candle pullback noise on Forex trades', () => {
  const res = evaluateOpenTradeReversal({
    assetName: 'EUR/USD',
    mode: 'forex',
    direction: 'UP',
    entryPrice: 1.085,
    currentPrice: 1.0838, // 24% of 50-pip SL on a single pullback bar
    stopLoss: 1.08,
    atr14: 0.002,
    elapsedMs: 25_000,
    expirySeconds: 3600,
    decimals: 5,
    marketSignalFlip: 'DOWN',
    recentCandles: [bar(1.085, 1.0852, 1.0836, 1.0838, 1)],
  });
  assert.equal(res.level, 'NONE');
});
