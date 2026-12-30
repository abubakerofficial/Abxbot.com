import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle } from '../types/trading';
import { computeTechnicalSummary } from './indicators';
import { evaluateTimeframePlaybook } from './timeframePlaybook';
import { evaluateLivePattern } from './patternEngine';

function makeFlatSeries(count = 28, start = 1.1): Candle[] {
  const out: Candle[] = [];
  let p = start;
  const t0 = 1_760_000_000;
  for (let i = 0; i < count; i++) {
    const step = i % 2 === 0 ? 0.0001 : -0.0001;
    const open = p;
    const close = Number((open + step).toFixed(5));
    out.push({
      time: t0 + i * 60,
      open,
      high: Number((Math.max(open, close) + 0.00008).toFixed(5)),
      low: Number((Math.min(open, close) - 0.00008).toFixed(5)),
      close,
      volume: 120,
    });
    p = close;
  }
  return out;
}

test('1m playbook detects BB upper extreme snapback SELL and blocks chasing UP', () => {
  const bars = makeFlatSeries(26, 1.1);
  const lastTime = bars[bars.length - 1].time;
  const p = bars[bars.length - 1].close;
  // Add a sharp stretched bullish spike on closed bar + forming bar
  bars.push({
    time: lastTime + 60,
    open: p,
    high: Number((p + 0.0014).toFixed(5)),
    low: Number((p - 0.00005).toFixed(5)),
    close: Number((p + 0.0013).toFixed(5)),
    volume: 300,
  });
  bars.push({
    time: lastTime + 120,
    open: Number((p + 0.0013).toFixed(5)),
    high: Number((p + 0.0014).toFixed(5)),
    low: Number((p + 0.0012).toFixed(5)),
    close: Number((p + 0.00135).toFixed(5)),
    volume: 110,
  });

  const tech = computeTechnicalSummary(bars);
  tech.rsi14 = 71;
  const res = evaluateTimeframePlaybook({
    candles: bars,
    technical: tech,
    timeframe: '1m',
    expirySeconds: 60,
    isOtcMode: true,
  });

  assert.equal(res.timeframeBucket, '1m');
  assert.equal(res.bias, 'DOWN');
  assert.equal(res.chaseBlockDirection, 'UP');
  assert.equal(res.overridesSoftMtfLag, true);
  assert.ok(res.setupId === 'BB_EXTREME_SNAPBACK' || res.setupId === 'CLIMAX_SPIKE_FADE');
});

test('1m playbook detects 3-bar bearish exhaustion BUY near lower band', () => {
  const bars = makeFlatSeries(25, 1.1);
  let p = bars[bars.length - 1].close;
  let t = bars[bars.length - 1].time;
  for (let i = 0; i < 3; i++) {
    t += 60;
    const open = p;
    const close = Number((open - 0.00022).toFixed(5));
    bars.push({
      time: t,
      open,
      high: Number((open + 0.00003).toFixed(5)),
      low: Number((close - 0.00003).toFixed(5)),
      close,
      volume: 160,
    });
    p = close;
  }
  // Forming bar
  bars.push({ time: t + 60, open: p, high: p + 0.00005, low: p - 0.00005, close: p + 0.00002, volume: 100 });

  const tech = computeTechnicalSummary(bars);
  tech.rsi14 = 36;
  const res = evaluateTimeframePlaybook({
    candles: bars,
    technical: tech,
    timeframe: '1m',
    expirySeconds: 60,
    isOtcMode: true,
  });

  assert.equal(res.bias, 'UP');
  assert.equal(res.chaseBlockDirection, 'DOWN');
});

test('5m playbook triggers EMA21_TREND_PULLBACK BUY in aligned uptrend holding EMA50', () => {
  const bars: Candle[] = [];
  let p = 100;
  const t0 = 1_760_000_000;
  for (let i = 0; i < 30; i++) {
    const open = p;
    const close = Number((open + 0.45).toFixed(2));
    bars.push({ time: t0 + i * 300, open, high: close + 0.15, low: open - 0.1, close, volume: 200 });
    p = close;
  }
  const tech = computeTechnicalSummary(bars);
  // Make last closed candle a red pullback tapping EMA21 while staying above EMA50
  const closedIdx = bars.length - 2;
  bars[closedIdx] = {
    time: bars[closedIdx].time,
    open: tech.ema9,
    high: tech.ema9 + 0.1,
    low: tech.ema21 - 0.05,
    close: Math.max(tech.ema50 + 0.1, tech.ema21 + 0.05),
    volume: 150,
  };
  tech.rsi14 = 52;

  const res = evaluateTimeframePlaybook({
    candles: bars,
    technical: tech,
    timeframe: '5m',
    expirySeconds: 300,
    isOtcMode: false,
  });

  assert.equal(res.timeframeBucket, '5m');
  assert.equal(res.setupId, 'EMA21_TREND_PULLBACK');
  assert.equal(res.bias, 'UP');
  assert.equal(res.overridesSoftMtfLag, true);
});

test('Quotex OTC enforces candle-reading barbwire/chop safety guard and blocks noisy trades', () => {
  const choppy: Candle[] = [];
  let p = 1.085;
  const t0 = 1_760_000_000;
  for (let i = 0; i < 32; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    const open = p;
    const close = Number((open + dir * 0.00003).toFixed(5));
    choppy.push({
      time: t0 + i * 60,
      open,
      high: Number((Math.max(open, close) + 0.00022).toFixed(5)),
      low: Number((Math.min(open, close) - 0.00022).toFixed(5)),
      close,
      volume: 110,
    });
    p = close;
  }
  const tech = computeTechnicalSummary(choppy);
  const lp = evaluateLivePattern(
    tech,
    'EUR/USD (OTC)',
    '1m',
    [],
    60,
    [],
    choppy,
    'UPTREND',
    null,
    null,
    (t0 + 32 * 60) * 1000,
    undefined,
    { operatingMode: 'otc' }
  );
  assert.ok(lp);
  assert.equal(lp.confirmed, false);
  assert.equal(lp.direction, 'SKIP');
});

test('Quotex OTC playbook does not invert healthy mid-RSI 3-bar uptrend into counter-trend SELL', () => {
  const bars = makeFlatSeries(25, 1.1);
  let p = bars[bars.length - 1].close;
  let t = bars[bars.length - 1].time;
  for (let i = 0; i < 3; i++) {
    t += 60;
    const open = p;
    const close = Number((open + 0.00018).toFixed(5));
    bars.push({
      time: t,
      open,
      high: Number((close + 0.00004).toFixed(5)),
      low: Number((open - 0.00003).toFixed(5)),
      close,
      volume: 140,
    });
    p = close;
  }
  bars.push({
    time: t + 60,
    open: p,
    high: Number((p + 0.00006).toFixed(5)),
    low: Number((p - 0.00003).toFixed(5)),
    close: Number((p + 0.00003).toFixed(5)),
    volume: 105,
  });

  const tech = computeTechnicalSummary(bars);
  tech.rsi14 = 60; // Healthy bullish momentum, NOT exhaustion!
  const res = evaluateTimeframePlaybook({
    candles: bars,
    technical: tech,
    timeframe: '1m',
    expirySeconds: 60,
    isOtcMode: true,
  });

  assert.equal(res.bias, 'NEUTRAL');
  assert.equal(res.chaseBlockDirection, null);
});

