export type AutoUpdateStatus = 'idle' | 'available' | 'updating';

export interface AutoUpdateState {
  status: AutoUpdateStatus;
  remoteBuildId: string | null;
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
}

export const AUTO_UPDATE_RELOAD_GUARD_KEY = 'ab_bot_last_reloaded_build';
export const AUTO_UPDATE_INTERVAL_MS = 90_000;
export const AUTO_UPDATE_COOLDOWN_MS = 10_000;

/**
 * Pure decision function for automatic installed-app updates.
 * Guarantees no infinite reload loops and never interrupts an active trade.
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
    const parsed = JSON.parse(trimmed) as { buildId?: unknown; builtAt?: unknown };
    if (typeof parsed?.buildId !== 'string' || !parsed.buildId.trim()) {
      return null;
    }
    return {
      buildId: parsed.buildId.trim(),
      builtAt: typeof parsed.builtAt === 'string' ? parsed.builtAt : undefined,
    };
  } catch {
    return null;
  }
}

type AutoUpdateListener = (state: AutoUpdateState) => void;

const listeners = new Set<AutoUpdateListener>();
let currentState: AutoUpdateState = { status: 'idle', remoteBuildId: null };
let tradeActive = false;
let localBuildIdRef = '';
let initialized = false;
let lastCheckedAt = 0;
let reloadTimer: number | null = null;
let reloadingInProgress = false;
let pendingRegistration: ServiceWorkerRegistration | null = null;

function emit(next: AutoUpdateState): void {
  if (
    currentState.status === next.status &&
    currentState.remoteBuildId === next.remoteBuildId
  ) {
    return;
  }
  currentState = next;
  listeners.forEach((listener) => listener(currentState));
}

function readReloadGuard(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(AUTO_UPDATE_RELOAD_GUARD_KEY);
  } catch {
    return null;
  }
}

function writeReloadGuard(buildId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(AUTO_UPDATE_RELOAD_GUARD_KEY, buildId);
  } catch {
    // ignore private-mode storage errors on iOS Safari
  }
}

function clearScheduledReload(): void {
  if (reloadTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(reloadTimer);
    reloadTimer = null;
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
 * Purges stale Cache Storage entries, activates any waiting service worker,
 * and reloads into the newest GitHub/Vercel deployment.
 */
export async function applyPendingUpdateNow(
  explicitTargetBuildId?: string | null
): Promise<void> {
  if (typeof window === 'undefined' || reloadingInProgress) return;
  clearScheduledReload();
  reloadingInProgress = true;

  const targetId =
    (explicitTargetBuildId ?? currentState.remoteBuildId ?? `sw-${Date.now()}`).trim();
  writeReloadGuard(targetId);
  emit({ status: 'updating', remoteBuildId: targetId });

  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (reg) => {
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          await reg.update().catch(() => undefined);
        })
      );
    }
  } catch {
    // proceed to hard reload even if cache cleanup throws
  }

  window.location.reload();
}

function scheduleAutoReload(targetBuildId: string, delayMs = 950): void {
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
 * Called by App.tsx whenever an active live trade starts or finishes.
 * If a new deployment arrived during a trade, auto-applies once the trade completes.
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
    scheduleAutoReload(currentState.remoteBuildId, 1200);
  }
}

export function handleServiceWorkerControllerChange(): void {
  if (typeof window === 'undefined' || reloadingInProgress) return;
  const targetId = currentState.remoteBuildId || 'sw-controller-change';
  if (readReloadGuard() === targetId) return;
  if (tradeActive) {
    emit({ status: 'available', remoteBuildId: targetId });
    return;
  }
  scheduleAutoReload(targetId, 600);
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

  try {
    const resp = await fetch(`/version.json?t=${nowMs}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!resp.ok) return;
    const text = await resp.text();
    const payload = parseVersionPayload(text);
    if (!payload) return;

    const action = evaluateAutoUpdateAction({
      localBuildId: localBuildIdRef,
      remoteBuildId: payload.buildId,
      lastReloadedBuildId: readReloadGuard(),
      isTradeActive: tradeActive,
    });

    if (action === 'auto_reload') {
      scheduleAutoReload(payload.buildId, 950);
    } else if (action === 'notify_defer') {
      emit({ status: 'available', remoteBuildId: payload.buildId });
    }
  } catch {
    // offline or transient network hiccup — retry on next wake/focus/interval
  }
}

export function bindServiceWorkerRegistration(
  registration: ServiceWorkerRegistration | undefined
): void {
  if (!registration) return;
  pendingRegistration = registration;
  // Also trigger update check immediately when a freshly installed app wakes up
  registration.update().catch(() => undefined);
}

export function initAutoUpdater(options: {
  localBuildId: string;
  isProd: boolean;
}): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;
  localBuildIdRef = options.localBuildId;

  if (!options.isProd) return;

  // Immediate check on app launch (crucial for iOS Home Screen standalone resume)
  void checkForAppUpdate({ force: true, isProd: true });

  // Gentle visible-tab periodic check (zero wasted requests when backgrounded)
  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdate({ isProd: true });
    }
  }, AUTO_UPDATE_INTERVAL_MS);

  // Instant check whenever user unlocks phone, resumes app, switches tab, or reconnects
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdate({ isProd: true });
    }
  });
  window.addEventListener('focus', () => {
    void checkForAppUpdate({ isProd: true });
  });
  window.addEventListener('online', () => {
    void checkForAppUpdate({ force: true, isProd: true });
  });
}
