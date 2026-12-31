import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  Camera,
  Clock,
  ExternalLink,
  Laptop,
  Lock,
  Monitor,
  PictureInPicture2,
  Play,
  Power,
  RefreshCw,
  ScanLine,
  Smartphone,
  StopCircle,
  SwitchCamera,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ASSET_CATEGORIES, QUOTEX_ASSETS } from '../data/assets';
import type { AISignal, Language, Timeframe, TradeDirection } from '../types/trading';
import { t } from '../utils/i18n';
import { compressImageBlobToJpeg } from '../utils/imagePrep';
import { formatPrice } from '../utils/indicators';
import {
  formatExpiryLabel,
  formatExpiryLabelUr,
  type LivePatternReadout,
} from '../utils/patternEngine';
import { detectQuotexConnectMode } from '../utils/pipWidget';
import { requestScreenWakeLock } from '../utils/backgroundWorker';
import { isForexSymbol, isOtcSymbol, type MarketFilterMode, type PairRadarItem } from '../utils/pairRadar';
import { formatCycleHeadline, getCycleRemainingSeconds, type TradeCycleState } from '../utils/tradeCycle';

interface QuotexOverlayViewProps {
  selectedAssetName: string;
  selectedSymbol: string;
  onSelectAsset: (symbol: string) => void;
  timeframe: Timeframe;
  onSelectTimeframe: (tf: Timeframe) => void;
  expirySeconds: number;
  onSelectExpiry: (seconds: number) => void;
  currentPrice: number;
  decimals: number;
  nowMs: number;
  visionSignal: AISignal | null;
  liveSignal: AISignal | null;
  livePattern: LivePatternReadout | null;
  tradeCycle: TradeCycleState;
  radarAlerts?: PairRadarItem[];
  onStartNewTrade: () => void;
  visionError: string | null;
  isScanningVision: boolean;
  isScanningLive: boolean;
  autoScan: boolean;
  onToggleAutoScan: () => void;
  onScanLiveNow: () => void;
  voiceAlerts: boolean;
  onToggleVoiceAlerts: () => void;
  pipActive: boolean;
  pipNotice: string | null;
  pipStream: MediaStream | null;
  onAnalyzeImage: (base64: string, mimeType: string, assetLabel: string) => Promise<void>;
  onLaunchFloatBar: (preferVideoPip?: boolean, targetVideoEl?: HTMLVideoElement | null) => void;
  onOpenDesk: () => void;
  onLogExternalOutcome: (
    direction: TradeDirection,
    outcome: 'PROFIT' | 'LOSS',
    stake: number,
    assetLabel: string,
    pattern: string,
    confidence: number
  ) => void;
  otcOnlyMode: boolean;
  marketFilter?: MarketFilterMode;
  pcWindowMode?: boolean;
  lang: Language;
}

const TIMEFRAMES: Timeframe[] = ['1m', '2m', '5m'];
const MOBILE_EXPIRIES = [
  { label: '5s', seconds: 5 },
  { label: '10s', seconds: 10 },
  { label: '30s', seconds: 30 },
  { label: '1m', seconds: 60 },
  { label: '2m', seconds: 120 },
  { label: '5m', seconds: 300 },
];

function generateSampleQuotexChartDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#131722';
  ctx.fillRect(0, 0, 960, 540);

  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  for (let y = 60; y < 480; y += 60) {
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(860, y);
    ctx.stroke();
  }
  for (let x = 80; x < 860; x += 95) {
    ctx.beginPath();
    ctx.moveTo(x, 40);
    ctx.lineTo(x, 480);
    ctx.stroke();
  }

  ctx.fillStyle = '#1E222D';
  ctx.fillRect(0, 0, 960, 42);
  ctx.fillStyle = '#F8FAFC';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('EUR/USD (OTC)  ·  1m  ·  89% Payout', 20, 26);

  const bars = [
    [1.0862, 1.0866, 1.0856, 1.0858],
    [1.0858, 1.0860, 1.0851, 1.0852],
    [1.0852, 1.0855, 1.0846, 1.0848],
    [1.0848, 1.0851, 1.0841, 1.0842],
    [1.0842, 1.0846, 1.0837, 1.0839],
    [1.0839, 1.0844, 1.0836, 1.0843],
    [1.0843, 1.0847, 1.0838, 1.0839],
    [1.0839, 1.0841, 1.0832, 1.0834],
    [1.0834, 1.0837, 1.0829, 1.0831],
    [1.0831, 1.0834, 1.0824, 1.0826],
    [1.0826, 1.0830, 1.0822, 1.0828],
    [1.0828, 1.0831, 1.0823, 1.0825],
    [1.0825, 1.0828, 1.0821, 1.0823],
    [1.0823, 1.0827, 1.0819, 1.0824],
    [1.0824, 1.0826, 1.0818, 1.0820],
    [1.0820, 1.0829, 1.0818, 1.0828],
    [1.0828, 1.0836, 1.0826, 1.0835],
    [1.0835, 1.0844, 1.0833, 1.0842],
    [1.0842, 1.0846, 1.0837, 1.0839],
    [1.0839, 1.0851, 1.0838, 1.0850],
  ];

  const minP = 1.0815;
  const maxP = 1.0870;
  const toY = (p: number) => 60 + ((maxP - p) / (maxP - minP)) * 400;

  ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
  ctx.fillRect(24, toY(1.0824), 836, toY(1.0817) - toY(1.0824));
  ctx.fillStyle = '#34D399';
  ctx.font = '11px monospace';
  ctx.fillText('KEY SUPPORT 1.0820', 36, toY(1.0819));

  bars.forEach(([o, h, l, c], idx) => {
    const x = 70 + idx * 38;
    const isUp = c >= o;
    const color = isUp ? '#0ECB81' : '#F6465D';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, toY(h));
    ctx.lineTo(x, toY(l));
    ctx.stroke();

    const top = Math.min(toY(o), toY(c));
    const bh = Math.max(4, Math.abs(toY(c) - toY(o)));
    ctx.fillStyle = color;
    ctx.fillRect(x - 10, top, 20, bh);
  });

  ctx.fillStyle = '#94A3B8';
  ctx.font = '12px monospace';
  [1.0865, 1.0855, 1.0845, 1.0835, 1.0825].forEach((p) => {
    ctx.fillText(p.toFixed(5), 872, toY(p) + 4);
  });

  const lastClose = bars[bars.length - 1][3];
  const ly = toY(lastClose);
  ctx.fillStyle = '#0ECB81';
  ctx.fillRect(866, ly - 10, 82, 20);
  ctx.fillStyle = '#0B0F17';
  ctx.font = 'bold 12px monospace';
  ctx.fillText(lastClose.toFixed(5), 872, ly + 4);

  return canvas.toDataURL('image/png');
}

export const QuotexOverlayView: React.FC<QuotexOverlayViewProps> = ({
  selectedAssetName,
  selectedSymbol,
  onSelectAsset,
  timeframe,
  onSelectTimeframe,
  expirySeconds,
  onSelectExpiry,
  currentPrice,
  decimals,
  nowMs,
  visionSignal,
  liveSignal,
  livePattern,
  tradeCycle,
  radarAlerts,
  onStartNewTrade,
  visionError,
  isScanningVision,
  isScanningLive,
  autoScan,
  onToggleAutoScan,
  onScanLiveNow,
  voiceAlerts,
  onToggleVoiceAlerts,
  pipActive,
  pipNotice,
  pipStream,
  onAnalyzeImage,
  onLaunchFloatBar,
  onOpenDesk,
  onLogExternalOutcome,
  otcOnlyMode,
  marketFilter,
  pcWindowMode = false,
  lang,
}) => {
  const effectiveFilter: MarketFilterMode = marketFilter ?? (otcOnlyMode ? 'otc' : 'all');
  const [copiedPairToast, setCopiedPairToast] = useState<string | null>(null);

  const copyPairAndSync = useCallback((pairLabel: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(pairLabel);
      }
      setCopiedPairToast(pairLabel);
      window.setTimeout(() => setCopiedPairToast(null), 2600);
    } catch {
      // ignore clipboard restrictions
    }
  }, []);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pipPreviewVideoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const isEmbeddedPreview = useMemo(() => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  }, []);

  const deviceProfile = useMemo(() => {
    const isCoarsePointer =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(pointer: coarse)').matches);
    const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const hasDisplayMedia = Boolean(
      typeof navigator !== 'undefined' && navigator.mediaDevices?.getDisplayMedia
    );
    const hasDocumentPip = Boolean(
      typeof window !== 'undefined' && 'documentPictureInPicture' in window
    );
    const hasVideoPip = Boolean(
      typeof document !== 'undefined' &&
        ('pictureInPictureEnabled' in document ||
          'webkitSetPresentationMode' in HTMLVideoElement.prototype)
    );
    return detectQuotexConnectMode({
      isCoarsePointer,
      viewportWidth,
      hasDisplayMedia,
      hasDocumentPip,
      hasVideoPip,
    });
  }, []);

  const [connectMode, setConnectMode] = useState<'mobile' | 'desktop'>(
    deviceProfile.recommendedMode
  );
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [streamKind, setStreamKind] = useState<'screen' | 'camera' | null>(null);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);
  const [capturedMime, setCapturedMime] = useState<string>('image/png');
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [autoScanFeed, setAutoScanFeed] = useState(true);
  const [autoScanOnUpload, setAutoScanOnUpload] = useState(true);
  const [quickStake, setQuickStake] = useState(50);
  const [loggedFeedback, setLoggedFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
      videoRef.current.play().catch(() => {});
    }
  }, [stream]);

  // Bind live AB Bot PiP canvas stream onto the visible Mobile Monitor <video> so Android Chrome & iOS Safari PiP activate synchronously inside user tap
  useEffect(() => {
    const el = pipPreviewVideoRef.current;
    if (!el || !pipStream) return;
    if (el.srcObject !== pipStream) {
      el.srcObject = pipStream;
    }
    el.play().catch(() => {});
  }, [pipStream, connectMode]);

  useEffect(() => {
    return () => {
      if (stream) {
        stream.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, [stream]);

  const processAndAnalyzeBlob = useCallback(
    async (blob: Blob) => {
      setCaptureError(null);
      try {
        const prepared = await compressImageBlobToJpeg(blob, 1280, 0.82);
        setCapturedPreview(prepared.dataUrl);
        setCapturedMime(prepared.mimeType);
        if (autoScanOnUpload) {
          await onAnalyzeImage(prepared.base64, prepared.mimeType, selectedAssetName);
        }
      } catch (err) {
        setCaptureError(
          err instanceof Error
            ? err.message
            : 'Could not read image. Please upload a PNG or JPG screenshot.'
        );
      }
    },
    [autoScanOnUpload, onAnalyzeImage, selectedAssetName]
  );

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const blob = items[i].getAsFile();
          if (!blob) continue;
          processAndAnalyzeBlob(blob);
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [processAndAnalyzeBlob]);

  const stopActiveStream = useCallback(() => {
    setStream((prev) => {
      prev?.getTracks().forEach((tr) => tr.stop());
      return null;
    });
    setStreamKind(null);
  }, []);

  const startLiveCamera = async (desiredFacing: 'environment' | 'user' = cameraFacing) => {
    setCaptureError(null);
    stopActiveStream();

    if (!navigator.mediaDevices?.getUserMedia) {
      setCaptureError(
        lang === 'ur'
          ? 'اس براؤزر میں لائیو کیمرہ دستیاب نہیں — نیچے "تصویر کھینچیں" بٹن یا مکمل براؤزر میں کھول کر کوشش کریں۔'
          : 'Live camera stream is unavailable in this browser — use Take Photo or open the app directly in Chrome/Safari.'
      );
      cameraInputRef.current?.click();
      return;
    }

    try {
      let mediaStream: MediaStream;
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: desiredFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch {
        // Fallback to any available camera (e.g. desktop webcam or front phone camera)
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      mediaStream.getVideoTracks()[0]?.addEventListener('ended', () => {
        setStream(null);
        setStreamKind(null);
      });
      setStream(mediaStream);
      setStreamKind('camera');
      setCameraFacing(desiredFacing);
    } catch {
      setCaptureError(
        lang === 'ur'
          ? 'کیمرہ کی اجازت نہیں ملی یا پریویو فریم میں کیمرہ بلاک ہے۔ اوپر "مکمل ایپ براؤزر میں کھولیں" دبائیں یا نیچے "تصویر کھینچیں" استعمال کریں۔'
          : 'Camera permission was denied or blocked inside the preview frame. Tap "Open Full App in Browser" or use "Take Photo" instead.'
      );
    }
  };

  const startScreenCapture = async () => {
    setCaptureError(null);
    stopActiveStream();
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setCaptureError(
        lang === 'ur'
          ? 'موبائل براؤزر لائیو ٹیب شیئر سپورٹ نہیں کرتا۔ اوپر "موبائل فلوٹنگ بوٹ (PiP)" آن کریں یا "لائیو کیمرہ آٹو سکین" استعمال کریں۔'
          : 'Mobile browsers do not support live tab sharing. Use Mobile Floating Bot (PiP) or Live Camera Auto-Scan instead.'
      );
      setConnectMode('mobile');
      return;
    }
    try {
      const mediaStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 10 },
        audio: false,
      });
      mediaStream.getVideoTracks()[0]?.addEventListener('ended', () => {
        setStream(null);
        setStreamKind(null);
      });
      setStream(mediaStream);
      setStreamKind('screen');
    } catch {
      setCaptureError(
        lang === 'ur'
          ? 'کوٹیکس ٹیب شیئر نہیں ہو سکا۔ دوبارہ کوشش کریں یا لائیو کیمرہ / اسکرین شاٹ استعمال کریں۔'
          : 'Could not attach Quotex tab. Try again or use Live Camera / Screenshot scan.'
      );
    }
  };

  const captureVideoAndScan = useCallback(async () => {
    if (videoRef.current && stream) {
      const video = videoRef.current;
      if (video.videoWidth === 0 || video.videoHeight === 0) return;
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1280 / video.videoWidth);
      canvas.width = Math.floor(video.videoWidth * scale);
      canvas.height = Math.floor(video.videoHeight * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      setCapturedPreview(dataUrl);
      setCapturedMime('image/jpeg');
      const base64 = dataUrl.split(',')[1] ?? '';
      if (base64) {
        await onAnalyzeImage(base64, 'image/jpeg', selectedAssetName);
      }
      return;
    }

    if (capturedPreview) {
      const base64 = capturedPreview.split(',')[1] ?? '';
      if (base64) {
        await onAnalyzeImage(base64, capturedMime, selectedAssetName);
      }
    }
  }, [stream, capturedPreview, capturedMime, onAnalyzeImage, selectedAssetName]);

  // Automatic 4s live scan for connected Camera or Screen stream
  useEffect(() => {
    if (!autoScanFeed || !stream) return;
    const id = window.setInterval(() => {
      if (!isScanningVision) {
        captureVideoAndScan();
      }
    }, 4000);
    return () => window.clearInterval(id);
  }, [autoScanFeed, stream, isScanningVision, captureVideoAndScan]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processAndAnalyzeBlob(file);
  };

  const handleQuickLog = (direction: TradeDirection, outcome: 'PROFIT' | 'LOSS') => {
    const refSignal = visionSignal ?? liveSignal;
    onLogExternalOutcome(
      direction,
      outcome,
      quickStake,
      selectedAssetName,
      refSignal?.patternDetected ?? livePattern?.patternName ?? 'Quotex Trade',
      refSignal?.confidence ?? livePattern?.confidence ?? 80
    );
    setLoggedFeedback(
      `${direction} logged as ${outcome} (${outcome === 'PROFIT' ? '+' : '-'}$${quickStake})`
    );
    window.setTimeout(() => setLoggedFeedback(null), 4000);
  };

  const displaySignal = visionSignal ?? liveSignal;
  const activeDirection: 'UP' | 'DOWN' | 'SKIP' | null =
    displaySignal?.signal ?? livePattern?.direction ?? null;

  return (
    <div className="space-y-4">
      {/* Embedded Preview Iframe Helper — lets mobile users open full browser for Camera + PiP */}
      {isEmbeddedPreview && (
        <div className="border border-blue-800/60 rounded-2xl bg-blue-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p
            dir={lang === 'ur' ? 'rtl' : 'ltr'}
            className={`text-xs text-blue-100 leading-relaxed flex-1 min-w-[220px] ${lang === 'ur' ? 'urdu-text' : ''}`}
          >
            {lang === 'ur'
              ? 'آپ ابھی پریویو فریم کے اندر ہیں — موبائل کیمرہ، فلوٹنگ PiP بوٹ اور کوٹیکس کے اوپر مکمل سگنل چلانے کے لیے اسے براہِ راست اپنے موبائل براؤزر (Chrome/Safari) میں کھولیں۔'
              : 'You are viewing inside an embedded preview frame. Open AB Bot directly in Chrome or Safari to unlock full Mobile Camera, Floating PiP, and Screen Auto-Scan.'}
          </p>
          <a
            href={typeof window !== 'undefined' ? window.location.href : '#'}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white rounded-xl whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{t(lang, 'openFullBrowser')}</span>
          </a>
        </div>
      )}

      {/* Honest Quotex OTC Feed Notice */}
      <div
        data-testid="quotex-feed-honesty-banner"
        dir={lang === 'ur' ? 'rtl' : 'ltr'}
        className={`border border-amber-500/45 rounded-2xl bg-amber-950/30 px-4 py-3 text-xs text-amber-100 leading-relaxed ${lang === 'ur' ? 'urdu-text' : ''}`}
      >
        {lang === 'ur'
          ? 'اہم بات: Quotex اپنا لائیو OTC گراف کسی دوسری ویب سائٹ کے اندر iframe یا API میں چلانے کی اجازت نہیں دیتا، اس لیے ایپ کا نارمل OTC چارٹ ریفرنس فیڈ ہوتا ہے (1:1 Quotex نہیں)۔ اصلی لائیو Quotex گراف پر کام کرنے کے لیے نیچے سے Screen Share / Camera یا Floating PiP بوٹ استعمال کریں۔'
          : 'Important: Quotex blocks embedding its private live OTC chart (no public OTC API or iframe allowed), so the desk OTC chart uses a public reference feed — not 1:1 Quotex candles. To read your real live Quotex OTC graph directly, use Screen Share, Camera, or Float Bot Over Quotex below.'}
      </div>

      {/* Mode Switch Header: Mobile Floating Mode vs Desktop Tab Scan */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Quotex connection mode"
          className="inline-flex items-center p-1 bg-[#101726] border border-slate-800 rounded-xl"
        >
          <button
            type="button"
            role="tab"
            aria-selected={connectMode === 'mobile'}
            onClick={() => setConnectMode('mobile')}
            className={`inline-flex items-center gap-1.5 px-3.5 min-h-[40px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              connectMode === 'mobile'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>{t(lang, 'mobileModeLabel')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={connectMode === 'desktop'}
            onClick={() => setConnectMode('desktop')}
            className={`inline-flex items-center gap-1.5 px-3.5 min-h-[40px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              connectMode === 'desktop'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Laptop className="w-3.5 h-3.5" />
            <span>{t(lang, 'desktopModeLabel')}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleVoiceAlerts}
          aria-pressed={voiceAlerts}
          className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
            voiceAlerts
              ? 'bg-emerald-600/20 border-emerald-500/50 text-emerald-300'
              : 'bg-[#101726] border-slate-800 text-slate-300 hover:bg-slate-800'
          }`}
        >
          {voiceAlerts ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          <span>{voiceAlerts ? t(lang, 'voiceAlertsOn') : t(lang, 'voiceAlertsOff')}</span>
        </button>
      </div>

      {/* MOBILE-FIRST FLOATING PIP OVER QUOTEX */}
      {connectMode === 'mobile' && (
        <section
          aria-label="Mobile Floating Bot Setup"
          data-testid="mobile-quotex-panel"
          className="border border-slate-700/90 rounded-2xl bg-[#101726] p-4 sm:p-5 space-y-4"
        >
          <div className="space-y-1.5">
            <h2
              dir={lang === 'ur' ? 'rtl' : 'ltr'}
              className={`text-base sm:text-lg font-bold font-display text-slate-100 ${lang === 'ur' ? 'urdu-text' : ''}`}
            >
              {lang === 'ur'
                ? 'موبائل پر کوٹیکس کے اوپر خودکار AB Bot چلائیں'
                : 'Auto-Scan Live Patterns Over Quotex on Your Phone'}
            </h2>
            <p
              dir={lang === 'ur' ? 'rtl' : 'ltr'}
              className={`text-xs sm:text-sm text-slate-300 leading-relaxed ${lang === 'ur' ? 'urdu-text' : ''}`}
            >
              {lang === 'ur'
                ? 'کوٹیکس کی سیکیورٹی (Cloudflare) کسی دوسری ایپ کے اندر لاگ ان نہیں کھلنے دیتی، اس لیے اپنا پیئر منتخب کر کے پہلے فلوٹنگ بوٹ (PiP) آن کریں اور پھر quotex.com/en یا کوٹیکس ایپ کھول لیں — بوٹ لائیو کینڈل پیٹرن خود سکین کر کے اوپر UP یا DOWN بتاتا رہے گا۔'
                : 'Quotex security blocks third-party login inside another website frame. Select your pair below, launch the Mobile Floating Bot (PiP), and switch to quotex.com/en or your Quotex app — AB Bot auto-scans the live pattern and floats UP / DOWN right on top.'}
            </p>
          </div>

          {/* Sync Pair & Timeframe to Match Quotex */}
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="sr-only" htmlFor="mobile-sync-asset">
              Match Quotex asset
            </label>
            <select
              id="mobile-sync-asset"
              value={selectedSymbol}
              onChange={(e) => onSelectAsset(e.target.value)}
              className="h-11 px-3 bg-[#0B0F17] border border-slate-700 rounded-xl text-sm font-mono font-semibold text-slate-100 w-full sm:w-auto max-w-full"
            >
              {ASSET_CATEGORIES.map((category) => {
                const items = QUOTEX_ASSETS.filter(
                  (a) =>
                    a.category === category &&
                    (effectiveFilter === 'otc'
                      ? isOtcSymbol(a.symbol)
                      : effectiveFilter === 'forex'
                        ? isForexSymbol(a.symbol)
                        : true)
                );
                if (items.length === 0) return null;
                return (
                  <optgroup key={category} label={category} className="bg-[#0B0F17] text-slate-400">
                    {items.map((a) => (
                      <option key={a.symbol} value={a.symbol} className="bg-[#0B0F17] text-slate-100">
                        {a.displayName} ({Math.round(a.payout * 100)}%)
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>

            <div className="inline-flex items-center p-1 bg-[#0B0F17] border border-slate-800 rounded-xl overflow-x-auto max-w-full">
              {MOBILE_EXPIRIES.map((opt) => (
                <button
                  key={opt.seconds}
                  type="button"
                  onClick={() => onSelectExpiry(opt.seconds)}
                  className={`px-2.5 min-h-[36px] text-xs font-mono font-semibold rounded-lg cursor-pointer transition-colors whitespace-nowrap ${
                    expirySeconds === opt.seconds
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onToggleAutoScan}
              aria-pressed={autoScan}
              className={`inline-flex items-center gap-1.5 px-3.5 h-11 text-xs font-semibold rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
                autoScan
                  ? 'bg-emerald-600/20 border-emerald-500/50 text-emerald-300'
                  : 'bg-[#0B0F17] border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Power className="w-4 h-4" />
              <span>{autoScan ? t(lang, 'autoScanOn') : t(lang, 'autoScanOff')}</span>
            </button>
          </div>

          {/* Upcoming / Ready OTC & Crypto-OTC Quick-Jump Strip inside Connect Quotex */}
          {radarAlerts && radarAlerts.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-300">
                <span dir={lang === 'ur' ? 'rtl' : 'ltr'} className={lang === 'ur' ? 'urdu-text' : ''}>
                  {effectiveFilter === 'forex'
                    ? lang === 'ur'
                      ? 'آنے والی اور تیار فوریکس ٹریڈز (کلک کر کے پیئر کاپی و سلیکٹ کریں):'
                      : 'Ready / Incoming Live Forex Alerts (tap to sync & copy pair):'
                    : lang === 'ur'
                      ? 'آنے والی اور تیار OTC / Crypto OTC ٹریڈز (کلک کر کے پیئر کاپی و سلیکٹ کریں):'
                      : 'Ready / Incoming OTC & Crypto OTC Alerts (tap to sync & copy pair):'}
                </span>
                {copiedPairToast && (
                  <span className="text-emerald-400 font-mono text-[10px]">
                    Copied: {copiedPairToast}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {radarAlerts.slice(0, 6).map((item) => {
                  const isUp = item.direction === 'UP';
                  const isDown = item.direction === 'DOWN';
                  return (
                    <button
                      key={item.symbol}
                      type="button"
                      onClick={() => {
                        onSelectAsset(item.symbol);
                        copyPairAndSync(item.displayName);
                      }}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                        item.symbol === selectedSymbol
                          ? 'border-blue-500 bg-blue-950/60 text-white'
                          : isUp
                            ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-200'
                            : isDown
                              ? 'border-red-500/45 bg-red-950/35 text-red-200'
                              : 'border-sky-500/40 bg-sky-950/30 text-sky-200'
                      }`}
                    >
                      {item.displayName} · {item.confirmed ? `${item.direction} ${item.confidence}%` : `SOON ${item.checksPassed}/${item.totalChecks}`}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Clean Custom AB Bot Live Signal Monitor (Disciplined WAIT -> PRE_ALERT -> GET READY -> LOCKED -> LET'S START NEW TRADE) */}
          <div
            data-testid="mobile-bot-monitor"
            data-cycle-phase={tradeCycle.phase}
            className={`relative rounded-2xl border p-4 space-y-2.5 overflow-hidden ${
              tradeCycle.phase === 'PRE_ALERT' || tradeCycle.phase === 'GET_READY'
                ? 'border-sky-400/80 bg-sky-950/25'
                : tradeCycle.phase === 'LOCKED' && tradeCycle.locked
                  ? tradeCycle.locked.direction === 'UP'
                    ? 'border-emerald-500/60 bg-emerald-950/20'
                    : 'border-red-500/60 bg-red-950/20'
                  : tradeCycle.phase === 'NEXT_READY'
                    ? 'border-blue-500/60 bg-blue-950/20'
                    : 'border-amber-500/45 bg-[#0B0F17]'
            }`}
          >
            {/* Hidden clean PiP engine video (strictly NO controls attribute so iOS never overlays 'Live Broadcast' or pause icons) */}
            <video
              ref={pipPreviewVideoRef}
              muted
              playsInline
              autoPlay
              aria-hidden="true"
              className="pointer-events-none absolute -left-[9999px] top-0 w-1 h-1 opacity-0"
            />

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold font-display text-slate-200 truncate">
                AB Bot · {selectedAssetName} ({formatExpiryLabel(expirySeconds)})
              </span>
              <span className="font-mono text-[11px] font-semibold text-slate-400 tabular-nums shrink-0">
                {tradeCycle.phase === 'PRE_ALERT'
                  ? `INCOMING · ~${getCycleRemainingSeconds(tradeCycle, nowMs)}s`
                  : tradeCycle.phase === 'GET_READY'
                    ? `GET READY · ${getCycleRemainingSeconds(tradeCycle, nowMs)}s`
                    : tradeCycle.phase === 'LOCKED' && tradeCycle.locked
                      ? `LOCKED · ${getCycleRemainingSeconds(tradeCycle, nowMs)}s`
                      : tradeCycle.phase === 'NEXT_READY'
                        ? 'NEXT CANDLE'
                        : `WAIT · ${livePattern ? `${livePattern.checksPassed}/${livePattern.totalChecks}` : '0/8'}`}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className={`flex items-center gap-2 text-xl sm:text-2xl font-extrabold font-display tracking-tight ${
                  tradeCycle.phase === 'PRE_ALERT' || tradeCycle.phase === 'GET_READY'
                    ? 'text-sky-400'
                    : tradeCycle.phase === 'LOCKED' && tradeCycle.locked
                      ? tradeCycle.locked.direction === 'UP'
                        ? 'text-emerald-400'
                        : 'text-red-400'
                      : tradeCycle.phase === 'NEXT_READY'
                        ? tradeCycle.lastOutcome?.outcome === 'PROFIT'
                          ? 'text-emerald-400'
                          : 'text-blue-400'
                        : 'text-amber-300'
                }`}
              >
                {tradeCycle.phase === 'LOCKED' && tradeCycle.locked?.direction === 'UP' && (
                  <ArrowUpRight className="w-6 h-6 shrink-0" />
                )}
                {tradeCycle.phase === 'LOCKED' && tradeCycle.locked?.direction === 'DOWN' && (
                  <ArrowDownRight className="w-6 h-6 shrink-0" />
                )}
                {(tradeCycle.phase === 'WAITING' ||
                  tradeCycle.phase === 'PRE_ALERT' ||
                  tradeCycle.phase === 'GET_READY') && (
                  <Clock className="w-5 h-5 shrink-0" />
                )}
                {tradeCycle.phase === 'NEXT_READY' && <Play className="w-5 h-5 shrink-0" />}
                <span dir={lang === 'ur' ? 'rtl' : 'ltr'} className={lang === 'ur' ? 'urdu-text' : ''}>
                  {formatCycleHeadline(tradeCycle, lang, nowMs)}
                </span>
              </div>

              {tradeCycle.phase === 'LOCKED' && tradeCycle.locked && (
                <div className="inline-flex items-center gap-1 font-mono text-sm font-bold text-slate-100 tabular-nums">
                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                  {tradeCycle.locked.confidence}%
                </div>
              )}
            </div>

            <p
              dir={lang === 'ur' ? 'rtl' : 'ltr'}
              className={`text-xs text-slate-300 leading-relaxed ${lang === 'ur' ? 'urdu-text' : ''}`}
            >
              {tradeCycle.phase === 'PRE_ALERT' && tradeCycle.preAlert
                ? lang === 'ur'
                  ? `تیار ہو جائیں! ~${getCycleRemainingSeconds(tradeCycle, nowMs)} سیکنڈ میں ${tradeCycle.preAlert.direction} ٹریڈ آنے والی ہے — کوٹیکس پر ${selectedAssetName} کھول لیں۔`
                  : `Early heads-up! ${tradeCycle.preAlert.direction} trade forming in ~${getCycleRemainingSeconds(tradeCycle, nowMs)}s — open ${selectedAssetName} on Quotex now.`
                : tradeCycle.phase === 'GET_READY' && tradeCycle.pending
                  ? lang === 'ur'
                    ? `تیار ہو جائیں! ${tradeCycle.pending.patternNameUr} پر ڈبل چیک جاری ہے — کنفرم ہوتے ہی ابھی UP/DOWN لاک ہو گا۔`
                    : `Get ready! Double-checking ${tradeCycle.pending.patternName} for 2s before locking entry.`
                  : tradeCycle.phase === 'LOCKED' && tradeCycle.locked
                    ? lang === 'ur'
                      ? `کنفرم اینٹری ${formatPrice(tradeCycle.locked.entryPrice, decimals)} · موجودہ قیمت ${formatPrice(currentPrice, decimals)} · ${tradeCycle.locked.reasonUr}`
                      : `Locked Entry ${formatPrice(tradeCycle.locked.entryPrice, decimals)} · Live ${formatPrice(currentPrice, decimals)} · ${tradeCycle.locked.reasonEn}`
                    : tradeCycle.phase === 'NEXT_READY'
                      ? lang === 'ur'
                        ? 'پچھلی ٹریڈ مکمل ہو گئی ہے — نئی کینڈل کے لیے نیچے بٹن دبائیں یا اگلی کنفرم ٹریڈ کا انتظار کریں۔'
                        : 'Previous locked call finished — tap below or wait for the next candle confirmation.'
                      : lang === 'ur'
                        ? `ابھی انتظار کریں (${formatExpiryLabelUr(expirySeconds)}) — جب بند کینڈل اور تجربے سے مضبوط اور صاف سیٹ اپ کنفرم ہوگا تبھی UP یا DOWN لاک ہوگا۔`
                        : `Hold on WAIT — AB Bot locks UP or DOWN only when closed-candle structure and experience confirm cleanly.`}
            </p>

            {tradeCycle.phase === 'NEXT_READY' && (
              <button
                type="button"
                onClick={onStartNewTrade}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span className={lang === 'ur' ? 'urdu-text' : ''}>
                  {lang === 'ur' ? 'چلیں نئی ٹریڈ شروع کریں' : "Let's Start New Trade"}
                </span>
              </button>
            )}

            {livePattern?.mtfMatrix && livePattern.mtfMatrix.snapshots.length > 0 && (
              <div className="pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono tabular-nums">
                <span className="text-slate-400 font-semibold">5-TF:</span>
                {livePattern.mtfMatrix.snapshots.map((snap) => (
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
              </div>
            )}

            {(tradeCycle.locked?.experienceNoteEn || livePattern?.experienceNoteEn) && (
              <div
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`pt-2 border-t border-slate-800/80 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2 ${lang === 'ur' ? 'urdu-text' : ''}`}
              >
                <span>
                  {tradeCycle.phase === 'LOCKED' && tradeCycle.locked
                    ? lang === 'ur'
                      ? tradeCycle.locked.experienceNoteUr
                      : tradeCycle.locked.experienceNoteEn
                    : lang === 'ur'
                      ? livePattern?.experienceNoteUr
                      : livePattern?.experienceNoteEn}
                </span>
                {livePattern && livePattern.factorsAligned.length > 0 && (
                  <span className="font-mono text-[10px] text-slate-500">
                    {livePattern.factorsAligned.slice(0, 3).join(' · ')}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Primary Mobile 2-Step Action Buttons (min-h-52px thumb targets + WakeLock + Clipboard Sync) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              data-testid="launch-mobile-pip-btn"
              onClick={() => {
                if (!autoScan) onToggleAutoScan();
                void requestScreenWakeLock();
                copyPairAndSync(selectedAssetName);
                onLaunchFloatBar(true, pipPreviewVideoRef.current);
              }}
              className={`min-h-[52px] px-4 py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                pipActive
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-blue-600 hover:bg-blue-500 text-white'
              }`}
            >
              <PictureInPicture2 className="w-4 h-4 shrink-0" />
              <span dir={lang === 'ur' ? 'rtl' : 'ltr'} className={lang === 'ur' ? 'urdu-text' : ''}>
                {pipActive ? t(lang, 'pipActiveLabel') : t(lang, 'launchMobilePip')}
              </span>
            </button>

            <a
              href="https://quotex.com/en/trade"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                void requestScreenWakeLock();
                copyPairAndSync(selectedAssetName);
              }}
              className="min-h-[52px] px-4 py-3 rounded-xl bg-[#0B0F17] hover:bg-slate-800/90 border border-slate-700 font-bold text-sm text-slate-100 flex items-center justify-center gap-2 transition-colors"
            >
              <ExternalLink className="w-4 h-4 text-blue-400 shrink-0" />
              <span dir={lang === 'ur' ? 'rtl' : 'ltr'} className={lang === 'ur' ? 'urdu-text' : ''}>
                {t(lang, 'openQuotexAfterPip')}
              </span>
            </a>
          </div>

          {pipNotice && (
            <div
              role="status"
              className="px-3.5 py-2.5 rounded-xl bg-blue-950/35 border border-blue-800/60 text-xs text-blue-200 leading-relaxed"
            >
              {pipNotice}
            </div>
          )}

          {/* Compact Android Split-Screen & Live Desk Option */}
          <div className="pt-2 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <p dir={lang === 'ur' ? 'rtl' : 'ltr'} className={lang === 'ur' ? 'urdu-text' : ''}>
              {lang === 'ur'
                ? 'اینڈرائیڈ ٹپ: موبائل کی Split Screen کھول کر اوپر AB Bot اور نیچے Quotex رکھیں — دونوں ایک ساتھ لائیو چلیں گے۔'
                : 'Android tip: Use phone Split-Screen to keep AB Bot on the top half and Quotex on the bottom half simultaneously.'}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onScanLiveNow}
                disabled={isScanningLive}
                className="px-3 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {isScanningLive ? t(lang, 'scanningBtn') : t(lang, 'scanNowBtn')}
              </button>
              <button
                type="button"
                onClick={onOpenDesk}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-700 hover:bg-slate-800 text-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {t(lang, 'navDesk')}
              </button>
            </div>
          </div>
        </section>
      )}
      {/* PC WINDOW 3-STEP QUOTEX CONTROLS (Rendered on desktop mode OR automatically in PC Window mode on every mobile) */}
      {(connectMode === 'desktop' || pcWindowMode) && (
        <div
          data-testid="desktop-quotex-panel"
          className="grid grid-cols-1 md:grid-cols-3 gap-3"
        >
          <a
            href="https://quotex.com/en"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between px-4 py-3.5 rounded-xl bg-[#101726] hover:bg-slate-800/80 border border-slate-700/90 transition-colors"
          >
            <div>
              <div className="text-sm font-bold text-slate-100">
                {t(lang, 'openQuotexLogin')}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                {lang === 'ur'
                  ? 'quotex.com/en کھولیں اور اپنا اکاؤنٹ لاگ ان کریں'
                  : 'Open quotex.com/en and log in to your account'}
              </div>
            </div>
            <ExternalLink className="w-4 h-4 text-blue-400 shrink-0 ml-2" />
          </a>

          <button
            type="button"
            onClick={streamKind === 'screen' ? stopActiveStream : startScreenCapture}
            className={`flex items-center justify-between text-left px-4 py-3.5 rounded-xl border transition-colors cursor-pointer ${
              streamKind === 'screen'
                ? 'bg-red-950/40 hover:bg-red-950/60 border-red-700/70'
                : 'bg-blue-600/15 hover:bg-blue-600/25 border-blue-500/50'
            }`}
          >
            <div>
              <div className="text-sm font-bold text-slate-100">
                {streamKind === 'screen' ? t(lang, 'stopScreenScan') : t(lang, 'startScreenScan')}
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                {streamKind === 'screen'
                  ? lang === 'ur'
                    ? 'کوٹیکس ٹیب لائیو کنیکٹ ہے (ہر 12 سیکنڈ آٹو سکین)'
                    : 'Quotex tab connected (auto-scanning every 12s)'
                  : lang === 'ur'
                    ? 'لاگ ان کے بعد اپنا کوٹیکس ٹیب منتخب کریں'
                    : 'Select your logged-in Quotex tab to auto-scan'}
              </div>
            </div>
            {streamKind === 'screen' ? (
              <StopCircle className="w-5 h-5 text-red-400 shrink-0 ml-2" />
            ) : (
              <Monitor className="w-5 h-5 text-blue-400 shrink-0 ml-2" />
            )}
          </button>

          <button
            type="button"
            data-testid="floating-pc-window-btn"
            onClick={() => onLaunchFloatBar(false)}
            className="flex items-center justify-between text-left px-4 py-3.5 rounded-xl bg-[#101726] hover:bg-slate-800/80 border border-slate-700/90 transition-colors cursor-pointer"
          >
            <div>
              <div className="text-sm font-bold text-slate-100">
                {t(lang, 'floatingWindowBtn')}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                {lang === 'ur'
                  ? 'کوٹیکس کے اوپر چھوٹی فلوٹنگ پی سی ونڈو کھلی رہے گی'
                  : 'Opens compact AB Bot PC Window floating above Quotex'}
              </div>
            </div>
            <PictureInPicture2 className="w-5 h-5 text-emerald-400 shrink-0 ml-2" />
          </button>
        </div>
      )}

      {/* Live Camera Auto-Scanner + Screen Share + Screenshot Scanner + Direct Below-Chart Verdict */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_300px] gap-4 items-start">
        <div className="border border-slate-800/90 rounded-2xl bg-[#101726] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/90 bg-[#0D131F]">
            <div className="flex flex-wrap items-center gap-2">
              {streamKind === 'camera' ? (
                <>
                  <button
                    type="button"
                    onClick={stopActiveStream}
                    className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-xs font-semibold bg-red-600/20 hover:bg-red-600/35 text-red-200 border border-red-500/40 rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    <StopCircle className="w-4 h-4" />
                    <span>{t(lang, 'stopCamera')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      startLiveCamera(cameraFacing === 'environment' ? 'user' : 'environment')
                    }
                    className="inline-flex items-center gap-1.5 px-3 min-h-[44px] text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    <SwitchCamera className="w-4 h-4" />
                    <span>{t(lang, 'flipCamera')}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => startLiveCamera('environment')}
                  className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-xs font-semibold bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-200 border border-emerald-500/40 rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <Camera className="w-4 h-4" />
                  <span>{t(lang, 'cameraScan')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-xs font-semibold bg-blue-600/20 hover:bg-blue-600/30 text-blue-200 border border-blue-500/40 rounded-xl cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                <span>{t(lang, 'uploadScreenshot')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  stopActiveStream();
                  const sample = generateSampleQuotexChartDataUrl();
                  if (sample) {
                    setCapturedPreview(sample);
                    setCapturedMime('image/png');
                    setCaptureError(null);
                  }
                }}
                className="px-3 min-h-[44px] text-xs font-medium border border-slate-700 hover:bg-slate-800 text-slate-300 rounded-xl cursor-pointer whitespace-nowrap"
              >
                {t(lang, 'loadSampleChart')}
              </button>
            </div>

            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={autoScanOnUpload}
                  onChange={(e) => setAutoScanOnUpload(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900 text-blue-600"
                />
                <span>{lang === 'ur' ? 'فوری سکین' : 'Instant Scan'}</span>
              </label>

              {stream && (
                <label className="inline-flex items-center gap-1.5 text-xs text-emerald-300 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={autoScanFeed}
                    onChange={(e) => setAutoScanFeed(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 text-emerald-500"
                  />
                  <span>Auto 12s</span>
                </label>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileSelected}
              className="hidden"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileSelected}
              className="hidden"
            />
          </div>

          <div className="relative bg-[#0B0F17] min-h-[260px] sm:min-h-[320px] flex items-center justify-center p-4">
            {stream ? (
              <div className="relative w-full">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full max-h-[400px] object-contain rounded-xl border border-slate-700"
                />
                <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-400">
                  <span>
                    {streamKind === 'camera'
                      ? lang === 'ur'
                        ? 'لائیو کیمرہ آن ہے — کیمرہ کوٹیکس چارٹ کی طرف رکھیں'
                        : 'Live Camera Active — point steadily at your Quotex chart'
                      : lang === 'ur'
                        ? 'کوٹیکس ٹیب لائیو کنیکٹ ہے'
                        : 'Live Quotex Tab Connected'}
                  </span>
                  <span>{autoScanFeed ? 'Auto-Scan 12s' : 'Manual'}</span>
                </div>
              </div>
            ) : capturedPreview ? (
              <img
                src={capturedPreview}
                alt="Quotex chart preview ready for AB Bot scan"
                referrerPolicy="no-referrer"
                className="w-full max-h-[400px] object-contain rounded-xl border border-slate-800"
              />
            ) : (
              <div className="max-w-md text-center space-y-2.5 py-6">
                <Camera className="w-8 h-8 text-slate-500 mx-auto" />
                <p
                  dir={lang === 'ur' ? 'rtl' : 'ltr'}
                  className={`text-sm font-medium text-slate-200 ${lang === 'ur' ? 'urdu-text' : ''}`}
                >
                  {lang === 'ur'
                    ? 'اوپر "لائیو کیمرہ آٹو سکین" دبا کر اپنے کوٹیکس چارٹ کی طرف کیمرہ کریں، یا اسکرین شاٹ اپ لوڈ کریں — AB Bot خودکار پیٹرن پڑھ کر نیچے UP یا DOWN بتائے گا۔'
                    : 'Tap "Live Camera Auto-Scan" to point at any Quotex screen, or upload a screenshot — AB Bot reads the chart pattern and shows UP or DOWN directly below.'}
                </p>
              </div>
            )}
          </div>

          {captureError && (
            <div className="px-4 py-2.5 bg-amber-950/40 border-t border-amber-800/50 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
              <span dir={lang === 'ur' ? 'rtl' : 'ltr'} className={lang === 'ur' ? 'urdu-text' : ''}>
                {captureError}
              </span>
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="px-3 py-1.5 text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-100 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {t(lang, 'photoFallback')}
              </button>
            </div>
          )}

          {/* Direct Below-Chart UP / DOWN / SKIP Signal Strip (Shows Gemini AI Brain OR Continuous Real-Time Pattern Engine) */}
          <div
            data-testid="quotex-direct-verdict"
            className="border-t border-slate-800/90 bg-[#0D131F] px-4 py-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-mono text-slate-400">
                  {displaySignal
                    ? lang === 'ur'
                      ? `AB Bot 100Y AI فیصلہ · ${selectedAssetName} (quotex.com/en)`
                      : `AB Bot 100Y AI Brain · ${selectedAssetName} (quotex.com/en)`
                    : lang === 'ur'
                      ? `AB Bot لائیو پیٹرن سکینر (خودکار) · ${selectedAssetName}`
                      : `AB Bot Live Pattern Auto-Scanner · ${selectedAssetName}`}
                </div>

                {activeDirection ? (
                  <div
                    className={`mt-0.5 flex flex-wrap items-center gap-1.5 text-lg font-extrabold font-display ${
                      activeDirection === 'UP'
                        ? 'text-emerald-400'
                        : activeDirection === 'DOWN'
                          ? 'text-red-400'
                          : 'text-amber-400'
                    }`}
                  >
                    {activeDirection === 'UP' && <ArrowUpRight className="w-5 h-5" />}
                    {activeDirection === 'DOWN' && <ArrowDownRight className="w-5 h-5" />}
                    {activeDirection === 'SKIP' && <Ban className="w-4 h-4" />}
                    <span>
                      {activeDirection === 'UP'
                        ? t(lang, 'takeUp')
                        : activeDirection === 'DOWN'
                          ? t(lang, 'takeDown')
                          : t(lang, 'skipTrade')}
                    </span>
                    <span className="text-xs font-mono font-semibold text-slate-300 tabular-nums">
                      {displaySignal
                        ? `${displaySignal.confidence}% · ${displaySignal.suggestedExpiry}`
                        : livePattern
                          ? `${livePattern.confidence}% · ${livePattern.suggestedExpiry} · ${livePattern.patternName}`
                          : ''}
                    </span>
                  </div>
                ) : (
                  <div className="mt-0.5 text-xs text-slate-400">
                    {lang === 'ur'
                      ? 'لائیو مارکیٹ کینڈلز لوڈ ہو رہی ہیں...'
                      : 'Loading live market candles...'}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={capturedPreview || stream ? captureVideoAndScan : onScanLiveNow}
                disabled={isScanningVision || isScanningLive}
                className="inline-flex items-center gap-2 px-4 min-h-[44px] text-xs font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white rounded-xl cursor-pointer whitespace-nowrap shrink-0"
              >
                {isScanningVision || isScanningLive ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ScanLine className="w-3.5 h-3.5" />
                )}
                <span>
                  {isScanningVision || isScanningLive
                    ? t(lang, 'scanningBtn')
                    : t(lang, 'scanFrameNow')}
                </span>
              </button>
            </div>

            {displaySignal ? (
              <div className="pt-2 border-t border-slate-800/80 space-y-1 text-xs">
                {displaySignal.summaryUr && (
                  <p dir="rtl" className="urdu-text text-slate-100">
                    {displaySignal.summaryUr}
                  </p>
                )}
                <p className="text-slate-400">{displaySignal.summaryEn}</p>
              </div>
            ) : livePattern ? (
              <div className="pt-2 border-t border-slate-800/80 space-y-1 text-xs">
                <p dir="rtl" className="urdu-text text-slate-100">
                  {livePattern.reasonUr}
                </p>
                <p className="text-slate-400">{livePattern.reasonEn}</p>
              </div>
            ) : null}

            {visionError && (
              <div
                role="alert"
                className="pt-2 border-t border-red-900/50 text-xs text-red-200 flex items-center gap-2 break-words"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <span>{visionError}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right / Bottom: Quick Quotex PROFIT / LOSS Result Logger */}
        <div className="border border-slate-800/90 rounded-2xl bg-[#101726] p-4 space-y-3.5">
          <h2 className="text-sm font-bold text-slate-100 font-display">
            {lang === 'ur' ? 'کوٹیکس ٹریڈ کا رزلٹ درج کریں' : 'Log Real Quotex Outcome'}
          </h2>
          <p
            dir={lang === 'ur' ? 'rtl' : 'ltr'}
            className={`text-xs text-slate-400 ${lang === 'ur' ? 'urdu-text' : ''}`}
          >
            {lang === 'ur'
              ? 'جب کوٹیکس پر ٹریڈ ختم ہو تو یہاں پرافٹ یا لاس درج کریں تاکہ بوٹ کا تجربہ اپڈیٹ ہو جائے۔'
              : 'Record PROFIT or LOSS after your Quotex expiry so AB Bot learns from every trade.'}
          </p>

          <div className="space-y-1.5">
            <label htmlFor="overlay-stake" className="block text-[11px] text-slate-400">
              {t(lang, 'stake')}
            </label>
            <input
              id="overlay-stake"
              type="number"
              min={1}
              value={quickStake}
              onChange={(e) => setQuickStake(Math.max(1, Number(e.target.value) || 1))}
              className="w-full h-11 px-3 bg-[#0B0F17] border border-slate-700 rounded-xl text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() =>
                handleQuickLog(activeDirection === 'DOWN' ? 'DOWN' : 'UP', 'PROFIT')
              }
              className="min-h-[48px] px-3 text-xs font-bold bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 rounded-xl cursor-pointer"
            >
              {t(lang, 'markProfit')}
            </button>
            <button
              type="button"
              onClick={() =>
                handleQuickLog(activeDirection === 'DOWN' ? 'DOWN' : 'UP', 'LOSS')
              }
              className="min-h-[48px] px-3 text-xs font-bold bg-red-600/20 hover:bg-red-600/35 text-red-300 border border-red-500/40 rounded-xl cursor-pointer"
            >
              {t(lang, 'markLoss')}
            </button>
          </div>

          {loggedFeedback && (
            <div className="text-xs text-blue-300 font-medium">{loggedFeedback}</div>
          )}
        </div>
      </div>
    </div>
  );
};
