import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Ban,
  Check,
  Clock,
  Copy,
  KeyRound,
  Link2,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import {
  adminCreateLicenseKey,
  adminDeleteLicenseKey,
  adminExtendLicenseKey,
  adminListLicenseKeys,
  adminResetLicenseDevices,
  adminRevokeLicenseKey,
  adminUpdateLicenseScope,
  checkIsAdminUser,
  getServerNowMs,
  type AdminMergedLicenseItem,
} from '../services/licenseService';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  buildCustomDuration,
  buildShareableKeyLink,
  formatRemainingDuration,
  LICENSE_ACCESS_SCOPES,
  LICENSE_DURATION_PRESETS,
  type LicenseAccessScope,
  type LicenseDurationId,
  type LicenseStatus,
} from '../utils/licenseKey';

interface AdminKeyPanelProps {
  lang: 'en' | 'ur';
  onToggleLang: () => void;
  onClose: () => void;
  onEnterAsAdmin?: () => void;
  canClose?: boolean;
}

type StatusFilter = 'ALL' | LicenseStatus;

const KeyCountdown: React.FC<{ expiresAtMs: number; lang: 'en' | 'ur' }> = React.memo(
  ({ expiresAtMs, lang }) => {
    const [nowMs, setNowMs] = useState(() => getServerNowMs());
    useEffect(() => {
      const id = window.setInterval(() => setNowMs(getServerNowMs()), 1000);
      return () => window.clearInterval(id);
    }, []);
    const remainingMs = Math.max(0, expiresAtMs - nowMs);
    return <>{formatRemainingDuration(remainingMs, lang)}</>;
  }
);
KeyCountdown.displayName = 'KeyCountdown';

export const AdminKeyPanel: React.FC<AdminKeyPanelProps> = ({
  lang,
  onToggleLang,
  onClose,
  onEnterAsAdmin,
  canClose = true,
}) => {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [keys, setKeys] = useState<AdminMergedLicenseItem[]>([]);
  const [isLoadingKeys, setIsLoadingKeys] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [tickNow, setTickNow] = useState(() => getServerNowMs());

  const [selectedDuration, setSelectedDuration] = useState<LicenseDurationId>('24h');
  const [selectedScope, setSelectedScope] = useState<LicenseAccessScope>('ALL');
  const [customValue, setCustomValue] = useState('6');
  const [customUnit, setCustomUnit] = useState<'minutes' | 'hours' | 'days'>('hours');
  const [label, setLabel] = useState('');
  const [maxDevices, setMaxDevices] = useState(1);
  const [isCreating, setIsCreating] = useState(false);
  const [lastCreated, setLastCreated] = useState<AdminMergedLicenseItem | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteHash, setConfirmDeleteHash] = useState<string | null>(null);
  const [busyHash, setBusyHash] = useState<string | null>(null);

  const isInIframe = useMemo(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }, []);

  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          lang === 'ur'
            ? `یہ ڈومین (${window.location.hostname}) Firebase میں Authorized نہیں ہے۔ Firebase Console > Authentication > Settings > Authorized domains میں شامل کریں۔`
            : `Domain (${window.location.hostname}) is not authorized in Firebase Auth. Add it under Authentication > Settings > Authorized domains.`
        );
      } else if (code && code !== 'auth/popup-closed-by-user') {
        setAuthError(
          lang === 'ur'
            ? `گوگل ری ڈائریکٹ لاگ ان مکمل نہیں ہو سکا (${code})۔ دوبارہ کوشش کریں۔`
            : `Google redirect sign-in failed (${code}). Please try again.`
        );
      }
    });
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError(null);
      if (nextUser) {
        const ok = await checkIsAdminUser(nextUser);
        setIsAdmin(ok);
        if (!ok) {
          setAuthError(
            lang === 'ur'
              ? `یہ اکاؤنٹ (${nextUser.email ?? ''}) ایڈمن نہیں ہے۔ صرف ${ADMIN_BOOTSTRAP_EMAIL} لاگ ان کر سکتا ہے۔`
              : `This account (${nextUser.email ?? ''}) is not an admin. Please sign in with ${ADMIN_BOOTSTRAP_EMAIL}.`
          );
        }
      } else {
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [lang]);

  // Slow 30s status sweep (individual active row countdowns tick in isolated <KeyCountdown />)
  useEffect(() => {
    const id = window.setInterval(() => setTickNow(getServerNowMs()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const loadKeys = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoadingKeys(true);
    setListError(null);
    try {
      const items = await adminListLicenseKeys();
      setKeys(items);
    } catch {
      setListError(
        lang === 'ur'
          ? 'کیز لوڈ نہیں ہو سکیں۔ دوبارہ کوشش کریں۔'
          : 'Could not load keys. Please try refreshing.'
      );
    } finally {
      setIsLoadingKeys(false);
    }
  }, [isAdmin, lang]);

  useEffect(() => {
    if (isAdmin) {
      void loadKeys();
    }
  }, [isAdmin, loadKeys]);

  const handleRedirectSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      setAuthError(
        lang === 'ur'
          ? `ری ڈائریکٹ لاگ ان میں مسئلہ (${code || 'error'})۔ براہِ کرم Safari/Chrome میں نیا ٹیب کھول کر کوشش کریں۔`
          : `Redirect sign-in failed (${code || 'error'}). Try opening in Safari/Chrome directly.`
      );
      setIsSigningIn(false);
    }
  };

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      const msg = err instanceof Error ? err.message : '';
      const shouldFallbackRedirect =
        !isInIframe &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment' ||
          code === 'auth/cancelled-popup-request' ||
          code === 'auth/web-storage-unsupported' ||
          code === 'auth/internal-error');

      if (shouldFallbackRedirect) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch {
          // fall through to user guidance
        }
      }

      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          lang === 'ur'
            ? `یہ ڈومین (${window.location.hostname}) Firebase Authorized Domains میں شامل نہیں ہے۔ اسے Firebase Authentication سیٹنگز میں شامل کریں۔`
            : `Domain (${window.location.hostname}) is not in Firebase Authorized Domains. Add it in Firebase Authentication settings.`
        );
      } else if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
        // user closed popup intentionally
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          lang === 'ur'
            ? 'اس فریم میں پاپ اپ بلاک ہے۔ نیچے "الگ ٹیب میں کھولیں" پر کلک کریں اور وہاں لاگ ان کریں۔'
            : 'Google popup was blocked inside this frame. Tap "Open Admin Panel in New Tab" below and sign in there.'
        );
      } else if (code === 'auth/network-request-failed') {
        setAuthError(
          lang === 'ur'
            ? 'انٹرنیٹ کنکشن میں مسئلہ ہے۔ دوبارہ کوشش کریں۔'
            : 'Network error during Google sign-in. Please retry.'
        );
      } else {
        setAuthError(
          lang === 'ur'
            ? `گوگل لاگ ان مکمل نہیں ہو سکا (${code || 'error'})۔ نیچے "Safari / موبائل لاگ ان" بٹن آزمائیں۔`
            : `Google sign-in failed (${code || 'error'}). Please use the Safari / Mobile Redirect Sign-In button below.`
        );
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setKeys([]);
    setLastCreated(null);
  };

  const handleCopyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Fallback ignored cleanly
    }
  };

  const handleGenerateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin || isCreating) return;

    let durationMs = 24 * 3_600_000;
    let durationLabel = '24h';
    if (selectedDuration === 'custom') {
      const parsed = buildCustomDuration(Number(customValue), customUnit);
      if (!parsed) {
        setListError(
          lang === 'ur'
            ? 'درست وقت لکھیں (1 منٹ سے 365 دن تک)۔'
            : 'Enter a valid duration between 1 minute and 365 days.'
        );
        return;
      }
      durationMs = parsed.durationMs;
      durationLabel = parsed.durationLabel;
    } else {
      const preset = LICENSE_DURATION_PRESETS.find((p) => p.id === selectedDuration);
      if (preset) {
        durationMs = preset.durationMs;
        durationLabel = preset.durationLabel;
      }
    }

    setIsCreating(true);
    setListError(null);
    try {
      const created = await adminCreateLicenseKey({
        ownerUid: user.uid,
        durationMs,
        durationLabel,
        label,
        maxDevices,
        accessScope: selectedScope,
      });
      setLastCreated(created);
      setLabel('');
      setKeys((prev) => [created, ...prev]);
    } catch {
      setListError(
        lang === 'ur'
          ? 'نئی کی بنانے میں مسئلہ آیا۔ دوبارہ کوشش کریں۔'
          : 'Failed to create key. Please retry.'
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleRevoke = async (item: AdminMergedLicenseItem) => {
    setBusyHash(item.keyHash);
    try {
      await adminRevokeLicenseKey(item.keyHash);
      setKeys((prev) =>
        prev.map((k) =>
          k.keyHash === item.keyHash ? { ...k, status: 'REVOKED', rawStatus: 'REVOKED' } : k
        )
      );
    } finally {
      setBusyHash(null);
    }
  };

  const handleExtend = async (item: AdminMergedLicenseItem, addMs: number) => {
    setBusyHash(item.keyHash);
    try {
      await adminExtendLicenseKey(item, addMs);
      await loadKeys();
    } finally {
      setBusyHash(null);
    }
  };

  const handleResetDevices = async (item: AdminMergedLicenseItem) => {
    setBusyHash(item.keyHash);
    try {
      await adminResetLicenseDevices(item.keyHash);
      setKeys((prev) =>
        prev.map((k) => (k.keyHash === item.keyHash ? { ...k, deviceIds: [] } : k))
      );
    } finally {
      setBusyHash(null);
    }
  };

  const handleChangeScope = async (item: AdminMergedLicenseItem, nextScope: LicenseAccessScope) => {
    if (item.accessScope === nextScope) return;
    setBusyHash(item.keyHash);
    try {
      await adminUpdateLicenseScope(item.keyHash, nextScope);
      setKeys((prev) =>
        prev.map((k) => (k.keyHash === item.keyHash ? { ...k, accessScope: nextScope } : k))
      );
    } finally {
      setBusyHash(null);
    }
  };

  const handleDelete = async (keyHash: string) => {
    setBusyHash(keyHash);
    try {
      await adminDeleteLicenseKey(keyHash);
      setKeys((prev) => prev.filter((k) => k.keyHash !== keyHash));
      setConfirmDeleteHash(null);
      if (lastCreated?.keyHash === keyHash) setLastCreated(null);
    } finally {
      setBusyHash(null);
    }
  };

  const liveKeys = useMemo(
    () =>
      keys.map((k) => {
        const computedStatus: LicenseStatus =
          k.rawStatus === 'REVOKED'
            ? 'REVOKED'
            : k.rawStatus === 'EXPIRED'
              ? 'EXPIRED'
              : k.rawStatus === 'ACTIVE' && k.expiresAtMs && tickNow >= k.expiresAtMs
                ? 'EXPIRED'
                : k.rawStatus;
        return { ...k, status: computedStatus };
      }),
    [keys, tickNow]
  );

  const counts = useMemo(() => {
    return {
      total: liveKeys.length,
      active: liveKeys.filter((k) => k.status === 'ACTIVE').length,
      unused: liveKeys.filter((k) => k.status === 'UNUSED').length,
      expiredOrRevoked: liveKeys.filter((k) => k.status === 'EXPIRED' || k.status === 'REVOKED').length,
    };
  }, [liveKeys]);

  const filteredKeys = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return liveKeys.filter((k) => {
      if (statusFilter !== 'ALL' && k.status !== statusFilter) return false;
      if (!q) return true;
      return (
        k.keyCode.toLowerCase().includes(q) ||
        k.label.toLowerCase().includes(q) ||
        k.durationLabel.toLowerCase().includes(q)
      );
    });
  }, [liveKeys, statusFilter, searchTerm]);

  const originUrl = typeof window !== 'undefined' ? window.location.origin + '/' : '/';

  const statusStyle = (status: LicenseStatus) => {
    if (status === 'ACTIVE') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    if (status === 'UNUSED') return 'bg-sky-500/15 text-sky-300 border-sky-500/40';
    if (status === 'REVOKED') return 'bg-rose-500/15 text-rose-300 border-rose-500/40';
    return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
  };

  return (
    <div
      dir={lang === 'ur' ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[120] overflow-y-auto overscroll-contain bg-[#06090e]"
    >
      {/* Sticky header so controls & close button remain accessible while scrolling on PC or mobile */}
      <div className="sticky top-0 z-10 border-b border-slate-800/90 bg-[#06090e]/98 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-wide text-slate-100 sm:text-base">
                {lang === 'ur' ? 'ایڈمن کی پینل' : 'AB Bot Admin Key Panel'}
              </h1>
              <p className="truncate text-[11px] text-slate-400">
                {lang === 'ur' ? 'کیز بنائیں، وقت سیٹ کریں' : 'Generate, track & revoke time-limited access keys'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleLang}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-slate-500 cursor-pointer"
            >
              {lang === 'ur' ? 'EN' : 'اردو'}
            </button>
            {user && (
              <button
                type="button"
                onClick={handleSignOut}
                title={lang === 'ur' ? 'لاگ آؤٹ' : 'Sign Out'}
                className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-rose-500/60 hover:text-rose-300 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{lang === 'ur' ? 'آؤٹ' : 'Out'}</span>
              </button>
            )}
            {canClose && (
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500 hover:text-white cursor-pointer"
                aria-label="Close Admin Panel"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto flex min-h-[calc(100%-64px)] w-full max-w-7xl flex-col px-3 pb-[max(2rem,env(safe-area-inset-bottom))] pt-4 sm:px-6 lg:px-8 lg:py-6">

        {/* Auth gate */}
        {!authReady ? (
          <div className="flex flex-1 items-center justify-center py-20 text-xs text-slate-400">
            {lang === 'ur' ? 'چیک ہو رہا ہے...' : 'Checking admin session...'}
          </div>
        ) : !user || !isAdmin ? (
          <div className="mx-auto my-auto w-full max-w-md rounded-2xl border border-slate-800 bg-[#0b1019] p-6 shadow-2xl">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-400">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-100">
                  {lang === 'ur' ? 'ایڈمن گوگل لاگ ان' : 'Admin Google Sign-In'}
                </h2>
                <p className="text-xs text-slate-400">
                  {lang === 'ur'
                    ? 'صرف مالک اکاؤنٹ سے کیز کنٹرول کی جا سکتی ہیں'
                    : 'Only the verified owner account can manage keys'}
                </p>
              </div>
            </div>

            {authError && (
              <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={handleSignIn}
              disabled={isSigningIn}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              {isSigningIn
                ? lang === 'ur'
                  ? 'لاگ ان ہو رہا ہے...'
                  : 'Signing in...'
                : lang === 'ur'
                  ? 'Google سے ایڈمن لاگ ان کریں'
                  : 'Sign in with Google'}
            </button>

            {!isInIframe && (
              <button
                type="button"
                onClick={handleRedirectSignIn}
                disabled={isSigningIn}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/20 disabled:opacity-60"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {lang === 'ur'
                  ? 'Safari / iPhone ری ڈائریکٹ لاگ ان (بغیر پاپ اپ)'
                  : 'Redirect Sign-In (iPhone / Safari — No Popup)'}
              </button>
            )}

            <a
              href={`${originUrl}admin`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2.5 text-xs font-semibold text-sky-300 transition hover:border-sky-400/60 hover:text-sky-200"
            >
              <Link2 className="h-3.5 w-3.5" />
              {lang === 'ur' ? 'ایڈمن پینل الگ ٹیب میں کھولیں' : 'Open Admin Panel in New Tab'}
            </a>

            <p dir="ltr" className="mt-3 text-center text-[11px] text-slate-500">
              {ADMIN_BOOTSTRAP_EMAIL}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-5">
            <div className="flex flex-col gap-4 lg:col-span-5 lg:sticky lg:top-[84px]">
            {/* Admin quick-enter banner */}
            {onEnterAsAdmin && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5">
                <div className="text-xs text-emerald-200">
                  {lang === 'ur'
                    ? `ایڈمن لاگ ان: ${user.email}`
                    : `Signed in as Admin: ${user.email}`}
                </div>
                <button
                  type="button"
                  onClick={onEnterAsAdmin}
                  className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
                >
                  {lang === 'ur' ? 'بوٹ کھولیں (ایڈمن)' : 'Open Bot (Admin Access)'}
                </button>
              </div>
            )}

            {/* KPI row */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-[#0b1019] p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {lang === 'ur' ? 'کل کیز' : 'Total Keys'}
                </div>
                <div className="mt-1 font-mono text-xl font-bold text-slate-100">{counts.total}</div>
              </div>
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400/90">
                  {lang === 'ur' ? 'چل رہی ہیں' : 'Active Now'}
                </div>
                <div className="mt-1 font-mono text-xl font-bold text-emerald-300">{counts.active}</div>
              </div>
              <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-400/90">
                  {lang === 'ur' ? 'نئی / غیر استعمال' : 'Unused'}
                </div>
                <div className="mt-1 font-mono text-xl font-bold text-sky-300">{counts.unused}</div>
              </div>
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-400/90">
                  {lang === 'ur' ? 'ختم / بند' : 'Expired / Revoked'}
                </div>
                <div className="mt-1 font-mono text-xl font-bold text-amber-300">
                  {counts.expiredOrRevoked}
                </div>
              </div>
            </div>

            {/* Key generator card */}
            <form
              onSubmit={handleGenerateKey}
              className="rounded-2xl border border-slate-800 bg-[#0b1019] p-4"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-100">
                  {lang === 'ur' ? 'نئی لائسنس کی بنائیں' : 'Generate New License Key'}
                </h2>
                <span className="text-[11px] text-slate-500">
                  {lang === 'ur' ? 'ٹائم پہلی بار لاگ ان پر شروع ہو گا' : 'Timer starts on first user activation'}
                </span>
              </div>

              {/* Access Scope Selector: ALL / Quotex OTC / Forex */}
              <div className="mb-3">
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {lang === 'ur' ? 'کس مارکیٹ کی کی ہے؟' : 'Market Access Scope'}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {LICENSE_ACCESS_SCOPES.map((sc) => {
                    const active = selectedScope === sc.id;
                    const colorClass =
                      sc.id === 'OTC'
                        ? active
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-500/50'
                        : sc.id === 'FOREX'
                          ? active
                            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                            : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-500/50'
                          : active
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-emerald-500/50';
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => setSelectedScope(sc.id)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${colorClass}`}
                      >
                        {lang === 'ur' ? sc.labelUr : sc.labelEn}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mb-3 flex flex-wrap gap-1.5">
                {LICENSE_DURATION_PRESETS.map((preset) => {
                  const active = selectedDuration === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setSelectedDuration(preset.id)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                        active
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                          : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {lang === 'ur' ? preset.labelUr : preset.labelEn}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setSelectedDuration('custom')}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                    selectedDuration === 'custom'
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {lang === 'ur' ? 'کسٹم وقت' : 'Custom'}
                </button>
              </div>

              {selectedDuration === 'custom' && (
                <div className="mb-3 flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={customValue}
                    onChange={(e) => setCustomValue(e.target.value)}
                    className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 outline-none focus:border-emerald-400"
                    placeholder="6"
                  />
                  <select
                    value={customUnit}
                    onChange={(e) => setCustomUnit(e.target.value as 'minutes' | 'hours' | 'days')}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-100 outline-none focus:border-emerald-400"
                  >
                    <option value="minutes">{lang === 'ur' ? 'منٹ' : 'Minutes'}</option>
                    <option value="hours">{lang === 'ur' ? 'گھنٹے' : 'Hours'}</option>
                    <option value="days">{lang === 'ur' ? 'دن' : 'Days'}</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <input
                  type="text"
                  maxLength={80}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={lang === 'ur' ? 'کسٹمر کا نام یا نوٹ (اختیاری)' : 'Customer name / note (optional)'}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-emerald-400 sm:col-span-6"
                />
                <select
                  value={maxDevices}
                  onChange={(e) => setMaxDevices(Number(e.target.value))}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs font-semibold text-slate-200 outline-none focus:border-emerald-400 sm:col-span-3"
                >
                  <option value={1}>{lang === 'ur' ? '1 ڈیوائس لاک' : '1 Device'}</option>
                  <option value={2}>{lang === 'ur' ? '2 ڈیوائسز' : '2 Devices'}</option>
                  <option value={3}>{lang === 'ur' ? '3 ڈیوائسز' : '3 Devices'}</option>
                  <option value={5}>{lang === 'ur' ? '5 ڈیوائسز' : '5 Devices'}</option>
                </select>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60 sm:col-span-3"
                >
                  <Plus className="h-4 w-4" />
                  {isCreating
                    ? lang === 'ur'
                      ? 'بن رہی ہے...'
                      : 'Generating...'
                    : lang === 'ur'
                      ? 'کی بنائیں'
                      : 'Generate Key'}
                </button>
              </div>

              {lastCreated && (
                <div className="mt-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3">
                  <div className="mb-1 text-[11px] font-semibold text-emerald-300">
                    {lang === 'ur'
                      ? `نئی کی تیار ہے (${lastCreated.durationLabel}):`
                      : `New key ready (${lastCreated.durationLabel}):`}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <code className="break-all rounded-lg bg-slate-950/90 px-3 py-1.5 font-mono text-sm font-bold tracking-wider text-emerald-200">
                      {lastCreated.keyCode}
                    </code>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyText(lastCreated.keyCode, `new-code-${lastCreated.keyHash}`)}
                        className="flex items-center gap-1 rounded-lg border border-emerald-400/50 bg-slate-950/80 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20"
                      >
                        {copiedId === `new-code-${lastCreated.keyHash}` ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {lang === 'ur' ? 'کاپی کی' : 'Copy Key'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(
                            buildShareableKeyLink(originUrl, lastCreated.keyCode),
                            `new-link-${lastCreated.keyHash}`
                          )
                        }
                        className="flex items-center gap-1 rounded-lg border border-sky-400/50 bg-slate-950/80 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20"
                      >
                        {copiedId === `new-link-${lastCreated.keyHash}` ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Link2 className="h-3.5 w-3.5" />
                        )}
                        {lang === 'ur' ? 'کاپی لنک' : 'Copy Link'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </form>
            </div>

            <div className="flex min-w-0 flex-col gap-3 lg:col-span-7">
            {listError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {listError}
              </div>
            )}

            {/* List controls */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1">
                {(['ALL', 'ACTIVE', 'UNUSED', 'EXPIRED', 'REVOKED'] as StatusFilter[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                      statusFilter === st
                        ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={lang === 'ur' ? 'تلاش...' : 'Search...'}
                  className="w-36 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-emerald-400 sm:w-44"
                />
                <button
                  type="button"
                  onClick={loadKeys}
                  disabled={isLoadingKeys}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:border-emerald-400 hover:text-emerald-300 disabled:opacity-50"
                  title="Refresh Keys"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isLoadingKeys ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Keys list */}
            <div className="flex flex-col gap-2 pb-6">
              {isLoadingKeys && liveKeys.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-[#0b1019] p-6 text-center text-xs text-slate-400">
                  {lang === 'ur' ? 'کیز لوڈ ہو رہی ہیں...' : 'Loading license keys...'}
                </div>
              ) : filteredKeys.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-[#0b1019] p-6 text-center text-xs text-slate-500">
                  {lang === 'ur' ? 'کوئی کی موجود نہیں۔ اوپر سے نئی کی بنائیں۔' : 'No license keys match this filter.'}
                </div>
              ) : (
                filteredKeys.map((item) => {
                  const shareLink = buildShareableKeyLink(originUrl, item.keyCode);
                  const isBusy = busyHash === item.keyHash;
                  return (
                    <div
                      key={item.keyHash}
                      className="rounded-xl border border-slate-800 bg-[#0b1019] p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <code className="break-all font-mono text-xs font-bold tracking-wide text-slate-100 sm:text-sm">
                              {item.keyCode}
                            </code>
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${statusStyle(item.status)}`}
                            >
                              {item.status}
                            </span>
                            <span className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
                              {item.durationLabel}
                            </span>
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                                item.accessScope === 'OTC'
                                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                  : item.accessScope === 'FOREX'
                                    ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              }`}
                            >
                              {item.accessScope === 'OTC'
                                ? lang === 'ur'
                                  ? 'کوٹیکس OTC'
                                  : 'OTC'
                                : item.accessScope === 'FOREX'
                                  ? lang === 'ur'
                                    ? 'فوریکس'
                                    : 'FOREX'
                                  : lang === 'ur'
                                    ? 'آل'
                                    : 'ALL'}
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                            {item.label && (
                              <span className="font-medium text-slate-200">{item.label}</span>
                            )}
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Smartphone className="h-3 w-3 text-slate-500" />
                              {item.deviceIds.length}/{item.maxDevices}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Clock className="h-3 w-3 text-slate-500" />
                              {item.status === 'ACTIVE' && item.expiresAtMs ? (
                                <KeyCountdown expiresAtMs={item.expiresAtMs} lang={lang} />
                              ) : item.status === 'UNUSED' ? (
                                lang === 'ur' ? (
                                  'شروع ہونے کا انتظار'
                                ) : (
                                  'Starts on first login'
                                )
                              ) : (
                                item.status
                              )}
                            </span>
                            <div className="inline-flex items-center gap-1">
                              {(['ALL', 'OTC', 'FOREX'] as LicenseAccessScope[]).map((sc) => (
                                <button
                                  key={sc}
                                  type="button"
                                  disabled={isBusy || item.accessScope === sc}
                                  onClick={() => handleChangeScope(item, sc)}
                                  className={`rounded border px-1.5 py-0.5 text-[9px] font-bold transition ${
                                    item.accessScope === sc
                                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                                      : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                                  }`}
                                >
                                  {sc}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleCopyText(item.keyCode, `c-${item.keyHash}`)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:border-slate-500"
                            title="Copy Key"
                          >
                            {copiedId === `c-${item.keyHash}` ? (
                              <Check className="h-3 w-3 text-emerald-400" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {lang === 'ur' ? 'کی' : 'Key'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyText(shareLink, `l-${item.keyHash}`)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-sky-300 hover:border-sky-500/60"
                            title="Copy Shareable Link"
                          >
                            {copiedId === `l-${item.keyHash}` ? (
                              <Check className="h-3 w-3 text-emerald-400" />
                            ) : (
                              <Link2 className="h-3 w-3" />
                            )}
                            {lang === 'ur' ? 'لنک' : 'Link'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleExtend(item, 24 * 3_600_000)}
                            className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                            title="Add 24 Hours"
                          >
                            +24h
                          </button>
                          {item.deviceIds.length > 0 && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleResetDevices(item)}
                              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-slate-300 hover:border-sky-500/60 disabled:opacity-50"
                              title="Reset bound devices"
                            >
                              {lang === 'ur' ? 'ریسیٹ' : 'Reset'}
                            </button>
                          )}
                          {item.status !== 'REVOKED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRevoke(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10px] font-bold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
                              title="Revoke Key"
                            >
                              <Ban className="h-3 w-3" />
                              {lang === 'ur' ? 'بند' : 'Revoke'}
                            </button>
                          )}
                          {confirmDeleteHash === item.keyHash ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(item.keyHash)}
                              className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                            >
                              {lang === 'ur' ? 'کنفرم؟' : 'Confirm?'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteHash(item.keyHash)}
                              className="flex h-6 w-6 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-400 hover:border-rose-500/60 hover:text-rose-300 disabled:opacity-50"
                              title="Delete Key"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
