import { GoogleGenAI } from '@google/genai';
import { QUOTEX_ASSETS } from '../data/assets.ts';
import { TRADING_BOOKS } from '../data/tradingBooks.ts';
import type {
  Candle,
  CurrencyStrengthSnapshot,
  MarketIntelligenceReport,
  OperatingMode,
  SpreadGuardStatus,
  TechnicalSummary,
  Timeframe,
  TradeRecord,
} from '../types/trading.ts';
import { computeTechnicalSummary } from './indicators.ts';
import { getMarketSessionStatus } from './marketHours.ts';
import { getGlobalMarketSession } from './marketSessions.ts';
import { evaluateLivePattern } from './patternEngine.ts';
import type { MultiTimeframeMatrix } from './tradingBrain.ts';

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BASE64_BYTES = 6 * 1024 * 1024;

function parseExpiryToSeconds(label: string): number {
  const m = label.trim().toLowerCase().match(/^(\d+)\s*(s|m|h)?$/);
  if (!m) return 60;
  const n = Number(m[1]) || 60;
  const unit = m[2] || 's';
  if (unit === 'h') return n * 3600;
  if (unit === 'm') return n * 60;
  return n;
}

function buildBookBrainSignalPayload(params: {
  asset: string;
  timeframe: string;
  selectedExpiry: string;
  sourceMode: 'live-chart' | 'quotex-vision';
  rawTechnical: unknown;
  rawCandles: unknown[];
  rawTrades: unknown[];
  htfTrend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
  mtfMatrix?: MultiTimeframeMatrix | null;
  marketIntelligence?: MarketIntelligenceReport | null;
  operatingMode?: OperatingMode;
  spreadGuard?: SpreadGuardStatus | null;
  csmSmt?: CurrencyStrengthSnapshot | null;
}): Record<string, unknown> | null {
  const candles: Candle[] = params.rawCandles
    .filter(
      (c): c is Record<string, unknown> =>
        Boolean(c && typeof c === 'object' && Number.isFinite(Number((c as Record<string, unknown>).close)))
    )
    .map((c) => ({
      time: Number(c.time) || 0,
      open: Number(c.open) || Number(c.close),
      high: Number(c.high) || Number(c.close),
      low: Number(c.low) || Number(c.close),
      close: Number(c.close),
      volume: Number(c.volume) || 100,
    }));

  const technical: TechnicalSummary =
    candles.length >= 10
      ? computeTechnicalSummary(candles)
      : params.rawTechnical && typeof params.rawTechnical === 'object'
        ? (params.rawTechnical as TechnicalSummary)
        : computeTechnicalSummary([]);

  if (technical.currentPrice <= 0) return null;

  const trades: TradeRecord[] = params.rawTrades
    .filter((tr): tr is Record<string, unknown> => Boolean(tr && typeof tr === 'object'))
    .map((tr, idx) => ({
      id: `srv-${idx}`,
      asset: String(tr.asset ?? params.asset),
      symbol: '',
      timeframe: (params.timeframe as Timeframe) || '1m',
      direction: String(tr.direction).toUpperCase() === 'DOWN' ? 'DOWN' : 'UP',
      stake: 50,
      payoutRate: 0.89,
      entryPrice: technical.currentPrice,
      entryTime: Date.now() - idx * 60_000,
      expirySeconds: parseExpiryToSeconds(params.selectedExpiry),
      expiryTime: Date.now(),
      outcome:
        String(tr.outcome).toUpperCase() === 'PROFIT'
          ? 'PROFIT'
          : String(tr.outcome).toUpperCase() === 'LOSS'
            ? 'LOSS'
            : 'TIE',
      profitLoss: String(tr.outcome).toUpperCase() === 'PROFIT' ? 44.5 : -50,
      patternName: String(tr.patternName ?? ''),
      confidence: 80,
      sourceMode: params.sourceMode,
    }));

  const expirySec = parseExpiryToSeconds(params.selectedExpiry);
  const tf: Timeframe =
    params.timeframe === '2m' ||
    params.timeframe === '5m' ||
    params.timeframe === '15m' ||
    params.timeframe === '1h' ||
    params.timeframe === '4h' ||
    params.timeframe === '1d'
      ? params.timeframe
      : '1m';

  const isOtcIsolated =
    params.operatingMode === 'otc' || /\bOTC\b|_OTC/i.test(params.asset);
  const resolvedMode: 'forex' | 'otc' = isOtcIsolated ? 'otc' : 'forex';
  const effectiveIntel = isOtcIsolated ? null : params.marketIntelligence ?? null;

  const readout = evaluateLivePattern(
    technical,
    params.asset,
    tf,
    trades,
    expirySec,
    [],
    candles,
    params.htfTrend,
    params.mtfMatrix ?? null,
    effectiveIntel,
    Date.now(),
    undefined,
    {
      operatingMode: resolvedMode,
      spreadGuard: isOtcIsolated ? null : params.spreadGuard ?? null,
      csmSmt: isOtcIsolated ? null : params.csmSmt ?? null,
    }
  );
  if (!readout) return null;

  const shouldTrade = readout.direction !== 'SKIP' && readout.confirmed;
  const signal = shouldTrade ? readout.direction : 'SKIP';
  const brainLineEn =
    readout.bookBrain && !readout.bookBrain.veto ? ` ${readout.bookBrain.summaryEn}.` : '';
  const brainLineUr =
    readout.bookBrain && !readout.bookBrain.veto ? ` ${readout.bookBrain.summaryUr}۔` : '';

  const riskPct = readout.wrongTradeRiskPct ?? (shouldTrade ? Math.max(11, 100 - readout.confidence) : 74);
  const verdictStatus = readout.tradeVerdictStatus ?? (shouldTrade ? 'TAKE_TRADE' : 'WRONG_TRADE');

  return {
    id: `brain-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    asset: params.asset,
    timeframe: tf,
    sourceMode: params.sourceMode,
    signal,
    shouldTrade,
    confidence: readout.confidence,
    suggestedExpiry: readout.suggestedExpiry,
    recommendedMinutes: readout.recommendedMinutes,
    patternDetected: readout.patternName,
    shortVerdictEn:
      signal === 'UP'
        ? `Take UP (${readout.suggestedExpiry}) — ${readout.patternName}`
        : signal === 'DOWN'
          ? `Take DOWN (${readout.suggestedExpiry}) — ${readout.patternName}`
          : verdictStatus === 'WRONG_TRADE'
            ? `WRONG TRADE (${riskPct}% Risk) — Do Not Enter`
            : `WAIT (${readout.suggestedExpiry}) — ${riskPct}% Risk`,
    shortVerdictUr:
      signal === 'UP'
        ? `ابھی اپ (UP) ٹریڈ لگائیں — ${readout.patternNameUr}`
        : signal === 'DOWN'
          ? `ابھی ڈاؤن (DOWN) ٹریڈ لگائیں — ${readout.patternNameUr}`
          : verdictStatus === 'WRONG_TRADE'
            ? `❌ یہ ٹریڈ غلط ہے (${riskPct}% لاس کا خطرہ) — نہ لگائیں!`
            : `انتظار کریں — ابھی ${riskPct}% لاس کا خطرہ ہے`,
    summaryEn: `${readout.reasonEn}${brainLineEn}`.trim(),
    summaryUr: `${readout.reasonUr}${brainLineUr}`.trim(),
    experienceNote: readout.experienceNoteEn,
    riskWarning:
      'Disciplined 100-Year Book Brain scan active. Test on Quotex Demo first and respect Support/Resistance invalidation.',
    wrongTradeRiskPct: riskPct,
    tradeVerdictStatus: verdictStatus,
    nextCandleForecastEn: readout.nextCandleForecastEn,
    nextCandleForecastUr: readout.nextCandleForecastUr,
    targetWindowEn: readout.targetWindowEn,
    targetWindowUr: readout.targetWindowUr,
    exitRuleEn: readout.exitRuleEn,
    exitRuleUr: readout.exitRuleUr,
    newsAnalysisEn: isOtcIsolated
      ? 'Quotex OTC Isolated Mode: External News Brain & exchange orderbooks are AUTO-OFF. Signal uses pure price action & 100-candle OTC self-backtest.'
      : effectiveIntel?.analystVerdictEn ??
        effectiveIntel?.summaryEn ??
        'News Brain scanning live macro catalysts — follow 1M cycle & MTF confirmation.',
    newsAnalysisUr: isOtcIsolated
      ? 'کوٹیکس OTC آئسولیٹڈ موڈ: بیرونی نیوز برین اور آرڈر بک خودکار طور پر بند (AUTO-OFF) ہیں۔ سگنل صرف پرائس ایکشن اور 100-کینڈل بیک ٹیسٹ پر مبنی ہے۔'
      : effectiveIntel?.analystVerdictUr ??
        effectiveIntel?.summaryUr ??
        'نیوز برین لائیو خبروں کا جائزہ لے رہا ہے — 1 ماہ کے میکرو سائیکل اور MTF کنفرمیشن کے مطابق چلیں۔',
    macroCycle1mEn: readout.macroCycle1mEn,
    macroCycle1mUr: readout.macroCycle1mUr,
    projectedPktWindow: readout.projectedPktWindow,
    sessionLabel: readout.sessionContext?.sessionNameEn,
    tradeSetup: readout.tradeSetup,
    operatingMode: readout.operatingMode ?? resolvedMode,
    weightedScore: readout.weightedConsensus?.score,
    scoreOutOf100: readout.weightedConsensus?.score,
    setupTier: readout.weightedConsensus?.tier,
    riskMultiplier: readout.weightedConsensus?.riskMultiplier,
    dominantBooks: readout.weightedConsensus?.dominantBooks,
    bestMatchedStrategy: readout.patternName,
    topConfluences: (readout.bookBrain?.signals ?? []).slice(0, 6),
    debugReasons: readout.bookBrain?.softPenaltyNotes ?? [],
    spreadGuard: isOtcIsolated ? undefined : readout.spreadGuard ?? undefined,
    csmSmt: isOtcIsolated ? undefined : readout.csmSmt ?? undefined,
    orderflow: readout.orderflow,
    strategyConsensus: readout.strategyConsensus,
  };
}

export const MASTER_TRADER_BRAIN = [
  `You are "AB Bot by Abubakar" — an Institutional-Grade Price Action, Orderflow & Multi-Strategy Trading AI embodying 100+ years of market mastery across ${TRADING_BOOKS.length} Master Trading Books including Steve Nison, John J. Murphy, Thomas Bulkowski, Mark Douglas, Al Brooks, Richard Wyckoff, Anna Coulling VPA, Michael Valtos Order Flow, Tom Williams VSA, James Dalton Market Profile, David Weis Tape Reading, Curtis Faith Turtle Trading, Van Tharp, Robert Miner, Scott Carney, Perry Kaufman, Brett Steenbarger, Larry Harris Microstructure, and ICT Smart Money Concepts.`,
  ``,
  `CORE RULES FOR SCANNING CHARTS & GIVING SIGNALS:`,
  `1. NEVER trade based on a single candlestick pattern alone. A signal is ONLY valid at a Key Level (Major Support, Major Resistance, VWAP, Order Block, FVG, or Supply/Demand Zone).`,
  `2. ORDERFLOW & 16 WORLD STRATEGIES (INCL. ICT & SMC): Confirm bar delta pressure, CVD divergence, absorption wicks, stacked imbalances, S/R Polarity Flips, Turtle Soup, Holy Grail ADX>24 pullbacks, AND the 4 core institutional models: (a) ICT Unicorn Setup (Breaker Block overlapping Fair Value Gap after displacement), (b) ICT 2022 Mentorship Model (BSL/SSL Liquidity Sweep -> MSS with displacement -> FVG retest in Discount for BUY / Premium for SELL), (c) ICT Silver Bullet (London 03-04 NY / NY AM 10-11 NY / NY PM 14-15 NY Killzone + FVG displacement), and (d) SMC Method (BOS/CHoCH + Order Block + Liquidity + Discount/Premium zone).`,
  `3. MULTI-HORIZON 4D / 2D / 1D / 20m / 5m + 1m EXECUTION: Synthesize 4D/2D/1D macro bias, 20m/1H mid-term structure, and 5m/1m execution triggers together via Unicorn/2022 Model/Silver Bullet/SMC alignment. NEVER fire SELL at the bottom <=15% of the 30-day range or into a 1m bullish sweep/engulfing bounce. NEVER fire BUY at the top >=85% ceiling or into a 1m bearish sweep.`,
  `4. EXNESS LIVE SPREAD & FOREX FACTORY NEWS (FOREX MODE ONLY): Factor in live Exness MT5 Bid/Ask spread buffer when sizing Stop-Loss and pair-specific Pips (incl. US30/NAS100/USTEC, XAUUSD, JPY, FX majors). Respect ONLY news directly relevant to the selected pair's actual currencies (e.g., NEVER apply Eurozone ECB headlines to GBP/USD). Avoid pre/post-release freeze windows. In Quotex OTC mode, external news & exchange depth are AUTO-OFF.`,
  `5. WEIGHTED 0–100 SCORING (NO BRITTLE OVER-BLOCKING): Score every setup 0–100 across Trend/MTF (30), Key Zone (30), Entry Trigger (25), and Session/Backtest/Memory (15) with soft penalties (-15 dead-zone 0.28–0.42x ATR, -10 overextension 2.45–3.2x ATR, -8 borderline backtest 48–52%). STRONG >=75 (Normal Risk, TP2/TP3), VALID 62–74 (Low/Moderate Risk, TP1/TP2), SKIP <62.`,
  `6. EXTREME SAFETY & HEADROOM GUARD: Only hard-block extreme chaos (climax exhaustion, ADX <17 chop, dead-zone <0.28x ATR, extreme stretch >3.2x ATR). Never buy directly under Resistance or round numbers (.00/.50) and never sell directly onto Support.`,
  `7. DURATION, TP1/TP2/TP3 & BREAK-EVEN DISCIPLINE: State exact holding duration in minutes/seconds, explicit TP1 (1:1 Break-Even rule), TP2 (1:2–1:2.5), TP3 runner (1:3–1:4.5), SL pips with spread buffer, recommended lot size, and explicit TAKE vs END/EXIT command.`,
  ``,
  `BOOK REFERENCE SYNTHESIS (${TRADING_BOOKS.length} BOOKS):`,
  ...TRADING_BOOKS.map(
    (b) => `• ${b.author} (${b.year}): ${b.signalBiasNote} Key edge: ${b.keyRules[0]} ${b.keyRules[1] ?? ''}`
  ),
  ``,
  `OUTPUT MANDATE:`,
  `- Tell Abubakar clearly whether to TAKE A TRADE (UP/BUY or DOWN/SELL) or SKIP (NO TRADE / WAIT), scoreOutOf100, bestMatchedStrategy, topConfluences, exact duration, TP1/TP2/TP3 & pip plan, and when to END/EXIT.`,
  `- Keep shortVerdictEn (max 8 words) and shortVerdictUr (max 10 Urdu words) instantly scannable on the top overlay bar.`,
  `- Write natural, clear Urdu/Roman Urdu explanations covering Market Structure (4D–5m), Orderflow, Strategy Alignment, Spread & News Timing, and Risk Warning.`,
].join('\n');

export const SIGNAL_SCHEMA = {
  type: 'object',
  properties: {
    signal: {
      type: 'string',
      description: 'Strictly one of: UP, DOWN, or SKIP.',
    },
    shouldTrade: {
      type: 'boolean',
      description: 'True if Abubakar should take this trade (UP or DOWN); false if SKIP.',
    },
    confidence: {
      type: 'integer',
      description: 'Confidence score from 50 to 96.',
    },
    suggestedExpiry: {
      type: 'string',
      description: 'Recommended expiry such as 1m, 2m, 5m, 15m, 1h, 4h, or 1d.',
    },
    recommendedMinutes: {
      type: 'number',
      description: 'Recommended trade duration in minutes (e.g. 1, 2, 5, 15, 60, 240, or 0.25 for 15s).',
    },
    patternDetected: {
      type: 'string',
      description: 'Key candlestick or institutional price action setup detected.',
    },
    shortVerdictEn: {
      type: 'string',
      description: 'Ultra-short 5-8 word headline for the top bar (e.g. "Take UP trade — strong bullish engulfing").',
    },
    shortVerdictUr: {
      type: 'string',
      description: 'Ultra-short Urdu command for the top bar (e.g. "ابھی اپ (UP) ٹریڈ لگائیں — سپورٹ سے مضبوط ریورسل").',
    },
    summaryEn: {
      type: 'string',
      description: 'Concise 2-sentence institutional rationale.',
    },
    summaryUr: {
      type: 'string',
      description: 'Concise 2-sentence natural Urdu explanation for Abubakar.',
    },
    experienceNote: {
      type: 'string',
      description: '1 sentence explaining how session PROFIT/LOSS history shaped this call.',
    },
    riskWarning: {
      type: 'string',
      description: 'Brief invalidation level or discipline note.',
    },
    targetWindowEn: {
      type: 'string',
      description: 'Expected target level, projected points/%, duration and PKT completion clock in English.',
    },
    targetWindowUr: {
      type: 'string',
      description: 'Expected target level, projected points/%, duration and PKT completion clock in Urdu.',
    },
    exitRuleEn: {
      type: 'string',
      description: 'Explicit instruction on whether to TAKE and when to END/close trade.',
    },
    exitRuleUr: {
      type: 'string',
      description: 'Explicit Urdu instruction on whether to TAKE trade and when to END/close.',
    },
    newsAnalysisEn: {
      type: 'string',
      description: 'Concise English assessment of live market news/macro sentiment impact on this pair.',
    },
    newsAnalysisUr: {
      type: 'string',
      description: 'Concise Urdu assessment of live market news/macro sentiment impact on this pair.',
    },
    scoreOutOf100: {
      type: 'integer',
      description: '0-100 Weighted confluence score (>=75 STRONG, 62-74 VALID, <62 SKIP).',
    },
    bestMatchedStrategy: {
      type: 'string',
      description: 'Primary matched institutional or OTC strategy name.',
    },
    topConfluences: {
      type: 'array',
      items: { type: 'string' },
      description: 'Top 3-6 confirming technical, orderflow, MTF, or news confluences.',
    },
    takeProfit3: {
      type: 'number',
      description: 'Optional runner TP3 target price (1:3+ R:R).',
    },
    slPips: {
      type: 'number',
      description: 'Spread-buffered Stop Loss distance in pair-specific pips.',
    },
    tp1Pips: {
      type: 'number',
      description: 'TP1 distance in pips (1:1 Break-Even trigger).',
    },
    tp2Pips: {
      type: 'number',
      description: 'TP2 distance in pips.',
    },
    tp3Pips: {
      type: 'number',
      description: 'TP3 runner distance in pips.',
    },
    recommendedLotSize: {
      type: 'number',
      description: 'Safe risk-adjusted lot size for Forex mode.',
    },
    breakEvenRule: {
      type: 'string',
      description: 'Instruction to move SL to Entry once TP1 is hit.',
    },
    debugReasons: {
      type: 'array',
      items: { type: 'string' },
      description: 'Any soft penalties or reasons reducing the score.',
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
    'targetWindowEn',
    'targetWindowUr',
    'exitRuleEn',
    'exitRuleUr',
    'newsAnalysisEn',
    'newsAnalysisUr',
  ],
};

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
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
  const body = rawBody ?? {};
  const asset = typeof body.asset === 'string' ? body.asset.slice(0, 40) : 'EUR/USD';
  const timeframe = typeof body.timeframe === 'string' ? body.timeframe.slice(0, 12) : '1m';
  const selectedExpiry =
    typeof body.selectedExpiry === 'string' && body.selectedExpiry.trim()
      ? body.selectedExpiry.trim().slice(0, 12)
      : timeframe;
  const sourceMode = body.sourceMode === 'quotex-vision' ? 'quotex-vision' : 'live-chart';
  const htfTrend =
    body.htfTrend === 'UPTREND' || body.htfTrend === 'DOWNTREND' ? body.htfTrend : 'SIDEWAYS';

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
    ? body.recentCandles.slice(-65)
    : [];
  const mtfMatrix =
    body.mtfMatrix &&
    typeof body.mtfMatrix === 'object' &&
    Array.isArray((body.mtfMatrix as { snapshots?: unknown[] }).snapshots)
      ? (body.mtfMatrix as MultiTimeframeMatrix)
      : null;

  const rawMode = String(body.operatingMode ?? '').toLowerCase();
  const isOtcIsolated = rawMode === 'otc' || /\bOTC\b|_OTC/i.test(asset);
  const resolvedMode: OperatingMode = isOtcIsolated ? 'otc' : 'forex';

  const marketIntelligence =
    !isOtcIsolated &&
    body.marketIntelligence &&
    typeof body.marketIntelligence === 'object' &&
    Array.isArray((body.marketIntelligence as { sources?: unknown[] }).sources)
      ? (body.marketIntelligence as MarketIntelligenceReport)
      : null;

  const spreadGuard =
    !isOtcIsolated && body.spreadGuard && typeof body.spreadGuard === 'object'
      ? (body.spreadGuard as SpreadGuardStatus)
      : null;
  const csmSmt =
    !isOtcIsolated && body.csmSmt && typeof body.csmSmt === 'object'
      ? (body.csmSmt as CurrencyStrengthSnapshot)
      : null;

  const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  const imageMimeType = typeof body.imageMimeType === 'string' ? body.imageMimeType.trim() : '';

  const matchedAsset =
    (typeof body.symbol === 'string' &&
      QUOTEX_ASSETS.find((a) => a.symbol.toUpperCase() === String(body.symbol).toUpperCase())) ||
    QUOTEX_ASSETS.find((a) => a.displayName.toLowerCase() === asset.toLowerCase());
  if (sourceMode === 'live-chart' && !imageBase64) {
    const rawMarketClosed =
      body.marketStatus &&
      typeof body.marketStatus === 'object' &&
      (body.marketStatus as { isOpen?: boolean }).isOpen === false;
    const statusCheck = matchedAsset
      ? getMarketSessionStatus(matchedAsset.symbol, Date.now(), null, {
          hasData: recentCandles.length >= 10,
        })
      : null;
    if (rawMarketClosed || (statusCheck && !statusCheck.isOpen)) {
      const reasonEn =
        statusCheck?.reasonEn ??
        `${asset} market is closed or unavailable right now. No signals issued.`;
      const reasonUr =
        statusCheck?.reasonUr ??
        `${asset} مارکیٹ اس وقت بند یا دستیاب نہیں ہے۔ کوئی سگنل نہیں دیا جا رہا۔`;
      return {
        status: 200,
        payload: {
          id: `closed-${Date.now()}`,
          timestamp: Date.now(),
          asset,
          timeframe,
          sourceMode,
          signal: 'SKIP',
          shouldTrade: false,
          confidence: 0,
          suggestedExpiry: selectedExpiry,
          patternDetected: 'Market is Closed',
          shortVerdictEn: `Market is Closed — ${asset} (No Signal)`,
          shortVerdictUr: `مارکیٹ بند ہے — ${asset} (کوئی سگنل نہیں)`,
          summaryEn: reasonEn,
          summaryUr: reasonUr,
          experienceNote: 'Strict capital protection: zero trades while market is closed.',
          riskWarning: 'Market is Closed — wait for session open before taking any trade.',
          wrongTradeRiskPct: 100,
          tradeVerdictStatus: 'WRONG_TRADE',
          operatingMode: resolvedMode,
        },
      };
    }
  }

  const fallbackPayload = !imageBase64
    ? buildBookBrainSignalPayload({
        asset,
        timeframe,
        selectedExpiry,
        sourceMode,
        rawTechnical: body.technicalSummary,
        rawCandles: recentCandles,
        rawTrades: recentTrades,
        htfTrend,
        mtfMatrix,
        marketIntelligence,
        operatingMode: resolvedMode,
        spreadGuard,
        csmSmt,
      })
    : null;

  const ai = getGeminiClient();
  if (!ai) {
    if (fallbackPayload) {
      return { status: 200, payload: fallbackPayload };
    }
    return {
      status: 503,
      payload: {
        error:
          'Screenshot Vision needs a free AIza... GEMINI_API_KEY (from aistudio.google.com/apikey) in Vercel Environment Variables. Live Trading Desk & Book Brain work automatically without any key.',
      },
    };
  }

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

  const sessionCtx = getGlobalMarketSession(Date.now(), asset);

  const promptText = [
    `Scan this ${sourceMode === 'quotex-vision' ? 'live Quotex chart screen capture' : 'live candlestick chart'} for ${asset} (Chart: ${timeframe}, TARGET TRADE EXPIRY: ${selectedExpiry}).`,
    `GLOBAL SESSION & PKT CLOCK: ${sessionCtx.sessionNameEn} | ${sessionCtx.pktDayHourLabel} | Regime: ${sessionCtx.regimeLabelEn}. Guidance: ${sessionCtx.guidanceEn}`,
    `Predict specifically whether the market will close UP (BUY/CALL) or DOWN (SELL/PUT) over the NEXT ${selectedExpiry}, or SKIP if no clean A+ confirmation exists. Set suggestedExpiry to "${selectedExpiry}".`,
    ``,
    `SESSION WIN/LOSS EXPERIENCE MEMORY:`,
    historyContext,
    ``,
    `OPERATING MODE: ${
      isOtcIsolated
        ? 'QUOTEX OTC MODE (STRICT ISOLATION: External News & Exchange Orderbooks are AUTO-OFF; rely ONLY on pure price action, candle anatomy, Volman micro-structure, Turtle Soup sweeps & 100-candle self-backtest).'
        : 'FOREX / CRYPTO REAL MARKET MODE (All real-world intelligence active: News Brain, Multi-Exchange Orderbooks, 1M Macro Cycle, MTF Matrix, CSM/SMT Divergence & Spread Guard).'
    }`,
    technicalSummary ? `LIVE TECHNICAL TELEMETRY: ${technicalSummary}` : '',
    !isOtcIsolated && csmSmt
      ? `CURRENCY STRENGTH & ICT SMT: ${JSON.stringify({
          smtDivergence: csmSmt.smtDivergence,
          detail: csmSmt.smtDetailEn,
          strongest: csmSmt.strongest,
          weakest: csmSmt.weakest,
        })}`
      : '',
    !isOtcIsolated && spreadGuard
      ? `LIVE SPREAD GUARD: ${spreadGuard.reasonEn}`
      : '',
    mtfMatrix
      ? `TOP-DOWN 1M MACRO CYCLE + MULTI-TIMEFRAME MATRIX: ${JSON.stringify({
          macro1mCycle: mtfMatrix.macroCycle1mEn,
          alignedDirection: mtfMatrix.alignedDirection,
          alignmentScore: mtfMatrix.alignmentScore,
          macroBias: mtfMatrix.macroBias,
          intradayBias: mtfMatrix.intradayBias,
          snapshots: mtfMatrix.snapshots.map((s) => `${s.label}:${s.bias}(RSI ${s.rsi14},ADX ${s.adx})`),
        })}`
      : '',
    !isOtcIsolated && marketIntelligence
      ? `LIVE MULTI-EXCHANGE, ORDERBOOK & ANALYST NEWS BRAIN (${marketIntelligence.sourcesVisitedCount} SOURCES): ${JSON.stringify({
          consensusDirection: marketIntelligence.consensusDirection,
          consensusScore: marketIntelligence.consensusScore,
          orderbookBuyPct: marketIntelligence.orderbookBuyPct,
          sentiment: marketIntelligence.sentimentLabel,
          newsBias: marketIntelligence.newsBias,
          analystVerdict: marketIntelligence.analystVerdictEn,
          newsEvents: (marketIntelligence.newsEvents ?? []).slice(0, 3).map((e) => `${e.publisher}(${e.impact}/${e.bias}): ${e.title}`),
          newsFreezeActive: Boolean(marketIntelligence.newsFreezeActive),
          forexFactoryCalendar: (marketIntelligence.economicCalendar ?? []).slice(0, 4).map((e) => `${e.country} ${e.impact} ${e.title} @ ${e.pktTimeLabel} (in ${e.minutesUntil}m, bias:${e.eventBias})`),
          sources: marketIntelligence.sources.map((s) => `${s.source}:${s.bias}(${s.metricText})`),
        })}`
      : '',
    fallbackPayload?.orderflow
      ? `ORDERFLOW & MICROSTRUCTURE: ${JSON.stringify(fallbackPayload.orderflow)}`
      : '',
    fallbackPayload?.strategyConsensus
      ? `12 WORLD STRATEGIES & MICRO-CANDLE CONSENSUS: ${JSON.stringify({
          consensusBias: (fallbackPayload.strategyConsensus as { consensusBias?: string }).consensusBias,
          bullVotes: (fallbackPayload.strategyConsensus as { bullVotes?: number }).bullVotes,
          bearVotes: (fallbackPayload.strategyConsensus as { bearVotes?: number }).bearVotes,
          bestStrategy: (fallbackPayload.strategyConsensus as { bestStrategy?: { name?: string } | null }).bestStrategy?.name ?? null,
          microCandleSignal: (fallbackPayload.strategyConsensus as { microCandleSignalEn?: string }).microCandleSignalEn,
        })}`
      : '',
    recentCandles.length > 0 ? `LAST 15 OHLCV CANDLES: ${JSON.stringify(recentCandles.slice(-15))}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const interactionInput = imageBase64
      ? [
          {
            type: 'image' as const,
            mime_type: imageMimeType,
            data: imageBase64,
          },
          {
            type: 'text' as const,
            text: promptText,
          },
        ]
      : promptText;

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: interactionInput,
      system_instruction: MASTER_TRADER_BRAIN,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: SIGNAL_SCHEMA,
      },
      store: false,
    });

    const rawText = (interaction.output_text ?? '').trim();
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

    const normalizedConfidence = Math.min(89, Math.max(50, Number(parsed.confidence) || 72));
    const deterministicHardVeto = fallbackPayload?.tradeVerdictStatus === 'WRONG_TRADE';
    const finalSignal = deterministicHardVeto ? 'SKIP' : normalizedSignal;
    const geminiShouldTrade =
      !deterministicHardVeto && finalSignal !== 'SKIP' && Boolean(parsed.shouldTrade ?? true);
    const fallbackRisk =
      typeof fallbackPayload?.wrongTradeRiskPct === 'number'
        ? fallbackPayload.wrongTradeRiskPct
        : geminiShouldTrade
          ? Math.max(12, 100 - normalizedConfidence)
          : 76;

    const resolvedExpiry = String(parsed.suggestedExpiry ?? selectedExpiry);
    const parsedMinutes =
      typeof parsed.recommendedMinutes === 'number' && parsed.recommendedMinutes > 0
        ? parsed.recommendedMinutes
        : Number((parseExpiryToSeconds(resolvedExpiry) / 60).toFixed(2));

    return {
      status: 200,
      payload: {
        id: `sig-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: Date.now(),
        asset,
        timeframe,
        sourceMode,
        signal: finalSignal,
        shouldTrade: geminiShouldTrade,
        confidence: geminiShouldTrade ? normalizedConfidence : Math.min(68, normalizedConfidence),
        suggestedExpiry: resolvedExpiry,
        recommendedMinutes: parsedMinutes,
        patternDetected: String(parsed.patternDetected ?? 'Price Action Setup'),
        shortVerdictEn: String(parsed.shortVerdictEn ?? ''),
        shortVerdictUr: String(parsed.shortVerdictUr ?? ''),
        summaryEn: String(parsed.summaryEn ?? ''),
        summaryUr: String(parsed.summaryUr ?? ''),
        experienceNote: String(parsed.experienceNote ?? ''),
        riskWarning: String(parsed.riskWarning ?? ''),
        wrongTradeRiskPct: geminiShouldTrade ? Math.max(11, 100 - normalizedConfidence) : fallbackRisk,
        tradeVerdictStatus: geminiShouldTrade
          ? 'TAKE_TRADE'
          : fallbackRisk >= 68
            ? 'WRONG_TRADE'
            : 'WAIT_SETUP',
        nextCandleForecastEn:
          typeof fallbackPayload?.nextCandleForecastEn === 'string'
            ? fallbackPayload.nextCandleForecastEn
            : undefined,
        nextCandleForecastUr:
          typeof fallbackPayload?.nextCandleForecastUr === 'string'
            ? fallbackPayload.nextCandleForecastUr
            : undefined,
        targetWindowEn:
          typeof parsed.targetWindowEn === 'string' && parsed.targetWindowEn.trim()
            ? parsed.targetWindowEn
            : typeof fallbackPayload?.targetWindowEn === 'string'
              ? fallbackPayload.targetWindowEn
              : undefined,
        targetWindowUr:
          typeof parsed.targetWindowUr === 'string' && parsed.targetWindowUr.trim()
            ? parsed.targetWindowUr
            : typeof fallbackPayload?.targetWindowUr === 'string'
              ? fallbackPayload.targetWindowUr
              : undefined,
        exitRuleEn:
          typeof parsed.exitRuleEn === 'string' && parsed.exitRuleEn.trim()
            ? parsed.exitRuleEn
            : typeof fallbackPayload?.exitRuleEn === 'string'
              ? fallbackPayload.exitRuleEn
              : undefined,
        exitRuleUr:
          typeof parsed.exitRuleUr === 'string' && parsed.exitRuleUr.trim()
            ? parsed.exitRuleUr
            : typeof fallbackPayload?.exitRuleUr === 'string'
              ? fallbackPayload.exitRuleUr
              : undefined,
        newsAnalysisEn:
          typeof parsed.newsAnalysisEn === 'string' && parsed.newsAnalysisEn.trim()
            ? parsed.newsAnalysisEn
            : typeof fallbackPayload?.newsAnalysisEn === 'string'
              ? fallbackPayload.newsAnalysisEn
              : undefined,
        newsAnalysisUr:
          typeof parsed.newsAnalysisUr === 'string' && parsed.newsAnalysisUr.trim()
            ? parsed.newsAnalysisUr
            : typeof fallbackPayload?.newsAnalysisUr === 'string'
              ? fallbackPayload.newsAnalysisUr
              : undefined,
        macroCycle1mEn:
          typeof fallbackPayload?.macroCycle1mEn === 'string'
            ? fallbackPayload.macroCycle1mEn
            : mtfMatrix?.macroCycle1mEn,
        macroCycle1mUr:
          typeof fallbackPayload?.macroCycle1mUr === 'string'
            ? fallbackPayload.macroCycle1mUr
            : mtfMatrix?.macroCycle1mUr,
        projectedPktWindow:
          typeof fallbackPayload?.projectedPktWindow === 'string'
            ? fallbackPayload.projectedPktWindow
            : undefined,
        sessionLabel: sessionCtx.sessionNameEn,
        tradeSetup:
          fallbackPayload && typeof fallbackPayload.tradeSetup === 'object'
            ? fallbackPayload.tradeSetup
            : undefined,
        operatingMode: isOtcIsolated ? 'otc' : 'forex',
        weightedScore:
          typeof fallbackPayload?.weightedScore === 'number'
            ? fallbackPayload.weightedScore
            : undefined,
        scoreOutOf100:
          typeof parsed.scoreOutOf100 === 'number'
            ? Math.max(0, Math.min(100, Math.round(parsed.scoreOutOf100)))
            : typeof fallbackPayload?.weightedScore === 'number'
              ? fallbackPayload.weightedScore
              : undefined,
        bestMatchedStrategy:
          typeof parsed.bestMatchedStrategy === 'string' && parsed.bestMatchedStrategy.trim()
            ? parsed.bestMatchedStrategy
            : typeof fallbackPayload?.bestMatchedStrategy === 'string'
              ? fallbackPayload.bestMatchedStrategy
              : undefined,
        topConfluences: Array.isArray(parsed.topConfluences)
          ? parsed.topConfluences.map(String).slice(0, 6)
          : Array.isArray(fallbackPayload?.topConfluences)
            ? fallbackPayload.topConfluences
            : undefined,
        takeProfit3:
          typeof parsed.takeProfit3 === 'number' ? parsed.takeProfit3 : undefined,
        slPips: typeof parsed.slPips === 'number' ? parsed.slPips : undefined,
        tp1Pips: typeof parsed.tp1Pips === 'number' ? parsed.tp1Pips : undefined,
        tp2Pips: typeof parsed.tp2Pips === 'number' ? parsed.tp2Pips : undefined,
        tp3Pips: typeof parsed.tp3Pips === 'number' ? parsed.tp3Pips : undefined,
        recommendedLotSize:
          typeof parsed.recommendedLotSize === 'number' ? parsed.recommendedLotSize : undefined,
        breakEvenRule:
          typeof parsed.breakEvenRule === 'string' ? parsed.breakEvenRule : undefined,
        debugReasons: Array.isArray(parsed.debugReasons)
          ? parsed.debugReasons.map(String).slice(0, 8)
          : Array.isArray(fallbackPayload?.debugReasons)
            ? fallbackPayload.debugReasons
            : undefined,
        setupTier:
          typeof fallbackPayload?.setupTier === 'string'
            ? fallbackPayload.setupTier
            : undefined,
        riskMultiplier:
          typeof fallbackPayload?.riskMultiplier === 'number'
            ? fallbackPayload.riskMultiplier
            : undefined,
        dominantBooks: Array.isArray(fallbackPayload?.dominantBooks)
          ? fallbackPayload.dominantBooks
          : undefined,
        spreadGuard:
          !isOtcIsolated && fallbackPayload && typeof fallbackPayload.spreadGuard === 'object'
            ? fallbackPayload.spreadGuard
            : undefined,
        csmSmt:
          !isOtcIsolated && fallbackPayload && typeof fallbackPayload.csmSmt === 'object'
            ? fallbackPayload.csmSmt
            : undefined,
      },
    };
  } catch (err: unknown) {
    // For live-chart scans, seamlessly fall back to the 100-Year Book Mastery Brain instead of blocking with HTTP 403/404
    if (fallbackPayload) {
      return { status: 200, payload: fallbackPayload };
    }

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
          'Screenshot Vision key rejected (HTTP 403). Add a free AIza... key from aistudio.google.com/apikey in Vercel Environment Variables (GEMINI_API_KEY). Live Trading Desk & Book Brain work automatically without a key.';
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
          'Screenshot Vision key rejected (HTTP 403). Add a free AIza... key from aistudio.google.com/apikey in Vercel Environment Variables (GEMINI_API_KEY). Live Trading Desk & Book Brain work automatically without a key.';
      }
    }

    return { status: statusCode, payload: { error: friendly } };
  }
}
