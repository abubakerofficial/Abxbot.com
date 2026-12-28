import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterRadarItemsForRegion,
  filterSymbolsForRegion,
  inferCountryFromTimezone,
  isSymbolAllowedInRegion,
  normalizeCountryToRegionCode,
  pickSafeRegionFallbackSymbol,
  resolveRegionProfile,
} from './regionFilter.ts';

test('Pakistan (PK) blocks BTCJPY, BTCTHB, BTCZAR, BTCXAG while keeping EURUSDT, PAXGUSDT, BTCUSDT, USDPKR', () => {
  assert.equal(isSymbolAllowedInRegion('BTCJPY', 'PK'), false);
  assert.equal(isSymbolAllowedInRegion('BTCTHB', 'PK'), false);
  assert.equal(isSymbolAllowedInRegion('BTCZAR', 'PK'), false);
  assert.equal(isSymbolAllowedInRegion('BTCXAG', 'PK'), false);
  assert.equal(isSymbolAllowedInRegion('EURUSDT', 'PK'), true);
  assert.equal(isSymbolAllowedInRegion('PAXGUSDT', 'PK'), true);
  assert.equal(isSymbolAllowedInRegion('BTCUSDT', 'PK'), true);
  assert.equal(isSymbolAllowedInRegion('USDPKR', 'PK'), true);
  assert.equal(pickSafeRegionFallbackSymbol('BTCJPY', 'PK'), 'PAXGUSDT');
});

test('Japan (JP) enables BTCJPY and JPY pairs while blocking Thailand/South Africa BTC crosses', () => {
  assert.equal(isSymbolAllowedInRegion('BTCJPY', 'JP'), true);
  assert.equal(isSymbolAllowedInRegion('USDJPY', 'JP'), true);
  assert.equal(isSymbolAllowedInRegion('JP225', 'JP'), true);
  assert.equal(isSymbolAllowedInRegion('BTCTHB', 'JP'), false);
  assert.equal(isSymbolAllowedInRegion('BTCZAR', 'JP'), false);
});

test('United Kingdom (GB/London) blocks retail Crypto CFDs while keeping GBP, Gold and UK100', () => {
  assert.equal(isSymbolAllowedInRegion('BTCUSDT', 'GB'), false);
  assert.equal(isSymbolAllowedInRegion('BTCJPY', 'GB'), false);
  assert.equal(isSymbolAllowedInRegion('ETHUSDT', 'GB'), false);
  assert.equal(isSymbolAllowedInRegion('GBPUSDT', 'GB'), true);
  assert.equal(isSymbolAllowedInRegion('UK100', 'GB'), true);
  assert.equal(isSymbolAllowedInRegion('PAXGUSDT', 'GB'), true);
  assert.equal(pickSafeRegionFallbackSymbol('BTCUSDT', 'GB'), 'GBPUSDT');
});

test('OTC symbols are never blocked by regional Forex rules', () => {
  assert.equal(isSymbolAllowedInRegion('EURUSD_OTC', 'GB'), true);
  assert.equal(isSymbolAllowedInRegion('USDPKR_OTC', 'US'), true);
  const filtered = filterRadarItemsForRegion(
    [
      { symbol: 'BTCJPY', isOtc: false },
      { symbol: 'EURUSDT', isOtc: false },
      { symbol: 'USDPKR_OTC', isOtc: true },
    ],
    'PK'
  );
  assert.deepEqual(
    filtered.map((item) => item.symbol),
    ['EURUSDT', 'USDPKR_OTC']
  );
});

test('European countries map to EU, Gulf countries map to AE, and timezones infer accurately', () => {
  assert.equal(normalizeCountryToRegionCode('DE'), 'EU');
  assert.equal(normalizeCountryToRegionCode('FR'), 'EU');
  assert.equal(normalizeCountryToRegionCode('SA'), 'AE');
  assert.equal(normalizeCountryToRegionCode('XX'), 'GLOBAL');
  assert.equal(inferCountryFromTimezone('Asia/Karachi'), 'PK');
  assert.equal(inferCountryFromTimezone('Europe/London'), 'GB');
  assert.equal(inferCountryFromTimezone('Asia/Tokyo'), 'JP');
  assert.equal(resolveRegionProfile('PK').code, 'PK');
  assert.deepEqual(filterSymbolsForRegion(['BTCJPY', 'EURUSDT'], 'PK'), ['EURUSDT']);
});
