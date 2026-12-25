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
  assert.ok(report.autoPlaybook.activeConceptIds.length >= 3);
  assert.ok(report.autoPlaybook.confidencePct <= 91);
});

test('autoPlaybook auto-skips tight sideways AMD Accumulation range with veto', () => {
  const candles: Candle[] = [];
  for (let i = 0; i < 36; i += 1) {
    const wave = Math.sin(i * 0.9) * 0.0002;
    const open = 1.1 + wave;
    const close = 1.1 - wave * 0.6;
    candles.push(bar(i * 300, open, Math.max(open, close) + 0.00015, Math.min(open, close) - 0.00015, close, 50));
  }
  const report = evaluateIctSmcSuite({
    candles,
    timeframe: '5m',
    currentPrice: 1.1,
  });

  assert.equal(report.po3Phase, 'ACCUMULATION');
  assert.equal(report.autoPlaybook.id, 'ACCUMULATION_WAIT');
  assert.equal(report.autoPlaybook.action, 'AUTO_WAIT');
  assert.equal(report.autoPlaybook.vetoesEntry, true);
  assert.ok(report.autoPlaybook.edgeAdjustment < 0);
  assert.ok(report.autoPlaybook.activeConceptIds.includes('AMD'));
  assert.ok(report.autoPlaybook.activeConceptIds.includes('BSL'));
  assert.ok(report.autoPlaybook.activeConceptIds.includes('SSL'));
});

test('autoPlaybook automatically picks MANIPULATION_REVERSAL after SSL sweep + bullish CISD', () => {
  const candles: Candle[] = [];
  let p = 1.0900;
  for (let i = 0; i < 24; i += 1) {
    const phase = i % 6;
    const step = phase === 3 || phase === 4 ? -0.0005 : 0.0007;
    const open = p;
    const close = p + step;
    candles.push(bar(i * 60, open, Math.max(open, close) + 0.0002, Math.min(open, close) - 0.00018, close, 100));
    p = close;
  }
  const priorLow = Math.min(...candles.slice(-18).map((c) => c.low));
  // 2 red bars dropping into sweep + bullish CISD reclaiming above prior run open
  candles.push(bar(24 * 60, p, p + 0.0002, p - 0.0012, p - 0.0011, 130));
  candles.push(bar(25 * 60, p - 0.0011, p - 0.0009, p - 0.0020, p - 0.0018, 150));
  const sweepOpen = p - 0.0018;
  candles.push(bar(26 * 60, sweepOpen, p + 0.0004, priorLow - 0.0012, p + 0.0002, 220));

  const report = evaluateIctSmcSuite({
    candles,
    timeframe: '1m',
    currentPrice: p + 0.0002,
  });

  assert.equal(report.autoPlaybook.id, 'MANIPULATION_REVERSAL');
  assert.ok(report.autoPlaybook.activeConceptIds.includes('TURTLE_SOUP'));
  assert.ok(report.autoPlaybook.activeConceptIds.includes('SSL'));
  assert.ok(report.autoPlaybook.action === 'AUTO_BUY' || report.autoPlaybook.action === 'AUTO_WAIT');
});

test('autoPlaybook never fires AUTO_BUY against locked BEARISH HTF bias even with lower sweep', () => {
  const candles: Candle[] = [];
  let p = 52000;
  for (let i = 0; i < 32; i += 1) {
    const step = i % 5 === 0 ? 120 : -280;
    const open = p;
    const close = p + step;
    candles.push(bar(i * 3600, open, Math.max(open, close) + 100, Math.min(open, close) - 100, close, 120));
    p = close;
  }
  const report = evaluateIctSmcSuite({
    candles,
    timeframe: '1h',
    currentPrice: p,
    newsBias: 'DOWN',
  });

  assert.equal(report.blocksCounterTrendUp, true);
  assert.notEqual(report.autoPlaybook.action, 'AUTO_BUY');
});
