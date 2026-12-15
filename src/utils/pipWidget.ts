import type { AISignal, Language, Timeframe, TradeRecord } from '../types/trading';
import { formatPrice, formatSignedCurrency } from './indicators';
import type { LivePatternReadout } from './patternEngine';
import {
  formatCycleHeadline,
  getCycleRemainingSeconds,
  type TradeCycleState,
} from './tradeCycle';

export interface DeviceCapabilities {
  isCoarsePointer: boolean;
  viewportWidth: number;
  hasDisplayMedia: boolean;
  hasDocumentPip: boolean;
  hasVideoPip: boolean;
}

export interface QuotexConnectionProfile {
  recommendedMode: 'mobile' | 'desktop';
  canScreenShare: boolean;
  pipMethod: 'document-pip' | 'video-pip' | 'in-app';
}

export function detectQuotexConnectMode(
  caps: DeviceCapabilities
): QuotexConnectionProfile {
  const isMobileLike =
    caps.isCoarsePointer || caps.viewportWidth < 1024 || !caps.hasDisplayMedia;

  const pipMethod: QuotexConnectionProfile['pipMethod'] =
    !isMobileLike && caps.hasDocumentPip
      ? 'document-pip'
      : caps.hasVideoPip
        ? 'video-pip'
        : caps.hasDocumentPip
          ? 'document-pip'
          : 'in-app';

  return {
    recommendedMode: isMobileLike ? 'mobile' : 'desktop',
    canScreenShare: !isMobileLike && caps.hasDisplayMedia,
    pipMethod,
  };
}

export interface PipWidgetInput {
  assetName: string;
  timeframe: Timeframe;
  currentPrice: number;
  decimals: number;
  signal: AISignal | null;
  livePattern?: LivePatternReadout | null;
  tradeCycle?: TradeCycleState | null;
  activeTrade: TradeRecord | null;
  lastSettledTrade: TradeRecord | null;
  nowMs: number;
  isScanning: boolean;
  autoScan: boolean;
  winRate: number;
  lang: Language;
}

export interface PipWidgetModel {
  headerLeft: string;
  headerRight: string;
  headline: string;
  accentColor: string;
  bgTint: string;
  confidenceText: string;
  subline: string;
  footerLeft: string;
  footerLeftColor: string;
  footerRight: string;
}

export function buildPipWidgetModel(input: PipWidgetInput): PipWidgetModel {
  const {
    assetName,
    timeframe,
    currentPrice,
    decimals,
    signal,
    livePattern,
    tradeCycle,
    activeTrade,
    lastSettledTrade,
    nowMs,
    isScanning,
    autoScan,
    winRate,
    lang,
  } = input;

  const priceStr = currentPrice > 0 ? formatPrice(currentPrice, decimals) : '---';
  const headerLeft = `AB Bot · ${assetName} (${timeframe})`;
  const headerRight = `${priceStr} · ${autoScan ? 'AUTO' : 'LIVE'}`;

  let headline = lang === 'ur' ? 'سکین کے لیے تیار' : 'READY TO SCAN';
  let accentColor = '#60A5FA';
  let bgTint = 'rgba(37, 99, 235, 0.14)';
  let confidenceText = '';

  const effectiveDirection = signal?.signal ?? livePattern?.direction ?? null;

  if (isScanning) {
    headline = lang === 'ur' ? 'چارٹ سکین ہو رہا ہے...' : 'SCANNING CHART...';
    accentColor = '#60A5FA';
    bgTint = 'rgba(37, 99, 235, 0.18)';
  } else if (tradeCycle) {
    headline = formatCycleHeadline(tradeCycle, lang, nowMs);
    if (tradeCycle.phase === 'LOCKED' && tradeCycle.locked) {
      const rem = getCycleRemainingSeconds(tradeCycle, nowMs);
      confidenceText = `${tradeCycle.locked.confidence}% · ${rem}s`;
      if (tradeCycle.locked.direction === 'UP') {
        accentColor = '#34D399';
        bgTint = 'rgba(16, 185, 129, 0.22)';
      } else {
        accentColor = '#F87171';
        bgTint = 'rgba(239, 68, 68, 0.22)';
      }
    } else if (tradeCycle.phase === 'NEXT_READY') {
      const won = tradeCycle.lastOutcome?.outcome === 'PROFIT';
      accentColor = won ? '#34D399' : '#60A5FA';
      bgTint = won ? 'rgba(16, 185, 129, 0.18)' : 'rgba(37, 99, 235, 0.18)';
      confidenceText = lang === 'ur' ? 'نئی کینڈل' : 'NEW TRADE';
    } else {
      accentColor = '#FBBF24';
      bgTint = 'rgba(245, 158, 11, 0.15)';
      confidenceText = livePattern ? `${livePattern.checksPassed}/${livePattern.totalChecks}` : 'WAIT';
    }
  } else if (effectiveDirection) {
    const expLabel = signal?.suggestedExpiry ?? livePattern?.suggestedExpiry ?? timeframe;
    const expUr = livePattern?.expiryLabelUr ?? expLabel;
    confidenceText = signal
      ? `${signal.confidence}% · ${expLabel}`
      : livePattern
        ? `${livePattern.confidence}% · ${livePattern.checksPassed}/${livePattern.totalChecks}`
        : '';
    if (effectiveDirection === 'UP') {
      headline =
        lang === 'ur'
          ? `▲ اگلے ${expUr}: اپ (UP) لگائیں`
          : `▲ NEXT ${expLabel.toUpperCase()}: TAKE UP`;
      accentColor = '#34D399';
      bgTint = 'rgba(16, 185, 129, 0.20)';
    } else if (effectiveDirection === 'DOWN') {
      headline =
        lang === 'ur'
          ? `▼ اگلے ${expUr}: ڈاؤن (DOWN) لگائیں`
          : `▼ NEXT ${expLabel.toUpperCase()}: TAKE DOWN`;
      accentColor = '#F87171';
      bgTint = 'rgba(239, 68, 68, 0.20)';
    } else {
      headline =
        lang === 'ur'
          ? `● انتظار (${expUr}) — کنفرمیشن جاری`
          : `● WAIT (${expLabel.toUpperCase()}) — NO ENTRY`;
      accentColor = '#FBBF24';
      bgTint = 'rgba(245, 158, 11, 0.16)';
    }
  }

  let subline =
    lang === 'ur'
      ? 'کوٹیکس پر لائیو سگنل کے لیے آٹو سکین آن رکھیں'
      : 'Keep Auto-Scan ON for live UP / DOWN updates over Quotex';

  if (activeTrade) {
    const remainingSec = Math.min(
      activeTrade.expirySeconds,
      Math.max(0, Math.ceil((activeTrade.expiryTime - nowMs) / 1000))
    );
    const isTie = currentPrice === activeTrade.entryPrice;
    const isProfit =
      !isTie &&
      ((activeTrade.direction === 'UP' && currentPrice > activeTrade.entryPrice) ||
        (activeTrade.direction === 'DOWN' && currentPrice < activeTrade.entryPrice));
    const statusLabel = isTie ? 'AT ENTRY' : isProfit ? 'IN PROFIT' : 'IN LOSS';
    subline = `Active ${activeTrade.direction} · ${remainingSec}s left · ${statusLabel}`;
  } else if (tradeCycle?.phase === 'LOCKED' && tradeCycle.locked) {
    const entryStr = formatPrice(tradeCycle.locked.entryPrice, decimals);
    const isTie = currentPrice === tradeCycle.locked.entryPrice;
    const isProfit =
      !isTie &&
      ((tradeCycle.locked.direction === 'UP' && currentPrice > tradeCycle.locked.entryPrice) ||
        (tradeCycle.locked.direction === 'DOWN' && currentPrice < tradeCycle.locked.entryPrice));
    const liveStatus = isTie ? 'AT ENTRY' : isProfit ? 'IN PROFIT' : 'HOLDING';
    subline = `Entry ${entryStr} · ${tradeCycle.locked.patternName} · ${liveStatus}`;
  } else if (tradeCycle?.phase === 'NEXT_READY') {
    subline =
      lang === 'ur'
        ? 'پچھلی ٹریڈ مکمل — نئی کینڈل پر اگلی کنفرم ٹریڈ شروع ہو رہی ہے'
        : 'Previous trade finished — ready for next confirmed candle setup';
  } else if (signal) {
    const verdict =
      lang === 'ur'
        ? signal.shortVerdictUr || signal.shortVerdictEn || signal.patternDetected
        : signal.shortVerdictEn || signal.patternDetected;
    subline = verdict.length > 56 ? `${verdict.slice(0, 53)}...` : verdict;
  } else if (livePattern) {
    const verdict = lang === 'ur' ? livePattern.reasonUr : livePattern.reasonEn;
    subline = verdict.length > 56 ? `${verdict.slice(0, 53)}...` : verdict;
  }

  let footerLeft = `Win Rate: ${winRate.toFixed(1)}%`;
  let footerLeftColor = '#94A3B8';
  if (lastSettledTrade) {
    footerLeft = `Last: ${lastSettledTrade.outcome} ${formatSignedCurrency(lastSettledTrade.profitLoss)}`;
    footerLeftColor = lastSettledTrade.outcome === 'PROFIT' ? '#34D399' : '#F87171';
  }

  return {
    headerLeft,
    headerRight,
    headline,
    accentColor,
    bgTint,
    confidenceText,
    subline,
    footerLeft,
    footerLeftColor,
    footerRight: 'AB Bot by Abubakar',
  };
}

export function renderPipWidgetCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  model: PipWidgetModel
): void {
  // Base background
  ctx.fillStyle = '#0B0F17';
  ctx.fillRect(0, 0, width, height);

  // Subtle top bar tint
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, width, 46);

  // Signal zone tint
  ctx.fillStyle = model.bgTint;
  ctx.fillRect(18, 60, width - 36, 102);

  // Crisp perimeter border
  ctx.strokeStyle = model.accentColor;
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 60, width - 36, 102);

  // Header left & right
  ctx.fillStyle = '#E2E8F0';
  ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(model.headerLeft, 20, 24);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 16px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(model.headerRight, width - 20, 24);

  // Main UP / DOWN / SKIP Headline
  ctx.fillStyle = model.accentColor;
  ctx.font = '800 32px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(model.headline, 34, 98);

  // Confidence / Expiry on right
  if (model.confidenceText) {
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 20px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(model.confidenceText, width - 34, 98);
  }

  // Subline guidance or live trade countdown
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 18px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(model.subline, 34, 138, width - 68);

  // Footer
  ctx.fillStyle = model.footerLeftColor;
  ctx.font = '700 16px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(model.footerLeft, 20, height - 24);

  ctx.fillStyle = '#64748B';
  ctx.font = '600 15px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(model.footerRight, width - 20, height - 24);
}

export function playSignalSoundAndVoice(
  signal: AISignal,
  lang: Language,
  speakVoice: boolean
): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (signal.signal === 'UP') {
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(783.99, now + 0.12);
      } else if (signal.signal === 'DOWN') {
        osc.frequency.setValueAtTime(587.33, now);
        osc.frequency.setValueAtTime(392.0, now + 0.12);
      } else {
        osc.frequency.setValueAtTime(440, now);
      }

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.32);
      window.setTimeout(() => {
        ctx.close().catch(() => {});
      }, 400);
    }
  } catch {
    // Ignore autoplay/audio restriction errors
  }

  if (!speakVoice || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }

  try {
    window.speechSynthesis.cancel();
    const spokenText =
      signal.signal === 'UP'
        ? lang === 'ur'
          ? `AB Bot signal: ${signal.asset} UP trade lagayein, ${signal.confidence} percent confidence.`
          : `AB Bot: Take UP trade on ${signal.asset}, ${signal.confidence} percent confidence.`
        : signal.signal === 'DOWN'
          ? lang === 'ur'
            ? `AB Bot signal: ${signal.asset} DOWN trade lagayein, ${signal.confidence} percent confidence.`
            : `AB Bot: Take DOWN trade on ${signal.asset}, ${signal.confidence} percent confidence.`
          : `AB Bot: Skip trade on ${signal.asset}. Wait for a better setup.`;
    const utter = new SpeechSynthesisUtterance(spokenText);
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis errors
  }
}
