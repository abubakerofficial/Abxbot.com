import { getAssetBySymbol, QUOTEX_ASSETS } from '../data/assets.ts';
import type { Candle } from '../types/trading.ts';

export type FeedSourceType =
  | 'BINANCE_WS'
  | 'BYBIT_WS'
  | 'OKX_WS'
  | 'SWISSQUOTE_BBO'
  | 'YAHOO_LIVE'
  | 'EXNESS_MT5'
  | 'FALLBACK_STREAM'
  | 'OTC_SYNC';

export function formatFeedBadgeInfo(
  feedSource: FeedSourceType | string | undefined,
  options?: { isOtc?: boolean; exnessSymbol?: string | null; compact?: boolean }
): { label: string; tone: 'live' | 'otc' | 'optional' } {
  if (options?.isOtc || feedSource === 'OTC_SYNC') {
    return { label: 'OTC SYNC', tone: 'otc' };
  }
  switch (feedSource) {
    case 'EXNESS_MT5':
      return {
        label: options?.compact
          ? `EXNESS${options.exnessSymbol ? ` ${options.exnessSymbol}` : ''}`
          : 'EXNESS MT5 LIVE',
        tone: 'live',
      };
    case 'BINANCE_WS':
      return { label: options?.compact ? 'BINANCE' : 'BINANCE LIVE', tone: 'live' };
    case 'BYBIT_WS':
      return { label: options?.compact ? 'BYBIT' : 'BYBIT LIVE', tone: 'live' };
    case 'OKX_WS':
      return { label: options?.compact ? 'OKX' : 'OKX LIVE', tone: 'live' };
    case 'SWISSQUOTE_BBO':
      return { label: options?.compact ? 'SWISSQUOTE' : 'SWISSQUOTE BBO', tone: 'live' };
    case 'YAHOO_LIVE':
      return { label: options?.compact ? 'LIVE MKT' : 'LIVE MARKET', tone: 'live' };
    default:
      return { label: options?.compact ? 'LIVE FEED' : 'LIVE FEED', tone: 'live' };
  }
}

export interface ExnessTickPayload {
  symbol: string; // canonical AB Bot symbol (e.g. PAXGUSDT)
  exnessSymbol: string; // exact Exness MT5 symbol (e.g. XAUUSDm)
  bid: number;
  ask: number;
  mid: number;
  spread: number;
  spreadPips: number;
  timeMs: number; // broker tick epoch ms
  receivedAtMs: number; // server ingest epoch ms
  latencyMs: number;
}

export interface ExnessLiveTelemetry {
  feedSource: FeedSourceType;
  exnessSymbol: string | null;
  connected: boolean;
  bid: number | null;
  ask: number | null;
  spreadPips: number | null;
  latencyMs: number | null;
  lastTickMs: number | null;
  bridgeUrlConfigured: boolean;
  activeSymbols: string[];
}

/**
 * Exact Exness Standard/Raw/Pro MT5 symbol mapping table.
 */
const CANONICAL_TO_EXNESS: Record<string, string> = {
  PAXGUSDT: 'XAUUSDm',
  XAUUSD: 'XAUUSDm',
  XAUUSD247: 'XAUUSD247m',
  XAGUSD: 'XAGUSDm',
  XAUAUD: 'XAUAUDm',
  XAUGBP: 'XAUGBPm',
  XAUEUR: 'XAUEURm',
  XAGEUR: 'XAGEURm',
  XAGGBP: 'XAGGBPm',
  XAGAUD: 'XAGAUDm',
  XPTUSD: 'XPTUSDm',
  XPDUSD: 'XPDUSDm',
  XCUUSD: 'XCUUSDm',
  XNIUSD: 'XNIUSDm',
  XPBUSD: 'XPBUSDm',
  XALUSD: 'XALUSDm',
  XZNUSD: 'XZNUSDm',
  USCRUDE: 'USOILm',
  UKBRENT: 'UKOILm',
  BTCUSDT: 'BTCUSDm',
  BTCUSDT_LIVE: 'BTCUSDm',
  ETHUSDT: 'ETHUSDm',
  ETHBTC: 'ETHBTCm',
  BTCJPY: 'BTCJPYm',
  BTCTHB: 'BTCTHBm',
  BTCXAG: 'BTCXAGm',
  BTCXAU: 'BTCXAUm',
  BTCZAR: 'BTCZARm',
  SOLUSDT: 'SOLUSDm',
  BNBUSDT: 'BNBUSDm',
  XRPUSDT: 'XRPUSDm',
  DOGEUSDT: 'DOGEUSDm',
  LTCUSDT: 'LTCUSDm',
  ADAUSDT: 'ADAUSDm',
  EURUSDT: 'EURUSDm',
  GBPUSDT: 'GBPUSDm',
  AUDUSDT: 'AUDUSDm',
  NZDUSD: 'NZDUSDm',
  USDJPY: 'USDJPYm',
  USDCAD: 'USDCADm',
  USDCHF: 'USDCHFm',
  EURGBP: 'EURGBPm',
  EURJPY: 'EURJPYm',
  EURCHF: 'EURCHFm',
  EURCAD: 'EURCADm',
  EURAUD: 'EURAUDm',
  EURNZD: 'EURNZDm',
  GBPJPY: 'GBPJPYm',
  GBPCAD: 'GBPCADm',
  GBPCHF: 'GBPCHFm',
  GBPAUD: 'GBPAUDm',
  GBPNZD: 'GBPNZDm',
  AUDCHF: 'AUDCHFm',
  AUDJPY: 'AUDJPYm',
  AUDCAD: 'AUDCADm',
  AUDNZD: 'AUDNZDm',
  NZDJPY: 'NZDJPYm',
  NZDCAD: 'NZDCADm',
  NZDCHF: 'NZDCHFm',
  CADJPY: 'CADJPYm',
  CADCHF: 'CADCHFm',
  CHFJPY: 'CHFJPYm',
  USDSGD: 'USDSGDm',
  USDHKD: 'USDHKDm',
  USDZAR: 'USDZARm',
  USDMXN: 'USDMXNm',
  USDTRY: 'USDTRYm',
  USDINR: 'USDINRm',
  USDPKR: 'USDPKRm',
  US30_OTC: 'US30m',
  NASDAQ_OTC: 'USTECm',
  US30: 'US30m',
  US500: 'US500m',
  DE30: 'DE30m',
  UK100: 'UK100m',
  JP225: 'JP225m',
  NAS100: 'USTECm',
  USTEC: 'USTECm',
};

const EXNESS_TO_CANONICAL: Record<string, string> = {};
for (const [canon, ex] of Object.entries(CANONICAL_TO_EXNESS)) {
  const baseKey = ex.toUpperCase();
  const stripped = baseKey.replace(/[MC]$/i, '');
  if (!EXNESS_TO_CANONICAL[baseKey]) EXNESS_TO_CANONICAL[baseKey] = canon;
  if (!EXNESS_TO_CANONICAL[stripped]) EXNESS_TO_CANONICAL[stripped] = canon;
}

export function mapToExnessSymbol(canonicalSymbol: string): string {
  const upper = canonicalSymbol.toUpperCase();
  if (CANONICAL_TO_EXNESS[upper]) return CANONICAL_TO_EXNESS[upper];
  if (upper.endsWith('_OTC')) return upper.replace('_OTC', '') + 'm';
  return upper.replace(/USDT$/, 'USD') + 'm';
}

export function mapFromExnessSymbol(exnessSymbol: string): string {
  const clean = exnessSymbol.trim().toUpperCase();
  if (EXNESS_TO_CANONICAL[clean]) return EXNESS_TO_CANONICAL[clean];
  const stripped = clean.replace(/[MC_]$/i, '');
  if (EXNESS_TO_CANONICAL[stripped]) return EXNESS_TO_CANONICAL[stripped];
  const found = QUOTEX_ASSETS.find(
    (a) =>
      a.symbol.toUpperCase() === stripped ||
      a.displayName.replace(/\s*\(OTC\)\s*|\//gi, '').toUpperCase() === stripped
  );
  return found ? found.symbol : clean;
}

export function computeSpreadPips(symbol: string, bid: number | null, ask: number | null): number | null {
  if (
    typeof bid !== 'number' ||
    typeof ask !== 'number' ||
    !Number.isFinite(bid) ||
    !Number.isFinite(ask) ||
    bid <= 0 ||
    ask <= 0 ||
    ask < bid
  ) {
    return null;
  }
  const sym = symbol.toUpperCase();
  let pipSize = 0.0001;
  if (sym.includes('PAXG') || sym.includes('XAU')) pipSize = 0.1;
  else if (sym.includes('XAG')) pipSize = 0.01;
  else if (sym.includes('CRUDE') || sym.includes('BRENT') || sym.includes('OIL')) pipSize = 0.01;
  else if (sym.includes('BTC') || sym.includes('US30') || sym.includes('NAS') || sym.includes('USTEC')) pipSize = 1.0;
  else if (sym.includes('ETH')) pipSize = 0.1;
  else if (sym.includes('JPY')) pipSize = 0.01;
  return Number(((ask - bid) / pipSize).toFixed(2));
}

export function isValidExnessWsUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'ws:' || parsed.protocol === 'wss:';
  } catch {
    return false;
  }
}

export const EXNESS_FRESH_TTL_MS = 3500;

const latestTicks = new Map<string, ExnessTickPayload>();
const latestCandles = new Map<string, { fetchedAtMs: number; candles: Candle[] }>();
type TickListener = (tick: ExnessTickPayload) => void;
const tickListeners = new Map<string, Set<TickListener>>();

/**
 * Resolves any symbol (including `_OTC` aliases like XAUUSD_OTC or BTCUSD_OTC)
 * onto the canonical key used by the Exness MT5 tick/candle bridge store.
 */
export function resolveExnessLookupSymbol(symbol: string): string {
  const upper = symbol.trim().toUpperCase();
  if (!upper) return upper;
  return mapFromExnessSymbol(mapToExnessSymbol(upper)).toUpperCase();
}

/**
 * Registers an event-driven listener notified immediately (<1ms) whenever an Exness MT5 tick arrives.
 */
export function subscribeExnessTicks(symbol: string, listener: TickListener): () => void {
  const key = resolveExnessLookupSymbol(symbol);
  let set = tickListeners.get(key);
  if (!set) {
    set = new Set();
    tickListeners.set(key, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) tickListeners.delete(key);
  };
}

/**
 * Ingests a real-time Bid/Ask tick from the local Exness MetaTrader 5 bridge connector.
 */
export function ingestExnessTick(raw: {
  symbol?: string;
  exness_symbol?: string;
  exnessSymbol?: string;
  bid?: number;
  ask?: number;
  time_msc?: number;
  timeMs?: number;
  nowMs?: number;
}): ExnessTickPayload | null {
  const incomingSym = String(raw.exnessSymbol ?? raw.exness_symbol ?? raw.symbol ?? '').trim();
  const bid = Number(raw.bid);
  const ask = Number(raw.ask);
  if (!incomingSym || !Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0) {
    return null;
  }

  const canonical = mapFromExnessSymbol(incomingSym);
  const asset = getAssetBySymbol(canonical);
  const exnessSymbol = raw.exnessSymbol ?? raw.exness_symbol ?? mapToExnessSymbol(canonical);
  const receivedAtMs = typeof raw.nowMs === 'number' && raw.nowMs > 0 ? raw.nowMs : Date.now();
  const brokerTimeMs = Number(raw.timeMs ?? raw.time_msc ?? receivedAtMs);
  const safeBrokerTimeMs =
    Number.isFinite(brokerTimeMs) && brokerTimeMs > 1_000_000_000_000
      ? brokerTimeMs
      : receivedAtMs;

  const spread = Math.max(0, Number((ask - bid).toFixed(asset.decimals + 1)));
  const mid = Number(((bid + ask) / 2).toFixed(asset.decimals));
  const spreadPips = computeSpreadPips(canonical, bid, ask) ?? 0;
  const latencyMs = Math.max(1, Math.min(9999, Math.abs(Math.round(receivedAtMs - safeBrokerTimeMs))));

  const payload: ExnessTickPayload = {
    symbol: canonical,
    exnessSymbol,
    bid: Number(bid.toFixed(asset.decimals)),
    ask: Number(ask.toFixed(asset.decimals)),
    mid,
    spread,
    spreadPips,
    timeMs: safeBrokerTimeMs,
    receivedAtMs,
    latencyMs,
  };

  latestTicks.set(canonical.toUpperCase(), payload);
  const listeners = tickListeners.get(canonical.toUpperCase());
  if (listeners) {
    for (const cb of listeners) {
      try {
        cb(payload);
      } catch {
        // isolate subscriber errors
      }
    }
  }
  return payload;
}

/**
 * Ingests OHLC candles pushed by the Exness MT5 bridge for exact broker candle parity.
 */
export function ingestExnessCandles(
  symbolOrExness: string,
  interval: string,
  rawCandles: unknown[]
): number {
  const canonical = mapFromExnessSymbol(symbolOrExness).toUpperCase();
  const cleanInterval = String(interval).toLowerCase();
  const parsed: Candle[] = rawCandles
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c) => ({
      time: Number(c.time) > 10_000_000_000 ? Math.floor(Number(c.time) / 1000) : Math.floor(Number(c.time)),
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
      volume: Number(c.volume ?? c.tick_volume ?? 1),
    }))
    .filter((c) => Number.isFinite(c.time) && c.time > 0 && Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.time - b.time);

  if (parsed.length < 2) return 0;
  latestCandles.set(`${canonical}:${cleanInterval}`, {
    fetchedAtMs: Date.now(),
    candles: parsed.slice(-300),
  });
  return parsed.length;
}

export function getFreshExnessTick(symbol: string, nowMs = Date.now()): ExnessTickPayload | null {
  const upper = symbol.toUpperCase();
  const hit = latestTicks.get(upper) ?? latestTicks.get(resolveExnessLookupSymbol(upper));
  if (!hit) return null;
  if (nowMs - hit.receivedAtMs > EXNESS_FRESH_TTL_MS) return null;
  return hit;
}

export function getFreshExnessCandles(
  symbol: string,
  interval: string,
  limit = 220,
  nowMs = Date.now()
): Candle[] | null {
  const upper = symbol.toUpperCase();
  const cleanInterval = interval.toLowerCase();
  const hit =
    latestCandles.get(`${upper}:${cleanInterval}`) ??
    latestCandles.get(`${resolveExnessLookupSymbol(upper)}:${cleanInterval}`);
  if (!hit || nowMs - hit.fetchedAtMs > 15_000 || hit.candles.length < 10) return null;
  return hit.candles.slice(-limit);
}

export function getExnessBridgeTelemetry(
  symbol?: string,
  nowMs = Date.now()
): ExnessLiveTelemetry {
  const activeSymbols: string[] = [];
  for (const [sym, tick] of latestTicks.entries()) {
    if (nowMs - tick.receivedAtMs <= EXNESS_FRESH_TTL_MS) {
      activeSymbols.push(sym);
    }
  }
  const configuredUrl =
    typeof process !== 'undefined' && process.env ? process.env.EXNESS_WS_URL : undefined;
  const bridgeUrlConfigured = isValidExnessWsUrl(configuredUrl);

  const upper = symbol ? symbol.toUpperCase() : '';
  const isOtc = /_OTC|\(OTC\)/i.test(upper);
  const fresh = upper ? getFreshExnessTick(upper, nowMs) : null;

  if (fresh) {
    return {
      feedSource: 'EXNESS_MT5',
      exnessSymbol: fresh.exnessSymbol,
      connected: true,
      bid: fresh.bid,
      ask: fresh.ask,
      spreadPips: fresh.spreadPips,
      latencyMs: fresh.latencyMs,
      lastTickMs: fresh.receivedAtMs,
      bridgeUrlConfigured,
      activeSymbols,
    };
  }

  return {
    feedSource: isOtc ? 'OTC_SYNC' : 'FALLBACK_STREAM',
    exnessSymbol: upper ? mapToExnessSymbol(upper) : null,
    connected: false,
    bid: null,
    ask: null,
    spreadPips: null,
    latencyMs: null,
    lastTickMs: null,
    bridgeUrlConfigured,
    activeSymbols,
  };
}

/**
 * Reset helper for unit tests.
 */
export function resetExnessBridgeStateForTesting(): void {
  latestTicks.clear();
  latestCandles.clear();
  tickListeners.clear();
}
