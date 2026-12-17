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
  } else if (tradeCycle?.phase === 'PRE_ALERT' && tradeCycle.preAlert) {
    const rem = getCycleRemainingSeconds(tradeCycle, nowMs);
    subline =
      lang === 'ur'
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

export function unlockAlertAudio(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
  } catch {
    // Ignore autoplay restriction errors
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
    .replace(/\s+/g, ' ')
    .trim();
}

export interface MinimalVoiceInfo {
  name: string;
  lang: string;
  localService?: boolean;
}

const FEMALE_NEURAL_NAMES = [
  'aria',
  'jenny',
  'sonia',
  'ava',
  'allison',
  'samantha',
  'google uk english female',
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
];

const MALE_VOICE_NAMES = [
  'david',
  'mark',
  'daniel',
  'alex',
  'rishi',
  'ryan',
  'guy',
  'george',
  'james',
  'thomas',
  'male',
];

export function selectNaturalFemaleVoice<T extends MinimalVoiceInfo>(
  voices: T[],
  lang: Language = 'en'
): T | null {
  if (!Array.isArray(voices) || voices.length === 0) return null;

  let best: T | null = null;
  let bestScore = -Infinity;

  for (const voice of voices) {
    const lowerName = (voice.name || '').toLowerCase();
    const lowerLang = (voice.lang || '').toLowerCase();
    let score = 0;

    if (FEMALE_NEURAL_NAMES.some((k) => lowerName.includes(k))) score += 50;
    if (lowerName.includes('natural') || lowerName.includes('online')) score += 30;
    if (lowerName.includes('google')) score += 16;
    if (lowerName.includes('apple') || lowerName.includes('enhanced') || lowerName.includes('premium')) score += 12;
    if (MALE_VOICE_NAMES.some((m) => lowerName.includes(m))) score -= 70;
    if (lowerName.includes('espeak') || lowerName.includes('compact')) score -= 35;

    if (lang === 'ur' && (lowerLang.startsWith('ur') || lowerLang.startsWith('hi') || lowerLang.includes('en-in'))) {
      score += 18;
    } else if (lowerLang.startsWith('en-us') || lowerLang.startsWith('en-gb') || lowerLang.startsWith('en')) {
      score += 12;
    }

    if (score > bestScore) {
      bestScore = score;
      best = voice;
    }
  }

  return best;
}

export function buildVoiceAnnouncement(params: {
  event: 'PRE_ALERT' | 'GET_READY' | 'ENTRY' | 'SETTLED';
  assetName: string;
  direction?: 'UP' | 'DOWN';
  outcome?: 'PROFIT' | 'LOSS' | 'TIE';
  confidence?: number;
  expiryLabel?: string;
  leadSeconds?: number;
  lang: Language;
}): string {
  const spokenAsset = formatSpokenAssetName(params.assetName);

  if (params.event === 'PRE_ALERT') {
    const dir = params.direction === 'DOWN' ? 'DOWN' : 'UP';
    const lead = params.leadSeconds ?? 15;
    return params.lang === 'ur'
      ? `Tayar ho jayein! ${lead} second mein ${spokenAsset} par ${dir} trade aanay wali hai. Quotex pair khol lein.`
      : `Heads up! Next ${dir} trade forming on ${spokenAsset} in ${lead} seconds. Open the pair on Quotex now.`;
  }

  if (params.event === 'GET_READY') {
    const dir = params.direction === 'DOWN' ? 'DOWN' : 'UP';
    return params.lang === 'ur'
      ? `Bas tayar rahein! ${spokenAsset} par confirm ${dir} entry ban rahi hai.`
      : `Get ready! Confirming ${dir} trade on ${spokenAsset} right now.`;
  }

  if (params.event === 'ENTRY') {
    const dir = params.direction === 'DOWN' ? 'DOWN' : 'UP';
    const conf = typeof params.confidence === 'number' ? `, ${params.confidence} percent` : '';
    const exp = params.expiryLabel ? `, ${params.expiryLabel}` : '';
    return params.lang === 'ur'
      ? `Ab ${dir} laga do! ${spokenAsset}${exp}${conf}.`
      : `Let's take next trade! Confirmed ${dir} on ${spokenAsset}${exp}${conf}.`;
  }

  // SETTLED
  if (params.outcome === 'PROFIT') {
    return params.lang === 'ur'
      ? `Win! ${spokenAsset} par profit ho gaya! Let's start next trade!`
      : `Win! Profit on ${spokenAsset}. Let's start next trade!`;
  }
  if (params.outcome === 'LOSS') {
    return params.lang === 'ur'
      ? `Loss on ${spokenAsset}. Filter sakht kar diya. Let's start next trade!`
      : `Loss on ${spokenAsset}. Adjusting filter. Let's start next trade!`;
  }
  return params.lang === 'ur'
    ? `Tie on ${spokenAsset}. Let's start next trade!`
    : `Tie on ${spokenAsset}. Let's start next trade!`;
}

const clientAudioUrlCache = new Map<string, string>();
let serverVoiceUnavailable = false;
let activeAudioEl: HTMLAudioElement | null = null;

function speakWithBrowserFemaleVoice(text: string, lang: Language = 'en'): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    if (typeof synth.resume === 'function') {
      synth.resume();
    }
    const utter = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices();
    const chosen = selectNaturalFemaleVoice(voices, lang);
    if (chosen) {
      utter.voice = chosen;
    }
    utter.rate = 0.96;
    utter.pitch = 1.07;
    utter.volume = 1.0;
    synth.speak(utter);
  } catch {
    // Ignore browser speech synthesis restriction errors
  }
}

function playWavBase64(base64: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      if (activeAudioEl) {
        activeAudioEl.pause();
        activeAudioEl = null;
      }
      const audio = new Audio(`data:audio/wav;base64,${base64}`);
      activeAudioEl = audio;
      audio.onended = () => {
        if (activeAudioEl === audio) activeAudioEl = null;
      };
      audio
        .play()
        .then(() => resolve(true))
        .catch(() => resolve(false));
    } catch {
      resolve(false);
    }
  });
}

export function speakTradeVoice(text: string, lang: Language = 'en'): void {
  if (typeof window === 'undefined') return;
  const key = text.trim().toLowerCase();
  const cached = clientAudioUrlCache.get(key);
  if (cached) {
    void playWavBase64(cached).then((ok) => {
      if (!ok) speakWithBrowserFemaleVoice(text, lang);
    });
    return;
  }

  if (!serverVoiceUnavailable) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1800);
    fetch('/api/voice', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, lang }),
      signal: controller.signal,
    })
      .then(async (resp) => {
        window.clearTimeout(timer);
        if (!resp.ok) throw new Error('voice unavailable');
        const json = (await resp.json()) as { available?: boolean; audioBase64?: string };
        if (json.available && json.audioBase64) {
          if (clientAudioUrlCache.size >= 40) {
            const first = clientAudioUrlCache.keys().next().value;
            if (first) clientAudioUrlCache.delete(first);
          }
          clientAudioUrlCache.set(key, json.audioBase64);
          const ok = await playWavBase64(json.audioBase64);
          if (!ok) speakWithBrowserFemaleVoice(text, lang);
          return;
        }
        serverVoiceUnavailable = true;
        speakWithBrowserFemaleVoice(text, lang);
      })
      .catch(() => {
        window.clearTimeout(timer);
        speakWithBrowserFemaleVoice(text, lang);
      });
    return;
  }

  speakWithBrowserFemaleVoice(text, lang);
}

/**
 * Early 5-20s pre-alert tone + warm female voice giving the trader advance time to open the pair on Quotex!
 */
export function playPreAlertChimeAndVoice(
  direction: 'UP' | 'DOWN',
  assetName: string,
  leadSeconds: number,
  lang: Language,
  soundEnabled: boolean,
  speakVoice: boolean
): void {
  if (soundEnabled) {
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
      lang,
    }),
    lang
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
  speakVoice: boolean
): void {
  if (soundEnabled) {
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
      lang,
    }),
    lang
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
  expiryLabel?: string
): void {
  if (soundEnabled) {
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
      lang,
    }),
    lang
  );
}

export function playCycleSettledAlert(
  outcome: 'PROFIT' | 'LOSS' | 'TIE',
  soundEnabled: boolean,
  assetName = '',
  lang: Language = 'en',
  speakVoice = false
): void {
  if (soundEnabled) {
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
      lang,
    }),
    lang
  );
}

export function playAlertToggleConfirmation(
  kind: 'sound' | 'voice',
  soundEnabled: boolean,
  voiceEnabled: boolean,
  lang: Language
): void {
  if (soundEnabled) {
    playToneSequence([
      { freq: 587.33, start: 0, duration: 0.09, type: 'sine', gain: 0.08 },
      { freq: 783.99, start: 0.09, duration: 0.14, type: 'sine', gain: 0.08 },
    ]);
  }
  if (kind === 'voice' && voiceEnabled) {
    speakTradeVoice(
      lang === 'ur'
        ? 'AB Bot voice alerts active.'
        : 'AB Bot voice alerts enabled.',
      lang
    );
  }
}

export function playSignalSoundAndVoice(
  signal: AISignal,
  lang: Language,
  speakVoice: boolean
): void {
  if (signal.signal === 'UP' || signal.signal === 'DOWN') {
    playConfirmedEntryAlert(
      signal.signal,
      signal.asset,
      signal.confidence,
      lang,
      true,
      speakVoice,
      signal.suggestedExpiry
    );
    return;
  }
  playToneSequence([{ freq: 440, start: 0, duration: 0.2, type: 'sine', gain: 0.07 }]);
  if (speakVoice) {
    const spoken = formatSpokenAssetName(signal.asset);
    speakTradeVoice(
      lang === 'ur'
        ? `${spoken} par abhi trade ghalat hai. Confirm setup ka intezar karein.`
        : `Skip ${spoken} right now. Waiting for confirmed candle setup.`,
      lang
    );
  }
}

