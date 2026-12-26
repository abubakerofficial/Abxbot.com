import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildV05MarketIntel,
  formatShortPktTime,
  getCanonicalMarketBase,
  parseTimeframeToSeconds,
} from './v05MarketIntel.ts';

test('getCanonicalMarketBase collapses BTC/USD and BTC/USDT to the same base while separating OTC', () => {
  assert.equal(getCanonicalMarketBase('BTCUSDT'), 'BTCUSD');
  assert.equal(getCanonicalMarketBase('BTCUSDT_LIVE'), 'BTCUSD');
  assert.equal(getCanonicalMarketBase('BTC/USD'), 'BTCUSD');
  assert.equal(getCanonicalMarketBase('BTC/USDT'), 'BTCUSD');
  assert.equal(getCanonicalMarketBase('BTCUSD_OTC'), 'BTCUSD_OTC');
  assert.equal(getCanonicalMarketBase('PAXGUSDT'), 'XAUUSD');
  assert.equal(getCanonicalMarketBase('XAUUSD_OTC'), 'XAUUSD_OTC');
});

test('parseTimeframeToSeconds parses valid chart timeframes', () => {
  assert.equal(parseTimeframeToSeconds('15s', 60), 15);
  assert.equal(parseTimeframeToSeconds('1m', 60), 60);
  assert.equal(parseTimeframeToSeconds('15m', 60), 900);
  assert.equal(parseTimeframeToSeconds('1h', 60), 3600);
  assert.equal(parseTimeframeToSeconds('4h', 60), 14400);
  assert.equal(parseTimeframeToSeconds('1d', 60), 86400);
});

test('buildV05MarketIntel reports active trade entry/exit PKT windows and condition cleanly', () => {
  // 2026-01-12T10:15:00Z = 03:15:00 PM PKT (London active)
  const nowMs = Date.UTC(2026, 0, 12, 10, 15, 0);
  const intel = buildV05MarketIntel({
    assetName: 'BTC/USD',
    symbol: 'BTCUSDT',
    timeframe: '15m',
    expirySeconds: 900,
    nowMs,
    isOtc: false,
    isMarketOpen: true,
    livePattern: null,
    hasActiveTrade: true,
    activeDirection: 'DOWN',
    activeEntryPrice: 94250,
    activeEntryMs: nowMs,
    activeExpiryMs: nowMs + 900_000,
    activeStopLoss: 94600,
    activeTakeProfit: 93600,
    currentPrice: 94210,
  });

  assert.equal(intel.version, 'v0.5');
  assert.equal(intel.readinessState, 'TRADE_NOW');
  assert.equal(intel.readinessLabelEn, 'LIVE SELL ACTIVE');
  assert.equal(intel.timezoneTag, 'PKT (UTC+5)');
  assert.equal(intel.pktNowLabel, '03:15:00 PM PKT');
  assert.equal(intel.exitTimePkt, '03:30:00 PM PKT');
  assert.equal(intel.direction, 'DOWN');
  assert.equal(intel.entryPrice, 94250);
  assert.equal(intel.riskRewardLabel, '1:1.9');
  assert.match(intel.planSummaryEn, /Active SELL entered at 03:15:00 PM PKT/);
  assert.match(intel.planSummaryUr, /SELL انٹری/);
});

test('buildV05MarketIntel waits cleanly on closed market and computes next candle window', () => {
  const nowMs = Date.UTC(2026, 0, 10, 11, 22, 10);
  const intel = buildV05MarketIntel({
    assetName: 'EUR/USD',
    symbol: 'EURUSDT',
    timeframe: '15m',
    expirySeconds: 900,
    nowMs,
    isOtc: false,
    isMarketOpen: false,
    livePattern: null,
  });

  assert.equal(intel.readinessState, 'MARKET_CLOSED');
  assert.equal(intel.readinessLabelEn, 'MARKET CLOSED');
  assert.equal(formatShortPktTime(nowMs), '04:22:10 PM');
  assert.equal(intel.nextWindowPkt, '04:30:00 PM PKT');
  assert.ok(intel.nextWindowCountdownSec > 0 && intel.nextWindowCountdownSec <= 900);
});
