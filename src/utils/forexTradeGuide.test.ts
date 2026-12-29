import assert from 'node:assert/strict';
import test from 'node:test';
import { computeForexTradeGuide } from './forexTradeGuide.ts';

test('computeForexTradeGuide calculates live pips, SL/TP USD and R:R for EUR/USD BUY', () => {
  const g = computeForexTradeGuide({
    symbol: 'EURUSDT',
    direction: 'UP',
    entryPrice: 1.08,
    currentPrice: 1.0815, // +15 pips
    stopLoss: 1.078, // 20 pips risk
    takeProfit1: 1.084, // 40 pips reward (1:2.0)
    takeProfit2: 1.088, // 80 pips reward (1:4.0)
    lotSize: 0.1,
  });
  assert.ok(g);
  assert.equal(g.livePips, 15);
  assert.equal(g.slPips, 20);
  assert.equal(g.tp1Pips, 40);
  assert.equal(g.tp2Pips, 80);
  assert.equal(g.liveUsd, 15);
  assert.equal(g.slUsd, 20);
  assert.equal(g.tp1Usd, 40);
  assert.equal(g.rr1, '1:2.0');
  assert.equal(g.rr2, '1:4.0');
  assert.equal(g.statusZone, 'PROFIT');
  assert.ok(g.barPositionPct > 50 && g.barPositionPct < 100);
});

test('computeForexTradeGuide calculates Gold XAU/USD SELL live pips and TP1 hit accurately', () => {
  const g = computeForexTradeGuide({
    symbol: 'PAXGUSDT',
    direction: 'DOWN',
    entryPrice: 2650.0,
    currentPrice: 2640.0, // -$10 move = +100 pips on Gold (0.1 pipSize)
    stopLoss: 2655.0, // 50 pips risk
    takeProfit1: 2640.0, // 100 pips reward
    takeProfit2: 2630.0, // 200 pips reward
    lotSize: 0.01,
  });
  assert.ok(g);
  assert.equal(g.livePips, 100);
  assert.equal(g.slPips, 50);
  assert.equal(g.tp1Pips, 100);
  assert.equal(g.tp2Pips, 200);
  assert.equal(g.liveUsd, 10);
  assert.equal(g.statusZone, 'TP1_HIT');
  assert.equal(g.barPositionPct, 100);
});

test('computeForexTradeGuide detects SL_HIT cleanly on adverse move', () => {
  const g = computeForexTradeGuide({
    symbol: 'EURUSDT',
    direction: 'UP',
    entryPrice: 1.08,
    currentPrice: 1.0775,
    stopLoss: 1.078,
    takeProfit1: 1.084,
    lotSize: 0.01,
  });
  assert.ok(g);
  assert.equal(g.statusZone, 'SL_HIT');
  assert.ok(g.livePips < 0);
  assert.equal(g.barPositionPct, 0);
});

test('computeForexTradeGuide rejects inverted SL/TP levels on wrong side of entry price', () => {
  const badSell = computeForexTradeGuide({
    symbol: 'BTCUSDT',
    direction: 'DOWN',
    entryPrice: 48300,
    currentPrice: 48290,
    stopLoss: 48100, // INVALID for SELL (below entry!)
    takeProfit1: 48500, // INVALID for SELL (above entry!)
    takeProfit2: 48700,
    lotSize: 0.01,
  });
  assert.ok(badSell);
  assert.equal(badSell.slPrice, null);
  assert.equal(badSell.tp1Price, null);
  assert.equal(badSell.tp2Price, null);

  const badBuy = computeForexTradeGuide({
    symbol: 'BTCUSDT',
    direction: 'UP',
    entryPrice: 48300,
    currentPrice: 48310,
    stopLoss: 48500, // INVALID for BUY (above entry!)
    takeProfit1: 48100, // INVALID for BUY (below entry!)
    lotSize: 0.01,
  });
  assert.ok(badBuy);
  assert.equal(badBuy.slPrice, null);
  assert.equal(badBuy.tp1Price, null);
});
