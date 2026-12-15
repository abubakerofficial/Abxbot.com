import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { TRADING_BOOKS } from '../data/tradingBooks.ts';

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BASE64_BYTES = 6 * 1024 * 1024;

export const MASTER_TRADER_BRAIN = [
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

export const SIGNAL_SCHEMA = {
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

export async function analyzeChartWithGemini(
  rawBody: Record<string, unknown> | null | undefined
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      status: 503,
      payload: {
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in AI Studio Secrets or Vercel Environment Variables.',
      },
    };
  }

  const body = rawBody ?? {};
  const asset = typeof body.asset === 'string' ? body.asset.slice(0, 40) : 'EUR/USD';
  const timeframe = typeof body.timeframe === 'string' ? body.timeframe.slice(0, 12) : '1m';
  const selectedExpiry =
    typeof body.selectedExpiry === 'string' && body.selectedExpiry.trim()
      ? body.selectedExpiry.trim().slice(0, 12)
      : timeframe;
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
      return {
        status: 400,
        payload: { error: 'Unsupported screenshot format. Use PNG, JPEG, or WebP.' },
      };
    }
    if (imageBase64.length > MAX_IMAGE_BASE64_BYTES) {
      return {
        status: 400,
        payload: { error: 'Screenshot exceeds 6 MB limit.' },
      };
    }
  }

  if (!imageBase64 && !technicalSummary && recentCandles.length === 0) {
    return {
      status: 400,
      payload: {
        error: 'Provide either live chart data or a Quotex chart frame to scan.',
      },
    };
  }

  const promptText = [
    `Scan this ${sourceMode === 'quotex-vision' ? 'live Quotex chart screen capture' : 'live candlestick chart'} for ${asset} (Chart: ${timeframe}, TARGET TRADE EXPIRY: ${selectedExpiry}).`,
    `Predict specifically whether the market will close UP (BUY/CALL) or DOWN (SELL/PUT) over the NEXT ${selectedExpiry}, or SKIP if no clean A+ confirmation exists. Set suggestedExpiry to "${selectedExpiry}".`,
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
      return { status: 502, payload: { error: 'AI returned an empty analysis response.' } };
    }

    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const rawSig = String(parsed.signal ?? 'SKIP').toUpperCase();
    const normalizedSignal =
      rawSig === 'UP' || rawSig === 'BUY'
        ? 'UP'
        : rawSig === 'DOWN' || rawSig === 'SELL'
          ? 'DOWN'
          : 'SKIP';

    return {
      status: 200,
      payload: {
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
      },
    };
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
      if (code === 403 || code === 400 || status === 'PERMISSION_DENIED' || status === 'API_KEY_INVALID') {
        statusCode = 403;
        friendly =
          'Gemini API key rejected (HTTP 403). Add a valid AIza... GEMINI_API_KEY in AI Studio Secrets or Vercel Environment Variables.';
      } else if (code === 429 || status === 'RESOURCE_EXHAUSTED') {
        statusCode = 429;
        friendly =
          'Gemini API quota limit reached. Check your API key or retry shortly.';
      } else if (parsedErr?.error?.message) {
        friendly = parsedErr.error.message;
      }
    } catch {
      if (rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
        statusCode = 403;
        friendly =
          'Gemini API key rejected (HTTP 403). Add a valid AIza... GEMINI_API_KEY in AI Studio Secrets or Vercel Environment Variables.';
      }
    }

    return { status: statusCode, payload: { error: friendly } };
  }
}
