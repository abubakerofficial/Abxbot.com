import type { Candle } from '../types/trading.ts';

/**
 * Single source of truth for pairs explicitly removed from the bot by user request:
 * - Quotex OTC Gold & Bitcoin (Real Forex/Crypto Gold & BTC remain untouched in Forex Real Market)
 * - Meta / Facebook (OTC)
 * - USD/TRY (Forex & OTC)
 */
export const REMOVED_PAIR_SYMBOLS = new Set<string>([
  'XAUUSD_OTC',
  'BTCUSD_OTC',
  'BTCXAU_OTC',
  'ETHUSD_OTC',
  'SOLUSD_OTC',
  'TONUSD_OTC',
  'XRPUSD_OTC',
  'DOGEUSD_OTC',
  'LTCUSD_OTC',
  'BNBUSD_OTC',
  'ADAUSD_OTC',
  'PEPEUSD_OTC',
  'XAGUSD_OTC',
  'USCRUDE_OTC',
  'UKBRENT_OTC',
  'MSFT_OTC',
  'AAPL_OTC',
  'INTC_OTC',
  'BA_OTC',
  'META_OTC',
  'NASDAQ_OTC',
  'US30_OTC',
  'USDZAR_OTC',
  'USDTRY',
  'USDTRY_OTC',
]);

/**
 * Exotic / managed currencies where brokers often lack continuous 1m interbank depth
 * or show stepped/stale quotes — require real live OHLC + higher conviction.
 */
export const EXOTIC_FX_SYMBOLS = new Set<string>([
  'USDPKR_OTC',
  'USDPKR',
  'USDBDT_OTC',
  'USDIDR_OTC',
  'USDEGP_OTC',
  'USDCOP_OTC',
  'USDARS_OTC',
  'USDNGN_OTC',
  'USDDZD_OTC',
  'USDPHP_OTC',
  'USDINR_OTC',
  'USDINR',
]);

export const TIGHT_CROSS_FX_SYMBOLS = new Set<string>([
  'EURCAD',
  'EURCAD_OTC',
  'EURGBP',
  'EURGBP_OTC',
  'GBPCAD',
  'GBPCAD_OTC',
  'CADCHF',
  'CADCHF_OTC',
  'CHFCAD',
  'CHFCAD_OTC',
  'AUDCHF',
  'AUDCHF_OTC',
  'GBPAUD',
  'GBPAUD_OTC',
  'AUDCAD_OTC',
  'NZDCAD_OTC',
  'USDCHF_OTC',
  'EURJPY',
  'EURJPY_OTC',
  'GBPJPY',
  'GBPJPY_OTC',
  'CADJPY',
  'CADJPY_OTC',
  'AUDJPY',
  'AUDJPY_OTC',
  'NZDJPY',
  'NZDJPY_OTC',
  'CHFJPY',
  'CHFJPY_OTC',
]);

export function isVolatileJpyCrossSymbol(symbol: string): boolean {
  const upper = symbol.toUpperCase();
  return /(EUR|GBP|CAD|AUD|NZD|CHF|USD)JPY/.test(upper);
}

export function isJpyOtcSymbol(symbol: string): boolean {
  const upper = symbol.toUpperCase();
  return upper.includes('JPY') && upper.includes('OTC');
}

export interface OtcLastSecondGuardResult {
  blocked: boolean;
  reasonCode: 'OK' | 'OPPOSING_WICK_REJECTION' | 'LAST_CANDLE_FLIP';
  reasonEn: string;
  reasonUr: string;
  opposingWickRatio: number;
}

/**
 * Pure OTC last-second reversal shield:
 * Stops entering UP/DOWN on the final candle tick when the active OTC bar
 * already printed a heavy opposing rejection wick or flipped sharply against
 * the candidate direction (prevents classic USDJPY_OTC / CADCHF_OTC last-second losses).
 */
export function detectOtcLastSecondReversal(
  candles: Candle[],
  direction: 'UP' | 'DOWN'
): OtcLastSecondGuardResult {
  if (candles.length < 2) {
    return {
      blocked: false,
      reasonCode: 'OK',
      reasonEn: '',
      reasonUr: '',
      opposingWickRatio: 0,
    };
  }
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const span = Math.max(last.high - last.low, 0);
  if (span <= 0) {
    return {
      blocked: false,
      reasonCode: 'OK',
      reasonEn: '',
      reasonUr: '',
      opposingWickRatio: 0,
    };
  }

  const upperWick = Math.max(0, last.high - Math.max(last.open, last.close));
  const lowerWick = Math.max(0, Math.min(last.open, last.close) - last.low);
  const body = Math.abs(last.close - last.open);
  const opposingWick = direction === 'UP' ? upperWick : lowerWick;
  const opposingWickRatio = opposingWick / span;
  const bodyRatio = body / span;

  // Heavy opposing rejection wick (e.g. >= 50% wick pushing back against entry, with smaller body)
  if (opposingWickRatio >= 0.5 && bodyRatio <= 0.45) {
    return {
      blocked: true,
      reasonCode: 'OPPOSING_WICK_REJECTION',
      reasonEn: `Last-second opposing wick rejection (${Math.round(opposingWickRatio * 100)}%) — OTC trade held to avoid reversal.`,
      reasonUr: `آخری لمحے پر مخالف وک ریجیکشن (${Math.round(opposingWickRatio * 100)}%) — غلط ٹریڈ روک دی گئی ہے۔`,
      opposingWickRatio,
    };
  }

  // Sharp last-bar color flip engulfing the prior candle body against entry direction
  const prevBody = Math.abs(prev.close - prev.open);
  const lastOpposes =
    (direction === 'UP' && last.close < last.open) ||
    (direction === 'DOWN' && last.close > last.open);
  const prevAligned =
    (direction === 'UP' && prev.close > prev.open) ||
    (direction === 'DOWN' && prev.close < prev.open);
  if (
    lastOpposes &&
    prevAligned &&
    prevBody > 0 &&
    body >= prevBody * 0.85 &&
    bodyRatio >= 0.55
  ) {
    return {
      blocked: true,
      reasonCode: 'LAST_CANDLE_FLIP',
      reasonEn: 'Last OTC candle flipped strongly against signal direction — entry blocked.',
      reasonUr: 'آخری OTC کینڈل اچانک مخالف سمت پلٹ گئی — نقصان سے بچنے کے لیے انٹری روک دی گئی ہے۔',
      opposingWickRatio,
    };
  }

  return {
    blocked: false,
    reasonCode: 'OK',
    reasonEn: '',
    reasonUr: '',
    opposingWickRatio,
  };
}

export type FeedQualityReasonCode =
  | 'OK'
  | 'SIMULATED_FEED'
  | 'DEAD_FLAT_CANDLES'
  | 'WHIPSAW_CHOP'
  | 'EXOTIC_LOW_CONVICTION';

export interface FeedQualityAssessment {
  tradable: boolean;
  isExotic: boolean;
  flatRatio: number;
  uniqueCloses: number;
  reasonCode: FeedQualityReasonCode;
  reasonEn: string;
  reasonUr: string;
}

export function isRemovedPairSymbol(symbol: string): boolean {
  return REMOVED_PAIR_SYMBOLS.has(symbol.toUpperCase());
}

export function isExoticFxSymbol(symbol: string): boolean {
  const upper = symbol.toUpperCase();
  if (EXOTIC_FX_SYMBOLS.has(upper)) return true;
  return /(PKR|BDT|IDR|EGP|COP|ARS|NGN|INR|DZD|PHP)/.test(upper);
}

export function isTightCrossFxSymbol(symbol: string): boolean {
  return TIGHT_CROSS_FX_SYMBOLS.has(symbol.toUpperCase());
}

/**
 * Audits candle feed honesty and exotic-pair signal reliability so fabricated
 * fallback candles (e.g. USD/PKR when Yahoo returns 0 1m bars) or frozen
 * quotes can NEVER trigger false "CONFIRMED" BUY/SELL alerts.
 */
export function assessFeedAndPairQuality(params: {
  symbol: string;
  source: 'live' | 'simulated';
  candles: Candle[];
  confidence?: number;
  minExoticConfidence?: number;
}): FeedQualityAssessment {
  const {
    symbol,
    source,
    candles,
    confidence,
    minExoticConfidence = 76,
  } = params;
  const upper = symbol.toUpperCase();
  const isExotic = isExoticFxSymbol(upper);
  const isTightCross = isTightCrossFxSymbol(upper);
  const isOtcTightCross = isTightCross && upper.endsWith('_OTC');
  const recent = candles.slice(-12);
  const flatCount = recent.filter((c) => c.high <= c.low).length;
  const flatRatio = recent.length > 0 ? flatCount / recent.length : 1;
  const uniqueCloses = new Set(recent.map((c) => c.close)).size;

  if (source !== 'live') {
    return {
      tradable: false,
      isExotic,
      flatRatio,
      uniqueCloses,
      reasonCode: 'SIMULATED_FEED',
      reasonEn:
        'No real live 1m candle feed for this pair right now — signal blocked to avoid fake/wrong trades. Switch to a verified live pair below.',
      reasonUr:
        'اس پیئر کا اصلی لائیو 1 منٹ کینڈل ڈیٹا ابھی دستیاب نہیں ہے — غلط ٹریڈ سے بچنے کے لیے سگنل روک دیا گیا ہے۔ نیچے دیے گئے لائیو پیئر پر جائیں۔',
    };
  }

  if (recent.length >= 6 && (flatRatio >= 0.45 || uniqueCloses <= 2)) {
    return {
      tradable: false,
      isExotic,
      flatRatio,
      uniqueCloses,
      reasonCode: 'DEAD_FLAT_CANDLES',
      reasonEn:
        'Price feed is flat/frozen — waiting for real market movement before issuing any trade.',
      reasonUr:
        'مارکیٹ کینڈلز فلیٹ یا رکی ہوئی ہیں — اصلی حرکت شروع ہونے تک سگنل روک دیا گیا ہے۔',
    };
  }

  if (isTightCross && recent.length >= 10 && uniqueCloses < 5) {
    return {
      tradable: false,
      isExotic,
      flatRatio,
      uniqueCloses,
      reasonCode: 'DEAD_FLAT_CANDLES',
      reasonEn: `${symbol} candles are stepped/choppy (${uniqueCloses} active closes) — waiting for real movement.`,
      reasonUr: `${symbol} کی کینڈلز ابھی سست یا پھنسی ہوئی ہیں — غلط ٹریڈ روک دی گئی ہے، صاف حرکت کا انتظار کریں۔`,
    };
  }

  // Whipsaw / Giant-Wick & Alternating Ping-Pong Chop Shield (stops EUR/JPY & GBP/JPY 1m spike traps!)
  if (recent.length >= 8) {
    const last8 = recent.slice(-8);
    let wickDominatedCount = 0;
    for (let i = 0; i < last8.length; i += 1) {
      const c = last8[i];
      const span = c.high - c.low;
      if (span <= 0) continue;
      const body = Math.abs(c.close - c.open);
      const totalWick = span - body;
      if (totalWick / span >= 0.62) wickDominatedCount += 1;
    }
    const last6 = recent.slice(-6);
    let colorFlips = 0;
    let prevSign = 0;
    for (let i = 0; i < last6.length; i += 1) {
      const diff = last6[i].close - last6[i].open;
      const sign = diff > 0 ? 1 : diff < 0 ? -1 : 0;
      if (sign !== 0) {
        if (prevSign !== 0 && sign !== prevSign) colorFlips += 1;
        prevSign = sign;
      }
    }
    const isJpyCross = isVolatileJpyCrossSymbol(upper);
    if (
      wickDominatedCount >= 5 ||
      ((isJpyCross || isTightCross) && (wickDominatedCount >= 4 || colorFlips >= 4))
    ) {
      return {
        tradable: false,
        isExotic,
        flatRatio,
        uniqueCloses,
        reasonCode: 'WHIPSAW_CHOP',
        reasonEn: `${symbol} is in whipsaw/wick chop (${wickDominatedCount}/8 spike-wick bars, ${colorFlips} flips) — paused to avoid losses.`,
        reasonUr: `${symbol} ابھی سخت وک اور اوپر نیچے کی چوپ مارکیٹ میں ہے (${wickDominatedCount}/8 وِک بارز) — مسلسل نقصان سے بچنے کے لیے ٹریڈ روک دی گئی ہے۔`,
      };
    }
  }

  if (
    isOtcTightCross &&
    typeof confidence === 'number' &&
    confidence > 0 &&
    confidence < 74
  ) {
    return {
      tradable: false,
      isExotic,
      flatRatio,
      uniqueCloses,
      reasonCode: 'EXOTIC_LOW_CONVICTION',
      reasonEn: `${symbol} requires >=74% conviction to avoid early OTC cross fakeouts.`,
      reasonUr: `${symbol} پر غلط/قبل از وقت ٹریڈ سے بچنے کے لیے کم از کم 74% کنفرمیشن ضروری ہے۔`,
    };
  }

  if (
    isExotic &&
    ((typeof confidence === 'number' && confidence > 0 && confidence < minExoticConfidence) ||
      (recent.length >= 10 && uniqueCloses < 6))
  ) {
    return {
      tradable: false,
      isExotic,
      flatRatio,
      uniqueCloses,
      reasonCode: 'EXOTIC_LOW_CONVICTION',
      reasonEn: `Exotic pair (${symbol}) has weak/stepped liquidity — requires >=${minExoticConfidence}% conviction and active candles.`,
      reasonUr: `کم لیکویڈیٹی والا پیئر (${symbol}) — غلط سگنل روکنے کے لیے کم از کم ${minExoticConfidence}% کنفرمیشن اور فعال کینڈلز ضروری ہیں۔`,
    };
  }

  return {
    tradable: true,
    isExotic,
    flatRatio,
    uniqueCloses,
    reasonCode: 'OK',
    reasonEn: 'Live candle feed verified.',
    reasonUr: 'لائیو کینڈل ڈیٹا تصدیق شدہ ہے۔',
  };
}
