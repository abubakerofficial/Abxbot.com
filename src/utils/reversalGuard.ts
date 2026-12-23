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
  marketSignalFlip?: TradeDirection | null;
  mode?: 'binary' | 'forex';
}

export interface ReversalAlertResult {
  level: ReversalSeverity;
  adverseDistance: number;
  adversePctOfSl: number;
  opposingCandles: number;
  headlineEn: string;
  headlineUr: string;
  reasonEn: string;
  reasonUr: string;
  voiceEn: string;
  voiceUr: string;
  oppositeDirection: TradeDirection | null;
}

const NO_REVERSAL: ReversalAlertResult = {
  level: 'NONE',
  adverseDistance: 0,
  adversePctOfSl: 0,
  opposingCandles: 0,
  headlineEn: '',
  headlineUr: '',
  reasonEn: '',
  reasonUr: '',
  voiceEn: '',
  voiceUr: '',
  oppositeDirection: null,
};

/**
 * Evaluates whether an open/locked trade is experiencing a genuine directional reversal
 * (not a normal 1-tick spread flicker) so traders can cancel/exit early and protect capital.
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
    marketSignalFlip = null,
    mode,
  } = input;

  if (entryPrice <= 0 || currentPrice <= 0) return NO_REVERSAL;

  // Never interrupt running Quotex OTC / short binary trades (<= 5m) with mid-trade cancel alarms.
  if (mode === 'binary' || expirySeconds <= 300) {
    return NO_REVERSAL;
  }

  // Longer grace period on Forex trades so normal entry spread & initial retracements never trigger false exit alarms
  const minGraceMs = expirySeconds >= 3600 ? 20_000 : 15_000;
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
      if (i === tail.length - 1 && Math.abs(body) >= fallbackAtr * 0.5) {
        strongOpposingBody = true;
      }
    } else if (i === tail.length - 1) {
      break;
    }
  }

  const oppositeDirection: TradeDirection = isUp ? 'DOWN' : 'UP';
  const oppDirEn = isUp ? 'DOWN / SELL' : 'UP / BUY';
  const oppDirUr = isUp ? 'نیچے (DOWN / SELL)' : 'اوپر (UP / BUY)';
  const origDirEn = isUp ? 'UP / BUY' : 'DOWN / SELL';
  const origDirUr = isUp ? 'اپ (UP / BUY)' : 'ڈاؤن (DOWN / SELL)';
  const priceText = currentPrice.toFixed(Math.max(2, Math.min(5, decimals)));
  const signalFlipped = Boolean(marketSignalFlip && marketSignalFlip === oppositeDirection);

  // Require genuine multi-bar adverse structure on Forex so 1-candle pullback noise never stops a healthy trade
  const hardReversal =
    (signalFlipped && adversePctOfSl >= 30 && opposingCandles >= 2) ||
    (adversePctOfSl >= 65 && opposingCandles >= 2) ||
    (adversePctOfSl >= 75 && opposingCandles >= 1 && strongOpposingBody) ||
    adversePctOfSl >= 88;

  if (hardReversal) {
    return {
      level: 'REVERSE_EXIT',
      adverseDistance,
      adversePctOfSl,
      opposingCandles,
      oppositeDirection,
      headlineEn: `CANCEL / CLOSE ${origDirEn} ORDER NOW — MARKET GOING ${oppDirEn}!`,
      headlineUr: `بڑا الرٹ: ابھی ${origDirUr} آرڈر کینسل / کلوز کر دیں — مارکیٹ اب ${oppDirUr} جانے لگی ہے!`,
      reasonEn: `REVERSAL ALERT: ${assetName} reversed ${oppDirEn} against your active ${origDirEn} trade (${adversePctOfSl}% risk @ ${priceText}). Cancel or close now to avoid further loss.`,
      reasonUr: `مارکیٹ الٹ گئی ہے! آپ کی ${origDirUr} ٹریڈ چل رہی ہے، لیکن ${assetName} اب ${oppDirUr} جا رہا ہے (${adversePctOfSl}% رسک زون @ ${priceText}) — نقصان سے بچنے کے لیے اگر کینسل کرنا چاہتے ہیں تو فوراً آرڈر بند کر دیں۔`,
      voiceEn: `Warning! Cancel your trade now! ${assetName} market is going ${isUp ? 'down' : 'up'} against your ${isUp ? 'up' : 'down'} trade. Close now to protect your capital.`,
      voiceUr: `Bara alert! Apna order abhi cancel kar dein! ${assetName} market aap ki ${isUp ? 'UP' : 'DOWN'} trade ke khilaf ${isUp ? 'DOWN' : 'UP'} ja rahi hai. Nuqsan se bachne ke liye abhi close karein.`,
    };
  }

  if (adversePctOfSl >= 48 && opposingCandles >= 2) {
    return {
      level: 'CAUTION',
      adverseDistance,
      adversePctOfSl,
      opposingCandles,
      oppositeDirection,
      headlineEn: `CAUTION: Pullback moving ${oppDirEn}`,
      headlineUr: `احتیاط: مارکیٹ ${oppDirUr} پل بیک کر رہی ہے`,
      reasonEn: `CAUTION: Pullback moving ${oppDirEn} (${adversePctOfSl}% of SL zone) against ${origDirEn}. Watch closely or tighten risk.`,
      reasonUr: `احتیاط: مارکیٹ ${origDirUr} کے خلاف ${oppDirUr} پل بیک کر رہی ہے (${adversePctOfSl}% رسک زون) — دھیان سے دیکھیں۔`,
      voiceEn: '',
      voiceUr: '',
    };
  }

  return NO_REVERSAL;
}
