import { GoogleGenAI } from '@google/genai';
import { getAssetBySymbol } from '../data/assets.ts';
import type { MarketIntelligenceReport, MarketIntelligenceSource } from '../types/trading.ts';

interface IntelligenceCacheEntry {
  fetchedAt: number;
  report: MarketIntelligenceReport;
}

interface SearchSentimentCacheEntry {
  fetchedAt: number;
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  headline: string;
  citations: Array<{ title: string; url: string }>;
}

const intelligenceCache = new Map<string, IntelligenceCacheEntry>();
const searchSentimentCache = new Map<string, SearchSentimentCacheEntry>();
const INTELLIGENCE_TTL_MS = 10_000;
const SEARCH_TTL_MS = 60_000;

export interface ConsensusInput {
  symbol: string;
  displayName: string;
  sources: MarketIntelligenceSource[];
  orderbookBuyPct: number | null;
  sentimentValue: number | null;
  sentimentLabel: string;
  newsBias: 'UP' | 'DOWN' | 'NEUTRAL';
  citations: Array<{ title: string; url: string }>;
  updatedAt?: number;
}

/**
 * Pure deterministic Multi-Source Consensus Calculator:
 * Combines live exchange tickers, Binance Orderbook depth imbalance, Macro/Yahoo spot,
 * Fear & Greed crowd sentiment, and Web News/Search bias.
 */
export function computeMultiSourceConsensus(input: ConsensusInput): MarketIntelligenceReport {
  const liveSources = input.sources.filter((s) => s.status === 'live');
  let netPoints = 0;
  let upVotes = 0;
  let downVotes = 0;

  for (const src of liveSources) {
    const weight = src.category === 'orderbook' ? 1.5 : src.category === 'search' ? 1.25 : 1.0;
    if (src.bias === 'UP') {
      netPoints += weight;
      upVotes++;
    } else if (src.bias === 'DOWN') {
      netPoints -= weight;
      downVotes++;
    }
  }

  // Strong orderbook wall amplifier
  if (input.orderbookBuyPct !== null) {
    if (input.orderbookBuyPct >= 66) netPoints += 0.75;
    else if (input.orderbookBuyPct <= 34) netPoints -= 0.75;
  }

  // Crowd macro Fear & Greed context tilt (mild weight)
  if (input.sentimentValue !== null) {
    if (input.sentimentValue >= 68) netPoints += 0.4;
    else if (input.sentimentValue <= 28) netPoints -= 0.4;
  }

  const maxPossible = Math.max(2.5, liveSources.length * 1.25 + 1.15);
  const consensusScore = Math.max(
    -100,
    Math.min(100, Math.round((netPoints / maxPossible) * 100))
  );

  const hasMixedVotes = upVotes >= 1 && downVotes >= 1;
  let consensusDirection: MarketIntelligenceReport['consensusDirection'] = 'NEUTRAL';
  if (hasMixedVotes && Math.abs(netPoints) < 1.35) {
    consensusDirection = 'CONFLICT';
  } else if (netPoints >= 1.25) {
    consensusDirection = 'UP';
  } else if (netPoints <= -1.25) {
    consensusDirection = 'DOWN';
  }

  const obText =
    input.orderbookBuyPct !== null ? ` · OB ${Math.round(input.orderbookBuyPct)}% Buy` : '';
  const sentText = input.sentimentLabel ? ` · ${input.sentimentLabel}` : '';

  const summaryEn =
    consensusDirection === 'UP'
      ? `${liveSources.length} external market sources favor UP (${upVotes} Bull vs ${downVotes} Bear)${obText}${sentText}.`
      : consensusDirection === 'DOWN'
        ? `${liveSources.length} external market sources favor DOWN (${downVotes} Bear vs ${upVotes} Bull)${obText}${sentText}.`
        : consensusDirection === 'CONFLICT'
          ? `Multi-source divergence (${upVotes} UP vs ${downVotes} DOWN across ${liveSources.length} feeds) — hold for clarity.`
          : `Checked ${liveSources.length} live feeds — market flow is neutral${obText}${sentText}.`;

  const summaryUr =
    consensusDirection === 'UP'
      ? `${liveSources.length} عالمی مارکیٹ ذرائع (ایکسچینج، آرڈر بک اور نیوز) اوپر (UP) کی تائید کر رہے ہیں (${upVotes} حق میں، ${downVotes} مخالف)${obText}۔`
      : consensusDirection === 'DOWN'
        ? `${liveSources.length} عالمی مارکیٹ ذرائع نیچے (DOWN) کی تائید کر رہے ہیں (${downVotes} حق میں، ${upVotes} مخالف)${obText}۔`
        : consensusDirection === 'CONFLICT'
          ? `مختلف ایکسچینجز اور ذرائع میں اختلاف ہے (${upVotes} اوپر بمقابلہ ${downVotes} نیچے) — غلط ٹریڈ سے بچیں۔`
          : `${liveSources.length} لائیو ذرائع چیک ہو چکے ہیں — مارکیٹ ابھی نیوٹرل ہے${obText}۔`;

  return {
    symbol: input.symbol,
    displayName: input.displayName,
    updatedAt: input.updatedAt ?? Date.now(),
    sourcesVisitedCount: liveSources.length,
    sources: input.sources,
    consensusDirection,
    consensusScore,
    orderbookBuyPct: input.orderbookBuyPct,
    sentimentLabel: input.sentimentLabel,
    sentimentValue: input.sentimentValue,
    newsBias: input.newsBias,
    summaryEn,
    summaryUr,
    citations: input.citations,
  };
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 2400,
  headers: Record<string, string> = {}
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; ABBotIntelligence/1.0)',
        ...headers,
      },
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function fetchBinanceDepthAnd24h(binanceSym: string): Promise<{
  depthSource: MarketIntelligenceSource | null;
  tickerSource: MarketIntelligenceSource | null;
  orderbookBuyPct: number | null;
}> {
  const depthUrls = [
    `https://data-api.binance.vision/api/v3/depth?symbol=${encodeURIComponent(binanceSym)}&limit=20`,
    `https://api.binance.com/api/v3/depth?symbol=${encodeURIComponent(binanceSym)}&limit=20`,
  ];
  const statsUrls = [
    `https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${encodeURIComponent(binanceSym)}`,
    `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(binanceSym)}`,
  ];

  const [depthJson, statsJson] = await Promise.all([
    (async () => {
      for (const u of depthUrls) {
        const res = await fetchJsonWithTimeout<{
          bids?: Array<[string, string]>;
          asks?: Array<[string, string]>;
        }>(u);
        if (res?.bids?.length && res?.asks?.length) return res;
      }
      return null;
    })(),
    (async () => {
      for (const u of statsUrls) {
        const res = await fetchJsonWithTimeout<{
          priceChangePercent?: string;
          lastPrice?: string;
          weightedAvgPrice?: string;
        }>(u);
        if (res?.lastPrice) return res;
      }
      return null;
    })(),
  ]);

  let orderbookBuyPct: number | null = null;
  let depthSource: MarketIntelligenceSource | null = null;
  if (depthJson?.bids?.length && depthJson?.asks?.length) {
    const bidNotional = depthJson.bids.reduce(
      (sum, [p, q]) => sum + (Number(p) || 0) * (Number(q) || 0),
      0
    );
    const askNotional = depthJson.asks.reduce(
      (sum, [p, q]) => sum + (Number(p) || 0) * (Number(q) || 0),
      0
    );
    const total = bidNotional + askNotional;
    if (total > 0) {
      orderbookBuyPct = Number(((bidNotional / total) * 100).toFixed(1));
      const bias: MarketIntelligenceSource['bias'] =
        orderbookBuyPct >= 57 ? 'UP' : orderbookBuyPct <= 43 ? 'DOWN' : 'NEUTRAL';
      depthSource = {
        source: 'Binance Orderbook',
        category: 'orderbook',
        status: 'live',
        bias,
        metricText: `${orderbookBuyPct.toFixed(0)}% Bid Depth`,
        url: `https://www.binance.com/en/trade/${binanceSym}`,
      };
    }
  }

  let tickerSource: MarketIntelligenceSource | null = null;
  if (statsJson?.lastPrice) {
    const last = Number(statsJson.lastPrice);
    const vwap24 = Number(statsJson.weightedAvgPrice);
    const chgPct = Number(statsJson.priceChangePercent) || 0;
    const aboveVwap = vwap24 > 0 ? last > vwap24 : chgPct > 0;
    const bias: MarketIntelligenceSource['bias'] =
      aboveVwap && chgPct >= 0.15
        ? 'UP'
        : !aboveVwap && chgPct <= -0.15
          ? 'DOWN'
          : 'NEUTRAL';
    tickerSource = {
      source: 'Binance Spot',
      category: 'exchange',
      status: 'live',
      bias,
      metricText: `${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}% (24h)`,
      url: `https://www.binance.com/en/trade/${binanceSym}`,
    };
  }

  return { depthSource, tickerSource, orderbookBuyPct };
}

async function fetchCoinbaseFeed(coinbasePair: string): Promise<MarketIntelligenceSource | null> {
  const stats = await fetchJsonWithTimeout<{ open?: string; last?: string }>(
    `https://api.exchange.coinbase.com/products/${encodeURIComponent(coinbasePair)}/stats`
  );
  if (!stats?.open || !stats?.last) return null;
  const open = Number(stats.open);
  const last = Number(stats.last);
  if (!Number.isFinite(open) || !Number.isFinite(last) || open <= 0) return null;
  const chgPct = ((last - open) / open) * 100;
  const bias: MarketIntelligenceSource['bias'] =
    chgPct >= 0.2 ? 'UP' : chgPct <= -0.2 ? 'DOWN' : 'NEUTRAL';
  return {
    source: 'Coinbase Pro',
    category: 'exchange',
    status: 'live',
    bias,
    metricText: `${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%`,
    url: `https://www.coinbase.com/advanced-trade/spot/${coinbasePair}`,
  };
}

async function fetchBybitFeed(bybitSymbol: string): Promise<MarketIntelligenceSource | null> {
  const data = await fetchJsonWithTimeout<{
    result?: {
      list?: Array<{
        price24hPcnt?: string;
        bid1Size?: string;
        ask1Size?: string;
      }>;
    };
  }>(`https://api.bybit.com/v5/market/tickers?category=spot&symbol=${encodeURIComponent(bybitSymbol)}`);
  const item = data?.result?.list?.[0];
  if (!item) return null;
  const pct = (Number(item.price24hPcnt) || 0) * 100;
  const bidSz = Number(item.bid1Size) || 0;
  const askSz = Number(item.ask1Size) || 0;
  const obLean = bidSz + askSz > 0 ? bidSz / (bidSz + askSz) : 0.5;
  const bias: MarketIntelligenceSource['bias'] =
    pct >= 0.2 || obLean >= 0.62 ? 'UP' : pct <= -0.2 || obLean <= 0.38 ? 'DOWN' : 'NEUTRAL';
  return {
    source: 'Bybit Spot',
    category: 'exchange',
    status: 'live',
    bias,
    metricText: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}% · Bid ${Math.round(obLean * 100)}%`,
    url: `https://www.bybit.com/en/trade/spot/${bybitSymbol.replace('USDT', '/USDT')}`,
  };
}

async function fetchOkxFeed(okxInstId: string): Promise<MarketIntelligenceSource | null> {
  const data = await fetchJsonWithTimeout<{
    data?: Array<{
      last?: string;
      open24h?: string;
      bidSz?: string;
      askSz?: string;
    }>;
  }>(`https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(okxInstId)}`);
  const item = data?.data?.[0];
  if (!item?.last || !item?.open24h) return null;
  const last = Number(item.last);
  const open = Number(item.open24h);
  if (!open || !last) return null;
  const pct = ((last - open) / open) * 100;
  const bias: MarketIntelligenceSource['bias'] =
    pct >= 0.2 ? 'UP' : pct <= -0.2 ? 'DOWN' : 'NEUTRAL';
  return {
    source: 'OKX Global',
    category: 'exchange',
    status: 'live',
    bias,
    metricText: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`,
    url: `https://www.okx.com/trade-spot/${okxInstId.toLowerCase()}`,
  };
}

async function fetchYahooMacroPulse(yahooSymbol: string): Promise<MarketIntelligenceSource | null> {
  const data = await fetchJsonWithTimeout<{
    chart?: {
      result?: Array<{
        meta?: { regularMarketPrice?: number; chartPreviousClose?: number };
        indicators?: { quote?: Array<{ close?: Array<number | null> }> };
      }>;
    };
  }>(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=5m&range=1d`
  );
  const res = data?.chart?.result?.[0];
  if (!res) return null;
  const closes = (res.indicators?.quote?.[0]?.close ?? []).filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
  );
  const last = res.meta?.regularMarketPrice ?? closes[closes.length - 1];
  const prevSession = res.meta?.chartPreviousClose ?? closes[0];
  const bar15mAgo = closes.length >= 4 ? closes[closes.length - 4] : prevSession;
  if (!last || !prevSession) return null;

  const sessionPct = ((last - prevSession) / prevSession) * 100;
  const shortPct = bar15mAgo ? ((last - bar15mAgo) / bar15mAgo) * 100 : sessionPct;
  const bias: MarketIntelligenceSource['bias'] =
    shortPct >= 0.03 && sessionPct >= 0
      ? 'UP'
      : shortPct <= -0.03 && sessionPct <= 0
        ? 'DOWN'
        : 'NEUTRAL';

  return {
    source: 'Yahoo Finance',
    category: 'macro',
    status: 'live',
    bias,
    metricText: `${sessionPct >= 0 ? '+' : ''}${sessionPct.toFixed(2)}% (15m ${shortPct >= 0 ? '+' : ''}${shortPct.toFixed(2)}%)`,
    url: `https://finance.yahoo.com/quote/${encodeURIComponent(yahooSymbol)}`,
  };
}

async function fetchFearAndGreedIndex(): Promise<{
  value: number | null;
  label: string;
  source: MarketIntelligenceSource | null;
}> {
  const data = await fetchJsonWithTimeout<{
    data?: Array<{ value?: string; value_classification?: string }>;
  }>('https://api.alternative.me/fng/?limit=1');
  const item = data?.data?.[0];
  const val = item?.value ? Number(item.value) : NaN;
  const label = item?.value_classification ?? '';
  if (!Number.isFinite(val)) {
    return { value: null, label: '', source: null };
  }
  const bias: MarketIntelligenceSource['bias'] =
    val >= 65 ? 'UP' : val <= 32 ? 'DOWN' : 'NEUTRAL';
  return {
    value: val,
    label: `${label} (${val})`,
    source: {
      source: 'Fear & Greed Index',
      category: 'macro',
      status: 'live',
      bias,
      metricText: `${val}/100 ${label}`,
      url: 'https://alternative.me/crypto/fear-and-greed-index/',
    },
  };
}

async function fetchCryptoCompareNewsBias(assetDisplayName: string): Promise<{
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  citations: Array<{ title: string; url: string }>;
  source: MarketIntelligenceSource | null;
}> {
  const data = await fetchJsonWithTimeout<{
    Data?: Array<{ title?: string; url?: string; source_info?: { name?: string } }>;
  }>('https://min-api.cryptocompare.com/data/v2/news/?lang=EN');
  const items = Array.isArray(data?.Data) ? data.Data : [];
  if (items.length === 0) {
    return { bias: 'NEUTRAL', citations: [], source: null };
  }

  const baseToken = assetDisplayName.split('/')[0].replace(/[^A-Z]/gi, '').toUpperCase();
  const relevant = items
    .filter((n) => (n.title ?? '').toUpperCase().includes(baseToken))
    .slice(0, 4);
  const sample = relevant.length > 0 ? relevant : items.slice(0, 4);

  let score = 0;
  for (const item of sample) {
    const t = (item.title ?? '').toLowerCase();
    if (/(surge|rally|bull|etf inflow|breakout|soar|gain|upgrade|approval|adopt)/.test(t)) score++;
    if (/(crash|plunge|bear|hack|liquidation|ban|sec sue|drop|selloff|tariff|recession)/.test(t)) score--;
  }

  const bias: 'UP' | 'DOWN' | 'NEUTRAL' = score >= 1 ? 'UP' : score <= -1 ? 'DOWN' : 'NEUTRAL';
  const citations = sample
    .filter((n) => n.url && n.title)
    .slice(0, 3)
    .map((n) => ({ title: String(n.title), url: String(n.url) }));

  return {
    bias,
    citations,
    source: {
      source: 'Global News Wire',
      category: 'search',
      status: 'live',
      bias,
      metricText: `${sample.length} Headlines (${bias})`,
      url: citations[0]?.url,
    },
  };
}

const searchInFlight = new Map<string, Promise<SearchSentimentCacheEntry | null>>();

async function runGeminiWebSearch(
  symbol: string,
  displayName: string
): Promise<SearchSentimentCacheEntry | null> {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
  if (!apiKey) return null;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: `Search live breaking market news, trader sentiment, central bank or macro catalysts today for ${displayName.replace(' (OTC)', '')}. On the very first line reply strictly BIAS: UP, BIAS: DOWN, or BIAS: NEUTRAL, followed by 1 concise sentence summarizing current live market pressure.`,
      tools: [{ type: 'google_search' }],
      store: false,
    });

    const text = (interaction.output_text ?? '').trim();
    const upper = text.toUpperCase();
    const bias: 'UP' | 'DOWN' | 'NEUTRAL' = upper.includes('BIAS: UP')
      ? 'UP'
      : upper.includes('BIAS: DOWN')
        ? 'DOWN'
        : 'NEUTRAL';

    const citations: Array<{ title: string; url: string }> = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url) {
                citations.push({
                  url: ann.url,
                  title: ann.title || ann.url,
                });
              }
            }
          }
        }
      }
    }

    const entry: SearchSentimentCacheEntry = {
      fetchedAt: Date.now(),
      bias,
      headline: text.replace(/^BIAS:\s*(UP|DOWN|NEUTRAL)\s*/i, '').slice(0, 140),
      citations: citations.slice(0, 4),
    };
    searchSentimentCache.set(symbol, entry);
    return entry;
  } catch {
    return null;
  }
}

async function fetchGeminiWebSearchSentiment(
  symbol: string,
  displayName: string
): Promise<SearchSentimentCacheEntry | null> {
  const cached = searchSentimentCache.get(symbol);
  if (cached && Date.now() - cached.fetchedAt < SEARCH_TTL_MS) {
    return cached;
  }

  let pending = searchInFlight.get(symbol);
  if (!pending) {
    pending = runGeminiWebSearch(symbol, displayName).finally(() => {
      searchInFlight.delete(symbol);
    });
    searchInFlight.set(symbol, pending);
  }

  // Wait up to 2400ms on first request; if still running, let it warm cache cleanly in background
  const timedOut = new Promise<null>((resolve) => {
    setTimeout(() => resolve(null), 2400);
  });

  return Promise.race([pending, timedOut]);
}

/**
 * Queries multiple real market exchanges, orderbook depth, macro sentiment, and live web search
 * in parallel to eliminate single-source blind spots before confirming trades.
 */
export async function fetchLiveMarketIntelligence(
  symbol: string
): Promise<MarketIntelligenceReport> {
  const cached = intelligenceCache.get(symbol);
  if (cached && Date.now() - cached.fetchedAt < INTELLIGENCE_TTL_MS) {
    return cached.report;
  }

  const asset = getAssetBySymbol(symbol);
  const binanceTarget = asset.binanceSymbol ?? asset.spotBinanceSymbol;
  const isCryptoRelated = asset.category === 'Crypto' || asset.category === 'Crypto OTC';

  const [
    binanceData,
    coinbaseSrc,
    bybitSrc,
    okxSrc,
    yahooSrc,
    fngData,
    newsWireData,
    geminiSearch,
  ] = await Promise.all([
    binanceTarget ? fetchBinanceDepthAnd24h(binanceTarget) : Promise.resolve({ depthSource: null, tickerSource: null, orderbookBuyPct: null }),
    asset.coinbasePair ? fetchCoinbaseFeed(asset.coinbasePair) : Promise.resolve(null),
    asset.bybitSymbol ? fetchBybitFeed(asset.bybitSymbol) : Promise.resolve(null),
    asset.okxInstId ? fetchOkxFeed(asset.okxInstId) : Promise.resolve(null),
    asset.yahooSymbol ? fetchYahooMacroPulse(asset.yahooSymbol) : Promise.resolve(null),
    isCryptoRelated ? fetchFearAndGreedIndex() : Promise.resolve({ value: null, label: '', source: null }),
    isCryptoRelated ? fetchCryptoCompareNewsBias(asset.displayName) : Promise.resolve({ bias: 'NEUTRAL' as const, citations: [], source: null }),
    fetchGeminiWebSearchSentiment(symbol, asset.displayName),
  ]);

  const sources: MarketIntelligenceSource[] = [];
  if (binanceData.depthSource) sources.push(binanceData.depthSource);
  if (binanceData.tickerSource) sources.push(binanceData.tickerSource);
  if (coinbaseSrc) sources.push(coinbaseSrc);
  if (bybitSrc) sources.push(bybitSrc);
  if (okxSrc) sources.push(okxSrc);
  if (yahooSrc) sources.push(yahooSrc);
  if (fngData.source) sources.push(fngData.source);

  const citations: Array<{ title: string; url: string }> = [];
  let newsBias: 'UP' | 'DOWN' | 'NEUTRAL' = newsWireData.bias;

  if (geminiSearch) {
    newsBias = geminiSearch.bias;
    sources.push({
      source: 'Google Web Search',
      category: 'search',
      status: 'live',
      bias: geminiSearch.bias,
      metricText: geminiSearch.headline || `Live Search (${geminiSearch.bias})`,
      url: geminiSearch.citations[0]?.url,
    });
    for (const c of geminiSearch.citations) {
      if (!citations.some((x) => x.url === c.url)) citations.push(c);
    }
  } else if (newsWireData.source) {
    sources.push(newsWireData.source);
  }

  for (const c of newsWireData.citations) {
    if (!citations.some((x) => x.url === c.url)) citations.push(c);
  }

  const report = computeMultiSourceConsensus({
    symbol: asset.symbol,
    displayName: asset.displayName,
    sources,
    orderbookBuyPct: binanceData.orderbookBuyPct,
    sentimentValue: fngData.value,
    sentimentLabel: fngData.label,
    newsBias,
    citations: citations.slice(0, 4),
  });

  intelligenceCache.set(symbol, { fetchedAt: Date.now(), report });
  return report;
}
