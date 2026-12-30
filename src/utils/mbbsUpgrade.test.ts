import test from 'node:test';
import assert from 'node:assert/strict';
import { TRADING_BOOKS } from '../data/tradingBooks';
import { parseForexFactoryCalendar } from './marketIntelligence';
import { evaluateLivePattern } from './patternEngine';
import type { TechnicalSummary } from '../types/trading';

function makeBullTech(): TechnicalSummary {
  return {
    currentPrice: 1.0845,
    priceChangePct: 0.25,
    rsi14: 54,
    ema9: 1.0842,
    ema21: 1.0836,
    ema50: 1.0825,
    macdLine: 0.0003,
    macdSignal: 0.0001,
    macdHistogram: 0.0002,
    bollingerUpper: 1.0865,
    bollingerMiddle: 1.084,
    bollingerLower: 1.0815,
    stochasticK: 62,
    stochasticD: 54,
    supportLevel: 1.082,
    resistanceLevel: 1.087,
    atr14: 0.0012,
    trend: 'UPTREND',
    structureBias: 'BULLISH',
    patterns: [
      {
        name: 'Bullish Engulfing',
        nameUr: 'بلش اینگلفنگ',
        bias: 'BULLISH',
        bookReference: 'Steve Nison',
        strength: 84,
      },
    ],
  };
}

test('TRADING_BOOKS library contains all 43 institutional MBBS books with unique IDs', () => {
  assert.equal(TRADING_BOOKS.length, 43);
  const uniqueIds = new Set(TRADING_BOOKS.map((b) => b.id));
  assert.equal(uniqueIds.size, 43);
  assert.ok(TRADING_BOOKS.some((b) => b.id === 'donnelly-alpha-trader'));
  assert.ok(TRADING_BOOKS.some((b) => b.id === 'chan-quantitative'));
  assert.ok(TRADING_BOOKS.some((b) => b.id === 'oneil-canslim'));
  assert.ok(TRADING_BOOKS.some((b) => b.id === 'hougaard-best-loser-wins'));
  assert.ok(TRADING_BOOKS.some((b) => b.id === 'seiden-supply-demand'));
});

test('parseForexFactoryCalendar strictly ignores past news and focuses only on upcoming events', () => {
  const nowMs = Date.UTC(2026, 11, 21, 13, 0, 0);
  const pastIso = new Date(nowMs - 45 * 60_000).toISOString();
  const futureIso = new Date(nowMs + 40 * 60_000).toISOString();

  const parsed = parseForexFactoryCalendar(
    [
      {
        title: 'Old Passed CPI Release',
        country: 'USD',
        date: pastIso,
        impact: 'High',
        forecast: '3.5%',
        previous: '2.9%',
      },
      {
        title: 'Upcoming ISM Manufacturing PMI',
        country: 'USD',
        date: futureIso,
        impact: 'High',
        forecast: '48.2',
        previous: '50.1',
      },
    ],
    'EURUSDT',
    'EUR/USD',
    nowMs
  );

  assert.equal(parsed.events.length, 1, 'past news from 45m ago must be ignored');
  assert.equal(parsed.events[0].title, 'Upcoming ISM Manufacturing PMI');
  assert.equal(parsed.nextHighImpactEvent?.title, 'Upcoming ISM Manufacturing PMI');
  assert.equal(parsed.calendarBias, 'UP', 'upcoming weaker USD forecast should bias EUR/USD UP');
});

test('evaluateLivePattern populates 13-item filterAudit (including 1m-1H chain) and isolates OTC AUTO-OFF flags', () => {
  const forexRes = evaluateLivePattern(makeBullTech(), 'EUR/USD', '5m', [], 300, [], [], 'UPTREND', null, null, Date.now(), undefined, {
    operatingMode: 'forex',
  });
  assert.ok(forexRes?.filterAudit && forexRes.filterAudit.length === 13);
  const fxNews = forexRes.filterAudit.find((f) => f.id === 'news');
  assert.equal(fxNews?.status, 'PASS');
  const fxChain = forexRes.filterAudit.find((f) => f.id === 'chain-1m-1h');
  assert.ok(fxChain, 'Expected chain-1m-1h entry in filterAudit');

  const otcRes = evaluateLivePattern(makeBullTech(), 'EUR/USD (OTC)', '5m', [], 300, [], [], 'UPTREND', null, null, Date.now(), undefined, {
    operatingMode: 'otc',
  });
  assert.ok(otcRes?.filterAudit && otcRes.filterAudit.length === 13);
  const otcNews = otcRes.filterAudit.find((f) => f.id === 'news');
  const otcMulti = otcRes.filterAudit.find((f) => f.id === 'multisource');
  const otcSpread = otcRes.filterAudit.find((f) => f.id === 'spread');
  assert.equal(otcNews?.status, 'OFF');
  assert.equal(otcMulti?.status, 'OFF');
  assert.equal(otcSpread?.status, 'OFF');
});

test('parseForexFactoryCalendar targets just-released news using ACTUAL vs FORECAST surprise and plans tomorrow news', () => {
  const nowMs = Date.UTC(2026, 11, 21, 13, 35, 0);
  const justReleasedIso = new Date(nowMs - 5 * 60_000).toISOString();
  const tomorrowIso = new Date(nowMs + 18 * 3600_000).toISOString();

  // Case 1: Just-released USD CPI came BELOW forecast (actual 2.8% vs forecast 3.2%) => weaker USD => EUR/USD UP!
  const live = parseForexFactoryCalendar(
    [
      {
        title: 'CPI m/m',
        country: 'USD',
        date: justReleasedIso,
        impact: 'High',
        actual: '2.8%',
        forecast: '3.2%',
        previous: '3.1%',
      },
    ],
    'EURUSDT',
    'EUR/USD',
    nowMs
  );
  assert.equal(live.newsFreezeActive, false, 'released news should switch to LIVE_TARGET instead of blind freeze');
  assert.equal(live.newsTarget.mode, 'LIVE_TARGET');
  assert.equal(live.newsTarget.direction, 'UP');
  assert.ok(live.newsTarget.confidenceBoost >= 20);
  assert.match(live.newsTarget.headlineEn, /LIVE NEWS TARGET UP/i);

  // Case 2: Tomorrow High-Impact NFP stronger USD forecast => EUR/USD DOWN target plan
  const tomorrow = parseForexFactoryCalendar(
    [
      {
        title: 'Non-Farm Employment Change',
        country: 'USD',
        date: tomorrowIso,
        impact: 'High',
        forecast: '260K',
        previous: '180K',
      },
    ],
    'EURUSDT',
    'EUR/USD',
    nowMs
  );
  assert.equal(tomorrow.newsFreezeActive, false);
  assert.equal(tomorrow.newsTarget.mode, 'UPCOMING_TARGET');
  assert.equal(tomorrow.newsTarget.direction, 'DOWN');
  assert.match(tomorrow.newsTarget.headlineEn, /TOMORROW\/UPCOMING NEWS TARGET DOWN/i);
});

test('buildVoiceAnnouncement announces Well, start trade now! on locked ENTRY in EN and UR', async () => {
  const { buildVoiceAnnouncement } = await import('./pipWidget');
  const enFx = buildVoiceAnnouncement({
    event: 'ENTRY',
    assetName: 'EUR/USD',
    direction: 'UP',
    confidence: 88,
    expiryLabel: '5m',
    marketMode: 'forex',
    lang: 'en',
  });
  const urOtc = buildVoiceAnnouncement({
    event: 'ENTRY',
    assetName: 'EUR/USD (OTC)',
    direction: 'DOWN',
    confidence: 85,
    expiryLabel: '5m',
    marketMode: 'otc',
    lang: 'ur',
  });
  assert.match(enFx, /Well, start trade now!/i);
  assert.match(urOtc, /Well, start trade now!/i);
});

test('BOOK_EXECUTION_MODULE_MAP maps all 43/43 TRADING_BOOKS to executable TypeScript modules', async () => {
  const { BOOK_EXECUTION_MODULE_MAP } = await import('./fortyBookEngine');
  assert.equal(Object.keys(BOOK_EXECUTION_MODULE_MAP).length, 43);
  assert.ok(TRADING_BOOKS.some((b) => b.id === 'lo-adaptive-markets'));
  assert.ok(TRADING_BOOKS.some((b) => b.id === 'peterson-investors-brain'));
  for (const book of TRADING_BOOKS) {
    assert.ok(
      BOOK_EXECUTION_MODULE_MAP[book.id] && BOOK_EXECUTION_MODULE_MAP[book.id].length > 5,
      `Missing executable module mapping for book id "${book.id}"`
    );
  }
});

test('evaluateFortyBookKnowledge detects Kangaroo Tail, Z-Score mean reversion, and Horizon-Volatility Fit', async () => {
  const { evaluateFortyBookKnowledge } = await import('./fortyBookEngine');
  const tech = makeBullTech();

  // Build 22 synthetic candles where prev bar is a huge bullish Kangaroo Tail below prior 6 lows
  const candles = Array.from({ length: 22 }, (_, i) => {
    const base = 1.084 + (i % 2 === 0 ? 0.0002 : -0.0002);
    return {
      time: 1700000000 + i * 300,
      open: base,
      high: base + 0.0005,
      low: base - 0.0005,
      close: base + 0.0001,
      volume: 100,
    };
  });
  // Bar 20 (prev closed): deep rejection wick below prior 6 lows, closing back inside
  candles[20] = {
    time: 1700000000 + 20 * 300,
    open: 1.0842,
    high: 1.0846,
    low: 1.0815, // huge lower wick
    close: 1.0844,
    volume: 240,
  };
  // Bar 21 (current): turns up sharply after extreme low
  candles[21] = {
    time: 1700000000 + 21 * 300,
    open: 1.0844,
    high: 1.0852,
    low: 1.0843,
    close: 1.0850,
    volume: 220,
  };

  const report = evaluateFortyBookKnowledge({
    candles,
    technical: tech,
    timeframe: '5m',
    expirySeconds: 300,
    isCandidateUp: true,
  });

  assert.equal(report.totalLibraryBooks, 43);
  assert.equal(report.mappedBooksCount, 43);
  assert.equal(report.checks.length, 10);
  const kangaroo = report.checks.find((c) => c.bookId === 'nekritin-naked-forex');
  assert.equal(kangaroo?.status, 'PASS');
  assert.equal(kangaroo?.bias, 'UP');
  const horizon = report.checks.find((c) => c.bookId === 'schwager-new-wizards');
  assert.equal(horizon?.status, 'PASS');

  // Extreme Z-Score DOWN reversion test: last bar spikes far above mean then turns red
  const zCandles = Array.from({ length: 22 }, (_, i) => ({
    time: 1700000000 + i * 300,
    open: 1.084,
    high: 1.0843,
    low: 1.0837,
    close: 1.084 + (i % 2 === 0 ? 0.0001 : -0.0001),
    volume: 100,
  }));
  zCandles[21] = {
    time: 1700000000 + 21 * 300,
    open: 1.0865,
    high: 1.0866,
    low: 1.0859,
    close: 1.0860, // red close well above mean (+Z >= 1.9)
    volume: 120,
  };
  const zReport = evaluateFortyBookKnowledge({
    candles: zCandles,
    technical: tech,
    timeframe: '5m',
    expirySeconds: 300,
    isCandidateUp: false,
  });
  const zCheck = zReport.checks.find((c) => c.bookId === 'chan-quantitative');
  assert.equal(zCheck?.status, 'PASS');
  assert.equal(zCheck?.bias, 'DOWN');

  // Dead flat volatility guard for New Market Wizards
  const flatCandles = Array.from({ length: 22 }, (_, i) => ({
    time: 1700000000 + i * 300,
    open: 1.084,
    high: 1.08401,
    low: 1.08399,
    close: 1.084,
    volume: 10,
  }));
  const flatReport = evaluateFortyBookKnowledge({
    candles: flatCandles,
    technical: tech,
    timeframe: '5m',
    expirySeconds: 300,
    isCandidateUp: true,
  });
  const flatCheck = flatReport.checks.find((c) => c.bookId === 'schwager-new-wizards');
  assert.equal(flatCheck?.status, 'BLOCK');
  assert.ok(flatReport.vetoReasonEn && flatReport.vetoReasonEn.length > 10);

  // Confirm evaluateLivePattern attaches fortyBookAudit with mappedBooksCount === 40
  const readout = evaluateLivePattern(
    tech,
    'EUR/USD',
    '5m',
    [],
    300,
    [],
    candles,
    'UPTREND',
    null,
    null,
    Date.now(),
    undefined,
    { operatingMode: 'forex' }
  );
  assert.equal(readout?.fortyBookAudit?.mappedBooksCount, 43);
  assert.equal(readout?.fortyBookAudit?.checks.length, 10);
  assert.equal(readout?.samSeiden?.bookNumber, 41);
});

test('All Exness pairs from user screenshots exist in QUOTEX_ASSETS with proper Exness mapping & 24/7 Gold support', async () => {
  const { QUOTEX_ASSETS } = await import('../data/assets');
  const { mapToExnessSymbol } = await import('./exnessBridge');
  const { getMarketSessionStatus } = await import('./marketHours');

  const requiredSymbols = [
    'BTCUSDT',
    'BTCUSDT_LIVE',
    'ETHUSDT',
    'ETHBTC',
    'BTCJPY',
    'BTCTHB',
    'BTCXAG',
    'BTCXAU',
    'BTCZAR',
    'PAXGUSDT',
    'XAUUSD247',
    'XAGUSD',
    'XAUAUD',
    'XAUGBP',
    'XAUEUR',
    'XAGEUR',
    'XAGGBP',
    'XAGAUD',
    'XPTUSD',
    'XPDUSD',
    'XCUUSD',
    'XNIUSD',
    'XPBUSD',
    'XALUSD',
    'XZNUSD',
    'USCRUDE',
    'USDJPY',
    'EURUSDT',
    'USTEC',
    'US30',
    'US500',
    'DE30',
    'UK100',
    'JP225',
  ];
  const symSet = new Set(QUOTEX_ASSETS.map((a) => a.symbol));
  for (const sym of requiredSymbols) {
    assert.ok(symSet.has(sym), `Missing Exness pair ${sym} in QUOTEX_ASSETS`);
    assert.ok(mapToExnessSymbol(sym).endsWith('m'), `Exness mapping missing for ${sym}`);
  }

  // XAUUSD247 must remain OPEN even on Saturday afternoon!
  const saturdayMs = Date.UTC(2026, 11, 19, 15, 0, 0);
  const gold247Status = getMarketSessionStatus('XAUUSD247', saturdayMs);
  assert.equal(gold247Status.isOpen, true);
  assert.equal(gold247Status.marketType, '24/7');

  // USTEC global index should be OPEN on weekday overnight (24/5 CFD hours)
  const monEarlyNyMs = Date.UTC(2026, 11, 21, 9, 0, 0); // Mon 04:00 NY
  const ustecStatus = getMarketSessionStatus('USTEC', monEarlyNyMs);
  assert.equal(ustecStatus.isOpen, true);
});

test('getGlobalMarketSession returns all 6 world session statuses and detects Tokyo + London overlap accurately', async () => {
  const { getGlobalMarketSession } = await import('./marketSessions');
  // Wed 08:00 UTC = 1:00 PM PKT -> Tokyo (5AM-2PM PKT) AND London (12PM-9PM PKT) are BOTH open!
  const overlapTkyLdnMs = Date.UTC(2026, 11, 23, 8, 0, 0);
  const session = getGlobalMarketSession(overlapTkyLdnMs, 'EURUSDT');
  assert.ok(session.allSessions && session.allSessions.length === 6);
  assert.ok(session.activeHubs.includes('Tokyo'));
  assert.ok(session.activeHubs.includes('London'));
  assert.equal(session.allSessions.find((s) => s.code === 'TKY')?.isOpen, true);
  assert.equal(session.allSessions.find((s) => s.code === 'LDN')?.isOpen, true);
  assert.equal(session.allSessions.find((s) => s.code === 'NY')?.isOpen, false);
  assert.equal(session.allSessions.find((s) => s.code === 'CRYPTO')?.isOpen, true);
  assert.equal(session.allSessions.find((s) => s.code === 'OTC')?.isOpen, true);
});

test('tradeCycle verification delay is responsive (<= 1.5s)', async () => {
  const { GET_READY_VERIFY_MS } = await import('./tradeCycle');
  assert.ok(GET_READY_VERIFY_MS <= 1500);
});

test('getVipPriorityTier classifies real Forex Gold and BTC pairs and excludes removed OTC Gold/BTC', async () => {
  const { getVipPriorityTier } = await import('./pairRadar');
  assert.equal(getVipPriorityTier('PAXGUSDT'), 'GOLD');
  assert.equal(getVipPriorityTier('XAUUSD247'), 'GOLD');
  assert.equal(getVipPriorityTier('XAUUSD_OTC'), null);
  assert.equal(getVipPriorityTier('XAUEUR'), 'GOLD');
  assert.equal(getVipPriorityTier('BTCUSDT'), 'BTC');
  assert.equal(getVipPriorityTier('BTCUSD_OTC'), null);
  assert.equal(getVipPriorityTier('BTCJPY'), 'BTC');
  assert.equal(getVipPriorityTier('EURUSDT'), null);
  assert.equal(getVipPriorityTier('GBPUSD_OTC'), null);
});

test('sortRadarItemsForexPriority and sortRadarItemsOtcFirst always place confirmed Gold/BTC above non-VIP pairs', async () => {
  const { sortRadarItemsForexPriority, sortRadarItemsOtcFirst } = await import('./pairRadar');
  const base = {
    payout: 88,
    checksPassed: 4,
    totalChecks: 5,
    htfTrend: 'UPTREND' as const,
    price: 1.08,
    decimals: 5,
    isClosed: false,
  };
  const items = [
    { ...base, symbol: 'EURUSDT', displayName: 'EUR/USD', isOtc: false, isForex: true, direction: 'UP' as const, confirmed: true, confidence: 92 },
    { ...base, symbol: 'GBPUSD_OTC', displayName: 'GBP/USD (OTC)', isOtc: true, isForex: false, direction: 'UP' as const, confirmed: true, confidence: 95 },
    { ...base, symbol: 'BTCUSDT', displayName: 'BTC/USD', isOtc: false, isForex: true, direction: 'DOWN' as const, confirmed: true, confidence: 76 },
    { ...base, symbol: 'PAXGUSDT', displayName: 'GOLD (XAU/USD)', isOtc: false, isForex: true, direction: 'UP' as const, confirmed: true, confidence: 74 },
  ];

  const fxSorted = sortRadarItemsForexPriority(items.filter((i) => !i.isOtc));
  assert.equal(fxSorted[0].symbol, 'PAXGUSDT');
  assert.equal(fxSorted[1].symbol, 'BTCUSDT');
  assert.equal(fxSorted[2].symbol, 'EURUSDT');

  const otcSorted = sortRadarItemsOtcFirst(items);
  assert.equal(otcSorted[0].symbol, 'PAXGUSDT');
  assert.equal(otcSorted[1].symbol, 'BTCUSDT');
  assert.equal(otcSorted[2].symbol, 'GBPUSD_OTC');
});

test('buildPickupAlertCopy generates urgent Urdu and English pickup messages naming GOLD/BTC/USDT', async () => {
  const { buildPickupAlertCopy } = await import('./mobileAlerts');
  const goldUr = buildPickupAlertCopy({
    assetName: 'XAU/USD',
    direction: 'UP',
    confidence: 82,
    lang: 'ur',
    vipTier: 'GOLD',
  });
  assert.match(goldUr.title, /گولڈ/);
  assert.match(goldUr.body, /اٹھا لو/);

  const btcEn = buildPickupAlertCopy({
    assetName: 'BTC/USD',
    direction: 'DOWN',
    confidence: 79,
    lang: 'en',
    vipTier: 'BTC',
  });
  assert.match(btcEn.title, /VIP PRIORITY: BTC/i);
  assert.match(btcEn.body, /Pick it up now/i);

  const usdtUr = buildPickupAlertCopy({
    assetName: 'EURUSDT',
    direction: 'UP',
    confidence: 75,
    lang: 'ur',
    vipTier: null,
  });
  assert.match(usdtUr.title, /EURUSDT/);
  assert.match(usdtUr.body, /اٹھا لو/);
});

test('lockGeminiSignalCycle enforces tightened accuracy threshold (rejects weak score 60, accepts strong score 74)', async () => {
  const { createInitialTradeCycle, lockGeminiSignalCycle } = await import('./tradeCycle');
  const init = createInitialTradeCycle('EUR/USD', 300, 1000, 'forex');
  const weakSig = {
    id: 'test-sig-1',
    asset: 'EUR/USD',
    timeframe: '5m',
    sourceMode: 'live-chart' as const,
    signal: 'UP' as const,
    confidence: 72,
    shouldTrade: true,
    suggestedExpiry: '5m',
    patternDetected: 'Test Setup',
    shortVerdictEn: 'UP',
    shortVerdictUr: 'اپ',
    summaryEn: 'Weak test setup',
    summaryUr: 'کمزور ٹیسٹ',
    experienceNote: 'None',
    riskWarning: 'None',
    weightedScore: 60,
    timestamp: 1000,
  };
  const rejected = lockGeminiSignalCycle(init, weakSig, 1.08, 300, 1000, 1000);
  assert.equal(rejected.phase, 'WAITING');

  const strongSig = { ...weakSig, weightedScore: 74, confidence: 82 };
  const accepted = lockGeminiSignalCycle(init, strongSig, 1.08, 300, 1000, 1000);
  assert.equal(accepted.phase, 'LOCKED');
});

test('alignCandlesToBrokerSpot preserves exact wick height via additive shift on Gold and Silver', async () => {
  const { alignCandlesToBrokerSpot } = await import('./marketFeed');
  const bars = [
    { time: 1000, open: 42.100, high: 42.200, low: 42.050, close: 42.150, volume: 100 },
    { time: 1900, open: 42.150, high: 42.170, low: 42.110, close: 42.120, volume: 80 },
  ];
  const aligned = alignCandlesToBrokerSpot(bars, 42.049, 3);
  assert.equal(aligned[1].close, 42.049);
  // Exact wick range preserved: 42.200 - 42.050 = 0.150
  assert.ok(Math.abs((aligned[0].high - aligned[0].low) - 0.150) < 0.0005);
  assert.ok(Math.abs((aligned[1].high - aligned[1].low) - 0.060) < 0.0005);
});

test('marketFeed supports 20m and 30m intervals with exact step seconds', async () => {
  const { ALLOWED_INTERVALS, getIntervalStepSeconds } = await import('./marketFeed');
  assert.equal(ALLOWED_INTERVALS.has('30m'), true);
  assert.equal(getIntervalStepSeconds('20m'), 1200);
  assert.equal(getIntervalStepSeconds('30m'), 1800);
});

test('analyzeMultiHorizons builds 6-candle 1m-1H chain with full confluence bonus on aligned uptrend', async () => {
  const { analyzeMultiHorizons } = await import('./multiHorizonBrain');
  const makeUpSeries = (count: number, start: number, stepSeconds: number) =>
    Array.from({ length: count }, (_, i) => {
      const open = start + i * 0.0012;
      const close = open + 0.001;
      return {
        time: 1700000000 + i * stepSeconds,
        open,
        high: close + 0.0002,
        low: open - 0.0002,
        close,
        volume: 100 + i,
      };
    });

  const bundle = {
    '1m': makeUpSeries(12, 1.08, 60),
    '5m': makeUpSeries(12, 1.07, 300),
    '15m': makeUpSeries(10, 1.06, 900),
    '20m': makeUpSeries(10, 1.055, 1200),
    '30m': makeUpSeries(10, 1.05, 1800),
    '1h': makeUpSeries(10, 1.04, 3600),
  };

  const report = analyzeMultiHorizons(bundle, bundle['5m'], 1.094);
  assert.ok(report);
  assert.equal(report.candleChain?.length, 6);
  assert.deepEqual(
    report.candleChain?.map((c) => c.label),
    ['1m', '5m', '15m', '20m', '30m', '1H']
  );
  assert.equal(report.chainAlignedCount, 6);
  assert.equal(report.chainTotalCount, 6);
  assert.equal(report.chainDirection, 'UP');
  assert.equal(report.chainConfluenceBonus, 8);
  assert.equal(report.mtfBadges?.length, 9);
});

test('analyzeMultiTimeframeMatrix includes 30m and 20m snapshots when candle arrays are supplied', async () => {
  const { analyzeMultiTimeframeMatrix } = await import('./tradingBrain');
  const makeSeries = (count: number, start: number, stepSeconds: number) =>
    Array.from({ length: count }, (_, i) => {
      const open = start + i * 0.001;
      const close = open + 0.0008;
      return {
        time: 1700000000 + i * stepSeconds,
        open,
        high: close + 0.0002,
        low: open - 0.0002,
        close,
        volume: 120,
      };
    });

  const matrix = analyzeMultiTimeframeMatrix({
    '1m': makeSeries(30, 1.08, 60),
    '5m': makeSeries(30, 1.07, 300),
    '15m': makeSeries(30, 1.06, 900),
    '20m': makeSeries(30, 1.055, 1200),
    '30m': makeSeries(30, 1.05, 1800),
    '1h': makeSeries(30, 1.04, 3600),
  });
  const tfKeys = matrix.snapshots.map((s) => s.timeframe);
  assert.ok(tfKeys.includes('30m'), 'Expected 30m snapshot in MTF matrix');
  assert.ok(tfKeys.includes('20m'), 'Expected 20m snapshot in MTF matrix');
  assert.ok(tfKeys.includes('15m'), 'Expected 15m snapshot in MTF matrix');
  assert.ok(tfKeys.includes('5m'), 'Expected 5m snapshot in MTF matrix');
  assert.ok(tfKeys.includes('1m'), 'Expected 1m snapshot in MTF matrix');
  assert.ok(tfKeys.includes('1h'), 'Expected 1h snapshot in MTF matrix');
});
