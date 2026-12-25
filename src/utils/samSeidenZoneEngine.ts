import type { Candle, Timeframe } from '../types/trading.ts';

export type SamSeidenPattern = 'RBR' | 'DBR' | 'DBD' | 'RBD';
export type SamSeidenZoneType = 'DEMAND' | 'SUPPLY';
export type SamSeidenFreshness = 'FRESH' | 'TESTED_1X' | 'WEAK_TESTED';

export interface SamSeidenZone {
  id: string;
  type: SamSeidenZoneType;
  pattern: SamSeidenPattern;
  proximalLine: number; // Entry edge (Demand: top of base, Supply: bottom of base)
  distalLine: number; // Far edge (Demand: bottom of base, Supply: top of base)
  stopLoss: number; // Tight SL just outside distalLine
  baseStartTime: number;
  baseEndTime: number;
  baseEndIdx: number;
  departureStrengthPct: number; // 0..100 explosive leg-out score
  hasImbalanceGap: boolean; // True when departure left an FVG / unfilled orders gap
  testCount: number; // 0 = Fresh, 1 = Tested once, >=2 = Weak/Over-tested
  freshness: SamSeidenFreshness;
  qualityScore: number; // 0..100 (Fresh + Strong Departure + Imbalance highest)
  priceAtZone: boolean; // True when current price is inside or tapping proximal edge
  labelEn: string; // e.g. "S&D DEMAND (FRESH)"
  labelUr: string; // e.g. "S&D ڈیمانڈ (تازہ)"
  shortTagEn: string; // e.g. "DBR · FRESH"
  shortTagUr: string; // e.g. "DBR · تازہ"
  reasonEn: string;
  reasonUr: string;
}

export interface SamSeidenReport {
  bookNumber: 41;
  bookTitle: 'Supply & Demand Trading — Sam Seiden';
  timeframe: Timeframe;
  demandZones: SamSeidenZone[];
  supplyZones: SamSeidenZone[];
  bestDemand: SamSeidenZone | null;
  bestSupply: SamSeidenZone | null;
  activeZone: SamSeidenZone | null; // Nearest fresh/valid zone price is interacting with
  bullBoost: number; // Positive when tapping FRESH Demand, penalized on Weak Tested
  bearBoost: number; // Positive when tapping FRESH Supply, penalized on Weak Tested
  summaryEn: string;
  summaryUr: string;
  signalNoteEn: string | null;
  signalNoteUr: string | null;
}

function calcAtr(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const start = Math.max(1, candles.length - period);
  let sum = 0;
  let count = 0;
  for (let i = start; i < candles.length; i += 1) {
    const c = candles[i];
    const p = candles[i - 1];
    sum += Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close));
    count += 1;
  }
  return count > 0 ? sum / count : 0;
}

function fmtPrice(p: number): string {
  if (!Number.isFinite(p) || p <= 0) return '—';
  if (p >= 1000) return p.toFixed(2);
  if (p >= 10) return p.toFixed(3);
  return p.toFixed(5);
}

/**
 * Book #41: "Supply & Demand Trading" — Sam Seiden
 * 100-Year Master Institutional Zone Brain:
 * 1. Recognizes 4 clean base patterns: RBR / DBR (Demand) and DBD / RBD (Supply).
 * 2. Requires explosive Strong Departure (imbalance / unfilled institutional orders).
 * 3. Scores Fresh (unmitigated, 0 tests) highest; downgrades Tested 1x; flags 2+ tests as Weak.
 * 4. Computes exact Proximal (entry) and Distal (outside tight SL) coordinates.
 */
export function evaluateSamSeidenZones(input: {
  candles: Candle[];
  timeframe: Timeframe;
  currentPrice: number;
  atr14?: number;
}): SamSeidenReport {
  const { candles, timeframe, currentPrice } = input;
  const bars = candles.slice(-Math.min(100, candles.length));
  const last = bars[bars.length - 1];
  const spot =
    Number.isFinite(currentPrice) && currentPrice > 0
      ? currentPrice
      : last?.close ?? 0;

  if (bars.length < 10 || spot <= 0) {
    return {
      bookNumber: 41,
      bookTitle: 'Supply & Demand Trading — Sam Seiden',
      timeframe,
      demandZones: [],
      supplyZones: [],
      bestDemand: null,
      bestSupply: null,
      activeZone: null,
      bullBoost: 0,
      bearBoost: 0,
      summaryEn: 'Loading Sam Seiden S&D base zones...',
      summaryUr: 'سیم سیڈن S&D زونز لوڈ ہو رہے ہیں...',
      signalNoteEn: null,
      signalNoteUr: null,
    };
  }

  const atr = Math.max(
    input.atr14 && input.atr14 > 0 ? input.atr14 : calcAtr(bars, 14),
    spot * 0.00025,
    1e-7
  );
  const slBuffer = atr * 0.18;

  const rawDemand: SamSeidenZone[] = [];
  const rawSupply: SamSeidenZone[] = [];

  // Scan backwards for clean base candles (1..3 small candles) with strong leg-in & explosive leg-out
  // We need at least 1 leg-in bar before base, 1..3 base bars, and 1..2 leg-out departure bars
  for (let baseStart = 1; baseStart <= bars.length - 4; baseStart += 1) {
    const legIn = bars[baseStart - 1];
    const legInBody = legIn.close - legIn.open;
    const legInAbs = Math.abs(legInBody);
    // Leg-in should show meaningful directional arrival (>= 0.45 ATR)
    if (legInAbs < atr * 0.45) continue;

    // Try base lengths of 1, 2, or 3 compact consolidation bars
    for (let baseLen = 1; baseLen <= 3; baseLen += 1) {
      const baseEnd = baseStart + baseLen - 1;
      if (baseEnd + 2 >= bars.length) continue;

      const baseSlice = bars.slice(baseStart, baseEnd + 1);
      const isCompactBase = baseSlice.every((b) => {
        const body = Math.abs(b.close - b.open);
        const range = Math.max(b.high - b.low, 1e-9);
        return body <= atr * 0.85 && range <= atr * 1.45;
      });
      if (!isCompactBase) continue;

      const legOut1 = bars[baseEnd + 1];
      const legOut2 = bars[baseEnd + 2];
      const out1Body = legOut1.close - legOut1.open;
      const out2Body = legOut2.close - legOut2.open;
      const netOut2 = legOut2.close - legOut1.open;

      const baseHigh = Math.max(...baseSlice.map((b) => b.high));
      const baseLow = Math.min(...baseSlice.map((b) => b.low));
      if (baseHigh - baseLow > atr * 2.1) continue;

      const bullDeparture =
        out1Body >= atr * 0.65 &&
        (out1Body >= atr * 1.05 || (netOut2 >= atr * 1.65 && out2Body >= -atr * 0.15));
      const bearDeparture =
        out1Body <= -atr * 0.65 &&
        (Math.abs(out1Body) >= atr * 1.05 ||
          (netOut2 <= -atr * 1.65 && out2Body <= atr * 0.15));

      if (!bullDeparture && !bearDeparture) continue;

      // Imbalance / FVG check between last base bar and second leg-out bar
      const hasBullGap = legOut2.low > bars[baseEnd].high;
      const hasBearGap = legOut2.high < bars[baseEnd].low;

      const type: SamSeidenZoneType = bullDeparture ? 'DEMAND' : 'SUPPLY';
      const legInIsUp = legInBody > 0;
      const pattern: SamSeidenPattern =
        type === 'DEMAND'
          ? legInIsUp
            ? 'RBR'
            : 'DBR'
          : legInIsUp
            ? 'RBD'
            : 'DBD';

      const proximalLine = type === 'DEMAND' ? baseHigh : baseLow;
      const distalLine = type === 'DEMAND' ? baseLow : baseHigh;
      const stopLoss = type === 'DEMAND' ? distalLine - slBuffer : distalLine + slBuffer;

      // Count tests & check invalidation strictly AFTER the initial 2-bar departure
      let testCount = 0;
      let broken = false;
      let inTouchRun = false;
      for (let j = baseEnd + 3; j < bars.length; j += 1) {
        const b = bars[j];
        if (type === 'DEMAND') {
          if (b.close < distalLine - atr * 0.08) {
            broken = true;
            break;
          }
          const touches = b.low <= proximalLine + atr * 0.05 && b.high >= distalLine;
          if (touches && !inTouchRun) {
            testCount += 1;
            inTouchRun = true;
          } else if (!touches) {
            inTouchRun = false;
          }
        } else {
          if (b.close > distalLine + atr * 0.08) {
            broken = true;
            break;
          }
          const touches = b.high >= proximalLine - atr * 0.05 && b.low <= distalLine;
          if (touches && !inTouchRun) {
            testCount += 1;
            inTouchRun = true;
          } else if (!touches) {
            inTouchRun = false;
          }
        }
      }
      if (broken) continue;

      const departureRatio = Math.max(Math.abs(out1Body), Math.abs(netOut2) * 0.72) / atr;
      const departureStrengthPct = Math.min(100, Math.round(52 + departureRatio * 24));
      const hasImbalanceGap = type === 'DEMAND' ? hasBullGap : hasBearGap;
      const freshness: SamSeidenFreshness =
        testCount === 0 ? 'FRESH' : testCount === 1 ? 'TESTED_1X' : 'WEAK_TESTED';

      // 100-year institutional scoring: Fresh (unfilled orders) gets top score; 2+ tests heavily downgraded
      let qualityScore = 50;
      if (freshness === 'FRESH') qualityScore += 30;
      else if (freshness === 'TESTED_1X') qualityScore += 10;
      else qualityScore -= 22;

      qualityScore += Math.min(14, Math.round(departureRatio * 6));
      if (hasImbalanceGap) qualityScore += 8;
      if (pattern === 'DBR' || pattern === 'RBD') qualityScore += 4; // Clean reversal bases carry strong unfilled orders
      qualityScore = Math.max(15, Math.min(96, qualityScore));

      // Check if spot is currently inside or right near the proximal entry edge
      const priceAtZone =
        type === 'DEMAND'
          ? spot >= distalLine - slBuffer && spot <= proximalLine + atr * 0.55
          : spot <= distalLine + slBuffer && spot >= proximalLine - atr * 0.55;

      const freshTagEn =
        freshness === 'FRESH' ? 'FRESH' : freshness === 'TESTED_1X' ? 'TESTED 1x' : 'WEAK 2x+';
      const freshTagUr =
        freshness === 'FRESH' ? 'تازہ (Fresh)' : freshness === 'TESTED_1X' ? '1 بار ٹیسٹ' : 'کمزور (2+ بار ٹیسٹ)';

      const zoneObj: SamSeidenZone = {
        id: `${type}-${pattern}-${bars[baseStart].time}`,
        type,
        pattern,
        proximalLine,
        distalLine,
        stopLoss,
        baseStartTime: bars[baseStart].time,
        baseEndTime: bars[baseEnd].time,
        baseEndIdx: baseEnd,
        departureStrengthPct,
        hasImbalanceGap,
        testCount,
        freshness,
        qualityScore,
        priceAtZone,
        labelEn: `S&D ${type} (${freshTagEn})`,
        labelUr: `S&D ${type === 'DEMAND' ? 'ڈیمانڈ' : 'سپلائی'} (${freshTagUr})`,
        shortTagEn: `${pattern} · ${freshTagEn}`,
        shortTagUr: `${pattern} · ${freshTagUr}`,
        reasonEn: `Sam Seiden ${pattern} ${type} (${freshTagEn}${hasImbalanceGap ? ' + FVG' : ''}, Departure ${departureStrengthPct}%) — Proximal ${fmtPrice(proximalLine)}, SL outside Distal ${fmtPrice(stopLoss)}`,
        reasonUr: `سیم سیڈن ${pattern} ${type === 'DEMAND' ? 'ڈیمانڈ' : 'سپلائی'} زون (${freshTagUr}${hasImbalanceGap ? ' + ام بیلنس' : ''}، اخراج ${departureStrengthPct}%) — انٹری ${fmtPrice(proximalLine)}، SL ${fmtPrice(stopLoss)}`,
      };

      if (type === 'DEMAND') rawDemand.push(zoneObj);
      else rawSupply.push(zoneObj);
      break; // Avoid duplicate overlapping base lengths starting at same candle
    }
  }

  // Deduplicate closely overlapping zones, keeping the highest quality (fresh & strongest departure)
  const dedupe = (list: SamSeidenZone[]): SamSeidenZone[] => {
    const sorted = [...list].sort((a, b) => b.qualityScore - a.qualityScore || b.baseEndIdx - a.baseEndIdx);
    const kept: SamSeidenZone[] = [];
    for (const z of sorted) {
      const overlaps = kept.some((k) => {
        const kMid = (k.proximalLine + k.distalLine) / 2;
        const zMid = (z.proximalLine + z.distalLine) / 2;
        return Math.abs(kMid - zMid) <= atr * 0.6;
      });
      if (!overlaps) kept.push(z);
      if (kept.length >= 3) break;
    }
    return kept;
  };

  const demandZones = dedupe(rawDemand);
  const supplyZones = dedupe(rawSupply);

  // Pick nearest valid zone of each side
  const pickBest = (zones: SamSeidenZone[]): SamSeidenZone | null => {
    if (zones.length === 0) return null;
    return [...zones].sort((a, b) => {
      if (a.priceAtZone !== b.priceAtZone) return a.priceAtZone ? -1 : 1;
      const distA = Math.abs(spot - a.proximalLine);
      const distB = Math.abs(spot - b.proximalLine);
      // Prefer FRESH strongly when both are reasonably close
      const freshWeightA = a.freshness === 'FRESH' ? -atr * 2.5 : a.freshness === 'WEAK_TESTED' ? atr * 4 : 0;
      const freshWeightB = b.freshness === 'FRESH' ? -atr * 2.5 : b.freshness === 'WEAK_TESTED' ? atr * 4 : 0;
      return distA + freshWeightA - (distB + freshWeightB);
    })[0];
  };

  const bestDemand = pickBest(demandZones);
  const bestSupply = pickBest(supplyZones);

  let activeZone: SamSeidenZone | null = null;
  if (bestDemand?.priceAtZone && (!bestSupply?.priceAtZone || bestDemand.qualityScore >= bestSupply.qualityScore)) {
    activeZone = bestDemand;
  } else if (bestSupply?.priceAtZone) {
    activeZone = bestSupply;
  }

  let bullBoost = 0;
  let bearBoost = 0;
  if (bestDemand?.priceAtZone) {
    bullBoost =
      bestDemand.freshness === 'FRESH' ? 7 : bestDemand.freshness === 'TESTED_1X' ? 2 : -4;
  }
  if (bestSupply?.priceAtZone) {
    bearBoost =
      bestSupply.freshness === 'FRESH' ? 7 : bestSupply.freshness === 'TESTED_1X' ? 2 : -4;
  }

  const refZone = activeZone ?? bestDemand ?? bestSupply;
  const summaryEn = activeZone
    ? activeZone.reasonEn
    : bestDemand || bestSupply
      ? `Nearest: ${[bestDemand?.labelEn, bestSupply?.labelEn].filter(Boolean).join(' · ')}`
      : 'Scanning RBR/DBR Demand & DBD/RBD Supply bases';
  const summaryUr = activeZone
    ? activeZone.reasonUr
    : bestDemand || bestSupply
      ? `قریبی زون: ${[bestDemand?.labelUr, bestSupply?.labelUr].filter(Boolean).join(' · ')}`
      : 'RBR/DBR ڈیمانڈ اور DBD/RBD سپلائی زونز کی تلاش جاری';

  return {
    bookNumber: 41,
    bookTitle: 'Supply & Demand Trading — Sam Seiden',
    timeframe,
    demandZones,
    supplyZones,
    bestDemand,
    bestSupply,
    activeZone,
    bullBoost,
    bearBoost,
    summaryEn,
    summaryUr,
    signalNoteEn: refZone && (refZone.priceAtZone || refZone.freshness === 'FRESH') ? refZone.reasonEn : null,
    signalNoteUr: refZone && (refZone.priceAtZone || refZone.freshness === 'FRESH') ? refZone.reasonUr : null,
  };
}
