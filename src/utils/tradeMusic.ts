/**
 * Trade-Active Motivational Music Engine for AB Bot.
 *
 * Behavior:
 * - Waits silently while the male voice call (`Charon`) announces the trade.
 * - Starts automatically the moment the voice finishes speaking on an active trade.
 * - Ducks smoothly if an urgent mid-trade alert (e.g. Cancel/Reversal) speaks.
 * - Fades out and stops immediately when the trade ends (WIN/LOSS/TIE/CANCEL).
 *
 * Audio sources:
 * 1. User-uploaded custom MP3/M4A/WAV file stored locally in IndexedDB (never uploaded to any server).
 * 2. Built-in 100% original copyright-free dark trap motivational Web Audio synth beat (fallback/default).
 */

export interface TradeMusicGateInput {
  enabled: boolean;
  hasActiveTrade: boolean;
  voiceSpeaking: boolean;
}

export function shouldTradeMusicBePlaying(input: TradeMusicGateInput): boolean {
  return Boolean(input.enabled && input.hasActiveTrade && !input.voiceSpeaking);
}

const STORAGE_ENABLED_KEY = 'ab-bot-trade-music-enabled';
const STORAGE_TRACK_NAME_KEY = 'ab-bot-trade-music-name';
const IDB_NAME = 'ab-bot-media';
const IDB_STORE = 'tracks';
const IDB_KEY = 'custom-trade-track';

export function loadTradeMusicEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_ENABLED_KEY);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

export function saveTradeMusicEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function loadCustomTrackName(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(STORAGE_TRACK_NAME_KEY);
  } catch {
    return null;
  }
}

function openMediaDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveCustomTradeTrack(file: File): Promise<string> {
  const cleanName = file.name.slice(0, 64) || 'Custom Track';
  const db = await openMediaDb();
  if (!db) {
    throw new Error('Local audio storage unavailable on this browser.');
  }
  const blob = file.slice(0, file.size, file.type || 'audio/mpeg');
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const put = store.put(blob, IDB_KEY);
    put.onsuccess = () => resolve();
    put.onerror = () => reject(put.error ?? new Error('Failed to save track'));
  });
  db.close();
  try {
    window.localStorage.setItem(STORAGE_TRACK_NAME_KEY, cleanName);
  } catch {
    // ignore
  }
  if (cachedCustomBlobUrl) {
    URL.revokeObjectURL(cachedCustomBlobUrl);
    cachedCustomBlobUrl = null;
  }
  return cleanName;
}

export async function clearCustomTradeTrack(): Promise<void> {
  stopTradeMusic(true);
  if (cachedCustomBlobUrl) {
    URL.revokeObjectURL(cachedCustomBlobUrl);
    cachedCustomBlobUrl = null;
  }
  try {
    window.localStorage.removeItem(STORAGE_TRACK_NAME_KEY);
  } catch {
    // ignore
  }
  const db = await openMediaDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(IDB_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
  db.close();
}

let cachedCustomBlobUrl: string | null = null;
let customAudioEl: HTMLAudioElement | null = null;
let synthCtx: AudioContext | null = null;
let synthMasterGain: GainNode | null = null;
let synthStepTimer: number | null = null;
let synthStepIdx = 0;
let isMusicRunning = false;
let currentMode: 'none' | 'custom' | 'synth' = 'none';
let fadeTimer: number | null = null;

async function getCustomTrackUrl(): Promise<string | null> {
  if (cachedCustomBlobUrl) return cachedCustomBlobUrl;
  const db = await openMediaDb();
  if (!db) return null;
  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  db.close();
  if (!blob) return null;
  cachedCustomBlobUrl = URL.createObjectURL(blob);
  return cachedCustomBlobUrl;
}

function getOrCreateSynthCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  if (!synthCtx) {
    synthCtx = new AudioCtor();
  }
  if (synthCtx.state === 'suspended') {
    void synthCtx.resume().catch(() => {});
  }
  return synthCtx;
}

function scheduleBeatStep(ctx: AudioContext, master: GainNode, step: number): void {
  const now = ctx.currentTime;
  const step16 = step % 16;
  const barIdx = Math.floor(step / 16) % 4;

  // Deep 808 motivational dark-trap kick pattern
  if (step16 === 0 || step16 === 6 || step16 === 10 || (barIdx === 3 && step16 === 14)) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    g.gain.setValueAtTime(0.62, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  // Punchy snare / clap on beats 2 & 4
  if (step16 === 4 || step16 === 12) {
    const bufferSize = Math.floor(ctx.sampleRate * 0.12);
    const buf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.04));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    filter.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    noise.connect(filter);
    filter.connect(g);
    g.connect(master);
    noise.start(now);
  }

  // Crisp rolling hi-hat groove
  const isRoll = barIdx % 2 === 1 && step16 >= 12;
  if (step16 % 2 === 0 || isRoll) {
    const bufferSize = Math.floor(ctx.sampleRate * 0.04);
    const buf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.01));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(isRoll ? 0.08 : 0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    noise.connect(hp);
    hp.connect(g);
    g.connect(master);
    noise.start(now);
  }

  // Dark moody 808 bassline + atmospheric pluck (C minor progression)
  const bassNotes = [65.41, 65.41, 51.91, 58.27]; // C2, C2, Ab1, Bb1
  if (step16 === 0 || step16 === 8) {
    const freq = bassNotes[barIdx];
    const sub = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(freq, now);
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    sub.connect(lp);
    lp.connect(g);
    g.connect(master);
    sub.start(now);
    sub.stop(now + 0.75);
  }

  // Subtle dark motivational lead arp
  const arpPattern = [261.63, 311.13, 392.0, 311.13, 233.08, 311.13, 392.0, 466.16];
  if (step16 % 4 === 0) {
    const note = arpPattern[(barIdx * 2 + step16 / 4) % arpPattern.length];
    const pad = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    pad.type = 'sawtooth';
    pad.frequency.setValueAtTime(note, now);
    lp.type = 'lowpass';
    lp.frequency.value = 920;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    pad.connect(lp);
    lp.connect(g);
    g.connect(master);
    pad.start(now);
    pad.stop(now + 0.55);
  }
}

function startSynthBeat(): void {
  const ctx = getOrCreateSynthCtx();
  if (!ctx) return;
  if (!synthMasterGain) {
    synthMasterGain = ctx.createGain();
    synthMasterGain.gain.value = 0.001;
    synthMasterGain.connect(ctx.destination);
  }
  const now = ctx.currentTime;
  synthMasterGain.gain.cancelScheduledValues(now);
  synthMasterGain.gain.setValueAtTime(Math.max(0.001, synthMasterGain.gain.value), now);
  synthMasterGain.gain.linearRampToValueAtTime(0.32, now + 0.45);

  if (synthStepTimer !== null) {
    window.clearInterval(synthStepTimer);
    synthStepTimer = null;
  }
  // 124 BPM 16th-note groove (~121ms per step)
  const runStep = () => {
    if (!synthCtx || !synthMasterGain || !isMusicRunning) return;
    if (synthCtx.state === 'suspended') {
      void synthCtx.resume().catch(() => {});
    }
    scheduleBeatStep(synthCtx, synthMasterGain, synthStepIdx++);
  };
  runStep();
  synthStepTimer = window.setInterval(runStep, 125);
  currentMode = 'synth';
}

export async function startTradeMusic(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (fadeTimer !== null) {
    window.clearInterval(fadeTimer);
    fadeTimer = null;
  }
  if (isMusicRunning) {
    // Ensure volume is restored after ducking
    if (currentMode === 'custom' && customAudioEl) {
      customAudioEl.volume = 0.45;
      if (customAudioEl.paused) {
        void customAudioEl.play().catch(() => {});
      }
    } else if (currentMode === 'synth' && synthCtx && synthMasterGain) {
      synthMasterGain.gain.linearRampToValueAtTime(0.32, synthCtx.currentTime + 0.25);
    }
    return;
  }

  isMusicRunning = true;
  const customUrl = await getCustomTrackUrl();
  if (!isMusicRunning) return;

  if (customUrl) {
    try {
      if (!customAudioEl || customAudioEl.src !== customUrl) {
        customAudioEl = new Audio(customUrl);
        customAudioEl.loop = true;
        customAudioEl.preload = 'auto';
      }
      customAudioEl.volume = 0.05;
      await customAudioEl.play();
      currentMode = 'custom';
      let vol = 0.05;
      fadeTimer = window.setInterval(() => {
        if (!customAudioEl || !isMusicRunning) {
          if (fadeTimer !== null) window.clearInterval(fadeTimer);
          fadeTimer = null;
          return;
        }
        vol = Math.min(0.45, vol + 0.06);
        customAudioEl.volume = vol;
        if (vol >= 0.45 && fadeTimer !== null) {
          window.clearInterval(fadeTimer);
          fadeTimer = null;
        }
      }, 60);
      return;
    } catch {
      // Autoplay or decoding fallback -> built-in synth beat
    }
  }

  startSynthBeat();
}

export function stopTradeMusic(immediate = false): void {
  if (typeof window === 'undefined') return;
  isMusicRunning = false;
  if (fadeTimer !== null) {
    window.clearInterval(fadeTimer);
    fadeTimer = null;
  }

  if (synthStepTimer !== null) {
    window.clearInterval(synthStepTimer);
    synthStepTimer = null;
  }
  if (synthCtx && synthMasterGain) {
    const now = synthCtx.currentTime;
    synthMasterGain.gain.cancelScheduledValues(now);
    synthMasterGain.gain.setValueAtTime(Math.max(0.001, synthMasterGain.gain.value), now);
    synthMasterGain.gain.linearRampToValueAtTime(0.001, now + (immediate ? 0.04 : 0.35));
  }

  if (customAudioEl) {
    const el = customAudioEl;
    if (immediate || el.paused) {
      el.pause();
      el.currentTime = 0;
    } else {
      let vol = el.volume;
      fadeTimer = window.setInterval(() => {
        vol = Math.max(0, vol - 0.08);
        el.volume = vol;
        if (vol <= 0.02) {
          el.pause();
          el.currentTime = 0;
          if (fadeTimer !== null) window.clearInterval(fadeTimer);
          fadeTimer = null;
        }
      }, 50);
    }
  }

  currentMode = 'none';
}

export function isTradeMusicPlaying(): boolean {
  return isMusicRunning;
}
