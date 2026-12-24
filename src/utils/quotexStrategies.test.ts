import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle } from '../types/trading';
import { computeTechnicalSummary } from './indicators';
import { analyzeOrderflow, evaluateWorldStrategies } from './orderflowEngine';
import { evaluateQuotexOtcStrategies } from './quotexStrategies';
import { resolveForexPairSymbol } from './pairRadar';
import { getMarketSessionStatus } from './marketHours';
import { evaluateLivePattern } from './patternEngine';
import { computeMultiSourceConsensus } from './marketIntelligence';

function makeBullTrend(count = 34): Candle[] {
  const out: Candle[] = [];
  let p = 1.1;
  const t0 = 1_760_000_000;
  for (let i = 0; i < count; i++) {
    const open = p;
    const close = Number((open + 0.00035 + (i % 4 === 0 ? 0.0001 : 0)).toFixed(5));
    out.push({
      time: t0 + i * 60,
      open,
      high: Number((close + 0.00008).toFixed(5)),
      low: Number((open - 0.00005).toFixed(5)),
      close,
      volume: 140 + i * 6,
    });
    p = close;
  }
  return out;
}

test('evaluateQuotexOtcStrategies runs 12 world Quotex/OTC setups and detects bullish trend awakening', () => {
  const candles = makeBullTrend(34);
  const tech = computeTechnicalSummary(candles);
  const pack = evaluateQuotexOtcStrategies({ candles, technical: tech, timeframe: '1m' });

  assert.equal(pack.items.length, 12);
  assert.ok(pack.items.some((i) => i.id === 'qx_alligator'));
  assert.ok(pack.items.some((i) => i.id === 'qx_cci_reversal'));
  assert.ok(pack.items.some((i) => i.id === 'qx_3_indicator'));
  assert.ok(pack.items.some((i) => i.id === 'qx_otc_fakeout'));
  assert.equal(pack.alligatorState, 'BULL_AWAKE');
  assert.equal(pack.dominantBias, 'UP');
  assert.ok(pack.bullCount >= 3);
});

test('evaluateWorldStrategies isolates Quotex Pro 16-pack in otc mode and Forex ICT/SMC 16-pack in forex mode', () => {
  const candles = makeBullTrend(34);
  const tech = computeTechnicalSummary(candles);
  const ofOtc = analyzeOrderflow(candles, 10, 'otc');
  const ofFx = analyzeOrderflow(candles, 75, 'forex');

  const otcRes = evaluateWorldStrategies({
    candles,
    technical: tech,
    orderflow: ofOtc,
    timeframe: '1m',
    expirySeconds: 60,
    operatingMode: 'otc',
  });
  assert.equal(otcRes.packMode, 'otc');
  assert.equal(otcRes.strategies.length, 16);
  assert.ok(otcRes.quotexPack);
  assert.equal(otcRes.ictSmc, undefined);
  assert.equal(otcRes.consensusBias, 'UP');

  const fxRes = evaluateWorldStrategies({
    candles,
    technical: tech,
    orderflow: ofFx,
    timeframe: '5m',
    expirySeconds: 300,
    operatingMode: 'forex',
  });
  assert.equal(fxRes.packMode, 'forex');
  assert.equal(fxRes.strategies.length, 16);
  assert.ok(fxRes.ictSmc);
  assert.equal(fxRes.quotexPack, undefined);
});

test('resolveForexPairSymbol switches to a live open 24/7 market on weekends when FX is closed', () => {
  const satMs = Date.parse('2026-12-19T18:00:00Z'); // Saturday
  const resolved = resolveForexPairSymbol('EURUSDT', satMs);
  assert.equal(getMarketSessionStatus(resolved, satMs).isOpen, true);
  assert.notEqual(resolved, 'EURUSDT');
});

test('evaluateLivePattern emits explicit tradePlan margin/end-time and newsDriven flag on aligned high-impact news', () => {
  const candles: Candle[] = [];
  let p = 1.1;
  const t0 = 1_760_000_000;
  for (let i = 0; i < 34; i++) {
    const isPullback = i > 0 && i % 4 === 2 && i < 31;
    const open = p;
    const close = Number((open + (isPullback ? -0.00018 : 0.00034)).toFixed(5));
    candles.push({
      time: t0 + i * 60,
      open,
      high: Number((Math.max(open, close) + 0.00009).toFixed(5)),
      low: Number((Math.min(open, close) - 0.00007).toFixed(5)),
      close,
      volume: isPullback ? 95 : 185,
    });
    p = close;
  }
  const tech = computeTechnicalSummary(candles);
  tech.patterns = [
    {
      name: 'Bullish Engulfing',
      nameUr: 'بلش اینگلفنگ',
      bias: 'BULLISH',
      bookReference: 'Steve Nison',
      strength: 86,
    },
  ];
  // Put price in healthy trend zone (not extreme overbought trap)
  tech.rsi14 = 56;
  tech.bollingerUpper = tech.currentPrice * 1.01;
  tech.resistanceLevel = tech.currentPrice * 1.015;

  const intel = computeMultiSourceConsensus({
    symbol: 'BTCUSDT_LIVE',
    displayName: 'BTC/USDT',
    sources: [
      { source: 'Binance Spot', category: 'exchange', status: 'live', bias: 'UP', metricText: '+1.4%' },
    ],
    orderbookBuyPct: 68,
    sentimentValue: 66,
    sentimentLabel: 'Greed',
    newsBias: 'UP',
    newsEvents: [
      {
        title: 'Bitcoin surges on fresh institutional ETF inflows',
        publisher: 'Reuters',
        impact: 'HIGH',
        bias: 'UP',
      },
    ],
    citations: [],
  });

  const res = evaluateLivePattern(
    tech,
    'BTC/USDT',
    '5m',
    [],
    300,
    [],
    candles,
    'UPTREND',
    null,
    intel,
    Date.UTC(2026, 11, 19, 18, 0, 0),
    undefined,
    { operatingMode: 'forex' }
  );
  assert.ok(res);
  assert.equal(res.direction, 'UP');
  assert.equal(res.newsDriven, true);
  assert.ok(res.tradePlan);
  assert.ok(res.tradePlan.tp3Pips > res.tradePlan.tp2Pips);
  assert.ok(res.tradePlan.tp2Pips > res.tradePlan.tp1Pips);
  assert.equal(res.tradePlan.safeMarginPct, 1);
  assert.match(res.tradePlan.endTimePkt, /PKT/);
});

test('Quotex OTC blocks solitary-strategy noise and flat Doji/weak candles', () => {
  // Alternating tiny flat candles (choppy OTC market) should NOT trigger dominant UP/DOWN bias
  const choppy: Candle[] = [];
  let p = 1.085;
  const t0 = 1_760_000_000;
  for (let i = 0; i < 34; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    const open = p;
    const close = Number((open + dir * 0.00002).toFixed(5));
    choppy.push({
      time: t0 + i * 60,
      open,
      high: Number((Math.max(open, close) + 0.00018).toFixed(5)),
      low: Number((Math.min(open, close) - 0.00018).toFixed(5)),
      close,
      volume: 80,
    });
    p = close;
  }
  const tech = computeTechnicalSummary(choppy);
  const pack = evaluateQuotexOtcStrategies({ candles: choppy, technical: tech, timeframe: '1m' });
  assert.equal(pack.bodyDominanceOk, false);
  assert.equal(pack.dominantBias, 'NEUTRAL');

  const ofOtc = analyzeOrderflow(choppy, 90, 'otc');
  const strat = evaluateWorldStrategies({
    candles: choppy,
    technical: tech,
    orderflow: ofOtc,
    timeframe: '1m',
    expirySeconds: 30,
    operatingMode: 'otc',
  });
  assert.equal(strat.consensusBias, 'NEUTRAL');
});

test('Quotex OTC blocks buying into a Bearish Engulfing reversal trap even on fast 30s expiry', () => {
  const candles = makeBullTrend(34);
  const tech = computeTechnicalSummary(candles);
  tech.patterns = [
    {
      name: 'Bearish Engulfing',
      nameUr: 'بیئرش اینگلفنگ',
      bias: 'BEARISH',
      bookReference: 'Steve Nison',
      strength: 84,
    },
  ];
  const res = evaluateLivePattern(
    tech,
    'EUR/USD (OTC)',
    '1m',
    [],
    30,
    [],
    candles,
    'UPTREND',
    null,
    null,
    Date.UTC(2026, 11, 19, 18, 0, 0),
    undefined,
    { operatingMode: 'otc' }
  );
  assert.ok(res);
  assert.notEqual(res.direction, 'UP');
  assert.equal(res.confirmed, false);
});

test('Quotex OTC flags 3-bar stretched bullish exhaustion and refuses chasing UP', () => {
  const candles = makeBullTrend(31);
  let p = candles[candles.length - 1].close;
  const lastTime = candles[candles.length - 1].time;
  // Add 3 giant green candles + 1 forming bar so RSI spikes & exhaustion triggers
  for (let i = 1; i <= 4; i++) {
    const open = p;
    const close = Number((open + 0.0014).toFixed(5));
    candles.push({
      time: lastTime + i * 60,
      open,
      high: Number((close + 0.0001).toFixed(5)),
      low: Number((open - 0.00005).toFixed(5)),
      close,
      volume: 320,
    });
    p = close;
  }
  const tech = computeTechnicalSummary(candles);
  const pack = evaluateQuotexOtcStrategies({ candles, technical: tech, timeframe: '1m' });
  assert.equal(pack.exhaustionTrap, 'BULL_EXHAUSTION');

  const ofOtc = analyzeOrderflow(candles, 10, 'otc');
  const strat = evaluateWorldStrategies({
    candles,
    technical: tech,
    orderflow: ofOtc,
    timeframe: '1m',
    expirySeconds: 30,
    operatingMode: 'otc',
  });
  assert.notEqual(strat.consensusBias, 'UP');
});

