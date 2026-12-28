import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {AppErrorBoundary} from './components/AppErrorBoundary.tsx';
import {LicenseGate} from './components/LicenseGate.tsx';
import './index.css';
import {
  bindServiceWorkerRegistration,
  handleServiceWorkerControllerChange,
  initAutoUpdater,
} from './utils/autoUpdate';

declare const __APP_BUILD_ID__: string;

const LOCAL_BUILD_ID =
  typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : '';

if (typeof window !== 'undefined') {
  if ('serviceWorker' in navigator) {
    if (import.meta.env.PROD) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        handleServiceWorkerControllerChange();
      });
      registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          bindServiceWorkerRegistration(registration);
        },
        onNeedRefresh() {
          handleServiceWorkerControllerChange();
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

  initAutoUpdater({
    localBuildId: LOCAL_BUILD_ID,
    isProd: import.meta.env.PROD,
  });

  // Block mobile / installed PWA double-tap zoom completely without breaking normal taps or scrolling
  let lastTouchEnd = 0;
  document.addEventListener(
    'touchend',
    (event) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      const now = Date.now();
      if (now - lastTouchEnd <= 320 && event.touches.length === 0) {
        event.preventDefault();
      }
      lastTouchEnd = now;
    },
    { passive: false }
  );
  document.addEventListener(
    'dblclick',
    (event) => {
      event.preventDefault();
    },
    { passive: false }
  );
  document.addEventListener('gesturestart', (event) => {
    event.preventDefault();
  });
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <LicenseGate>
      <App />
    </LicenseGate>
  </AppErrorBoundary>
);

