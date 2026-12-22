import type { Candle, TradeDirection } from '../types/trading.ts';

export type ReversalSeverity = 'NONE' | 'CAUTION' | 'REVERSE_EXIT';

export interface ReversalCheckInput {
  assetName: string;
  direction: TradeDirection;
  entryPrice: number;
  currentPrice: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
  recentCandles?: Candle[];
  atr14?: number | null;
  elapsedMs: number;
  expirySeconds: number;
  decimals?: number;
}

export interface ReversalAlertResult {
  level: ReversalSeverity;
  adverseDistance: number;
  adversePctOfSl: number;
  opposingCandles: number;
  reasonEn: string;
  reasonUr: string;
  voiceEn: string;
  voiceUr: string;
}

const NO_REVERSAL: ReversalAlertResult = {
  level: 'NONE',
  adverseDistance: 0,
  adversePctOfSl: 0,
  opposingCandles: 0,
  reasonEn: '',
  reasonUr: '',
  voiceEn: '',
  voiceUr: '',
};

/**
 * Evaluates whether an open/locked trade is experiencing a genuine directional reversal
 * (not a normal 1-tick spread flicker) so traders can exit early and protect capital.
 */
export function evaluateOpenTradeReversal(input: ReversalCheckInput): ReversalAlertResult {
  const {
    assetName,
    direction,
    entryPrice,
    currentPrice,
    stopLoss,
    recentCandles = [],
    atr14,
    elapsedMs,
    expirySeconds,
    decimals = 5,
  } = input;

  if (entryPrice <= 0 || currentPrice <= 0) return NO_REVERSAL;

  // Brief grace period after entry so normal entry spread never triggers false exit alarms
  const minGraceMs =
    expirySeconds <= 30
      ? Math.max(3000, Math.round(expirySeconds * 200))
      : expirySeconds <= 180
        ? 8000
        : 15000;
  if (elapsedMs < minGraceMs) return NO_REVERSAL;

  const isUp = direction === 'UP';
  const signedMove = isUp ? currentPrice - entryPrice : entryPrice - currentPrice;
  if (signedMove >= 0) return NO_REVERSAL;

  const adverseDistance = Math.abs(signedMove);
  const slDistance =
    typeof stopLoss === 'number' && stopLoss > 0 && ((isUp && stopLoss < entryPrice) || (!isUp && stopLoss > entryPrice))
      ? Math.abs(entryPrice - stopLoss)
      : 0;

  const fallbackAtr =
    typeof atr14 === 'number' && atr14 > 0
      ? atr14
      : Math.max(entryPrice * (expirySeconds <= 120 ? 0.0005 : 0.0011), 1e-6);

  const effectiveRiskBand = slDistance > 0 ? slDistance : fallbackAtr * 1.15;
  const adversePctOfSl = Math.min(200, Math.round((adverseDistance / Math.max(effectiveRiskBand, 1e-9)) * 100));

  // Count how many recent candles strongly oppose our trade direction
  let opposingCandles = 0;
  let strongOpposingBody = false;
  const tail = recentCandles.slice(-3);
  for (let i = tail.length - 1; i >= 0; i -= 1) {
    const c = tail[i];
    const body = c.close - c.open;
    const range = Math.max(c.high - c.low, 1e-9);
    const bodyRatio = Math.abs(body) / range;
    const opposes = isUp ? body < 0 : body > 0;
    if (opposes && bodyRatio >= 0.35) {
      opposingCandles += 1;
      if (i === tail.length - 1 && Math.abs(body) >= fallbackAtr * 0.55) {
        strongOpposingBody = true;
      }
    } else if (i === tail.length - 1) {
      break;
    }
  }

  const oppDirEn = isUp ? 'DOWN' : 'UP';
  const oppDirUr = isUp ? 'نیچے (DOWN)' : 'اوپر (UP)';
  const origDirEn = isUp ? 'UP' : 'DOWN';
  const origDirUr = isUp ? 'اپ (UP)' : 'ڈاؤن (DOWN)';
  const priceText = currentPrice.toFixed(Math.max(2, Math.min(5, decimals)));

  const hardReversal =
    (adversePctOfSl >= 65 && (opposingCandles >= 2 || strongOpposingBody)) ||
    adversePctOfSl >= 85;

  if (hardReversal) {
    return {
      level: 'REVERSE_EXIT',
      adverseDistance,
      adversePctOfSl,
      opposingCandles,
      reasonEn: `REVERSAL ALERT: Market flipped ${oppDirEn} against your ${origDirEn} trade (${adversePctOfSl}% toward invalidation @ ${priceText}). Consider closing early to protect capital.`,
      reasonUr: `مارکیٹ الٹ گئی ہے! آپ کی ${origDirUr} ٹریڈ کے خلاف مارکیٹ ${oppDirUr} جا رہی ہے (${adversePctOfSl}% رسک زون @ ${priceText}) — نقصان سے بچنے کے لیے جلدی کینسل یا کلوز کرنے پر غور کریں۔`,
      voiceEn: `Reversal warning! ${assetName} moved ${oppDirEn} against your ${origDirEn} trade. Consider closing early to protect capital.`,
      voiceUr: `Reversal alert! ${assetName} trade ke khilaf ${oppDirEn} ja rahi hai. Early exit consider karein.`,
    };
  }

  if (adversePctOfSl >= 42 && (opposingCandles >= 1 || strongOpposingBody)) {
    return {
      level: 'CAUTION',
      adverseDistance,
      adversePctOfSl,
      opposingCandles,
      reasonEn: `CAUTION: Pullback moving ${oppDirEn} (${adversePctOfSl}% of SL zone) against ${origDirEn}. Watch closely before adding.`,
      reasonUr: `احتیاط: مارکیٹ ${origDirUr} کے خلاف ${oppDirUr} پل بیک کر رہی ہے (${adversePctOfSl}% رسک زون) — دھیان سے دیکھیں۔`,
      voiceEn: '',
      voiceUr: '',
    };
  }

  return NO_REVERSAL;
}
