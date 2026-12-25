import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle } from '../types/trading.ts';
import { evaluateIctSmcSuite } from './ictSmcSuiteEngine.ts';

function bar(time: number, open: number, high: number, low: number, close: number, volume = 100): Candle {
  return { time, open, high, low, close, volume };
}

test('v0.4 ICT/SMC suite returns all 16 concepts from video and locks counter-trend BUY on falling 1D market', () => {
  const candles: Candle[] = [];
  let p = 50000;
  for (let i = 0; i < 40; i += 1) {
    const step = i % 5 === 0 ? 180 : -260;
    const open = p;
    const close = p + step;
    const high = Math.max(open, close) + 120;
    const low = Math.min(open, close) - 110;
    candles.push(bar(i * 86400, open, high, low, close, 120 + i));
    p = close;
  }

  const report = evaluateIctSmcSuite({
    candles,
    timeframe: '1d',
    currentPrice: p,
    newsHeadline: 'FOMC holds rate steady as inflation cools',
    newsBias: 'DOWN',
  });

  assert.equal(report.version, 'v0.4');
  assert.equal(report.concepts.length, 16);
  const expectedIds = [
    'FVG', 'OB', 'MSS', 'MSB', 'CHoCH', 'CISD', 'TURTLE_SOUP', 'PO3',
    'AMD', 'POI', 'BSL', 'SSL', 'IDM', 'BREAKER', 'BPR', 'OTE',
  ];
  assert.deepEqual(
    report.concepts.map((c) => c.id),
    expectedIds
  );
  assert.equal(report.structureTrend, 'BEARISH');
  assert.equal(report.blocksCounterTrendUp, true);
  assert.equal(report.blocksCounterTrendDown, false);
  assert.ok(report.biasScore < -20);
  assert.ok(report.activeKeywords.some((k) => k.keyword === 'FOMC'));
});

test('v0.4 ICT/SMC suite detects BULLISH structure on 1m timeframe and locks counter-trend SELL', () => {
  const candles: Candle[] = [];
  let p = 1.0800;
  for (let i = 0; i < 36; i += 1) {
    const phase = i % 6;
    const step = phase === 3 || phase === 4 ? -0.00045 : 0.00065;
    const open = p;
    const close = p + step;
    candles.push(bar(i * 60, open, Math.max(open, close) + 0.00025, Math.min(open, close) - 0.0002, close, 90));
    p = close;
  }

  const report = evaluateIctSmcSuite({
    candles,
    timeframe: '1m',
    currentPrice: p,
  });

  assert.equal(report.timeframe, '1m');
  assert.equal(report.structureTrend, 'BULLISH');
  assert.equal(report.blocksCounterTrendDown, true);
  assert.equal(report.blocksCounterTrendUp, false);
  assert.ok(report.structurePoints.length >= 2);
});
