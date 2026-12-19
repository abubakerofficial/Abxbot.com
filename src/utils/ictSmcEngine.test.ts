import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateIctSmcModels, getSilverBulletWindow } from './ictSmcEngine.ts';
import { evaluateWorldStrategies } from './orderflowEngine.ts';
import {
  createInitialTradeCycle,
  reconcileActiveTradeCycle,
  type TradeCycleState,
} from './tradeCycle.ts';
import { computeTechnicalSummary } from './indicators.ts';
import type { Candle } from '../types/trading.ts';

test('getSilverBulletWindow detects London Open, NY AM, and NY PM Killzones accurately in EST/EDT', () => {
  // Dec 18, 2026 is EST (UTC-5):
  // 03:30 AM NY => 08:30 UTC (London Open Silver Bullet)
  const londonWin = getSilverBulletWindow(Date.UTC(2026, 11, 18, 8, 30, 0));
  assert.equal(londonWin.inWindow, true);
  assert.match(londonWin.windowNameEn, /London Open Silver Bullet/i);

  // 10:15 AM NY => 15:15 UTC (NY AM Silver Bullet)
  const nyAmWin = getSilverBulletWindow(Date.UTC(2026, 11, 18, 15, 15, 0));
  assert.equal(nyAmWin.inWindow, true);
  assert.match(nyAmWin.windowNameEn, /NY AM Silver Bullet/i);

  // 14:20 NY => 19:20 UTC (NY PM Silver Bullet)
  const nyPmWin = getSilverBulletWindow(Date.UTC(2026, 11, 18, 19, 20, 0));
  assert.equal(nyPmWin.inWindow, true);
  assert.match(nyPmWin.windowNameEn, /NY PM Silver Bullet/i);

  // 06:30 AM NY => 11:30 UTC (Outside Killzone)
  const offWin = getSilverBulletWindow(Date.UTC(2026, 11, 18, 11, 30, 0));
  assert.equal(offWin.inWindow, false);
  assert.match(offWin.windowNameEn, /Next SB:/i);
});

function buildBullishIctSeries(): Candle[] {
  const baseT = 1_766_000_000;
  const bars: Candle[] = [];
  // Prior range around 1.1000..1.1060 so discount sits below ~1.1027
  for (let i = 0; i < 16; i++) {
    const o = 1.1045 - i * 0.0002;
    const c = o - 0.0001;
    bars.push({
      time: baseT + i * 300,
      open: o,
      high: Math.max(o, c) + 0.0003,
      low: Math.min(o, c) - 0.0003,
      close: c,
      volume: 100,
    });
  }
  // SSL Sweep bar below prior low (~1.1011) followed by sharp recovery
  bars.push({
    time: baseT + 16 * 300,
    open: 1.1014,
    high: 1.1016,
    low: 1.1002,
    close: 1.1015,
    volume: 260,
  });
  // Strong bullish displacement candle leaving a clear Bullish FVG (bars[16].high=1.1016 < bars[18].low=1.1019)
  bars.push({
    time: baseT + 17 * 300,
    open: 1.1015,
    high: 1.1022,
    low: 1.1014,
    close: 1.1021,
    volume: 320,
  });
  // Follow-through bar keeping FVG open inside DISCOUNT zone (~41% of 1.1002..1.1048 range)
  bars.push({
    time: baseT + 18 * 300,
    open: 1.1021,
    high: 1.1024,
    low: 1.1019,
    close: 1.1022,
    volume: 210,
  });
  // Forming bar
  bars.push({
    time: baseT + 19 * 300,
    open: 1.1022,
    high: 1.1025,
    low: 1.1020,
    close: 1.1023,
    volume: 150,
  });
  return bars;
}

test('evaluateIctSmcModels detects Bullish 2022 Model & Silver Bullet during NY AM Killzone and flags 15m longHorizonReady', () => {
  const bars = buildBullishIctSeries();
  // NY AM Silver Bullet window: 15:15 UTC (10:15 AM EST)
  const res = evaluateIctSmcModels({
    candles: bars,
    timeframe: '15m',
    nowMs: Date.UTC(2026, 11, 18, 15, 15, 0),
  });

  assert.equal(res.silverBulletWindow.inWindow, true);
  assert.equal(res.silverBullet.bias, 'UP');
  assert.equal(res.model2022.bias, 'UP');
  assert.equal(res.dominantBias, 'UP');
  assert.ok(res.bullCount >= 2);
  assert.equal(res.longHorizonReady, true);
  assert.equal(res.items.length, 4);
});

test('evaluateWorldStrategies returns 16 strategies including Unicorn, 2022 Model, Silver Bullet, and SMC Method', () => {
  const bars = buildBullishIctSeries();
  const tech = computeTechnicalSummary(bars);
  const consensus = evaluateWorldStrategies({
    candles: bars,
    technical: tech,
    timeframe: '5m',
    expirySeconds: 300,
    nowMs: Date.UTC(2026, 11, 18, 15, 15, 0),
  });

  assert.equal(consensus.strategies.length, 16);
  const ids = new Set(consensus.strategies.map((s) => s.id));
  assert.ok(ids.has('ict_unicorn'));
  assert.ok(ids.has('ict_2022_model'));
  assert.ok(ids.has('ict_silver_bullet'));
  assert.ok(ids.has('smc_method'));
  assert.ok(consensus.ictSmc);
});

test('reconcileActiveTradeCycle preserves active LOCKED and GET_READY trades against cold-lambda WAITING frames', () => {
  const now = 1_766_000_000_000;
  const lockedState: TradeCycleState = {
    phase: 'LOCKED',
    asset: 'EUR/USD',
    expirySeconds: 300,
    mode: 'binary',
    waitStartedAt: now - 10_000,
    preAlert: null,
    pending: null,
    locked: {
      id: 'cyc-1766000000-UP-300',
      asset: 'EUR/USD',
      direction: 'UP',
      entryPrice: 1.084,
      lockedAt: now - 5_000,
      expirySeconds: 300,
      expiresAt: now + 295_000,
      candleTime: 1_766_000_000,
      confidence: 84,
      patternName: 'ICT Unicorn Setup',
      patternNameUr: 'ICT یونی کارن سیٹ اپ',
      checksPassed: 6,
      totalChecks: 8,
      reasonEn: 'Aligned',
      reasonUr: 'کنفرم',
      experienceNoteEn: '',
      experienceNoteUr: '',
      source: 'engine',
      mode: 'binary',
    },
    lastOutcome: null,
    nextReadyUntil: 0,
  };
  const coldWaiting = createInitialTradeCycle('EUR/USD', 300, now, 'binary');
  const keptLocked = reconcileActiveTradeCycle(lockedState, coldWaiting, now, false);
  assert.equal(keptLocked.phase, 'LOCKED');
  assert.equal(keptLocked.locked?.id, 'cyc-1766000000-UP-300');

  const getReadyState: TradeCycleState = {
    phase: 'GET_READY',
    asset: 'EUR/USD',
    expirySeconds: 300,
    mode: 'binary',
    waitStartedAt: now - 2_000,
    preAlert: null,
    pending: {
      direction: 'UP',
      startedAt: now - 500,
      verifyUntil: now + 1500,
      initialPrice: 1.084,
      patternName: 'ICT 2022 Model',
      patternNameUr: 'ICT 2022 ماڈل',
      confidence: 82,
      checksPassed: 5,
      totalChecks: 8,
    },
    locked: null,
    lastOutcome: null,
    nextReadyUntil: 0,
  };
  const keptReady = reconcileActiveTradeCycle(getReadyState, coldWaiting, now, false);
  assert.equal(keptReady.phase, 'GET_READY');
});
