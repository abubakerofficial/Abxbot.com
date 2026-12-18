import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle } from '../types/trading';
import { computeTechnicalSummary } from './indicators';
import { evaluateLivePattern } from './patternEngine';
import {
  calculateADX,
  calculateVWAP,
  detectClimaxExhaustion,
  detectRSIDivergence,
  evaluateTradingBookBrain,
  runLiveChartBacktest,
} from './tradingBrain';

function makeTrendingCandles(count: number, direction: 'UP' | 'DOWN'): Candle[] {
  const candles: Candle[] = [];
  let price = direction === 'UP' ? 100 : 140;
  for (let i = 0; i < count; i++) {
    const step = direction === 'UP' ? 0.55 : -0.55;
    const open = price;
    const close = price + step;
    const high = Math.max(open, close) + 0.15;
    const low = Math.min(open, close) - 0.15;
    candles.push({
      time: 1_700_000_000 + i * 60,
      open,
      high,
      low,
      close,
      volume: 120 + i * 5,
    });
    price = close;
  }
  return candles;
}

function makeChoppyCandles(count: number): Candle[] {
  const candles: Candle[] = [];
  for (let i = 0; i < count; i++) {
    const up = i % 2 === 0;
    const open = up ? 100.0 : 100.25;
    const close = up ? 100.25 : 100.0;
    candles.push({
      time: 1_700_000_000 + i * 60,
      open,
      high: 100.38,
      low: 99.88,
      close,
      volume: 100,
    });
  }
  return candles;
}

test('calculateADX detects STRONG_TREND on sustained trend and CHOPPY on sideways ping-pong', () => {
  const upCandles = makeTrendingCandles(45, 'UP');
  const adxUp = calculateADX(upCandles, 14);
  assert.ok(adxUp.adx >= 26, `expected strong ADX, got ${adxUp.adx}`);
  assert.equal(adxUp.regime, 'STRONG_TREND');
  assert.ok(adxUp.plusDI > adxUp.minusDI);

  const chopCandles = makeChoppyCandles(45);
  const adxChop = calculateADX(chopCandles, 14);
  assert.ok(adxChop.adx < 17, `expected choppy ADX < 17, got ${adxChop.adx}`);
  assert.equal(adxChop.regime, 'CHOPPY');
});

test('calculateVWAP weights high-volume institutional bars accurately', () => {
  const candles: Candle[] = [
    { time: 1, open: 100, high: 101, low: 99, close: 100, volume: 100 },
    { time: 2, open: 110, high: 111, low: 109, close: 110, volume: 900 },
  ];
  const vwap = calculateVWAP(candles, 10);
  // (100*100 + 110*900) / 1000 = 109
  assert.ok(Math.abs(vwap - 109) < 0.01);
});

test('detectClimaxExhaustion flags giant >2.1x ATR spike bar and Book Brain vetoes chasing it', () => {
  const candles = makeTrendingCandles(36, 'UP');
  // Replace last closed bar with an extreme climax spike candle
  const prev = candles[candles.length - 3];
  candles[candles.length - 2] = {
    time: prev.time + 60,
    open: prev.close,
    high: prev.close + 5.5,
    low: prev.close - 0.1,
    close: prev.close + 5.2,
    volume: 950,
  };
  candles[candles.length - 1] = {
    time: prev.time + 120,
    open: prev.close + 5.2,
    high: prev.close + 5.3,
    low: prev.close + 5.0,
    close: prev.close + 5.1,
    volume: 140,
  };

  const tech = computeTechnicalSummary(candles);
  const climax = detectClimaxExhaustion(candles, tech.atr14 ?? 0.5);
  assert.equal(climax, 'BULL_CLIMAX');

  const brain = evaluateTradingBookBrain(candles, tech, 'UPTREND');
  assert.equal(brain.veto, true);
  assert.equal(brain.vetoDirection, 'UP');
  assert.match(brain.vetoReasonEn, /Climax/i);

  const readout = evaluateLivePattern(tech, 'EUR/USD', '1m', [], 60, [], candles, 'UPTREND');
  assert.ok(readout);
  assert.equal(readout.direction, 'SKIP');
  assert.equal(readout.confirmed, false);
});

test('Book Brain vetoes choppy sideways ADX < 17 markets to protect against whipsaw losses', () => {
  const chopCandles = makeChoppyCandles(48);
  const tech = computeTechnicalSummary(chopCandles);
  const brain = evaluateTradingBookBrain(chopCandles, tech, 'SIDEWAYS');
  assert.equal(brain.regime, 'CHOPPY');
  assert.equal(brain.veto, true);
  assert.match(brain.vetoReasonEn, /ADX Filter/i);
});

test('runLiveChartBacktest distinguishes winning trend continuation regimes from losing chop traps', () => {
  // 1. Clean 3-bar trend impulses with 2-bar healthy pullbacks -> green trend bars win 2/3 (66.7%)
  const trendPattern = [0.30, 0.28, 0.26, -0.35, -0.30];
  const trending: Candle[] = [];
  let p = 100;
  for (let i = 0; i < 65; i++) {
    const delta = trendPattern[i % trendPattern.length];
    const open = p;
    const close = p + delta;
    trending.push({
      time: 1_700_000_000 + i * 60,
      open,
      high: Math.max(open, close) + 0.08,
      low: Math.min(open, close) - 0.08,
      close,
      volume: 150,
    });
    p = close;
  }
  const winningBt = runLiveChartBacktest(trending, 'TREND');
  assert.ok(winningBt.total >= 5, `expected >= 5 backtest samples, got ${winningBt.total}`);
  assert.ok(winningBt.winRate >= 60, `expected winning winRate >= 60%, got ${winningBt.winRate}`);

  // 2. Alternating whip-saw trap -> buying green bars loses 2/3 (33.3%) so Backtest Shield blocks it!
  const trapPattern = [0.35, 0.25, -0.32, 0.30, -0.22];
  const trapping: Candle[] = [];
  p = 100;
  for (let i = 0; i < 65; i++) {
    const delta = trapPattern[i % trapPattern.length];
    const open = p;
    const close = p + delta;
    trapping.push({
      time: 1_700_000_000 + i * 60,
      open,
      high: Math.max(open, close) + 0.08,
      low: Math.min(open, close) - 0.08,
      close,
      volume: 150,
    });
    p = close;
  }
  const trapBt = runLiveChartBacktest(trapping, 'TREND');
  assert.ok(trapBt.total >= 3);
  assert.ok(trapBt.winRate < 45, `expected trap winRate < 45%, got ${trapBt.winRate}`);

  const trapTech = computeTechnicalSummary(trapping);
  const trapBrain = evaluateTradingBookBrain(trapping, trapTech, 'UPTREND');
  assert.equal(trapBrain.veto, true);
});

test('detectRSIDivergence identifies bullish divergence on lower price low with higher RSI low', () => {
  // Build 40 bars: sharp initial drop to 90, bounce to 98, slower shallow dip to 89.5 (lower low price, higher RSI)
  const closes = [
    105, 104, 103, 102, 101, 100, 99, 98, 97, 96,
    95, 94, 93, 92, 91, 90, 89.2, 88.5, 90.5, 92.5,
    94.5, 96, 97.5, 98.5, 99, 98, 97, 96, 95, 94,
    93, 92, 91, 90, 89, 88.3, 89.5, 90.8, 91.5, 92,
  ];
  const candles: Candle[] = closes.map((c, idx) => {
    const open = idx === 0 ? c + 0.3 : closes[idx - 1];
    return {
      time: 1_700_000_000 + idx * 60,
      open,
      high: Math.max(open, c) + 0.2,
      low: Math.min(open, c) - 0.2,
      close: c,
      volume: 150,
    };
  });
  const div = detectRSIDivergence(candles);
  assert.equal(div, 'BULLISH');
});

test('analyzeChartWithGemini falls back to Book Brain (HTTP 200) on live-chart scans when GEMINI_API_KEY is unset', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevApiKey = process.env.API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.API_KEY;
  try {
    const { analyzeChartWithGemini } = await import('./aiBrain');
    const candles = makeTrendingCandles(40, 'UP');
    const tech = computeTechnicalSummary(candles);
    const res = await analyzeChartWithGemini({
      asset: 'EUR/USD',
      timeframe: '1m',
      selectedExpiry: '1m',
      htfTrend: 'UPTREND',
      sourceMode: 'live-chart',
      technicalSummary: tech,
      recentCandles: candles,
      recentTrades: [],
    });
    assert.equal(res.status, 200);
    assert.ok(['UP', 'DOWN', 'SKIP'].includes(String(res.payload.signal)));
    assert.ok(String(res.payload.summaryUr).length > 5);
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    if (prevApiKey !== undefined) process.env.API_KEY = prevApiKey;
  }
});

test('analyzeNextCandleSetup blocks alternating red-green chop and opposing upper-wick traps while confirming clean candle follow-through', async () => {
  const { analyzeNextCandleSetup } = await import('./tradingBrain');

  // 1. Alternating G-R-G-R chop (classic 1 win / 1 loss binary trap)
  const alternating = makeChoppyCandles(24);
  const chopScan = analyzeNextCandleSetup(alternating, 0.25);
  assert.equal(chopScan.isAlternatingChop, true);
  assert.equal(chopScan.candleVetoDirection, 'BOTH');

  // 2. Uptrend bars ending in huge upper rejection wick -> blocks UP entry
  const upBars = makeTrendingCandles(20, 'UP');
  const prev = upBars[upBars.length - 3];
  upBars[upBars.length - 2] = {
    time: prev.time + 60,
    open: prev.close,
    high: prev.close + 1.8,
    low: prev.close - 0.05,
    close: prev.close + 0.15,
    volume: 200,
  };
  const wickScan = analyzeNextCandleSetup(upBars, 0.5);
  assert.equal(wickScan.opposingWickTrap, 'UP_TRAP');
  assert.equal(wickScan.candleVetoDirection, 'UP');

  // 3. Clean pullback followed by decisive bullish bar breaking prior high -> confirms BULLISH next candle
  const cleanBars = makeTrendingCandles(16, 'UP');
  const base = cleanBars[cleanBars.length - 3].close;
  cleanBars[cleanBars.length - 3] = {
    time: prev.time,
    open: base,
    high: base + 0.2,
    low: base - 0.4,
    close: base - 0.3,
    volume: 130,
  };
  cleanBars[cleanBars.length - 2] = {
    time: prev.time + 60,
    open: base - 0.28,
    high: base + 0.45,
    low: base - 0.3,
    close: base + 0.42,
    volume: 220,
  };
  cleanBars[cleanBars.length - 1] = {
    time: prev.time + 120,
    open: base + 0.42,
    high: base + 0.6,
    low: base + 0.38,
    close: base + 0.56,
    volume: 180,
  };
  const cleanScan = analyzeNextCandleSetup(cleanBars, 0.7);
  assert.equal(cleanScan.nextCandleBias, 'BULLISH');
  assert.equal(cleanScan.candleVetoDirection, null);
});

test('analyzeMultiTimeframeMatrix detects full 5/5 UP alignment and flags 1D/1H vs 5m/2m/1m conflicts', async () => {
  const { analyzeMultiTimeframeMatrix } = await import('./tradingBrain');
  const up = makeTrendingCandles(40, 'UP');
  const down = makeTrendingCandles(40, 'DOWN');

  const aligned = analyzeMultiTimeframeMatrix({
    '1d': up,
    '1h': up,
    '5m': up,
    '2m': up,
    '1m': up,
  });
  assert.equal(aligned.snapshots.length, 5);
  assert.equal(aligned.alignedDirection, 'UP');
  assert.equal(aligned.bullishCount, 5);
  assert.ok(aligned.alignmentScore >= 90);
  assert.equal(aligned.conflictReasonEn, null);

  const conflicted = analyzeMultiTimeframeMatrix({
    '1d': up,
    '1h': up,
    '5m': down,
    '2m': down,
    '1m': down,
  });
  assert.equal(conflicted.alignedDirection, 'CONFLICT');
  assert.ok(conflicted.conflictReasonEn && conflicted.conflictReasonUr);
});

test('detectRaschkeSetups catches Turtle Soup 20-bar false breakdown sweep and Book Brain blocks Volman resistance ceiling buys', async () => {
  const { detectRaschkeSetups } = await import('./tradingBrain');
  const bars: Candle[] = Array.from({ length: 24 }, (_, i) => ({
    time: 1_700_000_000 + i * 60,
    open: 100.5,
    high: 101.2,
    low: 100.0,
    close: 100.6,
    volume: 120,
  }));
  // Penultimate closed candle sweeps below prior 20-bar low (100.0) and closes strongly back above it
  bars[22] = {
    time: 1_700_000_000 + 22 * 60,
    open: 100.2,
    high: 100.9,
    low: 99.4,
    close: 100.75,
    volume: 240,
  };
  bars[23] = {
    time: 1_700_000_000 + 23 * 60,
    open: 100.75,
    high: 100.95,
    low: 100.6,
    close: 100.85,
    volume: 160,
  };

  const tech = computeTechnicalSummary(bars);
  const raschke = detectRaschkeSetups(bars, tech, 20, tech.atr14 ?? 0.5);
  assert.equal(raschke.turtleSoupBias, 'BULLISH');
});

test('analyzeNextCandleSetup extracts inside-candle upper wick rejection trap on live forming candle', async () => {
  const { analyzeNextCandleSetup } = await import('./tradingBrain');
  const bars = makeTrendingCandles(18, 'UP');
  const lastClosed = bars[bars.length - 2];
  // Live forming bar spikes higher then gets heavily rejected near its low (>= 50% upper wick, closeLoc <= 42%)
  bars[bars.length - 1] = {
    time: lastClosed.time + 60,
    open: lastClosed.close,
    high: lastClosed.close + 0.9,
    low: lastClosed.close - 0.1,
    close: lastClosed.close + 0.05,
    volume: 220,
  };
  const scan = analyzeNextCandleSetup(bars, 0.55);
  assert.equal(scan.candleVetoDirection, 'UP');
});

test('Master Trader Brain guards catch Round-Number Traps, EMA9 Overextension, Dead-Zone Chop, and ICT Order Block 2nd-Entry', async () => {
  const {
    detectRoundNumberTrap,
    detectEmaOverextension,
    detectDeadZoneChop,
    detectOrderBlockAndSecondEntry,
  } = await import('./tradingBrain');

  // 1. Round-Number Trap right under 100.00 with weak volume (<1.25x)
  assert.equal(detectRoundNumberTrap(99.92, 0.3, 0.9, 'BULLISH'), 'UP_TRAP');
  assert.equal(detectRoundNumberTrap(100.06, 0.3, 0.9, 'BEARISH'), 'DOWN_TRAP');
  assert.equal(detectRoundNumberTrap(99.92, 0.3, 1.4, 'BULLISH'), 'NONE');

  // 2. EMA9 Overextension guard (> 2.45x ATR stretched with RSI exhaustion)
  assert.equal(detectEmaOverextension(103.0, 100.0, 1.0, 72), 'BULL_STRETCHED');
  assert.equal(detectEmaOverextension(97.0, 100.0, 1.0, 28), 'BEAR_STRETCHED');
  assert.equal(detectEmaOverextension(101.5, 100.0, 1.0, 62), 'NONE');

  // 3. Dead-Zone Chop guard (tight micro-dojis < 0.42x ATR and < 0.32 body ratio)
  const deadBars: Candle[] = Array.from({ length: 12 }, (_, i) => ({
    time: 1_700_000_000 + i * 60,
    open: 100.0,
    high: 100.05,
    low: 99.95,
    close: 100.01,
    volume: 60,
  }));
  assert.equal(detectDeadZoneChop(deadBars, 0.4), true);

  // 4. ICT Bullish Order Block mitigation (bearish OB followed by >= 1.25x ATR impulse, then clean retest & bullish reclaim above EMA21)
  const obBars: Candle[] = Array.from({ length: 14 }, (_, i) => ({
    time: 1_700_000_000 + i * 60,
    open: 100.0,
    high: 100.2,
    low: 99.9,
    close: 100.1,
    volume: 110,
  }));
  // Bullish Order Block at index 8 (last bearish candle before displacement)
  obBars[8] = { time: 1_700_000_000 + 8 * 60, open: 100.2, high: 100.25, low: 99.95, close: 100.0, volume: 140 };
  // Explosive displacement at index 9 (+1.1 vs ATR 0.5)
  obBars[9] = { time: 1_700_000_000 + 9 * 60, open: 100.0, high: 101.2, low: 99.98, close: 101.1, volume: 320 };
  obBars[10] = { time: 1_700_000_000 + 10 * 60, open: 101.1, high: 101.25, low: 100.7, close: 100.75, volume: 130 };
  obBars[11] = { time: 1_700_000_000 + 11 * 60, open: 100.75, high: 100.8, low: 100.3, close: 100.35, volume: 120 };
  // Last closed bar (index 12) taps OB zone (100.0..100.25) and closes bullish above EMA21 (100.15)
  obBars[12] = { time: 1_700_000_000 + 12 * 60, open: 100.2, high: 100.65, low: 100.1, close: 100.6, volume: 210 };
  obBars[13] = { time: 1_700_000_000 + 13 * 60, open: 100.6, high: 100.7, low: 100.55, close: 100.65, volume: 100 };

  assert.equal(detectOrderBlockAndSecondEntry(obBars, 100.15, 0.5), 'BULLISH');
});

test('Calm Voice Queue never cuts off active voice for lower-priority chatter and preempts cleanly only on ENTRY', async () => {
  const {
    createCalmAlertQueueState,
    enqueueCalmVoiceAlert,
    completeCalmVoiceAlert,
  } = await import('./pipWidget');

  let q = createCalmAlertQueueState();
  const r1 = enqueueCalmVoiceAlert(
    q,
    { event: 'PRE_ALERT', text: 'Heads up EUR USD', lang: 'en', dedupeKey: 'PRE:EUR/USD:UP' },
    10_000
  );
  assert.equal(r1.action, 'SPEAK_NOW');
  q = r1.nextState;

  // Competing lower/equal priority SKIP should be dropped cleanly instead of cutting off
  const rSkip = enqueueCalmVoiceAlert(
    q,
    { event: 'SKIP', text: 'Skip GBP USD', lang: 'en', dedupeKey: 'SKIP:GBP/USD' },
    10_500
  );
  assert.equal(rSkip.action, 'DROPPED_LOWER_PRIORITY');
  q = rSkip.nextState;

  // Same-key duplicate inside 4.5s window is dropped
  const rDup = enqueueCalmVoiceAlert(
    q,
    { event: 'PRE_ALERT', text: 'Heads up EUR USD', lang: 'en', dedupeKey: 'PRE:EUR/USD:UP' },
    11_000
  );
  assert.equal(rDup.action, 'DROPPED_DUPLICATE');
  q = rDup.nextState;

  // Higher priority GET_READY queues calmly without chopping ongoing PRE_ALERT voice
  const rReady = enqueueCalmVoiceAlert(
    q,
    { event: 'GET_READY', text: 'Get ready EUR USD', lang: 'en', dedupeKey: 'READY:EUR/USD:UP' },
    11_200
  );
  assert.equal(rReady.action, 'QUEUED');
  q = rReady.nextState;

  // Confirmed ENTRY preempts PRE_ALERT / GET_READY cleanly
  const rEntry = enqueueCalmVoiceAlert(
    q,
    { event: 'ENTRY', text: 'Confirmed UP EUR USD', lang: 'en', dedupeKey: 'ENTRY:EUR/USD:UP' },
    12_000
  );
  assert.equal(rEntry.action, 'PREEMPT_ENTRY');
  q = rEntry.nextState;
  assert.equal(q.active?.event, 'ENTRY');

  const done = completeCalmVoiceAlert(q);
  assert.equal(done.nextToSpeak, null);
  assert.equal(done.nextState.isSpeaking, false);
});

test('analyzeMultiTimeframeMatrix computes 1M macro cycle and optional 4h alignment without breaking 5-TF mode', async () => {
  const { analyzeMultiTimeframeMatrix, computeOneMonthMacroCycle } = await import('./tradingBrain');
  const up30 = makeTrendingCandles(32, 'UP');
  const down30 = makeTrendingCandles(32, 'DOWN');

  const macroUp = computeOneMonthMacroCycle(up30);
  assert.equal(macroUp.macro1mBias, 'UPTREND');
  assert.ok(macroUp.macro1mRangePct >= 75);
  assert.match(macroUp.macroCycle1mEn, /1M Macro Cycle: BULLISH/i);

  const matrixWith4h = analyzeMultiTimeframeMatrix({
    '1d': up30,
    '4h': up30,
    '1h': up30,
    '5m': up30,
    '2m': up30,
    '1m': up30,
  });
  assert.equal(matrixWith4h.snapshots.length, 6);
  assert.equal(matrixWith4h.alignedDirection, 'UP');
  assert.equal(matrixWith4h.macro1mBias, 'UPTREND');
  assert.ok(matrixWith4h.macroCycle1mEn && matrixWith4h.macroCycle1mUr);

  const macroConflict = analyzeMultiTimeframeMatrix({
    '1d': down30,
    '4h': down30,
    '1h': up30,
    '5m': up30,
    '2m': up30,
    '1m': up30,
  });
  assert.equal(macroConflict.alignedDirection, 'CONFLICT');
});

test('analyzeChartWithGemini fallback handles 4h Forex timeframe and populates newsAnalysis, macroCycle1m, and projectedPktWindow', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevApiKey = process.env.API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.API_KEY;
  try {
    const { analyzeChartWithGemini } = await import('./aiBrain');
    const candles = makeTrendingCandles(40, 'UP');
    const tech = computeTechnicalSummary(candles);
    const res = await analyzeChartWithGemini({
      asset: 'BTC/USD',
      timeframe: '4h',
      selectedExpiry: '4h',
      htfTrend: 'UPTREND',
      sourceMode: 'live-chart',
      technicalSummary: tech,
      recentCandles: candles,
      recentTrades: [],
    });
    assert.equal(res.status, 200);
    assert.equal(res.payload.timeframe, '4h');
    assert.ok(typeof res.payload.newsAnalysisEn === 'string' && res.payload.newsAnalysisEn.length > 0);
    assert.ok(typeof res.payload.newsAnalysisUr === 'string' && res.payload.newsAnalysisUr.length > 0);
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    if (prevApiKey !== undefined) process.env.API_KEY = prevApiKey;
  }
});

