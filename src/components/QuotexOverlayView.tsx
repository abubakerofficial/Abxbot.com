import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ExternalLink,
  Monitor,
  PictureInPicture2,
  RefreshCw,
  ScanLine,
  StopCircle,
  Upload,
} from 'lucide-react';
import { QUOTEX_ASSETS } from '../data/assets';
import type { AISignal, Language, TradeDirection } from '../types/trading';
import { t } from '../utils/i18n';

interface QuotexOverlayViewProps {
  selectedAssetName: string;
  onSelectAsset: (symbol: string) => void;
  selectedSymbol: string;
  visionSignal: AISignal | null;
  isScanningVision: boolean;
  onAnalyzeImage: (base64: string, mimeType: string, assetLabel: string) => Promise<void>;
  onLaunchFloatBar: () => void;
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
  onSelectAsset,
  selectedSymbol,
  visionSignal,
  isScanningVision,
  onAnalyzeImage,
  onLaunchFloatBar,
  onLogExternalOutcome,
  lang,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);
  const [capturedMime, setCapturedMime] = useState<string>('image/png');
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [autoScanTab, setAutoScanTab] = useState(true);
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
              setCapturedPreview(reader.result);
              setCapturedMime(blob.type || 'image/png');
              setCaptureError(null);
            }
          };
          reader.readAsDataURL(blob);
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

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
          ? 'یہ براؤزر لائیو اسکرین کیپچر سپورٹ نہیں کرتا۔ براہ کرم کوٹیکس کا اسکرین شاٹ اپ لوڈ یا پیسٹ کریں۔'
          : 'Live screen capture is unavailable in this browser. Upload or paste a Quotex screenshot instead.'
      );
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

  // Automatic 15-second live Quotex scanning once the user's real Quotex tab is connected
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
        setCapturedPreview(reader.result);
        setCapturedMime(file.type);
        setCaptureError(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleQuickLog = (direction: TradeDirection, outcome: 'PROFIT' | 'LOSS') => {
    onLogExternalOutcome(
      direction,
      outcome,
      quickStake,
      selectedAssetName,
      visionSignal?.patternDetected ?? 'Quotex Auto-Scan',
      visionSignal?.confidence ?? 80
    );
    setLoggedFeedback(
      `${direction} logged as ${outcome} (${outcome === 'PROFIT' ? '+' : '-'}$${quickStake})`
    );
    window.setTimeout(() => setLoggedFeedback(null), 4000);
  };

  return (
    <div className="space-y-5">
      {/* 3-Step Direct Real Quotex Connection Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <a
          href="https://qxbroker.com/en/sign-in"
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
                ? 'اپنے اصل کوٹیکس اکاؤنٹ میں محفوظ لاگ ان کریں'
                : 'Sign in securely to your real Quotex account'}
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
          onClick={onLaunchFloatBar}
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

      {/* Live Quotex Screen Feed + Quick Screenshot / Result Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_300px] gap-4 items-start">
        <div className="border border-slate-800/90 rounded-xl bg-[#101726] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800/90 bg-[#0D131F]">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t(lang, 'uploadScreenshot')}</span>
              </button>

              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg cursor-pointer whitespace-nowrap sm:hidden"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Camera</span>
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
                className="px-3 py-1.5 text-xs font-medium border border-slate-700 hover:bg-slate-800 text-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {t(lang, 'loadSampleChart')}
              </button>
            </div>

            <div className="flex items-center gap-3">
              <label className="sr-only" htmlFor="overlay-asset-select">
                Quotex asset label
              </label>
              <select
                id="overlay-asset-select"
                value={selectedSymbol}
                onChange={(e) => onSelectAsset(e.target.value)}
                className="h-8 px-2.5 bg-[#111827] border border-slate-700 rounded-md text-xs font-mono text-slate-200"
              >
                {QUOTEX_ASSETS.map((a) => (
                  <option key={a.symbol} value={a.symbol}>
                    {a.displayName}
                  </option>
                ))}
              </select>

              {stream && (
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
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

          <div className="relative bg-[#0B0F17] min-h-[340px] flex items-center justify-center p-4">
            {stream ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full max-h-[420px] object-contain rounded-lg border border-slate-800"
              />
            ) : capturedPreview ? (
              <img
                src={capturedPreview}
                alt="Quotex chart preview ready for AB Bot scan"
                referrerPolicy="no-referrer"
                className="w-full max-h-[420px] object-contain rounded-lg border border-slate-800"
              />
            ) : (
              <div className="max-w-md text-center space-y-2.5 py-8">
                <Monitor className="w-9 h-9 text-slate-500 mx-auto" />
                <p
                  dir={lang === 'ur' ? 'rtl' : 'ltr'}
                  className={`text-sm font-medium text-slate-200 ${lang === 'ur' ? 'urdu-text' : ''}`}
                >
                  {lang === 'ur'
                    ? 'اوپر "1. کوٹیکس لاگ ان کھولیں" پھر "2. کوٹیکس ٹیب آٹو سکین" دبائیں — یا اسکرین شاٹ پیسٹ (Ctrl+V) کریں۔'
                    : 'Click "1. Open Quotex Login" then "2. Connect & Auto-Scan Quotex Tab" — or paste any screenshot (Ctrl+V).'}
                </p>
                <p className="text-xs text-slate-400">
                  {lang === 'ur'
                    ? 'سیکیورٹی کی وجہ سے کوٹیکس اپنا لاگ ان کسی دوسری سائٹ کے اندر iframe میں نہیں کھولتا، لیکن اسکرین کنیکٹ + فلوٹنگ بوٹ بار کے ذریعے اے بی بوٹ آپ کے اصل کوٹیکس کے اوپر لائیو چلتا ہے۔'
                    : 'Quotex blocks third-party iframe embedding for account security, so connecting your logged-in Quotex tab + Floating Bot Bar lets AB Bot run live right above your real Quotex account.'}
                </p>
              </div>
            )}
          </div>

          {captureError && (
            <div className="px-4 py-2 bg-amber-950/40 border-t border-amber-800/50 text-xs text-amber-200">
              {captureError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-slate-800/90 bg-[#0D131F]">
            <span className="text-xs text-slate-400">
              {stream
                ? 'Live Quotex stream active — Top AB Bot Bar updates automatically.'
                : capturedPreview
                  ? 'Chart frame ready — press Scan Quotex Now.'
                  : 'Connect your Quotex tab or load a screenshot.'}
            </span>
            <button
              type="button"
              onClick={captureVideoAndScan}
              disabled={isScanningVision || (!stream && !capturedPreview)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white rounded-lg cursor-pointer whitespace-nowrap"
            >
              {isScanningVision ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ScanLine className="w-3.5 h-3.5" />
              )}
              <span>
                {isScanningVision ? t(lang, 'scanningBtn') : t(lang, 'scanFrameNow')}
              </span>
            </button>
          </div>
        </div>

        {/* Right: Quick Quotex PROFIT / LOSS Result Logger */}
        <div className="border border-slate-800/90 rounded-xl bg-[#101726] p-4 space-y-3.5">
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
              className="w-full h-9 px-3 bg-[#0B0F17] border border-slate-700 rounded-lg text-sm font-mono tabular-nums text-slate-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                handleQuickLog(visionSignal?.signal === 'DOWN' ? 'DOWN' : 'UP', 'PROFIT')
              }
              className="py-2.5 px-3 text-xs font-bold bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 rounded-lg cursor-pointer"
            >
              {t(lang, 'markProfit')}
            </button>
            <button
              type="button"
              onClick={() =>
                handleQuickLog(visionSignal?.signal === 'DOWN' ? 'DOWN' : 'UP', 'LOSS')
              }
              className="py-2.5 px-3 text-xs font-bold bg-red-600/20 hover:bg-red-600/35 text-red-300 border border-red-500/40 rounded-lg cursor-pointer"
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
