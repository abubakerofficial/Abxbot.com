import test from 'node:test';
import assert from 'node:assert/strict';
import { QUOTEX_ASSETS } from '../data/assets';
import type { TechnicalSummary } from '../types/trading';
import { computeMultiSourceConsensus } from './marketIntelligence';
import { evaluateLivePattern } from './patternEngine';

function makeBullTech(): TechnicalSummary {
  return {
    currentPrice: 94250,
    priceChangePct: 0.45,
    rsi14: 34,
    ema9: 94260,
    ema21: 94180,
    ema50: 94050,
    macdLine: 18,
    macdSignal: 10,
    macdHistogram: 8,
    bollingerUpper: 94500,
    bollingerMiddle: 94200,
    bollingerLower: 93900,
    stochasticK: 30,
    stochasticD: 24,
    supportLevel: 94150,
    resistanceLevel: 94600,
    trend: 'UPTREND',
    structureBias: 'BULLISH',
    volumeRatio: 1.35,
    patterns: [
      {
        name: 'Bullish Engulfing',
        nameUr: 'بلش اینگلفنگ',
        bias: 'BULLISH',
        bookReference: 'Steve Nison',
        strength: 86,
      },
    ],
  };
}

test('computeMultiSourceConsensus aggregates multi-exchange, orderbook depth, and search bias accurately', () => {
  const bullConsensus = computeMultiSourceConsensus({
    symbol: 'BTCUSDT',
    displayName: 'BTC/USD',
    sources: [
      { source: 'Binance Orderbook', category: 'orderbook', status: 'live', bias: 'UP', metricText: '68% Bid Depth' },
      { source: 'Coinbase Pro', category: 'exchange', status: 'live', bias: 'UP', metricText: '+1.4%' },
      { source: 'Bybit Spot', category: 'exchange', status: 'live', bias: 'UP', metricText: '+1.5%' },
      { source: 'Google Web Search', category: 'search', status: 'live', bias: 'UP', metricText: 'ETF inflows positive' },
    ],
    orderbookBuyPct: 68,
    sentimentValue: 72,
    sentimentLabel: 'Greed (72)',
    newsBias: 'UP',
    citations: [{ title: 'Reuters Crypto Flow', url: 'https://www.reuters.com/' }],
  });

  assert.equal(bullConsensus.consensusDirection, 'UP');
  assert.equal(bullConsensus.sourcesVisitedCount, 4);
  assert.ok(bullConsensus.consensusScore >= 60);
  assert.equal(bullConsensus.citations.length, 1);

  const mixedConflict = computeMultiSourceConsensus({
    symbol: 'BTCUSDT',
    displayName: 'BTC/USD',
    sources: [
      { source: 'Binance Orderbook', category: 'orderbook', status: 'live', bias: 'DOWN', metricText: '31% Bid Depth' },
      { source: 'Coinbase Pro', category: 'exchange', status: 'live', bias: 'UP', metricText: '+0.8%' },
      { source: 'Bybit Spot', category: 'exchange', status: 'live', bias: 'UP', metricText: '+0.7%' },
    ],
    orderbookBuyPct: 31,
    sentimentValue: 50,
    sentimentLabel: 'Neutral (50)',
    newsBias: 'NEUTRAL',
    citations: [],
  });

  assert.equal(mixedConflict.consensusDirection, 'CONFLICT');
});

test('evaluateLivePattern adds Check 9 when multi-source aligns UP and vetoes WRONG_TRADE when orderbook/exchanges oppose', () => {
  const tech = makeBullTech();

  const bullIntel = computeMultiSourceConsensus({
    symbol: 'BTCUSDT',
    displayName: 'BTC/USD',
    sources: [
      { source: 'Binance Orderbook', category: 'orderbook', status: 'live', bias: 'UP', metricText: '65% Bid Depth' },
      { source: 'Coinbase Pro', category: 'exchange', status: 'live', bias: 'UP', metricText: '+1.2%' },
      { source: 'OKX Global', category: 'exchange', status: 'live', bias: 'UP', metricText: '+1.3%' },
    ],
    orderbookBuyPct: 65,
    sentimentValue: 68,
    sentimentLabel: 'Greed (68)',
    newsBias: 'UP',
    citations: [],
  });

  const confirmed = evaluateLivePattern(
    tech,
    'BTC/USD',
    '1m',
    [],
    60,
    [],
    [],
    'UPTREND',
    null,
    bullIntel
  );
  assert.ok(confirmed);
  assert.equal(confirmed.direction, 'UP');
  assert.equal(confirmed.confirmed, true);
  assert.ok(confirmed.factorsAligned.some((f) => /Source Consensus UP/i.test(f)));

  const bearTrapIntel = computeMultiSourceConsensus({
    symbol: 'BTCUSDT',
    displayName: 'BTC/USD',
    sources: [
      { source: 'Binance Orderbook', category: 'orderbook', status: 'live', bias: 'DOWN', metricText: '28% Bid Depth' },
      { source: 'Coinbase Pro', category: 'exchange', status: 'live', bias: 'DOWN', metricText: '-1.5%' },
      { source: 'Bybit Spot', category: 'exchange', status: 'live', bias: 'DOWN', metricText: '-1.4%' },
    ],
    orderbookBuyPct: 28,
    sentimentValue: 25,
    sentimentLabel: 'Fear (25)',
    newsBias: 'DOWN',
    citations: [],
  });

  const blocked = evaluateLivePattern(
    tech,
    'BTC/USD',
    '1m',
    [],
    60,
    [],
    [],
    'UPTREND',
    null,
    bearTrapIntel
  );
  assert.ok(blocked);
  assert.equal(blocked.direction, 'SKIP');
  assert.equal(blocked.confirmed, false);
  assert.equal(blocked.tradeVerdictStatus, 'WRONG_TRADE');
  assert.match(blocked.reasonEn, /Orderflow Guard/i);
});

test('QUOTEX_ASSETS catalog wires multi-exchange, Binance Futures Gold/Silver, Swissquote, and Yahoo symbols cleanly', () => {
  const bySym = new Map(QUOTEX_ASSETS.map((a) => [a.symbol, a]));
  assert.equal(bySym.get('NZDUSD')?.yahooSymbol, 'NZDUSD=X');
  assert.equal(bySym.get('PAXGUSDT')?.binanceFapiSymbol, 'XAUUSDT');
  assert.equal(bySym.get('XAGUSD')?.binanceFapiSymbol, 'XAGUSDT');
  assert.equal(bySym.get('EURUSDT')?.swissquotePair, 'EUR/USD');
  assert.equal(bySym.get('BTCUSDT')?.binanceSymbol, 'BTCUSDT');
  assert.equal(bySym.get('BTCUSD_OTC'), undefined);
  assert.equal(bySym.get('XAUUSD_OTC'), undefined);
  assert.equal(bySym.get('META_OTC'), undefined);
  assert.equal(bySym.get('USDTRY'), undefined);
  assert.equal(bySym.get('USDTRY_OTC'), undefined);
  assert.equal(bySym.get('USCRUDE_OTC'), undefined);
  assert.equal(bySym.get('NASDAQ_OTC'), undefined);
});

test('parseRssHeadlines and analyzeNewsCatalysts score macro Fed/Dollar news accurately for Gold, USD/JPY, and BTC', async () => {
  const { parseRssHeadlines, analyzeNewsCatalysts } = await import('./marketIntelligence');
  const freshPub1 = new Date(Date.now() - 2 * 3600 * 1000).toUTCString();
  const freshPub2 = new Date(Date.now() - 5 * 3600 * 1000).toUTCString();
  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel>
      <item>
        <title>Gold tumbles as hotter CPI and hawkish Fed lift US dollar - Reuters</title>
        <link>https://www.reuters.com/markets/gold-cpi</link>
        <pubDate>${freshPub1}</pubDate>
        <source url="https://www.reuters.com">Reuters</source>
      </item>
      <item>
        <title>Treasury yields surge after strong NFP payrolls report - Bloomberg</title>
        <link>https://www.bloomberg.com/markets/yields</link>
        <pubDate>${freshPub2}</pubDate>
        <source url="https://www.bloomberg.com">Bloomberg</source>
      </item>
    </channel></rss>`;

  const parsed = parseRssHeadlines(rssXml);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].publisher, 'Reuters');

  // Strong USD + hawkish Fed hurts USD-quoted Gold
  const goldNews = analyzeNewsCatalysts(parsed, 'PAXGUSDT', 'XAU/USD (Gold)');
  assert.equal(goldNews.bias, 'DOWN');
  assert.equal(goldNews.events[0].impact, 'HIGH');
  assert.match(goldNews.analystVerdictEn, /Analyst News Brain favors DOWN/i);

  // Strong USD + hawkish Fed lifts USD-base pair USD/JPY
  const usdJpyNews = analyzeNewsCatalysts(parsed, 'USDJPY', 'USD/JPY');
  assert.equal(usdJpyNews.bias, 'UP');
});

test('analyzeNewsCatalysts rejects unrelated ECB news on GBP/USD and neutralizes stale headlines older than 48h', async () => {
  const { analyzeNewsCatalysts } = await import('./marketIntelligence');
  const freshPub = new Date(Date.now() - 3 * 3600 * 1000).toUTCString();
  const stalePub = new Date(Date.now() - 72 * 3600 * 1000).toUTCString();

  const headlines = [
    {
      title: 'ECB policymakers divided over higher inflation projections - Reuters - FXStreet',
      publisher: 'FXStreet',
      url: 'https://www.fxstreet.com/news/ecb',
      publishedAt: freshPub,
    },
    {
      title: 'GBP/USD plunges as BoE hints at surprise rate cut',
      publisher: 'Reuters',
      url: 'https://www.reuters.com/markets/gbp',
      publishedAt: stalePub,
    },
  ];

  // ECB news MUST be excluded from GBP/USD; stale GBP news MUST stay NEUTRAL/LOW
  const gbpRes = analyzeNewsCatalysts(headlines, 'GBPUSD', 'GBP/USD');
  assert.equal(gbpRes.events.length, 1);
  assert.doesNotMatch(gbpRes.events[0].title, /ECB/i);
  assert.equal(gbpRes.events[0].bias, 'NEUTRAL');
  assert.equal(gbpRes.events[0].impact, 'LOW');
  assert.equal(gbpRes.bias, 'NEUTRAL');

  // Same ECB headline SHOULD remain relevant on EUR/USD
  const eurRes = analyzeNewsCatalysts(headlines, 'EURUSDT', 'EUR/USD');
  assert.equal(eurRes.events.length, 1);
  assert.match(eurRes.events[0].title, /ECB/i);
});

test('parseForexFactoryCalendar computes PKT time, pair relevance, forecast bias, and high-impact news freeze', async () => {
  const { parseForexFactoryCalendar } = await import('./marketIntelligence');
  const now = Date.parse('2026-12-18T13:25:00Z'); // 06:25 PM PKT
  const raw = [
    {
      title: 'Non-Farm Employment Change',
      country: 'USD',
      date: '2026-12-18T13:30:00Z', // 5 min ahead -> LIVE_WINDOW + news freeze!
      impact: 'High',
      forecast: '250K',
      previous: '180K',
    },
    {
      title: 'ECB Main Refinancing Rate',
      country: 'EUR',
      date: '2026-12-18T15:00:00Z',
      impact: 'High',
      forecast: '3.25%',
      previous: '3.50%',
    },
    {
      title: 'BoJ Press Conference',
      country: 'JPY',
      date: '2026-12-18T13:35:00Z',
      impact: 'High',
      forecast: '',
      previous: '',
    },
  ];

  // For EUR/USD: USD NFP (+5m) & EUR rate (+95m) relevant; JPY ignored
  const eurRes = parseForexFactoryCalendar(raw, 'EURUSDT', 'EUR/USD', now);
  assert.equal(eurRes.events.length, 2);
  assert.equal(eurRes.newsFreezeActive, true);
  assert.equal(eurRes.nextHighImpactEvent?.country, 'USD');
  assert.equal(eurRes.events[0].minutesUntil, 5);
  assert.match(eurRes.events[0].pktTimeLabel, /PM PKT/);
  // Stronger USD forecast (250K vs 180K) => bearish for EUR/USD
  assert.equal(eurRes.events[0].eventBias, 'DOWN');

  // For XAU/USD (Gold): stronger USD forecast => bearish for Gold
  const goldRes = parseForexFactoryCalendar(raw, 'PAXGUSDT', 'XAU/USD (Gold)', now);
  assert.equal(goldRes.events.length, 1);
  assert.equal(goldRes.events[0].eventBias, 'DOWN');
  assert.equal(goldRes.newsFreezeActive, true);

  // For USD/JPY: stronger USD forecast => bullish for USD/JPY
  const jpyRes = parseForexFactoryCalendar(raw, 'USDJPY', 'USD/JPY', now);
  assert.equal(jpyRes.events[0].eventBias, 'UP');
});

