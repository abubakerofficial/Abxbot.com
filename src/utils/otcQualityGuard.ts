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
]);

export type FeedQualityReasonCode =
  | 'OK'
  | 'SIMULATED_FEED'
  | 'DEAD_FLAT_CANDLES'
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
