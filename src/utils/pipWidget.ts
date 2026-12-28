import type {
  AISignal,
  Language,
  MarketSessionStatus,
  Timeframe,
  TradeRecord,
} from '../types/trading.ts';
import { formatPrice, formatSignedCurrency } from './indicators.ts';
import type { LivePatternReadout } from './patternEngine.ts';
import {
  formatCycleHeadline,
  getCycleRemainingSeconds,
  type TradeCycleState,
} from './tradeCycle.ts';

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
  marketStatus?: MarketSessionStatus | null;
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
    marketStatus,
    activeTrade,
    lastSettledTrade,
    nowMs,
    isScanning,
    autoScan,
    winRate,
    lang,
  } = input;

  const isMarketClosed = Boolean(marketStatus && !marketStatus.isOpen);

  const modeTag =
    (signal?.operatingMode ?? livePattern?.operatingMode) === 'otc' || /\bOTC\b|_OTC/i.test(assetName)
      ? 'OTC'
      : 'FOREX';
  const priceStr = currentPrice > 0 ? formatPrice(currentPrice, decimals) : '---';
  const headerLeft = `AB Bot · ${assetName} (${timeframe})`;
  const headerRight = isMarketClosed
    ? `[${modeTag}] CLOSED`
    : `[${modeTag}] ${priceStr} · ${autoScan ? 'AUTO' : 'LIVE'}`;

  let headline = lang === 'ur' ? 'سکین کے لیے تیار' : 'READY TO SCAN';
  let accentColor = '#60A5FA';
  let bgTint = 'rgba(37, 99, 235, 0.14)';
  let confidenceText = '';

  const effectiveDirection = signal?.signal ?? livePattern?.direction ?? null;
  const isCooldown = Boolean(livePattern?.cooldownStatus?.active);
  const score = signal?.weightedScore ?? livePattern?.weightedConsensus?.score;
  const tier = signal?.setupTier ?? livePattern?.weightedConsensus?.tier;
  const tierTag =
    tier === 'A+'
      ? 'A+'
      : tier === 'B'
        ? 'B 50%'
        : typeof score === 'number'
          ? `${score}`
          : '';

  if (isMarketClosed) {
    headline = lang === 'ur' ? 'مارکیٹ بند ہے' : 'MARKET IS CLOSED';
    accentColor = '#F59E0B';
    bgTint = 'rgba(245, 158, 11, 0.22)';
    confidenceText = 'CLOSED';
  } else if (isScanning) {
    headline = lang === 'ur' ? 'چارٹ سکین ہو رہا ہے...' : 'SCANNING CHART...';
    accentColor = '#60A5FA';
    bgTint = 'rgba(37, 99, 235, 0.18)';
  } else if (isCooldown && !activeTrade) {
    const minsLeft = Math.max(
      1,
      Math.ceil(Math.max(0, (livePattern?.cooldownStatus?.untilMs ?? 0) - nowMs) / 60_000)
    );
    headline =
      lang === 'ur' ? `🛡 کول ڈاؤن لاک (${minsLeft} منٹ)` : `🛡 COOLDOWN LOCK (${minsLeft}m)`;
    accentColor = '#F59E0B';
    bgTint = 'rgba(245, 158, 11, 0.22)';
    confidenceText = 'PAUSED';
  } else if (tradeCycle) {
    headline = formatCycleHeadline(tradeCycle, lang, nowMs);
    if (tradeCycle.phase === 'PRE_ALERT' && tradeCycle.preAlert) {
      const rem = getCycleRemainingSeconds(tradeCycle, nowMs);
      accentColor = '#38BDF8';
      bgTint = 'rgba(14, 165, 233, 0.22)';
      confidenceText = `IN ~${rem}s`;
    } else if (tradeCycle.phase === 'GET_READY' && tradeCycle.pending) {
      const rem = getCycleRemainingSeconds(tradeCycle, nowMs);
      accentColor = '#38BDF8';
      bgTint = 'rgba(56, 189, 248, 0.22)';
      confidenceText = `READY · ${rem}s`;
    } else if (tradeCycle.phase === 'LOCKED' && tradeCycle.locked) {
      const rem = getCycleRemainingSeconds(tradeCycle, nowMs);
      confidenceText = `${tradeCycle.locked.confidence}%${tierTag ? ` ${tierTag}` : ''} · ${rem}s`;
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
      confidenceText =
        typeof score === 'number'
          ? `${score}/100${tierTag ? ` ${tierTag}` : ''}`
          : livePattern
            ? `${livePattern.checksPassed}/${livePattern.totalChecks}`
            : 'WAIT';
    }
  } else if (effectiveDirection) {
    const expLabel = signal?.suggestedExpiry ?? livePattern?.suggestedExpiry ?? timeframe;
    const expUr = livePattern?.expiryLabelUr ?? expLabel;
    confidenceText = signal
      ? `${signal.confidence}%${tierTag ? ` ${tierTag}` : ''} · ${expLabel}`
      : livePattern
        ? `${livePattern.confidence}%${tierTag ? ` ${tierTag}` : ''} · ${livePattern.checksPassed}/${livePattern.totalChecks}`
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

  const isForexCycle = tradeCycle?.mode === 'forex';
  let subline = isForexCycle
    ? lang === 'ur'
      ? 'فوریکس پر لائیو سگنل کے لیے آٹو سکین آن رکھیں'
      : 'Keep Auto-Scan ON for live BUY / SELL Forex updates'
    : lang === 'ur'
      ? 'کوٹیکس پر لائیو سگنل کے لیے آٹو سکین آن رکھیں'
      : 'Keep Auto-Scan ON for live UP / DOWN updates over Quotex';

  if (isMarketClosed && marketStatus) {
    const reason = lang === 'ur' ? marketStatus.reasonUr : marketStatus.reasonEn;
    subline = reason.length > 56 ? `${reason.slice(0, 53)}...` : reason;
  } else if (activeTrade) {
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
  } else if (tradeCycle?.phase === 'PRE_ALERT' && tradeCycle.preAlert) {
    const rem = getCycleRemainingSeconds(tradeCycle, nowMs);
    const preDir = isForexCycle
      ? tradeCycle.preAlert.direction === 'DOWN'
        ? 'SELL'
        : 'BUY'
      : tradeCycle.preAlert.direction;
    subline = isForexCycle
      ? lang === 'ur'
        ? `تیار ہو جائیں! ~${rem}s میں فوریکس پر ${preDir} آنے والی ہے`
        : `Heads up! Forex ${preDir} forming (~${rem}s) — open Forex pair`
      : lang === 'ur'
        ? `تیار ہو جائیں! ~${rem}s میں ${tradeCycle.preAlert.direction} آنے والی ہے`
        : `Heads up! ${tradeCycle.preAlert.direction} forming (~${rem}s) — open pair on Quotex`;
  } else if (tradeCycle?.phase === 'GET_READY' && tradeCycle.pending) {
    subline =
      lang === 'ur'
        ? `تیار ہو جائیں! ${tradeCycle.pending.patternNameUr} کی ڈبل چیک کنفرمیشن جاری ہے`
        : `Get ready! Double-checking ${tradeCycle.pending.patternName} before lock`;
  } else if (tradeCycle?.phase === 'LOCKED' && tradeCycle.locked) {
    const entryStr = formatPrice(tradeCycle.locked.entryPrice, decimals);
    const isTie = currentPrice === tradeCycle.locked.entryPrice;
    const isProfit =
      !isTie &&
      ((tradeCycle.locked.direction === 'UP' && currentPrice > tradeCycle.locked.entryPrice) ||
        (tradeCycle.locked.direction === 'DOWN' && currentPrice < tradeCycle.locked.entryPrice));
    const liveStatus = isTie ? 'AT ENTRY' : isProfit ? 'IN PROFIT' : 'IN LOSS';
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

export function triggerMobileVibration(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported vibration environments
  }
}

let sharedAudioCtx: AudioContext | null = null;
let cachedSpeechVoices: SpeechSynthesisVoice[] = [];
let speechVoicesHooked = false;
let speechUnlocked = false;
const activeUtterances = new Set<SpeechSynthesisUtterance>();

function ensureSpeechVoicesLoaded(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  try {
    const synth = window.speechSynthesis;
    if (!speechVoicesHooked && typeof synth.addEventListener === 'function') {
      speechVoicesHooked = true;
      synth.addEventListener('voiceschanged', () => {
        try {
          cachedSpeechVoices = synth.getVoices();
        } catch {
          // ignore
        }
      });
    }
    const current = synth.getVoices();
    if (current.length > 0) {
      cachedSpeechVoices = current;
    }
    return cachedSpeechVoices;
  } catch {
    return cachedSpeechVoices;
  }
}

export function unlockAlertAudio(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
        sharedAudioCtx = new AudioCtx();
      }
      if (sharedAudioCtx.state === 'suspended') {
        sharedAudioCtx.resume().catch(() => {});
      }
    }
  } catch {
    // Ignore autoplay restriction errors
  }
  try {
    if ('speechSynthesis' in window) {
      const synth = window.speechSynthesis;
      ensureSpeechVoicesLoaded();
      if (typeof synth.resume === 'function') {
        synth.resume();
      }
      // Prime mobile Chrome/Safari speechSynthesis once inside a user gesture
      if (!speechUnlocked && !synth.speaking) {
        speechUnlocked = true;
        const warm = new SpeechSynthesisUtterance(' ');
        warm.volume = 0;
        warm.rate = 10;
        warm.onend = () => activeUtterances.delete(warm);
        warm.onerror = () => activeUtterances.delete(warm);
        activeUtterances.add(warm);
        synth.speak(warm);
      }
    }
  } catch {
    // Ignore speech synthesis unlock errors
  }
}

function playToneSequence(
  notes: Array<{ freq: number; start: number; duration: number; type?: OscillatorType; gain?: number }>
): void {
  try {
    unlockAlertAudio();
    if (!sharedAudioCtx) return;
    const ctx = sharedAudioCtx;
    const base = ctx.currentTime;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = note.type ?? 'triangle';
      osc.frequency.setValueAtTime(note.freq, base + note.start);
      gainNode.gain.setValueAtTime(note.gain ?? 0.12, base + note.start);
      gainNode.gain.exponentialRampToValueAtTime(0.001, base + note.start + note.duration);
      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(base + note.start);
      osc.stop(base + note.start + note.duration + 0.02);
    }
  } catch {
    // Ignore audio context errors
  }
}

export function formatSpokenAssetName(assetName: string): string {
  return assetName
    .replace('(OTC)', 'OTC')
    .replace(/\//g, ' ')
    .replace(/\bBTC\b/g, 'Bitcoin')
    .replace(/\bETH\b/g, 'Ethereum')
    .replace(/\bXAU\b/g, 'Gold')
    .replace(/\bXAG\b/g, 'Silver')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatSpokenDuration(expiryLabel?: string): string {
  if (!expiryLabel) return '';
  const match = expiryLabel.trim().toLowerCase().match(/^(\d+)\s*(s|m|h|d)?$/);
  if (!match) return expiryLabel;
  const n = Number(match[1]);
  const unit = match[2] ?? 'm';
  if (unit === 's') return `${n} ${n === 1 ? 'second' : 'seconds'}`;
  if (unit === 'h') return `${n} ${n === 1 ? 'hour' : 'hours'}`;
  if (unit === 'd') return `${n} ${n === 1 ? 'day' : 'days'}`;
  return `${n} ${n === 1 ? 'minute' : 'minutes'}`;
}

export interface MinimalVoiceInfo {
  name: string;
  lang: string;
  localService?: boolean;
}

export const PERMANENT_VOICE_PROFILE = {
  gender: 'male' as const,
  serverVoice: 'Charon' as const,
  browserPitch: 0.81,
  browserRate: 0.98,
  countdownPitch: 0.81,
  countdownRate: 1.05,
};

const FEMALE_NEURAL_NAMES = [
  'aria',
  'jenny',
  'sonia',
  'ava',
  'allison',
  'samantha',
  'google uk english female',
  'google us english female',
  'google हिन्दी',
  'neerja',
  'swara',
  'uzma',
  'zira',
  'natasha',
  'clara',
  'karen',
  'victoria',
  'serena',
  'moira',
  'tessa',
  'female',
  'emma',
  'libby',
  'kore',
  'lekha',
  'veena',
  'nicky',
  'shelley',
  'sandy',
  'flo',
  'martha',
  'catherine',
  'marie',
  'zoe',
  'kate',
  'fiona',
  'susan',
  'melina',
  'joelle',
  'stephanie',
  'meera',
  'isha',
  'kavya',
  'heera',
  'raveena',
  'aditi',
  'kajal',
  'ananya',
  'priya',
  'nisha',
  'amira',
  'sara',
  'hannah',
  'linda',
  'amy',
  'joanna',
  'salli',
  'kimberly',
  'kendra',
  'ivy',
  'rachel',
  'emily',
  'hazel',
  'siri female',
  'woman',
];

const MALE_VOICE_NAMES = [
  'andrew',
  'brian',
  'guy',
  'ryan',
  'steffan',
  'davis',
  'christopher',
  'eric',
  'roger',
  'tony',
  'brandon',
  'google uk english male',
  'google us english male',
  'daniel',
  'aaron',
  'oliver',
  'tom',
  'arthur',
  'alex',
  'rishi',
  'george',
  'james',
  'thomas',
  'david',
  'mark',
  'madhur',
  'prabhat',
  'salman',
  'asad',
  'gordon',
  'reed',
  'rocko',
  'fred',
  'martin',
  'albert',
  'ralph',
  'eddy',
  'bruce',
  'matthew',
  'joey',
  'justin',
  'kevin',
  'russell',
  'liam',
  'william',
  'nathan',
  'evan',
  'evan (enhanced)',
  'lee',
  'jamie',
  'malcolm',
  'omar',
  'hamza',
  'bilal',
  'siri male',
  'male',
  'man',
];

// Android Google/Samsung TTS female voice code tokens (must NEVER be used!)
const ANDROID_FEMALE_VOICE_CODES = [
  'sfg',
  'tpc',
  'sfb',
  'gba',
  'gbb',
  'gbc',
  'rja',
  'rjb',
  'rjc',
  'ahp',
  'end',
  'ene',
  'enf',
  'enm',
  'iob',
  'iol',
  'iog',
  'fis',
  'iow',
  'fia',
  'gaf',
  'vaf',
  'taf',
  'saf',
];

// Known Android Google TTS male voice codes
const ANDROID_MALE_VOICE_CODES = [
  'tpd',
  'tpf',
  'iom',
  'rjs',
  'gbd',
  'ahc',
  'enc',
  'eng',
  'iod',
];

function hasWordToken(text: string, token: string): boolean {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(text);
}

export function isFemaleVoiceName(name: string): boolean {
  const n = (name || '').toLowerCase();
  if (!n) return false;
  if (n.includes('female') || hasWordToken(n, 'woman') || hasWordToken(n, 'girl')) return true;
  if (ANDROID_FEMALE_VOICE_CODES.some((code) => hasWordToken(n, code))) return true;
  // Unqualified Android default English/Urdu Google voices are female by default
  if (
    /^google\s+(us\s+english|uk\s+english|urdu|हिन्दी|hindi)$/i.test(n.trim()) ||
    /^english\s*\((united states|united kingdom|india)\)$/i.test(n.trim())
  ) {
    return true;
  }
  return FEMALE_NEURAL_NAMES.some(
    (f) => f !== 'female' && f !== 'woman' && (f.includes(' ') ? n.includes(f) : hasWordToken(n, f))
  );
}

export function isVerifiedMaleVoiceName(name: string): boolean {
  const n = (name || '').toLowerCase();
  if (!n || isFemaleVoiceName(n)) return false;
  if (n.includes('male') && !n.includes('female')) return true;
  if (ANDROID_MALE_VOICE_CODES.some((code) => hasWordToken(n, code))) return true;
  return MALE_VOICE_NAMES.some(
    (k) =>
      k !== 'male' &&
      k !== 'man' &&
      (k.includes(' ') ? n.includes(k) : hasWordToken(n, k))
  );
}

export function selectNaturalMaleVoice<T extends MinimalVoiceInfo>(
  voices: T[],
  lang: Language = 'en'
): T | null {
  if (!Array.isArray(voices) || voices.length === 0) return null;

  // Hard filter: strictly prefer verified male voices, never female Android/iOS defaults
  const verifiedMalePool = voices.filter((v) => isVerifiedMaleVoiceName(v.name || ''));
  const nonFemalePool = voices.filter((v) => !isFemaleVoiceName(v.name || ''));
  const pool = verifiedMalePool.length > 0 ? verifiedMalePool : nonFemalePool;
  if (pool.length === 0) return null;

  let best: T | null = null;
  let bestScore = -Infinity;

  for (const voice of pool) {
    const lowerName = (voice.name || '').toLowerCase();
    const lowerLang = (voice.lang || '').toLowerCase();
    let score = 0;

    const explicitlyMale = isVerifiedMaleVoiceName(lowerName);
    if (explicitlyMale) score += 90;
    if (lowerName.includes('natural') || lowerName.includes('online')) score += 32;
    if (
      lowerName.includes('google uk english male') ||
      lowerName.includes('google us english male') ||
      hasWordToken(lowerName, 'daniel') ||
      hasWordToken(lowerName, 'andrew') ||
      hasWordToken(lowerName, 'brian') ||
      hasWordToken(lowerName, 'ryan') ||
      hasWordToken(lowerName, 'rishi') ||
      hasWordToken(lowerName, 'aaron') ||
      hasWordToken(lowerName, 'arthur') ||
      hasWordToken(lowerName, 'prabhat') ||
      hasWordToken(lowerName, 'asad') ||
      hasWordToken(lowerName, 'salman')
    ) {
      score += 24;
    }
    if (lowerName.includes('google')) score += 14;
    if (lowerName.includes('apple') || lowerName.includes('enhanced') || lowerName.includes('premium')) score += 16;
    if (isFemaleVoiceName(lowerName)) score -= 250;
    if (lowerName.includes('espeak') || lowerName.includes('compact') || lowerName.includes('robot')) score -= 60;

    if (lang === 'ur' && (lowerLang.startsWith('ur') || lowerLang.startsWith('hi') || lowerLang.includes('en-in'))) {
      score += explicitlyMale ? 22 : 4;
    } else if (lowerLang.startsWith('en-gb') || lowerLang.startsWith('en-us') || lowerLang.startsWith('en')) {
      score += 14;
    }

    if (score > bestScore) {
      bestScore = score;
      best = voice;
    }
  }

  return best;
}

export function selectNaturalFemaleVoice<T extends MinimalVoiceInfo>(
  voices: T[],
  lang: Language = 'en'
): T | null {
  // PERMANENT MALE-ONLY LOCK: Never select or return a female voice anywhere in the app.
  return selectNaturalMaleVoice(voices, lang);
}

export type VoiceMarketMode = 'forex' | 'otc';

export function buildVoiceAnnouncement(params: {
  event: 'PRE_ALERT' | 'GET_READY' | 'ENTRY' | 'SETTLED' | 'MARKET_CLOSED' | 'MARKET_UPDATE';
  assetName: string;
  direction?: 'UP' | 'DOWN' | 'SKIP';
  outcome?: 'PROFIT' | 'LOSS' | 'TIE';
  confidence?: number;
  expiryLabel?: string;
  leadSeconds?: number;
  trend?: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
  marketMode?: VoiceMarketMode;
  pipSummary?: string;
  vipTier?: 'GOLD' | 'BTC' | null;
  lang: Language;
}): string {
  const spokenAsset = formatSpokenAssetName(params.assetName);
  const spokenDuration = formatSpokenDuration(params.expiryLabel);
  const isOtcName = /\bOTC\b|\(OTC\)/i.test(params.assetName);
  const isForex = params.marketMode === 'forex' || (params.marketMode !== 'otc' && !isOtcName && params.event === 'PRE_ALERT');
  const forexDir = params.direction === 'DOWN' ? 'SELL' : 'BUY';

  if (params.event === 'MARKET_CLOSED') {
    if (params.marketMode === 'forex') {
      return params.lang === 'ur'
        ? `Forex market ${spokenAsset} band hai. Abhi koi Forex signal nahi diya ja raha.`
        : `Forex market ${spokenAsset} is closed right now. No Forex trade signals will be issued.`;
    }
    return params.lang === 'ur'
      ? `${spokenAsset} market band hai. Abhi koi signal nahi diya ja raha.`
      : `${spokenAsset} market is closed right now. No trade signals will be issued.`;
  }

  if (params.event === 'MARKET_UPDATE') {
    const conf = typeof params.confidence === 'number' && params.confidence > 0 ? `, ${params.confidence} percent confidence` : '';
    const dur = spokenDuration || '1 minute';
    if (params.direction === 'UP' || params.direction === 'DOWN') {
      if (params.marketMode === 'forex') {
        return params.lang === 'ur'
          ? `Forex live market ${spokenAsset} khuli hai. Confirm ${forexDir} setup${conf}, ${dur} ke liye.`
          : `Forex market ${spokenAsset} is live. Confirmed ${forexDir} setup${conf} for ${dur}.`;
      }
      return params.lang === 'ur'
        ? `${spokenAsset} live market khuli hai. Confirm ${params.direction} trade${conf}, ${dur} ke liye.`
        : `${spokenAsset} market is live. Confirmed ${params.direction} setup${conf} for ${dur}.`;
    }
    const trendNote =
      params.trend === 'UPTREND'
        ? params.lang === 'ur'
          ? 'Trend up hai.'
          : 'Trend is bullish.'
        : params.trend === 'DOWNTREND'
          ? params.lang === 'ur'
            ? 'Trend down hai.'
            : 'Trend is bearish.'
          : params.lang === 'ur'
            ? 'Market sideways hai.'
            : 'Market is sideways.';
    if (params.marketMode === 'forex') {
      return params.lang === 'ur'
        ? `Forex live market ${spokenAsset} khuli hai. ${trendNote} Confirm Forex setup ka intezar karein.`
        : `Forex market ${spokenAsset} is open. ${trendNote} Waiting for a confirmed Forex setup.`;
    }
    return params.lang === 'ur'
      ? `${spokenAsset} live market khuli hai. ${trendNote} Confirm signal ka intezar karein.`
      : `${spokenAsset} live market is open. ${trendNote} Waiting for a confirmed setup.`;
  }

  if (params.event === 'PRE_ALERT') {
    const dir = params.direction === 'DOWN' ? 'DOWN' : 'UP';
    const lead = params.leadSeconds ?? 15;
    const durSuffix = spokenDuration ? ` for ${spokenDuration}` : '';
    if (isForex) {
      return params.lang === 'ur'
        ? `Tayar ho jayein! ${lead} second mein Forex par ${spokenAsset} mein ${forexDir} trade${spokenDuration ? `, ${spokenDuration} ke liye` : ''} aanay wali hai. Forex pair khol lein.`
        : `Heads up! Forex ${forexDir} setup forming on ${spokenAsset} in ${lead} seconds${durSuffix}. Open the Forex pair now.`;
    }
    return params.lang === 'ur'
      ? `Tayar ho jayein! ${lead} second mein ${spokenAsset} par ${dir} trade${spokenDuration ? `, ${spokenDuration} ke liye` : ''} aanay wali hai. Quotex pair khol lein.`
      : `Heads up! Next ${dir} trade forming on ${spokenAsset} in ${lead} seconds${durSuffix}. Open the pair on Quotex now.`;
  }

  if (params.event === 'GET_READY') {
    const dir = params.direction === 'DOWN' ? 'DOWN' : 'UP';
    if (params.marketMode === 'forex') {
      return params.lang === 'ur'
        ? `Bas tayar rahein! Forex par ${spokenAsset} mein confirm ${forexDir} entry ban rahi hai.`
        : `Get ready! Confirming Forex ${forexDir} entry on ${spokenAsset} right now.`;
    }
    return params.lang === 'ur'
      ? `Bas tayar rahein! ${spokenAsset} par confirm ${dir} entry ban rahi hai.`
      : `Get ready! Confirming ${dir} trade on ${spokenAsset} right now.`;
  }

  if (params.event === 'ENTRY') {
    const dir = params.direction === 'DOWN' ? 'DOWN' : 'UP';
    const conf = typeof params.confidence === 'number' ? `, ${params.confidence} percent` : '';
    const dur = spokenDuration || '1 minute';
    const vipPrefix = params.vipTier ? `VIP ${params.vipTier === 'GOLD' ? 'Gold' : 'BTC'} confirmed! ` : '';
    if (params.marketMode === 'forex') {
      const pipNote = params.pipSummary ? ` ${params.pipSummary}` : '';
      return params.lang === 'ur'
        ? `${vipPrefix}Well, start trade now! Forex entry confirm! Ab ${spokenAsset} par ${forexDir} trade lagayein, ${dur}${conf}.${pipNote}`
        : `${vipPrefix}Well, start trade now! Forex trade confirmed! Take ${forexDir} on ${spokenAsset} for ${dur}${conf}.${pipNote}`;
    }
    const isUltraShortOtc = /^(5s|10s|15s|30s)$/i.test(String(params.expiryLabel ?? '').trim());
    if (isUltraShortOtc) {
      return params.lang === 'ur'
        ? `${vipPrefix}${spokenAsset}, ${dir}, ${dur}!`
        : `${vipPrefix}${dir} on ${spokenAsset}, ${dur}!`;
    }
    return params.lang === 'ur'
      ? `${vipPrefix}Well, start trade now! Confirmed! Ab ${spokenAsset} par ${dir} trade lagayein, ${dur}${conf}. ${dur} baad profit par trade close karein.`
      : `${vipPrefix}Well, start trade now! Confirmed! Take ${dir} on ${spokenAsset} for ${dur}${conf}. End trade after ${dur} on profit target.`;
  }

  // SETTLED
  if (params.outcome === 'PROFIT') {
    if (params.marketMode === 'forex') {
      return params.lang === 'ur'
        ? `Win! Forex ${spokenAsset} par profit ho gaya! Position close karein! Agli Forex trade ke liye tayar.`
        : `Win! Forex profit on ${spokenAsset}. Position closed — ready for next Forex setup!`;
    }
    return params.lang === 'ur'
      ? `Win! ${spokenAsset} par profit ho gaya! Trade end karein aur close kar dein! Let's start next trade!`
      : `Win! Profit on ${spokenAsset}. Trade ended — close position! Let's start next trade!`;
  }
  if (params.outcome === 'LOSS') {
    if (params.marketMode === 'forex') {
      return params.lang === 'ur'
        ? `Loss on Forex ${spokenAsset}. Position close karein. Filter sakht kar diya. Agli Forex trade ka intezar karein.`
        : `Loss on Forex ${spokenAsset}. Position closed. Tightening filter. Ready for next Forex setup!`;
    }
    return params.lang === 'ur'
      ? `Loss on ${spokenAsset}. Trade ended — close karein. Filter sakht kar diya. Let's start next trade!`
      : `Loss on ${spokenAsset}. Trade ended — close trade. Adjusting filter. Let's start next trade!`;
  }
  if (params.marketMode === 'forex') {
    return params.lang === 'ur'
      ? `Forex ${spokenAsset} breakeven par close ho gaya. Agli Forex trade ka intezar karein.`
      : `Forex trade on ${spokenAsset} closed at breakeven. Ready for next Forex setup!`;
  }
  return params.lang === 'ur'
    ? `Tie on ${spokenAsset}. Trade ended — close trade! Let's start next trade!`
    : `Tie on ${spokenAsset}. Trade ended — close trade! Let's start next trade!`;
}

export type AlertPriorityEvent =
  | 'ENTRY'
  | 'SETTLED'
  | 'TOGGLE'
  | 'MARKET_CLOSED'
  | 'MARKET_UPDATE'
  | 'GET_READY'
  | 'PRE_ALERT'
  | 'SKIP';

export interface CalmAlertItem {
  event: AlertPriorityEvent;
  text: string;
  lang: Language;
  dedupeKey: string;
  enqueuedAt: number;
}

export interface CalmAlertQueueState {
  isSpeaking: boolean;
  active: CalmAlertItem | null;
  pending: CalmAlertItem | null;
  recentKeys: Record<string, number>;
}

const ALERT_PRIORITY: Record<AlertPriorityEvent, number> = {
  ENTRY: 5,
  TOGGLE: 5,
  SETTLED: 4,
  MARKET_CLOSED: 3,
  MARKET_UPDATE: 2,
  GET_READY: 2,
  PRE_ALERT: 1,
  SKIP: 0,
};

export function createCalmAlertQueueState(): CalmAlertQueueState {
  return {
    isSpeaking: false,
    active: null,
    pending: null,
    recentKeys: {},
  };
}

export function enqueueCalmVoiceAlert(
  state: CalmAlertQueueState,
  item: Omit<CalmAlertItem, 'enqueuedAt'>,
  nowMs: number,
  dedupeWindowMs = 4500,
  hasActiveTradeLock = false
): {
  nextState: CalmAlertQueueState;
  action: 'SPEAK_NOW' | 'PREEMPT_ENTRY' | 'QUEUED' | 'DROPPED_DUPLICATE' | 'DROPPED_LOWER_PRIORITY';
} {
  if (
    hasActiveTradeLock &&
    item.event !== 'ENTRY' &&
    item.event !== 'SETTLED' &&
    item.event !== 'TOGGLE' &&
    item.event !== 'MARKET_CLOSED'
  ) {
    return { nextState: state, action: 'DROPPED_LOWER_PRIORITY' };
  }

  const cleanedKeys: Record<string, number> = {};
  for (const [k, ts] of Object.entries(state.recentKeys)) {
    if (nowMs - ts < 15_000) cleanedKeys[k] = ts;
  }

  const lastSame = cleanedKeys[item.dedupeKey];
  if (typeof lastSame === 'number' && nowMs - lastSame < dedupeWindowMs) {
    return { nextState: { ...state, recentKeys: cleanedKeys }, action: 'DROPPED_DUPLICATE' };
  }

  const fullItem: CalmAlertItem = { ...item, enqueuedAt: nowMs };
  cleanedKeys[item.dedupeKey] = nowMs;

  if (!state.isSpeaking || !state.active) {
    return {
      nextState: {
        isSpeaking: true,
        active: fullItem,
        pending: null,
        recentKeys: cleanedKeys,
      },
      action: 'SPEAK_NOW',
    };
  }

  // Preempt active speech when a brand-new ENTRY, TOGGLE, or MARKET_CLOSED alert arrives over a lower-priority alert
  if (
    (fullItem.event === 'ENTRY' || fullItem.event === 'TOGGLE' || fullItem.event === 'MARKET_CLOSED') &&
    ALERT_PRIORITY[fullItem.event] >= ALERT_PRIORITY[state.active.event] &&
    fullItem.dedupeKey !== state.active.dedupeKey
  ) {
    return {
      nextState: {
        isSpeaking: true,
        active: fullItem,
        pending: null,
        recentKeys: cleanedKeys,
      },
      action: 'PREEMPT_ENTRY',
    };
  }

  // Keep calm: never cancel active voice; hold at most 1 highest-priority pending follow-up
  const pendingPri = state.pending ? ALERT_PRIORITY[state.pending.event] : -1;
  const newPri = ALERT_PRIORITY[fullItem.event];
  if (newPri < pendingPri || fullItem.event === 'SKIP') {
    return { nextState: { ...state, recentKeys: cleanedKeys }, action: 'DROPPED_LOWER_PRIORITY' };
  }

  return {
    nextState: {
      ...state,
      pending: fullItem,
      recentKeys: cleanedKeys,
    },
    action: 'QUEUED',
  };
}

export function completeCalmVoiceAlert(state: CalmAlertQueueState): {
  nextState: CalmAlertQueueState;
  nextToSpeak: CalmAlertItem | null;
} {
  if (state.pending) {
    return {
      nextState: {
        ...state,
        isSpeaking: true,
        active: state.pending,
        pending: null,
      },
      nextToSpeak: state.pending,
    };
  }
  return {
    nextState: {
      ...state,
      isSpeaking: false,
      active: null,
      pending: null,
    },
    nextToSpeak: null,
  };
}

const clientAudioUrlCache = new Map<string, string>();
let serverVoiceCooldownUntil = 0;
let activeAudioEl: HTMLAudioElement | null = null;
let calmQueueState = createCalmAlertQueueState();
let safetySpeakTimer: number | null = null;
let lastChimePlayedAt = 0;
let voiceActiveTradeLock = false;
const voiceActivityListeners = new Set<(speaking: boolean) => void>();
let lastEmittedVoiceSpeaking = false;

function emitVoiceSpeaking(speaking: boolean): void {
  if (lastEmittedVoiceSpeaking === speaking) return;
  lastEmittedVoiceSpeaking = speaking;
  voiceActivityListeners.forEach((fn) => {
    try {
      fn(speaking);
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeVoiceActivity(listener: (speaking: boolean) => void): () => void {
  voiceActivityListeners.add(listener);
  return () => {
    voiceActivityListeners.delete(listener);
  };
}

export function isVoiceCurrentlySpeaking(): boolean {
  return Boolean(calmQueueState.active || isVoiceFetchInFlight);
}

export function setVoiceActiveTradeLock(locked: boolean): void {
  voiceActiveTradeLock = locked;
}

export function resetVoiceQueueForTesting(): void {
  calmQueueState = createCalmAlertQueueState();
  lastChimePlayedAt = 0;
  voiceActiveTradeLock = false;
  lastEmittedVoiceSpeaking = false;
}

function shouldPlayChime(priority: AlertPriorityEvent): boolean {
  const now = Date.now();
  const minGap = priority === 'ENTRY' || priority === 'TOGGLE' ? 500 : priority === 'MARKET_CLOSED' ? 1200 : 1800;
  if (now - lastChimePlayedAt < minGap) return false;
  lastChimePlayedAt = now;
  return true;
}

function scheduleFollowUpCompletion(tokenText: string): void {
  if (typeof window === 'undefined') return;
  if (safetySpeakTimer !== null) {
    window.clearTimeout(safetySpeakTimer);
    safetySpeakTimer = null;
  }
  // Safety fallback in case SpeechSynthesis.onend doesn't fire on restricted browsers
  const estMs = Math.min(7500, Math.max(2400, tokenText.length * 70));
  safetySpeakTimer = window.setTimeout(() => {
    safetySpeakTimer = null;
    if (calmQueueState.active?.text === tokenText) {
      finishActiveVoiceAndFlush();
    }
  }, estMs);
}

function finishActiveVoiceAndFlush(): void {
  if (typeof window !== 'undefined' && safetySpeakTimer !== null) {
    window.clearTimeout(safetySpeakTimer);
    safetySpeakTimer = null;
  }
  const { nextState, nextToSpeak } = completeCalmVoiceAlert(calmQueueState);
  calmQueueState = nextState;
  if (nextToSpeak && typeof window !== 'undefined') {
    window.setTimeout(() => {
      dispatchVoicePlayback(nextToSpeak.text, nextToSpeak.lang, false);
    }, 220);
  } else {
    emitVoiceSpeaking(false);
  }
}

let isVoiceFetchInFlight = false;

function stopAllSpeechOverlap(): void {
  if (typeof window === 'undefined') return;
  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // Ignore synth cancel errors
  }
  if (activeAudioEl) {
    try {
      activeAudioEl.onended = null;
      activeAudioEl.onerror = null;
      activeAudioEl.pause();
    } catch {
      // Ignore audio pause errors
    }
    activeAudioEl = null;
  }
}

function speakWithPermanentMaleVoice(text: string, lang: Language = 'en', forceCancel = false): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    finishActiveVoiceAndFlush();
    return;
  }
  // Single-channel mutex: never speak browser TTS while studio male audio is playing or fetching
  if (!forceCancel && (activeAudioEl || isVoiceFetchInFlight)) {
    finishActiveVoiceAndFlush();
    return;
  }
  try {
    const synth = window.speechSynthesis;
    const voices = ensureSpeechVoicesLoaded();
    const chosen = selectNaturalMaleVoice(voices, lang);

    // STRICT PERMANENT MALE-ONLY GUARD:
    // If browser has NO verified male voice (e.g., iOS Safari only loaded Samantha/Siri Female or returned []),
    // NEVER speak in a female voice! Abort silently so zero female audio can EVER come out.
    if (!chosen || !isVerifiedMaleVoiceName(chosen.name)) {
      finishActiveVoiceAndFlush();
      return;
    }

    const doSpeak = () => {
      try {
        if (activeAudioEl) {
          finishActiveVoiceAndFlush();
          return;
        }
        if (typeof synth.resume === 'function') {
          synth.resume();
        }
        const utter = new SpeechSynthesisUtterance(text);
        utter.voice = chosen;
        utter.lang = chosen.lang;
        utter.rate = PERMANENT_VOICE_PROFILE.browserRate;
        utter.pitch = PERMANENT_VOICE_PROFILE.browserPitch;
        utter.volume = 1.0;
        // Retain utterance reference to prevent Chromium garbage-collection dropping audio mid-sentence
        activeUtterances.add(utter);
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          activeUtterances.delete(utter);
          finishActiveVoiceAndFlush();
        };
        utter.onend = done;
        utter.onerror = done;
        scheduleFollowUpCompletion(text);
        synth.speak(utter);
      } catch {
        finishActiveVoiceAndFlush();
      }
    };

    if (synth.speaking || synth.pending) {
      synth.cancel();
      window.setTimeout(doSpeak, 70);
    } else {
      doSpeak();
    }
  } catch {
    finishActiveVoiceAndFlush();
  }
}

export function resolveStaticMaleClipUrl(text: string): string | null {
  const lower = text.trim().toLowerCase();
  if (lower.includes('forex voice alerts enabled') || lower.includes('forex voice alerts chalu')) {
    return '/audio/voice-on-forex.mp3';
  }
  if (lower.includes('ab bot voice alerts enabled') || lower.includes('ab bot voice alerts chalu')) {
    return '/audio/voice-on-ab.mp3';
  }
  if (lower.startsWith('well, start trade now')) {
    return '/audio/start-trade-now.mp3';
  }
  if (lower.startsWith('get ready') || lower.startsWith('bas tayar rahein')) {
    return '/audio/get-ready.mp3';
  }
  return null;
}

function playAudioUrl(url: string, _forceCancel = false, finishQueue = true): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      // HARD SINGLE-CHANNEL LOCK: Always kill ANY running speechSynthesis or previous Audio before starting!
      stopAllSpeechOverlap();
      const audio = new Audio(url);
      activeAudioEl = audio;
      let resolved = false;
      const done = () => {
        if (activeAudioEl === audio) activeAudioEl = null;
        if (finishQueue) finishActiveVoiceAndFlush();
      };
      audio.onended = done;
      audio.onerror = done;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (!resolved) {
              resolved = true;
              resolve(true);
            }
          })
          .catch(() => {
            if (activeAudioEl === audio) activeAudioEl = null;
            if (!resolved) {
              resolved = true;
              resolve(false);
            }
          });
      } else {
        resolve(true);
      }
    } catch {
      resolve(false);
    }
  });
}

function wrapPcm16ToWav(pcmBytes: Uint8Array, sampleRate = 24000): Uint8Array {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.byteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcmBytes.byteLength, true);
  const out = new Uint8Array(44 + pcmBytes.byteLength);
  out.set(new Uint8Array(header), 0);
  out.set(pcmBytes, 44);
  return out;
}

function playWavBase64(base64: string, forceCancel = false): Promise<boolean> {
  try {
    const clean = base64.includes(',') ? base64.split(',')[1] ?? base64 : base64;
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

    let mime = 'audio/wav';
    let payload: Uint8Array = bytes;
    if (bytes.length >= 4 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
      mime = 'audio/wav';
    } else if (
      (bytes.length >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
      (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
    ) {
      mime = 'audio/mpeg';
    } else if (bytes.length >= 4 && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
      mime = 'audio/ogg';
    } else {
      // Raw PCM16 from Gemini TTS -> wrap into valid RIFF/WAV header for Android Chrome compatibility
      payload = wrapPcm16ToWav(bytes, 24000);
      mime = 'audio/wav';
    }

    const blobCopy = new Uint8Array(payload.byteLength);
    blobCopy.set(payload);
    const blob = new Blob([blobCopy.buffer], { type: mime });
    const objectUrl = URL.createObjectURL(blob);
    return playAudioUrl(objectUrl, forceCancel, true).finally(() => {
      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // ignore
        }
      }, 25_000);
    });
  } catch {
    return playAudioUrl(`data:audio/wav;base64,${base64}`, forceCancel, true);
  }
}

function dispatchVoicePlayback(text: string, lang: Language, forceCancel: boolean): void {
  if (typeof window === 'undefined') return;
  emitVoiceSpeaking(true);
  if (forceCancel) {
    stopAllSpeechOverlap();
  }
  const key = text.trim().toLowerCase();
  const staticClip = resolveStaticMaleClipUrl(text);
  const isInstantStaticClip =
    staticClip === '/audio/voice-on-ab.mp3' ||
    staticClip === '/audio/voice-on-forex.mp3' ||
    staticClip === '/audio/get-ready.mp3';

  // Instant, zero-quota genuine studio male Charon clip (works everywhere: Vercel, GitHub, iOS, Android)
  if (isInstantStaticClip && staticClip) {
    scheduleFollowUpCompletion(text);
    void playAudioUrl(staticClip, true, true).then((ok) => {
      if (!ok) speakWithPermanentMaleVoice(text, lang, true);
    });
    return;
  }

  const cached = clientAudioUrlCache.get(key);
  if (cached) {
    scheduleFollowUpCompletion(text);
    void playWavBase64(cached, true).then((ok) => {
      if (!ok) speakWithPermanentMaleVoice(text, lang, true);
    });
    return;
  }

  const fallbackWithStaticIntro = () => {
    if (staticClip) {
      scheduleFollowUpCompletion(text);
      void playAudioUrl(staticClip, true, true).then((ok) => {
        if (!ok) speakWithPermanentMaleVoice(text, lang, true);
      });
      return;
    }
    speakWithPermanentMaleVoice(text, lang, true);
  };

  if (Date.now() >= serverVoiceCooldownUntil) {
    isVoiceFetchInFlight = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5500);
    fetch('/api/voice', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, lang, voice: PERMANENT_VOICE_PROFILE.serverVoice }),
      signal: controller.signal,
    })
      .then(async (resp) => {
        window.clearTimeout(timer);
        isVoiceFetchInFlight = false;
        if (!resp.ok) throw new Error('voice unavailable');
        const json = (await resp.json()) as { available?: boolean; audioBase64?: string };
        if (json.available && json.audioBase64) {
          if (clientAudioUrlCache.size >= 40) {
            const first = clientAudioUrlCache.keys().next().value;
            if (first) clientAudioUrlCache.delete(first);
          }
          clientAudioUrlCache.set(key, json.audioBase64);
          scheduleFollowUpCompletion(text);
          const ok = await playWavBase64(json.audioBase64, true);
          if (!ok) fallbackWithStaticIntro();
          return;
        }
        serverVoiceCooldownUntil = Date.now() + 30_000;
        fallbackWithStaticIntro();
      })
      .catch(() => {
        window.clearTimeout(timer);
        isVoiceFetchInFlight = false;
        serverVoiceCooldownUntil = Date.now() + 30_000;
        fallbackWithStaticIntro();
      });
    return;
  }

  fallbackWithStaticIntro();
}

export function speakTradeVoice(
  text: string,
  lang: Language = 'en',
  priority: AlertPriorityEvent = 'ENTRY',
  dedupeKey?: string,
  options?: { bypassTradeLock?: boolean; dedupeWindowMs?: number }
): void {
  if (typeof window === 'undefined') return;
  const resolvedKey = dedupeKey ?? `${priority}:${text.trim().toLowerCase()}`;
  const { nextState, action } = enqueueCalmVoiceAlert(
    calmQueueState,
    { event: priority, text, lang, dedupeKey: resolvedKey },
    Date.now(),
    options?.dedupeWindowMs ?? 4500,
    options?.bypassTradeLock ? false : voiceActiveTradeLock
  );
  calmQueueState = nextState;

  if (action === 'SPEAK_NOW') {
    dispatchVoicePlayback(text, lang, false);
  } else if (action === 'PREEMPT_ENTRY') {
    dispatchVoicePlayback(text, lang, true);
  }
}

/**
 * Early 5-20s pre-alert tone + natural male voice giving the trader advance time to open the pair!
 */
export function playPreAlertChimeAndVoice(
  direction: 'UP' | 'DOWN',
  assetName: string,
  leadSeconds: number,
  lang: Language,
  soundEnabled: boolean,
  speakVoice: boolean,
  expiryLabel?: string,
  marketMode?: VoiceMarketMode
): void {
  if (voiceActiveTradeLock) return;
  if (soundEnabled && shouldPlayChime('PRE_ALERT')) {
    triggerMobileVibration([80, 60, 80]);
    playToneSequence([
      { freq: 523.25, start: 0, duration: 0.11, type: 'sine', gain: 0.08 },
      { freq: 783.99, start: 0.13, duration: 0.16, type: 'sine', gain: 0.09 },
    ]);
  }
  if (!speakVoice) return;
  speakTradeVoice(
    buildVoiceAnnouncement({
      event: 'PRE_ALERT',
      assetName,
      direction,
      leadSeconds,
      expiryLabel,
      marketMode,
      lang,
    }),
    lang,
    'PRE_ALERT',
    `PRE_ALERT:${marketMode ?? 'auto'}:${assetName}:${direction}`
  );
}

/**
 * Distinct rising pre-alert horn + double mobile vibration telling Abubakar: "Get Ready!"
 */
export function playGetReadyHornAlert(
  direction: 'UP' | 'DOWN',
  assetName: string,
  lang: Language,
  soundEnabled: boolean,
  speakVoice: boolean,
  marketMode?: VoiceMarketMode
): void {
  if (voiceActiveTradeLock) return;
  if (soundEnabled && shouldPlayChime('GET_READY')) {
    triggerMobileVibration([110, 70, 110]);
    playToneSequence([
      { freq: 587.33, start: 0, duration: 0.14, type: 'sawtooth', gain: 0.08 },
      { freq: 880.0, start: 0.16, duration: 0.22, type: 'sawtooth', gain: 0.09 },
    ]);
  }

  if (!speakVoice) return;
  speakTradeVoice(
    buildVoiceAnnouncement({
      event: 'GET_READY',
      assetName,
      direction,
      marketMode,
      lang,
    }),
    lang,
    'GET_READY',
    `GET_READY:${marketMode ?? 'auto'}:${assetName}:${direction}`
  );
}

/**
 * Strong entry confirmation chime + firm mobile vibration + spoken pair & direction announcement!
 */
export function playConfirmedEntryAlert(
  direction: 'UP' | 'DOWN',
  assetName: string,
  confidence: number,
  lang: Language,
  soundEnabled: boolean,
  speakVoice: boolean,
  expiryLabel?: string,
  marketMode?: VoiceMarketMode,
  pipSummary?: string,
  vipTier?: 'GOLD' | 'BTC' | null
): void {
  if (soundEnabled && shouldPlayChime('ENTRY')) {
    triggerMobileVibration([220, 80, 260]);
    if (direction === 'UP') {
      playToneSequence([
        { freq: 523.25, start: 0, duration: 0.12, type: 'triangle', gain: 0.13 },
        { freq: 659.25, start: 0.11, duration: 0.12, type: 'triangle', gain: 0.13 },
        { freq: 1046.5, start: 0.22, duration: 0.28, type: 'triangle', gain: 0.14 },
      ]);
    } else {
      playToneSequence([
        { freq: 783.99, start: 0, duration: 0.12, type: 'triangle', gain: 0.13 },
        { freq: 587.33, start: 0.11, duration: 0.12, type: 'triangle', gain: 0.13 },
        { freq: 392.0, start: 0.22, duration: 0.28, type: 'triangle', gain: 0.14 },
      ]);
    }
  }

  if (!speakVoice) return;
  speakTradeVoice(
    buildVoiceAnnouncement({
      event: 'ENTRY',
      assetName,
      direction,
      confidence,
      expiryLabel,
      marketMode,
      pipSummary,
      vipTier,
      lang,
    }),
    lang,
    'ENTRY',
    `ENTRY:${marketMode ?? 'auto'}:${assetName}:${direction}`
  );
}

/**
 * Fires during the first 6 seconds after a trade LOCKS on the board so the trader
 * unmistakably hears the trade has started and sees the initial back-countdown even while multitasking.
 */
export function playTradeStartCountdownTick(
  secondsLeftInStartWindow: number,
  direction: 'UP' | 'DOWN',
  soundEnabled: boolean,
  speakVoice: boolean,
  lang: Language = 'en'
): void {
  if (typeof window === 'undefined') return;
  const sec = Math.max(0, Math.min(6, Math.round(secondsLeftInStartWindow)));
  if (sec <= 0) return;

  if (soundEnabled) {
    // Crisp, distinct ascending/descending tick tone each second of the 6s start window
    const freq =
      sec === 1
        ? direction === 'UP'
          ? 1046.5
          : 783.99
        : 620 + (6 - sec) * 55;
    playToneSequence([
      { freq, start: 0, duration: sec === 1 ? 0.16 : 0.08, type: 'triangle', gain: sec === 1 ? 0.12 : 0.075 },
    ]);
    if (sec === 6 || sec === 3 || sec === 1) {
      triggerMobileVibration([sec === 1 ? 140 : 60]);
    }
  }

  // Only speak the remaining back-countdown seconds when NO audio is playing/fetching AND browser has a VERIFIED male voice.
  // Never risk overlapping a studio Charon clip OR falling back to a phone female voice during countdown!
  if (speakVoice && 'speechSynthesis' in window && !activeAudioEl && !isVoiceFetchInFlight) {
    try {
      const synth = window.speechSynthesis;
      if (!synth.speaking && !synth.pending) {
        const voices = ensureSpeechVoicesLoaded();
        const chosen = selectNaturalMaleVoice(voices, lang);
        if (chosen && isVerifiedMaleVoiceName(chosen.name)) {
          const text =
            sec === 1
              ? lang === 'ur'
                ? '1 second — trade live!'
                : '1 — trade live!'
              : `${sec}`;
          const utter = new SpeechSynthesisUtterance(text);
          utter.voice = chosen;
          utter.lang = chosen.lang;
          utter.rate = PERMANENT_VOICE_PROFILE.countdownRate;
          utter.pitch = PERMANENT_VOICE_PROFILE.countdownPitch;
          utter.volume = 0.95;
          synth.speak(utter);
        }
      }
    } catch {
      // Never block live trade countdown on TTS exceptions
    }
  }
}

export function playCycleSettledAlert(
  outcome: 'PROFIT' | 'LOSS' | 'TIE',
  soundEnabled: boolean,
  assetName = '',
  lang: Language = 'en',
  speakVoice = false,
  marketMode?: VoiceMarketMode
): void {
  if (soundEnabled && shouldPlayChime('SETTLED')) {
    triggerMobileVibration(outcome === 'PROFIT' ? [90, 60, 90] : 140);
    if (outcome === 'PROFIT') {
      playToneSequence([
        { freq: 659.25, start: 0, duration: 0.12, type: 'sine', gain: 0.1 },
        { freq: 987.77, start: 0.12, duration: 0.22, type: 'sine', gain: 0.1 },
      ]);
    } else {
      playToneSequence([{ freq: 330.0, start: 0, duration: 0.22, type: 'sine', gain: 0.08 }]);
    }
  }

  if (!speakVoice || !assetName) return;
  speakTradeVoice(
    buildVoiceAnnouncement({
      event: 'SETTLED',
      assetName,
      outcome,
      marketMode,
      lang,
    }),
    lang,
    'SETTLED',
    `SETTLED:${marketMode ?? 'auto'}:${assetName}:${outcome}`
  );
}

export function playMarketClosedAlert(
  assetName: string,
  lang: Language,
  soundEnabled: boolean,
  speakVoice: boolean,
  marketMode?: VoiceMarketMode
): void {
  if (soundEnabled && shouldPlayChime('MARKET_CLOSED')) {
    playToneSequence([
      { freq: 392.0, start: 0, duration: 0.14, type: 'sine', gain: 0.08 },
      { freq: 311.13, start: 0.15, duration: 0.22, type: 'sine', gain: 0.08 },
    ]);
  }
  if (!speakVoice) return;
  speakTradeVoice(
    buildVoiceAnnouncement({
      event: 'MARKET_CLOSED',
      assetName,
      marketMode,
      lang,
    }),
    lang,
    'MARKET_CLOSED',
    `MARKET_CLOSED:${marketMode ?? 'auto'}:${assetName}`,
    { bypassTradeLock: true, dedupeWindowMs: 12_000 }
  );
}

export function playMarketStatusVoiceBriefing(params: {
  assetName: string;
  direction?: 'UP' | 'DOWN' | 'SKIP';
  confidence?: number;
  expiryLabel?: string;
  trend?: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
  marketMode?: VoiceMarketMode;
  lang: Language;
  speakVoice: boolean;
  manual?: boolean;
}): void {
  if (!params.speakVoice) return;
  speakTradeVoice(
    buildVoiceAnnouncement({
      event: 'MARKET_UPDATE',
      assetName: params.assetName,
      direction: params.direction,
      confidence: params.confidence,
      expiryLabel: params.expiryLabel,
      trend: params.trend,
      marketMode: params.marketMode,
      lang: params.lang,
    }),
    params.lang,
    'MARKET_UPDATE',
    `MARKET_UPDATE:${params.marketMode ?? 'auto'}:${params.assetName}:${params.direction ?? 'WAIT'}`,
    { bypassTradeLock: Boolean(params.manual), dedupeWindowMs: params.manual ? 2500 : 12_000 }
  );
}

export function playAlertToggleConfirmation(
  kind: 'sound' | 'voice',
  soundEnabled: boolean,
  voiceEnabled: boolean,
  lang: Language,
  marketMode?: VoiceMarketMode
): void {
  if (soundEnabled) {
    playToneSequence([
      { freq: 587.33, start: 0, duration: 0.09, type: 'sine', gain: 0.08 },
      { freq: 783.99, start: 0.09, duration: 0.14, type: 'sine', gain: 0.08 },
    ]);
  }
  if (kind === 'voice' && voiceEnabled) {
    const label = marketMode === 'forex' ? 'Forex' : 'AB Bot';
    speakTradeVoice(
      lang === 'ur'
        ? `${label} voice alerts chalu ho gaye hain.`
        : `${label} voice alerts enabled.`,
      lang,
      'TOGGLE',
      `TOGGLE:${marketMode ?? 'auto'}:${lang}`,
      { bypassTradeLock: true, dedupeWindowMs: 800 }
    );
  }
}

export function playSignalSoundAndVoice(
  signal: AISignal,
  lang: Language,
  speakVoice: boolean,
  options?: { manual?: boolean; soundEnabled?: boolean; marketMode?: VoiceMarketMode }
): void {
  const playSound = options?.soundEnabled ?? true;
  const marketMode = options?.marketMode;
  if (signal.patternDetected === 'Market is Closed' || /market is closed/i.test(signal.shortVerdictEn || '')) {
    playMarketClosedAlert(signal.asset, lang, playSound, speakVoice, marketMode);
    return;
  }
  if (signal.signal === 'UP' || signal.signal === 'DOWN') {
    playConfirmedEntryAlert(
      signal.signal,
      signal.asset,
      signal.confidence,
      lang,
      playSound,
      speakVoice,
      signal.suggestedExpiry,
      marketMode
    );
    return;
  }
  // NEVER spam "Skip [pair] right now" while auto-scanning!
  // Stay quiet until a confirmed UP/DOWN trade is locked.
  if (!options?.manual) {
    return;
  }
  if (playSound && shouldPlayChime('SKIP')) {
    playToneSequence([{ freq: 440, start: 0, duration: 0.14, type: 'sine', gain: 0.05 }]);
  }
  if (speakVoice) {
    const spoken = formatSpokenAssetName(signal.asset);
    const msg =
      marketMode === 'forex'
        ? lang === 'ur'
          ? `Forex ${spoken} scan ho raha hai. Confirm trade aate hi bata diya jayega.`
          : `Scanning Forex ${spoken}. Waiting for a confirmed setup before entering.`
        : lang === 'ur'
          ? `${spoken} scan ho raha hai. Confirm candle setup aate hi bata diya jayega.`
          : `Scanning ${spoken}. Waiting for a confirmed candle setup before entering.`;
    speakTradeVoice(
      msg,
      lang,
      'MARKET_UPDATE',
      `SCAN_WAIT:${marketMode ?? 'auto'}:${signal.asset}`,
      { bypassTradeLock: true, dedupeWindowMs: 4000 }
    );
  }
}

