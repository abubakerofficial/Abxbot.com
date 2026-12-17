import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, CheckCircle2, Smartphone, Share, X, WifiOff, ExternalLink } from 'lucide-react';
import type { Language } from '../types/trading';
import { usePWAInstall } from '../utils/usePWAInstall';

interface PWAInstallButtonProps {
  lang: Language;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ lang, compact = false }) => {
  const { canNativeInstall, isInstalled, isIOS, isAndroid, isInIframe, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const label = isInstalled
    ? lang === 'ur'
      ? 'ایپ انسٹال ہے'
      : 'App Installed'
    : lang === 'ur'
      ? 'ایپ ڈاؤن لوڈ'
      : 'Download App';

  const handleClick = async () => {
    if (canNativeInstall) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        data-testid="download-app-btn"
        className={`flex items-center gap-1.5 rounded-lg border font-bold transition-all whitespace-nowrap cursor-pointer ${
          isInstalled
            ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'
            : 'bg-sky-600/20 hover:bg-sky-600/35 border-sky-400/50 text-sky-200 shadow-sm shadow-sky-500/15'
        } ${compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-xs'}`}
        title={
          lang === 'ur'
            ? 'iPhone اور Android موبائل پر ایپ انسٹال کریں'
            : 'Install AB Bot App on iPhone & Android'
        }
      >
        {isInstalled ? (
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        ) : (
          <Download className="w-3.5 h-3.5 text-sky-300 shrink-0" />
        )}
        <span>{label}</span>
      </button>

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            data-testid="download-app-modal"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-700 bg-[#0F1522] p-5 text-slate-100 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
              dir={lang === 'ur' ? 'rtl' : 'ltr'}
            >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5 text-sky-300" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    {lang === 'ur' ? 'موبائل ایپ ڈاؤن لوڈ (iPhone & Android)' : 'Download AB Bot App (iPhone & Android)'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {lang === 'ur'
                      ? 'فل سکرین PC ونڈو اور زیرو-ڈیلے لائیو سنک کے لیے انسٹال کریں'
                      : 'Install for full-screen PC Window mode & zero-delay sync'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-950/30 p-3 text-xs text-amber-200 flex items-center justify-between gap-2">
                <span>
                  {lang === 'ur'
                    ? 'ڈاؤن لوڈ کے لیے ایپ کو براؤزر ٹیب میں کھولیں:'
                    : 'For direct 1-tap browser install, open in its own tab:'}
                </span>
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-100 font-bold whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {lang === 'ur' ? 'کھولیں' : 'Open Tab'}
                </a>
              </div>
            )}

            <div className="space-y-2.5">
              {/* Android Instructions */}
              <div
                className={`rounded-xl border p-3.5 ${
                  isAndroid
                    ? 'border-emerald-500/50 bg-emerald-950/25'
                    : 'border-slate-800 bg-slate-900/60'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                    Android (Chrome / Edge)
                  </span>
                  {canNativeInstall && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await promptInstall();
                        if (res === 'accepted') setShowGuide(false);
                      }}
                      className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                    >
                      {lang === 'ur' ? 'ابھی انسٹال کریں' : 'Install Now'}
                    </button>
                  )}
                </div>
                <ol className="text-xs text-slate-300 space-y-1 list-decimal list-inside">
                  <li>
                    {lang === 'ur'
                      ? 'Chrome میں اوپر دائیں جانب ⋮ مینیو پر کلک کریں۔'
                      : 'Tap the ⋮ menu in Chrome (top-right).'}
                  </li>
                  <li>
                    {lang === 'ur'
                      ? '"Install app" یا "Add to Home screen" منتخب کریں۔'
                      : 'Tap "Install app" or "Add to Home screen".'}
                  </li>
                </ol>
              </div>

              {/* iPhone / iOS Safari Instructions */}
              <div
                className={`rounded-xl border p-3.5 ${
                  isIOS
                    ? 'border-sky-500/50 bg-sky-950/25'
                    : 'border-slate-800 bg-slate-900/60'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1.5">
                  <Share className="w-3.5 h-3.5 text-sky-400" />
                  <span className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                    iPhone / iPad (Safari)
                  </span>
                </div>
                <ol className="text-xs text-slate-300 space-y-1 list-decimal list-inside">
                  <li>
                    {lang === 'ur'
                      ? 'Safari براؤزر میں نیچے Share آئیکون پر کلک کریں۔'
                      : 'Open in Safari and tap the Share icon (square with arrow).'}
                  </li>
                  <li>
                    {lang === 'ur'
                      ? 'نیچے سکرول کر کے "Add to Home Screen" دبائیں اور Add کریں۔'
                      : 'Scroll down, tap "Add to Home Screen", then tap Add.'}
                  </li>
                </ol>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
            >
              {lang === 'ur' ? 'ٹھیک ہے' : 'Got it'}
            </button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{ lang: Language }> = ({ lang }) => {
  const [offline, setOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOffline = () => setOffline(true);
    const onOnline = () => setOffline(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      className="bg-amber-950/90 border-b border-amber-500/40 px-4 py-1.5 text-center text-xs font-bold text-amber-200 flex items-center justify-center gap-2"
      role="status"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>
        {lang === 'ur'
          ? 'انٹرنیٹ منقطع ہے — آف لائن کیشڈ موڈ فعال ہے، دوبارہ آن لائن ہوتے ہی لائیو سنک بحال ہوگا'
          : 'Offline mode active — reconnect to resume synchronized live market feed'}
      </span>
    </div>
  );
};
