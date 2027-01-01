import type { UpdateScope } from './appVersion.ts';

export type AutoUpdateStatus = 'idle' | 'available' | 'updating';

export interface AutoUpdateState {
  status: AutoUpdateStatus;
  remoteBuildId: string | null;
  remoteVersion?: string;
  updateScope?: UpdateScope;
  noteEn?: string;
  noteUr?: string;
}

export interface AutoUpdateDecisionInput {
  localBuildId: string;
  remoteBuildId: string | null | undefined;
  lastReloadedBuildId: string | null | undefined;
  isTradeActive: boolean;
}

export type AutoUpdateAction = 'none' | 'auto_reload' | 'notify_defer';

export interface VersionCheckGateInput {
  isVisible: boolean;
  isOnline: boolean;
  lastCheckedAt: number;
  nowMs: number;
  minIntervalMs?: number;
}

export interface VersionPayload {
  buildId: string;
  builtAt?: string;
  version?: string;
  updateScope?: UpdateScope;
  noteEn?: string;
  noteUr?: string;
}

export const AUTO_UPDATE_RELOAD_GUARD_KEY = 'ab_bot_last_reloaded_build';
export const AUTO_UPDATE_CACHE_BUST_PARAM = '_abv';
export const AUTO_UPDATE_INTERVAL_MS = 25_000;
export const AUTO_UPDATE_COOLDOWN_MS = 5_000;
export const AUTO_UPDATE_LOOP_COOLDOWN_MS = 120_000;
export const AUTO_UPDATE_FETCH_TIMEOUT_MS = 6_000;
export const AUTO_UPDATE_RELOAD_FAILSAFE_MS = 6_000;

export interface ReloadGuardEntry {
  buildId: string;
  ts: number;
}

/**
 * Pure parser for the persisted reload guard (supports legacy raw string
 * and new JSON `{ buildId, ts }` format).
 */
export function parseReloadGuard(raw: string | null | undefined): ReloadGuardEntry | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { buildId?: unknown; ts?: unknown };
      if (typeof parsed?.buildId === 'string' && parsed.buildId.trim()) {
        return {
          buildId: parsed.buildId.trim(),
          ts: typeof parsed.ts === 'number' && Number.isFinite(parsed.ts) ? parsed.ts : 0,
        };
      }
      return null;
    } catch {
      return null;
    }
  }
  return { buildId: trimmed, ts: 0 };
}

/**
 * Prevents repeated automatic reloads within the loop-breaker cooldown window
 * even when an installed WebView or CDN briefly serves stale HTML.
 */
export function isReloadGuardActive(
  guard: ReloadGuardEntry | null,
  remoteBuildId: string | null | undefined,
  nowMs: number,
  cooldownMs: number = AUTO_UPDATE_LOOP_COOLDOWN_MS
): boolean {
  const remoteId = (remoteBuildId ?? '').trim();
  if (!guard || !remoteId) return false;
  if (guard.buildId === remoteId) return true;
  if (guard.ts > 0 && nowMs - guard.ts >= 0 && nowMs - guard.ts < cooldownMs) {
    return true;
  }
  return false;
}

/**
 * Pure decision function for automatic installed-app updates.
 * Guarantees no infinite reload loops and never interrupts an active user trade.
 */
export function evaluateAutoUpdateAction(
  input: AutoUpdateDecisionInput
): AutoUpdateAction {
  const localId = (input.localBuildId ?? '').trim();
  const remoteId = (input.remoteBuildId ?? '').trim();
  if (!localId || !remoteId) return 'none';
  if (localId === remoteId) return 'none';
  if ((input.lastReloadedBuildId ?? '').trim() === remoteId) return 'none';
  return input.isTradeActive ? 'notify_defer' : 'auto_reload';
}

/**
 * Pure throttle/visibility gate so backgrounded or offline phones
 * never waste battery or network requests checking version.json.
 */
export function canCheckForUpdate(input: VersionCheckGateInput): boolean {
  if (!input.isVisible || !input.isOnline) return false;
  const minInterval = input.minIntervalMs ?? AUTO_UPDATE_COOLDOWN_MS;
  if (input.lastCheckedAt > 0 && input.nowMs - input.lastCheckedAt < minInterval) {
    return false;
  }
  return true;
}

/**
 * Safely parses /version.json text. Returns null if the server returned
 * an HTML SPA fallback or invalid payload so we never trigger false reloads.
 */
export function parseVersionPayload(rawText: string): VersionPayload | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed) as {
      buildId?: unknown;
      builtAt?: unknown;
      version?: unknown;
      updateScope?: unknown;
      noteEn?: unknown;
      noteUr?: unknown;
    };
    if (typeof parsed?.buildId !== 'string' || !parsed.buildId.trim()) {
      return null;
    }
    const result: VersionPayload = {
      buildId: parsed.buildId.trim(),
      builtAt: typeof parsed.builtAt === 'string' ? parsed.builtAt : undefined,
    };
    if (typeof parsed.version === 'string' && parsed.version.trim()) {
      result.version = parsed.version.trim();
    }
    if (
      parsed.updateScope === 'OTC' ||
      parsed.updateScope === 'FOREX' ||
      parsed.updateScope === 'BOTH'
    ) {
      result.updateScope = parsed.updateScope;
    }
    if (typeof parsed.noteEn === 'string' && parsed.noteEn.trim()) {
      result.noteEn = parsed.noteEn.trim();
    }
    if (typeof parsed.noteUr === 'string' && parsed.noteUr.trim()) {
      result.noteUr = parsed.noteUr.trim();
    }
    return result;
  } catch {
    return null;
  }
}

/**
 * Builds a cache-busted navigation URL so iOS Safari Home Screen PWAs and
 * Android WebAPKs cannot serve a stale HTML shell from disk cache or bfcache.
 */
export function buildCacheBustUrl(href: string, buildId: string): string {
  const token = buildId.replace(/[^a-zA-Z0-9_-]/g, '').slice(-16) || String(Date.now());
  try {
    const url = new URL(href);
    url.searchParams.set(AUTO_UPDATE_CACHE_BUST_PARAM, token);
    return url.toString();
  } catch {
    return href;
  }
}

/**
 * Removes the temporary cache-bust query param from the address bar after reload.
 */
export function stripCacheBustParam(href: string): string | null {
  try {
    const url = new URL(href);
    if (!url.searchParams.has(AUTO_UPDATE_CACHE_BUST_PARAM)) return null;
    url.searchParams.delete(AUTO_UPDATE_CACHE_BUST_PARAM);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

export function shouldClearReloadGuard(
  localBuildId: string,
  lastReloadedBuildId: string | null | undefined
): boolean {
  const localId = (localBuildId ?? '').trim();
  const guardId = (lastReloadedBuildId ?? '').trim();
  return Boolean(localId && guardId && localId === guardId);
}

type AutoUpdateListener = (state: AutoUpdateState) => void;

const listeners = new Set<AutoUpdateListener>();
let currentState: AutoUpdateState = { status: 'idle', remoteBuildId: null };
let tradeActive = false;
let localBuildIdRef = '';
let initialized = false;
let lastCheckedAt = 0;
let reloadTimer: number | null = null;
let failsafeTimer: number | null = null;
let reloadingInProgress = false;
let pendingRegistration: ServiceWorkerRegistration | null = null;

function emit(next: AutoUpdateState): void {
  if (
    currentState.status === next.status &&
    currentState.remoteBuildId === next.remoteBuildId &&
    currentState.remoteVersion === next.remoteVersion &&
    currentState.updateScope === next.updateScope &&
    currentState.noteEn === next.noteEn &&
    currentState.noteUr === next.noteUr
  ) {
    return;
  }
  currentState = next;
  listeners.forEach((listener) => listener(currentState));
}

function readReloadGuardEntry(): ReloadGuardEntry | null {
  if (typeof window === 'undefined') return null;
  try {
    const lsRaw = window.localStorage.getItem(AUTO_UPDATE_RELOAD_GUARD_KEY);
    const parsedLs = parseReloadGuard(lsRaw);
    if (parsedLs) return parsedLs;
  } catch {
    // fallback to sessionStorage if localStorage is restricted
  }
  try {
    return parseReloadGuard(window.sessionStorage.getItem(AUTO_UPDATE_RELOAD_GUARD_KEY));
  } catch {
    return null;
  }
}

function writeReloadGuard(buildId: string): void {
  if (typeof window === 'undefined') return;
  const serialized = JSON.stringify({ buildId, ts: Date.now() } satisfies ReloadGuardEntry);
  try {
    window.localStorage.setItem(AUTO_UPDATE_RELOAD_GUARD_KEY, serialized);
  } catch {
    // ignore private-mode storage errors
  }
  try {
    window.sessionStorage.setItem(AUTO_UPDATE_RELOAD_GUARD_KEY, serialized);
  } catch {
    // ignore private-mode storage errors
  }
}

function clearReloadGuard(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(AUTO_UPDATE_RELOAD_GUARD_KEY);
  } catch {
    // ignore storage errors
  }
  try {
    window.sessionStorage.removeItem(AUTO_UPDATE_RELOAD_GUARD_KEY);
  } catch {
    // ignore storage errors
  }
}

function clearScheduledReload(): void {
  if (reloadTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(reloadTimer);
    reloadTimer = null;
  }
}

function clearFailsafeTimer(): void {
  if (failsafeTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(failsafeTimer);
    failsafeTimer = null;
  }
}

export function getAutoUpdateState(): AutoUpdateState {
  return currentState;
}

export function subscribeAutoUpdate(listener: AutoUpdateListener): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Purges stale Cache Storage entries, activates any waiting service worker via
 * SKIP_WAITING (without unregistering the SW, which causes controllerchange loops),
 * and hard-navigates once into the newest deploy with a failsafe reset timer.
 */
export async function applyPendingUpdateNow(
  explicitTargetBuildId?: string | null
): Promise<void> {
  if (typeof window === 'undefined' || reloadingInProgress) return;
  clearScheduledReload();
  clearFailsafeTimer();

  const targetId =
    (explicitTargetBuildId ?? currentState.remoteBuildId ?? '').trim();
  if (!targetId) {
    emit({ status: 'idle', remoteBuildId: null });
    return;
  }

  reloadingInProgress = true;
  writeReloadGuard(targetId);
  emit({ status: 'updating', remoteBuildId: targetId });

  // Failsafe: if a mobile WebView blocks or ignores location.replace, never spin forever
  failsafeTimer = window.setTimeout(() => {
    failsafeTimer = null;
    reloadingInProgress = false;
    emit({ status: 'idle', remoteBuildId: null });
  }, AUTO_UPDATE_RELOAD_FAILSAFE_MS);

  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      let sentSkipWaiting = false;
      await Promise.all(
        registrations.map(async (reg) => {
          if (reg.waiting) {
            sentSkipWaiting = true;
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          await reg.update().catch(() => undefined);
        })
      );
      if (sentSkipWaiting) {
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, 1200);
          navigator.serviceWorker.addEventListener(
            'controllerchange',
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
        });
      }
    }
  } catch {
    // proceed to cache-busted navigation even if cache/SW cleanup throws
  }

  const nextUrl = buildCacheBustUrl(window.location.href, targetId);
  if (nextUrl !== window.location.href) {
    window.location.replace(nextUrl);
  } else {
    window.location.reload();
  }
}

function scheduleAutoReload(targetBuildId: string, delayMs = 700): void {
  if (typeof window === 'undefined' || reloadingInProgress || reloadTimer !== null) {
    return;
  }
  emit({ status: 'updating', remoteBuildId: targetBuildId });
  reloadTimer = window.setTimeout(() => {
    reloadTimer = null;
    void applyPendingUpdateNow(targetBuildId);
  }, delayMs);
}

/**
 * Called by App.tsx whenever an actual user trade starts or finishes.
 * If a new deployment arrived during a trade, auto-applies right after it completes.
 */
export function setAutoUpdateTradeActive(active: boolean): void {
  const wasActive = tradeActive;
  tradeActive = active;
  if (
    wasActive &&
    !active &&
    currentState.status === 'available' &&
    currentState.remoteBuildId &&
    !reloadingInProgress
  ) {
    scheduleAutoReload(currentState.remoteBuildId, 900);
  }
}

/**
 * Never blindly reload on SW controllerchange/onNeedRefresh — always verify
 * against live /version.json first so a stale or freshly registered SW cannot
 * trap installed PWAs in an infinite "updating..." spinner loop.
 */
export function handleServiceWorkerControllerChange(): void {
  if (typeof window === 'undefined' || reloadingInProgress) return;
  void checkForAppUpdate({ force: true, isProd: true });
}

export async function checkForAppUpdate(options?: {
  force?: boolean;
  isProd?: boolean;
}): Promise<void> {
  if (typeof window === 'undefined') return;
  const isProd = options?.isProd ?? false;
  if (!isProd || !localBuildIdRef || reloadingInProgress) return;

  const nowMs = Date.now();
  const isVisible = document.visibilityState === 'visible';
  const isOnline = navigator.onLine !== false;
  if (
    !options?.force &&
    !canCheckForUpdate({
      isVisible,
      isOnline,
      lastCheckedAt,
      nowMs,
      minIntervalMs: AUTO_UPDATE_COOLDOWN_MS,
    })
  ) {
    return;
  }
  if (!isOnline) return;
  lastCheckedAt = nowMs;

  if (pendingRegistration) {
    pendingRegistration.update().catch(() => undefined);
  }

  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller
    ? window.setTimeout(() => controller.abort(), AUTO_UPDATE_FETCH_TIMEOUT_MS)
    : null;

  try {
    const resp = await fetch(`/version.json?t=${nowMs}`, {
      cache: 'no-store',
      signal: controller?.signal,
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!resp.ok) return;
    const text = await resp.text();
    const payload = parseVersionPayload(text);
    if (!payload) return;

    const guard = readReloadGuardEntry();
    if (localBuildIdRef === payload.buildId) {
      clearReloadGuard();
      if (currentState.status !== 'idle') {
        emit({ status: 'idle', remoteBuildId: null });
      }
      return;
    }

    if (isReloadGuardActive(guard, payload.buildId, nowMs)) {
      const sameTriedBuild = (guard?.buildId ?? '').trim() === payload.buildId.trim();
      if (sameTriedBuild) {
        if (currentState.status === 'updating') {
          emit({ status: 'idle', remoteBuildId: null });
        }
        return;
      }
      // A genuinely newer deploy arrived during the reload cooldown — show the banner
      // immediately to all licensed users so they see it and can tap UPDATE NOW safely.
      emit({
        status: 'available',
        remoteBuildId: payload.buildId,
        remoteVersion: payload.version,
        updateScope: payload.updateScope,
        noteEn: payload.noteEn,
        noteUr: payload.noteUr,
      });
      return;
    }

    const action = evaluateAutoUpdateAction({
      localBuildId: localBuildIdRef,
      remoteBuildId: payload.buildId,
      lastReloadedBuildId: guard?.buildId ?? null,
      isTradeActive: tradeActive,
    });

    if (action === 'auto_reload') {
      emit({
        status: 'updating',
        remoteBuildId: payload.buildId,
        remoteVersion: payload.version,
        updateScope: payload.updateScope,
        noteEn: payload.noteEn,
        noteUr: payload.noteUr,
      });
      scheduleAutoReload(payload.buildId, 700);
    } else if (action === 'notify_defer') {
      emit({
        status: 'available',
        remoteBuildId: payload.buildId,
        remoteVersion: payload.version,
        updateScope: payload.updateScope,
        noteEn: payload.noteEn,
        noteUr: payload.noteUr,
      });
    }
  } catch {
    // offline, abort timeout, or transient network hiccup — retry on next wake/focus/interval
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
  }
}

export function bindServiceWorkerRegistration(
  registration: ServiceWorkerRegistration | undefined
): void {
  if (!registration) return;
  pendingRegistration = registration;
  // Trigger update check immediately when a freshly opened app wakes up
  registration.update().catch(() => undefined);
}

export function initAutoUpdater(options: {
  localBuildId: string;
  isProd: boolean;
}): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;
  localBuildIdRef = options.localBuildId;

  // Clean up temporary _abv query param right after a successful hard update navigation
  const cleanedPath = stripCacheBustParam(window.location.href);
  if (cleanedPath && window.history?.replaceState) {
    window.history.replaceState(null, '', cleanedPath);
  }
  const guard = readReloadGuardEntry();
  if (shouldClearReloadGuard(localBuildIdRef, guard?.buildId)) {
    clearReloadGuard();
  }

  if (!options.isProd) return;

  // Immediate check on app launch (crucial for iOS Home Screen standalone launch)
  void checkForAppUpdate({ force: true, isProd: true });

  // Fast visible-tab periodic check (~84-byte version.json)
  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdate({ isProd: true });
    }
  }, AUTO_UPDATE_INTERVAL_MS);

  // Instant check on phone unlock, app resume, bfcache restore (iOS), focus, or reconnect
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdate({ force: true, isProd: true });
    }
  });
  window.addEventListener('pageshow', (event) => {
    void checkForAppUpdate({ force: Boolean(event.persisted), isProd: true });
  });
  window.addEventListener('focus', () => {
    void checkForAppUpdate({ isProd: true });
  });
  window.addEventListener('online', () => {
    void checkForAppUpdate({ force: true, isProd: true });
  });
}
