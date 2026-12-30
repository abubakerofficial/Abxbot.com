/**
 * Background Web Worker timer + Screen Wake Lock helpers so mobile tab switches
 * (e.g. toggling over to Quotex) do not throttle AB Bot's signal clock or voice alerts.
 */

export interface BackgroundTickerHandle {
  stop: () => void;
}

export function startBackgroundTicker(
  intervalMs: number,
  onTick: (nowMs: number) => void
): BackgroundTickerHandle {
  if (typeof window === 'undefined') {
    return { stop: () => {} };
  }

  let worker: Worker | null = null;
  let blobUrl: string | null = null;
  let fallbackId: number | null = null;
  let watchdogId: number | null = null;
  let lastWorkerTickAt = Date.now();
  const safeIntervalMs = Math.max(180, Math.floor(intervalMs));

  if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
    try {
      const code = `
        const ms = ${Math.max(120, Math.floor(intervalMs))};
        setInterval(() => {
          self.postMessage(Date.now());
        }, ms);
      `;
      const blob = new Blob([code], { type: 'application/javascript' });
      blobUrl = URL.createObjectURL(blob);
      worker = new Worker(blobUrl);
      worker.onmessage = (ev) => {
        lastWorkerTickAt = Date.now();
        const ts = typeof ev.data === 'number' ? ev.data : lastWorkerTickAt;
        onTick(ts);
      };
      worker.onerror = () => {
        lastWorkerTickAt = 0;
      };
    } catch {
      worker = null;
    }
  }

  // Fallback interval when Blob workers are unavailable/restricted, plus a silent-stall
  // watchdog when a worker is created without throwing but never delivers messages.
  if (!worker) {
    fallbackId = window.setInterval(() => {
      onTick(Date.now());
    }, safeIntervalMs);
  } else {
    watchdogId = window.setInterval(() => {
      const now = Date.now();
      if (now - lastWorkerTickAt >= Math.max(900, safeIntervalMs * 2)) {
        onTick(now);
      }
    }, Math.max(500, safeIntervalMs));
  }

  return {
    stop: () => {
      if (worker) {
        try {
          worker.terminate();
        } catch {
          // ignore
        }
        worker = null;
      }
      if (blobUrl) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // ignore
        }
        blobUrl = null;
      }
      if (fallbackId !== null) {
        window.clearInterval(fallbackId);
        fallbackId = null;
      }
      if (watchdogId !== null) {
        window.clearInterval(watchdogId);
        watchdogId = null;
      }
    },
  };
}

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

let activeWakeLock: WakeLockSentinelLike | null = null;

export async function requestScreenWakeLock(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
  };
  if (!nav.wakeLock?.request) return false;
  try {
    if (activeWakeLock && !activeWakeLock.released) {
      return true;
    }
    activeWakeLock = await nav.wakeLock.request('screen');
    return true;
  } catch {
    return false;
  }
}

export async function releaseScreenWakeLock(): Promise<void> {
  if (!activeWakeLock) return;
  try {
    await activeWakeLock.release();
  } catch {
    // ignore
  } finally {
    activeWakeLock = null;
  }
}
