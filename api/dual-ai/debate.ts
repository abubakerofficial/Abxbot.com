import { ALLOWED_SYMBOLS } from '../../src/data/assets.ts';
import type { Timeframe } from '../../src/types/trading.ts';
import { runDualAiDebate } from '../../src/utils/dualAiEngine.ts';
import { ALLOWED_INTERVALS } from '../../src/utils/marketFeed.ts';
import { isOtcSymbol } from '../../src/utils/pairRadar.ts';
import { getCanonicalSyncSnapshot } from '../../src/utils/serverSync.ts';

interface VercelRequestLike {
  method?: string;
  body?: unknown;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');

  if (req.method !== 'POST') {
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
}
