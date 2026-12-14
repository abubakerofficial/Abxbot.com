import { getAssetBySymbol } from '../data/assets.ts';
import type { Candle } from '../types/trading.ts';

export const ALLOWED_INTERVALS = new Set(['1m', '5m', '15m', '1h']);

export function generateFallbackCandles(
  symbol: string,
  interval: string,
  limit: number
): Candle[] {
  const asset = getAssetBySymbol(symbol);
  const stepSeconds =
    interval === '1m' ? 60 : interval === '5m' ? 300 : interval === '15m' ? 900 : 3600;
  const nowSec = Math.floor(Date.now() / 1000);
  const currentBucket = Math.floor(nowSec / stepSeconds) * stepSeconds;

  let seed = 0;
  for (let i = 0; i < symbol.length; i++) {
    seed = (seed * 31 + symbol.charCodeAt(i)) % 100000;
  }

  const volatility = asset.basePrice * (asset.category === 'Forex' ? 0.00055 : 0.0028);
  const candles: Candle[] = [];
  let prevClose = asset.basePrice;

  for (let i = limit - 1; i >= 0; i--) {
    const time = currentBucket - i * stepSeconds;
    const wave =
      Math.sin((time / stepSeconds + seed) * 0.24) * volatility * 1.1 +
      Math.cos((time / stepSeconds + seed * 0.7) * 0.61) * volatility * 0.7;
    const pseudoRand = Math.sin(time * 12.9898 + seed) * 43758.5453;
    const noise = (pseudoRand - Math.floor(pseudoRand) - 0.5) * volatility * 1.3;

    const open = prevClose;
    const delta = wave * 0.35 + noise;
    const close = Math.max(asset.basePrice * 0.5, open + delta);
    const wickUp = Math.abs(Math.sin(time * 0.13 + seed)) * volatility * 0.75;
    const wickDown = Math.abs(Math.cos(time * 0.17 + seed)) * volatility * 0.75;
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

  if (candles.length > 0) {
    const last = candles[candles.length - 1];
    const secFraction = (nowSec % stepSeconds) / stepSeconds;
    const microMove = Math.sin(nowSec * 0.9 + seed) * volatility * 0.22 * (0.3 + secFraction);
    const liveClose = Number((last.close + microMove).toFixed(asset.decimals));
    last.close = liveClose;
    last.high = Number(Math.max(last.high, liveClose).toFixed(asset.decimals));
    last.low = Number(Math.min(last.low, liveClose).toFixed(asset.decimals));
  }

  return candles;
}

export async function fetchMarketCandlesData(
  symbol: string,
  interval: string,
  limit: number
): Promise<{ source: 'live' | 'simulated'; candles: Candle[] }> {
  if (symbol.endsWith('_OTC')) {
    return {
      source: 'simulated',
      candles: generateFallbackCandles(symbol, interval, limit),
    };
  }

  const endpoints = [
    `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`,
    `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`,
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
        return { source: 'live', candles };
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return {
    source: 'simulated',
    candles: generateFallbackCandles(symbol, interval, limit),
  };
}
