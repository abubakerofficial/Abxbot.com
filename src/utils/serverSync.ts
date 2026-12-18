import { getAssetBySymbol } from '../data/assets.ts';
import type {
  Candle,
  MarketIntelligenceReport,
  MarketSessionStatus,
  Timeframe,
} from '../types/trading.ts';
import { computeTechnicalSummary } from './indicators.ts';
import { generateSubSecondOtcTick } from './liveTickEngine.ts';
import {
  fetchMarketCandlesData,
  fetchServerMultiTimeframeBundle,
  getUpstreamQuoteAgeMs,
} from './marketFeed.ts';
import { getMarketSessionStatus } from './marketHours.ts';
import { fetchLiveMarketIntelligence } from './marketIntelligence.ts';
import { getGlobalMarketSession, type GlobalSessionContext } from './marketSessions.ts';
import {
  getBackendOtcRadarSnapshot,
  isOtcSymbol,
  type MarketFilterMode,
  type PairRadarItem,
} from './pairRadar.ts';
import { evaluateLivePattern, timeframeToSeconds, type LivePatternReadout } from './patternEngine.ts';
import {
  advanceTradeCycle,
  createInitialTradeCycle,
  type TradeCycleState,
} from './tradeCycle.ts';
import {
  analyzeMultiTimeframeMatrix,
  type MultiTimeframeMatrix,
} from './tradingBrain.ts';

export interface CanonicalSyncSnapshot {
  serverNowMs: number;
  symbol: string;
  timeframe: Timeframe;
  expirySeconds: number;
  marketFilter: MarketFilterMode;
  otcOnly: boolean;
  source: 'live' | 'simulated';
  marketStatus: MarketSessionStatus;
  session: GlobalSessionContext;
  currentPrice: number;
  candles: Candle[];
  mtfMatrix: MultiTimeframeMatrix | null;
  marketIntelligence: MarketIntelligenceReport | null;
  livePattern: LivePatternReadout | null;
  tradeCycle: TradeCycleState;
  radarItems: PairRadarItem[];
  radarUpdatedAt: number;
  radarOtcCount: number;
  radarForexCount: number;
}

interface CycleEntry {
  state: TradeCycleState;
  updatedAt: number;
}

const canonicalCycles = new Map<string, CycleEntry>();
const syncCache = new Map<string, { fetchedAt: number; snapshot: CanonicalSyncSnapshot }>();
const syncInFlight = new Map<string, Promise<CanonicalSyncSnapshot>>();
const intelSlowCache = new Map<string, { fetchedAt: number; report: MarketIntelligenceReport }>();

const SYNC_CACHE_TTL_MS = 450;
const INTEL_SLOW_TTL_MS = 18_000;

async function getFastCachedIntelligence(symbol: string): Promise<MarketIntelligenceReport | null> {
  const existing = intelSlowCache.get(symbol);
  if (existing && Date.now() - existing.fetchedAt < INTEL_SLOW_TTL_MS) {
    return existing.report;
  }
  try {
    const report = await fetchLiveMarketIntelligence(symbol);
    if (intelSlowCache.size >= 120) {
      const oldest = intelSlowCache.keys().next().value;
      if (oldest) intelSlowCache.delete(oldest);
    }
    intelSlowCache.set(symbol, { fetchedAt: Date.now(), report });
    return report;
  } catch {
    return existing?.report ?? null;
  }
}

function getOrAdvanceCanonicalCycle(params: {
  key: string;
  assetName: string;
  expirySeconds: number;
  mode: 'binary' | 'forex';
  currentPrice: number;
  latestCandleTime: number;
  livePattern: LivePatternReadout | null;
  nowMs: number;
}): TradeCycleState {
  const { key, assetName, expirySeconds, mode, currentPrice, latestCandleTime, livePattern, nowMs } = params;
  const existing = canonicalCycles.get(key);
  const baseState =
    existing?.state ?? createInitialTradeCycle(assetName, expirySeconds, nowMs, mode);

  const res = advanceTradeCycle({
    state: baseState,
    asset: assetName,
    expirySeconds,
    mode,
    currentPrice,
    latestCandleTime,
    livePattern,
    nowMs,
  });

  if (canonicalCycles.size >= 160 && !existing) {
    const oldest = canonicalCycles.keys().next().value;
    if (oldest) canonicalCycles.delete(oldest);
  }
  canonicalCycles.set(key, { state: res.nextState, updatedAt: nowMs });
  return res.nextState;
}

/**
 * Pure helper for unit tests & client synchronization: derives local server-aligned clock offset.
 */
export function computeServerClockOffset(serverNowMs: number, clientNowMs: number): number {
  if (!Number.isFinite(serverNowMs) || serverNowMs <= 0) return 0;
  return serverNowMs - clientNowMs;
}

/**
 * Authoritative single-source-of-truth snapshot for 100+ simultaneous mobile/desktop devices.
 * Cached + single-flight coalesced every 900ms so zero server overload or cross-device signal drift occurs.
 */
export async function getCanonicalSyncSnapshot(
  symbol: string,
  timeframe: Timeframe,
  expirySeconds: number,
  filterOrOtcOnly: boolean | MarketFilterMode = 'all'
): Promise<CanonicalSyncSnapshot> {
  const marketFilter: MarketFilterMode =
    typeof filterOrOtcOnly === 'boolean'
      ? filterOrOtcOnly
        ? 'otc'
        : 'all'
      : filterOrOtcOnly;
  const cacheKey = `${symbol}:${timeframe}:${expirySeconds}:${marketFilter}`;
  const now = Date.now();
  const cached = syncCache.get(cacheKey);
  if (cached && now - cached.fetchedAt < SYNC_CACHE_TTL_MS) {
    return {
      ...cached.snapshot,
      serverNowMs: Date.now(),
    };
  }

  let pending = syncInFlight.get(cacheKey);
  if (!pending) {
    pending = (async (): Promise<CanonicalSyncSnapshot> => {
      const serverNowMs = Date.now();
      const asset = getAssetBySymbol(symbol);

      const [candlesRes, mtfBundle, marketIntelligence, radarSnapshot] = await Promise.all([
        fetchMarketCandlesData(symbol, timeframe, 220),
        fetchServerMultiTimeframeBundle(symbol).catch(() => null),
        getFastCachedIntelligence(symbol),
        getBackendOtcRadarSnapshot(timeframe, expirySeconds, marketFilter).catch(() => ({
          updatedAt: serverNowMs,
          otcCount: 0,
          forexCount: 0,
          totalScanned: 0,
          items: [] as PairRadarItem[],
        })),
      ]);

      const marketStatus = getMarketSessionStatus(
        symbol,
        serverNowMs,
        getUpstreamQuoteAgeMs(symbol)
      );

      let candles = candlesRes.candles;
      if (marketStatus.isOpen && isOtcSymbol(symbol) && candles.length > 0) {
        candles = generateSubSecondOtcTick(candles, symbol, serverNowMs, timeframe).candles;
      }

      const tech = computeTechnicalSummary(candles);
      const mtfMatrix = mtfBundle ? analyzeMultiTimeframeMatrix(mtfBundle) : null;
      const htfTrend =
        mtfMatrix && mtfMatrix.macroBias !== 'SIDEWAYS'
          ? mtfMatrix.macroBias
          : mtfBundle && mtfBundle['1h'].length >= 10
            ? computeTechnicalSummary(mtfBundle['1h']).trend
            : tech.trend;

      const cycleMode: 'binary' | 'forex' = marketFilter === 'forex' ? 'forex' : 'binary';
      const effectiveHorizonSec =
        cycleMode === 'forex' ? timeframeToSeconds(timeframe) : expirySeconds;
      const session = getGlobalMarketSession(serverNowMs, symbol);

      const livePattern = marketStatus.isOpen
        ? evaluateLivePattern(
            tech,
            asset.displayName,
            timeframe,
            [],
            effectiveHorizonSec,
            [],
            candles,
            htfTrend,
            mtfMatrix,
            marketIntelligence,
            serverNowMs,
            session
          )
        : null;

      const latestCandleTime = candles[candles.length - 1]?.time ?? 0;
      const cycleKey = `${symbol}:${timeframe}:${effectiveHorizonSec}:${cycleMode}`;
      const tradeCycle = marketStatus.isOpen
        ? getOrAdvanceCanonicalCycle({
            key: cycleKey,
            assetName: asset.displayName,
            expirySeconds: effectiveHorizonSec,
            mode: cycleMode,
            currentPrice: tech.currentPrice,
            latestCandleTime,
            livePattern,
            nowMs: serverNowMs,
          })
        : createInitialTradeCycle(asset.displayName, effectiveHorizonSec, serverNowMs, cycleMode);

      const snapshot: CanonicalSyncSnapshot = {
        serverNowMs,
        symbol,
        timeframe,
        expirySeconds,
        marketFilter,
        otcOnly: marketFilter === 'otc',
        source: candlesRes.source,
        marketStatus,
        session,
        currentPrice: tech.currentPrice,
        candles,
        mtfMatrix,
        marketIntelligence,
        livePattern,
        tradeCycle,
        radarItems: radarSnapshot.items,
        radarUpdatedAt: radarSnapshot.updatedAt,
        radarOtcCount: radarSnapshot.otcCount,
        radarForexCount: radarSnapshot.forexCount,
      };

      if (syncCache.size >= 160) {
        const oldest = syncCache.keys().next().value;
        if (oldest) syncCache.delete(oldest);
      }
      syncCache.set(cacheKey, { fetchedAt: Date.now(), snapshot });
      return snapshot;
    })().finally(() => {
      syncInFlight.delete(cacheKey);
    });
    syncInFlight.set(cacheKey, pending);
  }

  return pending;
}
