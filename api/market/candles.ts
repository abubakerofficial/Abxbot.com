import { ALLOWED_SYMBOLS } from '../../src/data/assets.ts';
import { ALLOWED_INTERVALS, fetchMarketCandlesData } from '../../src/utils/marketFeed.ts';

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
  res.setHeader('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=45');
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const qSymbol = Array.isArray(req.query?.symbol) ? req.query?.symbol[0] : req.query?.symbol;
  const qInterval = Array.isArray(req.query?.interval) ? req.query?.interval[0] : req.query?.interval;
  const qLimit = Array.isArray(req.query?.limit) ? req.query?.limit[0] : req.query?.limit;

  const rawSymbol = String(qSymbol ?? 'EURUSDT').toUpperCase();
  const rawInterval = String(qInterval ?? '1m').toLowerCase();
  const rawLimit = Number(qLimit ?? 220);

  if (!ALLOWED_SYMBOLS.has(rawSymbol)) {
    res.status(400).json({ error: 'Unsupported market symbol.' });
    return;
  }
  if (!ALLOWED_INTERVALS.has(rawInterval)) {
    res.status(400).json({ error: 'Unsupported chart timeframe.' });
    return;
  }

  const limit = Number.isFinite(rawLimit)
    ? Math.min(240, Math.max(20, Math.floor(rawLimit)))
    : 220;

  const data = await fetchMarketCandlesData(rawSymbol, rawInterval, limit);
  res.status(200).json({
    symbol: rawSymbol,
    interval: rawInterval,
    source: data.source,
    candles: data.candles,
  });
}
