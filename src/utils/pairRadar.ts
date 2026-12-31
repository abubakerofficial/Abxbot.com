import { QUOTEX_ASSETS, getAssetBySymbol } from '../data/assets.ts';
import type { Candle, MarketSessionStatus, Timeframe, TradeRecord } from '../types/trading.ts';
import { computeTechnicalSummary } from './indicators.ts';
import { fetchMarketCandlesData, getUpstreamQuoteAgeMs } from './marketFeed.ts';
import { getMarketSessionStatus } from './marketHours.ts';
import { evaluateLivePattern, timeframeToSeconds } from './patternEngine.ts';
import { assessFeedAndPairQuality, isRemovedPairSymbol, isTightCrossFxSymbol } from './otcQualityGuard.ts';
import { evaluateOtcLearningGuard } from './otcSelfCorrect.ts';
import { getSharedOtcLearningState } from './sharedOtcMemory.ts';
import { getCycleThresholds } from './tradeCycle.ts';

export type MarketFilterMode = 'all' | 'otc' | 'forex';

export interface PairRadarItem {
  symbol: string;
  displayName: string;
  payout: number;
  isOtc: boolean;
  isForex?: boolean;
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
  isClosed?: boolean;
  marketStatus?: MarketSessionStatus;
  weightedScore?: number;
  patternName?: string;
  patternNameUr?: string;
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

export function isForexSymbol(symbol: string): boolean {
  if (symbol === 'BTCXAU' || isOtcSymbol(symbol)) return false;
  const asset = getAssetBySymbol(symbol);
  if (asset.symbol !== symbol) return false;
  return (
    asset.category === 'Forex' ||
    asset.category === 'Commodities' ||
    asset.category === 'Crypto' ||
    (asset.category === 'Stocks & Indices' && !symbol.toUpperCase().includes('_OTC'))
  );
}

export const ALL_OTC_SYMBOLS: string[] = QUOTEX_ASSETS.filter(
  (a) => isOtcSymbol(a.symbol) && !isRemovedPairSymbol(a.symbol)
).map((a) => a.symbol);

export const ALL_FOREX_SYMBOLS: string[] = QUOTEX_ASSETS.filter(
  (a) => isForexSymbol(a.symbol) && !isRemovedPairSymbol(a.symbol)
).map((a) => a.symbol);

/**
 * Resolves any non-OTC symbol to its matching Quotex OTC pair (or default OTC pair),
 * keeping OTC-only mode strictly within Quotex OTC markets (no OTC Gold/BTC/Meta/TRY).
 */
export function resolveOtcPairSymbol(symbol: string): string {
  if (isOtcSymbol(symbol) && !isRemovedPairSymbol(symbol)) return symbol;
  if (isRemovedPairSymbol(symbol)) return 'EURUSD_OTC';
  const current = getAssetBySymbol(symbol);
  if (current.symbol === symbol) {
    const exactDisplay = `${current.displayName} (OTC)`.toLowerCase();
    const byDisplay = QUOTEX_ASSETS.find(
      (a) =>
        isOtcSymbol(a.symbol) &&
        !isRemovedPairSymbol(a.symbol) &&
        a.displayName.toLowerCase() === exactDisplay
    );
    if (byDisplay) return byDisplay.symbol;
  }
  return 'EURUSD_OTC';
}

/**
 * Resolves any symbol to its matching live Forex pair (or EUR/USD fallback)
 * when switching into dedicated Forex market mode.
 */
export function resolveForexPairSymbol(symbol: string, preferOpenAtMs?: number): string {
  const isCandidateAllowed = (sym: string): boolean => {
    if (!isForexSymbol(sym)) return false;
    if (typeof preferOpenAtMs === 'number') {
      return getMarketSessionStatus(sym, preferOpenAtMs).isOpen;
    }
    return true;
  };
  if (isCandidateAllowed(symbol)) return symbol;
  const current = getAssetBySymbol(symbol);
  if (current.symbol === symbol) {
    const baseDisplay = current.displayName.replace(/\s*\(OTC\)\s*$/i, '').trim().toLowerCase();
    const byDisplay = QUOTEX_ASSETS.find(
      (a) => isCandidateAllowed(a.symbol) && a.displayName.toLowerCase() === baseDisplay
    );
    if (byDisplay) return byDisplay.symbol;
  }
  if (typeof preferOpenAtMs === 'number') {
    const firstOpen = ALL_FOREX_SYMBOLS.find((sym) =>
      getMarketSessionStatus(sym, preferOpenAtMs).isOpen
    );
    if (firstOpen) return firstOpen;
  }
  return 'EURUSDT';
}

export function filterOtcOnlyRadarItems(items: PairRadarItem[]): PairRadarItem[] {
  return items.filter(
    (item) => !isRemovedPairSymbol(item.symbol) && (item.isOtc || isOtcSymbol(item.symbol))
  );
}

export function filterForexOnlyRadarItems(items: PairRadarItem[]): PairRadarItem[] {
  return items.filter(
    (item) =>
      item.symbol !== 'BTCXAU' &&
      !isRemovedPairSymbol(item.symbol) &&
      (item.isForex || isForexSymbol(item.symbol))
  );
}

export function filterRadarItemsByMode(
  items: PairRadarItem[],
  mode: MarketFilterMode
): PairRadarItem[] {
  if (mode === 'otc') return filterOtcOnlyRadarItems(items);
  if (mode === 'forex') return sortRadarItemsForexPriority(filterForexOnlyRadarItems(items));
  return items.filter((item) => item.symbol !== 'BTCXAU' && !isRemovedPairSymbol(item.symbol));
}

export type VipPriorityTier = 'GOLD' | 'BTC' | null;

const GOLD_VIP_SYMBOLS = new Set([
  'PAXGUSDT',
  'XAUUSD247',
  'XAUEUR',
  'XAUGBP',
  'XAUAUD',
  'XAUUSD',
]);

const BTC_VIP_SYMBOLS = new Set([
  'BTCUSDT',
  'BTCUSDT_LIVE',
  'BTCJPY',
  'BTCTHB',
  'BTCXAG',
  'BTCXAU',
  'BTCZAR',
  'BTCUSD',
]);

export function getVipPriorityTier(symbolOrName: string): VipPriorityTier {
  const s = (symbolOrName || '').toUpperCase().replace(/[^A-Z0-9_]/g, '');
  if (!s || isRemovedPairSymbol(s)) return null;
  if (
    GOLD_VIP_SYMBOLS.has(s) ||
    s.includes('PAXG') ||
    s.startsWith('XAU') ||
    s.includes('GOLD')
  ) {
    return 'GOLD';
  }
  if (
    BTC_VIP_SYMBOLS.has(s) ||
    s.startsWith('BTC') ||
    s.includes('BITCOIN')
  ) {
    return 'BTC';
  }
  return null;
}

const FEATURED_FOREX_PRIORITY = new Map<string, number>([
  ['PAXGUSDT', 0],
  ['BTCUSDT', 1],
  ['BTCUSDT_LIVE', 2],
  ['XAGUSD', 3],
  ['ETHUSDT', 4],
  ['USCRUDE', 5],
  ['USDJPY', 6],
  ['EURUSDT', 7],
  ['USTEC', 8],
  ['XAUUSD247', 9],
  ['XPTUSD', 10],
  ['GBPUSDT', 11],
  ['US30', 12],
]);

export function sortRadarItemsForexPriority(items: PairRadarItem[]): PairRadarItem[] {
  return [...items].sort((a, b) => {
    const aClosed = a.isClosed ? 1 : 0;
    const bClosed = b.isClosed ? 1 : 0;
    if (aClosed !== bClosed) return aClosed - bClosed;

    const aReady = a.confirmed && a.direction !== 'SKIP';
    const bReady = b.confirmed && b.direction !== 'SKIP';
    const aIncoming = !aReady && a.upcomingStatus === 'INCOMING';
    const bIncoming = !bReady && b.upcomingStatus === 'INCOMING';

    const aVip = getVipPriorityTier(a.symbol);
    const bVip = getVipPriorityTier(b.symbol);

    // Tier order:
    // 0: Confirmed VIP GOLD/BTC
    // 1: Confirmed Non-VIP
    // 2: Incoming VIP GOLD/BTC
    // 3: Incoming Non-VIP
    // 4: Wait/Other
    const rank = (ready: boolean, incoming: boolean, vip: VipPriorityTier): number => {
      if (ready && vip) return 0;
      if (ready) return 1;
      if (incoming && vip) return 2;
      if (incoming) return 3;
      return 4;
    };
    const rDiff = rank(aReady, aIncoming, aVip) - rank(bReady, bIncoming, bVip);
    if (rDiff !== 0) return rDiff;

    // Within confirmed/incoming VIP, put GOLD slightly ahead of BTC on ties, or sort by confidence
    if (aReady && bReady && aVip && bVip && aVip !== bVip) {
      return aVip === 'GOLD' ? -1 : 1;
    }

    const aFeat = FEATURED_FOREX_PRIORITY.get(a.symbol) ?? 99;
    const bFeat = FEATURED_FOREX_PRIORITY.get(b.symbol) ?? 99;
    if (aFeat !== bFeat) return aFeat - bFeat;
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return a.symbol.localeCompare(b.symbol);
  });
}

export const LIVE_CRYPTO_COMMODITY_SYMBOLS: string[] = [
  'PAXGUSDT',
  'BTCUSDT_LIVE',
  'BTCUSDT',
  'XAGUSD',
  'USCRUDE',
  'UKBRENT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
];

export const LIVE_REAL_MARKET_SYMBOLS: string[] = ALL_FOREX_SYMBOLS;

export const RADAR_WATCHLIST_SYMBOLS: string[] = Array.from(
  new Set([...ALL_OTC_SYMBOLS, ...ALL_FOREX_SYMBOLS])
);

const FEATURED_OTC_PRIORITY = new Map<string, number>([
  ['CADJPY_OTC', 0],
  ['USDCAD_OTC', 1],
  ['USDCHF_OTC', 2],
  ['USDJPY_OTC', 3],
  ['NZDCHF_OTC', 4],
  ['EURJPY_OTC', 5],
  ['EURCAD_OTC', 6],
  ['GBPAUD_OTC', 7],
  ['AUDUSD_OTC', 8],
  ['GBPUSD_OTC', 9],
  ['EURUSD_OTC', 10],
]);

/**
 * Ranks scanned pairs with VIP GOLD/BTC confirmed trades jumping straight to #1 above everything else,
 * then OTC markets ahead of non-OTC within every remaining confirmation tier.
 */
export function sortRadarItemsOtcFirst(items: PairRadarItem[]): PairRadarItem[] {
  const tierRank = (item: PairRadarItem): number => {
    if (item.isClosed || (item.marketStatus && !item.marketStatus.isOpen)) return 8;
    const otc = item.isOtc || isOtcSymbol(item.symbol);
    const vip = getVipPriorityTier(item.symbol);
    const isReady = item.confirmed && item.direction !== 'SKIP';
    const isIncoming = !isReady && item.upcomingStatus === 'INCOMING';
    if (isReady && vip) return 0;
    if (isReady && otc) return 1;
    if (isReady) return 2;
    if (isIncoming && vip) return 3;
    if (isIncoming && otc) return 4;
    if (isIncoming) return 5;
    if (otc) return 6;
    return 7;
  };

  return [...items].sort((a, b) => {
    const rankDiff = tierRank(a) - tierRank(b);
    if (rankDiff !== 0) return rankDiff;
    const aVip = getVipPriorityTier(a.symbol);
    const bVip = getVipPriorityTier(b.symbol);
    if (a.confirmed && b.confirmed && aVip && bVip && aVip !== bVip) {
      return aVip === 'GOLD' ? -1 : 1;
    }
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    const aOtcFeat = FEATURED_OTC_PRIORITY.get(a.symbol) ?? 99;
    const bOtcFeat = FEATURED_OTC_PRIORITY.get(b.symbol) ?? 99;
    if (aOtcFeat !== bOtcFeat) return aOtcFeat - bOtcFeat;
    if (b.payout !== a.payout) return b.payout - a.payout;
    return a.symbol.localeCompare(b.symbol);
  });
}

const htfCache = new Map<string, { fetchedAt: number; candles: Candle[]; trend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS' }>();
const HTF_CACHE_TTL_MS = 28_000;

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
  // Scan in bounded concurrent chunks so all Quotex OTC + full Forex pairs finish fast without saturating sockets
  const CHUNK_SIZE = 24;
  const closedResults: PairRadarItem[] = [];
  const preScreened: Array<{
    asset: ReturnType<typeof getAssetBySymbol>;
    source: 'live' | 'simulated';
    candles: Candle[];
    tech: ReturnType<typeof computeTechnicalSummary>;
    quickReadout: NonNullable<ReturnType<typeof evaluateLivePattern>>;
  }> = [];

  for (let i = 0; i < symbols.length; i += CHUNK_SIZE) {
    const chunk = symbols.slice(i, i + CHUNK_SIZE);
    const chunkResults = await Promise.all(
      chunk.map(async (symbol) => {
        const asset = getAssetBySymbol(symbol);
        const otc = isOtcSymbol(symbol);
        const forex = isForexSymbol(symbol);
        const cryptoOtc = isCryptoOtcSymbol(symbol);

        const buildClosedItem = (
          status: MarketSessionStatus,
          price = 0,
          trend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS' = 'SIDEWAYS'
        ): PairRadarItem => ({
          symbol: asset.symbol === symbol.toUpperCase() ? asset.symbol : symbol.toUpperCase(),
          displayName: asset.symbol === symbol.toUpperCase() ? asset.displayName : symbol.toUpperCase(),
          payout: asset.payout,
          isOtc: otc,
          isForex: forex,
          isCryptoOtc: cryptoOtc,
          direction: 'SKIP',
          confirmed: false,
          confidence: 0,
          checksPassed: 0,
          totalChecks: 5,
          htfTrend: trend,
          price,
          decimals: asset.decimals,
          upcomingStatus: 'WAIT',
          isClosed: true,
          marketStatus: status,
        });

        try {
          const earlyStatus = getMarketSessionStatus(
            symbol,
            Date.now(),
            getUpstreamQuoteAgeMs(symbol)
          );
          if (!earlyStatus.isOpen) {
            return { closed: buildClosedItem(earlyStatus) };
          }
          const primaryFeed = await fetchMarketCandlesData(symbol, timeframe, 60);
          if (primaryFeed.candles.length < 10) {
            const missingStatus = getMarketSessionStatus(
              symbol,
              Date.now(),
              getUpstreamQuoteAgeMs(symbol),
              { hasData: false }
            );
            return { closed: buildClosedItem(missingStatus) };
          }
          const tech = computeTechnicalSummary(primaryFeed.candles);
          const freshStatus = getMarketSessionStatus(
            symbol,
            Date.now(),
            getUpstreamQuoteAgeMs(symbol),
            { hasData: true }
          );
          if (!freshStatus.isOpen) {
            return { closed: buildClosedItem(freshStatus, tech.currentPrice, tech.trend) };
          }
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
          return {
            open: {
              asset,
              source: primaryFeed.source,
              candles: primaryFeed.candles,
              tech,
              quickReadout,
            },
          };
        } catch {
          const errStatus = getMarketSessionStatus(
            symbol,
            Date.now(),
            getUpstreamQuoteAgeMs(symbol),
            { hasData: false }
          );
          return { closed: buildClosedItem(errStatus) };
        }
      })
    );
    for (const entry of chunkResults) {
      if (!entry) continue;
      if ('closed' in entry && entry.closed) closedResults.push(entry.closed);
      else if ('open' in entry && entry.open) preScreened.push(entry.open);
    }
  }

  const results = await Promise.all(
    preScreened.map(async ({ asset, source, candles, tech, quickReadout }): Promise<PairRadarItem> => {
      const otc = isOtcSymbol(asset.symbol);
      const forex = isForexSymbol(asset.symbol);
      const cryptoOtc = isCryptoOtcSymbol(asset.symbol);
      const marketStatus = getMarketSessionStatus(
        asset.symbol,
        Date.now(),
        getUpstreamQuoteAgeMs(asset.symbol),
        { hasData: candles.length >= 10 }
      );

      if (!marketStatus.isOpen) {
        return {
          symbol: asset.symbol,
          displayName: asset.displayName,
          payout: asset.payout,
          isOtc: otc,
          isForex: forex,
          isCryptoOtc: cryptoOtc,
          direction: 'SKIP',
          confirmed: false,
          confidence: 0,
          checksPassed: 0,
          totalChecks: quickReadout.totalChecks,
          htfTrend: tech.trend,
          price: tech.currentPrice,
          decimals: asset.decimals,
          upcomingStatus: 'WAIT',
          isClosed: true,
          marketStatus,
        };
      }

      // Block fabricated fallback candles (e.g. USD/PKR when Yahoo lacks 1m bars) & frozen flat feeds
      const feedCheck = assessFeedAndPairQuality({
        symbol: asset.symbol,
        source,
        candles,
        confidence: quickReadout.confidence,
      });
      if (!feedCheck.tradable) {
        return {
          symbol: asset.symbol,
          displayName: asset.displayName,
          payout: asset.payout,
          isOtc: otc,
          isForex: forex,
          isCryptoOtc: cryptoOtc,
          direction: 'SKIP',
          confirmed: false,
          confidence: Math.min(quickReadout.confidence, feedCheck.reasonCode === 'SIMULATED_FEED' ? 35 : 55),
          checksPassed: quickReadout.checksPassed,
          totalChecks: quickReadout.totalChecks,
          htfTrend: tech.trend,
          price: tech.currentPrice,
          decimals: asset.decimals,
          upcomingStatus: 'WAIT',
          isClosed: false,
          marketStatus,
        };
      }

      const cycleThresholds = getCycleThresholds(expirySeconds, otc);
      const tightCrossFloor = otc && isTightCrossFxSymbol(asset.symbol) ? 74 : 0;
      const minRadarConfidence = Math.max(cycleThresholds.minConfidence, tightCrossFloor);

      // Only check 1H higher-timeframe confirmation when primary timeframe already shows an active directional/near-ready edge
      if (timeframe === '1h' || quickReadout.direction === 'SKIP') {
        const quickWeightedOk =
          typeof quickReadout.weightedConsensus?.score !== 'number' ||
          quickReadout.weightedConsensus.score >= cycleThresholds.minWeightedScore;
        const quickConfirmed = Boolean(
          quickReadout.confirmed &&
            quickReadout.direction !== 'SKIP' &&
            quickReadout.tradeVerdictStatus !== 'WRONG_TRADE' &&
            !quickReadout.bookBrain?.veto &&
            quickReadout.checksPassed >= cycleThresholds.minChecks &&
            quickReadout.confidence >= minRadarConfidence &&
            quickWeightedOk
        );
        return {
          symbol: asset.symbol,
          displayName: asset.displayName,
          payout: asset.payout,
          isOtc: otc,
          isForex: forex,
          isCryptoOtc: cryptoOtc,
          direction: quickReadout.direction,
          confirmed: quickConfirmed,
          confidence: quickReadout.confidence,
          checksPassed: quickReadout.checksPassed,
          totalChecks: quickReadout.totalChecks,
          htfTrend: tech.trend,
          price: tech.currentPrice,
          decimals: asset.decimals,
          upcomingStatus: quickConfirmed
            ? 'READY'
            : quickReadout.direction !== 'SKIP' &&
                quickReadout.tradeVerdictStatus !== 'WRONG_TRADE' &&
                !quickReadout.bookBrain?.veto &&
                quickReadout.checksPassed >= 3 &&
                quickReadout.confidence >= minRadarConfidence - 3
              ? 'INCOMING'
              : 'WAIT',
          isClosed: false,
          marketStatus,
          weightedScore: quickReadout.weightedConsensus?.score,
          patternName: quickReadout.patternName,
          patternNameUr: quickReadout.patternNameUr,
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

      const finalCheck = assessFeedAndPairQuality({
        symbol: asset.symbol,
        source,
        candles,
        confidence: verified.confidence,
      });
      const sharedOtcCheck = otc
        ? evaluateOtcLearningGuard(
            getSharedOtcLearningState(),
            asset.symbol,
            verified.patternName,
            verified.confidence,
            Date.now()
          )
        : null;
      const allowVerified = finalCheck.tradable && (!sharedOtcCheck || sharedOtcCheck.allowed);
      const effectiveConfidence = !finalCheck.tradable
        ? Math.min(verified.confidence, 55)
        : sharedOtcCheck
          ? sharedOtcCheck.effectiveConfidence
          : verified.confidence;
      const verifiedWeightedOk =
        typeof verified.weightedConsensus?.score !== 'number' ||
        verified.weightedConsensus.score >= cycleThresholds.minWeightedScore;
      const verifiedConfirmed = Boolean(
        allowVerified &&
          verified.confirmed &&
          verified.direction !== 'SKIP' &&
          verified.tradeVerdictStatus !== 'WRONG_TRADE' &&
          !verified.bookBrain?.veto &&
          verified.checksPassed >= cycleThresholds.minChecks &&
          effectiveConfidence >= minRadarConfidence &&
          verifiedWeightedOk
      );

      return {
        symbol: asset.symbol,
        displayName: asset.displayName,
        payout: asset.payout,
        isOtc: otc,
        isForex: forex,
        isCryptoOtc: cryptoOtc,
        direction: allowVerified ? verified.direction : 'SKIP',
        confirmed: verifiedConfirmed,
        confidence: effectiveConfidence,
        checksPassed: verified.checksPassed,
        totalChecks: verified.totalChecks,
        htfTrend,
        price: tech.currentPrice,
        decimals: asset.decimals,
        upcomingStatus: !allowVerified
          ? 'WAIT'
          : verifiedConfirmed
            ? 'READY'
            : verified.direction !== 'SKIP' &&
                verified.tradeVerdictStatus !== 'WRONG_TRADE' &&
                !verified.bookBrain?.veto &&
                verified.checksPassed >= 3 &&
                effectiveConfidence >= minRadarConfidence - 3
              ? 'INCOMING'
              : 'WAIT',
        isClosed: false,
        marketStatus,
        weightedScore: verified.weightedConsensus?.score,
        patternName: verified.patternName,
        patternNameUr: verified.patternNameUr,
      };
    })
  );

  return sortRadarItemsOtcFirst([...results, ...closedResults]);
}

// ─── BACKEND CONTINUOUS OTC + FOREX RADAR WORKER CACHE ───────────────────────
interface CachedRadarEntry {
  updatedAt: number;
  items: PairRadarItem[];
  otcCount: number;
  forexCount: number;
}

const backendRadarCache = new Map<string, CachedRadarEntry>();
const backendRadarInFlight = new Map<string, Promise<CachedRadarEntry>>();
const BACKEND_RADAR_TTL_MS = 4_000;
let workerTimer: ReturnType<typeof setInterval> | null = null;
const activeTimeframes = new Set<Timeframe>(['1m', '2m', '5m']);

export async function getBackendOtcRadarSnapshot(
  timeframe: Timeframe,
  expirySeconds: number,
  filterOrOtcOnly: boolean | MarketFilterMode = false
): Promise<{
  updatedAt: number;
  otcCount: number;
  forexCount: number;
  totalScanned: number;
  items: PairRadarItem[];
}> {
  const mode: MarketFilterMode =
    typeof filterOrOtcOnly === 'boolean' ? (filterOrOtcOnly ? 'otc' : 'all') : filterOrOtcOnly;
  activeTimeframes.add(timeframe);
  const key = `${timeframe}:${expirySeconds}`;
  const existing = backendRadarCache.get(key);

  if (existing && Date.now() - existing.updatedAt < BACKEND_RADAR_TTL_MS) {
    return {
      updatedAt: existing.updatedAt,
      otcCount: existing.otcCount,
      forexCount: existing.forexCount,
      totalScanned: existing.items.length,
      items: filterRadarItemsByMode(existing.items, mode),
    };
  }

  let pending = backendRadarInFlight.get(key);
  if (!pending) {
    pending = scanQuotexWatchlist(timeframe, expirySeconds, [], RADAR_WATCHLIST_SYMBOLS)
      .then((items) => {
        const entry: CachedRadarEntry = {
          updatedAt: Date.now(),
          items,
          otcCount: items.filter((i) => i.isOtc).length,
          forexCount: items.filter((i) => i.isForex).length,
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
  return {
    updatedAt: resolved.updatedAt,
    otcCount: resolved.otcCount,
    forexCount: resolved.forexCount,
    totalScanned: resolved.items.length,
    items: filterRadarItemsByMode(resolved.items, mode),
  };
}

export function startBackgroundOtcRadarWorker(): void {
  if (workerTimer) return;

  // Warm 1m OTC + Forex scan immediately on server boot
  void getBackendOtcRadarSnapshot('1m', 60, 'all').catch((err) => {
    console.warn('[AB Bot] Initial radar warm-up failed:', err instanceof Error ? err.message : err);
  });

  const cycleOrder: Timeframe[] = ['1m', '2m', '5m', '15m', '30m', '1h', '4h', '1d'];
  let idx = 0;
  workerTimer = setInterval(() => {
    const tfPool = Array.from(activeTimeframes);
    const tf = tfPool.length > 0 ? tfPool[idx % tfPool.length] : cycleOrder[idx % cycleOrder.length];
    idx++;
    void getBackendOtcRadarSnapshot(tf, timeframeToSeconds(tf), 'all').catch((err) => {
      console.warn('[AB Bot] Background radar tick failed:', err instanceof Error ? err.message : err);
    });
  }, 4_500);
}
