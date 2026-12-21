import { ALLOWED_SYMBOLS } from '../../src/data/assets.ts';
import { fetchLiveMarketIntelligence } from '../../src/utils/marketIntelligence.ts';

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
  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=90');
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const qSymbol = Array.isArray(req.query?.symbol) ? req.query?.symbol[0] : req.query?.symbol;
  const rawSymbol = String(qSymbol ?? 'EURUSDT').toUpperCase();
  if (!ALLOWED_SYMBOLS.has(rawSymbol)) {
    res.status(400).json({ error: 'Unsupported market symbol.' });
    return;
  }

  try {
    const report = await fetchLiveMarketIntelligence(rawSymbol);
    res.status(200).json(report);
  } catch {
    res.status(200).json({ symbol: rawSymbol, sources: [], degraded: true });
  }
}
