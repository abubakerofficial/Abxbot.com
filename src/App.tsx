import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ClipboardList,
  Globe,
  MonitorUp,
} from 'lucide-react';
import { FloatingOverlayHUD } from './components/FloatingOverlayHUD';
import { LiveScannerView } from './components/LiveScannerView';
import { QuotexOverlayView } from './components/QuotexOverlayView';
import { TopBotBar } from './components/TopBotBar';
import { TradeJournalView } from './components/TradeJournalView';
import { getAssetBySymbol } from './data/assets';
import type {
  AISignal,
  ActiveView,
  Candle,
  Language,
  Timeframe,
  TradeDirection,
  TradeRecord,
} from './types/trading';
import { t } from './utils/i18n';
import {
  computeJournalStats,
  computeTechnicalSummary,
  evaluateTradeOutcome,
  formatSignedCurrency,
} from './utils/indicators';
import {
  buildPipWidgetModel,
  playConfirmedEntryAlert,
  playCycleSettledAlert,
  playGetReadyHornAlert,
  playSignalSoundAndVoice,
  renderPipWidgetCanvas,
  unlockAlertAudio,
} from './utils/pipWidget';
import {
  evaluateLivePattern,
  formatExpiryLabel,
  type PriceTick,
} from './utils/patternEngine';
import {
  advanceTradeCycle,
  createInitialTradeCycle,
  lockGeminiSignalCycle,
  startNewTradeCycle,
  type LockedTradeCall,
  type PendingTradeSetup,
  type TradeCycleState,
} from './utils/tradeCycle';
import { parseSafeJsonText } from './utils/imagePrep';
import { fetchMarketCandlesData } from './utils/marketFeed';
import { scanQuotexWatchlist, type PairRadarItem } from './utils/pairRadar';

const STORAGE_TRADES_KEY = 'ab_bot_trades_v2';
const STORAGE_LANG_KEY = 'ab_bot_lang_v1';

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
  const now = Date.now();
  return [
    {
      id: 'seed-1',
      asset: 'EUR/USD',
      symbol: 'EURUSDT',
      timeframe: '1m',
      direction: 'UP',
      stake: 50,
      payoutRate: 0.89,
      entryPrice: 1.0836,
      exitPrice: 1.0844,
      entryTime: now - 1000 * 60 * 14,
      expirySeconds: 60,
      expiryTime: now - 1000 * 60 * 13,
      outcome: 'PROFIT',
      profitLoss: 44.5,
      patternName: 'Bullish Engulfing',
      confidence: 86,
      sourceMode: 'live-chart',
    },
    {
      id: 'seed-2',
      asset: 'BTC/USD',
      symbol: 'BTCUSDT',
      timeframe: '1m',
      direction: 'DOWN',
      stake: 50,
      payoutRate: 0.91,
      entryPrice: 94380.0,
      exitPrice: 94290.0,
      entryTime: now - 1000 * 60 * 9,
      expirySeconds: 60,
      expiryTime: now - 1000 * 60 * 8,
      outcome: 'PROFIT',
      profitLoss: 45.5,
      patternName: 'Shooting Star / Bearish Pin Bar',
      confidence: 82,
      sourceMode: 'live-chart',
    },
    {
      id: 'seed-3',
      asset: 'GBP/USD',
      symbol: 'GBPUSDT',
      timeframe: '5m',
      direction: 'UP',
      stake: 25,
      payoutRate: 0.87,
      entryPrice: 1.2722,
      exitPrice: 1.2714,
      entryTime: now - 1000 * 60 * 4,
      expirySeconds: 300,
      expiryTime: now - 1000 * 60 * 1,
      outcome: 'LOSS',
      profitLoss: -25.0,
      patternName: 'EMA Pullback Continuation',
      confidence: 71,
      sourceMode: 'quotex-vision',
    },
  ];
}

function loadSavedTrades(): TradeRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_TRADES_KEY);
    if (!raw) return createInitialSeedTrades();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : createInitialSeedTrades();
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

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('desk');
  const [lang, setLang] = useState<Language>(loadSavedLang);
  const [selectedSymbol, setSelectedSymbol] = useState<string>('EURUSDT');
  const [timeframe, setTimeframe] = useState<Timeframe>('1m');
  const [expirySeconds, setExpirySeconds] = useState<number>(60);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [htfCandles, setHtfCandles] = useState<Candle[]>([]);
  const [radarItems, setRadarItems] = useState<PairRadarItem[]>([]);
  const [priceTicks, setPriceTicks] = useState<PriceTick[]>([]);
  const [feedSource, setFeedSource] = useState<'live' | 'simulated'>('live');
  const [isLoadingCandles, setIsLoadingCandles] = useState(true);

  const [trades, setTrades] = useState<TradeRecord[]>(loadSavedTrades);
  const [autoScan, setAutoScan] = useState(true);
  const [autoHunt, setAutoHunt] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('ab_bot_auto_hunt_v1');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [autoHuntNotice, setAutoHuntNotice] = useState<string | null>(null);
  const lastAutoHuntAtRef = useRef<number>(0);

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
  const [soundAlerts, setSoundAlerts] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('ab_bot_sound_alerts_v1');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [pipActive, setPipActive] = useState(false);
  const [pipNotice, setPipNotice] = useState<string | null>(null);
  const [pipStream, setPipStream] = useState<MediaStream | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [cycleExperience, setCycleExperience] = useState<TradeRecord[]>([]);
  const [tradeCycle, setTradeCycle] = useState<TradeCycleState>(() =>
    createInitialTradeCycle('EUR/USD', 60)
  );
  const pipWindowRef = useRef<Window | null>(null);
  const pipCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const pipStreamRef = useRef<MediaStream | null>(null);

  const asset = useMemo(() => getAssetBySymbol(selectedSymbol), [selectedSymbol]);
  const technical = useMemo(() => computeTechnicalSummary(candles), [candles]);
  const htfTechnical = useMemo(
    () => (htfCandles.length >= 10 ? computeTechnicalSummary(htfCandles) : null),
    [htfCandles]
  );
  const htfTrend = htfTechnical?.trend ?? technical.trend;
  const stats = useMemo(() => computeJournalStats(trades), [trades]);
  const experienceTrades = useMemo(
    () => [...trades, ...cycleExperience].slice(0, 30),
    [trades, cycleExperience]
  );
  const livePattern = useMemo(
    () =>
      evaluateLivePattern(
        technical,
        asset.displayName,
        timeframe,
        experienceTrades,
        expirySeconds,
        priceTicks,
        candles,
        htfTrend
      ),
    [
      technical,
      asset.displayName,
      timeframe,
      experienceTrades,
      expirySeconds,
      priceTicks,
      candles,
      htfTrend,
    ]
  );

  const activeTrade = useMemo(
    () => trades.find((tr) => tr.outcome === 'ACTIVE' && tr.symbol === selectedSymbol) ?? null,
    [trades, selectedSymbol]
  );

  const lastSettledTrade = useMemo(
    () => trades.find((tr) => tr.outcome === 'PROFIT' || tr.outcome === 'LOSS') ?? null,
    [trades]
  );

  const recommendedRadarItem = useMemo(
    () =>
      radarItems.find(
        (item) => item.confirmed && item.symbol !== selectedSymbol && item.direction !== 'SKIP'
      ) ?? null,
    [radarItems, selectedSymbol]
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

  useEffect(() => {
    try {
      localStorage.setItem('ab_bot_auto_hunt_v1', autoHunt ? '1' : '0');
    } catch {
      // ignore
    }
  }, [autoHunt]);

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
    setSoundAlerts((prev) => {
      const next = !prev;
      if (next) {
        unlockAlertAudio();
        playCycleSettledAlert('PROFIT', true);
      }
      return next;
    });
  }, []);

  const handleToggleVoiceAlerts = useCallback(() => {
    setVoiceAlerts((prev) => {
      const next = !prev;
      if (next) {
        unlockAlertAudio();
        playCycleSettledAlert('PROFIT', soundAlerts, asset.displayName, lang, true);
      }
      return next;
    });
  }, [soundAlerts, asset.displayName, lang]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const recordPriceTick = useCallback((latestCandles: Candle[]) => {
    const lastClose = latestCandles[latestCandles.length - 1]?.close;
    if (typeof lastClose !== 'number' || lastClose <= 0) return;
    setPriceTicks((prev) => [...prev.slice(-19), { timeMs: Date.now(), price: lastClose }]);
  }, []);

  const fetchCandles = useCallback(
    async (sym: string, tf: Timeframe, showSpinner: boolean) => {
      if (showSpinner) setIsLoadingCandles(true);
      try {
        const resp = await fetch(
          `/api/market/candles?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(tf)}&limit=80`,
          { credentials: 'same-origin' }
        );
        if (resp.ok) {
          const parsed = parseSafeJsonText<{
            source: 'live' | 'simulated';
            candles: Candle[];
          }>(await resp.text(), resp.status);
          if (parsed.ok && Array.isArray(parsed.data.candles) && parsed.data.candles.length > 0) {
            setCandles(parsed.data.candles);
            setFeedSource(parsed.data.source);
            recordPriceTick(parsed.data.candles);
            return;
          }
        }
        // Direct browser fallback (ensures live Binance + OTC charts work on Vercel / static hosts even if /api is unreachable)
        const direct = await fetchMarketCandlesData(sym, tf, 80);
        if (direct.candles.length > 0) {
          setCandles(direct.candles);
          setFeedSource(direct.source);
          recordPriceTick(direct.candles);
        }
      } catch {
        try {
          const direct = await fetchMarketCandlesData(sym, tf, 80);
          if (direct.candles.length > 0) {
            setCandles(direct.candles);
            setFeedSource(direct.source);
            recordPriceTick(direct.candles);
          }
        } catch {
          // keep existing candles
        }
      } finally {
        if (showSpinner) setIsLoadingCandles(false);
      }
    },
    [recordPriceTick]
  );

  useEffect(() => {
    setPriceTicks([]);
    fetchCandles(selectedSymbol, timeframe, true);
    const pollMs = expirySeconds <= 30 ? 1800 : 3500;
    const intervalId = window.setInterval(() => {
      if (autoScan) {
        fetchCandles(selectedSymbol, timeframe, false);
      }
    }, pollMs);
    return () => window.clearInterval(intervalId);
  }, [selectedSymbol, timeframe, expirySeconds, autoScan, fetchCandles]);

  // Automatic 1H Higher-Timeframe (Elder Triple Screen) background scan for the active pair
  useEffect(() => {
    let cancelled = false;
    const loadHtf = async () => {
      if (timeframe === '1h') {
        setHtfCandles([]);
        return;
      }
      try {
        const res = await fetchMarketCandlesData(selectedSymbol, '1h', 48);
        if (!cancelled && res.candles.length > 0) {
          setHtfCandles(res.candles);
        }
      } catch {
        // ignore transient HTF errors
      }
    };
    loadHtf();
    const id = window.setInterval(() => {
      if (autoScan) loadHtf();
    }, 30000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [selectedSymbol, timeframe, autoScan]);

  // Automatic Multi-Pair Live Quotex Radar (scans 18 Forex, OTC, Crypto & Gold pairs every 10s while WAITING)
  const isWaitingForSetup = tradeCycle.phase === 'WAITING' && !activeTrade;
  useEffect(() => {
    if (!autoScan || activeView === 'journal') return;
    let cancelled = false;
    const runRadar = async () => {
      const items = await scanQuotexWatchlist(timeframe, expirySeconds, experienceTrades);
      if (!cancelled && items.length > 0) {
        setRadarItems(items);
      }
    };
    runRadar();
    const pollMs = isWaitingForSetup ? 10000 : 18000;
    const id = window.setInterval(runRadar, pollMs);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [autoScan, activeView, timeframe, expirySeconds, experienceTrades, isWaitingForSetup]);

  // Auto-Hunt: when current chart is stuck on WAIT/choppy, auto-switch to a confirmed Book-Brain setup within seconds
  useEffect(() => {
    if (!autoScan || !autoHunt || activeView === 'journal') return;
    if (activeTrade || tradeCycle.phase !== 'WAITING') return;
    if (livePattern?.confirmed && livePattern.direction !== 'SKIP') return;
    if (!recommendedRadarItem) return;

    const waitedLongEnough = nowMs - tradeCycle.waitStartedAt >= 4500;
    const cooldownPassed = nowMs - lastAutoHuntAtRef.current >= 12000;
    if (!waitedLongEnough || !cooldownPassed) return;

    lastAutoHuntAtRef.current = nowMs;
    const target = recommendedRadarItem;
    setAutoHuntNotice(
      lang === 'ur'
        ? `خودکار گراف ہنٹ: ${target.displayName} پر کنفرم ${target.direction === 'UP' ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} (${target.confidence}%) ٹریڈ مل گئی — گراف کھل گیا`
        : `Auto-Hunted ${target.displayName} (${target.direction} · ${target.confidence}%) — switched chart automatically`
    );
    setLiveSignal(null);
    setLiveScanError(null);
    setSelectedSymbol(target.symbol);
  }, [
    autoScan,
    autoHunt,
    activeView,
    activeTrade,
    tradeCycle.phase,
    tradeCycle.waitStartedAt,
    livePattern,
    recommendedRadarItem,
    nowMs,
    lang,
  ]);

  useEffect(() => {
    if (!autoHuntNotice) return;
    const timer = window.setTimeout(() => setAutoHuntNotice(null), 9000);
    return () => window.clearTimeout(timer);
  }, [autoHuntNotice]);

  // Auto-settle active trades on expiry + announce WIN / LOSS with asset name
  useEffect(() => {
    if (technical.currentPrice <= 0) return;
    let settledTradeOutcome: 'PROFIT' | 'LOSS' | 'TIE' | null = null;
    let settledAssetName = asset.displayName;
    setTrades((prev) => {
      let changed = false;
      const updated = prev.map((tr) => {
        if (tr.outcome === 'ACTIVE' && tr.symbol === selectedSymbol && nowMs >= tr.expiryTime) {
          changed = true;
          const settled = evaluateTradeOutcome(
            tr.direction,
            tr.entryPrice,
            technical.currentPrice,
            tr.stake,
            tr.payoutRate
          );
          settledTradeOutcome = settled.outcome;
          settledAssetName = tr.asset;
          return {
            ...tr,
            exitPrice: technical.currentPrice,
            outcome: settled.outcome,
            profitLoss: settled.profitLoss,
          };
        }
        return tr;
      });
      return changed ? updated : prev;
    });
    if (settledTradeOutcome) {
      playCycleSettledAlert(settledTradeOutcome, soundAlerts, settledAssetName, lang, voiceAlerts);
    }
  }, [nowMs, technical.currentPrice, selectedSymbol, asset.displayName, soundAlerts, lang, voiceAlerts]);

  // Advance the disciplined WAIT -> GET_READY (2s horn + verify) -> LOCKED COUNTDOWN -> NEXT_READY cycle
  useEffect(() => {
    const latestCandleTime = candles[candles.length - 1]?.time ?? 0;
    let newlySettledRecord: TradeRecord | null = null;
    let settledOutcome: 'PROFIT' | 'LOSS' | 'TIE' | null = null;
    let enteredReadySetup: PendingTradeSetup | null = null;
    let lockedTradeCall: LockedTradeCall | null = null;

    setTradeCycle((prev) => {
      const result = advanceTradeCycle({
        state: prev,
        asset: asset.displayName,
        expirySeconds,
        currentPrice: technical.currentPrice,
        latestCandleTime,
        livePattern,
        nowMs,
      });

      if (result.enteredGetReady) {
        enteredReadySetup = result.enteredGetReady;
      }

      if (result.newlyLocked) {
        lockedTradeCall = result.newlyLocked;
      }

      if (result.newlySettled) {
        settledOutcome = result.newlySettled.outcome;
      }

      if (result.newlySettled && result.newlySettled.outcome !== 'TIE') {
        newlySettledRecord = {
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
      }

      return result.nextState;
    });

    if (enteredReadySetup) {
      const setup: PendingTradeSetup = enteredReadySetup;
      playGetReadyHornAlert(setup.direction, asset.displayName, lang, soundAlerts, voiceAlerts);
    }
    if (lockedTradeCall) {
      const call: LockedTradeCall = lockedTradeCall;
      playConfirmedEntryAlert(
        call.direction,
        call.asset,
        call.confidence,
        lang,
        soundAlerts || pipActive,
        voiceAlerts,
        formatExpiryLabel(call.expirySeconds)
      );
    }
    if (settledOutcome) {
      playCycleSettledAlert(settledOutcome, soundAlerts, asset.displayName, lang, voiceAlerts);
    }
    if (newlySettledRecord) {
      const rec = newlySettledRecord;
      setCycleExperience((prev) => [rec, ...prev].slice(0, 20));
    }
  }, [
    nowMs,
    asset.displayName,
    asset.symbol,
    asset.payout,
    expirySeconds,
    technical.currentPrice,
    candles,
    livePattern,
    timeframe,
    soundAlerts,
    voiceAlerts,
    pipActive,
    lang,
  ]);

  const handleStartNewTradeCycle = useCallback(() => {
    setTradeCycle((prev) => startNewTradeCycle(prev, Date.now()));
  }, []);

  const handleScanLiveChart = useCallback(async () => {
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
        tradeSetup: livePattern.tradeSetup,
      };
    };

    try {
      const resp = await fetch('/api/analyze', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          asset: asset.displayName,
          timeframe,
          selectedExpiry: formatExpiryLabel(expirySeconds),
          htfTrend,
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
          setTradeCycle((prev) =>
            lockGeminiSignalCycle(
              prev,
              localSignal,
              technical.currentPrice,
              expirySeconds,
              latestCandleTime,
              Date.now()
            )
          );
          return;
        }
        throw new Error(parsed.ok ? parsed.data.error || 'AI scan failed.' : parsed.error);
      }
      const nextSignal = parsed.data as AISignal;
      setLiveSignal(nextSignal);
      const latestCandleTime = candles[candles.length - 1]?.time ?? 0;
      setTradeCycle((prev) =>
        lockGeminiSignalCycle(
          prev,
          nextSignal,
          technical.currentPrice,
          expirySeconds,
          latestCandleTime,
          Date.now()
        )
      );
      if (voiceAlerts || pipActive) {
        playSignalSoundAndVoice(nextSignal, lang, voiceAlerts);
      }
    } catch (err) {
      const localSignal = buildClientBrainSignal();
      if (localSignal) {
        setLiveSignal(localSignal);
      } else {
        setLiveScanError(err instanceof Error ? err.message : 'Unable to complete AI scan.');
      }
    } finally {
      setIsScanningLive(false);
    }
  }, [
    candles,
    asset.displayName,
    timeframe,
    expirySeconds,
    htfTrend,
    livePattern,
    technical,
    trades,
    voiceAlerts,
    pipActive,
    lang,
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
            selectedExpiry: formatExpiryLabel(expirySeconds),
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
    [timeframe, trades, voiceAlerts, pipActive, lang]
  );

  const handlePlaceTrade = useCallback(
    (direction: TradeDirection, stake: number, expirySeconds: number) => {
      if (technical.currentPrice <= 0) return;
      const now = Date.now();
      const pattern =
        liveSignal?.patternDetected ?? technical.patterns[0]?.name ?? 'Price Action Setup';

      const newTrade: TradeRecord = {
        id: `tr-${now}-${Math.random().toString(36).slice(2, 6)}`,
        asset: asset.displayName,
        symbol: asset.symbol,
        timeframe,
        direction,
        stake,
        payoutRate: asset.payout,
        entryPrice: technical.currentPrice,
        entryTime: now,
        expirySeconds,
        expiryTime: now + expirySeconds * 1000,
        outcome: 'ACTIVE',
        profitLoss: 0,
        patternName: pattern,
        confidence: liveSignal?.confidence ?? 80,
        sourceMode: 'live-chart',
      };
      setTrades((prev) => [newTrade, ...prev]);
    },
    [technical, liveSignal, asset, timeframe]
  );

  const handleManualSettle = useCallback(
    (tradeId: string, outcome: 'PROFIT' | 'LOSS') => {
      let targetAsset = asset.displayName;
      setTrades((prev) =>
        prev.map((tr) => {
          if (tr.id !== tradeId) return tr;
          targetAsset = tr.asset;
          const pnl =
            outcome === 'PROFIT'
              ? Number((tr.stake * tr.payoutRate).toFixed(2))
              : Number((-tr.stake).toFixed(2));
          return {
            ...tr,
            outcome,
            profitLoss: pnl,
            exitPrice: tr.exitPrice ?? technical.currentPrice,
          };
        })
      );
      playCycleSettledAlert(outcome, soundAlerts, targetAsset, lang, voiceAlerts);
    },
    [technical.currentPrice, asset.displayName, soundAlerts, lang, voiceAlerts]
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
        entryPrice: technical.currentPrice || asset.basePrice,
        exitPrice: technical.currentPrice || asset.basePrice,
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
    [asset, timeframe, technical.currentPrice]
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
      if (verdictEl) {
        verdictEl.textContent = sig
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
    [asset.displayName, stats.winRate, lang]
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
      currentPrice: technical.currentPrice,
      decimals: asset.decimals,
      signal: activeDisplaySignal,
      livePattern,
      tradeCycle,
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
    asset.displayName,
    asset.decimals,
    timeframe,
    technical.currentPrice,
    activeDisplaySignal,
    livePattern,
    tradeCycle,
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
      const ok = await launchMobileVideoPip(targetVideoEl);
      if (ok) return;

      if (!window.documentPictureInPicture) {
        setFloatingHudOpen(true);
        setPipNotice(
          lang === 'ur'
            ? 'اگر اس فریم میں موبائل PiP بلاک ہے تو اوپر "مکمل ایپ براؤزر میں کھولیں" دبائیں یا Android Split-Screen میں اوپر AB Bot اور نیچے quotex.com/en چلائیں۔'
            : 'If floating PiP is blocked in this preview frame, tap "Open Full App in Browser" or use Split-Screen with AB Bot on top and quotex.com/en below.'
        );
        return;
      }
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
      icon: <MonitorUp className="w-4 h-4" />,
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
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Sidebar Navigation (240px, strictly 3 focused items — no Book Library tab) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[240px] shrink-0 border-r border-slate-800/90 bg-[#0D121D]">
        <div className="h-14 px-5 flex items-center border-b border-slate-800/90">
          <button
            type="button"
            onClick={() => setActiveView('desk')}
            className="text-left cursor-pointer focus:outline-none"
          >
            <div className="text-base font-extrabold font-display tracking-tight text-slate-100 whitespace-nowrap">
              {t(lang, 'brandName')}
            </div>
            <div className="text-[11px] text-slate-400 leading-none mt-0.5">
              {t(lang, 'brandByline')}
            </div>
          </button>
        </div>

        <nav aria-label="Primary workspace navigation" className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-slate-800/90 text-slate-100'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
                }`}
              >
                <span className={active ? 'text-blue-400' : 'text-slate-500'}>
                  {item.icon}
                </span>
                <span>{item.label}</span>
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
        {/* Clean Single-Row Top Header */}
        <header className="h-14 sticky top-0 z-30 flex items-center justify-between gap-4 px-4 sm:px-6 border-b border-slate-800/90 bg-[#0B0F17]/95 backdrop-blur-sm">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="font-bold font-display text-slate-100 whitespace-nowrap shrink-0">
              AB Bot by Abubakar
            </span>
            <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
              /
            </span>
            <span className="text-slate-400 truncate hidden sm:inline">
              {currentViewLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'en' ? 'ur' : 'en'))}
              aria-label="Switch language between English and Urdu"
              className="lg:hidden px-2.5 py-1.5 text-xs font-semibold text-slate-300 border border-slate-700 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {lang === 'en' ? 'اردو' : 'EN'}
            </button>

            <button
              type="button"
              onClick={() => setActiveView(activeView === 'quotex' ? 'desk' : 'quotex')}
              className="px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {activeView === 'quotex' ? t(lang, 'navDesk') : t(lang, 'navQuotex')}
            </button>
          </div>
        </header>

        {/* Main Workspace: Compact AB Bot Top Bar -> Trading Area Below */}
        <main className="flex-1 px-4 sm:px-6 py-4 pb-20 lg:pb-8 max-w-[1440px] w-full mx-auto space-y-4">
          {activeView !== 'journal' && (
            <TopBotBar
              assetName={asset.displayName}
              decimals={asset.decimals}
              expirySeconds={expirySeconds}
              onSelectExpiry={setExpirySeconds}
              signal={activeDisplaySignal}
              livePattern={livePattern}
              tradeCycle={tradeCycle}
              onStartNewTrade={handleStartNewTradeCycle}
              isScanning={activeScanning}
              scanError={activeDisplayError}
              autoScan={autoScan}
              onToggleAutoScan={() => setAutoScan((v) => !v)}
              autoHunt={autoHunt}
              onToggleAutoHunt={() => setAutoHunt((v) => !v)}
              autoHuntNotice={autoHuntNotice}
              soundAlerts={soundAlerts}
              onToggleSoundAlerts={handleToggleSoundAlerts}
              voiceAlerts={voiceAlerts}
              onToggleVoiceAlerts={handleToggleVoiceAlerts}
              onScanNow={handleScanLiveChart}
              activeTrade={activeTrade}
              lastSettledTrade={lastSettledTrade}
              currentPrice={technical.currentPrice}
              nowMs={nowMs}
              onManualSettle={handleManualSettle}
              onLaunchFloatBar={() => handleLaunchFloatBar(false)}
              recommendedPair={recommendedRadarItem}
              onSelectRecommendedPair={setSelectedSymbol}
              lang={lang}
            />
          )}

          {activeView === 'desk' && (
            <LiveScannerView
              asset={asset}
              onSelectAsset={setSelectedSymbol}
              timeframe={timeframe}
              onSelectTimeframe={setTimeframe}
              expirySeconds={expirySeconds}
              onSelectExpiry={setExpirySeconds}
              candles={candles}
              htfTrend={htfTrend}
              radarItems={radarItems}
              livePattern={livePattern}
              feedSource={feedSource}
              isLoadingCandles={isLoadingCandles}
              technical={technical}
              trades={trades}
              activeTrade={activeTrade}
              lastSettledTrade={lastSettledTrade}
              nowMs={nowMs}
              onPlaceTrade={handlePlaceTrade}
              onManualSettle={handleManualSettle}
              lang={lang}
            />
          )}

          {activeView === 'quotex' && (
            <QuotexOverlayView
              selectedAssetName={asset.displayName}
              selectedSymbol={selectedSymbol}
              onSelectAsset={setSelectedSymbol}
              timeframe={timeframe}
              onSelectTimeframe={setTimeframe}
              expirySeconds={expirySeconds}
              onSelectExpiry={setExpirySeconds}
              currentPrice={technical.currentPrice}
              decimals={asset.decimals}
              nowMs={nowMs}
              visionSignal={visionSignal}
              liveSignal={liveSignal}
              livePattern={livePattern}
              tradeCycle={tradeCycle}
              onStartNewTrade={handleStartNewTradeCycle}
              visionError={visionScanError ?? liveScanError}
              isScanningVision={isScanningVision}
              isScanningLive={isScanningLive}
              autoScan={autoScan}
              onToggleAutoScan={() => setAutoScan((v) => !v)}
              onScanLiveNow={handleScanLiveChart}
              voiceAlerts={voiceAlerts}
              onToggleVoiceAlerts={handleToggleVoiceAlerts}
              pipActive={pipActive}
              pipNotice={pipNotice}
              pipStream={pipStream}
              onAnalyzeImage={handleAnalyzeVisionImage}
              onLaunchFloatBar={handleLaunchFloatBar}
              onOpenDesk={() => setActiveView('desk')}
              onLogExternalOutcome={handleLogExternalOutcome}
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

      {/* Slim 3-Tab Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-[52px] grid grid-cols-3 border-t border-slate-800 bg-[#0D121D]/95 backdrop-blur-sm"
      >
        {navItems.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                active ? 'text-blue-400' : 'text-slate-400'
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
          activeTrade={activeTrade}
          lastSettledTrade={lastSettledTrade}
          currentPrice={technical.currentPrice}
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
    </div>
  );
}
