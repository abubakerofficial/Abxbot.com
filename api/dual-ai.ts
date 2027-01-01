import { ALLOWED_SYMBOLS } from '../src/data/assets.ts';
import type { Timeframe } from '../src/types/trading.ts';
import { getDualAiStatus, runDualAiDebate } from '../src/utils/dualAiEngine.ts';
import { ALLOWED_INTERVALS } from '../src/utils/marketFeed.ts';
import { isOtcSymbol } from '../src/utils/pairRadar.ts';
import { getCanonicalSyncSnapshot } from '../src/utils/serverSync.ts';

interface VercelRequestLike {
  method?: string;
  url?: string;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

function resolveAction(req: VercelRequestLike): 'status' | 'debate' | null {
  const rawQuery = req.query?.action;
  const queryAction = Array.isArray(rawQuery) ? rawQuery[0] : rawQuery;
  const normalizedQuery = String(queryAction ?? '').trim().toLowerCase();
  if (normalizedQuery === 'status') return 'status';
  if (normalizedQuery === 'debate') return 'debate';

  const rawUrl = String(req.url ?? '');
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl, 'https://localhost');
      const urlAction = String(parsed.searchParams.get('action') ?? '').trim().toLowerCase();
      if (urlAction === 'status') return 'status';
      if (urlAction === 'debate') return 'debate';
      if (parsed.pathname.endsWith('/status')) return 'status';
      if (parsed.pathname.endsWith('/debate')) return 'debate';
    } catch {
      // fall through to HTTP method check
    }
  }

  const method = String(req.method ?? 'GET').toUpperCase();
  if (method === 'GET') return 'status';
  if (method === 'POST') return 'debate';
  return null;
}

/**
 * Single Vercel serverless function handling both Dual-AI endpoints:
 *   - GET  /api/dual-ai/status  -> rewritten to /api/dual-ai?action=status
 *   - POST /api/dual-ai/debate  -> rewritten to /api/dual-ai?action=debate
 * Keeping both in one file stays strictly within the Vercel Hobby 12-function limit.
 */
export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');

  const action = resolveAction(req);
  const method = String(req.method ?? '').toUpperCase();

  if (action === 'status') {
    if (method && method !== 'GET') {
      res.status(405).json({ error: 'Method not allowed. Use GET.' });
      return;
    }
    try {
      res.status(200).json(getDualAiStatus());
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to read Dual-AI status.',
      });
    }
    return;
  }

  if (action === 'debate') {
    if (method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed. Use POST.' });
      return;
    }

    let body: Record<string, unknown> = {};
    if (typeof req.body === 'string') {
      try {
        const parsed = JSON.parse(req.body);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          body = parsed as Record<string, unknown>;
        }
      } catch {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
    } else if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
      body = req.body as Record<string, unknown>;
    }

    const rawSymbol = String(body.symbol ?? '').trim().toUpperCase();
    const rawTf = String(body.timeframe ?? '1m').trim().toLowerCase();
    const rawExpiry = Number(body.expirySeconds ?? 60);
    const forceRefresh = body.forceRefresh === true;

    if (!ALLOWED_SYMBOLS.has(rawSymbol)) {
      res.status(400).json({ error: 'Unsupported market symbol.' });
      return;
    }
    if (!ALLOWED_INTERVALS.has(rawTf)) {
      res.status(400).json({ error: 'Unsupported chart timeframe.' });
      return;
    }

    const expirySeconds = Number.isFinite(rawExpiry)
      ? Math.min(86400, Math.max(5, Math.floor(rawExpiry)))
      : 60;
    const isOtcMode = Boolean(body.isOtcMode) || isOtcSymbol(rawSymbol);
    const marketFilter = isOtcMode ? 'otc' : 'forex';

    try {
      const snapshot = await getCanonicalSyncSnapshot(rawSymbol, rawTf as Timeframe, expirySeconds, marketFilter);
      const snapCandles = Array.isArray(snapshot.candles) ? snapshot.candles : [];
      const currentPrice =
        typeof snapshot.currentPrice === 'number' && snapshot.currentPrice > 0
          ? snapshot.currentPrice
          : snapCandles[snapCandles.length - 1]?.close ?? 0;

      const result = await runDualAiDebate({
        symbol: rawSymbol,
        timeframe: rawTf,
        expirySeconds,
        isOtcMode,
        candles: snapCandles,
        currentPrice,
        livePattern: snapshot.livePattern ?? null,
        marketIntelligence: isOtcMode ? null : snapshot.marketIntelligence ?? null,
        forceRefresh,
      });
      res.status(200).json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to complete Dual-AI debate.',
      });
    }
    return;
  }

  res.status(405).json({ error: 'Method not allowed.' });
}
