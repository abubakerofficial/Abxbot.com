import { QUOTEX_ASSETS, getAssetBySymbol } from '../data/assets';
import type { Candle, Timeframe, TradeRecord } from '../types/trading';
import { computeTechnicalSummary } from './indicators';
import { fetchMarketCandlesData } from './marketFeed';
import { evaluateLivePattern } from './patternEngine';

export interface PairRadarItem {
  symbol: string;
  displayName: string;
  payout: number;
  isOtc: boolean;
  isCryptoOtc?: boolean;
  direction: 'UP' | 'DOWN' | 'SKIP';
  confirmed: boolean;
  confidence: number;
  checksPassed: number;
  totalChecks: number;
  htfTrend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
  price: number;
  decimals: number;
  upcomingStatus?: 'READY' | 'INCOMING' | 'WAIT';
}

export function isOtcSymbol(symbol: string): boolean {
  if (symbol.toUpperCase().includes('_OTC')) return true;
  const asset = getAssetBySymbol(symbol);
  return asset.symbol === symbol && (asset.category === 'Forex OTC' || asset.category === 'Crypto OTC');
}

export function isCryptoOtcSymbol(symbol: string): boolean {
  const asset = getAssetBySymbol(symbol);
  return asset.symbol === symbol && asset.category === 'Crypto OTC';
}

export const ALL_OTC_SYMBOLS: string[] = QUOTEX_ASSETS.filter((a) =>
  isOtcSymbol(a.symbol)
).map((a) => a.symbol);

/**
 * Resolves any non-OTC symbol to its matching Quotex OTC pair (or default OTC pair),
 * keeping OTC-only mode strictly within Quotex OTC markets.
 */
export function resolveOtcPairSymbol(symbol: string): string {
  if (isOtcSymbol(symbol)) return symbol;
  const current = getAssetBySymbol(symbol);
  if (current.symbol === symbol) {
    const exactDisplay = `${current.displayName} (OTC)`.toLowerCase();
    const byDisplay = QUOTEX_ASSETS.find(
      (a) => isOtcSymbol(a.symbol) && a.displayName.toLowerCase() === exactDisplay
    );
    if (byDisplay) return byDisplay.symbol;
    if (current.category === 'Crypto' || current.category === 'Commodities') {
      return 'BTCUSD_OTC';
    }
  }
  return 'EURUSD_OTC';
}

export function filterOtcOnlyRadarItems(items: PairRadarItem[]): PairRadarItem[] {
  return items.filter((item) => item.isOtc || isOtcSymbol(item.symbol));
}

export const LIVE_REAL_MARKET_SYMBOLS: string[] = [
  'EURUSDT',
  'GBPUSDT',
  'AUDUSDT',
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'PAXGUSDT',
];

export const RADAR_WATCHLIST_SYMBOLS: string[] = [
  ...ALL_OTC_SYMBOLS,
  ...LIVE_REAL_MARKET_SYMBOLS,
];

/**
 * Ranks scanned pairs with OTC markets (Crypto OTC + Forex OTC) prioritized first at every confirmation tier:
 * 1) Confirmed OTC -> 2) Confirmed Real -> 3) Incoming OTC -> 4) Incoming Real -> 5) Wait OTC -> 6) Wait Real
 */
export function sortRadarItemsOtcFirst(items: PairRadarItem[]): PairRadarItem[] {
  const tierRank = (item: PairRadarItem): number => {
    const otc = item.isOtc || isOtcSymbol(item.symbol);
    const isReady = item.confirmed && item.direction !== 'SKIP';
    const isIncoming = !isReady && item.upcomingStatus === 'INCOMING';
    if (isReady && otc) return 0;
    if (isReady) return 1;
    if (isIncoming && otc) return 2;
    if (isIncoming) return 3;
    if (otc) return 4;
    return 5;
  };

  return [...items].sort((a, b) => {
    const rankDiff = tierRank(a) - tierRank(b);
    if (rankDiff !== 0) return rankDiff;
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    if (b.payout !== a.payout) return b.payout - a.payout;
    return a.symbol.localeCompare(b.symbol);
  });
}

const htfCache = new Map<string, { fetchedAt: number; candles: Candle[]; trend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS' }>();
const HTF_CACHE_TTL_MS = 25_000;

async function getCachedHtfTrend(symbol: string, fallbackTrend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS') {
  const existing = htfCache.get(symbol);
  if (existing && Date.now() - existing.fetchedAt < HTF_CACHE_TTL_MS) {
    return existing.trend;
  }
  try {
    const htfFeed = await fetchMarketCandlesData(symbol, '1h', 40);
    const trend =
      htfFeed.candles.length >= 10
        ? computeTechnicalSummary(htfFeed.candles).trend
        : fallbackTrend;
    htfCache.set(symbol, { fetchedAt: Date.now(), candles: htfFeed.candles, trend });
    return trend;
  } catch {
    return fallbackTrend;
  }
}

export async function scanQuotexWatchlist(
  timeframe: Timeframe,
  expirySeconds: number,
  recentTrades: TradeRecord[],
  symbols: string[] = RADAR_WATCHLIST_SYMBOLS
): Promise<PairRadarItem[]> {
  // Scan in bounded concurrent chunks so all 47+ OTC pairs finish quickly without saturating sockets
  const CHUNK_SIZE = 18;
  const preScreened: Array<{
    asset: ReturnType<typeof getAssetBySymbol>;
    candles: Candle[];
    tech: ReturnType<typeof computeTechnicalSummary>;
    quickReadout: NonNullable<ReturnType<typeof evaluateLivePattern>>;
  }> = [];

  for (let i = 0; i < symbols.length; i += CHUNK_SIZE) {
    const chunk = symbols.slice(i, i + CHUNK_SIZE);
    const chunkResults = await Promise.all(
      chunk.map(async (symbol) => {
        try {
          const asset = getAssetBySymbol(symbol);
          const primaryFeed = await fetchMarketCandlesData(symbol, timeframe, 60);
          if (primaryFeed.candles.length < 10) return null;
          const tech = computeTechnicalSummary(primaryFeed.candles);
          const quickReadout = evaluateLivePattern(
            tech,
            asset.displayName,
            timeframe,
            recentTrades,
            expirySeconds,
            [],
            primaryFeed.candles,
            tech.trend
          );
          if (!quickReadout) return null;
          return { asset, candles: primaryFeed.candles, tech, quickReadout };
        } catch {
          return null;
        }
      })
    );
    for (const entry of chunkResults) {
      if (entry) preScreened.push(entry);
    }
  }

  const results = await Promise.all(
    preScreened.map(async ({ asset, candles, tech, quickReadout }): Promise<PairRadarItem> => {
      const otc = isOtcSymbol(asset.symbol);
      const cryptoOtc = isCryptoOtcSymbol(asset.symbol);
      // Only check 1H higher-timeframe confirmation when primary timeframe already shows an active directional/near-ready edge
      if (timeframe === '1h' || quickReadout.direction === 'SKIP') {
        return {
          symbol: asset.symbol,
          displayName: asset.displayName,
          payout: asset.payout,
          isOtc: otc,
          isCryptoOtc: cryptoOtc,
          direction: quickReadout.direction,
          confirmed: quickReadout.confirmed,
          confidence: quickReadout.confidence,
          checksPassed: quickReadout.checksPassed,
          totalChecks: quickReadout.totalChecks,
          htfTrend: tech.trend,
          price: tech.currentPrice,
          decimals: asset.decimals,
          upcomingStatus:
            quickReadout.confirmed && quickReadout.direction !== 'SKIP'
              ? 'READY'
              : quickReadout.direction !== 'SKIP' ||
                  (quickReadout.checksPassed >= 4 && quickReadout.confidence >= 60)
                ? 'INCOMING'
                : 'WAIT',
        };
      }

      const htfTrend = await getCachedHtfTrend(asset.symbol, tech.trend);
      const verified =
        evaluateLivePattern(
          tech,
          asset.displayName,
          timeframe,
          recentTrades,
          expirySeconds,
          [],
          candles,
          htfTrend
        ) ?? quickReadout;

      return {
        symbol: asset.symbol,
        displayName: asset.displayName,
        payout: asset.payout,
        isOtc: otc,
        isCryptoOtc: cryptoOtc,
        direction: verified.direction,
        confirmed: verified.confirmed,
        confidence: verified.confidence,
        checksPassed: verified.checksPassed,
        totalChecks: verified.totalChecks,
        htfTrend,
        price: tech.currentPrice,
        decimals: asset.decimals,
        upcomingStatus:
          verified.confirmed && verified.direction !== 'SKIP'
            ? 'READY'
            : verified.direction !== 'SKIP' ||
                (verified.checksPassed >= 4 && verified.confidence >= 60)
              ? 'INCOMING'
              : 'WAIT',
      };
    })
  );

  return sortRadarItemsOtcFirst(results);
}

// ─── BACKEND CONTINUOUS OTC RADAR WORKER CACHE ───────────────────────────────
interface CachedRadarEntry {
  updatedAt: number;
  items: PairRadarItem[];
  otcCount: number;
}

const backendRadarCache = new Map<string, CachedRadarEntry>();
const backendRadarInFlight = new Map<string, Promise<CachedRadarEntry>>();
const BACKEND_RADAR_TTL_MS = 2_800;
let workerTimer: ReturnType<typeof setInterval> | null = null;
const activeTimeframes = new Set<Timeframe>(['1m', '2m', '5m']);

export async function getBackendOtcRadarSnapshot(
  timeframe: Timeframe,
  expirySeconds: number,
  otcOnly = false
): Promise<{
  updatedAt: number;
  otcCount: number;
  totalScanned: number;
  items: PairRadarItem[];
}> {
  activeTimeframes.add(timeframe);
  const key = `${timeframe}:${expirySeconds}`;
  const existing = backendRadarCache.get(key);

  if (existing && Date.now() - existing.updatedAt < BACKEND_RADAR_TTL_MS) {
    const filtered = otcOnly ? existing.items.filter((i) => i.isOtc) : existing.items;
    return {
      updatedAt: existing.updatedAt,
      otcCount: existing.otcCount,
      totalScanned: existing.items.length,
      items: filtered,
    };
  }

  // Trigger refresh in background if stale data exists, or await on cold start
  let pending = backendRadarInFlight.get(key);
  if (!pending) {
    pending = scanQuotexWatchlist(timeframe, expirySeconds, [], RADAR_WATCHLIST_SYMBOLS)
      .then((items) => {
        const entry: CachedRadarEntry = {
          updatedAt: Date.now(),
          items,
          otcCount: items.filter((i) => i.isOtc).length,
        };
        backendRadarCache.set(key, entry);
        return entry;
      })
      .finally(() => {
        backendRadarInFlight.delete(key);
      });
    backendRadarInFlight.set(key, pending);
  }

  const resolved = existing ?? (await pending);
  const filtered = otcOnly ? resolved.items.filter((i) => i.isOtc) : resolved.items;
  return {
    updatedAt: resolved.updatedAt,
    otcCount: resolved.otcCount,
    totalScanned: resolved.items.length,
    items: filtered,
  };
}

export function startBackgroundOtcRadarWorker(): void {
  if (workerTimer) return;

  // Warm 1m OTC scan immediately on server boot
  void getBackendOtcRadarSnapshot('1m', 60, false);

  const cycleOrder: Timeframe[] = ['1m', '2m', '5m', '15m', '1h', '1d'];
  let idx = 0;
  workerTimer = setInterval(() => {
    const tfPool = Array.from(activeTimeframes);
    const tf = tfPool.length > 0 ? tfPool[idx % tfPool.length] : cycleOrder[idx % cycleOrder.length];
    idx++;
    void getBackendOtcRadarSnapshot(tf, 60, false);
  }, 3200);
}
