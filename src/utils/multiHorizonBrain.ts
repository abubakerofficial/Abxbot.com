import type { Candle, HorizonSnapshot, MultiHorizonReport } from '../types/trading.ts';

export interface MultiHorizonBundleInput {
  '5m'?: Candle[];
  '15m'?: Candle[];
  '20m'?: Candle[];
  '1h'?: Candle[];
  '4h'?: Candle[];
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

function synthesize20mFrom5m(bars5m: Candle[]): Candle[] {
  if (!bars5m || bars5m.length < 4) return [];
  const buckets = new Map<number, Candle>();
  for (const b of bars5m) {
    const bucket = Math.floor(b.time / 1200) * 1200;
    const cur = buckets.get(bucket);
    if (!cur) {
      buckets.set(bucket, { ...b, time: bucket });
    } else {
      cur.high = Math.max(cur.high, b.high);
      cur.low = Math.min(cur.low, b.low);
      cur.close = b.close;
      cur.volume += b.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

function dominantOf(biases: Array<'UP' | 'DOWN' | 'RANGE'>): 'UP' | 'DOWN' | 'RANGE' {
  const up = biases.filter((b) => b === 'UP').length;
  const dn = biases.filter((b) => b === 'DOWN').length;
  if (up > dn && up >= 1) return 'UP';
  if (dn > up && dn >= 1) return 'DOWN';
  return 'RANGE';
}

/**
 * Computes institutional multi-horizon market structure across the full hierarchy:
 * - Macro History: 4-Day (4D), 2-Day (2D), and 1-Day (1D + PDH/PDL liquidity pools)
 * - Mid-Term Structure: 4H / 1H and 20m / 15m
 * - Execution Confirmation: 5m
 * Also outputs regime (TRENDING vs RANGING), Discount/Equilibrium/Premium zone,
 * and PDH/PDL stop-hunt sweep detection.
 */
export function analyzeMultiHorizons(
  bundle: MultiHorizonBundleInput | null | undefined,
  fallbackCandles: Candle[],
  currentPrice: number
): MultiHorizonReport | null {
  const c5m = bundle?.['5m']?.length ? bundle['5m'] : fallbackCandles;
  const c20m = bundle?.['20m']?.length
    ? bundle['20m']
    : bundle?.['5m']?.length
      ? synthesize20mFrom5m(bundle['5m'])
      : bundle?.['15m']?.length
        ? bundle['15m']
        : fallbackCandles;
  const c1h = bundle?.['1h']?.length ? bundle['1h'] : fallbackCandles;
  const c1d = bundle?.['1d']?.length ? bundle['1d'] : c1h;

  const m5 = computeWindowMetrics(c5m, 12);
  const m20 = computeWindowMetrics(c20m, 12);
  const m1h = computeWindowMetrics(c1h, 6);
  const m1d = c1h.length >= 24 ? computeWindowMetrics(c1h, 24) : computeWindowMetrics(c1d, 2);
  const m2d = c1h.length >= 48 ? computeWindowMetrics(c1h, 48) : computeWindowMetrics(c1d, 3);
  const m4d =
    c1h.length >= 96
      ? computeWindowMetrics(c1h, 96)
      : c1d.length >= 4
        ? computeWindowMetrics(c1d, 4)
        : m2d;

  if (!m5 && !m20 && !m1h && !m1d && !m2d && !m4d) return null;

  const refPrice = currentPrice > 0 ? currentPrice : (c5m[c5m.length - 1]?.close ?? 0);
  const pdhCandle = c1d.length >= 2 ? c1d[c1d.length - 2] : c1d[c1d.length - 1];
  const pdh = pdhCandle?.high ?? m1d?.high ?? refPrice;
  const pdl = pdhCandle?.low ?? m1d?.low ?? refPrice;
  const high2d = m2d?.high ?? Math.max(pdh, m1d?.high ?? refPrice);
  const low2d = m2d?.low ?? Math.min(pdl, m1d?.low ?? refPrice);
  const high4d = m4d?.high ?? high2d;
  const low4d = m4d?.low ?? low2d;

  const rangeSpan = Math.max(high4d - low4d, high2d - low2d, 1e-9);
  const rangeBase = high4d > low4d ? low4d : low2d;
  const posMacro = (refPrice - rangeBase) / rangeSpan;
  const zone: MultiHorizonReport['zone'] =
    posMacro <= 0.38 ? 'DISCOUNT' : posMacro >= 0.62 ? 'PREMIUM' : 'EQUILIBRIUM';

  // Check recent sweep on latest 5m candles relative to PDH/PDL
  const recentBars = c5m.slice(-3);
  const recentMaxHigh = recentBars.reduce((acc, b) => Math.max(acc, b.high), -Infinity);
  const recentMinLow = recentBars.reduce((acc, b) => Math.min(acc, b.low), Infinity);
  let sweep: MultiHorizonReport['sweep'] = 'NONE';
  if (pdh > 0 && recentMaxHigh > pdh && refPrice < pdh) {
    sweep = 'BEAR_SWEEP';
  } else if (pdl > 0 && recentMinLow < pdl && refPrice > pdl) {
    sweep = 'BULL_SWEEP';
  }

  // Primary badge hierarchy: 4D | 2D | 1D | 20m | 5m
  const mtfBadges: NonNullable<MultiHorizonReport['mtfBadges']> = [
    { label: '4D', bias: m4d?.bias ?? 'RANGE' },
    { label: '2D', bias: m2d?.bias ?? 'RANGE' },
    { label: '1D', bias: m1d?.bias ?? 'RANGE' },
    { label: '20m', bias: m20?.bias ?? 'RANGE' },
    { label: '5m', bias: m5?.bias ?? 'RANGE' },
  ];

  // Keep backwards-compatible 4 core horizon snapshots; full 4D/2D/1D/20m/5m hierarchy lives in mtfBadges
  const horizons: HorizonSnapshot[] = [];
  if (m5) horizons.push({ key: '5m', label: '5M', ...m5 });
  if (m1h) horizons.push({ key: '1h', label: '1H', ...m1h });
  if (m1d) horizons.push({ key: '1d', label: '1D', ...m1d });
  if (m2d) horizons.push({ key: '2d', label: '2D', ...m2d });

  const macroBias = dominantOf([m4d?.bias ?? 'RANGE', m2d?.bias ?? 'RANGE', m1d?.bias ?? 'RANGE']);
  const midTermBias = dominantOf([m1h?.bias ?? 'RANGE', m20?.bias ?? 'RANGE']);
  const executionBias = m5?.bias ?? 'RANGE';

  const upCount = horizons.filter((h) => h.bias === 'UP').length;
  const downCount = horizons.filter((h) => h.bias === 'DOWN').length;
  const alignedCount = Math.max(upCount, downCount);
  const dominantDirection: MultiHorizonReport['dominantDirection'] =
    upCount >= 2 && upCount > downCount
      ? 'UP'
      : downCount >= 2 && downCount > upCount
        ? 'DOWN'
        : 'CONFLICT';

  const marketRegime: MultiHorizonReport['marketRegime'] =
    alignedCount >= 3 && Math.abs(m4d?.changePct ?? m2d?.changePct ?? 0) >= 0.2
      ? 'TRENDING'
      : 'RANGING';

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

  const summaryEn = `4D–5m Brain (${marketRegime}): ${alignedCount}/${horizons.length} ${dominantDirection} · ${zone} zone${sweepNoteEn}`;
  const summaryUr = `4D تا 5m برین (${marketRegime === 'TRENDING' ? 'ٹرینڈنگ' : 'رینجنگ'}): ${alignedCount}/${horizons.length} ${dominantDirection} · ${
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
    high4d,
    low4d,
    macroBias,
    midTermBias,
    executionBias,
    marketRegime,
    mtfBadges,
    zone,
    sweep,
    summaryEn,
    summaryUr,
  };
}
