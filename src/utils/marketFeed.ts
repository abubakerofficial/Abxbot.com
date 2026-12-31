import { getAssetBySymbol } from '../data/assets.ts';
import type { Candle, MarketSessionStatus } from '../types/trading.ts';
import { getMarketSessionStatus } from './marketHours.ts';
import {
  computeSpreadPips,
  getFreshExnessCandles,
  getFreshExnessTick,
  mapToExnessSymbol,
  type FeedSourceType,
} from './exnessBridge.ts';

export const ALLOWED_INTERVALS = new Set(['1m', '2m', '5m', '10m', '15m', '20m', '30m', '1h', '2h', '4h', '1d']);

interface FxRateCache {
  fetchedAt: number;
  rates: Record<string, number>;
}

export interface SwissquoteBboQuote {
  bid: number;
  ask: number;
  mid: number;
  ts: number;
  ageMs: number;
}

const upstreamAgeCache = new Map<string, { ageMs: number; recordedAt: number }>();
const swissquoteCache = new Map<string, { fetchedAt: number; quote: SwissquoteBboQuote }>();
const swissquoteInFlight = new Map<string, Promise<SwissquoteBboQuote | null>>();
const SWISSQUOTE_TTL_MS = 50;
// Keeps real metals (XAU/USD, XAG/USD) strictly anchored to Swissquote/Exness spot even during brief timeouts
const metalBasisCache = new Map<string, { offset: number; updatedAt: number; sqMid: number }>();

function recordMetalBasis(symbol: string, sqMid: number, fapiPrice: number): void {
  if (!Number.isFinite(sqMid) || !Number.isFinite(fapiPrice) || sqMid <= 0 || fapiPrice <= 0) return;
  const rawOffset = sqMid - fapiPrice;
  // Sanity limit: Gold/Silver perp basis stays well within 3% of interbank spot
  if (Math.abs(rawOffset) / sqMid > 0.03) return;
  const prev = metalBasisCache.get(symbol);
  const smoothed =
    prev && Date.now() - prev.updatedAt < 60_000 ? prev.offset * 0.6 + rawOffset * 0.4 : rawOffset;
  metalBasisCache.set(symbol, { offset: smoothed, updatedAt: Date.now(), sqMid });
}

function getMetalBasisOffset(symbol: string, maxAgeMs = 10 * 60_000): number | null {
  const hit = metalBasisCache.get(symbol);
  if (!hit || Date.now() - hit.updatedAt > maxAgeMs) return null;
  return hit.offset;
}

export function recordUpstreamQuoteAge(symbolOrPair: string, ageMs: number): void {
  if (!Number.isFinite(ageMs) || ageMs < 0) return;
  upstreamAgeCache.set(symbolOrPair, { ageMs, recordedAt: Date.now() });
}

export function getUpstreamQuoteAgeMs(symbol: string): number | null {
  const asset = getAssetBySymbol(symbol);
  const direct = upstreamAgeCache.get(symbol);
  const bySq = asset.swissquotePair ? upstreamAgeCache.get(asset.swissquotePair) : undefined;
  const hit = direct ?? bySq;
  if (!hit || Date.now() - hit.recordedAt > 60_000) return null;
  return hit.ageMs;
}

export function getLatestSwissquoteQuote(symbol: string): SwissquoteBboQuote | null {
  const asset = getAssetBySymbol(symbol);
  if (!asset.swissquotePair) return null;
  const hit = swissquoteCache.get(asset.swissquotePair);
  if (!hit || Date.now() - hit.fetchedAt > 30_000) return null;
  return {
    ...hit.quote,
    ageMs: Math.max(0, Date.now() - hit.quote.ts),
  };
}

export async function fetchSwissquoteQuote(pair: string): Promise<SwissquoteBboQuote | null> {
  if (typeof window !== 'undefined') return null;
  const parts = pair.split('/');
  if (parts.length !== 2) return null;
  const [base, quote] = parts;
  const existing = swissquoteCache.get(pair);
  if (existing && Date.now() - existing.fetchedAt < SWISSQUOTE_TTL_MS) {
    return {
      ...existing.quote,
      ageMs: Math.max(0, Date.now() - existing.quote.ts),
    };
  }
  let pending = swissquoteInFlight.get(pair);
  if (!pending) {
    pending = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2200);
      try {
        const resp = await fetch(
          `https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/${encodeURIComponent(base)}/${encodeURIComponent(quote)}`,
          {
            signal: controller.signal,
            headers: {
              Accept: 'application/json',
              'User-Agent': 'Mozilla/5.0 (compatible; ABBotScanner/1.0)',
            },
          }
        );
        clearTimeout(timer);
        if (!resp.ok) return existing?.quote ?? null;
        const json = (await resp.json()) as Array<{
          ts?: number;
          spreadProfilePrices?: Array<{
            spreadProfile?: string;
            bid?: number;
            ask?: number;
          }>;
        }>;
        if (!Array.isArray(json) || json.length === 0) return existing?.quote ?? null;
        const top = json[0];
        const prices = Array.isArray(top?.spreadProfilePrices) ? top.spreadProfilePrices : [];
        const preferred =
          prices.find((p) => p.spreadProfile === 'standard') ??
          prices.find((p) => p.spreadProfile === 'prime') ??
          prices[0];
        const bid = Number(preferred?.bid);
        const ask = Number(preferred?.ask);
        const ts = Number(top?.ts) || Date.now();
        if (Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask > 0) {
          const mid = (bid + ask) / 2;
          const ageMs = Math.max(0, Date.now() - ts);
          const result: SwissquoteBboQuote = { bid, ask, mid, ts, ageMs };
          swissquoteCache.set(pair, { fetchedAt: Date.now(), quote: result });
          recordUpstreamQuoteAge(pair, ageMs);
          return result;
        }
      } catch {
        clearTimeout(timer);
      }
      return existing?.quote ?? null;
    })().finally(() => {
      swissquoteInFlight.delete(pair);
    });
    swissquoteInFlight.set(pair, pending);
  }
  return pending;
}

const fapiSpotCache = new Map<string, { fetchedAt: number; price: number }>();
const fapiSpotInFlight = new Map<string, Promise<number | null>>();

export async function fetchLiveBinanceFapiSpotPrice(fapiSymbol: string): Promise<number | null> {
  const existing = fapiSpotCache.get(fapiSymbol);
  if (existing && Date.now() - existing.fetchedAt < 200) {
    return existing.price;
  }
  let pending = fapiSpotInFlight.get(fapiSymbol);
  if (!pending) {
    pending = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1600);
      try {
        const resp = await fetch(
          `https://fapi.binance.com/fapi/v1/ticker/price?symbol=${encodeURIComponent(fapiSymbol)}`,
          {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          }
        );
        clearTimeout(timer);
        if (!resp.ok) return existing?.price ?? null;
        const data = (await resp.json()) as { price?: string };
        const p = Number(data?.price);
        if (Number.isFinite(p) && p > 0) {
          fapiSpotCache.set(fapiSymbol, { fetchedAt: Date.now(), price: p });
          return p;
        }
      } catch {
        clearTimeout(timer);
      }
      return existing?.price ?? null;
    })().finally(() => {
      fapiSpotInFlight.delete(fapiSymbol);
    });
    fapiSpotInFlight.set(fapiSymbol, pending);
  }
  return pending;
}

const fapiKlineCache = new Map<string, { fetchedAt: number; candles: Candle[] }>();

export async function fetchBinanceFapiKlines(
  fapiSymbol: string,
  binanceInterval: string,
  limit: number
): Promise<Candle[]> {
  const key = `${fapiSymbol}:${binanceInterval}:${limit}`;
  const cached = fapiKlineCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < 350 && cached.candles.length >= 10) {
    return cached.candles;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2800);
  try {
    const resp = await fetch(
      `https://fapi.binance.com/fapi/v1/klines?symbol=${encodeURIComponent(fapiSymbol)}&interval=${encodeURIComponent(binanceInterval)}&limit=${limit}`,
      {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      }
    );
    clearTimeout(timer);
    if (!resp.ok) return cached?.candles ?? [];
    const raw = (await resp.json()) as unknown[];
    if (!Array.isArray(raw) || raw.length === 0) return cached?.candles ?? [];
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
      fapiKlineCache.set(key, { fetchedAt: Date.now(), candles });
      return candles;
    }
  } catch {
    clearTimeout(timer);
  }
  return cached?.candles ?? [];
}

const krakenCache = new Map<string, { fetchedAt: number; candles: Candle[] }>();

function mapIntervalToKrakenMinutes(interval: string): number {
  switch (interval) {
    case '1m':
    case '2m':
      return 1;
    case '5m':
      return 5;
    case '15m':
      return 15;
    case '1h':
      return 60;
    case '2h':
      return 120;
    case '4h':
      return 240;
    case '1d':
      return 1440;
    default:
      return 1;
  }
}

const krakenInFlight = new Map<string, Promise<Candle[]>>();

export async function fetchKrakenOhlcCandles(
  krakenPair: string,
  interval: string,
  limit: number
): Promise<Candle[]> {
  const kMin = mapIntervalToKrakenMinutes(interval);
  const key = `${krakenPair}:${kMin}`;
  const cached = krakenCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < 12_000 && cached.candles.length >= 10) {
    const out = interval === '2m' ? aggregateCandlesToInterval(cached.candles, 120) : cached.candles;
    return out.slice(-limit);
  }
  const existingFlight = krakenInFlight.get(key);
  if (existingFlight) {
    const bars = await existingFlight;
    const out = interval === '2m' ? aggregateCandlesToInterval(bars, 120) : bars;
    return out.slice(-limit);
  }
  const pending = (async (): Promise<Candle[]> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2400);
    try {
      const resp = await fetch(
        `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(krakenPair)}&interval=${kMin}`,
        {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        }
      );
      clearTimeout(timer);
      if (!resp.ok) return cached?.candles ?? [];
      const json = (await resp.json()) as {
        result?: Record<string, unknown>;
      };
      const resObj = json?.result;
      if (!resObj || typeof resObj !== 'object') return cached?.candles ?? [];
      let rows: unknown[] = [];
      for (const [k, v] of Object.entries(resObj)) {
        if (k !== 'last' && Array.isArray(v) && v.length > 0) {
          rows = v;
          break;
        }
      }
      const parsed: Candle[] = rows
        .filter((r): r is unknown[] => Array.isArray(r) && r.length >= 5)
        .map((r) => ({
          time: Math.floor(Number(r[0])),
          open: Number(r[1]),
          high: Number(r[2]),
          low: Number(r[3]),
          close: Number(r[4]),
          volume: Number(r[6]) > 0 ? Number(r[6]) : 100,
        }))
        .filter((c) => Number.isFinite(c.close) && c.close > 0);
      const normalized = sanitizeChronologicalCandles(parsed);
      if (normalized.length >= 10) {
        krakenCache.set(key, { fetchedAt: Date.now(), candles: normalized });
        return normalized;
      }
    } catch {
      clearTimeout(timer);
    }
    return cached?.candles ?? [];
  })().finally(() => {
    krakenInFlight.delete(key);
  });
  krakenInFlight.set(key, pending);
  const full = await pending;
  const out = interval === '2m' ? aggregateCandlesToInterval(full, 120) : full;
  return out.slice(-limit);
}

const liveTickBuffer = new Map<string, Array<{ timeMs: number; price: number }>>();

export function recordLiveTickForPair(symbol: string, price: number, timeMs = Date.now()): void {
  if (!Number.isFinite(price) || price <= 0) return;
  const arr = liveTickBuffer.get(symbol) ?? [];
  const prev = arr[arr.length - 1];
  if (prev && prev.price === price && timeMs - prev.timeMs < 150) return;
  arr.push({ timeMs, price });
  if (arr.length > 1800) {
    arr.splice(0, arr.length - 1800);
  }
  liveTickBuffer.set(symbol, arr);
}

function foldLiveSpotAndBuffer(
  candles: Candle[],
  symbol: string,
  latestSpot: number | null,
  interval: string,
  decimals: number,
  allowExtendBucket: boolean
): Candle[] {
  if (candles.length === 0) return candles;
  const stepSeconds = getIntervalStepSeconds(interval);
  const working = candles.map((c) => ({ ...c }));
  const ticks = liveTickBuffer.get(symbol) ?? [];

  const currentBucketStartMs = working[working.length - 1].time * 1000;
  for (const tk of ticks) {
    // Only replay ticks inside the forming/future candle bucket so historical bars stay clean
    if (tk.timeMs < currentBucketStartMs) continue;
    const rounded = Number(tk.price.toFixed(decimals));
    const bucket = Math.floor(tk.timeMs / 1000 / stepSeconds) * stepSeconds;
    const last = working[working.length - 1];
    if (bucket < last.time) continue;
    // Ignore cross-basis outlier ticks that jump >0.22% in a single tick (~$7.90 on Gold, ~23p on EUR/USD)
    if (last.close > 0 && Math.abs(rounded - last.close) / last.close > 0.0022) continue;
    if (bucket > last.time) {
      if (!allowExtendBucket) continue;
      working.push({
        time: bucket,
        open: last.close,
        high: Math.max(last.close, rounded),
        low: Math.min(last.close, rounded),
        close: rounded,
        volume: 12,
      });
    } else {
      last.high = Number(Math.max(last.high, rounded).toFixed(decimals));
      last.low = Number(Math.min(last.low, rounded).toFixed(decimals));
      last.close = rounded;
    }
  }

  if (latestSpot && Number.isFinite(latestSpot) && latestSpot > 0) {
    const rounded = Number(latestSpot.toFixed(decimals));
    const last = working[working.length - 1];
    const nowBucket = Math.floor(Date.now() / 1000 / stepSeconds) * stepSeconds;
    if (last.close <= 0 || Math.abs(rounded - last.close) / last.close <= 0.005) {
      if (allowExtendBucket && nowBucket > last.time) {
        working.push({
          time: nowBucket,
          open: last.close,
          high: Number(Math.max(last.close, rounded).toFixed(decimals)),
          low: Number(Math.min(last.close, rounded).toFixed(decimals)),
          close: rounded,
          volume: 12,
        });
      } else {
        last.high = Number(Math.max(last.high, rounded).toFixed(decimals));
        last.low = Number(Math.min(last.low, rounded).toFixed(decimals));
        last.close = rounded;
      }
    }
  }

  return working.slice(-260);
}

const goldApiCache = new Map<'XAU' | 'XAG', { fetchedAt: number; price: number }>();
const goldApiInFlight = new Map<'XAU' | 'XAG', Promise<number | null>>();
const GOLD_API_TTL_MS = 800;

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
const FX_CACHE_TTL_MS = 2_000;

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

export function sanitizeChronologicalCandles(candles: Candle[]): Candle[] {
  if (candles.length <= 1) return candles;
  const byTime = new Map<number, Candle>();
  for (const c of candles) {
    if (!Number.isFinite(c.time) || !Number.isFinite(c.close) || c.close <= 0) continue;
    byTime.set(c.time, c);
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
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
    case '10m':
      return 600;
    case '15m':
      return 900;
    case '20m':
      return 1200;
    case '30m':
      return 1800;
    case '1h':
      return 3600;
    case '2h':
      return 7200;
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
const yahooChartInFlight = new Map<string, Promise<Candle[]>>();
const yahooFailureCooldown = new Map<string, number>();
const YAHOO_CHART_TTL_MS = 15_000;
const YAHOO_FAIL_COOLDOWN_MS = 45_000;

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
    case '2h':
      return { yahooInterval: '60m', range: '2mo' };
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
  const inFlight = yahooChartInFlight.get(cacheKey);
  if (inFlight) {
    const bars = await inFlight;
    return bars.slice(-limit);
  }

  const pending = (async (): Promise<Candle[]> => {
    const { yahooInterval, range } = mapIntervalToYahoo(interval);
    const endpoints = [
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=${yahooInterval}&range=${range}`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=${yahooInterval}&range=${range}`,
    ];

    for (const url of endpoints) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2200);
      try {
        const resp = await fetch(url, {
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
            'User-Agent': 'Mozilla/5.0 (compatible; ABBotScanner/1.0)',
          },
        });
        clearTimeout(timer);
        if (resp.status === 429) {
          // Stop hammering query2 immediately when Yahoo rate-limits us
          break;
        }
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

        const normalized = sanitizeChronologicalCandles(parsed);
        if (normalized.length >= 10) {
          yahooFailureCooldown.delete(cacheKey);
          yahooChartCache.set(cacheKey, { fetchedAt: Date.now(), candles: normalized });
          return normalized;
        }
      } catch {
        clearTimeout(timer);
      }
    }

    yahooFailureCooldown.set(cacheKey, Date.now());
    return cached?.candles ?? [];
  })().finally(() => {
    yahooChartInFlight.delete(cacheKey);
  });

  yahooChartInFlight.set(cacheKey, pending);
  const full = await pending;
  return full.slice(-limit);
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
const MARKET_CANDLES_TTL_MS = 150;

/**
 * Aligns futures/proxy candles to an authoritative broker spot price (e.g. Exness / Swissquote BBO).
 * Uses exact additive offset when spot is within 3% so every candle's dollar/pip wick height stays untouched.
 */
export function alignCandlesToBrokerSpot(
  candles: Candle[],
  spot: number,
  decimals: number
): Candle[] {
  if (candles.length === 0 || !Number.isFinite(spot) || spot <= 0) return candles;
  const lastClose = candles[candles.length - 1].close;
  if (!Number.isFinite(lastClose) || lastClose <= 0) return candles;
  const relDiff = Math.abs((spot - lastClose) / lastClose);
  if (relDiff > 0.25) return candles;
  if (relDiff <= 0.03) {
    const delta = spot - lastClose;
    return candles.map((c) => ({
      ...c,
      open: Number((c.open + delta).toFixed(decimals)),
      high: Number((c.high + delta).toFixed(decimals)),
      low: Number((c.low + delta).toFixed(decimals)),
      close: Number((c.close + delta).toFixed(decimals)),
    }));
  }
  const factor = spot / lastClose;
  return candles.map((c) => ({
    ...c,
    open: Number((c.open * factor).toFixed(decimals)),
    high: Number((c.high * factor).toFixed(decimals)),
    low: Number((c.low * factor).toFixed(decimals)),
    close: Number((c.close * factor).toFixed(decimals)),
  }));
}

function rescaleCandlesToSpot(candles: Candle[], spot: number, decimals: number): Candle[] {
  return alignCandlesToBrokerSpot(candles, spot, decimals);
}

/**
 * Checks whether an FX OHLC feed has active candle movement (rejects frozen/flat Kraken 1m bars
 * like EURGBP 10/12 flat or USDJPY/EURJPY 12/12 flat).
 */
export function areFxCandlesHealthy(candles: Candle[]): boolean {
  if (candles.length < 10) return false;
  const recent = candles.slice(-12);
  const flatCount = recent.filter((c) => c.high <= c.low).length;
  const uniqueCloses = new Set(recent.map((c) => c.close)).size;
  return flatCount / recent.length < 0.45 && uniqueCloses >= 4;
}

/**
 * Picks the cleanest interbank FX candle stream between Kraken and Yahoo Finance,
 * preferring active bars closest to live Swissquote BBO and cleanly removing small basis offsets
 * so forming candles never show fake vertical cliff spikes.
 */
export function pickHealthiestFxCandles(
  krakenBars: Candle[],
  yahooBars: Candle[],
  sqMid: number | null,
  decimals: number
): Candle[] {
  const kHealthy = areFxCandlesHealthy(krakenBars);
  const yHealthy = areFxCandlesHealthy(yahooBars);

  let chosen: Candle[] = [];
  if (kHealthy && yHealthy) {
    if (sqMid && sqMid > 0) {
      const kDiff = Math.abs(krakenBars[krakenBars.length - 1].close - sqMid) / sqMid;
      const yDiff = Math.abs(yahooBars[yahooBars.length - 1].close - sqMid) / sqMid;
      chosen = yDiff < kDiff ? yahooBars : krakenBars;
    } else {
      chosen = krakenBars;
    }
  } else if (yHealthy) {
    chosen = yahooBars;
  } else if (kHealthy) {
    chosen = krakenBars;
  } else {
    chosen = yahooBars.length >= 10 ? yahooBars : krakenBars;
  }

  if (chosen.length >= 10 && sqMid && sqMid > 0) {
    const lastClose = chosen[chosen.length - 1].close;
    const relGap = lastClose > 0 ? Math.abs(sqMid - lastClose) / lastClose : 0;
    if (relGap > 0.00012 && relGap <= 0.03) {
      return alignCandlesToBrokerSpot(chosen, sqMid, decimals);
    }
  }
  return chosen;
}

const KRAKEN_CROSS_RECIPES: Record<string, { legA: string; legB: string; op: 'mul' | 'div' }> = {
  CADCHF: { legA: 'USDCHF', legB: 'USDCAD', op: 'div' },
  GBPJPY: { legA: 'GBPUSD', legB: 'USDJPY', op: 'mul' },
  GBPCHF: { legA: 'GBPUSD', legB: 'USDCHF', op: 'mul' },
  GBPCAD: { legA: 'GBPUSD', legB: 'USDCAD', op: 'mul' },
  GBPAUD: { legA: 'GBPUSD', legB: 'AUDUSD', op: 'div' },
  AUDCHF: { legA: 'AUDUSD', legB: 'USDCHF', op: 'mul' },
  AUDCAD: { legA: 'AUDUSD', legB: 'USDCAD', op: 'mul' },
  CADJPY: { legA: 'USDJPY', legB: 'USDCAD', op: 'div' },
  CHFJPY: { legA: 'USDJPY', legB: 'USDCHF', op: 'div' },
};

/**
 * Pure helper: derives live OHLC cross candles from two timestamp-aligned FX major series
 * (e.g. CADCHF = USDCHF / USDCAD, GBPJPY = GBPUSD * USDJPY) and optionally anchors smoothly
 * to the live Swissquote spot quote.
 */
export function deriveCrossCandles(
  barsA: Candle[],
  barsB: Candle[],
  op: 'mul' | 'div',
  decimals: number,
  anchorSpot: number | null = null
): Candle[] {
  if (barsA.length < 10 || barsB.length < 10) return [];
  const mapB = new Map<number, Candle>();
  for (const bar of barsB) {
    if (bar.close > 0 && bar.open > 0 && bar.low > 0 && bar.high > 0) {
      mapB.set(bar.time, bar);
    }
  }
  const combine = (a: number, b: number) => (op === 'mul' ? a * b : a / Math.max(b, 1e-9));
  const out: Candle[] = [];
  for (const a of barsA) {
    const b = mapB.get(a.time);
    if (!b || a.close <= 0 || a.open <= 0 || a.low <= 0 || a.high <= 0) continue;
    const open = combine(a.open, b.open);
    const close = combine(a.close, b.close);
    const hiCandidate = op === 'mul' ? a.high * b.high : a.high / Math.max(b.low, 1e-9);
    const loCandidate = op === 'mul' ? a.low * b.low : a.low / Math.max(b.high, 1e-9);
    const high = Math.max(open, close, hiCandidate);
    const low = Math.min(open, close, loCandidate);
    if (!Number.isFinite(open) || !Number.isFinite(close) || close <= 0) continue;
    out.push({
      time: a.time,
      open: Number(open.toFixed(decimals)),
      high: Number(high.toFixed(decimals)),
      low: Number(low.toFixed(decimals)),
      close: Number(close.toFixed(decimals)),
      volume: Number(Math.max(1, (a.volume + b.volume) * 0.5).toFixed(2)),
    });
  }
  const normalized = sanitizeChronologicalCandles(out);
  if (normalized.length < 10) return [];
  if (anchorSpot && anchorSpot > 0) {
    const lastClose = normalized[normalized.length - 1].close;
    const relGap = lastClose > 0 ? Math.abs(anchorSpot - lastClose) / lastClose : 0;
    if (relGap > 0.00012 && relGap <= 0.04) {
      return alignCandlesToBrokerSpot(normalized, anchorSpot, decimals);
    }
  }
  return normalized;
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
  // Priority 0: Exact Exness MT5 Bridge OHLC candles when terminal connector is live
  const exnessBars = getFreshExnessCandles(symbol, interval, limit);
  if (exnessBars && exnessBars.length >= 10) {
    return { source: 'live', candles: exnessBars };
  }

  // Synthesize exact 10m, 20m, 30m or 2h bars from live lower candles when upstream lacks native interval
  if (interval === '10m' || interval === '20m' || interval === '30m') {
    const stepSec = interval === '10m' ? 600 : interval === '20m' ? 1200 : 1800;
    const mult = interval === '10m' ? 2 : interval === '20m' ? 4 : 6;
    const raw5m = await fetchMarketCandlesDataUncached(symbol, '5m', Math.min(480, limit * mult + 8));
    if (raw5m.candles.length >= mult * 2) {
      return {
        source: raw5m.source,
        candles: aggregateCandlesToInterval(raw5m.candles, stepSec).slice(-limit),
      };
    }
  }
  if (interval === '2h') {
    const raw1h = await fetchMarketCandlesDataUncached(symbol, '1h', Math.min(480, limit * 2 + 6));
    if (raw1h.candles.length >= 4) {
      return {
        source: raw1h.source,
        candles: aggregateCandlesToInterval(raw1h.candles, 7200).slice(-limit),
      };
    }
  }

  const asset = getAssetBySymbol(symbol);
  if (symbol === 'BTCXAU' || symbol === 'BTCXAU_OTC') {
    const ratioCandles = await fetchBtcGoldRatioCandles(interval, limit, asset.decimals);
    if (ratioCandles.length >= 10) {
      return { source: 'live', candles: ratioCandles };
    }
  }

  // Derived Exness live crosses (Gold/Silver vs EUR/GBP/AUD, BTC vs XAG/THB/ZAR)
  const DERIVED_FX_CROSS: Record<string, { base: string; currency: string; op: 'div' | 'mul' }> = {
    XAUEUR: { base: 'PAXGUSDT', currency: 'EUR', op: 'div' },
    XAUGBP: { base: 'PAXGUSDT', currency: 'GBP', op: 'div' },
    XAUAUD: { base: 'PAXGUSDT', currency: 'AUD', op: 'div' },
    XAGEUR: { base: 'XAGUSD', currency: 'EUR', op: 'div' },
    XAGGBP: { base: 'XAGUSD', currency: 'GBP', op: 'div' },
    XAGAUD: { base: 'XAGUSD', currency: 'AUD', op: 'div' },
    BTCTHB: { base: 'BTCUSDT', currency: 'THB', op: 'mul' },
    BTCZAR: { base: 'BTCUSDT', currency: 'ZAR', op: 'mul' },
  };
  const crossDef = DERIVED_FX_CROSS[symbol];
  if (crossDef) {
    const [baseRes, rates] = await Promise.all([
      fetchMarketCandlesDataUncached(crossDef.base, interval, limit),
      fetchLiveUsdFxRates(),
    ]);
    const unitsPerUsd = rates?.[crossDef.currency];
    if (baseRes.candles.length >= 10 && unitsPerUsd && unitsPerUsd > 0) {
      const factor = crossDef.op === 'mul' ? unitsPerUsd : 1 / unitsPerUsd;
      // For EUR/GBP/AUD in ER-API, rates[EUR] is EUR per 1 USD, so Gold/EUR = Gold_USD * (EUR per USD)!
      // Wait: if op === 'div' (Gold quoted in EUR), 1 EUR = 1/rates[EUR] USD => XAU/EUR = XAU/USD * rates[EUR].
      // If op === 'mul' (BTC/THB), 1 USD = rates[THB] THB => BTC/THB = BTC/USD * rates[THB].
      // Both multiply by unitsPerUsd! Keep factor explicit:
      const effFactor = Number.isFinite(unitsPerUsd) && unitsPerUsd > 0 ? unitsPerUsd : factor;
      const converted = baseRes.candles.map((c) => ({
        time: c.time,
        open: Number((c.open * effFactor).toFixed(asset.decimals)),
        high: Number((c.high * effFactor).toFixed(asset.decimals)),
        low: Number((c.low * effFactor).toFixed(asset.decimals)),
        close: Number((c.close * effFactor).toFixed(asset.decimals)),
        volume: c.volume,
      }));
      return { source: baseRes.source, candles: converted.slice(-limit) };
    }
  }
  if (symbol === 'BTCXAG') {
    const [btcRes, xagRes] = await Promise.all([
      fetchMarketCandlesDataUncached('BTCUSDT', interval, limit),
      fetchMarketCandlesDataUncached('XAGUSD', interval, limit),
    ]);
    if (btcRes.candles.length >= 10 && xagRes.candles.length >= 10) {
      const xagByTime = new Map<number, Candle>();
      for (const s of xagRes.candles) xagByTime.set(s.time, s);
      const latestXag = xagRes.candles[xagRes.candles.length - 1];
      const out: Candle[] = [];
      for (const b of btcRes.candles) {
        const s = xagByTime.get(b.time) ?? latestXag;
        if (!s || s.close <= 0 || s.open <= 0) continue;
        const open = Number((b.open / s.open).toFixed(asset.decimals));
        const close = Number((b.close / s.close).toFixed(asset.decimals));
        const high = Number(Math.max(open, close, b.high / Math.max(s.low, 0.1)).toFixed(asset.decimals));
        const low = Number(Math.min(open, close, b.low / Math.max(s.high, 0.1)).toFixed(asset.decimals));
        out.push({ time: b.time, open, high, low, close, volume: b.volume });
      }
      if (out.length >= 10) return { source: 'live', candles: out.slice(-limit) };
    }
  }

  // 0. Real-Time Exness-Matched Metals Perpetual Futures (Binance FAPI XAUUSDT / XAGUSDT) + Swissquote Spot Status
  if (asset.binanceFapiSymbol) {
    const sqPromise = asset.swissquotePair
      ? fetchSwissquoteQuote(asset.swissquotePair)
      : Promise.resolve(null);
    const fapiPromise =
      interval === '2m'
        ? fetchBinanceFapiKlines(
            asset.binanceFapiSymbol,
            '1m',
            Math.min(500, Math.max(40, limit * 2 + 4))
          ).then((raw1m) =>
            raw1m.length >= 20 ? aggregateCandlesToInterval(raw1m, 120).slice(-limit) : []
          )
        : fetchBinanceFapiKlines(asset.binanceFapiSymbol, interval, limit);

    const [sq, fapiCandles] = await Promise.all([sqPromise, fapiPromise]);
    if (sq) {
      recordUpstreamQuoteAge(symbol, sq.ageMs);
    }
    const sessionStatus = getMarketSessionStatus(symbol, Date.now(), sq?.ageMs ?? null);

    if (fapiCandles.length >= 10) {
      const is24x7Otc = /_OTC|\(OTC\)/i.test(symbol) || symbol === 'XAUUSD247';
      if (!sessionStatus.isOpen) {
        // Freeze chart cleanly at official closed interbank spot price when Metals rollover/weekend is active
        const anchorClosed = sq?.mid ?? (asset.goldApiSymbol ? await fetchLiveGoldApiSpot(asset.goldApiSymbol) : null);
        const closedBars =
          anchorClosed && anchorClosed > 0
            ? rescaleCandlesToSpot(fapiCandles, anchorClosed, asset.decimals)
            : fapiCandles;
        return { source: 'live', candles: closedBars };
      }

      // Match refreshZeroLagQuote freshness threshold so candles & SSE ticks stay on ONE unified Exness/Swissquote spot basis!
      const fapiClose = fapiCandles[fapiCandles.length - 1].close;
      const sqFreshForBasis = Boolean(sq && sq.ageMs <= (is24x7Otc ? 15_000 : 120_000));
      if (sq && sqFreshForBasis) {
        recordMetalBasis(symbol, sq.mid, fapiClose);
        recordLiveTickForPair(symbol, sq.mid);
        return {
          source: 'live',
          candles: foldLiveSpotAndBuffer(
            rescaleCandlesToSpot(fapiCandles, sq.mid, asset.decimals),
            symbol,
            sq.mid,
            interval,
            asset.decimals,
            true
          ).slice(-limit),
        };
      }
      // If Swissquote briefly hiccups on real metals, apply cached basis offset (never jump +$6 to raw XAUUSDT!)
      const cachedOffset = !is24x7Otc ? getMetalBasisOffset(symbol) : null;
      if (cachedOffset !== null && fapiClose > 0) {
        return {
          source: 'live',
          candles: rescaleCandlesToSpot(fapiCandles, fapiClose + cachedOffset, asset.decimals),
        };
      }
      if (!is24x7Otc && asset.goldApiSymbol) {
        const spotAnchor = await fetchLiveGoldApiSpot(asset.goldApiSymbol);
        if (spotAnchor && spotAnchor > 0) {
          recordMetalBasis(symbol, spotAnchor, fapiClose);
          return {
            source: 'live',
            candles: rescaleCandlesToSpot(fapiCandles, spotAnchor, asset.decimals),
          };
        }
      }
      return { source: 'live', candles: fapiCandles };
    }
  }

  const binanceTarget = asset.binanceSymbol ?? asset.spotBinanceSymbol;

  // 1. Live Binance OHLCV klines (covers live crypto & Crypto OTC benchmarks)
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
        const isOtcGold = /_OTC|\(OTC\)/i.test(symbol);
        const sqGold = asset.swissquotePair ? await fetchSwissquoteQuote(asset.swissquotePair) : null;
        const sqGoldFresh = Boolean(sqGold && sqGold.mid > 0 && (!isOtcGold || sqGold.ageMs <= 15_000));
        if (isOtcGold && !sqGoldFresh) {
          // Interbank Gold is quiet/closed — keep raw 24/7 PAXGUSDT basis matching live ticks
          return { source: 'live', candles: direct };
        }
        const xauSpot =
          sqGoldFresh && sqGold ? sqGold.mid : await fetchLiveGoldApiSpot('XAU');
        if (xauSpot && xauSpot > 0) {
          const rescaled = rescaleCandlesToSpot(direct, xauSpot, asset.decimals);
          const sessionStatus = getMarketSessionStatus(symbol, Date.now(), sqGold?.ageMs ?? null);
          if (sessionStatus.isOpen) {
            recordLiveTickForPair(symbol, xauSpot);
            return {
              source: 'live',
              candles: foldLiveSpotAndBuffer(
                rescaled,
                symbol,
                xauSpot,
                interval,
                asset.decimals,
                true
              ).slice(-limit),
            };
          }
          return { source: 'live', candles: rescaled };
        }
      }
      return { source: 'live', candles: direct };
    }
  }

  // 2. Real Interbank Forex & Commodities (Swissquote Sub-Second BBO + Kraken FX OHLC + Yahoo Historical)
  if (asset.swissquotePair || asset.krakenPair) {
    const [sq, krakenBars] = await Promise.all([
      asset.swissquotePair ? fetchSwissquoteQuote(asset.swissquotePair) : Promise.resolve(null),
      asset.krakenPair ? fetchKrakenOhlcCandles(asset.krakenPair, interval, limit) : Promise.resolve([]),
    ]);
    if (sq) {
      recordUpstreamQuoteAge(symbol, sq.ageMs);
    }
    const sessionStatus = getMarketSessionStatus(symbol, Date.now(), sq?.ageMs ?? null);
    if (sq && sessionStatus.isOpen) {
      recordLiveTickForPair(symbol, sq.mid);
    }

    let yahooBars: Candle[] = [];
    const needYahoo = Boolean(asset.yahooSymbol && (!areFxCandlesHealthy(krakenBars) || krakenBars.length < 10));
    if (needYahoo && asset.yahooSymbol) {
      const rawYahoo = await fetchYahooChartCandles(
        asset.yahooSymbol,
        interval,
        interval === '4h' ? Math.min(480, limit * 4 + 8) : limit
      );
      yahooBars =
        interval === '4h' && rawYahoo.length >= 8
          ? aggregateCandlesToInterval(rawYahoo, 14400).slice(-limit)
          : rawYahoo;
    } else if (asset.yahooSymbol && sq && sq.mid > 0 && krakenBars.length >= 10) {
      const kClose = krakenBars[krakenBars.length - 1].close;
      if (kClose > 0 && Math.abs(kClose - sq.mid) / sq.mid > 0.00018) {
        const rawYahoo = await fetchYahooChartCandles(
          asset.yahooSymbol,
          interval,
          interval === '4h' ? Math.min(480, limit * 4 + 8) : limit
        );
        yahooBars =
          interval === '4h' && rawYahoo.length >= 8
            ? aggregateCandlesToInterval(rawYahoo, 14400).slice(-limit)
            : rawYahoo;
      }
    }

    let baseBars = pickHealthiestFxCandles(krakenBars, yahooBars, sq?.mid ?? null, asset.decimals);

    // Derive live cross candles from two Kraken USD majors when direct Kraken & Yahoo are unavailable/429
    if (baseBars.length < 10 || !areFxCandlesHealthy(baseBars)) {
      const baseCode = symbol.replace(/_OTC$/i, '');
      const recipe = KRAKEN_CROSS_RECIPES[baseCode];
      if (recipe) {
        const [legA, legB] = await Promise.all([
          fetchKrakenOhlcCandles(recipe.legA, interval, limit),
          fetchKrakenOhlcCandles(recipe.legB, interval, limit),
        ]);
        const derived = deriveCrossCandles(legA, legB, recipe.op, asset.decimals, sq?.mid ?? null);
        if (derived.length >= 10 && (baseBars.length < 10 || areFxCandlesHealthy(derived))) {
          baseBars = derived;
        }
      }
    }

    if (baseBars.length >= 10) {
      const merged = foldLiveSpotAndBuffer(
        baseBars,
        symbol,
        sq?.mid ?? null,
        interval,
        asset.decimals,
        sessionStatus.isOpen
      );
      return { source: 'live', candles: merged.slice(-limit) };
    }

    if (sq && sq.mid > 0) {
      return {
        source: 'simulated',
        candles: foldLiveSpotAndBuffer(
          generateFallbackCandles(symbol, interval, limit, sq.mid),
          symbol,
          sq.mid,
          interval,
          asset.decimals,
          sessionStatus.isOpen
        ).slice(-limit),
      };
    }
  }

  // 3. Live Metals Spot API (XAU/USD Gold & XAG/USD Silver) + FX Spot Rate (Coinbase / Open ER)
  if (asset.goldApiSymbol) {
    const metalSpot = await fetchLiveGoldApiSpot(asset.goldApiSymbol);
    if (metalSpot && metalSpot > 0) {
      return {
        source: 'simulated',
        candles: generateFallbackCandles(symbol, interval, limit, metalSpot),
      };
    }
  }

  if (asset.coinbasePair) {
    const cbSpot = await fetchLiveCoinbaseSpotPrice(asset.coinbasePair);
    if (cbSpot && cbSpot > 0) {
      return {
        source: 'simulated',
        candles: generateFallbackCandles(symbol, interval, limit, cbSpot),
      };
    }
  }

  // 4. Real Yahoo Finance intraday/swing OHLCV + Open ER-API cross rates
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
      // Yahoo HG=F Copper futures are $/lb; Exness XCU/USD is $/metric ton (1 metric ton = 2204.6226 lb)
      const scaledYahoo =
        symbol === 'XCUUSD' && yahooCandles[yahooCandles.length - 1].close < 50
          ? yahooCandles.map((c) => ({
              time: c.time,
              open: Number((c.open * 2204.6226).toFixed(asset.decimals)),
              high: Number((c.high * 2204.6226).toFixed(asset.decimals)),
              low: Number((c.low * 2204.6226).toFixed(asset.decimals)),
              close: Number((c.close * 2204.6226).toFixed(asset.decimals)),
              volume: c.volume,
            }))
          : yahooCandles;
      // Return real-time Yahoo OHLC cleanly — never stamp once-a-day open.er-api.com rates onto live bars!
      return { source: 'live', candles: scaledYahoo.slice(-limit) };
    }
  }

  if (asset.fxBase && asset.fxQuote) {
    const rates = await fetchLiveUsdFxRates();
    if (rates) {
      const liveCross = computeLiveCrossRate(rates, asset.fxBase, asset.fxQuote);
      if (liveCross && liveCross > 0) {
        return {
          source: 'simulated',
          candles: generateFallbackCandles(symbol, interval, limit, liveCross),
        };
      }
    }
  }

  return {
    source: 'simulated',
    candles: generateFallbackCandles(symbol, interval, limit),
  };
}

export interface LiveZeroLagQuote {
  symbol: string;
  price: number | null;
  bid: number | null;
  ask: number | null;
  timeMs: number;
  quoteTs?: number | null;
  feedSource?: FeedSourceType;
  exnessSymbol?: string | null;
  spreadPips?: number | null;
  latencyMs?: number | null;
  marketStatus: MarketSessionStatus;
}

const zeroLagQuoteCache = new Map<string, { fetchedAt: number; quote: LiveZeroLagQuote }>();
const zeroLagQuoteInFlight = new Map<string, Promise<LiveZeroLagQuote>>();
const ZERO_LAG_CACHE_TTL_MS = 220;
const ZERO_LAG_STALE_MAX_MS = 15_000;

/**
 * Fetches sub-second real institutional spot price + market session status for SSE zero-lag streaming.
 * Coalesced with a 220ms cache + stale-while-revalidate instant return so charts stream smoothly
 * without 2–3s jumps while protecting upstream brokers from stampedes.
 */
export async function fetchLiveZeroLagQuote(symbol: string): Promise<LiveZeroLagQuote> {
  const key = symbol.toUpperCase();
  const nowMs = Date.now();
  const isOtc = /_OTC|\(OTC\)/i.test(key);

  // Priority 0: Exact Exness MT5 Bridge live Bid/Ask tick (instant in-memory for both Forex & mapped _OTC pairs)
  {
    const asset = getAssetBySymbol(key);
    const exnessTick = getFreshExnessTick(key, nowMs);
    if (exnessTick) {
      recordUpstreamQuoteAge(key, exnessTick.latencyMs);
      recordLiveTickForPair(key, exnessTick.mid, nowMs);
      return {
        symbol: key,
        price: exnessTick.mid,
        bid: exnessTick.bid,
        ask: exnessTick.ask,
        timeMs: nowMs,
        quoteTs: exnessTick.timeMs,
        feedSource: 'EXNESS_MT5',
        exnessSymbol: exnessTick.exnessSymbol,
        spreadPips: exnessTick.spreadPips,
        latencyMs: Math.min(250, Math.max(1, exnessTick.latencyMs)),
        marketStatus: {
          isOpen: true,
          marketType: asset.category === 'Crypto' || asset.category === 'Crypto OTC' ? '24/7' : asset.category === 'Commodities' ? 'metals' : 'forex',
          statusLabelEn: 'EXNESS MT5 LIVE',
          statusLabelUr: 'Exness MT5 لائیو',
          reasonEn: `Streaming exact Exness ${exnessTick.exnessSymbol} ticks.`,
          reasonUr: `Exness ${exnessTick.exnessSymbol} لائیو ٹک چل رہے ہیں۔`,
        },
      };
    }
  }

  const cached = zeroLagQuoteCache.get(key);
  if (cached) {
    const cacheAge = nowMs - cached.fetchedAt;
    if (cacheAge < ZERO_LAG_CACHE_TTL_MS) {
      return {
        ...cached.quote,
        timeMs: nowMs,
        latencyMs: Math.max(1, Math.min(180, cached.quote.latencyMs ?? 12)),
      };
    }
    if (cacheAge < ZERO_LAG_STALE_MAX_MS) {
      // Stale-while-revalidate: serve immediately (<5ms) and refresh once in background
      if (!zeroLagQuoteInFlight.has(key)) {
        void refreshZeroLagQuote(key).catch(() => undefined);
      }
      return {
        ...cached.quote,
        timeMs: nowMs,
        latencyMs: Math.max(1, Math.min(180, cached.quote.latencyMs ?? 15)),
      };
    }
  }

  const existingFlight = zeroLagQuoteInFlight.get(key);
  if (existingFlight) return existingFlight;

  return refreshZeroLagQuote(key);
}

async function refreshZeroLagQuote(key: string): Promise<LiveZeroLagQuote> {
  const existingFlight = zeroLagQuoteInFlight.get(key);
  if (existingFlight) return existingFlight;

  const task = (async (): Promise<LiveZeroLagQuote> => {
    const asset = getAssetBySymbol(key);
    const nowMs = Date.now();
    const isOtc = /_OTC|\(OTC\)/i.test(key);
    let price: number | null = null;
    let bid: number | null = null;
    let ask: number | null = null;
    let quoteTs: number | null = null;
    let ageMs: number | null = getUpstreamQuoteAgeMs(key);
    let resolvedFeedSource: FeedSourceType = isOtc ? 'OTC_SYNC' : 'SWISSQUOTE_BBO';
    const fetchStartMs = nowMs;

    if (asset.swissquotePair) {
      const sq = await fetchSwissquoteQuote(asset.swissquotePair);
      if (sq) {
        ageMs = sq.ageMs;
        quoteTs = sq.ts;
        recordUpstreamQuoteAge(key, sq.ageMs);
        price = Number(sq.mid.toFixed(asset.decimals));
        bid = Number(sq.bid.toFixed(asset.decimals));
        ask = Number(sq.ask.toFixed(asset.decimals));
        resolvedFeedSource = 'SWISSQUOTE_BBO';
      }
    }

    const marketStatus = getMarketSessionStatus(key, nowMs, ageMs);

    if (marketStatus.isOpen) {
      let usedFapi = false;
      const is24x7GoldBasis = isOtc || key === 'XAUUSD247';
      if (asset.binanceFapiSymbol && (!price || (is24x7GoldBasis && (ageMs === null || ageMs > 15_000)))) {
        const fapiSpot = await fetchLiveBinanceFapiSpotPrice(asset.binanceFapiSymbol);
        if (fapiSpot && fapiSpot > 0) {
          // For real metals (XAU/USD, XAG/USD), ALWAYS offset-align FAPI fallback to Swissquote/Exness spot!
          const cachedOffset = !is24x7GoldBasis ? getMetalBasisOffset(key) : null;
          const alignedSpot = cachedOffset !== null ? fapiSpot + cachedOffset : null;
          const staleSq = !is24x7GoldBasis ? getLatestSwissquoteQuote(key) : null;
          if (is24x7GoldBasis) {
            price = Number(fapiSpot.toFixed(asset.decimals));
            bid = null;
            ask = null;
            quoteTs = Date.now();
            usedFapi = true;
            resolvedFeedSource = 'BINANCE_WS';
          } else if (alignedSpot !== null && alignedSpot > 0) {
            price = Number(alignedSpot.toFixed(asset.decimals));
            const halfSpread = staleSq && staleSq.ask >= staleSq.bid ? (staleSq.ask - staleSq.bid) / 2 : 0;
            bid = halfSpread > 0 ? Number((alignedSpot - halfSpread).toFixed(asset.decimals)) : null;
            ask = halfSpread > 0 ? Number((alignedSpot + halfSpread).toFixed(asset.decimals)) : null;
            quoteTs = Date.now();
            usedFapi = true;
            resolvedFeedSource = 'SWISSQUOTE_BBO';
          } else if (staleSq && staleSq.mid > 0) {
            price = Number(staleSq.mid.toFixed(asset.decimals));
            bid = Number(staleSq.bid.toFixed(asset.decimals));
            ask = Number(staleSq.ask.toFixed(asset.decimals));
            quoteTs = staleSq.ts;
            resolvedFeedSource = 'SWISSQUOTE_BBO';
          }
        }
      }
      if (!price && asset.goldApiSymbol) {
        const metalSpot = await fetchLiveGoldApiSpot(asset.goldApiSymbol);
        if (metalSpot && metalSpot > 0) {
          price = Number(metalSpot.toFixed(asset.decimals));
          resolvedFeedSource = 'YAHOO_LIVE';
        }
      }
      if (
        !usedFapi &&
        (asset.binanceSymbol ?? asset.spotBinanceSymbol) &&
        (!price || (isOtc && ageMs !== null && ageMs > 15_000))
      ) {
        const sym = (asset.binanceSymbol ?? asset.spotBinanceSymbol)!;
        const spot = await fetchLiveBinanceSpotPrice(sym);
        if (spot && spot > 0) {
          price = Number(spot.toFixed(asset.decimals));
          bid = null;
          ask = null;
          quoteTs = Date.now();
          resolvedFeedSource = 'BINANCE_WS';
        }
      }
      if (!price && asset.fxBase && asset.fxQuote) {
        const rates = await fetchLiveUsdFxRates();
        const cross = rates ? computeLiveCrossRate(rates, asset.fxBase, asset.fxQuote) : null;
        if (cross && cross > 0) {
          price = Number(cross.toFixed(asset.decimals));
          resolvedFeedSource = 'YAHOO_LIVE';
        }
      }

      if (price && price > 0) {
        recordLiveTickForPair(key, price, nowMs);
      }
    }

    const doneMs = Date.now();
    const spreadPips = computeSpreadPips(key, bid, ask);
    // Measure real server fetch RTT (not quiet-market broker timestamp age like 9s–23s during NY rollover)
    const latencyMs = Math.max(1, Math.round(doneMs - fetchStartMs));

    const hasLiveBrokerQuote = Boolean(marketStatus.isOpen && price && price > 0);
    const quote: LiveZeroLagQuote = {
      symbol: key,
      price,
      bid,
      ask,
      timeMs: doneMs,
      quoteTs,
      feedSource: hasLiveBrokerQuote ? resolvedFeedSource : isOtc ? 'OTC_SYNC' : resolvedFeedSource,
      exnessSymbol: mapToExnessSymbol(key),
      spreadPips,
      latencyMs,
      marketStatus,
    };

    if (zeroLagQuoteCache.size >= 200) {
      const oldest = zeroLagQuoteCache.keys().next().value;
      if (oldest) zeroLagQuoteCache.delete(oldest);
    }
    zeroLagQuoteCache.set(key, { fetchedAt: doneMs, quote });
    return quote;
  })().finally(() => {
    zeroLagQuoteInFlight.delete(key);
  });

  zeroLagQuoteInFlight.set(key, task);
  return task;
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

export type MultiTimeframeCandleBundle = Record<'1d' | '1h' | '5m' | '2m' | '1m', Candle[]> & {
  '4h'?: Candle[];
  '30m'?: Candle[];
  '20m'?: Candle[];
  '15m'?: Candle[];
};

const mtfBundleCache = new Map<string, { fetchedAt: number; bundle: MultiTimeframeCandleBundle }>();
const mtfBundleInFlight = new Map<string, Promise<MultiTimeframeCandleBundle>>();
const MTF_BUNDLE_TTL_MS = 4_000;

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
        fetchMarketCandlesData(symbol, '1h', 120),
        fetchMarketCandlesData(symbol, '5m', 140),
        fetchMarketCandlesData(symbol, '1m', 140),
      ]);

      const candles1m = m1.candles.slice(-80);
      const candles2m =
        m1.candles.length >= 24
          ? aggregateCandlesToInterval(m1.candles, 120).slice(-65)
          : (await fetchMarketCandlesData(symbol, '2m', 60)).candles;
      const candles15m =
        m5.candles.length >= 18
          ? aggregateCandlesToInterval(m5.candles, 900).slice(-45)
          : (await fetchMarketCandlesData(symbol, '15m', 45)).candles;
      const candles20m =
        m5.candles.length >= 20
          ? aggregateCandlesToInterval(m5.candles, 1200).slice(-48)
          : (await fetchMarketCandlesData(symbol, '20m', 48)).candles;
      const candles30m =
        m5.candles.length >= 24
          ? aggregateCandlesToInterval(m5.candles, 1800).slice(-48)
          : (await fetchMarketCandlesData(symbol, '30m', 48)).candles;
      const candles4h =
        h1.candles.length >= 24
          ? aggregateCandlesToInterval(h1.candles, 14400).slice(-45)
          : (await fetchMarketCandlesData(symbol, '4h', 45)).candles;

      const bundle: MultiTimeframeCandleBundle = {
        '1d': d1.candles,
        '4h': candles4h,
        '1h': h1.candles.slice(-60),
        '30m': candles30m,
        '20m': candles20m,
        '15m': candles15m,
        '5m': m5.candles.slice(-60),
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

