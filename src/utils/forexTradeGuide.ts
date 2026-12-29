import { getInstrumentPipSpec } from './forexRiskEngine.ts';

export interface ForexTradeGuideInput {
  symbol: string;
  direction: 'UP' | 'DOWN';
  entryPrice: number;
  currentPrice: number;
  stopLoss?: number | null;
  takeProfit1?: number | null;
  takeProfit2?: number | null;
  takeProfit3?: number | null;
  lotSize?: number;
  leverage?: number;
}

export interface ForexTradeGuideSummary {
  symbol: string;
  direction: 'UP' | 'DOWN';
  pipSize: number;
  lotSize: number;
  leverage: number;
  contractUnits: number;
  marginRequiredUsd: number;
  pipValueUsd: number;
  entryPrice: number;
  currentPrice: number;
  livePips: number;
  liveUsd: number;
  slPrice: number | null;
  slPips: number | null;
  slUsd: number | null;
  tp1Price: number | null;
  tp1Pips: number | null;
  tp1Usd: number | null;
  tp2Price: number | null;
  tp2Pips: number | null;
  tp2Usd: number | null;
  tp3Price: number | null;
  tp3Pips: number | null;
  tp3Usd: number | null;
  rr1: string | null;
  rr2: string | null;
  /** 0 = at SL, 50 = at Entry, 100 = at TP1 (clamped 0..100 for progress bar) */
  barPositionPct: number;
  /** Signed progress: -100 at SL, 0 at Entry, +100 at TP1 */
  signedProgressPct: number;
  statusZone: 'SL_HIT' | 'LOSS' | 'ENTRY' | 'PROFIT' | 'TP1_HIT' | 'TP2_HIT';
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function getContractUnitsForSymbol(symbol: string): number {
  const sym = symbol.toUpperCase();
  if (sym.includes('PAXG') || sym.includes('XAU')) return 100;
  if (sym.includes('XAG')) return 5_000;
  if (sym.includes('CRUDE') || sym.includes('BRENT') || sym.includes('OIL')) return 1_000;
  if (sym.includes('BTC') || sym.includes('ETH') || sym.includes('SOL') || sym.includes('BNB') || sym.includes('XRP')) return 1;
  if (sym.includes('US30') || sym.includes('NAS') || sym.includes('USTEC') || sym.includes('SPX') || sym.includes('UK100')) return 1;
  return 100_000;
}

export function estimateMarginRequiredUsd(
  symbol: string,
  entryPrice: number,
  lotSize: number,
  leverage = 500
): { contractUnits: number; marginRequiredUsd: number } {
  const contractUnits = getContractUnitsForSymbol(symbol);
  const safeLev = Number.isFinite(leverage) && leverage >= 1 ? leverage : 500;
  const sym = symbol.toUpperCase();
  // USD-quoted (EURUSD, GBPUSD, AUDUSD, NZDUSD, XAUUSD, BTCUSD): notional = units * lot * price
  // USD-base (USDJPY, USDCAD, USDCHF, USDPKR...): notional in USD = units * lot
  const isUsdBase =
    sym.startsWith('USD') && !sym.startsWith('USDT') && !sym.includes('US30');
  const isJpyCrossNonUsd =
    !isUsdBase && sym.endsWith('JPY') && !sym.startsWith('BTC') && !sym.startsWith('XAU');
  let notionalUsd = contractUnits * lotSize * entryPrice;
  if (isUsdBase) {
    notionalUsd = contractUnits * lotSize;
  } else if (isJpyCrossNonUsd) {
    // Convert JPY-quoted cross roughly via ~150 JPY/USD approximation when live FX rate isn't passed
    notionalUsd = (contractUnits * lotSize * entryPrice) / 150;
  }
  const marginRequiredUsd = round2(Math.max(0.01, notionalUsd / safeLev));
  return { contractUnits, marginRequiredUsd };
}

/**
 * Computes beginner-friendly live Stop Loss, Take Profit, Pips covered, Margin required,
 * and estimated USD P/L reusing the canonical instrument pip specs from forexRiskEngine.ts.
 */
export function computeForexTradeGuide(input: ForexTradeGuideInput): ForexTradeGuideSummary | null {
  const { symbol, direction, entryPrice } = input;
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) return null;

  const currentPrice =
    Number.isFinite(input.currentPrice) && input.currentPrice > 0 ? input.currentPrice : entryPrice;
  const spec = getInstrumentPipSpec(symbol, entryPrice);
  const pipSize = spec.pipSize > 0 ? spec.pipSize : 0.0001;
  const lotSize =
    typeof input.lotSize === 'number' && Number.isFinite(input.lotSize) && input.lotSize > 0
      ? input.lotSize
      : 0.01;
  const leverage =
    typeof input.leverage === 'number' && Number.isFinite(input.leverage) && input.leverage >= 1
      ? input.leverage
      : 500;
  const { contractUnits, marginRequiredUsd } = estimateMarginRequiredUsd(
    symbol,
    entryPrice,
    lotSize,
    leverage
  );
  const pipValueUsd = spec.pipValuePerStdLot * lotSize;
  const isUp = direction === 'UP';

  const signedDiff = isUp ? currentPrice - entryPrice : entryPrice - currentPrice;
  const livePips = round1(signedDiff / pipSize);
  const liveUsd = round2(livePips * pipValueUsd);

  // Enforce strict directional sanity:
  // BUY (UP):  SL < Entry < TP1 < TP2 < TP3
  // SELL (DOWN): SL > Entry > TP1 > TP2 > TP3
  const validSl =
    typeof input.stopLoss === 'number' &&
    Number.isFinite(input.stopLoss) &&
    input.stopLoss > 0 &&
    (isUp ? input.stopLoss < entryPrice : input.stopLoss > entryPrice)
      ? input.stopLoss
      : null;
  const validTp1 =
    typeof input.takeProfit1 === 'number' &&
    Number.isFinite(input.takeProfit1) &&
    input.takeProfit1 > 0 &&
    (isUp ? input.takeProfit1 > entryPrice : input.takeProfit1 < entryPrice)
      ? input.takeProfit1
      : null;
  const validTp2 =
    typeof input.takeProfit2 === 'number' &&
    Number.isFinite(input.takeProfit2) &&
    input.takeProfit2 > 0 &&
    (isUp ? input.takeProfit2 > entryPrice : input.takeProfit2 < entryPrice) &&
    (validTp1 === null || (isUp ? input.takeProfit2 >= validTp1 : input.takeProfit2 <= validTp1))
      ? input.takeProfit2
      : null;
  const validTp3 =
    typeof input.takeProfit3 === 'number' &&
    Number.isFinite(input.takeProfit3) &&
    input.takeProfit3 > 0 &&
    (isUp ? input.takeProfit3 > entryPrice : input.takeProfit3 < entryPrice) &&
    (validTp2 === null || (isUp ? input.takeProfit3 >= validTp2 : input.takeProfit3 <= validTp2))
      ? input.takeProfit3
      : null;

  const slPips = validSl !== null ? round1(Math.abs(entryPrice - validSl) / pipSize) : null;
  const slUsd = slPips !== null ? round2(slPips * pipValueUsd) : null;

  const tp1Pips = validTp1 !== null ? round1(Math.abs(validTp1 - entryPrice) / pipSize) : null;
  const tp1Usd = tp1Pips !== null ? round2(tp1Pips * pipValueUsd) : null;

  const tp2Pips = validTp2 !== null ? round1(Math.abs(validTp2 - entryPrice) / pipSize) : null;
  const tp2Usd = tp2Pips !== null ? round2(tp2Pips * pipValueUsd) : null;

  const tp3Pips = validTp3 !== null ? round1(Math.abs(validTp3 - entryPrice) / pipSize) : null;
  const tp3Usd = tp3Pips !== null ? round2(tp3Pips * pipValueUsd) : null;

  const rr1 =
    slPips && slPips > 0 && tp1Pips && tp1Pips > 0 ? `1:${(tp1Pips / slPips).toFixed(1)}` : null;
  const rr2 =
    slPips && slPips > 0 && tp2Pips && tp2Pips > 0 ? `1:${(tp2Pips / slPips).toFixed(1)}` : null;

  let signedProgressPct = 0;
  if (livePips > 0 && tp1Pips && tp1Pips > 0) {
    signedProgressPct = Math.min(100, Math.round((livePips / tp1Pips) * 100));
  } else if (livePips < 0 && slPips && slPips > 0) {
    signedProgressPct = Math.max(-100, Math.round((livePips / slPips) * 100));
  }
  const barPositionPct = Math.max(0, Math.min(100, Math.round(50 + signedProgressPct * 0.5)));

  let statusZone: ForexTradeGuideSummary['statusZone'] = 'ENTRY';
  if (validTp2 !== null && ((isUp && currentPrice >= validTp2) || (!isUp && currentPrice <= validTp2))) {
    statusZone = 'TP2_HIT';
  } else if (validTp1 !== null && ((isUp && currentPrice >= validTp1) || (!isUp && currentPrice <= validTp1))) {
    statusZone = 'TP1_HIT';
  } else if (validSl !== null && ((isUp && currentPrice <= validSl) || (!isUp && currentPrice >= validSl))) {
    statusZone = 'SL_HIT';
  } else if (livePips > 0.2) {
    statusZone = 'PROFIT';
  } else if (livePips < -0.2) {
    statusZone = 'LOSS';
  }

  return {
    symbol,
    direction,
    pipSize,
    lotSize,
    leverage,
    contractUnits,
    marginRequiredUsd,
    pipValueUsd,
    entryPrice,
    currentPrice,
    livePips,
    liveUsd,
    slPrice: validSl,
    slPips,
    slUsd,
    tp1Price: validTp1,
    tp1Pips,
    tp1Usd,
    tp2Price: validTp2,
    tp2Pips,
    tp2Usd,
    tp3Price: validTp3,
    tp3Pips,
    tp3Usd,
    rr1,
    rr2,
    barPositionPct,
    signedProgressPct,
    statusZone,
  };
}
