import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_OTC_SYMBOLS,
  filterOtcOnlyRadarItems,
  filterRadarItemsByMode,
  isCryptoOtcSymbol,
  isOtcSymbol,
  resolveOtcPairSymbol,
  sortRadarItemsOtcFirst,
  type PairRadarItem,
} from './pairRadar';

test('ALL_OTC_SYMBOLS contains strictly the 40 Quotex OTC Currency pairs from user screenshots', () => {
  assert.equal(ALL_OTC_SYMBOLS.length, 40);
  // Explicitly removed OTC pairs must be absent
  assert.equal(ALL_OTC_SYMBOLS.includes('XAUUSD_OTC'), false);
  assert.equal(ALL_OTC_SYMBOLS.includes('BTCUSD_OTC'), false);
  assert.equal(ALL_OTC_SYMBOLS.includes('BTCXAU_OTC'), false);
  assert.equal(ALL_OTC_SYMBOLS.includes('ETHUSD_OTC'), false);
  assert.equal(ALL_OTC_SYMBOLS.includes('SOLUSD_OTC'), false);
  assert.equal(ALL_OTC_SYMBOLS.includes('META_OTC'), false);
  assert.equal(ALL_OTC_SYMBOLS.includes('USDTRY_OTC'), false);
  assert.equal(ALL_OTC_SYMBOLS.includes('USDZAR_OTC'), false);
  assert.equal(ALL_OTC_SYMBOLS.includes('USCRUDE_OTC'), false);
  assert.equal(ALL_OTC_SYMBOLS.includes('NASDAQ_OTC'), false);
  // Screenshot pairs must be present
  assert.equal(ALL_OTC_SYMBOLS.includes('AUDUSD_OTC'), true);
  assert.equal(ALL_OTC_SYMBOLS.includes('USDDZD_OTC'), true);
  assert.equal(ALL_OTC_SYMBOLS.includes('USDPHP_OTC'), true);
  assert.equal(ALL_OTC_SYMBOLS.includes('CADJPY_OTC'), true);
  assert.equal(ALL_OTC_SYMBOLS.includes('USDPKR_OTC'), true);
  assert.equal(isCryptoOtcSymbol('EURUSD_OTC'), false);
  assert.equal(isOtcSymbol('EURUSD_OTC'), true);
  assert.equal(isOtcSymbol('USDPKR_OTC'), true);
  assert.equal(isOtcSymbol('BTCUSDT'), false);
});

test('resolveOtcPairSymbol maps valid forex pairs to Quotex OTC currency pairs and falls back to EURUSD_OTC for removed assets', () => {
  assert.equal(resolveOtcPairSymbol('EURUSDT'), 'EURUSD_OTC');
  assert.equal(resolveOtcPairSymbol('GBPUSDT'), 'GBPUSD_OTC');
  assert.equal(resolveOtcPairSymbol('BTCUSDT'), 'EURUSD_OTC');
  assert.equal(resolveOtcPairSymbol('SOLUSDT'), 'EURUSD_OTC');
  assert.equal(resolveOtcPairSymbol('PAXGUSDT'), 'EURUSD_OTC');
  assert.equal(resolveOtcPairSymbol('BTCXAU'), 'EURUSD_OTC');
  assert.equal(resolveOtcPairSymbol('AUDUSDT'), 'AUDUSD_OTC');
  assert.equal(resolveOtcPairSymbol('USDPKR_OTC'), 'USDPKR_OTC');
});

test('sortRadarItemsOtcFirst and filterOtcOnlyRadarItems keep OTC markets strictly separated when enabled', () => {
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

  const otcOnly = filterOtcOnlyRadarItems(ranked);
  assert.equal(otcOnly.length, 2);
  assert.equal(otcOnly.every((item) => item.isOtc), true);
  assert.equal(otcOnly.some((item) => item.symbol === 'BTCUSDT'), false);
});

test('filterRadarItemsByMode in forex mode separates Gold (PAXGUSDT) & BTC/USD cleanly and excludes combined BTCXAU', () => {
  const mkItem = (symbol: string, displayName: string, confidence = 65): PairRadarItem => ({
    symbol,
    displayName,
    payout: 0.89,
    isOtc: false,
    isForex: true,
    direction: 'SKIP',
    confirmed: false,
    confidence,
    checksPassed: 3,
    totalChecks: 7,
    htfTrend: 'SIDEWAYS',
    price: 100,
    decimals: 2,
    upcomingStatus: 'WAIT',
  });
  const forexRanked = filterRadarItemsByMode(
    [
      mkItem('USDJPY', 'USD/JPY', 70),
      mkItem('BTCXAU', 'BTC/Gold', 68),
      mkItem('BTCUSDT', 'BTC/USD', 69),
      mkItem('PAXGUSDT', 'XAU/USD (Gold)', 66),
    ],
    'forex'
  );
  assert.deepEqual(
    forexRanked.map((i) => i.symbol),
    ['PAXGUSDT', 'BTCUSDT', 'USDJPY']
  );
});

test('ALL_FOREX_SYMBOLS includes Bitcoin (BTCUSDT, BTCUSDT_LIVE) and Gold (PAXGUSDT) for live Forex radar scans', async () => {
  const { ALL_FOREX_SYMBOLS } = await import('./pairRadar');
  const { getAssetBySymbol } = await import('../data/assets');
  const { isOtcOrCrypto24x7 } = await import('./marketHours');
  assert.ok(ALL_FOREX_SYMBOLS.includes('BTCUSDT'));
  assert.ok(ALL_FOREX_SYMBOLS.includes('BTCUSDT_LIVE'));
  assert.equal(getAssetBySymbol('BTCUSDT_LIVE').displayName, 'BTC/USDT');
  assert.equal(getAssetBySymbol('BTCUSDT_LIVE').binanceSymbol, 'BTCUSDT');
  assert.equal(isOtcOrCrypto24x7('BTCUSDT_LIVE'), true);
  assert.ok(ALL_FOREX_SYMBOLS.includes('PAXGUSDT'));
  assert.ok(ALL_FOREX_SYMBOLS.includes('EURUSDT'));
});

test('sortRadarItemsOtcFirst always ranks closed markets below open WAIT pairs', () => {
  const closedOtc: PairRadarItem = {
    symbol: 'EURUSD_OTC',
    displayName: 'EUR/USD (OTC)',
    payout: 0.92,
    isOtc: true,
    direction: 'SKIP',
    confirmed: false,
    confidence: 0,
    checksPassed: 0,
    totalChecks: 5,
    htfTrend: 'SIDEWAYS',
    price: 0,
    decimals: 5,
    upcomingStatus: 'WAIT',
    isClosed: true,
  };
  const openWaitForex: PairRadarItem = {
    symbol: 'USDJPY',
    displayName: 'USD/JPY',
    payout: 0.87,
    isOtc: false,
    isForex: true,
    direction: 'SKIP',
    confirmed: false,
    confidence: 45,
    checksPassed: 1,
    totalChecks: 6,
    htfTrend: 'SIDEWAYS',
    price: 155.1,
    decimals: 3,
    upcomingStatus: 'WAIT',
    isClosed: false,
  };
  const ranked = sortRadarItemsOtcFirst([closedOtc, openWaitForex]);
  assert.equal(ranked[0].symbol, 'USDJPY');
  assert.equal(ranked[1].symbol, 'EURUSD_OTC');
});




