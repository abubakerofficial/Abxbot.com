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
    symbol: 'BTCUSD_OTC',
    displayName: 'BTC/USD (OTC)',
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
    'BTC/USD (OTC)',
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
    symbol: 'BTCUSD_OTC',
    displayName: 'BTC/USD (OTC)',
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
    'BTC/USD (OTC)',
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

test('QUOTEX_ASSETS catalog wires multi-exchange & Yahoo symbols for FX, Crypto OTC, Commodities, and Stocks', () => {
  const bySym = new Map(QUOTEX_ASSETS.map((a) => [a.symbol, a]));
  assert.equal(bySym.get('NZDUSD')?.yahooSymbol, 'NZDUSD=X');
  assert.equal(bySym.get('BTCUSD_OTC')?.spotBinanceSymbol, 'BTCUSDT');
  assert.equal(bySym.get('BTCUSD_OTC')?.coinbasePair, 'BTC-USD');
  assert.equal(bySym.get('USCRUDE_OTC')?.yahooSymbol, 'CL=F');
  assert.equal(bySym.get('NASDAQ_OTC')?.yahooSymbol, '^NDX');
});
