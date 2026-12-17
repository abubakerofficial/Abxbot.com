import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_OTC_SYMBOLS,
  isCryptoOtcSymbol,
  isOtcSymbol,
  sortRadarItemsOtcFirst,
  type PairRadarItem,
} from './pairRadar';

test('ALL_OTC_SYMBOLS covers Crypto OTC, Forex OTC, Commodity OTC, and Stock/Index OTC markets', () => {
  assert.ok(ALL_OTC_SYMBOLS.length >= 55);
  assert.equal(isOtcSymbol('BTCUSD_OTC'), true);
  assert.equal(isCryptoOtcSymbol('BTCUSD_OTC'), true);
  assert.equal(isCryptoOtcSymbol('ETHUSD_OTC'), true);
  assert.equal(isCryptoOtcSymbol('SOLUSD_OTC'), true);
  assert.equal(isCryptoOtcSymbol('EURUSD_OTC'), false);
  assert.equal(isOtcSymbol('EURUSD_OTC'), true);
  assert.equal(isOtcSymbol('USDPKR_OTC'), true);
  assert.equal(isOtcSymbol('USCRUDE_OTC'), true);
  assert.equal(isOtcSymbol('NASDAQ_OTC'), true);
  assert.equal(isOtcSymbol('BTCUSDT'), false);
});

test('sortRadarItemsOtcFirst surfaces confirmed OTC setups ahead of real market and incoming setups', () => {
  const sample: PairRadarItem[] = [
    {
      symbol: 'BTCUSDT',
      displayName: 'BTC/USD',
      payout: 0.91,
      isOtc: false,
      direction: 'UP',
      confirmed: true,
      confidence: 92,
      checksPassed: 7,
      totalChecks: 8,
      htfTrend: 'UPTREND',
      price: 94000,
      decimals: 2,
      upcomingStatus: 'READY',
    },
    {
      symbol: 'EURUSD_OTC',
      displayName: 'EUR/USD (OTC)',
      payout: 0.91,
      isOtc: true,
      direction: 'DOWN',
      confirmed: true,
      confidence: 84,
      checksPassed: 6,
      totalChecks: 8,
      htfTrend: 'DOWNTREND',
      price: 1.0842,
      decimals: 5,
      upcomingStatus: 'READY',
    },
    {
      symbol: 'USDPKR_OTC',
      displayName: 'USD/PKR (OTC)',
      payout: 0.92,
      isOtc: true,
      direction: 'SKIP',
      confirmed: false,
      confidence: 65,
      checksPassed: 5,
      totalChecks: 8,
      htfTrend: 'UPTREND',
      price: 278.5,
      decimals: 2,
      upcomingStatus: 'INCOMING',
    },
  ];

  const ranked = sortRadarItemsOtcFirst(sample);
  assert.equal(ranked[0].symbol, 'EURUSD_OTC');
  assert.equal(ranked[1].symbol, 'BTCUSDT');
  assert.equal(ranked[2].symbol, 'USDPKR_OTC');
});
