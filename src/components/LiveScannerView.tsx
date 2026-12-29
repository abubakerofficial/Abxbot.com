import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  Globe,
  Lock,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { ASSET_CATEGORIES, QUOTEX_ASSETS } from '../data/assets';
import type {
  AssetPair,
  Candle,
  CurrencyStrengthSnapshot,
  Language,
  MarketIntelligenceReport,
  MarketSessionStatus,
  MultiHorizonReport,
  SpreadGuardStatus,
  TechnicalSummary,
  Timeframe,
  TradeDirection,
  TradeRecord,
} from '../types/trading';
import { t } from '../utils/i18n';
import { formatPrice, formatSignedCurrency } from '../utils/indicators';
import { computeSmartForexPipPlan } from '../utils/forexRiskEngine';
import { computeDynamicForexLotSize } from '../utils/institutionalEngine';
import { assessFeedAndPairQuality, isRemovedPairSymbol } from '../utils/otcQualityGuard';
import type { OtcLessonEntry } from '../utils/otcSelfCorrect';
import {
  filterRadarItemsByMode,
  isForexSymbol,
  isOtcSymbol,
  type MarketFilterMode,
  type PairRadarItem,
} from '../utils/pairRadar';
import type { LivePatternReadout } from '../utils/patternEngine';
import { timeframeToSeconds } from '../utils/patternEngine';
import {
  REGION_SELECTOR_OPTIONS,
  filterRadarItemsForRegion,
  isSymbolAllowedInRegion,
  resolveRegionProfile,
  type RegionCode,
  type RegionProfile,
} from '../utils/regionFilter';
import { buildChartBlueprint } from '../utils/chartBlueprint';
import { updateLockedBlueprint, type LockedBlueprintState } from '../utils/chartBlueprintLock';
import { estimateMarginRequiredUsd } from '../utils/forexTradeGuide';
import { evaluateNewsReactionStatus } from '../utils/goldNewsEngine';
import { getGlobalMarketSession } from '../utils/marketSessions';
import { CandlestickChart, type ChartFeedTelemetry, type LiveQuoteSnapshot } from './CandlestickChart';

export interface PlaceTradeOrderOptions {
  tradeMode?: 'binary' | 'forex';
  stopLoss?: number;
  takeProfit?: number;
  lotSize?: number;
  patternName?: string;
}

interface LiveScannerViewProps {
  asset: AssetPair;
  onSelectAsset: (symbol: string) => void;
  timeframe: Timeframe;
  onSelectTimeframe: (tf: Timeframe) => void;
  expirySeconds: number;
  onSelectExpiry: (seconds: number) => void;
  candles: Candle[];
  htfTrend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
  radarItems: PairRadarItem[];
  livePattern: LivePatternReadout | null;
  marketIntelligence?: MarketIntelligenceReport | null;
  spreadGuard?: SpreadGuardStatus | null;
  csmSmt?: CurrencyStrengthSnapshot | null;
  marketStatus?: MarketSessionStatus;
  feedSource: 'live' | 'simulated';
  isLoadingCandles: boolean;
  technical: TechnicalSummary;
  trades: TradeRecord[];
  activeTrade: TradeRecord | null;
  lastSettledTrade: TradeRecord | null;
  nowMs: number;
  currentPrice?: number;
  liveQuoteRef?: React.RefObject<LiveQuoteSnapshot | null>;
  onPlaceTrade: (
    direction: TradeDirection,
    stake: number,
    expirySeconds: number,
    options?: PlaceTradeOrderOptions
  ) => void;
  onManualSettle: (tradeId: string, outcome: 'PROFIT' | 'LOSS') => void;
  otcOnlyMode: boolean;
  marketFilter?: MarketFilterMode;
  pcWindowMode?: boolean;
  lang: Language;
  multiHorizon?: MultiHorizonReport | null;
  feedTelemetry?: ChartFeedTelemetry | null;
  otcLesson?: OtcLessonEntry | null;
  otcLearningSummary?: {
    totalWins: number;
    totalLosses: number;
    activeGuards: number;
    activeCooldowns: number;
    maxLevel: 0 | 1 | 2 | 3;
    updatedAt: number;
  } | null;
  onOpenNewsAlerts?: () => void;
  onOpenQuotexScan?: () => void;
  regionCode?: RegionCode;
  regionProfile?: RegionProfile;
  regionOverride?: 'AUTO' | RegionCode;
  geoSource?: 'header' | 'ip_api' | 'timezone' | 'private' | 'unknown';
  geoCity?: string | null;
  onChangeRegion?: (region: 'AUTO' | RegionCode) => void;
  onRefreshGeo?: () => void;
}

const BINARY_TIMEFRAMES: Timeframe[] = ['1m', '2m', '5m'];
const FOREX_TIMEFRAMES: Timeframe[] = ['1m', '5m', '10m', '15m', '30m', '1h', '2h', '4h', '1d'];
const EXPIRY_OPTIONS = [
  { label: '5s', seconds: 5 },
  { label: '10s', seconds: 10 },
  { label: '30s', seconds: 30 },
  { label: '1m', seconds: 60 },
  { label: '2m', seconds: 120 },
  { label: '5m', seconds: 300 },
];
const STAKE_PRESETS = [10, 25, 50, 100];
const FOREX_LOT_PRESETS = [0.01, 0.05, 0.1, 0.5, 1.0];
const FOREX_FEATURED_QUICK_MARKETS = [
  { symbol: 'PAXGUSDT', label: 'XAU/USD Gold' },
  { symbol: 'BTCUSDT_LIVE', label: 'BTC/USDT' },
  { symbol: 'BTCUSDT', label: 'BTC/USD' },
  { symbol: 'XAGUSD', label: 'XAG/USD Silver' },
  { symbol: 'EURUSDT', label: 'EUR/USD' },
  { symbol: 'GBPUSDT', label: 'GBP/USD' },
  { symbol: 'USDJPY', label: 'USD/JPY' },
];
const OTC_FEATURED_QUICK_MARKETS = [
  { symbol: 'CADJPY_OTC', label: 'CAD/JPY (OTC) 92%' },
  { symbol: 'USDCAD_OTC', label: 'USD/CAD (OTC) 92%' },
  { symbol: 'USDCHF_OTC', label: 'USD/CHF (OTC) 92%' },
  { symbol: 'USDJPY_OTC', label: 'USD/JPY (OTC) 92%' },
  { symbol: 'EURJPY_OTC', label: 'EUR/JPY (OTC) 90%' },
  { symbol: 'GBPAUD_OTC', label: 'GBP/AUD (OTC) 88%' },
  { symbol: 'AUDUSD_OTC', label: 'AUD/USD (OTC) 87%' },
  { symbol: 'GBPUSD_OTC', label: 'GBP/USD (OTC) 84%' },
];
const FOREX_MAJOR_SYMBOLS = new Set([
  'EURUSDT',
  'GBPUSDT',
  'USDJPY',
  'USDCHF',
  'AUDUSDT',
  'USDCAD',
  'NZDUSD',
]);
const FOREX_GOLD_BTC_SYMBOLS = new Set([
  'PAXGUSDT',
  'XAGUSD',
  'USCRUDE',
  'UKBRENT',
  'BTCUSDT_LIVE',
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
]);

export const LiveScannerView: React.FC<LiveScannerViewProps> = ({
  asset,
  onSelectAsset,
  timeframe,
  onSelectTimeframe,
  expirySeconds,
  onSelectExpiry,
  candles,
  htfTrend,
  radarItems,
  livePattern,
  marketIntelligence,
  spreadGuard,
  csmSmt,
  marketStatus,
  feedSource,
  isLoadingCandles,
  technical,
  trades,
  activeTrade,
  lastSettledTrade,
  nowMs,
  currentPrice,
  liveQuoteRef,
  onPlaceTrade,
  onManualSettle,
  otcOnlyMode,
  marketFilter,
  pcWindowMode = true,
  lang,
  multiHorizon,
  feedTelemetry,
  otcLesson,
  otcLearningSummary,
  onOpenNewsAlerts,
  regionCode = 'GLOBAL',
  regionProfile,
  regionOverride = 'AUTO',
  geoSource = 'unknown',
  geoCity = null,
  onChangeRegion,
  onRefreshGeo,
}) => {
  const [showEMA, setShowEMA] = useState(true);
  const [showBollinger, setShowBollinger] = useState(true);
  const [showMT5Map, setShowMT5Map] = useState(true);
  const [showAllStrategies, setShowAllStrategies] = useState(false);
  const [stake, setStake] = useState<number>(50);
  const [lotSize, setLotSize] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('ab_bot_fx_lot_size'));
      return Number.isFinite(saved) && saved >= 0.01 && saved <= 50 ? saved : 0.01;
    } catch {
      return 0.01;
    }
  });
  const [accountBalanceUsd, setAccountBalanceUsd] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('ab_bot_fx_balance_usd'));
      return Number.isFinite(saved) && saved >= 50 ? saved : 1000;
    } catch {
      return 1000;
    }
  });
  const [maxRiskPct, setMaxRiskPct] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('ab_bot_fx_risk_pct'));
      return Number.isFinite(saved) && saved >= 0.25 && saved <= 3 ? saved : 1.0;
    } catch {
      return 1.0;
    }
  });
  const [pairSearch, setPairSearch] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem('ab_bot_fx_lot_size', String(lotSize));
    } catch {
      // ignore storage errors
    }
  }, [lotSize]);

  useEffect(() => {
    try {
      localStorage.setItem('ab_bot_fx_balance_usd', String(accountBalanceUsd));
    } catch {
      // ignore storage errors
    }
  }, [accountBalanceUsd]);

  useEffect(() => {
    try {
      localStorage.setItem('ab_bot_fx_risk_pct', String(maxRiskPct));
    } catch {
      // ignore storage errors
    }
  }, [maxRiskPct]);
  const [radarFilter, setRadarFilter] = useState<
    'all' | 'otc' | 'crypto-otc' | 'forex' | 'forex-gold-btc' | 'forex-majors' | 'forex-crosses'
  >('otc');
  const [selectedIctId, setSelectedIctId] = useState<string | null>(null);

  const effectiveFilter: MarketFilterMode = marketFilter ?? (otcOnlyMode ? 'otc' : 'all');
  const isForexMode = effectiveFilter === 'forex';
  const displayedTimeframes = isForexMode ? FOREX_TIMEFRAMES : BINARY_TIMEFRAMES;

  useEffect(() => {
    if (effectiveFilter === 'forex') {
      setRadarFilter((prev) =>
        prev === 'forex' ||
        prev === 'forex-gold-btc' ||
        prev === 'forex-majors' ||
        prev === 'forex-crosses'
          ? prev
          : 'forex'
      );
    } else if (effectiveFilter === 'otc') {
      setRadarFilter((prev) => (prev === 'otc' || prev === 'crypto-otc' ? prev : 'otc'));
    } else {
      setRadarFilter((prev) =>
        prev === 'forex-gold-btc' || prev === 'forex-majors' || prev === 'forex-crosses'
          ? 'forex'
          : prev
      );
    }
  }, [effectiveFilter]);

  const effectiveRadarFilter =
    effectiveFilter === 'forex'
      ? radarFilter === 'forex-gold-btc' ||
        radarFilter === 'forex-majors' ||
        radarFilter === 'forex-crosses'
        ? radarFilter
        : 'forex'
      : effectiveFilter === 'otc'
        ? 'otc'
        : radarFilter === 'crypto-otc'
          ? 'otc'
          : radarFilter;

  const isMarketClosed = Boolean(marketStatus && !marketStatus.isOpen);

  const feedQuality = useMemo(
    () =>
      assessFeedAndPairQuality({
        symbol: asset.symbol,
        source: feedSource,
        candles,
        confidence: livePattern?.confidence,
      }),
    [asset.symbol, feedSource, candles, livePattern?.confidence]
  );

  const activeRegionProfile = useMemo(
    () => regionProfile ?? resolveRegionProfile(regionCode),
    [regionProfile, regionCode]
  );

  const lockedForexCount = useMemo(() => {
    if (effectiveFilter !== 'forex') return 0;
    return QUOTEX_ASSETS.filter(
      (item) =>
        item.symbol !== 'BTCXAU' &&
        !isRemovedPairSymbol(item.symbol) &&
        isForexSymbol(item.symbol) &&
        !isSymbolAllowedInRegion(item.symbol, regionCode)
    ).length;
  }, [effectiveFilter, regionCode]);

  const baseAssets = useMemo(() => {
    const clean = QUOTEX_ASSETS.filter(
      (item) => item.symbol !== 'BTCXAU' && item.symbol !== 'BTCXAU_OTC' && !isRemovedPairSymbol(item.symbol)
    );
    if (effectiveFilter === 'otc') {
      return clean.filter((item) => isOtcSymbol(item.symbol));
    }
    if (effectiveFilter === 'forex') {
      return clean.filter(
        (item) => isForexSymbol(item.symbol) && isSymbolAllowedInRegion(item.symbol, regionCode)
      );
    }
    return clean;
  }, [effectiveFilter, regionCode]);

  const poolRadar = useMemo(() => {
    const byMode = filterRadarItemsByMode(radarItems, effectiveFilter);
    return effectiveFilter === 'forex'
      ? filterRadarItemsForRegion(byMode, regionCode)
      : byMode;
  }, [radarItems, effectiveFilter, regionCode]);

  const visibleRadarItems = useMemo(() => {
    const filtered =
      effectiveRadarFilter === 'otc'
        ? poolRadar.filter((item) => item.isOtc || item.symbol.includes('_OTC'))
          : effectiveRadarFilter === 'forex'
            ? poolRadar.filter((item) => item.isForex || isForexSymbol(item.symbol))
            : effectiveRadarFilter === 'forex-gold-btc'
              ? poolRadar.filter((item) => FOREX_GOLD_BTC_SYMBOLS.has(item.symbol))
              : effectiveRadarFilter === 'forex-majors'
                ? poolRadar.filter((item) => FOREX_MAJOR_SYMBOLS.has(item.symbol))
                : effectiveRadarFilter === 'forex-crosses'
                  ? poolRadar.filter(
                      (item) =>
                        (item.isForex || isForexSymbol(item.symbol)) &&
                        !FOREX_MAJOR_SYMBOLS.has(item.symbol) &&
                        !FOREX_GOLD_BTC_SYMBOLS.has(item.symbol)
                    )
                  : poolRadar;
    return (filtered.length > 0 ? filtered : poolRadar).slice(0, 64);
  }, [poolRadar, effectiveRadarFilter]);

  const otcReadyCount = useMemo(
    () =>
      poolRadar.filter(
        (item) => (item.isOtc || item.symbol.includes('_OTC')) && item.confirmed && item.direction !== 'SKIP'
      ).length,
    [poolRadar]
  );

  const forexReadyCount = useMemo(
    () =>
      poolRadar.filter(
        (item) => (item.isForex || isForexSymbol(item.symbol)) && item.confirmed && item.direction !== 'SKIP'
      ).length,
    [poolRadar]
  );

  const filteredAssets = useMemo(() => {
    const q = pairSearch.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!q) return baseAssets;
    const matches = baseAssets.filter((item) => {
      const hay = `${item.displayName} ${item.symbol} ${item.category}`
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      return hay.includes(q);
    });
    const assetAllowed =
      effectiveFilter === 'all' ||
      (effectiveFilter === 'otc' && isOtcSymbol(asset.symbol)) ||
      (effectiveFilter === 'forex' && isForexSymbol(asset.symbol));
    if (!matches.some((m) => m.symbol === asset.symbol) && assetAllowed) {
      return [asset, ...matches];
    }
    return matches;
  }, [pairSearch, asset, baseAssets, effectiveFilter]);

  const primaryPattern = technical.patterns[0];
  const livePrice =
    typeof currentPrice === 'number' && currentPrice > 0
      ? currentPrice
      : technical.currentPrice;

  const activeSession = useMemo(
    () => livePattern?.sessionContext ?? getGlobalMarketSession(nowMs, asset.symbol),
    [livePattern?.sessionContext, nowMs, asset.symbol]
  );

  const lockedBlueprintRef = useRef<LockedBlueprintState | null>(null);
  const [blueprintRefreshNonce, setBlueprintRefreshNonce] = useState(0);

  const rawChartBlueprint = useMemo(
    () =>
      candles.length >= 6
        ? buildChartBlueprint({
            candles,
            asset,
            timeframe,
            session: activeSession,
            currentPrice: livePrice,
            signalDirection: livePattern?.direction ?? null,
            signalConfirmed: Boolean(livePattern?.confirmed),
            atr14: technical.atr14,
            lotSize,
            supportLevel: technical.supportLevel,
            resistanceLevel: technical.resistanceLevel,
            preferredBias:
              livePattern?.ictSuite?.biasVerdict === 'STRONG_BUY' ||
              livePattern?.ictSuite?.biasVerdict === 'LEAN_BUY'
                ? 'UP'
                : livePattern?.ictSuite?.biasVerdict === 'STRONG_SELL' ||
                    livePattern?.ictSuite?.biasVerdict === 'LEAN_SELL'
                  ? 'DOWN'
                  : null,
          })
        : null,
    [
      candles,
      asset,
      timeframe,
      activeSession,
      livePrice,
      livePattern?.direction,
      livePattern?.confirmed,
      technical.atr14,
      lotSize,
      technical.supportLevel,
      technical.resistanceLevel,
      livePattern?.ictSuite?.biasVerdict,
    ]
  );

  const lastRefreshNonceRef = useRef(0);
  const lockedBlueprintState = useMemo(() => {
    const forceRefresh = blueprintRefreshNonce !== lastRefreshNonceRef.current;
    if (forceRefresh) lastRefreshNonceRef.current = blueprintRefreshNonce;
    const next = updateLockedBlueprint({
      previous: lockedBlueprintRef.current,
      candidate: rawChartBlueprint,
      symbol: asset.symbol,
      timeframe,
      modeKey: isForexMode ? 'forex' : 'otc',
      currentPrice: livePrice,
      hasActiveTrade: Boolean(activeTrade),
      forceRefresh,
      nowMs,
    });
    lockedBlueprintRef.current = next;
    return next;
  }, [rawChartBlueprint, asset.symbol, timeframe, isForexMode, livePrice, activeTrade, blueprintRefreshNonce, nowMs]);

  const chartBlueprint = lockedBlueprintState?.blueprint ?? null;

  const newsReaction = useMemo(
    () =>
      evaluateNewsReactionStatus({
        newsTarget: (marketIntelligence ?? livePattern?.marketIntelligence)?.newsTarget,
        candles,
        liveDirection: livePattern?.direction ?? null,
      }),
    [marketIntelligence, livePattern?.marketIntelligence, candles, livePattern?.direction]
  );
  const remainingSec = activeTrade
    ? Math.min(
        activeTrade.expirySeconds,
        Math.max(0, Math.ceil((activeTrade.expiryTime - nowMs) / 1000))
      )
    : 0;
  const activeIsTie = Boolean(activeTrade && livePrice === activeTrade.entryPrice);
  const activeIsProfit = Boolean(
    activeTrade &&
      !activeIsTie &&
      ((activeTrade.direction === 'UP' && livePrice > activeTrade.entryPrice) ||
        (activeTrade.direction === 'DOWN' && livePrice < activeTrade.entryPrice))
  );

  return (
    <div className="space-y-1.5 sm:space-y-4">
      {/* Compact Searchable Quotex Asset & Timeframe Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-1.5 sm:gap-3">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-1.5 sm:gap-2 w-full lg:w-auto">
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            <div className="relative min-w-0">
              <Search className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400 pointer-events-none absolute left-2 sm:left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={pairSearch}
                onChange={(e) => {
                  const val = e.target.value;
                  setPairSearch(val);
                  const clean = val.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
                  if (clean.length >= 3) {
                    const directHit = baseAssets.find((item) =>
                      `${item.displayName} ${item.symbol}`
                        .toLowerCase()
                        .replace(/[^a-z0-9]/g, '')
                        .includes(clean)
                    );
                    if (directHit && directHit.symbol !== asset.symbol) {
                      onSelectAsset(directHit.symbol);
                    }
                  }
                }}
                aria-label="Search Quotex pairs"
                placeholder={
                  effectiveFilter === 'otc'
                    ? lang === 'ur'
                      ? 'OTC تلاش کریں...'
                      : 'Search OTC pairs...'
                    : effectiveFilter === 'forex'
                      ? lang === 'ur'
                        ? 'گولڈ، بی ٹی سی، فوریکس...'
                        : 'Search BTC/USDT, Gold...'
                      : lang === 'ur'
                        ? 'پیئر تلاش کریں...'
                        : 'Search BTC/USDT, Gold...'
                }
                className="h-8 sm:h-9 w-full sm:w-52 pl-7 sm:pl-8 pr-2 sm:pr-2.5 bg-[#111827] border border-slate-700/80 rounded-md sm:rounded-lg text-[11px] sm:text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <label className="sr-only" htmlFor="asset-select">
              Select Quotex Asset Pair
            </label>
            <select
              id="asset-select"
              value={asset.symbol}
              onChange={(e) => onSelectAsset(e.target.value)}
              className="h-8 sm:h-9 w-full sm:w-auto sm:max-w-[230px] px-2 sm:px-3 bg-[#111827] border border-slate-700/80 rounded-md sm:rounded-lg text-[11px] sm:text-sm font-semibold text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer min-w-0"
            >
              {ASSET_CATEGORIES.map((category) => {
                const items = filteredAssets.filter((a) => a.category === category);
                if (items.length === 0) return null;
                const groupLabel =
                  isForexMode && category === 'Crypto'
                    ? 'Bitcoin & Crypto (Forex)'
                    : category;
                return (
                  <optgroup key={category} label={groupLabel} className="bg-[#0B0F17] text-slate-400">
                    {items.map((item) => (
                      <option key={item.symbol} value={item.symbol} className="bg-[#111827] text-slate-100">
                        {item.displayName} ({Math.round(item.payout * 100)}%)
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>

          <div
            role="group"
            aria-label="Chart timeframe"
            className="grid grid-cols-7 sm:inline-flex items-center gap-0.5 p-0.5 bg-[#111827] border border-slate-800 rounded-md sm:rounded-lg w-full sm:w-auto"
          >
            {displayedTimeframes.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onSelectTimeframe(tf)}
                className={`px-1 sm:px-2 py-0.5 sm:py-1.5 min-h-[24px] sm:min-h-0 text-[10px] sm:text-xs font-mono font-medium rounded sm:rounded-md transition-colors cursor-pointer whitespace-nowrap text-center ${
                  timeframe === tf
                    ? isForexMode
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <div className={`${pcWindowMode ? 'flex items-center justify-between sm:justify-start' : 'hidden sm:flex'} gap-1.5 w-full sm:w-auto`}>
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="ema-toggle-btn"
                onClick={() => setShowEMA((v) => !v)}
                aria-pressed={showEMA}
                className={`px-1.5 sm:px-2.5 py-0.5 sm:py-1.5 text-[10px] sm:text-xs font-medium rounded sm:rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                  showEMA
                    ? 'bg-slate-800/80 border-slate-700 text-amber-300'
                    : 'border-slate-800 text-slate-500 hover:text-slate-300'
                }`}
              >
                <span className="sm:hidden">EMA</span>
                <span className="hidden sm:inline">EMA 9/21/50</span>
              </button>
              <button
                type="button"
                data-testid="bollinger-toggle-btn"
                onClick={() => setShowBollinger((v) => !v)}
                aria-pressed={showBollinger}
                className={`px-1.5 sm:px-2.5 py-0.5 sm:py-1.5 text-[10px] sm:text-xs font-medium rounded sm:rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                  showBollinger
                    ? 'bg-slate-800/80 border-slate-700 text-blue-300'
                    : 'border-slate-800 text-slate-500 hover:text-slate-300'
                }`}
              >
                <span className="sm:hidden">BB</span>
                <span className="hidden sm:inline">Bollinger</span>
              </button>
              <button
                type="button"
                data-testid="mt5-map-toggle-btn"
                onClick={() => setShowMT5Map((v) => !v)}
                aria-pressed={showMT5Map}
                className={`px-1.5 sm:px-2.5 py-0.5 sm:py-1.5 text-[10px] sm:text-xs font-semibold rounded sm:rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                  showMT5Map
                    ? 'bg-cyan-950/80 border-cyan-400/60 text-cyan-200'
                    : 'border-slate-800 text-slate-500 hover:text-slate-300'
                }`}
              >
                <span className="sm:hidden">Map</span>
                <span className="hidden sm:inline">MT5 Map</span>
              </button>
            </div>
            {/* Compact inline live price on mobile so it shares this row and saves 28px */}
            <div className="sm:hidden flex items-center gap-1.5 text-[10.5px] font-mono tabular-nums min-w-0">
              <span className="font-bold text-slate-100 truncate">
                {formatPrice(livePrice, asset.decimals)}
              </span>
              <span className={technical.priceChangePct >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                {technical.priceChangePct >= 0 ? '+' : ''}
                {technical.priceChangePct.toFixed(2)}%
              </span>
              <span
                className={`font-semibold whitespace-nowrap ${
                  htfTrend === 'UPTREND'
                    ? 'text-emerald-400'
                    : htfTrend === 'DOWNTREND'
                      ? 'text-red-400'
                      : 'text-slate-400'
                }`}
              >
                {htfTrend === 'UPTREND' ? '▲' : htfTrend === 'DOWNTREND' ? '▼' : '—'}
              </span>
              <span className="text-emerald-400 font-semibold">
                {Math.round(asset.payout * 100)}%
              </span>
            </div>
          </div>
        </div>

        {/* Clean Unboxed Price + 1H HTF Trend Telemetry (desktop & non-PC mobile fallback) */}
        <div className={`${pcWindowMode ? 'hidden sm:flex' : 'flex'} flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-3 text-xs font-mono tabular-nums`}>
          <div className="flex items-baseline gap-2">
            <span data-testid="live-price-value" className="text-sm sm:text-base font-bold text-slate-100">
              {formatPrice(livePrice, asset.decimals)}
            </span>
            <span
              className={
                technical.priceChangePct >= 0 ? 'text-emerald-400' : 'text-red-400'
              }
            >
              {technical.priceChangePct >= 0 ? '+' : ''}
              {technical.priceChangePct.toFixed(2)}%
            </span>
          </div>
          <span className="hidden sm:inline text-slate-600" aria-hidden="true">
            ·
          </span>
          <span
            className={`font-semibold ${
              htfTrend === 'UPTREND'
                ? 'text-emerald-400'
                : htfTrend === 'DOWNTREND'
                  ? 'text-red-400'
                  : 'text-slate-400'
            }`}
          >
            1H {htfTrend === 'UPTREND' ? '▲ UP' : htfTrend === 'DOWNTREND' ? '▼ DOWN' : '— RANGE'}
          </span>
          <span className="hidden md:inline text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="hidden md:inline text-slate-400 font-sans">
            {feedSource === 'simulated'
              ? lang === 'ur'
                ? 'لائیو ڈیٹا نہیں'
                : 'NO LIVE 1M FEED'
              : isOtcSymbol(asset.symbol)
                ? lang === 'ur'
                  ? 'Exness / لائیو مارکیٹ'
                  : 'EXNESS / LIVE MKT'
                : t(lang, 'liveFeed')}{' '}
            · {Math.round(asset.payout * 100)}%
          </span>
        </div>
      </div>

      {/* Always-available Quick Gold, BTC/USD & Major Forex/OTC Strip */}
      {isForexMode ? (
        <div className="space-y-1.5">
          <div
            data-testid="forex-region-strip"
            className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1 rounded-md border border-cyan-500/30 bg-cyan-950/20 text-[10px] sm:text-[11px] font-mono"
          >
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <Globe className="w-3 h-3 text-cyan-300 shrink-0" />
              <span className="font-bold text-cyan-200 whitespace-nowrap">
                {activeRegionProfile.flag} ·{' '}
                {lang === 'ur' ? activeRegionProfile.nameUr : activeRegionProfile.nameEn}
                {geoCity ? ` (${geoCity})` : ''}
              </span>
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span className="text-emerald-300 whitespace-nowrap">
                {baseAssets.length} {lang === 'ur' ? 'اوپن' : 'open'}
              </span>
              {lockedForexCount > 0 && (
                <>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span className="text-amber-300 whitespace-nowrap">
                    {lockedForexCount} {lang === 'ur' ? 'لاک/بند' : 'locked'}
                  </span>
                </>
              )}
              <span className="hidden sm:inline text-slate-400 truncate max-w-[320px]">
                ·{' '}
                {regionOverride === 'AUTO'
                  ? geoSource === 'header' || geoSource === 'ip_api'
                    ? lang === 'ur'
                      ? 'آٹو IP ڈیٹیکٹ'
                      : 'Auto IP'
                    : geoSource === 'timezone'
                      ? lang === 'ur'
                        ? 'ٹائم زون فال بیک'
                        : 'Timezone est.'
                      : lang === 'ur'
                        ? 'آٹو'
                        : 'Auto'
                  : lang === 'ur'
                    ? 'مینول'
                    : 'Manual'}
                {' — '}
                {lang === 'ur' ? activeRegionProfile.noteUr : activeRegionProfile.noteEn}
              </span>
            </div>
            {onChangeRegion && (
              <div className="flex items-center gap-1 shrink-0">
                <label className="sr-only" htmlFor="forex-region-select">
                  {lang === 'ur' ? 'ملک / IP ریجن منتخب کریں' : 'Select Country or Auto IP Region'}
                </label>
                <select
                  id="forex-region-select"
                  data-testid="forex-region-select"
                  value={regionOverride}
                  onChange={(e) => onChangeRegion(e.target.value as 'AUTO' | RegionCode)}
                  className="h-6 px-1.5 bg-[#0b131e] border border-cyan-500/40 rounded text-[10px] font-mono font-semibold text-cyan-100 focus:outline-none focus:ring-1 focus:ring-cyan-400 cursor-pointer"
                >
                  {REGION_SELECTOR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-[#0b131e] text-slate-100">
                      {lang === 'ur' ? opt.labelUr : opt.labelEn}
                    </option>
                  ))}
                </select>
                {onRefreshGeo && (
                  <button
                    type="button"
                    data-testid="forex-region-refresh-btn"
                    onClick={onRefreshGeo}
                    title={lang === 'ur' ? 'IP لوکیشن دوبارہ چیک کریں' : 'Re-detect IP location'}
                    aria-label="Re-detect IP location"
                    className="h-6 w-6 inline-flex items-center justify-center rounded border border-cyan-500/40 bg-[#0b131e] hover:bg-cyan-950/60 text-cyan-200 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>
          <div
            data-testid="forex-featured-strip"
            aria-label="Featured Live Gold BTC and Forex Markets"
            className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto pb-0.5"
          >
            <span className="text-[9.5px] sm:text-[11px] font-mono font-semibold text-amber-300 uppercase tracking-wider shrink-0">
              {lang === 'ur' ? 'مارکیٹس:' : 'Markets:'}
            </span>
            {(() => {
              const list =
                regionCode === 'JP'
                  ? [{ symbol: 'BTCJPY', label: 'BTC/JPY' }, { symbol: 'JP225', label: 'JP225' }, ...FOREX_FEATURED_QUICK_MARKETS]
                  : regionCode === 'GB'
                    ? [{ symbol: 'UK100', label: 'UK100' }, ...FOREX_FEATURED_QUICK_MARKETS]
                    : FOREX_FEATURED_QUICK_MARKETS;
              return list
                .filter((mkt) => isSymbolAllowedInRegion(mkt.symbol, regionCode))
                .map((mkt) => {
                  const isActive = asset.symbol === mkt.symbol;
                  return (
                    <button
                      key={mkt.symbol}
                      type="button"
                      data-testid={`quick-market-${mkt.symbol}`}
                      onClick={() => onSelectAsset(mkt.symbol)}
                      className={`px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded sm:rounded-lg border text-[10px] sm:text-xs font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 leading-tight ${
                        isActive
                          ? 'bg-amber-500/20 border-amber-400/75 text-amber-200'
                          : 'bg-[#101726] border-slate-700/80 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      {mkt.label}
                    </button>
                  );
                });
            })()}
          </div>
        </div>
      ) : (
        <div
          data-testid="otc-featured-strip"
          aria-label="Featured Quotex OTC Currency Markets"
          className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto pb-0.5"
        >
          <span className="text-[9.5px] sm:text-[11px] font-mono font-semibold text-amber-300 uppercase tracking-wider shrink-0">
            {lang === 'ur' ? 'OTC:' : 'OTC:'}
          </span>
          {OTC_FEATURED_QUICK_MARKETS.map((mkt) => {
            const isActive = asset.symbol === mkt.symbol;
            return (
              <button
                key={mkt.symbol}
                type="button"
                data-testid={`quick-market-${mkt.symbol}`}
                onClick={() => onSelectAsset(mkt.symbol)}
                className={`px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded sm:rounded-lg border text-[10px] sm:text-xs font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 leading-tight ${
                  isActive
                    ? 'bg-amber-500/20 border-amber-400/75 text-amber-200'
                    : 'bg-[#101726] border-slate-700/80 text-slate-200 hover:bg-slate-800'
                }`}
              >
                {mkt.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Live Multi-Pair Signal Radar (OTC + Full Forex Live Universe) */}
      {poolRadar.length > 0 && (
        <div
          aria-label="Live Quotex Signal Radar"
          data-testid="quotex-signal-radar"
          className="flex items-center gap-1 sm:gap-2 overflow-x-auto pb-0.5 sm:pb-1"
        >
          <span className="text-[9.5px] sm:text-[11px] font-mono font-semibold text-slate-400 uppercase tracking-wider shrink-0">
            {effectiveFilter === 'forex'
              ? lang === 'ur'
                ? 'فوریکس:'
                : 'Forex:'
              : effectiveFilter === 'otc'
                ? lang === 'ur'
                  ? 'OTC:'
                  : 'OTC:'
                : lang === 'ur'
                  ? 'ریڈار:'
                  : 'Radar:'}
          </span>
          <div
            role="group"
            aria-label="Market Radar Filter"
            className="inline-flex items-center p-0.5 rounded-md border border-slate-700 bg-[#101726] shrink-0"
          >
            {(
              (effectiveFilter === 'forex'
                ? [
                    { id: 'forex', label: `All Forex (${forexReadyCount})` },
                    { id: 'forex-gold-btc', label: 'Gold & BTC' },
                    { id: 'forex-majors', label: 'Majors' },
                    { id: 'forex-crosses', label: 'Crosses' },
                  ]
                : effectiveFilter === 'otc'
                  ? [{ id: 'otc', label: `All OTC (${otcReadyCount})` }]
                  : [
                      { id: 'otc', label: `OTC (${otcReadyCount})` },
                      { id: 'forex', label: `Forex (${forexReadyCount})` },
                      { id: 'all', label: 'All' },
                    ]) as ReadonlyArray<{
                id:
                  | 'all'
                  | 'otc'
                  | 'crypto-otc'
                  | 'forex'
                  | 'forex-gold-btc'
                  | 'forex-majors'
                  | 'forex-crosses';
                label: string;
              }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={tab.id === 'otc' ? 'otc-radar-toggle' : `radar-filter-${tab.id}`}
                onClick={() => setRadarFilter(tab.id)}
                aria-pressed={effectiveRadarFilter === tab.id}
                className={`px-1.5 sm:px-2 py-0.5 rounded text-[9.5px] sm:text-[11px] font-mono font-bold transition-colors cursor-pointer whitespace-nowrap leading-tight ${
                  effectiveRadarFilter === tab.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {visibleRadarItems.map((item) => {
            const selected = item.symbol === asset.symbol;
            const isClosed = Boolean(item.isClosed || (item.marketStatus && !item.marketStatus.isOpen));
            const isUp = !isClosed && item.direction === 'UP';
            const isDown = !isClosed && item.direction === 'DOWN';
            const isIncoming = !isClosed && !item.confirmed && item.upcomingStatus === 'INCOMING';
            return (
              <button
                key={item.symbol}
                type="button"
                onClick={() => onSelectAsset(item.symbol)}
                className={`inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-0.5 sm:py-1.5 rounded sm:rounded-lg border text-[10px] sm:text-xs font-mono transition-colors cursor-pointer whitespace-nowrap shrink-0 leading-tight ${
                  selected
                    ? 'bg-blue-600/20 border-blue-500/70 text-slate-100'
                    : isClosed
                      ? 'bg-[#0F1522] border-amber-500/30 text-slate-400 hover:text-slate-200'
                      : item.confirmed
                        ? isUp
                          ? 'bg-emerald-950/35 border-emerald-500/50 text-emerald-200 hover:bg-emerald-950/55'
                          : 'bg-red-950/35 border-red-500/50 text-red-200 hover:bg-red-950/55'
                        : isIncoming
                          ? 'bg-sky-950/30 border-sky-500/45 text-sky-200 hover:bg-sky-950/50'
                          : 'bg-[#101726] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="font-semibold">{item.displayName}</span>
                <span
                  className={`font-bold ${
                    isClosed
                      ? 'text-amber-300'
                      : isUp
                        ? 'text-emerald-400'
                        : isDown
                          ? 'text-red-400'
                          : isIncoming
                            ? 'text-sky-300'
                            : 'text-amber-400'
                  }`}
                >
                  {isClosed
                    ? lang === 'ur'
                      ? 'بند'
                      : 'CLOSED'
                    : isUp
                      ? `▲ UP ${item.confidence}%`
                      : isDown
                        ? `▼ DOWN ${item.confidence}%`
                        : isIncoming
                          ? lang === 'ur'
                            ? `تیار ہو رہی (${item.checksPassed}/${item.totalChecks})`
                            : `SOON (${item.checksPassed}/${item.totalChecks})`
                          : 'WAIT'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Automatic Market Is Closed Banner (when exchange/session is closed or rolling over) */}
      {isMarketClosed && marketStatus && (() => {
        const openNow = poolRadar
          .filter((item) => !item.isClosed && (!item.marketStatus || item.marketStatus.isOpen))
          .slice(0, 4);
        return (
          <div
            data-testid="market-closed-banner"
            dir={lang === 'ur' ? 'rtl' : 'ltr'}
            className={`px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-lg border border-amber-500/45 bg-amber-950/35 flex flex-col gap-2 text-[10.5px] sm:text-xs text-amber-200 ${
              lang === 'ur' ? 'urdu-text' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2 font-bold">
                <span className="px-1.5 sm:px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 font-mono uppercase">
                  {lang === 'ur' ? 'مارکیٹ بند ہے' : 'Market is Closed'}
                </span>
                <span className="text-slate-100">
                  {asset.displayName} · {lang === 'ur' ? marketStatus.reasonUr : marketStatus.reasonEn}
                </span>
              </div>
              <span className="text-[10px] sm:text-[11px] font-mono text-amber-300/90 uppercase">
                {lang === 'ur'
                  ? `${marketStatus.marketType} سیشن بند`
                  : `${marketStatus.marketType} session paused`}
              </span>
            </div>
            {openNow.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-amber-500/25">
                <span className="text-[10px] font-semibold text-emerald-300">
                  {lang === 'ur'
                    ? 'ابھی کھلی لائیو مارکیٹس (ٹریڈ دیکھیں):'
                    : 'Open Live Markets Now:'}
                </span>
                {openNow.map((item) => (
                  <button
                    key={item.symbol}
                    type="button"
                    data-testid={`jump-open-market-${item.symbol}`}
                    onClick={() => onSelectAsset(item.symbol)}
                    className="px-2 py-0.5 rounded border border-emerald-500/45 bg-emerald-950/45 hover:bg-emerald-900/60 text-emerald-200 text-[10px] font-mono font-bold cursor-pointer whitespace-nowrap"
                  >
                    {item.displayName}{' '}
                    {item.direction === 'UP'
                      ? `▲ ${item.confidence}%`
                      : item.direction === 'DOWN'
                        ? `▼ ${item.confidence}%`
                        : 'LIVE'}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Honest Feed-Quality Guard Banner (blocks fake confirmed signals on simulated/flat/low-conviction exotic feeds like USD/PKR) */}
      {!isMarketClosed && !feedQuality.tradable && (
        <div
          data-testid="feed-quality-guard-banner"
          dir={lang === 'ur' ? 'rtl' : 'ltr'}
          className={`px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-lg border border-amber-500/50 bg-amber-950/40 flex flex-col gap-2 text-[10.5px] sm:text-xs text-amber-100 ${
            lang === 'ur' ? 'urdu-text' : ''
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span className="px-1.5 sm:px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 text-amber-300 font-mono font-bold uppercase">
              {feedQuality.reasonCode === 'SIMULATED_FEED'
                ? lang === 'ur'
                  ? 'لائیو ڈیٹا دستیاب نہیں'
                  : 'NO LIVE 1M FEED'
                : feedQuality.reasonCode === 'DEAD_FLAT_CANDLES'
                  ? lang === 'ur'
                    ? 'کینڈلز فلیٹ ہیں'
                    : 'FLAT FEED PAUSED'
                  : lang === 'ur'
                    ? 'کم لیکویڈیٹی گارڈ'
                    : 'EXOTIC PAIR GUARD'}
            </span>
            <span className="font-semibold text-amber-100">
              {asset.displayName} — {lang === 'ur' ? feedQuality.reasonUr : feedQuality.reasonEn}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-amber-500/25">
            <span className="text-[10px] font-semibold text-emerald-300">
              {lang === 'ur' ? 'لائیو کینڈلز والے بہترین پیئرز:' : 'Switch to Verified Live Pairs:'}
            </span>
            {(effectiveFilter === 'forex'
              ? [
                  { symbol: 'EURUSDT', label: 'EUR/USD' },
                  { symbol: 'GBPUSDT', label: 'GBP/USD' },
                  { symbol: 'USDJPY', label: 'USD/JPY' },
                  { symbol: 'PAXGUSDT', label: 'Gold (XAU)' },
                ]
              : [
                  { symbol: 'CADJPY_OTC', label: 'CAD/JPY 92%' },
                  { symbol: 'USDCAD_OTC', label: 'USD/CAD 92%' },
                  { symbol: 'USDCHF_OTC', label: 'USD/CHF 92%' },
                  { symbol: 'USDJPY_OTC', label: 'USD/JPY 92%' },
                  { symbol: 'EURUSD_OTC', label: 'EUR/USD 77%' },
                ]
            ).filter((opt) => opt.symbol !== asset.symbol).map((opt) => (
              <button
                key={opt.symbol}
                type="button"
                data-testid={`guard-jump-${opt.symbol}`}
                onClick={() => onSelectAsset(opt.symbol)}
                className="px-2 py-0.5 rounded border border-emerald-500/45 bg-emerald-950/50 hover:bg-emerald-900/60 text-emerald-200 text-[10px] font-mono font-bold cursor-pointer whitespace-nowrap"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Shared Cross-Device OTC Self-Learning Banner — explains WHY losing OTC trades failed & how all phones strengthened */}
      {!isForexMode && (otcLesson || (otcLearningSummary && (otcLearningSummary.totalLosses > 0 || otcLearningSummary.activeGuards > 0))) && (
        <div
          data-testid="otc-self-correct-banner"
          dir={lang === 'ur' ? 'rtl' : 'ltr'}
          className={`px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg border border-cyan-500/40 bg-cyan-950/25 flex flex-wrap items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] text-cyan-100 ${
            lang === 'ur' ? 'urdu-text' : ''
          }`}
        >
          <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/50 text-cyan-300 font-mono font-bold uppercase shrink-0">
            {otcLesson
              ? lang === 'ur'
                ? `شیئرڈ سیلف فکس L${otcLesson.strengthenLevel ?? 1} (+${otcLesson.penaltyPct}%)`
                : `SHARED FIX L${otcLesson.strengthenLevel ?? 1} +${otcLesson.penaltyPct}%`
              : lang === 'ur'
                ? `شیئرڈ برین L${otcLearningSummary?.maxLevel ?? 0}`
                : `SHARED BRAIN L${otcLearningSummary?.maxLevel ?? 0}`}
          </span>
          {otcLearningSummary && (otcLearningSummary.totalWins > 0 || otcLearningSummary.totalLosses > 0) && (
            <span className="px-1.5 py-0.5 rounded bg-slate-900/70 border border-slate-700/70 text-[9.5px] font-mono text-emerald-300 shrink-0">
              {otcLearningSummary.totalWins}W/{otcLearningSummary.totalLosses}L
              {otcLearningSummary.activeCooldowns > 0 ? ` · ${otcLearningSummary.activeCooldowns} PAUSED` : ''}
            </span>
          )}
          <span className="font-medium text-cyan-100/95">
            {otcLesson
              ? lang === 'ur'
                ? otcLesson.lessonUr
                : otcLesson.lessonEn
              : lang === 'ur'
                ? `${otcLearningSummary?.activeGuards ?? 0} OTC پیٹرن گارڈ تمام موبائلز پر فعال ہیں۔`
                : `${otcLearningSummary?.activeGuards ?? 0} shared OTC guards synced across all connected devices.`}
          </span>
        </div>
      )}

      {/* Balanced Quotex/TradingView-Style Viewport for Laptops & Wide PC Monitors */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_256px] xl:grid-cols-[1fr_268px] 2xl:grid-cols-[1fr_290px] gap-2.5 sm:gap-3.5 items-start">
        {/* Left: Live Candlestick Chart + Indicators */}
        <div className="cyber-panel cyber-hud rounded-[4px] overflow-hidden min-w-0">
          {isLoadingCandles && candles.length === 0 ? (
            <div className="h-[234px] min-[390px]:h-[290px] sm:h-[360px] xl:h-[390px] 2xl:h-[460px] flex items-center justify-center text-xs sm:text-sm text-slate-400">
              Loading market candles...
            </div>
          ) : (
            <CandlestickChart
              candles={candles}
              asset={asset}
              timeframe={timeframe}
              onSelectTimeframe={onSelectTimeframe}
              trades={trades}
              showEMA={showEMA}
              showBollinger={showBollinger}
              nowMs={nowMs}
              liveQuoteRef={liveQuoteRef}
              marketStatus={marketStatus}
              keyLevels={
                multiHorizon
                  ? {
                      pdh: multiHorizon.pdh,
                      pdl: multiHorizon.pdl,
                      high2d: multiHorizon.high2d,
                      low2d: multiHorizon.low2d,
                    }
                  : null
              }
              feedTelemetry={feedTelemetry}
              blueprint={chartBlueprint}
              showMT5Map={showMT5Map}
              hideMacroTimeframeButtons={!isForexMode}
              endingWallPrice={isForexMode ? livePattern?.forexHoldPlan?.endingPointWallPrice ?? null : null}
              holdLabel={isForexMode ? livePattern?.forexHoldPlan?.holdLabelEn ?? null : null}
              endingPointTrap={Boolean(isForexMode && livePattern?.forexHoldPlan?.endingPointTrap)}
              smartMoneyTrap={isForexMode ? livePattern?.smartMoneyTrap ?? null : null}
              ictSuite={isForexMode ? livePattern?.ictSuite ?? null : null}
              samSeiden={livePattern?.samSeiden ?? null}
            />
          )}

          {/* MT5 Session Playbook & Projected Trade Blueprint Strip */}
          {chartBlueprint && (
            <div
              data-testid="chart-blueprint-strip"
              dir={lang === 'ur' ? 'rtl' : 'ltr'}
              className="border-t border-cyan-500/25 bg-[#08121b] px-3 py-2 flex flex-col gap-1.5 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="px-1.5 py-0.5 rounded-[3px] bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 font-mono text-[9.5px] font-extrabold uppercase shrink-0">
                    {chartBlueprint.playbook.strategyCode}
                  </span>
                  <span className={`font-bold text-slate-100 truncate ${lang === 'ur' ? 'urdu-text' : ''}`}>
                    {lang === 'ur'
                      ? chartBlueprint.playbook.strategyNameUr
                      : chartBlueprint.playbook.strategyNameEn}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded-[3px] font-mono text-[9.5px] font-extrabold shrink-0 ${
                      chartBlueprint.plan.direction === 'UP'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : chartBlueprint.plan.direction === 'DOWN'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          : 'bg-slate-800 text-slate-300 border border-slate-700'
                    }`}
                  >
                    {chartBlueprint.plan.isConfirmedSignal
                      ? `CONFIRMED ${chartBlueprint.plan.direction === 'UP' ? 'BUY' : 'SELL'}`
                      : chartBlueprint.plan.direction === 'WAIT'
                        ? 'RANGE MAP · WAIT'
                        : `PLAN ${chartBlueprint.plan.direction === 'UP' ? 'BUY' : 'SELL'}`}
                  </span>
                  {lockedBlueprintState && (
                    <span
                      data-testid="blueprint-lock-badge"
                      title={lang === 'ur' ? lockedBlueprintState.reasonUr : lockedBlueprintState.reasonEn}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] font-mono text-[9px] font-bold shrink-0 border ${
                        lockedBlueprintState.status === 'REBUILT_BREAKOUT'
                          ? 'bg-amber-950/70 border-amber-400/60 text-amber-200'
                          : 'bg-emerald-950/60 border-emerald-500/45 text-emerald-200'
                      }`}
                    >
                      <Lock className="w-2.5 h-2.5" />
                      <span>
                        {lockedBlueprintState.status === 'REBUILT_BREAKOUT'
                          ? lang === 'ur'
                            ? 'نیا نقشہ'
                            : 'NEW PLAN'
                          : lang === 'ur'
                            ? `نقشہ سیٹ · AI آن (${timeframe.toUpperCase()})`
                            : `PLAN FIXED · AI LIVE (${timeframe.toUpperCase()})`}
                      </span>
                    </span>
                  )}
                  <button
                    type="button"
                    data-testid="refresh-blueprint-btn"
                    onClick={() => setBlueprintRefreshNonce((n) => n + 1)}
                    title={lang === 'ur' ? 'نیا گراف نقشہ بنائیں' : 'Rebuild fresh chart plan'}
                    className="p-0.5 rounded border border-slate-700 hover:border-cyan-400/60 hover:bg-slate-800 text-slate-300 cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] tabular-nums text-slate-300">
                  <span className="text-slate-400">
                    E <b className="text-slate-100">{formatPrice(chartBlueprint.plan.entryPrice, asset.decimals)}</b>
                  </span>
                  <span className="text-rose-300">
                    SL <b>{formatPrice(chartBlueprint.plan.stopLoss, asset.decimals)}</b> (-{chartBlueprint.plan.slPips}p)
                  </span>
                  <span className="text-emerald-300">
                    TP1 <b>+{chartBlueprint.plan.tp1Pips}p</b> (${chartBlueprint.plan.tp1Usd})
                  </span>
                  <span className="text-cyan-300">
                    TP2 <b>+{chartBlueprint.plan.tp2Pips}p</b> (${chartBlueprint.plan.tp2Usd})
                  </span>
                  <span className="text-violet-300">
                    TP3 <b>+{chartBlueprint.plan.tp3Pips}p</b>
                  </span>
                  <span className="text-amber-300 font-bold">
                    R:R {chartBlueprint.plan.riskRewardLabel}
                  </span>
                </div>
              </div>
              {/* Always-Live AI Follow-Along Strip (NEVER freezes even when the trade plan is locked!) */}
              {isForexMode && (() => {
                const liveDir: 'UP' | 'DOWN' | 'WAIT' =
                  livePattern?.confirmed && (livePattern.direction === 'UP' || livePattern.direction === 'DOWN')
                    ? livePattern.direction
                    : livePattern?.corePillars?.direction === 'UP' || livePattern?.corePillars?.direction === 'DOWN'
                      ? livePattern.corePillars.direction
                      : technical.trend === 'UPTREND'
                        ? 'UP'
                        : technical.trend === 'DOWNTREND'
                          ? 'DOWN'
                          : 'WAIT';
                const planDir = chartBlueprint.plan.direction;
                const liveOpposesPlan =
                  (planDir === 'UP' && liveDir === 'DOWN') ||
                  (planDir === 'DOWN' && liveDir === 'UP');
                const liveDelta = livePrice - chartBlueprint.plan.entryPrice;
                const deltaSign = liveDelta >= 0 ? '+' : '';
                const livePillars = livePattern?.corePillars;
                const liveTextEn = liveOpposesPlan
                  ? `ALERT: Live AI turned ${liveDir} opposite to your ${planDir} plan — watch carefully`
                  : livePattern?.reasonEn || livePillars?.summaryEn || `Live trend ${technical.trend}`;
                const liveTextUr = liveOpposesPlan
                  ? `الرٹ: لائیو AI اب ${liveDir === 'UP' ? 'اوپر (UP)' : 'نیچے (DOWN)'} بتا رہا ہے (آپ کی ${planDir === 'UP' ? 'BUY' : 'SELL'} کے مخالف) — دھیان رکھیں`
                  : livePattern?.reasonUr || livePillars?.summaryUr || `لائیو ٹرینڈ: ${technical.trend}`;
                return (
                  <div
                    data-testid="live-ai-pulse-strip"
                    className={`flex flex-wrap items-center justify-between gap-2 px-2 py-1 rounded-[4px] border text-[10px] ${
                      liveOpposesPlan
                        ? 'bg-rose-950/45 border-rose-500/60 text-rose-100'
                        : liveDir === 'UP'
                          ? 'bg-emerald-950/35 border-emerald-500/45 text-emerald-100'
                          : liveDir === 'DOWN'
                            ? 'bg-rose-950/30 border-rose-500/40 text-rose-100'
                            : 'bg-slate-900/70 border-slate-700/70 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse shrink-0" />
                      <span className="font-mono font-extrabold text-cyan-200 shrink-0">
                        {lang === 'ur' ? 'لائیو AI:' : 'LIVE AI:'}
                      </span>
                      <span
                        className={`px-1 py-0.2 rounded font-mono font-extrabold text-[9.5px] shrink-0 ${
                          liveDir === 'UP'
                            ? 'bg-emerald-500/25 text-emerald-200'
                            : liveDir === 'DOWN'
                              ? 'bg-rose-500/25 text-rose-200'
                              : 'bg-slate-700/60 text-slate-200'
                        }`}
                      >
                        {liveDir === 'UP' ? '▲ UP' : liveDir === 'DOWN' ? '▼ DOWN' : '• SCAN'}
                        {livePattern?.confidence ? ` ${livePattern.confidence}%` : ''}
                      </span>
                      <span className={`truncate opacity-95 ${lang === 'ur' ? 'urdu-text' : ''}`}>
                        {lang === 'ur' ? liveTextUr : liveTextEn}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-[9.5px] shrink-0 text-slate-300">
                      {lang === 'ur' ? 'اب:' : 'Now:'}{' '}
                      <b className="text-white">{formatPrice(livePrice, asset.decimals)}</b>{' '}
                      <span className={liveDelta >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                        ({deltaSign}{liveDelta.toFixed(Math.min(asset.decimals, 3))})
                      </span>
                    </span>
                  </div>
                );
              })()}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 min-w-0">
                  <span className={`text-slate-300 ${lang === 'ur' ? 'urdu-text' : ''}`}>
                    {lang === 'ur' ? chartBlueprint.plan.summaryUr : chartBlueprint.plan.summaryEn}
                  </span>
                  <span
                    data-testid="swing-history-record"
                    className={`px-1.5 py-0.5 rounded-[3px] bg-violet-950/70 border border-violet-400/40 text-violet-200 font-mono text-[9.5px] font-bold shrink-0 ${lang === 'ur' ? 'urdu-text' : ''}`}
                  >
                    {lang === 'ur' ? chartBlueprint.swingRecord.noteUr : chartBlueprint.swingRecord.noteEn}
                  </span>
                  {chartBlueprint.activeZoneTouch && (
                    <span
                      data-testid="zone-touch-status"
                      className={`px-1.5 py-0.5 rounded-[3px] font-mono text-[9.5px] font-extrabold shrink-0 border ${
                        chartBlueprint.activeZoneTouch.status === 'TOUCHED'
                          ? 'bg-emerald-950/85 border-emerald-400/75 text-emerald-200'
                          : chartBlueprint.activeZoneTouch.status === 'MITIGATED'
                            ? 'bg-amber-950/80 border-amber-400/65 text-amber-200'
                            : 'bg-slate-900 border-cyan-500/35 text-cyan-200'
                      } ${lang === 'ur' ? 'urdu-text' : ''}`}
                    >
                      {lang === 'ur'
                        ? chartBlueprint.activeZoneTouch.noteUr
                        : chartBlueprint.activeZoneTouch.noteEn}
                    </span>
                  )}
                  {livePattern?.samSeiden && (livePattern.samSeiden.activeZone || livePattern.samSeiden.bestDemand || livePattern.samSeiden.bestSupply) && (() => {
                    const sd = livePattern.samSeiden!;
                    const z = sd.activeZone ?? (sd.bestDemand?.freshness === 'FRESH' ? sd.bestDemand : sd.bestSupply?.freshness === 'FRESH' ? sd.bestSupply : sd.bestDemand ?? sd.bestSupply);
                    if (!z) return null;
                    return (
                      <span
                        data-testid="sam-seiden-blueprint-pill"
                        title={lang === 'ur' ? z.reasonUr : z.reasonEn}
                        className={`px-1.5 py-0.5 rounded-[3px] font-mono text-[9.5px] font-extrabold shrink-0 border ${
                          z.type === 'DEMAND'
                            ? z.freshness === 'FRESH'
                              ? 'bg-emerald-950/85 border-emerald-400/70 text-emerald-200'
                              : 'bg-emerald-950/40 border-emerald-500/35 text-emerald-300'
                            : z.freshness === 'FRESH'
                              ? 'bg-rose-950/85 border-rose-400/70 text-rose-200'
                              : 'bg-rose-950/40 border-rose-500/35 text-rose-300'
                        } ${lang === 'ur' ? 'urdu-text' : ''}`}
                      >
                        B41 · {lang === 'ur' ? `${z.labelUr} (${z.pattern})` : `${z.labelEn} · ${z.pattern}`}
                      </span>
                    );
                  })()}
                </div>
                {newsReaction.status !== 'NONE' && (
                  <button
                    type="button"
                    data-testid="blueprint-news-status-btn"
                    onClick={onOpenNewsAlerts}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] font-mono text-[9.5px] font-extrabold border cursor-pointer shrink-0 ${
                      newsReaction.isOppositeTrap
                        ? 'bg-[#ff3b5c] border-red-300 text-white animate-pulse'
                        : newsReaction.status === 'REACTION_CONFIRMED'
                          ? 'bg-emerald-950/70 border-emerald-400/60 text-emerald-200'
                          : 'bg-amber-950/60 border-amber-400/50 text-amber-200'
                    }`}
                  >
                    {newsReaction.matchedRule && (
                      <span>
                        #{newsReaction.matchedRule.number} {newsReaction.matchedRule.code}
                        {newsReaction.matchedRule.isInverse ? ' ULTA' : ''} ·
                      </span>
                    )}
                    <span>{lang === 'ur' ? newsReaction.badgeTextUr : newsReaction.badgeTextEn}</span>
                  </button>
                )}
              </div>
              {newsReaction.isOppositeTrap && (
                <div
                  data-testid="chart-news-trap-alert"
                  className={`rounded border border-[#ff3b5c] bg-[#2c0a12] px-2.5 py-1.5 text-[11px] font-bold text-red-100 ${
                    lang === 'ur' ? 'urdu-text' : ''
                  }`}
                >
                  {lang === 'ur' ? newsReaction.adviceUr : newsReaction.adviceEn}
                </div>
              )}

              {/* Plain-Language Chart Line Guide: crystal-clear explanation of WHY SL is above/below */}
              <div
                data-testid="chart-plain-guide"
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className="mt-1 rounded border border-slate-700/80 bg-[#050b12] px-2.5 py-2 grid grid-cols-1 md:grid-cols-2 gap-2 text-[10.5px]"
              >
                <div className="space-y-1">
                  <div className={`font-extrabold text-cyan-200 ${lang === 'ur' ? 'urdu-text' : ''}`}>
                    {lang === 'ur'
                      ? chartBlueprint.plan.direction === 'UP'
                        ? 'اس چارٹ کا سیدھا مطلب: اوپر (BUY ▲)'
                        : chartBlueprint.plan.direction === 'DOWN'
                          ? 'اس چارٹ کا سیدھا مطلب: نیچے (SELL ▼)'
                          : 'اس چارٹ کا سیدھا مطلب: ابھی انتظار (RANGE)'
                      : chartBlueprint.plan.direction === 'UP'
                        ? 'Simple Chart Read: Expecting UP (BUY ▲)'
                        : chartBlueprint.plan.direction === 'DOWN'
                          ? 'Simple Chart Read: Expecting DOWN (SELL ▼)'
                          : 'Simple Chart Read: Sideways Range (WAIT)'}
                  </div>
                  <p className={`text-slate-300 leading-relaxed ${lang === 'ur' ? 'urdu-text' : ''}`}>
                    {lang === 'ur'
                      ? chartBlueprint.plan.direction === 'UP'
                        ? 'سبز لائن (TP) اوپر ہے کیونکہ قیمت اوپر جانے کا امکان ہے — سرخ لائن (SL) نیچے ہے تاکہ اگر قیمت الٹی چلے تو کم لاس پر ٹریڈ خود بند ہو جائے۔'
                        : chartBlueprint.plan.direction === 'DOWN'
                          ? 'سرخ لائن (SL) اوپر ہے اور سبز لائن (TP) نیچے ہے — SELL ٹریڈ میں منافع نیچے ملتا ہے اور حفاظت والا اسٹاپ لاس ہمیشہ اوپر ہوتا ہے۔'
                          : 'مارکیٹ ابھی رینج میں ہے، اس لیے جھوٹی SL/TP لائن نہیں لگائی گئی۔ جیسے ہی واضح بریک آؤٹ آئے گا، بوٹ خود BUY ▲ یا SELL ▼ اور SL/TP دکھا دے گا۔'
                      : chartBlueprint.plan.direction === 'UP'
                        ? 'Green TP line is ABOVE (where you take profit going UP). Red SL line is BELOW (auto-protects your account if price drops).'
                        : chartBlueprint.plan.direction === 'DOWN'
                          ? 'Red SL line is ABOVE (stops loss if price rises against SELL). Green TP line is BELOW (where you book profit as price falls).'
                          : 'Price is sideways inside a range, so no fake SL/TP box is drawn. Wait until a clean BUY ▲ or SELL ▼ breakout prints.'}
                  </p>
                </div>
                <div className="flex flex-wrap content-center gap-1.5 text-[9.5px] font-mono">
                  <span className="px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/40 text-emerald-200">
                    {lang === 'ur' ? 'سبز = TP منافع' : 'GREEN = TP Profit'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-rose-950/70 border border-rose-500/40 text-rose-200">
                    {lang === 'ur' ? 'سرخ = SL لاس حد' : 'RED = SL Max Loss'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-cyan-950/70 border border-cyan-500/40 text-cyan-200">
                    {lang === 'ur' ? 'ڈبہ = S&D خرید/فروخت زون' : 'BOX = S&D Zone'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-500/40 text-amber-200">
                    {lang === 'ur' ? 'PDH/PDL = کل کا ہائی/لو' : 'PDH/PDL = Yesterday H/L'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* World-Class Trading Psychology Brain Card (Douglas · Steenbarger · Hougaard · Tendler · Van Tharp) */}
          {livePattern?.psychologyBrain && (() => {
            const psy = livePattern.psychologyBrain!;
            const isDanger = psy.gameTier === 'C-GAME';
            const isCaution = psy.gameTier === 'B-GAME';
            return (
              <div
                data-testid="psychology-brain-card"
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`border-t px-3 py-2.5 flex flex-col gap-1.5 text-[11px] ${
                  isDanger
                    ? 'border-rose-500/45 bg-[#190a10]'
                    : isCaution
                      ? 'border-amber-500/35 bg-[#131108]'
                      : 'border-emerald-500/35 bg-[#071512]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-extrabold border shrink-0 ${
                        isDanger
                          ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                          : isCaution
                            ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                            : 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                      }`}
                    >
                      {psy.gameTier} · {psy.disciplineScore}/100
                    </span>
                    <span className={`font-extrabold text-slate-100 ${lang === 'ur' ? 'urdu-text' : ''}`}>
                      {lang === 'ur' ? `سائیکلوجی برین: ${psy.mentalLabelUr}` : `Psychology Brain: ${psy.mentalLabelEn}`}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9.5px]">
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200">
                      {lang === 'ur' ? `ہجوم: ${psy.crowdLabelUr}` : `Crowd: ${psy.crowdLabelEn}`}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-cyan-950/70 border border-cyan-500/40 text-cyan-200 font-bold">
                      {lang === 'ur'
                        ? `محفوظ رسک: ${psy.recommendedRiskPct}%`
                        : `Risk Limit: ${psy.recommendedRiskPct}%`}
                    </span>
                  </div>
                </div>
                <div className={`font-semibold ${isDanger ? 'text-rose-200' : isCaution ? 'text-amber-200' : 'text-emerald-200'} ${lang === 'ur' ? 'urdu-text' : ''}`}>
                  {lang === 'ur' ? psy.ruleHeadlineUr : psy.ruleHeadlineEn}
                </div>
                <div className={`text-slate-300 leading-relaxed ${lang === 'ur' ? 'urdu-text' : ''}`}>
                  {lang === 'ur' ? psy.actionGuideUr : psy.actionGuideEn}
                </div>
                <div className={`text-[10px] text-slate-400 italic ${lang === 'ur' ? 'urdu-text' : ''}`}>
                  {lang === 'ur' ? psy.mentorQuoteUr : psy.mentorQuoteEn}
                </div>
              </div>
            );
          })()}

          {/* v0.4 Auto-Pilot ICT/SMC Playbook + Per-TF Structure, Bias Lock, Keywords, SLR & All 16 Concepts */}
          {isForexMode && livePattern?.ictSuite && (() => {
            const suite = livePattern.ictSuite;
            const auto = suite.autoPlaybook;
            const activeSet = new Set(auto.activeConceptIds);
            const primaryAutoConcept = suite.concepts.find((c) => c.id === auto.activeConceptIds[0]);
            const activeConcept =
              suite.concepts.find((c) => c.id === selectedIctId) ??
              primaryAutoConcept ??
              suite.concepts[0];
            return (
              <div
                data-testid="v04-ict-smc-panel"
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className="border-t border-emerald-500/25 bg-[#071019] px-3 py-2 space-y-2 text-[10px]"
              >
                {/* AUTO-PILOT HERO BANNER — Bot automatically chooses & applies the right concepts */}
                <div
                  data-testid="v04-auto-playbook-banner"
                  className={`rounded-md border px-2.5 py-2 space-y-1 ${
                    auto.action === 'AUTO_BUY'
                      ? 'bg-emerald-950/55 border-emerald-400/60'
                      : auto.action === 'AUTO_SELL'
                        ? 'bg-rose-950/55 border-rose-400/60'
                        : 'bg-slate-900/90 border-cyan-500/45'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/25 border border-cyan-400/65 text-cyan-100 font-mono font-extrabold text-[9px] tracking-wide whitespace-nowrap">
                        {lang === 'ur' ? 'آٹو پائلٹ آن' : 'AUTO-PILOT ON'}
                      </span>
                      <span
                        data-testid="v04-auto-action-badge"
                        className={`px-1.5 py-0.5 rounded border font-mono font-extrabold text-[9px] whitespace-nowrap ${
                          auto.action === 'AUTO_BUY'
                            ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                            : auto.action === 'AUTO_SELL'
                              ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                              : 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                        }`}
                      >
                        {auto.action === 'AUTO_BUY'
                          ? `AUTO BUY · ${auto.grade} (${auto.confidencePct}%)`
                          : auto.action === 'AUTO_SELL'
                            ? `AUTO SELL · ${auto.grade} (${auto.confidencePct}%)`
                            : `AUTO WAIT`}
                      </span>
                      <span className={`font-bold text-[10.5px] text-slate-100 ${lang === 'ur' ? 'urdu-text' : ''}`}>
                        {lang === 'ur' ? auto.titleUr : auto.titleEn}
                      </span>
                    </div>
                    <span className="font-mono text-[9px] font-bold text-amber-300 tabular-nums whitespace-nowrap">
                      {lang === 'ur' ? auto.targetLabelUr : auto.targetLabelEn}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[9.5px]">
                    <span className="font-mono font-bold text-cyan-200 bg-slate-950/70 border border-cyan-500/30 rounded px-1.5 py-0.5">
                      {auto.sequenceText}
                    </span>
                    <span className={`text-slate-200 leading-snug ${lang === 'ur' ? 'urdu-text' : ''}`}>
                      {lang === 'ur' ? auto.whyNowUr : auto.whyNowEn}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/50 text-emerald-200 font-mono font-extrabold text-[9px] tracking-wider">
                      AB Bot v0.5
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border font-mono font-bold text-[9.5px] ${
                        suite.structureTrend === 'BULLISH'
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                          : suite.structureTrend === 'BEARISH'
                            ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                            : 'bg-slate-800 border-slate-600 text-slate-300'
                      }`}
                    >
                      {lang === 'ur' ? suite.structureSummaryUr : suite.structureSummaryEn}
                    </span>
                    <span
                      data-testid="v04-bias-badge"
                      className={`px-1.5 py-0.5 rounded border font-mono font-extrabold text-[9.5px] ${
                        suite.biasVerdict === 'STRONG_BUY' || suite.biasVerdict === 'LEAN_BUY'
                          ? 'bg-emerald-950/80 border-emerald-400/60 text-emerald-200'
                          : suite.biasVerdict === 'STRONG_SELL' || suite.biasVerdict === 'LEAN_SELL'
                            ? 'bg-rose-950/80 border-rose-400/60 text-rose-200'
                            : 'bg-slate-800 border-slate-600 text-slate-200'
                      }`}
                    >
                      {lang === 'ur' ? suite.biasLabelUr : suite.biasLabelEn} ({suite.biasScore > 0 ? '+' : ''}{suite.biasScore})
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-indigo-950/70 border border-indigo-400/40 text-indigo-200 font-mono text-[9px] font-bold">
                      PO3: {suite.po3Phase}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[9.5px] text-slate-300 tabular-nums">
                    <span className="text-emerald-300">S {formatPrice(suite.slr.support, asset.decimals)}</span>
                    <span className="text-rose-300">R {formatPrice(suite.slr.resistance, asset.decimals)}</span>
                    <span className="text-amber-300">BSL {formatPrice(suite.slr.liquidityHigh, asset.decimals)}</span>
                    <span className="text-violet-300">SSL {formatPrice(suite.slr.liquidityLow, asset.decimals)}</span>
                    <span className="px-1 py-0.2 rounded bg-slate-800 text-slate-200 text-[8.5px]">
                      {suite.slr.zoneTag}
                    </span>
                  </div>
                </div>

                {/* Active Keywords / When-to-use Context */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {suite.activeKeywords.map((kw) => (
                    <span
                      key={kw.keyword}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] ${
                        kw.tone === 'BULL'
                          ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                          : kw.tone === 'BEAR'
                            ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
                            : kw.tone === 'WARN'
                              ? 'bg-amber-950/50 border-amber-500/45 text-amber-200'
                              : 'bg-slate-900 border-slate-700 text-slate-200'
                      } ${lang === 'ur' ? 'urdu-text' : ''}`}
                    >
                      <b className="font-mono text-[9px]">{kw.keyword}:</b>
                      <span>{lang === 'ur' ? kw.meaningUr : kw.meaningEn}</span>
                    </span>
                  ))}
                </div>

                {/* All 16 ICT/SMC Concepts Grid (highlighted ones are being used AUTOMATICALLY by bot right now!) */}
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-1">
                  {suite.concepts.map((c) => {
                    const isSel = c.id === activeConcept.id;
                    const isAutoUsed = activeSet.has(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        data-auto-active={isAutoUsed ? 'true' : 'false'}
                        onClick={() => setSelectedIctId((prev) => (prev === c.id ? null : c.id))}
                        className={`relative px-1 py-1 rounded border font-mono text-[8.5px] font-bold transition-colors cursor-pointer text-center truncate ${
                          c.status === 'BULL'
                            ? 'bg-emerald-950/70 border-emerald-500/55 text-emerald-200'
                            : c.status === 'BEAR'
                              ? 'bg-rose-950/70 border-rose-500/55 text-rose-200'
                              : c.status === 'WAIT'
                                ? 'bg-amber-950/60 border-amber-500/45 text-amber-200'
                                : 'bg-slate-900/80 border-slate-700/70 text-slate-400'
                        } ${
                          isAutoUsed
                            ? 'ring-1 ring-amber-400/90 shadow-[0_0_8px_rgba(251,191,36,0.28)]'
                            : ''
                        } ${isSel ? 'ring-2 ring-cyan-400' : ''}`}
                        title={`${c.nameEn}${isAutoUsed ? ' (AUTO-ACTIVE NOW)' : ''}`}
                      >
                        {isAutoUsed && (
                          <span
                            aria-hidden="true"
                            className="inline-block w-1.5 h-1.5 rounded-full bg-amber-300 mr-1 align-middle"
                          />
                        )}
                        {c.shortLabel}
                      </button>
                    );
                  })}
                </div>

                {/* Selected Concept Explanation + Exact Price */}
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 px-2 py-1 rounded bg-slate-900/80 border border-slate-700/60 text-[9.5px] ${
                    lang === 'ur' ? 'urdu-text' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <span className="font-mono font-bold text-cyan-300 mr-1.5">
                      {lang === 'ur' ? activeConcept.nameUr : `${activeConcept.shortLabel} · ${activeConcept.nameEn}`}
                    </span>
                    {activeSet.has(activeConcept.id) && (
                      <span className="px-1 py-0.2 mr-1.5 rounded bg-amber-500/20 border border-amber-400/55 text-amber-200 font-mono text-[8px] font-bold">
                        {lang === 'ur' ? 'آٹو فعال' : 'AUTO NOW'}
                      </span>
                    )}
                    <span className="text-slate-200">
                      {lang === 'ur' ? activeConcept.detailUr : activeConcept.detailEn}
                    </span>
                  </div>
                  <div className="text-slate-400 font-medium">
                    <span className="text-amber-300 font-bold mr-1">
                      {lang === 'ur' ? 'استعمال:' : 'USE:'}
                    </span>
                    {lang === 'ur' ? activeConcept.whenToUseUr : activeConcept.whenToUseEn}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Flat 5-Column Market Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/90 border-t border-slate-800/90 bg-[#101726]">
            <div className="px-3.5 py-2.5">
              <div className="text-[11px] text-slate-400">RSI (14)</div>
              <div
                className={`mt-0.5 text-sm font-semibold font-mono tabular-nums ${
                  technical.rsi14 >= 70
                    ? 'text-red-400'
                    : technical.rsi14 <= 30
                      ? 'text-emerald-400'
                      : 'text-slate-100'
                }`}
              >
                {technical.rsi14.toFixed(1)}
              </div>
            </div>

            <div className="px-3.5 py-2.5">
              <div className="text-[11px] text-slate-400">MACD Hist</div>
              <div
                className={`mt-0.5 text-sm font-semibold font-mono tabular-nums ${
                  technical.macdHistogram >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {technical.macdHistogram >= 0 ? '+' : ''}
                {technical.macdHistogram.toFixed(asset.decimals > 3 ? 5 : 2)}
              </div>
            </div>

            <div className="px-3.5 py-2.5">
              <div className="text-[11px] text-slate-400">Trend</div>
              <div className="mt-0.5 flex items-center gap-1 text-sm font-semibold">
                {technical.trend === 'UPTREND' && (
                  <>
                    <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-emerald-400">Uptrend</span>
                  </>
                )}
                {technical.trend === 'DOWNTREND' && (
                  <>
                    <TrendingDown className="w-4 h-4 text-red-400 shrink-0" />
                    <span className="text-red-400">Downtrend</span>
                  </>
                )}
                {technical.trend === 'SIDEWAYS' && (
                  <span className="text-amber-400">Sideways</span>
                )}
              </div>
            </div>

            <div className="px-3.5 py-2.5">
              <div className="text-[11px] text-slate-400">Support / Resist</div>
              <div className="mt-0.5 text-xs font-mono tabular-nums text-emerald-400">
                S {formatPrice(technical.supportLevel, asset.decimals)}
              </div>
              <div className="text-xs font-mono tabular-nums text-red-400">
                R {formatPrice(technical.resistanceLevel, asset.decimals)}
              </div>
            </div>

            <div className="col-span-2 sm:col-span-1 px-3.5 py-2.5">
              <div className="text-[11px] text-slate-400">Setup</div>
              <div className="mt-0.5 text-xs font-semibold text-slate-100 truncate">
                {primaryPattern ? primaryPattern.name : 'Scanning...'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {primaryPattern ? (lang === 'ur' ? primaryPattern.nameUr : primaryPattern.bias) : '—'}
              </div>
            </div>
          </div>

          {/* Top-Down 5-Timeframe Confluence Matrix (1D -> 1H -> 5m -> 2m -> 1m) */}
          {livePattern?.mtfMatrix && livePattern.mtfMatrix.snapshots.length > 0 && (
            <div
              data-testid="mtf-matrix-strip"
              className="px-3.5 py-2 border-t border-slate-800/90 bg-[#0D1320] flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  {lang === 'ur' ? 'ملٹی ٹائم فریم سکین:' : '1D–1M Matrix:'}
                </span>
                {livePattern.mtfMatrix.snapshots.map((snap) => (
                  <span
                    key={snap.timeframe}
                    title={`RSI ${snap.rsi14.toFixed(0)} · ADX ${snap.adx}`}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${
                      snap.bias === 'UP'
                        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                        : snap.bias === 'DOWN'
                          ? 'border-red-500/40 bg-red-950/30 text-red-300'
                          : 'border-slate-700 bg-slate-900/70 text-slate-400'
                    }`}
                  >
                    <span>{snap.label}</span>
                    <span>{snap.bias === 'UP' ? '▲ UP' : snap.bias === 'DOWN' ? '▼ DN' : '—'}</span>
                  </span>
                ))}
              </div>
              <div
                className={`text-[11px] font-bold ${
                  livePattern.mtfMatrix.alignedDirection === 'UP'
                    ? 'text-emerald-400'
                    : livePattern.mtfMatrix.alignedDirection === 'DOWN'
                      ? 'text-red-400'
                      : 'text-amber-400'
                }`}
              >
                {livePattern.mtfMatrix.alignedDirection === 'CONFLICT'
                  ? lang === 'ur'
                    ? `اختلاف (${livePattern.mtfMatrix.alignmentScore}%) · انتظار`
                    : `CONFLICT (${livePattern.mtfMatrix.alignmentScore}%) · WAIT`
                  : lang === 'ur'
                    ? `متفق ${livePattern.mtfMatrix.alignedDirection} (${livePattern.mtfMatrix.alignmentScore}%)`
                    : `ALIGNED ${livePattern.mtfMatrix.alignedDirection} (${livePattern.mtfMatrix.alignmentScore}%)`}
              </div>
            </div>
          )}

          {/* Deep Multi-Horizon Brain (5m / 1h / 1d / 2d Structure + PDH/PDL Liquidity) */}
          {multiHorizon && multiHorizon.horizons.length > 0 && (
            <div
              data-testid="multi-horizon-strip"
              className="px-3.5 py-2 border-t border-slate-800/90 bg-[#0A111D] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-indigo-300 uppercase tracking-wider">
                  {lang === 'ur' ? '5m–2d برین:' : '5m–2D Brain:'}
                </span>
                {multiHorizon.horizons.map((h) => (
                  <span
                    key={h.key}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-semibold ${
                      h.bias === 'UP'
                        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                        : h.bias === 'DOWN'
                          ? 'border-red-500/40 bg-red-950/30 text-red-300'
                          : 'border-slate-700 bg-slate-900/70 text-slate-300'
                    }`}
                  >
                    <span>{h.label}</span>
                    <span>
                      {h.bias === 'UP' ? '▲' : h.bias === 'DOWN' ? '▼' : '—'}{' '}
                      {h.changePct >= 0 ? `+${h.changePct.toFixed(2)}%` : `${h.changePct.toFixed(2)}%`}
                    </span>
                  </span>
                ))}
                <span
                  className={`px-1.5 py-0.5 rounded border font-bold ${
                    multiHorizon.zone === 'DISCOUNT'
                      ? 'border-emerald-500/35 bg-emerald-950/20 text-emerald-300'
                      : multiHorizon.zone === 'PREMIUM'
                        ? 'border-red-500/35 bg-red-950/20 text-red-300'
                        : 'border-slate-700 bg-slate-900/60 text-slate-300'
                  }`}
                >
                  {multiHorizon.zone}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-slate-400">
                <span>
                  PDH <span className="text-amber-300 font-semibold">{formatPrice(multiHorizon.pdh, asset.decimals)}</span>
                  {' · '}
                  PDL <span className="text-sky-300 font-semibold">{formatPrice(multiHorizon.pdl, asset.decimals)}</span>
                  {' · '}
                  2D <span className="text-slate-200">{formatPrice(multiHorizon.low2d, asset.decimals)}–{formatPrice(multiHorizon.high2d, asset.decimals)}</span>
                </span>
                {multiHorizon.sweep !== 'NONE' && (
                  <span
                    className={`px-1.5 py-0.5 rounded font-bold ${
                      multiHorizon.sweep === 'BEAR_SWEEP'
                        ? 'bg-red-950/60 border border-red-500/50 text-red-300'
                        : 'bg-emerald-950/60 border border-emerald-500/50 text-emerald-300'
                    }`}
                  >
                    {multiHorizon.sweep === 'BEAR_SWEEP' ? 'PDH SWEEP ▼' : 'PDL SWEEP ▲'}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Institutional Trading Book Mastery Brain Readout */}
          {livePattern?.bookBrain && (
            <div
              data-testid="book-brain-strip"
              className="px-3.5 py-2 border-t border-slate-800/90 bg-[#0B111E] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono"
            >
              <div className="flex flex-wrap items-center gap-2 text-slate-300">
                <span className="font-bold text-blue-400 uppercase tracking-wider">
                  {lang === 'ur' ? 'بک برین:' : 'Book Brain:'}
                </span>
                <span
                  dir={lang === 'ur' ? 'rtl' : 'ltr'}
                  className={`text-slate-100 font-semibold ${lang === 'ur' ? 'urdu-text font-sans' : ''}`}
                >
                  {lang === 'ur'
                    ? livePattern.bookBrain.playbookNameUr
                    : livePattern.bookBrain.playbookNameEn}
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span
                  className={
                    livePattern.bookBrain.regime === 'CHOPPY'
                      ? 'text-amber-400 font-semibold'
                      : 'text-emerald-400'
                  }
                >
                  ADX {livePattern.bookBrain.adx} ({livePattern.bookBrain.regime === 'CHOPPY' ? 'CHOP' : 'TREND'})
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-slate-300">
                  VWAP {livePattern.bookBrain.priceVsVwap}
                </span>
                {livePattern.bookBrain.divergence !== 'NONE' && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-sky-300 font-semibold">
                      {livePattern.bookBrain.divergence} DIV
                    </span>
                  </>
                )}
                {livePattern.bookBrain.srFlip !== 'NONE' && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-emerald-300 font-semibold">S/R FLIP</span>
                  </>
                )}
              </div>
              <div className="text-slate-400 tabular-nums">
                {livePattern.bookBrain.backtest.total >= 3
                  ? `Chart Backtest: ${livePattern.bookBrain.backtest.wins}/${livePattern.bookBrain.backtest.total} (${livePattern.bookBrain.backtest.winRate}%)`
                  : livePattern.bookBrain.bookCitation}
              </div>
            </div>
          )}

          {/* Forex Real-Market Institutional Strip: Currency Strength Meter (CSM), ICT SMT Divergence & Live Spread Guard */}
          {isForexMode && !isOtcSymbol(asset.symbol) && (csmSmt || livePattern?.csmSmt || spreadGuard || livePattern?.spreadGuard) && (() => {
            const activeCsm = csmSmt ?? livePattern?.csmSmt ?? null;
            const activeSpread = spreadGuard ?? livePattern?.spreadGuard ?? null;
            return (
              <div
                data-testid="forex-csm-smt-strip"
                className="px-3.5 py-2 border-t border-emerald-800/40 bg-[#0A131C] space-y-2 text-[11px] font-mono tabular-nums"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-emerald-400 uppercase tracking-wider">
                      {lang === 'ur' ? 'کرنسی سٹرینتھ (CSM):' : 'CSM Strength:'}
                    </span>
                    {activeCsm?.scores.map((item) => (
                      <span
                        key={item.currency}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                          item.score >= 60
                            ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                            : item.score <= 40
                              ? 'border-red-500/40 bg-red-950/30 text-red-300'
                              : 'border-slate-700 bg-slate-900/70 text-slate-300'
                        }`}
                      >
                        <span className="font-bold">{item.currency}</span>
                        <span>{item.score}</span>
                      </span>
                    ))}
                  </div>
                  {activeSpread && (
                    <span
                      data-testid="forex-spread-guard-pill"
                      className={`font-bold ${
                        activeSpread.blocked ? 'text-red-400' : 'text-emerald-300'
                      }`}
                    >
                      {lang === 'ur'
                        ? activeSpread.reasonUr
                        : activeSpread.reasonEn}
                    </span>
                  )}
                </div>
                {activeCsm && (
                  <div
                    dir={lang === 'ur' ? 'rtl' : 'ltr'}
                    className={`flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                      lang === 'ur' ? 'urdu-text font-sans' : 'font-sans'
                    }`}
                  >
                    <span
                      className={
                        activeCsm.smtDivergence === 'BULLISH_SMT'
                          ? 'text-emerald-300 font-semibold'
                          : activeCsm.smtDivergence === 'BEARISH_SMT'
                            ? 'text-red-300 font-semibold'
                            : 'text-slate-400'
                      }
                    >
                      {lang === 'ur' ? activeCsm.smtDetailUr : activeCsm.smtDetailEn}
                    </span>
                    <span className="font-mono text-slate-400">
                      Strong: <strong className="text-emerald-300">{activeCsm.strongest}</strong> · Weak:{' '}
                      <strong className="text-red-300">{activeCsm.weakest}</strong>
                    </span>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Quotex OTC Isolated Strip: News/Orderbook AUTO-OFF + 3-4s Candle Close Entry Timer Sync + 100-Candle Shield */}
          {(effectiveFilter === 'otc' || isOtcSymbol(asset.symbol)) && (
            <div
              data-testid="otc-isolation-panel"
              dir={lang === 'ur' ? 'rtl' : 'ltr'}
              className={`px-3.5 py-2 border-t border-amber-500/35 bg-amber-950/15 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums ${
                lang === 'ur' ? 'urdu-text' : ''
              }`}
            >
              <div className="flex flex-wrap items-center gap-2 text-amber-200">
                <span className="font-bold uppercase text-amber-300">
                  {lang === 'ur'
                    ? 'کوٹیکس OTC آئسولیٹڈ'
                    : 'QUOTEX OTC ISOLATED'}
                </span>
                <span className="text-slate-500" aria-hidden="true">·</span>
                <span className="text-slate-300">
                  {lang === 'ur'
                    ? 'نیوز اور آرڈر بک: AUTO-OFF'
                    : 'News/Orderbook: AUTO-OFF'}
                </span>
                {livePattern?.bookBrain?.backtest && livePattern.bookBrain.backtest.total > 0 && (
                  <>
                    <span className="text-slate-500" aria-hidden="true">·</span>
                    <span
                      className={
                        livePattern.bookBrain.backtest.winRate < 48
                          ? 'text-red-300 font-bold'
                          : 'text-emerald-300'
                      }
                    >
                      100-Bar Shield: {livePattern.bookBrain.backtest.winRate}%
                    </span>
                  </>
                )}
              </div>
              {livePattern?.otcCandleSync && (
                <div
                  data-testid="otc-candle-sync-bar"
                  className={`font-bold ${
                    livePattern.otcCandleSync.isEntrySyncWindow
                      ? 'text-sky-300'
                      : 'text-slate-300'
                  }`}
                >
                  {lang === 'ur'
                    ? livePattern.otcCandleSync.labelUr
                    : livePattern.otcCandleSync.labelEn}
                </div>
              )}
            </div>
          )}

          {/* Institutional Orderflow + 12 World Strategies + 1m/5m Micro-Candle Strip */}
          {livePattern && (livePattern.orderflow || livePattern.strategyConsensus) && (
            <div
              data-testid="orderflow-strategy-strip"
              className="px-3.5 py-2 border-t border-slate-800/90 bg-[#090F1A] space-y-1.5 text-[11px] font-mono"
            >
              {livePattern.orderflow && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="font-bold text-indigo-300 uppercase tracking-wider">
                      {lang === 'ur' ? 'آرڈر فلو:' : 'Orderflow:'}
                    </span>
                    <span
                      className={`font-bold tabular-nums ${
                        livePattern.orderflow.orderflowBias === 'UP'
                          ? 'text-emerald-400'
                          : livePattern.orderflow.orderflowBias === 'DOWN'
                            ? 'text-red-400'
                            : 'text-slate-300'
                      }`}
                    >
                      {livePattern.orderflow.orderflowBias} · {livePattern.orderflow.buyPressurePct}% Buy
                    </span>
                    <span className="text-slate-400">
                      CVD {livePattern.orderflow.deltaTrend}
                    </span>
                    {livePattern.orderflow.absorption !== 'NONE' && (
                      <span className="px-1.5 py-0.5 rounded border border-amber-500/35 bg-amber-950/30 text-amber-200 text-[10px]">
                        {livePattern.orderflow.absorption === 'BULL_ABSORPTION' ? 'Bull Absorb' : 'Bear Absorb'}
                      </span>
                    )}
                    {livePattern.orderflow.cvdDivergence !== 'NONE' && (
                      <span className="px-1.5 py-0.5 rounded border border-cyan-500/35 bg-cyan-950/30 text-cyan-200 text-[10px]">
                        {livePattern.orderflow.cvdDivergence === 'BULLISH' ? 'CVD Bull Div' : 'CVD Bear Div'}
                      </span>
                    )}
                    {livePattern.orderflow.microLiquiditySweep !== 'NONE' && (
                      <span className="px-1.5 py-0.5 rounded border border-violet-500/35 bg-violet-950/30 text-violet-200 text-[10px]">
                        {livePattern.orderflow.microLiquiditySweep === 'BULL_SWEEP' ? 'SSL Sweep' : 'BSL Sweep'}
                      </span>
                    )}
                    {livePattern.orderflow.activeFvg !== 'NONE' && (
                      <span className="px-1.5 py-0.5 rounded border border-sky-500/35 bg-sky-950/30 text-sky-200 text-[10px]">
                        {livePattern.orderflow.activeFvg === 'BULLISH' ? 'Bull FVG' : 'Bear FVG'}
                      </span>
                    )}
                  </div>
                  <div className="w-24 h-1.5 rounded-full bg-red-500/40 overflow-hidden shrink-0">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-300"
                      style={{ width: `${livePattern.orderflow.buyPressurePct}%` }}
                    />
                  </div>
                </div>
              )}

              {livePattern.strategyConsensus && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div
                      dir={lang === 'ur' ? 'rtl' : 'ltr'}
                      className={`text-slate-200 min-w-0 truncate ${
                        lang === 'ur' ? 'urdu-text font-sans' : 'font-sans'
                      }`}
                    >
                      <span
                        className={`font-mono font-bold mr-1.5 ${
                          livePattern.strategyConsensus.packMode === 'otc'
                            ? 'text-amber-300'
                            : 'text-emerald-300'
                        }`}
                      >
                        {livePattern.strategyConsensus.packMode === 'otc'
                          ? lang === 'ur'
                            ? '16 کوٹیکس سٹریٹجیز:'
                            : '16 Quotex Strategies:'
                          : lang === 'ur'
                            ? '16 فوریکس سٹریٹجیز:'
                            : '16 Forex Strategies:'}
                      </span>
                      {lang === 'ur'
                        ? livePattern.strategyConsensus.summaryUr
                        : livePattern.strategyConsensus.summaryEn.replace(/^(Strategies|Quotex Pro):\s*/i, '')}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-bold tabular-nums ${
                          livePattern.strategyConsensus.consensusBias === 'UP'
                            ? 'text-emerald-400'
                            : livePattern.strategyConsensus.consensusBias === 'DOWN'
                              ? 'text-red-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {livePattern.strategyConsensus.bullVotes}▲ / {livePattern.strategyConsensus.bearVotes}▼
                      </span>
                      <button
                        type="button"
                        data-testid="toggle-all-strategies-btn"
                        aria-expanded={showAllStrategies}
                        onClick={() => setShowAllStrategies((v) => !v)}
                        className="px-1.5 py-0.5 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-[10px] font-mono text-sky-300 cursor-pointer whitespace-nowrap"
                      >
                        {showAllStrategies
                          ? lang === 'ur'
                            ? 'بند کریں'
                            : 'Hide 16'
                          : lang === 'ur'
                            ? 'سب 16 دیکھیں'
                            : 'View All 16'}
                      </button>
                    </div>
                  </div>

                  {/* Mode-Specific Compact Strip: Quotex Pro OTC Pack vs Forex ICT/SMC Pack */}
                  {livePattern.strategyConsensus.packMode === 'otc' &&
                    livePattern.strategyConsensus.quotexPack && (
                      <div
                        data-testid="quotex-strategy-strip"
                        className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-amber-500/25 text-[10px] font-mono"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-amber-300 uppercase tracking-wider">
                            QUOTEX PRO:
                          </span>
                          {livePattern.strategyConsensus.quotexPack.items.slice(0, 6).map((item) => {
                            const shortName =
                              item.id === 'qx_alligator'
                                ? 'Alligator'
                                : item.id === 'qx_cci_reversal'
                                  ? 'CCI-14'
                                  : item.id === 'qx_3_indicator'
                                    ? '3-Ind'
                                    : item.id === 'qx_otc_fakeout'
                                      ? 'Fakeout'
                                      : item.id === 'qx_pinbar_snr'
                                        ? 'Pinbar'
                                        : 'SuperTrend';
                            const cls =
                              item.bias === 'UP'
                                ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-300 font-bold'
                                : item.bias === 'DOWN'
                                  ? 'border-red-500/45 bg-red-950/35 text-red-300 font-bold'
                                  : 'border-slate-700/70 bg-slate-900/40 text-slate-400';
                            return (
                              <span
                                key={item.id}
                                title={lang === 'ur' ? item.reasonUr : item.reasonEn}
                                className={`px-1.5 py-0.5 rounded border whitespace-nowrap ${cls}`}
                              >
                                {shortName} {item.bias === 'UP' ? '▲' : item.bias === 'DOWN' ? '▼' : '—'}
                              </span>
                            );
                          })}
                        </div>
                        <span className="text-slate-400 whitespace-nowrap">
                          CCI {livePattern.strategyConsensus.quotexPack.cci14} · %R{' '}
                          {livePattern.strategyConsensus.quotexPack.williamsR14}
                        </span>
                      </div>
                    )}

                  {livePattern.strategyConsensus.packMode !== 'otc' &&
                    livePattern.strategyConsensus.ictSmc && (
                      <div
                        data-testid="ict-smc-strip"
                        className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-slate-800/70 text-[10px] font-mono"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sky-300 uppercase tracking-wider">
                            ICT/SMC:
                          </span>
                          {livePattern.strategyConsensus.ictSmc.items.map((item) => {
                            const shortName =
                              item.id === 'ict_unicorn'
                                ? 'Unicorn'
                                : item.id === 'ict_2022_model'
                                  ? '2022 Model'
                                  : item.id === 'ict_silver_bullet'
                                    ? 'Silver Bullet'
                                    : 'SMC';
                            const cls =
                              item.bias === 'UP'
                                ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-300 font-bold'
                                : item.bias === 'DOWN'
                                  ? 'border-red-500/45 bg-red-950/35 text-red-300 font-bold'
                                  : 'border-slate-700/70 bg-slate-900/40 text-slate-400';
                            return (
                              <span
                                key={item.id}
                                title={lang === 'ur' ? item.reasonUr : item.reasonEn}
                                className={`px-1.5 py-0.5 rounded border whitespace-nowrap ${cls}`}
                              >
                                {shortName} {item.bias === 'UP' ? '▲' : item.bias === 'DOWN' ? '▼' : '—'}
                              </span>
                            );
                          })}
                          <span className="text-slate-400">
                            {livePattern.strategyConsensus.ictSmc.zone} ({livePattern.strategyConsensus.ictSmc.rangePct}%)
                          </span>
                        </div>
                        <span
                          className={`whitespace-nowrap ${
                            livePattern.strategyConsensus.ictSmc.silverBulletWindow.inWindow
                              ? 'text-emerald-300 font-bold'
                              : 'text-slate-400'
                          }`}
                        >
                          {livePattern.strategyConsensus.ictSmc.longHorizonReady
                            ? lang === 'ur'
                              ? '5M/15M کنفرم ✓'
                              : '5M/15M READY ✓'
                            : livePattern.strategyConsensus.ictSmc.silverBulletWindow.inWindow
                              ? `● ${livePattern.strategyConsensus.ictSmc.silverBulletWindow.windowNameEn}`
                              : livePattern.strategyConsensus.ictSmc.silverBulletWindow.windowNameEn}
                        </span>
                      </div>
                    )}

                  {/* Expandable All-16 Strategy Arsenal Breakdown Grid */}
                  {showAllStrategies && (
                    <div
                      data-testid="all-strategies-grid"
                      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5 pt-1.5 border-t border-slate-800/80"
                    >
                      {livePattern.strategyConsensus.strategies.map((st) => {
                        const cls =
                          st.bias === 'UP'
                            ? 'border-emerald-500/40 bg-emerald-950/25'
                            : st.bias === 'DOWN'
                              ? 'border-red-500/40 bg-red-950/25'
                              : 'border-slate-800 bg-[#0D131F]';
                        return (
                          <div
                            key={st.id}
                            className={`px-2 py-1.5 rounded border text-[10px] space-y-0.5 ${cls}`}
                          >
                            <div className="flex items-center justify-between gap-1 font-mono font-bold">
                              <span
                                className={`truncate ${
                                  lang === 'ur' ? 'urdu-text font-sans text-slate-100' : 'text-slate-100'
                                }`}
                              >
                                {lang === 'ur' ? st.nameUr : st.name}
                              </span>
                              <span
                                className={
                                  st.bias === 'UP'
                                    ? 'text-emerald-400 shrink-0'
                                    : st.bias === 'DOWN'
                                      ? 'text-red-400 shrink-0'
                                      : 'text-slate-500 shrink-0'
                                }
                              >
                                {st.bias === 'UP'
                                  ? `UP ${st.strength}%`
                                  : st.bias === 'DOWN'
                                    ? `DN ${st.strength}%`
                                    : 'WAIT'}
                              </span>
                            </div>
                            <p
                              dir={lang === 'ur' ? 'rtl' : 'ltr'}
                              className={`text-[9.5px] text-slate-400 leading-tight line-clamp-2 ${
                                lang === 'ur' ? 'urdu-text font-sans' : 'font-sans'
                              }`}
                            >
                              {lang === 'ur' ? st.reasonUr : st.reasonEn}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Multi-Source Exchange Consensus, Top Analyst News Brain & Web Citations Strip (STRICTLY HIDDEN IN OTC MODE) */}
          {effectiveFilter !== 'otc' &&
            !isOtcSymbol(asset.symbol) &&
            marketIntelligence &&
            (marketIntelligence.sourcesVisitedCount > 0 ||
              (marketIntelligence.newsEvents && marketIntelligence.newsEvents.length > 0) ||
              (marketIntelligence.economicCalendar && marketIntelligence.economicCalendar.length > 0)) && (
            <div
              data-testid="market-intelligence-strip"
              className="px-3.5 py-2 border-t border-slate-800/90 bg-[#0A101B] space-y-2 text-[11px] font-mono"
            >
              {marketIntelligence.sources.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-cyan-400 uppercase tracking-wider">
                      {lang === 'ur' ? 'عالمی ذرائع:' : 'Live Sources:'}
                    </span>
                    {marketIntelligence.sources.map((src) => (
                      <span
                        key={src.source}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                          src.bias === 'UP'
                            ? 'border-emerald-500/35 bg-emerald-950/25 text-emerald-300'
                            : src.bias === 'DOWN'
                              ? 'border-red-500/35 bg-red-950/25 text-red-300'
                              : 'border-slate-700 bg-slate-900/70 text-slate-300'
                        }`}
                      >
                        <span className="font-semibold">{src.source}</span>
                        <span className="text-slate-400">{src.metricText}</span>
                      </span>
                    ))}
                  </div>
                  <div
                    className={`font-bold tabular-nums ${
                      marketIntelligence.consensusDirection === 'UP'
                        ? 'text-emerald-400'
                        : marketIntelligence.consensusDirection === 'DOWN'
                          ? 'text-red-400'
                          : marketIntelligence.consensusDirection === 'CONFLICT'
                            ? 'text-amber-400'
                            : 'text-slate-300'
                    }`}
                  >
                    {marketIntelligence.consensusDirection} ({marketIntelligence.sourcesVisitedCount} Feeds)
                  </div>
                </div>
              )}

              {/* News & Top Analyst Catalyst Pulse */}
              {(marketIntelligence.analystVerdictEn ||
                (marketIntelligence.newsEvents && marketIntelligence.newsEvents.length > 0)) && (
                <div
                  data-testid="news-analyst-strip"
                  className="pt-1.5 border-t border-slate-800/70 space-y-1.5"
                >
                  {marketIntelligence.analystVerdictEn && (
                    <div
                      dir={lang === 'ur' ? 'rtl' : 'ltr'}
                      className={`text-cyan-200 font-semibold ${
                        lang === 'ur' ? 'urdu-text font-sans' : 'font-sans'
                      }`}
                    >
                      {lang === 'ur'
                        ? marketIntelligence.analystVerdictUr || marketIntelligence.analystVerdictEn
                        : marketIntelligence.analystVerdictEn}
                    </div>
                  )}
                  {marketIntelligence.newsEvents && marketIntelligence.newsEvents.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-1.5 font-sans">
                      {marketIntelligence.newsEvents.slice(0, 3).map((ev, idx) => (
                        <a
                          key={`${ev.publisher}-${idx}-${ev.url ?? ev.title}`}
                          href={ev.url || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-start justify-between gap-2 px-2.5 py-1.5 rounded border border-slate-800 bg-[#0F1726] hover:border-slate-700 text-[11px] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-[10px] font-mono">
                              <span className="font-bold text-slate-300 truncate">{ev.publisher}</span>
                              <span
                                className={
                                  ev.impact === 'HIGH'
                                    ? 'text-amber-300 font-bold'
                                    : ev.impact === 'MEDIUM'
                                      ? 'text-sky-300'
                                      : 'text-slate-500'
                                }
                              >
                                {ev.impact}
                              </span>
                              {ev.publishedPktLabel && (
                                <span className="text-slate-400 truncate">{ev.publishedPktLabel}</span>
                              )}
                            </div>
                            <div className="text-slate-300 line-clamp-1 mt-0.5">{ev.title}</div>
                          </div>
                          <span
                            className={`shrink-0 font-mono font-bold ${
                              ev.bias === 'UP'
                                ? 'text-emerald-400'
                                : ev.bias === 'DOWN'
                                  ? 'text-red-400'
                                  : 'text-slate-400'
                            }`}
                          >
                            {ev.bias === 'UP' ? '▲ UP' : ev.bias === 'DOWN' ? '▼ DN' : '—'}
                          </span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Forex Factory Economic Calendar (Scheduled News Timing & Bias) */}
              {marketIntelligence.economicCalendar && marketIntelligence.economicCalendar.length > 0 && (
                <div
                  data-testid="forex-factory-calendar"
                  className="pt-1.5 border-t border-slate-800/70 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-amber-300 uppercase tracking-wider">
                      {lang === 'ur' ? 'فوریکس فیکٹری نیوز کیلنڈر (تاریخ اور PKT):' : 'Forex Factory Calendar (Date & PKT):'}
                    </span>
                    <div className="flex items-center gap-2">
                      {marketIntelligence.newsFreezeActive && (
                        <span className="px-2 py-0.5 rounded bg-red-950/70 border border-red-500/50 text-red-200 font-bold text-[10px]">
                          {lang === 'ur' ? 'نیوز فریز — ہائی امپیکٹ' : 'NEWS FREEZE ACTIVE'}
                        </span>
                      )}
                      {onOpenNewsAlerts && (
                        <button
                          type="button"
                          onClick={onOpenNewsAlerts}
                          className="px-2 py-0.5 rounded border border-amber-500/40 bg-amber-950/35 hover:bg-amber-900/40 text-amber-200 font-semibold text-[10px] cursor-pointer"
                        >
                          {lang === 'ur' ? 'تمام نیوز دیکھیں' : 'View All News'}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-1.5 font-sans">
                    {marketIntelligence.economicCalendar.slice(0, 3).map((ev, idx) => (
                      <div
                        key={`${ev.country}-${ev.dateIso}-${idx}`}
                        className={`flex items-start justify-between gap-2 px-2.5 py-1.5 rounded border text-[11px] ${
                          ev.status === 'LIVE_WINDOW'
                            ? 'border-red-500/50 bg-red-950/25'
                            : 'border-slate-800 bg-[#0F1726]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[10px] font-mono">
                            <span className="font-bold text-slate-200">{ev.country}</span>
                            <span
                              className={
                                ev.impact === 'HIGH'
                                  ? 'text-red-300 font-bold'
                                  : 'text-amber-300'
                              }
                            >
                              {ev.impact}
                            </span>
                            <span className="text-slate-400">
                              {ev.minutesUntil === 0
                                ? 'NOW'
                                : ev.minutesUntil > 0
                                  ? `in ${ev.minutesUntil}m`
                                  : `${Math.abs(ev.minutesUntil)}m ago`}
                            </span>
                          </div>
                          <div className="text-slate-200 line-clamp-1 mt-0.5">{ev.title}</div>
                          <div className="text-[10px] font-mono text-sky-300 mt-0.5">
                            {ev.pktFullDateTimeLabel || ev.pktTimeLabel}
                            {ev.forecast ? ` · Fcst ${ev.forecast}` : ''}
                            {ev.previous ? ` · Prev ${ev.previous}` : ''}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 font-mono font-bold ${
                            ev.eventBias === 'UP'
                              ? 'text-emerald-400'
                              : ev.eventBias === 'DOWN'
                                ? 'text-red-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {ev.eventBias === 'UP' ? '▲ UP' : ev.eventBias === 'DOWN' ? '▼ DN' : '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {marketIntelligence.citations.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-sans text-slate-400">
                  <span className="text-slate-500">
                    {lang === 'ur' ? 'لائیو رپورٹس:' : 'Web Sources:'}
                  </span>
                  {marketIntelligence.citations.map((cit) => (
                    <a
                      key={cit.url}
                      href={cit.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 underline-offset-2 hover:underline max-w-[260px] truncate"
                    >
                      <span className="truncate">{cit.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Latest Settled PROFIT / LOSS Banner */}
          {lastSettledTrade && (
            <div
              data-testid="latest-trade-outcome"
              className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t border-slate-800/90 text-xs ${
                lastSettledTrade.outcome === 'PROFIT'
                  ? 'bg-emerald-950/35 text-emerald-200'
                  : lastSettledTrade.outcome === 'LOSS'
                    ? 'bg-red-950/35 text-red-200'
                    : 'bg-slate-900 text-slate-300'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                {lastSettledTrade.outcome === 'PROFIT' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                )}
                <span>
                  {lastSettledTrade.outcome === 'PROFIT'
                    ? lang === 'ur'
                      ? 'آخری ٹریڈ: پرافٹ (PROFIT)'
                      : 'Last Trade: PROFIT'
                    : lang === 'ur'
                      ? 'آخری ٹریڈ: لاس (LOSS)'
                      : 'Last Trade: LOSS'}
                </span>
                <span className="text-slate-400 font-normal">·</span>
                <span className="font-mono">
                  {lastSettledTrade.asset} {lastSettledTrade.direction}
                </span>
              </div>
              <div className="font-mono font-bold tabular-nums">
                {formatSignedCurrency(lastSettledTrade.profitLoss)}
              </div>
            </div>
          )}
        </div>

        {/* Right: Compact Sticky Order Ticket (stays aligned beside chart on PC) */}
        <div className="cyber-panel cyber-hud rounded-[4px] p-3 space-y-3 lg:sticky lg:top-[64px]">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800/90">
            <span className="text-sm font-bold text-slate-100 font-display">
              {asset.displayName}
            </span>
            <span className="text-xs font-mono font-semibold text-emerald-400 tabular-nums">
              {isForexMode ? `FOREX · ${timeframe.toUpperCase()}` : `+${Math.round(asset.payout * 100)}%`}
            </span>
          </div>

          {(() => {
            const bullVotes = livePattern?.strategyConsensus?.bullVotes ?? 0;
            const bearVotes = livePattern?.strategyConsensus?.bearVotes ?? 0;
            const buyPlan = computeSmartForexPipPlan({
              symbol: asset.symbol,
              decimals: asset.decimals,
              timeframe,
              entryPrice: livePrice,
              direction: 'UP',
              atr14: technical.atr14,
              supportLevel: technical.supportLevel,
              resistanceLevel: technical.resistanceLevel,
              confidence: livePattern?.confidence,
              adx: livePattern?.bookBrain?.adx,
              strategyVotesFor: bullVotes,
              strategyVotesAgainst: bearVotes,
              mtfAligned: livePattern?.mtfMatrix?.alignedDirection === 'UP',
              orderflowAligned: livePattern?.orderflow?.orderflowBias === 'UP',
              accountBalanceUsd,
              maxRiskPct,
              selectedLotSize: lotSize,
            });
            const sellPlan = computeSmartForexPipPlan({
              symbol: asset.symbol,
              decimals: asset.decimals,
              timeframe,
              entryPrice: livePrice,
              direction: 'DOWN',
              atr14: technical.atr14,
              supportLevel: technical.supportLevel,
              resistanceLevel: technical.resistanceLevel,
              confidence: livePattern?.confidence,
              adx: livePattern?.bookBrain?.adx,
              strategyVotesFor: bearVotes,
              strategyVotesAgainst: bullVotes,
              mtfAligned: livePattern?.mtfMatrix?.alignedDirection === 'DOWN',
              orderflowAligned: livePattern?.orderflow?.orderflowBias === 'DOWN',
              accountBalanceUsd,
              maxRiskPct,
              selectedLotSize: lotSize,
            });
            const isUpSignal =
              livePattern?.confirmed && livePattern.direction === 'UP'
                ? true
                : livePattern?.confirmed && livePattern.direction === 'DOWN'
                  ? false
                  : chartBlueprint?.plan.direction === 'DOWN'
                    ? false
                    : chartBlueprint?.plan.direction === 'UP'
                      ? true
                      : livePattern?.direction === 'DOWN'
                        ? false
                        : technical.trend !== 'DOWNTREND';
            const previewPlan = isUpSignal ? buyPlan : sellPlan;
            const buySl = buyPlan.slPrice;
            const buyTp2 = buyPlan.tp2Price;
            const sellSl = sellPlan.slPrice;
            const sellTp2 = sellPlan.tp2Price;
            const tierBadgeClass =
              previewPlan.runnerTier === 'A_PLUS_RUNNER'
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                : previewPlan.runnerTier === 'STRONG'
                  ? 'bg-sky-500/20 text-sky-300 border-sky-400/50'
                  : 'bg-slate-700/40 text-slate-300 border-slate-600/50';

            return (
              <>
                {isForexMode ? (
                  <>
                    {/* Account Balance & Max Risk Guard */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-400">
                        <span>{lang === 'ur' ? 'اکاؤنٹ بیلنس ($)' : 'Account Balance ($)'}</span>
                        <div className="flex items-center gap-1">
                          {[0.5, 1, 2].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => setMaxRiskPct(pct)}
                              className={`px-1.5 py-0.5 text-[10px] font-mono rounded border cursor-pointer transition-colors ${
                                maxRiskPct === pct
                                  ? 'bg-sky-600/25 border-sky-400/70 text-sky-200'
                                  : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {pct}%
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={50}
                          max={1000000}
                          step={50}
                          value={accountBalanceUsd}
                          onChange={(e) =>
                            setAccountBalanceUsd(Math.max(50, Number(e.target.value) || 50))
                          }
                          aria-label="Account balance in USD"
                          className="w-24 h-8 px-2 bg-[#0B0F17] border border-slate-700/80 rounded-md text-xs font-mono font-semibold text-slate-100 focus:outline-none focus:ring-1 focus:ring-sky-500"
                        />
                        <div className="grid grid-cols-3 gap-1 flex-1">
                          {[100, 500, 1000].map((bal) => (
                            <button
                              key={bal}
                              type="button"
                              onClick={() => setAccountBalanceUsd(bal)}
                              className={`h-8 text-[10px] font-mono rounded-md border cursor-pointer transition-colors ${
                                accountBalanceUsd === bal
                                  ? 'bg-slate-800 border-slate-500 text-slate-100'
                                  : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              ${bal}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Lot Size Selector */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                        <span>{lang === 'ur' ? 'لاٹ سائز (Lots)' : 'Position Size (Lots)'}</span>
                        <span className="font-mono text-slate-200">{lotSize.toFixed(2)} Lot</span>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {FOREX_LOT_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setLotSize(preset)}
                            className={`py-1.5 text-xs font-mono rounded-md border transition-colors cursor-pointer ${
                              lotSize === preset
                                ? 'bg-emerald-600/25 border-emerald-400/70 text-emerald-200'
                                : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      {livePattern?.weightedConsensus?.tier === 'B' && (
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-sky-500/40 bg-sky-950/30 text-[11px]">
                          <span className="text-sky-200 font-medium">
                            {lang === 'ur'
                              ? 'B سیٹ اپ (آدھا رسک 0.5x لاٹ)'
                              : 'B Setup: 50% Half-Risk'}
                          </span>
                          <button
                            type="button"
                            data-testid="apply-half-risk-lot-btn"
                            onClick={() =>
                              setLotSize((curr) => computeDynamicForexLotSize(curr, 0.5))
                            }
                            className="px-2 py-0.5 rounded bg-sky-600/30 hover:bg-sky-600/50 text-sky-100 font-mono font-bold cursor-pointer whitespace-nowrap"
                          >
                            {computeDynamicForexLotSize(lotSize, 0.5).toFixed(2)} Lot
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Forex Smart Pip Coverage + Anti-Account-Wash SL/TP Card */}
                    <div
                      data-testid="forex-order-sl-tp"
                      className="p-2.5 rounded-lg bg-[#0B0F17] border border-slate-800/80 space-y-2 text-xs font-mono tabular-nums"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-sans font-bold ${tierBadgeClass}`}
                        >
                          {lang === 'ur'
                            ? previewPlan.runnerTierLabelUr
                            : previewPlan.runnerTierLabelEn}
                        </span>
                        <span className="text-sky-300 font-semibold whitespace-nowrap">
                          {isUpSignal ? 'BUY' : 'SELL'} · {timeframe.toUpperCase()} · R:R {previewPlan.riskRewardTp3}
                        </span>
                      </div>

                      {/* Exact Margin & Pip Value Row (or News Spike Mode when inside active news window) */}
                      {livePattern?.newsPhase?.phase === 'NEWS_TRADE_ACTIVE' ? (
                        <div
                          data-testid="news-no-sltp-card"
                          className="px-2.5 py-2 rounded bg-amber-950/35 border border-amber-500/50 text-[10px] space-y-1 font-sans"
                        >
                          <div className="flex items-center justify-between gap-1.5 font-bold text-amber-200">
                            <span>
                              {lang === 'ur'
                                ? 'نیوز سپائک موڈ (فکسڈ مارجن / SL / TP بند)'
                                : 'News Spike Mode (No Fixed Margin / SL / TP)'}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono text-[9px] ${
                                livePattern.newsPhase.suggestedDirection === 'UP'
                                  ? 'bg-emerald-500/25 text-emerald-200'
                                  : livePattern.newsPhase.suggestedDirection === 'DOWN'
                                    ? 'bg-rose-500/25 text-rose-200'
                                    : 'bg-slate-700/60 text-slate-200'
                              }`}
                            >
                              {livePattern.newsPhase.suggestedDirection}
                            </span>
                          </div>
                          <div className="text-[9.5px] text-amber-100/90 leading-snug">
                            {lang === 'ur'
                              ? 'نیوز کے وقت تیز جھٹکے اور اسپریڈ کی وجہ سے سخت SL/TP فورا ہٹ ہو جاتا ہے، اس لیے فکسڈ مارجن، SL اور TP نہیں لگایا گیا۔ چھوٹا لاٹ استعمال کریں اور سمت پوری ہونے پر مینوئل کلوز کریں۔'
                              : 'During a news spike, spreads widen fast and tight SL/TP gets hit immediately — fixed Margin, SL & TP are skipped. Use a small lot & close manually when momentum slows.'}
                          </div>
                        </div>
                      ) : (
                        <>
                      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1 rounded bg-slate-900/90 border border-slate-700/70 text-[10px]">
                        <span className="text-amber-300 font-bold">
                          {lang === 'ur' ? 'مارجن (1:500):' : 'Margin (1:500):'}{' '}
                          <b className="text-white">
                            ~${estimateMarginRequiredUsd(asset.symbol, previewPlan.entryPrice, lotSize, 500).marginRequiredUsd.toFixed(2)}
                          </b>
                        </span>
                        <span className="text-slate-300">
                          {lang === 'ur' ? '1 پیپ =' : '1 pip ='}{' '}
                          <b className="text-cyan-200">${(previewPlan.pipValuePerStdLot * lotSize).toFixed(2)}</b>
                        </span>
                        <span className="text-slate-400">
                          {lang === 'ur' ? 'انٹری:' : 'Entry:'}{' '}
                          <b className="text-slate-100">{formatPrice(previewPlan.entryPrice, asset.decimals)}</b>
                        </span>
                      </div>

                      {/* Stop Loss with Anti-Wash Cap */}
                      <div className="flex items-center justify-between gap-1 pt-0.5">
                        <span className="text-red-400 flex items-center gap-1 font-sans font-medium">
                          <span>SL</span>
                          {previewPlan.wasSlCapped && (
                            <span
                              data-testid="sl-capped-badge"
                              className="px-1 py-px rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[9px] font-bold"
                            >
                              {lang === 'ur' ? 'سیف کیپ' : 'SAFE CAP'}
                            </span>
                          )}
                        </span>
                        <span className="text-red-300 font-semibold text-right">
                          {formatPrice(previewPlan.slPrice, asset.decimals)}{' '}
                          <span className="text-red-400/90 text-[10px]">
                            (-{previewPlan.slPips}p · -${previewPlan.slUsd.toFixed(0)})
                          </span>
                        </span>
                      </div>

                      {/* 3-Tier Profit Targets */}
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-emerald-400 font-sans">
                          TP1 <span className="text-[10px] text-slate-400">({previewPlan.riskRewardTp1})</span>
                        </span>
                        <span className="text-emerald-300 font-semibold text-right">
                          {formatPrice(previewPlan.tp1Price, asset.decimals)}{' '}
                          <span className="text-emerald-400/90 text-[10px]">
                            (+{previewPlan.tp1Pips}p · +${previewPlan.tp1Usd.toFixed(0)})
                          </span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-emerald-400 font-sans">
                          TP2 <span className="text-[10px] text-slate-400">({previewPlan.riskRewardTp2})</span>
                        </span>
                        <span className="text-emerald-300 font-semibold text-right">
                          {formatPrice(previewPlan.tp2Price, asset.decimals)}{' '}
                          <span className="text-emerald-400/90 text-[10px]">
                            (+{previewPlan.tp2Pips}p · +${previewPlan.tp2Usd.toFixed(0)})
                          </span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-cyan-300 font-sans font-semibold">
                          TP3{' '}
                          <span className="text-[10px] text-cyan-400/80">
                            {lang === 'ur' ? 'رنر' : 'Run'} ({previewPlan.riskRewardTp3})
                          </span>
                        </span>
                        <span className="text-cyan-200 font-semibold text-right">
                          {formatPrice(previewPlan.tp3Price, asset.decimals)}{' '}
                          <span className="text-cyan-300/90 text-[10px]">
                            (+{previewPlan.tp3Pips}p · +${previewPlan.tp3Usd.toFixed(0)})
                          </span>
                        </span>
                      </div>

                      {/* Safe Lot Guard / Anti-Wash Warning */}
                      <div
                        data-testid="safe-lot-guard"
                        className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded border text-[10px] font-sans ${
                          previewPlan.isSelectedLotOverRisk
                            ? 'bg-red-950/45 border-red-500/60 text-red-200'
                            : 'bg-emerald-950/25 border-emerald-500/35 text-emerald-200'
                        }`}
                      >
                        <div className="leading-tight">
                          {previewPlan.isSelectedLotOverRisk ? (
                            <span className="font-semibold">
                              {lang === 'ur'
                                ? `واش خطرہ! ${previewPlan.riskPctAtSelectedLot}% رسک · سیف لاٹ: ${previewPlan.recommendedLotSize.toFixed(2)}`
                                : `Wash Risk! ${previewPlan.riskPctAtSelectedLot}% at risk · Safe: ${previewPlan.recommendedLotSize.toFixed(2)} Lot`}
                            </span>
                          ) : (
                            <span>
                              {lang === 'ur'
                                ? `سیف رسک: ${previewPlan.riskPctAtSelectedLot}% ($${previewPlan.slUsd.toFixed(0)}) · تجویز کردہ: ${previewPlan.recommendedLotSize.toFixed(2)}`
                                : `Safe Risk: ${previewPlan.riskPctAtSelectedLot}% ($${previewPlan.slUsd.toFixed(0)}) · Rec: ${previewPlan.recommendedLotSize.toFixed(2)} Lot`}
                            </span>
                          )}
                        </div>
                        {previewPlan.isSelectedLotOverRisk && (
                          <button
                            type="button"
                            data-testid="apply-safe-lot-btn"
                            onClick={() => setLotSize(previewPlan.recommendedLotSize)}
                            className="px-2 py-0.5 rounded bg-red-500/30 hover:bg-red-500/50 border border-red-400/60 text-white font-mono font-bold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            {lang === 'ur'
                              ? `سیف ${previewPlan.recommendedLotSize.toFixed(2)}`
                              : `Use ${previewPlan.recommendedLotSize.toFixed(2)}`}
                          </button>
                        )}
                      </div>

                      {/* Break-Even Rule */}
                      <div
                        dir={lang === 'ur' ? 'rtl' : 'ltr'}
                        className={`pt-1.5 border-t border-slate-800/80 text-[10px] leading-snug text-amber-200/90 font-sans ${
                          lang === 'ur' ? 'urdu-text' : ''
                        }`}
                      >
                        {lang === 'ur' ? previewPlan.breakEvenRuleUr : previewPlan.breakEvenRuleEn}
                      </div>
                        </>
                      )}

                      {livePattern?.projectedMoveEn && (
                        <div
                          dir={lang === 'ur' ? 'rtl' : 'ltr'}
                          className={`pt-1 border-t border-slate-800/60 text-[10px] text-sky-300 font-sans ${
                            lang === 'ur' ? 'urdu-text' : ''
                          }`}
                        >
                          {lang === 'ur' ? livePattern.projectedMoveUr : livePattern.projectedMoveEn}
                        </div>
                      )}

                      {/* Forex Long-Hold Duration, 1m Sniper Entry & Ending-Point Guard */}
                      {livePattern?.forexHoldPlan && (
                        <div
                          data-testid="forex-long-hold-panel"
                          dir={lang === 'ur' ? 'rtl' : 'ltr'}
                          className={`mt-1.5 p-2 rounded-md border text-[10px] font-sans space-y-1 ${
                            livePattern.forexHoldPlan.endingPointTrap
                              ? 'bg-amber-950/40 border-amber-400/60 text-amber-100'
                              : 'bg-cyan-950/25 border-cyan-500/35 text-cyan-100'
                          } ${lang === 'ur' ? 'urdu-text' : ''}`}
                        >
                          <div className="flex items-center justify-between gap-1.5 font-mono">
                            <span className="font-bold text-cyan-200 truncate">
                              {lang === 'ur'
                                ? livePattern.forexHoldPlan.holdLabelUr
                                : livePattern.forexHoldPlan.holdLabelEn}
                            </span>
                            <span
                              className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                                livePattern.forexHoldPlan.oneMinuteConfirm.status === 'READY'
                                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                  : livePattern.forexHoldPlan.oneMinuteConfirm.status === 'OVEREXTENDED'
                                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                                    : 'bg-slate-800 border-slate-600 text-slate-300'
                              }`}
                            >
                              1m {livePattern.forexHoldPlan.oneMinuteConfirm.status}
                            </span>
                          </div>
                          <div className="text-[10px] leading-snug text-slate-200/90">
                            {lang === 'ur'
                              ? livePattern.forexHoldPlan.oneMinuteConfirm.patternUr
                              : livePattern.forexHoldPlan.oneMinuteConfirm.patternEn}
                          </div>
                          <div className="text-[9.5px] leading-snug text-slate-300/90 font-medium">
                            {livePattern.forexHoldPlan.endingPointTrap
                              ? lang === 'ur'
                                ? livePattern.forexHoldPlan.endingPointReasonUr
                                : livePattern.forexHoldPlan.endingPointReasonEn
                              : lang === 'ur'
                                ? livePattern.forexHoldPlan.lotHintUr
                                : livePattern.forexHoldPlan.lotHintEn}
                          </div>
                        </div>
                      )}

                      {/* Institutional Buyers / Sellers Footprint, Trap Radar & Long-Horizon Forecast */}
                      {livePattern?.smartMoneyTrap && (
                        <div
                          data-testid="smart-money-trap-panel"
                          dir={lang === 'ur' ? 'rtl' : 'ltr'}
                          className={`mt-1.5 p-2 rounded-md border text-[10px] font-sans space-y-1.5 ${
                            livePattern.smartMoneyTrap.activeTrap
                              ? livePattern.smartMoneyTrap.activeTrap.expectedDirection === 'UP'
                                ? 'bg-emerald-950/35 border-emerald-400/55 text-emerald-100'
                                : 'bg-rose-950/35 border-rose-400/55 text-rose-100'
                              : 'bg-slate-900/70 border-slate-700/70 text-slate-100'
                          } ${lang === 'ur' ? 'urdu-text' : ''}`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[9.5px]">
                            <span className="font-bold text-emerald-300">
                              {lang === 'ur' ? 'بائیر' : 'BUYERS'} {livePattern.smartMoneyTrap.buyerPressurePct}%
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold border text-[8.5px] ${
                                livePattern.smartMoneyTrap.activeTrap
                                  ? livePattern.smartMoneyTrap.activeTrap.expectedDirection === 'UP'
                                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                                    : 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                                  : 'bg-slate-800 border-slate-600 text-slate-300'
                              }`}
                            >
                              {livePattern.smartMoneyTrap.activeTrap
                                ? lang === 'ur'
                                  ? livePattern.smartMoneyTrap.activeTrap.kind === 'BEAR_TRAP'
                                    ? 'بیئر ٹریپ ↑'
                                    : livePattern.smartMoneyTrap.activeTrap.kind === 'BULL_TRAP'
                                      ? 'بل ٹریپ ↓'
                                      : 'فیک بریک آؤٹ'
                                  : livePattern.smartMoneyTrap.activeTrap.kind.replace('_', ' ')
                                : lang === 'ur'
                                  ? 'کوئی ٹریپ نہیں'
                                  : 'NO TRAP'}
                            </span>
                            <span className="font-bold text-rose-300">
                              {lang === 'ur' ? 'سیلر' : 'SELLERS'} {livePattern.smartMoneyTrap.sellerPressurePct}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-rose-500/35 overflow-hidden flex">
                            <div
                              className="h-full bg-emerald-400 transition-all duration-300"
                              style={{ width: `${livePattern.smartMoneyTrap.buyerPressurePct}%` }}
                            />
                          </div>
                          <div
                            className={`text-[10px] font-semibold leading-snug ${
                              livePattern.smartMoneyTrap.longHorizonDirection === 'UP'
                                ? 'text-emerald-200'
                                : livePattern.smartMoneyTrap.longHorizonDirection === 'DOWN'
                                  ? 'text-rose-200'
                                  : 'text-slate-300'
                            }`}
                          >
                            {lang === 'ur'
                              ? livePattern.smartMoneyTrap.forecastSummaryUr
                              : livePattern.smartMoneyTrap.forecastSummaryEn}
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    {/* Stake Selector */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="trade-stake-input"
                        className="block text-[11px] font-medium text-slate-400"
                      >
                        {t(lang, 'stake')}
                      </label>
                      <input
                        id="trade-stake-input"
                        type="number"
                        min={1}
                        max={100000}
                        value={stake}
                        onChange={(e) => setStake(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full h-10 px-3 bg-[#0B0F17] border border-slate-700/80 rounded-lg text-sm font-mono font-semibold tabular-nums text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <div className="grid grid-cols-4 gap-1.5">
                        {STAKE_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setStake(preset)}
                            className={`py-1.5 text-xs font-mono rounded-md border transition-colors cursor-pointer ${
                              stake === preset
                                ? 'bg-slate-800 border-slate-600 text-slate-100'
                                : 'border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            ${preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Time Expiry Selector */}
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-slate-400">
                        {t(lang, 'expiry')}
                      </span>
                      <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                        {EXPIRY_OPTIONS.map((opt) => (
                          <button
                            key={opt.seconds}
                            type="button"
                            onClick={() => onSelectExpiry(opt.seconds)}
                            className={`py-2 text-xs font-mono font-semibold rounded-lg border transition-colors cursor-pointer ${
                              expirySeconds === opt.seconds
                                ? 'bg-slate-800 border-blue-500/70 text-slate-100'
                                : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Quotex-Style Payout Summary */}
                    <div className="py-2.5 px-3 rounded-lg bg-[#0B0F17] border border-slate-800/80 flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-slate-400 font-sans">Est. Payout</span>
                      <span className="text-emerald-400 font-bold">
                        +${(stake * asset.payout).toFixed(2)}
                      </span>
                    </div>
                  </>
                )}

                {/* Active Trade Panel OR BUY/SELL Execution Buttons */}
                {activeTrade ? (
                  <div
                    data-testid="active-trade-panel"
                    className="p-3.5 rounded-lg bg-[#0B0F17] border border-slate-700 space-y-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-200">
                        {activeTrade.tradeMode === 'forex'
                          ? `${activeTrade.direction === 'UP' ? 'BUY (LONG)' : 'SELL (SHORT)'} · ${activeTrade.lotSize ?? 0.1} Lot`
                          : `${t(lang, 'activeTradeTitle')} · ${activeTrade.direction}`}
                      </span>
                      {activeTrade.tradeMode === 'forex' ? (
                        <span className="font-mono font-bold text-emerald-400">LIVE SL/TP</span>
                      ) : (
                        <span className="font-mono font-bold text-blue-400 tabular-nums">
                          {String(Math.floor(remainingSec / 60)).padStart(2, '0')}:
                          {String(remainingSec % 60).padStart(2, '0')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-slate-400">
                        Entry {formatPrice(activeTrade.entryPrice, asset.decimals)}
                      </span>
                      <span
                        className={
                          activeIsTie
                            ? 'text-amber-400 font-bold'
                            : activeIsProfit
                              ? 'text-emerald-400 font-bold'
                              : 'text-red-400 font-bold'
                        }
                      >
                        {activeIsTie
                          ? 'AT ENTRY'
                          : activeIsProfit
                            ? `PROFIT +$${(activeTrade.stake * activeTrade.payoutRate).toFixed(2)}`
                            : `LOSS -$${activeTrade.stake.toFixed(2)}`}
                      </span>
                    </div>
                    {activeTrade.tradeMode === 'forex' &&
                      activeTrade.stopLoss &&
                      activeTrade.takeProfit && (
                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                          <span className="text-red-300">
                            SL {formatPrice(activeTrade.stopLoss, asset.decimals)}
                          </span>
                          <span className="text-emerald-300">
                            TP {formatPrice(activeTrade.takeProfit, asset.decimals)}
                          </span>
                        </div>
                      )}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onManualSettle(activeTrade.id, 'PROFIT')}
                        className="py-2 px-3 text-xs font-bold bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 rounded-lg transition-colors cursor-pointer"
                      >
                        {t(lang, 'markProfit')}
                      </button>
                      <button
                        type="button"
                        onClick={() => onManualSettle(activeTrade.id, 'LOSS')}
                        className="py-2 px-3 text-xs font-bold bg-red-600/20 hover:bg-red-600/35 text-red-300 border border-red-500/40 rounded-lg transition-colors cursor-pointer"
                      >
                        {t(lang, 'markLoss')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 lg:grid-cols-1 gap-2.5 pt-1">
                    {isMarketClosed && (
                      <div className="col-span-2 lg:col-span-1 px-2.5 py-1.5 rounded border border-amber-500/40 bg-amber-950/30 text-[11px] text-amber-200 text-center font-semibold">
                        {lang === 'ur'
                          ? 'مارکیٹ بند ہے — آرڈر لاک ہیں'
                          : 'Market is Closed — Orders Halted'}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        isForexMode
                          ? onPlaceTrade(
                              'UP',
                              Math.max(10, Math.round(lotSize * 500)),
                              timeframeToSeconds(timeframe),
                              {
                                tradeMode: 'forex',
                                stopLoss: buySl,
                                takeProfit: buyTp2,
                                lotSize,
                              }
                            )
                          : onPlaceTrade('UP', stake, expirySeconds)
                      }
                      disabled={technical.currentPrice <= 0 || isMarketClosed}
                      className="w-full min-h-[48px] flex items-center justify-center gap-2 py-3 px-4 text-sm font-extrabold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ArrowUpRight className="w-5 h-5" />
                      <span>
                        {isMarketClosed
                          ? lang === 'ur'
                            ? 'مارکیٹ بند ہے'
                            : 'MARKET CLOSED'
                          : isForexMode
                            ? lang === 'ur'
                              ? 'BUY (خریدیں)'
                              : 'BUY (LONG)'
                            : t(lang, 'upBtn')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        isForexMode
                          ? onPlaceTrade(
                              'DOWN',
                              Math.max(10, Math.round(lotSize * 500)),
                              timeframeToSeconds(timeframe),
                              {
                                tradeMode: 'forex',
                                stopLoss: sellSl,
                                takeProfit: sellTp2,
                                lotSize,
                              }
                            )
                          : onPlaceTrade('DOWN', stake, expirySeconds)
                      }
                      disabled={technical.currentPrice <= 0 || isMarketClosed}
                      className="w-full min-h-[48px] flex items-center justify-center gap-2 py-3 px-4 text-sm font-extrabold bg-red-600 hover:bg-red-500 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ArrowDownRight className="w-5 h-5" />
                      <span>
                        {isMarketClosed
                          ? lang === 'ur'
                            ? 'مارکیٹ بند ہے'
                            : 'MARKET CLOSED'
                          : isForexMode
                            ? lang === 'ur'
                              ? 'SELL (بیچیں)'
                              : 'SELL (SHORT)'
                            : t(lang, 'downBtn')}
                      </span>
                    </button>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      </div>
    </div>
  );
};
