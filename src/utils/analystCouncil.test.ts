import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COUNCIL_TOTAL_ANALYSTS,
  evaluateAnalystCouncil150,
} from './analystCouncil.ts';
import type { Candle, MarketIntelligenceReport, MultiHorizonReport } from '../types/trading.ts';
import type { LivePatternReadout } from './patternEngine.ts';

function makeAlignedMultiHorizon(bias: 'UP' | 'DOWN', zone: 'DISCOUNT' | 'PREMIUM' | 'EQUILIBRIUM'): MultiHorizonReport {
  return {
    horizons: [
      { key: '1m', label: '1m', bias, changePct: bias === 'UP' ? 0.1 : -0.1, high: 1.09, low: 1.07 },
      { key: '5m', label: '5m', bias, changePct: bias === 'UP' ? 0.2 : -0.2, high: 1.09, low: 1.07 },
      { key: '15m', label: '15m', bias, changePct: bias === 'UP' ? 0.3 : -0.3, high: 1.09, low: 1.07 },
      { key: '1h', label: '1H', bias, changePct: bias === 'UP' ? 0.5 : -0.5, high: 1.09, low: 1.07 },
      { key: '1d', label: '1D', bias, changePct: bias === 'UP' ? 0.8 : -0.8, high: 1.09, low: 1.07 },
      { key: '2d', label: '2D', bias, changePct: bias === 'UP' ? 1.2 : -1.2, high: 1.09, low: 1.07 },
    ],
    alignedCount: 6,
    dominantDirection: bias,
    pdh: 1.09,
    pdl: 1.07,
    high2d: 1.095,
    low2d: 1.065,
    zone,
    sweep: bias === 'UP' ? 'BULL_SWEEP' : 'BEAR_SWEEP',
    summaryEn: '',
    summaryUr: '',
  };
}

function makePattern(bias: 'UP' | 'DOWN'): LivePatternReadout {
  return {
    direction: bias,
    confidence: 92,
    patternName: 'Aligned Institutional Setup',
    patternNameUr: 'مضبوط سیٹ اپ',
    summaryEn: '',
    summaryUr: '',
    entryPrice: bias === 'UP' ? 1.073 : 1.087,
    supportLevel: 1.07,
    resistanceLevel: 1.09,
    timeframe: '15m',
    expirySeconds: 900,
    trendLabelEn: 'Trend',
    trendLabelUr: 'ٹرینڈ',
    checksPassed: 8,
    totalChecks: 8,
    corePillars: {
      profile: 'PRO_CORE',
      pillars: [],
      ema: { id: 'EMA', bias, strength: 90, detailEn: '', detailUr: '' },
      rsi: { id: 'RSI', bias, strength: 88, detailEn: '', detailUr: '' },
      ict: { id: 'ICT', bias, strength: 92, detailEn: '', detailUr: '' },
      vwap: { id: 'VWAP', bias, strength: 86, detailEn: '', detailUr: '' },
      vwapValue: 1.08,
      bullCount: bias === 'UP' ? 4 : 0,
      bearCount: bias === 'DOWN' ? 4 : 0,
      alignedCount: 4,
      direction: bias,
      scoreBoost: 0,
      relaxSecondaryFilters: false,
      summaryEn: '',
      summaryUr: '',
    },
    ictSuite: {
      biasScore: bias === 'UP' ? 68 : -68,
      concepts: [],
    },
    orderflow: {
      buyPressurePct: bias === 'UP' ? 82 : 18,
    },
  } as unknown as LivePatternReadout;
}

function makeSteadyCandles(base = 1.073): Candle[] {
  return Array.from({ length: 20 }, (_, i) => ({
    time: 1_700_000_000 + i * 300,
    open: base,
    high: base + 0.0005,
    low: base - 0.0003,
    close: base + 0.0003,
    volume: 120,
  }));
}

test('evaluateAnalystCouncil150 always tallies exactly 150 analysts across 10 desks', () => {
  const report = evaluateAnalystCouncil150({
    symbol: 'EURUSD',
    timeframe: '15m',
    expirySeconds: 900,
    livePattern: makePattern('UP'),
    candles: makeSteadyCandles(1.073),
    currentPrice: 1.073,
    nowMs: Date.parse('2026-12-29T12:00:00Z'),
    isOtcMode: false,
    multiHorizon: makeAlignedMultiHorizon('UP', 'DISCOUNT'),
  });

  assert.equal(report.totalAnalysts, COUNCIL_TOTAL_ANALYSTS);
  assert.equal(report.desks.length, 10);
  assert.equal(report.buyVotes + report.sellVotes + report.waitVotes, 150);
  assert.equal(report.approved, true);
  assert.equal(report.consensusDirection, 'BUY');
  assert.ok(report.buyVotes >= report.requiredVotes);
});

test('evaluateAnalystCouncil150 vetoes trades during active high-impact news pause', () => {
  const nowMs = Date.parse('2026-12-29T12:00:00Z');
  const mi = {
    nextHighImpactEvent: {
      title: 'US NFP',
      country: 'USD',
      impact: 'HIGH',
      dateIso: '2026-12-29T12:04:00Z',
      pktTimeLabel: '05:04 PM PKT',
      minutesUntil: 4,
      status: 'UPCOMING',
      forecast: '200K',
      previous: '180K',
      eventBias: 'NEUTRAL',
    },
    upcomingCalendar: [],
    recentCalendar: [],
    economicCalendar: [],
  } as unknown as MarketIntelligenceReport;

  const report = evaluateAnalystCouncil150({
    symbol: 'EURUSD',
    timeframe: '15m',
    expirySeconds: 900,
    livePattern: makePattern('UP'),
    candles: makeSteadyCandles(1.073),
    currentPrice: 1.073,
    nowMs,
    isOtcMode: false,
    marketIntelligence: mi,
    multiHorizon: makeAlignedMultiHorizon('UP', 'DISCOUNT'),
  });

  assert.equal(report.riskVetoActive, true);
  assert.equal(report.approved, false);
  assert.equal(report.consensusDirection, 'WAIT');
});

test('evaluateAnalystCouncil150 blocks mixed/conflicting market setups from supermajority approval', () => {
  const report = evaluateAnalystCouncil150({
    symbol: 'XAUUSD',
    timeframe: '5m',
    expirySeconds: 300,
    livePattern: makePattern('UP'),
    candles: makeSteadyCandles(3000),
    currentPrice: 3000,
    nowMs: Date.parse('2026-12-29T12:00:00Z'),
    isOtcMode: false,
    multiHorizon: makeAlignedMultiHorizon('DOWN', 'EQUILIBRIUM'),
  });

  assert.equal(report.totalAnalysts, 150);
  assert.equal(report.approved, false);
  assert.equal(report.consensusDirection, 'WAIT');
});

test('evaluateAnalystCouncil150 returns 150 unique individual analyst profiles with 43-book knowledge and tradePlan outlook', () => {
  const report = evaluateAnalystCouncil150({
    symbol: 'EURUSD',
    timeframe: '15m',
    expirySeconds: 900,
    livePattern: makePattern('UP'),
    candles: makeSteadyCandles(1.073),
    currentPrice: 1.073,
    nowMs: Date.parse('2026-12-29T12:00:00Z'),
    isOtcMode: false,
    multiHorizon: makeAlignedMultiHorizon('UP', 'DISCOUNT'),
    includeRoster: true,
  });

  assert.equal(report.booksPerAnalyst, 43);
  assert.ok(report.avgExperienceYears >= 15 && report.avgExperienceYears <= 30);
  assert.equal(report.tradePlan.action, 'BUY NOW');
  assert.equal(report.tradePlan.grade, 'A+');
  assert.ok(report.tradePlan.outlookEn.length > 0 && report.tradePlan.outlookUr.length > 0);
  assert.equal(report.analysts?.length, 150);
  const ids = new Set(report.analysts!.map((a) => a.id));
  assert.equal(ids.size, 150);
  for (const a of report.analysts!) {
    assert.ok(a.experienceYears >= 10 && a.experienceYears <= 34);
    assert.equal(a.booksLoaded, 43);
    assert.ok(a.specialty.length > 0);
    assert.ok(a.bookRef.length > 0);
  }
});

test('Chief Owner blocks mixed/fighting analyst reports with HOLD — FIGHTING', () => {
  const report = evaluateAnalystCouncil150({
    symbol: 'EURUSD_OTC',
    timeframe: '1m',
    expirySeconds: 60,
    livePattern: makePattern('UP'),
    candles: makeSteadyCandles(1.073),
    currentPrice: 1.073,
    nowMs: Date.parse('2026-12-29T12:00:00Z'),
    isOtcMode: true,
    multiHorizon: makeAlignedMultiHorizon('DOWN', 'EQUILIBRIUM'),
  });

  assert.equal(report.approved, false);
  assert.equal(report.ownerDecision.approved, false);
  assert.ok(
    report.ownerDecision.verdict === 'HOLD — FIGHTING' ||
      report.ownerDecision.verdict === 'SCANNING'
  );
  assert.ok(report.ownerDecision.conflictPct > 0);
});

test('Chief Owner blocks late exhaustion chase candles with HOLD — TOO LATE', () => {
  const candles = makeSteadyCandles(1.073);
  // Two consecutive 1.5x UP candles = realistic late-chase run (no violent spike, yet chasing late!)
  candles[candles.length - 2] = {
    time: 1_700_000_000 + 19 * 60,
    open: 1.073,
    high: 1.0742,
    low: 1.07298,
    close: 1.07418,
    volume: 160,
  };
  candles[candles.length - 1] = {
    time: 1_700_000_000 + 20 * 60,
    open: 1.07418,
    high: 1.07542,
    low: 1.07416,
    close: 1.07538,
    volume: 170,
  };
  const report = evaluateAnalystCouncil150({
    symbol: 'EURUSD_OTC',
    timeframe: '1m',
    expirySeconds: 60,
    livePattern: makePattern('UP'),
    candles,
    currentPrice: 1.07495,
    nowMs: Date.parse('2026-12-29T12:00:00Z'),
    isOtcMode: true,
    multiHorizon: makeAlignedMultiHorizon('UP', 'DISCOUNT'),
  });

  assert.equal(report.approved, false);
  assert.equal(report.ownerDecision.verdict, 'HOLD — TOO LATE');
  assert.equal(report.ownerDecision.timingStatus, 'LATE_CHASE');
});

test('Chief Owner approves fresh aligned Quotex OTC setup fast using live candle slopes (multiHorizon null)', () => {
  // Smooth healthy ascending OTC candles (no late spike!)
  const candles: Candle[] = Array.from({ length: 60 }, (_, i) => {
    const base = 1.08 + i * 0.00018;
    return {
      time: 1_700_000_000 + i * 60,
      open: base,
      high: base + 0.00028,
      low: base - 0.00008,
      close: base + 0.00022,
      volume: 140,
    };
  });
  const report = evaluateAnalystCouncil150({
    symbol: 'EURUSD_OTC',
    timeframe: '1m',
    expirySeconds: 30,
    livePattern: makePattern('UP'),
    candles,
    currentPrice: candles[candles.length - 1].close,
    nowMs: Date.parse('2026-12-29T12:00:00Z'),
    isOtcMode: true,
    multiHorizon: null,
  });

  assert.equal(report.totalAnalysts, 150);
  assert.equal(report.approved, true);
  assert.equal(report.ownerDecision.verdict, 'CONFIRM BUY');
  assert.equal(report.ownerDecision.timingStatus, 'EARLY_FRESH');
  assert.equal(report.ownerDecision.balanceStatus, 'ALIGNED');
});

test('Chief Owner blocks SELL during a vertical UP spike (like XAU/USD 3525 -> 3537)', () => {
  const base = makeSteadyCandles(3525);
  const spiked = [
    ...base.slice(0, -2),
    { ...base[base.length - 2], open: 3526, high: 3531.5, low: 3525.8, close: 3531.2 },
    { ...base[base.length - 1], open: 3531.2, high: 3537.4, low: 3531.0, close: 3537.2 },
  ];
  const report = evaluateAnalystCouncil150({
    symbol: 'XAUUSD',
    timeframe: '15m',
    expirySeconds: 900,
    livePattern: makePattern('DOWN'),
    candles: spiked,
    currentPrice: 3537.2,
    nowMs: Date.parse('2026-12-30T13:52:00Z'),
    isOtcMode: false,
    multiHorizon: makeAlignedMultiHorizon('DOWN', 'PREMIUM'),
  });
  assert.equal(report.spikeRadar.status, 'ACTIVE_SPIKE_UP');
  assert.equal(report.spikeRadar.blocksSell, true);
  assert.equal(report.ownerDecision.approved, false);
});

test('computeSmartForexPipPlan strictly caps Gold 15m SL even with abnormal spread', async () => {
  const { computeSmartForexPipPlan } = await import('./forexRiskEngine.ts');
  const plan = computeSmartForexPipPlan({
    symbol: 'XAU/USD (Gold)',
    decimals: 3,
    timeframe: '15m',
    entryPrice: 3540.61,
    direction: 'DOWN',
    atr14: 18,
    selectedLotSize: 0.01,
    liveSpreadPips: 217.2,
  });
  assert.ok(plan.slPips <= 62, `Expected Gold 15m SL <= 62p, got ${plan.slPips}`);
  assert.ok(plan.slUsd <= 6.21, `Expected Gold 15m SL USD <= $6.21, got $${plan.slUsd}`);
});

test('OTC council uses OTC-only desk labels and keeps middle analysts actively voting (no idle WAIT block)', () => {
  const candles: Candle[] = Array.from({ length: 48 }, (_, i) => {
    const base = 153.0 + i * 0.015;
    return {
      time: 1_700_000_000 + i * 60,
      open: base,
      high: base + 0.025,
      low: base - 0.008,
      close: base + 0.020,
      volume: 130,
    };
  });
  const report = evaluateAnalystCouncil150({
    symbol: 'USDJPY_OTC',
    timeframe: '1m',
    expirySeconds: 60,
    livePattern: makePattern('UP'),
    candles,
    currentPrice: candles[candles.length - 1].close,
    nowMs: Date.parse('2026-12-31T10:00:00Z'),
    isOtcMode: true,
    multiHorizon: null,
  });

  assert.equal(report.totalAnalysts, 150);
  assert.equal(report.approved, true);
  assert.ok(report.buyVotes >= 110, `Expected decisive OTC active voting >= 110, got ${report.buyVotes} (wait=${report.waitVotes})`);
  assert.ok(report.waitVotes <= 30, `Expected <= 30 WAIT analysts in clear OTC trend, got ${report.waitVotes}`);
  for (const desk of report.desks) {
    assert.match(desk.labelEn, /OTC/);
  }
});

test('150-analyst council NEVER confirms BUY/SELL over BULL TRAP, SKIP, flat feed, or closed market', () => {
  const uptrendBars: Candle[] = Array.from({ length: 30 }, (_, i) => {
    const base = 0.032 + i * 0.00008;
    return {
      time: 1_700_000_000 + i * 300,
      open: base,
      high: base + 0.00012,
      low: base - 0.00004,
      close: base + 0.0001,
      volume: 200,
    };
  });

  const bullTrapPattern = {
    ...makePattern('UP'),
    direction: 'SKIP' as const,
    confirmed: false,
    tradeVerdictStatus: 'WRONG_TRADE' as const,
    reasonEn: 'BULL TRAP · Sellers Took Control: Price spiked above resistance.',
    reasonUr: 'بل ٹریپ · سیلرز نے کنٹرول سنبھال لیا۔',
  } as unknown as LivePatternReadout;

  const trapReport = evaluateAnalystCouncil150({
    symbol: 'ETHBTC',
    timeframe: '5m',
    expirySeconds: 300,
    livePattern: bullTrapPattern,
    candles: uptrendBars,
    currentPrice: uptrendBars[uptrendBars.length - 1].close,
    nowMs: Date.parse('2026-12-31T21:35:00Z'),
    isOtcMode: false,
    multiHorizon: null,
  });

  assert.equal(trapReport.approved, false);
  assert.equal(trapReport.riskVetoActive, true);
  assert.equal(trapReport.consensusDirection, 'WAIT');
  assert.equal(trapReport.ownerDecision.approved, false);
  assert.equal(trapReport.ownerDecision.verdict, 'HOLD — RISK VETO');
  assert.match(trapReport.ownerDecision.orderEn, /BULL TRAP/i);

  const closedReport = evaluateAnalystCouncil150({
    symbol: 'PAXGUSDT',
    timeframe: '15m',
    expirySeconds: 900,
    livePattern: null,
    candles: uptrendBars,
    currentPrice: 3575.71,
    nowMs: Date.parse('2026-12-31T21:35:00Z'),
    isOtcMode: false,
    multiHorizon: null,
  });

  assert.equal(closedReport.approved, false);
  assert.equal(closedReport.riskVetoActive, true);
  assert.equal(closedReport.consensusDirection, 'WAIT');
});

test('150-analyst council approves confirmed Gold 2.7x breakout cleanly without false LATE_CHASE block', () => {
  const base: Candle[] = Array.from({ length: 20 }, (_, i) => {
    const open = 3544 + i * 0.3;
    return {
      time: 1_700_000_000 + i * 300,
      open,
      high: open + 1.1,
      low: open - 0.4,
      close: open + 0.5,
      volume: 180,
    };
  });
  const lastBase = base[base.length - 1];
  // Healthy institutional 2.7x Gold breakout bar (2.73 * 1.50 median range = 4.10)
  const goldBreakout: Candle[] = [
    ...base.slice(0, -1),
    {
      time: lastBase.time,
      open: lastBase.open,
      high: lastBase.open + 4.1,
      low: lastBase.open - 0.1,
      close: lastBase.open + 3.9,
      volume: 310,
    },
  ];
  const goldConfirmed = {
    ...makePattern('UP'),
    confirmed: true,
    tradeVerdictStatus: 'TAKE_TRADE' as const,
    mtfMatrix: { macroBias: 'UPTREND' },
  } as unknown as LivePatternReadout;

  const report = evaluateAnalystCouncil150({
    symbol: 'XAUUSD',
    timeframe: '5m',
    expirySeconds: 300,
    livePattern: goldConfirmed,
    candles: goldBreakout,
    currentPrice: goldBreakout[goldBreakout.length - 1].close,
    nowMs: Date.parse('2026-12-31T14:00:00Z'),
    isOtcMode: false,
    multiHorizon: null,
  });

  assert.equal(report.approved, true, `Expected approved=true, got ${report.ownerDecision.verdict} (${report.ownerDecision.headlineEn})`);
  assert.equal(report.consensusDirection, 'BUY');
  assert.equal(report.ownerDecision.verdict, 'CONFIRM BUY');
});

