import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  DEVICE_ID_REGEX,
  generateDeviceId,
  generateLicenseKeyCode,
  hashLicenseKey,
  isValidLicenseKeyFormat,
  KEY_HASH_REGEX,
  normalizeAccessScope,
  normalizeLicenseKey,
  resolveEffectiveStatus,
  sanitizeAdminLabel,
  type LicenseAccessScope,
  type LicenseStatus,
} from '../utils/licenseKey';

const DEVICE_ID_STORAGE_KEY = 'ab_bot_device_id_v1';
const ACTIVE_KEY_STORAGE_KEY = 'ab_bot_license_key_v1';

export interface LiveLicenseDoc {
  keyHash: string;
  durationMs: number;
  durationLabel: string;
  status: LicenseStatus;
  accessScope: LicenseAccessScope;
  maxDevices: number;
  deviceIds: string[];
  ownerUid: string;
  createdAtMs: number;
  activatedAtMs: number | null;
  expiresAtMs: number | null;
  updatedAtMs: number;
}

export interface AdminMergedLicenseItem {
  keyHash: string;
  keyCode: string;
  label: string;
  durationMs: number;
  durationLabel: string;
  maxDevices: number;
  status: LicenseStatus;
  rawStatus: LicenseStatus;
  accessScope: LicenseAccessScope;
  deviceIds: string[];
  createdAtMs: number;
  activatedAtMs: number | null;
  expiresAtMs: number | null;
}

export type LicenseActivationErrorCode =
  | 'INVALID_FORMAT'
  | 'NOT_FOUND'
  | 'REVOKED'
  | 'EXPIRED'
  | 'DEVICE_LIMIT'
  | 'NETWORK_ERROR';

export type LicenseActivationResult =
  | {
      ok: true;
      keyCode: string;
      doc: LiveLicenseDoc;
      serverOffsetMs: number;
    }
  | {
      ok: false;
      code: LicenseActivationErrorCode;
      messageEn: string;
      messageUr: string;
    };

let cachedServerOffsetMs = 0;

export function getCachedServerOffsetMs(): number {
  return cachedServerOffsetMs;
}

export function getServerNowMs(): number {
  return Date.now() + cachedServerOffsetMs;
}

export async function syncServerClockOffset(): Promise<number> {
  try {
    const before = Date.now();
    const resp = await fetch('/api/health', { cache: 'no-store' });
    const after = Date.now();
    const dateHeader = resp.headers.get('date');
    if (dateHeader) {
      const serverMs = Date.parse(dateHeader);
      if (Number.isFinite(serverMs)) {
        const mid = (before + after) / 2;
        cachedServerOffsetMs = Math.round(serverMs - mid);
      }
    }
  } catch {
    // Keep existing offset if offline
  }
  return cachedServerOffsetMs;
}

export function getOrCreateDeviceId(): string {
  try {
    const saved = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (saved && DEVICE_ID_REGEX.test(saved)) return saved;
    const next = generateDeviceId();
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, next);
    return next;
  } catch {
    return generateDeviceId();
  }
}

export function loadSavedLicenseKey(): string | null {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY_STORAGE_KEY);
    if (!raw) return null;
    const normalized = normalizeLicenseKey(raw);
    return isValidLicenseKeyFormat(normalized) ? normalized : null;
  } catch {
    return null;
  }
}

export function saveActiveLicenseKey(keyCode: string): void {
  try {
    localStorage.setItem(ACTIVE_KEY_STORAGE_KEY, normalizeLicenseKey(keyCode));
  } catch {
    // ignore storage errors
  }
}

export function clearActiveLicenseKey(): void {
  try {
    localStorage.removeItem(ACTIVE_KEY_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function toMillisOrNull(val: unknown): number | null {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return null;
}

function mapLicenseDoc(data: Record<string, unknown>, fallbackHash: string): LiveLicenseDoc {
  const statusRaw = String(data.status ?? 'UNUSED');
  const status: LicenseStatus =
    statusRaw === 'ACTIVE' || statusRaw === 'REVOKED' || statusRaw === 'EXPIRED'
      ? statusRaw
      : 'UNUSED';
  return {
    keyHash: typeof data.keyHash === 'string' ? data.keyHash : fallbackHash,
    durationMs: typeof data.durationMs === 'number' ? data.durationMs : 3_600_000,
    durationLabel: typeof data.durationLabel === 'string' ? data.durationLabel : '1h',
    status,
    accessScope: normalizeAccessScope(data.accessScope),
    maxDevices: typeof data.maxDevices === 'number' ? data.maxDevices : 1,
    deviceIds: Array.isArray(data.deviceIds)
      ? data.deviceIds.filter((item): item is string => typeof item === 'string')
      : [],
    ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : '',
    createdAtMs: toMillisOrNull(data.createdAt) ?? Date.now(),
    activatedAtMs: toMillisOrNull(data.activatedAt),
    expiresAtMs: toMillisOrNull(data.expiresAt),
    updatedAtMs: toMillisOrNull(data.updatedAt) ?? Date.now(),
  };
}

export async function activateOrVerifyLicenseKey(
  rawKey: string,
  deviceId: string
): Promise<LicenseActivationResult> {
  const normalized = normalizeLicenseKey(rawKey);
  if (!isValidLicenseKeyFormat(normalized)) {
    return {
      ok: false,
      code: 'INVALID_FORMAT',
      messageEn: 'Invalid key format. Example: AB-XXXX-XXXX-XXXX-XXXX',
      messageUr: 'کی کا فارمیٹ غلط ہے۔ مثال: AB-XXXX-XXXX-XXXX-XXXX',
    };
  }

  let keyHash = '';
  try {
    keyHash = await hashLicenseKey(normalized);
  } catch {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      messageEn: 'Unable to verify key in this browser.',
      messageUr: 'اس براؤزر میں کی چیک نہیں ہو سکی۔',
    };
  }

  const offset = await syncServerClockOffset();
  const serverNow = Date.now() + offset;
  const docPath = `licenseKeys/${keyHash}`;
  const docRef = doc(db, 'licenseKeys', keyHash);

  let snap;
  try {
    snap = await getDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  if (!snap.exists()) {
    return {
      ok: false,
      code: 'NOT_FOUND',
      messageEn: 'License key not found. Contact Admin.',
      messageUr: 'یہ کی موجود نہیں ہے۔ ایڈمن سے نئی کی لیں۔',
    };
  }

  const current = mapLicenseDoc(snap.data() as Record<string, unknown>, keyHash);
  const effectiveStatus = resolveEffectiveStatus(current.status, current.expiresAtMs, serverNow);

  if (effectiveStatus === 'REVOKED') {
    return {
      ok: false,
      code: 'REVOKED',
      messageEn: 'This key has been disabled by Admin.',
      messageUr: 'یہ کی ایڈمن نے بند (Revoke) کر دی ہے۔',
    };
  }

  if (effectiveStatus === 'EXPIRED') {
    return {
      ok: false,
      code: 'EXPIRED',
      messageEn: 'This key has expired. Please get a new key from Admin.',
      messageUr: 'اس کی کا ٹائم ختم ہو چکا ہے۔ ایڈمن سے نئی کی لیں۔',
    };
  }

  if (current.status === 'UNUSED') {
    const expiresAtMs = serverNow + current.durationMs;
    try {
      await updateDoc(docRef, {
        status: 'ACTIVE',
        activatedAt: serverTimestamp(),
        expiresAt: Timestamp.fromMillis(expiresAtMs),
        deviceIds: [deviceId],
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }

    let refreshed;
    try {
      refreshed = await getDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, docPath);
    }
    const finalDoc = refreshed.exists()
      ? mapLicenseDoc(refreshed.data() as Record<string, unknown>, keyHash)
      : {
          ...current,
          status: 'ACTIVE' as const,
          activatedAtMs: serverNow,
          expiresAtMs,
          deviceIds: [deviceId],
        };
    if (finalDoc.activatedAtMs) {
      cachedServerOffsetMs = Math.round(finalDoc.activatedAtMs - Date.now());
    }
    saveActiveLicenseKey(normalized);
    return {
      ok: true,
      keyCode: normalized,
      doc: finalDoc,
      serverOffsetMs: cachedServerOffsetMs,
    };
  }

  // Already ACTIVE: verify device binding
  if (current.deviceIds.includes(deviceId)) {
    saveActiveLicenseKey(normalized);
    return {
      ok: true,
      keyCode: normalized,
      doc: current,
      serverOffsetMs: cachedServerOffsetMs,
    };
  }

  if (current.deviceIds.length < current.maxDevices) {
    try {
      await updateDoc(docRef, {
        deviceIds: [...current.deviceIds, deviceId],
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
    saveActiveLicenseKey(normalized);
    return {
      ok: true,
      keyCode: normalized,
      doc: {
        ...current,
        deviceIds: [...current.deviceIds, deviceId],
      },
      serverOffsetMs: cachedServerOffsetMs,
    };
  }

  return {
    ok: false,
    code: 'DEVICE_LIMIT',
    messageEn: `Device limit reached (${current.maxDevices}/${current.maxDevices}). Ask Admin to reset devices.`,
    messageUr: `یہ کی پہلے ہی دوسری ڈیوائس (${current.maxDevices}/${current.maxDevices}) پر استعمال ہو رہی ہے۔`,
  };
}

export function subscribeToLicenseKey(
  keyHash: string,
  onChange: (docData: LiveLicenseDoc | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  if (!KEY_HASH_REGEX.test(keyHash)) {
    onChange(null);
    return () => undefined;
  }
  const path = `licenseKeys/${keyHash}`;
  return onSnapshot(
    doc(db, 'licenseKeys', keyHash),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      onChange(mapLicenseDoc(snap.data() as Record<string, unknown>, keyHash));
    },
    (error) => {
      onError(error);
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        // Already logged via handleFirestoreError
      }
    }
  );
}

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email && user.email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function adminCreateLicenseKey(params: {
  ownerUid: string;
  durationMs: number;
  durationLabel: string;
  label: string;
  maxDevices: number;
  accessScope: LicenseAccessScope;
}): Promise<AdminMergedLicenseItem> {
  const keyCode = generateLicenseKeyCode();
  const keyHash = await hashLicenseKey(keyCode);
  const safeLabel = sanitizeAdminLabel(params.label);
  const safeMaxDevices = Math.min(5, Math.max(1, Math.floor(params.maxDevices)));
  const safeDurationMs = Math.min(365 * 86_400_000, Math.max(60_000, Math.floor(params.durationMs)));
  const safeDurationLabel = params.durationLabel.replace(/[^a-zA-Z0-9 _-]/g, '').slice(0, 32) || '1h';
  const safeScope = normalizeAccessScope(params.accessScope);

  const batch = writeBatch(db);
  const keyRef = doc(db, 'licenseKeys', keyHash);
  const recordRef = doc(db, 'adminLicenseRecords', keyHash);

  batch.set(keyRef, {
    keyHash,
    durationMs: safeDurationMs,
    durationLabel: safeDurationLabel,
    status: 'UNUSED',
    accessScope: safeScope,
    maxDevices: safeMaxDevices,
    deviceIds: [],
    ownerUid: params.ownerUid,
    createdAt: serverTimestamp(),
    activatedAt: null,
    expiresAt: null,
    updatedAt: serverTimestamp(),
  });

  batch.set(recordRef, {
    keyHash,
    keyCode,
    label: safeLabel,
    durationMs: safeDurationMs,
    durationLabel: safeDurationLabel,
    maxDevices: safeMaxDevices,
    status: 'UNUSED',
    accessScope: safeScope,
    ownerUid: params.ownerUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `licenseKeys/${keyHash}`);
  }

  const now = getServerNowMs();
  return {
    keyHash,
    keyCode,
    label: safeLabel,
    durationMs: safeDurationMs,
    durationLabel: safeDurationLabel,
    maxDevices: safeMaxDevices,
    status: 'UNUSED',
    rawStatus: 'UNUSED',
    accessScope: safeScope,
    deviceIds: [],
    createdAtMs: now,
    activatedAtMs: null,
    expiresAtMs: null,
  };
}

export async function adminListLicenseKeys(): Promise<AdminMergedLicenseItem[]> {
  await syncServerClockOffset();
  const serverNow = getServerNowMs();

  let recordsSnap;
  try {
    recordsSnap = await getDocs(
      query(collection(db, 'adminLicenseRecords'), orderBy('createdAt', 'desc'), limit(100))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'adminLicenseRecords');
  }

  let keysSnap;
  try {
    keysSnap = await getDocs(
      query(collection(db, 'licenseKeys'), orderBy('createdAt', 'desc'), limit(100))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'licenseKeys');
  }

  const liveMap = new Map<string, LiveLicenseDoc>();
  keysSnap.forEach((d) => {
    liveMap.set(d.id, mapLicenseDoc(d.data() as Record<string, unknown>, d.id));
  });

  const merged: AdminMergedLicenseItem[] = [];
  recordsSnap.forEach((d) => {
    const rec = d.data() as Record<string, unknown>;
    const live = liveMap.get(d.id);
    const rawStatus = live?.status ?? ((rec.status as LicenseStatus) || 'UNUSED');
    const expiresAtMs = live?.expiresAtMs ?? null;
    merged.push({
      keyHash: d.id,
      keyCode: typeof rec.keyCode === 'string' ? rec.keyCode : '',
      label: typeof rec.label === 'string' ? rec.label : '',
      durationMs: live?.durationMs ?? (typeof rec.durationMs === 'number' ? rec.durationMs : 3_600_000),
      durationLabel: live?.durationLabel ?? (typeof rec.durationLabel === 'string' ? rec.durationLabel : '1h'),
      maxDevices: live?.maxDevices ?? (typeof rec.maxDevices === 'number' ? rec.maxDevices : 1),
      rawStatus,
      status: resolveEffectiveStatus(rawStatus, expiresAtMs, serverNow),
      accessScope: live?.accessScope ?? normalizeAccessScope(rec.accessScope),
      deviceIds: live?.deviceIds ?? [],
      createdAtMs: live?.createdAtMs ?? toMillisOrNull(rec.createdAt) ?? serverNow,
      activatedAtMs: live?.activatedAtMs ?? null,
      expiresAtMs,
    });
  });

  return merged;
}

export async function adminRevokeLicenseKey(keyHash: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'licenseKeys', keyHash), {
    status: 'REVOKED',
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'adminLicenseRecords', keyHash), {
    status: 'REVOKED',
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `licenseKeys/${keyHash}`);
  }
}

export async function adminExtendLicenseKey(
  item: AdminMergedLicenseItem,
  addMs: number
): Promise<void> {
  const serverNow = getServerNowMs();
  const batch = writeBatch(db);
  const newDurationMs = Math.min(365 * 86_400_000, item.durationMs + addMs);

  if (item.rawStatus === 'UNUSED') {
    const hours = Math.round(newDurationMs / 3_600_000);
    const label = hours >= 24 && hours % 24 === 0 ? `${hours / 24}d` : `${hours}h`;
    batch.update(doc(db, 'licenseKeys', item.keyHash), {
      durationMs: newDurationMs,
      durationLabel: label,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'adminLicenseRecords', item.keyHash), {
      durationMs: newDurationMs,
      durationLabel: label,
      updatedAt: serverTimestamp(),
    });
  } else {
    const baseMs =
      item.expiresAtMs && item.expiresAtMs > serverNow ? item.expiresAtMs : serverNow;
    const nextExpiry = Timestamp.fromMillis(baseMs + addMs);
    batch.update(doc(db, 'licenseKeys', item.keyHash), {
      status: 'ACTIVE',
      durationMs: newDurationMs,
      expiresAt: nextExpiry,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'adminLicenseRecords', item.keyHash), {
      status: 'ACTIVE',
      durationMs: newDurationMs,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `licenseKeys/${item.keyHash}`);
  }
}

export async function adminResetLicenseDevices(keyHash: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'licenseKeys', keyHash), {
      deviceIds: [],
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `licenseKeys/${keyHash}`);
  }
}

export async function adminUpdateLicenseScope(
  keyHash: string,
  nextScope: LicenseAccessScope
): Promise<void> {
  const safeScope = normalizeAccessScope(nextScope);
  const batch = writeBatch(db);
  batch.update(doc(db, 'licenseKeys', keyHash), {
    accessScope: safeScope,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'adminLicenseRecords', keyHash), {
    accessScope: safeScope,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `licenseKeys/${keyHash}`);
  }
}

export async function adminDeleteLicenseKey(keyHash: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'licenseKeys', keyHash));
  batch.delete(doc(db, 'adminLicenseRecords', keyHash));
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `licenseKeys/${keyHash}`);
  }
}
