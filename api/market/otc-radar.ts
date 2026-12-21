import type { Timeframe } from '../../src/types/trading.ts';
import { ALLOWED_INTERVALS } from '../../src/utils/marketFeed.ts';
import { getBackendOtcRadarSnapshot } from '../../src/utils/pairRadar.ts';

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
  res.setHeader('Cache-Control', 'public, s-maxage=8, stale-while-revalidate=24');
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const pick = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);
  const rawTf = String(pick(req.query?.timeframe) ?? '1m').toLowerCase();
  const tf: Timeframe = ALLOWED_INTERVALS.has(rawTf) ? (rawTf as Timeframe) : '1m';
  const rawExpiry = Number(pick(req.query?.expiry) ?? 60);
  const expiry = Number.isFinite(rawExpiry) ? Math.min(86400, Math.max(5, Math.floor(rawExpiry))) : 60;
  const rawFilter = String(pick(req.query?.marketFilter) ?? '').toLowerCase();
  const otcOnly = String(pick(req.query?.otcOnly) ?? '0') === '1';
  const marketFilter =
    rawFilter === 'forex' || rawFilter === 'otc' || rawFilter === 'all'
      ? rawFilter
      : otcOnly
        ? 'otc'
        : 'all';

  try {
    const snapshot = await getBackendOtcRadarSnapshot(tf, expiry, marketFilter);
    res.status(200).json(snapshot);
  } catch {
    res.status(200).json({ items: [], degraded: true });
  }
}
