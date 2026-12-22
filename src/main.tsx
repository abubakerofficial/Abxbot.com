import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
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
}

createRoot(document.getElementById('root')!).render(<App />);

