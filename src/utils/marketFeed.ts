import { getAssetBySymbol } from '../data/assets.ts';
import type { Candle } from '../types/trading.ts';

export const ALLOWED_INTERVALS = new Set(['1m', '2m', '5m', '15m', '1h', '4h', '1d']);

interface FxRateCache {
  fetchedAt: number;
  rates: Record<string, number>;
}

const goldApiCache = new Map<'XAU' | 'XAG', { fetchedAt: number; price: number }>();
const goldApiInFlight = new Map<'XAU' | 'XAG', Promise<number | null>>();
const GOLD_API_TTL_MS = 1_500;

export async function fetchLiveGoldApiSpot(metal: 'XAU' | 'XAG'): Promise<number | null> {
  const existing = goldApiCache.get(metal);
  if (existing && Date.now() - existing.fetchedAt < GOLD_API_TTL_MS) {
    return existing.price;
  }
  let pending = goldApiInFlight.get(metal);
  if (!pending) {
    pending = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2200);
      try {
        const resp = await fetch(`https://api.gold-api.com/price/${metal}`, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        clearTimeout(timer);
        if (!resp.ok) return existing?.price ?? null;
        const json = (await resp.json()) as { price?: number };
        const p = Number(json?.price);
        if (Number.isFinite(p) && p > 0) {
          goldApiCache.set(metal, { fetchedAt: Date.now(), price: p });
          return p;
        }
      } catch {
        clearTimeout(timer);
      }
      return existing?.price ?? null;
    })().finally(() => {
      goldApiInFlight.delete(metal);
    });
    goldApiInFlight.set(metal, pending);
  }
  return pending;
}

const coinbaseSpotCache = new Map<string, { fetchedAt: number; price: number }>();

async function fetchLiveCoinbaseSpotPrice(pair: string): Promise<number | null> {
  const cached = coinbaseSpotCache.get(pair);
  if (cached && Date.now() - cached.fetchedAt < 1_500) {
    return cached.price;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1800);
  try {
    const resp = await fetch(`https://api.coinbase.com/v2/prices/${encodeURIComponent(pair)}/spot`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);
    if (!resp.ok) return cached?.price ?? null;
    const json = (await resp.json()) as { data?: { amount?: string } };
    const p = Number(json?.data?.amount);
    if (Number.isFinite(p) && p > 0) {
      coinbaseSpotCache.set(pair, { fetchedAt: Date.now(), price: p });
      return p;
    }
  } catch {
    clearTimeout(timer);
  }
  return cached?.price ?? null;
}

let fxCache: FxRateCache | null = null;
let fxInFlight: Promise<Record<string, number> | null> | null = null;
const FX_CACHE_TTL_MS = 20_000;

async function fetchLiveUsdFxRates(): Promise<Record<string, number> | null> {
  if (fxCache && Date.now() - fxCache.fetchedAt < FX_CACHE_TTL_MS) {
    return fxCache.rates;
  }
  if (fxInFlight) {
    return fxInFlight;
  }

  const endpoints = [
    'https://open.er-api.com/v6/latest/USD',
    'https://api.exchangerate-api.com/v4/latest/USD',
  ];

  fxInFlight = (async () => {
    for (const url of endpoints) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      try {
        const resp = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        clearTimeout(timer);
        if (!resp.ok) continue;
        const json = (await resp.json()) as { rates?: Record<string, number> };
        if (json && json.rates && typeof json.rates === 'object' && Object.keys(json.rates).length > 20) {
          fxCache = { fetchedAt: Date.now(), rates: json.rates };
          return json.rates;
        }
      } catch {
        clearTimeout(timer);
      }
    }
    return fxCache?.rates ?? null;
  })().finally(() => {
    fxInFlight = null;
  });

  return fxInFlight;
}

export function computeLiveCrossRate(
  rates: Record<string, number>,
  base: string,
  quote: string
): number | null {
  const b = base.toUpperCase();
  const q = quote.toUpperCase();
  const basePerUsd = b === 'USD' ? 1 : rates[b];
  const quotePerUsd = q === 'USD' ? 1 : rates[q];
  if (!basePerUsd || !quotePerUsd || basePerUsd <= 0 || quotePerUsd <= 0) {
    return null;
  }
  return quotePerUsd / basePerUsd;
}

/**
 * Deterministically aggregates lower-timeframe candles (e.g. 1m) into a target bucket step (e.g. 120s for 2m).
 */
export function aggregateCandlesToInterval(candles: Candle[], stepSeconds: number): Candle[] {
  if (candles.length === 0 || stepSeconds <= 0) return [];
  const buckets = new Map<number, Candle>();

  const ordered = [...candles].sort((a, b) => a.time - b.time);
  for (const c of ordered) {
    const bucketTime = Math.floor(c.time / stepSeconds) * stepSeconds;
    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, {
        time: bucketTime,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume = Number((existing.volume + c.volume).toFixed(4));
    }
  }

  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

export function getIntervalStepSeconds(interval: string): number {
  switch (interval) {
    case '1m':
      return 60;
    case '2m':
      return 120;
    case '5m':
      return 300;
    case '15m':
      return 900;
    case '1h':
      return 3600;
    case '4h':
      return 14400;
    case '1d':
      return 86400;
    default:
      return 60;
  }
}

export function generateFallbackCandles(
  symbol: string,
  interval: string,
  limit: number,
  anchorPrice?: number
): Candle[] {
  const asset = getAssetBySymbol(symbol);
  const baseAnchor =
    anchorPrice && Number.isFinite(anchorPrice) && anchorPrice > 0 ? anchorPrice : asset.basePrice;

  const stepSeconds = getIntervalStepSeconds(interval);
  const nowMs = anchorPrice && anchorPrice < 0 ? Date.now() : Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const currentBucket = Math.floor(nowSec / stepSeconds) * stepSeconds;

  let seed = 0;
  for (let i = 0; i < symbol.length; i++) {
    seed = (seed * 31 + symbol.charCodeAt(i)) % 100000;
  }

  const isFx = asset.category === 'Forex' || asset.category === 'Forex OTC';
  const tfMultiplier =
    interval === '1d'
      ? 9.5
      : interval === '4h'
        ? 5.6
        : interval === '1h'
          ? 3.2
          : interval === '15m'
            ? 1.9
            : interval === '5m'
              ? 1.35
              : interval === '2m'
                ? 1.15
                : 1;
  const volatility = baseAnchor * (isFx ? 0.00048 : 0.0024) * tfMultiplier;

  const bucketDelta = (bucketTime: number) => {
    const macroTrend =
      Math.sin((bucketTime / (stepSeconds * 18) + seed * 0.13) * 0.85) * volatility * 0.95;
    const wave =
      Math.sin((bucketTime / stepSeconds + seed) * 0.24) * volatility * 0.9 +
      Math.cos((bucketTime / stepSeconds + seed * 0.7) * 0.58) * volatility * 0.55;
    const pseudoRand = Math.sin(bucketTime * 12.9898 + seed) * 43758.5453;
    const noise = (pseudoRand - Math.floor(pseudoRand) - 0.5) * volatility * 1.15;
    return macroTrend * 0.35 + wave * 0.3 + noise * 0.85;
  };

  // Build candles backwards from anchorPrice so completed bars are deterministic per bucket timestamp
  const rawDeltas: number[] = [];
  for (let i = limit - 1; i >= 0; i--) {
    const time = currentBucket - i * stepSeconds;
    rawDeltas.push(bucketDelta(time));
  }

  const totalDrift = rawDeltas.reduce((acc, d) => acc + d, 0);
  let prevClose = Math.max(baseAnchor * 0.5, baseAnchor - totalDrift);
  const candles: Candle[] = [];

  for (let idx = 0; idx < limit; idx++) {
    const i = limit - 1 - idx;
    const time = currentBucket - i * stepSeconds;
    const open = prevClose;
    const delta = rawDeltas[idx];
    const isLatestBar = idx === limit - 1;

    // For the active forming bar, progress smoothly with millisecond elapsed fraction
    const secFraction = Math.min(1, Math.max(0.05, (nowMs / 1000 - currentBucket) / stepSeconds));
    const effectiveDelta = isLatestBar ? delta * secFraction : delta;
    const close = Math.max(baseAnchor * 0.5, open + effectiveDelta);
    const wickUp = Math.abs(Math.sin(time * 0.13 + seed)) * volatility * (isLatestBar ? 0.25 : 0.55);
    const wickDown = Math.abs(Math.cos(time * 0.17 + seed)) * volatility * (isLatestBar ? 0.25 : 0.55);
    const high = Math.max(open, close) + wickUp;
    const low = Math.min(open, close) - wickDown;
    const volume = Number(
      (120 + Math.abs(delta / Math.max(volatility, 1e-9)) * 280 + (seed % 90)).toFixed(2)
    );

    candles.push({
      time,
      open: Number(open.toFixed(asset.decimals)),
      high: Number(high.toFixed(asset.decimals)),
      low: Number(low.toFixed(asset.decimals)),
      close: Number(close.toFixed(asset.decimals)),
      volume,
    });
    prevClose = close;
  }

  return candles;
}

async function fetchBinanceKlines(
  binanceSymbol: string,
  binanceInterval: string,
  limit: number
): Promise<Candle[]> {
  const endpoints = [
    `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(binanceSymbol)}&interval=${encodeURIComponent(binanceInterval)}&limit=${limit}`,
    `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(binanceSymbol)}&interval=${encodeURIComponent(binanceInterval)}&limit=${limit}`,
  ];

  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timer);
      if (!resp.ok) continue;
      const raw = (await resp.json()) as unknown[];
      if (!Array.isArray(raw) || raw.length === 0) continue;

      const candles: Candle[] = raw
        .filter((row): row is unknown[] => Array.isArray(row) && row.length >= 6)
        .map((row) => ({
          time: Math.floor(Number(row[0]) / 1000),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5]),
        }))
        .filter((c) => Number.isFinite(c.close) && c.close > 0);

      if (candles.length >= 10) {
        return candles;
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return [];
}

interface YahooChartCacheEntry {
  fetchedAt: number;
  candles: Candle[];
}

const yahooChartCache = new Map<string, YahooChartCacheEntry>();
const yahooFailureCooldown = new Map<string, number>();
const YAHOO_CHART_TTL_MS = 18_000;
const YAHOO_FAIL_COOLDOWN_MS = 25_000;

function mapIntervalToYahoo(interval: string): { yahooInterval: string; range: string } {
  switch (interval) {
    case '1m':
      return { yahooInterval: '1m', range: '1d' };
    case '2m':
      return { yahooInterval: '2m', range: '1d' };
    case '5m':
      return { yahooInterval: '5m', range: '5d' };
    case '15m':
      return { yahooInterval: '15m', range: '5d' };
    case '1h':
      return { yahooInterval: '60m', range: '1mo' };
    case '4h':
      return { yahooInterval: '60m', range: '3mo' };
    case '1d':
      return { yahooInterval: '1d', range: '6mo' };
    default:
      return { yahooInterval: '1m', range: '1d' };
  }
}

export async function fetchYahooChartCandles(
  yahooSymbol: string,
  interval: string,
  limit: number
): Promise<Candle[]> {
  // Yahoo Finance blocks browser CORS preflight/requests; execute server-side (Node/Express) only.
  if (typeof window !== 'undefined') return [];

  const cacheKey = `${yahooSymbol}:${interval}`;
  const cached = yahooChartCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < YAHOO_CHART_TTL_MS && cached.candles.length >= 10) {
    return cached.candles.slice(-limit);
  }
  const lastFailAt = yahooFailureCooldown.get(cacheKey);
  if (lastFailAt && Date.now() - lastFailAt < YAHOO_FAIL_COOLDOWN_MS) {
    return cached?.candles.slice(-limit) ?? [];
  }

  const { yahooInterval, range } = mapIntervalToYahoo(interval);
  const endpoints = [
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=${yahooInterval}&range=${range}`,
    `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=${yahooInterval}&range=${range}`,
  ];

  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0 (compatible; ABBotScanner/1.0)',
        },
      });
      clearTimeout(timer);
      if (!resp.ok) continue;

      const json = (await resp.json()) as {
        chart?: {
          result?: Array<{
            timestamp?: number[];
            indicators?: {
              quote?: Array<{
                open?: Array<number | null>;
                high?: Array<number | null>;
                low?: Array<number | null>;
                close?: Array<number | null>;
                volume?: Array<number | null>;
              }>;
            };
          }>;
        };
      };

      const res = json?.chart?.result?.[0];
      const ts = res?.timestamp;
      const quote = res?.indicators?.quote?.[0];
      if (!Array.isArray(ts) || !quote || !Array.isArray(quote.close)) continue;

      const parsed: Candle[] = [];
      for (let i = 0; i < ts.length; i++) {
        const c = quote.close[i];
        const o = quote.open?.[i] ?? c;
        const h = quote.high?.[i] ?? c;
        const l = quote.low?.[i] ?? c;
        const v = quote.volume?.[i] ?? 100;
        if (
          typeof ts[i] === 'number' &&
          typeof c === 'number' &&
          Number.isFinite(c) &&
          c > 0 &&
          typeof o === 'number' &&
          typeof h === 'number' &&
          typeof l === 'number'
        ) {
          parsed.push({
            time: Math.floor(ts[i]),
            open: o,
            high: Math.max(h, o, c),
            low: Math.min(l, o, c),
            close: c,
            volume: typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 100,
          });
        }
      }

      if (parsed.length >= 10) {
        yahooFailureCooldown.delete(cacheKey);
        yahooChartCache.set(cacheKey, { fetchedAt: Date.now(), candles: parsed });
        return parsed.slice(-limit);
      }
    } catch {
      clearTimeout(timer);
    }
  }

  yahooFailureCooldown.set(cacheKey, Date.now());
  return cached?.candles.slice(-limit) ?? [];
}

/**
 * Fetches exact real-time spot price from Binance ticker for accurate active/expiry settlement.
 */
export async function fetchLiveBinanceSpotPrice(binanceSymbol: string): Promise<number | null> {
  const endpoints = [
    `https://data-api.binance.vision/api/v3/ticker/price?symbol=${encodeURIComponent(binanceSymbol)}`,
    `https://api.binance.com/api/v3/ticker/price?symbol=${encodeURIComponent(binanceSymbol)}`,
  ];

  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2200);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timer);
      if (!resp.ok) continue;
      const data = (await resp.json()) as { price?: string };
      const p = Number(data?.price);
      if (Number.isFinite(p) && p > 0) return p;
    } catch {
      clearTimeout(timer);
    }
  }
  return null;
}

const marketCandlesCache = new Map<
  string,
  { fetchedAt: number; data: { source: 'live' | 'simulated'; candles: Candle[] } }
>();
const marketCandlesInFlight = new Map<
  string,
  Promise<{ source: 'live' | 'simulated'; candles: Candle[] }>
>();
const MARKET_CANDLES_TTL_MS = 750;

function rescaleCandlesToSpot(candles: Candle[], spot: number, decimals: number): Candle[] {
  if (candles.length === 0 || !Number.isFinite(spot) || spot <= 0) return candles;
  const lastClose = candles[candles.length - 1].close;
  if (!Number.isFinite(lastClose) || lastClose <= 0) return candles;
  const factor = spot / lastClose;
  if (factor < 0.75 || factor > 1.35) return candles;
  return candles.map((c) => ({
    ...c,
    open: Number((c.open * factor).toFixed(decimals)),
    high: Number((c.high * factor).toFixed(decimals)),
    low: Number((c.low * factor).toFixed(decimals)),
    close: Number((c.close * factor).toFixed(decimals)),
  }));
}

async function fetchBtcGoldRatioCandles(interval: string, limit: number, decimals: number): Promise<Candle[]> {
  const fetchLimit = interval === '2m' ? Math.min(500, Math.max(60, limit * 2 + 4)) : limit;
  const binanceIv = interval === '2m' ? '1m' : interval;
  const [btcRaw, paxgRaw, xauSpot] = await Promise.all([
    fetchBinanceKlines('BTCUSDT', binanceIv, fetchLimit),
    fetchBinanceKlines('PAXGUSDT', binanceIv, fetchLimit),
    fetchLiveGoldApiSpot('XAU'),
  ]);
  const btcBars = interval === '2m' ? aggregateCandlesToInterval(btcRaw, 120).slice(-limit) : btcRaw;
  let goldBars = interval === '2m' ? aggregateCandlesToInterval(paxgRaw, 120).slice(-limit) : paxgRaw;
  if (btcBars.length < 10 || goldBars.length < 10) return [];
  if (xauSpot && xauSpot > 0) {
    goldBars = rescaleCandlesToSpot(goldBars, xauSpot, 2);
  }

  const goldByTime = new Map<number, Candle>();
  for (const g of goldBars) goldByTime.set(g.time, g);

  const out: Candle[] = [];
  for (const b of btcBars) {
    const g = goldByTime.get(b.time) ?? goldBars[goldBars.length - 1];
    if (!g || g.close <= 0 || g.open <= 0) continue;
    const open = Number((b.open / g.open).toFixed(decimals));
    const close = Number((b.close / g.close).toFixed(decimals));
    const high = Number(Math.max(open, close, b.high / Math.max(g.low, 1)).toFixed(decimals));
    const low = Number(Math.min(open, close, b.low / Math.max(g.high, 1)).toFixed(decimals));
    out.push({
      time: b.time,
      open,
      high,
      low,
      close,
      volume: Number((b.volume + g.volume).toFixed(2)),
    });
  }
  return out.slice(-limit);
}

async function fetchMarketCandlesDataUncached(
  symbol: string,
  interval: string,
  limit: number
): Promise<{ source: 'live' | 'simulated'; candles: Candle[] }> {
  const asset = getAssetBySymbol(symbol);
  if (symbol === 'BTCXAU' || symbol === 'BTCXAU_OTC') {
    const ratioCandles = await fetchBtcGoldRatioCandles(interval, limit, asset.decimals);
    if (ratioCandles.length >= 10) {
      return { source: 'live', candles: ratioCandles };
    }
  }

  const binanceTarget = asset.binanceSymbol ?? asset.spotBinanceSymbol;

  // 1. Live Binance OHLCV klines (covers live crypto, Gold basis, and Crypto OTC benchmarks)
  if (binanceTarget) {
    let direct: Candle[] = [];
    if (interval === '2m') {
      const raw1m = await fetchBinanceKlines(
        binanceTarget,
        '1m',
        Math.min(500, Math.max(40, limit * 2 + 4))
      );
      if (raw1m.length >= 20) {
        direct = aggregateCandlesToInterval(raw1m, 120).slice(-limit);
      }
    } else {
      direct = await fetchBinanceKlines(binanceTarget, interval, limit);
    }
    if (direct.length >= 10) {
      if (asset.goldApiSymbol === 'XAU') {
        const xauSpot = await fetchLiveGoldApiSpot('XAU');
        if (xauSpot && xauSpot > 0) {
          return { source: 'live', candles: rescaleCandlesToSpot(direct, xauSpot, asset.decimals) };
        }
      }
      return { source: 'live', candles: direct };
    }
  }

  // 2. Live Metals Spot API (XAU/USD Gold & XAG/USD Silver) + FX Spot Rate (Coinbase / Open ER)
  if (asset.goldApiSymbol) {
    const metalSpot = await fetchLiveGoldApiSpot(asset.goldApiSymbol);
    if (metalSpot && metalSpot > 0) {
      return {
        source: 'live',
        candles: generateFallbackCandles(symbol, interval, limit, metalSpot),
      };
    }
  }

  if (asset.coinbasePair) {
    const cbSpot = await fetchLiveCoinbaseSpotPrice(asset.coinbasePair);
    if (cbSpot && cbSpot > 0) {
      return {
        source: 'live',
        candles: generateFallbackCandles(symbol, interval, limit, cbSpot),
      };
    }
  }

  if (asset.fxBase && asset.fxQuote) {
    const rates = await fetchLiveUsdFxRates();
    if (rates) {
      const liveCross = computeLiveCrossRate(rates, asset.fxBase, asset.fxQuote);
      if (liveCross && liveCross > 0) {
        return {
          source: 'live',
          candles: generateFallbackCandles(symbol, interval, limit, liveCross),
        };
      }
    }
  }

  // 3. Real Yahoo Finance intraday/swing OHLCV fallback for Commodities/Stocks/Indices
  if (asset.yahooSymbol) {
    const rawYahoo = await fetchYahooChartCandles(
      asset.yahooSymbol,
      interval,
      interval === '4h' ? Math.min(480, limit * 4 + 8) : limit
    );
    const yahooCandles =
      interval === '4h' && rawYahoo.length >= 8
        ? aggregateCandlesToInterval(rawYahoo, 14400).slice(-limit)
        : rawYahoo;
    if (yahooCandles.length >= 10) {
      return { source: 'live', candles: yahooCandles };
    }
  }

  return {
    source: 'simulated',
    candles: generateFallbackCandles(symbol, interval, limit),
  };
}

export async function fetchMarketCandlesData(
  symbol: string,
  interval: string,
  limit: number
): Promise<{ source: 'live' | 'simulated'; candles: Candle[] }> {
  const key = `${symbol}:${interval}:${limit}`;
  const now = Date.now();
  const cached = marketCandlesCache.get(key);
  if (cached && now - cached.fetchedAt < MARKET_CANDLES_TTL_MS) {
    return cached.data;
  }

  let pending = marketCandlesInFlight.get(key);
  if (!pending) {
    pending = fetchMarketCandlesDataUncached(symbol, interval, limit)
      .then((data) => {
        if (marketCandlesCache.size >= 300) {
          const oldest = marketCandlesCache.keys().next().value;
          if (oldest) marketCandlesCache.delete(oldest);
        }
        marketCandlesCache.set(key, { fetchedAt: Date.now(), data });
        return data;
      })
      .finally(() => {
        marketCandlesInFlight.delete(key);
      });
    marketCandlesInFlight.set(key, pending);
  }
  return pending;
}

export type MultiTimeframeCandleBundle = Record<'1d' | '1h' | '5m' | '2m' | '1m', Candle[]>;

const mtfBundleCache = new Map<string, { fetchedAt: number; bundle: MultiTimeframeCandleBundle }>();
const mtfBundleInFlight = new Map<string, Promise<MultiTimeframeCandleBundle>>();
const MTF_BUNDLE_TTL_MS = 10_000;

export async function fetchServerMultiTimeframeBundle(
  symbol: string
): Promise<MultiTimeframeCandleBundle> {
  const cached = mtfBundleCache.get(symbol);
  if (cached && Date.now() - cached.fetchedAt < MTF_BUNDLE_TTL_MS) {
    return cached.bundle;
  }

  let pending = mtfBundleInFlight.get(symbol);
  if (!pending) {
    pending = (async () => {
      const [d1, h1, m5, m1] = await Promise.all([
        fetchMarketCandlesData(symbol, '1d', 60),
        fetchMarketCandlesData(symbol, '1h', 60),
        fetchMarketCandlesData(symbol, '5m', 60),
        fetchMarketCandlesData(symbol, '1m', 140),
      ]);

      const candles1m = m1.candles.slice(-80);
      const candles2m =
        m1.candles.length >= 24
          ? aggregateCandlesToInterval(m1.candles, 120).slice(-65)
          : (await fetchMarketCandlesData(symbol, '2m', 60)).candles;

      const bundle: MultiTimeframeCandleBundle = {
        '1d': d1.candles,
        '1h': h1.candles,
        '5m': m5.candles,
        '2m': candles2m,
        '1m': candles1m,
      };
      if (mtfBundleCache.size >= 120) {
        const oldest = mtfBundleCache.keys().next().value;
        if (oldest) mtfBundleCache.delete(oldest);
      }
      mtfBundleCache.set(symbol, { fetchedAt: Date.now(), bundle });
      return bundle;
    })().finally(() => {
      mtfBundleInFlight.delete(symbol);
    });
    mtfBundleInFlight.set(symbol, pending);
  }
  return pending;
}

/**
 * Fetches all 5 institutional timeframes (1D -> 1H -> 5m -> 2m -> 1m) in parallel for top-down scanning.
 */
export async function fetchMultiTimeframeBundle(
  symbol: string
): Promise<MultiTimeframeCandleBundle> {
  if (typeof window !== 'undefined') {
    try {
      const resp = await fetch(`/api/market/mtf?symbol=${encodeURIComponent(symbol)}`, {
        credentials: 'same-origin',
      });
      if (resp.ok) {
        const json = (await resp.json()) as { bundle?: MultiTimeframeCandleBundle };
        if (json?.bundle && Array.isArray(json.bundle['1m']) && json.bundle['1m'].length >= 10) {
          return json.bundle;
        }
      }
    } catch {
      // fall back to direct browser calls
    }
  }
  return fetchServerMultiTimeframeBundle(symbol);
}

