import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceTradeCycle,
  createInitialTradeCycle,
  formatCycleHeadline,
  getCycleThresholds,
  lockConfirmedRadarCycle,
  lockGeminiSignalCycle,
  reconcileActiveTradeCycle,
  startNewTradeCycle,
  type TradeCycleState,
} from './tradeCycle';
import type { LivePatternReadout } from './patternEngine';

function makeConfirmedPattern(
  direction: 'UP' | 'DOWN',
  expirySeconds = 60
): LivePatternReadout {
  return {
    direction,
    confirmed: true,
    grade: 'A+ CONFIRMED',
    checksPassed: 4,
    totalChecks: 6,
    confidence: 86,
    patternName: direction === 'UP' ? 'Bullish Engulfing' : 'Bearish Engulfing',
    patternNameUr: direction === 'UP' ? 'بلش اینگلفنگ' : 'بیرش اینگلفنگ',
    expirySeconds,
    suggestedExpiry: expirySeconds < 60 ? `${expirySeconds}s` : `${expirySeconds / 60}m`,
    expiryLabelUr: expirySeconds < 60 ? `${expirySeconds} سیکنڈ` : `${expirySeconds / 60} منٹ`,
    horizonType: expirySeconds <= 30 ? 'scalp' : 'standard',
    headlineEn: `CONFIRMED ${direction}`,
    headlineUr: `کنفرم ${direction}`,
    reasonEn: 'Closed candle confirmation aligned.',
    reasonUr: 'بند کینڈل کی کنفرمیشن مکمل ہے۔',
    experienceNoteEn: 'Experience aligned.',
    experienceNoteUr: 'تجربہ مطابق ہے۔',
    factorsAligned: ['Engulfing', 'EMA Trend', 'RSI', 'Support'],
    consecutiveLosses: 0,
  };
}

test('tradeCycle stays in WAITING on unconfirmed setups and never flickers', () => {
  const t0 = 1_700_000_000_000;
  const init = createInitialTradeCycle('EUR/USD', 60, t0);
  const weakPattern: LivePatternReadout = {
    ...makeConfirmedPattern('UP', 60),
    confirmed: false,
    grade: 'STRONG',
    checksPassed: 2,
    confidence: 72,
  };

  const step = advanceTradeCycle({
    state: init,
    asset: 'EUR/USD',
    expirySeconds: 60,
    currentPrice: 1.084,
    latestCandleTime: 1000,
    livePattern: weakPattern,
    nowMs: t0 + 5000,
  });

  assert.equal(step.nextState.phase, 'WAITING');
  assert.equal(step.newlyLocked, null);
  assert.match(formatCycleHeadline(step.nextState, 'en', t0 + 5000), /WAIT/i);
});

test('tradeCycle enters GET_READY pre-alert, double-checks for 2s, locks confirmed UP trade without flickering, then settles to Let us Start New Trade', () => {
  const t0 = 1_700_000_000_000;
  let state = createInitialTradeCycle('EUR/USD', 60, t0);

  // 1. Confirmed UP arrives after calm wait -> enters GET_READY pre-alert (horn + vibrate) for 2s verification
  const readyStep = advanceTradeCycle({
    state,
    asset: 'EUR/USD',
    expirySeconds: 60,
    currentPrice: 1.084,
    latestCandleTime: 1000,
    livePattern: makeConfirmedPattern('UP', 60),
    nowMs: t0 + 3000,
  });

  assert.equal(readyStep.nextState.phase, 'GET_READY');
  assert.ok(readyStep.enteredGetReady);
  assert.equal(readyStep.enteredGetReady.direction, 'UP');
  assert.equal(readyStep.newlyLocked, null);
  assert.match(formatCycleHeadline(readyStep.nextState, 'en', t0 + 3000), /GET READY/i);
  assert.match(formatCycleHeadline(readyStep.nextState, 'ur', t0 + 3000), /تیار ہو جائیں/);
  state = readyStep.nextState;

  // 2. Setup stays confirmed through the 2s pause -> LOCKS UP for 60 seconds
  const lockedStep = advanceTradeCycle({
    state,
    asset: 'EUR/USD',
    expirySeconds: 60,
    currentPrice: 1.0841,
    latestCandleTime: 1000,
    livePattern: makeConfirmedPattern('UP', 60),
    nowMs: t0 + 5200,
  });

  assert.equal(lockedStep.nextState.phase, 'LOCKED');
  assert.ok(lockedStep.newlyLocked);
  assert.equal(lockedStep.newlyLocked.direction, 'UP');
  state = lockedStep.nextState;

  // 3. 20 seconds later, candle dips red & livePattern flips DOWN -> cycle MUST stay LOCKED on UP!
  const midStep = advanceTradeCycle({
    state,
    asset: 'EUR/USD',
    expirySeconds: 60,
    currentPrice: 1.0837,
    latestCandleTime: 1000,
    livePattern: makeConfirmedPattern('DOWN', 60),
    nowMs: t0 + 25_000,
  });

  assert.equal(midStep.nextState.phase, 'LOCKED');
  assert.equal(midStep.nextState.locked?.direction, 'UP');
  assert.equal(midStep.newlySettled, null);
  state = midStep.nextState;

  // 4. Full 60s expiry passes and price closes higher -> settles PROFIT & enters NEXT_READY ("Let's Start New Trade!")
  const settledStep = advanceTradeCycle({
    state,
    asset: 'EUR/USD',
    expirySeconds: 60,
    currentPrice: 1.0846,
    latestCandleTime: 1060,
    livePattern: makeConfirmedPattern('UP', 60),
    nowMs: t0 + 66_000,
  });

  assert.equal(settledStep.nextState.phase, 'NEXT_READY');
  assert.equal(settledStep.enteredNextReady, true);
  assert.ok(settledStep.newlySettled);
  assert.equal(settledStep.newlySettled.outcome, 'PROFIT');
  assert.match(formatCycleHeadline(settledStep.nextState, 'en', t0 + 66_000), /LET'S START NEW TRADE/i);
  assert.match(formatCycleHeadline(settledStep.nextState, 'ur', t0 + 66_000), /نئی ٹریڈ شروع کریں/);

  // 5. Manual click "Start New Trade" transitions cleanly back to WAITING
  const restarted = startNewTradeCycle(settledStep.nextState, t0 + 67_000);
  assert.equal(restarted.phase, 'WAITING');
  assert.equal(restarted.locked, null);
});

test('tradeCycle aborts GET_READY back to WAITING if candle whipsaws during 2-second confirmation check', () => {
  const t0 = 1_700_000_000_000;
  const init = createInitialTradeCycle('AUD/CHF (OTC)', 60, t0);

  const readyStep = advanceTradeCycle({
    state: init,
    asset: 'AUD/CHF (OTC)',
    expirySeconds: 60,
    currentPrice: 0.561,
    latestCandleTime: 1000,
    livePattern: makeConfirmedPattern('DOWN', 60),
    nowMs: t0 + 3000,
  });
  assert.equal(readyStep.nextState.phase, 'GET_READY');

  // 1 second later, candle whipsaws into unconfirmed SKIP -> safely abort instead of locking a trap
  const abortedStep = advanceTradeCycle({
    state: readyStep.nextState,
    asset: 'AUD/CHF (OTC)',
    expirySeconds: 60,
    currentPrice: 0.5615,
    latestCandleTime: 1000,
    livePattern: {
      ...makeConfirmedPattern('UP', 60),
      direction: 'SKIP',
      confirmed: false,
      grade: 'WAIT',
    },
    nowMs: t0 + 4000,
  });

  assert.equal(abortedStep.nextState.phase, 'WAITING');
  assert.equal(abortedStep.nextState.pending, null);
  assert.equal(abortedStep.newlyLocked, null);
});

test('tradeCycle settles UP and DOWN WIN/LOSS outcomes accurately without inversion', async () => {
  const { settleDirectionPrice } = await import('./tradeCycle');
  assert.equal(settleDirectionPrice('UP', 1.2500, 1.2505), 'PROFIT');
  assert.equal(settleDirectionPrice('UP', 1.2500, 1.2495), 'LOSS');
  assert.equal(settleDirectionPrice('DOWN', 1.2500, 1.2495), 'PROFIT');
  assert.equal(settleDirectionPrice('DOWN', 1.2500, 1.2505), 'LOSS');
  assert.equal(settleDirectionPrice('DOWN', 1.2500, 1.2500), 'TIE');
  assert.equal(settleDirectionPrice('UP', 1.06664, 1.0666400004), 'TIE');
  assert.equal(settleDirectionPrice('DOWN', 112.881, 112.88099999), 'TIE');
  assert.equal(settleDirectionPrice('UP', 18438.86, 18438.8600001), 'TIE');

  const t0 = 1_700_000_000_000;
  let state = createInitialTradeCycle('USD/CAD (OTC)', 60, t0);
  state = advanceTradeCycle({
    state,
    asset: 'USD/CAD (OTC)',
    expirySeconds: 60,
    currentPrice: 1.3800,
    latestCandleTime: 1000,
    livePattern: makeConfirmedPattern('DOWN', 60),
    nowMs: t0 + 3000,
  }).nextState;
  state = advanceTradeCycle({
    state,
    asset: 'USD/CAD (OTC)',
    expirySeconds: 60,
    currentPrice: 1.3800,
    latestCandleTime: 1000,
    livePattern: makeConfirmedPattern('DOWN', 60),
    nowMs: t0 + 5200,
  }).nextState;
  assert.equal(state.phase, 'LOCKED');

  // Price goes UP above entry (1.3810 > 1.3800) on a DOWN trade -> MUST settle as LOSS
  const lossStep = advanceTradeCycle({
    state,
    asset: 'USD/CAD (OTC)',
    expirySeconds: 60,
    currentPrice: 1.3810,
    latestCandleTime: 1060,
    livePattern: makeConfirmedPattern('DOWN', 60),
    nowMs: t0 + 66_000,
  });
  assert.equal(lossStep.newlySettled?.outcome, 'LOSS');
});

test('tradeCycle enters PRE_ALERT 5-20s before entry, promotes cleanly to GET_READY -> LOCKED, and aborts safely on veto', () => {
  const t0 = 1_700_000_000_000;
  let state = createInitialTradeCycle('BTC/USD (OTC)', 60, t0);

  const incomingPattern: LivePatternReadout = {
    ...makeConfirmedPattern('UP', 60),
    direction: 'SKIP',
    confirmed: false,
    grade: 'WAIT',
    checksPassed: 3,
    confidence: 66,
    preAlert: {
      direction: 'UP',
      leadSeconds: 15,
      confidence: 68,
      headlineEn: 'INCOMING IN ~15s: BTC/USD (OTC) leaning UP',
      headlineUr: 'تیار رہیں! ~15 سیکنڈ میں BTC/USD (OTC) پر اپ (UP) ٹریڈ آنے والی ہے',
    },
  };

  // 1. Enters PRE_ALERT 15s ahead
  const preStep = advanceTradeCycle({
    state,
    asset: 'BTC/USD (OTC)',
    expirySeconds: 60,
    currentPrice: 94120,
    latestCandleTime: 1000,
    livePattern: incomingPattern,
    nowMs: t0 + 3000,
  });
  assert.equal(preStep.nextState.phase, 'PRE_ALERT');
  assert.ok(preStep.enteredPreAlert);
  assert.equal(preStep.enteredPreAlert.direction, 'UP');
  assert.equal(preStep.enteredPreAlert.leadSeconds, 15);
  assert.match(formatCycleHeadline(preStep.nextState, 'en', t0 + 3000), /UPCOMING IN ~15s/i);
  assert.match(formatCycleHeadline(preStep.nextState, 'ur', t0 + 3000), /15s میں/);
  state = preStep.nextState;

  // 2. When setup confirms cleanly, PRE_ALERT promotes directly to GET_READY
  const readyStep = advanceTradeCycle({
    state,
    asset: 'BTC/USD (OTC)',
    expirySeconds: 60,
    currentPrice: 94130,
    latestCandleTime: 1000,
    livePattern: makeConfirmedPattern('UP', 60),
    nowMs: t0 + 9000,
  });
  assert.equal(readyStep.nextState.phase, 'GET_READY');
  assert.ok(readyStep.enteredGetReady);

  // 3. Aborting PRE_ALERT on WRONG_TRADE drops back cleanly to WAITING
  const aborted = advanceTradeCycle({
    state,
    asset: 'BTC/USD (OTC)',
    expirySeconds: 60,
    currentPrice: 94100,
    latestCandleTime: 1000,
    livePattern: {
      ...incomingPattern,
      tradeVerdictStatus: 'WRONG_TRADE',
      preAlert: undefined,
    },
    nowMs: t0 + 6000,
  });
  assert.equal(aborted.nextState.phase, 'WAITING');
  assert.equal(aborted.nextState.preAlert, null);
});

test('tradeCycle in forex mode uses BUY/SELL SL/TP headlines and auto-settles on TP or SL hit before timer', () => {
  const t0 = 1_700_000_000_000;
  let state = createInitialTradeCycle('XAU/USD (Gold)', 900, t0, 'forex');
  const forexPattern: LivePatternReadout = {
    ...makeConfirmedPattern('UP', 900),
    tradeSetup: {
      entryPrice: 3710,
      stopLoss: 3702,
      takeProfit1: 3722,
      takeProfit2: 3730,
      riskRewardRatio: '1:2.3',
    },
  };

  state = advanceTradeCycle({
    state,
    asset: 'XAU/USD (Gold)',
    expirySeconds: 900,
    mode: 'forex',
    currentPrice: 3710,
    latestCandleTime: 1000,
    livePattern: forexPattern,
    nowMs: t0 + 3000,
  }).nextState;
  assert.equal(state.phase, 'GET_READY');

  state = advanceTradeCycle({
    state,
    asset: 'XAU/USD (Gold)',
    expirySeconds: 900,
    mode: 'forex',
    currentPrice: 3710,
    latestCandleTime: 1000,
    livePattern: forexPattern,
    nowMs: t0 + 5200,
  }).nextState;
  assert.equal(state.phase, 'LOCKED');
  assert.equal(state.locked?.takeProfit, 3722);
  assert.equal(state.locked?.stopLoss, 3702);
  assert.match(formatCycleHeadline(state, 'en', t0 + 6000), /BUY \(LONG\)/);

  // Price touches TP1 well before 15m expiry -> locks SL in profit (Break-Even+!) and rides to TP2
  const tp1Lock = advanceTradeCycle({
    state,
    asset: 'XAU/USD (Gold)',
    expirySeconds: 900,
    mode: 'forex',
    currentPrice: 3723,
    latestCandleTime: 1000,
    livePattern: forexPattern,
    nowMs: t0 + 15_000,
  });
  assert.equal(tp1Lock.nextState.phase, 'LOCKED');
  assert.equal(tp1Lock.nextState.locked?.tp1Hit, true);
  assert.ok((tp1Lock.nextState.locked?.stopLoss ?? 0) > 3710);

  // If price then pulls back to the profit-locked SL -> still settles as PROFIT (never a loss!)
  const lockedSlPullback = advanceTradeCycle({
    state: tp1Lock.nextState,
    asset: 'XAU/USD (Gold)',
    expirySeconds: 900,
    mode: 'forex',
    currentPrice: 3711,
    latestCandleTime: 1000,
    livePattern: forexPattern,
    nowMs: t0 + 25_000,
  });
  assert.equal(lockedSlPullback.nextState.phase, 'NEXT_READY');
  assert.equal(lockedSlPullback.newlySettled?.outcome, 'PROFIT');

  // If price runs all the way to TP2 (3734+) -> full runner PROFIT settlement!
  const tp2Hit = advanceTradeCycle({
    state: tp1Lock.nextState,
    asset: 'XAU/USD (Gold)',
    expirySeconds: 900,
    mode: 'forex',
    currentPrice: 3735,
    latestCandleTime: 1000,
    livePattern: forexPattern,
    nowMs: t0 + 30_000,
  });
  assert.equal(tp2Hit.nextState.phase, 'NEXT_READY');
  assert.equal(tp2Hit.newlySettled?.outcome, 'PROFIT');

  // SELL setup hitting Stop Loss settles as LOSS
  let sellState = createInitialTradeCycle('BTC/USD', 900, t0, 'forex');
  const sellPattern: LivePatternReadout = {
    ...makeConfirmedPattern('DOWN', 900),
    tradeSetup: {
      entryPrice: 94000,
      stopLoss: 94300,
      takeProfit1: 93550,
      takeProfit2: 93250,
      riskRewardRatio: '1:2.3',
    },
  };
  sellState = advanceTradeCycle({
    state: sellState,
    asset: 'BTC/USD',
    expirySeconds: 900,
    mode: 'forex',
    currentPrice: 94000,
    latestCandleTime: 1000,
    livePattern: sellPattern,
    nowMs: t0 + 3000,
  }).nextState;
  sellState = advanceTradeCycle({
    state: sellState,
    asset: 'BTC/USD',
    expirySeconds: 900,
    mode: 'forex',
    currentPrice: 94000,
    latestCandleTime: 1000,
    livePattern: sellPattern,
    nowMs: t0 + 5200,
  }).nextState;
  assert.match(formatCycleHeadline(sellState, 'en', t0 + 6000), /SELL \(SHORT\)/);

  const slHit = advanceTradeCycle({
    state: sellState,
    asset: 'BTC/USD',
    expirySeconds: 900,
    mode: 'forex',
    currentPrice: 94350,
    latestCandleTime: 1000,
    livePattern: sellPattern,
    nowMs: t0 + 12_000,
  });
  assert.equal(slHit.newlySettled?.outcome, 'LOSS');
});

test('single-focus lock suppresses secondary PRE_ALERT/GET_READY while external trade is active and lockGeminiSignalCycle never interrupts GET_READY/LOCKED', async () => {
  const { lockGeminiSignalCycle } = await import('./tradeCycle');
  const t0 = 1_700_000_000_000;
  const init = createInitialTradeCycle('XAU/USD (Gold)', 60, t0);

  // With hasExternalActiveTrade = true, WAITING must NOT fire PRE_ALERT or GET_READY
  const blocked = advanceTradeCycle({
    state: init,
    asset: 'XAU/USD (Gold)',
    expirySeconds: 60,
    currentPrice: 3020,
    latestCandleTime: 1000,
    livePattern: makeConfirmedPattern('UP', 60),
    nowMs: t0 + 4000,
    hasExternalActiveTrade: true,
  });
  assert.equal(blocked.nextState.phase, 'WAITING');
  assert.equal(blocked.enteredGetReady, null);
  assert.equal(blocked.enteredPreAlert, null);

  // Enter GET_READY first when clear
  const ready = advanceTradeCycle({
    state: init,
    asset: 'XAU/USD (Gold)',
    expirySeconds: 60,
    currentPrice: 3020,
    latestCandleTime: 1000,
    livePattern: makeConfirmedPattern('UP', 60),
    nowMs: t0 + 4000,
  }).nextState;
  assert.equal(ready.phase, 'GET_READY');

  // Calling lockGeminiSignalCycle while already in GET_READY must preserve GET_READY without panicking
  const unInterrupted = lockGeminiSignalCycle(
    ready,
    {
      id: 'sig-lock-test',
      timestamp: t0 + 4200,
      asset: 'BTC/USD',
      timeframe: '1m',
      sourceMode: 'live-chart',
      signal: 'DOWN',
      shouldTrade: true,
      confidence: 90,
      suggestedExpiry: '1m',
      patternDetected: 'Bearish Engulfing',
      shortVerdictEn: 'Take DOWN',
      shortVerdictUr: 'DOWN لیں',
      summaryEn: 'reason',
      summaryUr: 'وجہ',
      experienceNote: 'exp',
      riskWarning: 'none',
    },
    95000,
    60,
    1000,
    t0 + 4200
  );
  assert.equal(unInterrupted.phase, 'GET_READY');
  assert.equal(unInterrupted.pending?.direction, 'UP');
});

test('tradeCycle in forex mode honors 1m (60s) and 5m (300s) durations without clamping to 15m', () => {
  const t0 = 1_700_000_000_000;
  let state1m = createInitialTradeCycle('BTC/USD', 60, t0, 'forex');
  const pat1m = makeConfirmedPattern('UP', 60);

  state1m = advanceTradeCycle({
    state: state1m,
    asset: 'BTC/USD',
    expirySeconds: 60,
    mode: 'forex',
    currentPrice: 94000,
    latestCandleTime: 1000,
    livePattern: pat1m,
    nowMs: t0 + 3000,
  }).nextState;
  assert.equal(state1m.phase, 'GET_READY');
  assert.equal(state1m.expirySeconds, 60);

  state1m = advanceTradeCycle({
    state: state1m,
    asset: 'BTC/USD',
    expirySeconds: 60,
    mode: 'forex',
    currentPrice: 94010,
    latestCandleTime: 1000,
    livePattern: pat1m,
    nowMs: t0 + 5200,
  }).nextState;
  assert.equal(state1m.phase, 'LOCKED');
  assert.equal(state1m.locked?.expirySeconds, 60);

  let state5m = createInitialTradeCycle('XAU/USD (Gold)', 300, t0, 'forex');
  const pat5m = makeConfirmedPattern('DOWN', 300);
  state5m = advanceTradeCycle({
    state: state5m,
    asset: 'XAU/USD (Gold)',
    expirySeconds: 300,
    mode: 'forex',
    currentPrice: 3010,
    latestCandleTime: 1000,
    livePattern: pat5m,
    nowMs: t0 + 3000,
  }).nextState;
  state5m = advanceTradeCycle({
    state: state5m,
    asset: 'XAU/USD (Gold)',
    expirySeconds: 300,
    mode: 'forex',
    currentPrice: 3010,
    latestCandleTime: 1000,
    livePattern: pat5m,
    nowMs: t0 + 5200,
  }).nextState;
  assert.equal(state5m.phase, 'LOCKED');
  assert.equal(state5m.locked?.expirySeconds, 300);
});

test('reconcileActiveTradeCycle preserves active LOCKED trade across stale server WAITING snapshots and honors 1500ms Forex grace guard', async () => {
  const { reconcileActiveTradeCycle } = await import('./tradeCycle');
  const t0 = 1_700_000_000_000;
  let state = createInitialTradeCycle('EUR/USD', 900, t0, 'forex');
  const fxPattern: LivePatternReadout = {
    ...makeConfirmedPattern('UP', 900),
    tradeSetup: {
      entryPrice: 1.08,
      stopLoss: 1.078,
      takeProfit1: 1.084,
      takeProfit2: 1.086,
      riskRewardRatio: '1:2.0',
    },
  };

  state = advanceTradeCycle({
    state,
    asset: 'EUR/USD',
    expirySeconds: 900,
    mode: 'forex',
    currentPrice: 1.08,
    latestCandleTime: 1000,
    livePattern: fxPattern,
    nowMs: t0 + 2000,
  }).nextState;
  state = advanceTradeCycle({
    state,
    asset: 'EUR/USD',
    expirySeconds: 900,
    mode: 'forex',
    currentPrice: 1.08,
    latestCandleTime: 1000,
    livePattern: fxPattern,
    nowMs: t0 + 4500,
  }).nextState;
  assert.equal(state.phase, 'LOCKED');

  // Within 1500ms entry grace window, a momentary spread spike below SL must NOT kill the trade
  const duringGrace = advanceTradeCycle({
    state,
    asset: 'EUR/USD',
    expirySeconds: 900,
    mode: 'forex',
    currentPrice: 1.077,
    latestCandleTime: 1000,
    livePattern: fxPattern,
    nowMs: t0 + 5000,
  });
  assert.equal(duringGrace.nextState.phase, 'LOCKED');

  // Stale server WAITING snapshot on same pair/mode/expiry MUST keep active LOCKED trade running
  const staleWaiting = createInitialTradeCycle('EUR/USD', 900, t0 + 6000, 'forex');
  const kept = reconcileActiveTradeCycle(state, staleWaiting, t0 + 6000, false);
  assert.equal(kept.phase, 'LOCKED');
  assert.equal(kept.locked?.id, state.locked?.id);

  // Switching to a different asset cleanly accepts incoming cycle
  const switched = createInitialTradeCycle('BTC/USD', 900, t0 + 6000, 'forex');
  const replaced = reconcileActiveTradeCycle(state, switched, t0 + 6000, false);
  assert.equal(replaced.asset, 'BTC/USD');
  assert.equal(replaced.phase, 'WAITING');
});

test('Quotex OTC 5s/15s/30s/1m rejects weak coin-flip setups and locks strong setups rapidly without stalling', () => {
  const t0 = 1_700_000_000_000;
  // Weak coin-flip OTC setup (score 48, 2 checks) MUST stay WAITING instead of losing 2 out of 3 trades!
  const weakOtc: LivePatternReadout = {
    ...makeConfirmedPattern('UP', 15),
    operatingMode: 'otc',
    checksPassed: 2,
    confidence: 58,
    weightedConsensus: {
      score: 48,
      tier: 'WAIT',
      riskMultiplier: 0.5,
      regimeMode: 'BALANCED',
      trendWeightPct: 50,
      meanRevWeightPct: 50,
      dominantBooks: ['Volman Price Action'],
      noteEn: 'Weak OTC score',
      noteUr: 'کمزور OTC اسکور',
    },
  };
  const rejectedWeak = advanceTradeCycle({
    state: createInitialTradeCycle('EUR/USD (OTC)', 15, t0, 'binary'),
    asset: 'EUR/USD (OTC)',
    expirySeconds: 15,
    mode: 'binary',
    currentPrice: 1.084,
    latestCandleTime: 1000,
    livePattern: weakOtc,
    nowMs: t0 + 500,
  });
  assert.equal(rejectedWeak.nextState.phase, 'WAITING');

  const mediumWeakOtc: LivePatternReadout = {
    ...makeConfirmedPattern('UP', 30),
    operatingMode: 'otc',
    checksPassed: 3,
    confidence: 65,
    weightedConsensus: {
      score: 56,
      tier: 'WAIT',
      riskMultiplier: 0.5,
      regimeMode: 'BALANCED',
      trendWeightPct: 50,
      meanRevWeightPct: 50,
      dominantBooks: ['Volman Price Action'],
      noteEn: 'Sub-threshold OTC score',
      noteUr: 'کم OTC اسکور',
    },
  };
  const rejectedSubThreshold = advanceTradeCycle({
    state: createInitialTradeCycle('EUR/USD (OTC)', 30, t0, 'binary'),
    asset: 'EUR/USD (OTC)',
    expirySeconds: 30,
    mode: 'binary',
    currentPrice: 1.084,
    latestCandleTime: 1000,
    livePattern: mediumWeakOtc,
    nowMs: t0 + 500,
  });
  assert.equal(rejectedSubThreshold.nextState.phase, 'WAITING');

  for (const exp of [5, 15, 30, 60]) {
    let state = createInitialTradeCycle('EUR/USD (OTC)', exp, t0, 'binary');
    const otcPattern: LivePatternReadout = {
      ...makeConfirmedPattern('UP', exp),
      operatingMode: 'otc',
      checksPassed: 3,
      confidence: exp <= 30 ? 66 : 68,
      weightedConsensus: {
        score: exp <= 30 ? 62 : 64,
        tier: 'B',
        riskMultiplier: 0.5,
        regimeMode: 'BALANCED',
        trendWeightPct: 50,
        meanRevWeightPct: 50,
        dominantBooks: ['Volman Price Action'],
        noteEn: 'Strong OTC score',
        noteUr: 'مضبوط OTC اسکور',
      },
      otcCandleSync: {
        expirySeconds: exp,
        secondsToClose: 2,
        isEntrySyncWindow: false,
        labelEn: 'OTC 2s',
        labelUr: 'OTC 2s',
      },
    };

    const ready = advanceTradeCycle({
      state,
      asset: 'EUR/USD (OTC)',
      expirySeconds: exp,
      mode: 'binary',
      currentPrice: 1.084,
      latestCandleTime: 1000,
      livePattern: otcPattern,
      nowMs: t0 + 500,
    });
    assert.equal(ready.nextState.phase, 'GET_READY', `OTC ${exp}s should enter GET_READY`);
    state = ready.nextState;

    // Anti-flicker verify window (280ms for <=30s, 400ms for 60s) still locks fast without 2500ms stall
    const stillVerifying = advanceTradeCycle({
      state,
      asset: 'EUR/USD (OTC)',
      expirySeconds: exp,
      mode: 'binary',
      currentPrice: 1.0841,
      latestCandleTime: 1000,
      livePattern: otcPattern,
      nowMs: t0 + 500 + 120,
    });
    assert.equal(stillVerifying.nextState.phase, 'GET_READY', `OTC ${exp}s must reject 120ms flicker`);

    const locked = advanceTradeCycle({
      state: stillVerifying.nextState,
      asset: 'EUR/USD (OTC)',
      expirySeconds: exp,
      mode: 'binary',
      currentPrice: 1.0841,
      latestCandleTime: 1000,
      livePattern: otcPattern,
      nowMs: t0 + 500 + (exp <= 30 ? 310 : 420),
    });
    assert.equal(locked.nextState.phase, 'LOCKED', `OTC ${exp}s should LOCK after verify window`);
    assert.equal(locked.newlyLocked?.direction, 'UP');
  }
});

test('Running LOCKED trade survives mismatched mode/expiry sync snapshots in BOTH Forex and Quotex', async () => {
  const { reconcileActiveTradeCycle } = await import('./tradeCycle');
  const t0 = 1_700_000_000_000;

  // Forex LOCKED trade survives mismatched expirySeconds / mode in advanceTradeCycle & reconcileActiveTradeCycle
  let fxState = createInitialTradeCycle('XAU/USD (Gold)', 900, t0, 'forex');
  const fxPat = makeConfirmedPattern('UP', 900);
  fxState = advanceTradeCycle({
    state: fxState,
    asset: 'XAU/USD (Gold)',
    expirySeconds: 900,
    mode: 'forex',
    currentPrice: 3000,
    latestCandleTime: 1000,
    livePattern: fxPat,
    nowMs: t0 + 1000,
  }).nextState;
  fxState = advanceTradeCycle({
    state: fxState,
    asset: 'XAU/USD (Gold)',
    expirySeconds: 900,
    mode: 'forex',
    currentPrice: 3001,
    latestCandleTime: 1000,
    livePattern: fxPat,
    nowMs: t0 + 2600,
  }).nextState;
  assert.equal(fxState.phase, 'LOCKED');

  const mismatchedSync = createInitialTradeCycle('XAU/USD (Gold)', 300, t0 + 4000, 'binary');
  const survivedSync = reconcileActiveTradeCycle(fxState, mismatchedSync, t0 + 4000, false);
  assert.equal(survivedSync.phase, 'LOCKED');
  assert.equal(survivedSync.locked?.id, fxState.locked?.id);

  const survivedAdvance = advanceTradeCycle({
    state: fxState,
    asset: 'XAU/USD (Gold)',
    expirySeconds: 300,
    mode: 'binary',
    currentPrice: 3002,
    latestCandleTime: 1000,
    livePattern: fxPat,
    nowMs: t0 + 4500,
  });
  assert.equal(survivedAdvance.nextState.phase, 'LOCKED');
  assert.equal(survivedAdvance.nextState.locked?.id, fxState.locked?.id);

  // Forex rules remain strictly intact: low score (< 65) & 2 checks must still WAIT in Forex
  const weakForex: LivePatternReadout = {
    ...makeConfirmedPattern('UP', 60),
    operatingMode: 'forex',
    checksPassed: 2,
    confidence: 61,
    weightedConsensus: {
      score: 52,
      tier: 'WAIT',
      riskMultiplier: 0,
      regimeMode: 'BALANCED',
      trendWeightPct: 50,
      meanRevWeightPct: 50,
      dominantBooks: ['Murphy'],
      noteEn: 'Weak Forex',
      noteUr: 'کمزور فوریکس',
    },
  };
  const fxWait = advanceTradeCycle({
    state: createInitialTradeCycle('EUR/USD', 60, t0, 'forex'),
    asset: 'EUR/USD',
    expirySeconds: 60,
    mode: 'forex',
    currentPrice: 1.08,
    latestCandleTime: 1000,
    livePattern: weakForex,
    nowMs: t0 + 2000,
  });
  assert.equal(fxWait.nextState.phase, 'WAITING');
});

test('Quotex OTC 5s/10s/30s confirms and locks cleanly after 350ms anti-flicker verify', () => {
  const t0 = 1_700_000_000_000;
  for (const exp of [5, 10, 30]) {
    const state = createInitialTradeCycle('EUR/USD (OTC)', exp, t0, 'binary');
    const otcPattern: LivePatternReadout = {
      ...makeConfirmedPattern('UP', exp),
      operatingMode: 'otc',
      checksPassed: 4,
      confidence: 69,
      weightedConsensus: {
        score: 64,
        tier: 'B',
        riskMultiplier: 0.75,
        regimeMode: 'BALANCED',
        trendWeightPct: 55,
        meanRevWeightPct: 45,
        dominantBooks: ['Murphy'],
        noteEn: 'Verified OTC',
        noteUr: 'تصدیق شدہ OTC',
      },
    };
    const r1 = advanceTradeCycle({
      state,
      asset: 'EUR/USD (OTC)',
      expirySeconds: exp,
      currentPrice: 1.084,
      latestCandleTime: 1000,
      livePattern: otcPattern,
      nowMs: t0 + 150,
      mode: 'binary',
    });
    assert.equal(r1.nextState.phase, 'GET_READY');
    const r2 = advanceTradeCycle({
      state: r1.nextState,
      asset: 'EUR/USD (OTC)',
      expirySeconds: exp,
      currentPrice: 1.0841,
      latestCandleTime: 1000,
      livePattern: otcPattern,
      nowMs: t0 + 520,
      mode: 'binary',
    });
    assert.equal(r2.nextState.phase, 'LOCKED', `expected ${exp}s OTC to lock after 350ms verify`);
    assert.ok(r2.newlyLocked);
  }
});

test('expired 1m trade settles cleanly and NEVER jumps back to ~19s from stale server LOCKED frame', async () => {
  const { reconcileActiveTradeCycle } = await import('./tradeCycle');
  const t0 = 1_700_000_000_000;
  let state = createInitialTradeCycle('EUR/USD (OTC)', 60, t0, 'binary');
  const pat = makeConfirmedPattern('UP', 60);

  state = advanceTradeCycle({
    state,
    asset: 'EUR/USD (OTC)',
    expirySeconds: 60,
    mode: 'binary',
    currentPrice: 1.084,
    latestCandleTime: 1000,
    livePattern: pat,
    nowMs: t0 + 500,
  }).nextState;
  state = advanceTradeCycle({
    state,
    asset: 'EUR/USD (OTC)',
    expirySeconds: 60,
    mode: 'binary',
    currentPrice: 1.0841,
    latestCandleTime: 1000,
    livePattern: pat,
    nowMs: t0 + 2000,
  }).nextState;
  assert.equal(state.phase, 'LOCKED');
  const expiresAt = state.locked!.expiresAt;

  // Stale server LOCKED snapshot still showing ~19s left right as local 1m trade expires
  const staleServer = {
    ...state,
    locked: {
      ...state.locked!,
      id: 'cyc-stale-delayed',
      lockedAt: expiresAt - 41_000,
      expiresAt: expiresAt + 19_000,
    },
  };
  const afterExpire = reconcileActiveTradeCycle(state, staleServer, expiresAt + 100, false);
  assert.equal(afterExpire.phase, 'NEXT_READY');
  assert.equal(afterExpire.locked, null);

  // Even 2s later during NEXT_READY, stale server frame with ~17s left must be rejected
  const stillStale = reconcileActiveTradeCycle(afterExpire, staleServer, expiresAt + 2000, false);
  assert.equal(stillStale.phase, 'NEXT_READY');
  assert.equal(stillStale.locked, null);

  // Same-candle immediate re-lock after settlement must be blocked in advanceTradeCycle
  const afterCooldown = advanceTradeCycle({
    state: { ...afterExpire, phase: 'WAITING', waitStartedAt: expiresAt + 4000 },
    asset: 'EUR/USD (OTC)',
    expirySeconds: 60,
    mode: 'binary',
    currentPrice: 1.0845,
    latestCandleTime: 1000,
    livePattern: pat,
    nowMs: expiresAt + 4500,
  });
  assert.notEqual(afterCooldown.nextState.phase, 'GET_READY');
  assert.notEqual(afterCooldown.nextState.phase, 'LOCKED');
});

test('getCycleThresholds and lockConfirmedRadarCycle reliably lock clicked confirmed alerts', () => {
  const otc60 = getCycleThresholds(60, true);
  assert.equal(otc60.minConfidence, 67);
  assert.equal(otc60.minWeightedScore, 61);
  assert.equal(otc60.minChecks, 3);

  const t0 = 1_700_000_000_000;
  const initial = createInitialTradeCycle('EUR/USD (OTC)', 60, t0);
  const locked = lockConfirmedRadarCycle({
    state: initial,
    asset: 'EUR/USD (OTC)',
    direction: 'UP',
    entryPrice: 1.0842,
    expirySeconds: 60,
    candleTime: 1000,
    confidence: 78,
    patternName: 'Bullish Engulfing',
    patternNameUr: 'بلش اینگلفنگ',
    checksPassed: 5,
    totalChecks: 6,
    weightedScore: 74,
    mode: 'binary',
    nowMs: t0,
  });

  assert.equal(locked.phase, 'LOCKED');
  assert.equal(locked.locked?.direction, 'UP');
  assert.equal(locked.locked?.entryPrice, 1.0842);
  assert.equal(locked.locked?.asset, 'EUR/USD (OTC)');
  assert.equal(locked.locked?.expiresAt, t0 + 60_000);

  // Calling again for the exact same active asset must NOT overwrite the locked entry price
  const duplicate = lockConfirmedRadarCycle({
    state: locked,
    asset: 'EUR/USD (OTC)',
    direction: 'DOWN',
    entryPrice: 1.09,
    expirySeconds: 60,
    candleTime: 1060,
    confidence: 80,
    nowMs: t0 + 5_000,
  });
  assert.equal(duplicate.locked?.direction, 'UP');
  assert.equal(duplicate.locked?.entryPrice, 1.0842);
});

test('OTC PRE_ALERT rejects loose <3-check noise, caps lead window at 6s, and expires promptly without hanging', () => {
  const t0 = 1_700_000_000_000;
  const init = createInitialTradeCycle('EUR/USD (OTC)', 30, t0);

  const weakOtcPre: LivePatternReadout = {
    ...makeConfirmedPattern('UP', 30),
    operatingMode: 'otc',
    direction: 'SKIP',
    confirmed: false,
    grade: 'WAIT',
    checksPassed: 2,
    confidence: 58,
    preAlert: {
      direction: 'UP',
      leadSeconds: 15,
      confidence: 58,
      headlineEn: 'INCOMING',
      headlineUr: 'تیار رہیں',
    },
  };
  const rejected = advanceTradeCycle({
    state: init,
    asset: 'EUR/USD (OTC)',
    expirySeconds: 30,
    currentPrice: 1.0842,
    latestCandleTime: 1000,
    livePattern: weakOtcPre,
    nowMs: t0 + 500,
  });
  assert.equal(rejected.nextState.phase, 'WAITING');

  const validOtcPre: LivePatternReadout = {
    ...weakOtcPre,
    checksPassed: 3,
    confidence: 63,
    preAlert: {
      direction: 'UP',
      leadSeconds: 15,
      confidence: 63,
      headlineEn: 'INCOMING',
      headlineUr: 'تیار رہیں',
    },
  };
  const accepted = advanceTradeCycle({
    state: init,
    asset: 'EUR/USD (OTC)',
    expirySeconds: 30,
    currentPrice: 1.0842,
    latestCandleTime: 1000,
    livePattern: validOtcPre,
    nowMs: t0 + 500,
  });
  assert.equal(accepted.nextState.phase, 'PRE_ALERT');
  assert.equal(accepted.enteredPreAlert?.leadSeconds, 6);

  // Must drop back to WAITING shortly after 6s + 1s grace instead of hanging 20+ seconds
  const expired = advanceTradeCycle({
    state: accepted.nextState,
    asset: 'EUR/USD (OTC)',
    expirySeconds: 30,
    currentPrice: 1.0842,
    latestCandleTime: 1000,
    livePattern: validOtcPre,
    nowMs: t0 + 8000,
  });
  assert.equal(expired.nextState.phase, 'WAITING');
});

test('OTC fast GET_READY aborts immediately when price snaps sharply against entry direction', () => {
  const t0 = 1_700_000_000_000;
  const init = createInitialTradeCycle('GBP/USD (OTC)', 30, t0);
  const otcConfirmed: LivePatternReadout = {
    ...makeConfirmedPattern('UP', 30),
    operatingMode: 'otc',
    confidence: 70,
  };
  const ready = advanceTradeCycle({
    state: init,
    asset: 'GBP/USD (OTC)',
    expirySeconds: 30,
    currentPrice: 1.2500,
    latestCandleTime: 1000,
    livePattern: otcConfirmed,
    nowMs: t0 + 400,
  });
  assert.equal(ready.nextState.phase, 'GET_READY');

  // Price dumps >0.08% against UP during verify window -> must abort to WAITING!
  const aborted = advanceTradeCycle({
    state: ready.nextState,
    asset: 'GBP/USD (OTC)',
    expirySeconds: 30,
    currentPrice: 1.2485,
    latestCandleTime: 1000,
    livePattern: otcConfirmed,
    nowMs: t0 + 700,
  });
  assert.equal(aborted.nextState.phase, 'WAITING');
  assert.equal(aborted.newlyLocked, null);
});

test('reconcileActiveTradeCycle rejects stale half-elapsed server LOCKED frames (never starts 1m trade at 30s) and accepts fresh matching locks', () => {
  const t0 = 1_700_000_000_000;
  const waitingOtc = createInitialTradeCycle('EUR/USD (OTC)', 60, t0, 'binary');

  // Server locked 30 seconds ago -> only 30s remaining on a 60s trade! Must be REJECTED.
  const staleServerLock: TradeCycleState = {
    ...createInitialTradeCycle('EUR/USD (OTC)', 60, t0 - 30_000, 'binary'),
    phase: 'LOCKED',
    locked: {
      id: 'cyc-stale-60',
      asset: 'EUR/USD (OTC)',
      direction: 'UP',
      entryPrice: 1.0842,
      lockedAt: t0 - 30_000,
      expirySeconds: 60,
      expiresAt: t0 + 30_000,
      candleTime: 1000,
      confidence: 78,
      patternName: 'Bullish Engulfing',
      patternNameUr: 'بلش اینگلفنگ',
      checksPassed: 5,
      totalChecks: 6,
      reasonEn: 'Confirmed UP',
      reasonUr: 'کنفرم اپ',
      experienceNoteEn: 'Test',
      experienceNoteUr: 'ٹیسٹ',
      source: 'engine',
      mode: 'binary',
    },
  };
  const rejectedStale = reconcileActiveTradeCycle(waitingOtc, staleServerLock, t0);
  assert.equal(rejectedStale.phase, 'WAITING');
  assert.equal(rejectedStale.locked, null);

  // Fresh lock (2s elapsed, 58s left on a 60s trade) -> ACCEPTED with exact full duration!
  const freshServerLock: TradeCycleState = {
    ...staleServerLock,
    locked: {
      ...staleServerLock.locked!,
      id: 'cyc-fresh-60',
      lockedAt: t0 - 2_000,
      expiresAt: t0 + 58_000,
    },
  };
  const acceptedFresh = reconcileActiveTradeCycle(waitingOtc, freshServerLock, t0);
  assert.equal(acceptedFresh.phase, 'LOCKED');
  assert.equal(acceptedFresh.locked!.expiresAt - acceptedFresh.locked!.lockedAt, 60_000);

  // Mismatched duration (server sends 300s lock while user selected 60s) -> REJECTED.
  const wrongDurationLock: TradeCycleState = {
    ...createInitialTradeCycle('EUR/USD (OTC)', 300, t0 - 1_000, 'binary'),
    phase: 'LOCKED',
    locked: {
      ...staleServerLock.locked!,
      id: 'cyc-wrong-300',
      lockedAt: t0 - 1_000,
      expirySeconds: 300,
      expiresAt: t0 + 299_000,
    },
  };
  const rejectedDuration = reconcileActiveTradeCycle(waitingOtc, wrongDurationLock, t0);
  assert.equal(rejectedDuration.phase, 'WAITING');

  // Forex stale 15m lock (5 minutes elapsed) -> REJECTED on fresh WAITING client.
  const waitingForex = createInitialTradeCycle('XAU/USD (Gold)', 900, t0, 'forex');
  const staleForexLock: TradeCycleState = {
    ...createInitialTradeCycle('XAU/USD (Gold)', 900, t0 - 300_000, 'forex'),
    phase: 'LOCKED',
    locked: {
      ...staleServerLock.locked!,
      id: 'cyc-fx-stale',
      asset: 'XAU/USD (Gold)',
      lockedAt: t0 - 300_000,
      expirySeconds: 900,
      expiresAt: t0 + 600_000,
      mode: 'forex',
    },
  };
  const rejectedFx = reconcileActiveTradeCycle(waitingForex, staleForexLock, t0);
  assert.equal(rejectedFx.phase, 'WAITING');

  // Malformed duration (expiresAt - lockedAt doesn't match expirySeconds * 1000) -> REJECTED.
  const malformedLock: TradeCycleState = {
    ...waitingOtc,
    phase: 'LOCKED',
    locked: {
      ...staleServerLock.locked!,
      id: 'cyc-malformed',
      lockedAt: t0 - 500,
      expirySeconds: 60,
      expiresAt: t0 + 29_500,
    },
  };
  const rejectedMalformed = reconcileActiveTradeCycle(waitingOtc, malformedLock, t0);
  assert.equal(rejectedMalformed.phase, 'WAITING');
});

test('lockGeminiSignalCycle preserves forex mode and full duration timestamps', () => {
  const t0 = 1_700_000_000_000;
  const fxWait = createInitialTradeCycle('XAU/USD (Gold)', 900, t0, 'forex');
  const lockedFx = lockGeminiSignalCycle(
    fxWait,
    {
      asset: 'XAU/USD (Gold)',
      signal: 'UP',
      shouldTrade: true,
      confidence: 82,
      patternDetected: 'BOS + FVG',
      suggestedExpiry: '15m',
      recommendedMinutes: 15,
      summaryEn: 'Clean Forex buy',
      summaryUr: 'صاف فوریکس بائے',
      experienceNote: 'Aligned',
      weightedScore: 76,
    } as any,
    3530.5,
    900,
    1000,
    t0
  );
  assert.equal(lockedFx.phase, 'LOCKED');
  assert.equal(lockedFx.mode, 'forex');
  assert.equal(lockedFx.locked?.mode, 'forex');
  assert.equal(lockedFx.locked!.expiresAt - lockedFx.locked!.lockedAt, 900_000);
});

test('confirmed setup with raw minor bookBrain.veto locks cleanly instead of looping GET_READY -> WAITING', () => {
  const t0 = 1_700_000_000_000;
  const init = createInitialTradeCycle('USD/JPY (OTC)', 60, t0, 'binary');
  const confirmedWithMinorVeto = {
    ...makeConfirmedPattern('UP', 60),
    operatingMode: 'otc' as const,
    checksPassed: 5,
    totalChecks: 6,
    confidence: 78,
    bookBrain: {
      veto: true,
      vetoDirection: 'BOTH' as const,
      vetoReasonEn: 'Minor barbwire',
      vetoReasonUr: 'ہلکی بارب وائر',
    },
  } as unknown as LivePatternReadout;

  const ready = advanceTradeCycle({
    state: init,
    asset: 'USD/JPY (OTC)',
    expirySeconds: 60,
    mode: 'binary',
    currentPrice: 153.20,
    latestCandleTime: 1000,
    livePattern: confirmedWithMinorVeto,
    nowMs: t0 + 300,
  });
  assert.equal(ready.nextState.phase, 'GET_READY');

  const locked = advanceTradeCycle({
    state: ready.nextState,
    asset: 'USD/JPY (OTC)',
    expirySeconds: 60,
    mode: 'binary',
    currentPrice: 153.21,
    latestCandleTime: 1000,
    livePattern: confirmedWithMinorVeto,
    nowMs: t0 + 2000,
  });
  assert.equal(locked.nextState.phase, 'LOCKED');
  assert.ok(locked.newlyLocked !== null);
  assert.equal(locked.newlyLocked?.direction, 'UP');
});

test('post-loss cooldown blocks immediate opposite-direction ping-pong re-entry on same pair', () => {
  const t0 = 1_700_000_000_000;
  const afterLoss: TradeCycleState = {
    ...createInitialTradeCycle('GBP/JPY', 60, t0, 'binary'),
    phase: 'WAITING',
    waitStartedAt: t0 - 5000,
    lastOutcome: {
      id: 'loss-1',
      asset: 'GBP/JPY',
      direction: 'UP',
      entryPrice: 195.10,
      exitPrice: 195.02,
      expirySeconds: 60,
      outcome: 'LOSS',
      patternName: 'Test',
      patternNameUr: 'ٹیسٹ',
      confidence: 76,
      settledAt: t0 - 15_000,
      settledCandleTime: 900,
    },
  };

  // 15s after a LOSS, flipping to SELL on the same pair MUST stay blocked in WAITING
  const blockedFlip = advanceTradeCycle({
    state: afterLoss,
    asset: 'GBP/JPY',
    expirySeconds: 60,
    mode: 'binary',
    currentPrice: 195.01,
    latestCandleTime: 960,
    livePattern: {
      ...makeConfirmedPattern('DOWN', 60),
      confidence: 80,
      checksPassed: 5,
      totalChecks: 6,
    },
    nowMs: t0,
  });
  assert.equal(blockedFlip.nextState.phase, 'WAITING');

  // After 65s cooldown expires with strong conviction (>= min + 5), new entry proceeds
  const allowedAfterCooldown = advanceTradeCycle({
    state: afterLoss,
    asset: 'GBP/JPY',
    expirySeconds: 60,
    mode: 'binary',
    currentPrice: 195.01,
    latestCandleTime: 1020,
    livePattern: {
      ...makeConfirmedPattern('DOWN', 60),
      confidence: 82,
      checksPassed: 5,
      totalChecks: 6,
    },
    nowMs: t0 + 50_000,
  });
  assert.equal(allowedAfterCooldown.nextState.phase, 'GET_READY');
});


