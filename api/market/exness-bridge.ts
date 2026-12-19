import {
  getExnessBridgeTelemetry,
  ingestExnessCandles,
  ingestExnessTick,
} from '../../src/utils/exnessBridge.ts';

interface VercelRequestLike {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

function getHeader(req: VercelRequestLike, name: string): string {
  const val = req.headers?.[name] ?? req.headers?.[name.toLowerCase()];
  if (Array.isArray(val)) return String(val[0] ?? '');
  return String(val ?? '');
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    const qSymbol = Array.isArray(req.query?.symbol) ? req.query?.symbol[0] : req.query?.symbol;
    const telemetry = getExnessBridgeTelemetry(qSymbol ? String(qSymbol).toUpperCase() : undefined);
    res.status(200).json(telemetry);
    return;
  }

  if (req.method === 'POST') {
    const requiredToken = process.env.EXNESS_BRIDGE_TOKEN?.trim();
    if (requiredToken) {
      const auth = getHeader(req, 'authorization');
      const provided = auth.replace(/^Bearer\s+/i, '').trim();
      if (!provided || provided !== requiredToken) {
        res.status(401).json({ error: 'Unauthorized Exness bridge token.' });
        return;
      }
    }

    const body =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    let ingestedTicks = 0;
    let ingestedCandles = 0;

    if (Array.isArray(body.ticks)) {
      for (const item of body.ticks.slice(0, 60)) {
        if (item && typeof item === 'object') {
          const ok = ingestExnessTick(item as Record<string, unknown>);
          if (ok) ingestedTicks++;
        }
      }
    } else if (body.bid && body.ask && (body.symbol || body.exnessSymbol || body.exness_symbol)) {
      const ok = ingestExnessTick(body as Record<string, unknown>);
      if (ok) ingestedTicks++;
    }

    if (body.candles && typeof body.candles === 'object') {
      const cObj = body.candles as { symbol?: string; interval?: string; bars?: unknown[] };
      if (cObj.symbol && cObj.interval && Array.isArray(cObj.bars)) {
        ingestedCandles = ingestExnessCandles(cObj.symbol, cObj.interval, cObj.bars);
      }
    }

    res.status(200).json({ ok: true, ingestedTicks, ingestedCandles });
    return;
  }

  res.status(405).json({ error: 'Method not allowed.' });
}
