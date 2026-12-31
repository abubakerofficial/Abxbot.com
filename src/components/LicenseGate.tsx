import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Clock, KeyRound, Lock, LogOut, ShieldCheck, X } from 'lucide-react';
import { auth } from '../firebase';
import { APP_VERSION } from '../utils/appVersion';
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
        <div className="text-sm font-semibold tracking-wide text-slate-200">AB Bot {APP_VERSION}</div>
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
        <div className="ab-hacker-bg relative flex min-h-screen w-full flex-col overflow-hidden bg-[#020306] px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] text-slate-100">
          <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_82%_56%_at_50%_22%,rgba(0,255,156,0.20),rgba(255,42,85,0.12)_48%,rgba(2,3,6,0.62)_84%)]" />
          <div className="ab-3d-floor-wrap" aria-hidden="true">
            <div className="ab-3d-floor" />
          </div>
          <div className="pointer-events-none fixed inset-x-0 top-0 h-[2px] overflow-hidden z-10">
            <div className="ab-laser-line h-full w-1/2 bg-gradient-to-r from-transparent via-[#00ff9c] to-transparent" />
          </div>

          {/* Safe-area top controls — visible Admin Panel button ONLY inside AI Studio Google Preview / local dev */}
          <div className="relative z-10 flex w-full items-center justify-end gap-2 pb-4">
            <button
              type="button"
              onClick={toggleLang}
              className="cyber-btn-metal rounded-[4px] px-3 py-1.5 text-[11px] font-bold tracking-wider text-cyan-200 cursor-pointer"
            >
              {lang === 'ur' ? 'EN' : 'اردو'}
            </button>
            {allowAdminUi && (
              <button
                type="button"
                onClick={() => setAdminOpen(true)}
                className="cyber-btn-cyan inline-flex items-center gap-1.5 rounded-[4px] px-3 py-1.5 text-[11px] font-bold tracking-wider cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {lang === 'ur' ? 'ایڈمن پینل' : 'Admin Panel'}
              </button>
            )}
          </div>

          <div className="relative z-10 flex flex-1 items-center justify-center">
          <div
            dir={lang === 'ur' ? 'rtl' : 'ltr'}
            className="ab-vault-3d cyber-hud relative w-full max-w-md rounded-[6px] border border-[#00ff9c]/45 bg-[linear-gradient(155deg,rgba(12,24,30,0.94)_0%,rgba(5,9,14,0.96)_58%,rgba(2,4,7,0.97)_100%)] p-6 sm:p-7 shadow-[0_24px_60px_rgba(0,0,0,0.85),0_0_36px_rgba(0,255,156,0.16)]"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden rounded-t-[6px]">
              <div className="ab-laser-line h-full w-2/3 bg-gradient-to-r from-transparent via-[#00ff9c] to-transparent" />
            </div>

            <div className="mb-5 flex flex-col items-center text-center">
              <div className="ab-holo-stage relative mb-4 h-24 w-24">
                <div
                  className="ab-holo-cube pointer-events-none"
                  style={{ '--cube-size': '70px' } as React.CSSProperties}
                  aria-hidden="true"
                >
                  <div className="ab-holo-face ab-holo-face--front" />
                  <div className="ab-holo-face ab-holo-face--back" />
                  <div className="ab-holo-face ab-holo-face--right" />
                  <div className="ab-holo-face ab-holo-face--left" />
                  <div className="ab-holo-face ab-holo-face--top" />
                  <div className="ab-holo-face ab-holo-face--bottom" />
                </div>
                <button
                  type="button"
                  onClick={handleSecretLockTap}
                  className="ab-icon-core absolute inset-0 m-auto z-10 flex h-11 w-11 items-center justify-center rounded-[6px] border-2 border-[#00ff9c]/85 bg-[radial-gradient(circle_at_center,rgba(0,255,156,0.38),rgba(4,10,14,0.94))] text-[#00ff9c] shadow-[0_0_24px_rgba(0,255,156,0.55),inset_0_0_14px_rgba(0,255,156,0.32)] transition-transform active:scale-95 cursor-pointer"
                  aria-label="AB Bot Lock"
                >
                  <Lock className="h-5 w-5 drop-shadow-[0_0_8px_rgba(0,255,156,0.95)]" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <h1 className="font-mono text-xl font-black tracking-[0.08em] text-[#eafff5] drop-shadow-[0_0_10px_rgba(0,255,156,0.45)]">
                  AB BOT
                </h1>
                <span className="ab-v05-badge rounded-[3px] px-1.5 py-0.5 font-mono text-[10.5px] font-black tracking-wider">
                  {APP_VERSION}
                </span>
              </div>
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-[3px] border border-[#ff2a55]/55 bg-[#ff2a55]/14 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#ffc4d1] shadow-[0_0_14px_rgba(255,42,85,0.22)]">
                BLACK-OPS · 150 ANALYSTS · 43 BOOKS
              </div>
              <p className="mt-2 text-xs font-medium text-cyan-100/75">
                {lang === 'ur'
                  ? 'بوٹ آن کرنے کے لیے ایڈمن سے ملی ہوئی لائسنس کی درج کریں'
                  : 'Enter your Admin-issued license key to unlock the trading desk'}
              </p>
            </div>

            {errorMsg && (
              <div className="mb-4 rounded-[4px] border border-[#ff3b5c]/65 bg-[#ff3b5c]/15 px-3.5 py-2.5 text-center text-xs font-semibold text-rose-200 shadow-[0_0_16px_rgba(255,59,92,0.2)]">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
              <div>
                <label
                  htmlFor="ab-license-key-input"
                  className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-cyan-300/90"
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
                  className="w-full rounded-[4px] border border-[#22d3ee]/45 bg-[#02060a] px-3.5 py-3 text-center font-mono text-sm font-extrabold tracking-[0.14em] text-[#7dffca] placeholder:text-slate-600 outline-none shadow-[inset_0_2px_10px_rgba(0,0,0,0.85)] transition focus:border-[#00f59b] focus:shadow-[0_0_18px_rgba(0,245,155,0.28),inset_0_2px_10px_rgba(0,0,0,0.85)]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !inputKey.trim()}
                className="cyber-btn-green flex w-full items-center justify-center gap-2 rounded-[4px] px-4 py-3 font-mono text-sm font-black uppercase tracking-[0.1em] transition disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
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
