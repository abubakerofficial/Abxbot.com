const STORAGE_KEY_ENABLED = 'ab_bot_trade_music_enabled_v1';

/** Extracted exact audio track from the user's uploaded video (compact 1.3MB stereo MP3). */
export const TRADE_MUSIC_SRC = '/audio/trade-beat.mp3';

const TARGET_VOLUME = 0.55;
const DUCKED_FAST_TRADE_VOLUME = 0.2;
const FADE_IN_MS = 160;
const FADE_OUT_MS = 220;

export interface TradeMusicGateInput {
  enabled: boolean;
  hasActiveTrade: boolean;
  voiceSpeaking: boolean;
  expirySeconds?: number;
}

/**
 * Pure playback gate:
 * - Standard trades (1m+ / Forex): plays ONLY when Music is ON, trade is active, and voice has finished.
 * - Ultra-fast OTC trades (5s / 10s / 30s): stays audible as a soft ducked bed even while voice speaks
 *   so the trade never finishes silently before music starts.
 */
export function getTradeMusicTargetVolume(input: TradeMusicGateInput): number {
  if (!input.enabled || !input.hasActiveTrade) return 0;
  if (!input.voiceSpeaking) return TARGET_VOLUME;
  if (typeof input.expirySeconds === 'number' && input.expirySeconds <= 30) {
    return DUCKED_FAST_TRADE_VOLUME;
  }
  return 0;
}

export function shouldTradeMusicBePlaying(input: TradeMusicGateInput): boolean {
  return getTradeMusicTargetVolume(input) > 0;
}

export function loadTradeMusicEnabled(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ENABLED);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function saveTradeMusicEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY_ENABLED, enabled ? '1' : '0');
  } catch {
    // ignore storage quota / privacy errors
  }
}

let audioEl: HTMLAudioElement | null = null;
let fadeTimer: number | null = null;
let musicPlaying = false;

function clearFadeTimer(): void {
  if (fadeTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(fadeTimer);
    fadeTimer = null;
  }
}

function getAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!audioEl) {
    const el = new Audio(TRADE_MUSIC_SRC);
    el.loop = true;
    el.preload = 'auto';
    el.volume = 0;
    audioEl = el;
  }
  return audioEl;
}

function fadeVolumeTo(el: HTMLAudioElement, target: number, durationMs: number, onDone?: () => void): void {
  clearFadeTimer();
  const safeTarget = Math.max(0, Math.min(1, target));
  const startVol = Math.max(0, Math.min(1, el.volume));
  const delta = safeTarget - startVol;
  if (Math.abs(delta) < 0.015 || durationMs <= 0) {
    el.volume = safeTarget;
    onDone?.();
    return;
  }
  const steps = Math.max(3, Math.round(durationMs / 35));
  let currentStep = 0;
  fadeTimer = window.setInterval(() => {
    currentStep += 1;
    const progress = Math.min(1, currentStep / steps);
    el.volume = Math.max(0, Math.min(1, startVol + delta * progress));
    if (progress >= 1) {
      clearFadeTimer();
      onDone?.();
    }
  }, 35);
}

/**
 * Unlocks audio playback on ANY user gesture (required by iOS Safari / mobile Chrome autoplay policy).
 */
export function unlockTradeMusic(): void {
  const el = getAudioElement();
  if (!el) return;
  if (!musicPlaying && el.paused) {
    const prevMuted = el.muted;
    el.muted = true;
    el.play()
      .then(() => {
        if (!musicPlaying) {
          el.pause();
          el.currentTime = 0;
        }
        el.muted = prevMuted;
      })
      .catch(() => {
        el.muted = prevMuted;
      });
  }
}

export async function startTradeMusic(targetVolume = TARGET_VOLUME): Promise<void> {
  const el = getAudioElement();
  if (!el) return;
  const safeVol = Math.max(0.05, Math.min(1, targetVolume));
  musicPlaying = true;
  el.muted = false;
  if (el.paused) {
    try {
      el.volume = Math.min(0.08, safeVol);
      await el.play();
    } catch {
      // Browser may block autoplay until the user taps once; keep flag cleared so next unlock retries
      musicPlaying = false;
      return;
    }
    // Race guard: if stopTradeMusic() fired while play() was resolving, immediately stop & reset!
    if (!musicPlaying) {
      try {
        el.pause();
        el.currentTime = 0;
        el.volume = 0;
      } catch {
        // ignore media state errors
      }
      return;
    }
  }
  fadeVolumeTo(el, safeVol, FADE_IN_MS);
}

export function stopTradeMusic(resetPosition = true): void {
  const el = audioEl;
  musicPlaying = false;
  if (!el) return;
  fadeVolumeTo(el, 0, FADE_OUT_MS, () => {
    if (musicPlaying) return;
    try {
      el.pause();
      if (resetPosition) {
        el.currentTime = 0;
      }
    } catch {
      // ignore media state errors
    }
  });
}

export function isTradeMusicPlaying(): boolean {
  return Boolean(musicPlaying && audioEl && !audioEl.paused);
}
