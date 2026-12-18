import type { Candle, HorizonSnapshot, MultiHorizonReport } from '../types/trading.ts';

export interface MultiHorizonBundleInput {
  '5m'?: Candle[];
  '1h'?: Candle[];
  '1d'?: Candle[];
}

function computeWindowMetrics(
  candles: Candle[],
  lookbackBars: number
): { high: number; low: number; changePct: number; bias: 'UP' | 'DOWN' | 'RANGE' } | null {
  if (!candles || candles.length === 0) return null;
  const slice = candles.slice(-Math.max(1, lookbackBars));
  if (slice.length === 0) return null;
  let high = -Infinity;
  let low = Infinity;
  for (const c of slice) {
    if (c.high > high) high = c.high;
    if (c.low < low) low = c.low;
  }
  const open = slice[0].open > 0 ? slice[0].open : slice[0].close;
  const close = slice[slice.length - 1].close;
  const changePct = open > 0 ? ((close - open) / open) * 100 : 0;
  const range = Math.max(high - low, 1e-9);
  const pos = (close - low) / range;
  let bias: 'UP' | 'DOWN' | 'RANGE' = 'RANGE';
  if (changePct >= 0.08 && pos >= 0.52) bias = 'UP';
  else if (changePct <= -0.08 && pos <= 0.48) bias = 'DOWN';
  else if (changePct >= 0.18) bias = 'UP';
  else if (changePct <= -0.18) bias = 'DOWN';
  return { high, low, changePct, bias };
}

/**
 * Computes institutional multi-horizon market structure across 5m, 1h, 1d (24h + PDH/PDL),
 * and 2d (48h) historical windows, including equilibrium/discount/premium pricing zone
 * and stop-hunt liquidity sweep checks around Previous Day High / Low.
 */
export function analyzeMultiHorizons(
  bundle: MultiHorizonBundleInput | null | undefined,
  fallbackCandles: Candle[],
  currentPrice: number
): MultiHorizonReport | null {
  const c5m = bundle?.['5m']?.length ? bundle['5m'] : fallbackCandles;
  const c1h = bundle?.['1h']?.length ? bundle['1h'] : fallbackCandles;
  const c1d = bundle?.['1d']?.length ? bundle['1d'] : c1h;

  const m5 = computeWindowMetrics(c5m, 12);
  const m1h = computeWindowMetrics(c1h, 6);
  const m1d = c1h.length >= 24 ? computeWindowMetrics(c1h, 24) : computeWindowMetrics(c1d, 2);
  const m2d = c1h.length >= 48 ? computeWindowMetrics(c1h, 48) : computeWindowMetrics(c1d, 3);

  if (!m5 && !m1h && !m1d && !m2d) return null;

  const refPrice = currentPrice > 0 ? currentPrice : (c5m[c5m.length - 1]?.close ?? 0);
  const pdhCandle = c1d.length >= 2 ? c1d[c1d.length - 2] : c1d[c1d.length - 1];
  const pdh = pdhCandle?.high ?? m1d?.high ?? refPrice;
  const pdl = pdhCandle?.low ?? m1d?.low ?? refPrice;
  const high2d = m2d?.high ?? Math.max(pdh, m1d?.high ?? refPrice);
  const low2d = m2d?.low ?? Math.min(pdl, m1d?.low ?? refPrice);

  const range2d = Math.max(high2d - low2d, 1e-9);
  const pos2d = (refPrice - low2d) / range2d;
  const zone: MultiHorizonReport['zone'] =
    pos2d <= 0.38 ? 'DISCOUNT' : pos2d >= 0.62 ? 'PREMIUM' : 'EQUILIBRIUM';

  // Check recent sweep on latest 1h/5m candle relative to PDH/PDL
  const recentBars = c5m.slice(-3);
  const recentMaxHigh = recentBars.reduce((acc, b) => Math.max(acc, b.high), -Infinity);
  const recentMinLow = recentBars.reduce((acc, b) => Math.min(acc, b.low), Infinity);
  let sweep: MultiHorizonReport['sweep'] = 'NONE';
  if (pdh > 0 && recentMaxHigh > pdh && refPrice < pdh) {
    sweep = 'BEAR_SWEEP';
  } else if (pdl > 0 && recentMinLow < pdl && refPrice > pdl) {
    sweep = 'BULL_SWEEP';
  }

  const horizons: HorizonSnapshot[] = [];
  if (m5) horizons.push({ key: '5m', label: '5M', ...m5 });
  if (m1h) horizons.push({ key: '1h', label: '1H', ...m1h });
  if (m1d) horizons.push({ key: '1d', label: '1D', ...m1d });
  if (m2d) horizons.push({ key: '2d', label: '2D', ...m2d });

  const upCount = horizons.filter((h) => h.bias === 'UP').length;
  const downCount = horizons.filter((h) => h.bias === 'DOWN').length;
  const alignedCount = Math.max(upCount, downCount);
  const dominantDirection: MultiHorizonReport['dominantDirection'] =
    upCount >= 2 && upCount > downCount
      ? 'UP'
      : downCount >= 2 && downCount > upCount
        ? 'DOWN'
        : 'CONFLICT';

  const sweepNoteEn =
    sweep === 'BEAR_SWEEP'
      ? ' · PDH Bearish Liquidity Sweep!'
      : sweep === 'BULL_SWEEP'
        ? ' · PDL Bullish Liquidity Sweep!'
        : '';
  const sweepNoteUr =
    sweep === 'BEAR_SWEEP'
      ? ' · PDH پر بیرش لیکویڈیٹی سویپ!'
      : sweep === 'BULL_SWEEP'
        ? ' · PDL پر بلش لیکویڈیٹی سویپ!'
        : '';

  const summaryEn = `5m–2d Brain: ${alignedCount}/${horizons.length} ${dominantDirection} · ${zone} zone${sweepNoteEn}`;
  const summaryUr = `5m تا 2d برین: ${alignedCount}/${horizons.length} ${dominantDirection} · ${
    zone === 'DISCOUNT' ? 'ڈسکاؤنٹ زون' : zone === 'PREMIUM' ? 'پریمیم زون' : 'توازن زون'
  }${sweepNoteUr}`;

  return {
    horizons,
    alignedCount,
    dominantDirection,
    pdh,
    pdl,
    high2d,
    low2d,
    zone,
    sweep,
    summaryEn,
    summaryUr,
  };
}
