import assert from 'node:assert/strict';
import test from 'node:test';
import type { Candle } from '../types/trading.ts';
import {
  computeSpreadPips,
  formatFeedBadgeInfo,
  getExnessBridgeTelemetry,
  getFreshExnessCandles,
  getFreshExnessTick,
  ingestExnessCandles,
  ingestExnessTick,
  isValidExnessWsUrl,
  mapFromExnessSymbol,
  mapToExnessSymbol,
  resetExnessBridgeStateForTesting,
  resolveExnessLookupSymbol,
  subscribeExnessTicks,
} from './exnessBridge.ts';
import { computeSmartForexPipPlan, getInstrumentPipSpec } from './forexRiskEngine.ts';
import { getGlobalMarketSession } from './marketSessions.ts';
import { analyzeMultiHorizons } from './multiHorizonBrain.ts';
import { computeWeightedTradeScore } from './tradingBrain.ts';

function makeSeries(count: number, start: number, step: number, baseTime: number, intervalSec: number): Candle[] {
  const out: Candle[] = [];
  let price = start;
  for (let i = 0; i < count; i += 1) {
    const open = price;
    const close = Number((price + step).toFixed(5));
    out.push({
      time: baseTime + i * intervalSec,
      open,
      high: Math.max(open, close) + Math.abs(step) * 0.4,
      low: Math.min(open, close) - Math.abs(step) * 0.4,
      close,
      volume: 100 + i,
    });
    price = close;
  }
  return out;
}

test('Exness symbol mapping covers Gold, FX majors, Crypto, and Indices bidirectionally', () => {
  assert.equal(mapToExnessSymbol('PAXGUSDT'), 'XAUUSDm');
  assert.equal(mapToExnessSymbol('EURUSDT'), 'EURUSDm');
  assert.equal(mapToExnessSymbol('BTCUSDT'), 'BTCUSDm');
  assert.equal(mapToExnessSymbol('US30'), 'US30m');
  assert.equal(mapToExnessSymbol('NAS100'), 'USTECm');

  assert.equal(mapFromExnessSymbol('XAUUSDm'), 'PAXGUSDT');
  assert.equal(mapFromExnessSymbol('EURUSDm'), 'EURUSDT');
  assert.equal(mapFromExnessSymbol('USTECm'), 'NASDAQ_OTC');
});

test('computeSpreadPips handles FX, JPY, Gold, and Indices accurately', () => {
  assert.equal(computeSpreadPips('EURUSDT', 1.1000, 1.10012), 1.2);
  assert.equal(computeSpreadPips('USDJPY', 150.00, 150.015), 1.5);
  assert.equal(computeSpreadPips('PAXGUSDT', 2650.0, 2650.25), 2.5);
  assert.equal(computeSpreadPips('US30', 43500.0, 43502.0), 2);
});

test('isValidExnessWsUrl accepts ws/wss URLs and rejects invalid protocols', () => {
  assert.equal(isValidExnessWsUrl('ws://localhost:8765'), true);
  assert.equal(isValidExnessWsUrl('wss://bridge.example.com/mt5'), true);
  assert.equal(isValidExnessWsUrl('http://localhost:8765'), false);
  assert.equal(isValidExnessWsUrl(''), false);
});

test('Exness tick ingest broadcasts to subscribers, reports EXNESS_MT5 telemetry, and expires cleanly', () => {
  resetExnessBridgeStateForTesting();
  const received: number[] = [];
  const unsub = subscribeExnessTicks('PAXGUSDT', (tick) => {
    received.push(tick.mid);
  });

  const now = Date.now();
  const ingested = ingestExnessTick({
    symbol: 'XAUUSDm',
    bid: 2650.0,
    ask: 2650.2,
    timeMs: now - 12,
    nowMs: now,
  });
  assert.ok(ingested);
  assert.equal(ingested.symbol, 'PAXGUSDT');
  assert.equal(ingested.exnessSymbol, 'XAUUSDm');
  assert.equal(ingested.spreadPips, 2);
  assert.equal(received.length, 1);

  const fresh = getFreshExnessTick('PAXGUSDT', now + 500);
  assert.ok(fresh);
  const telLive = getExnessBridgeTelemetry('PAXGUSDT', now + 500);
  assert.equal(telLive.feedSource, 'EXNESS_MT5');
  assert.equal(telLive.connected, true);

  // After TTL (>3500ms), bridge cleanly falls back
  const expired = getFreshExnessTick('PAXGUSDT', now + 5000);
  assert.equal(expired, null);
  const telFallback = getExnessBridgeTelemetry('PAXGUSDT', now + 5000);
  assert.equal(telFallback.feedSource, 'FALLBACK_STREAM');
  assert.equal(telFallback.connected, false);

  unsub();
  resetExnessBridgeStateForTesting();
});

test('analyzeMultiHorizons returns 4D/2D/1D/1H/30m/20m/15m/5m/1m badges, regime, and synthesized 20m context', () => {
  const baseT = Math.floor(Date.now() / 1000) - 400 * 300;
  const c5m = makeSeries(40, 1.1000, 0.0002, baseT, 300);
  const c1h = makeSeries(100, 1.0900, 0.0003, baseT, 3600);
  const c1d = makeSeries(10, 1.0700, 0.004, baseT, 86400);

  const report = analyzeMultiHorizons(
    { '5m': c5m, '1h': c1h, '1d': c1d },
    c5m,
    c5m[c5m.length - 1].close
  );
  assert.ok(report);
  assert.deepEqual(
    report.mtfBadges?.map((b) => b.label),
    ['4D', '2D', '1D', '1H', '30m', '20m', '15m', '5m', '1m']
  );
  assert.equal(report.macroBias, 'UP');
  assert.equal(report.executionBias, 'UP');
  assert.equal(report.marketRegime, 'TRENDING');
  assert.ok(typeof report.high4d === 'number' && typeof report.low4d === 'number');
});

test('marketSessions exposes PKT clock with seconds, session countdown, and Silver Bullet badge', () => {
  const ctx = getGlobalMarketSession(Date.UTC(2026, 4, 12, 14, 15, 33), 'EURUSDT');
  assert.match(ctx.pktClockWithSeconds ?? '', /\d{2}:\d{2}:\d{2} (AM|PM) PKT/);
  assert.ok(ctx.sessionRemainingLabel && ctx.sessionRemainingLabel.includes('left'));
  assert.equal(ctx.killZoneActive, true);
  assert.match(ctx.killZoneLabelEn ?? '', /NY AM/i);
});

test('forexRiskEngine supports US30/NAS100 indices and widens SL with live spread buffer', () => {
  assert.equal(getInstrumentPipSpec('US30', 43500).pipSize, 1.0);
  assert.equal(getInstrumentPipSpec('NAS100', 21000).pipSize, 1.0);
  assert.equal(getInstrumentPipSpec('USTEC', 21000).pipSize, 1.0);

  const noSpread = computeSmartForexPipPlan({
    symbol: 'EURUSDT',
    decimals: 5,
    timeframe: '5m',
    entryPrice: 1.1000,
    direction: 'UP',
    atr14: 0.0008,
    selectedLotSize: 0.1,
  });
  const withSpread = computeSmartForexPipPlan({
    symbol: 'EURUSDT',
    decimals: 5,
    timeframe: '5m',
    entryPrice: 1.1000,
    direction: 'UP',
    atr14: 0.0008,
    selectedLotSize: 0.1,
    liveSpreadPips: 2.0,
  });
  assert.ok(withSpread.slPips > noSpread.slPips);
  assert.equal(withSpread.spreadPipsUsed, 2.0);
});

test('computeWeightedTradeScore grades STRONG, VALID, SKIP and applies soft penalties', () => {
  const strong = computeWeightedTradeScore({
    trendMtfAligned: true,
    macroMatches: true,
    midTermMatches: true,
    atKeyZone: true,
    hasOrderBlockOrFvg: true,
    hasVwapSupport: true,
    hasPatternOrCandleConfirm: true,
    hasOrderflowConfirm: true,
    hasOscillatorConfirm: true,
    sessionRegime: 'OVERLAP_BREAKOUT',
    backtestWinRate: 68,
    backtestTotal: 12,
    memoryWinRate: 65,
  });
  assert.equal(strong.grade, 'STRONG');
  assert.ok(strong.score >= 75);
  assert.equal(strong.targetInstruction, 'TP2/TP3');

  const penalizedValid = computeWeightedTradeScore({
    trendMtfAligned: true,
    macroMatches: true,
    midTermMatches: true,
    atKeyZone: true,
    hasOrderBlockOrFvg: true,
    hasPatternOrCandleConfirm: true,
    hasOrderflowConfirm: true,
    sessionRegime: 'TREND_MOMENTUM',
    deadZonePenalty: true, // -15 soft penalty
  });
  assert.equal(penalizedValid.grade, 'VALID');
  assert.ok(penalizedValid.score >= 62 && penalizedValid.score <= 74);
  assert.equal(penalizedValid.breakdown.penalties, -15);

  const skip = computeWeightedTradeScore({
    trendMtfAligned: false,
    atKeyZone: false,
    hasPatternOrCandleConfirm: false,
    sessionRegime: 'LOW_LIQUIDITY',
  });
  assert.equal(skip.grade, 'SKIP');
  assert.ok(skip.score < 62);
});

test('formatFeedBadgeInfo renders clean browser-native labels with zero mandatory bridge requirement', () => {
  assert.deepEqual(formatFeedBadgeInfo('BINANCE_WS'), { label: 'BINANCE LIVE', tone: 'live' });
  assert.deepEqual(formatFeedBadgeInfo('BYBIT_WS'), { label: 'BYBIT LIVE', tone: 'live' });
  assert.deepEqual(formatFeedBadgeInfo('OKX_WS'), { label: 'OKX LIVE', tone: 'live' });
  assert.deepEqual(formatFeedBadgeInfo('SWISSQUOTE_BBO'), { label: 'SWISSQUOTE BBO', tone: 'live' });
  assert.deepEqual(formatFeedBadgeInfo('YAHOO_LIVE'), { label: 'LIVE MARKET', tone: 'live' });
  assert.deepEqual(formatFeedBadgeInfo('OTC_SYNC', { isOtc: true }), { label: 'OTC SYNC', tone: 'otc' });
  assert.deepEqual(formatFeedBadgeInfo('EXNESS_MT5', { exnessSymbol: 'XAUUSDm', compact: true }), {
    label: 'EXNESS XAUUSDm',
    tone: 'live',
  });
});

test('OTC symbols map cleanly onto live Exness MT5 ticks, subscriptions, candles, and expire to OTC_SYNC', () => {
  resetExnessBridgeStateForTesting();
  assert.equal(resolveExnessLookupSymbol('XAUUSD_OTC'), 'PAXGUSDT');
  assert.equal(resolveExnessLookupSymbol('BTCUSD_OTC'), 'BTCUSDT');
  assert.equal(resolveExnessLookupSymbol('EURUSD_OTC'), 'EURUSDT');

  const otcReceived: number[] = [];
  const unsub = subscribeExnessTicks('XAUUSD_OTC', (tick) => {
    otcReceived.push(tick.mid);
  });

  const now = Date.now();
  ingestExnessTick({
    symbol: 'XAUUSDm',
    bid: 3630.1,
    ask: 3630.3,
    timeMs: now - 10,
    nowMs: now,
  });
  assert.equal(otcReceived.length, 1);
  assert.equal(otcReceived[0], 3630.2);

  const fresh = getFreshExnessTick('XAUUSD_OTC', now + 400);
  assert.ok(fresh);
  assert.equal(fresh.exnessSymbol, 'XAUUSDm');

  const telLive = getExnessBridgeTelemetry('XAUUSD_OTC', now + 400);
  assert.equal(telLive.feedSource, 'EXNESS_MT5');
  assert.equal(telLive.exnessSymbol, 'XAUUSDm');
  assert.equal(telLive.connected, true);

  const telExpired = getExnessBridgeTelemetry('XAUUSD_OTC', now + 5000);
  assert.equal(telExpired.feedSource, 'OTC_SYNC');
  assert.equal(telExpired.exnessSymbol, 'XAUUSDm');
  assert.equal(telExpired.connected, false);

  const baseT = Math.floor(now / 1000) - 12 * 60;
  const bars = makeSeries(12, 48000, 10, baseT, 60);
  ingestExnessCandles('BTCUSDm', '1m', bars);
  const otcCandles = getFreshExnessCandles('BTCUSD_OTC', '1m', 20, now);
  assert.ok(otcCandles);
  assert.equal(otcCandles.length, 12);

  unsub();
  resetExnessBridgeStateForTesting();
});
