import test from 'node:test';
import assert from 'node:assert/strict';
import { getMarketSessionStatus, isOtcOrCrypto24x7 } from './marketHours';

test('isOtcOrCrypto24x7 marks _OTC and spot Crypto markets open 24/7 while keeping Gold & Forex session-aware', () => {
  assert.equal(isOtcOrCrypto24x7('EURUSD_OTC'), true);
  assert.equal(isOtcOrCrypto24x7('XAUUSD_OTC'), true);
  assert.equal(isOtcOrCrypto24x7('BTCUSDT'), true);
  assert.equal(isOtcOrCrypto24x7('PAXGUSDT'), false);
  assert.equal(isOtcOrCrypto24x7('EURUSDT'), false);
});

test('getMarketSessionStatus automatically detects Market is Closed during daily CME/Exness Gold rollover break (17:00-18:00 NY) while Forex & BTC stay live', () => {
  // Thu Jan 15 2026 17:30 New York (EST = UTC-5 -> 22:30Z)
  const thuRolloverMs = Date.parse('2026-01-15T22:30:00Z');
  const goldStatus = getMarketSessionStatus('PAXGUSDT', thuRolloverMs);
  const silverStatus = getMarketSessionStatus('XAGUSD', thuRolloverMs);
  const fxStatus = getMarketSessionStatus('EURUSDT', thuRolloverMs);
  const btcStatus = getMarketSessionStatus('BTCUSDT', thuRolloverMs);
  const otcStatus = getMarketSessionStatus('XAUUSD_OTC', thuRolloverMs);

  assert.equal(goldStatus.isOpen, false);
  assert.equal(goldStatus.statusLabelEn, 'Market is Closed');
  assert.equal(goldStatus.statusLabelUr, 'مارکیٹ بند ہے');
  assert.match(goldStatus.reasonEn, /17:00–18:00 NY/);

  assert.equal(silverStatus.isOpen, false);
  assert.equal(fxStatus.isOpen, true);
  assert.equal(btcStatus.isOpen, true);
  assert.equal(otcStatus.isOpen, true);

  // 35 minutes later at 18:05 NY -> Gold & Silver reopen automatically
  const thuReopenMs = Date.parse('2026-01-15T23:05:00Z');
  assert.equal(getMarketSessionStatus('PAXGUSDT', thuReopenMs).isOpen, true);
  assert.equal(getMarketSessionStatus('XAGUSD', thuReopenMs).isOpen, true);
});

test('getMarketSessionStatus closes Forex & Gold on Saturday weekend while keeping Crypto and OTC 24/7 Live', () => {
  // Sat Jan 17 2026 12:00 NY (17:00Z)
  const satMs = Date.parse('2026-01-17T17:00:00Z');
  const fxClosed = getMarketSessionStatus('EURUSDT', satMs);
  const goldClosed = getMarketSessionStatus('PAXGUSDT', satMs);
  const stockClosed = getMarketSessionStatus('AAPL_OTC', satMs);
  const btcOpen = getMarketSessionStatus('BTCUSDT', satMs);

  assert.equal(fxClosed.isOpen, false);
  assert.equal(fxClosed.statusLabelEn, 'Market is Closed');
  assert.equal(goldClosed.isOpen, false);
  assert.equal(goldClosed.statusLabelEn, 'Market is Closed');
  assert.equal(stockClosed.isOpen, true);
  assert.equal(btcOpen.isOpen, true);
});

test('getMarketSessionStatus marks Metals closed if upstream interbank feed goes stale > 5 minutes', () => {
  const monOpenMs = Date.parse('2026-01-19T15:00:00Z'); // Mon 10:00 NY
  const fresh = getMarketSessionStatus('PAXGUSDT', monOpenMs, 400);
  const stale = getMarketSessionStatus('PAXGUSDT', monOpenMs, 420_000);

  assert.equal(fresh.isOpen, true);
  assert.equal(stale.isOpen, false);
  assert.equal(stale.statusLabelEn, 'Market is Closed');
});

test('getMarketSessionStatus treats unknown symbols, missing data, and BTCXAU on weekends as Market is Closed', () => {
  const monOpenMs = Date.parse('2026-01-19T15:00:00Z');
  const satMs = Date.parse('2026-01-17T17:00:00Z');

  const unknown = getMarketSessionStatus('MISSING_PAIR', monOpenMs);
  assert.equal(unknown.isOpen, false);
  assert.equal(unknown.statusLabelEn, 'Market is Closed');
  assert.equal(unknown.statusLabelUr, 'مارکیٹ بند ہے');

  const noData = getMarketSessionStatus('EURUSDT', monOpenMs, null, { hasData: false });
  assert.equal(noData.isOpen, false);
  assert.equal(noData.statusLabelEn, 'Market is Closed');

  const otcNoData = getMarketSessionStatus('EURUSD_OTC', monOpenMs, null, { hasData: false });
  assert.equal(otcNoData.isOpen, false);
  assert.equal(otcNoData.statusLabelEn, 'Market is Closed');

  const btcXauWeekend = getMarketSessionStatus('BTCXAU', satMs);
  assert.equal(btcXauWeekend.isOpen, false);
  assert.equal(btcXauWeekend.statusLabelEn, 'Market is Closed');
});

