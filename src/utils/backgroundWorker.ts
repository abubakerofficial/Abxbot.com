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
        const ts = typeof ev.data === 'number' ? ev.data : Date.now();
        onTick(ts);
      };
    } catch {
      worker = null;
    }
  }

  // Fallback interval only when Blob workers are unavailable/restricted (never double-tick!)
  if (!worker) {
    fallbackId = window.setInterval(() => {
      onTick(Date.now());
    }, Math.max(180, Math.floor(intervalMs)));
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
