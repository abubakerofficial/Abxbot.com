import { getAssetBySymbol } from '../data/assets.ts';
import type {
  Candle,
  CurrencyStrengthSnapshot,
  MarketIntelligenceReport,
  MarketSessionStatus,
  SpreadGuardStatus,
  Timeframe,
} from '../types/trading.ts';
import { computeTechnicalSummary } from './indicators.ts';
import {
  computeCurrencyStrengthAndSmt,
  evaluateSpreadGuard,
} from './institutionalEngine.ts';
import {
  fetchMarketCandlesData,
  fetchServerMultiTimeframeBundle,
  getLatestSwissquoteQuote,
  getUpstreamQuoteAgeMs,
} from './marketFeed.ts';
import { getMarketSessionStatus } from './marketHours.ts';
import { fetchLiveMarketIntelligence } from './marketIntelligence.ts';
import { getGlobalMarketSession, type GlobalSessionContext } from './marketSessions.ts';
import { assessFeedAndPairQuality } from './otcQualityGuard.ts';
import {
  evaluateOtcLearningGuard,
  type OtcSelfCorrectionState,
} from './otcSelfCorrect.ts';
import { getSharedOtcLearningState } from './serverOtcLearning.ts';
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
  spreadGuard: SpreadGuardStatus | null;
  csmSmt: CurrencyStrengthSnapshot | null;
  livePattern: LivePatternReadout | null;
  tradeCycle: TradeCycleState;
  radarItems: PairRadarItem[];
  radarUpdatedAt: number;
  radarOtcCount: number;
  radarForexCount: number;
  otcLearning?: OtcSelfCorrectionState;
}

interface CycleEntry {
  state: TradeCycleState;
  updatedAt: number;
}

const canonicalCycles = new Map<string, CycleEntry>();
const syncCache = new Map<string, { fetchedAt: number; snapshot: CanonicalSyncSnapshot }>();
const syncInFlight = new Map<string, Promise<CanonicalSyncSnapshot>>();
const intelSlowCache = new Map<string, { fetchedAt: number; report: MarketIntelligenceReport }>();

const SYNC_CACHE_TTL_MS = 1000;
const SYNC_STALE_MAX_MS = 20_000;
const INTEL_SLOW_TTL_MS = 25_000;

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
  if (cached) {
    const cacheAge = now - cached.fetchedAt;
    if (cacheAge < SYNC_CACHE_TTL_MS) {
      return {
        ...cached.snapshot,
        serverNowMs: now,
      };
    }
    if (cacheAge < SYNC_STALE_MAX_MS) {
      // Stale-while-revalidate: instant <5ms response for 100-1000+ concurrent phones
      if (!syncInFlight.has(cacheKey)) {
        void refreshCanonicalSyncSnapshot(
          symbol,
          timeframe,
          expirySeconds,
          marketFilter,
          cacheKey
        ).catch(() => undefined);
      }
      return {
        ...cached.snapshot,
        serverNowMs: now,
      };
    }
  }

  return refreshCanonicalSyncSnapshot(symbol, timeframe, expirySeconds, marketFilter, cacheKey);
}

async function refreshCanonicalSyncSnapshot(
  symbol: string,
  timeframe: Timeframe,
  expirySeconds: number,
  marketFilter: MarketFilterMode,
  cacheKey: string
): Promise<CanonicalSyncSnapshot> {
  let pending = syncInFlight.get(cacheKey);
  if (!pending) {
    pending = (async (): Promise<CanonicalSyncSnapshot> => {
      const serverNowMs = Date.now();
      const asset = getAssetBySymbol(symbol);
      const isOtcIsolated = marketFilter === 'otc' || isOtcSymbol(symbol);

      const [
        candlesRes,
        mtfBundle,
        marketIntelligence,
        radarSnapshot,
        eurC,
        gbpC,
        jpyC,
        xauC,
        btcC,
      ] = await Promise.all([
        fetchMarketCandlesData(symbol, timeframe, 220),
        isOtcIsolated
          ? Promise.resolve(null)
          : fetchServerMultiTimeframeBundle(symbol).catch(() => null),
        isOtcIsolated ? Promise.resolve(null) : getFastCachedIntelligence(symbol),
        getBackendOtcRadarSnapshot(timeframe, expirySeconds, marketFilter).catch(() => ({
          updatedAt: serverNowMs,
          otcCount: 0,
          forexCount: 0,
          totalScanned: 0,
          items: [] as PairRadarItem[],
        })),
        isOtcIsolated ? Promise.resolve(null) : fetchMarketCandlesData('EURUSDT', '15m', 28).catch(() => null),
        isOtcIsolated ? Promise.resolve(null) : fetchMarketCandlesData('GBPUSDT', '15m', 28).catch(() => null),
        isOtcIsolated ? Promise.resolve(null) : fetchMarketCandlesData('USDJPY', '15m', 28).catch(() => null),
        isOtcIsolated ? Promise.resolve(null) : fetchMarketCandlesData('PAXGUSDT', '15m', 28).catch(() => null),
        isOtcIsolated ? Promise.resolve(null) : fetchMarketCandlesData('BTCUSDT', '15m', 28).catch(() => null),
      ]);

      const candles = candlesRes.candles;
      const marketStatus = getMarketSessionStatus(
        symbol,
        serverNowMs,
        getUpstreamQuoteAgeMs(symbol),
        { hasData: candles.length >= 10 }
      );

      // Keep OTC technical indicators, pattern detection, and trade cycle anchored strictly
      // to real fetched candles (never synthetic sine-wave ticks that trigger false reversals).
      const tech = computeTechnicalSummary(candles);
      const mtfMatrix = !isOtcIsolated && mtfBundle ? analyzeMultiTimeframeMatrix(mtfBundle) : null;
      const htfTrend = isOtcIsolated
        ? tech.trend
        : mtfMatrix && mtfMatrix.macroBias !== 'SIDEWAYS'
          ? mtfMatrix.macroBias
          : mtfBundle && mtfBundle['1h'].length >= 10
            ? computeTechnicalSummary(mtfBundle['1h']).trend
            : tech.trend;

      const cycleMode: 'binary' | 'forex' = marketFilter === 'forex' ? 'forex' : 'binary';
      const effectiveHorizonSec =
        cycleMode === 'forex' ? timeframeToSeconds(timeframe) : expirySeconds;
      const expiryMatchedTf: Timeframe =
        effectiveHorizonSec >= 3600
          ? '1h'
          : effectiveHorizonSec >= 900
            ? '15m'
            : effectiveHorizonSec >= 600
              ? '10m'
              : effectiveHorizonSec >= 300
                ? '5m'
                : effectiveHorizonSec >= 120
                  ? '2m'
                  : '1m';
      const mtfBundleKey = expiryMatchedTf === '10m' ? '5m' : expiryMatchedTf;
      const analysisCandles =
        cycleMode !== 'forex' &&
        timeframe !== expiryMatchedTf &&
        mtfBundle?.[mtfBundleKey] &&
        mtfBundle[mtfBundleKey]!.length >= 16
          ? mtfBundle[mtfBundleKey]!
          : candles;
      const analysisTf: Timeframe = analysisCandles === candles ? timeframe : expiryMatchedTf;
      const analysisTechnical =
        analysisCandles === candles ? tech : computeTechnicalSummary(analysisCandles);
      const lowerTfCandles =
        mtfBundle?.['1m'] && mtfBundle['1m']!.length >= 3
          ? mtfBundle['1m']!
          : timeframe === '1m'
            ? candles
            : undefined;

      const session = getGlobalMarketSession(serverNowMs, symbol);

      const hasHighImpactNews = Boolean(
        marketIntelligence?.newsEvents?.some((ev) => ev.impact === 'HIGH')
      );
      const sqQuote = !isOtcIsolated ? getLatestSwissquoteQuote(symbol) : null;
      const spreadGuard = !isOtcIsolated
        ? evaluateSpreadGuard(symbol, sqQuote?.bid ?? null, sqQuote?.ask ?? null, hasHighImpactNews)
        : null;
      const csmSmt = !isOtcIsolated
        ? computeCurrencyStrengthAndSmt({
            candlesBySymbol: {
              EURUSDT: eurC?.candles ?? [],
              GBPUSDT: gbpC?.candles ?? [],
              USDJPY: jpyC?.candles ?? [],
              PAXGUSDT: xauC?.candles ?? [],
              BTCUSDT: btcC?.candles ?? [],
            },
            nowMs: serverNowMs,
          })
        : null;

      const rawLivePattern = marketStatus.isOpen
        ? evaluateLivePattern(
            analysisTechnical,
            asset.displayName,
            analysisTf,
            [],
            effectiveHorizonSec,
            [],
            analysisCandles,
            htfTrend,
            mtfMatrix,
            marketIntelligence,
            serverNowMs,
            session,
            {
              operatingMode: isOtcIsolated ? 'otc' : 'forex',
              spreadGuard,
              csmSmt,
              lowerTfCandles,
            }
          )
        : null;

      const feedQuality = assessFeedAndPairQuality({
        symbol,
        source: candlesRes.source,
        candles: analysisCandles,
        confidence: rawLivePattern?.confidence,
      });

      const sharedOtcLearning = isOtcIsolated ? getSharedOtcLearningState() : null;
      const otcGuard =
        isOtcIsolated && rawLivePattern && rawLivePattern.confirmed && rawLivePattern.direction !== 'SKIP'
          ? evaluateOtcLearningGuard(
              sharedOtcLearning,
              symbol,
              rawLivePattern.patternName,
              rawLivePattern.confidence,
              serverNowMs
            )
          : null;

      const livePattern =
        rawLivePattern && !feedQuality.tradable
          ? {
              ...rawLivePattern,
              direction: 'SKIP' as const,
              confirmed: false,
              tradeVerdictStatus: 'WRONG_TRADE' as const,
              confidence: Math.min(
                rawLivePattern.confidence,
                feedQuality.reasonCode === 'SIMULATED_FEED' ? 35 : 55
              ),
              preAlert: undefined,
              reasonEn: feedQuality.reasonEn,
              reasonUr: feedQuality.reasonUr,
              explanationEn: feedQuality.reasonEn,
              explanationUr: feedQuality.reasonUr,
            }
          : rawLivePattern && otcGuard && !otcGuard.allowed
            ? {
                ...rawLivePattern,
                direction: 'SKIP' as const,
                confirmed: false,
                tradeVerdictStatus: 'WRONG_TRADE' as const,
                confidence: otcGuard.effectiveConfidence,
                preAlert: undefined,
                reasonEn: otcGuard.reasonEn,
                reasonUr: otcGuard.reasonUr,
                explanationEn: otcGuard.reasonEn,
                explanationUr: otcGuard.reasonUr,
              }
            : rawLivePattern;

      const latestCandleTime = analysisCandles[analysisCandles.length - 1]?.time ?? candles[candles.length - 1]?.time ?? 0;
      const cycleKey = `${symbol}:${timeframe}:${effectiveHorizonSec}:${cycleMode}`;
      const tradeCycle =
        marketStatus.isOpen && feedQuality.tradable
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
        marketIntelligence: isOtcIsolated ? null : marketIntelligence,
        spreadGuard,
        csmSmt,
        livePattern,
        tradeCycle,
        radarItems: radarSnapshot.items,
        radarUpdatedAt: radarSnapshot.updatedAt,
        radarOtcCount: radarSnapshot.otcCount,
        radarForexCount: radarSnapshot.forexCount,
        otcLearning: sharedOtcLearning ?? undefined,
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
