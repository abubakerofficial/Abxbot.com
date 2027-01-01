import React from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  BellOff,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  Lock,
  Monitor,
  Music,
  PictureInPicture2,
  Play,
  Power,
  RefreshCw,
  ScanLine,
  ShieldAlert,
  Smartphone,
  TrendingUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AISignal,
  Candle,
  CurrencyStrengthSnapshot,
  Language,
  MarketIntelligenceReport,
  MarketSessionStatus,
  MultiHorizonReport,
  SpreadGuardStatus,
  Timeframe,
  TradeRecord,
} from '../types/trading';
import type { ChartFeedTelemetry } from './CandlestickChart';
import { AiProFiltersPanel } from './AiProFiltersPanel';
import { FilterTransparencyPanel } from './FilterTransparencyPanel';
import { ForexSlTpGuideCard } from './ForexSlTpGuideCard';
import { computeForexTradeGuide } from '../utils/forexTradeGuide';
import { formatFeedBadgeInfo } from '../utils/exnessBridge';
import { matchGoldNewsItem } from '../utils/goldNewsEngine';
import { t } from '../utils/i18n';
import { formatPrice, formatSignedCurrency } from '../utils/indicators';
import {
  formatDurationWordsEn,
  formatExpiryLabel,
  formatExpiryLabelUr,
  type LivePatternReadout,
} from '../utils/patternEngine';
import {
  getGlobalMarketSession,
  type GlobalSessionContext,
} from '../utils/marketSessions';
import {
  buildV05MarketIntel,
  getCanonicalMarketBase,
} from '../utils/v05MarketIntel';
import abHackerDp from '../assets/images/ab_hacker_dp_1798327731729.jpg';
import {
  formatCycleHeadline,
  getCycleRemainingSeconds,
  type TradeCycleState,
} from '../utils/tradeCycle';
import { getVipPriorityTier, type PairRadarItem } from '../utils/pairRadar';
import type { NotificationPermissionState } from '../utils/mobileAlerts';
import type { ReversalAlertResult } from '../utils/reversalGuard';
import { rankAndQueueIncomingSignals } from '../utils/signalQueue';
import { APP_VERSION } from '../utils/appVersion';

const EXPIRY_HORIZONS = [
  { label: '5s', seconds: 5 },
  { label: '10s', seconds: 10 },
  { label: '30s', seconds: 30 },
  { label: '1m', seconds: 60 },
  { label: '2m', seconds: 120 },
  { label: '5m', seconds: 300 },
  { label: '10m', seconds: 600 },
];

const FOREX_TOP_TIMEFRAMES: ReadonlyArray<{ tf: Timeframe; label: string }> = [
  { tf: '1m', label: '1m' },
  { tf: '2m', label: '2m' },
  { tf: '5m', label: '5m' },
  { tf: '10m', label: '10m' },
  { tf: '15m', label: '15m' },
  { tf: '30m', label: '30m' },
  { tf: '1h', label: '1H' },
  { tf: '2h', label: '2H' },
  { tf: '4h', label: '4H' },
  { tf: '1d', label: '1D' },
];

function formatPktTime(epochMs: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Karachi',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(new Date(epochMs)) + ' PKT';
  } catch {
    return new Date(epochMs).toLocaleTimeString();
  }
}

function formatPktTimeWithRef(epochMs: number, refMs: number): string {
  try {
    const dayFmt = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Karachi',
      month: 'short',
      day: '2-digit',
    });
    const sameDay = dayFmt.format(new Date(epochMs)) === dayFmt.format(new Date(refMs));
    return sameDay ? formatPktTime(epochMs) : `${dayFmt.format(new Date(epochMs))} ${formatPktTime(epochMs)}`;
  } catch {
    return formatPktTime(epochMs);
  }
}

interface TopBotBarProps {
  symbol?: string;
  assetName: string;
  decimals: number;
  timeframe?: Timeframe;
  onSelectTimeframe?: (tf: Timeframe) => void;
  expirySeconds: number;
  onSelectExpiry: (seconds: number) => void;
  signal: AISignal | null;
  livePattern: LivePatternReadout | null;
  tradeCycle: TradeCycleState;
  onStartNewTrade: () => void;
  isScanning: boolean;
  scanError: string | null;
  autoScan: boolean;
  onToggleAutoScan: () => void;
  soundAlerts: boolean;
  onToggleSoundAlerts: () => void;
  voiceAlerts: boolean;
  onToggleVoiceAlerts: () => void;
  tradeMusicEnabled?: boolean;
  onToggleTradeMusic?: () => void;
  onScanNow: () => void;
  activeTrade: TradeRecord | null;
  otherActiveTrade?: TradeRecord | null;
  lastSettledTrade: TradeRecord | null;
  currentPrice: number;
  nowMs: number;
  onManualSettle: (tradeId: string, outcome: 'PROFIT' | 'LOSS') => void;
  onLaunchFloatBar: () => void;
  onOpenQuotexScan?: () => void;
  recommendedPair?: PairRadarItem | null;
  otherPairAlerts?: PairRadarItem[];
  radarItems?: PairRadarItem[];
  onSelectRecommendedPair?: (symbol: string) => void;
  otcOnlyMode: boolean;
  onToggleOtcOnly: () => void;
  forexOnlyMode?: boolean;
  onToggleForexOnly?: () => void;
  licensedScope?: 'ALL' | 'OTC' | 'FOREX';
  pcWindowMode?: boolean;
  onTogglePcWindow?: () => void;
  marketStatus?: MarketSessionStatus;
  marketIntelligence?: MarketIntelligenceReport | null;
  spreadGuard?: SpreadGuardStatus | null;
  csmSmt?: CurrencyStrengthSnapshot | null;
  onResetCooldown?: () => void;
  sessionContext?: GlobalSessionContext;
  hasActiveUserTrade?: boolean;
  multiHorizon?: MultiHorizonReport | null;
  feedTelemetry?: ChartFeedTelemetry | null;
  notifPermission?: NotificationPermissionState;
  wakeLockActive?: boolean;
  onEnableLockScreenAlerts?: () => void;
  reversalAlert?: ReversalAlertResult | null;
  forexEngineProfile?: import('../utils/forexEngineProfile').ForexEngineProfile;
  onChangeForexEngineProfile?: (profile: import('../utils/forexEngineProfile').ForexEngineProfile) => void;
  candles?: Candle[];
  lang: Language;
}

export const TopBotBar: React.FC<TopBotBarProps> = ({
  symbol,
  assetName,
  decimals,
  timeframe = '1m',
  onSelectTimeframe,
  expirySeconds,
  onSelectExpiry,
  signal,
  livePattern,
  tradeCycle,
  onStartNewTrade,
  isScanning,
  scanError,
  autoScan,
  onToggleAutoScan,
  soundAlerts,
  onToggleSoundAlerts,
  voiceAlerts,
  onToggleVoiceAlerts,
  tradeMusicEnabled = true,
  onToggleTradeMusic,
  onScanNow,
  activeTrade,
  otherActiveTrade = null,
  lastSettledTrade,
  currentPrice,
  nowMs,
  onManualSettle,
  onLaunchFloatBar,
  onOpenQuotexScan,
  recommendedPair,
  otherPairAlerts,
  radarItems,
  onSelectRecommendedPair,
  otcOnlyMode,
  onToggleOtcOnly,
  forexOnlyMode = false,
  onToggleForexOnly,
  licensedScope = 'ALL',
  pcWindowMode = false,
  onTogglePcWindow,
  marketStatus,
  marketIntelligence,
  spreadGuard,
  csmSmt,
  onResetCooldown,
  sessionContext,
  hasActiveUserTrade = false,
  multiHorizon,
  feedTelemetry,
  notifPermission = 'default',
  wakeLockActive = false,
  onEnableLockScreenAlerts,
  reversalAlert = null,
  forexEngineProfile = 'LEGACY_BACKUP',
  onChangeForexEngineProfile,
  candles,
  lang,
}) => {
  const [mobileDetailsOpen, setMobileDetailsOpen] = React.useState(false);
  const prevTickRef = React.useRef<{ asset: string; price: number }>({
    asset: assetName,
    price: currentPrice,
  });
  const [tick1sBias, setTick1sBias] = React.useState<'UP' | 'DOWN' | 'RANGE'>('RANGE');
  React.useEffect(() => {
    if (currentPrice <= 0) return;
    if (prevTickRef.current.asset !== assetName) {
      prevTickRef.current = { asset: assetName, price: currentPrice };
      setTick1sBias('RANGE');
      return;
    }
    if (currentPrice > prevTickRef.current.price) {
      setTick1sBias('UP');
    } else if (currentPrice < prevTickRef.current.price) {
      setTick1sBias('DOWN');
    }
    prevTickRef.current = { asset: assetName, price: currentPrice };
  }, [assetName, currentPrice]);

  const effective1sBias: 'UP' | 'DOWN' | 'RANGE' =
    tick1sBias !== 'RANGE'
      ? tick1sBias
      : livePattern?.direction === 'UP' || livePattern?.direction === 'DOWN'
        ? livePattern.direction
        : 'RANGE';
  const badge5m: 'UP' | 'DOWN' | 'RANGE' =
    multiHorizon?.mtfBadges?.find((b) => b.label === '5m')?.bias ??
    (livePattern?.direction === 'UP' || livePattern?.direction === 'DOWN'
      ? livePattern.direction
      : 'RANGE');
  const badge1d: 'UP' | 'DOWN' | 'RANGE' =
    multiHorizon?.mtfBadges?.find((b) => b.label === '1D')?.bias ??
    (livePattern?.htfTrend === 'UPTREND'
      ? 'UP'
      : livePattern?.htfTrend === 'DOWNTREND'
        ? 'DOWN'
        : 'RANGE');
  const remainingSec = activeTrade
    ? Math.min(
        activeTrade.expirySeconds,
        Math.max(0, Math.ceil((activeTrade.expiryTime - nowMs) / 1000))
      )
    : 0;

  const isTie = Boolean(activeTrade && currentPrice === activeTrade.entryPrice);
  const isLiveProfit = Boolean(
    activeTrade &&
      !isTie &&
      ((activeTrade.direction === 'UP' && currentPrice > activeTrade.entryPrice) ||
        (activeTrade.direction === 'DOWN' && currentPrice < activeTrade.entryPrice))
  );

  const expiryLabel = formatExpiryLabel(expirySeconds);
  const expiryLabelUr = formatExpiryLabelUr(expirySeconds);
  const cyclePhase = tradeCycle.phase;
  const lockedCall = tradeCycle.locked;
  const cycleRemainingSec = getCycleRemainingSeconds(tradeCycle, nowMs);

  const lockedIsTie = Boolean(
    lockedCall && currentPrice > 0 && currentPrice === lockedCall.entryPrice
  );
  const lockedInProfit = Boolean(
    lockedCall &&
      !lockedIsTie &&
      currentPrice > 0 &&
      ((lockedCall.direction === 'UP' && currentPrice > lockedCall.entryPrice) ||
        (lockedCall.direction === 'DOWN' && currentPrice < lockedCall.entryPrice))
  );
  const mtfMatrix = livePattern?.mtfMatrix;

  const isMarketClosed = Boolean(marketStatus && !marketStatus.isOpen);
  // Guarantee the top hero banner ALWAYS displays a running trade (never stuck on yellow WAITING)
  const effectiveHeroActive = Boolean(
    !isMarketClosed && (activeTrade || (cyclePhase === 'LOCKED' && lockedCall))
  );
  const heroDirection = activeTrade?.direction ?? lockedCall?.direction ?? null;
  const heroConfidence = activeTrade?.confidence ?? lockedCall?.confidence ?? livePattern?.confidence ?? 0;
  const heroRemainingSec = activeTrade ? remainingSec : cycleRemainingSec;
  const heroEntryPrice = activeTrade?.entryPrice ?? lockedCall?.entryPrice ?? 0;

  const verdictLabel = isMarketClosed
    ? lang === 'ur'
      ? `مارکیٹ بند ہے (Market is Closed) · ${assetName}`
      : `MARKET IS CLOSED · ${assetName}`
    : effectiveHeroActive && cyclePhase !== 'LOCKED' && heroDirection
      ? lang === 'ur'
        ? `لائیو ٹریڈ ایکٹو: ${heroDirection === 'UP' ? 'BUY ▲' : 'SELL ▼'} ${assetName} (${heroConfidence}%) · ${heroRemainingSec}s باقی`
        : `ACTIVE TRADE: ${heroDirection === 'UP' ? 'BUY ▲' : 'SELL ▼'} ${assetName} (${heroConfidence}%) · ${heroRemainingSec}s left`
      : formatCycleHeadline(tradeCycle, lang, nowMs);

  const verdictClass = isMarketClosed
    ? 'text-amber-300'
    : effectiveHeroActive && heroDirection
      ? heroDirection === 'UP'
        ? 'text-[#00f59b]'
        : 'text-[#ff3b69]'
      : cyclePhase === 'PRE_ALERT'
        ? 'text-sky-300'
        : cyclePhase === 'GET_READY'
          ? 'text-sky-400'
          : cyclePhase === 'LOCKED' && lockedCall
            ? lockedCall.direction === 'UP'
              ? 'text-emerald-400'
              : 'text-red-400'
            : cyclePhase === 'NEXT_READY'
              ? tradeCycle.lastOutcome?.outcome === 'PROFIT'
                ? 'text-emerald-400'
                : 'text-blue-400'
              : 'text-amber-400';

  const hasOpenTradeLock = Boolean(activeTrade || hasActiveUserTrade);
  const hasActiveCycleFocus =
    !isMarketClosed &&
    (cyclePhase === 'PRE_ALERT' ||
      cyclePhase === 'GET_READY' ||
      cyclePhase === 'LOCKED' ||
      hasOpenTradeLock);

  const currentBase = getCanonicalMarketBase(symbol ?? assetName);
  const openOtherPairAlerts = (otherPairAlerts ?? []).filter(
    (p) => !p.isClosed && (!p.marketStatus || p.marketStatus.isOpen)
  );
  const isSameCanonicalMarket = (pair: PairRadarItem) =>
    pair.displayName === assetName ||
    getCanonicalMarketBase(pair.symbol) === currentBase ||
    getCanonicalMarketBase(pair.displayName) === currentBase;

  const vipSpotlightPair: PairRadarItem | null =
    (recommendedPair &&
      !recommendedPair.isClosed &&
      (!recommendedPair.marketStatus || recommendedPair.marketStatus.isOpen) &&
      recommendedPair.confirmed &&
      recommendedPair.direction !== 'SKIP' &&
      !isSameCanonicalMarket(recommendedPair) &&
      getVipPriorityTier(recommendedPair.symbol) !== null
      ? recommendedPair
      : null) ??
    openOtherPairAlerts.find(
      (p) =>
        p.confirmed &&
        p.direction !== 'SKIP' &&
        !isSameCanonicalMarket(p) &&
        getVipPriorityTier(p.symbol) !== null
    ) ??
    null;

  const lockedElapsedSec =
    cyclePhase === 'LOCKED' && lockedCall
      ? Math.max(0, Math.floor((nowMs - lockedCall.lockedAt) / 1000))
      : activeTrade
        ? Math.max(0, Math.floor((nowMs - activeTrade.entryTime) / 1000))
        : 999;
  const startWindowLeftSec =
    effectiveHeroActive && lockedElapsedSec < 6
      ? Math.max(1, 6 - lockedElapsedSec)
      : 0;

  const isCurrentConfirmedStarting = Boolean(
    !isMarketClosed &&
      ((cyclePhase === 'GET_READY' && tradeCycle.pending) ||
        (effectiveHeroActive && startWindowLeftSec > 0))
  );
  const confirmedOtherPair: PairRadarItem | null =
    (recommendedPair &&
      !recommendedPair.isClosed &&
      (!recommendedPair.marketStatus || recommendedPair.marketStatus.isOpen) &&
      recommendedPair.confirmed &&
      recommendedPair.direction !== 'SKIP' &&
      !isSameCanonicalMarket(recommendedPair)
      ? recommendedPair
      : null) ??
    openOtherPairAlerts.find(
      (p) => p.confirmed && p.direction !== 'SKIP' && !isSameCanonicalMarket(p)
    ) ??
    null;

  const isCurrentAssetVip = getVipPriorityTier(assetName) !== null;
  const vipPreemptingCurrent = Boolean(
    vipSpotlightPair &&
      !isCurrentConfirmedStarting &&
      !effectiveHeroActive &&
      vipSpotlightPair.symbol !== confirmedOtherPair?.symbol &&
      !(cyclePhase === 'LOCKED' && isCurrentAssetVip)
  );

  const spotlightPair: PairRadarItem | null = vipPreemptingCurrent
    ? vipSpotlightPair
    : hasActiveCycleFocus || hasOpenTradeLock
      ? null
      : (recommendedPair &&
        !recommendedPair.isClosed &&
        (!recommendedPair.marketStatus || recommendedPair.marketStatus.isOpen) &&
        !isSameCanonicalMarket(recommendedPair)
          ? recommendedPair
          : null) ??
        openOtherPairAlerts.find(
          (p) => p.confirmed && p.direction !== 'SKIP' && !isSameCanonicalMarket(p)
        ) ??
        openOtherPairAlerts.find((p) => !isSameCanonicalMarket(p)) ??
        null;

  const showSeparateConfirmedAlert = Boolean(
    isCurrentConfirmedStarting || confirmedOtherPair
  );

  // Never show BOTH the red CONFIRMED banner AND an amber VIP banner for the exact same pair
  const showSpotlight = Boolean(
    !isCurrentConfirmedStarting &&
      (vipPreemptingCurrent ||
        (!isMarketClosed &&
          (cyclePhase === 'PRE_ALERT' || cyclePhase === 'LOCKED')) ||
        (spotlightPair &&
          spotlightPair.symbol !== confirmedOtherPair?.symbol &&
          getCanonicalMarketBase(spotlightPair.symbol) !==
            (confirmedOtherPair ? getCanonicalMarketBase(confirmedOtherPair.symbol) : '')))
  );

  const effectiveSession = sessionContext ?? getGlobalMarketSession(nowMs, assetName);
  const v05Intel = React.useMemo(
    () =>
      buildV05MarketIntel({
        assetName,
        symbol: symbol ?? assetName,
        timeframe,
        expirySeconds,
        nowMs,
        isOtc: Boolean(otcOnlyMode || /\(OTC\)/i.test(assetName)),
        isMarketOpen: !isMarketClosed,
        livePattern,
        sessionContext: effectiveSession,
        hasActiveTrade: effectiveHeroActive,
        activeDirection: heroDirection,
        activeEntryPrice: heroEntryPrice > 0 ? heroEntryPrice : undefined,
        activeEntryMs: activeTrade?.entryTime ?? lockedCall?.lockedAt,
        activeExpiryMs: activeTrade?.expiryTime ?? lockedCall?.expiresAt,
        activeStopLoss: activeTrade?.stopLoss ?? lockedCall?.stopLoss,
        activeTakeProfit: activeTrade?.takeProfit ?? lockedCall?.takeProfit,
        activeTakeProfit2: lockedCall?.takeProfit2 ?? livePattern?.tradeSetup?.takeProfit2,
        currentPrice,
      }),
    [
      assetName,
      symbol,
      timeframe,
      expirySeconds,
      nowMs,
      otcOnlyMode,
      isMarketClosed,
      livePattern,
      effectiveSession,
      effectiveHeroActive,
      heroDirection,
      heroEntryPrice,
      activeTrade?.entryTime,
      activeTrade?.expiryTime,
      activeTrade?.stopLoss,
      activeTrade?.takeProfit,
      lockedCall?.lockedAt,
      lockedCall?.expiresAt,
      lockedCall?.stopLoss,
      lockedCall?.takeProfit,
      lockedCall?.takeProfit2,
      currentPrice,
    ]
  );
  const activeNewsTarget =
    !otcOnlyMode &&
    (marketIntelligence ?? livePattern?.marketIntelligence)?.newsTarget &&
    (marketIntelligence ?? livePattern?.marketIntelligence)?.newsTarget?.mode !== 'NONE'
      ? (marketIntelligence ?? livePattern?.marketIntelligence)?.newsTarget
      : null;
  const matchedGoldNewsRule = activeNewsTarget
    ? matchGoldNewsItem(activeNewsTarget.eventTitle)
    : null;
  const newsRuleTag = matchedGoldNewsRule
    ? `#${matchedGoldNewsRule.number} ${matchedGoldNewsRule.code}${matchedGoldNewsRule.isInverse ? ' ULTA' : ''}`
    : null;

  const activeDurationLabel =
    cyclePhase === 'LOCKED' && lockedCall
      ? formatDurationWordsEn(lockedCall.expirySeconds)
      : signal?.recommendedMinutes
        ? `${signal.recommendedMinutes} ${signal.recommendedMinutes === 1 ? 'minute' : 'minutes'}`
        : livePattern?.recommendedDurationEn ?? formatDurationWordsEn(expirySeconds);
  const activeDurationLabelUr =
    cyclePhase === 'LOCKED' && lockedCall
      ? formatExpiryLabelUr(lockedCall.expirySeconds)
      : livePattern?.recommendedDurationUr ?? expiryLabelUr;
  const activeTargetWindow =
    cyclePhase === 'LOCKED' && lockedCall
      ? lang === 'ur'
        ? lockedCall.targetWindowUr ?? lockedCall.targetWindowEn
        : lockedCall.targetWindowEn ?? lockedCall.targetWindowUr
      : signal && !scanError
        ? lang === 'ur'
          ? signal.targetWindowUr ?? signal.targetWindowEn
          : signal.targetWindowEn ?? signal.targetWindowUr
        : lang === 'ur'
          ? livePattern?.targetWindowUr ?? livePattern?.targetWindowEn
          : livePattern?.targetWindowEn ?? livePattern?.targetWindowUr;
  const activeExitRule =
    cyclePhase === 'LOCKED' && lockedCall
      ? lang === 'ur'
        ? lockedCall.exitRuleUr ?? lockedCall.exitRuleEn
        : lockedCall.exitRuleEn ?? lockedCall.exitRuleUr
      : signal && !scanError
        ? lang === 'ur'
          ? signal.exitRuleUr ?? signal.exitRuleEn
          : signal.exitRuleEn ?? signal.exitRuleUr
        : lang === 'ur'
          ? livePattern?.exitRuleUr ?? livePattern?.exitRuleEn
          : livePattern?.exitRuleEn ?? livePattern?.exitRuleUr;

  const activeWrongRiskPct =
    signal && !scanError
      ? signal.wrongTradeRiskPct ??
        (signal.signal === 'SKIP' ? 74 : Math.max(11, 100 - signal.confidence))
      : livePattern?.wrongTradeRiskPct;
  const activeVerdictStatus =
    signal && !scanError
      ? signal.tradeVerdictStatus ??
        (signal.signal === 'SKIP' ? 'WRONG_TRADE' : 'TAKE_TRADE')
      : livePattern?.tradeVerdictStatus;
  const showWrongTradeBanner =
    !isMarketClosed &&
    cyclePhase !== 'LOCKED' &&
    cyclePhase !== 'GET_READY' &&
    typeof activeWrongRiskPct === 'number' &&
    (activeVerdictStatus === 'WRONG_TRADE' ||
      (signal && !scanError && signal.signal === 'SKIP' && activeWrongRiskPct >= 60));
  const isDirectionalConfirmedForForecast = Boolean(
    (cyclePhase === 'LOCKED' && lockedCall) ||
      (signal && !scanError && signal.signal !== 'SKIP' && signal.shouldTrade) ||
      (livePattern && livePattern.confirmed && livePattern.direction !== 'SKIP')
  );
  const activeNextCandleUr = isDirectionalConfirmedForForecast
    ? (signal && !scanError ? signal.nextCandleForecastUr : undefined) ??
      livePattern?.nextCandleForecastUr
    : lang === 'ur'
      ? livePattern?.nextCandleForecastUr?.startsWith('انتظار')
        ? livePattern.nextCandleForecastUr
        : 'انتظار — ابھی کنفرم ٹریڈ نہیں۔ ٹریڈ لاک ہونے تک خود سے انٹری نہ لیں۔'
      : undefined;
  const activeNextCandleEn = isDirectionalConfirmedForForecast
    ? (signal && !scanError ? signal.nextCandleForecastEn : undefined) ??
      livePattern?.nextCandleForecastEn
    : livePattern?.nextCandleForecastEn?.startsWith('WAIT')
      ? livePattern.nextCandleForecastEn
      : 'WAIT — No confirmed trade yet. Do not enter manually until a trade locks.';
  const activeTradeSetup =
    cyclePhase === 'LOCKED' &&
    lockedCall &&
    typeof lockedCall.stopLoss === 'number' &&
    typeof lockedCall.takeProfit === 'number'
      ? {
          entryPrice: lockedCall.entryPrice,
          stopLoss: lockedCall.stopLoss,
          takeProfit1: lockedCall.takeProfit,
          takeProfit2: lockedCall.takeProfit2 ?? lockedCall.takeProfit,
          riskRewardRatio: (() => {
            const risk = Math.abs(lockedCall.entryPrice - lockedCall.stopLoss);
            const rew = Math.abs((lockedCall.takeProfit2 ?? lockedCall.takeProfit) - lockedCall.entryPrice);
            return risk > 0 ? `1:${(rew / risk).toFixed(1)}` : '1:2.0';
          })(),
        }
      : signal && !scanError
        ? signal.signal !== 'SKIP' && signal.shouldTrade
          ? signal.tradeSetup
          : undefined
        : !scanError &&
            cyclePhase !== 'NEXT_READY' &&
            livePattern &&
            livePattern.direction !== 'SKIP' &&
            livePattern.confirmed
          ? livePattern.tradeSetup
          : undefined;

  return (
    <section
      aria-label="AB Bot Top Signal Bar"
      data-testid="top-bot-bar"
      data-cycle-phase={cyclePhase}
      className={`cyber-panel cyber-hud rounded-[4px] overflow-hidden transition-colors ${
        cyclePhase === 'PRE_ALERT' || cyclePhase === 'GET_READY'
          ? '!border-[#00e5ff]'
          : cyclePhase === 'LOCKED' && lockedCall
            ? lockedCall.direction === 'UP'
              ? '!border-[#00ff9c]'
              : '!border-[#ff3b5c] cyber-hazard'
            : cyclePhase === 'NEXT_READY'
              ? '!border-[#00e5ff]'
              : '!border-[#26414e]'
      }`}
    >
      {/* Institutional Global Market Sessions & Live Pakistan Time (PKT) Bar */}
      <div
        data-testid="global-session-bar"
        dir={lang === 'ur' ? 'rtl' : 'ltr'}
        className={`flex flex-wrap items-center justify-between gap-x-2 sm:gap-x-3 gap-y-1 px-2 sm:px-4 py-1 sm:py-1.5 border-b border-slate-800/80 bg-[#080C14] text-[9.5px] sm:text-[11px] font-mono tabular-nums text-slate-300 ${
          lang === 'ur' ? 'urdu-text leading-tight' : 'leading-tight'
        }`}
      >
        <div className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 min-w-0">
          <span
            data-testid="pkt-live-clock"
            className="text-sky-300 font-bold whitespace-nowrap"
          >
            {effectiveSession.pktClockWithSeconds ?? effectiveSession.pktDayHourLabel}
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-200 font-semibold truncate">
            {lang === 'ur' ? effectiveSession.sessionNameUr : effectiveSession.sessionNameEn}
          </span>
          {effectiveSession.sessionRemainingLabel && (
            <span className="text-slate-400 text-[9px] sm:text-[10px]">
              ({effectiveSession.sessionRemainingLabel})
            </span>
          )}
          {effectiveSession.killZoneLabelEn && (
            <span
              data-testid="kill-zone-badge"
              className={`px-1.5 py-0.5 rounded-[3px] font-mono font-bold text-[9px] sm:text-[10px] ${
                effectiveSession.killZoneActive
                  ? 'cyber-btn-green'
                  : 'cyber-btn-metal text-slate-300'
              }`}
            >
              {lang === 'ur'
                ? effectiveSession.killZoneLabelUr ?? effectiveSession.killZoneLabelEn
                : effectiveSession.killZoneLabelEn}
            </span>
          )}
          {effectiveSession.allSessions && effectiveSession.allSessions.length > 0 && (
            <div
              data-testid="all-world-sessions"
              className="inline-flex flex-wrap items-center gap-1"
            >
              {effectiveSession.allSessions.map((ws) => (
                <span
                  key={ws.code}
                  title={`${ws.nameEn} (${ws.hoursPkt}) — ${ws.isOpen ? 'OPEN' : 'CLOSED'}`}
                  className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded font-mono text-[8.5px] sm:text-[9.5px] font-bold leading-none ${
                    ws.isOpen
                      ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/45'
                      : 'bg-slate-900/70 text-slate-500 border border-slate-800/80'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      ws.isOpen ? 'bg-emerald-400' : 'bg-slate-600'
                    }`}
                  />
                  {ws.code}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 sm:gap-x-2 text-slate-400 min-w-0 w-full sm:w-auto">
          {/* Live Browser-Native Exchange / Swissquote BBO / OTC Feed Status */}
          {(() => {
            const isOtcBar = otcOnlyMode || /\(OTC\)|_OTC/i.test(assetName);
            const badge = formatFeedBadgeInfo(feedTelemetry?.feedSource, {
              isOtc: isOtcBar,
              exnessSymbol: feedTelemetry?.exnessSymbol,
              compact: false,
            });
            const spreadTxt =
              typeof feedTelemetry?.spreadPips === 'number' && feedTelemetry.spreadPips >= 0
                ? `${feedTelemetry.spreadPips.toFixed(1)}p`
                : null;
            const latTxt =
              typeof feedTelemetry?.latencyMs === 'number' && feedTelemetry.latencyMs >= 0
                ? `${Math.round(feedTelemetry.latencyMs)}ms`
                : null;
            return (
              <span
                data-testid="top-feed-status-badge"
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] font-mono font-bold text-[9px] sm:text-[10px] ${
                  badge.tone === 'otc'
                    ? 'cyber-btn-amber'
                    : 'cyber-btn-green'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    badge.tone === 'otc' ? 'bg-sky-400' : 'bg-emerald-400'
                  }`}
                />
                <span>{badge.label}</span>
                {spreadTxt && <span className="text-slate-200/90">{spreadTxt}</span>}
                {latTxt && <span className="text-slate-300/80">{latTxt}</span>}
              </span>
            );
          })()}
          {(otcOnlyMode || /\(OTC\)|_OTC/i.test(assetName)) && onOpenQuotexScan && (
            <button
              type="button"
              data-testid="top-quotex-ref-notice"
              onClick={onOpenQuotexScan}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-amber-950/70 border border-amber-400/50 text-amber-200 hover:bg-amber-900/70 font-mono text-[9px] sm:text-[10px] font-bold cursor-pointer whitespace-nowrap"
              title={
                lang === 'ur'
                  ? 'Quotex OTC کا پرائیویٹ چارٹ بلاک ہوتا ہے — اصل لائیو Quotex گراف اسکین کرنے کے لیے کلک کریں'
                  : 'Quotex blocks direct OTC iframe/API — tap to scan your real live Quotex screen'
              }
            >
              <span>
                {lang === 'ur' ? 'ریفرنس فیڈ · لائیو Quotex اسکین' : 'Ref Feed · Scan Live Quotex'}
              </span>
            </button>
          )}

          {/* Always-visible Live Horizon Pulse Strip (OTC: 1s|1m|2m|5m, Forex: 1s|1m|5m|15m|20m|30m|1H) */}
          <div
            data-testid="live-horizon-pulse"
            className="inline-flex flex-wrap items-center gap-1 max-w-full"
          >
            {(() => {
              const chain = multiHorizon?.candleChain;
              const isOtcView = otcOnlyMode && !forexOnlyMode;
              const chainItems = isOtcView
                ? [
                    { label: '1s', bias: effective1sBias },
                    {
                      label: '1m',
                      bias: chain?.find((c) => c.label === '1m')?.bias ?? effective1sBias,
                    },
                    {
                      label: '2m',
                      bias: chain?.find((c) => c.label === '1m')?.bias ?? badge5m,
                    },
                    {
                      label: '5m',
                      bias: chain?.find((c) => c.label === '5m')?.bias ?? badge5m,
                    },
                  ]
                : [
                    { label: '1s', bias: effective1sBias },
                    {
                      label: '1m',
                      bias: chain?.find((c) => c.label === '1m')?.bias ?? effective1sBias,
                    },
                    {
                      label: '5m',
                      bias: chain?.find((c) => c.label === '5m')?.bias ?? badge5m,
                    },
                    {
                      label: '15m',
                      bias: chain?.find((c) => c.label === '15m')?.bias ?? badge5m,
                    },
                    {
                      label: '20m',
                      bias: chain?.find((c) => c.label === '20m')?.bias ?? badge5m,
                    },
                    {
                      label: '30m',
                      bias: chain?.find((c) => c.label === '30m')?.bias ?? badge1d,
                    },
                    {
                      label: '1H',
                      bias: chain?.find((c) => c.label === '1H')?.bias ?? badge1d,
                    },
                  ];
              return chainItems.map((item) => (
                <span
                  key={item.label}
                  className={`px-1 py-0.5 rounded text-[9px] font-bold leading-none whitespace-nowrap shrink-0 ${
                    item.bias === 'UP'
                      ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-500/45'
                      : item.bias === 'DOWN'
                        ? 'bg-red-950/90 text-red-300 border border-red-500/45'
                        : 'bg-slate-800/80 text-slate-400 border border-slate-700/60'
                  }`}
                >
                  {item.label} {item.bias === 'UP' ? '▲' : item.bias === 'DOWN' ? '▼' : '•'}
                </span>
              ));
            })()}
            {typeof multiHorizon?.chainAlignedCount === 'number' &&
              multiHorizon.chainDirection &&
              multiHorizon.chainDirection !== 'CONFLICT' && (
                <span
                  data-testid="chain-confluence-chip"
                  className={`px-1 py-0.5 rounded text-[9px] font-extrabold leading-none whitespace-nowrap shrink-0 ${
                    multiHorizon.chainDirection === 'UP'
                      ? 'bg-emerald-600/30 text-emerald-200 border border-emerald-400/60'
                      : 'bg-red-600/30 text-red-200 border border-red-400/60'
                  }`}
                >
                  {multiHorizon.chainAlignedCount}/{multiHorizon.chainTotalCount ?? 6}{' '}
                  {multiHorizon.chainDirection === 'UP' ? '▲' : '▼'}
                </span>
              )}
          </div>

          {/* Macro 4D | 2D | 1D Extended Badges (Desktop) */}
          {multiHorizon?.mtfBadges && multiHorizon.mtfBadges.length > 0 && (
            <div
              data-testid="top-mtf-badges"
              className="hidden xl:inline-flex items-center gap-1"
            >
              {multiHorizon.mtfBadges
                .filter((b) => b.label === '4D' || b.label === '2D' || b.label === '1D')
                .map((b) => (
                  <span
                    key={b.label}
                    className={`px-1 py-0.5 rounded text-[9px] font-bold leading-none ${
                      b.bias === 'UP'
                        ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-500/40'
                        : b.bias === 'DOWN'
                          ? 'bg-red-950/90 text-red-300 border border-red-500/40'
                          : 'bg-slate-800/80 text-slate-400 border border-slate-700/60'
                    }`}
                  >
                    {b.label} {b.bias === 'UP' ? '▲' : b.bias === 'DOWN' ? '▼' : '•'}
                  </span>
                ))}
            </div>
          )}

          <span className="hidden lg:inline text-amber-300/95 font-semibold truncate">
            {lang === 'ur' ? effectiveSession.regimeLabelUr : effectiveSession.regimeLabelEn}
          </span>
        </div>
      </div>

      {/* Institutional Dual-Mode Isolation & Dynamic 20-Book Weighted Consensus Bar */}
      {(() => {
        const isOtcIsolatedMode =
          otcOnlyMode ||
          livePattern?.operatingMode === 'otc' ||
          /\(OTC\)|_OTC/i.test(assetName);
        const consensus = livePattern?.weightedConsensus;
        const scoreVal =
          cyclePhase === 'LOCKED' && lockedCall && typeof lockedCall.weightedScore === 'number'
            ? lockedCall.weightedScore
            : signal && !scanError && typeof signal.weightedScore === 'number'
              ? signal.weightedScore
              : consensus?.score;
        const tierVal =
          signal && !scanError && signal.setupTier
            ? signal.setupTier
            : consensus?.tier;
        const domBooks =
          signal && !scanError && Array.isArray(signal.dominantBooks) && signal.dominantBooks.length > 0
            ? signal.dominantBooks
            : consensus?.dominantBooks ?? [];
        const activeSpread = spreadGuard ?? livePattern?.spreadGuard ?? null;
        const activeSmt = csmSmt ?? livePattern?.csmSmt ?? null;
        const cooldown = livePattern?.cooldownStatus;
        const cooldownMins = cooldown?.untilMs
          ? Math.max(1, Math.ceil((cooldown.untilMs - nowMs) / 60_000))
          : 0;

        return (
          <>
            <div
              data-testid="dual-mode-status-strip"
              dir={lang === 'ur' ? 'rtl' : 'ltr'}
              className={`px-2 sm:px-4 py-1 sm:py-1.5 border-b border-slate-800/80 flex flex-nowrap sm:flex-wrap items-center justify-between gap-x-2 sm:gap-x-3 gap-y-0.5 text-[9.5px] sm:text-[11px] font-mono tabular-nums overflow-x-auto whitespace-nowrap ${
                isOtcIsolatedMode ? 'bg-amber-950/20' : 'bg-emerald-950/15'
              } ${lang === 'ur' ? 'urdu-text leading-tight' : 'leading-tight'}`}
            >
              <div className="flex flex-nowrap sm:flex-wrap items-center gap-x-1.5 sm:gap-x-2 shrink-0 sm:min-w-0">
                <span
                  data-testid="mode-isolation-badge"
                  className={`font-bold uppercase tracking-wide ${
                    isOtcIsolatedMode ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  <span className="sm:hidden">
                    {isOtcIsolatedMode
                      ? lang === 'ur'
                        ? 'OTC: نیوز/OB بند'
                        : 'OTC · AUTO-OFF'
                      : lang === 'ur'
                        ? 'فوریکس · سب آن'
                        : 'FOREX · ON'}
                  </span>
                  <span className="hidden sm:inline">
                    {isOtcIsolatedMode
                      ? lang === 'ur'
                        ? 'OTC آئسولیٹڈ · نیوز/آرڈر بک: AUTO-OFF'
                        : 'News/Orderbook: AUTO-OFF (OTC Isolated)'
                      : lang === 'ur'
                        ? 'فوریکس ریئل · نیوز · OB · CSM · SMT: آن'
                        : 'FOREX REAL · News · OB · CSM · SMT: ON'}
                  </span>
                </span>
                {!isOtcIsolatedMode && activeSpread && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span
                      data-testid="top-spread-guard"
                      className={activeSpread.blocked ? 'text-red-400 font-bold' : 'text-slate-300'}
                    >
                      <span className="sm:hidden">
                        Spr {activeSpread.spreadRatio.toFixed(1)}x{activeSpread.blocked ? '!' : ''}
                      </span>
                      <span className="hidden sm:inline">
                        Spread {activeSpread.spreadRatio.toFixed(1)}x {activeSpread.blocked ? 'BLOCKED' : 'OK'}
                      </span>
                    </span>
                  </>
                )}
                {!isOtcIsolatedMode && activeSmt && activeSmt.smtDivergence !== 'NONE' && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-cyan-300 font-bold">
                      <span className="sm:hidden">
                        {activeSmt.smtDivergence === 'BULLISH_SMT' ? 'SMT ▲' : 'SMT ▼'}
                      </span>
                      <span className="hidden sm:inline">
                        {activeSmt.smtDivergence === 'BULLISH_SMT' ? 'ICT BULLISH SMT ▲' : 'ICT BEARISH SMT ▼'}
                      </span>
                    </span>
                  </>
                )}
                {isOtcIsolatedMode && livePattern?.otcCandleSync && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span
                      data-testid="top-otc-candle-sync"
                      className={
                        livePattern.otcCandleSync.isEntrySyncWindow
                          ? 'text-sky-300 font-bold'
                          : 'text-slate-300'
                      }
                    >
                      {lang === 'ur'
                        ? livePattern.otcCandleSync.labelUr
                        : livePattern.otcCandleSync.labelEn}
                    </span>
                  </>
                )}
              </div>

              {typeof scoreVal === 'number' && (
                <div
                  data-testid="weighted-consensus-badge"
                  className="flex flex-nowrap sm:flex-wrap items-center gap-x-1 sm:gap-x-2 shrink-0"
                >
                  <span className="hidden sm:inline text-slate-400 font-sans">
                    {lang === 'ur' ? 'ویٹڈ اسکور:' : 'Score:'}
                  </span>
                  <span
                    className={`font-bold ${
                      tierVal === 'A+'
                        ? 'text-emerald-300'
                        : tierVal === 'B'
                          ? 'text-sky-300'
                          : 'text-amber-300'
                    }`}
                  >
                    <span className="sm:hidden">
                      {scoreVal} {tierVal === 'A+' ? 'A+' : tierVal === 'B' ? 'B·50%' : 'WAIT'}
                    </span>
                    <span className="hidden sm:inline">
                      {scoreVal}/100{' '}
                      {tierVal === 'A+'
                        ? '· A+ NORMAL RISK'
                        : tierVal === 'B'
                          ? '· B · 50% HALF RISK'
                          : '· WAIT'}
                    </span>
                  </span>
                  {domBooks.length > 0 && (
                    <span className="hidden xl:inline text-slate-400 font-sans">
                      ({domBooks.slice(0, 2).join(' · ')})
                    </span>
                  )}
                </div>
              )}
            </div>

            {cooldown?.active && (
              <div
                data-testid="cooldown-mode-banner"
                role="alert"
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`px-3 sm:px-4 py-2 border-b border-red-500/50 bg-red-950/45 text-red-100 flex flex-wrap items-center justify-between gap-2 text-xs ${
                  lang === 'ur' ? 'urdu-text' : ''
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                  <span className="font-bold">
                    {lang === 'ur'
                      ? cooldown.reasonUr || `کول ڈاؤن موڈ لاک (${cooldownMins} منٹ باقی)`
                      : cooldown.reasonEn || `COOLDOWN MODE (${cooldownMins}m left)`}
                  </span>
                </div>
                {onResetCooldown && (
                  <button
                    type="button"
                    data-testid="cooldown-override-btn"
                    onClick={onResetCooldown}
                    className="px-2.5 py-1 text-[11px] font-bold rounded-md border border-red-400/60 bg-red-900/50 hover:bg-red-800/70 text-red-100 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {lang === 'ur' ? 'لاک ہٹائیں (دوبارہ آن)' : 'Override Lock'}
                  </button>
                )}
              </div>
            )}
          </>
        );
      })()}

      {/* Separate Dedicated CONFIRMED — STARTING NOW Alert Banner (distinct from WAITING / generic VIP radar) */}
      {showSeparateConfirmedAlert && (() => {
        const isLocalStart = isCurrentConfirmedStarting;
        const dir = isLocalStart
          ? cyclePhase === 'GET_READY'
            ? tradeCycle.pending!.direction
            : lockedCall!.direction
          : confirmedOtherPair!.direction;
        const pairLabel = isLocalStart ? assetName : confirmedOtherPair!.displayName;
        const confVal = isLocalStart
          ? cyclePhase === 'GET_READY'
            ? tradeCycle.pending!.confidence
            : lockedCall!.confidence
          : confirmedOtherPair!.confidence;
        const vipTag = getVipPriorityTier(isLocalStart ? assetName : confirmedOtherPair!.symbol);
        const isUpDir = dir === 'UP';
        const modeTag = forexOnlyMode && !/\(OTC\)/i.test(pairLabel)
          ? 'FOREX'
          : otcOnlyMode || /\(OTC\)/i.test(pairLabel)
            ? 'QUOTEX OTC'
            : 'LIVE';
        return (
          <div
            data-testid="confirmed-starting-now-banner"
            role="alert"
            dir={lang === 'ur' ? 'rtl' : 'ltr'}
            className={`px-2.5 sm:px-4 py-1.5 sm:py-2.5 border-b-2 flex flex-row items-center justify-between gap-2 ${
              isUpDir
                ? 'border-[#00ff9c] bg-emerald-950/90 text-emerald-50 shadow-[inset_0_0_24px_rgba(0,255,156,0.22)]'
                : 'border-[#ff3b5c] bg-rose-950/90 text-rose-50 shadow-[inset_0_0_24px_rgba(255,59,92,0.22)]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span
                className={`inline-flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded-md shrink-0 animate-pulse ${
                  isUpDir ? 'bg-emerald-500/35 text-[#00ff9c]' : 'bg-rose-500/35 text-[#ff3b5c]'
                }`}
              >
                {isUpDir ? (
                  <ArrowUpRight className="w-4 h-4 sm:w-5 sm:h-5" />
                ) : (
                  <ArrowDownRight className="w-4 h-4 sm:w-5 sm:h-5" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`px-1.5 py-0.5 rounded-[3px] text-[9px] sm:text-[10px] font-mono font-black tracking-wider uppercase ${
                      isUpDir
                        ? 'bg-[#00ff9c] text-[#050a0c]'
                        : 'bg-[#ff3b5c] text-white'
                    }`}
                  >
                    {cyclePhase === 'GET_READY' && isLocalStart
                      ? lang === 'ur'
                        ? `کنفرمیشن جاری · ~${cycleRemainingSec}s`
                        : `VERIFYING · ~${cycleRemainingSec}s`
                      : lang === 'ur'
                        ? 'کنفرم — ابھی ٹریڈ!'
                        : 'CONFIRMED · READY NOW'}
                  </span>
                  <span className="px-1 py-0.5 rounded-[3px] text-[9px] font-mono font-bold bg-black/40 border border-white/20 text-white/90">
                    {modeTag}
                  </span>
                  {vipTag && (
                    <span className="px-1.5 py-0.5 rounded-[3px] text-[9px] font-mono font-black bg-amber-400 text-[#050a0c]">
                      ★ VIP {vipTag}
                    </span>
                  )}
                </div>
                <div
                  className={`mt-0.5 text-[11.5px] sm:text-base font-extrabold font-display tracking-tight leading-tight ${
                    lang === 'ur' ? 'urdu-text' : ''
                  }`}
                >
                  {isLocalStart
                    ? cyclePhase === 'GET_READY'
                      ? lang === 'ur'
                        ? `${pairLabel} · ${isUpDir ? 'UP (خریدیں)' : 'DOWN (بیچیں)'} ٹریڈ ~${cycleRemainingSec}s میں لاک ہونے والی ہے (${confVal}%)`
                        : `${pairLabel} · ${isUpDir ? 'UP / BUY' : 'DOWN / SELL'} LOCKING IN ~${cycleRemainingSec}s (${confVal}%)`
                      : lang === 'ur'
                        ? `${pairLabel} · ابھی ${isUpDir ? 'UP (خریدیں)' : 'DOWN (بیچیں)'} ٹریڈ لگائیں! (${confVal}%) · ${cycleRemainingSec}s باقی`
                        : `${pairLabel} · TAKE ${isUpDir ? 'UP / BUY' : 'DOWN / SELL'} NOW! (${confVal}%) · ${cycleRemainingSec}s left`
                    : lang === 'ur'
                      ? `${pairLabel} · ${isUpDir ? 'UP (خریدیں)' : 'DOWN (بیچیں)'} کنفرم ٹریڈ تیار ہے (${confVal}%)`
                      : `${pairLabel} · ${isUpDir ? 'UP / BUY' : 'DOWN / SELL'} CONFIRMED — READY NOW (${confVal}%)`}
                </div>
              </div>
            </div>
            {!isLocalStart && confirmedOtherPair && onSelectRecommendedPair && (
              <button
                type="button"
                data-testid="confirmed-switch-btn"
                onClick={() => onSelectRecommendedPair(confirmedOtherPair.symbol)}
                className="px-3 py-2 min-h-[36px] rounded-[4px] bg-white text-[#050a0c] hover:bg-emerald-200 font-mono font-black text-[11px] sm:text-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                {lang === 'ur' ? 'ابھی کھولیں' : 'OPEN NOW'}
              </button>
            )}
          </div>
        );
      })()}

      {/* Prominent Big Top Incoming / Active / VIP PRIORITY GOLD & BTC Trade Banner */}
      {showSpotlight && (
        <div
          data-testid={vipPreemptingCurrent ? 'vip-priority-banner' : 'prominent-upcoming-signal'}
          dir={lang === 'ur' ? 'rtl' : 'ltr'}
          className={`px-2 sm:px-4 py-1 sm:py-2 border-b flex flex-row items-center justify-between gap-1.5 sm:gap-2 ${
            vipPreemptingCurrent
              ? 'border-amber-400/85 bg-amber-950/70 text-amber-100 animate-pulse'
              : cyclePhase === 'LOCKED' && lockedCall
                ? lockedCall.direction === 'UP'
                  ? 'border-emerald-500/50 bg-emerald-950/45 text-emerald-100'
                  : 'border-red-500/50 bg-red-950/45 text-red-100'
                : cyclePhase === 'PRE_ALERT' || cyclePhase === 'GET_READY'
                  ? 'border-sky-500/55 bg-sky-950/55 text-sky-100'
                  : spotlightPair?.confirmed
                    ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-100'
                    : 'border-sky-700/45 bg-[#0C192C] text-sky-100'
          }`}
        >
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            <span className={`inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-md shrink-0 ${vipPreemptingCurrent ? 'bg-amber-500/30' : 'bg-white/10'}`}>
              {vipPreemptingCurrent ? (
                <Bell className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300" />
              ) : cyclePhase === 'LOCKED' && lockedCall?.direction === 'UP' ? (
                <ArrowUpRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-300" />
              ) : cyclePhase === 'LOCKED' && lockedCall?.direction === 'DOWN' ? (
                <ArrowDownRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-red-300" />
              ) : (
                <Bell className="w-3 h-3 sm:w-4 sm:h-4 text-sky-300" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`text-[10.5px] sm:text-base font-extrabold font-display tracking-tight leading-tight sm:leading-snug truncate sm:whitespace-normal sm:break-words ${
                  lang === 'ur' ? 'urdu-text' : ''
                }`}
              >
                {vipPreemptingCurrent && spotlightPair
                  ? lang === 'ur'
                    ? `★ VIP ترجیح (${getVipPriorityTier(spotlightPair.symbol) === 'GOLD' ? 'گولڈ' : 'بی ٹی سی'}): ${spotlightPair.displayName} · ${spotlightPair.direction === 'UP' ? 'UP اٹھا لو!' : 'DOWN اٹھا لو!'} (${spotlightPair.confidence}%)`
                    : `★ VIP PRIORITY ${getVipPriorityTier(spotlightPair.symbol)}: ${spotlightPair.displayName} · ${spotlightPair.direction} NOW (${spotlightPair.confidence}%)`
                  : cyclePhase === 'PRE_ALERT' && tradeCycle.preAlert
                    ? lang === 'ur'
                      ? `نیکسٹ ٹریڈ آنے والی ہے (~${cycleRemainingSec}s): ${assetName} · ${tradeCycle.preAlert.direction === 'UP' ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} کے لیے تیار ہو جائیں!`
                      : `NEXT TRADE INCOMING IN ~${cycleRemainingSec}s: ${assetName} · PREPARE ${tradeCycle.preAlert.direction}`
                    : cyclePhase === 'GET_READY' && tradeCycle.pending
                      ? lang === 'ur'
                        ? `تیار ہو جائیں (${cycleRemainingSec}s): ${assetName} پر ${tradeCycle.pending.direction === 'UP' ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} ٹریڈ لاک ہونے والی ہے!`
                        : `GET READY (${cycleRemainingSec}s): ${assetName} · ${tradeCycle.pending.direction} LOCKING NOW`
                      : cyclePhase === 'LOCKED' && lockedCall
                        ? startWindowLeftSec > 0
                          ? lang === 'ur'
                            ? `ویل! ابھی ٹریڈ سٹارٹ کریں (${startWindowLeftSec}s): ${assetName} · ${lockedCall.direction === 'UP' ? 'UP لگائیں' : 'DOWN لگائیں'} · ٹائم باقی ${cycleRemainingSec}s`
                            : `WELL, START TRADE NOW! (${startWindowLeftSec}s) · ${assetName} · TAKE ${lockedCall.direction} · ${cycleRemainingSec}s left`
                          : lang === 'ur'
                            ? `لائیو ٹریڈ: ${assetName} · ${lockedCall.direction === 'UP' ? 'ابھی UP لگائیں' : 'ابھی DOWN لگائیں'} (${cycleRemainingSec}s)`
                            : `ACTIVE TRADE: ${assetName} · TAKE ${lockedCall.direction} (${cycleRemainingSec}s)`
                        : spotlightPair
                          ? forexOnlyMode
                            ? lang === 'ur'
                              ? `نیکسٹ فوریکس الرٹ: ${spotlightPair.displayName} · ${spotlightPair.direction === 'UP' ? 'اپ (UP)' : spotlightPair.direction === 'DOWN' ? 'ڈاؤن (DOWN)' : 'تیاری'} (${spotlightPair.confidence}%)`
                              : `NEXT FOREX ALERT: ${spotlightPair.displayName} · ${spotlightPair.direction === 'SKIP' ? 'FORMING' : spotlightPair.direction} (${spotlightPair.confidence}%)`
                            : lang === 'ur'
                              ? `نیکسٹ OTC الرٹ: ${spotlightPair.displayName} · ${spotlightPair.direction === 'UP' ? 'اپ (UP)' : spotlightPair.direction === 'DOWN' ? 'ڈاؤن (DOWN)' : 'تیاری'} (${spotlightPair.confidence}%)`
                              : `NEXT OTC ALERT: ${spotlightPair.displayName} · ${spotlightPair.direction === 'SKIP' ? 'FORMING' : spotlightPair.direction} (${spotlightPair.confidence}%)`
                          : ''}
              </div>
              <p
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`hidden sm:block text-[11px] opacity-85 leading-snug break-words mt-0.5 ${
                  lang === 'ur' ? 'urdu-text' : ''
                }`}
              >
                {vipPreemptingCurrent && spotlightPair
                  ? lang === 'ur'
                    ? 'باقی تمام ٹریڈز چھوڑ کر سب سے پہلے گولڈ / بی ٹی سی کی کنفرم ٹریڈ کھولیں!'
                    : 'Preempting other pairs — confirmed Gold / BTC setup jumps straight to #1!'
                  : cyclePhase === 'PRE_ALERT' || cyclePhase === 'GET_READY'
                    ? lang === 'ur'
                      ? `کوٹیکس پر جلدی سے ${assetName} سیکشن اوپن کر لیں تاکہ عین کینڈل پر ٹریڈ مس نہ ہو`
                      : `Open ${assetName} on Quotex now so you never miss the exact candle open`
                    : spotlightPair
                      ? forexOnlyMode
                        ? lang === 'ur'
                          ? 'دوسرے لائیو فوریکس پیئر پر کنفرم / آنے والی ٹریڈ تیار ہے — کھولنے کے لیے کلک کریں'
                          : 'Confirmed / forming live Forex opportunity — tap to open on desk'
                        : lang === 'ur'
                          ? 'دوسری OTC مارکیٹ پر کنفرم / آنے والی ٹریڈ تیار ہے — کھولنے کے لیے کلک کریں'
                          : 'Confirmed / forming Quotex OTC opportunity — tap to switch desk & copy pair'
                      : ''}
              </p>
            </div>
          </div>

          {spotlightPair && onSelectRecommendedPair && (vipPreemptingCurrent || cyclePhase !== 'LOCKED') && (
            <button
              type="button"
              data-testid="spotlight-open-pair-btn"
              onClick={() => onSelectRecommendedPair(spotlightPair.symbol)}
              className={`px-2.5 sm:px-3 py-1.5 min-h-[34px] text-[11px] sm:text-xs font-bold rounded-md sm:rounded-lg text-white cursor-pointer whitespace-nowrap shrink-0 text-center ${
                vipPreemptingCurrent
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  : 'bg-blue-600 hover:bg-blue-500'
              }`}
            >
              <span className="sm:hidden">{lang === 'ur' ? 'کھولیں' : 'Open'}</span>
              <span className="hidden sm:inline">
                {lang === 'ur' ? `${spotlightPair.displayName} کھولیں` : `Open ${spotlightPair.displayName}`}
              </span>
            </button>
          )}
        </div>
      )}

      <div className="flex flex-col 2xl:flex-row 2xl:items-center 2xl:justify-between gap-1.5 sm:gap-2.5 px-2 sm:px-4 py-1.5 sm:py-2.5">
        {/* Left: Compact AB Bot Identity + Disciplined WAIT -> PRE_ALERT -> GET READY -> LOCKED -> NEXT READY Verdict */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 2xl:flex-1">
          <div className="min-w-0 flex-1 max-w-full">
            <div className="flex flex-wrap items-center justify-between sm:justify-start gap-x-1.5 sm:gap-x-2 gap-y-1 text-[10px] sm:text-[11px] font-mono text-slate-400">
              <span className="inline-flex items-center gap-1.5 truncate">
                <span className="ab-hacker-dp w-6 h-6 sm:w-7 sm:h-7 shrink-0 inline-block">
                  <img
                    src={abHackerDp}
                    alt="AB Bot v0.5"
                    className="w-full h-full object-cover"
                  />
                </span>
                <span className="sm:hidden inline-flex items-center gap-1">
                  <span className="ab-v05-badge px-1 py-[1px] rounded-[3px] text-[9px] font-extrabold">{APP_VERSION}</span>
                  <span>{assetName} · {forexOnlyMode ? timeframe.toUpperCase() : expiryLabel.toUpperCase()}</span>
                </span>
                <span className="hidden sm:inline-flex items-center gap-1.5">
                  <span className="font-bold text-slate-100">AB Bot</span>
                  <span className="ab-v05-badge px-1.5 py-[1px] rounded-[3px] text-[9.5px] font-extrabold">{APP_VERSION}</span>
                  <span>· {assetName} ·{' '}
                  {effectiveHeroActive
                    ? forexOnlyMode
                      ? `LIVE ${timeframe.toUpperCase()} SL/TP`
                      : `ACTIVE ${expiryLabel.toUpperCase()}`
                    : cyclePhase === 'PRE_ALERT'
                      ? 'EARLY HEADS-UP'
                      : cyclePhase === 'GET_READY'
                        ? 'GET READY'
                        : cyclePhase === 'NEXT_READY'
                          ? 'NEXT CANDLE'
                          : forexOnlyMode
                            ? `FOREX ${timeframe.toUpperCase()} ENGINE`
                            : `${expiryLabel.toUpperCase()} ENGINE`}</span>
                </span>
              </span>
              {forexOnlyMode && onSelectTimeframe ? (
                <div
                  role="group"
                  data-testid="forex-timeframe-group"
                  aria-label="Forex institutional chart timeframe"
                  className="inline-flex flex-wrap items-center gap-0.5 p-0.5 bg-[#0B0F17] border border-emerald-500/35 rounded-md max-w-full"
                >
                  {FOREX_TOP_TIMEFRAMES.map((opt) => (
                    <button
                      key={opt.tf}
                      type="button"
                      onClick={() => onSelectTimeframe(opt.tf)}
                      className={`px-1 sm:px-1.5 py-0 sm:py-0.5 text-[9.5px] sm:text-[10px] font-mono font-semibold rounded transition-colors cursor-pointer ${
                        timeframe === opt.tf
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div
                  role="group"
                  data-testid="binary-expiry-group"
                  aria-label="Forecast expiry horizon"
                  className="grid grid-cols-6 sm:inline-flex sm:flex-wrap items-center gap-0.5 p-0.5 bg-[#0B0F17] border border-slate-800 rounded-md w-full sm:w-auto max-w-full"
                >
                  {EXPIRY_HORIZONS.map((opt) => (
                    <button
                      key={opt.seconds}
                      type="button"
                      onClick={() => onSelectExpiry(opt.seconds)}
                      className={`px-0.5 sm:px-1.5 py-0.5 text-[9px] sm:text-[10px] font-mono font-semibold rounded transition-colors cursor-pointer text-center whitespace-nowrap ${
                        expirySeconds === opt.seconds
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div
              data-testid="ai-signal-result"
              dir={lang === 'ur' ? 'rtl' : 'ltr'}
              className={`mt-0.5 sm:mt-1 flex flex-wrap items-center justify-between sm:justify-start gap-x-1.5 gap-y-1 text-[11.5px] sm:text-lg font-extrabold font-display tracking-tight leading-tight sm:leading-snug ${verdictClass}`}
            >
              <span className="inline-flex items-center gap-1 sm:gap-1.5 min-w-0">
                {isMarketClosed ? (
                  <ShieldAlert className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 text-amber-300" />
                ) : (
                  <>
                    {(cyclePhase === 'PRE_ALERT' || cyclePhase === 'GET_READY') && !effectiveHeroActive && (
                      <Bell className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    )}
                    {effectiveHeroActive && heroDirection === 'UP' && (
                      <ArrowUpRight className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                    )}
                    {effectiveHeroActive && heroDirection === 'DOWN' && (
                      <ArrowDownRight className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                    )}
                    {!effectiveHeroActive && cyclePhase === 'WAITING' && <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />}
                    {!effectiveHeroActive && cyclePhase === 'NEXT_READY' && <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />}
                  </>
                )}
                <span
                  dir={lang === 'ur' ? 'rtl' : 'ltr'}
                  className={`whitespace-normal ${lang === 'ur' ? 'urdu-text leading-tight sm:leading-snug' : ''}`}
                >
                  {verdictLabel}
                </span>
              </span>
              {!isMarketClosed && cyclePhase === 'LOCKED' && lockedCall ? (
                <span className="inline-flex flex-wrap items-center gap-1 text-[10px] sm:text-xs font-mono font-semibold text-slate-200 sm:ml-1 tabular-nums shrink-0">
                  <Lock className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-slate-400" />
                  {lockedCall.confidence}% · {lockedCall.checksPassed}/{lockedCall.totalChecks}
                  {(lockedCall.holdLabelEn || livePattern?.forexHoldPlan?.holdLabelEn) && (
                    <span
                      data-testid="active-hold-duration-badge"
                      className="sm:ml-1 px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/55 text-cyan-200 text-[9.5px] sm:text-[10.5px] font-bold whitespace-nowrap"
                    >
                      {lang === 'ur'
                        ? lockedCall.holdLabelUr ?? livePattern?.forexHoldPlan?.holdLabelUr
                        : lockedCall.holdLabelEn ?? livePattern?.forexHoldPlan?.holdLabelEn}
                    </span>
                  )}
                </span>
              ) : !isMarketClosed && cyclePhase === 'WAITING' && livePattern ? (
                <span className="inline-flex flex-wrap items-center gap-1 text-[10px] sm:text-xs font-mono font-semibold text-slate-400 sm:ml-1 tabular-nums shrink-0">
                  {livePattern.checksPassed}/{livePattern.totalChecks}
                  {forexOnlyMode && livePattern.forexHoldPlan?.endingPointTrap && (
                    <span
                      data-testid="ending-point-top-badge"
                      className="sm:ml-1 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 text-amber-200 text-[9.5px] sm:text-[10px] font-bold whitespace-nowrap"
                    >
                      {lang === 'ur' ? 'اختتامی پوائنٹ — انتظار' : 'ENDING POINT · WAIT'}
                    </span>
                  )}
                </span>
              ) : null}
            </div>
            {!isMarketClosed && forexOnlyMode && (lockedCall?.forecastSummaryEn || livePattern?.smartMoneyTrap?.forecastSummaryEn) && (
              <div
                data-testid="active-forecast-strip"
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`mt-1 flex flex-wrap items-center gap-1.5 text-[10px] sm:text-[11px] font-semibold leading-snug ${
                  (livePattern?.smartMoneyTrap?.longHorizonDirection === 'UP' ||
                    lockedCall?.direction === 'UP')
                    ? 'text-emerald-300'
                    : (livePattern?.smartMoneyTrap?.longHorizonDirection === 'DOWN' ||
                        lockedCall?.direction === 'DOWN')
                      ? 'text-rose-300'
                      : 'text-slate-300'
                } ${lang === 'ur' ? 'urdu-text' : ''}`}
              >
                {(lockedCall?.trapTitleEn || livePattern?.smartMoneyTrap?.activeTrap?.titleEn) && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/55 text-amber-200 font-mono text-[9px] font-extrabold whitespace-nowrap">
                    {lang === 'ur'
                      ? lockedCall?.trapTitleUr ?? livePattern?.smartMoneyTrap?.activeTrap?.titleUr
                      : lockedCall?.trapTitleEn ?? livePattern?.smartMoneyTrap?.activeTrap?.titleEn}
                  </span>
                )}
                {livePattern?.ictSuite?.autoPlaybook && (
                  <span
                    data-testid="topbar-auto-playbook-tag"
                    className={`px-1.5 py-0.5 rounded border font-mono text-[9px] font-extrabold whitespace-nowrap ${
                      livePattern.ictSuite.autoPlaybook.action === 'AUTO_BUY'
                        ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200'
                        : livePattern.ictSuite.autoPlaybook.action === 'AUTO_SELL'
                          ? 'bg-rose-500/20 border-rose-400/55 text-rose-200'
                          : 'bg-cyan-500/15 border-cyan-400/45 text-cyan-200'
                    }`}
                  >
                    {livePattern.ictSuite.autoPlaybook.action === 'AUTO_BUY'
                      ? `AUTO BUY · ${livePattern.ictSuite.autoPlaybook.grade}`
                      : livePattern.ictSuite.autoPlaybook.action === 'AUTO_SELL'
                        ? `AUTO SELL · ${livePattern.ictSuite.autoPlaybook.grade}`
                        : `AUTO: ${livePattern.ictSuite.autoPlaybook.id === 'ACCUMULATION_WAIT' ? 'AMD RANGE' : livePattern.ictSuite.autoPlaybook.id === 'IDM_WAIT' ? 'IDM WAIT' : 'SCANNING'}`}
                  </span>
                )}
                <span>
                  {lang === 'ur'
                    ? lockedCall?.forecastSummaryUr ?? livePattern?.smartMoneyTrap?.forecastSummaryUr
                    : lockedCall?.forecastSummaryEn ?? livePattern?.smartMoneyTrap?.forecastSummaryEn}
                </span>
              </div>
            )}

            {/* AB Bot v0.5 Market Reader — Live Condition, Timezone/Session & Exact Entry/Exit Plan */}
            <div
              data-testid="v05-market-reader-strip"
              dir={lang === 'ur' ? 'rtl' : 'ltr'}
              className="ab-v05-strip mt-1.5 px-2 py-1.5 rounded-[4px] flex flex-col gap-1 text-[10px] sm:text-[10.5px] font-mono"
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span
                  className={`px-1.5 py-[1px] rounded-[3px] border text-[9px] font-extrabold tracking-wide whitespace-nowrap ${
                    v05Intel.conditionTone === 'bull'
                      ? 'bg-emerald-950/80 border-emerald-400/60 text-[#00f59b]'
                      : v05Intel.conditionTone === 'bear'
                        ? 'bg-rose-950/80 border-rose-400/60 text-[#ff3b69]'
                        : v05Intel.conditionTone === 'cyan'
                          ? 'bg-cyan-950/80 border-cyan-400/60 text-cyan-200'
                          : 'bg-amber-950/75 border-amber-400/55 text-amber-200'
                  }`}
                >
                  {lang === 'ur' ? v05Intel.conditionLabelUr : v05Intel.conditionLabelEn}
                </span>
                <span className="text-cyan-300/95 font-bold whitespace-nowrap">
                  {lang === 'ur' ? v05Intel.killzoneTagUr : v05Intel.killzoneTagEn} · {v05Intel.timezoneTag}
                </span>
                <span className="text-slate-300 tabular-nums whitespace-nowrap">
                  <strong className="text-[#00f59b]">{lang === 'ur' ? 'انٹری:' : 'IN:'}</strong> {v05Intel.entryTimePkt}
                </span>
                <span className="text-slate-300 tabular-nums whitespace-nowrap">
                  <strong className="text-amber-300">{lang === 'ur' ? 'ایگزٹ:' : 'OUT:'}</strong> {v05Intel.exitTimePkt}
                </span>
              </div>
              <p className={`text-[10px] text-slate-300/95 leading-snug ${lang === 'ur' ? 'urdu-text font-sans' : 'font-sans'}`}>
                {lang === 'ur' ? v05Intel.planSummaryUr : v05Intel.planSummaryEn}
              </p>
            </div>

            {/* Cross-Pair Active Trade Strip: when user switches to another pair while a trade is running, keep showing its LIVE ticking countdown */}
            {!activeTrade && otherActiveTrade && (() => {
              const otherLeftSec = Math.max(0, Math.ceil((otherActiveTrade.expiryTime - nowMs) / 1000));
              const otherIsUp = otherActiveTrade.direction === 'UP';
              return (
                <button
                  type="button"
                  data-testid="other-active-trade-timer"
                  onClick={() => onSelectRecommendedPair?.(otherActiveTrade.symbol)}
                  className="mt-1.5 w-full flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] bg-cyan-950/75 border border-cyan-400/60 hover:bg-cyan-900/75 transition-colors text-left cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 text-[10.5px] sm:text-[11.5px] font-mono font-bold text-cyan-100">
                    <span className="inline-block w-2 h-2 rounded-full bg-cyan-300 animate-pulse" />
                    <span>
                      {lang === 'ur' ? 'جاری ٹریڈ:' : 'RUNNING:'}{' '}
                      <strong className="text-white">{otherActiveTrade.asset}</strong>
                    </span>
                    <span className={otherIsUp ? 'text-emerald-300' : 'text-rose-300'}>
                      {otherIsUp ? 'BUY ▲' : 'SELL ▼'}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[10.5px] sm:text-[11.5px]">
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/60 text-amber-200 font-extrabold">
                      {otherLeftSec > 0
                        ? lang === 'ur'
                          ? `${otherLeftSec}s باقی`
                          : `${otherLeftSec}s left`
                        : lang === 'ur'
                          ? 'سیٹل ہو رہا ہے...'
                          : 'Settling...'}
                    </span>
                    <span className="text-cyan-200 underline text-[10px]">
                      {lang === 'ur' ? 'واپس جائیں' : 'Open'}
                    </span>
                  </span>
                </button>
              );
            })()}

            {/* Always-Visible ENTRY / EXIT / END Clock Strip right under the live timer (auto-clears at 0s / NEXT_READY) */}
            {!isMarketClosed && cyclePhase !== 'NEXT_READY' && (activeTrade || (cyclePhase === 'LOCKED' && lockedCall)) && (() => {
              const entryVal = activeTrade ? activeTrade.entryPrice : lockedCall!.entryPrice;
              const startMs = activeTrade ? activeTrade.entryTime : lockedCall!.lockedAt;
              const endMs = activeTrade ? activeTrade.expiryTime : lockedCall!.expiresAt;
              if (nowMs >= endMs) return null;
              const leftSec = activeTrade ? remainingSec : cycleRemainingSec;
              const slVal = activeTrade?.stopLoss ?? lockedCall?.stopLoss;
              const tpVal = activeTrade?.takeProfit ?? lockedCall?.takeProfit;
              const isPos = activeTrade ? isLiveProfit : lockedInProfit;
              const isFlat = activeTrade ? isTie : lockedIsTie;
              const livePx = currentPrice > 0 ? currentPrice : entryVal;
              return (
                <div
                  data-testid="entry-exit-timer-strip"
                  className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1.5 rounded-[4px] bg-[#060d11]/95 border border-[#00e5ff]/40 text-[10.5px] sm:text-[11.5px] font-mono tabular-nums"
                >
                  <span className="inline-flex items-center gap-1 text-slate-200">
                    <span className="text-[#00e5ff] font-bold">
                      {lang === 'ur' ? 'انٹری (ENTRY):' : 'ENTRY:'}
                    </span>
                    <strong className="text-white">{formatPrice(entryVal, decimals)}</strong>
                    <span className="text-slate-400 text-[9.5px] sm:text-[10px]">
                      ({formatPktTimeWithRef(startMs, nowMs)})
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-200">
                    <span className="text-amber-300 font-bold">
                      {lang === 'ur' ? 'اینڈ (EXIT):' : 'END:'}
                    </span>
                    <strong className="text-amber-200">{formatPktTimeWithRef(endMs, startMs)}</strong>
                    <span className="px-1 py-0.2 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 font-bold text-[9.5px]">
                      {leftSec}s
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-300">
                    <span className="text-slate-400">{lang === 'ur' ? 'اب:' : 'NOW:'}</span>
                    <strong className={isFlat ? 'text-amber-300' : isPos ? 'text-emerald-400' : 'text-red-400'}>
                      {formatPrice(livePx, decimals)}
                    </strong>
                  </span>
                  {typeof tpVal === 'number' && typeof slVal === 'number' && (
                    <span className="inline-flex items-center gap-1.5 text-[10px]">
                      <span className="text-emerald-300">TP {formatPrice(tpVal, decimals)}</span>
                      <span className="text-red-300">SL {formatPrice(slVal, decimals)}</span>
                    </span>
                  )}
                </div>
              );
            })()}

            {/* Beginner-Friendly Forex Stop Loss, Take Profit, Live Pips & $ Guide Card (auto-clears when trade finishes) */}
            {!isMarketClosed && (() => {
              const activeTradeStillRunning = Boolean(
                activeTrade &&
                  nowMs < activeTrade.expiryTime &&
                  (forexOnlyMode ||
                    activeTrade.tradeMode === 'forex' ||
                    activeTrade.expirySeconds > 300) &&
                  (activeTrade.stopLoss || activeTrade.takeProfit)
              );
              const lockedStillRunning = Boolean(
                cyclePhase === 'LOCKED' &&
                  lockedCall &&
                  nowMs < lockedCall.expiresAt &&
                  (forexOnlyMode || lockedCall.mode === 'forex' || lockedCall.expirySeconds > 300) &&
                  (lockedCall.stopLoss || lockedCall.takeProfit)
              );
              const liveFxActive = activeTradeStillRunning || lockedStillRunning;

              if (liveFxActive) {
                const src = activeTradeStillRunning && activeTrade
                  ? {
                      direction: activeTrade.direction,
                      entryPrice: activeTrade.entryPrice,
                      stopLoss: activeTrade.stopLoss ?? lockedCall?.stopLoss,
                      takeProfit1: activeTrade.takeProfit ?? lockedCall?.takeProfit,
                      takeProfit2: lockedCall?.takeProfit2,
                      takeProfit3: lockedCall?.takeProfit3,
                    }
                  : {
                      direction: lockedCall!.direction,
                      entryPrice: lockedCall!.entryPrice,
                      stopLoss: lockedCall!.stopLoss,
                      takeProfit1: lockedCall!.takeProfit,
                      takeProfit2: lockedCall!.takeProfit2,
                      takeProfit3: lockedCall!.takeProfit3,
                    };
                return (
                  <ForexSlTpGuideCard
                    symbol={symbol ?? assetName}
                    assetName={assetName}
                    decimals={decimals}
                    direction={src.direction}
                    entryPrice={src.entryPrice}
                    currentPrice={currentPrice > 0 ? currentPrice : src.entryPrice}
                    stopLoss={src.stopLoss}
                    takeProfit1={src.takeProfit1}
                    takeProfit2={src.takeProfit2}
                    takeProfit3={src.takeProfit3}
                    timeframeLabel={
                      forexOnlyMode
                        ? timeframe
                        : formatExpiryLabel(lockedCall?.expirySeconds ?? activeTrade?.expirySeconds ?? expirySeconds)
                    }
                    isLiveTrade={true}
                    lang={lang}
                  />
                );
              }

              // Right after a trade completes, keep old SL/TP/pips cleared while scanning the next setup
              const recentlySettled = Boolean(
                cyclePhase === 'NEXT_READY' ||
                  (lastSettledTrade &&
                    nowMs - lastSettledTrade.expiryTime >= 0 &&
                    nowMs - lastSettledTrade.expiryTime < 15_000) ||
                  (activeTrade && nowMs >= activeTrade.expiryTime) ||
                  (cyclePhase === 'LOCKED' && lockedCall && nowMs >= lockedCall.expiresAt)
              );
              if (recentlySettled) {
                return (
                  <div
                    data-testid="forex-trade-completed-strip"
                    dir={lang === 'ur' ? 'rtl' : 'ltr'}
                    className={`mt-1.5 px-2.5 py-2 rounded-[4px] border border-cyan-500/40 bg-cyan-950/35 text-[11px] sm:text-xs text-cyan-100 font-semibold ${
                      lang === 'ur' ? 'urdu-text' : ''
                    }`}
                  >
                    {lang === 'ur'
                      ? 'ٹریڈ مکمل ہو گئی — پرانا SL/TP صاف کر دیا گیا ہے۔ اب اگلے کنفرم سیٹ اپ کا انتظار کریں۔'
                      : 'Trade completed — previous SL/TP cleared. Scanning next confirmed setup…'}
                  </div>
                );
              }

              // Also preview exact SL/TP & Pips right when a confirmed Forex setup arrives on the scanner
              const setupPreview = livePattern?.tradeSetup ?? signal?.tradeSetup;
              const previewDir =
                livePattern?.confirmed && livePattern.direction !== 'SKIP'
                  ? livePattern.direction
                  : signal?.shouldTrade && signal.signal !== 'SKIP'
                    ? signal.signal
                    : null;
              if (forexOnlyMode && previewDir && setupPreview && setupPreview.entryPrice > 0) {
                return (
                  <ForexSlTpGuideCard
                    symbol={symbol ?? assetName}
                    assetName={assetName}
                    decimals={decimals}
                    direction={previewDir}
                    entryPrice={setupPreview.entryPrice}
                    currentPrice={currentPrice > 0 ? currentPrice : setupPreview.entryPrice}
                    stopLoss={setupPreview.stopLoss}
                    takeProfit1={setupPreview.takeProfit1}
                    takeProfit2={setupPreview.takeProfit2}
                    takeProfit3={livePattern?.tradePlan?.tp3Price}
                    timeframeLabel={timeframe}
                    isLiveTrade={false}
                    lang={lang}
                  />
                );
              }
              return null;
            })()}

            {/* Live Reversal / Early-Exit Warning Banner — Forex trades only (never interrupt Quotex OTC trades) */}
            {!isMarketClosed &&
              (forexOnlyMode || (activeTrade?.expirySeconds ?? lockedCall?.expirySeconds ?? 0) > 300) &&
              (activeTrade || (cyclePhase === 'LOCKED' && lockedCall)) &&
              reversalAlert &&
              reversalAlert.level !== 'NONE' && (
              <div
                data-testid="live-reversal-alert"
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`mt-1.5 flex items-start gap-2 px-2.5 py-2 rounded-[4px] border text-[11px] sm:text-xs font-semibold ${
                  reversalAlert.level === 'REVERSE_EXIT'
                    ? 'bg-red-950/90 border-red-400 text-red-100 animate-pulse'
                    : 'bg-amber-950/80 border-amber-400/70 text-amber-100'
                }`}
              >
                <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${reversalAlert.level === 'REVERSE_EXIT' ? 'text-red-400' : 'text-amber-300'}`} />
                <div className="min-w-0 flex-1">
                  {reversalAlert.level === 'REVERSE_EXIT' && (
                    <div className={`font-extrabold text-white leading-snug ${lang === 'ur' ? 'urdu-text' : ''}`}>
                      {lang === 'ur' ? reversalAlert.headlineUr : reversalAlert.headlineEn}
                    </div>
                  )}
                  <span className={lang === 'ur' ? 'urdu-text leading-snug opacity-95' : 'leading-snug opacity-95'}>
                    {lang === 'ur' ? reversalAlert.reasonUr : reversalAlert.reasonEn}
                  </span>
                </div>
              </div>
            )}

            {/* Simultaneous Dual-Trade Priority Queue Chips (zero collision when 2+ trades arrive together) */}
            {!isMarketClosed && onSelectRecommendedPair && (() => {
              const queueInput = openOtherPairAlerts
                .filter((p) => p.confirmed && p.direction !== 'SKIP')
                .map((p) => ({
                  ...p,
                  direction: p.direction === 'UP' ? ('UP' as const) : ('DOWN' as const),
                  vipTier: getVipPriorityTier(p.symbol),
                }));
              const ranked = rankAndQueueIncomingSignals(queueInput);
              if (ranked.queued.length === 0) return null;
              return (
                <div
                  data-testid="queued-signals-bar"
                  className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-mono"
                >
                  <span className="text-cyan-300 font-bold uppercase tracking-wider">
                    {lang === 'ur' ? `قطار میں (${ranked.totalCount}):` : `QUEUE (${ranked.totalCount}):`}
                  </span>
                  {ranked.queued.slice(0, 3).map((q, idx) => (
                    <button
                      key={q.symbol}
                      type="button"
                      onClick={() => onSelectRecommendedPair(q.symbol)}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border cursor-pointer transition-colors ${
                        q.direction === 'UP'
                          ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200 hover:bg-emerald-900/70'
                          : 'bg-red-950/70 border-red-500/50 text-red-200 hover:bg-red-900/70'
                      }`}
                    >
                      <span className="text-slate-400">#{idx + 2}</span>
                      <span className="font-bold">{q.displayName}</span>
                      <span>{q.direction}</span>
                      <span className="text-slate-300">{q.confidence}%</span>
                    </button>
                  ))}
                </div>
              );
            })()}

            {/* Compact Scheduled Next Signal Window (PKT Clock + Multi-Source Consensus) when waiting */}
            {!isMarketClosed && !activeTrade && (cyclePhase === 'WAITING' || cyclePhase === 'NEXT_READY') && (() => {
              const stepSec = Math.max(60, expirySeconds >= 1800 ? 1800 : expirySeconds >= 900 ? 900 : expirySeconds >= 300 ? 300 : 60);
              const nextCloseMs = (Math.floor(nowMs / (stepSec * 1000)) + 1) * stepSec * 1000;
              const secToClose = Math.max(0, Math.ceil((nextCloseMs - nowMs) / 1000));
              const tvBias =
                livePattern?.direction === 'UP'
                  ? 'BUY'
                  : livePattern?.direction === 'DOWN'
                    ? 'SELL'
                    : 'SCAN';
              const tvClass =
                tvBias === 'BUY'
                  ? 'text-emerald-300'
                  : tvBias === 'SELL'
                    ? 'text-red-300'
                    : 'text-cyan-300';
              const newsMins = typeof activeNewsTarget?.minutesUntil === 'number' ? activeNewsTarget.minutesUntil : null;
              const isPreNewsWindow =
                activeNewsTarget?.mode === 'PRE_RELEASE_FREEZE' &&
                newsMins !== null &&
                newsMins >= 0 &&
                newsMins <= 10;
              const isTomorrowNews =
                activeNewsTarget?.mode === 'UPCOMING_TARGET' &&
                newsMins !== null &&
                newsMins >= 360;
              return (
                <div
                  data-testid="next-signal-window-radar"
                  className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] sm:text-[10.5px] font-mono tabular-nums text-slate-300"
                >
                  <span className="text-[#00e5ff] font-semibold">
                    {lang === 'ur' ? 'اگلی کینڈل ونڈو:' : 'NEXT WINDOW:'}{' '}
                    <span className="text-white">{formatPktTime(nextCloseMs)}</span> ({secToClose}s)
                  </span>
                  <span className={`font-semibold ${tvClass}`}>
                    {lang === 'ur' ? 'انڈیکیٹر ووٹ:' : 'CONSENSUS:'} {tvBias}
                    {livePattern ? ` (${livePattern.confidence}%)` : ''}
                  </span>
                  {effectiveSession.killZoneActive && (
                    <span className="text-emerald-300 font-semibold">
                      {effectiveSession.killZoneLabelEn ?? 'KILL ZONE LIVE'}
                    </span>
                  )}
                  {activeNewsTarget && (
                    <span
                      className={`font-bold px-1.5 py-0.5 rounded-[3px] border ${
                        isPreNewsWindow
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200 animate-pulse'
                          : isTomorrowNews
                            ? 'bg-cyan-500/15 border-cyan-400/60 text-cyan-200'
                            : 'border-transparent text-amber-300'
                      }`}
                    >
                      {newsRuleTag ? `${newsRuleTag} · ` : ''}
                      {isPreNewsWindow && newsMins !== null
                        ? `PRE-NEWS ${Math.ceil(newsMins)}m · FCST ${activeNewsTarget.direction}`
                        : isTomorrowNews
                          ? `TOMORROW NEWS: ${activeNewsTarget.pktTimeLabel} (FCST ${activeNewsTarget.direction} · WAIT)`
                          : `NEWS FCST ${activeNewsTarget.direction} (WAIT)`}
                    </span>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="hidden 2xl:block h-8 w-px bg-slate-800 shrink-0" aria-hidden="true" />

          {/* Crisp 1-line Cycle Status & Experience Context (wide screens only; full rationale always shows below) */}
          <div className="hidden 2xl:block min-w-0 flex-1">
            {isMarketClosed && marketStatus ? (
              <p
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`text-xs text-amber-200 font-medium truncate ${lang === 'ur' ? 'urdu-text' : ''}`}
              >
                {lang === 'ur' ? marketStatus.reasonUr : marketStatus.reasonEn}
              </p>
            ) : cyclePhase === 'GET_READY' && tradeCycle.pending ? (
              <p
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`text-xs text-sky-200 font-medium truncate ${lang === 'ur' ? 'urdu-text' : ''}`}
              >
                {lang === 'ur'
                  ? `تیار ہو جائیں! ${tradeCycle.pending.patternNameUr} — 2 سیکنڈ ڈبل چیک کنفرمیشن جاری ہے (${cycleRemainingSec}s)`
                  : `Get Ready! Double-checking ${tradeCycle.pending.patternName} (${cycleRemainingSec}s) before locking`}
              </p>
            ) : cyclePhase === 'LOCKED' && lockedCall ? (
              <p
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`text-xs text-slate-200 truncate ${lang === 'ur' ? 'urdu-text' : ''}`}
              >
                {lang === 'ur'
                  ? `اینٹری ${formatPrice(lockedCall.entryPrice, decimals)} · ${lockedCall.patternNameUr} · ${lockedIsTie ? 'اینٹری پر' : lockedInProfit ? 'پرافٹ میں' : 'لاس میں'}`
                  : `Locked Entry ${formatPrice(lockedCall.entryPrice, decimals)} · ${lockedCall.patternName} · ${lockedIsTie ? 'AT ENTRY' : lockedInProfit ? 'IN PROFIT' : 'IN LOSS'}`}
              </p>
            ) : cyclePhase === 'NEXT_READY' ? (
              <p
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`text-xs text-slate-200 truncate ${lang === 'ur' ? 'urdu-text' : ''}`}
              >
                {lang === 'ur'
                  ? `پچھلی ٹریڈ مکمل (${cycleRemainingSec > 0 ? `${cycleRemainingSec}s میں خودکار نئی کینڈل` : 'نئی کینڈل تیار'})`
                  : `Cycle complete — ${cycleRemainingSec > 0 ? `auto-starting next candle in ${cycleRemainingSec}s` : 'ready for next confirmed setup'}`}
              </p>
            ) : (
              <p
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`text-xs text-slate-300 truncate ${lang === 'ur' ? 'urdu-text' : ''}`}
              >
                {lang === 'ur'
                  ? `صبر کریں — پورا گراف سکین کر کے ${expiryLabelUr} کی کنفرم ٹریڈ آتے ہی ہارن بجے گا`
                  : `Patience mode — full chart scan active; horn + vibrate will fire when confirmed`}
              </p>
            )}
            {lastSettledTrade && !activeTrade && (
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                Last: {lastSettledTrade.asset} {lastSettledTrade.direction}{' '}
                <span
                  className={
                    lastSettledTrade.outcome === 'PROFIT'
                      ? 'text-emerald-400 font-semibold'
                      : 'text-red-400 font-semibold'
                  }
                >
                  {lastSettledTrade.outcome} {formatSignedCurrency(lastSettledTrade.profitLoss)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Quotex OTC Only Toggle / Active Trade / Sound / Voice / Auto-Scan / Scan / Float */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-1 sm:gap-1.5 shrink-0">
          {(cyclePhase === 'NEXT_READY' || activeTrade) && (
            <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
              {cyclePhase === 'NEXT_READY' && (
                <button
                  type="button"
                  onClick={onStartNewTrade}
                  className="inline-flex items-center gap-1 px-2 sm:px-2.5 min-h-[26px] sm:min-h-[34px] text-[10px] sm:text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-md sm:rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  <span className={lang === 'ur' ? 'urdu-text' : ''}>
                    {lang === 'ur' ? 'نئی ٹریڈ شروع کریں' : "Let's Start New Trade"}
                  </span>
                </button>
              )}
              {activeTrade && (
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 sm:pr-2 sm:mr-1 sm:border-r sm:border-slate-800 text-[10px] sm:text-xs font-mono tabular-nums">
                  <span className="text-slate-200 font-semibold">
                    {activeTrade.tradeMode === 'forex'
                      ? `${activeTrade.direction === 'UP' ? 'BUY' : 'SELL'} ${activeTrade.lotSize ? `${activeTrade.lotSize}L` : ''}`
                      : `${activeTrade.direction} ${remainingSec}s`}
                  </span>
                  {activeTrade.tradeMode === 'forex' && activeTrade.stopLoss && activeTrade.takeProfit && (
                    <span className="hidden sm:inline text-[11px] text-slate-400">
                      SL {formatPrice(activeTrade.stopLoss, decimals)} · TP {formatPrice(activeTrade.takeProfit, decimals)}
                    </span>
                  )}
                  <span
                    className={
                      isTie
                        ? 'text-amber-400 font-bold'
                        : isLiveProfit
                          ? 'text-emerald-400 font-bold'
                          : 'text-red-400 font-bold'
                    }
                  >
                    {(() => {
                      if (isTie) return 'AT ENTRY $0.00';
                      if (activeTrade.tradeMode === 'forex' && currentPrice > 0) {
                        const lot =
                          (() => {
                            try {
                              const raw = Number(localStorage.getItem('ab_bot_fx_lot_size'));
                              if (Number.isFinite(raw) && raw >= 0.01 && raw <= 50) return raw;
                            } catch {
                              // ignore
                            }
                            return activeTrade.lotSize ?? 0.01;
                          })();
                        const g = computeForexTradeGuide({
                          symbol: activeTrade.symbol,
                          direction: activeTrade.direction,
                          entryPrice: activeTrade.entryPrice,
                          currentPrice,
                          lotSize: lot,
                        });
                        if (g) {
                          const s = g.liveUsd > 0 ? '+' : g.liveUsd < 0 ? '-' : '';
                          return `${isLiveProfit ? 'PROFIT' : 'LOSS'} ${s}$${Math.abs(g.liveUsd).toFixed(2)}`;
                        }
                      }
                      const estUsd = isLiveProfit
                        ? activeTrade.stake * activeTrade.payoutRate
                        : -activeTrade.stake;
                      return `${isLiveProfit ? 'IN PROFIT' : 'IN LOSS'} ${formatSignedCurrency(estUsd)}`;
                    })()}
                  </span>
                  <button
                    type="button"
                    onClick={() => onManualSettle(activeTrade.id, 'PROFIT')}
                    className="px-1.5 sm:px-2 py-0.5 sm:py-1 text-[10px] sm:text-[11px] font-bold bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 rounded cursor-pointer whitespace-nowrap"
                  >
                    {t(lang, 'markProfit')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onManualSettle(activeTrade.id, 'LOSS')}
                    className="px-1.5 sm:px-2 py-0.5 sm:py-1 text-[10px] sm:text-[11px] font-bold bg-red-600/20 hover:bg-red-600/35 text-red-300 border border-red-500/40 rounded cursor-pointer whitespace-nowrap"
                  >
                    {t(lang, 'markLoss')}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Mode Toggle Row: side-by-side 50/50 on mobile, inline on desktop */}
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              data-testid="otc-only-mode-btn"
              onClick={onToggleOtcOnly}
              disabled={licensedScope === 'FOREX' || licensedScope === 'OTC'}
              aria-pressed={otcOnlyMode}
              title={
                licensedScope === 'FOREX'
                  ? 'Locked — Forex-only license key'
                  : licensedScope === 'OTC'
                    ? 'Active — Quotex OTC-only license key'
                    : 'Scan and display strictly Quotex OTC markets only'
              }
              className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 min-h-[28px] sm:min-h-[34px] text-[10px] sm:text-[11px] font-bold rounded-[4px] transition-all whitespace-nowrap ${
                licensedScope === 'FOREX'
                  ? 'cyber-btn-metal opacity-45 cursor-not-allowed'
                  : licensedScope === 'OTC'
                    ? 'cyber-btn-amber cursor-default'
                    : otcOnlyMode
                      ? 'cyber-btn-amber cursor-pointer'
                      : 'cyber-btn-metal cursor-pointer'
              }`}
            >
              {licensedScope === 'FOREX' ? (
                <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              ) : (
                <Layers className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              )}
              <span className={lang === 'ur' ? 'urdu-text leading-none' : ''}>
                {otcOnlyMode ? t(lang, 'otcOnlyOn') : t(lang, 'otcOnlyOff')}
              </span>
            </button>

            {onToggleForexOnly && (
              <button
                type="button"
                data-testid="forex-only-mode-btn"
                onClick={onToggleForexOnly}
                disabled={licensedScope === 'OTC' || licensedScope === 'FOREX'}
                aria-pressed={forexOnlyMode}
                title={
                  licensedScope === 'OTC'
                    ? 'Locked — Quotex OTC-only license key'
                    : licensedScope === 'FOREX'
                      ? 'Active — Forex-only license key'
                      : 'Scan and display complete live Forex markets only'
                }
                className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 min-h-[28px] sm:min-h-[34px] text-[10px] sm:text-[11px] font-bold rounded-[4px] transition-all whitespace-nowrap ${
                  licensedScope === 'OTC'
                    ? 'cyber-btn-metal opacity-45 cursor-not-allowed'
                    : licensedScope === 'FOREX'
                      ? 'cyber-btn-green cursor-default'
                      : forexOnlyMode
                        ? 'cyber-btn-green cursor-pointer'
                        : 'cyber-btn-metal cursor-pointer'
                }`}
              >
                {licensedScope === 'OTC' ? (
                  <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                ) : (
                  <TrendingUp className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                )}
                <span className={lang === 'ur' ? 'urdu-text leading-none' : ''}>
                  {forexOnlyMode ? t(lang, 'forexOnlyOn') : t(lang, 'forexOnlyOff')}
                </span>
              </button>
            )}
          </div>

          {/* Compact Utility Row: all 6 buttons on ONE single row on mobile */}
          <div className="flex items-center gap-1 sm:gap-1.5">
            {onTogglePcWindow && (
              <button
                type="button"
                data-testid="pc-window-toggle"
                onClick={onTogglePcWindow}
                aria-pressed={pcWindowMode}
                title="Display full PC Window controls across mobile & desktop"
                className={`inline-flex items-center justify-center gap-1 px-2 min-h-[34px] text-[11px] font-bold rounded-[4px] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  pcWindowMode
                    ? 'cyber-btn-cyan'
                    : 'cyber-btn-metal'
                }`}
              >
                <Monitor className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="sm:hidden">PC</span>
                <span className={`hidden sm:inline ${lang === 'ur' ? 'urdu-text' : ''}`}>
                  {pcWindowMode ? t(lang, 'pcWindowOn') : t(lang, 'pcWindowOff')}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleSoundAlerts}
              aria-pressed={soundAlerts}
              aria-label={soundAlerts ? 'Horn and vibration alerts ON' : 'Horn and vibration alerts OFF'}
              title="Sound horn + mobile vibration alert for Get Ready and Confirmed trades"
              className={`inline-flex items-center justify-center gap-1 px-1.5 sm:px-2 min-h-[28px] sm:min-h-[34px] text-[10px] sm:text-[11px] font-bold rounded-[4px] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                soundAlerts
                  ? 'cyber-btn-cyan'
                  : 'cyber-btn-metal'
              }`}
            >
              {soundAlerts ? <Bell className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> : <BellOff className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}
              <span className="hidden xl:inline">
                {lang === 'ur'
                  ? soundAlerts
                    ? 'ہارن آن'
                    : 'ہارن آف'
                  : soundAlerts
                    ? 'Alert ON'
                    : 'Alert OFF'}
              </span>
            </button>

            <button
              type="button"
              data-testid="top-voice-toggle"
              onClick={onToggleVoiceAlerts}
              aria-pressed={voiceAlerts}
              aria-label={voiceAlerts ? 'Trade Voice Announcements ON' : 'Trade Voice Announcements OFF'}
              title="Speak pair name, direction, WIN/LOSS result, and Let's Start Next Trade"
              className={`inline-flex items-center justify-center gap-1 px-1.5 sm:px-2 min-h-[28px] sm:min-h-[34px] text-[10px] sm:text-[11px] font-bold rounded-[4px] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                voiceAlerts
                  ? 'cyber-btn-green'
                  : 'cyber-btn-metal'
              }`}
            >
              {voiceAlerts ? <Volume2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> : <VolumeX className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}
              <span className="hidden xl:inline">
                {lang === 'ur'
                  ? voiceAlerts
                    ? 'وائس آن'
                    : 'وائس آف'
                  : voiceAlerts
                    ? 'Voice ON'
                    : 'Voice OFF'}
              </span>
            </button>

            {onToggleTradeMusic && (
              <button
                type="button"
                data-testid="top-music-toggle"
                onClick={onToggleTradeMusic}
                aria-pressed={tradeMusicEnabled}
                aria-label={tradeMusicEnabled ? 'Turn trade music off' : 'Turn trade music on'}
                title={
                  lang === 'ur'
                    ? tradeMusicEnabled
                      ? 'ٹریڈ میوزک آن (کال کے بعد چلے گا، بند پر رکے گا)'
                      : 'ٹریڈ میوزک آف'
                    : tradeMusicEnabled
                      ? 'Trade Music ON (starts after voice call, stops when trade ends)'
                      : 'Trade Music OFF'
                }
                className={`inline-flex items-center justify-center gap-1 px-1.5 sm:px-2 min-h-[28px] sm:min-h-[34px] text-[10px] sm:text-[11px] font-bold rounded-[4px] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  tradeMusicEnabled ? 'cyber-btn-cyan' : 'cyber-btn-metal'
                }`}
              >
                <Music className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span className="hidden xl:inline">
                  {lang === 'ur'
                    ? tradeMusicEnabled
                      ? 'میوزک'
                      : 'میوٹ'
                    : tradeMusicEnabled
                      ? 'Music ON'
                      : 'Music OFF'}
                </span>
              </button>
            )}

            {onEnableLockScreenAlerts && (
              <button
                type="button"
                data-testid="lockscreen-alert-btn"
                onClick={onEnableLockScreenAlerts}
                title={
                  notifPermission === 'granted'
                    ? wakeLockActive
                      ? 'Lock-Screen Alerts & Wake Lock ON'
                      : 'Lock-Screen Alerts ON'
                    : 'Enable mobile lock-screen notifications & screen wake lock'
                }
                className={`inline-flex items-center justify-center gap-1 px-1.5 sm:px-2 min-h-[28px] sm:min-h-[34px] text-[10px] sm:text-[11px] font-bold rounded-[4px] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  notifPermission === 'granted'
                    ? 'cyber-btn-green'
                    : notifPermission === 'denied'
                      ? 'cyber-btn-red'
                      : 'cyber-btn-amber'
                }`}
              >
                <Smartphone className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="hidden xl:inline">
                  {notifPermission === 'granted'
                    ? lang === 'ur'
                      ? 'لاک الرٹ آن'
                      : 'Lock Alert ON'
                    : notifPermission === 'denied'
                      ? lang === 'ur'
                        ? 'الرٹ بلاک'
                        : 'Blocked'
                      : notifPermission === 'unsupported'
                        ? lang === 'ur'
                          ? 'PWA انسٹال'
                          : 'Install PWA'
                        : lang === 'ur'
                          ? 'لاک الرٹ آن کریں'
                          : 'Enable Lock Alert'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleAutoScan}
              aria-pressed={autoScan}
              className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1 px-1.5 sm:px-2 min-h-[28px] sm:min-h-[34px] text-[10px] sm:text-[11px] font-bold rounded-[4px] transition-all cursor-pointer whitespace-nowrap ${
                autoScan
                  ? 'cyber-btn-green'
                  : 'cyber-btn-metal'
              }`}
            >
              <Power className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="sm:hidden">{autoScan ? 'Auto' : 'Paused'}</span>
              <span className="hidden sm:inline">{autoScan ? t(lang, 'autoScanOn') : t(lang, 'autoScanOff')}</span>
            </button>

            <button
              type="button"
              onClick={onScanNow}
              disabled={isScanning}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 px-2 sm:px-2.5 min-h-[28px] sm:min-h-[34px] text-[10px] sm:text-[11px] font-bold cyber-btn-cyan disabled:opacity-50 rounded-[4px] transition-all cursor-pointer whitespace-nowrap"
            >
              {isScanning ? (
                <RefreshCw className="w-3 h-3 sm:w-3.5 sm:h-3.5 animate-spin shrink-0" />
              ) : (
                <ScanLine className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              )}
              <span className="sm:hidden">{isScanning ? '...' : 'Scan'}</span>
              <span className="hidden sm:inline">{isScanning ? t(lang, 'scanningBtn') : t(lang, 'scanNowBtn')}</span>
            </button>

            <button
              type="button"
              onClick={onLaunchFloatBar}
              title="Float compact AB Bot bar on top of your Quotex window"
              className="inline-flex items-center justify-center gap-1 px-1.5 sm:px-2.5 min-h-[28px] sm:min-h-[34px] text-[10px] sm:text-[11px] font-bold cyber-btn-metal rounded-[4px] transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <PictureInPicture2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="hidden sm:inline">{t(lang, 'floatOverQuotex')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Inline AI Explanation Strip (only when signal or error exists) */}
      {scanError && (
        <div
          role="alert"
          className="px-4 py-2 border-t border-red-900/60 bg-red-950/35 text-xs text-red-200 flex items-center gap-2 break-words"
        >
          <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
          <span>{scanError}</span>
        </div>
      )}

      {/* Always-Visible Top Live AI Pair Signals Strip (shows OTC/Forex signals right at the top on mobile — no scrolling!) */}
      {radarItems && radarItems.length > 0 && onSelectRecommendedPair && (() => {
        const rankedTop = [...radarItems]
          .filter((item) => !item.isClosed && (!item.marketStatus || item.marketStatus.isOpen))
          .sort((a, b) => {
            const score = (p: PairRadarItem) =>
              p.confirmed && p.direction !== 'SKIP'
                ? 300 + p.confidence
                : p.upcomingStatus === 'INCOMING'
                  ? 150 + p.confidence
                  : p.confidence;
            return score(b) - score(a);
          })
          .slice(0, 10);
        if (rankedTop.length === 0) return null;
        return (
          <div
            data-testid="top-live-pair-strip"
            aria-label="Top live AI pair signals"
            className="px-2 sm:px-4 py-1.5 border-t border-slate-800/80 bg-[#070d16]/90 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
          >
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-950/70 border border-cyan-500/40 text-[9px] sm:text-[10px] font-mono font-bold text-cyan-200 whitespace-nowrap shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {forexOnlyMode ? 'AI FOREX' : otcOnlyMode ? 'AI OTC' : 'AI LIVE'}
            </span>
            {rankedTop.map((item) => {
              const isSelected = item.symbol === symbol;
              const isConfirmedUp = item.confirmed && item.direction === 'UP';
              const isConfirmedDown = item.confirmed && item.direction === 'DOWN';
              const isSoon = !item.confirmed && item.upcomingStatus === 'INCOMING';
              return (
                <button
                  key={item.symbol}
                  type="button"
                  onClick={() => onSelectRecommendedPair(item.symbol)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[9.5px] sm:text-[10.5px] font-mono font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    isConfirmedUp
                      ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-200 hover:bg-emerald-900/70'
                      : isConfirmedDown
                        ? 'bg-rose-950/60 border-rose-500/60 text-rose-200 hover:bg-rose-900/70'
                        : isSoon
                          ? 'bg-sky-950/50 border-sky-500/50 text-sky-200 hover:bg-sky-900/60'
                          : isSelected
                            ? 'bg-blue-600/20 border-blue-500/60 text-slate-100'
                            : 'bg-[#0f172a] border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  <span>{item.displayName}</span>
                  <span
                    className={
                      isConfirmedUp
                        ? 'text-emerald-400'
                        : isConfirmedDown
                          ? 'text-rose-400'
                          : isSoon
                            ? 'text-sky-300'
                            : 'text-slate-400'
                    }
                  >
                    {isConfirmedUp
                      ? `▲ ${item.confidence}%`
                      : isConfirmedDown
                        ? `▼ ${item.confidence}%`
                        : isSoon
                          ? `SOON ${item.checksPassed}/${item.totalChecks}`
                          : 'WAIT'}
                  </span>
                </button>
              );
            })}
          </div>
        );
      })()}

      {isMarketClosed && (() => {
        const openNow = (otherPairAlerts ?? [])
          .filter((p) => !p.isClosed && (!p.marketStatus || p.marketStatus.isOpen))
          .slice(0, 4);
        return (
          <div
            data-testid="top-market-closed-strip"
            role="status"
            dir={lang === 'ur' ? 'rtl' : 'ltr'}
            className={`px-2.5 sm:px-4 py-1.5 sm:py-2 border-t border-amber-500/45 bg-amber-950/35 text-[10.5px] sm:text-xs text-amber-100 flex flex-col gap-1.5 ${
              lang === 'ur' ? 'urdu-text' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-amber-300">
                {lang === 'ur'
                  ? 'مارکیٹ بند ہے — کوئی سگنل نہیں دیا جا رہا'
                  : 'Market is Closed — No trade signals issued'}
              </span>
              {marketStatus && (
                <span className="text-amber-200/90">
                  {lang === 'ur' ? marketStatus.reasonUr : marketStatus.reasonEn}
                </span>
              )}
            </div>
            {openNow.length > 0 && onSelectRecommendedPair && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold text-emerald-300">
                  {lang === 'ur' ? 'ابھی کھلی ٹریڈز:' : 'Live Open Pairs:'}
                </span>
                {openNow.map((item) => (
                  <button
                    key={item.symbol}
                    type="button"
                    onClick={() => onSelectRecommendedPair(item.symbol)}
                    className="px-2 py-0.5 rounded border border-emerald-500/45 bg-emerald-950/45 hover:bg-emerald-900/60 text-emerald-200 text-[10px] font-mono font-bold cursor-pointer whitespace-nowrap"
                  >
                    {item.displayName} {item.direction === 'UP' ? `▲ ${item.confidence}%` : item.direction === 'DOWN' ? `▼ ${item.confidence}%` : 'LIVE'}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {!isMarketClosed && signal && !scanError && (
        <div className="px-3 sm:px-4 py-2 border-t border-slate-800/90 bg-[#0B0F17]/75 space-y-2 text-xs">
          {showWrongTradeBanner && (
            <div className="flex items-center justify-between gap-2">
              <div
                data-testid="wrong-trade-risk-badge"
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-red-500/50 bg-red-950/50 text-red-200 font-semibold text-xs ${
                  lang === 'ur' ? 'urdu-text' : ''
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <span>
                  {lang === 'ur'
                    ? `غلط ٹریڈ (${activeWrongRiskPct}% رسک) — نہ لگائیں`
                    : `WRONG TRADE (${activeWrongRiskPct}% RISK) — DO NOT ENTER`}
                </span>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 max-w-3xl">
              {cyclePhase === 'LOCKED' && lockedCall ? (
                <>
                  {lockedCall.reasonUr && (
                    <p dir="rtl" className="urdu-text text-slate-100">
                      {lockedCall.reasonUr}
                    </p>
                  )}
                  <p className="text-slate-300">{lockedCall.reasonEn}</p>
                </>
              ) : (
                <>
                  {signal.summaryUr && (
                    <p dir="rtl" className="urdu-text text-slate-100">
                      {signal.summaryUr}
                    </p>
                  )}
                  <p className="text-slate-400">{signal.summaryEn}</p>
                </>
              )}
              {(activeNextCandleUr || activeNextCandleEn) && (
                <p
                  data-testid="candlestick-book-forecast"
                  dir={lang === 'ur' ? 'rtl' : 'ltr'}
                  className={`text-[11px] text-sky-300 ${lang === 'ur' ? 'urdu-text' : ''}`}
                >
                  {lang === 'ur'
                    ? activeNextCandleUr ?? activeNextCandleEn
                    : activeNextCandleEn ?? activeNextCandleUr}
                </p>
              )}
              {activeTradeSetup && (
                <div
                  data-testid="trade-setup-levels"
                  className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 text-[11px] font-mono tabular-nums text-slate-300"
                >
                  {livePattern?.newsDriven && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 font-sans font-bold text-[10px]">
                      {lang === 'ur' ? 'نیوز ٹریڈ' : 'NEWS TRADE'}
                    </span>
                  )}
                  <span>
                    <strong className="text-slate-100">Entry:</strong>{' '}
                    {formatPrice(activeTradeSetup.entryPrice, decimals)}
                  </span>
                  <span className="text-red-300">
                    <strong>SL:</strong> {formatPrice(activeTradeSetup.stopLoss, decimals)}
                    {cyclePhase !== 'LOCKED' && livePattern?.tradePlan ? ` (-${livePattern.tradePlan.slPips}p)` : ''}
                  </span>
                  <span className="text-emerald-300">
                    <strong>TP1:</strong> {formatPrice(activeTradeSetup.takeProfit1, decimals)}
                    {cyclePhase !== 'LOCKED' && livePattern?.tradePlan ? ` (+${livePattern.tradePlan.tp1Pips}p)` : ''}
                  </span>
                  <span className="text-emerald-400">
                    <strong>TP2:</strong> {formatPrice(activeTradeSetup.takeProfit2, decimals)}
                    {cyclePhase !== 'LOCKED' && livePattern?.tradePlan ? ` (+${livePattern.tradePlan.tp2Pips}p)` : ''}
                  </span>
                  {cyclePhase !== 'LOCKED' && livePattern?.tradePlan && (
                    <span className="text-cyan-300">
                      <strong>TP3:</strong> {formatPrice(livePattern.tradePlan.tp3Price, decimals)} (+{livePattern.tradePlan.tp3Pips}p)
                    </span>
                  )}
                  <span className="text-sky-300 font-semibold">
                    R:R {activeTradeSetup.riskRewardRatio}
                  </span>
                  {cyclePhase !== 'LOCKED' && livePattern?.tradePlan && (
                    <span className="text-amber-200 font-semibold">
                      {lang === 'ur'
                        ? `سیف مارجن: ${livePattern.tradePlan.safeMarginPct}% · لاٹ ${livePattern.tradePlan.recommendedLotSize.toFixed(2)} · کلوز: ${livePattern.tradePlan.endTimePkt}`
                        : `Safe Margin: ${livePattern.tradePlan.safeMarginPct}% · Lot ${livePattern.tradePlan.recommendedLotSize.toFixed(2)} · END: ${livePattern.tradePlan.endTimePkt}`}
                    </span>
                  )}
                  {forexOnlyMode && livePattern?.forexHoldPlan && (
                    <>
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/50 text-cyan-200 font-bold text-[10px] whitespace-nowrap">
                        {lang === 'ur'
                          ? livePattern.forexHoldPlan.holdLabelUr
                          : livePattern.forexHoldPlan.holdLabelEn}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${
                          livePattern.forexHoldPlan.oneMinuteConfirm.status === 'READY'
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                            : livePattern.forexHoldPlan.oneMinuteConfirm.status === 'OVEREXTENDED'
                              ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                              : 'bg-slate-800 border-slate-600 text-slate-300'
                        }`}
                      >
                        1m: {livePattern.forexHoldPlan.oneMinuteConfirm.status}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
            {signal.experienceNote && (
              <div className="text-[11px] text-slate-400 max-w-xs">
                <span className="text-slate-200 font-semibold">Experience: </span>
                {signal.experienceNote}
              </div>
            )}
          </div>
          {(signal.macroCycle1mEn || mtfMatrix?.macroCycle1mEn) && (
            <p
              data-testid="top-macro-1m-line"
              dir={lang === 'ur' ? 'rtl' : 'ltr'}
              className={`text-[11px] text-cyan-200/90 font-mono ${lang === 'ur' ? 'urdu-text font-sans' : ''}`}
            >
              {lang === 'ur'
                ? signal.macroCycle1mUr ?? mtfMatrix?.macroCycle1mUr ?? signal.macroCycle1mEn
                : signal.macroCycle1mEn ?? mtfMatrix?.macroCycle1mEn}
            </p>
          )}
          {!otcOnlyMode && (signal.newsAnalysisEn || marketIntelligence?.analystVerdictEn || activeNewsTarget) && (
            <div
              data-testid="top-news-brain-line"
              dir={lang === 'ur' ? 'rtl' : 'ltr'}
              className={`text-[11px] text-amber-200/90 flex flex-wrap items-center gap-1.5 ${lang === 'ur' ? 'urdu-text' : ''}`}
            >
              <span className="font-bold text-amber-300">
                {lang === 'ur' ? 'نیوز برین:' : 'News Brain:'}
              </span>
              {activeNewsTarget && (
                <span
                  data-testid="news-target-badge"
                  className={`inline-flex items-center px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ${
                    activeNewsTarget.mode === 'LIVE_TARGET'
                      ? activeNewsTarget.direction === 'UP'
                        ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-200'
                        : 'border-red-500/50 bg-red-950/60 text-red-200'
                      : activeNewsTarget.mode === 'PRE_RELEASE_FREEZE'
                        ? 'border-amber-500/50 bg-amber-950/60 text-amber-200'
                        : 'border-sky-500/45 bg-sky-950/50 text-sky-200'
                  }`}
                >
                  {newsRuleTag ? `${newsRuleTag} · ` : ''}
                  {activeNewsTarget.mode === 'LIVE_TARGET'
                    ? `LIVE NEWS ${activeNewsTarget.direction}`
                    : activeNewsTarget.mode === 'PRE_RELEASE_FREEZE'
                      ? `WAIT RELEASE · FCST ${activeNewsTarget.direction}`
                      : `FORECAST ${activeNewsTarget.direction} (WAIT)`}
                </span>
              )}
              <span>
                {lang === 'ur'
                  ? activeNewsTarget?.headlineUr ??
                    signal.newsAnalysisUr ??
                    marketIntelligence?.analystVerdictUr ??
                    signal.newsAnalysisEn ??
                    marketIntelligence?.analystVerdictEn
                  : activeNewsTarget?.headlineEn ??
                    signal.newsAnalysisEn ??
                    marketIntelligence?.analystVerdictEn}
              </span>
            </div>
          )}
          {!isMarketClosed && (activeTargetWindow || activeExitRule) && (
            <div
              data-testid="target-exit-forecast"
              dir={lang === 'ur' ? 'rtl' : 'ltr'}
              className={`pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-300 ${
                lang === 'ur' ? 'urdu-text' : ''
              }`}
            >
              <span className="text-slate-200 font-semibold">
                {lang === 'ur' ? `دورانیہ: ${activeDurationLabelUr}` : `Duration: ${activeDurationLabel}`}
              </span>
              {activeTargetWindow && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-sky-300">{activeTargetWindow}</span>
                </>
              )}
              {activeExitRule && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-emerald-300 font-semibold">{activeExitRule}</span>
                </>
              )}
            </div>
          )}
          {mtfMatrix && mtfMatrix.snapshots.length > 0 && (
            <div
              data-testid="top-mtf-strip"
              className="pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums"
            >
              <span className="text-slate-400 font-semibold">
                {lang === 'ur' ? 'ملٹی TF سکین:' : 'MTF Scan:'}
              </span>
              {mtfMatrix.snapshots.map((snap) => (
                <span
                  key={snap.timeframe}
                  className={
                    snap.bias === 'UP'
                      ? 'text-emerald-400 font-semibold'
                      : snap.bias === 'DOWN'
                        ? 'text-red-400 font-semibold'
                        : 'text-slate-400'
                  }
                >
                  {snap.label} {snap.bias === 'UP' ? '▲' : snap.bias === 'DOWN' ? '▼' : '—'}
                </span>
              ))}
              <span
                className={
                  mtfMatrix.alignedDirection === 'UP'
                    ? 'text-emerald-300 font-bold'
                    : mtfMatrix.alignedDirection === 'DOWN'
                      ? 'text-red-300 font-bold'
                      : 'text-amber-300 font-semibold'
                }
              >
                {mtfMatrix.alignedDirection === 'CONFLICT'
                  ? `CONFLICT (${mtfMatrix.alignmentScore}%)`
                  : `${mtfMatrix.alignedDirection} ${mtfMatrix.alignmentScore}%`}
              </span>
            </div>
          )}
        </div>
      )}

      {!isMarketClosed && !signal && !scanError && (tradeCycle.locked || tradeCycle.pending || livePattern || tradeCycle.phase === 'NEXT_READY') && (
        <div className="px-2 sm:px-4 py-1 sm:py-2 border-t border-slate-800/80 bg-[#0B0F17]/65 space-y-1 sm:space-y-1.5 text-xs">
          {/* Compact top line on mobile: Risk shield + Details toggle */}
          {(showWrongTradeBanner || cyclePhase === 'WAITING' || cyclePhase === 'NEXT_READY') && (
            <div className="flex items-center justify-between gap-1.5 sm:gap-2">
              {showWrongTradeBanner ? (
                <div
                  data-testid="wrong-trade-risk-badge"
                  dir={lang === 'ur' ? 'rtl' : 'ltr'}
                  className={`inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-md border border-red-500/45 bg-red-950/45 text-red-200 font-semibold text-[9.5px] sm:text-xs min-w-0 leading-tight ${
                    lang === 'ur' ? 'urdu-text' : ''
                  }`}
                >
                  <AlertTriangle className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-red-400 shrink-0" />
                  <span className="truncate">
                    {lang === 'ur'
                      ? `غلط / رسکی (${activeWrongRiskPct}% رسک) — انتظار کریں`
                      : `RISKY (${activeWrongRiskPct}% LOSS RISK) — WAIT`}
                  </span>
                </div>
              ) : (
                <span className="text-[10px] text-slate-400 truncate md:hidden">
                  {lang === 'ur' ? 'بوٹ تفصیل اور 5-TF میٹرکس' : 'Bot rationale & MTF matrix'}
                </span>
              )}

              {(cyclePhase === 'WAITING' || cyclePhase === 'NEXT_READY') && (
                <button
                  type="button"
                  data-testid="mobile-details-toggle"
                  aria-expanded={mobileDetailsOpen}
                  onClick={() => setMobileDetailsOpen((v) => !v)}
                  className="md:hidden inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-700 bg-slate-900 text-[9.5px] font-semibold text-slate-300 cursor-pointer whitespace-nowrap shrink-0 leading-tight"
                >
                  <span>{lang === 'ur' ? (mobileDetailsOpen ? 'کم' : 'تفصیل') : mobileDetailsOpen ? 'Hide' : 'Details'}</span>
                  {mobileDetailsOpen ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />}
                </button>
              )}
            </div>
          )}

          <div
            className={`${
              cyclePhase === 'PRE_ALERT' ||
              cyclePhase === 'GET_READY' ||
              cyclePhase === 'LOCKED' ||
              mobileDetailsOpen
                ? 'block'
                : 'hidden md:block'
            } space-y-1.5`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <p
                  dir={lang === 'ur' ? 'rtl' : 'ltr'}
                  className={`text-slate-300 ${lang === 'ur' ? 'urdu-text' : ''}`}
                >
                  {tradeCycle.phase === 'PRE_ALERT' && tradeCycle.preAlert
                    ? lang === 'ur'
                      ? `نیکسٹ ٹریڈ الرٹ: ~${cycleRemainingSec} سیکنڈ میں ${tradeCycle.preAlert.direction === 'UP' ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} ٹریڈ آنے والی ہے — کوٹیکس پر پیئر کھول لیں۔`
                      : `Early Alert: ${tradeCycle.preAlert.direction} trade forming in ~${cycleRemainingSec}s — prepare this pair on Quotex.`
                    : tradeCycle.phase === 'GET_READY' && tradeCycle.pending
                      ? lang === 'ur'
                        ? `تیار ہو جائیں! ${tradeCycle.pending.direction === 'UP' ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} کا سیٹ اپ بن رہا ہے — 2 سیکنڈ ڈبل چیک کے بعد کنفرم سگنل لاک ہو گا۔`
                        : `Get ready! ${tradeCycle.pending.direction} setup detected — double-checking for 2s before locking entry.`
                      : tradeCycle.phase === 'LOCKED' && tradeCycle.locked
                        ? lang === 'ur'
                          ? tradeCycle.locked.reasonUr
                          : tradeCycle.locked.reasonEn
                        : tradeCycle.phase === 'NEXT_READY'
                          ? lang === 'ur'
                            ? 'ٹریڈ مکمل ہو گئی ہے — اگلی کینڈل پر نئی کنفرم ٹریڈ شروع کرنے کے لیے تیار رہیں۔'
                            : 'Trade cycle completed — get ready for the next confirmed candle trade.'
                          : lang === 'ur'
                            ? livePattern?.reasonUr
                            : livePattern?.reasonEn}
                </p>
                {forexOnlyMode && tradeCycle.phase === 'LOCKED' && tradeCycle.locked && livePattern && (
                  <p
                    data-testid="top-live-ai-follow"
                    dir={lang === 'ur' ? 'rtl' : 'ltr'}
                    className={`text-[11px] font-medium flex flex-wrap items-center gap-1.5 ${
                      livePattern.direction !== 'SKIP' && livePattern.direction !== tradeCycle.locked.direction
                        ? 'text-rose-300'
                        : 'text-cyan-300'
                    } ${lang === 'ur' ? 'urdu-text' : ''}`}
                  >
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse shrink-0" />
                    <strong className="font-mono">
                      {lang === 'ur' ? 'لائیو مارکیٹ AI:' : 'LIVE AI:'}{' '}
                      {livePattern.confirmed && livePattern.direction === 'UP'
                        ? '▲ UP'
                        : livePattern.confirmed && livePattern.direction === 'DOWN'
                          ? '▼ DOWN'
                          : '• WAIT'}
                    </strong>
                    <span>
                      {lang === 'ur' ? livePattern.reasonUr : livePattern.reasonEn}
                    </span>
                  </p>
                )}
                {(activeNextCandleUr || activeNextCandleEn) && tradeCycle.phase !== 'NEXT_READY' && (
                  <p
                    data-testid="candlestick-book-forecast"
                    dir={lang === 'ur' ? 'rtl' : 'ltr'}
                    className={`text-[11px] text-sky-300 ${lang === 'ur' ? 'urdu-text' : ''}`}
                  >
                    {lang === 'ur'
                      ? activeNextCandleUr ?? activeNextCandleEn
                      : activeNextCandleEn ?? activeNextCandleUr}
                  </p>
                )}
                {activeTradeSetup && (
                  <div
                    data-testid="trade-setup-levels"
                    className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 text-[11px] font-mono tabular-nums text-slate-300"
                  >
                    {livePattern?.newsDriven && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 font-sans font-bold text-[10px]">
                        {lang === 'ur' ? 'نیوز ٹریڈ' : 'NEWS TRADE'}
                      </span>
                    )}
                    <span>
                      <strong className="text-slate-100">Entry:</strong>{' '}
                      {formatPrice(activeTradeSetup.entryPrice, decimals)}
                    </span>
                    <span className="text-red-300">
                      <strong>SL:</strong> {formatPrice(activeTradeSetup.stopLoss, decimals)}
                      {livePattern?.tradePlan ? ` (-${livePattern.tradePlan.slPips}p)` : ''}
                    </span>
                    <span className="text-emerald-300">
                      <strong>TP1:</strong> {formatPrice(activeTradeSetup.takeProfit1, decimals)}
                      {livePattern?.tradePlan ? ` (+${livePattern.tradePlan.tp1Pips}p)` : ''}
                    </span>
                    <span className="text-emerald-400">
                      <strong>TP2:</strong> {formatPrice(activeTradeSetup.takeProfit2, decimals)}
                      {livePattern?.tradePlan ? ` (+${livePattern.tradePlan.tp2Pips}p)` : ''}
                    </span>
                    {livePattern?.tradePlan && (
                      <span className="text-cyan-300">
                        <strong>TP3:</strong> {formatPrice(livePattern.tradePlan.tp3Price, decimals)} (+{livePattern.tradePlan.tp3Pips}p)
                      </span>
                    )}
                    <span className="text-sky-300 font-semibold">
                      R:R {activeTradeSetup.riskRewardRatio}
                    </span>
                    {livePattern?.tradePlan && (
                      <span className="text-amber-200 font-semibold">
                        {lang === 'ur'
                          ? `سیف مارجن: ${livePattern.tradePlan.safeMarginPct}% · لاٹ ${livePattern.tradePlan.recommendedLotSize.toFixed(2)} · کلوز: ${livePattern.tradePlan.endTimePkt}`
                          : `Safe Margin: ${livePattern.tradePlan.safeMarginPct}% · Lot ${livePattern.tradePlan.recommendedLotSize.toFixed(2)} · END: ${livePattern.tradePlan.endTimePkt}`}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <span
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`text-[11px] text-slate-400 ${lang === 'ur' ? 'urdu-text' : ''}`}
              >
                {tradeCycle.phase === 'LOCKED' && tradeCycle.locked
                  ? lang === 'ur'
                    ? tradeCycle.locked.experienceNoteUr
                    : tradeCycle.locked.experienceNoteEn
                  : livePattern?.bookBrain && !livePattern.bookBrain.veto
                    ? lang === 'ur'
                      ? livePattern.bookBrain.summaryUr
                      : livePattern.bookBrain.summaryEn
                    : lang === 'ur'
                      ? livePattern?.experienceNoteUr
                      : livePattern?.experienceNoteEn}
              </span>
            </div>

            {(mtfMatrix?.macroCycle1mEn ?? livePattern?.macroCycle1mEn) && (
              <p
                data-testid="top-macro-1m-line"
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`text-[11px] text-cyan-200/90 font-mono ${lang === 'ur' ? 'urdu-text font-sans' : ''}`}
              >
                {lang === 'ur'
                  ? mtfMatrix?.macroCycle1mUr ?? livePattern?.macroCycle1mUr ?? mtfMatrix?.macroCycle1mEn
                  : mtfMatrix?.macroCycle1mEn ?? livePattern?.macroCycle1mEn}
              </p>
            )}

            {!otcOnlyMode && ((marketIntelligence ?? livePattern?.marketIntelligence)?.analystVerdictEn || activeNewsTarget) && (
              <div
                data-testid="top-news-brain-line"
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`text-[11px] text-amber-200/90 flex flex-wrap items-center gap-1.5 ${lang === 'ur' ? 'urdu-text' : ''}`}
              >
                <span className="font-bold text-amber-300">
                  {lang === 'ur' ? 'نیوز برین:' : 'News Brain:'}
                </span>
                {activeNewsTarget && (
                  <span
                    data-testid="news-target-badge"
                    className={`inline-flex items-center px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ${
                      activeNewsTarget.mode === 'LIVE_TARGET'
                        ? activeNewsTarget.direction === 'UP'
                          ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-200'
                          : 'border-red-500/50 bg-red-950/60 text-red-200'
                        : activeNewsTarget.mode === 'PRE_RELEASE_FREEZE'
                          ? 'border-amber-500/50 bg-amber-950/60 text-amber-200'
                          : 'border-sky-500/45 bg-sky-950/50 text-sky-200'
                    }`}
                  >
                    {newsRuleTag ? `${newsRuleTag} · ` : ''}
                    {activeNewsTarget.mode === 'LIVE_TARGET'
                      ? `LIVE NEWS ${activeNewsTarget.direction}`
                      : activeNewsTarget.mode === 'PRE_RELEASE_FREEZE'
                        ? `WAIT RELEASE · FCST ${activeNewsTarget.direction}`
                        : `FORECAST ${activeNewsTarget.direction} (WAIT)`}
                  </span>
                )}
                <span>
                  {lang === 'ur'
                    ? activeNewsTarget?.headlineUr ??
                      (marketIntelligence ?? livePattern?.marketIntelligence)?.analystVerdictUr ??
                      (marketIntelligence ?? livePattern?.marketIntelligence)?.analystVerdictEn
                    : activeNewsTarget?.headlineEn ??
                      (marketIntelligence ?? livePattern?.marketIntelligence)?.analystVerdictEn}
                </span>
              </div>
            )}

            {!isMarketClosed && (activeTargetWindow || activeExitRule) && (
              <div
                data-testid="target-exit-forecast"
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-300 ${
                  lang === 'ur' ? 'urdu-text' : ''
                }`}
              >
                <span className="text-slate-200 font-semibold">
                  {lang === 'ur' ? `دورانیہ: ${activeDurationLabelUr}` : `Duration: ${activeDurationLabel}`}
                </span>
                {activeTargetWindow && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-sky-300">{activeTargetWindow}</span>
                  </>
                )}
                {activeExitRule && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-emerald-300 font-semibold">{activeExitRule}</span>
                  </>
                )}
              </div>
            )}

            {mtfMatrix && mtfMatrix.snapshots.length > 0 && (
              <div
                data-testid="top-mtf-strip"
                className="pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums"
              >
                <span className="text-slate-400 font-semibold">
                  {lang === 'ur'
                    ? `${mtfMatrix.snapshots.length}-TF سکین:`
                    : `${mtfMatrix.snapshots.length}-TF Scan:`}
                </span>
                {mtfMatrix.snapshots.map((snap) => (
                  <span
                    key={snap.timeframe}
                    className={
                      snap.bias === 'UP'
                        ? 'text-emerald-400 font-semibold'
                        : snap.bias === 'DOWN'
                          ? 'text-red-400 font-semibold'
                          : 'text-slate-400'
                    }
                  >
                    {snap.label} {snap.bias === 'UP' ? '▲' : snap.bias === 'DOWN' ? '▼' : '—'}
                  </span>
                ))}
                <span
                  className={
                    mtfMatrix.alignedDirection === 'UP'
                      ? 'text-emerald-300 font-bold'
                      : mtfMatrix.alignedDirection === 'DOWN'
                        ? 'text-red-300 font-bold'
                        : 'text-amber-300 font-semibold'
                  }
                >
                  {mtfMatrix.alignedDirection === 'CONFLICT'
                    ? `CONFLICT (${mtfMatrix.alignmentScore}%)`
                    : `${mtfMatrix.alignedDirection} ${mtfMatrix.alignmentScore}%`}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Below-Signal Strip: Calm single-row queue hidden during single-focus trade lock */}
      {!hasActiveCycleFocus && !hasOpenTradeLock && openOtherPairAlerts.length > 0 && onSelectRecommendedPair && !scanError && (
        <div
          data-testid="other-pairs-alert-strip"
          dir={lang === 'ur' ? 'rtl' : 'ltr'}
          className={`${
            pcWindowMode ? 'flex overflow-x-auto sm:flex-wrap' : 'hidden sm:flex sm:flex-wrap'
          } px-2 sm:px-4 py-1 sm:py-2 border-t border-slate-800/80 bg-[#080C14]/85 items-center gap-1.5 sm:gap-2 text-[10px] sm:text-xs ${
            lang === 'ur' ? 'urdu-text' : ''
          }`}
        >
          <span className="text-[9.5px] sm:text-[11px] font-semibold text-slate-400 shrink-0 whitespace-nowrap">
            {forexOnlyMode
              ? lang === 'ur'
                ? 'دیگر فوریکس:'
                : 'Forex Alerts:'
              : lang === 'ur'
                ? 'دیگر OTC:'
                : 'OTC Alerts:'}
          </span>
          {openOtherPairAlerts.map((item) => {
            const isReady = item.confirmed && item.direction !== 'SKIP';
            const isUp = item.direction === 'UP';
            const isDown = item.direction === 'DOWN';
            return (
              <button
                key={item.symbol}
                type="button"
                onClick={() => onSelectRecommendedPair(item.symbol)}
                className={`inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded sm:rounded-md border text-[9.5px] sm:text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 leading-tight ${
                  isReady
                    ? isUp
                      ? 'border-emerald-500/50 bg-emerald-950/50 hover:bg-emerald-900/60 text-emerald-200'
                      : 'border-red-500/50 bg-red-950/50 hover:bg-red-900/60 text-red-200'
                    : 'border-sky-500/45 bg-sky-950/40 hover:bg-sky-900/50 text-sky-200'
                }`}
              >
                <span>{item.displayName}</span>
                <span className="font-mono">
                  {isReady
                    ? `${isUp ? '▲ UP' : '▼ DOWN'} ${item.confidence}%`
                    : lang === 'ur'
                      ? `تیار ${item.checksPassed}/${item.totalChecks}`
                      : `SOON ${item.checksPassed}/${item.totalChecks}`}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Live Strategy, 41-Book MBBS Brain & 12-Filter Transparency Panel */}
      {livePattern && (
        <FilterTransparencyPanel
          livePattern={livePattern}
          otcOnlyMode={otcOnlyMode}
          lang={lang}
          defaultOpen={false}
          forexEngineProfile={forexEngineProfile}
          onChangeForexEngineProfile={onChangeForexEngineProfile}
        />
      )}

      {/* Optional Non-Destructive AI Pro Filters (Signal Intelligence) */}
      <AiProFiltersPanel
        symbol={symbol}
        decimals={decimals}
        timeframe={timeframe}
        expirySeconds={expirySeconds}
        livePattern={livePattern}
        signal={signal}
        candles={candles}
        currentPrice={currentPrice}
        nowMs={nowMs}
        otcOnlyMode={otcOnlyMode}
        marketIntelligence={marketIntelligence}
        multiHorizon={multiHorizon}
        lang={lang}
        defaultOpen={false}
      />
    </section>
  );
};
