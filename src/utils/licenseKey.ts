export type LicenseDurationId = '1h' | '12h' | '24h' | '7d' | '15d' | '30d' | 'custom';

export type LicenseStatus = 'UNUSED' | 'ACTIVE' | 'REVOKED' | 'EXPIRED';

export type LicenseAccessScope = 'ALL' | 'OTC' | 'FOREX';

export interface AccessScopePreset {
  id: LicenseAccessScope;
  labelEn: string;
  labelUr: string;
  shortLabel: string;
}

export const LICENSE_ACCESS_SCOPES: readonly AccessScopePreset[] = [
  { id: 'ALL', labelEn: 'All Markets', labelUr: 'آل (سب مارکیٹس)', shortLabel: 'ALL' },
  { id: 'OTC', labelEn: 'Quotex OTC Only', labelUr: 'صرف کوٹیکس OTC', shortLabel: 'OTC' },
  { id: 'FOREX', labelEn: 'Forex Only', labelUr: 'صرف فوریکس', shortLabel: 'FOREX' },
] as const;

export interface DurationPreset {
  id: Exclude<LicenseDurationId, 'custom'>;
  labelEn: string;
  labelUr: string;
  durationLabel: string;
  durationMs: number;
}

export const LICENSE_DURATION_PRESETS: readonly DurationPreset[] = [
  {
    id: '1h',
    labelEn: '1 Hour',
    labelUr: '1 گھنٹہ',
    durationLabel: '1h',
    durationMs: 1 * 60 * 60 * 1000,
  },
  {
    id: '12h',
    labelEn: '12 Hours',
    labelUr: '12 گھنٹے',
    durationLabel: '12h',
    durationMs: 12 * 60 * 60 * 1000,
  },
  {
    id: '24h',
    labelEn: '24 Hours',
    labelUr: '24 گھنٹے',
    durationLabel: '24h',
    durationMs: 24 * 60 * 60 * 1000,
  },
  {
    id: '7d',
    labelEn: '7 Days',
    labelUr: '7 دن',
    durationLabel: '7d',
    durationMs: 7 * 24 * 60 * 60 * 1000,
  },
  {
    id: '15d',
    labelEn: '15 Days',
    labelUr: '15 دن',
    durationLabel: '15d',
    durationMs: 15 * 24 * 60 * 60 * 1000,
  },
  {
    id: '30d',
    labelEn: '30 Days',
    labelUr: '30 دن',
    durationLabel: '30d',
    durationMs: 30 * 24 * 60 * 60 * 1000,
  },
] as const;

export const MIN_DURATION_MS = 60 * 1000; // 1 minute
export const MAX_DURATION_MS = 365 * 24 * 60 * 60 * 1000; // 365 days
export const MAX_ALLOWED_DEVICES = 5;
export const KEY_CODE_REGEX = /^AB-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
export const KEY_HASH_REGEX = /^[a-f0-9]{64}$/;
export const DEVICE_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
export const DURATION_LABEL_REGEX = /^[a-zA-Z0-9 _-]+$/;
export const LABEL_MAX_LENGTH = 80;

// Unambiguous alphabet (excludes 0/O and 1/I so keys are easy to read on WhatsApp/mobile)
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const ADMIN_BOOTSTRAP_EMAIL = 'abubakericloud777@gmail.com';

/**
 * Show visible "Admin Panel" buttons ONLY inside AI Studio Google Preview or local dev.
 * Public visitors on abxbot-com.vercel.app never see any Admin button on the lock screen or bot UI.
 */
export function isAdminPanelAllowedHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    /^ais-dev-[a-z0-9-]+\.[a-z0-9.-]*run\.app$/.test(h)
  );
}

/**
 * Allow opening the Admin Panel directly via the `/admin` URL path (still protected by Google Auth
 * & verified owner email `abubakericloud777@gmail.com` in Firestore security rules) on the owner's
 * permanent Vercel domain as well as preview/local hosts.
 */
export function isAdminRouteAllowedHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  return (
    isAdminPanelAllowedHost(h) ||
    h === 'abxbot-com.vercel.app' ||
    h === 'www.abxbot-com.vercel.app'
  );
}

export function isAdminPathRequested(pathname: string, hash: string, search: string): boolean {
  const cleanPath = pathname.replace(/\/+$/, '').toLowerCase();
  const cleanHash = hash.trim().toLowerCase();
  const sp = new URLSearchParams(search);
  return cleanPath === '/admin' || cleanHash === '#admin' || sp.get('admin') === '1';
}

export function normalizeAccessScope(raw: unknown): LicenseAccessScope {
  if (raw === 'OTC' || raw === 'FOREX' || raw === 'ALL') return raw;
  return 'ALL';
}

export function formatAccessScopeLabel(scope: LicenseAccessScope, lang: 'en' | 'ur' = 'en'): string {
  const found = LICENSE_ACCESS_SCOPES.find((s) => s.id === scope) ?? LICENSE_ACCESS_SCOPES[0];
  return lang === 'ur' ? found.labelUr : found.labelEn;
}

export function normalizeLicenseKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidLicenseKeyFormat(raw: string): boolean {
  return KEY_CODE_REGEX.test(normalizeLicenseKey(raw));
}

export function sanitizeAdminLabel(raw: string): string {
  return raw.trim().slice(0, LABEL_MAX_LENGTH);
}

export function buildCustomDuration(
  value: number,
  unit: 'minutes' | 'hours' | 'days'
): { durationMs: number; durationLabel: string } | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  const rounded = Math.floor(value);
  if (rounded < 1) return null;
  const factor =
    unit === 'minutes'
      ? 60 * 1000
      : unit === 'hours'
        ? 60 * 60 * 1000
        : 24 * 60 * 60 * 1000;
  const ms = rounded * factor;
  if (ms < MIN_DURATION_MS || ms > MAX_DURATION_MS) return null;
  const shortUnit = unit === 'minutes' ? 'm' : unit === 'hours' ? 'h' : 'd';
  return {
    durationMs: ms,
    durationLabel: `${rounded}${shortUnit}`,
  };
}

export function generateLicenseKeyCode(randomBytes?: Uint8Array): string {
  const bytes = randomBytes ?? getCryptoBytes(16);
  const chars: string[] = [];
  for (let i = 0; i < 16; i += 1) {
    chars.push(KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length]);
  }
  return `AB-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}-${chars.slice(12, 16).join('')}`;
}

function getCryptoBytes(length: number): Uint8Array {
  const arr = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(arr);
    return arr;
  }
  throw new Error('Secure random generator unavailable');
}

export async function hashLicenseKey(rawKey: string): Promise<string> {
  const normalized = normalizeLicenseKey(rawKey);
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    throw new Error('SHA-256 Web Crypto API unavailable');
  }
  const encoded = new TextEncoder().encode(normalized);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateDeviceId(): string {
  const bytes = getCryptoBytes(18);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `dev_${hex}`;
}

export function resolveEffectiveStatus(
  status: LicenseStatus,
  expiresAtMs: number | null,
  nowMs: number
): LicenseStatus {
  if (status === 'REVOKED') return 'REVOKED';
  if (status === 'EXPIRED') return 'EXPIRED';
  if (status === 'ACTIVE' && typeof expiresAtMs === 'number' && nowMs >= expiresAtMs) {
    return 'EXPIRED';
  }
  return status;
}

export function formatRemainingDuration(remainingMs: number, lang: 'en' | 'ur' = 'en'): string {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return lang === 'ur' ? 'ختم ہو گیا' : 'EXPIRED';
  }
  const totalSec = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  if (days > 0) {
    return lang === 'ur' ? `${days}دن ${hours}گھنٹے` : `${days}d ${hours}h ${pad(mins)}m`;
  }
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
}

export function buildShareableKeyLink(baseUrl: string, keyCode: string): string {
  try {
    const url = new URL(baseUrl);
    url.searchParams.set('key', normalizeLicenseKey(keyCode));
    url.hash = '';
    return url.toString();
  } catch {
    return `${baseUrl}?key=${encodeURIComponent(normalizeLicenseKey(keyCode))}`;
  }
}

export function readLicenseKeyFromUrl(search: string): string | null {
  try {
    const sp = new URLSearchParams(search);
    const raw = sp.get('key');
    if (!raw) return null;
    const normalized = normalizeLicenseKey(raw);
    return isValidLicenseKeyFormat(normalized) ? normalized : null;
  } catch {
    return null;
  }
}
