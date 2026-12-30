import crypto from 'node:crypto';
import {
  normalizeWebhookAmount,
  normalizeWebhookDuration,
} from '../src/utils/otcWebhook.ts';

interface VercelRequestLike {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

function getHeaderValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string
): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      if (Array.isArray(v)) return String(v[0] ?? '').trim();
      return typeof v === 'string' ? v.trim() : '';
    }
  }
  return '';
}

function verifyApiSecret(providedKey: string, expectedKey: string): boolean {
  if (!expectedKey) return true;
  if (!providedKey) return false;
  const a = crypto.createHash('sha256').update(providedKey, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expectedKey, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Built-in Vercel Serverless Backend API for AB Bot Quotex OTC Demo Webhook.
 * Endpoint: POST /api/otc-trade
 *
 * Optional Vercel Environment Variables:
 * - API_SECRET_KEY: If set, incoming requests must provide a matching `x-api-key` header.
 * - QUOTEX_RELAY_URL: Optional unofficial Python/Quotex demo relay URL for future forwarding.
 */
export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  // Verify optional x-api-key against process.env.API_SECRET_KEY (if configured in Vercel)
  const expectedSecret = String(process.env.API_SECRET_KEY ?? '').trim();
  if (expectedSecret) {
    const providedKey = getHeaderValue(req.headers, 'x-api-key');
    if (!verifyApiSecret(providedKey, expectedSecret)) {
      res.status(401).json({
        ok: false,
        error: 'Unauthorized: missing or invalid x-api-key header.',
      });
      return;
    }
  }

  let parsedBody: Record<string, unknown> = {};
  if (typeof req.body === 'string') {
    try {
      const json = JSON.parse(req.body);
      if (!json || typeof json !== 'object' || Array.isArray(json)) {
        res.status(400).json({ ok: false, error: 'Invalid JSON payload object.' });
        return;
      }
      parsedBody = json as Record<string, unknown>;
    } catch {
      res.status(400).json({ ok: false, error: 'Invalid JSON request body.' });
      return;
    }
  } else if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    parsedBody = req.body as Record<string, unknown>;
  } else {
    res.status(400).json({ ok: false, error: 'Missing JSON request body.' });
    return;
  }

  // 1. Handle connection test ping
  if (parsedBody.type === 'PING' && Object.keys(parsedBody).length === 1) {
    res.status(200).json({
      status: 'connected',
      message: 'Vercel OTC Backend is Live',
    });
    return;
  }

  // 2. Validate real Quotex OTC demo signal payload
  const isValidSignal =
    parsedBody.source === 'AB_Bot' &&
    parsedBody.mode === 'QUOTEX_OTC_DEMO' &&
    typeof parsedBody.pair === 'string' &&
    parsedBody.pair.trim().length >= 3 &&
    parsedBody.pair.trim().length <= 40 &&
    (parsedBody.action === 'CALL' || parsedBody.action === 'PUT') &&
    typeof parsedBody.timestamp === 'string' &&
    parsedBody.timestamp.trim().length > 0 &&
    parsedBody.timestamp.trim().length <= 64;

  if (!isValidSignal) {
    res.status(400).json({
      ok: false,
      error: 'Unsupported payload format. Expected PING or QUOTEX_OTC_DEMO signal.',
    });
    return;
  }

  const rawConf = Number(parsedBody.confidence);
  const demoSignal = {
    source: 'AB_Bot' as const,
    mode: 'QUOTEX_OTC_DEMO' as const,
    pair: String(parsedBody.pair).trim(),
    action: parsedBody.action as 'CALL' | 'PUT',
    amount: normalizeWebhookAmount(parsedBody.amount),
    duration: normalizeWebhookDuration(parsedBody.duration),
    confidence: Number.isFinite(rawConf) ? Math.max(0, Math.min(100, Math.round(rawConf))) : 0,
    timestamp: String(parsedBody.timestamp).trim(),
  };

  // Demo mode logging only (never logs API keys or sensitive headers)
  console.log('[AB Bot OTC Demo Webhook]', JSON.stringify(demoSignal));

  /*
   * ---------------------------------------------------------------------------
   * OPTIONAL FUTURE FORWARDING: Unofficial Python/Quotex Demo Relay
   * ---------------------------------------------------------------------------
   * Set QUOTEX_RELAY_URL (HTTPS) in Vercel Environment Variables if you later
   * connect an external Python FastAPI relay for experimental Demo testing:
   *
   * const relayUrl = String(process.env.QUOTEX_RELAY_URL ?? '').trim();
   * if (relayUrl && relayUrl.startsWith('https://')) {
   *   try {
   *     await fetch(relayUrl, {
   *       method: 'POST',
   *       headers: {
   *         'Content-Type': 'application/json',
   *         ...(expectedSecret ? { 'x-api-key': expectedSecret } : {}),
   *       },
   *       body: JSON.stringify(demoSignal),
   *       redirect: 'error',
   *       signal: AbortSignal.timeout(5000),
   *     });
   *   } catch (err) {
   *     console.error('[AB Bot OTC Relay Error]', err instanceof Error ? err.message : 'failed');
   *   }
   * }
   * ---------------------------------------------------------------------------
   */

  res.status(200).json({
    status: 'demo_received',
    pair: demoSignal.pair,
    action: demoSignal.action,
    amount: demoSignal.amount,
    duration: demoSignal.duration,
    confidence: demoSignal.confidence,
    timestamp: demoSignal.timestamp,
  });
}
