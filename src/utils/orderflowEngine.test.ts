import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle } from '../types/trading';
import { computeTechnicalSummary } from './indicators';
import { analyzeOrderflow, evaluateWorldStrategies } from './orderflowEngine';
import { TRADING_BOOKS } from '../data/tradingBooks';

function makeBullMomentumCandles(count = 30): Candle[] {
  const out: Candle[] = [];
  let price = 1.08;
  const start = 1_700_000_000;
  for (let i = 0; i < count; i++) {
    const open = price;
    const step = 0.00035 + (i % 3 === 0 ? 0.0001 : 0);
    const close = Number((open + step).toFixed(5));
    const high = Number((close + 0.00008).toFixed(5));
    const low = Number((open - 0.00006).toFixed(5));
    out.push({ time: start + i * 60, open, high, low, close, volume: 120 + i * 10 });
    price = close;
  }
  return out;
}

function makeAbsorptionCandleSeries(): Candle[] {
  const base = makeBullMomentumCandles(20);
  // Add a strong selling drop bar followed by high-volume buyer absorption hammer wick
  const last = base[base.length - 1];
  const dropOpen = last.close;
  const dropClose = Number((dropOpen - 0.0012).toFixed(5));
  base.push({
    time: last.time + 60,
    open: dropOpen,
    high: dropOpen + 0.0001,
    low: dropClose - 0.0002,
    close: dropClose,
    volume: 180,
  });
  // Buyer absorption bar: long lower wick, high volume, closes near top
  base.push({
    time: last.time + 120,
    open: dropClose,
    high: dropClose + 0.0006,
    low: dropClose - 0.0014,
    close: dropClose + 0.0005,
    volume: 900,
  });
  // Forming bar
  base.push({
    time: last.time + 180,
    open: dropClose + 0.0005,
    high: dropClose + 0.0008,
    low: dropClose + 0.0004,
    close: dropClose + 0.0007,
    volume: 220,
  });
  return base;
}

test('TRADING_BOOKS contains 30+ preserved and newly added institutional books', () => {
  assert.ok(TRADING_BOOKS.length >= 32, `Expected >=32 books, got ${TRADING_BOOKS.length}`);
  assert.ok(TRADING_BOOKS.some((b) => b.author.includes('Michael Valtos')));
  assert.ok(TRADING_BOOKS.some((b) => b.author.includes('Tom Williams')));
  assert.ok(TRADING_BOOKS.some((b) => b.author.includes('James Dalton')));
  assert.ok(TRADING_BOOKS.some((b) => b.author.includes('Steve Nison')));
});

test('analyzeOrderflow detects strong bullish pressure and blends exchange orderbook strictly in forex mode', () => {
  const candles = makeBullMomentumCandles(30);
  const forexOf = analyzeOrderflow(candles, 78, 'forex');
  assert.equal(forexOf.orderflowBias, 'UP');
  assert.equal(forexOf.usedExchangeDepth, true);
  assert.ok(forexOf.buyPressurePct >= 62);
  assert.equal(forexOf.deltaTrend, 'BULLISH');

  const otcOf = analyzeOrderflow(candles, 15, 'otc');
  // In OTC mode, external exchange orderbook (15%) MUST be ignored
  assert.equal(otcOf.usedExchangeDepth, false);
  assert.ok(otcOf.buyPressurePct >= 60);
});

test('analyzeOrderflow detects institutional buyer absorption wick on high volume', () => {
  const candles = makeAbsorptionCandleSeries();
  const res = analyzeOrderflow(candles, null, 'forex');
  assert.equal(res.absorption, 'BULL_ABSORPTION');
  assert.ok(res.signals.some((s) => /Absorption/i.test(s)));
});

test('evaluateWorldStrategies runs 16 strategies (incl. ICT/SMC) and extracts 5m micro-candle setups cleanly', () => {
  const candles = makeBullMomentumCandles(30);
  const technical = computeTechnicalSummary(candles);
  const orderflow = analyzeOrderflow(candles, 70, 'forex');
  const consensus = evaluateWorldStrategies({
    candles,
    technical,
    orderflow,
    timeframe: '5m',
    expirySeconds: 300,
  });

  assert.equal(consensus.strategies.length, 16);
  assert.ok(consensus.bullVotes > consensus.bearVotes);
  assert.equal(consensus.consensusBias, 'UP');
  assert.ok(consensus.microCandleSignalEn.includes('5m'));
});
