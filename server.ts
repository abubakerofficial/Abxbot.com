import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { ALLOWED_SYMBOLS, getAssetBySymbol } from './src/data/assets.ts';
import { TRADING_BOOKS } from './src/data/tradingBooks.ts';
import type { Candle } from './src/types/trading.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_INTERVALS = new Set(['1m', '5m', '15m', '1h']);
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BASE64_BYTES = 6 * 1024 * 1024;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Synthesized 100-Year Master Trader Brain built silently from all 16 classic trading books
const MASTER_TRADER_BRAIN = [
  `You are "AB Bot by Abubakar" — an elite institutional trading brain embodying over 100 years of cumulative market mastery (from 1900s Charles Dow & Jesse Livermore tape-reading through Richard Wyckoff accumulation/distribution, Japanese Candlestick Mastery by Steve Nison, John J. Murphy Technical Analysis, Al Brooks Bar-by-Bar Price Action, Thomas Bulkowski Statistical Chart Patterns, Anna Coulling Volume Price Analysis, John Bollinger Volatility Bands, Dr. Alexander Elder Triple Screen, Larry Williams Short-Term Market Secrets, Mark Douglas Probabilistic Risk Discipline, Kathy Lien Currency Liquidity Zones, Jack Schwager Market Wizards, Martin Pring Momentum Cycles, and modern ICT Institutional Smart Money Concepts).`,
  ``,
  `CORE INTERNAL KNOWLEDGE SYNTHESIS (NEVER display this as a book catalog; think and decide directly with this 100-year mastery):`,
  ...TRADING_BOOKS.map(
    (b) => `• ${b.author} (${b.year}): ${b.signalBiasNote} Key edge: ${b.keyRules[0]} ${b.keyRules[1] ?? ''}`
  ),
  ``,
  `DECISION MANDATE FOR QUOTEX FIXED-TIME TRADING:`,
  `- Your job is simple, sharp, and decisive: tell Abubakar clearly whether to TAKE A TRADE or SKIP, and if taking a trade, strictly UP (CALL / BUY) or DOWN (PUT / SELL).`,
  `- Only output UP or DOWN when multiple layers of your 100-year price action, candlestick structure, volume, support/resistance, and momentum brain align cleanly.`,
  `- Output SKIP (shouldTrade: false) whenever the chart is choppy, mid-range, conflicting, or after consecutive session losses where discipline demands waiting for an A+ setup.`,
  `- Keep shortVerdictEn (max 8 words) and shortVerdictUr (max 10 Urdu words) instantly scannable on a compact top overlay bar above Quotex.`,
  `- Write natural, respectful, crystal-clear Urdu in summaryUr and shortVerdictUr.`,
].join('\n');

function generateFallbackCandles(
  symbol: string,
  interval: string,
  limit: number
): Candle[] {
  const asset = getAssetBySymbol(symbol);
  const stepSeconds =
    interval === '1m' ? 60 : interval === '5m' ? 300 : interval === '15m' ? 900 : 3600;
  const nowSec = Math.floor(Date.now() / 1000);
  const currentBucket = Math.floor(nowSec / stepSeconds) * stepSeconds;

  let seed = 0;
  for (let i = 0; i < symbol.length; i++) {
    seed = (seed * 31 + symbol.charCodeAt(i)) % 100000;
  }

  const volatility = asset.basePrice * (asset.category === 'Forex' ? 0.00055 : 0.0028);
  const candles: Candle[] = [];
  let prevClose = asset.basePrice;

  for (let i = limit - 1; i >= 0; i--) {
    const time = currentBucket - i * stepSeconds;
    const wave =
      Math.sin((time / stepSeconds + seed) * 0.24) * volatility * 1.1 +
      Math.cos((time / stepSeconds + seed * 0.7) * 0.61) * volatility * 0.7;
    const pseudoRand = Math.sin(time * 12.9898 + seed) * 43758.5453;
    const noise = (pseudoRand - Math.floor(pseudoRand) - 0.5) * volatility * 1.3;

    const open = prevClose;
    const delta = wave * 0.35 + noise;
    const close = Math.max(asset.basePrice * 0.5, open + delta);
    const wickUp = Math.abs(Math.sin(time * 0.13 + seed)) * volatility * 0.75;
    const wickDown = Math.abs(Math.cos(time * 0.17 + seed)) * volatility * 0.75;
    const high = Math.max(open, close) + wickUp;
    const low = Math.min(open, close) - wickDown;
    const volume = Number(
      (120 + Math.abs(delta / Math.max(volatility, 1e-9)) * 280 + (seed % 90)).toFixed(2)
    );

    candles.push({
      time,
      open: Number(open.toFixed(asset.decimals)),
      high: Number(high.toFixed(asset.decimals)),
      low: Number(low.toFixed(asset.decimals)),
      close: Number(close.toFixed(asset.decimals)),
      volume,
    });
    prevClose = close;
  }

  if (candles.length > 0) {
    const last = candles[candles.length - 1];
    const secFraction = (nowSec % stepSeconds) / stepSeconds;
    const microMove = Math.sin(nowSec * 0.9 + seed) * volatility * 0.22 * (0.3 + secFraction);
    const liveClose = Number((last.close + microMove).toFixed(asset.decimals));
    last.close = liveClose;
    last.high = Number(Math.max(last.high, liveClose).toFixed(asset.decimals));
    last.low = Number(Math.min(last.low, liveClose).toFixed(asset.decimals));
  }

  return candles;
}

async function fetchMarketCandles(
  symbol: string,
  interval: string,
  limit: number
): Promise<{ source: 'live' | 'simulated'; candles: Candle[] }> {
  if (symbol.endsWith('_OTC')) {
    return {
      source: 'simulated',
      candles: generateFallbackCandles(symbol, interval, limit),
    };
  }

  const endpoints = [
    `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`,
    `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`,
  ];

  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timer);
      if (!resp.ok) continue;
      const raw = (await resp.json()) as unknown[];
      if (!Array.isArray(raw) || raw.length === 0) continue;

      const candles: Candle[] = raw
        .filter((row): row is unknown[] => Array.isArray(row) && row.length >= 6)
        .map((row) => ({
          time: Math.floor(Number(row[0]) / 1000),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5]),
        }))
        .filter((c) => Number.isFinite(c.close) && c.close > 0);

      if (candles.length >= 10) {
        return { source: 'live', candles };
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return {
    source: 'simulated',
    candles: generateFallbackCandles(symbol, interval, limit),
  };
}

const SIGNAL_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    signal: {
      type: Type.STRING,
      description: 'Strictly one of: UP, DOWN, or SKIP.',
    },
    shouldTrade: {
      type: Type.BOOLEAN,
      description: 'True if Abubakar should take this trade (UP or DOWN); false if SKIP.',
    },
    confidence: {
      type: Type.INTEGER,
      description: 'Confidence score from 50 to 96.',
    },
    suggestedExpiry: {
      type: Type.STRING,
      description: 'Recommended expiry such as 1m, 2m, or 5m.',
    },
    patternDetected: {
      type: Type.STRING,
      description: 'Key candlestick or institutional price action setup detected.',
    },
    shortVerdictEn: {
      type: Type.STRING,
      description: 'Ultra-short 5-8 word headline for the top bar (e.g. "Take UP trade — strong bullish engulfing").',
    },
    shortVerdictUr: {
      type: Type.STRING,
      description: 'Ultra-short Urdu command for the top bar (e.g. "ابھی اپ (UP) ٹریڈ لگائیں — سپورٹ سے مضبوط ریورسل").',
    },
    summaryEn: {
      type: Type.STRING,
      description: 'Concise 2-sentence institutional rationale.',
    },
    summaryUr: {
      type: Type.STRING,
      description: 'Concise 2-sentence natural Urdu explanation for Abubakar.',
    },
    experienceNote: {
      type: Type.STRING,
      description: '1 sentence explaining how session PROFIT/LOSS history shaped this call.',
    },
    riskWarning: {
      type: Type.STRING,
      description: 'Brief invalidation level or discipline note.',
    },
  },
  required: [
    'signal',
    'shouldTrade',
    'confidence',
    'suggestedExpiry',
    'patternDetected',
    'shortVerdictEn',
    'shortVerdictUr',
    'summaryEn',
    'summaryUr',
    'experienceNote',
    'riskWarning',
  ],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'AB Bot by Abubakar' });
  });

  app.get('/api/market/candles', async (req, res) => {
    const rawSymbol = String(req.query.symbol ?? 'EURUSDT').toUpperCase();
    const rawInterval = String(req.query.interval ?? '1m').toLowerCase();
    const rawLimit = Number(req.query.limit ?? 80);

    if (!ALLOWED_SYMBOLS.has(rawSymbol)) {
      res.status(400).json({ error: 'Unsupported market symbol.' });
      return;
    }
    if (!ALLOWED_INTERVALS.has(rawInterval)) {
      res.status(400).json({ error: 'Unsupported chart timeframe.' });
      return;
    }

    const limit = Number.isFinite(rawLimit)
      ? Math.min(120, Math.max(20, Math.floor(rawLimit)))
      : 80;

    const data = await fetchMarketCandles(rawSymbol, rawInterval, limit);
    res.json({
      symbol: rawSymbol,
      interval: rawInterval,
      source: data.source,
      candles: data.candles,
    });
  });

  app.post('/api/analyze', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const asset = typeof body.asset === 'string' ? body.asset.slice(0, 40) : 'EUR/USD';
    const timeframe = typeof body.timeframe === 'string' ? body.timeframe.slice(0, 12) : '1m';
    const sourceMode = body.sourceMode === 'quotex-vision' ? 'quotex-vision' : 'live-chart';

    const recentTrades = Array.isArray(body.recentTrades) ? body.recentTrades.slice(0, 12) : [];
    const historyContext =
      recentTrades.length > 0
        ? recentTrades
            .map(
              (t: Record<string, unknown>) =>
                `${String(t.asset ?? '')} ${String(t.direction ?? '')} -> ${String(t.outcome ?? '')} (${String(t.patternName ?? '')})`
            )
            .join('; ')
        : 'Fresh session — no prior trades yet.';

    const technicalSummary =
      body.technicalSummary && typeof body.technicalSummary === 'object'
        ? JSON.stringify(body.technicalSummary)
        : null;

    const recentCandles = Array.isArray(body.recentCandles)
      ? body.recentCandles.slice(-15)
      : [];

    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const imageMimeType = typeof body.imageMimeType === 'string' ? body.imageMimeType.trim() : '';

    if (imageBase64) {
      if (!ALLOWED_MIME_TYPES.has(imageMimeType)) {
        res.status(400).json({ error: 'Unsupported screenshot format. Use PNG, JPEG, or WebP.' });
        return;
      }
      if (imageBase64.length > MAX_IMAGE_BASE64_BYTES) {
        res.status(400).json({ error: 'Screenshot exceeds 6 MB limit.' });
        return;
      }
    }

    if (!imageBase64 && !technicalSummary && recentCandles.length === 0) {
      res.status(400).json({
        error: 'Provide either live chart data or a Quotex chart frame to scan.',
      });
      return;
    }

    const promptText = [
      `Scan this ${sourceMode === 'quotex-vision' ? 'live Quotex chart screen capture' : 'live candlestick chart'} for ${asset} (${timeframe}).`,
      `Tell Abubakar immediately: should he take this trade or skip it? If yes, UP (BUY/CALL) or DOWN (SELL/PUT)?`,
      ``,
      `SESSION WIN/LOSS EXPERIENCE MEMORY:`,
      historyContext,
      ``,
      technicalSummary ? `LIVE TECHNICAL TELEMETRY: ${technicalSummary}` : '',
      recentCandles.length > 0 ? `LAST 15 OHLCV CANDLES: ${JSON.stringify(recentCandles)}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (imageBase64) {
        parts.push({
          inlineData: {
            mimeType: imageMimeType,
            data: imageBase64,
          },
        });
      }
      parts.push({ text: promptText });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction: MASTER_TRADER_BRAIN,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: SIGNAL_SCHEMA,
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'AI returned an empty analysis response.' });
        return;
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const rawSig = String(parsed.signal ?? 'SKIP').toUpperCase();
      const normalizedSignal =
        rawSig === 'UP' || rawSig === 'BUY'
          ? 'UP'
          : rawSig === 'DOWN' || rawSig === 'SELL'
            ? 'DOWN'
            : 'SKIP';

      res.json({
        id: `sig-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: Date.now(),
        asset,
        timeframe,
        sourceMode,
        signal: normalizedSignal,
        shouldTrade: normalizedSignal !== 'SKIP' && Boolean(parsed.shouldTrade ?? true),
        confidence: Math.min(96, Math.max(50, Number(parsed.confidence) || 74)),
        suggestedExpiry: String(parsed.suggestedExpiry ?? timeframe),
        patternDetected: String(parsed.patternDetected ?? 'Price Action Setup'),
        shortVerdictEn: String(parsed.shortVerdictEn ?? ''),
        shortVerdictUr: String(parsed.shortVerdictUr ?? ''),
        summaryEn: String(parsed.summaryEn ?? ''),
        summaryUr: String(parsed.summaryUr ?? ''),
        experienceNote: String(parsed.experienceNote ?? ''),
        riskWarning: String(parsed.riskWarning ?? ''),
      });
    } catch (err: unknown) {
      const rawMessage =
        err instanceof Error ? err.message : 'Failed to analyze chart with Gemini AI.';
      let friendly = rawMessage;
      let statusCode = 502;

      try {
        const parsedErr = JSON.parse(rawMessage) as {
          error?: { code?: number; status?: string; message?: string };
        };
        const code = parsedErr?.error?.code;
        const status = parsedErr?.error?.status;
        if (code === 403 || status === 'PERMISSION_DENIED' || status === 'API_KEY_INVALID') {
          statusCode = 403;
          friendly =
            'Gemini AI needs a billing-enabled API key in Settings > Secrets. Add your Gemini API key there to activate live AI scanning.';
        } else if (code === 429 || status === 'RESOURCE_EXHAUSTED') {
          statusCode = 429;
          friendly =
            'Gemini API quota limit reached. Check your API key in Settings > Secrets or retry shortly.';
        } else if (parsedErr?.error?.message) {
          friendly = parsedErr.error.message;
        }
      } catch {
        if (rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
          statusCode = 403;
          friendly =
            'Gemini AI needs a billing-enabled API key in Settings > Secrets. Add your Gemini API key there to activate live AI scanning.';
        }
      }

      res.status(statusCode).json({ error: friendly });
    }
  });

  // Always return clean JSON for /api errors (e.g. 413 Payload Too Large or malformed JSON)
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message =
      status === 413
        ? 'Uploaded chart image is too large. Please try again — AB Bot will compress it automatically.'
        : err instanceof Error
          ? err.message
          : 'Unexpected API server error.';
    res.status(status).json({ error: message });
  });

  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const useStaticDist =
    fs.existsSync(distIndex) &&
    (process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start');

  if (!useStaticDist) {
    // In AI Studio dev middlewareMode, HMR/WS is disabled. Vite 8's default /@vite/client still attempts
    // a doomed :24678 WebSocket connection on Cloud Run, so serve a clean WebSocket-free CSS/HMR stub.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(distIndex);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AB Bot by Abubakar server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
