import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ClipboardList,
  FileDown,
  Globe,
  Newspaper,
  ScanLine,
  X,
} from 'lucide-react';
import { FloatingOverlayHUD } from './components/FloatingOverlayHUD';
import { BotGuidePreviewModal } from './components/BotGuidePreviewModal';
import { GlobeVideoBackground } from './components/GlobeVideoBackground';
import type { ChartFeedTelemetry, LiveQuoteSnapshot } from './components/CandlestickChart';
import type { FeedSourceType } from './utils/exnessBridge';
import { LiveScannerView, type PlaceTradeOrderOptions } from './components/LiveScannerView';
import { NewsAlertPanel } from './components/NewsAlertPanel';
import { AppUpdateBanner } from './components/AppUpdateBanner';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { setAutoUpdateTradeActive } from './utils/autoUpdate';
import { QuotexOverlayView } from './components/QuotexOverlayView';
import { TopBotBar } from './components/TopBotBar';
import { TradeJournalView } from './components/TradeJournalView';
import { useLicensedAccessScope } from './components/LicenseGate';
import abHackerDp from './assets/images/ab_hacker_dp_1798327731729.jpg';
import { ALLOWED_SYMBOLS, getAssetBySymbol } from './data/assets';
import type {
  AISignal,
  ActiveView,
  Candle,
  CurrencyStrengthSnapshot,
  Language,
  MarketIntelligenceReport,
  MarketSessionStatus,
  SpreadGuardStatus,
  Timeframe,
  TradeDirection,
  TradeRecord,
} from './types/trading';
import { computeSmartForexPipPlan, getInstrumentPipSpec } from './utils/forexRiskEngine';
import { t } from './utils/i18n';
import {
  computeJournalStats,
  computeTechnicalSummary,
  evaluateTradeOutcome,
  formatSignedCurrency,
} from './utils/indicators';
import {
  buildPipWidgetModel,
  isVoiceCurrentlySpeaking,
  playAlertToggleConfirmation,
  playConfirmedEntryAlert,
  playCycleSettledAlert,
  playGetReadyHornAlert,
  playMarketClosedAlert,
  playMarketStatusVoiceBriefing,
  playSignalSoundAndVoice,
  playTradeStartCountdownTick,
  renderPipWidgetCanvas,
  setVoiceActiveTradeLock,
  speakTradeVoice,
  subscribeVoiceActivity,
  unlockAlertAudio,
} from './utils/pipWidget';
import {
  getTradeMusicTargetVolume,
  loadTradeMusicEnabled,
  saveTradeMusicEnabled,
  startTradeMusic,
  stopTradeMusic,
  unlockTradeMusic,
} from './utils/tradeMusic';
import { startBackgroundTicker } from './utils/backgroundWorker';
import {
  CandleLruCache,
  formatTabCountdownTitle,
  getBackgroundRadarIntervalMs,
  getBackgroundSyncIntervalMs,
  shouldEmitTickerTick,
} from './utils/backgroundSyncPolicy';
import {
  diagnoseOtcLoss,
  evaluateOtcLearningGuard,
  getLatestOtcLessonForSymbol,
  getOtcLearningSummary,
  loadOtcSelfCorrectionState,
  mergeOtcSelfCorrectionStates,
  recordOtcOutcome,
  saveOtcSelfCorrectionState,
  type OtcSelfCorrectionState,
} from './utils/otcSelfCorrect';
import {
  evaluateLivePattern,
  formatExpiryLabel,
  timeframeToSeconds,
  type LivePatternReadout,
  type PriceTick,
} from './utils/patternEngine';
import {
  advanceTradeCycle,
  createInitialTradeCycle,
  lockConfirmedRadarCycle,
  lockGeminiSignalCycle,
  reconcileActiveTradeCycle,
  startNewTradeCycle,
  type TradeCycleState,
} from './utils/tradeCycle';
import {
  STORAGE_PC_WINDOW_V2_KEY,
  computeMobileViewportZoom,
  detectRealPhoneDevice,
  resolveInitialPcWindowMode,
} from './utils/mobileLayout';
import { analyzeMultiHorizons } from './utils/multiHorizonBrain';
import {
  evaluateAiProFiltersSuite,
  loadAiProFiltersConfig,
} from './utils/aiProFilters';
import { evaluateAnalystCouncil150 } from './utils/analystCouncil';
import { parseSafeJsonText } from './utils/imagePrep';
import {
  alignCandlesToBrokerSpot,
  fetchLiveBinanceFapiSpotPrice,
  fetchLiveBinanceSpotPrice,
  fetchMarketCandlesData,
  fetchMultiTimeframeBundle,
  type MultiTimeframeCandleBundle,
} from './utils/marketFeed';
import { applyLiveTickToCandles, generateSubSecondOtcTick } from './utils/liveTickEngine';
import { assessFeedAndPairQuality, isRemovedPairSymbol, isTightCrossFxSymbol } from './utils/otcQualityGuard';
import {
  ALL_FOREX_SYMBOLS,
  ALL_OTC_SYMBOLS,
  filterRadarItemsByMode,
  getVipPriorityTier,
  isOtcSymbol,
  resolveForexPairSymbol,
  resolveOtcPairSymbol,
  scanQuotexWatchlist,
  sortRadarItemsOtcFirst,
  type MarketFilterMode,
  type PairRadarItem,
} from './utils/pairRadar';
import {
  filterRadarItemsForRegion,
  filterSymbolsForRegion,
  inferCountryFromTimezone,
  isSymbolAllowedInRegion,
  normalizeCountryToRegionCode,
  pickSafeRegionFallbackSymbol,
  resolveRegionProfile,
  type RegionCode,
} from './utils/regionFilter';
import {
  buildPickupAlertCopy,
  buildPreEntryAlertCopy,
  getNotificationPermissionState,
  releaseScreenWakeLock,
  requestLockScreenNotificationPermission,
  requestScreenWakeLock,
  sendLockScreenTradeNotification,
  type NotificationPermissionState,
} from './utils/mobileAlerts';
import { APP_VERSION } from './utils/appVersion';
import { getMarketSessionStatus } from './utils/marketHours';
import { getGlobalMarketSession } from './utils/marketSessions';
import {
  analyzeMultiTimeframeMatrix,
  type MultiTimeframeMatrix,
} from './utils/tradingBrain';
import type { CanonicalSyncSnapshot } from './utils/serverSync';
import { evaluateOpenTradeReversal } from './utils/reversalGuard';
import { rankAndQueueIncomingSignals } from './utils/signalQueue';

const STORAGE_TRADES_KEY = 'ab_bot_trades_v2';
const STORAGE_LANG_KEY = 'ab_bot_lang_v1';
const STORAGE_OTC_ONLY_KEY = 'ab_bot_otc_only_v1';
const STORAGE_MARKET_FILTER_KEY = 'ab_bot_market_filter_v1';
const STORAGE_PC_WINDOW_KEY = STORAGE_PC_WINDOW_V2_KEY;
const STORAGE_COOLDOWN_UNLOCK_KEY = 'ab_bot_cooldown_unlock_v1';

function readSavedForexLotSize(): number {
  try {
    const raw = Number(localStorage.getItem('ab_bot_fx_lot_size'));
    if (Number.isFinite(raw) && raw >= 0.01 && raw <= 50) return raw;
  } catch {
    // ignore storage errors
  }
  return 0.01;
}

function sanitizeSlTpForEntry(
  direction: TradeDirection,
  entryPrice: number,
  stopLoss?: number,
  takeProfit?: number
): { stopLoss?: number; takeProfit?: number } {
  const validSl =
    typeof stopLoss === 'number' &&
    Number.isFinite(stopLoss) &&
    stopLoss > 0 &&
    ((direction === 'UP' && stopLoss < entryPrice) ||
      (direction === 'DOWN' && stopLoss > entryPrice))
      ? stopLoss
      : undefined;
  const validTp =
    typeof takeProfit === 'number' &&
    Number.isFinite(takeProfit) &&
    takeProfit > 0 &&
    ((direction === 'UP' && takeProfit > entryPrice) ||
      (direction === 'DOWN' && takeProfit < entryPrice))
      ? takeProfit
      : undefined;
  return { stopLoss: validSl, takeProfit: validTp };
}

interface DocumentPictureInPictureAPI {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
}

interface SafariVideoElement extends HTMLVideoElement {
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: string) => void;
  webkitPresentationMode?: string;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPictureAPI;
  }
}

function createInitialSeedTrades(): TradeRecord[] {
  return [];
}

function loadSavedTrades(): TradeRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_TRADES_KEY);
    if (!raw) return createInitialSeedTrades();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return createInitialSeedTrades();
    const now = Date.now();
    return parsed.filter(
      (tr: TradeRecord) => {
        if (!tr || typeof tr.id !== 'string') return false;
        if (tr.id === 'seed-1' || tr.id === 'seed-2' || tr.id === 'seed-3') return false;
        // Drop stale/corrupted ACTIVE ghost trades (e.g. old 1D trades restored with bad/expired timestamps)
        if (tr.outcome === 'ACTIVE') {
          if (!Number.isFinite(tr.expiryTime) || !Number.isFinite(tr.entryTime)) return false;
          if (tr.entryTime > tr.expiryTime || tr.expiryTime <= now) return false;
          if (tr.id.startsWith('auto-') && tr.expirySeconds >= 14400) return false;
        }
        return true;
      }
    );
  } catch {
    return createInitialSeedTrades();
  }
}

function loadSavedLang(): Language {
  try {
    const raw = localStorage.getItem(STORAGE_LANG_KEY);
    return raw === 'ur' ? 'ur' : 'en';
  } catch {
    return 'en';
  }
}

function loadSavedMarketFilter(): MarketFilterMode {
  try {
    const raw = localStorage.getItem(STORAGE_MARKET_FILTER_KEY);
    if (raw === 'otc' || raw === 'forex' || raw === 'all') return raw;
    return localStorage.getItem(STORAGE_OTC_ONLY_KEY) === '1' ? 'otc' : 'all';
  } catch {
    return 'all';
  }
}

function detectIsRealPhoneNow(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    return detectRealPhoneDevice({
      screenWidth: window.screen?.width,
      screenHeight: window.screen?.height,
      userAgent: navigator.userAgent,
      isCoarsePointer:
        typeof window.matchMedia === 'function'
          ? window.matchMedia('(pointer: coarse)').matches
          : undefined,
      maxTouchPoints: navigator.maxTouchPoints,
    });
  } catch {
    return false;
  }
}

function loadSavedPcWindow(): boolean {
  try {
    const isPhone = detectIsRealPhoneNow();
    if (isPhone) return false;
    const saved = localStorage.getItem(STORAGE_PC_WINDOW_KEY);
    const vw = typeof window !== 'undefined' ? window.innerWidth : undefined;
    const coarse =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)').matches
        : undefined;
    return resolveInitialPcWindowMode(saved, vw, coarse, isPhone);
  } catch {
    return typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
  }
}

const VALID_URL_TIMEFRAMES = new Set<Timeframe>(['1m', '2m', '5m', '10m', '15m', '30m', '1h', '2h', '4h', '1d']);

function readInitialSharedUrlState(): {
  symbol?: string;
  timeframe?: Timeframe;
  expirySeconds?: number;
  marketFilter?: MarketFilterMode;
} {
  try {
    if (typeof window === 'undefined') return {};
    const sp = new URLSearchParams(window.location.search);
    const rawSym = (sp.get('symbol') || '').toUpperCase();
    const rawTf = (sp.get('tf') || '').toLowerCase() as Timeframe;
    const rawExp = Number(sp.get('expiry') || 0);
    const rawMode = (sp.get('mode') || '').toLowerCase();
    return {
      symbol: ALLOWED_SYMBOLS.has(rawSym) ? rawSym : undefined,
      timeframe: VALID_URL_TIMEFRAMES.has(rawTf) ? rawTf : undefined,
      expirySeconds: Number.isFinite(rawExp) && rawExp >= 5 && rawExp <= 86400 ? Math.floor(rawExp) : undefined,
      marketFilter:
        rawMode === 'otc' || rawMode === 'forex' || rawMode === 'all'
          ? (rawMode as MarketFilterMode)
          : undefined,
    };
  } catch {
    return {};
  }
}

export default function App() {
  const sharedUrlInit = useMemo(() => readInitialSharedUrlState(), []);
  const [activeView, setActiveView] = useState<ActiveView>('desk');
  const [lang, setLang] = useState<Language>(loadSavedLang);
  const licensedScope = useLicensedAccessScope();
  const [marketFilter, setMarketFilter] = useState<MarketFilterMode>(() => {
    if (licensedScope === 'OTC') return 'otc';
    if (licensedScope === 'FOREX') return 'forex';
    return sharedUrlInit.marketFilter ?? loadSavedMarketFilter();
  });
  const otcOnlyMode = licensedScope === 'OTC' || marketFilter === 'otc';
  const forexOnlyMode = licensedScope === 'FOREX' || marketFilter === 'forex';
  const [regionOverride, setRegionOverride] = useState<'AUTO' | RegionCode>(() => {
    try {
      const saved = localStorage.getItem('ab_bot_region_override')?.trim().toUpperCase();
      if (saved && saved !== 'AUTO') {
        return normalizeCountryToRegionCode(saved);
      }
      return 'AUTO';
    } catch {
      return 'AUTO';
    }
  });
  const [detectedGeo, setDetectedGeo] = useState<{
    countryCode: string | null;
    city: string | null;
    source: 'header' | 'ip_api' | 'timezone' | 'private' | 'unknown';
  }>(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const inferred = inferCountryFromTimezone(tz);
      if (inferred) return { countryCode: inferred, city: null, source: 'timezone' };
    } catch {
      // ignore Intl errors
    }
    return { countryCode: null, city: null, source: 'unknown' };
  });

  const effectiveRegionCode: RegionCode = useMemo(
    () =>
      regionOverride !== 'AUTO'
        ? regionOverride
        : normalizeCountryToRegionCode(detectedGeo.countryCode),
    [regionOverride, detectedGeo.countryCode]
  );
  const activeRegionProfile = useMemo(
    () => resolveRegionProfile(effectiveRegionCode),
    [effectiveRegionCode]
  );

  const handleChangeRegion = useCallback((next: 'AUTO' | RegionCode) => {
    setRegionOverride(next);
    try {
      if (next === 'AUTO') {
        localStorage.removeItem('ab_bot_region_override');
      } else {
        localStorage.setItem('ab_bot_region_override', next);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshGeoLocation = useCallback(async () => {
    try {
      const resp = await fetch('/api/geo', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        countryCode?: string | null;
        city?: string | null;
        source?: 'header' | 'ip_api' | 'private' | 'unknown';
      };
      if (data.countryCode && (data.source === 'header' || data.source === 'ip_api')) {
        setDetectedGeo({
          countryCode: data.countryCode,
          city: data.city ?? null,
          source: data.source,
        });
        return;
      }
      // Preview/local container has a private IP with no proxy geo header — fall back to browser timezone
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const inferred = inferCountryFromTimezone(tz);
        if (inferred) {
          setDetectedGeo({ countryCode: inferred, city: null, source: 'timezone' });
          return;
        }
      } catch {
        // ignore Intl errors
      }
      setDetectedGeo({
        countryCode: null,
        city: null,
        source: data.source ?? 'unknown',
      });
    } catch {
      // keep existing geo state on offline hiccup
    }
  }, []);

  useEffect(() => {
    void refreshGeoLocation();
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void refreshGeoLocation();
    }, 60_000);
    const onVisible = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        void refreshGeoLocation();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refreshGeoLocation]);
  const [isRealPhone] = useState<boolean>(detectIsRealPhoneNow);
  const [pcWindowMode, setPcWindowMode] = useState<boolean>(loadSavedPcWindow);
  const effectivePcWindowMode = isRealPhone ? false : pcWindowMode;

  // Keep mobile-only CSS flags synced and ensure no stale destructive CSS zoom ever clips mobile views
  useEffect(() => {
    if (!isRealPhone || typeof document === 'undefined') return;
    const rootEl = document.documentElement;
    rootEl.classList.add('ab-mobile-device');
    rootEl.style.removeProperty('--ab-mobile-zoom');
    rootEl.classList.remove('ab-mobile-forced-zoom');
  }, [isRealPhone]);
  const [selectedSymbol, setSelectedSymbol] = useState<string>(() => {
    const mode = sharedUrlInit.marketFilter ?? loadSavedMarketFilter();
    if (sharedUrlInit.symbol && !isRemovedPairSymbol(sharedUrlInit.symbol)) {
      return sharedUrlInit.symbol;
    }
    if (mode === 'otc') return 'EURUSD_OTC';
    if (mode === 'forex') return 'PAXGUSDT';
    return 'EURUSDT';
  });
  const voiceMarketMode: 'forex' | 'otc' =
    forexOnlyMode || !isOtcSymbol(selectedSymbol) ? 'forex' : 'otc';
  const [timeframe, setTimeframe] = useState<Timeframe>(() => {
    const mode = sharedUrlInit.marketFilter ?? loadSavedMarketFilter();
    if (sharedUrlInit.timeframe) {
      if (mode === 'otc' && !['1m', '2m', '5m', '10m'].includes(sharedUrlInit.timeframe)) return '1m';
      return sharedUrlInit.timeframe;
    }
    return mode === 'forex' ? '15m' : '1m';
  });
  const [expirySeconds, setExpirySeconds] = useState<number>(() => {
    const mode = sharedUrlInit.marketFilter ?? loadSavedMarketFilter();
    const raw = sharedUrlInit.expirySeconds ?? (mode === 'forex' ? 900 : 60);
    if (mode !== 'forex' && ![5, 10, 30, 60, 120, 300, 600].includes(raw)) return 60;
    if (mode === 'forex' && raw < 60) return 900;
    return raw;
  });
  const [candles, setCandles] = useState<Candle[]>([]);
  const [mtfBundle, setMtfBundle] = useState<MultiTimeframeCandleBundle | null>(null);
  const [syncMtfMatrix, setSyncMtfMatrix] = useState<MultiTimeframeMatrix | null>(null);
  const [syncLivePatternState, setSyncLivePatternState] = useState<{
    key: string;
    pattern: LivePatternReadout;
    updatedAt: number;
  } | null>(null);
  const [marketIntelligence, setMarketIntelligence] = useState<MarketIntelligenceReport | null>(null);
  const [syncSpreadGuard, setSyncSpreadGuard] = useState<SpreadGuardStatus | null>(null);
  const [syncCsmSmt, setSyncCsmSmt] = useState<CurrencyStrengthSnapshot | null>(null);
  const [forexEngineProfile, setForexEngineProfile] = useState<
    import('./utils/forexEngineProfile').ForexEngineProfile
  >(() => {
    try {
      const saved = localStorage.getItem('ab_bot_fx_engine_profile_v1');
      return saved === 'LEGACY_BACKUP' ? 'LEGACY_BACKUP' : 'PRO_CORE';
    } catch {
      return 'PRO_CORE';
    }
  });
  const handleChangeForexEngineProfile = useCallback(
    (next: import('./utils/forexEngineProfile').ForexEngineProfile) => {
      setForexEngineProfile(next);
      try {
        localStorage.setItem('ab_bot_fx_engine_profile_v1', next);
      } catch {
        // ignore storage errors
      }
    },
    []
  );
  const [cooldownUnlockedAt, setCooldownUnlockedAt] = useState<number>(() => {
    try {
      localStorage.removeItem(STORAGE_COOLDOWN_UNLOCK_KEY);
    } catch {
      // ignore storage errors
    }
    return Date.now();
  });
  const [serverMarketStatus, setServerMarketStatus] = useState<{
    symbol: string;
    status: MarketSessionStatus;
  } | null>(null);
  const [radarItems, setRadarItems] = useState<PairRadarItem[]>([]);
  const [priceTicks, setPriceTicks] = useState<PriceTick[]>([]);
  const [feedSource, setFeedSource] = useState<'live' | 'simulated'>('live');
  const [isLoadingCandles, setIsLoadingCandles] = useState(true);

  const [trades, setTrades] = useState<TradeRecord[]>(loadSavedTrades);
  const [autoScan, setAutoScan] = useState(true);

  const [liveSignal, setLiveSignal] = useState<AISignal | null>(null);
  const [isScanningLive, setIsScanningLive] = useState(false);
  const [liveScanError, setLiveScanError] = useState<string | null>(null);

  const [visionSignal, setVisionSignal] = useState<AISignal | null>(null);
  const [isScanningVision, setIsScanningVision] = useState(false);
  const [visionScanError, setVisionScanError] = useState<string | null>(null);

  const [floatingHudOpen, setFloatingHudOpen] = useState(false);
  const [voiceAlerts, setVoiceAlerts] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('ab_bot_voice_alerts_v1');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [tradeMusicEnabled, setTradeMusicEnabled] = useState<boolean>(() => loadTradeMusicEnabled());
  const [isVoiceSpeaking, setIsVoiceSpeaking] = useState<boolean>(() => isVoiceCurrentlySpeaking());
  const [soundAlerts, setSoundAlerts] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('ab_bot_sound_alerts_v1');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [notifPermission, setNotifPermission] = useState<NotificationPermissionState>(() =>
    getNotificationPermissionState()
  );
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [pipActive, setPipActive] = useState(false);
  const [pipNotice, setPipNotice] = useState<string | null>(null);
  const [pipStream, setPipStream] = useState<MediaStream | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [liveTickQuote, setLiveTickQuote] = useState<{ symbol: string; price: number }>({
    symbol: '',
    price: 0,
  });
  const [feedTelemetry, setFeedTelemetry] = useState<ChartFeedTelemetry | null>(null);
  const [cycleExperience, setCycleExperience] = useState<TradeRecord[]>([]);
  const [otcSelfCorrectState, setOtcSelfCorrectState] = useState<OtcSelfCorrectionState>(
    loadOtcSelfCorrectionState
  );
  const [tradeCycle, setTradeCycle] = useState<TradeCycleState>(() =>
    createInitialTradeCycle(
      'EUR/USD',
      60,
      Date.now(),
      loadSavedMarketFilter() === 'forex' ? 'forex' : 'binary'
    )
  );
  const pipWindowRef = useRef<Window | null>(null);
  const pipCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const pipStreamRef = useRef<MediaStream | null>(null);
  const tradesRef = useRef<TradeRecord[]>(trades);
  const candlesRef = useRef<Candle[]>(candles);
  const liveQuoteRef = useRef<LiveQuoteSnapshot | null>(null);
  const loadedFeedRef = useRef<{ key: string; version: number }>({ key: '', version: 0 });
  const announcedSettledIdsRef = useRef<Set<string>>(new Set());
  const settlingOtherIdsRef = useRef<Set<string>>(new Set());
  const lastPreAlertAtRef = useRef<number>(0);
  const lastReadyAtRef = useRef<number>(0);
  const lastLockedCycleIdRef = useRef<string>('');
  const autoPlacedCycleIdsRef = useRef<Set<string>>(new Set());
  const lastVipNotifiedKeyRef = useRef<string>('');
  const lastReversalAlertKeyRef = useRef<string>('');
  const lastNewsNotifiedKeyRef = useRef<string>('');
  const lastStartTickKeyRef = useRef<string>('');
  const lastSettledCycleIdRef = useRef<string>('');
  const settledCycleIdsRef = useRef<Set<string>>(new Set());
  const pendingRadarConfirmRef = useRef<{
    symbol: string;
    direction: TradeDirection;
    confidence: number;
    patternName?: string;
    patternNameUr?: string;
    checksPassed?: number;
    totalChecks?: number;
    weightedScore?: number;
    requestedAt: number;
    expiresAt: number;
  } | null>(null);
  const lastClosedAnnouncedKeyRef = useRef<string>('');
  const lastBriefedPairRef = useRef<string>('');
  const serverOffsetMsRef = useRef<number>(0);
  const lastSyncOkAtRef = useRef<number>(0);
  const lastHiddenSyncAtRef = useRef<number>(0);
  const lastHiddenRadarAtRef = useRef<number>(0);
  const lastWorkerTickEmitRef = useRef<number>(0);
  const lastHiddenFlushRef = useRef<number>(0);
  const lastHiddenPollRef = useRef<number>(0);
  const lastHiddenOtcTickRef = useRef<number>(0);
  const candleLruCacheRef = useRef<CandleLruCache>(new CandleLruCache(60, 5 * 60_000));
  const candleAbortRef = useRef<AbortController | null>(null);
  const selectedSymbolRef = useRef<string>(selectedSymbol);
  const timeframeRef = useRef<Timeframe>(timeframe);
  useEffect(() => {
    selectedSymbolRef.current = selectedSymbol;
    timeframeRef.current = timeframe;
  }, [selectedSymbol, timeframe]);
  const hasOpenPositionRef = useRef<boolean>(false);
  const autoScanRef = useRef<boolean>(autoScan);
  useEffect(() => {
    autoScanRef.current = autoScan;
  }, [autoScan]);
  const radarItemsRef = useRef<PairRadarItem[]>(radarItems);
  useEffect(() => {
    radarItemsRef.current = radarItems;
  }, [radarItems]);
  const lastPreEntryNotifMapRef = useRef<Map<string, number>>(new Map());
  const lastRadarNotifMapRef = useRef<Map<string, number>>(new Map());
  const syncReqSeqRef = useRef<number>(0);
  const syncBackoffUntilRef = useRef<number>(0);
  const tradeCycleRef = useRef<TradeCycleState>(tradeCycle);
  const activeViewRef = useRef<ActiveView>(activeView);

  useEffect(() => {
    tradesRef.current = trades;
  }, [trades]);

  useEffect(() => {
    activeViewRef.current = activeView;
  }, [activeView]);

  // Continuously sync shared cross-device OTC self-learning state across all 100+ connected devices
  useEffect(() => {
    let active = true;
    const fetchSharedLearning = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetch('/api/otc/self-correct', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((json: { state?: OtcSelfCorrectionState } | null) => {
          if (!active || !json?.state) return;
          setOtcSelfCorrectState((prev) => {
            const merged = mergeOtcSelfCorrectionStates(prev, json.state!);
            saveOtcSelfCorrectionState(merged);
            return merged;
          });
        })
        .catch(() => undefined);
    };
    fetchSharedLearning();
    const id = window.setInterval(fetchSharedLearning, 20_000);
    const onVisible = () => {
      if (!document.hidden) fetchSharedLearning();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // First 6 seconds after a trade LOCKS on the board: emit rhythmic audible/spoken back-countdown (6 → 5 → 4 → 3 → 2 → 1)
  useEffect(() => {
    if (tradeCycle.phase !== 'LOCKED' || !tradeCycle.locked) return;
    const locked = tradeCycle.locked;
    if (!soundAlerts && !voiceAlerts) return;
    const checkStartWindow = () => {
      const elapsedSec = Math.floor((Date.now() - locked.lockedAt) / 1000);
      if (elapsedSec < 1 || elapsedSec > 6) return;
      const startLeft = Math.max(1, 7 - elapsedSec); // 6,5,4,3,2,1
      const tickKey = `${locked.id}:${startLeft}`;
      if (lastStartTickKeyRef.current === tickKey) return;
      lastStartTickKeyRef.current = tickKey;
      playTradeStartCountdownTick(startLeft, locked.direction, soundAlerts, voiceAlerts, lang);
    };
    const timer = window.setInterval(checkStartWindow, 250);
    return () => window.clearInterval(timer);
  }, [tradeCycle.phase, tradeCycle.locked, soundAlerts, voiceAlerts, lang]);

  useEffect(() => {
    candlesRef.current = candles;
  }, [candles]);

  // Low-frequency telemetry flush (600ms) so live tick canvas stays at 60fps with zero React jitter
  useEffect(() => {
    const id = window.setInterval(() => {
      const snap = liveQuoteRef.current;
      if (!snap || snap.symbol !== selectedSymbol) return;
      const next: ChartFeedTelemetry = {
        feedSource: snap.feedSource ?? (selectedSymbol.endsWith('_OTC') ? 'OTC_SYNC' : 'SWISSQUOTE_BBO'),
        exnessSymbol: snap.exnessSymbol ?? null,
        bid: snap.bid ?? null,
        ask: snap.ask ?? null,
        spreadPips: snap.spreadPips ?? null,
        latencyMs: snap.latencyMs ?? null,
      };
      setFeedTelemetry((prev) =>
        prev &&
        prev.feedSource === next.feedSource &&
        prev.exnessSymbol === next.exnessSymbol &&
        prev.spreadPips === next.spreadPips &&
        prev.latencyMs === next.latencyMs
          ? prev
          : next
      );
    }, 600);
    return () => window.clearInterval(id);
  }, [selectedSymbol]);

  useEffect(() => {
    tradeCycleRef.current = tradeCycle;
  }, [tradeCycle]);

  const asset = useMemo(() => getAssetBySymbol(selectedSymbol), [selectedSymbol]);
  const technical = useMemo(() => computeTechnicalSummary(candles), [candles]);
  const effectiveCurrentPrice =
    liveTickQuote.symbol === selectedSymbol && liveTickQuote.price > 0
      ? liveTickQuote.price
      : technical.currentPrice;
  const getLatestLivePrice = useCallback(() => {
    const q = liveQuoteRef.current;
    if (q && q.symbol === selectedSymbol && q.price > 0) {
      return q.price;
    }
    return technical.currentPrice;
  }, [selectedSymbol, technical.currentPrice]);
  const effectiveMtfBundle = useMemo(() => {
    if (!mtfBundle) return null;
    if (
      candles.length >= 12 &&
      (timeframe === '1d' ||
        timeframe === '1h' ||
        timeframe === '5m' ||
        timeframe === '2m' ||
        timeframe === '1m')
    ) {
      return {
        ...mtfBundle,
        [timeframe]: candles,
      };
    }
    return mtfBundle;
  }, [mtfBundle, candles, timeframe]);
  const multiHorizonSnapshot = useMemo(
    () => analyzeMultiHorizons(effectiveMtfBundle, candles, effectiveCurrentPrice),
    [effectiveMtfBundle, candles, effectiveCurrentPrice]
  );
  const multiHorizonRef = useRef<typeof multiHorizonSnapshot>(multiHorizonSnapshot);
  multiHorizonRef.current = multiHorizonSnapshot;
  const localMtfMatrix = useMemo(
    () => (effectiveMtfBundle ? analyzeMultiTimeframeMatrix(effectiveMtfBundle) : null),
    [effectiveMtfBundle]
  );
  const mtfMatrix = syncMtfMatrix ?? localMtfMatrix;
  const htfCandles = effectiveMtfBundle?.['1h'] ?? [];
  const htfTechnical = useMemo(
    () => (htfCandles.length >= 10 ? computeTechnicalSummary(htfCandles) : null),
    [htfCandles]
  );
  const htfTrend = mtfMatrix?.macroBias ?? htfTechnical?.trend ?? technical.trend;
  const [newsPanelOpen, setNewsPanelOpen] = useState(false);
  const [pdfGuideOpen, setPdfGuideOpen] = useState(false);
  const stats = useMemo(() => computeJournalStats(trades), [trades]);
  const experienceTrades = useMemo(
    () => [...trades, ...cycleExperience].slice(0, 30),
    [trades, cycleExperience]
  );
  const marketStatus = useMemo(() => {
    const base =
      serverMarketStatus?.symbol === selectedSymbol
        ? serverMarketStatus.status
        : getMarketSessionStatus(selectedSymbol, nowMs);
    if (!base.isOpen) return base;
    if (!isLoadingCandles && candles.length < 10) {
      return getMarketSessionStatus(selectedSymbol, nowMs, null, { hasData: false });
    }
    return base;
  }, [serverMarketStatus, selectedSymbol, nowMs, isLoadingCandles, candles.length]);

  const sessionContext = useMemo(
    () => getGlobalMarketSession(nowMs, selectedSymbol),
    [nowMs, selectedSymbol]
  );

  const isStrictOtcActive = marketFilter === 'otc' || isOtcSymbol(selectedSymbol);
  const effectiveMarketIntelligence = isStrictOtcActive ? null : marketIntelligence;
  const marketIntelRef = useRef<typeof effectiveMarketIntelligence>(effectiveMarketIntelligence);
  marketIntelRef.current = effectiveMarketIntelligence;
  const effectiveSpreadGuard = isStrictOtcActive ? null : syncSpreadGuard;
  const effectiveCsmSmt = isStrictOtcActive ? null : syncCsmSmt;
  const tfMatchedSeconds = timeframeToSeconds(timeframe);
  const effectiveExpirySeconds = forexOnlyMode
    ? tfMatchedSeconds
    : isStrictOtcActive
      ? expirySeconds > 600
        ? 60
        : expirySeconds
      : expirySeconds > Math.max(600, tfMatchedSeconds)
        ? tfMatchedSeconds
        : expirySeconds;
  // Fast Quotex OTC (5s / 10s / 30s / 1m) runs strictly on the live local 120ms tick buffer — zero 4s server lag!
  const isFastOtcMode = isStrictOtcActive && effectiveExpirySeconds <= 60;
  const expiryMatchedTf: Timeframe =
    effectiveExpirySeconds >= 86400
      ? '1d'
      : effectiveExpirySeconds >= 14400
        ? '4h'
        : effectiveExpirySeconds >= 3600
          ? '1h'
          : effectiveExpirySeconds >= 900
            ? '15m'
            : effectiveExpirySeconds >= 600
              ? '10m'
              : effectiveExpirySeconds >= 300
                ? '5m'
                : effectiveExpirySeconds >= 120
                  ? '2m'
                  : '1m';
  const mtfBundleKey = expiryMatchedTf === '10m' ? '5m' : expiryMatchedTf;
  const analysisCandles =
    !forexOnlyMode &&
    !isStrictOtcActive &&
    timeframe !== expiryMatchedTf &&
    effectiveMtfBundle?.[mtfBundleKey] &&
    effectiveMtfBundle[mtfBundleKey]!.length >= 16
      ? effectiveMtfBundle[mtfBundleKey]!
      : candles;
  const analysisTf = analysisCandles === candles ? timeframe : expiryMatchedTf;
  const analysisTechnical = useMemo(
    () => (analysisCandles === candles ? technical : computeTechnicalSummary(analysisCandles)),
    [analysisCandles, candles, technical]
  );
  const lowerTfCandles =
    effectiveMtfBundle?.['1m'] && effectiveMtfBundle['1m']!.length >= 3
      ? effectiveMtfBundle['1m']!
      : timeframe === '1m'
        ? candles
        : undefined;
  // Bucket clock to 1-second steps so the 41-book MBBS engine runs 1x/s instead of 10x/s (eliminates pair-switch stalls!)
  const nowSecondMs = Math.floor(nowMs / 1000) * 1000;
  const localLivePattern = useMemo(
    () =>
      marketStatus.isOpen
        ? evaluateLivePattern(
            analysisTechnical,
            asset.displayName,
            analysisTf,
            experienceTrades,
            effectiveExpirySeconds,
            priceTicks,
            analysisCandles,
            htfTrend,
            mtfMatrix,
            effectiveMarketIntelligence,
            nowSecondMs,
            sessionContext,
            {
              operatingMode: isStrictOtcActive ? 'otc' : 'forex',
              spreadGuard: effectiveSpreadGuard,
              csmSmt: effectiveCsmSmt,
              cooldownUnlockedAt,
              lowerTfCandles,
              forexEngineProfile,
            }
          )
        : null,
    [
      marketStatus.isOpen,
      analysisTechnical,
      asset.displayName,
      analysisTf,
      experienceTrades,
      effectiveExpirySeconds,
      priceTicks,
      analysisCandles,
      htfTrend,
      mtfMatrix,
      effectiveMarketIntelligence,
      nowSecondMs,
      sessionContext,
      isStrictOtcActive,
      forexOnlyMode,
      effectiveSpreadGuard,
      effectiveCsmSmt,
      cooldownUnlockedAt,
      lowerTfCandles,
      forexEngineProfile,
    ]
  );

  // Authoritative cross-device sync for Forex/1m+; for fast Quotex OTC (5s/10s/30s/1m), ALWAYS use
  // real-time localLivePattern fed by the tick buffer & micro-impulse engine (never tickless stale server!)
  const syncPatternKey = `${selectedSymbol}:${timeframe}:${effectiveExpirySeconds}:${marketFilter}`;
  const livePattern: LivePatternReadout | null = useMemo(() => {
    if (!marketStatus.isOpen) return null;
    const base = isFastOtcMode
      ? localLivePattern
      : syncLivePatternState &&
          syncLivePatternState.key === syncPatternKey &&
          syncLivePatternState.pattern.forexEngineProfile === forexEngineProfile &&
          Date.now() - syncLivePatternState.updatedAt < 4500 &&
          !localLivePattern?.cooldownStatus?.active
        ? syncLivePatternState.pattern
        : localLivePattern;
    if (!base) return null;
    if (
      !isStrictOtcActive &&
      !mtfMatrix &&
      (selectedSymbol === 'EURGBP' || selectedSymbol === 'EURCAD') &&
      base.direction !== 'SKIP'
    ) {
      return {
        ...base,
        direction: 'SKIP',
        confirmed: false,
        tradeVerdictStatus: 'WAIT_SETUP',
        preAlert: undefined,
        reasonEn: `Syncing multi-timeframe ${asset.displayName} confirmation before signaling — avoiding premature trade.`,
        reasonUr: `${asset.displayName} کے ملٹی ٹائم فریم ڈیٹا کی تصدیق ہو رہی ہے — غلط قبل از وقت ٹریڈ سے بچنے کے لیے انتظار کریں۔`,
      };
    }
    const quality = assessFeedAndPairQuality({
      symbol: selectedSymbol,
      source: feedSource,
      candles: analysisCandles,
      confidence: base.confidence,
    });
    if (!quality.tradable) {
      return {
        ...base,
        direction: 'SKIP',
        confirmed: false,
        tradeVerdictStatus: 'WRONG_TRADE',
        confidence: Math.min(base.confidence, quality.reasonCode === 'SIMULATED_FEED' ? 35 : 55),
        preAlert: undefined,
        reasonEn: quality.reasonEn,
        reasonUr: quality.reasonUr,
        explanationEn: quality.reasonEn,
        explanationUr: quality.reasonUr,
      };
    }
    if (isStrictOtcActive && base.confirmed && base.direction !== 'SKIP') {
      const otcGuard = evaluateOtcLearningGuard(
        otcSelfCorrectState,
        selectedSymbol,
        base.patternName,
        base.confidence,
        Date.now()
      );
      if (!otcGuard.allowed) {
        return {
          ...base,
          direction: 'SKIP',
          confirmed: false,
          tradeVerdictStatus: 'WRONG_TRADE',
          confidence: otcGuard.effectiveConfidence,
          preAlert: undefined,
          reasonEn: otcGuard.reasonEn,
          reasonUr: otcGuard.reasonUr,
          explanationEn: otcGuard.reasonEn,
          explanationUr: otcGuard.reasonUr,
        };
      }
    }
    return base;
  }, [
    marketStatus.isOpen,
    isFastOtcMode,
    syncLivePatternState,
    syncPatternKey,
    localLivePattern,
    selectedSymbol,
    feedSource,
    analysisCandles,
    isStrictOtcActive,
    otcSelfCorrectState,
    asset.displayName,
  ]);

  // Keep shareable URL query synchronized so copying/sharing the link on WhatsApp opens identical pair, mode & timeframe
  useEffect(() => {
    try {
      if (typeof window === 'undefined') return;
      const url = new URL(window.location.href);
      url.searchParams.set('symbol', selectedSymbol);
      url.searchParams.set('tf', timeframe);
      url.searchParams.set('expiry', String(effectiveExpirySeconds));
      url.searchParams.set('mode', marketFilter);
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch {
      // ignore sandboxed history errors
    }
  }, [selectedSymbol, timeframe, effectiveExpirySeconds, marketFilter]);

  const activeTrade = useMemo(
    () => trades.find((tr) => tr.outcome === 'ACTIVE' && tr.symbol === selectedSymbol) ?? null,
    [trades, selectedSymbol]
  );

  const anyActiveUserTrade = useMemo(
    () => trades.find((tr) => tr.outcome === 'ACTIVE') ?? null,
    [trades]
  );

  const otherActiveTrade = useMemo(
    () => trades.find((tr) => tr.outcome === 'ACTIVE' && tr.symbol !== selectedSymbol) ?? null,
    [trades, selectedSymbol]
  );

  useEffect(() => {
    const isTradeLocked = Boolean(
      anyActiveUserTrade ||
        tradeCycle.phase === 'GET_READY' ||
        tradeCycle.phase === 'LOCKED'
    );
    setVoiceActiveTradeLock(isTradeLocked);
    setAutoUpdateTradeActive(Boolean(anyActiveUserTrade));
  }, [anyActiveUserTrade, tradeCycle.phase]);

  // Subscribe to male voice activity so motivational music waits silently during the call and plays right after!
  useEffect(() => {
    const unsub = subscribeVoiceActivity((speaking) => {
      setIsVoiceSpeaking(speaking);
    });
    return unsub;
  }, []);

  // Unlock Web Audio & uploaded trade music on the user's very first tap/click anywhere in the app
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleFirstGesture = () => {
      unlockAlertAudio();
      unlockTradeMusic();
    };
    window.addEventListener('pointerdown', handleFirstGesture, { once: true, passive: true });
    window.addEventListener('touchstart', handleFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', handleFirstGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('touchstart', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, []);

  // Play trade music strictly while the VISIBLE current-pair trade is running (never from an invisible orphan trade on another pair!)
  const isTradeRunningForMusic = Boolean(
    activeTrade || (tradeCycle.phase === 'LOCKED' && tradeCycle.locked)
  );
  const activeMusicExpirySeconds =
    activeTrade?.expirySeconds ?? tradeCycle.locked?.expirySeconds ?? effectiveExpirySeconds;
  useEffect(() => {
    const targetVol = getTradeMusicTargetVolume({
      enabled: tradeMusicEnabled,
      hasActiveTrade: isTradeRunningForMusic,
      voiceSpeaking: isVoiceSpeaking,
      expirySeconds: activeMusicExpirySeconds,
    });
    if (targetVol > 0) {
      void startTradeMusic(targetVol);
    } else {
      stopTradeMusic(!isTradeRunningForMusic);
    }
  }, [tradeMusicEnabled, isTradeRunningForMusic, isVoiceSpeaking, activeMusicExpirySeconds]);

  useEffect(() => () => stopTradeMusic(true), []);

  const handleToggleTradeMusic = useCallback(() => {
    unlockAlertAudio();
    unlockTradeMusic();
    setTradeMusicEnabled((prev) => {
      const next = !prev;
      saveTradeMusicEnabled(next);
      return next;
    });
  }, []);

  const lastSettledTrade = useMemo(() => {
    const onSymbol = trades.find(
      (tr) => tr.symbol === selectedSymbol && (tr.outcome === 'PROFIT' || tr.outcome === 'LOSS')
    );
    if (onSymbol) return onSymbol;
    if (marketFilter === 'otc') {
      return (
        trades.find(
          (tr) => isOtcSymbol(tr.symbol) && (tr.outcome === 'PROFIT' || tr.outcome === 'LOSS')
        ) ?? null
      );
    }
    if (marketFilter === 'forex') {
      return (
        trades.find(
          (tr) => !isOtcSymbol(tr.symbol) && (tr.outcome === 'PROFIT' || tr.outcome === 'LOSS')
        ) ?? null
      );
    }
    return trades.find((tr) => tr.outcome === 'PROFIT' || tr.outcome === 'LOSS') ?? null;
  }, [trades, selectedSymbol, marketFilter]);

  const effectiveRadarItems = useMemo(() => {
    const byMode = filterRadarItemsByMode(radarItems, marketFilter);
    return marketFilter === 'forex'
      ? filterRadarItemsForRegion(byMode, effectiveRegionCode)
      : byMode;
  }, [radarItems, marketFilter, effectiveRegionCode]);

  // Auto-switch off any Forex pair that is locked in the user's detected IP / selected region (e.g. BTC/JPY in Pakistan)
  useEffect(() => {
    if (marketFilter !== 'forex') return;
    if (isSymbolAllowedInRegion(selectedSymbol, effectiveRegionCode)) return;
    const fallbackSym = pickSafeRegionFallbackSymbol(selectedSymbol, effectiveRegionCode);
    if (fallbackSym === selectedSymbol) return;
    const oldName = getAssetBySymbol(selectedSymbol).displayName;
    const newName = getAssetBySymbol(fallbackSym).displayName;
    setSelectedSymbol(fallbackSym);
    setPipNotice(
      lang === 'ur'
        ? `${oldName} ${activeRegionProfile.nameUr} میں بند/لاک ہے — خودکار طور پر ${newName} پر شفٹ کر دیا گیا ہے۔`
        : `${oldName} is locked in ${activeRegionProfile.nameEn} (${activeRegionProfile.code}) — switched to ${newName}.`
    );
  }, [marketFilter, selectedSymbol, effectiveRegionCode, activeRegionProfile, lang]);

  const singleFocusTradeLocked = Boolean(
    anyActiveUserTrade || tradeCycle.phase === 'LOCKED' || tradeCycle.phase === 'GET_READY'
  );

  const recommendedRadarItem = useMemo(() => {
    const vipOverride =
      getVipPriorityTier(selectedSymbol) === null
        ? effectiveRadarItems.find(
            (item) =>
              !item.isClosed &&
              (!item.marketStatus || item.marketStatus.isOpen) &&
              item.confirmed &&
              item.symbol !== selectedSymbol &&
              item.direction !== 'SKIP' &&
              getVipPriorityTier(item.symbol) !== null
          ) ?? null
        : null;
    if (vipOverride) return vipOverride;
    if (singleFocusTradeLocked) return null;
    return (
      effectiveRadarItems.find(
        (item) =>
          !item.isClosed &&
          item.confirmed &&
          item.symbol !== selectedSymbol &&
          item.direction !== 'SKIP'
      ) ?? null
    );
  }, [effectiveRadarItems, selectedSymbol, singleFocusTradeLocked]);

  const otherPairAlerts = useMemo(
    () =>
      singleFocusTradeLocked
        ? []
        : effectiveRadarItems
            .filter(
              (item) =>
                !item.isClosed &&
                item.symbol !== selectedSymbol &&
                ((item.confirmed && item.direction !== 'SKIP') || item.upcomingStatus === 'INCOMING')
            )
            .slice(0, 5),
    [effectiveRadarItems, selectedSymbol, singleFocusTradeLocked]
  );

  const handleEnableLockScreenAlerts = useCallback(async () => {
    unlockAlertAudio();
    const perm = await requestLockScreenNotificationPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      const locked = await requestScreenWakeLock();
      setWakeLockActive(locked);
      await sendLockScreenTradeNotification({
        title: lang === 'ur' ? 'AB Bot لاک سکرین الرٹ آن!' : 'AB Bot Lock-Screen Alerts Active!',
        body:
          lang === 'ur'
            ? 'اب گولڈ، بی ٹی سی یا کسی بھی کنفرم ٹریڈ پر موبائل فوراً الرٹ دے گا۔'
            : 'Your phone will alert you immediately when GOLD, BTC, or any confirmed trade arrives.',
        tag: 'ab-bot-lock-alert-enabled',
        urgent: false,
      });
    } else if (perm === 'denied') {
      void releaseScreenWakeLock();
      setWakeLockActive(false);
    }
  }, [lang]);

  // Notify installed/backgrounded users automatically when another OTC or Forex pair confirms
  useEffect(() => {
    if (!autoScan || notifPermission !== 'granted') return;
    const confirmedOther = effectiveRadarItems.find(
      (item) =>
        !item.isClosed &&
        (!item.marketStatus || item.marketStatus.isOpen) &&
        item.symbol !== selectedSymbol &&
        item.confirmed &&
        (item.direction === 'UP' || item.direction === 'DOWN')
    );
    if (!confirmedOther || (confirmedOther.direction !== 'UP' && confirmedOther.direction !== 'DOWN')) return;
    const now = Date.now();
    const dedupeKey = `${confirmedOther.symbol}:${confirmedOther.direction}`;
    const lastSentAt = lastRadarNotifMapRef.current.get(dedupeKey) ?? 0;
    if (now - lastSentAt < 45_000) return;
    lastRadarNotifMapRef.current.set(dedupeKey, now);
    const isOtcPair = isOtcSymbol(confirmedOther.symbol);
    const dirWord = confirmedOther.direction === 'UP' ? 'UP (BUY ▲)' : 'DOWN (SELL ▼)';
    const modeTag = isOtcPair ? 'OTC' : 'FOREX';
    const title =
      lang === 'ur'
        ? `${modeTag} سگنل تیار: ${confirmedOther.displayName} ${dirWord}`
        : `${modeTag} Signal Ready: ${confirmedOther.displayName} ${dirWord}`;
    const body =
      lang === 'ur'
        ? `کنفرمیشن ${confirmedOther.confidence}% — ایپ میں کھول کر چیک اور لاک کریں۔`
        : `${confirmedOther.confidence}% confirmation — tap to open pair & confirm entry.`;
    void sendLockScreenTradeNotification({
      title,
      body,
      tag: `ab-bot-radar-${confirmedOther.symbol}-${confirmedOther.direction}`,
      urgent: true,
    });
  }, [autoScan, notifPermission, effectiveRadarItems, selectedSymbol, lang]);

  // Keep Screen Wake Lock alive while scanning & alerts are granted so mobile doesn't sleep mid-session
  useEffect(() => {
    if (!autoScan || notifPermission !== 'granted') return;
    let active = true;
    const acquire = () => {
      if (document.visibilityState === 'visible') {
        void requestScreenWakeLock().then((ok) => {
          if (active) setWakeLockActive(ok);
        });
      }
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', acquire);
    };
  }, [autoScan, notifPermission]);

  // VIP Priority Preemption Watcher: deterministically ranks simultaneous signals so 2+ trades NEVER collide or glitch!
  useEffect(() => {
    const vipCandidates = effectiveRadarItems
      .filter(
        (item) =>
          !item.isClosed &&
          (!item.marketStatus || item.marketStatus.isOpen) &&
          getVipPriorityTier(item.symbol) !== null &&
          item.confirmed &&
          item.direction !== 'SKIP'
      )
      .map((item) => ({
        ...item,
        direction: item.direction === 'UP' ? ('UP' as const) : ('DOWN' as const),
        vipTier: getVipPriorityTier(item.symbol),
      }));
    const { primary: vipHit, totalCount } = rankAndQueueIncomingSignals(vipCandidates);
    if (!vipHit) return;

    const bucket = Math.floor(Date.now() / 120000);
    const dedupeKey = `${vipHit.symbol}:${vipHit.direction}:${bucket}`;
    if (lastVipNotifiedKeyRef.current === dedupeKey) return;
    lastVipNotifiedKeyRef.current = dedupeKey;

    const vipTier = getVipPriorityTier(vipHit.symbol);
    const copy = buildPickupAlertCopy({
      assetName: vipHit.displayName,
      direction: vipHit.direction,
      confidence: vipHit.confidence,
      lang,
      vipTier,
    });
    const queueSuffix = totalCount > 1 ? (lang === 'ur' ? ` (+${totalCount - 1} قطار میں)` : ` (+${totalCount - 1} queued)`) : '';

    void sendLockScreenTradeNotification({
      title: copy.title,
      body: `${copy.body}${queueSuffix}`,
      tag: `ab-bot-vip-${vipHit.symbol}`,
      urgent: true,
    });

    if (soundAlerts || pipActive) {
      playGetReadyHornAlert(vipHit.direction, vipHit.displayName, lang, soundAlerts || pipActive, false, marketFilter === 'forex' ? 'forex' : 'otc');
    }
    if (voiceAlerts) {
      speakTradeVoice(copy.speechText, lang, 'ENTRY');
    }
  }, [effectiveRadarItems, lang, soundAlerts, voiceAlerts, pipActive, marketFilter]);

  // Live Open-Trade Reversal / Early-Exit Guard (alerts immediately if market clearly flips against an active/locked trade!)
  const liveReversalAlert = useMemo(() => {
    const targetTrade = activeTrade
      ? {
          id: activeTrade.id,
          assetName: activeTrade.asset,
          direction: activeTrade.direction,
          entryPrice: activeTrade.entryPrice,
          stopLoss: activeTrade.stopLoss,
          takeProfit: activeTrade.takeProfit,
          startedAt: activeTrade.entryTime,
          expirySeconds: activeTrade.expirySeconds,
          mode: activeTrade.tradeMode ?? (activeTrade.expirySeconds > 300 ? 'forex' : 'binary'),
        }
      : tradeCycle.phase === 'LOCKED' && tradeCycle.locked
        ? {
            id: tradeCycle.locked.id,
            assetName: tradeCycle.locked.asset,
            direction: tradeCycle.locked.direction,
            entryPrice: tradeCycle.locked.entryPrice,
            stopLoss: tradeCycle.locked.stopLoss,
            takeProfit: tradeCycle.locked.takeProfit,
            startedAt: tradeCycle.locked.lockedAt,
            expirySeconds: tradeCycle.locked.expirySeconds,
            mode: tradeCycle.locked.mode ?? (tradeCycle.locked.expirySeconds > 300 ? 'forex' : 'binary'),
          }
        : null;
    if (!targetTrade || effectiveCurrentPrice <= 0) return null;
    // Never interrupt active Quotex OTC / short binary trades with mid-trade reversal alarms
    if (isStrictOtcActive || targetTrade.mode !== 'forex' || targetTrade.expirySeconds <= 300) {
      return null;
    }
    const liveSignalFlip =
      livePattern && livePattern.confirmed && livePattern.direction !== 'SKIP'
        ? livePattern.direction
        : null;
    return evaluateOpenTradeReversal({
      assetName: targetTrade.assetName,
      direction: targetTrade.direction,
      entryPrice: targetTrade.entryPrice,
      currentPrice: effectiveCurrentPrice,
      stopLoss: targetTrade.stopLoss,
      takeProfit: targetTrade.takeProfit,
      recentCandles: candles.slice(-6),
      atr14: technical.atr14,
      elapsedMs: Math.max(0, nowMs - targetTrade.startedAt),
      expirySeconds: targetTrade.expirySeconds,
      decimals: asset.decimals,
      marketSignalFlip: liveSignalFlip,
      mode: targetTrade.mode,
    });
  }, [activeTrade, tradeCycle.phase, tradeCycle.locked, livePattern, effectiveCurrentPrice, candles, technical.atr14, nowMs, asset.decimals, isStrictOtcActive]);

  const [dismissedReversalId, setDismissedReversalId] = useState<string | null>(null);

  // One-shot male voice + vibration + lock-screen warning when a confirmed Forex reversal hits
  useEffect(() => {
    if (!liveReversalAlert || liveReversalAlert.level !== 'REVERSE_EXIT' || isStrictOtcActive) return;
    const tradeId = activeTrade?.id ?? tradeCycle.locked?.id ?? '';
    if (!tradeId) return;
    const dedupeKey = `rev:${tradeId}`;
    if (lastReversalAlertKeyRef.current === dedupeKey) return;
    lastReversalAlertKeyRef.current = dedupeKey;

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([350, 120, 350, 120, 350]);
      } catch {
        // ignore vibration unsupported errors
      }
    }
    void sendLockScreenTradeNotification({
      title:
        lang === 'ur'
          ? `⚠ آرڈر کینسل الرٹ! ${asset.displayName}`
          : `⚠ CANCEL TRADE ALERT! ${asset.displayName}`,
      body: lang === 'ur' ? liveReversalAlert.reasonUr : liveReversalAlert.reasonEn,
      tag: `ab-bot-reversal-${tradeId}`,
      urgent: true,
    });
    if (voiceAlerts) {
      speakTradeVoice(
        lang === 'ur' ? liveReversalAlert.voiceUr : liveReversalAlert.voiceEn,
        lang,
        'MARKET_UPDATE',
        dedupeKey,
        { bypassTradeLock: true, dedupeWindowMs: 25_000 }
      );
    }
  }, [liveReversalAlert, activeTrade?.id, tradeCycle.locked?.id, asset.displayName, lang, voiceAlerts]);

  // One-shot lock-screen alert for Tomorrow's High-Impact News & 5-10m Pre-News Setup Window
  useEffect(() => {
    const nt = effectiveMarketIntelligence?.newsTarget;
    if (!nt || nt.mode === 'NONE' || nt.impact !== 'HIGH') return;
    const mins = typeof nt.minutesUntil === 'number' ? nt.minutesUntil : null;
    if (mins === null) return;
    const isPreNews5to10 = nt.mode === 'PRE_RELEASE_FREEZE' && mins >= 4 && mins <= 10;
    const isTomorrowHigh = nt.mode === 'UPCOMING_TARGET' && mins >= 360;
    if (!isPreNews5to10 && !isTomorrowHigh) return;

    const bucket = isPreNews5to10 ? 'pre10' : 'tomorrow';
    const dedupeKey = `${bucket}:${nt.country}:${nt.eventTitle}:${nt.pktTimeLabel}`;
    if (lastNewsNotifiedKeyRef.current === dedupeKey) return;
    lastNewsNotifiedKeyRef.current = dedupeKey;

    void sendLockScreenTradeNotification({
      title: isPreNews5to10
        ? lang === 'ur'
          ? `پری نیوز سیٹ اپ (5-10m): ${nt.country}`
          : `PRE-NEWS SETUP (5-10m): ${nt.country}`
        : lang === 'ur'
          ? `کل کی اہم نیوز: ${nt.country}`
          : `TOMORROW HIGH-IMPACT NEWS: ${nt.country}`,
      body: lang === 'ur' ? nt.headlineUr : nt.headlineEn,
      tag: `ab-bot-news-${bucket}-${nt.country}`,
      urgent: isPreNews5to10,
    });
  }, [effectiveMarketIntelligence?.newsTarget, lang]);

  const handleSelectAsset = useCallback(
    (nextSymbol: string) => {
      pendingRadarConfirmRef.current = null;
      const targetSymbol =
        licensedScope === 'OTC' || marketFilter === 'otc'
          ? resolveOtcPairSymbol(nextSymbol)
          : licensedScope === 'FOREX' || marketFilter === 'forex'
            ? resolveForexPairSymbol(nextSymbol)
            : nextSymbol;
      setSyncLivePatternState(null);
      lastWorkerTickEmitRef.current = 0;
      setNowMs(Date.now() + serverOffsetMsRef.current);
      setSelectedSymbol(targetSymbol);
    },
    [licensedScope, marketFilter]
  );

  // Explicit click on a top CONFIRMED alert (OPEN NOW / confirmed chip): switch to pair AND lock/open the trade once live feed confirms it.
  const handleOpenConfirmedAlert = useCallback(
    (nextSymbol: string) => {
      const targetSymbol =
        licensedScope === 'OTC' || marketFilter === 'otc'
          ? resolveOtcPairSymbol(nextSymbol)
          : licensedScope === 'FOREX' || marketFilter === 'forex'
            ? resolveForexPairSymbol(nextSymbol)
            : nextSymbol;
      const radarHit = radarItemsRef.current.find((r) => r.symbol === targetSymbol);
      const isOpenHit = Boolean(
        radarHit &&
          !radarHit.isClosed &&
          (!radarHit.marketStatus || radarHit.marketStatus.isOpen)
      );
      if (isOpenHit && radarHit && radarHit.confirmed && radarHit.direction !== 'SKIP') {
        const now = Date.now();
        pendingRadarConfirmRef.current = {
          symbol: targetSymbol,
          direction: radarHit.direction,
          confidence: radarHit.confidence,
          patternName: radarHit.patternName,
          patternNameUr: radarHit.patternNameUr,
          checksPassed: radarHit.checksPassed,
          totalChecks: radarHit.totalChecks,
          weightedScore: radarHit.weightedScore,
          requestedAt: now,
          expiresAt: now + 12_000,
        };
      } else {
        pendingRadarConfirmRef.current = null;
      }
      setSyncLivePatternState(null);
      setSelectedSymbol(targetSymbol);
    },
    [licensedScope, marketFilter]
  );

  // Keep browser tab title updated with live countdown seconds even when user is in Quotex/Exness/another tab
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const locked = tradeCycle.phase === 'LOCKED' ? tradeCycle.locked : null;
    if (activeTrade) {
      document.title = formatTabCountdownTitle({
        activeDirection: activeTrade.direction,
        activeAsset: activeTrade.asset,
        expiresAtMs: activeTrade.expiryTime,
        nowMs,
      });
    } else if (locked) {
      document.title = formatTabCountdownTitle({
        activeDirection: locked.direction,
        activeAsset: locked.asset,
        expiresAtMs: locked.expiresAt,
        nowMs,
      });
    } else if (tradeCycle.phase === 'GET_READY' && tradeCycle.pending) {
      document.title = formatTabCountdownTitle({
        isGetReady: true,
        readyAsset: asset.displayName,
        nowMs,
      });
    } else {
      document.title = formatTabCountdownTitle({ nowMs });
    }
  }, [activeTrade, tradeCycle.phase, tradeCycle.locked, tradeCycle.pending, asset.displayName, nowMs]);

  // Enforce key accessScope live whenever Admin changes a key's scope or user unlocks with OTC/FOREX-only key
  useEffect(() => {
    if (licensedScope === 'OTC') {
      if (marketFilter !== 'otc') setMarketFilter('otc');
      if (!isOtcSymbol(selectedSymbol)) setSelectedSymbol(resolveOtcPairSymbol(selectedSymbol));
      if (!['1m', '2m', '5m', '10m'].includes(timeframe)) setTimeframe('1m');
      if (![5, 10, 30, 60, 120, 300, 600].includes(expirySeconds)) setExpirySeconds(60);
    } else if (licensedScope === 'FOREX') {
      if (marketFilter !== 'forex') setMarketFilter('forex');
      if (isOtcSymbol(selectedSymbol)) setSelectedSymbol(resolveForexPairSymbol(selectedSymbol, Date.now()));
      if (expirySeconds < 60) setExpirySeconds(900);
    }
  }, [licensedScope, marketFilter, selectedSymbol, timeframe, expirySeconds]);

  const handleToggleOtcOnly = useCallback(() => {
    if (licensedScope === 'FOREX' || licensedScope === 'OTC') return;
    setMarketFilter((prev) => {
      const next: MarketFilterMode = prev === 'otc' ? 'all' : 'otc';
      if (next === 'otc') {
        setSelectedSymbol((curr) => resolveOtcPairSymbol(curr));
        setTimeframe((tf) => (['1m', '2m', '5m', '10m'].includes(tf) ? tf : '1m'));
        setExpirySeconds((sec) => ([5, 10, 30, 60, 120, 300, 600].includes(sec) ? sec : 60));
      }
      return next;
    });
  }, [licensedScope]);

  const handleToggleForexOnly = useCallback(() => {
    if (licensedScope === 'OTC' || licensedScope === 'FOREX') return;
    setMarketFilter((prev) => {
      const next: MarketFilterMode = prev === 'forex' ? 'all' : 'forex';
      if (next === 'forex') {
        setSelectedSymbol((curr) => resolveForexPairSymbol(curr, Date.now()));
        setExpirySeconds((sec) => (sec >= 60 ? sec : 900));
      } else {
        setTimeframe((tf) => (tf === '4h' ? '1h' : tf));
      }
      return next;
    });
  }, [licensedScope]);

  const handleSelectTimeframe = useCallback(
    (nextTf: Timeframe) => {
      setTimeframe(nextTf);
      const nextSec = timeframeToSeconds(nextTf);
      const effectiveNextSec = isStrictOtcActive
        ? Math.min(600, Math.max(5, expirySeconds > 600 ? Math.min(600, nextSec) : expirySeconds))
        : nextSec;
      if (isStrictOtcActive) {
        setExpirySeconds((curr) => (curr > 600 ? Math.min(600, nextSec) : curr));
      } else {
        // Always lock trade duration to the selected timeframe (1m -> 60s, 15m -> 900s, never stale 1D!)
        setExpirySeconds(nextSec);
      }
      // Clear mismatched oversized auto-* ACTIVE ghost timers when switching to a shorter timeframe
      const maxAllowedActiveSec = Math.max(600, Math.round(effectiveNextSec * 1.6));
      setTrades((prev) => {
        const hasOversized = prev.some(
          (tr) =>
            tr.outcome === 'ACTIVE' &&
            tr.id.startsWith('auto-') &&
            tr.expirySeconds > maxAllowedActiveSec
        );
        if (!hasOversized) return prev;
        return prev.filter(
          (tr) =>
            !(
              tr.outcome === 'ACTIVE' &&
              tr.id.startsWith('auto-') &&
              tr.expirySeconds > maxAllowedActiveSec
            )
        );
      });
    },
    [isStrictOtcActive, expirySeconds]
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_TRADES_KEY, JSON.stringify(trades));
    } catch {
      // ignore storage errors
    }
  }, [trades]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LANG_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_MARKET_FILTER_KEY, marketFilter);
      localStorage.setItem(STORAGE_OTC_ONLY_KEY, marketFilter === 'otc' ? '1' : '0');
    } catch {
      // ignore
    }
  }, [marketFilter]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PC_WINDOW_KEY, pcWindowMode ? '1' : '0');
    } catch {
      // ignore
    }
  }, [pcWindowMode]);

  // Cooldown auto-lock is intentionally session-only and clears whenever the app is closed and reopened.

  const handleResetCooldown = useCallback(() => {
    setCooldownUnlockedAt(Date.now());
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('ab_bot_sound_alerts_v1', soundAlerts ? '1' : '0');
    } catch {
      // ignore
    }
  }, [soundAlerts]);

  useEffect(() => {
    try {
      localStorage.setItem('ab_bot_voice_alerts_v1', voiceAlerts ? '1' : '0');
    } catch {
      // ignore
    }
  }, [voiceAlerts]);

  // Unlock Web Audio cleanly on the first tap/keypress so mobile horn & voice alerts fire reliably
  useEffect(() => {
    const unlock = () => {
      unlockAlertAudio();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const handleToggleSoundAlerts = useCallback(() => {
    const next = !soundAlerts;
    setSoundAlerts(next);
    if (next) {
      unlockAlertAudio();
      playAlertToggleConfirmation('sound', true, voiceAlerts, lang, voiceMarketMode);
    }
  }, [soundAlerts, voiceAlerts, lang, voiceMarketMode]);

  const handleToggleVoiceAlerts = useCallback(() => {
    const next = !voiceAlerts;
    setVoiceAlerts(next);
    if (next) {
      unlockAlertAudio();
      playAlertToggleConfirmation('voice', soundAlerts, true, lang, voiceMarketMode);
    }
  }, [voiceAlerts, soundAlerts, lang, voiceMarketMode]);

  // Web Worker clock keeps countdown seconds, settlement & scanning LIVE even when user switches tabs or opens Exness/Quotex
  useEffect(() => {
    const syncClockNow = (ts: number) => {
      const isHidden = typeof document !== 'undefined' && document.hidden;
      if (!shouldEmitTickerTick(ts, lastWorkerTickEmitRef.current, isHidden)) return;
      if (!isHidden && lastWorkerTickEmitRef.current > 0 && ts - lastWorkerTickEmitRef.current < 450) {
        return;
      }
      lastWorkerTickEmitRef.current = ts;
      setNowMs(ts + serverOffsetMsRef.current);
      const q = liveQuoteRef.current;
      if (q && q.price > 0) {
        setLiveTickQuote((prev) =>
          prev.symbol === q.symbol && prev.price === q.price
            ? prev
            : { symbol: q.symbol, price: q.price }
        );
      }
    };
    const ticker = startBackgroundTicker(500, syncClockNow);
    const handleWakeUp = () => {
      lastWorkerTickEmitRef.current = 0;
      const now = Date.now();
      setNowMs(now + serverOffsetMsRef.current);
      const q = liveQuoteRef.current;
      if (q && q.price > 0) {
        setLiveTickQuote({ symbol: q.symbol, price: q.price });
      }
    };
    document.addEventListener('visibilitychange', handleWakeUp);
    window.addEventListener('focus', handleWakeUp);
    window.addEventListener('pageshow', handleWakeUp);
    return () => {
      ticker.stop();
      document.removeEventListener('visibilitychange', handleWakeUp);
      window.removeEventListener('focus', handleWakeUp);
      window.removeEventListener('pageshow', handleWakeUp);
    };
  }, []);

  const recordPriceTick = useCallback((latestCandles: Candle[]) => {
    const lastClose = latestCandles[latestCandles.length - 1]?.close;
    if (typeof lastClose !== 'number' || lastClose <= 0) return;
    setPriceTicks((prev) => {
      const nowMs = Date.now();
      const lastTick = prev[prev.length - 1];
      if (lastTick && nowMs - lastTick.timeMs < 100 && lastTick.price === lastClose) return prev;
      return [...prev.slice(-119), { timeMs: nowMs, price: lastClose }];
    });
  }, []);

  const commitSeedCandles = useCallback(
    (sym: string, tf: Timeframe, seeded: Candle[], source: 'live' | 'simulated') => {
      const now = Date.now() + serverOffsetMsRef.current;
      const prevLive = liveQuoteRef.current;
      const symAsset = getAssetBySymbol(sym);
      const isAnchoredMetal = Boolean(symAsset.binanceFapiSymbol && symAsset.swissquotePair);
      const latestClose = seeded[seeded.length - 1]?.close ?? 0;
      const sameBasis =
        !isAnchoredMetal ||
        prevLive?.feedSource === 'SWISSQUOTE_BBO' ||
        prevLive?.feedSource === 'EXNESS_MT5';
      const withinBasisTolerance =
        latestClose <= 0 ||
        !prevLive ||
        Math.abs(prevLive.price - latestClose) / latestClose <= 0.0022;
      const keepFresherLive =
        prevLive !== null &&
        prevLive.symbol === sym &&
        prevLive.price > 0 &&
        now - prevLive.timeMs < 1500 &&
        sameBasis &&
        withinBasisTolerance;
      const decimals = symAsset.decimals;
      const merged =
        keepFresherLive && prevLive
          ? applyLiveTickToCandles(seeded, prevLive.price, now, tf, decimals)
          : seeded;
      if (!keepFresherLive && latestClose > 0) {
        liveQuoteRef.current = {
          symbol: sym,
          price: latestClose,
          timeMs: now,
          feedSource: isAnchoredMetal ? 'SWISSQUOTE_BBO' : prevLive?.feedSource,
        };
        setLiveTickQuote({ symbol: sym, price: latestClose });
      }
      candlesRef.current = merged;
      loadedFeedRef.current = {
        key: `${sym}:${tf}`,
        version: loadedFeedRef.current.version + 1,
      };
      candleLruCacheRef.current.set(sym, tf, merged, source, Date.now());
      if (sym === selectedSymbolRef.current && tf === timeframeRef.current) {
        setCandles(merged);
        setFeedSource(source);
        setIsLoadingCandles(false);
        recordPriceTick(merged);
      }
    },
    [recordPriceTick]
  );

  const fetchCandles = useCallback(
    async (sym: string, tf: Timeframe, showSpinner: boolean, signal?: AbortSignal) => {
      if (showSpinner && sym === selectedSymbolRef.current && tf === timeframeRef.current) {
        setIsLoadingCandles(true);
      }
      try {
        const resp = await fetch(
          `/api/market/candles?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(tf)}&limit=220`,
          { credentials: 'same-origin', signal }
        );
        if (signal?.aborted) return;
        if (resp.ok) {
          const parsed = parseSafeJsonText<{
            source: 'live' | 'simulated';
            candles: Candle[];
          }>(await resp.text(), resp.status);
          if (
            !signal?.aborted &&
            parsed.ok &&
            Array.isArray(parsed.data.candles) &&
            parsed.data.candles.length > 0
          ) {
            commitSeedCandles(sym, tf, parsed.data.candles, parsed.data.source);
            return;
          }
        }
        if (signal?.aborted) return;
        // Direct browser fallback (ensures live Binance + OTC charts work on Vercel / static hosts even if /api is unreachable)
        const direct = await fetchMarketCandlesData(sym, tf, 220);
        if (!signal?.aborted && direct.candles.length > 0) {
          commitSeedCandles(sym, tf, direct.candles, direct.source);
        }
      } catch (err) {
        if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        try {
          const direct = await fetchMarketCandlesData(sym, tf, 220);
          if (!signal?.aborted && direct.candles.length > 0) {
            commitSeedCandles(sym, tf, direct.candles, direct.source);
          }
        } catch {
          // keep existing candles
        }
      } finally {
        if (showSpinner && sym === selectedSymbolRef.current && tf === timeframeRef.current) {
          setIsLoadingCandles(false);
        }
      }
    },
    [commitSeedCandles]
  );

  // Clear stale AI signals & MTF snapshot immediately when switching pair, timeframe, or expiry
  useEffect(() => {
    setLiveSignal(null);
    setLiveScanError(null);
  }, [selectedSymbol, timeframe, expirySeconds]);

  // Instant cached pair switch (0ms on revisited pairs) + immediate parallel candle fetch (no 3.5s stall!)
  useEffect(() => {
    candleAbortRef.current?.abort();
    const controller = new AbortController();
    candleAbortRef.current = controller;

    setVisionSignal(null);
    setVisionScanError(null);
    setMtfBundle(null);
    setSyncMtfMatrix(null);
    setMarketIntelligence(null);
    setSyncSpreadGuard(null);
    setSyncCsmSmt(null);
    setServerMarketStatus(null);
    lastSyncOkAtRef.current = 0;

    const cached = candleLruCacheRef.current.get(selectedSymbol, timeframe, Date.now());
    if (cached && cached.candles.length > 0) {
      const lastClose = cached.candles[cached.candles.length - 1]?.close ?? 0;
      candlesRef.current = cached.candles;
      loadedFeedRef.current = {
        key: `${selectedSymbol}:${timeframe}`,
        version: loadedFeedRef.current.version + 1,
      };
      setCandles(cached.candles);
      setFeedSource(cached.source);
      setIsLoadingCandles(false);
      if (lastClose > 0) {
        liveQuoteRef.current = { symbol: selectedSymbol, price: lastClose, timeMs: Date.now() };
        setLiveTickQuote({ symbol: selectedSymbol, price: lastClose });
      }
      // Refresh silently in background without showing spinner
      void fetchCandles(selectedSymbol, timeframe, false, controller.signal);
    } else {
      const radarHit = radarItemsRef.current.find((r) => r.symbol === selectedSymbol && r.price > 0);
      candlesRef.current = [];
      setCandles([]);
      setFeedSource('live');
      setIsLoadingCandles(true);
      if (radarHit && radarHit.price > 0) {
        liveQuoteRef.current = { symbol: selectedSymbol, price: radarHit.price, timeMs: Date.now() };
        setLiveTickQuote({ symbol: selectedSymbol, price: radarHit.price });
      } else {
        setLiveTickQuote({ symbol: selectedSymbol, price: 0 });
        liveQuoteRef.current = null;
      }
      // Paint fast chart candles immediately in parallel with heavier /api/market/sync
      void fetchCandles(selectedSymbol, timeframe, true, controller.signal);
    }

    return () => {
      controller.abort();
    };
  }, [selectedSymbol, timeframe, fetchCandles]);

  // Immediately clear any stale signal when a market closes or lacks data, and announce market status via voice calmly once per pair.
  useEffect(() => {
    if (!marketStatus.isOpen) {
      setLiveSignal(null);
      setTradeCycle((prev) => {
        if (prev.phase === 'WAITING' && !prev.preAlert && !prev.pending && !prev.locked) {
          return prev;
        }
        // Never abruptly cancel an active LOCKED running trade on a brief feed/status flicker
        if (prev.phase === 'LOCKED' && prev.locked && Date.now() < prev.locked.expiresAt) {
          return prev;
        }
        return createInitialTradeCycle(
          asset.displayName,
          effectiveExpirySeconds,
          Date.now(),
          forexOnlyMode ? 'forex' : 'binary'
        );
      });
      const closedKey = `${selectedSymbol}:${marketStatus.statusLabelEn}`;
      if (lastClosedAnnouncedKeyRef.current !== closedKey) {
        lastClosedAnnouncedKeyRef.current = closedKey;
        playMarketClosedAlert(asset.displayName, lang, soundAlerts, voiceAlerts, voiceMarketMode);
      }
      return;
    }

    lastClosedAnnouncedKeyRef.current = '';
    if (
      !isLoadingCandles &&
      candles.length >= 10 &&
      voiceAlerts &&
      lastBriefedPairRef.current !== selectedSymbol
    ) {
      const isInitialLoad = lastBriefedPairRef.current === '';
      lastBriefedPairRef.current = selectedSymbol;
      if (!isInitialLoad) {
        playMarketStatusVoiceBriefing({
          assetName: asset.displayName,
          direction: livePattern?.confirmed ? livePattern.direction : 'SKIP',
          confidence: livePattern?.confidence,
          expiryLabel: formatExpiryLabel(effectiveExpirySeconds),
          trend: technical.trend,
          marketMode: voiceMarketMode,
          lang,
          speakVoice: voiceAlerts,
          manual: false,
        });
      }
    }
  }, [
    marketStatus.isOpen,
    marketStatus.statusLabelEn,
    selectedSymbol,
    asset.displayName,
    effectiveExpirySeconds,
    forexOnlyMode,
    voiceMarketMode,
    isLoadingCandles,
    candles.length,
    voiceAlerts,
    soundAlerts,
    lang,
    livePattern,
    technical.trend,
  ]);

  const hasOpenPositionOnPair = Boolean(activeTrade || tradeCycle.phase === 'LOCKED');
  useEffect(() => {
    hasOpenPositionRef.current = hasOpenPositionOnPair;
  }, [hasOpenPositionOnPair]);

  // Authoritative Synchronized Server Feed (/api/market/sync):
  // Guarantees 100+ simultaneous mobile & desktop users see 100% identical prices, signals, timers & OTC radar.
  useEffect(() => {
    let cancelled = false;
    const pullSync = async () => {
      if (Date.now() < syncBackoffUntilRef.current) return;
      const seq = ++syncReqSeqRef.current;
      try {
        const reqStartedAt = Date.now();
        const resp = await fetch(
          `/api/market/sync?symbol=${encodeURIComponent(selectedSymbol)}&timeframe=${encodeURIComponent(timeframe)}&expiry=${effectiveExpirySeconds}&marketFilter=${marketFilter}&otcOnly=${otcOnlyMode ? '1' : '0'}&region=${encodeURIComponent(effectiveRegionCode)}`,
          { credentials: 'same-origin' }
        );
        if (resp.status === 429) {
          syncBackoffUntilRef.current = Date.now() + 30_000;
          return;
        }
        if (!resp.ok) return;
        const parsed = parseSafeJsonText<CanonicalSyncSnapshot>(await resp.text(), resp.status);
        const reqFinishedAt = Date.now();
        if (!parsed.ok || cancelled || seq !== syncReqSeqRef.current) return;

        const snap = parsed.data;
        if (snap.symbol !== selectedSymbol || snap.timeframe !== timeframe) return;

        lastSyncOkAtRef.current = reqFinishedAt;
        if (snap.serverNowMs > 0) {
          const rttMs = Math.max(0, reqFinishedAt - reqStartedAt);
          if (rttMs <= 4000) {
            const rttHalf = Math.round(rttMs / 2);
            const estimatedServerNow = snap.serverNowMs + rttHalf;
            const rawOffset = estimatedServerNow - reqFinishedAt;
            // Clamp clock correction to ±15s and ignore tiny <1.5s jitter so a slow network response
            // can never chop 30s off a running 1m countdown or freeze it at 60s.
            const clampedOffset = Math.max(-15_000, Math.min(15_000, rawOffset));
            serverOffsetMsRef.current = Math.abs(rawOffset) > 1500 ? clampedOffset : 0;
            setNowMs((prev) => {
              const candidate = Date.now() + serverOffsetMsRef.current;
              return Math.abs(candidate - prev) > 10_000 && tradeCycleRef.current.phase === 'LOCKED'
                ? prev
                : candidate;
            });
          }
        }

        if (snap.marketStatus) {
          setServerMarketStatus((prev) =>
            prev &&
            prev.symbol === snap.symbol &&
            prev.status.isOpen === snap.marketStatus.isOpen &&
            prev.status.statusLabelEn === snap.marketStatus.statusLabelEn
              ? prev
              : { symbol: snap.symbol, status: snap.marketStatus }
          );
        }

        const snapIsOpen = snap.marketStatus ? snap.marketStatus.isOpen : true;

        if (Array.isArray(snap.candles) && snap.candles.length > 0) {
          const currentQuote = liveQuoteRef.current;
          const hasRealtimeTransport =
            Boolean(asset.binanceSymbol) ||
            Boolean(asset.binanceFapiSymbol) ||
            !isOtcSymbol(selectedSymbol);
          const hasFresherWsQuote =
            snapIsOpen &&
            hasRealtimeTransport &&
            Boolean(currentQuote) &&
            currentQuote!.symbol === selectedSymbol &&
            Date.now() - currentQuote!.timeMs < 1500;
          if (!hasFresherWsQuote) {
            commitSeedCandles(selectedSymbol, timeframe, snap.candles, snap.source);
          } else {
            const patched = applyLiveTickToCandles(
              snap.candles,
              currentQuote!.price,
              Date.now() + serverOffsetMsRef.current,
              timeframe,
              asset.decimals
            );
            candlesRef.current = patched;
            setCandles(patched);
            setFeedSource(snap.source);
          }
          setIsLoadingCandles(false);
        }

        if (snap.mtfMatrix) {
          setSyncMtfMatrix(snap.mtfMatrix);
        }
        if (marketFilter === 'otc' || isOtcSymbol(selectedSymbol)) {
          setMarketIntelligence(null);
          setSyncSpreadGuard(null);
          setSyncCsmSmt(null);
        } else {
          if (snap.marketIntelligence) {
            setMarketIntelligence(snap.marketIntelligence);
          }
          setSyncSpreadGuard(snap.spreadGuard ?? null);
          setSyncCsmSmt(snap.csmSmt ?? null);
        }
        if (snap.livePattern) {
          setSyncLivePatternState({
            key: `${snap.symbol}:${snap.timeframe}:${effectiveExpirySeconds}:${marketFilter}`,
            pattern: snap.livePattern,
            updatedAt: reqFinishedAt,
          });
        }
        if (Array.isArray(snap.radarItems) && snap.radarItems.length > 0) {
          const sorted = sortRadarItemsOtcFirst(snap.radarItems);
          const filtered = filterRadarItemsByMode(sorted, marketFilter);
          setRadarItems(
            marketFilter === 'forex'
              ? filterRadarItemsForRegion(filtered, effectiveRegionCode)
              : filtered
          );
        }

        if (snap.otcLearning) {
          setOtcSelfCorrectState((prev) => {
            const merged = mergeOtcSelfCorrectionStates(prev, snap.otcLearning!);
            saveOtcSelfCorrectionState(merged);
            return merged;
          });
        }

        // Do NOT let stale tickless server cycle frames overwrite fast live-tick Quotex OTC (5s/10s/30s/1m) cycles,
        // and NEVER fire background reference-chart locks/alerts while the user is in Connect Quotex screen scan mode.
        const snapFeedQuality = assessFeedAndPairQuality({
          symbol: selectedSymbol,
          source: snap.source,
          candles: Array.isArray(snap.candles) && snap.candles.length > 0 ? snap.candles : candlesRef.current,
          confidence: snap.livePattern?.confidence,
        });
        if (snap.tradeCycle && !isFastOtcMode && activeViewRef.current !== 'quotex') {
          const prevCycle = tradeCycleRef.current;
          const hasAnyExternalTrade = Boolean(tradesRef.current.find((tr) => tr.outcome === 'ACTIVE'));
          const serverSyncedNow = Date.now() + serverOffsetMsRef.current;
          const incomingRejected =
            snap.tradeCycle.phase === 'LOCKED' &&
            snap.tradeCycle.locked &&
            (settledCycleIdsRef.current.has(snap.tradeCycle.locked.id) ||
              snap.tradeCycle.locked.expiresAt <= serverSyncedNow);
          const incomingCouncilReport =
            prevCycle.phase === 'WAITING' &&
            (snap.tradeCycle.phase === 'PRE_ALERT' ||
              snap.tradeCycle.phase === 'GET_READY' ||
              snap.tradeCycle.phase === 'LOCKED')
              ? evaluateAnalystCouncil150({
                  symbol: selectedSymbol,
                  timeframe,
                  expirySeconds: effectiveExpirySeconds,
                  livePattern: snap.livePattern ?? livePattern,
                  candles:
                    Array.isArray(snap.candles) && snap.candles.length > 0
                      ? snap.candles
                      : candlesRef.current,
                  currentPrice: getLatestLivePrice(),
                  nowMs: serverSyncedNow,
                  isOtcMode: isStrictOtcActive || !forexOnlyMode,
                  marketIntelligence:
                    isStrictOtcActive || !forexOnlyMode
                      ? null
                      : snap.marketIntelligence ?? marketIntelRef.current,
                  multiHorizon:
                    isStrictOtcActive || !forexOnlyMode ? null : multiHorizonRef.current,
                })
              : null;
          // Only veto incoming confirmed server transitions on real safety risks (risk veto, infighting, late chase)
          // so desktop/PC browsers never silently drop valid trades over a 1-2 vote stale client cache delta.
          const incomingCouncilBlocked = Boolean(
            incomingCouncilReport &&
              !incomingCouncilReport.ownerDecision.approved &&
              (incomingCouncilReport.riskVetoActive ||
                incomingCouncilReport.ownerDecision.balanceStatus === 'INFIGHTING' ||
                incomingCouncilReport.ownerDecision.timingStatus === 'LATE_CHASE')
          );
          const nextCycle =
            incomingRejected || incomingCouncilBlocked
              ? prevCycle
              : reconcileActiveTradeCycle(
                  prevCycle,
                  snap.tradeCycle,
                  serverSyncedNow,
                  hasAnyExternalTrade
                );
          setTradeCycle(nextCycle);

          if (!snapIsOpen || !snapFeedQuality.tradable) {
            return;
          }

          setVoiceActiveTradeLock(
            hasAnyExternalTrade ||
              nextCycle.phase === 'GET_READY' ||
              nextCycle.phase === 'LOCKED'
          );

          if (
            !hasAnyExternalTrade &&
            nextCycle.phase === 'PRE_ALERT' &&
            nextCycle.preAlert &&
            lastPreAlertAtRef.current !== nextCycle.preAlert.startedAt
          ) {
            // Track transition without firing panic voice/alarm for unconfirmed setups that may abort
            lastPreAlertAtRef.current = nextCycle.preAlert.startedAt;
          }

          if (
            !hasAnyExternalTrade &&
            nextCycle.phase === 'GET_READY' &&
            nextCycle.pending &&
            lastReadyAtRef.current !== nextCycle.pending.startedAt
          ) {
            lastReadyAtRef.current = nextCycle.pending.startedAt;
            // Subtle chime + 1-2s pre-entry lock-screen notification (deduplicated per pair/direction)
            playGetReadyHornAlert(
              nextCycle.pending.direction,
              asset.displayName,
              lang,
              soundAlerts,
              false,
              voiceMarketMode
            );
            const preKey = `${asset.symbol}:${nextCycle.pending.direction}`;
            const nowNotif = Date.now();
            if (nowNotif - (lastPreEntryNotifMapRef.current.get(preKey) ?? 0) >= 12_000) {
              lastPreEntryNotifMapRef.current.set(preKey, nowNotif);
              const secsAway = Math.max(
                1,
                Math.min(3, Math.ceil((nextCycle.pending.verifyUntil - serverSyncedNow) / 1000))
              );
              const preCopy = buildPreEntryAlertCopy({
                assetName: asset.displayName,
                direction: nextCycle.pending.direction,
                confidence: nextCycle.pending.confidence,
                secondsAway: secsAway,
                marketMode: isOtcSymbol(asset.symbol) ? 'otc' : 'forex',
                lang,
                vipTier: getVipPriorityTier(asset.symbol),
              });
              void sendLockScreenTradeNotification({
                title: preCopy.title,
                body: preCopy.body,
                tag: `ab-bot-pre-${asset.symbol}-${nextCycle.pending.direction}`,
                urgent: true,
              });
            }
          }

          if (
            nextCycle.phase === 'LOCKED' &&
            nextCycle.locked &&
            lastLockedCycleIdRef.current !== nextCycle.locked.id &&
            !settledCycleIdsRef.current.has(nextCycle.locked.id) &&
            nextCycle.locked.expirySeconds > 0 &&
            nextCycle.locked.expiresAt > serverSyncedNow &&
            serverSyncedNow - nextCycle.locked.lockedAt <=
              Math.min(8000, Math.max(2500, Math.round(nextCycle.locked.expirySeconds * 1000 * 0.15)))
          ) {
            lastLockedCycleIdRef.current = nextCycle.locked.id;
            const lockedItem = nextCycle.locked;
            const autoId = `auto-${lockedItem.id}`;
            if (
              !autoPlacedCycleIdsRef.current.has(lockedItem.id) &&
              !tradesRef.current.some((tr) => tr.outcome === 'ACTIVE' && tr.symbol === asset.symbol)
            ) {
              autoPlacedCycleIdsRef.current.add(lockedItem.id);
              const liveChartEntry = getLatestLivePrice();
              const autoEntry = liveChartEntry > 0 ? liveChartEntry : lockedItem.entryPrice;
              if (autoEntry > 0) {
                const { stopLoss: safeSl, takeProfit: safeTp } = sanitizeSlTpForEntry(
                  lockedItem.direction,
                  autoEntry,
                  lockedItem.stopLoss,
                  lockedItem.takeProfit
                );
                const savedLot = forexOnlyMode ? readSavedForexLotSize() : undefined;
                const safeEntryTime =
                  Number.isFinite(lockedItem.lockedAt) && lockedItem.lockedAt > 0
                    ? lockedItem.lockedAt
                    : serverSyncedNow;
                const safeExpiryTime = safeEntryTime + lockedItem.expirySeconds * 1000;
                const autoRecord: TradeRecord = {
                  id: autoId,
                  asset: lockedItem.asset || asset.displayName,
                  symbol: asset.symbol,
                  timeframe,
                  direction: lockedItem.direction,
                  stake: 50,
                  payoutRate: asset.payout,
                  entryPrice: autoEntry,
                  entryTime: safeEntryTime,
                  expirySeconds: lockedItem.expirySeconds,
                  expiryTime: safeExpiryTime,
                  outcome: 'ACTIVE',
                  profitLoss: 0,
                  patternName: lockedItem.patternName || 'Price Action Setup',
                  confidence: lockedItem.confidence ?? 80,
                  sourceMode: 'live-chart',
                  tradeMode: forexOnlyMode ? 'forex' : 'binary',
                  stopLoss: safeSl,
                  takeProfit: safeTp,
                  takeProfit2:
                    forexOnlyMode &&
                    typeof lockedItem.takeProfit2 === 'number' &&
                    typeof safeTp === 'number' &&
                    (lockedItem.direction === 'UP'
                      ? lockedItem.takeProfit2 > safeTp
                      : lockedItem.takeProfit2 < safeTp)
                      ? lockedItem.takeProfit2
                      : undefined,
                  lotSize: savedLot,
                };
                setTrades((prev) =>
                  prev.some((tr) => tr.id === autoId || (tr.outcome === 'ACTIVE' && tr.symbol === asset.symbol))
                    ? prev
                    : [autoRecord, ...prev]
                );
              }
            }
            let forexPipVoice: string | undefined;
            if (voiceMarketMode === 'forex' && technical.currentPrice > 0) {
              let fxBal = 1000;
              let fxRisk = 1.0;
              try {
                const sb = Number(localStorage.getItem('ab_bot_fx_balance_usd'));
                const sr = Number(localStorage.getItem('ab_bot_fx_risk_pct'));
                if (Number.isFinite(sb) && sb >= 50) fxBal = sb;
                if (Number.isFinite(sr) && sr >= 0.25 && sr <= 3) fxRisk = sr;
              } catch {
                // ignore storage errors
              }
              const dir = nextCycle.locked.direction;
              const plan = computeSmartForexPipPlan({
                symbol: asset.symbol,
                decimals: asset.decimals,
                timeframe,
                entryPrice: technical.currentPrice,
                direction: dir,
                atr14: technical.atr14,
                supportLevel: technical.supportLevel,
                resistanceLevel: technical.resistanceLevel,
                confidence: nextCycle.locked.confidence,
                adx: livePattern?.bookBrain?.adx,
                strategyVotesFor:
                  dir === 'UP'
                    ? livePattern?.strategyConsensus?.bullVotes
                    : livePattern?.strategyConsensus?.bearVotes,
                strategyVotesAgainst:
                  dir === 'UP'
                    ? livePattern?.strategyConsensus?.bearVotes
                    : livePattern?.strategyConsensus?.bullVotes,
                mtfAligned: livePattern?.mtfMatrix?.alignedDirection === dir,
                orderflowAligned: livePattern?.orderflow?.orderflowBias === dir,
                accountBalanceUsd: fxBal,
                maxRiskPct: fxRisk,
                selectedLotSize: readSavedForexLotSize(),
              });
              forexPipVoice = lang === 'ur' ? plan.voiceSummaryUr : plan.voiceSummaryEn;
            }
            const lockedTargetVoice =
              forexPipVoice ??
              (lang === 'ur'
                ? nextCycle.locked.targetWindowUr ?? nextCycle.locked.targetWindowEn
                : nextCycle.locked.targetWindowEn ?? nextCycle.locked.targetWindowUr);
            playConfirmedEntryAlert(
              nextCycle.locked.direction,
              nextCycle.locked.asset,
              nextCycle.locked.confidence,
              lang,
              soundAlerts || pipActive,
              voiceAlerts,
              formatExpiryLabel(nextCycle.locked.expirySeconds),
              voiceMarketMode,
              lockedTargetVoice
            );
            const pickup = buildPickupAlertCopy({
              assetName: nextCycle.locked.asset,
              direction: nextCycle.locked.direction,
              confidence: nextCycle.locked.confidence,
              lang,
              vipTier: getVipPriorityTier(asset.symbol),
            });
            void sendLockScreenTradeNotification({
              title: pickup.title,
              body: pickup.body,
              tag: `ab-bot-locked-${nextCycle.locked.id}`,
              urgent: true,
            });
          }

          if (
            nextCycle.phase === 'NEXT_READY' &&
            nextCycle.lastOutcome &&
            prevCycle.lastOutcome?.id !== nextCycle.lastOutcome.id &&
            lastSettledCycleIdRef.current !== nextCycle.lastOutcome.id
          ) {
            lastSettledCycleIdRef.current = nextCycle.lastOutcome.id;
            setLiveSignal(null);
            if (nextCycle.lastOutcome.outcome !== 'TIE') {
              const settled = nextCycle.lastOutcome;
              const rec: TradeRecord = {
                id: `exp-${settled.id}`,
                asset: settled.asset,
                symbol: asset.symbol,
                timeframe,
                direction: settled.direction,
                stake: 10,
                payoutRate: asset.payout,
                entryPrice: settled.entryPrice,
                exitPrice: settled.exitPrice,
                entryTime: settled.settledAt - settled.expirySeconds * 1000,
                expirySeconds: settled.expirySeconds,
                expiryTime: settled.settledAt,
                outcome: settled.outcome,
                profitLoss:
                  settled.outcome === 'PROFIT'
                    ? Number((10 * asset.payout).toFixed(2))
                    : -10,
                patternName: settled.patternName,
                confidence: settled.confidence,
                sourceMode: 'live-chart',
              };
              setCycleExperience((prev) => [rec, ...prev].slice(0, 20));
              if (isOtcSymbol(asset.symbol)) {
                const syncLesson =
                  settled.outcome === 'LOSS'
                    ? diagnoseOtcLoss({
                        trade: rec,
                        candles: candlesRef.current,
                        technical: computeTechnicalSummary(candlesRef.current),
                        nowMs: Date.now(),
                      })
                    : null;
                setOtcSelfCorrectState((prev) => {
                  const next = syncLesson
                    ? recordOtcOutcome(prev, 'LOSS', syncLesson)
                    : recordOtcOutcome(prev, 'PROFIT', {
                        symbol: asset.symbol,
                        patternName: settled.patternName || 'Price Action Setup',
                        tradeId: rec.id,
                        nowMs: Date.now(),
                      });
                  saveOtcSelfCorrectionState(next);
                  return next;
                });
                void fetch('/api/otc/self-correct/outcome', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(
                    syncLesson
                      ? { outcome: 'LOSS', ...syncLesson }
                      : {
                          outcome: 'PROFIT',
                          tradeId: rec.id,
                          symbol: asset.symbol,
                          asset: settled.asset,
                          patternName: settled.patternName || 'Price Action Setup',
                          direction: settled.direction,
                          entryPrice: settled.entryPrice,
                          exitPrice: settled.exitPrice,
                          recordedAt: Date.now(),
                        }
                  ),
                })
                  .then((r) => (r.ok ? r.json() : null))
                  .then((json: { state?: OtcSelfCorrectionState } | null) => {
                    if (json?.state) {
                      setOtcSelfCorrectState((prev) => {
                        const merged = mergeOtcSelfCorrectionStates(prev, json.state!);
                        saveOtcSelfCorrectionState(merged);
                        return merged;
                      });
                    }
                  })
                  .catch(() => undefined);
              }
            }
            playCycleSettledAlert(
              nextCycle.lastOutcome.outcome,
              soundAlerts,
              asset.displayName,
              lang,
              voiceAlerts,
              voiceMarketMode
            );
          }
        }
      } catch {
        // fallback polls take over seamlessly if offline
      }
    };

    void pullSync();
    const id = window.setInterval(() => {
      const nowTick = Date.now();
      if (nowTick < syncBackoffUntilRef.current) return;
      const isHidden = typeof document !== 'undefined' && document.hidden;
      const targetInterval = getBackgroundSyncIntervalMs({
        isHidden,
        hasOpenPosition: hasOpenPositionOnPair,
        autoScan,
      });
      if (targetInterval === null) return;
      if (isHidden) {
        if (nowTick - lastHiddenSyncAtRef.current < targetInterval) return;
        lastHiddenSyncAtRef.current = nowTick;
        void pullSync();
        return;
      }
      if (autoScan || hasOpenPositionOnPair || activeView !== 'journal') {
        void pullSync();
      }
    }, hasOpenPositionOnPair ? 5500 : 8500);
    const onResumeSync = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (Date.now() < syncBackoffUntilRef.current) return;
      void pullSync();
    };
    document.addEventListener('visibilitychange', onResumeSync);
    window.addEventListener('focus', onResumeSync);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onResumeSync);
      window.removeEventListener('focus', onResumeSync);
    };
  }, [
    selectedSymbol,
    timeframe,
    effectiveExpirySeconds,
    isFastOtcMode,
    marketFilter,
    otcOnlyMode,
    effectiveRegionCode,
    autoScan,
    hasOpenPositionOnPair,
    activeView,
    asset.binanceSymbol,
    asset.binanceFapiSymbol,
    asset.displayName,
    asset.symbol,
    asset.payout,
    asset.decimals,
    commitSeedCandles,
    lang,
    soundAlerts,
    voiceAlerts,
    pipActive,
  ]);

  // Initial seed + fallback periodic anchor sync (skipped while /api/market/sync is active to keep load minimal & prevent 429 rate limits)
  useEffect(() => {
    setPriceTicks([]);
    const seedTimer = window.setTimeout(() => {
      if (Date.now() - lastSyncOkAtRef.current < 22_000) return;
      if (Date.now() < syncBackoffUntilRef.current) return;
      fetchCandles(selectedSymbol, timeframe, true);
    }, 3500);
    const syncMs = 12_000;
    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (Date.now() - lastSyncOkAtRef.current < 22_000) return;
      if (Date.now() < syncBackoffUntilRef.current) return;
      if (!marketStatus.isOpen) return;
      if (autoScan || hasOpenPositionOnPair) {
        if (
          asset.binanceSymbol ||
          asset.binanceFapiSymbol ||
          asset.spotBinanceSymbol ||
          asset.yahooSymbol ||
          asset.swissquotePair
        ) {
          fetchCandles(selectedSymbol, timeframe, false);
        }
      }
    }, syncMs);
    return () => {
      window.clearTimeout(seedTimer);
      window.clearInterval(intervalId);
    };
  }, [
    selectedSymbol,
    timeframe,
    autoScan,
    hasOpenPositionOnPair,
    marketStatus.isOpen,
    asset.binanceSymbol,
    asset.binanceFapiSymbol,
    asset.spotBinanceSymbol,
    asset.yahooSymbol,
    asset.swissquotePair,
    fetchCandles,
  ]);

  // Zero-Delay Exness-Matched Live Tick Engine:
  // 1) Gold & Silver (`binanceFapiSymbol`): direct Binance Futures WS + SSE Swissquote session guard (freezes cleanly on rollover/weekend close)
  // 2) Live Crypto (`binanceSymbol`): direct Binance Spot WS (@trade) with REST fallback
  // 3) Real Forex & Commodities (`!isOtcSymbol`): zero-lag SSE `/api/market/stream` Swissquote/Exchange BBO (NEVER synthetic OTC noise!)
  // 4) Quotex Private `_OTC` Pairs: smooth 100ms sub-second micro-tick engine
  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let wsConnected = false;
    let sse: EventSource | null = null;
    let sseReconnectTimer: number | null = null;
    let fallbackPollId: number | null = null;
    let flushId: number | null = null;
    let otcTickId: number | null = null;
    const decimals = asset.decimals;

    // 1. Live Metals (Gold XAU/USD, Silver XAG/USD anchored to real Swissquote BBO + fast WS) & Spot Crypto
    if (asset.binanceFapiSymbol || asset.binanceSymbol) {
      const isFapi = Boolean(asset.binanceFapiSymbol);
      const hasInterbankAnchor = isFapi && Boolean(asset.swissquotePair);
      const streamSym = (asset.binanceFapiSymbol || asset.binanceSymbol)!;
      const lowerSym = streamSym.toLowerCase();
      let lastFlushedPrice = 0;
      let lastFlushedSec = -1;
      let lastSqMid = 0;
      let lastSqAt = 0;
      let lastSseSqAt = 0;
      let lastWsTickAt = 0;
      let lastHalfSpread = 0;
      let lastFapiRaw = 0;
      let metalBasis = 0;
      let hasBasis = false;
      let didInitialRealign = false;
      let pendingRestFallback = false;
      let triggerRestFallback: () => void = () => {
        pendingRestFallback = true;
      };

      // For Metals (Gold / Silver), ALWAYS stream authoritative real Swissquote Interbank Bid/Ask/Mid via SSE
      // Auto-reconnect on Vercel 8.5s serverless stream rotation instead of killing SSE permanently!
      const connectMetalsSse = () => {
        if (cancelled || !isFapi || typeof EventSource === 'undefined') return;
        try {
          sse = new EventSource(`/api/market/stream?symbol=${encodeURIComponent(selectedSymbol)}`);
          sse.onmessage = (ev) => {
            if (cancelled) return;
            try {
              const payload = JSON.parse(String(ev.data)) as {
                price?: number;
                bid?: number | null;
                ask?: number | null;
                timeMs?: number;
                feedSource?: FeedSourceType;
                exnessSymbol?: string | null;
                spreadPips?: number | null;
                latencyMs?: number | null;
                marketStatus?: MarketSessionStatus;
              };
              if (payload.marketStatus) {
                setServerMarketStatus((prev) =>
                  prev &&
                  prev.symbol === selectedSymbol &&
                  prev.status.isOpen === payload.marketStatus?.isOpen &&
                  prev.status.statusLabelEn === payload.marketStatus?.statusLabelEn
                    ? prev
                    : { symbol: selectedSymbol, status: payload.marketStatus! }
                );
              }
              if (
                payload.marketStatus?.isOpen &&
                typeof payload.price === 'number' &&
                payload.price > 0
              ) {
                const nowMs = Date.now() + serverOffsetMsRef.current;
                const bidVal =
                  typeof payload.bid === 'number' && payload.bid > 0 ? payload.bid : undefined;
                const askVal =
                  typeof payload.ask === 'number' && payload.ask > 0 ? payload.ask : undefined;
                const sqMid =
                  bidVal !== undefined && askVal !== undefined
                    ? (bidVal + askVal) / 2
                    : payload.price;
                const feedMeta = {
                  feedSource: payload.feedSource,
                  exnessSymbol: payload.exnessSymbol ?? null,
                  spreadPips: payload.spreadPips ?? null,
                  latencyMs: payload.latencyMs ?? null,
                };

                // Update authoritative interbank basis so fast WS micro-ticks never drift from broker spot
                if (hasInterbankAnchor) {
                  const prevSqAt = lastSqAt;
                  const nowWall = Date.now();
                  lastSqMid = sqMid;
                  lastSqAt = nowWall;
                  lastSseSqAt = nowWall;
                  if (bidVal !== undefined && askVal !== undefined && askVal >= bidVal) {
                    lastHalfSpread = (askVal - bidVal) / 2;
                  }
                  if (lastFapiRaw > 0 && lastWsTickAt > 0 && nowWall - lastWsTickAt < 3500) {
                    const freshBasis = sqMid - lastFapiRaw;
                    metalBasis = hasBasis ? metalBasis * 0.65 + freshBasis * 0.35 : freshBasis;
                    hasBasis = true;
                  }
                  // If existing candles were loaded from a different basis OR an active stream suddenly jumps >0.18% in <5s,
                  // shift the entire series cleanly instead of stamping one giant fake crash candle!
                  if (candlesRef.current.length > 0) {
                    const lastCandleClose = candlesRef.current[candlesRef.current.length - 1]?.close ?? 0;
                    const relGap = lastCandleClose > 0 ? Math.abs(sqMid - lastCandleClose) / lastCandleClose : 0;
                    const needsInitialShift = !didInitialRealign && relGap > 0.0015;
                    const needsLateBasisShift =
                      didInitialRealign && prevSqAt > 0 && nowWall - prevSqAt < 5000 && relGap > 0.0018;
                    if (needsInitialShift || needsLateBasisShift) {
                      const aligned = alignCandlesToBrokerSpot(candlesRef.current, sqMid, decimals);
                      candlesRef.current = aligned;
                      setCandles(aligned);
                    }
                    didInitialRealign = true;
                  }
                  liveQuoteRef.current = {
                    symbol: selectedSymbol,
                    price: Number(sqMid.toFixed(decimals)),
                    bid: bidVal,
                    ask: askVal,
                    timeMs: nowMs,
                    ...feedMeta,
                  };
                } else if (!wsConnected) {
                  liveQuoteRef.current = {
                    symbol: selectedSymbol,
                    price: Number(sqMid.toFixed(decimals)),
                    bid: bidVal,
                    ask: askVal,
                    timeMs: nowMs,
                    ...feedMeta,
                  };
                }
              }
            } catch {
              // ignore malformed SSE event
            }
          };
          sse.onerror = () => {
            sse?.close();
            sse = null;
            if (!cancelled && marketStatus.isOpen) {
              triggerRestFallback();
              if (sseReconnectTimer !== null) window.clearTimeout(sseReconnectTimer);
              sseReconnectTimer = window.setTimeout(() => {
                sseReconnectTimer = null;
                if (!document.hidden || hasOpenPositionRef.current || autoScanRef.current) {
                  connectMetalsSse();
                }
              }, 3500);
            }
          };
        } catch {
          window.setTimeout(() => {
            if (!cancelled && marketStatus.isOpen) triggerRestFallback();
          }, 0);
        }
      };
      connectMetalsSse();

      if (!marketStatus.isOpen) {
        return () => {
          cancelled = true;
          if (sseReconnectTimer !== null) window.clearTimeout(sseReconnectTimer);
          sse?.close();
        };
      }

      const upperWsSym = (asset.binanceSymbol ?? asset.spotBinanceSymbol ?? selectedSymbol)
        .replace(/_LIVE$/i, '')
        .toUpperCase();
      const okxInstId = upperWsSym.endsWith('USDT')
        ? `${upperWsSym.slice(0, -4)}-USDT`
        : upperWsSym.endsWith('USD')
          ? `${upperWsSym.slice(0, -3)}-USDT`
          : upperWsSym;

      const wsEndpoints: Array<{
        url: string;
        source: FeedSourceType;
        onOpenMsg?: string;
      }> = isFapi
        ? [
            {
              url: `wss://fstream.binance.com/ws/${lowerSym}@trade`,
              source: 'BINANCE_WS',
            },
          ]
        : [
            {
              url: `wss://data-stream.binance.vision/ws/${lowerSym}@trade`,
              source: 'BINANCE_WS',
            },
            {
              url: `wss://stream.binance.com:9443/ws/${lowerSym}@trade`,
              source: 'BINANCE_WS',
            },
            {
              url: 'wss://stream.bybit.com/v5/public/spot',
              source: 'BYBIT_WS',
              onOpenMsg: JSON.stringify({
                op: 'subscribe',
                args: [`tickers.${upperWsSym}`],
              }),
            },
            {
              url: 'wss://ws.okx.com:8443/ws/v5/public',
              source: 'OKX_WS',
              onOpenMsg: JSON.stringify({
                op: 'subscribe',
                args: [{ channel: 'tickers', instId: okxInstId }],
              }),
            },
          ];
      let endpointIdx = 0;

      const startRestFallback = () => {
        if (fallbackPollId !== null || cancelled) return;
        const pollSpot = async () => {
          if (cancelled) return;
          if (hasInterbankAnchor && Date.now() - lastSseSqAt < 1800) return;
          if (!hasInterbankAnchor && wsConnected && Date.now() - lastWsTickAt < 2500) return;
          let spot: number | null = null;
          let bidVal: number | undefined;
          let askVal: number | undefined;
          if (hasInterbankAnchor) {
            try {
              const tickResp = await fetch(
                `/api/market/tick?symbol=${encodeURIComponent(selectedSymbol)}`,
                { credentials: 'same-origin' }
              );
              if (tickResp.ok) {
                const parsedTick = parseSafeJsonText<{
                  price?: number;
                  bid?: number | null;
                  ask?: number | null;
                }>(await tickResp.text(), tickResp.status);
                const tickJson = parsedTick.ok ? parsedTick.data : null;
                if (tickJson && typeof tickJson.price === 'number' && tickJson.price > 0) {
                  spot = tickJson.price;
                  if (typeof tickJson.bid === 'number' && tickJson.bid > 0) bidVal = tickJson.bid;
                  if (typeof tickJson.ask === 'number' && tickJson.ask > 0) askVal = tickJson.ask;
                  lastSqMid = spot;
                  lastSqAt = Date.now();
                  if (bidVal !== undefined && askVal !== undefined && askVal >= bidVal) {
                    lastHalfSpread = (askVal - bidVal) / 2;
                  }
                  if (lastFapiRaw > 0) {
                    metalBasis = spot - lastFapiRaw;
                    hasBasis = true;
                  }
                }
              }
            } catch {
              // ignore server tick fallback network hiccup
            }
          }
          if ((!spot || spot <= 0) && !cancelled) {
            if (hasInterbankAnchor) {
              // Never emit unanchored raw XAUUSDT (+$6–$13 higher than Exness/Swissquote spot!)
              if (hasBasis && lastSqAt > 0 && Date.now() - lastSqAt < 120_000) {
                const rawFapi = await fetchLiveBinanceFapiSpotPrice(streamSym);
                if (rawFapi && rawFapi > 0) {
                  spot = rawFapi + metalBasis;
                }
              }
            } else {
              spot = isFapi
                ? await fetchLiveBinanceFapiSpotPrice(streamSym)
                : await fetchLiveBinanceSpotPrice(streamSym);
            }
          }
          if (!cancelled && spot && spot > 0) {
            liveQuoteRef.current = {
              symbol: selectedSymbol,
              price: Number(spot.toFixed(decimals)),
              bid: bidVal ?? (lastHalfSpread > 0 ? spot - lastHalfSpread : undefined),
              ask: askVal ?? (lastHalfSpread > 0 ? spot + lastHalfSpread : undefined),
              timeMs: Date.now() + serverOffsetMsRef.current,
              feedSource: hasInterbankAnchor ? 'SWISSQUOTE_BBO' : 'BINANCE_WS',
            };
          }
        };
        void pollSpot();
        fallbackPollId = window.setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) {
            if (!hasOpenPositionRef.current && !autoScanRef.current) return;
            if (Date.now() - lastHiddenPollRef.current < 3500) return;
            lastHiddenPollRef.current = Date.now();
          }
          void pollSpot();
        }, hasOpenPositionOnPair ? 700 : 1000);
      };
      triggerRestFallback = startRestFallback;
      if (pendingRestFallback && !cancelled && marketStatus.isOpen) {
        pendingRestFallback = false;
        startRestFallback();
      }

      const connectWs = () => {
        if (cancelled || endpointIdx >= wsEndpoints.length || typeof WebSocket === 'undefined') {
          startRestFallback();
          return;
        }
        const endpoint = wsEndpoints[endpointIdx];
        try {
          ws = new WebSocket(endpoint.url);
          ws.onopen = () => {
            if (cancelled) {
              ws?.close();
              return;
            }
            wsConnected = true;
            lastWsTickAt = Date.now();
            if (endpoint.onOpenMsg && ws && ws.readyState === WebSocket.OPEN) {
              try {
                ws.send(endpoint.onOpenMsg);
              } catch {
                // ignore send error
              }
            }
          };
          ws.onmessage = (event) => {
            if (cancelled) return;
            try {
              const payload = JSON.parse(String(event.data)) as {
                p?: string;
                data?: { lastPrice?: string } | Array<{ last?: string }>;
              };
              let rawPrice = NaN;
              if (endpoint.source === 'BINANCE_WS') {
                rawPrice = Number(payload?.p);
              } else if (endpoint.source === 'BYBIT_WS' && payload?.data && !Array.isArray(payload.data)) {
                rawPrice = Number(payload.data.lastPrice);
              } else if (endpoint.source === 'OKX_WS' && Array.isArray(payload?.data) && payload.data[0]) {
                rawPrice = Number(payload.data[0].last);
              }
              if (Number.isFinite(rawPrice) && rawPrice > 0) {
                const wallNow = Date.now();
                const syncedNow = wallNow + serverOffsetMsRef.current;
                lastWsTickAt = wallNow;
                if (hasInterbankAnchor) {
                  lastFapiRaw = rawPrice;
                  if (lastSqMid > 0 && !hasBasis) {
                    metalBasis = lastSqMid - rawPrice;
                    hasBasis = true;
                  }
                  // Keep fast WS micro-ticks STRICTLY anchored to Exness-matched Swissquote Spot (never snap to raw perp!)
                  if (hasBasis && lastSqMid > 0) {
                    const anchored = rawPrice + metalBasis;
                    // Safety clamp: ignore wild unanchored basis drift > 0.6% from last Swissquote spot
                    if (Math.abs(anchored - lastSqMid) / lastSqMid < 0.006) {
                      liveQuoteRef.current = {
                        symbol: selectedSymbol,
                        price: Number(anchored.toFixed(decimals)),
                        bid: lastHalfSpread > 0 ? anchored - lastHalfSpread : undefined,
                        ask: lastHalfSpread > 0 ? anchored + lastHalfSpread : undefined,
                        timeMs: syncedNow,
                        feedSource: 'SWISSQUOTE_BBO',
                      };
                    }
                  }
                  // Strictly ignore unanchored raw XAUUSDT frames while lastSqMid === 0 so no fake giant spike candle prints on load
                } else {
                  liveQuoteRef.current = {
                    symbol: selectedSymbol,
                    price: Number(rawPrice.toFixed(decimals)),
                    timeMs: syncedNow,
                    feedSource: endpoint.source,
                  };
                }
              }
            } catch {
              // ignore malformed frame
            }
          };
          ws.onerror = () => {
            wsConnected = false;
          };
          ws.onclose = () => {
            wsConnected = false;
            if (!cancelled) {
              endpointIdx++;
              if (endpointIdx < wsEndpoints.length) {
                connectWs();
              } else {
                startRestFallback();
              }
            }
          };
        } catch {
          endpointIdx++;
          connectWs();
        }
      };

      connectWs();
      // Start lightweight stall watchdog immediately so if WS is silent >2.5s REST takes over seamlessly
      startRestFallback();

      flushId = window.setInterval(() => {
        if (cancelled) return;
        if (typeof document !== 'undefined' && document.hidden) {
          if (Date.now() - lastHiddenFlushRef.current < 900) return;
          lastHiddenFlushRef.current = Date.now();
        }
        const quote = liveQuoteRef.current;
        if (!quote || quote.symbol !== selectedSymbol || quote.price <= 0) return;
        const now = Date.now() + serverOffsetMsRef.current;
        const nowSec = Math.floor(now / 1000);
        if (quote.price !== lastFlushedPrice || nowSec !== lastFlushedSec) {
          lastFlushedPrice = quote.price;
          lastFlushedSec = nowSec;
          setLiveTickQuote({ symbol: selectedSymbol, price: quote.price });
          setCandles((prev) =>
            applyLiveTickToCandles(prev, quote.price, now, timeframe, decimals)
          );
          setPriceTicks((prev) => {
            const lastTick = prev[prev.length - 1];
            if (lastTick && now - lastTick.timeMs < 100) return prev;
            return [...prev.slice(-119), { timeMs: now, price: quote.price }];
          });
        }
      }, 80);

      return () => {
        cancelled = true;
        if (sseReconnectTimer !== null) window.clearTimeout(sseReconnectTimer);
        sse?.close();
        if (ws) {
          const closingWs = ws;
          closingWs.onclose = null;
          closingWs.onerror = null;
          closingWs.onmessage = null;
          if (closingWs.readyState === WebSocket.CONNECTING) {
            closingWs.onopen = () => closingWs.close();
          } else if (closingWs.readyState === WebSocket.OPEN) {
            closingWs.close();
          }
        }
        if (fallbackPollId !== null) window.clearInterval(fallbackPollId);
        if (flushId !== null) window.clearInterval(flushId);
      };
    }

    // 2. Real Forex / Commodities & Mapped `_OTC` Pairs:
    // Stream authentic sub-second Exness/MT5 & broker SSE quotes first (zero synthetic drift while live).
    // For `_OTC` pairs ONLY, gently fall back to wall-clock micro-ticks if no live quote arrives (e.g. weekend FX close).
    const isCurrentOtc = isOtcSymbol(selectedSymbol);
    let lastRealTickAt = 0;
    let lastRealPrice = 0;
    const expectedKey = `${selectedSymbol}:${timeframe}`;
    let lastFallbackTickEmit = 0;
    let lastSeedVersion = -1;
    let workingCandles: Candle[] = [];

    const startTickRestFallback = () => {
      if (fallbackPollId !== null || cancelled) return;
      let tickInFlight = false;
      const pollTick = async () => {
        if (cancelled || tickInFlight) return;
        tickInFlight = true;
        try {
          const resp = await fetch(
            `/api/market/tick?symbol=${encodeURIComponent(selectedSymbol)}`,
            { credentials: 'same-origin' }
          );
          if (!resp.ok || cancelled) return;
          const parsed = parseSafeJsonText<{
            price: number | null;
            bid?: number | null;
            ask?: number | null;
            timeMs: number;
            feedSource?: FeedSourceType;
            exnessSymbol?: string | null;
            spreadPips?: number | null;
            latencyMs?: number | null;
            marketStatus: MarketSessionStatus;
          }>(await resp.text(), resp.status);
          if (!parsed.ok || cancelled) return;
          if (parsed.data.marketStatus) {
            setServerMarketStatus((prev) =>
              prev &&
              prev.symbol === selectedSymbol &&
              prev.status.isOpen === parsed.data.marketStatus.isOpen &&
              prev.status.statusLabelEn === parsed.data.marketStatus.statusLabelEn
                ? prev
                : { symbol: selectedSymbol, status: parsed.data.marketStatus }
            );
          }
          if (
            parsed.data.marketStatus?.isOpen &&
            typeof parsed.data.price === 'number' &&
            parsed.data.price > 0
          ) {
            const price = Number(parsed.data.price.toFixed(decimals));
            const priceMoved = lastRealPrice > 0 && price !== lastRealPrice;
            lastRealPrice = price;
            if (!isCurrentOtc || priceMoved || parsed.data.feedSource === 'EXNESS_MT5') {
              lastRealTickAt = Date.now();
            }
            if (isCurrentOtc && !priceMoved && Date.now() - lastRealTickAt > 2000) {
              return;
            }
            const bidVal =
              typeof parsed.data.bid === 'number' && parsed.data.bid > 0
                ? parsed.data.bid
                : undefined;
            const askVal =
              typeof parsed.data.ask === 'number' && parsed.data.ask > 0
                ? parsed.data.ask
                : undefined;
            const now = Date.now() + serverOffsetMsRef.current;
            liveQuoteRef.current = {
              symbol: selectedSymbol,
              price,
              bid: bidVal,
              ask: askVal,
              timeMs: now,
              feedSource: parsed.data.feedSource,
              exnessSymbol: parsed.data.exnessSymbol ?? null,
              spreadPips: parsed.data.spreadPips ?? null,
              latencyMs: parsed.data.latencyMs ?? null,
            };
            setLiveTickQuote({ symbol: selectedSymbol, price });
            setCandles((prev) => applyLiveTickToCandles(prev, price, now, timeframe, decimals));
            setPriceTicks((prev) => {
              const lastTick = prev[prev.length - 1];
              if (lastTick && now - lastTick.timeMs < 100) return prev;
              return [...prev.slice(-119), { timeMs: now, price }];
            });
          }
        } catch {
          // keep existing chart if offline
        } finally {
          tickInFlight = false;
        }
      };
      void pollTick();
      fallbackPollId = window.setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) {
          if (!hasOpenPositionRef.current && !autoScanRef.current) return;
          if (Date.now() - lastHiddenPollRef.current < 3500) return;
          lastHiddenPollRef.current = Date.now();
        }
        if (Date.now() < syncBackoffUntilRef.current) return;
        void pollTick();
      }, hasOpenPositionOnPair ? 3500 : 5000);
    };

    let lastSseStateFlush = 0;
    const connectMarketSse = () => {
      if (cancelled || typeof EventSource === 'undefined') {
        startTickRestFallback();
        return;
      }
      try {
        sse = new EventSource(`/api/market/stream?symbol=${encodeURIComponent(selectedSymbol)}`);
        sse.onmessage = (ev) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse(String(ev.data)) as {
              price?: number | null;
              bid?: number | null;
              ask?: number | null;
              timeMs?: number;
              quoteTs?: number | null;
              feedSource?: FeedSourceType;
              exnessSymbol?: string | null;
              spreadPips?: number | null;
              latencyMs?: number | null;
              marketStatus?: MarketSessionStatus;
            };
            if (payload.marketStatus) {
              setServerMarketStatus((prev) =>
                prev &&
                prev.symbol === selectedSymbol &&
                prev.status.isOpen === payload.marketStatus?.isOpen &&
                prev.status.statusLabelEn === payload.marketStatus?.statusLabelEn
                  ? prev
                  : { symbol: selectedSymbol, status: payload.marketStatus! }
              );
            }
            if (
              payload.marketStatus?.isOpen &&
              typeof payload.price === 'number' &&
              payload.price > 0
            ) {
              const price = Number(payload.price.toFixed(decimals));
              const isTrueRealtimeSource =
                payload.feedSource === 'SWISSQUOTE_BBO' ||
                payload.feedSource === 'EXNESS_MT5' ||
                payload.feedSource === 'BINANCE_WS';
              const quoteIsFresh =
                typeof payload.quoteTs === 'number' &&
                payload.quoteTs > 0 &&
                Date.now() - payload.quoteTs < 2800;
              const priceMoved = lastRealPrice > 0 && price !== lastRealPrice;
              lastRealPrice = price;
              if (!isCurrentOtc || priceMoved || (isTrueRealtimeSource && quoteIsFresh)) {
                lastRealTickAt = Date.now();
              }
              // For OTC pairs, ignore stale/repeated identical cached SSE quotes so the smooth live tick engine keeps the chart flowing!
              if (isCurrentOtc && !priceMoved && Date.now() - lastRealTickAt > 1800) {
                return;
              }
              const bidVal =
                typeof payload.bid === 'number' && payload.bid > 0 ? payload.bid : undefined;
              const askVal =
                typeof payload.ask === 'number' && payload.ask > 0 ? payload.ask : undefined;
              const now = Date.now() + serverOffsetMsRef.current;
              // 0ms canvas update via ref with live broker Bid/Ask & Exness telemetry
              liveQuoteRef.current = {
                symbol: selectedSymbol,
                price,
                bid: bidVal,
                ask: askVal,
                timeMs: now,
                feedSource: payload.feedSource,
                exnessSymbol: payload.exnessSymbol ?? null,
                spreadPips: payload.spreadPips ?? null,
                latencyMs: payload.latencyMs ?? null,
              };
              // Fast 80ms React state flush so scanner & candles keep near-instant parity
              if (now - lastSseStateFlush >= 80) {
                lastSseStateFlush = now;
                setLiveTickQuote({ symbol: selectedSymbol, price });
                setCandles((prev) => applyLiveTickToCandles(prev, price, now, timeframe, decimals));
                setPriceTicks((prev) => {
                  const lastTick = prev[prev.length - 1];
                  if (lastTick && now - lastTick.timeMs < 100) return prev;
                  return [...prev.slice(-119), { timeMs: now, price }];
                });
              }
            }
          } catch {
            // ignore malformed SSE packet
          }
        };
        sse.onerror = () => {
          sse?.close();
          sse = null;
          if (!cancelled) {
            startTickRestFallback();
            if (sseReconnectTimer !== null) window.clearTimeout(sseReconnectTimer);
            sseReconnectTimer = window.setTimeout(() => {
              sseReconnectTimer = null;
              if (!document.hidden || hasOpenPositionRef.current || autoScanRef.current) {
                connectMarketSse();
              }
            }, 3500);
          }
        };
      } catch {
        startTickRestFallback();
      }
    };
    connectMarketSse();

    if (isCurrentOtc) {
      otcTickId = window.setInterval(() => {
        if (cancelled) return;
        if (typeof document !== 'undefined' && document.hidden) {
          if (Date.now() - lastHiddenOtcTickRef.current < 900) return;
          lastHiddenOtcTickRef.current = Date.now();
        }
        // Stay hands-off only while genuinely fresh/moving real quotes are arriving
        if (Date.now() - lastRealTickAt < 2200) return;
        if (loadedFeedRef.current.key !== expectedKey) return;
        if (lastSeedVersion !== loadedFeedRef.current.version || workingCandles.length === 0) {
          workingCandles = candlesRef.current;
          lastSeedVersion = loadedFeedRef.current.version;
        }
        if (workingCandles.length === 0) return;

        const now = Date.now() + serverOffsetMsRef.current;
        const tick = generateSubSecondOtcTick(workingCandles, selectedSymbol, now, timeframe);
        if (tick.price > 0) {
          workingCandles = tick.candles;
          liveQuoteRef.current = {
            symbol: selectedSymbol,
            price: tick.price,
            timeMs: Date.now(),
            feedSource: 'OTC_SYNC',
          };

          if (Date.now() - lastFallbackTickEmit >= 260) {
            lastFallbackTickEmit = Date.now();
            candlesRef.current = workingCandles;
            setLiveTickQuote({ symbol: selectedSymbol, price: tick.price });
            setCandles(workingCandles);
            setPriceTicks((prev) => {
              const lastTick = prev[prev.length - 1];
              if (lastTick && now - lastTick.timeMs < 240) return prev;
              return [...prev.slice(-119), { timeMs: now, price: tick.price }];
            });
          }
        }
      }, 220);
    }

    return () => {
      cancelled = true;
      if (sseReconnectTimer !== null) window.clearTimeout(sseReconnectTimer);
      sse?.close();
      if (fallbackPollId !== null) window.clearInterval(fallbackPollId);
      if (otcTickId !== null) window.clearInterval(otcTickId);
    };
  }, [
    selectedSymbol,
    timeframe,
    asset.binanceSymbol,
    asset.binanceFapiSymbol,
    asset.decimals,
    hasOpenPositionOnPair,
    marketStatus.isOpen,
  ]);

  // Full 5-Timeframe Top-Down Matrix (1D -> 1H -> 5m -> 2m -> 1m) background scan for active pair
  useEffect(() => {
    let cancelled = false;
    const loadMtf = async () => {
      try {
        const bundle = await fetchMultiTimeframeBundle(selectedSymbol);
        if (!cancelled) {
          setMtfBundle(bundle);
        }
      } catch {
        // ignore transient MTF errors
      }
    };
    const initTimer = window.setTimeout(() => {
      if (Date.now() - lastSyncOkAtRef.current < 22_000) return;
      if (Date.now() < syncBackoffUntilRef.current) return;
      void loadMtf();
    }, 4500);
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (Date.now() - lastSyncOkAtRef.current < 22_000) return;
      if (Date.now() < syncBackoffUntilRef.current) return;
      if (autoScan) void loadMtf();
    }, 30_000);
    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      window.clearInterval(id);
    };
  }, [selectedSymbol, autoScan]);

  // Live Multi-Source Market Intelligence (fallback when /api/market/sync is offline; STRICTLY AUTO-OFF in Quotex OTC mode)
  useEffect(() => {
    if (isStrictOtcActive) {
      setMarketIntelligence(null);
      setSyncSpreadGuard(null);
      setSyncCsmSmt(null);
      return;
    }
    let cancelled = false;
    const loadIntelligence = async () => {
      if (Date.now() - lastSyncOkAtRef.current < 22_000) return;
      if (Date.now() < syncBackoffUntilRef.current) return;
      try {
        const resp = await fetch(
          `/api/market/intelligence?symbol=${encodeURIComponent(selectedSymbol)}`,
          { credentials: 'same-origin' }
        );
        if (resp.status === 429) {
          syncBackoffUntilRef.current = Date.now() + 30_000;
          return;
        }
        if (!resp.ok) return;
        const parsed = parseSafeJsonText<MarketIntelligenceReport>(
          await resp.text(),
          resp.status
        );
        if (!cancelled && parsed.ok && Array.isArray(parsed.data.sources)) {
          setMarketIntelligence(parsed.data);
        }
      } catch {
        // ignore transient network errors
      }
    };
    const initTimer = window.setTimeout(() => {
      void loadIntelligence();
    }, 5000);
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (autoScan) void loadIntelligence();
    }, 25_000);
    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      window.clearInterval(id);
    };
  }, [selectedSymbol, autoScan, isStrictOtcActive]);

  // Continuous Background OTC & Forex Radar (never stops scanning across views or hidden tabs)
  const isWaitingForSetup = tradeCycle.phase === 'WAITING' && !activeTrade;
  useEffect(() => {
    if (!autoScan) return;
    let cancelled = false;
    const runRadar = async () => {
      const hasFreshRadar = radarItemsRef.current.length > 0;
      const isHidden = typeof document !== 'undefined' && document.hidden;
      if (hasFreshRadar && !isHidden && Date.now() - lastSyncOkAtRef.current < 16_000) return;
      if (Date.now() < syncBackoffUntilRef.current) return;
      try {
        const resp = await fetch(
          `/api/market/otc-radar?timeframe=${encodeURIComponent(timeframe)}&expiry=${effectiveExpirySeconds}&marketFilter=${marketFilter}&otcOnly=${otcOnlyMode ? '1' : '0'}&region=${encodeURIComponent(effectiveRegionCode)}`,
          { credentials: 'same-origin' }
        );
        if (resp.status === 429) {
          syncBackoffUntilRef.current = Date.now() + 30_000;
          return;
        }
        if (resp.ok) {
          const parsed = parseSafeJsonText<{ items?: PairRadarItem[] }>(
            await resp.text(),
            resp.status
          );
          if (parsed.ok && Array.isArray(parsed.data.items) && parsed.data.items.length > 0) {
            if (!cancelled) {
              const sorted = sortRadarItemsOtcFirst(parsed.data.items);
              const filtered = filterRadarItemsByMode(sorted, marketFilter);
              setRadarItems(
                marketFilter === 'forex'
                  ? filterRadarItemsForRegion(filtered, effectiveRegionCode)
                  : filtered
              );
            }
            return;
          }
        }
      } catch {
        // fallback below
      }
      if (Date.now() < syncBackoffUntilRef.current) return;
      const items = await scanQuotexWatchlist(
        timeframe,
        effectiveExpirySeconds,
        experienceTrades,
        marketFilter === 'otc'
          ? ALL_OTC_SYMBOLS
          : marketFilter === 'forex'
            ? filterSymbolsForRegion(ALL_FOREX_SYMBOLS, effectiveRegionCode)
            : undefined
      );
      if (!cancelled && items.length > 0) {
        const sorted = sortRadarItemsOtcFirst(items);
        const filtered = filterRadarItemsByMode(sorted, marketFilter);
        setRadarItems(
          marketFilter === 'forex'
            ? filterRadarItemsForRegion(filtered, effectiveRegionCode)
            : filtered
        );
      }
    };
    const pollMs = isWaitingForSetup ? 12_000 : 18_000;
    const id = window.setInterval(() => {
      const nowTick = Date.now();
      if (nowTick < syncBackoffUntilRef.current) return;
      const isHidden = typeof document !== 'undefined' && document.hidden;
      if (isHidden) {
        const bgRadarMs = getBackgroundRadarIntervalMs({ isHidden: true, isWaitingForSetup });
        if (nowTick - lastHiddenRadarAtRef.current < bgRadarMs) return;
        lastHiddenRadarAtRef.current = nowTick;
      }
      void runRadar();
    }, pollMs);
    const onResumeRadar = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void runRadar();
    };
    document.addEventListener('visibilitychange', onResumeRadar);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onResumeRadar);
    };
  }, [
    autoScan,
    activeView,
    timeframe,
    effectiveExpirySeconds,
    experienceTrades,
    isWaitingForSetup,
    marketFilter,
    otcOnlyMode,
    effectiveRegionCode,
  ]);

  // Auto-settle active binary trades on expiry OR Forex BUY/SELL trades with TP1 Break-Even Profit-Lock + TP2 Runner
  useEffect(() => {
    // Drop any corrupted auto-* ACTIVE trade (invalid/inverted timestamps) so a broken timer never hangs on screen
    const hasCorruptedAuto = tradesRef.current.some(
      (tr) =>
        tr.outcome === 'ACTIVE' &&
        tr.id.startsWith('auto-') &&
        (!Number.isFinite(tr.expirySeconds) ||
          tr.expirySeconds <= 0 ||
          !Number.isFinite(tr.entryTime) ||
          !Number.isFinite(tr.expiryTime) ||
          tr.expiryTime <= tr.entryTime)
    );
    if (hasCorruptedAuto) {
      setTrades((prev) =>
        prev.filter(
          (tr) =>
            !(
              tr.outcome === 'ACTIVE' &&
              tr.id.startsWith('auto-') &&
              (!Number.isFinite(tr.expirySeconds) ||
                tr.expirySeconds <= 0 ||
                !Number.isFinite(tr.entryTime) ||
                !Number.isFinite(tr.expiryTime) ||
                tr.expiryTime <= tr.entryTime)
            )
        )
      );
    }

    // Off-screen expired binary trades (when user switches from Pair A to Pair B mid-countdown):
    // Settle cleanly using latest cached radar price once expired (or fallback to entry after 15s grace)
    // so an off-screen trade NEVER hangs frozen at 0s or blocks the new pair!
    const dueOffScreenBinary = tradesRef.current.filter(
      (tr) =>
        tr.outcome === 'ACTIVE' &&
        tr.symbol !== selectedSymbol &&
        tr.tradeMode !== 'forex' &&
        nowMs >= tr.expiryTime
    );
    if (dueOffScreenBinary.length > 0) {
      const offMap = new Map<
        string,
        { outcome: 'PROFIT' | 'LOSS' | 'TIE'; profitLoss: number; exitPrice: number }
      >();
      for (const tr of dueOffScreenBinary) {
        const radarHit = radarItemsRef.current.find(
          (r) => r.symbol === tr.symbol && Number.isFinite(r.price) && r.price > 0
        );
        if (!radarHit && nowMs < tr.expiryTime + 15_000) continue;
        const offExit = radarHit?.price ?? tr.entryPrice;
        const res = evaluateTradeOutcome(
          tr.direction,
          tr.entryPrice,
          offExit,
          tr.stake,
          tr.payoutRate,
          getAssetBySymbol(tr.symbol).decimals
        );
        offMap.set(tr.id, { ...res, exitPrice: offExit });
      }
      if (offMap.size > 0) {
        setTrades((prev) =>
          prev.map((tr) => {
            const hit = offMap.get(tr.id);
            if (!hit || tr.outcome !== 'ACTIVE') return tr;
            return {
              ...tr,
              exitPrice: hit.exitPrice,
              outcome: hit.outcome,
              profitLoss: hit.profitLoss,
            };
          })
        );
        for (const id of offMap.keys()) {
          if (id.startsWith('auto-')) settledCycleIdsRef.current.add(id.slice(5));
        }
      }
    }

    // Guard strictly so switching symbols mid-expiry never settles a trade against another pair's price
    const isSymbolFeedReady =
      loadedFeedRef.current.key.startsWith(`${selectedSymbol}:`) &&
      candlesRef.current.length > 0 &&
      liveQuoteRef.current?.symbol === selectedSymbol;
    const liveExitPrice = isSymbolFeedReady ? getLatestLivePrice() : 0;
    if (liveExitPrice <= 0) return;

    // 1. Forex Break-Even Profit-Lock: when TP1 hits on a Forex trade with TP2 runner,
    // lock SL to Entry + 30% of TP1 distance (guaranteed green) and let the runner ride to TP2!
    const toLockProfit = tradesRef.current.filter((tr) => {
      if (tr.outcome !== 'ACTIVE' || tr.symbol !== selectedSymbol || tr.tradeMode !== 'forex') return false;
      if (tr.tp1Hit || nowMs - tr.entryTime < 4000) return false;
      if (typeof tr.takeProfit !== 'number' || typeof tr.takeProfit2 !== 'number') return false;
      const validTp2 =
        tr.direction === 'UP' ? tr.takeProfit2 > tr.takeProfit : tr.takeProfit2 < tr.takeProfit;
      if (!validTp2) return false;
      const hitTp1 =
        tr.direction === 'UP' ? liveExitPrice >= tr.takeProfit : liveExitPrice <= tr.takeProfit;
      const hitTp2 =
        tr.direction === 'UP' ? liveExitPrice >= tr.takeProfit2 : liveExitPrice <= tr.takeProfit2;
      return hitTp1 && !hitTp2;
    });
    if (toLockProfit.length > 0) {
      const lockIds = new Set(toLockProfit.map((t) => t.id));
      setTrades((prev) =>
        prev.map((tr) => {
          if (!lockIds.has(tr.id) || tr.tp1Hit || typeof tr.takeProfit !== 'number') return tr;
          const tp1Span = Math.abs(tr.takeProfit - tr.entryPrice);
          const lockedProfitSl =
            tr.direction === 'UP'
              ? tr.entryPrice + tp1Span * 0.3
              : tr.entryPrice - tp1Span * 0.3;
          return {
            ...tr,
            tp1Hit: true,
            stopLoss: lockedProfitSl,
          };
        })
      );
    }

    const dueOnSelected = tradesRef.current.filter((tr) => {
      if (tr.outcome !== 'ACTIVE' || tr.symbol !== selectedSymbol) return false;
      if (tr.tradeMode === 'forex') {
        const pastEntryGrace = nowMs - tr.entryTime >= 4000;
        const hasRunnerTp2 =
          typeof tr.takeProfit2 === 'number' &&
          typeof tr.takeProfit === 'number' &&
          (tr.direction === 'UP' ? tr.takeProfit2 > tr.takeProfit : tr.takeProfit2 < tr.takeProfit);
        const targetTp = hasRunnerTp2 ? tr.takeProfit2 : tr.takeProfit;
        const hitTp =
          pastEntryGrace &&
          typeof targetTp === 'number' &&
          ((tr.direction === 'UP' && liveExitPrice >= targetTp) ||
            (tr.direction === 'DOWN' && liveExitPrice <= targetTp));
        const hitSl =
          pastEntryGrace &&
          typeof tr.stopLoss === 'number' &&
          ((tr.direction === 'UP' && liveExitPrice <= tr.stopLoss) ||
            (tr.direction === 'DOWN' && liveExitPrice >= tr.stopLoss));
        return hitTp || hitSl || nowMs >= tr.expiryTime;
      }
      return nowMs >= tr.expiryTime;
    });

    if (dueOnSelected.length > 0) {
      const exitPrice = liveExitPrice;
      const settledMap = new Map<
        string,
        { outcome: 'PROFIT' | 'LOSS' | 'TIE'; profitLoss: number; asset: string }
      >();

      for (const tr of dueOnSelected) {
        if (tr.tradeMode === 'forex') {
          const pastEntryGrace = nowMs - tr.entryTime >= 4000;
          const spec = getInstrumentPipSpec(tr.symbol, tr.entryPrice);
          const pipSize = spec.pipSize > 0 ? spec.pipSize : 0.0001;
          const lot = tr.lotSize && tr.lotSize > 0 ? tr.lotSize : readSavedForexLotSize();
          const pipVal = spec.pipValuePerStdLot * lot;
          const signedDiff =
            tr.direction === 'UP' ? exitPrice - tr.entryPrice : tr.entryPrice - exitPrice;
          const livePips = signedDiff / pipSize;
          const realUsd = Number((livePips * pipVal).toFixed(2));
          const hasRunnerTp2 =
            typeof tr.takeProfit2 === 'number' &&
            typeof tr.takeProfit === 'number' &&
            (tr.direction === 'UP' ? tr.takeProfit2 > tr.takeProfit : tr.takeProfit2 < tr.takeProfit);
          const targetTp = hasRunnerTp2 ? tr.takeProfit2 : tr.takeProfit;
          const hitTp =
            pastEntryGrace &&
            typeof targetTp === 'number' &&
            ((tr.direction === 'UP' && exitPrice >= targetTp) ||
              (tr.direction === 'DOWN' && exitPrice <= targetTp));
          const hitSl =
            pastEntryGrace &&
            typeof tr.stopLoss === 'number' &&
            ((tr.direction === 'UP' && exitPrice <= tr.stopLoss) ||
              (tr.direction === 'DOWN' && exitPrice >= tr.stopLoss));
          if (hitTp) {
            const tpPips = Math.abs(targetTp! - tr.entryPrice) / pipSize;
            const tpUsd = Number(Math.max(Math.abs(realUsd), tpPips * pipVal).toFixed(2));
            settledMap.set(tr.id, {
              outcome: 'PROFIT',
              profitLoss: tpUsd,
              asset: tr.asset,
            });
            continue;
          }
          if (hitSl) {
            if (tr.tp1Hit) {
              // Locked Break-Even+ profit stop after TP1 — settles strictly in PROFIT!
              const lockedPips = Math.abs(tr.stopLoss! - tr.entryPrice) / pipSize;
              const lockedUsd = Number(Math.max(0.01, lockedPips * pipVal).toFixed(2));
              settledMap.set(tr.id, {
                outcome: 'PROFIT',
                profitLoss: lockedUsd,
                asset: tr.asset,
              });
              continue;
            }
            const slPips = Math.abs(tr.entryPrice - tr.stopLoss!) / pipSize;
            const slUsd = Number((-Math.max(Math.abs(realUsd), slPips * pipVal)).toFixed(2));
            settledMap.set(tr.id, {
              outcome: 'LOSS',
              profitLoss: slUsd,
              asset: tr.asset,
            });
            continue;
          }
          settledMap.set(tr.id, {
            outcome: realUsd > 0 ? 'PROFIT' : realUsd < 0 ? 'LOSS' : 'TIE',
            profitLoss: realUsd,
            asset: tr.asset,
          });
          continue;
        }
        const settled = evaluateTradeOutcome(
          tr.direction,
          tr.entryPrice,
          exitPrice,
          tr.stake,
          tr.payoutRate,
          getAssetBySymbol(tr.symbol).decimals
        );
        settledMap.set(tr.id, { ...settled, asset: tr.asset });
      }

      setTrades((prev) =>
        prev.map((tr) => {
          const hit = settledMap.get(tr.id);
          if (!hit || tr.outcome !== 'ACTIVE') return tr;
          return {
            ...tr,
            exitPrice,
            outcome: hit.outcome,
            profitLoss: hit.profitLoss,
          };
        })
      );

      for (const [id, info] of settledMap.entries()) {
        if (id.startsWith('auto-')) {
          settledCycleIdsRef.current.add(id.slice(5));
        }
        if (
          tradeCycleRef.current.phase === 'LOCKED' &&
          tradeCycleRef.current.locked &&
          (id === `auto-${tradeCycleRef.current.locked.id}` ||
            nowMs >= tradeCycleRef.current.locked.expiresAt)
        ) {
          const doneLock = tradeCycleRef.current.locked;
          settledCycleIdsRef.current.add(doneLock.id);
          lastSettledCycleIdRef.current = doneLock.id;
          const cooldownMs = doneLock.expirySeconds <= 15 ? 550 : doneLock.expirySeconds <= 30 ? 900 : 3500;
          setTradeCycle((prev) =>
            prev.phase === 'LOCKED' && prev.locked?.id === doneLock.id
              ? {
                  ...prev,
                  phase: 'NEXT_READY',
                  preAlert: null,
                  pending: null,
                  locked: null,
                  lastOutcome: {
                    id: doneLock.id,
                    asset: doneLock.asset,
                    direction: doneLock.direction,
                    entryPrice: doneLock.entryPrice,
                    exitPrice,
                    expirySeconds: doneLock.expirySeconds,
                    outcome: info.outcome,
                    patternName: doneLock.patternName,
                    patternNameUr: doneLock.patternNameUr,
                    confidence: doneLock.confidence,
                    settledAt: nowMs,
                    settledCandleTime: doneLock.candleTime,
                  },
                  nextReadyUntil: nowMs + cooldownMs,
                }
              : prev
          );
        }
        if (!announcedSettledIdsRef.current.has(id)) {
          announcedSettledIdsRef.current.add(id);
          playCycleSettledAlert(info.outcome, soundAlerts, info.asset, lang, voiceAlerts, voiceMarketMode);
          const settledTrade = tradesRef.current.find((t) => t.id === id);
          if (settledTrade && isOtcSymbol(settledTrade.symbol) && info.outcome !== 'TIE') {
            const lesson =
              info.outcome === 'LOSS'
                ? diagnoseOtcLoss({
                    trade: { ...settledTrade, exitPrice: liveExitPrice },
                    candles: candlesRef.current,
                    technical: computeTechnicalSummary(candlesRef.current),
                    nowMs: Date.now(),
                  })
                : null;
            setOtcSelfCorrectState((prev) => {
              const next = lesson
                ? recordOtcOutcome(prev, 'LOSS', lesson)
                : recordOtcOutcome(prev, 'PROFIT', {
                    symbol: settledTrade.symbol,
                    patternName: settledTrade.patternName || 'Price Action Setup',
                    tradeId: settledTrade.id,
                    nowMs: Date.now(),
                  });
              saveOtcSelfCorrectionState(next);
              return next;
            });
            void fetch('/api/otc/self-correct/outcome', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(
                lesson
                  ? { outcome: 'LOSS', ...lesson }
                  : {
                      outcome: 'PROFIT',
                      tradeId: settledTrade.id,
                      symbol: settledTrade.symbol,
                      asset: settledTrade.asset,
                      patternName: settledTrade.patternName || 'Price Action Setup',
                      direction: settledTrade.direction,
                      entryPrice: settledTrade.entryPrice,
                      exitPrice: liveExitPrice,
                      recordedAt: Date.now(),
                    }
              ),
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((json: { state?: OtcSelfCorrectionState } | null) => {
                if (json?.state) {
                  setOtcSelfCorrectState((prev) => {
                    const merged = mergeOtcSelfCorrectionStates(prev, json.state!);
                    saveOtcSelfCorrectionState(merged);
                    return merged;
                  });
                }
              })
              .catch(() => undefined);
          }
          if (typeof document !== 'undefined' && document.hidden) {
            const sign = info.profitLoss >= 0 ? '+' : '';
            void sendLockScreenTradeNotification({
              title: `${info.outcome} · ${info.asset}`,
              body: `${sign}$${info.profitLoss.toFixed(2)} — ${
                lang === 'ur' ? 'ٹریڈ مکمل ہو گئی، اگلا سگنل سکین ہو رہا ہے۔' : 'Trade settled — scanning next signal.'
              }`,
              tag: `ab-bot-settled-${id}`,
              urgent: true,
            });
          }
        }
      }
    }

    const dueOther = tradesRef.current.filter(
      (tr) =>
        tr.outcome === 'ACTIVE' &&
        tr.symbol !== selectedSymbol &&
        nowMs >= tr.expiryTime &&
        !settlingOtherIdsRef.current.has(tr.id)
    );

    if (dueOther.length > 0) {
      dueOther.forEach((tr) => {
        settlingOtherIdsRef.current.add(tr.id);
        fetchMarketCandlesData(tr.symbol, tr.timeframe, 5)
          .then((res) => {
            const fetchedExit = res.candles[res.candles.length - 1]?.close ?? tr.entryPrice;
            const settled = evaluateTradeOutcome(
              tr.direction,
              tr.entryPrice,
              fetchedExit,
              tr.stake,
              tr.payoutRate,
              getAssetBySymbol(tr.symbol).decimals
            );
            setTrades((prev) =>
              prev.map((item) =>
                item.id === tr.id && item.outcome === 'ACTIVE'
                  ? {
                      ...item,
                      exitPrice: fetchedExit,
                      outcome: settled.outcome,
                      profitLoss: settled.profitLoss,
                    }
                  : item
              )
            );
            if (!announcedSettledIdsRef.current.has(tr.id)) {
              announcedSettledIdsRef.current.add(tr.id);
              if (tr.id.startsWith('auto-')) settledCycleIdsRef.current.add(tr.id.slice(5));
              const trMode: 'forex' | 'otc' = isOtcSymbol(tr.symbol) ? 'otc' : 'forex';
              playCycleSettledAlert(settled.outcome, soundAlerts, tr.asset, lang, voiceAlerts, trMode);
              if (trMode === 'otc' && settled.outcome !== 'TIE') {
                const otherLesson =
                  settled.outcome === 'LOSS'
                    ? diagnoseOtcLoss({
                        trade: { ...tr, exitPrice: fetchedExit },
                        candles: res.candles,
                        technical: computeTechnicalSummary(res.candles),
                        nowMs: Date.now(),
                      })
                    : null;
                setOtcSelfCorrectState((prev) => {
                  const next = otherLesson
                    ? recordOtcOutcome(prev, 'LOSS', otherLesson)
                    : recordOtcOutcome(prev, 'PROFIT', {
                        symbol: tr.symbol,
                        patternName: tr.patternName || 'Price Action Setup',
                        tradeId: tr.id,
                        nowMs: Date.now(),
                      });
                  saveOtcSelfCorrectionState(next);
                  return next;
                });
                void fetch('/api/otc/self-correct/outcome', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(
                    otherLesson
                      ? { outcome: 'LOSS', ...otherLesson }
                      : {
                          outcome: 'PROFIT',
                          tradeId: tr.id,
                          symbol: tr.symbol,
                          asset: tr.asset,
                          patternName: tr.patternName || 'Price Action Setup',
                          direction: tr.direction,
                          entryPrice: tr.entryPrice,
                          exitPrice: fetchedExit,
                          recordedAt: Date.now(),
                        }
                  ),
                })
                  .then((r) => (r.ok ? r.json() : null))
                  .then((json: { state?: OtcSelfCorrectionState } | null) => {
                    if (json?.state) {
                      setOtcSelfCorrectState((prev) => {
                        const merged = mergeOtcSelfCorrectionStates(prev, json.state!);
                        saveOtcSelfCorrectionState(merged);
                        return merged;
                      });
                    }
                  })
                  .catch(() => undefined);
              }
            }
          })
          .catch(() => {
            // Never leave an expired orphan ACTIVE trade stuck forever if offline/remote symbol fails
            if (Date.now() - tr.expiryTime > 20_000) {
              setTrades((prev) =>
                prev.map((item) =>
                  item.id === tr.id && item.outcome === 'ACTIVE'
                    ? { ...item, exitPrice: tr.entryPrice, outcome: 'TIE', profitLoss: 0 }
                    : item
                )
              );
            }
          })
          .finally(() => {
            settlingOtherIdsRef.current.delete(tr.id);
          });
      });
    }
  }, [nowMs, getLatestLivePrice, selectedSymbol, soundAlerts, lang, voiceAlerts, voiceMarketMode]);

  // Fulfill explicit click on a top CONFIRMED alert (OPEN NOW / confirmed chip): lock & place the trade once live healthy feed confirms it.
  useEffect(() => {
    const pending = pendingRadarConfirmRef.current;
    if (!pending) return;
    if (activeView === 'quotex') {
      pendingRadarConfirmRef.current = null;
      return;
    }
    const now = Date.now();
    if (now > pending.expiresAt) {
      pendingRadarConfirmRef.current = null;
      return;
    }
    if (selectedSymbol !== pending.symbol || asset.symbol !== pending.symbol) return;
    if (tradesRef.current.some((tr) => tr.outcome === 'ACTIVE' && tr.symbol === asset.symbol)) {
      pendingRadarConfirmRef.current = null;
      return;
    }
    if (!marketStatus.isOpen) {
      pendingRadarConfirmRef.current = null;
      return;
    }
    if (isLoadingCandles || candles.length < 10) return;

    const activeFeedQuality = assessFeedAndPairQuality({
      symbol: asset.symbol,
      source: feedSource,
      candles,
      confidence: livePattern?.confidence ?? pending.confidence,
    });
    if (!activeFeedQuality.tradable) return;

    const isTightPair = isTightCrossFxSymbol(asset.symbol);
    const isTightRealFx = isTightPair && !isOtcSymbol(asset.symbol);
    if (isTightRealFx && !mtfMatrix && now - pending.requestedAt < 4500) return;

    if (livePattern) {
      if (
        livePattern.cooldownStatus?.active ||
        (!livePattern.confirmed && livePattern.bookBrain?.veto) ||
        livePattern.tradeVerdictStatus === 'WRONG_TRADE' ||
        (livePattern.direction !== 'SKIP' && livePattern.direction !== pending.direction)
      ) {
        pendingRadarConfirmRef.current = null;
        return;
      }
      if (isTightPair && (!livePattern.confirmed || livePattern.direction !== pending.direction)) {
        if (now - pending.requestedAt < 4500) return;
        pendingRadarConfirmRef.current = null;
        return;
      }
    } else if (isTightPair) {
      if (now - pending.requestedAt < 4500) return;
      pendingRadarConfirmRef.current = null;
      return;
    }

    const patternName = livePattern?.patternName ?? pending.patternName ?? 'Confirmed Setup';
    const patternNameUr = livePattern?.patternNameUr ?? pending.patternNameUr ?? 'کنفرم ٹریڈ سیٹ اپ';
    const confidence = livePattern?.confidence ?? pending.confidence;

    if (isOtcSymbol(asset.symbol)) {
      const otcGuard = evaluateOtcLearningGuard(
        otcSelfCorrectState,
        asset.symbol,
        patternName,
        confidence,
        now
      );
      if (!otcGuard.allowed) {
        pendingRadarConfirmRef.current = null;
        return;
      }
    }

    const liveEntry = getLatestLivePrice();
    if (!Number.isFinite(liveEntry) || liveEntry <= 0) return;

    const latestCandleTime = candles[candles.length - 1]?.time ?? 0;
    const { stopLoss: safeSl, takeProfit: safeTp } = sanitizeSlTpForEntry(
      pending.direction,
      liveEntry,
      livePattern?.tradeSetup?.stopLoss,
      livePattern?.tradeSetup?.takeProfit1
    );
    const nextLockedState = lockConfirmedRadarCycle({
      state: tradeCycleRef.current,
      asset: asset.displayName,
      direction: pending.direction,
      entryPrice: liveEntry,
      expirySeconds: effectiveExpirySeconds,
      candleTime: latestCandleTime,
      confidence,
      patternName,
      patternNameUr,
      checksPassed: livePattern?.checksPassed ?? pending.checksPassed ?? 4,
      totalChecks: livePattern?.totalChecks ?? pending.totalChecks ?? 6,
      weightedScore: livePattern?.weightedConsensus?.score ?? pending.weightedScore,
      mode: forexOnlyMode ? 'forex' : 'binary',
      stopLoss: safeSl,
      takeProfit: safeTp,
      takeProfit2: livePattern?.tradeSetup?.takeProfit2,
      nowMs: now,
    });

    pendingRadarConfirmRef.current = null;
    if (nextLockedState.phase === 'LOCKED' && nextLockedState.locked) {
      const lockedItem = nextLockedState.locked;
      setTradeCycle(nextLockedState);
      lastLockedCycleIdRef.current = lockedItem.id;
      const autoId = `auto-${lockedItem.id}`;
      if (!autoPlacedCycleIdsRef.current.has(lockedItem.id)) {
        autoPlacedCycleIdsRef.current.add(lockedItem.id);
        const savedLot = forexOnlyMode ? readSavedForexLotSize() : undefined;
        const autoRecord: TradeRecord = {
          id: autoId,
          asset: lockedItem.asset || asset.displayName,
          symbol: asset.symbol,
          timeframe,
          direction: lockedItem.direction,
          stake: 50,
          payoutRate: asset.payout,
          entryPrice: liveEntry,
          entryTime: lockedItem.lockedAt,
          expirySeconds: lockedItem.expirySeconds,
          expiryTime: lockedItem.expiresAt,
          outcome: 'ACTIVE',
          profitLoss: 0,
          patternName: lockedItem.patternName,
          confidence: lockedItem.confidence,
          sourceMode: 'live-chart',
          tradeMode: forexOnlyMode ? 'forex' : 'binary',
          stopLoss: safeSl,
          takeProfit: safeTp,
          takeProfit2:
            forexOnlyMode &&
            typeof lockedItem.takeProfit2 === 'number' &&
            typeof safeTp === 'number' &&
            (lockedItem.direction === 'UP'
              ? lockedItem.takeProfit2 > safeTp
              : lockedItem.takeProfit2 < safeTp)
              ? lockedItem.takeProfit2
              : undefined,
          lotSize: savedLot,
        };
        setTrades((prev) =>
          prev.some((tr) => tr.id === autoId || (tr.outcome === 'ACTIVE' && tr.symbol === asset.symbol))
            ? prev
            : [autoRecord, ...prev]
        );
      }
      playConfirmedEntryAlert(
        lockedItem.direction,
        lockedItem.asset,
        lockedItem.confidence,
        lang,
        soundAlerts || pipActive,
        voiceAlerts,
        formatExpiryLabel(lockedItem.expirySeconds),
        voiceMarketMode,
        undefined,
        getVipPriorityTier(asset.symbol)
      );
      const pickup = buildPickupAlertCopy({
        assetName: lockedItem.asset,
        direction: lockedItem.direction,
        confidence: lockedItem.confidence,
        lang,
        vipTier: getVipPriorityTier(asset.symbol),
      });
      void sendLockScreenTradeNotification({
        title: pickup.title,
        body: pickup.body,
        tag: `ab-bot-locked-${lockedItem.id}`,
        urgent: true,
      });
    }
  }, [
    activeView,
    asset.displayName,
    asset.payout,
    asset.symbol,
    candles,
    effectiveExpirySeconds,
    feedSource,
    forexOnlyMode,
    getLatestLivePrice,
    isLoadingCandles,
    lang,
    livePattern,
    marketStatus.isOpen,
    mtfMatrix,
    nowMs,
    otcSelfCorrectState,
    pipActive,
    selectedSymbol,
    soundAlerts,
    timeframe,
    voiceAlerts,
    voiceMarketMode,
  ]);

  // Local Trade Cycle Progression: ALWAYS active for fast Quotex OTC (<=60s), and fallback offline for Forex/1m+
  // Paused while inside Connect Quotex view so mismatched reference-chart alerts never conflict with live Quotex scans.
  useEffect(() => {
    if (activeView === 'quotex') return;
    // Always run local engine for fast OTC (<=60s), AND whenever the local chart detects a confirmed setup
    // while tradeCycle is still WAITING (prevents PC/laptop browsers from stalling on tickless server WAITING frames!).
    const hasConfirmedLocalTrigger = Boolean(
      tradeCycle.phase === 'WAITING' &&
        livePattern &&
        livePattern.confirmed &&
        (livePattern.direction === 'UP' || livePattern.direction === 'DOWN')
    );
    if (
      !isFastOtcMode &&
      !hasConfirmedLocalTrigger &&
      Date.now() - lastSyncOkAtRef.current < 4500
    ) {
      return;
    }
    if (!marketStatus.isOpen) return;
    const activeFeedQuality = assessFeedAndPairQuality({
      symbol: asset.symbol,
      source: feedSource,
      candles,
      confidence: livePattern?.confidence,
    });
    if (!activeFeedQuality.tradable) return;
    const latestCandleTime = candles[candles.length - 1]?.time ?? 0;
    const hasAnyExternalTrade = Boolean(anyActiveUserTrade);
    const localAutoProBlocked =
      !isStrictOtcActive &&
      forexOnlyMode &&
      tradeCycle.phase === 'WAITING' &&
      livePattern &&
      (livePattern.direction === 'UP' || livePattern.direction === 'DOWN') &&
      evaluateAiProFiltersSuite({
        config: loadAiProFiltersConfig(),
        symbol: asset.symbol,
        timeframe,
        expirySeconds: effectiveExpirySeconds,
        livePattern,
        signal: null,
        candles,
        currentPrice: getLatestLivePrice(),
        nowMs,
        isOtcMode: false,
        marketIntelligence: effectiveMarketIntelligence,
        multiHorizon: multiHorizonSnapshot,
      }).proReadiness.shouldBlockForexEntry;
    const localCouncilReport =
      tradeCycle.phase === 'WAITING' &&
      livePattern &&
      (livePattern.direction === 'UP' || livePattern.direction === 'DOWN')
        ? evaluateAnalystCouncil150({
            symbol: asset.symbol,
            timeframe,
            expirySeconds: effectiveExpirySeconds,
            livePattern,
            candles,
            currentPrice: getLatestLivePrice(),
            nowMs,
            isOtcMode: isStrictOtcActive || !forexOnlyMode,
            marketIntelligence:
              isStrictOtcActive || !forexOnlyMode ? null : effectiveMarketIntelligence,
            multiHorizon:
              isStrictOtcActive || !forexOnlyMode ? null : multiHorizonSnapshot,
          })
        : null;
    const localCouncilBlocked = Boolean(
      localCouncilReport &&
        !localCouncilReport.ownerDecision.approved &&
        (localCouncilReport.riskVetoActive ||
          localCouncilReport.ownerDecision.balanceStatus === 'INFIGHTING' ||
          localCouncilReport.ownerDecision.timingStatus === 'LATE_CHASE')
    );
    const gatedPattern =
      (localAutoProBlocked || localCouncilBlocked) && livePattern
        ? { ...livePattern, direction: 'SKIP' as const }
        : livePattern;
    const result = advanceTradeCycle({
      state: tradeCycle,
      asset: asset.displayName,
      expirySeconds: effectiveExpirySeconds,
      mode: forexOnlyMode ? 'forex' : 'binary',
      currentPrice: getLatestLivePrice(),
      latestCandleTime,
      livePattern: gatedPattern,
      nowMs,
      hasExternalActiveTrade: hasAnyExternalTrade,
    });

    if (result.nextState !== tradeCycle) {
      setTradeCycle(result.nextState);
    }

    setVoiceActiveTradeLock(
      hasAnyExternalTrade ||
        result.nextState.phase === 'GET_READY' ||
        result.nextState.phase === 'LOCKED'
    );

    if (
      !hasAnyExternalTrade &&
      result.enteredPreAlert &&
      lastPreAlertAtRef.current !== result.enteredPreAlert.startedAt
    ) {
      // Quietly track PRE_ALERT without speaking unconfirmed incoming warnings
      lastPreAlertAtRef.current = result.enteredPreAlert.startedAt;
    }

    if (
      !hasAnyExternalTrade &&
      result.enteredGetReady &&
      lastReadyAtRef.current !== result.enteredGetReady.startedAt
    ) {
      lastReadyAtRef.current = result.enteredGetReady.startedAt;
      // Subtle chime + 1-2s pre-entry lock-screen notification (deduplicated per pair/direction)
      playGetReadyHornAlert(
        result.enteredGetReady.direction,
        asset.displayName,
        lang,
        soundAlerts,
        false,
        voiceMarketMode
      );
      const preKey = `${asset.symbol}:${result.enteredGetReady.direction}`;
      const nowNotif = Date.now();
      if (nowNotif - (lastPreEntryNotifMapRef.current.get(preKey) ?? 0) >= 12_000) {
        lastPreEntryNotifMapRef.current.set(preKey, nowNotif);
        const secsAway = Math.max(
          1,
          Math.min(3, Math.ceil((result.enteredGetReady.verifyUntil - nowMs) / 1000))
        );
        const preCopy = buildPreEntryAlertCopy({
          assetName: asset.displayName,
          direction: result.enteredGetReady.direction,
          confidence: result.enteredGetReady.confidence,
          secondsAway: secsAway,
          marketMode: isOtcSymbol(asset.symbol) ? 'otc' : 'forex',
          lang,
          vipTier: getVipPriorityTier(asset.symbol),
        });
        void sendLockScreenTradeNotification({
          title: preCopy.title,
          body: preCopy.body,
          tag: `ab-bot-pre-${asset.symbol}-${result.enteredGetReady.direction}`,
          urgent: true,
        });
      }
    }

    if (
      result.newlyLocked &&
      lastLockedCycleIdRef.current !== result.newlyLocked.id &&
      !settledCycleIdsRef.current.has(result.newlyLocked.id) &&
      result.newlyLocked.expiresAt > nowMs
    ) {
      lastLockedCycleIdRef.current = result.newlyLocked.id;
      const lockedItem = result.newlyLocked;
      const autoId = `auto-${lockedItem.id}`;
      if (
        !autoPlacedCycleIdsRef.current.has(lockedItem.id) &&
        !tradesRef.current.some((tr) => tr.outcome === 'ACTIVE' && tr.symbol === asset.symbol)
      ) {
        autoPlacedCycleIdsRef.current.add(lockedItem.id);
        const liveChartEntry = getLatestLivePrice();
        const autoEntry = liveChartEntry > 0 ? liveChartEntry : lockedItem.entryPrice;
        if (autoEntry > 0) {
          const { stopLoss: safeSl, takeProfit: safeTp } = sanitizeSlTpForEntry(
            lockedItem.direction,
            autoEntry,
            lockedItem.stopLoss,
            lockedItem.takeProfit
          );
          const savedLot = forexOnlyMode ? readSavedForexLotSize() : undefined;
          const safeEntryTime =
            Number.isFinite(lockedItem.lockedAt) && lockedItem.lockedAt > 0
              ? lockedItem.lockedAt
              : nowMs;
          const safeExpiryTime = safeEntryTime + lockedItem.expirySeconds * 1000;
          const autoRecord: TradeRecord = {
            id: autoId,
            asset: lockedItem.asset || asset.displayName,
            symbol: asset.symbol,
            timeframe,
            direction: lockedItem.direction,
            stake: 50,
            payoutRate: asset.payout,
            entryPrice: autoEntry,
            entryTime: safeEntryTime,
            expirySeconds: lockedItem.expirySeconds,
            expiryTime: safeExpiryTime,
            outcome: 'ACTIVE',
            profitLoss: 0,
            patternName: lockedItem.patternName || 'Price Action Setup',
            confidence: lockedItem.confidence ?? 80,
            sourceMode: 'live-chart',
            tradeMode: forexOnlyMode ? 'forex' : 'binary',
            stopLoss: safeSl,
            takeProfit: safeTp,
            takeProfit2:
              forexOnlyMode &&
              typeof lockedItem.takeProfit2 === 'number' &&
              typeof safeTp === 'number' &&
              (lockedItem.direction === 'UP'
                ? lockedItem.takeProfit2 > safeTp
                : lockedItem.takeProfit2 < safeTp)
                ? lockedItem.takeProfit2
                : undefined,
            lotSize: savedLot,
          };
          setTrades((prev) =>
            prev.some((tr) => tr.id === autoId || (tr.outcome === 'ACTIVE' && tr.symbol === asset.symbol))
              ? prev
              : [autoRecord, ...prev]
          );
        }
      }
      const lockedTargetVoice =
        lang === 'ur'
          ? result.newlyLocked.targetWindowUr ?? result.newlyLocked.targetWindowEn
          : result.newlyLocked.targetWindowEn ?? result.newlyLocked.targetWindowUr;
      playConfirmedEntryAlert(
        result.newlyLocked.direction,
        result.newlyLocked.asset,
        result.newlyLocked.confidence,
        lang,
        soundAlerts || pipActive,
        voiceAlerts,
        formatExpiryLabel(result.newlyLocked.expirySeconds),
        voiceMarketMode,
        lockedTargetVoice,
        getVipPriorityTier(asset.symbol)
      );
      const pickup = buildPickupAlertCopy({
        assetName: result.newlyLocked.asset,
        direction: result.newlyLocked.direction,
        confidence: result.newlyLocked.confidence,
        lang,
        vipTier: getVipPriorityTier(asset.symbol),
      });
      void sendLockScreenTradeNotification({
        title: pickup.title,
        body: pickup.body,
        tag: `ab-bot-locked-${result.newlyLocked.id}`,
        urgent: true,
      });
    }

    if (result.newlySettled && lastSettledCycleIdRef.current !== result.newlySettled.id) {
      lastSettledCycleIdRef.current = result.newlySettled.id;
      settledCycleIdsRef.current.add(result.newlySettled.id);
      setLiveSignal(null);
      if (result.newlySettled.outcome !== 'TIE') {
        const rec: TradeRecord = {
          id: `exp-${result.newlySettled.id}`,
          asset: result.newlySettled.asset,
          symbol: asset.symbol,
          timeframe,
          direction: result.newlySettled.direction,
          stake: 10,
          payoutRate: asset.payout,
          entryPrice: result.newlySettled.entryPrice,
          exitPrice: result.newlySettled.exitPrice,
          entryTime: result.newlySettled.settledAt - result.newlySettled.expirySeconds * 1000,
          expirySeconds: result.newlySettled.expirySeconds,
          expiryTime: result.newlySettled.settledAt,
          outcome: result.newlySettled.outcome,
          profitLoss:
            result.newlySettled.outcome === 'PROFIT'
              ? Number((10 * asset.payout).toFixed(2))
              : -10,
          patternName: result.newlySettled.patternName,
          confidence: result.newlySettled.confidence,
          sourceMode: 'live-chart',
        };
        setCycleExperience((prev) => [rec, ...prev].slice(0, 20));
        if (isOtcSymbol(asset.symbol)) {
          const localLesson =
            result.newlySettled.outcome === 'LOSS'
              ? diagnoseOtcLoss({
                  trade: rec,
                  candles: candlesRef.current,
                  technical: computeTechnicalSummary(candlesRef.current),
                  nowMs: Date.now(),
                })
              : null;
          setOtcSelfCorrectState((prev) => {
            const next = localLesson
              ? recordOtcOutcome(prev, 'LOSS', localLesson)
              : recordOtcOutcome(prev, 'PROFIT', {
                  symbol: asset.symbol,
                  patternName: result.newlySettled!.patternName || 'Price Action Setup',
                  tradeId: rec.id,
                  nowMs: Date.now(),
                });
            saveOtcSelfCorrectionState(next);
            return next;
          });
          void fetch('/api/otc/self-correct/outcome', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(
              localLesson
                ? { outcome: 'LOSS', ...localLesson }
                : {
                    outcome: 'PROFIT',
                    tradeId: rec.id,
                    symbol: asset.symbol,
                    asset: result.newlySettled.asset,
                    patternName: result.newlySettled.patternName || 'Price Action Setup',
                    direction: result.newlySettled.direction,
                    entryPrice: result.newlySettled.entryPrice,
                    exitPrice: result.newlySettled.exitPrice,
                    recordedAt: Date.now(),
                  }
            ),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((json: { state?: OtcSelfCorrectionState } | null) => {
              if (json?.state) {
                setOtcSelfCorrectState((prev) => {
                  const merged = mergeOtcSelfCorrectionStates(prev, json.state!);
                  saveOtcSelfCorrectionState(merged);
                  return merged;
                });
              }
            })
            .catch(() => undefined);
        }
      }
      playCycleSettledAlert(
        result.newlySettled.outcome,
        soundAlerts,
        asset.displayName,
        lang,
        voiceAlerts,
        voiceMarketMode
      );
    }
  }, [
    activeView,
    tradeCycle,
    nowMs,
    asset.displayName,
    asset.symbol,
    asset.payout,
    effectiveExpirySeconds,
    isFastOtcMode,
    forexOnlyMode,
    voiceMarketMode,
    getLatestLivePrice,
    candles,
    livePattern,
    timeframe,
    soundAlerts,
    voiceAlerts,
    pipActive,
    lang,
    marketStatus.isOpen,
    anyActiveUserTrade,
  ]);

  const handleStartNewTradeCycle = useCallback(() => {
    setTradeCycle((prev) => startNewTradeCycle(prev, Date.now()));
  }, []);

  const handleScanLiveChart = useCallback(async (isAuto = false) => {
    if (!marketStatus.isOpen) {
      setLiveSignal(null);
      if (!isAuto) {
        playMarketClosedAlert(asset.displayName, lang, soundAlerts, voiceAlerts, voiceMarketMode);
      }
      return;
    }
    if (candles.length === 0) return;
    setIsScanningLive(true);
    setLiveScanError(null);
    const buildClientBrainSignal = (): AISignal | null => {
      if (!livePattern) return null;
      const shouldTrade = livePattern.direction !== 'SKIP' && livePattern.confirmed;
      const sig = shouldTrade ? livePattern.direction : 'SKIP';
      const riskPct =
        livePattern.wrongTradeRiskPct ??
        (shouldTrade ? Math.max(11, 100 - livePattern.confidence) : 74);
      const verdictStatus =
        livePattern.tradeVerdictStatus ?? (shouldTrade ? 'TAKE_TRADE' : 'WRONG_TRADE');
      return {
        id: `local-brain-${Date.now()}`,
        timestamp: Date.now(),
        asset: asset.displayName,
        timeframe,
        sourceMode: 'live-chart',
        signal: sig,
        shouldTrade,
        confidence: livePattern.confidence,
        suggestedExpiry: livePattern.suggestedExpiry,
        patternDetected: livePattern.patternName,
        shortVerdictEn:
          sig === 'SKIP' && verdictStatus === 'WRONG_TRADE'
            ? `WRONG TRADE (${riskPct}% Risk) — Do Not Enter`
            : livePattern.headlineEn,
        shortVerdictUr:
          sig === 'SKIP' && verdictStatus === 'WRONG_TRADE'
            ? `❌ یہ ٹریڈ غلط ہے (${riskPct}% لاس کا خطرہ) — نہ لگائیں!`
            : livePattern.headlineUr,
        summaryEn:
          livePattern.bookBrain && !livePattern.bookBrain.veto
            ? `${livePattern.reasonEn} ${livePattern.bookBrain.summaryEn}.`
            : livePattern.reasonEn,
        summaryUr:
          livePattern.bookBrain && !livePattern.bookBrain.veto
            ? `${livePattern.reasonUr} ${livePattern.bookBrain.summaryUr}۔`
            : livePattern.reasonUr,
        experienceNote: livePattern.experienceNoteEn,
        riskWarning: 'Book Brain scan active — verify on Quotex Demo before live entries.',
        wrongTradeRiskPct: riskPct,
        tradeVerdictStatus: verdictStatus,
        nextCandleForecastEn: livePattern.nextCandleForecastEn,
        nextCandleForecastUr: livePattern.nextCandleForecastUr,
        recommendedMinutes: livePattern.recommendedMinutes,
        targetWindowEn: livePattern.targetWindowEn,
        targetWindowUr: livePattern.targetWindowUr,
        exitRuleEn: livePattern.exitRuleEn,
        exitRuleUr: livePattern.exitRuleUr,
        newsAnalysisEn: isStrictOtcActive
          ? 'Quotex OTC Isolated Mode: External News Brain & exchange orderbooks are AUTO-OFF.'
          : effectiveMarketIntelligence?.analystVerdictEn ?? effectiveMarketIntelligence?.summaryEn,
        newsAnalysisUr: isStrictOtcActive
          ? 'کوٹیکس OTC آئسولیٹڈ موڈ: بیرونی نیوز برین اور آرڈر بک خودکار طور پر بند (AUTO-OFF) ہیں۔'
          : effectiveMarketIntelligence?.analystVerdictUr ?? effectiveMarketIntelligence?.summaryUr,
        macroCycle1mEn: livePattern.macroCycle1mEn,
        macroCycle1mUr: livePattern.macroCycle1mUr,
        projectedPktWindow: livePattern.projectedPktWindow,
        sessionLabel: livePattern.sessionContext?.sessionNameEn,
        tradeSetup: livePattern.tradeSetup,
        operatingMode: livePattern.operatingMode ?? (isStrictOtcActive ? 'otc' : 'forex'),
        weightedScore: livePattern.weightedConsensus?.score,
        setupTier: livePattern.weightedConsensus?.tier,
        riskMultiplier: livePattern.weightedConsensus?.riskMultiplier,
        dominantBooks: livePattern.weightedConsensus?.dominantBooks,
        spreadGuard: effectiveSpreadGuard ?? undefined,
        csmSmt: effectiveCsmSmt ?? undefined,
      };
    };

    try {
      const resp = await fetch('/api/analyze', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: selectedSymbol,
          asset: asset.displayName,
          timeframe,
          selectedExpiry: formatExpiryLabel(effectiveExpirySeconds),
          marketStatus,
          htfTrend,
          mtfMatrix,
          operatingMode: isStrictOtcActive ? 'otc' : 'forex',
          marketIntelligence: effectiveMarketIntelligence,
          spreadGuard: effectiveSpreadGuard,
          csmSmt: effectiveCsmSmt,
          sourceMode: 'live-chart',
          technicalSummary: technical,
          recentCandles: candles.slice(-65),
          recentTrades: trades.slice(0, 12).map((tr) => ({
            asset: tr.asset,
            direction: tr.direction,
            outcome: tr.outcome,
            patternName: tr.patternName,
          })),
        }),
      });
      const parsed = parseSafeJsonText<AISignal & { error?: string }>(
        await resp.text(),
        resp.status
      );
      if (!parsed.ok || !resp.ok) {
        const localSignal = buildClientBrainSignal();
        if (localSignal) {
          setLiveSignal(localSignal);
          const latestCandleTime = candles[candles.length - 1]?.time ?? 0;
          const lockedState = lockGeminiSignalCycle(
            tradeCycleRef.current,
            localSignal,
            getLatestLivePrice(),
            effectiveExpirySeconds,
            latestCandleTime,
            Date.now()
          );
          setTradeCycle(lockedState);
          if (!isAuto || localSignal.signal !== 'SKIP') {
            playSignalSoundAndVoice(localSignal, lang, voiceAlerts, {
              manual: !isAuto,
              soundEnabled: soundAlerts || pipActive,
              marketMode: voiceMarketMode,
            });
          }
          return;
        }
        throw new Error(parsed.ok ? parsed.data.error || 'AI scan failed.' : parsed.error);
      }
      const nextSignal = parsed.data as AISignal;
      if (nextSignal.patternDetected === 'Market is Closed') {
        setLiveSignal(null);
        if (!isAuto) {
          playMarketClosedAlert(asset.displayName, lang, soundAlerts, voiceAlerts, voiceMarketMode);
        }
        return;
      }
      setLiveSignal(nextSignal);
      const latestCandleTime = candles[candles.length - 1]?.time ?? 0;
      const lockedState = lockGeminiSignalCycle(
        tradeCycleRef.current,
        nextSignal,
        getLatestLivePrice(),
        effectiveExpirySeconds,
        latestCandleTime,
        Date.now() + serverOffsetMsRef.current
      );
      setTradeCycle(lockedState);
      const triggeredNewLock =
        lockedState.phase === 'LOCKED' &&
        lockedState.locked &&
        lastLockedCycleIdRef.current !== lockedState.locked.id &&
        !settledCycleIdsRef.current.has(lockedState.locked.id) &&
        lockedState.locked.expiresAt > Date.now() + serverOffsetMsRef.current;
      if (triggeredNewLock && lockedState.locked) {
        lastLockedCycleIdRef.current = lockedState.locked.id;
        const lockedItem = lockedState.locked;
        const autoId = `auto-${lockedItem.id}`;
        if (
          !autoPlacedCycleIdsRef.current.has(lockedItem.id) &&
          !tradesRef.current.some((tr) => tr.outcome === 'ACTIVE' && tr.symbol === asset.symbol)
        ) {
          autoPlacedCycleIdsRef.current.add(lockedItem.id);
          const autoEntry = lockedItem.entryPrice > 0 ? lockedItem.entryPrice : getLatestLivePrice();
          if (autoEntry > 0) {
            const { stopLoss: safeSl, takeProfit: safeTp } = sanitizeSlTpForEntry(
              lockedItem.direction,
              autoEntry,
              lockedItem.stopLoss,
              lockedItem.takeProfit
            );
            const savedLot = forexOnlyMode ? readSavedForexLotSize() : undefined;
            const safeEntryTime =
              Number.isFinite(lockedItem.lockedAt) && lockedItem.lockedAt > 0
                ? lockedItem.lockedAt
                : Date.now() + serverOffsetMsRef.current;
            const safeExpiryTime = safeEntryTime + lockedItem.expirySeconds * 1000;
            const autoRecord: TradeRecord = {
              id: autoId,
              asset: lockedItem.asset || asset.displayName,
              symbol: asset.symbol,
              timeframe,
              direction: lockedItem.direction,
              stake: 50,
              payoutRate: asset.payout,
              entryPrice: autoEntry,
              entryTime: safeEntryTime,
              expirySeconds: lockedItem.expirySeconds,
              expiryTime: safeExpiryTime,
              outcome: 'ACTIVE',
              profitLoss: 0,
              patternName: lockedItem.patternName || 'Price Action Setup',
              confidence: lockedItem.confidence ?? 80,
              sourceMode: 'live-chart',
              tradeMode: forexOnlyMode ? 'forex' : 'binary',
              stopLoss: safeSl,
              takeProfit: safeTp,
              takeProfit2:
                forexOnlyMode &&
                typeof lockedItem.takeProfit2 === 'number' &&
                typeof safeTp === 'number' &&
                (lockedItem.direction === 'UP'
                  ? lockedItem.takeProfit2 > safeTp
                  : lockedItem.takeProfit2 < safeTp)
                  ? lockedItem.takeProfit2
                  : undefined,
              lotSize: savedLot,
            };
            setTrades((prev) =>
              prev.some((tr) => tr.id === autoId || (tr.outcome === 'ACTIVE' && tr.symbol === asset.symbol))
                ? prev
                : [autoRecord, ...prev]
            );
          }
        }
        let forexPipVoice: string | undefined;
        if (voiceMarketMode === 'forex' && technical.currentPrice > 0) {
          let fxBal = 1000;
          let fxRisk = 1.0;
          try {
            const sb = Number(localStorage.getItem('ab_bot_fx_balance_usd'));
            const sr = Number(localStorage.getItem('ab_bot_fx_risk_pct'));
            if (Number.isFinite(sb) && sb >= 50) fxBal = sb;
            if (Number.isFinite(sr) && sr >= 0.25 && sr <= 3) fxRisk = sr;
          } catch {
            // ignore storage errors
          }
          const dir = lockedState.locked.direction;
          const plan = computeSmartForexPipPlan({
            symbol: asset.symbol,
            decimals: asset.decimals,
            timeframe,
            entryPrice: technical.currentPrice,
            direction: dir,
            atr14: technical.atr14,
            supportLevel: technical.supportLevel,
            resistanceLevel: technical.resistanceLevel,
            confidence: lockedState.locked.confidence,
            adx: livePattern?.bookBrain?.adx,
            strategyVotesFor:
              dir === 'UP'
                ? livePattern?.strategyConsensus?.bullVotes
                : livePattern?.strategyConsensus?.bearVotes,
            strategyVotesAgainst:
              dir === 'UP'
                ? livePattern?.strategyConsensus?.bearVotes
                : livePattern?.strategyConsensus?.bullVotes,
            mtfAligned: livePattern?.mtfMatrix?.alignedDirection === dir,
            orderflowAligned: livePattern?.orderflow?.orderflowBias === dir,
            accountBalanceUsd: fxBal,
            maxRiskPct: fxRisk,
            selectedLotSize: readSavedForexLotSize(),
          });
          forexPipVoice = lang === 'ur' ? plan.voiceSummaryUr : plan.voiceSummaryEn;
        }
        playConfirmedEntryAlert(
          lockedState.locked.direction,
          lockedState.locked.asset,
          lockedState.locked.confidence,
          lang,
          soundAlerts || pipActive,
          voiceAlerts,
          formatExpiryLabel(lockedState.locked.expirySeconds),
          voiceMarketMode,
          forexPipVoice ??
            (lang === 'ur'
              ? lockedState.locked.targetWindowUr ?? lockedState.locked.targetWindowEn
              : lockedState.locked.targetWindowEn ?? lockedState.locked.targetWindowUr)
        );
        const pickup = buildPickupAlertCopy({
          assetName: lockedState.locked.asset,
          direction: lockedState.locked.direction,
          confidence: lockedState.locked.confidence,
          lang,
          vipTier: getVipPriorityTier(asset.symbol),
        });
        void sendLockScreenTradeNotification({
          title: pickup.title,
          body: pickup.body,
          tag: `ab-bot-locked-${lockedState.locked.id}`,
          urgent: true,
        });
      } else if ((voiceAlerts || pipActive) && !isAuto) {
        playSignalSoundAndVoice(nextSignal, lang, voiceAlerts, {
          manual: true,
          soundEnabled: soundAlerts || pipActive,
          marketMode: voiceMarketMode,
        });
      }
    } catch (err) {
      const localSignal = buildClientBrainSignal();
      if (localSignal) {
        setLiveSignal(localSignal);
        if (!isAuto) {
          playSignalSoundAndVoice(localSignal, lang, voiceAlerts, {
            manual: true,
            soundEnabled: soundAlerts || pipActive,
            marketMode: voiceMarketMode,
          });
        }
      } else {
        setLiveScanError(err instanceof Error ? err.message : 'Unable to complete AI scan.');
      }
    } finally {
      setIsScanningLive(false);
    }
  }, [
    candles,
    selectedSymbol,
    asset.displayName,
    timeframe,
    effectiveExpirySeconds,
    htfTrend,
    mtfMatrix,
    isStrictOtcActive,
    effectiveMarketIntelligence,
    effectiveSpreadGuard,
    effectiveCsmSmt,
    livePattern,
    technical,
    getLatestLivePrice,
    trades,
    soundAlerts,
    voiceAlerts,
    pipActive,
    lang,
    marketStatus,
  ]);

  // Automatic throttled Gemini AI + News Brain scan in Forex mode (no panic on rapid switches)
  const autoAiScanLastKeyRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  useEffect(() => {
    if (!forexOnlyMode || !autoScan || activeView !== 'desk') return;
    if (!marketStatus.isOpen || candles.length < 20 || isScanningLive) return;
    const scanKey = `${selectedSymbol}:${timeframe}`;
    const now = Date.now();
    if (
      autoAiScanLastKeyRef.current.key === scanKey &&
      now - autoAiScanLastKeyRef.current.at < 25_000
    ) {
      return;
    }
    autoAiScanLastKeyRef.current = { key: scanKey, at: now };
    const tId = window.setTimeout(() => {
      void handleScanLiveChart(true);
    }, 900);
    return () => window.clearTimeout(tId);
  }, [
    forexOnlyMode,
    autoScan,
    activeView,
    marketStatus.isOpen,
    candles.length,
    isScanningLive,
    selectedSymbol,
    timeframe,
    handleScanLiveChart,
  ]);

  const handleAnalyzeVisionImage = useCallback(
    async (imageBase64: string, imageMimeType: string, assetLabel: string) => {
      setIsScanningVision(true);
      setVisionScanError(null);
      try {
        const resp = await fetch('/api/analyze', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            asset: assetLabel,
            timeframe,
            selectedExpiry: formatExpiryLabel(effectiveExpirySeconds),
            sourceMode: 'quotex-vision',
            imageBase64,
            imageMimeType,
            recentTrades: trades.slice(0, 12).map((tr) => ({
              asset: tr.asset,
              direction: tr.direction,
              outcome: tr.outcome,
              patternName: tr.patternName,
            })),
          }),
        });
        const parsed = parseSafeJsonText<AISignal & { error?: string }>(
          await resp.text(),
          resp.status
        );
        if (!parsed.ok) {
          throw new Error(parsed.error);
        }
        if (!resp.ok) {
          throw new Error(parsed.data.error || 'Quotex Vision AI scan failed.');
        }
        const nextSignal = parsed.data as AISignal;
        setVisionSignal(nextSignal);
        if (voiceAlerts || pipActive) {
          playSignalSoundAndVoice(nextSignal, lang, voiceAlerts);
        }
      } catch (err) {
        setVisionScanError(
          err instanceof Error ? err.message : 'Unable to analyze Quotex chart frame.'
        );
      } finally {
        setIsScanningVision(false);
      }
    },
    [timeframe, effectiveExpirySeconds, trades, voiceAlerts, pipActive, lang]
  );

  const handlePlaceTrade = useCallback(
    (
      direction: TradeDirection,
      stake: number,
      expirySec: number,
      options?: PlaceTradeOrderOptions
    ) => {
      if (!marketStatus.isOpen) return;
      const liveEntry = getLatestLivePrice();
      if (liveEntry <= 0) return;
      const now = Date.now();
      const pattern =
        options?.patternName ??
        liveSignal?.patternDetected ??
        livePattern?.patternName ??
        technical.patterns[0]?.name ??
        'Price Action Setup';

      const newTrade: TradeRecord = {
        id: `tr-${now}-${Math.random().toString(36).slice(2, 6)}`,
        asset: asset.displayName,
        symbol: asset.symbol,
        timeframe,
        direction,
        stake,
        payoutRate: asset.payout,
        entryPrice: liveEntry,
        entryTime: now,
        expirySeconds: expirySec,
        expiryTime: now + expirySec * 1000,
        outcome: 'ACTIVE',
        profitLoss: 0,
        patternName: pattern,
        confidence: liveSignal?.confidence ?? livePattern?.confidence ?? 80,
        sourceMode: 'live-chart',
        tradeMode: options?.tradeMode ?? (forexOnlyMode ? 'forex' : 'binary'),
        stopLoss: options?.stopLoss,
        takeProfit: options?.takeProfit,
        lotSize: options?.lotSize,
      };
      setTrades((prev) => [newTrade, ...prev]);
    },
    [
      getLatestLivePrice,
      technical.patterns,
      liveSignal,
      livePattern,
      asset,
      timeframe,
      forexOnlyMode,
      marketStatus.isOpen,
    ]
  );

  const handleManualSettle = useCallback(
    (tradeId: string, outcome: 'PROFIT' | 'LOSS') => {
      const target = tradesRef.current.find((tr) => tr.id === tradeId);
      const targetAsset = target?.asset ?? asset.displayName;
      const liveExit = getLatestLivePrice();
      announcedSettledIdsRef.current.add(tradeId);
      if (tradeId.startsWith('auto-')) {
        settledCycleIdsRef.current.add(tradeId.slice(5));
      }
      setTrades((prev) =>
        prev.map((tr) => {
          if (tr.id !== tradeId) return tr;
          const pnl =
            outcome === 'PROFIT'
              ? Number((tr.stake * tr.payoutRate).toFixed(2))
              : Number((-tr.stake).toFixed(2));
          return {
            ...tr,
            outcome,
            profitLoss: pnl,
            exitPrice: tr.exitPrice ?? liveExit,
          };
        })
      );
      if (target && isOtcSymbol(target.symbol)) {
        const manualLesson =
          outcome === 'LOSS'
            ? diagnoseOtcLoss({
                trade: { ...target, exitPrice: target.exitPrice ?? liveExit },
                candles: candlesRef.current,
                technical: computeTechnicalSummary(candlesRef.current),
                nowMs: Date.now(),
              })
            : null;
        setOtcSelfCorrectState((prev) => {
          const next = manualLesson
            ? recordOtcOutcome(prev, 'LOSS', manualLesson)
            : recordOtcOutcome(prev, 'PROFIT', {
                symbol: target.symbol,
                patternName: target.patternName || 'Price Action Setup',
                tradeId: target.id,
                nowMs: Date.now(),
              });
          saveOtcSelfCorrectionState(next);
          return next;
        });
        void fetch('/api/otc/self-correct/outcome', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            manualLesson
              ? { outcome: 'LOSS', ...manualLesson }
              : {
                  outcome: 'PROFIT',
                  tradeId: target.id,
                  symbol: target.symbol,
                  asset: target.asset,
                  patternName: target.patternName || 'Price Action Setup',
                  direction: target.direction,
                  entryPrice: target.entryPrice,
                  exitPrice: target.exitPrice ?? liveExit,
                  recordedAt: Date.now(),
                }
          ),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((json: { state?: OtcSelfCorrectionState } | null) => {
            if (json?.state) {
              setOtcSelfCorrectState((prev) => {
                const merged = mergeOtcSelfCorrectionStates(prev, json.state!);
                saveOtcSelfCorrectionState(merged);
                return merged;
              });
            }
          })
          .catch(() => undefined);
      }
      playCycleSettledAlert(outcome, soundAlerts, targetAsset, lang, voiceAlerts, voiceMarketMode);
    },
    [getLatestLivePrice, asset.displayName, soundAlerts, lang, voiceAlerts, voiceMarketMode]
  );

  const handleLogExternalOutcome = useCallback(
    (
      direction: TradeDirection,
      outcome: 'PROFIT' | 'LOSS',
      stake: number,
      assetLabel: string,
      pattern: string,
      confidence: number
    ) => {
      const now = Date.now();
      const livePriceNow = getLatestLivePrice();
      const pnl =
        outcome === 'PROFIT'
          ? Number((stake * asset.payout).toFixed(2))
          : Number((-stake).toFixed(2));
      const record: TradeRecord = {
        id: `ext-${now}-${Math.random().toString(36).slice(2, 6)}`,
        asset: assetLabel,
        symbol: asset.symbol,
        timeframe,
        direction,
        stake,
        payoutRate: asset.payout,
        entryPrice: livePriceNow || asset.basePrice,
        exitPrice: livePriceNow || asset.basePrice,
        entryTime: now,
        expirySeconds: 60,
        expiryTime: now,
        outcome,
        profitLoss: pnl,
        patternName: pattern,
        confidence,
        sourceMode: 'quotex-vision',
      };
      setTrades((prev) => [record, ...prev]);
    },
    [asset, timeframe, getLatestLivePrice]
  );

  const activeDisplaySignal =
    activeView === 'quotex' && visionSignal ? visionSignal : liveSignal ?? visionSignal;
  const activeDisplayError =
    activeView === 'quotex' ? visionScanError ?? liveScanError : liveScanError;
  const activeScanning = activeView === 'quotex' ? isScanningVision : isScanningLive;

  // Compact Always-on-Top Horizontal PiP Bar that floats ABOVE real Quotex
  const updatePipWindow = useCallback(
    (win: Window | null, sig: AISignal | null, settled: TradeRecord | null) => {
      if (!win || win.closed) return;
      const doc = win.document;
      const signalEl = doc.getElementById('pip-signal');
      const verdictEl = doc.getElementById('pip-verdict');
      const lastEl = doc.getElementById('pip-last');
      if (signalEl) {
        if (!marketStatus.isOpen) {
          signalEl.textContent = lang === 'ur' ? 'مارکیٹ بند ہے' : 'MARKET IS CLOSED';
          signalEl.style.color = '#FBBF24';
        } else {
          signalEl.textContent = !sig
            ? 'READY TO SCAN'
            : sig.signal === 'UP'
              ? `TAKE TRADE: UP (${sig.confidence}%)`
              : sig.signal === 'DOWN'
                ? `TAKE TRADE: DOWN (${sig.confidence}%)`
                : `SKIP — WAIT (${sig.confidence}%)`;
          signalEl.style.color =
            sig?.signal === 'UP'
              ? '#34D399'
              : sig?.signal === 'DOWN'
                ? '#F87171'
                : '#FBBF24';
        }
      }
      if (verdictEl) {
        verdictEl.textContent = !marketStatus.isOpen
          ? lang === 'ur'
            ? marketStatus.reasonUr
            : marketStatus.reasonEn
          : sig
            ? (lang === 'ur' ? sig.shortVerdictUr || sig.summaryUr : sig.shortVerdictEn || sig.summaryEn)
            : `${asset.displayName} · AB Bot by Abubakar`;
      }
      if (lastEl) {
        lastEl.textContent = settled
          ? `Last: ${settled.outcome} ${formatSignedCurrency(settled.profitLoss)}`
          : `Win Rate: ${stats.winRate}%`;
        lastEl.style.color =
          settled?.outcome === 'PROFIT'
            ? '#34D399'
            : settled?.outcome === 'LOSS'
              ? '#F87171'
              : '#94A3B8';
      }
    },
    [asset.displayName, stats.winRate, lang, marketStatus]
  );

  useEffect(() => {
    updatePipWindow(pipWindowRef.current, activeDisplaySignal, lastSettledTrade);
  }, [activeDisplaySignal, lastSettledTrade, updatePipWindow]);

  // Keep Mobile Canvas-to-Video PiP frame freshly rendered whenever signals, prices, or active trade timer tick
  const redrawMobilePipCanvas = useCallback(() => {
    const canvas = pipCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const model = buildPipWidgetModel({
      assetName: asset.displayName,
      timeframe,
      currentPrice: effectiveCurrentPrice,
      decimals: asset.decimals,
      signal: marketStatus.isOpen ? activeDisplaySignal : null,
      livePattern: marketStatus.isOpen ? livePattern : null,
      tradeCycle: marketStatus.isOpen ? tradeCycle : null,
      marketStatus,
      activeTrade,
      lastSettledTrade,
      nowMs,
      isScanning: activeScanning,
      autoScan,
      winRate: stats.winRate,
      lang,
    });
    renderPipWidgetCanvas(ctx, canvas.width, canvas.height, model);
  }, [
    activeView,
    asset.displayName,
    asset.decimals,
    timeframe,
    effectiveCurrentPrice,
    activeDisplaySignal,
    livePattern,
    tradeCycle,
    marketStatus,
    activeTrade,
    lastSettledTrade,
    nowMs,
    activeScanning,
    autoScan,
    stats.winRate,
    lang,
  ]);

  useEffect(() => {
    redrawMobilePipCanvas();
  }, [redrawMobilePipCanvas]);

  // Pre-warm canvas MediaStream once on mount so the visible PiP video monitor stays continuously alive while PiP is open
  useEffect(() => {
    const canvas = pipCanvasRef.current;
    const hiddenVideo = pipVideoRef.current as SafariVideoElement | null;
    if (canvas && typeof canvas.captureStream === 'function' && !pipStreamRef.current) {
      try {
        const stream = canvas.captureStream(4);
        pipStreamRef.current = stream;
        setPipStream(stream);
        if (hiddenVideo) {
          hiddenVideo.srcObject = stream;
          hiddenVideo.play().catch(() => {});
        }
      } catch {
        // captureStream unavailable in some headless environments
      }
    }

    const handleLeavePip = () => setPipActive(false);
    document.addEventListener('leavepictureinpicture', handleLeavePip);
    return () => {
      document.removeEventListener('leavepictureinpicture', handleLeavePip);
      pipStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      pipStreamRef.current = null;
    };
  }, []);

  const launchMobileVideoPip = useCallback(
    async (targetVideoEl?: HTMLVideoElement | null): Promise<boolean> => {
      const canvas = pipCanvasRef.current;
      const video = (targetVideoEl ?? pipVideoRef.current) as SafariVideoElement | null;
      if (!canvas || !video || typeof canvas.captureStream !== 'function') {
        return false;
      }

      try {
        redrawMobilePipCanvas();
        if (!pipStreamRef.current) {
          const stream = canvas.captureStream(4);
          pipStreamRef.current = stream;
          setPipStream(stream);
        }
        if (video.srcObject !== pipStreamRef.current && pipStreamRef.current) {
          video.srcObject = pipStreamRef.current;
        }

        if (document.pictureInPictureElement === video) {
          setPipActive(true);
          return true;
        }

        // Only await play() if video isn't already decoded; calling requestPictureInPicture synchronously preserves Android/iOS user gesture!
        if (video.readyState < 2 || video.paused) {
          await video.play();
        }

        if (typeof video.requestPictureInPicture === 'function' && document.pictureInPictureEnabled) {
          await video.requestPictureInPicture();
          setPipActive(true);
          setPipNotice(
            lang === 'ur'
              ? 'موبائل فلوٹنگ بوٹ (PiP) آن ہو گیا ہے! اب "2. quotex.com/en کھولیں" دبائیں یا اپنی کوٹیکس ٹیب پر جائیں — AB Bot اسکرین کے اوپر چلتا رہے گا۔'
              : 'Mobile Floating Bot (PiP) is active! Now tap "2. Open quotex.com/en" or switch to your Quotex tab — AB Bot stays floating on top.'
          );
          return true;
        }

        if (
          typeof video.webkitSupportsPresentationMode === 'function' &&
          video.webkitSupportsPresentationMode('picture-in-picture') &&
          typeof video.webkitSetPresentationMode === 'function'
        ) {
          video.webkitSetPresentationMode('picture-in-picture');
          setPipActive(true);
          setPipNotice(
            lang === 'ur'
              ? 'آئی فون / سفاری فلوٹنگ بوٹ (PiP) آن ہو گیا ہے! اب quotex.com/en کھول لیں۔'
              : 'Safari Floating Bot (PiP) is active! Now switch to quotex.com/en.'
          );
          return true;
        }
      } catch {
        return false;
      }
      return false;
    },
    [redrawMobilePipCanvas, lang]
  );

  const handleLaunchFloatBar = async (
    preferVideoPip = false,
    targetVideoEl?: HTMLVideoElement | null
  ) => {
    setPipNotice(null);

    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 1024;
    if (preferVideoPip || isMobileViewport || !window.documentPictureInPicture) {
      if (preferVideoPip) {
        const ok = await launchMobileVideoPip(targetVideoEl);
        if (ok) return;
      }

      setFloatingHudOpen((v) => (preferVideoPip ? true : !v));
      return;
    }

    try {
      const pipWin = await window.documentPictureInPicture.requestWindow({
        width: 460,
        height: 146,
      });
      pipWindowRef.current = pipWin;
      setPipActive(true);
      pipWin.addEventListener('pagehide', () => setPipActive(false));
      const doc = pipWin.document;
      doc.title = 'AB Bot by Abubakar';
      doc.body.style.margin = '0';
      doc.body.style.background = '#0B0F17';
      doc.body.style.color = '#F1F5F9';
      doc.body.style.fontFamily = 'system-ui, sans-serif';
      doc.body.style.padding = '12px 14px';

      const topRow = doc.createElement('div');
      topRow.style.display = 'flex';
      topRow.style.justifyContent = 'space-between';
      topRow.style.alignItems = 'center';

      const signalDiv = doc.createElement('div');
      signalDiv.id = 'pip-signal';
      signalDiv.style.fontSize = '18px';
      signalDiv.style.fontWeight = '800';

      const lastDiv = doc.createElement('div');
      lastDiv.id = 'pip-last';
      lastDiv.style.fontSize = '12px';
      lastDiv.style.fontWeight = '700';

      topRow.append(signalDiv, lastDiv);

      const verdictDiv = doc.createElement('div');
      verdictDiv.id = 'pip-verdict';
      verdictDiv.dir = 'auto';
      verdictDiv.style.fontSize = '12px';
      verdictDiv.style.color = '#CBD5E1';
      verdictDiv.style.marginTop = '6px';

      const btnRow = doc.createElement('div');
      btnRow.style.display = 'flex';
      btnRow.style.gap = '8px';
      btnRow.style.marginTop = '10px';

      const scanBtn = doc.createElement('button');
      scanBtn.textContent = 'Scan Now';
      scanBtn.style.cssText =
        'flex:1;padding:7px;background:#2563EB;color:#fff;border:none;border-radius:6px;font-weight:700;cursor:pointer;';
      scanBtn.addEventListener('click', () => {
        handleScanLiveChart();
      });

      const winBtn = doc.createElement('button');
      winBtn.textContent = 'PROFIT';
      winBtn.style.cssText =
        'padding:7px 12px;background:#065F46;color:#A7F3D0;border:none;border-radius:6px;font-weight:700;cursor:pointer;';
      winBtn.addEventListener('click', () => {
        handleLogExternalOutcome(
          activeDisplaySignal?.signal === 'DOWN' ? 'DOWN' : 'UP',
          'PROFIT',
          50,
          asset.displayName,
          activeDisplaySignal?.patternDetected ?? 'Quotex Trade',
          activeDisplaySignal?.confidence ?? 80
        );
      });

      const lossBtn = doc.createElement('button');
      lossBtn.textContent = 'LOSS';
      lossBtn.style.cssText =
        'padding:7px 12px;background:#7F1D1D;color:#FECACA;border:none;border-radius:6px;font-weight:700;cursor:pointer;';
      lossBtn.addEventListener('click', () => {
        handleLogExternalOutcome(
          activeDisplaySignal?.signal === 'DOWN' ? 'DOWN' : 'UP',
          'LOSS',
          50,
          asset.displayName,
          activeDisplaySignal?.patternDetected ?? 'Quotex Trade',
          activeDisplaySignal?.confidence ?? 80
        );
      });

      btnRow.append(scanBtn, winBtn, lossBtn);
      doc.body.append(topRow, verdictDiv, btnRow);
      updatePipWindow(pipWin, activeDisplaySignal, lastSettledTrade);
    } catch {
      const ok = await launchMobileVideoPip();
      if (!ok) setFloatingHudOpen((v) => !v);
    }
  };

  const navItems: Array<{
    id: ActiveView;
    label: string;
    mobileLabel: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'desk',
      label: t(lang, 'navDesk'),
      mobileLabel: t(lang, 'mobileNavDesk'),
      icon: <Activity className="w-4 h-4" />,
    },
    {
      id: 'quotex',
      label: t(lang, 'navQuotex'),
      mobileLabel: t(lang, 'mobileNavQuotex'),
      icon: <ScanLine className="w-4 h-4" />,
    },
    {
      id: 'journal',
      label: t(lang, 'navJournal'),
      mobileLabel: t(lang, 'mobileNavJournal'),
      icon: <ClipboardList className="w-4 h-4" />,
    },
  ];

  const currentViewLabel =
    navItems.find((n) => n.id === activeView)?.label ?? t(lang, 'navDesk');

  return (
    <div className="relative min-h-screen overflow-x-clip bg-black text-white">
      <GlobeVideoBackground />
      <div className="sellix-app-shell relative z-10 min-h-screen flex flex-col lg:flex-row overflow-x-clip">
      {/* Desktop Sidebar Navigation (slim, pinned sticky on PC Chrome to maximize center board width) */}
      <aside className="hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:w-[172px] xl:w-[190px] shrink-0 border-r border-white/10 bg-[#050a0e]">
        <div className="h-14 px-3 flex items-center border-b border-emerald-500/20">
          <button
            type="button"
            onClick={() => setActiveView('desk')}
            className="flex items-center gap-2 text-left cursor-pointer focus:outline-none min-w-0"
          >
            <span className="ab-hacker-dp w-8 h-8 shrink-0 inline-block">
              <img
                src={abHackerDp}
                alt="AB Bot v0.5"
                className="w-full h-full object-cover"
              />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="text-[14px] font-extrabold font-display tracking-tight text-slate-100 whitespace-nowrap">
                  {t(lang, 'brandName')}
                </span>
                <span className="ab-v05-badge px-1 py-[1px] rounded-[3px] text-[8.5px] font-mono font-extrabold leading-none">
                  {APP_VERSION}
                </span>
              </div>
              <div className="text-[9.5px] text-emerald-300/80 leading-none mt-0.5 font-mono truncate">
                {t(lang, 'brandByline')}
              </div>
            </div>
          </button>
        </div>

        <nav aria-label="Primary workspace navigation" className="flex-1 px-2 py-3 space-y-1">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-[13px] font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-slate-800/90 text-slate-100'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
                }`}
              >
                <span className={active ? 'text-blue-400 shrink-0' : 'text-slate-500 shrink-0'}>
                  {item.icon}
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Performance Summary & Language Toggle */}
        <div className="p-4 border-t border-slate-800/90 space-y-3 text-xs">
          <div className="space-y-1.5 font-mono tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-sans">{t(lang, 'winRate')}</span>
              <span className="font-semibold text-slate-100">{stats.winRate.toFixed(1)}%</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-sans">{t(lang, 'netPnL')}</span>
              <span
                className={`font-semibold ${
                  stats.netPnL > 0
                    ? 'text-emerald-400'
                    : stats.netPnL < 0
                      ? 'text-red-400'
                      : 'text-slate-200'
                }`}
              >
                {formatSignedCurrency(stats.netPnL)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLang((prev) => (prev === 'en' ? 'ur' : 'en'))}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium bg-[#101726] hover:bg-slate-800 border border-slate-800 rounded-lg text-slate-200 transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Globe className="w-3.5 h-3.5 text-slate-400" />
              <span>{lang === 'en' ? 'Language' : 'زبان'}</span>
            </span>
            <span className="font-semibold text-blue-400">
              {lang === 'en' ? 'EN / اردو' : 'اردو / EN'}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Single-Row Top Header (solid obsidian — zero scroll blur lag on PC Chrome) */}
        <header className="h-13 sm:h-14 sticky top-0 z-30 relative flex items-center justify-between gap-2 px-2.5 sm:px-6 border-b border-emerald-500/30 bg-[#03060a] overflow-hidden">
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] overflow-hidden">
            <div className="ab-laser-line h-full w-1/3 bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />
          </div>
          <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0 shrink-0">
            <span className="ab-hacker-dp w-8 h-8 shrink-0 inline-block lg:hidden">
              <img
                src={abHackerDp}
                alt={`AB Bot ${APP_VERSION}`}
                className="w-full h-full object-cover"
              />
            </span>
            <span className="ab-holo-stage shrink-0 mr-0.5" aria-hidden="true">
              <span className="ab-holo-cube ab-holo-cube--mini inline-block">
                <span className="ab-holo-face ab-holo-face--front" />
                <span className="ab-holo-face ab-holo-face--back" />
                <span className="ab-holo-face ab-holo-face--right" />
                <span className="ab-holo-face ab-holo-face--left" />
                <span className="ab-holo-face ab-holo-face--top" />
                <span className="ab-holo-face ab-holo-face--bottom" />
              </span>
            </span>
            <span className="sm:hidden font-bold font-display text-[13px] text-slate-100 whitespace-nowrap shrink-0">
              AB Bot
            </span>
            <span className="hidden sm:inline font-bold font-display text-slate-100 whitespace-nowrap shrink-0">
              AB Bot by Abubakar
            </span>
            <span className="hidden sm:inline ab-v05-badge px-1.5 py-[1px] rounded-[3px] text-[10px] font-mono font-extrabold whitespace-nowrap shrink-0">
              {APP_VERSION}
            </span>
            <span className="text-slate-600 hidden md:inline" aria-hidden="true">
              /
            </span>
            <span className="text-slate-400 truncate hidden md:inline">
              {currentViewLabel}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {import.meta.env.DEV && (
              <button
                type="button"
                data-testid="download-bot-pdf-btn"
                onClick={() => setPdfGuideOpen(true)}
                title={lang === 'ur' ? 'پریویو کے اندر مکمل PDF گائیڈ دیکھیں' : 'Preview Complete AB Bot PDF Guide (Preview Only)'}
                aria-label="Preview Complete AB Bot PDF Guide"
                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 sm:py-2 text-[11px] sm:text-xs font-bold rounded-[4px] border border-cyan-500/50 bg-cyan-950/50 hover:bg-cyan-900/70 text-cyan-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[34px]"
              >
                <FileDown className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{lang === 'ur' ? 'PDF گائیڈ' : 'PDF Guide'}</span>
              </button>
            )}

            <PWAInstallButton lang={lang} compact />

            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'en' ? 'ur' : 'en'))}
              aria-label="Switch language between English and Urdu"
              className="lg:hidden px-2.5 py-1.5 min-h-[34px] text-[11px] font-semibold text-slate-200 border border-slate-700 rounded-md cursor-pointer whitespace-nowrap"
            >
              {lang === 'en' ? 'اردو' : 'EN'}
            </button>

            <button
              type="button"
              data-testid="header-news-alerts-btn"
              onClick={() => setNewsPanelOpen(true)}
              aria-label="Open live news and Forex Factory calendar alerts"
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 min-h-[34px] text-[11px] sm:text-xs font-bold rounded-[4px] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                effectiveMarketIntelligence?.newsFreezeActive
                  ? 'cyber-btn-red animate-pulse'
                  : 'cyber-btn-amber'
              }`}
            >
              <Newspaper className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'ur' ? 'نیوز' : 'News'}</span>
              {(() => {
                const count =
                  (effectiveMarketIntelligence?.economicCalendar?.length ?? 0) +
                  (effectiveMarketIntelligence?.newsEvents?.length ?? 0);
                return count > 0 ? (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-[10px] font-mono font-bold tabular-nums leading-none">
                    {count > 99 ? '99+' : count}
                  </span>
                ) : null;
              })()}
            </button>
          </div>
        </header>

        <OfflineIndicator lang={lang} />
        <AppUpdateBanner lang={lang} licensedScope={licensedScope} />

        {/* Main Workspace: Fluid wide layout maximizing center chart across laptops & desktop monitors */}
        <main className="flex-1 min-w-0 px-2 sm:px-3.5 lg:px-4 py-2 sm:py-3 pb-[66px] lg:pb-8 max-w-[1720px] w-full mx-auto space-y-2 sm:space-y-3 overflow-x-clip">
          {activeView !== 'journal' && (
            <TopBotBar
              symbol={asset.symbol}
              assetName={asset.displayName}
              decimals={asset.decimals}
              timeframe={timeframe}
              onSelectTimeframe={handleSelectTimeframe}
              expirySeconds={effectiveExpirySeconds}
              onSelectExpiry={setExpirySeconds}
              signal={activeDisplaySignal}
              livePattern={livePattern}
              tradeCycle={tradeCycle}
              onStartNewTrade={handleStartNewTradeCycle}
              isScanning={activeScanning}
              scanError={activeDisplayError}
              autoScan={autoScan}
              onToggleAutoScan={() => setAutoScan((v) => !v)}
              soundAlerts={soundAlerts}
              onToggleSoundAlerts={handleToggleSoundAlerts}
              voiceAlerts={voiceAlerts}
              onToggleVoiceAlerts={handleToggleVoiceAlerts}
              tradeMusicEnabled={tradeMusicEnabled}
              onToggleTradeMusic={handleToggleTradeMusic}
              onScanNow={() => void handleScanLiveChart(false)}
              activeTrade={activeTrade}
              otherActiveTrade={otherActiveTrade}
              lastSettledTrade={lastSettledTrade}
              currentPrice={effectiveCurrentPrice}
              nowMs={nowMs}
              onManualSettle={handleManualSettle}
              onLaunchFloatBar={() => handleLaunchFloatBar(false)}
              onOpenQuotexScan={() => setActiveView('quotex')}
              recommendedPair={recommendedRadarItem}
              otherPairAlerts={otherPairAlerts}
              radarItems={effectiveRadarItems}
              onSelectRecommendedPair={handleOpenConfirmedAlert}
              otcOnlyMode={otcOnlyMode}
              onToggleOtcOnly={handleToggleOtcOnly}
              forexOnlyMode={forexOnlyMode}
              onToggleForexOnly={handleToggleForexOnly}
              licensedScope={licensedScope}
              pcWindowMode={effectivePcWindowMode}
              onTogglePcWindow={isRealPhone ? undefined : () => setPcWindowMode((v) => !v)}
              marketStatus={marketStatus}
              marketIntelligence={effectiveMarketIntelligence}
              spreadGuard={effectiveSpreadGuard}
              csmSmt={effectiveCsmSmt}
              onResetCooldown={handleResetCooldown}
              sessionContext={sessionContext}
              hasActiveUserTrade={Boolean(anyActiveUserTrade)}
              multiHorizon={multiHorizonSnapshot}
              feedTelemetry={feedTelemetry}
              notifPermission={notifPermission}
              wakeLockActive={wakeLockActive}
              onEnableLockScreenAlerts={handleEnableLockScreenAlerts}
              reversalAlert={liveReversalAlert}
              forexEngineProfile={forexEngineProfile}
              onChangeForexEngineProfile={handleChangeForexEngineProfile}
              candles={candles}
              lang={lang}
            />
          )}

          {activeView === 'desk' && (
            <LiveScannerView
              asset={asset}
              onSelectAsset={handleSelectAsset}
              timeframe={timeframe}
              onSelectTimeframe={handleSelectTimeframe}
              expirySeconds={expirySeconds}
              onSelectExpiry={setExpirySeconds}
              candles={candles}
              htfTrend={htfTrend}
              radarItems={effectiveRadarItems}
              livePattern={livePattern}
              marketIntelligence={effectiveMarketIntelligence}
              spreadGuard={effectiveSpreadGuard}
              csmSmt={effectiveCsmSmt}
              marketStatus={marketStatus}
              feedSource={feedSource}
              isLoadingCandles={isLoadingCandles}
              technical={technical}
              trades={trades}
              activeTrade={activeTrade}
              lastSettledTrade={lastSettledTrade}
              nowMs={nowMs}
              currentPrice={effectiveCurrentPrice}
              liveQuoteRef={liveQuoteRef}
              onPlaceTrade={handlePlaceTrade}
              onManualSettle={handleManualSettle}
              otcOnlyMode={otcOnlyMode}
              marketFilter={marketFilter}
              pcWindowMode={effectivePcWindowMode}
              lang={lang}
              multiHorizon={multiHorizonSnapshot}
              feedTelemetry={feedTelemetry}
              otcLesson={
                isStrictOtcActive
                  ? getLatestOtcLessonForSymbol(otcSelfCorrectState, selectedSymbol)
                  : null
              }
              otcLearningSummary={
                isStrictOtcActive
                  ? getOtcLearningSummary(otcSelfCorrectState, nowMs)
                  : null
              }
              onOpenNewsAlerts={() => setNewsPanelOpen(true)}
              onOpenQuotexScan={() => setActiveView('quotex')}
              regionCode={effectiveRegionCode}
              regionProfile={activeRegionProfile}
              regionOverride={regionOverride}
              geoSource={detectedGeo.source}
              geoCity={detectedGeo.city}
              onChangeRegion={handleChangeRegion}
              onRefreshGeo={() => void refreshGeoLocation()}
            />
          )}

          {activeView === 'quotex' && (
            <QuotexOverlayView
              selectedAssetName={asset.displayName}
              selectedSymbol={selectedSymbol}
              onSelectAsset={handleSelectAsset}
              timeframe={timeframe}
              onSelectTimeframe={handleSelectTimeframe}
              expirySeconds={expirySeconds}
              onSelectExpiry={setExpirySeconds}
              currentPrice={effectiveCurrentPrice}
              decimals={asset.decimals}
              nowMs={nowMs}
              visionSignal={visionSignal}
              liveSignal={liveSignal}
              livePattern={livePattern}
              tradeCycle={tradeCycle}
              radarAlerts={otherPairAlerts}
              onStartNewTrade={handleStartNewTradeCycle}
              visionError={visionScanError ?? liveScanError}
              isScanningVision={isScanningVision}
              isScanningLive={isScanningLive}
              autoScan={autoScan}
              onToggleAutoScan={() => setAutoScan((v) => !v)}
              onScanLiveNow={() => void handleScanLiveChart(false)}
              voiceAlerts={voiceAlerts}
              onToggleVoiceAlerts={handleToggleVoiceAlerts}
              pipActive={pipActive}
              pipNotice={pipNotice}
              pipStream={pipStream}
              onAnalyzeImage={handleAnalyzeVisionImage}
              onLaunchFloatBar={handleLaunchFloatBar}
              onOpenDesk={() => setActiveView('desk')}
              onLogExternalOutcome={handleLogExternalOutcome}
              otcOnlyMode={otcOnlyMode}
              marketFilter={marketFilter}
              pcWindowMode={effectivePcWindowMode}
              lang={lang}
            />
          )}

          {activeView === 'journal' && (
            <TradeJournalView
              trades={trades}
              stats={stats}
              onManualSettle={handleManualSettle}
              onDeleteTrade={(id) =>
                setTrades((prev) => prev.filter((item) => item.id !== id))
              }
              onClearAll={() => setTrades([])}
              onGoToDesk={() => setActiveView('desk')}
              lang={lang}
            />
          )}
        </main>
      </div>

      {/* Native-feeling 3-Tab Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-[56px] pb-[env(safe-area-inset-bottom)] grid grid-cols-3 border-t-2 border-[#2c4d5b] bg-[#0a1318]"
      >
        {navItems.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-mono font-bold cursor-pointer leading-none transition-colors ${
                active ? 'cyber-dock-active text-[#00e5ff]' : 'text-[#8db0c0]'
              }`}
            >
              {item.icon}
              <span className="whitespace-nowrap">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Compact Floating Top Bar Fallback */}
      {floatingHudOpen && (
        <FloatingOverlayHUD
          signal={activeDisplaySignal}
          tradeCycle={tradeCycle}
          activeTrade={activeTrade}
          lastSettledTrade={lastSettledTrade}
          currentPrice={effectiveCurrentPrice}
          nowMs={nowMs}
          isScanning={activeScanning}
          lang={lang}
          onScan={handleScanLiveChart}
          onQuickOutcome={(outcome) => {
            if (activeTrade) {
              handleManualSettle(activeTrade.id, outcome);
            } else {
              handleLogExternalOutcome(
                activeDisplaySignal?.signal === 'DOWN' ? 'DOWN' : 'UP',
                outcome,
                50,
                asset.displayName,
                activeDisplaySignal?.patternDetected ?? 'Quotex Floating Trade',
                activeDisplaySignal?.confidence ?? 80
              );
            }
          }}
          onClose={() => setFloatingHudOpen(false)}
        />
      )}

      {/* Offscreen Canvas + Video elements driving native Mobile Picture-in-Picture (Android Chrome / iOS Safari) */}
      <canvas
        ref={pipCanvasRef}
        width={640}
        height={220}
        aria-hidden="true"
        className="fixed -left-[9999px] top-0 pointer-events-none opacity-0"
      />
      <video
        ref={pipVideoRef}
        muted
        playsInline
        autoPlay
        aria-hidden="true"
        className="fixed -left-[9999px] top-0 w-px h-px pointer-events-none opacity-0"
      />
      {/* News & Forex Factory Alerts Panel */}
      <NewsAlertPanel
        open={newsPanelOpen}
        onClose={() => setNewsPanelOpen(false)}
        assetName={asset.displayName}
        symbol={selectedSymbol}
        timeframe={timeframe}
        currentPrice={getLatestLivePrice()}
        stopLoss={livePattern?.tradeSetup?.stopLoss ?? null}
        takeProfit1={livePattern?.tradeSetup?.takeProfit1 ?? null}
        takeProfit2={livePattern?.tradeSetup?.takeProfit2 ?? null}
        technicalSummary={`trend=${technical.trend}, rsi=${technical.rsi14.toFixed(1)}, support=${technical.supportLevel}, resist=${technical.resistanceLevel}`}
        marketIntelligence={effectiveMarketIntelligence}
        lang={lang}
        onSpeakNews={() => {
          const mi = effectiveMarketIntelligence;
          const nextEv = mi?.upcomingCalendar?.[0] ?? mi?.nextHighImpactEvent;
          const headline = mi?.newsEvents?.[0];
          const textEn = nextEv
            ? `${asset.displayName} upcoming news alert. ${nextEv.country} ${nextEv.title} on ${nextEv.pktFullDateTimeLabel || nextEv.pktTimeLabel}. Expected bias ${nextEv.eventBias}.`
            : headline
              ? `${asset.displayName} latest news: ${headline.title}.`
              : `${asset.displayName} has no high-impact news scheduled right now.`;
          speakTradeVoice(textEn, lang, 'MARKET_UPDATE', `news:${selectedSymbol}`, {
            bypassTradeLock: true,
          });
        }}
        onApplyNewsTrade={(result) => {
          if (result.verdict === 'WAIT') return;
          const dir: TradeDirection = result.verdict === 'BUY' ? 'UP' : 'DOWN';
          const stakeAmt = activeTrade?.stake ?? 50;
          handlePlaceTrade(dir, stakeAmt, effectiveExpirySeconds, {
            tradeMode: forexOnlyMode ? 'forex' : 'binary',
            stopLoss: result.stopLoss ?? undefined,
            takeProfit: result.takeProfit1 ?? undefined,
            patternName: `News Trade (${result.usedGoogleSearch ? 'Google Search' : 'Calendar'})`,
          });
        }}
      />
      {/* Big High-Priority Full-Width Reversal / Cancel Trade Now Overlay Alert (Forex & Quotex) */}
      {(() => {
        const activeRevId = activeTrade?.id ?? tradeCycle.locked?.id ?? null;
        const showBigReversal = Boolean(
          liveReversalAlert &&
            liveReversalAlert.level === 'REVERSE_EXIT' &&
            activeRevId &&
            dismissedReversalId !== activeRevId
        );
        if (!showBigReversal || !liveReversalAlert || !activeRevId) return null;
        return (
          <div
            data-testid="cancel-trade-reversal-overlay"
            role="alertdialog"
            aria-live="assertive"
            dir={lang === 'ur' ? 'rtl' : 'ltr'}
            className="fixed top-2 inset-x-2 sm:inset-x-6 lg:left-64 lg:right-6 z-50 rounded-xl border-2 border-[#ff3b5c] bg-[#2a0710]/95 backdrop-blur-md shadow-[0_0_40px_rgba(255,59,92,0.55)] p-3.5 sm:p-5 text-red-50 animate-pulse"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="inline-flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-lg bg-[#ff3b5c]/30 border border-[#ff3b5c] shrink-0">
                  <AlertTriangle className="w-6 h-6 sm:w-7 sm:h-7 text-[#ff3b5c]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <span className="px-2 py-0.5 rounded bg-[#ff3b5c] text-white font-mono text-[10px] sm:text-xs font-black tracking-wider uppercase">
                      {lang === 'ur' ? 'خطرہ · آرڈر کینسل الرٹ' : 'URGENT · CANCEL ORDER ALERT'}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-black/50 border border-red-400/50 text-red-100 font-mono text-[10px] font-bold">
                      {asset.displayName} · {liveReversalAlert.adversePctOfSl}% SL RISK
                    </span>
                  </div>
                  <div
                    className={`text-sm sm:text-xl font-black font-display leading-snug text-white ${
                      lang === 'ur' ? 'urdu-text' : ''
                    }`}
                  >
                    {lang === 'ur' ? liveReversalAlert.headlineUr : liveReversalAlert.headlineEn}
                  </div>
                  <p
                    className={`mt-1 text-xs sm:text-sm text-red-100/95 leading-snug ${
                      lang === 'ur' ? 'urdu-text' : ''
                    }`}
                  >
                    {lang === 'ur' ? liveReversalAlert.reasonUr : liveReversalAlert.reasonEn}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 justify-end">
                {activeTrade && (
                  <button
                    type="button"
                    data-testid="cancel-trade-now-btn"
                    onClick={() => {
                      const liveExit = getLatestLivePrice();
                      const isProfit =
                        activeTrade.direction === 'UP'
                          ? liveExit >= activeTrade.entryPrice
                          : liveExit <= activeTrade.entryPrice;
                      handleManualSettle(activeTrade.id, isProfit ? 'PROFIT' : 'LOSS');
                      setDismissedReversalId(activeRevId);
                    }}
                    className="px-3.5 sm:px-4 py-2 rounded-lg bg-[#ff3b5c] hover:bg-red-500 text-white font-mono font-black text-xs sm:text-sm cursor-pointer whitespace-nowrap shadow-lg"
                  >
                    {lang === 'ur' ? 'ابھی آرڈر بند کریں' : 'CLOSE / CANCEL NOW'}
                  </button>
                )}
                <button
                  type="button"
                  data-testid="dismiss-reversal-alert-btn"
                  onClick={() => setDismissedReversalId(activeRevId)}
                  aria-label={lang === 'ur' ? 'الرٹ بند کریں' : 'Dismiss alert'}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-red-300/60 bg-black/40 hover:bg-black/60 text-red-100 font-semibold text-xs sm:text-sm cursor-pointer whitespace-nowrap"
                >
                  <X className="w-4 h-4" />
                  <span>{lang === 'ur' ? 'ٹھیک ہے' : 'Dismiss'}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {import.meta.env.DEV && (
        <BotGuidePreviewModal
          open={pdfGuideOpen}
          onClose={() => setPdfGuideOpen(false)}
          lang={lang}
        />
      )}

      </div>
    </div>
  );
}
