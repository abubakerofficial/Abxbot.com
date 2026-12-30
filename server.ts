import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { ALLOWED_SYMBOLS, getAssetBySymbol } from './src/data/assets.ts';
import type { Timeframe } from './src/types/trading.ts';
import { analyzeChartWithGemini } from './src/utils/aiBrain.ts';
import {
  getExnessBridgeTelemetry,
  ingestExnessCandles,
  ingestExnessTick,
  subscribeExnessTicks,
} from './src/utils/exnessBridge.ts';
import {
  ALLOWED_INTERVALS,
  fetchLiveZeroLagQuote,
  fetchMarketCandlesData,
  fetchServerMultiTimeframeBundle,
} from './src/utils/marketFeed.ts';
import {
  analyzeNewsTradeWithGoogleSearch,
  fetchLiveMarketIntelligence,
} from './src/utils/marketIntelligence.ts';
import { getBackendOtcRadarSnapshot, startBackgroundOtcRadarWorker } from './src/utils/pairRadar.ts';
import {
  getSharedOtcLearningSnapshot,
  recordSharedOtcOutcome,
} from './src/utils/serverOtcLearning.ts';
import {
  filterRadarItemsForRegion,
  isValidRegionParam,
  normalizeCountryToRegionCode,
} from './src/utils/regionFilter.ts';
import { detectRequestGeo, getHeaderCountryCode } from './src/utils/serverGeo.ts';
import { getCanonicalSyncSnapshot } from './src/utils/serverSync.ts';
import { execFile } from 'node:child_process';
import { lookup as dnsLookup } from 'node:dns/promises';
import { evaluateAnalystCouncil150 } from './src/utils/analystCouncil.ts';
import { isOtcSymbol } from './src/utils/pairRadar.ts';
import {
  isPrivateOrReservedIp,
  normalizeWebhookAmount,
  normalizeWebhookDuration,
  validateWebhookUrl,
} from './src/utils/otcWebhook.ts';
import otcTradeHandler from './api/otc-trade.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const audioAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const voiceClipCache = new Map<string, string>();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  startBackgroundOtcRadarWorker();

  const SERVER_APP_VERSION = 'v0.5.7';
  const SERVER_BOOT_BUILD_ID = `v057-${new Date().toISOString()}`;

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'AB Bot by Abubakar', version: SERVER_APP_VERSION });
  });

  app.get('/api/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json({ version: SERVER_APP_VERSION, buildId: SERVER_BOOT_BUILD_ID });
  });

  app.get('/api/geo', async (req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    const result = await detectRequestGeo(req);
    res.json(result);
  });

  app.get('/api/otc/self-correct', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
    res.json(getSharedOtcLearningSnapshot());
  });

  app.post('/api/otc/self-correct/outcome', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const outcome = String(body.outcome ?? '').toUpperCase();
    const symbol = String(body.symbol ?? '').trim().toUpperCase();
    if ((outcome !== 'PROFIT' && outcome !== 'LOSS' && outcome !== 'TIE') || !ALLOWED_SYMBOLS.has(symbol)) {
      res.status(400).json({ error: 'Invalid OTC learning payload.' });
      return;
    }
    const result = recordSharedOtcOutcome({
      outcome: outcome as 'PROFIT' | 'LOSS' | 'TIE',
      tradeId: typeof body.tradeId === 'string' ? body.tradeId : undefined,
      symbol,
      asset: typeof body.asset === 'string' ? body.asset : undefined,
      patternName: typeof body.patternName === 'string' ? body.patternName : undefined,
      direction: body.direction === 'DOWN' ? 'DOWN' : body.direction === 'UP' ? 'UP' : undefined,
      entryPrice: typeof body.entryPrice === 'number' ? body.entryPrice : undefined,
      exitPrice: typeof body.exitPrice === 'number' ? body.exitPrice : undefined,
      reasonCode: typeof body.reasonCode === 'string' ? body.reasonCode : undefined,
      lessonEn: typeof body.lessonEn === 'string' ? body.lessonEn : undefined,
      lessonUr: typeof body.lessonUr === 'string' ? body.lessonUr : undefined,
      recordedAt: typeof body.recordedAt === 'number' ? body.recordedAt : undefined,
    });
    res.json({ ok: true, ...result });
  });

  app.all('/api/otc-trade', async (req, res) => {
    await otcTradeHandler(
      {
        method: req.method,
        body: req.body,
        headers: req.headers as Record<string, string | string[] | undefined>,
      },
      res
    );
  });

  app.all('/api/otc_trade', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
    const apiKeyHeader = req.headers['x-api-key'];
    const apiKey = Array.isArray(apiKeyHeader)
      ? String(apiKeyHeader[0] ?? '')
      : typeof apiKeyHeader === 'string'
        ? apiKeyHeader
        : '';
    const envelope = JSON.stringify({
      method: req.method,
      headers: apiKey ? { 'x-api-key': apiKey } : {},
      body:
        req.method === 'POST'
          ? typeof req.body === 'string'
            ? req.body
            : JSON.stringify(req.body ?? {})
          : '',
    });
    const pyScript = [
      'import importlib.util, json, sys',
      'spec = importlib.util.spec_from_file_location("otc_trade", sys.argv[1])',
      'mod = importlib.util.module_from_spec(spec)',
      'spec.loader.exec_module(mod)',
      'env = json.loads(sys.stdin.read())',
      'raw = env.get("body", "").encode("utf-8") if env.get("body") else b""',
      'code, payload = mod.process_otc_trade_request(env.get("method", "GET"), env.get("headers", {}), raw)',
      'print(json.dumps({"status": code, "payload": payload}))',
    ].join('\n');
    const scriptPath = path.join(__dirname, 'api', 'otc_trade.py');
    const child = execFile(
      'python3',
      ['-c', pyScript, scriptPath],
      { timeout: 5000, maxBuffer: 64 * 1024, env: process.env },
      (err, stdout) => {
        if (err) {
          res.status(502).json({ ok: false, error: 'Python OTC handler error.' });
          return;
        }
        try {
          const lines = stdout.trim().split('\n');
          const result = JSON.parse(lines[lines.length - 1] || '{}') as {
            status?: number;
            payload?: unknown;
          };
          res.status(typeof result.status === 'number' ? result.status : 502).json(
            result.payload ?? { ok: false, error: 'Invalid Python response.' }
          );
        } catch {
          res.status(502).json({ ok: false, error: 'Failed to parse Python OTC response.' });
        }
      }
    );
    child.stdin?.end(envelope);
  });

  app.post('/api/otc/webhook-dispatch', async (req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const targetUrl = typeof body.targetUrl === 'string' ? body.targetUrl.trim() : '';
    const check = validateWebhookUrl(targetUrl);
    if (!check.valid || !check.normalized) {
      res.status(400).json({ ok: false, error: check.error || 'Invalid webhook URL.' });
      return;
    }

    const rawPayload = body.payload;
    if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
      res.status(400).json({ ok: false, error: 'Invalid webhook payload.' });
      return;
    }
    const p = rawPayload as Record<string, unknown>;
    let sanitizedPayload: Record<string, unknown>;

    if (p.type === 'PING' && Object.keys(p).length === 1) {
      sanitizedPayload = { type: 'PING' };
    } else if (
      p.source === 'AB_Bot' &&
      p.mode === 'QUOTEX_OTC_DEMO' &&
      typeof p.pair === 'string' &&
      p.pair.trim().length >= 3 &&
      p.pair.trim().length <= 40 &&
      (p.action === 'CALL' || p.action === 'PUT') &&
      typeof p.timestamp === 'string' &&
      p.timestamp.trim().length > 0 &&
      p.timestamp.trim().length <= 64
    ) {
      const rawConf = Number(p.confidence);
      const confidence = Number.isFinite(rawConf) ? Math.max(0, Math.min(100, Math.round(rawConf))) : 0;
      sanitizedPayload = {
        source: 'AB_Bot',
        mode: 'QUOTEX_OTC_DEMO',
        pair: p.pair.trim(),
        action: p.action,
        amount: normalizeWebhookAmount(p.amount),
        duration: normalizeWebhookDuration(p.duration),
        confidence,
        timestamp: p.timestamp.trim(),
      };
    } else {
      res.status(400).json({ ok: false, error: 'Unsupported webhook payload format.' });
      return;
    }

    try {
      const parsedUrl = new URL(check.normalized);
      const resolved = await dnsLookup(parsedUrl.hostname, { all: true });
      if (!resolved.length || resolved.some((entry) => isPrivateOrReservedIp(entry.address))) {
        res.status(400).json({ ok: false, error: 'Webhook host resolves to a restricted network address.' });
        return;
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': 'AB-Bot-OTC-Webhook-Demo/1.0',
      };
      if (typeof body.apiKey === 'string') {
        const trimmedKey = body.apiKey.trim();
        if (trimmedKey.length > 0 && trimmedKey.length <= 256 && !/[\r\n]/.test(trimmedKey)) {
          headers['x-api-key'] = trimmedKey;
        }
      }

      const upstream = await fetch(check.normalized, {
        method: 'POST',
        headers,
        body: JSON.stringify(sanitizedPayload),
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
      });

      if (!upstream.ok) {
        res.status(502).json({
          ok: false,
          status: upstream.status,
          error: `Backend returned HTTP ${upstream.status}`,
        });
        return;
      }
      res.json({ ok: true, status: upstream.status });
    } catch (err) {
      const isTimeout =
        err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      res.status(isTimeout ? 504 : 502).json({
        ok: false,
        error: isTimeout
          ? 'Backend request timed out (server may be asleep).'
          : 'Could not reach webhook backend.',
      });
    }
  });

  app.get('/api/market/sync', async (req, res) => {
    const rawSymbol = String(req.query.symbol ?? 'EURUSD_OTC').toUpperCase();
    const rawTf = String(req.query.timeframe ?? '1m').toLowerCase();
    const rawExpiry = Number(req.query.expiry ?? 60);
    const rawFilter = String(req.query.marketFilter ?? '').toLowerCase();
    const otcOnly = String(req.query.otcOnly ?? '0') === '1';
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

    const rawRegion = String(req.query.region ?? '').trim().toUpperCase();
    const regionCode =
      isValidRegionParam(rawRegion)
        ? normalizeCountryToRegionCode(rawRegion)
        : normalizeCountryToRegionCode(getHeaderCountryCode(req));

    const snapshot = await getCanonicalSyncSnapshot(rawSymbol, tf, expiry, marketFilter);
    const isOtcPair = marketFilter === 'otc' || isOtcSymbol(rawSymbol);
    const snapCandles = Array.isArray(snapshot.candles) ? snapshot.candles : [];
    const lastPrice =
      typeof snapshot.currentPrice === 'number' && snapshot.currentPrice > 0
        ? snapshot.currentPrice
        : snapCandles[snapCandles.length - 1]?.close ?? 0;
    const council150 = evaluateAnalystCouncil150({
      symbol: rawSymbol,
      timeframe: tf,
      expirySeconds: expiry,
      livePattern: snapshot.livePattern ?? null,
      candles: snapCandles,
      currentPrice: lastPrice,
      nowMs: Date.now(),
      isOtcMode: isOtcPair,
      marketIntelligence: isOtcPair ? null : snapshot.marketIntelligence ?? null,
      multiHorizon: null,
    });
    if (marketFilter === 'forex' && regionCode !== 'GLOBAL') {
      const filteredRadar = filterRadarItemsForRegion(snapshot.radarItems, regionCode);
      res.json({
        ...snapshot,
        council150,
        radarItems: filteredRadar,
        radarForexCount: filteredRadar.length,
        regionCode,
      });
      return;
    }
    res.json({ ...snapshot, council150, regionCode });
  });

  app.get('/api/market/candles', async (req, res) => {
    const rawSymbol = String(req.query.symbol ?? 'EURUSDT').toUpperCase();
    const rawInterval = String(req.query.interval ?? '1m').toLowerCase();
    const rawLimit = Number(req.query.limit ?? 220);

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
    res.json({
      symbol: rawSymbol,
      interval: rawInterval,
      source: data.source,
      candles: data.candles,
    });
  });

  app.get('/api/market/tick', async (req, res) => {
    const rawSymbol = String(req.query.symbol ?? 'EURUSDT').toUpperCase();
    if (!ALLOWED_SYMBOLS.has(rawSymbol)) {
      res.status(400).json({ error: 'Unsupported market symbol.' });
      return;
    }
    const tick = await fetchLiveZeroLagQuote(rawSymbol);
    res.json(tick);
  });

  app.get('/api/market/exness-bridge', (req, res) => {
    const rawSymbol = req.query.symbol ? String(req.query.symbol).toUpperCase() : undefined;
    res.json(getExnessBridgeTelemetry(rawSymbol));
  });

  app.post('/api/market/exness-bridge', (req, res) => {
    const requiredToken = process.env.EXNESS_BRIDGE_TOKEN?.trim();
    if (requiredToken) {
      const auth = String(req.headers.authorization ?? '');
      const provided = auth.replace(/^Bearer\s+/i, '').trim();
      if (!provided || provided !== requiredToken) {
        res.status(401).json({ error: 'Unauthorized Exness bridge token.' });
        return;
      }
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    let ingestedTicks = 0;
    let ingestedCandles = 0;
    if (Array.isArray(body.ticks)) {
      for (const item of body.ticks.slice(0, 60)) {
        if (item && typeof item === 'object' && ingestExnessTick(item as Record<string, unknown>)) {
          ingestedTicks++;
        }
      }
    } else if (body.bid && body.ask && (body.symbol || body.exnessSymbol || body.exness_symbol)) {
      if (ingestExnessTick(body as Record<string, unknown>)) ingestedTicks++;
    }
    if (body.candles && typeof body.candles === 'object') {
      const cObj = body.candles as { symbol?: string; interval?: string; bars?: unknown[] };
      if (cObj.symbol && cObj.interval && Array.isArray(cObj.bars)) {
        ingestedCandles = ingestExnessCandles(cObj.symbol, cObj.interval, cObj.bars);
      }
    }
    res.json({ ok: true, ingestedTicks, ingestedCandles });
  });

  app.get('/api/market/stream', (req, res) => {
    const rawSymbol = String(req.query.symbol ?? 'EURUSDT').toUpperCase();
    if (!ALLOWED_SYMBOLS.has(rawSymbol)) {
      res.status(400).json({ error: 'Unsupported market symbol.' });
      return;
    }
    const asset = getAssetBySymbol(rawSymbol);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    let closed = false;
    let inFlight = false;
    let lastClosedSentAt = 0;
    let lastExnessPushAt = 0;

    // Immediate zero-polling push when Exness MT5 tick arrives
    const unsubscribeExness = subscribeExnessTicks(rawSymbol, (tick) => {
      if (closed) return;
      lastExnessPushAt = Date.now();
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
    });

    const pushTick = async () => {
      if (closed || inFlight) return;
      // Skip fallback poll while Exness MT5 bridge is actively streaming ticks
      if (Date.now() - lastExnessPushAt < 1500) return;
      inFlight = true;
      try {
        const quote = await fetchLiveZeroLagQuote(rawSymbol);
        if (closed) return;
        if (!quote.marketStatus.isOpen) {
          const now = Date.now();
          if (now - lastClosedSentAt < 1800) return;
          lastClosedSentAt = now;
        }
        res.write(`data: ${JSON.stringify(quote)}\n\n`);
      } catch {
        // ignore transient upstream hiccup
      } finally {
        inFlight = false;
      }
    };

    void pushTick();
    const timer = setInterval(() => {
      void pushTick();
    }, 75);

    req.on('close', () => {
      closed = true;
      unsubscribeExness();
      clearInterval(timer);
      res.end();
    });
  });

  app.get('/api/market/otc-radar', async (req, res) => {
    const rawTf = String(req.query.timeframe ?? '1m').toLowerCase();
    const tf: Timeframe = ALLOWED_INTERVALS.has(rawTf) ? (rawTf as Timeframe) : '1m';
    const rawExpiry = Number(req.query.expiry ?? 60);
    const expiry = Number.isFinite(rawExpiry) ? Math.min(86400, Math.max(5, Math.floor(rawExpiry))) : 60;
    const rawFilter = String(req.query.marketFilter ?? '').toLowerCase();
    const otcOnly = String(req.query.otcOnly ?? '0') === '1';
    const marketFilter =
      rawFilter === 'forex' || rawFilter === 'otc' || rawFilter === 'all'
        ? rawFilter
        : otcOnly
          ? 'otc'
          : 'all';

    const rawRegion = String(req.query.region ?? '').trim().toUpperCase();
    const regionCode =
      isValidRegionParam(rawRegion)
        ? normalizeCountryToRegionCode(rawRegion)
        : normalizeCountryToRegionCode(getHeaderCountryCode(req));

    const snapshot = await getBackendOtcRadarSnapshot(tf, expiry, marketFilter);
    if (marketFilter === 'forex' && regionCode !== 'GLOBAL') {
      const filteredItems = filterRadarItemsForRegion(snapshot.items, regionCode);
      res.json({
        ...snapshot,
        items: filteredItems,
        forexCount: filteredItems.length,
        regionCode,
      });
      return;
    }
    res.json({ ...snapshot, regionCode });
  });

  app.get('/api/market/mtf', async (req, res) => {
    const rawSymbol = String(req.query.symbol ?? 'EURUSDT').toUpperCase();
    if (!ALLOWED_SYMBOLS.has(rawSymbol)) {
      res.status(400).json({ error: 'Unsupported market symbol.' });
      return;
    }
    const bundle = await fetchServerMultiTimeframeBundle(rawSymbol);
    res.json({ symbol: rawSymbol, bundle });
  });

  app.get('/api/market/intelligence', async (req, res) => {
    const rawSymbol = String(req.query.symbol ?? 'EURUSDT').toUpperCase();
    if (!ALLOWED_SYMBOLS.has(rawSymbol)) {
      res.status(400).json({ error: 'Unsupported market symbol.' });
      return;
    }
    const report = await fetchLiveMarketIntelligence(rawSymbol);
    res.json(report);
  });

  app.post('/api/news/analyze-trade', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawSymbol = String(body.symbol ?? 'EURUSDT').toUpperCase();
      if (!ALLOWED_SYMBOLS.has(rawSymbol)) {
        res.status(400).json({ error: 'Unsupported market symbol.' });
        return;
      }
      const timeframe = String(body.timeframe ?? '15m').slice(0, 8);
      const currentPrice = Number(body.currentPrice);
      const stopLoss = body.stopLoss !== undefined && body.stopLoss !== null ? Number(body.stopLoss) : null;
      const takeProfit1 = body.takeProfit1 !== undefined && body.takeProfit1 !== null ? Number(body.takeProfit1) : null;
      const takeProfit2 = body.takeProfit2 !== undefined && body.takeProfit2 !== null ? Number(body.takeProfit2) : null;
      const technicalSummary = typeof body.technicalSummary === 'string' ? body.technicalSummary.slice(0, 260) : undefined;

      const result = await analyzeNewsTradeWithGoogleSearch({
        symbol: rawSymbol,
        timeframe,
        currentPrice: Number.isFinite(currentPrice) && currentPrice > 0 ? currentPrice : getAssetBySymbol(rawSymbol).basePrice,
        stopLoss: stopLoss !== null && Number.isFinite(stopLoss) && stopLoss > 0 ? stopLoss : null,
        takeProfit1: takeProfit1 !== null && Number.isFinite(takeProfit1) && takeProfit1 > 0 ? takeProfit1 : null,
        takeProfit2: takeProfit2 !== null && Number.isFinite(takeProfit2) && takeProfit2 > 0 ? takeProfit2 : null,
        technicalSummary,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'News trade analysis failed.' });
    }
  });

  const maleTtsModels = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] as const;
  const maleTtsCooldownUntil = new Map<string, number>();

  app.post('/api/voice', async (req, res) => {
    const rawText =
      req.body && typeof req.body === 'object' && typeof (req.body as { text?: unknown }).text === 'string'
        ? (req.body as { text: string }).text.trim()
        : '';
    if (!rawText || rawText.length > 260) {
      res.status(400).json({ available: false, error: 'Invalid voice phrase.' });
      return;
    }
    if (!audioAi) {
      res.json({ available: false, reason: 'missing_key' });
      return;
    }
    const cacheKey = `male:${rawText.toLowerCase()}`;
    const cached = voiceClipCache.get(cacheKey);
    if (cached) {
      res.json({ available: true, mimeType: 'audio/wav', voice: 'Charon', audioBase64: cached });
      return;
    }
    for (const model of maleTtsModels) {
      if (Date.now() < (maleTtsCooldownUntil.get(model) ?? 0)) continue;
      try {
        const ttsPromise = audioAi.interactions.create({
          model,
          input: [
            {
              type: 'text',
              text: rawText,
              annotations: [
                {
                  type: 'speech_metadata',
                  style:
                    'Confident, crisp, clear young adult man (age 24-28) male trading analyst — natural warm energetic young male voice, smooth studio broadcast clarity, sharp precision, never female, never elderly, never robotic',
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [
              {
                language: 'en-US',
                voice: 'Charon',
              },
            ],
          },
          store: false,
        });
        const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000));
        const interaction = await Promise.race([ttsPromise, timeoutPromise]);
        const data = interaction?.output_audio?.data;
        if (data) {
          if (voiceClipCache.size >= 60) {
            const oldest = voiceClipCache.keys().next().value;
            if (oldest) voiceClipCache.delete(oldest);
          }
          voiceClipCache.set(cacheKey, data);
          res.json({ available: true, mimeType: 'audio/wav', voice: 'Charon', model, audioBase64: data });
          return;
        }
        maleTtsCooldownUntil.set(model, Date.now() + 10_000);
      } catch (err) {
        const msg = String((err as { message?: unknown })?.message ?? '');
        const status = (err as { status?: number })?.status;
        if (status === 429 || /rate limit|quota/i.test(msg)) {
          maleTtsCooldownUntil.set(model, Date.now() + 120_000);
        } else {
          maleTtsCooldownUntil.set(model, Date.now() + 15_000);
        }
      }
    }
    res.json({ available: false });
  });

  app.post('/api/analyze', async (req, res) => {
    const result = await analyzeChartWithGemini(
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {}
    );
    res.status(result.status).json(result.payload);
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
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'version.json' ||
            base === 'manifest.webmanifest'
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
            res.setHeader('CDN-Cache-Control', 'no-store');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
            if (base === 'sw.js') {
              res.setHeader('Service-Worker-Allowed', '/');
            }
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
      res.setHeader('CDN-Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(distIndex);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AB Bot by Abubakar server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
