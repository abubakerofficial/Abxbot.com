import { ALLOWED_SYMBOLS } from '../../src/data/assets.ts';
import { fetchServerMultiTimeframeBundle } from '../../src/utils/marketFeed.ts';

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
  const rawSymbol = String(qSymbol ?? 'EURUSDT').toUpperCase();
  if (!ALLOWED_SYMBOLS.has(rawSymbol)) {
    res.status(400).json({ error: 'Unsupported market symbol.' });
    return;
  }

  try {
    const bundle = await fetchServerMultiTimeframeBundle(rawSymbol);
    res.status(200).json({ symbol: rawSymbol, bundle });
  } catch {
    res.status(200).json({ symbol: rawSymbol, bundle: {}, degraded: true });
  }
}
