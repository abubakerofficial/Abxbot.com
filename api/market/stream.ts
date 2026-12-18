import { ALLOWED_SYMBOLS } from '../../src/data/assets.ts';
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

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }
  // Instruct EventSource to reconnect immediately after each short serverless burst
  res.write('retry: 200\n\n');

  let closed = false;
  req.on?.('close', () => {
    closed = true;
  });

  // Short-lived SSE burst (max ~8s) to stay safely inside Vercel Serverless timeouts
  const deadlineMs = Date.now() + 8000;
  let lastClosedSentAt = 0;

  while (!closed && Date.now() < deadlineMs) {
    try {
      const quote = await fetchLiveZeroLagQuote(rawSymbol);
      if (closed) break;
      if (!quote.marketStatus.isOpen) {
        const now = Date.now();
        if (now - lastClosedSentAt >= 1800) {
          lastClosedSentAt = now;
          res.write(`data: ${JSON.stringify(quote)}\n\n`);
        }
        await new Promise((resolve) => setTimeout(resolve, 900));
        continue;
      }
      res.write(`data: ${JSON.stringify(quote)}\n\n`);
    } catch {
      // ignore transient upstream hiccup
    }
    if (closed || Date.now() >= deadlineMs) break;
    await new Promise((resolve) => setTimeout(resolve, 160));
  }

  if (!closed) {
    res.end();
  }
}
