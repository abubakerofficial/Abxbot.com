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
  '1m': 10,
  '2m': 12,
  '5m': 16,
  '15m': 26,
  '1h': 45,
  '4h': 85,
  '1d': 140,
};

const GOLD_CAPS: Record<Timeframe, number> = {
  '1m': 22,
  '2m': 28,
  '5m': 38,
  '15m': 60,
  '1h': 110,
  '4h': 220,
  '1d': 350,
};

const SILVER_CAPS: Record<Timeframe, number> = {
  '1m': 10,
  '2m': 13,
  '5m': 18,
  '15m': 30,
  '1h': 55,
  '4h': 95,
  '1d': 160,
};

const OIL_CAPS: Record<Timeframe, number> = {
  '1m': 18,
  '2m': 22,
  '5m': 30,
  '15m': 50,
  '1h': 95,
  '4h': 180,
  '1d': 280,
};

const BTC_CAPS: Record<Timeframe, number> = {
  '1m': 110,
  '2m': 140,
  '5m': 190,
  '15m': 320,
  '1h': 620,
  '4h': 1150,
  '1d': 1900,
};

const ETH_CAPS: Record<Timeframe, number> = {
  '1m': 90,
  '2m': 110,
  '5m': 150,
  '15m': 250,
  '1h': 480,
  '4h': 880,
  '1d': 1500,
};

export function getInstrumentPipSpec(symbol: string, entryPrice: number): InstrumentPipSpec {
  const sym = symbol.toUpperCase();

  if (sym.includes('PAXG') || sym.includes('XAU')) {
    return {
      pipSize: 0.1,
      pipValuePerStdLot: 10,
      minSlPips: 6,
      maxSafeSlPips: GOLD_CAPS,
      label: 'Gold (10 pts = 1 pip)',
    };
  }
  if (sym.includes('XAG')) {
    return {
      pipSize: 0.01,
      pipValuePerStdLot: 50,
      minSlPips: 3,
      maxSafeSlPips: SILVER_CAPS,
      label: 'Silver',
    };
  }
  if (sym.includes('CRUDE') || sym.includes('BRENT')) {
    return {
      pipSize: 0.01,
      pipValuePerStdLot: 10,
      minSlPips: 5,
      maxSafeSlPips: OIL_CAPS,
      label: 'Crude Oil',
    };
  }
  if (sym.includes('XPT') || sym.includes('XPD')) {
    return {
      pipSize: 0.1,
      pipValuePerStdLot: 10,
      minSlPips: 10,
      maxSafeSlPips: OIL_CAPS,
      label: sym.includes('XPT') ? 'Platinum' : 'Palladium',
    };
  }
  if (sym.includes('XCU') || sym.includes('XNI') || sym.includes('XPB') || sym.includes('XAL') || sym.includes('XZN')) {
    return {
      pipSize: 1.0,
      pipValuePerStdLot: 1,
      minSlPips: 10,
      maxSafeSlPips: {
        '1m': 30,
        '2m': 45,
        '5m': 75,
        '15m': 140,
        '1h': 250,
        '4h': 420,
        '1d': 700,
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
      minSlPips: 15,
      maxSafeSlPips: {
        '1m': 45,
        '2m': 60,
        '5m': 90,
        '15m': 160,
        '1h': 280,
        '4h': 480,
        '1d': 800,
      },
      label: 'Index (1 pt = 1 pip)',
    };
  }
  if (sym === 'ETHBTC') {
    return {
      pipSize: 0.0001,
      pipValuePerStdLot: 10,
      minSlPips: 3,
      maxSafeSlPips: OIL_CAPS,
      label: 'ETH/BTC Ratio',
    };
  }
  if (sym.includes('BTC')) {
    return {
      pipSize: 1.0,
      pipValuePerStdLot: 1,
      minSlPips: 25,
      maxSafeSlPips: BTC_CAPS,
      label: 'Bitcoin ($1 = 1 pip)',
    };
  }
  if (sym.includes('ETH')) {
    return {
      pipSize: 0.1,
      pipValuePerStdLot: 1,
      minSlPips: 18,
      maxSafeSlPips: ETH_CAPS,
      label: 'Ethereum',
    };
  }
  if (sym.includes('JPY')) {
    return {
      pipSize: 0.01,
      pipValuePerStdLot: 6.7,
      minSlPips: 3,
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
      minSlPips: 5,
      maxSafeSlPips: {
        '1m': 35,
        '2m': 45,
        '5m': 65,
        '15m': 110,
        '1h': 200,
        '4h': 360,
        '1d': 600,
      },
      label: 'Crypto Pair',
    };
  }

  return {
    pipSize: 0.0001,
    pipValuePerStdLot: 10,
    minSlPips: 3,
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

  // Structure-aware SL anchored slightly beyond nearby S/R or Order Block + ATR noise buffer + live Exness spread
  let rawSlDistance = atrUnit * 1.25 + spreadPriceBuffer;
  if (isUp && typeof orderBlockPrice === 'number' && orderBlockPrice > 0 && orderBlockPrice < entryPrice) {
    rawSlDistance = Math.max(rawSlDistance, Math.min(entryPrice - orderBlockPrice + atrUnit * 0.2 + spreadPriceBuffer, atrUnit * 2.1 + spreadPriceBuffer));
  } else if (!isUp && typeof orderBlockPrice === 'number' && orderBlockPrice > 0 && orderBlockPrice > entryPrice) {
    rawSlDistance = Math.max(rawSlDistance, Math.min(orderBlockPrice - entryPrice + atrUnit * 0.2 + spreadPriceBuffer, atrUnit * 2.1 + spreadPriceBuffer));
  }
  if (isUp && typeof supportLevel === 'number' && supportLevel > 0 && supportLevel < entryPrice) {
    const structDist = entryPrice - supportLevel + atrUnit * 0.25 + spreadPriceBuffer;
    rawSlDistance = Math.max(rawSlDistance, Math.min(structDist, atrUnit * 2.2 + spreadPriceBuffer));
  } else if (
    !isUp &&
    typeof resistanceLevel === 'number' &&
    resistanceLevel > 0 &&
    resistanceLevel > entryPrice
  ) {
    const structDist = resistanceLevel - entryPrice + atrUnit * 0.25 + spreadPriceBuffer;
    rawSlDistance = Math.max(rawSlDistance, Math.min(structDist, atrUnit * 2.2 + spreadPriceBuffer));
  }

  const rawSlPips = rawSlDistance / spec.pipSize;
  const wasSlCapped = rawSlPips > maxSafeSl;
  const clampedSlPips = Math.max(spec.minSlPips, Math.min(maxSafeSl, rawSlPips));
  const slDistance = clampedSlPips * spec.pipSize;

  // Strategy + 32-Book + 0-100 Weighted Score confluence determines TP2/TP3 runner targets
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
  let tp1Mult = 1.0; // ~1:1 R:R safe Break-Even target
  let tp2Mult = 2.0; // ~1:2 R:R main target
  let tp3Mult = 3.0; // ~1:3 R:R runner target
  let runnerTierLabelEn = 'Valid Setup (1:1 / 1:2 / 1:3)';
  let runnerTierLabelUr = 'مناسب سیٹ اپ (1:1 / 1:2 / 1:3)';

  if (edgeScore >= 72) {
    runnerTier = 'A_PLUS_RUNNER';
    tp1Mult = 1.2;
    tp2Mult = 2.5;
    tp3Mult = 4.5;
    runnerTierLabelEn = 'A+ Big Runner';
    runnerTierLabelUr = 'A+ لانگ رنر ٹریڈ';
  } else if (edgeScore >= 46) {
    runnerTier = 'STRONG';
    tp1Mult = 1.2;
    tp2Mult = 2.2;
    tp3Mult = 3.4;
    runnerTierLabelEn = 'Strong Swing';
    runnerTierLabelUr = 'مضبوط سوئنگ ٹریڈ';
  }

  let tp1Distance = slDistance * tp1Mult;
  let tp2Distance = slDistance * tp2Mult;
  const tp3Distance = slDistance * tp3Mult;

  // Optionally tuck TP2 slightly ahead of an opposing major liquidity pool if between 1.5R and 2.5R
  if (typeof liquidityPoolTarget === 'number' && liquidityPoolTarget > 0) {
    const poolDist = isUp ? liquidityPoolTarget - entryPrice : entryPrice - liquidityPoolTarget;
    if (poolDist > slDistance * 1.55 && poolDist < tp2Distance) {
      tp2Distance = Math.max(tp1Distance * 1.2, poolDist - spec.pipSize * 1.5);
    }
  }

  const slPrice = roundTo(isUp ? entryPrice - slDistance : entryPrice + slDistance, decimals);
  const tp1Price = roundTo(isUp ? entryPrice + tp1Distance : entryPrice - tp1Distance, decimals);
  const tp2Price = roundTo(isUp ? entryPrice + tp2Distance : entryPrice - tp2Distance, decimals);
  const tp3Price = roundTo(isUp ? entryPrice + tp3Distance : entryPrice - tp3Distance, decimals);

  const slPips = formatPips(clampedSlPips);
  const tp1Pips = formatPips(clampedSlPips * tp1Mult);
  const tp2Pips = formatPips(clampedSlPips * tp2Mult);
  const tp3Pips = formatPips(clampedSlPips * tp3Mult);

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

  const riskRewardTp1 = `1:${tp1Mult.toFixed(1)}`;
  const riskRewardTp2 = `1:${tp2Mult.toFixed(1)}`;
  const riskRewardTp3 = `1:${tp3Mult.toFixed(1)}`;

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
