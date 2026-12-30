import type { Timeframe } from '../types/trading.ts';

export interface InstrumentPipSpec {
  pipSize: number;
  pipValuePerStdLot: number;
  minSlPips: number;
  maxSafeSlPips: Record<Timeframe, number>;
  label: string;
}

export interface ForexPipPlanInput {
  symbol: string;
  decimals: number;
  timeframe: Timeframe;
  entryPrice: number;
  direction: 'UP' | 'DOWN';
  atr14?: number;
  supportLevel?: number;
  resistanceLevel?: number;
  confidence?: number;
  adx?: number;
  strategyVotesFor?: number;
  strategyVotesAgainst?: number;
  mtfAligned?: boolean;
  orderflowAligned?: boolean;
  accountBalanceUsd?: number;
  maxRiskPct?: number;
  selectedLotSize: number;
  liveSpreadPips?: number | null;
  orderBlockPrice?: number;
  liquidityPoolTarget?: number;
  weightedScore?: number;
}

export interface ForexPipPlan {
  symbol: string;
  direction: 'UP' | 'DOWN';
  entryPrice: number;
  pipSize: number;
  pipValuePerStdLot: number;
  slPrice: number;
  tp1Price: number;
  tp2Price: number;
  tp3Price: number;
  slPips: number;
  tp1Pips: number;
  tp2Pips: number;
  tp3Pips: number;
  slUsd: number;
  tp1Usd: number;
  tp2Usd: number;
  tp3Usd: number;
  maxSafeRiskUsd: number;
  riskPctAtSelectedLot: number;
  recommendedLotSize: number;
  isSelectedLotOverRisk: boolean;
  wasSlCapped: boolean;
  riskRewardTp1: string;
  riskRewardTp2: string;
  riskRewardTp3: string;
  riskRewardLabel: string;
  runnerTier: 'BASE' | 'STRONG' | 'A_PLUS_RUNNER';
  runnerTierLabelEn: string;
  runnerTierLabelUr: string;
  breakEvenRuleEn: string;
  breakEvenRuleUr: string;
  voiceSummaryEn: string;
  voiceSummaryUr: string;
  spreadPipsUsed?: number;
  priceMovePctTp2?: number;
}

const DEFAULT_FX_CAPS: Record<Timeframe, number> = {
  '1m': 14,
  '2m': 18,
  '5m': 24,
  '10m': 32,
  '15m': 40,
  '30m': 52,
  '1h': 68,
  '2h': 92,
  '4h': 115,
  '1d': 185,
};

const GOLD_CAPS: Record<Timeframe, number> = {
  '1m': 22,
  '2m': 28,
  '5m': 34,
  '10m': 45,
  '15m': 62,
  '30m': 92,
  '1h': 145,
  '2h': 195,
  '4h': 270,
  '1d': 440,
};

const SILVER_CAPS: Record<Timeframe, number> = {
  '1m': 28,
  '2m': 35,
  '5m': 48,
  '10m': 62,
  '15m': 75,
  '30m': 98,
  '1h': 130,
  '2h': 168,
  '4h': 210,
  '1d': 330,
};

const OIL_CAPS: Record<Timeframe, number> = {
  '1m': 35,
  '2m': 45,
  '5m': 65,
  '10m': 85,
  '15m': 105,
  '30m': 140,
  '1h': 190,
  '2h': 255,
  '4h': 330,
  '1d': 530,
};

const BTC_CAPS: Record<Timeframe, number> = {
  '1m': 110,
  '2m': 135,
  '5m': 175,
  '10m': 215,
  '15m': 260,
  '30m': 340,
  '1h': 480,
  '2h': 650,
  '4h': 880,
  '1d': 1500,
};

const ETH_CAPS: Record<Timeframe, number> = {
  '1m': 220,
  '2m': 280,
  '5m': 380,
  '10m': 490,
  '15m': 600,
  '30m': 850,
  '1h': 1150,
  '2h': 1480,
  '4h': 1950,
  '1d': 3250,
};

export function getInstrumentPipSpec(symbol: string, entryPrice: number): InstrumentPipSpec {
  const sym = symbol.toUpperCase();

  if (sym.includes('PAXG') || sym.includes('XAU')) {
    return {
      pipSize: 0.1,
      pipValuePerStdLot: 10,
      minSlPips: 12,
      maxSafeSlPips: GOLD_CAPS,
      label: 'Gold (10 pts = 1 pip)',
    };
  }
  if (sym.includes('XAG')) {
    return {
      pipSize: 0.01,
      pipValuePerStdLot: 50,
      minSlPips: 12,
      maxSafeSlPips: SILVER_CAPS,
      label: 'Silver',
    };
  }
  if (sym.includes('CRUDE') || sym.includes('BRENT')) {
    return {
      pipSize: 0.01,
      pipValuePerStdLot: 10,
      minSlPips: 15,
      maxSafeSlPips: OIL_CAPS,
      label: 'Crude Oil',
    };
  }
  if (sym.includes('XPT') || sym.includes('XPD')) {
    return {
      pipSize: 0.1,
      pipValuePerStdLot: 10,
      minSlPips: 20,
      maxSafeSlPips: OIL_CAPS,
      label: sym.includes('XPT') ? 'Platinum' : 'Palladium',
    };
  }
  if (sym.includes('XCU') || sym.includes('XNI') || sym.includes('XPB') || sym.includes('XAL') || sym.includes('XZN')) {
    return {
      pipSize: 1.0,
      pipValuePerStdLot: 1,
      minSlPips: 15,
      maxSafeSlPips: {
        '1m': 45,
        '2m': 60,
        '5m': 95,
        '10m': 128,
        '15m': 160,
        '30m': 220,
        '1h': 280,
        '2h': 380,
        '4h': 480,
        '1d': 800,
      },
      label: 'Industrial Metal ($1 = 1 pip)',
    };
  }
  if (
    sym.includes('US30') ||
    sym.includes('US500') ||
    sym.includes('DE30') ||
    sym.includes('UK100') ||
    sym.includes('JP225') ||
    sym.includes('NAS100') ||
    sym.includes('NASDAQ') ||
    sym.includes('USTEC')
  ) {
    return {
      pipSize: 1.0,
      pipValuePerStdLot: 1,
      minSlPips: 30,
      maxSafeSlPips: {
        '1m': 70,
        '2m': 95,
        '5m': 140,
        '10m': 190,
        '15m': 240,
        '30m': 330,
        '1h': 420,
        '2h': 560,
        '4h': 720,
        '1d': 1200,
      },
      label: 'Index (1 pt = 1 pip)',
    };
  }
  if (sym === 'ETHBTC') {
    return {
      pipSize: 0.0001,
      pipValuePerStdLot: 10,
      minSlPips: 6,
      maxSafeSlPips: OIL_CAPS,
      label: 'ETH/BTC Ratio',
    };
  }
  if (sym.includes('BTC')) {
    return {
      pipSize: 1.0,
      pipValuePerStdLot: 1,
      minSlPips: 65,
      maxSafeSlPips: BTC_CAPS,
      label: 'Bitcoin ($1 = 1 pip)',
    };
  }
  if (sym.includes('ETH')) {
    return {
      pipSize: 0.1,
      pipValuePerStdLot: 1,
      minSlPips: 90,
      maxSafeSlPips: ETH_CAPS,
      label: 'Ethereum',
    };
  }
  if (sym.includes('JPY')) {
    return {
      pipSize: 0.01,
      pipValuePerStdLot: 6.7,
      minSlPips: 6,
      maxSafeSlPips: DEFAULT_FX_CAPS,
      label: 'JPY FX Pair',
    };
  }
  if (
    sym.includes('SOL') ||
    sym.includes('BNB') ||
    sym.includes('LTC') ||
    sym.includes('XRP') ||
    sym.includes('ADA') ||
    sym.includes('DOGE') ||
    sym.includes('TRX') ||
    sym.includes('TON')
  ) {
    const pipSize =
      entryPrice >= 100 ? 0.1 : entryPrice >= 10 ? 0.01 : entryPrice >= 1 ? 0.001 : 0.0001;
    return {
      pipSize,
      pipValuePerStdLot: 1,
      minSlPips: 12,
      maxSafeSlPips: {
        '1m': 55,
        '2m': 70,
        '5m': 100,
        '10m': 135,
        '15m': 170,
        '30m': 230,
        '1h': 300,
        '2h': 410,
        '4h': 520,
        '1d': 850,
      },
      label: 'Crypto Pair',
    };
  }

  return {
    pipSize: 0.0001,
    pipValuePerStdLot: 10,
    minSlPips: 6,
    maxSafeSlPips: DEFAULT_FX_CAPS,
    label: 'FX Standard Pair',
  };
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function formatPips(pips: number): number {
  return pips >= 100 ? Math.round(pips) : Math.round(pips * 10) / 10;
}

/**
 * Computes institutional, strategy-driven Forex pip coverage with strict anti-account-wash SL caps,
 * dynamic 3-tier TP targets (TP1 secure, TP2 swing, TP3 runner), and safe 1%-risk lot sizing.
 */
export function computeSmartForexPipPlan(input: ForexPipPlanInput): ForexPipPlan {
  const {
    symbol,
    decimals,
    timeframe,
    entryPrice,
    direction,
    atr14,
    supportLevel,
    resistanceLevel,
    confidence = 65,
    adx = 20,
    strategyVotesFor = 0,
    strategyVotesAgainst = 0,
    mtfAligned = false,
    orderflowAligned = false,
    accountBalanceUsd = 1000,
    maxRiskPct = 1.0,
    selectedLotSize,
    liveSpreadPips,
    orderBlockPrice,
    liquidityPoolTarget,
    weightedScore,
  } = input;

  const isUp = direction === 'UP';
  const spec = getInstrumentPipSpec(symbol, entryPrice);
  const maxSafeSl = spec.maxSafeSlPips[timeframe] ?? spec.maxSafeSlPips['15m'];
  const spreadPipsUsed =
    typeof liveSpreadPips === 'number' && Number.isFinite(liveSpreadPips) && liveSpreadPips > 0
      ? liveSpreadPips
      : 0;
  const spreadPriceBuffer = spreadPipsUsed * spec.pipSize;

  const fallbackAtr = Math.max(entryPrice * 0.0009, spec.pipSize * spec.minSlPips * 1.4);
  const atrUnit = typeof atr14 === 'number' && atr14 > 0 ? atr14 : fallbackAtr;

  const isFastScalpTf = timeframe === '1m' || timeframe === '2m' || timeframe === '5m' || timeframe === '10m';
  // Structure-aware SL anchored slightly beyond nearby S/R or Order Block + realistic ATR noise buffer + live spread
  const spreadFloorPips = spreadPipsUsed * (isFastScalpTf ? 2.5 : 3.5);
  const atrSlMult = isFastScalpTf ? 1.15 : 1.65;
  const maxStructAtrMult = isFastScalpTf ? 1.55 : 2.4;
  const spreadBufMult = isFastScalpTf ? 1.2 : 1.5;
  let rawSlDistance = atrUnit * atrSlMult + spreadPriceBuffer * spreadBufMult;
  if (isUp && typeof orderBlockPrice === 'number' && orderBlockPrice > 0 && orderBlockPrice < entryPrice) {
    rawSlDistance = Math.max(
      rawSlDistance,
      Math.min(entryPrice - orderBlockPrice + atrUnit * 0.3 + spreadPriceBuffer * spreadBufMult, atrUnit * maxStructAtrMult + spreadPriceBuffer * spreadBufMult)
    );
  } else if (!isUp && typeof orderBlockPrice === 'number' && orderBlockPrice > 0 && orderBlockPrice > entryPrice) {
    rawSlDistance = Math.max(
      rawSlDistance,
      Math.min(orderBlockPrice - entryPrice + atrUnit * 0.3 + spreadPriceBuffer * spreadBufMult, atrUnit * maxStructAtrMult + spreadPriceBuffer * spreadBufMult)
    );
  }
  if (isUp && typeof supportLevel === 'number' && supportLevel > 0 && supportLevel < entryPrice) {
    const structDist = entryPrice - supportLevel + atrUnit * 0.3 + spreadPriceBuffer * spreadBufMult;
    rawSlDistance = Math.max(rawSlDistance, Math.min(structDist, atrUnit * maxStructAtrMult + spreadPriceBuffer * spreadBufMult));
  } else if (
    !isUp &&
    typeof resistanceLevel === 'number' &&
    resistanceLevel > 0 &&
    resistanceLevel > entryPrice
  ) {
    const structDist = resistanceLevel - entryPrice + atrUnit * 0.3 + spreadPriceBuffer * spreadBufMult;
    rawSlDistance = Math.max(rawSlDistance, Math.min(structDist, atrUnit * maxStructAtrMult + spreadPriceBuffer * spreadBufMult));
  }

  // True 1H / 2H / 4H Swing Floor: prevents tiny 6–9 pip ($1) targets on multi-hour Forex trades
  const tfSwingFactor =
    timeframe === '1d'
      ? 0.42
      : timeframe === '4h'
        ? 0.34
        : timeframe === '2h'
          ? 0.27
          : timeframe === '1h'
            ? 0.22
            : timeframe === '30m'
              ? 0.16
              : 0;
  const swingMinSlFloor = tfSwingFactor > 0 ? Math.max(spec.minSlPips, maxSafeSl * tfSwingFactor) : spec.minSlPips;

  const rawSlPips = rawSlDistance / spec.pipSize;
  const cappedSpreadFloorPips = Math.min(spreadFloorPips, maxSafeSl * 0.45);
  const effectiveMinSlPips = Math.min(maxSafeSl, Math.max(swingMinSlFloor, cappedSpreadFloorPips));
  const wasSlCapped = rawSlPips > maxSafeSl || spreadFloorPips > maxSafeSl * 0.45;
  const clampedSlPips = Math.max(spec.minSlPips > maxSafeSl ? maxSafeSl : effectiveMinSlPips, Math.min(maxSafeSl, rawSlPips));
  const slDistance = clampedSlPips * spec.pipSize;

  // Strategy + 40-Book + 0-100 Weighted Score confluence determines TP1/TP2/TP3 targets
  let edgeScore = 0;
  if (confidence >= 80) edgeScore += 32;
  else if (confidence >= 70) edgeScore += 22;
  else if (confidence >= 60) edgeScore += 12;
  if (typeof weightedScore === 'number' && weightedScore >= 75) edgeScore += 18;
  else if (typeof weightedScore === 'number' && weightedScore >= 62) edgeScore += 8;

  if (adx >= 30) edgeScore += 22;
  else if (adx >= 22) edgeScore += 14;
  else if (adx >= 17) edgeScore += 6;

  if (mtfAligned) edgeScore += 20;
  if (orderflowAligned) edgeScore += 14;

  const netVotes = strategyVotesFor - strategyVotesAgainst;
  if (netVotes >= 4) edgeScore += 16;
  else if (netVotes >= 2) edgeScore += 10;
  else if (netVotes >= 1) edgeScore += 5;

  let runnerTier: ForexPipPlan['runnerTier'] = 'BASE';
  let tp1Mult = 1.2; // 1:1.2 safe Break-Even target
  let tp2Mult = 2.2; // 1:2.2 main institutional target
  let tp3Mult = 3.2; // 1:3.2 runner target
  let runnerTierLabelEn = 'Valid Setup (1:1.2 / 1:2.2 / 1:3.2)';
  let runnerTierLabelUr = 'مناسب سیٹ اپ (1:1.2 / 1:2.2 / 1:3.2)';

  if (edgeScore >= 72) {
    runnerTier = 'A_PLUS_RUNNER';
    tp1Mult = 1.5;
    tp2Mult = 2.8;
    tp3Mult = 4.5;
    runnerTierLabelEn = 'A+ Big Runner';
    runnerTierLabelUr = 'A+ لانگ رنر ٹریڈ';
  } else if (edgeScore >= 46) {
    runnerTier = 'STRONG';
    tp1Mult = 1.4;
    tp2Mult = 2.4;
    tp3Mult = 3.6;
    runnerTierLabelEn = 'Strong Swing';
    runnerTierLabelUr = 'مضبوط سوئنگ ٹریڈ';
  }

  let tp1Distance = slDistance * tp1Mult;
  let tp2Distance = slDistance * tp2Mult;
  let tp3Distance = slDistance * tp3Mult;

  // True Market-Structure Target Expansion (fixes tiny TP1/TP2 on 15m/20m/30m swing charts!):
  // Expand TP2 toward genuine opposing Resistance/Support or liquidityPoolTarget (up to 5.2R max)
  // rather than artificially cutting targets short below where the chart actually moves.
  const structTargetPrice =
    typeof liquidityPoolTarget === 'number' && liquidityPoolTarget > 0
      ? liquidityPoolTarget
      : isUp
        ? resistanceLevel
        : supportLevel;
  if (typeof structTargetPrice === 'number' && structTargetPrice > 0) {
    const structDist = isUp ? structTargetPrice - entryPrice : entryPrice - structTargetPrice;
    const frontRunBuffer = spec.pipSize * 1.5;
    const usableStructDist = structDist - frontRunBuffer;
    const isSwingTf = timeframe === '1h' || timeframe === '2h' || timeframe === '4h' || timeframe === '1d';
    const isLongerTf = timeframe === '15m' || timeframe === '30m' || isSwingTf;
    const maxStructTp2 = slDistance * (isSwingTf ? 5.2 : isLongerTf ? 4.2 : isFastScalpTf ? 1.9 : 3.2);
    const tp3StretchFactor = isFastScalpTf ? 1.25 : 1.38;
    if (usableStructDist > tp2Distance && usableStructDist <= maxStructTp2) {
      tp2Distance = usableStructDist;
      tp1Distance = Math.max(tp1Distance, tp2Distance * 0.55);
      tp3Distance = Math.max(tp3Distance, tp2Distance * tp3StretchFactor);
    } else if (usableStructDist > maxStructTp2) {
      // Structure is very far out — step TP1/TP2 smoothly outward within realistic cap
      tp2Distance = Math.max(tp2Distance, maxStructTp2 * 0.78);
      tp1Distance = Math.max(tp1Distance, tp2Distance * 0.55);
      tp3Distance = Math.min(maxStructTp2 * 1.15, Math.max(tp3Distance, maxStructTp2));
    }
  }

  // Unconditionally cap fast scalps (1m/2m/5m/10m) so TP1/TP2/TP3 stay inside real intraday candle ranges
  if (isFastScalpTf) {
    tp1Distance = Math.min(tp1Distance, slDistance * 1.25);
    tp2Distance = Math.min(tp2Distance, slDistance * 1.85);
    tp3Distance = Math.min(tp3Distance, slDistance * 2.4);
  }

  // Ensure multi-hour swing trades (1H/2H/4H) extract meaningful swing pips (1.5R / 2.8R / 4.2R minimum)
  if (timeframe === '1h' || timeframe === '2h' || timeframe === '4h') {
    tp1Distance = Math.max(tp1Distance, slDistance * (timeframe === '1h' ? 1.5 : 1.65));
    tp2Distance = Math.max(tp2Distance, slDistance * (timeframe === '1h' ? 2.75 : 3.1));
    tp3Distance = Math.max(tp3Distance, slDistance * (timeframe === '1h' ? 4.2 : 4.8));
  }

  // Strictly guarantee monotonic distances so SL/TP1/TP2/TP3 never collide or invert on rounding
  const minTick = Math.max(Math.pow(10, -decimals), spec.pipSize * 0.1);
  const safeSlDist = Math.max(slDistance, minTick * 2);
  const safeTp1Dist = Math.max(tp1Distance, minTick * 2);
  const safeTp2Dist = Math.max(tp2Distance, safeTp1Dist + minTick);
  const safeTp3Dist = Math.max(tp3Distance, safeTp2Dist + minTick);

  const slPrice = roundTo(isUp ? entryPrice - safeSlDist : entryPrice + safeSlDist, decimals);
  const tp1Price = roundTo(isUp ? entryPrice + safeTp1Dist : entryPrice - safeTp1Dist, decimals);
  const tp2Price = roundTo(isUp ? entryPrice + safeTp2Dist : entryPrice - safeTp2Dist, decimals);
  const tp3Price = roundTo(isUp ? entryPrice + safeTp3Dist : entryPrice - safeTp3Dist, decimals);

  tp1Distance = safeTp1Dist;
  tp2Distance = safeTp2Dist;
  tp3Distance = safeTp3Dist;

  const effTp1Mult = tp1Distance / Math.max(slDistance, 1e-9);
  const effTp2Mult = tp2Distance / Math.max(slDistance, 1e-9);
  const effTp3Mult = tp3Distance / Math.max(slDistance, 1e-9);

  const slPips = formatPips(clampedSlPips);
  const tp1Pips = formatPips(clampedSlPips * effTp1Mult);
  const tp2Pips = formatPips(clampedSlPips * effTp2Mult);
  const tp3Pips = formatPips(clampedSlPips * effTp3Mult);

  const safeBalance = Math.max(50, accountBalanceUsd);
  const safeRiskPct = Math.max(0.25, Math.min(3.0, maxRiskPct));
  const maxSafeRiskUsd = roundTo(safeBalance * (safeRiskPct / 100), 2);

  const usdPerPipAtStdLot = spec.pipValuePerStdLot;
  const safeLotRaw = maxSafeRiskUsd / Math.max(0.01, slPips * usdPerPipAtStdLot);
  const recommendedLotSize = Math.max(0.01, Math.min(5.0, Math.floor(safeLotRaw * 100) / 100));

  const lot = Math.max(0.01, selectedLotSize);
  const slUsd = roundTo(slPips * usdPerPipAtStdLot * lot, 2);
  const tp1Usd = roundTo(tp1Pips * usdPerPipAtStdLot * lot, 2);
  const tp2Usd = roundTo(tp2Pips * usdPerPipAtStdLot * lot, 2);
  const tp3Usd = roundTo(tp3Pips * usdPerPipAtStdLot * lot, 2);
  const riskPctAtSelectedLot = roundTo((slUsd / safeBalance) * 100, 1);
  const isSelectedLotOverRisk = slUsd > maxSafeRiskUsd * 1.6;

  const riskRewardTp1 = `1:${effTp1Mult.toFixed(1)}`;
  const riskRewardTp2 = `1:${effTp2Mult.toFixed(1)}`;
  const riskRewardTp3 = `1:${effTp3Mult.toFixed(1)}`;

  const dirWord = isUp ? 'BUY' : 'SELL';
  const breakEvenRuleEn = `When TP1 (+${tp1Pips} pips) hits, book 50% profit & move SL to Entry (0 risk) while TP2/TP3 runs.`;
  const breakEvenRuleUr = `جب TP1 (+${tp1Pips} پپس) ہٹ ہو، آدھا پرافٹ نکالیں اور SL کو انٹری پر لے آئیں (زیرو رسک)، باقی TP2/TP3 تک چلائیں۔`;

  const voiceSummaryEn = `Safe stop loss ${slPips} pips, TP1 ${tp1Pips} pips, TP2 ${tp2Pips} pips, runner TP3 ${tp3Pips} pips. Safe lot ${recommendedLotSize.toFixed(2)}.`;
  const voiceSummaryUr = `Safe stop loss ${slPips} pips, TP1 ${tp1Pips} pips, TP2 ${tp2Pips} pips, aur runner TP3 ${tp3Pips} pips. Safe lot ${recommendedLotSize.toFixed(2)}. ${dirWord} risk protect karein.`;

  return {
    symbol,
    direction,
    entryPrice,
    pipSize: spec.pipSize,
    pipValuePerStdLot: usdPerPipAtStdLot,
    slPrice,
    tp1Price,
    tp2Price,
    tp3Price,
    slPips,
    tp1Pips,
    tp2Pips,
    tp3Pips,
    slUsd,
    tp1Usd,
    tp2Usd,
    tp3Usd,
    maxSafeRiskUsd,
    riskPctAtSelectedLot,
    recommendedLotSize,
    isSelectedLotOverRisk,
    wasSlCapped,
    riskRewardTp1,
    riskRewardTp2,
    riskRewardTp3,
    riskRewardLabel: riskRewardTp3,
    runnerTier,
    runnerTierLabelEn,
    runnerTierLabelUr,
    breakEvenRuleEn,
    breakEvenRuleUr,
    voiceSummaryEn,
    voiceSummaryUr,
    spreadPipsUsed,
    priceMovePctTp2: entryPrice > 0 ? roundTo((tp2Distance / entryPrice) * 100, 3) : 0,
  };
}
