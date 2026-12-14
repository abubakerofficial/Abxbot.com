import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  computeJournalStats,
  computeTechnicalSummary,
  detectCandlestickPatterns,
  evaluateTradeOutcome,
  formatSignedCurrency,
} from './indicators';
import type { Candle, TradeRecord } from '../types/trading';

function makeCandles(closes: number[]): Candle[] {
  return closes.map((close, idx) => {
    const open = idx === 0 ? close - 0.5 : closes[idx - 1];
    return {
      time: 1700000000 + idx * 60,
      open,
      high: Math.max(open, close) + 0.4,
      low: Math.min(open, close) - 0.4,
      close,
      volume: 100 + idx * 10,
    };
  });
}

test('calculateEMA tracks rising series smoothly', () => {
  const values = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
  const ema = calculateEMA(values, 5);
  assert.equal(ema.length, values.length);
  assert.ok(ema[ema.length - 1] > ema[0]);
  assert.ok(ema[ema.length - 1] < values[values.length - 1]);
});

test('calculateRSI returns high value for consistent uptrend and low for downtrend', () => {
  const rising = Array.from({ length: 20 }, (_, i) => 100 + i * 2);
  const falling = Array.from({ length: 20 }, (_, i) => 200 - i * 2);
  assert.equal(calculateRSI(rising, 14), 100);
  assert.equal(calculateRSI(falling, 14), 0);
});

test('calculateBollingerBands orders upper > middle > lower', () => {
  const prices = [100, 102, 99, 104, 101, 105, 103, 107, 102, 106];
  const bb = calculateBollingerBands(prices, 10, 2);
  assert.ok(bb.upper > bb.middle);
  assert.ok(bb.middle > bb.lower);
});

test('calculateMACD returns positive histogram on strong upward acceleration', () => {
  const accel = Array.from({ length: 40 }, (_, i) => 100 + i * i * 0.25);
  const macd = calculateMACD(accel);
  assert.ok(macd.macdLine > 0);
  assert.ok(macd.histogram > 0);
});

test('detectCandlestickPatterns identifies Bullish Engulfing and Bearish Engulfing', () => {
  const bullishSetup: Candle[] = [
    { time: 1, open: 105, high: 106, low: 101, close: 102, volume: 100 },
    { time: 2, open: 102, high: 102.5, low: 99, close: 100, volume: 120 },
    { time: 3, open: 99.8, high: 104, low: 99.5, close: 103.5, volume: 220 },
  ];
  const bullPatterns = detectCandlestickPatterns(bullishSetup);
  assert.ok(bullPatterns.some((p) => p.name === 'Bullish Engulfing' && p.bias === 'BULLISH'));

  const bearishSetup: Candle[] = [
    { time: 1, open: 95, high: 99, low: 94, close: 98, volume: 100 },
    { time: 2, open: 98, high: 101, low: 97.5, close: 100, volume: 120 },
    { time: 3, open: 100.3, high: 100.5, low: 96, close: 96.5, volume: 240 },
  ];
  const bearPatterns = detectCandlestickPatterns(bearishSetup);
  assert.ok(bearPatterns.some((p) => p.name === 'Bearish Engulfing' && p.bias === 'BEARISH'));
});

test('evaluateTradeOutcome settles UP and DOWN PROFIT, LOSS, and TIE accurately', () => {
  const upWin = evaluateTradeOutcome('UP', 1.085, 1.0862, 50, 0.88);
  assert.deepEqual(upWin, { outcome: 'PROFIT', profitLoss: 44 });

  const upLoss = evaluateTradeOutcome('UP', 1.085, 1.0841, 50, 0.88);
  assert.deepEqual(upLoss, { outcome: 'LOSS', profitLoss: -50 });

  const downWin = evaluateTradeOutcome('DOWN', 94200, 94120, 100, 0.91);
  assert.deepEqual(downWin, { outcome: 'PROFIT', profitLoss: 91 });

  const downLoss = evaluateTradeOutcome('DOWN', 94200, 94280, 100, 0.91);
  assert.deepEqual(downLoss, { outcome: 'LOSS', profitLoss: -100 });

  const tie = evaluateTradeOutcome('UP', 1.085, 1.085, 50, 0.88);
  assert.deepEqual(tie, { outcome: 'TIE', profitLoss: 0 });
});

test('computeJournalStats aggregates win rate, net PnL, streak, and best pattern', () => {
  const trades: TradeRecord[] = [
    {
      id: '1',
      asset: 'EUR/USD',
      symbol: 'EURUSDT',
      timeframe: '1m',
      direction: 'UP',
      stake: 50,
      payoutRate: 0.88,
      entryPrice: 1.084,
      exitPrice: 1.085,
      entryTime: 3000,
      expirySeconds: 60,
      expiryTime: 63000,
      outcome: 'PROFIT',
      profitLoss: 44,
      patternName: 'Bullish Engulfing',
      confidence: 84,
      sourceMode: 'live-chart',
    },
    {
      id: '2',
      asset: 'BTC/USD',
      symbol: 'BTCUSDT',
      timeframe: '1m',
      direction: 'DOWN',
      stake: 50,
      payoutRate: 0.9,
      entryPrice: 94000,
      exitPrice: 93900,
      entryTime: 2000,
      expirySeconds: 60,
      expiryTime: 62000,
      outcome: 'PROFIT',
      profitLoss: 45,
      patternName: 'Bullish Engulfing',
      confidence: 81,
      sourceMode: 'live-chart',
    },
    {
      id: '3',
      asset: 'GBP/USD',
      symbol: 'GBPUSDT',
      timeframe: '5m',
      direction: 'UP',
      stake: 50,
      payoutRate: 0.87,
      entryPrice: 1.271,
      exitPrice: 1.27,
      entryTime: 1000,
      expirySeconds: 300,
      expiryTime: 301000,
      outcome: 'LOSS',
      profitLoss: -50,
      patternName: 'Breakout Pullback',
      confidence: 72,
      sourceMode: 'quotex-vision',
    },
  ];

  const stats = computeJournalStats(trades);
  assert.equal(stats.wins, 2);
  assert.equal(stats.losses, 1);
  assert.equal(stats.winRate, 66.7);
  assert.equal(stats.netPnL, 39);
  assert.equal(stats.currentStreak, 2);
  assert.equal(stats.bestPattern?.name, 'Bullish Engulfing');
  assert.equal(formatSignedCurrency(stats.netPnL), '+$39.00');
  assert.equal(formatSignedCurrency(-50), '-$50.00');
});

test('computeTechnicalSummary detects UPTREND on rising candles', () => {
  const candles = makeCandles(Array.from({ length: 45 }, (_, i) => 100 + i * 0.8));
  const summary = computeTechnicalSummary(candles);
  assert.equal(summary.trend, 'UPTREND');
  assert.ok(summary.ema9 > summary.ema21);
  assert.ok(summary.rsi14 > 70);
});
