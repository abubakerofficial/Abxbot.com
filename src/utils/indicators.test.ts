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

test('detectCandlestickPatterns recognizes Bulkowski Three-Line Strike (84%), Piercing Line, Dark Cloud Cover, Tweezer Bottom, and Three Inside Up', () => {
  // Bullish Three-Line Strike: 3 falling red bars + 1 engulfing green bar
  const threeLineStrike: Candle[] = [
    { time: 1, open: 110, high: 110.2, low: 107.8, close: 108, volume: 100 },
    { time: 2, open: 108, high: 108.2, low: 105.8, close: 106, volume: 110 },
    { time: 3, open: 106, high: 106.2, low: 103.8, close: 104, volume: 120 },
    { time: 4, open: 103.8, high: 110.8, low: 103.6, close: 110.5, volume: 260 },
  ];
  const tls = detectCandlestickPatterns(threeLineStrike);
  const tlsMatch = tls.find((p) => p.name === 'Bullish Three-Line Strike');
  assert.ok(tlsMatch, 'Expected Bullish Three-Line Strike');
  assert.equal(tlsMatch.bookAccuracyPct, 84);
  assert.ok(tlsMatch.nextCandleEn && tlsMatch.nextCandleUr);

  // Piercing Line: strong red bar followed by green bar opening low and closing >50% into red body
  const piercing: Candle[] = [
    { time: 1, open: 108, high: 108.5, low: 105.5, close: 106, volume: 100 },
    { time: 2, open: 106, high: 106.2, low: 100.8, close: 101, volume: 140 },
    { time: 3, open: 100.5, high: 104.5, low: 100.2, close: 104.2, volume: 210 },
  ];
  const piercePatterns = detectCandlestickPatterns(piercing);
  const pierceMatch = piercePatterns.find((p) => p.name === 'Piercing Line');
  assert.ok(pierceMatch, 'Expected Piercing Line');
  assert.equal(pierceMatch.bookAccuracyPct, 64);

  // Dark Cloud Cover: strong green bar followed by red bar opening high and closing below midpoint
  const darkCloud: Candle[] = [
    { time: 1, open: 98, high: 100.5, low: 97.8, close: 100, volume: 100 },
    { time: 2, open: 100, high: 105.2, low: 99.8, close: 105, volume: 130 },
    { time: 3, open: 105.3, high: 105.6, low: 101.5, close: 101.8, volume: 220 },
  ];
  const dccPatterns = detectCandlestickPatterns(darkCloud);
  const dccMatch = dccPatterns.find((p) => p.name === 'Dark Cloud Cover');
  assert.ok(dccMatch, 'Expected Dark Cloud Cover');
  assert.equal(dccMatch.bookAccuracyPct, 60);

  // Tweezer Bottom / Matching Low
  const tweezer: Candle[] = [
    { time: 1, open: 105, high: 105.5, low: 102.5, close: 103, volume: 100 },
    { time: 2, open: 103, high: 103.4, low: 100.0, close: 100.8, volume: 120 },
    { time: 3, open: 100.7, high: 102.8, low: 100.05, close: 102.3, volume: 150 },
  ];
  const twPatterns = detectCandlestickPatterns(tweezer);
  assert.ok(
    twPatterns.some((p) => p.name === 'Tweezer Bottom / Matching Low' && p.bookAccuracyPct === 61),
    'Expected Tweezer Bottom / Matching Low'
  );

  // Three Inside Up
  const threeInsideUp: Candle[] = [
    { time: 1, open: 110, high: 110.3, low: 103.8, close: 104, volume: 150 },
    { time: 2, open: 105.5, high: 108.5, low: 105.2, close: 108.2, volume: 130 },
    { time: 3, open: 108.3, high: 111.4, low: 108.0, close: 111.0, volume: 200 },
  ];
  const tiuPatterns = detectCandlestickPatterns(threeInsideUp);
  assert.ok(
    tiuPatterns.some((p) => p.name === 'Three Inside Up' && p.bookAccuracyPct === 65),
    'Expected Three Inside Up'
  );
});

test('aggregateCandlesToInterval builds exact 2m (120s) OHLCV bars from 1m candles and generateFallbackCandles supports 2m and 1d', async () => {
  const { aggregateCandlesToInterval, generateFallbackCandles } = await import('./marketFeed');

  const bars1m: Candle[] = [
    { time: 1700000040, open: 100, high: 102, low: 99, close: 101, volume: 40 },
    { time: 1700000100, open: 101, high: 104, low: 100, close: 103, volume: 60 },
    { time: 1700000160, open: 103, high: 105, low: 102, close: 104, volume: 50 },
    { time: 1700000220, open: 104, high: 104.5, low: 101, close: 102, volume: 70 },
  ];
  // 1700000040 % 120 === 40 -> bucket 1700000040 - 40 = 1700000000? wait let's check modulo cleanly
  const aligned1m: Candle[] = [
    { time: 1200, open: 100, high: 102, low: 99, close: 101, volume: 40 },
    { time: 1260, open: 101, high: 104, low: 100, close: 103, volume: 60 },
    { time: 1320, open: 103, high: 105, low: 102, close: 104, volume: 50 },
    { time: 1380, open: 104, high: 104.5, low: 101, close: 102, volume: 70 },
  ];
  const agg2m = aggregateCandlesToInterval(aligned1m, 120);
  assert.equal(agg2m.length, 2);
  assert.deepEqual(agg2m[0], { time: 1200, open: 100, high: 104, low: 99, close: 103, volume: 100 });
  assert.deepEqual(agg2m[1], { time: 1320, open: 103, high: 105, low: 101, close: 102, volume: 120 });
  assert.ok(bars1m.length === 4);

  const bars2m = generateFallbackCandles('USDCAD_OTC', '2m', 20);
  assert.equal(bars2m.length, 20);
  assert.equal(bars2m[1].time - bars2m[0].time, 120);

  const bars1d = generateFallbackCandles('EURUSDT', '1d', 15);
  assert.equal(bars1d.length, 15);
  assert.equal(bars1d[1].time - bars1d[0].time, 86400);
});

test('evaluateTradeOutcome strictly never inverts PROFIT and LOSS even on 1-pipette FX ticks', () => {
  assert.equal(evaluateTradeOutcome('UP', 1.38421, 1.38422, 50, 0.89).outcome, 'PROFIT');
  assert.equal(evaluateTradeOutcome('UP', 1.38421, 1.38420, 50, 0.89).outcome, 'LOSS');
  assert.equal(evaluateTradeOutcome('DOWN', 1.38421, 1.38420, 50, 0.89).outcome, 'PROFIT');
  assert.equal(evaluateTradeOutcome('DOWN', 1.38421, 1.38422, 50, 0.89).outcome, 'LOSS');
  assert.equal(evaluateTradeOutcome('DOWN', 1.38421, 1.38421, 50, 0.89).outcome, 'TIE');
  assert.equal(evaluateTradeOutcome('UP', 1.06664, 1.0666400004, 50, 0.89, 5).outcome, 'TIE');
  assert.equal(evaluateTradeOutcome('UP', 276.64, 276.64000001, 50, 0.92, 2).outcome, 'TIE');
  assert.equal(evaluateTradeOutcome('DOWN', 112.881, 112.88099999, 50, 0.92, 3).outcome, 'TIE');
});


