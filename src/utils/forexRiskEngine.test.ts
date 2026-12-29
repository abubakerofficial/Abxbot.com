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
  assert.ok(plan.slPips <= 40, `expected SL capped <= 40 pips, got ${plan.slPips}`);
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

  assert.ok(btc.slPips >= 65 && btc.slPips <= 110, `expected realistic BTC 1m SL 65-110 pips, got ${btc.slPips}`);
  assert.ok(btc.tp3Pips > btc.tp2Pips && btc.tp2Pips > btc.tp1Pips);
  assert.match(btc.voiceSummaryEn, /Safe stop loss/i);
  assert.match(btc.breakEvenRuleUr, /زیرو رسک/);

  const btc10mSell = computeSmartForexPipPlan({
    symbol: 'BTCUSDT_LIVE',
    decimals: 2,
    timeframe: '10m',
    entryPrice: 48340,
    direction: 'DOWN',
    atr14: 110,
    supportLevel: 47200, // very far support should NOT inflate 10m TP2/TP3 into $700-$1150 swings
    confidence: 80,
    adx: 24,
    mtfAligned: true,
    orderflowAligned: true,
    selectedLotSize: 0.01,
  });
  assert.ok(btc10mSell.slPrice > btc10mSell.entryPrice);
  assert.ok(btc10mSell.tp1Price < btc10mSell.entryPrice);
  assert.ok(btc10mSell.tp2Price < btc10mSell.tp1Price);
  assert.ok(btc10mSell.tp3Price < btc10mSell.tp2Price);
  assert.ok(btc10mSell.slPips <= 215, `expected realistic 10m BTC SL <= 215, got ${btc10mSell.slPips}`);
  assert.ok(btc10mSell.tp2Pips <= btc10mSell.slPips * 2.5, `expected capped 10m TP2 <= 2.5R, got ${btc10mSell.tp2Pips} vs SL ${btc10mSell.slPips}`);
});

test('evaluateLivePattern blocks contradictory BUY into Bearish Wyckoff Upthrust sweep and caps weak MTF consensus', async () => {
  const { evaluateLivePattern } = await import('./patternEngine.ts');
  const { computeDynamicBookConsensus } = await import('./institutionalEngine.ts');

  const tech = {
    currentPrice: 45763.49,
    priceChangePct: 0.34,
    rsi14: 58,
    ema9: 45720,
    ema21: 45650,
    ema50: 45400,
    macdLine: 60,
    macdSignal: 40,
    macdHistogram: 20,
    bollingerUpper: 46100,
    bollingerMiddle: 45700,
    bollingerLower: 45300,
    stochasticK: 65,
    stochasticD: 60,
    supportLevel: 45200,
    resistanceLevel: 45900,
    trend: 'UPTREND' as const,
    atr14: 380,
    structureBias: 'BULLISH' as const,
    patterns: [
      {
        name: 'Wyckoff Upthrust / Bearish Sweep',
        nameUr: 'وائیکوف اپ تھرسٹ / بیرش لیکویڈیٹی سویپ',
        bias: 'BEARISH' as const,
        bookReference: 'The Wyckoff Method / Smart Money Concepts',
        strength: 86,
        nextCandleEn: 'Stop-hunt wick swept above resistance and snapped back below → institutional DOWN reversal.',
      },
    ],
  };

  const weakMtf = {
    snapshots: [
      { timeframe: '1d' as const, label: '1D', trend: 'DOWNTREND' as const, structureBias: 'BEARISH' as const, candleBias: 'BEARISH' as const, rsi14: 44, adx: 24, bias: 'DOWN' as const, keyLevelProximity: 'MID_RANGE' as const },
      { timeframe: '4h' as const, label: '4H', trend: 'SIDEWAYS' as const, structureBias: 'NEUTRAL' as const, candleBias: 'NEUTRAL' as const, rsi14: 50, adx: 16, bias: 'NEUTRAL' as const, keyLevelProximity: 'MID_RANGE' as const },
      { timeframe: '1h' as const, label: '1H', trend: 'UPTREND' as const, structureBias: 'BULLISH' as const, candleBias: 'BULLISH' as const, rsi14: 56, adx: 22, bias: 'UP' as const, keyLevelProximity: 'MID_RANGE' as const },
      { timeframe: '15m' as const, label: '15M', trend: 'UPTREND' as const, structureBias: 'BULLISH' as const, candleBias: 'BULLISH' as const, rsi14: 58, adx: 22, bias: 'UP' as const, keyLevelProximity: 'MID_RANGE' as const },
      { timeframe: '5m' as const, label: '5M', trend: 'UPTREND' as const, structureBias: 'BULLISH' as const, candleBias: 'BULLISH' as const, rsi14: 57, adx: 21, bias: 'UP' as const, keyLevelProximity: 'MID_RANGE' as const },
      { timeframe: '2m' as const, label: '2M', trend: 'DOWNTREND' as const, structureBias: 'BEARISH' as const, candleBias: 'BEARISH' as const, rsi14: 42, adx: 20, bias: 'DOWN' as const, keyLevelProximity: 'MID_RANGE' as const },
      { timeframe: '1m' as const, label: '1M', trend: 'DOWNTREND' as const, structureBias: 'BEARISH' as const, candleBias: 'BEARISH' as const, rsi14: 40, adx: 21, bias: 'DOWN' as const, keyLevelProximity: 'MID_RANGE' as const },
    ],
    macroBias: 'SIDEWAYS' as const,
    macro1mBias: 'DOWNTREND' as const,
    intradayBias: 'UP' as const,
    bullishCount: 3,
    bearishCount: 3,
    neutralCount: 1,
    alignedDirection: 'UP' as const,
    alignmentScore: 44,
    conflictReasonEn: null,
    conflictReasonUr: null,
  };

  const consensus = computeDynamicBookConsensus({
    technical: tech,
    mtfMatrix: weakMtf,
    bullScore: 70,
    bearScore: 40,
    isCandidateUp: true,
    operatingMode: 'forex',
    hasVeto: false,
    adjustedEdge: 28,
  });
  assert.notEqual(consensus.tier, 'A+', 'Must never grant A+ with opposing sweep, 44% MTF, and bearish 1M macro');
  assert.ok(consensus.score < 70, `expected penalized score < 70, got ${consensus.score}`);

  const baseTime = Math.floor(Date.now() / 1000) - 20 * 900;
  const mockCandles = Array.from({ length: 20 }, (_, i) => ({
    time: baseTime + i * 900,
    open: 45500 + i * 12,
    high: 45620 + i * 12,
    low: 45460 + i * 12,
    close: 45515 + i * 12,
    volume: 100,
  }));

  const readout = evaluateLivePattern(
    tech,
    'BTC/USD',
    '15m',
    [],
    900,
    [],
    mockCandles,
    'UPTREND',
    weakMtf,
    null,
    Date.now(),
    undefined,
    { operatingMode: 'forex' }
  );
  assert.ok(readout !== null);
  assert.notEqual(readout.direction, 'UP', 'Must NEVER fire BUY/UP into a Bearish Wyckoff Upthrust sweep');
});

test('computeSmartForexPipPlan enforces meaningful 1H and 2H swing pips even during quiet ATR', () => {
  const h1 = computeSmartForexPipPlan({
    symbol: 'EURUSDT',
    decimals: 5,
    timeframe: '1h',
    entryPrice: 1.085,
    direction: 'UP',
    atr14: 0.0005, // quiet 5-pip ATR
    selectedLotSize: 0.1,
  });
  const h2 = computeSmartForexPipPlan({
    symbol: 'EURUSDT',
    decimals: 5,
    timeframe: '2h',
    entryPrice: 1.085,
    direction: 'UP',
    atr14: 0.0005,
    selectedLotSize: 0.1,
  });

  assert.ok(h1.slPips >= 14, `Expected 1H SL floor >= 14 pips, got ${h1.slPips}`);
  assert.ok(h1.tp1Pips >= 22, `Expected 1H TP1 >= 22 pips, got ${h1.tp1Pips}`);
  assert.ok(h1.tp2Pips >= 40, `Expected 1H TP2 >= 40 pips, got ${h1.tp2Pips}`);
  assert.ok(h2.slPips > h1.slPips, `Expected 2H SL (${h2.slPips}) > 1H SL (${h1.slPips})`);
  assert.ok(h2.tp1Pips > h1.tp1Pips, `Expected 2H TP1 (${h2.tp1Pips}) > 1H TP1 (${h1.tp1Pips})`);
  assert.ok(h2.tp3Pips > h2.tp2Pips && h2.tp2Pips > h2.tp1Pips);
});

test('computeSmartForexPipPlan keeps Gold 5m SL/TP tightly inside real intraday Exness ranges', () => {
  const gold5m = computeSmartForexPipPlan({
    symbol: 'PAXGUSDT',
    decimals: 3,
    timeframe: '5m',
    entryPrice: 3540.625,
    direction: 'DOWN',
    atr14: 3.2,
    confidence: 80,
    adx: 25,
    mtfAligned: true,
    orderflowAligned: true,
    strategyVotesFor: 4,
    strategyVotesAgainst: 0,
    selectedLotSize: 0.01,
  });

  assert.ok(gold5m.slPips <= 34, `expected Gold 5m SL <= 34p ($3.40), got ${gold5m.slPips}`);
  assert.ok(gold5m.tp1Pips <= 43, `expected Gold 5m TP1 <= 43p ($4.30), got ${gold5m.tp1Pips}`);
  assert.ok(gold5m.tp2Pips <= 63, `expected Gold 5m TP2 <= 63p ($6.30), got ${gold5m.tp2Pips}`);
  assert.ok(gold5m.tp3Pips <= 82, `expected Gold 5m TP3 <= 82p ($8.20), got ${gold5m.tp3Pips}`);
  assert.ok(gold5m.slPrice > gold5m.entryPrice);
  assert.ok(gold5m.tp3Price < gold5m.tp2Price && gold5m.tp2Price < gold5m.tp1Price && gold5m.tp1Price < gold5m.entryPrice);
});

