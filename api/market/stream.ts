import { ALLOWED_SYMBOLS, getAssetBySymbol } from '../../src/data/assets.ts';
import { subscribeExnessTicks } from '../../src/utils/exnessBridge.ts';
import { fetchLiveZeroLagQuote } from '../../src/utils/marketFeed.ts';

interface VercelRequestLike {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
  on?: (event: string, listener: () => void) => void;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
  flushHeaders?: () => void;
  write: (chunk: string) => void;
  end: () => void;
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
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
  const asset = getAssetBySymbol(rawSymbol);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }
  res.write('retry: 3000\n\n');

  let closed = false;
  let lastExnessPushAt = 0;

  const unsubscribeExness = subscribeExnessTicks(rawSymbol, (tick) => {
    if (closed) return;
    lastExnessPushAt = Date.now();
    try {
      res.write(
        `data: ${JSON.stringify({
          symbol: rawSymbol,
          price: tick.mid,
          bid: tick.bid,
          ask: tick.ask,
          timeMs: lastExnessPushAt,
          quoteTs: tick.timeMs,
          feedSource: 'EXNESS_MT5',
          exnessSymbol: tick.exnessSymbol,
          spreadPips: tick.spreadPips,
          latencyMs: tick.latencyMs,
          marketStatus: {
            isOpen: true,
            marketType: asset.category === 'Crypto' ? '24/7' : asset.category === 'Commodities' ? 'metals' : 'forex',
            statusLabelEn: 'EXNESS MT5 LIVE',
            statusLabelUr: 'Exness MT5 لائیو',
            reasonEn: `Exness ${tick.exnessSymbol} live stream`,
            reasonUr: `Exness ${tick.exnessSymbol} لائیو`,
          },
        })}\n\n`
      );
    } catch {
      closed = true;
    }
  });

  req.on?.('close', () => {
    closed = true;
    unsubscribeExness();
  });

  // Safe short-lived SSE burst (max 5.5s, 1s cadence) to eliminate Vercel 10s Hobby 504 timeouts
  const deadlineMs = Date.now() + 5500;
  let lastClosedSentAt = 0;
  while (!closed && Date.now() < deadlineMs) {
    if (Date.now() - lastExnessPushAt > 1200) {
      try {
        const quote = await fetchLiveZeroLagQuote(rawSymbol);
        if (closed) break;
        if (!quote.marketStatus.isOpen) {
          const now = Date.now();
          if (now - lastClosedSentAt >= 2000) {
            lastClosedSentAt = now;
            res.write(`data: ${JSON.stringify(quote)}\n\n`);
          }
          await new Promise((resolve) => setTimeout(resolve, 1500));
          continue;
        }
        res.write(`data: ${JSON.stringify(quote)}\n\n`);
      } catch {
        // ignore transient upstream hiccup
      }
    }
    if (closed || Date.now() >= deadlineMs) break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  unsubscribeExness();
  if (!closed) {
    try {
      res.end();
    } catch {
      // socket already closed
    }
  }
}
