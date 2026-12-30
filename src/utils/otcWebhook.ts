export type OtcWebhookDuration = '5s' | '10s' | '30s' | '1m' | '5m';

export interface OtcWebhookSettings {
  enabled: boolean;
  url: string;
  amount: number;
  duration: OtcWebhookDuration;
}

export interface OtcWebhookPayload {
  source: 'AB_Bot';
  mode: 'QUOTEX_OTC_DEMO';
  pair: string;
  action: 'CALL' | 'PUT';
  amount: number;
  duration: OtcWebhookDuration;
  confidence: number;
  timestamp: string;
}

export interface OtcWebhookPingPayload {
  type: 'PING';
}

export type OtcWebhookLogStatus = 'Sent' | 'Error' | 'Demo Triggered';

export interface OtcWebhookLogEntry {
  id: string;
  status: OtcWebhookLogStatus;
  pair: string;
  action: 'CALL' | 'PUT' | 'PING';
  time: string;
  detail?: string;
  httpStatus?: number;
}

export interface OtcWebhookDispatchResult {
  ok: boolean;
  status: OtcWebhookLogStatus;
  httpStatus?: number;
  message?: string;
  error?: string;
}

export const OTC_WEBHOOK_STORAGE_KEY = 'ab_bot_otc_webhook_v1';
export const OTC_WEBHOOK_LOGS_STORAGE_KEY = 'ab_bot_otc_webhook_logs_v1';
export const DEFAULT_OTC_WEBHOOK_URL = '/api/otc_trade';
export const LEGACY_TS_OTC_WEBHOOK_URL = '/api/otc-trade';
const BUILTIN_OTC_ENDPOINTS = new Set<string>([
  DEFAULT_OTC_WEBHOOK_URL,
  LEGACY_TS_OTC_WEBHOOK_URL,
]);
export const OTC_WEBHOOK_DURATIONS: readonly OtcWebhookDuration[] = [
  '5s',
  '10s',
  '30s',
  '1m',
  '5m',
] as const;
export const OTC_WEBHOOK_AMOUNT_PRESETS: readonly number[] = [1, 2, 5, 10] as const;
export const OTC_WEBHOOK_MAX_LOGS = 5;

export const DEFAULT_OTC_WEBHOOK_SETTINGS: OtcWebhookSettings = {
  enabled: false,
  url: DEFAULT_OTC_WEBHOOK_URL,
  amount: 1,
  duration: '1m',
};

export function formatPktTimestamp(epochMs = Date.now()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Karachi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date(epochMs));
    const map: Record<string, string> = {};
    for (const p of parts) map[p.type] = p.value;
    const hr = map.hour === '24' ? '00' : map.hour;
    return `${map.year}-${map.month}-${map.day} ${hr}:${map.minute}:${map.second} PKT`;
  } catch {
    return `${new Date(epochMs).toISOString()} PKT`;
  }
}

export function formatShortPktClock(epochMs = Date.now()): string {
  try {
    return (
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Karachi',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }).format(new Date(epochMs)) + ' PKT'
    );
  } catch {
    return new Date(epochMs).toLocaleTimeString();
  }
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return true;
  if (clean === '::1' || clean === '::' || clean === '0.0.0.0') return true;
  if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) return true;
  if (clean.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(clean.slice(7));
  }
  const v4Match = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4Match) {
    const a = Number(v4Match[1]);
    const b = Number(v4Match[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  return false;
}

function isIpLiteral(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) return true;
  if (clean.includes(':')) return true;
  return false;
}

export function isBuiltinOtcTradeEndpoint(rawUrl: string): boolean {
  const trimmed = String(rawUrl ?? '').trim();
  if (BUILTIN_OTC_ENDPOINTS.has(trimmed)) return true;
  if (typeof window !== 'undefined' && window.location?.origin) {
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.origin === window.location.origin &&
        BUILTIN_OTC_ENDPOINTS.has(parsed.pathname) &&
        !parsed.search &&
        !parsed.hash
      ) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export function validateWebhookUrl(rawUrl: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Backend Webhook URL is required.' };
  }
  if (isBuiltinOtcTradeEndpoint(trimmed)) {
    const normalizedPath = trimmed.includes(LEGACY_TS_OTC_WEBHOOK_URL)
      ? LEGACY_TS_OTC_WEBHOOK_URL
      : DEFAULT_OTC_WEBHOOK_URL;
    return { valid: true, normalized: normalizedPath };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Use /api/otc_trade or a valid HTTPS URL (e.g. https://your-app.up.railway.app/trade).',
    };
  }
  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: 'Only HTTPS webhook URLs (or built-in /api/otc_trade) are allowed.',
    };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Webhook URL must not contain embedded credentials.' };
  }
  if (parsed.port && parsed.port !== '443') {
    return { valid: false, error: 'Only standard HTTPS port 443 is allowed.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    isIpLiteral(host)
  ) {
    return { valid: false, error: 'Private, local, or IP-address webhook targets are blocked.' };
  }
  return { valid: true, normalized: parsed.toString() };
}

export function formatOtcAction(direction: 'UP' | 'DOWN'): 'CALL' | 'PUT' {
  return direction === 'UP' ? 'CALL' : 'PUT';
}

export function normalizeWebhookAmount(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 1;
  return Math.max(1, Math.min(1000, Math.round(num * 100) / 100));
}

export function normalizeWebhookDuration(raw: unknown): OtcWebhookDuration {
  const str = String(raw ?? '').trim().toLowerCase();
  if ((OTC_WEBHOOK_DURATIONS as readonly string[]).includes(str)) {
    return str as OtcWebhookDuration;
  }
  return '1m';
}

export function buildOtcWebhookPayload(params: {
  pair: string;
  direction: 'UP' | 'DOWN';
  amount: number;
  duration: OtcWebhookDuration;
  confidence: number;
  nowMs?: number;
}): OtcWebhookPayload {
  const conf = Number.isFinite(params.confidence)
    ? Math.max(0, Math.min(100, Math.round(params.confidence)))
    : 0;
  return {
    source: 'AB_Bot',
    mode: 'QUOTEX_OTC_DEMO',
    pair: String(params.pair || 'EUR/USD OTC').trim(),
    action: formatOtcAction(params.direction),
    amount: normalizeWebhookAmount(params.amount),
    duration: normalizeWebhookDuration(params.duration),
    confidence: conf,
    timestamp: formatPktTimestamp(params.nowMs ?? Date.now()),
  };
}

/**
 * Loads non-secret webhook preferences from localStorage.
 * Default is strictly enabled: false.
 * Secret Auth Key (x-api-key) is NEVER persisted in localStorage.
 */
export function loadOtcWebhookSettings(): OtcWebhookSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_OTC_WEBHOOK_SETTINGS };
    const raw = localStorage.getItem(OTC_WEBHOOK_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_OTC_WEBHOOK_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<OtcWebhookSettings>;
    const savedUrl = typeof parsed.url === 'string' ? parsed.url.trim().slice(0, 300) : '';
    return {
      enabled: Boolean(parsed.enabled === true),
      url:
        !savedUrl || savedUrl === LEGACY_TS_OTC_WEBHOOK_URL
          ? DEFAULT_OTC_WEBHOOK_URL
          : savedUrl,
      amount: normalizeWebhookAmount(parsed.amount),
      duration: normalizeWebhookDuration(parsed.duration),
    };
  } catch {
    return { ...DEFAULT_OTC_WEBHOOK_SETTINGS };
  }
}

export function saveOtcWebhookSettings(settings: OtcWebhookSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const safe: OtcWebhookSettings = {
      enabled: Boolean(settings.enabled),
      url: String(settings.url ?? '').trim().slice(0, 300),
      amount: normalizeWebhookAmount(settings.amount),
      duration: normalizeWebhookDuration(settings.duration),
    };
    localStorage.setItem(OTC_WEBHOOK_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // ignore storage errors
  }
}

export function loadOtcWebhookLogs(): OtcWebhookLogEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(OTC_WEBHOOK_LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, OTC_WEBHOOK_MAX_LOGS) as OtcWebhookLogEntry[];
  } catch {
    return [];
  }
}

export function appendOtcWebhookLog(
  prev: OtcWebhookLogEntry[],
  entry: OtcWebhookLogEntry
): OtcWebhookLogEntry[] {
  const next = [entry, ...prev].slice(0, OTC_WEBHOOK_MAX_LOGS);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(OTC_WEBHOOK_LOGS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage errors
  }
  return next;
}

/**
 * Safely dispatches either a PING test or a QUOTEX_OTC_DEMO signal payload
 * through the backend relay (/api/otc/webhook-dispatch). Never throws.
 */
export async function dispatchOtcWebhook(params: {
  url: string;
  secretKey?: string;
  payload: OtcWebhookPayload | OtcWebhookPingPayload;
  timeoutMs?: number;
}): Promise<OtcWebhookDispatchResult> {
  const check = validateWebhookUrl(params.url);
  if (!check.valid || !check.normalized) {
    return {
      ok: false,
      status: 'Error',
      error: check.error || 'Invalid webhook URL.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 7000);

  try {
    const isPing = 'type' in params.payload && params.payload.type === 'PING';
    const trimmedKey = params.secretKey?.trim() || '';

    const res = BUILTIN_OTC_ENDPOINTS.has(check.normalized)
      ? await fetch(check.normalized, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(trimmedKey ? { 'x-api-key': trimmedKey } : {}),
          },
          signal: controller.signal,
          body: JSON.stringify(params.payload),
        })
      : await fetch('/api/otc/webhook-dispatch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              targetUrl: check.normalized,
              apiKey: trimmedKey || undefined,
              payload: params.payload,
            }),
          });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: number | string;
      message?: string;
      error?: string;
    };
    const isOk =
      res.ok &&
      (data.ok === true ||
        data.status === 'connected' ||
        data.status === 'demo_received');
    if (isOk) {
      return {
        ok: true,
        status: isPing ? 'Sent' : 'Demo Triggered',
        httpStatus: typeof data.status === 'number' ? data.status : res.status,
        message: typeof data.message === 'string' ? data.message : undefined,
      };
    }
    return {
      ok: false,
      status: 'Error',
      httpStatus: typeof data.status === 'number' ? data.status : res.status,
      error: data.error || `Backend returned HTTP ${typeof data.status === 'number' ? data.status : res.status}`,
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Backend request timed out (server may be asleep).'
        : 'Could not reach webhook endpoint.';
    return { ok: false, status: 'Error', error: msg };
  } finally {
    clearTimeout(timer);
  }
}
