import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Clock, KeyRound, Lock, LogOut, ShieldCheck, X } from 'lucide-react';
import { auth } from '../firebase';
import {
  activateOrVerifyLicenseKey,
  checkIsAdminUser,
  clearActiveLicenseKey,
  getOrCreateDeviceId,
  getServerNowMs,
  loadSavedLicenseKey,
  subscribeToLicenseKey,
  type LiveLicenseDoc,
} from '../services/licenseService';
import {
  formatAccessScopeLabel,
  formatRemainingDuration,
  isAdminPanelAllowedHost,
  isAdminPathRequested,
  isAdminRouteAllowedHost,
  normalizeLicenseKey,
  readLicenseKeyFromUrl,
  resolveEffectiveStatus,
  type LicenseAccessScope,
} from '../utils/licenseKey';
import { setAutoUpdateTradeActive } from '../utils/autoUpdate';
import { AdminKeyPanel } from './AdminKeyPanel';

interface LicenseAccessContextValue {
  accessScope: LicenseAccessScope;
  isAdminSession: boolean;
}

const LicenseAccessContext = createContext<LicenseAccessContextValue>({
  accessScope: 'ALL',
  isAdminSession: false,
});

export function useLicensedAccessScope(): LicenseAccessScope {
  return useContext(LicenseAccessContext).accessScope;
}

interface LicenseGateProps {
  children: React.ReactNode;
}

const STORAGE_LANG_KEY = 'ab_bot_lang_v1';

function readInitialLang(): 'en' | 'ur' {
  try {
    return localStorage.getItem(STORAGE_LANG_KEY) === 'ur' ? 'ur' : 'en';
  } catch {
    return 'en';
  }
}

interface LicenseTimerBadgeProps {
  adminBypassActive: boolean;
  activeScope: LicenseAccessScope;
  expiresAtMs: number | null | undefined;
  lang: 'en' | 'ur';
  allowAdminUi: boolean;
  onOpenAdmin: () => void;
  onLogout: () => void;
}

const LicenseTimerBadge: React.FC<LicenseTimerBadgeProps> = React.memo(
  ({
    adminBypassActive,
    activeScope,
    expiresAtMs,
    lang,
    allowAdminUi,
    onOpenAdmin,
    onLogout,
  }) => {
    const [expanded, setExpanded] = useState(false);
    const [nowMs, setNowMs] = useState(() => getServerNowMs());

    useEffect(() => {
      if (adminBypassActive || !expiresAtMs) return;
      const tick = () => setNowMs(getServerNowMs());
      tick();
      const id = window.setInterval(tick, 1000);
      return () => window.clearInterval(id);
    }, [adminBypassActive, expiresAtMs]);

    const remainingMs = expiresAtMs ? Math.max(0, expiresAtMs - nowMs) : 0;
    const scopeBadgeText =
      activeScope === 'OTC' ? 'OTC' : activeScope === 'FOREX' ? 'FX' : 'ALL';
    const scopeColorClass =
      activeScope === 'OTC'
        ? 'text-amber-300'
        : activeScope === 'FOREX'
          ? 'text-cyan-300'
          : 'text-emerald-300';

    return (
      <div className="fixed bottom-[3.25rem] right-2 z-[80] sm:bottom-3 sm:right-3">
        {expanded ? (
          <div className="flex items-center gap-2 rounded-xl border border-slate-700/90 bg-[#0b1019]/98 px-2.5 py-1.5 text-[11px] shadow-xl">
            <div className="flex items-center gap-1.5 font-mono font-bold text-emerald-300">
              {adminBypassActive ? (
                <>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>ADMIN</span>
                </>
              ) : (
                <>
                  <Clock className="h-3.5 w-3.5" />
                  <span className={scopeColorClass}>{scopeBadgeText}</span>
                  <span>{formatRemainingDuration(remainingMs, lang)}</span>
                </>
              )}
            </div>
            {allowAdminUi && (
              <button
                type="button"
                onClick={() => {
                  onOpenAdmin();
                  setExpanded(false);
                }}
                className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-semibold text-slate-200 hover:border-emerald-400"
              >
                {lang === 'ur' ? 'ایڈمن' : 'Admin'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                onLogout();
              }}
              className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 font-semibold text-rose-300 hover:bg-rose-500/20"
              title={lang === 'ur' ? 'لاگ آؤٹ' : 'Logout Key'}
            >
              <LogOut className="h-3 w-3" />
              <span>{lang === 'ur' ? 'لاک' : 'Lock'}</span>
            </button>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="text-slate-400 hover:text-white"
              aria-label="Collapse timer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className={`flex items-center gap-1 rounded-lg border px-1.5 py-0.5 font-mono text-[9.5px] font-bold shadow-md transition opacity-85 hover:opacity-100 ${
              adminBypassActive
                ? 'border-emerald-500/40 bg-[#0b1019]/80 text-emerald-300'
                : remainingMs < 10 * 60 * 1000
                  ? 'border-rose-500/50 bg-rose-950/90 text-rose-200 opacity-100'
                  : 'border-slate-700/75 bg-[#0b1019]/75 text-emerald-300 hover:border-emerald-400/60'
            }`}
            title={formatAccessScopeLabel(activeScope, lang)}
          >
            {adminBypassActive ? (
              <>
                <ShieldCheck className="h-2.5 w-2.5" />
                <span>ADMIN</span>
              </>
            ) : (
              <>
                <Clock className="h-2.5 w-2.5" />
                <span className={scopeColorClass}>{scopeBadgeText}</span>
                <span>·</span>
                <span>{formatRemainingDuration(remainingMs, lang)}</span>
              </>
            )}
          </button>
        )}
      </div>
    );
  }
);
LicenseTimerBadge.displayName = 'LicenseTimerBadge';

export const LicenseGate: React.FC<LicenseGateProps> = ({ children }) => {
  // Visible Admin Panel buttons appear ONLY inside AI Studio Google Preview / local dev (hidden from visitors on Vercel)
  const allowAdminUi = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return isAdminPanelAllowedHost(window.location.hostname);
  }, []);

  // Direct `/admin` route works on abxbot-com.vercel.app/admin as well as preview/local dev (still locked to verified owner Google login)
  const allowAdminRoute = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return isAdminRouteAllowedHost(window.location.hostname);
  }, []);

  const [lang, setLang] = useState<'en' | 'ur'>(readInitialLang);
  const [checking, setChecking] = useState(true);
  const [unlockedKey, setUnlockedKey] = useState<string | null>(null);
  const [licenseDoc, setLicenseDoc] = useState<LiveLicenseDoc | null>(null);
  const [adminBypassActive, setAdminBypassActive] = useState(false);
  const [isAdminSignedIn, setIsAdminSignedIn] = useState(false);

  const [inputKey, setInputKey] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [adminOpen, setAdminOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (!isAdminRouteAllowedHost(window.location.hostname)) return false;
    return isAdminPathRequested(
      window.location.pathname,
      window.location.hash,
      window.location.search
    );
  });

  const deviceIdRef = useRef<string>('');
  const lockTapRef = useRef<{ count: number; lastMs: number }>({ count: 0, lastMs: 0 });

  const handleSecretLockTap = useCallback(() => {
    if (!allowAdminRoute) return;
    const now = Date.now();
    if (now - lockTapRef.current.lastMs > 2500) {
      lockTapRef.current = { count: 1, lastMs: now };
      return;
    }
    const nextCount = lockTapRef.current.count + 1;
    lockTapRef.current = { count: nextCount, lastMs: now };
    if (nextCount >= 5) {
      lockTapRef.current = { count: 0, lastMs: 0 };
      setAdminOpen(true);
    }
  }, [allowAdminRoute]);

  useEffect(() => {
    deviceIdRef.current = getOrCreateDeviceId();
  }, []);

  const toggleLang = useCallback(() => {
    setLang((prev) => {
      const next = prev === 'ur' ? 'en' : 'ur';
      try {
        localStorage.setItem(STORAGE_LANG_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // Watch Firebase auth when Admin button or /admin route is allowed
  useEffect(() => {
    if (!allowAdminRoute) return;
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (u) {
        const ok = await checkIsAdminUser(u);
        setIsAdminSignedIn(ok);
        if (ok) {
          // Verified owner never needs to type a license key
          setAdminBypassActive(true);
        } else {
          setAdminBypassActive(false);
        }
      } else {
        setIsAdminSignedIn(false);
        setAdminBypassActive(false);
      }
    });
    return unsub;
  }, [allowAdminRoute]);

  // Keep manifest & iOS Home Screen title synced to /admin-manifest.webmanifest whenever Admin Panel is active
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isAdminRouteNow =
      adminOpen ||
      isAdminPathRequested(
        window.location.pathname,
        window.location.hash,
        window.location.search
      );
    const targetManifest = isAdminRouteNow
      ? '/admin-manifest.webmanifest'
      : '/manifest.webmanifest';
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'manifest';
      document.head.appendChild(link);
    }
    if (link.getAttribute('href') !== targetManifest) {
      link.setAttribute('href', targetManifest);
    }
    const appleTitle = document.querySelector<HTMLMetaElement>(
      'meta[name="apple-mobile-web-app-title"]'
    );
    if (appleTitle) {
      appleTitle.content = isAdminRouteNow ? 'AB Admin' : 'AB Bot';
    }
  }, [adminOpen]);

  // Keep /admin and #admin navigation smooth without requiring a full page reload
  useEffect(() => {
    if (!allowAdminRoute) return;
    const syncAdminFromUrl = () => {
      if (
        isAdminPathRequested(
          window.location.pathname,
          window.location.hash,
          window.location.search
        )
      ) {
        setAdminOpen(true);
      }
    };
    window.addEventListener('hashchange', syncAdminFromUrl);
    window.addEventListener('popstate', syncAdminFromUrl);
    return () => {
      window.removeEventListener('hashchange', syncAdminFromUrl);
      window.removeEventListener('popstate', syncAdminFromUrl);
    };
  }, [allowAdminRoute]);

  // Prevent background page scrolling while the full-screen Admin Panel is open on PC / mobile
  useEffect(() => {
    if (!(allowAdminRoute && adminOpen) || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [allowAdminRoute, adminOpen]);

  const forceLockout = useCallback(
    (reasonEn: string, reasonUr: string) => {
      clearActiveLicenseKey();
      setAutoUpdateTradeActive(false);
      setUnlockedKey(null);
      setLicenseDoc(null);
      setErrorMsg(lang === 'ur' ? reasonUr : reasonEn);
    },
    [lang]
  );

  const verifyAndUnlock = useCallback(
    async (rawKey: string, silentIfInvalid = false) => {
      const devId = deviceIdRef.current || getOrCreateDeviceId();
      deviceIdRef.current = devId;
      const result = await activateOrVerifyLicenseKey(rawKey, devId);
      if (result.ok) {
        setUnlockedKey(result.keyCode);
        setLicenseDoc(result.doc);
        setAdminBypassActive(false);
        setErrorMsg(null);
        return true;
      }
      if (!silentIfInvalid) {
        setErrorMsg(lang === 'ur' ? result.messageUr : result.messageEn);
      } else {
        clearActiveLicenseKey();
        setErrorMsg(lang === 'ur' ? result.messageUr : result.messageEn);
      }
      return false;
    },
    [lang]
  );

  // Initial check: URL ?key=... takes priority, otherwise saved localStorage key
  useEffect(() => {
    let active = true;
    const boot = async () => {
      const urlKey =
        typeof window !== 'undefined' ? readLicenseKeyFromUrl(window.location.search) : null;
      const savedKey = loadSavedLicenseKey();
      const candidate = urlKey ?? savedKey;

      if (urlKey) {
        setInputKey(urlKey);
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete('key');
          window.history.replaceState(null, '', url.pathname + url.search + url.hash);
        } catch {
          // ignore
        }
      }

      if (candidate) {
        try {
          await verifyAndUnlock(candidate, true);
        } catch {
          if (active) {
            setErrorMsg(
              lang === 'ur'
                ? 'سرور سے رابطہ نہیں ہو سکا۔ دوبارہ کوشش کریں۔'
                : 'Could not verify license key. Please retry.'
            );
          }
        }
      }
      if (active) setChecking(false);
    };
    void boot();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Real-time Firestore watcher: immediately locks user out if Admin revokes, deletes, or expires key (and syncs scope changes live!)
  const activeKeyHash = licenseDoc?.keyHash ?? null;
  useEffect(() => {
    if (!activeKeyHash || adminBypassActive) return;
    const unsub = subscribeToLicenseKey(
      activeKeyHash,
      (nextDoc) => {
        if (!nextDoc) {
          forceLockout(
            'Your key was removed by Admin. Please enter a valid key.',
            'آپ کی کی ایڈمن نے ڈیلیٹ کر دی ہے۔ نئی کی درج کریں۔'
          );
          return;
        }
        const eff = resolveEffectiveStatus(nextDoc.status, nextDoc.expiresAtMs, getServerNowMs());
        if (eff === 'REVOKED') {
          forceLockout(
            'Your key has been revoked by Admin.',
            'آپ کی کی ایڈمن نے بند کر دی ہے۔'
          );
          return;
        }
        if (eff === 'EXPIRED') {
          forceLockout(
            'Your key time has expired. Enter a new key to continue.',
            'آپ کی کی کا ٹائم ختم ہو گیا ہے۔ دوبارہ چلانے کے لیے نئی کی لگائیں۔'
          );
          return;
        }
        const devId = deviceIdRef.current;
        if (devId && nextDoc.deviceIds.length > 0 && !nextDoc.deviceIds.includes(devId)) {
          forceLockout(
            'Your session was reset by Admin. Please re-enter your key.',
            'آپ کا سیشن ایڈمن نے ریسیٹ کیا ہے۔ دوبارہ کی درج کریں۔'
          );
          return;
        }
        setLicenseDoc(nextDoc);
      },
      () => {
        // Keep current state briefly on transient error; timer still enforces hard expiry
      }
    );
    return unsub;
  }, [activeKeyHash, adminBypassActive, forceLockout]);

  // Precise expiration timeout (plus wake-up visibility check) — never re-renders <App /> every second!
  const licenseExpiresAtMs = licenseDoc?.expiresAtMs ?? null;
  useEffect(() => {
    if (!licenseExpiresAtMs || adminBypassActive) return;
    let timerId: number | null = null;
    const scheduleCheck = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      const leftMs = licenseExpiresAtMs - getServerNowMs();
      if (leftMs <= 0) {
        forceLockout(
          'Your key time has expired. Enter a new key to continue.',
          'آپ کی کی کا ٹائم ختم ہو گیا ہے۔ جاری رکھنے کے لیے نئی کی لگائیں۔'
        );
        return;
      }
      // Cap single setTimeout delay to 32-bit signed max (~24.8 days) and chain smoothly
      const delay = Math.min(leftMs + 100, 2_147_483_000);
      timerId = window.setTimeout(scheduleCheck, delay);
    };
    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        scheduleCheck();
      }
    };
    scheduleCheck();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [licenseExpiresAtMs, adminBypassActive, forceLockout]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await verifyAndUnlock(inputKey, false);
    } catch {
      setErrorMsg(
        lang === 'ur'
          ? 'کی چیک کرنے میں مسئلہ آیا۔ انٹرنیٹ چیک کریں۔'
          : 'Network error while verifying key. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogoutKey = useCallback(() => {
    clearActiveLicenseKey();
    setAutoUpdateTradeActive(false);
    setUnlockedKey(null);
    setLicenseDoc(null);
    setAdminBypassActive(false);
    setInputKey('');
    setErrorMsg(null);
  }, []);

  const handleOpenAdmin = useCallback(() => {
    setAdminOpen(true);
  }, []);

  const isUnlocked = Boolean(adminBypassActive || (unlockedKey && licenseDoc));
  const activeScope: LicenseAccessScope = adminBypassActive
    ? 'ALL'
    : licenseDoc?.accessScope ?? 'ALL';

  const contextValue = useMemo<LicenseAccessContextValue>(
    () => ({
      accessScope: activeScope,
      isAdminSession: adminBypassActive,
    }),
    [activeScope, adminBypassActive]
  );

  if (checking && !(allowAdminRoute && adminOpen)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#06090e] px-4 text-slate-300">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-400">
          <KeyRound className="h-6 w-6 animate-pulse" />
        </div>
        <div className="text-sm font-semibold tracking-wide text-slate-200">AB Bot v0.5.2</div>
        <div className="mt-1 text-xs text-slate-500">
          {lang === 'ur' ? 'لائسنس کی چیک ہو رہی ہے...' : 'Checking license access...'}
        </div>
      </div>
    );
  }

  return (
    <LicenseAccessContext.Provider value={contextValue}>
      {isUnlocked ? (
        <>
          {children}

          <LicenseTimerBadge
            adminBypassActive={adminBypassActive}
            activeScope={activeScope}
            expiresAtMs={licenseExpiresAtMs}
            lang={lang}
            allowAdminUi={allowAdminUi}
            onOpenAdmin={handleOpenAdmin}
            onLogout={handleLogoutKey}
          />
        </>
      ) : (
        <div className="relative flex min-h-screen w-full flex-col overflow-hidden bg-[#06090e] px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] text-slate-100">
          <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(16,185,129,0.12),transparent_55%)]" />

          {/* Safe-area top controls — visible Admin Panel button ONLY inside AI Studio Google Preview / local dev */}
          <div className="relative z-10 flex w-full items-center justify-end gap-2 pb-4">
            <button
              type="button"
              onClick={toggleLang}
              className="rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-slate-500"
            >
              {lang === 'ur' ? 'EN' : 'اردو'}
            </button>
            {allowAdminUi && (
              <button
                type="button"
                onClick={() => setAdminOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 hover:border-emerald-500/60"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {lang === 'ur' ? 'ایڈمن پینل' : 'Admin Panel'}
              </button>
            )}
          </div>

          <div className="relative z-10 flex flex-1 items-center justify-center">
          <div
            dir={lang === 'ur' ? 'rtl' : 'ltr'}
            className="w-full max-w-md rounded-2xl border border-slate-800/90 bg-[#0b1019] p-6 shadow-2xl"
          >
            <div className="mb-5 flex flex-col items-center text-center">
              <button
                type="button"
                onClick={handleSecretLockTap}
                className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 shadow-lg shadow-emerald-500/10 active:scale-95"
                aria-label="AB Bot Lock"
              >
                <Lock className="h-7 w-7" />
              </button>
              <h1 className="text-lg font-extrabold tracking-wide text-slate-100">AB Bot v0.5.2</h1>
              <p className="mt-1 text-xs text-slate-400">
                {lang === 'ur'
                  ? 'بوٹ آن کرنے کے لیے ایڈمن سے ملی ہوئی لائسنس کی درج کریں'
                  : 'Enter your Admin-issued license key to unlock the trading desk'}
              </p>
            </div>

            {errorMsg && (
              <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-center text-xs font-medium text-rose-200">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex flex-col gap-3">
              <div>
                <label
                  htmlFor="ab-license-key-input"
                  className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                >
                  {lang === 'ur' ? 'لائسنس کی' : 'License Key'}
                </label>
                <input
                  id="ab-license-key-input"
                  type="text"
                  dir="ltr"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={inputKey}
                  onChange={(e) => setInputKey(normalizeLicenseKey(e.target.value))}
                  placeholder="AB-XXXX-XXXX-XXXX-XXXX"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-3 text-center font-mono text-sm font-bold tracking-wider text-emerald-200 placeholder:text-slate-600 outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !inputKey.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <KeyRound className="h-4 w-4" />
                {isSubmitting
                  ? lang === 'ur'
                    ? 'چیک ہو رہا ہے...'
                    : 'Verifying Key...'
                  : lang === 'ur'
                    ? 'بوٹ ان لاک کریں'
                    : 'Unlock Bot'}
              </button>
            </form>

            {allowAdminRoute && isAdminSignedIn && (
              <button
                type="button"
                onClick={() => setAdminBypassActive(true)}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
              >
                <ShieldCheck className="h-4 w-4" />
                {lang === 'ur' ? 'ایڈمن کے طور پر بوٹ کھولیں' : 'Enter as Verified Admin'}
              </button>
            )}

            <div className="mt-5 border-t border-slate-800 pt-3 text-center text-[11px] text-slate-500">
              {lang === 'ur'
                ? 'ٹائم ختم ہوتے ہی بوٹ خودکار لاک ہو جائے گا۔ کی لینے کے لیے ایڈمن سے رابطہ کریں۔'
                : 'Access automatically locks when your key timer reaches zero.'}
            </div>
          </div>
          </div>
        </div>
      )}

      {allowAdminRoute && adminOpen && (
        <AdminKeyPanel
          lang={lang}
          onToggleLang={toggleLang}
          onClose={() => {
            setAdminOpen(false);
            try {
              const url = new URL(window.location.href);
              let changed = false;
              if (url.pathname.replace(/\/+$/, '').toLowerCase() === '/admin') {
                url.pathname = '/';
                changed = true;
              }
              if (url.hash.toLowerCase() === '#admin') {
                url.hash = '';
                changed = true;
              }
              if (url.searchParams.has('admin')) {
                url.searchParams.delete('admin');
                changed = true;
              }
              if (changed) {
                window.history.replaceState(null, '', url.pathname + url.search + url.hash);
              }
            } catch {
              // ignore
            }
          }}
          onEnterAsAdmin={() => {
            setAdminBypassActive(true);
            setAdminOpen(false);
            try {
              const url = new URL(window.location.href);
              let changed = false;
              if (url.pathname.replace(/\/+$/, '').toLowerCase() === '/admin') {
                url.pathname = '/';
                changed = true;
              }
              if (url.hash.toLowerCase() === '#admin') {
                url.hash = '';
                changed = true;
              }
              if (url.searchParams.has('admin')) {
                url.searchParams.delete('admin');
                changed = true;
              }
              if (changed) {
                window.history.replaceState(null, '', url.pathname + url.search + url.hash);
              }
            } catch {
              // ignore
            }
          }}
        />
      )}
    </LicenseAccessContext.Provider>
  );
};
