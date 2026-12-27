import type { Candle, TradeDirection } from '../types/trading.ts';

export const BACKGROUND_TICK_INTERVAL_MS = 900;
export const VISIBLE_SYNC_OPEN_MS = 6500;
export const VISIBLE_SYNC_IDLE_MS = 9000;
export const HIDDEN_SYNC_OPEN_MS = 6000;
export const HIDDEN_SYNC_SCAN_MS = 12_000;
export const HIDDEN_RADAR_INTERVAL_MS = 20_000;
export const VISIBLE_RADAR_WAIT_MS = 12_000;
export const VISIBLE_RADAR_ACTIVE_MS = 18_000;

/**
 * Decides whether the Web Worker clock tick should emit a React `nowMs` update.
 * Visible tabs update smoothly every tick; hidden tabs keep updating ~1x/sec so
 * countdown seconds, auto-settlement, and tab titles NEVER freeze when the user
 * switches to Quotex, Exness, or another app.
 */
export function shouldEmitTickerTick(
  nowMs: number,
  lastEmitMs: number,
  isHidden: boolean
): boolean {
  if (!isHidden) return true;
  if (lastEmitMs <= 0) return true;
  return nowMs - lastEmitMs >= BACKGROUND_TICK_INTERVAL_MS;
}

export function getBackgroundSyncIntervalMs(params: {
  isHidden: boolean;
  hasOpenPosition: boolean;
  autoScan: boolean;
}): number | null {
  const { isHidden, hasOpenPosition, autoScan } = params;
  if (!isHidden) {
    return hasOpenPosition ? VISIBLE_SYNC_OPEN_MS : VISIBLE_SYNC_IDLE_MS;
  }
  if (hasOpenPosition) return HIDDEN_SYNC_OPEN_MS;
  if (autoScan) return HIDDEN_SYNC_SCAN_MS;
  return null;
}

export function getBackgroundRadarIntervalMs(params: {
  isHidden: boolean;
  isWaitingForSetup: boolean;
}): number {
  const { isHidden, isWaitingForSetup } = params;
  if (isHidden) return HIDDEN_RADAR_INTERVAL_MS;
  return isWaitingForSetup ? VISIBLE_RADAR_WAIT_MS : VISIBLE_RADAR_ACTIVE_MS;
}

export function formatRemainingSecondsLabel(remainingSec: number): string {
  const sec = Math.max(0, Math.ceil(remainingSec));
  if (sec <= 0) return '0s';
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

export function formatTabCountdownTitle(params: {
  activeDirection?: TradeDirection | null;
  activeAsset?: string | null;
  expiresAtMs?: number | null;
  isGetReady?: boolean;
  readyAsset?: string | null;
  nowMs: number;
}): string {
  const { activeDirection, activeAsset, expiresAtMs, isGetReady, readyAsset, nowMs } = params;
  if (activeDirection && activeAsset) {
    const dirLabel = activeDirection === 'UP' ? '🟢 BUY' : '🔴 SELL';
    if (typeof expiresAtMs === 'number' && expiresAtMs > 0) {
      const remSec = Math.max(0, (expiresAtMs - nowMs) / 1000);
      return `${dirLabel} ${activeAsset} (${formatRemainingSecondsLabel(remSec)}) · AB Bot v0.5`;
    }
    return `${dirLabel} ${activeAsset} · AB Bot v0.5`;
  }
  if (isGetReady && readyAsset) {
    return `⚡ READY ${readyAsset} · AB Bot v0.5`;
  }
  return 'AB Bot v0.5 by Abubakar';
}

export interface CachedCandleEntry {
  candles: Candle[];
  source: 'live' | 'simulated';
  updatedAt: number;
}

/**
 * Bounded LRU cache for instant 0ms pair switching when navigating between markets.
 * Displays previously loaded candles immediately while fresh data syncs silently.
 */
export class CandleLruCache {
  private readonly maxEntries: number;
  private readonly maxAgeMs: number;
  private readonly map = new Map<string, CachedCandleEntry>();

  constructor(maxEntries = 60, maxAgeMs = 5 * 60_000) {
    this.maxEntries = maxEntries;
    this.maxAgeMs = maxAgeMs;
  }

  private key(symbol: string, timeframe: string): string {
    return `${symbol.toUpperCase()}:${timeframe.toLowerCase()}`;
  }

  get(symbol: string, timeframe: string, nowMs = Date.now()): CachedCandleEntry | null {
    const k = this.key(symbol, timeframe);
    const entry = this.map.get(k);
    if (!entry) return null;
    if (entry.candles.length === 0 || nowMs - entry.updatedAt > this.maxAgeMs) {
      this.map.delete(k);
      return null;
    }
    // Refresh LRU order
    this.map.delete(k);
    this.map.set(k, entry);
    return entry;
  }

  set(
    symbol: string,
    timeframe: string,
    candles: Candle[],
    source: 'live' | 'simulated',
    nowMs = Date.now()
  ): void {
    if (!Array.isArray(candles) || candles.length === 0) return;
    const k = this.key(symbol, timeframe);
    if (this.map.has(k)) {
      this.map.delete(k);
    }
    this.map.set(k, { candles, source, updatedAt: nowMs });
    while (this.map.size > this.maxEntries) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }

  size(): number {
    return this.map.size;
  }
}
