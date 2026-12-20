import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

declare const __APP_BUILD_ID__: string;

const LOCAL_BUILD_ID =
  typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : '';
const RELOAD_GUARD_KEY = 'ab_bot_last_reloaded_build';

async function clearStaleCachesAndReload(targetBuildId: string): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if (sessionStorage.getItem(RELOAD_GUARD_KEY) === targetBuildId) return;
    sessionStorage.setItem(RELOAD_GUARD_KEY, targetBuildId);
  } catch {
    // ignore storage errors on private iOS tabs
  }
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => undefined)));
    }
  } catch {
    // proceed to reload anyway
  }
  window.location.reload();
}

async function checkForNewDeployment(): Promise<void> {
  if (typeof window === 'undefined' || !LOCAL_BUILD_ID) return;
  // Skip live polling on dev localhost where dist/version.json does not exist
  if (import.meta.env.DEV) return;
  try {
    const resp = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {'Cache-Control': 'no-cache'},
    });
    if (!resp.ok) return;
    const data = (await resp.json()) as {buildId?: string};
    if (data?.buildId && data.buildId !== LOCAL_BUILD_ID) {
      await clearStaleCachesAndReload(data.buildId);
    }
  } catch {
    // offline or transient network hiccup — ignore calmly
  }
}

if (typeof window !== 'undefined') {
  if ('serviceWorker' in navigator) {
    if (import.meta.env.PROD) {
      let reloadingFromSw = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloadingFromSw) return;
        reloadingFromSw = true;
        window.location.reload();
      });
      registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          if (!registration) return;
          window.setInterval(() => {
            registration.update().catch(() => undefined);
          }, 20_000);
        },
      });
    } else {
      // Unregister stale dev SWs so localhost previews always show fresh code
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => regs.forEach((r) => void r.unregister()))
        .catch(() => undefined);
    }
  }

  // Check for a fresh Vercel build on boot, every 20s, and whenever user returns to phone/tab
  void checkForNewDeployment();
  window.setInterval(() => {
    void checkForNewDeployment();
  }, 20_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkForNewDeployment();
    }
  });
  window.addEventListener('focus', () => {
    void checkForNewDeployment();
  });
}

createRoot(document.getElementById('root')!).render(<App />);
