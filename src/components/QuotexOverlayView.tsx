import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  Camera,
  ExternalLink,
  Laptop,
  Monitor,
  PictureInPicture2,
  Power,
  RefreshCw,
  ScanLine,
  Smartphone,
  StopCircle,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { QUOTEX_ASSETS } from '../data/assets';
import type { AISignal, Language, Timeframe, TradeDirection } from '../types/trading';
import { t } from '../utils/i18n';
import { detectQuotexConnectMode } from '../utils/pipWidget';

interface QuotexOverlayViewProps {
  selectedAssetName: string;
  selectedSymbol: string;
  onSelectAsset: (symbol: string) => void;
  timeframe: Timeframe;
  onSelectTimeframe: (tf: Timeframe) => void;
  visionSignal: AISignal | null;
  liveSignal: AISignal | null;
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
  onAnalyzeImage: (base64: string, mimeType: string, assetLabel: string) => Promise<void>;
  onLaunchFloatBar: (preferVideoPip?: boolean) => void;
  onOpenDesk: () => void;
  onLogExternalOutcome: (
    direction: TradeDirection,
    outcome: 'PROFIT' | 'LOSS',
    stake: number,
    assetLabel: string,
    pattern: string,
    confidence: number
  ) => void;
  lang: Language;
}

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h'];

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
  visionSignal,
  liveSignal,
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
  onAnalyzeImage,
  onLaunchFloatBar,
  onOpenDesk,
  onLogExternalOutcome,
  lang,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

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
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);
  const [capturedMime, setCapturedMime] = useState<string>('image/png');
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [autoScanTab, setAutoScanTab] = useState(true);
  const [autoScanOnUpload, setAutoScanOnUpload] = useState(true);
  const [quickStake, setQuickStake] = useState(50);
  const [loggedFeedback, setLoggedFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
      videoRef.current.play().catch(() => {});
    }
  }, [stream]);

  useEffect(() => {
    return () => {
      if (stream) {
        stream.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, [stream]);

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const blob = items[i].getAsFile();
          if (!blob) continue;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              const dataUrl = reader.result;
              const mime = blob.type || 'image/png';
              setCapturedPreview(dataUrl);
              setCapturedMime(mime);
              setCaptureError(null);
              if (autoScanOnUpload) {
                const base64 = dataUrl.split(',')[1] ?? '';
                if (base64) {
                  onAnalyzeImage(base64, mime, selectedAssetName);
                }
              }
            }
          };
          reader.readAsDataURL(blob);
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [autoScanOnUpload, onAnalyzeImage, selectedAssetName]);

  const stopScreenCapture = useCallback(() => {
    setStream((prev) => {
      prev?.getTracks().forEach((tr) => tr.stop());
      return null;
    });
  }, []);

  const startScreenCapture = async () => {
    setCaptureError(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setCaptureError(
        lang === 'ur'
          ? 'موبائل براؤزر لائیو ٹیب شیئر سپورٹ نہیں کرتا۔ اوپر "موبائل فلوٹنگ موڈ" استعمال کریں (فلوٹنگ PiP بوٹ کوٹیکس کے اوپر چلے گا) یا اسکرین شاٹ اپ لوڈ کریں۔'
          : 'Mobile browsers do not support live tab sharing. Use Mobile Floating Mode above (PiP widget floats over Quotex) or upload a Quotex screenshot below.'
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
      });
      setStream(mediaStream);
    } catch {
      setCaptureError(
        lang === 'ur'
          ? 'کوٹیکس ٹیب شیئر نہیں ہو سکا۔ دوبارہ کوشش کریں یا اسکرین شاٹ اپ لوڈ کریں۔'
          : 'Could not attach Quotex tab. Try again or upload/paste a Quotex screenshot.'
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

  useEffect(() => {
    if (!autoScanTab || !stream) return;
    const id = window.setInterval(() => {
      if (!isScanningVision) {
        captureVideoAndScan();
      }
    }, 15000);
    return () => window.clearInterval(id);
  }, [autoScanTab, stream, isScanningVision, captureVideoAndScan]);

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setCaptureError('Please upload a PNG, JPEG, or WebP image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const dataUrl = reader.result;
        setCapturedPreview(dataUrl);
        setCapturedMime(file.type);
        setCaptureError(null);
        if (autoScanOnUpload) {
          const base64 = dataUrl.split(',')[1] ?? '';
          if (base64) {
            onAnalyzeImage(base64, file.type, selectedAssetName);
          }
        }
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleQuickLog = (direction: TradeDirection, outcome: 'PROFIT' | 'LOSS') => {
    const refSignal = visionSignal ?? liveSignal;
    onLogExternalOutcome(
      direction,
      outcome,
      quickStake,
      selectedAssetName,
      refSignal?.patternDetected ?? 'Quotex Trade',
      refSignal?.confidence ?? 80
    );
    setLoggedFeedback(
      `${direction} logged as ${outcome} (${outcome === 'PROFIT' ? '+' : '-'}$${quickStake})`
    );
    window.setTimeout(() => setLoggedFeedback(null), 4000);
  };

  const displaySignal = visionSignal ?? liveSignal;

  return (
    <div className="space-y-4">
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
      {connectMode === 'mobile' ? (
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
                ? 'موبائل پر کوٹیکس کے اوپر فلوٹنگ AB Bot چلائیں'
                : 'Float AB Bot Directly Over Quotex on Your Phone'}
            </h2>
            <p
              dir={lang === 'ur' ? 'rtl' : 'ltr'}
              className={`text-xs sm:text-sm text-slate-300 leading-relaxed ${lang === 'ur' ? 'urdu-text' : ''}`}
            >
              {lang === 'ur'
                ? 'کوٹیکس کی سیکیورٹی (Cloudflare) کسی دوسری ویب سائٹ کے اندر لاگ ان نہیں کھلنے دیتی — اس لیے پہلے فلوٹنگ بوٹ (PiP) آن کریں اور پھر quotex.com/en یا کوٹیکس ایپ کھول لیں۔ اے بی بوٹ کا سگنل بار آپ کی اسکرین پر کوٹیکس کے اوپر چلتا رہے گا!'
                : 'Quotex security blocks login inside another website’s frame, so launch AB Bot’s Mobile Floating Widget (Picture-in-Picture) first — then switch to quotex.com/en or your Quotex app. The live UP / DOWN signal bar stays floating right on top of your screen.'}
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
              className="h-11 px-3 bg-[#0B0F17] border border-slate-700 rounded-xl text-sm font-mono font-semibold text-slate-100"
            >
              {QUOTEX_ASSETS.map((a) => (
                <option key={a.symbol} value={a.symbol}>
                  {a.displayName} ({Math.round(a.payout * 100)}%)
                </option>
              ))}
            </select>

            <div className="inline-flex items-center p-1 bg-[#0B0F17] border border-slate-800 rounded-xl">
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => onSelectTimeframe(tf)}
                  className={`px-3 min-h-[36px] text-xs font-mono font-semibold rounded-lg cursor-pointer transition-colors ${
                    timeframe === tf
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tf}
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

          {/* Primary Mobile 2-Step Action Buttons (min-h-48px thumb targets) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                if (!autoScan) onToggleAutoScan();
                onLaunchFloatBar(true);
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
              href="https://quotex.com/en"
              target="_blank"
              rel="noopener noreferrer"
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
      ) : (
        /* DESKTOP 3-STEP REAL QUOTEX TAB AUTO-SCANNER */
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
            onClick={stream ? stopScreenCapture : startScreenCapture}
            className={`flex items-center justify-between text-left px-4 py-3.5 rounded-xl border transition-colors cursor-pointer ${
              stream
                ? 'bg-red-950/40 hover:bg-red-950/60 border-red-700/70'
                : 'bg-blue-600/15 hover:bg-blue-600/25 border-blue-500/50'
            }`}
          >
            <div>
              <div className="text-sm font-bold text-slate-100">
                {stream ? t(lang, 'stopScreenScan') : t(lang, 'startScreenScan')}
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                {stream
                  ? lang === 'ur'
                    ? 'کوٹیکس ٹیب لائیو کنیکٹ ہے (ہر 15 سیکنڈ آٹو سکین)'
                    : 'Quotex tab connected (auto-scanning every 15s)'
                  : lang === 'ur'
                    ? 'لاگ ان کے بعد اپنا کوٹیکس ٹیب منتخب کریں'
                    : 'Select your logged-in Quotex tab to auto-scan'}
              </div>
            </div>
            {stream ? (
              <StopCircle className="w-5 h-5 text-red-400 shrink-0 ml-2" />
            ) : (
              <Monitor className="w-5 h-5 text-blue-400 shrink-0 ml-2" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onLaunchFloatBar(false)}
            className="flex items-center justify-between text-left px-4 py-3.5 rounded-xl bg-[#101726] hover:bg-slate-800/80 border border-slate-700/90 transition-colors cursor-pointer"
          >
            <div>
              <div className="text-sm font-bold text-slate-100">
                {t(lang, 'popOutBar')}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                {lang === 'ur'
                  ? 'کوٹیکس کے اوپر چھوٹی فلوٹنگ بار کھلی رہے گی'
                  : 'Keeps compact AB Bot bar floating above Quotex'}
              </div>
            </div>
            <PictureInPicture2 className="w-5 h-5 text-emerald-400 shrink-0 ml-2" />
          </button>
        </div>
      )}

      {/* Quotex Screenshot / Camera / Live Tab Scanner + Direct Below-Chart Verdict */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_300px] gap-4 items-start">
        <div className="border border-slate-800/90 rounded-2xl bg-[#101726] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/90 bg-[#0D131F]">
            <div className="flex flex-wrap items-center gap-2">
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
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                <span>{t(lang, 'cameraScan')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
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
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={autoScanTab}
                    onChange={(e) => setAutoScanTab(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 text-blue-600"
                  />
                  <span>Auto 15s</span>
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
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full max-h-[400px] object-contain rounded-xl border border-slate-800"
              />
            ) : capturedPreview ? (
              <img
                src={capturedPreview}
                alt="Quotex chart preview ready for AB Bot scan"
                referrerPolicy="no-referrer"
                className="w-full max-h-[400px] object-contain rounded-xl border border-slate-800"
              />
            ) : (
              <div className="max-w-md text-center space-y-2 py-6">
                <Smartphone className="w-8 h-8 text-slate-500 mx-auto" />
                <p
                  dir={lang === 'ur' ? 'rtl' : 'ltr'}
                  className={`text-sm font-medium text-slate-200 ${lang === 'ur' ? 'urdu-text' : ''}`}
                >
                  {lang === 'ur'
                    ? 'اپنے کوٹیکس چارٹ کا اسکرین شاٹ اپ لوڈ کریں یا کیمرہ سے تصویر لیں — AB Bot فوری سکین کر کے نیچے اپ (UP) یا ڈاؤن (DOWN) بتا دے گا۔'
                    : 'Upload a Quotex chart screenshot or snap it with your camera — AB Bot scans immediately and shows UP or DOWN directly below.'}
                </p>
              </div>
            )}
          </div>

          {captureError && (
            <div className="px-4 py-2.5 bg-amber-950/40 border-t border-amber-800/50 text-xs text-amber-200">
              {captureError}
            </div>
          )}

          {/* Direct Below-Chart UP / DOWN / SKIP Signal Strip */}
          <div
            data-testid="quotex-direct-verdict"
            className="border-t border-slate-800/90 bg-[#0D131F] px-4 py-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-mono text-slate-400">
                  {lang === 'ur'
                    ? `AB Bot ڈائریکٹ فیصلہ · ${selectedAssetName} (quotex.com/en)`
                    : `AB Bot Direct Verdict · ${selectedAssetName} (quotex.com/en)`}
                </div>
                {displaySignal ? (
                  <div
                    className={`mt-0.5 flex flex-wrap items-center gap-1.5 text-lg font-extrabold font-display ${
                      displaySignal.signal === 'UP'
                        ? 'text-emerald-400'
                        : displaySignal.signal === 'DOWN'
                          ? 'text-red-400'
                          : 'text-amber-400'
                    }`}
                  >
                    {displaySignal.signal === 'UP' && <ArrowUpRight className="w-5 h-5" />}
                    {displaySignal.signal === 'DOWN' && <ArrowDownRight className="w-5 h-5" />}
                    {displaySignal.signal === 'SKIP' && <Ban className="w-4 h-4" />}
                    <span>
                      {displaySignal.signal === 'UP'
                        ? t(lang, 'takeUp')
                        : displaySignal.signal === 'DOWN'
                          ? t(lang, 'takeDown')
                          : t(lang, 'skipTrade')}
                    </span>
                    <span className="text-xs font-mono font-semibold text-slate-300 tabular-nums">
                      {displaySignal.confidence}% · {displaySignal.suggestedExpiry}
                    </span>
                  </div>
                ) : (
                  <div className="mt-0.5 text-xs text-slate-400">
                    {capturedPreview || stream
                      ? lang === 'ur'
                        ? 'گراف تیار ہے — اپ یا ڈاؤن جاننے کے لیے ابھی کوٹیکس سکین کریں دبائیں۔'
                        : 'Chart ready — tap Scan Quotex Now for an instant UP or DOWN verdict.'
                      : lang === 'ur'
                        ? 'اوپر فلوٹنگ بوٹ آن کریں یا کوٹیکس اسکرین شاٹ اپ لوڈ کریں۔'
                        : 'Launch the floating bot above or upload a Quotex screenshot.'}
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

            {displaySignal && (
              <div className="pt-2 border-t border-slate-800/80 space-y-1 text-xs">
                {displaySignal.summaryUr && (
                  <p dir="rtl" className="urdu-text text-slate-100">
                    {displaySignal.summaryUr}
                  </p>
                )}
                <p className="text-slate-400">{displaySignal.summaryEn}</p>
              </div>
            )}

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
                handleQuickLog(displaySignal?.signal === 'DOWN' ? 'DOWN' : 'UP', 'PROFIT')
              }
              className="min-h-[48px] px-3 text-xs font-bold bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 rounded-xl cursor-pointer"
            >
              {t(lang, 'markProfit')}
            </button>
            <button
              type="button"
              onClick={() =>
                handleQuickLog(displaySignal?.signal === 'DOWN' ? 'DOWN' : 'UP', 'LOSS')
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
