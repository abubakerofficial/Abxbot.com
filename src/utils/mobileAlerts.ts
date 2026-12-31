import type { Language } from '../types/trading.ts';

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';
export type VipPriorityTier = 'GOLD' | 'BTC' | null;

export interface LockScreenNotificationPayload {
  title: string;
  body: string;
  tag: string;
  urgent?: boolean;
}

export interface PickupAlertCopy {
  title: string;
  body: string;
  speechText: string;
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

let activeWakeLock: WakeLockSentinelLike | null = null;

export function getNotificationPermissionState(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestLockScreenNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export async function sendLockScreenTradeNotification(
  payload: LockScreenNotificationPayload
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  const options: NotificationOptions & {
    vibrate?: number[];
    renotify?: boolean;
  } = {
    body: payload.body,
    tag: payload.tag,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    requireInteraction: payload.urgent !== false,
    renotify: true,
    vibrate: payload.urgent !== false ? [250, 120, 250, 120, 350] : [180, 90, 180],
    silent: false,
  };

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.ready;
      if (registration && typeof registration.showNotification === 'function') {
        await registration.showNotification(payload.title, options);
        return true;
      }
    } catch {
      // Fallback below to window Notification constructor
    }
  }

  try {
    new Notification(payload.title, options);
    return true;
  } catch {
    return false;
  }
}

export function isWakeLockSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof (navigator as Navigator & { wakeLock?: { request?: unknown } }).wakeLock?.request ===
      'function'
  );
}

export async function requestScreenWakeLock(): Promise<boolean> {
  if (!isWakeLockSupported()) return false;
  if (activeWakeLock && !activeWakeLock.released) return true;
  try {
    const nav = navigator as Navigator & {
      wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    const sentinel = await nav.wakeLock.request('screen');
    activeWakeLock = sentinel;
    sentinel.addEventListener?.('release', () => {
      if (activeWakeLock === sentinel) {
        activeWakeLock = null;
      }
    });
    return true;
  } catch {
    return false;
  }
}

export async function releaseScreenWakeLock(): Promise<void> {
  const sentinel = activeWakeLock;
  activeWakeLock = null;
  if (!sentinel) return;
  try {
    if (!sentinel.released) {
      await sentinel.release();
    }
  } catch {
    // ignore release errors
  }
}

function getFriendlyPickupName(assetName: string, vipTier?: VipPriorityTier): {
  en: string;
  ur: string;
} {
  const upper = assetName.toUpperCase();
  if (vipTier === 'GOLD' || upper.includes('XAU') || upper.includes('GOLD') || upper.includes('PAXG')) {
    return { en: `GOLD (${assetName})`, ur: `گولڈ (${assetName})` };
  }
  if (vipTier === 'BTC' || upper.includes('BTC') || upper.includes('BITCOIN')) {
    return { en: `BTC (${assetName})`, ur: `بی ٹی سی (${assetName})` };
  }
  if (upper.includes('USDT')) {
    return { en: `${assetName}`, ur: `${assetName}` };
  }
  return { en: assetName, ur: assetName };
}

export function buildPickupAlertCopy(params: {
  assetName: string;
  direction: 'UP' | 'DOWN';
  confidence: number;
  lang: Language;
  vipTier?: VipPriorityTier;
}): PickupAlertCopy {
  const { assetName, direction, confidence, lang, vipTier = null } = params;
  const dirEn = direction === 'UP' ? 'UP (BUY)' : 'DOWN (SELL)';
  const dirUr = direction === 'UP' ? 'اپ (UP / BUY)' : 'ڈاؤن (DOWN / SELL)';
  const name = getFriendlyPickupName(assetName, vipTier);
  const conf = Math.max(0, Math.min(100, Math.round(confidence)));

  if (vipTier) {
    if (lang === 'ur') {
      return {
        title: `VIP الرٹ: ${name.ur} کی ٹریڈ آ گئی!`,
        body: `${name.ur} پر ${dirUr} کنفرم ٹریڈ آ گئی ہے (${conf}%) — ابھی اٹھا لو! باقی سب چھوڑ کر پہلے یہ لگائیں۔`,
        speechText: `وی آئی پی الرٹ! ${name.ur} کی ${dirUr} ٹریڈ آ گئی ہے، ابھی اٹھا لو!`,
      };
    }
    return {
      title: `VIP PRIORITY: ${name.en} Trade Arrived!`,
      body: `${name.en} ${dirEn} confirmed (${conf}%) — Pick it up now! Prioritized ahead of all other pairs.`,
      speechText: `VIP Alert! ${name.en} ${dirEn} trade arrived. Pick it up now!`,
    };
  }

  if (lang === 'ur') {
    return {
      title: `${name.ur} کی ٹریڈ آ گئی ہے!`,
      body: `${name.ur} · ${dirUr} (${conf}%) — جلدی سے اٹھا لو، بورڈ پر ٹریڈ لاک ہو گئی ہے!`,
      speechText: `${name.ur} کی ${dirUr} ٹریڈ آ گئی ہے، اٹھا لو!`,
    };
  }
  return {
    title: `${name.en} Trade Ready!`,
    body: `${name.en} · ${dirEn} (${conf}%) — Pick it up now! Locked on the AB Bot desk.`,
    speechText: `${name.en} ${dirEn} trade arrived. Pick it up now!`,
  };
}

export function buildPreEntryAlertCopy(params: {
  assetName: string;
  direction: 'UP' | 'DOWN';
  confidence: number;
  secondsAway?: number;
  marketMode?: 'otc' | 'forex';
  lang: Language;
  vipTier?: VipPriorityTier;
}): PickupAlertCopy {
  const {
    assetName,
    direction,
    confidence,
    secondsAway = 2,
    marketMode = 'otc',
    lang,
    vipTier = null,
  } = params;
  const dirEn = direction === 'UP' ? 'UP (BUY)' : 'DOWN (SELL)';
  const dirUr = direction === 'UP' ? 'اپ (UP / BUY)' : 'ڈاؤن (DOWN / SELL)';
  const modeEn = marketMode === 'forex' ? 'FOREX' : 'OTC';
  const modeUr = marketMode === 'forex' ? 'فوریکس' : 'OTC';
  const name = getFriendlyPickupName(assetName, vipTier);
  const conf = Math.max(0, Math.min(100, Math.round(confidence)));
  const sec = Math.max(1, Math.min(5, Math.round(secondsAway)));

  if (lang === 'ur') {
    return {
      title: `${vipTier ? 'VIP ' : ''}${sec}s میں ${modeUr} ٹریڈ: ${name.ur}`,
      body: `${name.ur} پر ${dirUr} ٹریڈ ${sec} سیکنڈ میں لگنے والی ہے (${conf}%) — ایپ کھولیں!`,
      speechText: `تیار رہیں! ${name.ur} کی ${dirUr} ٹریڈ ${sec} سیکنڈ میں لگنے والی ہے۔`,
    };
  }
  return {
    title: `${vipTier ? 'VIP ' : ''}${modeEn} Trade in ~${sec}s: ${name.en}`,
    body: `${name.en} ${dirEn} is locking in ~${sec}s (${conf}%) — open AB Bot now!`,
    speechText: `Get ready! ${name.en} ${dirEn} trade in ${sec} seconds.`,
  };
}

