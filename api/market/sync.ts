import { ALLOWED_SYMBOLS } from '../../src/data/assets.ts';
import type { Timeframe } from '../../src/types/trading.ts';
import { ALLOWED_INTERVALS } from '../../src/utils/marketFeed.ts';
import { getCanonicalSyncSnapshot } from '../../src/utils/serverSync.ts';

interface VercelRequestLike {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  res.setHeader('Cache-Control', 'public, s-maxage=4, stale-while-revalidate=20');
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const pick = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);
  const rawSymbol = String(pick(req.query?.symbol) ?? 'EURUSD_OTC').toUpperCase();
  const rawTf = String(pick(req.query?.timeframe) ?? '1m').toLowerCase();
  const rawExpiry = Number(pick(req.query?.expiry) ?? 60);
  const rawFilter = String(pick(req.query?.marketFilter) ?? '').toLowerCase();
  const otcOnly = String(pick(req.query?.otcOnly) ?? '0') === '1';
  const marketFilter =
    rawFilter === 'forex' || rawFilter === 'otc' || rawFilter === 'all'
      ? rawFilter
      : otcOnly
        ? 'otc'
        : 'all';

  if (!ALLOWED_SYMBOLS.has(rawSymbol)) {
    res.status(400).json({ error: 'Unsupported market symbol.' });
    return;
  }
  const tf: Timeframe = ALLOWED_INTERVALS.has(rawTf) ? (rawTf as Timeframe) : '1m';
  const expiry = Number.isFinite(rawExpiry) ? Math.min(86400, Math.max(5, Math.floor(rawExpiry))) : 60;

  try {
    const snapshot = await getCanonicalSyncSnapshot(rawSymbol, tf, expiry, marketFilter);
    res.status(200).json(snapshot);
  } catch {
    res.status(200).json({
      symbol: rawSymbol,
      timeframe: tf,
      serverNowMs: Date.now(),
      candles: [],
      degraded: true,
    });
  }
}
