import { getAssetBySymbol } from '../data/assets.ts';
import type { MarketSessionStatus } from '../types/trading.ts';

function getNewYorkParts(nowMs: number): {
  weekday: 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';
  hour: number;
  minute: number;
} {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(new Date(nowMs));
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const weekday = (map.weekday ?? 'Mon') as
    | 'Sun'
    | 'Mon'
    | 'Tue'
    | 'Wed'
    | 'Thu'
    | 'Fri'
    | 'Sat';
  const hour = Number(map.hour ?? 0) % 24;
  const minute = Number(map.minute ?? 0) % 60;
  return { weekday, hour, minute };
}

export function createClosedMarketStatus(
  assetName: string,
  marketType: MarketSessionStatus['marketType'] = 'forex',
  reasonEn?: string,
  reasonUr?: string
): MarketSessionStatus {
  return {
    isOpen: false,
    marketType,
    statusLabelEn: 'Market is Closed',
    statusLabelUr: 'مارکیٹ بند ہے',
    reasonEn:
      reasonEn ?? `${assetName} market is closed or unavailable right now. No signals issued.`,
    reasonUr:
      reasonUr ?? `${assetName} مارکیٹ اس وقت بند یا دستیاب نہیں ہے۔ کوئی سگنل نہیں دیا جا رہا۔`,
  };
}

export function isOtcOrCrypto24x7(symbol: string): boolean {
  const upper = symbol.toUpperCase();
  if (upper.includes('_OTC') || upper === 'XAUUSD247') return true;
  const asset = getAssetBySymbol(symbol);
  if (asset.symbol !== upper) return false;
  return (
    asset.category === 'Crypto' ||
    asset.category === 'Crypto OTC' ||
    asset.category === 'Forex OTC'
  );
}

/**
 * Authoritative institutional market-hours status (New York EST/EDT schedule + upstream tick staleness):
 * - Crypto & OTC: 24/7 Open
 * - Spot Forex (Exness / Interbank): Sun 17:00 ET -> Fri 17:00 ET
 * - Spot Metals / Energy (XAU/USD, XAG/USD, Oil): Sun 18:00 ET -> Fri 17:00 ET (daily 17:00-18:00 ET break)
 * - Equities (non-OTC): Mon-Fri 09:30 -> 16:00 ET
 * - Unsupported or unavailable feed: Market is Closed (zero signals)
 */
export function getMarketSessionStatus(
  symbol: string,
  nowMs: number = Date.now(),
  upstreamQuoteAgeMs?: number | null,
  options?: { hasData?: boolean }
): MarketSessionStatus {
  const upper = symbol.toUpperCase();
  const asset = getAssetBySymbol(symbol);

  if (asset.symbol !== upper) {
    return createClosedMarketStatus(
      upper,
      'forex',
      `${upper} market is not available or is closed right now. No signals issued.`,
      `${upper} مارکیٹ ابھی دستیاب نہیں یا بند ہے۔ کوئی سگنل نہیں دیا جا رہا۔`
    );
  }

  if (options?.hasData === false) {
    const marketType: MarketSessionStatus['marketType'] =
      asset.category === 'Commodities'
        ? 'metals'
        : asset.category === 'Stocks & Indices'
          ? 'equities'
          : isOtcOrCrypto24x7(symbol)
            ? '24/7'
            : 'forex';
    return createClosedMarketStatus(
      asset.displayName,
      marketType,
      `${asset.displayName} live market data is unavailable right now — treated as closed. No signals issued.`,
      `${asset.displayName} کا لائیو مارکیٹ ڈیٹا اس وقت دستیاب نہیں ہے — مارکیٹ بند سمجھی جا رہی ہے، کوئی سگنل نہیں۔`
    );
  }

  if (isOtcOrCrypto24x7(symbol)) {
    return {
      isOpen: true,
      marketType: '24/7',
      statusLabelEn: 'LIVE 24/7',
      statusLabelUr: 'لائیو 24/7',
      reasonEn: `${asset.displayName} trades 24/7 live.`,
      reasonUr: `${asset.displayName} مارکیٹ 24 گھنٹے کھلی ہے۔`,
    };
  }

  const { weekday, hour, minute } = getNewYorkParts(nowMs);
  const totalMins = hour * 60 + minute;

  if (asset.category === 'Commodities') {
    const isWeekendClosed =
      weekday === 'Sat' ||
      (weekday === 'Fri' && hour >= 17) ||
      (weekday === 'Sun' && hour < 18);
    const isDailyBreak = !isWeekendClosed && weekday !== 'Sun' && hour === 17;
    const isUpstreamClosed =
      typeof upstreamQuoteAgeMs === 'number' && upstreamQuoteAgeMs > 300_000;

    if (isWeekendClosed) {
      return {
        isOpen: false,
        marketType: 'metals',
        statusLabelEn: 'Market is Closed',
        statusLabelUr: 'مارکیٹ بند ہے',
        reasonEn: `${asset.displayName} market is closed for the weekend (reopens Sun 18:00 NY).`,
        reasonUr: `${asset.displayName} ویک اینڈ کی وجہ سے بند ہے (اتوار 18:00 NY پر کھلے گی)۔`,
      };
    }

    if (isDailyBreak) {
      return {
        isOpen: false,
        marketType: 'metals',
        statusLabelEn: 'Market is Closed',
        statusLabelUr: 'مارکیٹ بند ہے',
        reasonEn: `${asset.displayName} is closed for daily Exness/CME rollover break (17:00–18:00 NY · reopens in ${60 - minute}m).`,
        reasonUr: `${asset.displayName} روزانہ بریک (17:00–18:00 NY) کی وجہ سے ابھی بند ہے (${60 - minute} منٹ میں دوبارہ کھلے گی)۔`,
      };
    }

    if (isUpstreamClosed) {
      return {
        isOpen: false,
        marketType: 'metals',
        statusLabelEn: 'Market is Closed',
        statusLabelUr: 'مارکیٹ بند ہے',
        reasonEn: `${asset.displayName} interbank spot feed is paused/closed right now.`,
        reasonUr: `${asset.displayName} کی عالمی اسپاٹ مارکیٹ اس وقت بند ہے۔`,
      };
    }

    return {
      isOpen: true,
      marketType: 'metals',
      statusLabelEn: 'LIVE',
      statusLabelUr: 'لائیو کھلی ہے',
      reasonEn: `${asset.displayName} interbank spot session is open.`,
      reasonUr: `${asset.displayName} لائیو مارکیٹ کھلی ہے۔`,
    };
  }

  if (asset.category === 'Stocks & Indices') {
    const isGlobalCfdIndex = /^(USTEC|US30|US500|DE30|UK100|JP225)$/.test(upper);
    if (isGlobalCfdIndex) {
      const isWeekendClosed =
        weekday === 'Sat' ||
        (weekday === 'Fri' && hour >= 17) ||
        (weekday === 'Sun' && hour < 18);
      const isDailyBreak = !isWeekendClosed && weekday !== 'Sun' && hour === 17;
      if (isWeekendClosed || isDailyBreak) {
        return {
          isOpen: false,
          marketType: 'equities',
          statusLabelEn: 'Market is Closed',
          statusLabelUr: 'مارکیٹ بند ہے',
          reasonEn: isWeekendClosed
            ? `${asset.displayName} global index market is closed for the weekend (reopens Sun 18:00 NY).`
            : `${asset.displayName} daily rollover break (17:00–18:00 NY · reopens in ${60 - minute}m).`,
          reasonUr: isWeekendClosed
            ? `${asset.displayName} ویک اینڈ کی وجہ سے بند ہے۔`
            : `${asset.displayName} روزانہ بریک (${60 - minute} منٹ میں دوبارہ کھلے گی)۔`,
        };
      }
      return {
        isOpen: true,
        marketType: 'equities',
        statusLabelEn: 'LIVE 24/5',
        statusLabelUr: 'لائیو 24/5',
        reasonEn: `${asset.displayName} global index CFD session is open.`,
        reasonUr: `${asset.displayName} گلوبل انڈیکس مارکیٹ کھلی ہے۔`,
      };
    }

    const isOpen =
      weekday !== 'Sat' &&
      weekday !== 'Sun' &&
      totalMins >= 9 * 60 + 30 &&
      totalMins < 16 * 60;
    return isOpen
      ? {
          isOpen: true,
          marketType: 'equities',
          statusLabelEn: 'LIVE',
          statusLabelUr: 'لائیو کھلی ہے',
          reasonEn: `${asset.displayName} cash session is open.`,
          reasonUr: `${asset.displayName} اسٹاک سیشن کھلا ہے۔`,
        }
      : {
          isOpen: false,
          marketType: 'equities',
          statusLabelEn: 'Market is Closed',
          statusLabelUr: 'مارکیٹ بند ہے',
          reasonEn: `${asset.displayName} market is closed outside NYSE hours (09:30–16:00 NY).`,
          reasonUr: `${asset.displayName} مارکیٹ اس وقت بند ہے (NYSE سیشن کے اوقات سے باہر)۔`,
        };
  }

  // Spot Forex: Open Sun 17:00 NY -> Fri 17:00 NY
  const isForexWeekendClosed =
    weekday === 'Sat' ||
    (weekday === 'Fri' && hour >= 17) ||
    (weekday === 'Sun' && hour < 17);
  const isForexHolidayPaused =
    typeof upstreamQuoteAgeMs === 'number' && upstreamQuoteAgeMs > 600_000;

  if (isForexWeekendClosed || isForexHolidayPaused) {
    return {
      isOpen: false,
      marketType: 'forex',
      statusLabelEn: 'Market is Closed',
      statusLabelUr: 'مارکیٹ بند ہے',
      reasonEn: isForexWeekendClosed
        ? `${asset.displayName} Forex market is closed for the weekend (reopens Sun 17:00 NY).`
        : `${asset.displayName} interbank liquidity feed is closed/paused.`,
      reasonUr: isForexWeekendClosed
        ? `${asset.displayName} فوریکس مارکیٹ ویک اینڈ کی وجہ سے بند ہے (اتوار کو کھلے گی)۔`
        : `${asset.displayName} کی فوریکس مارکیٹ اس وقت بند ہے۔`,
    };
  }

  return {
    isOpen: true,
    marketType: 'forex',
    statusLabelEn: 'LIVE',
    statusLabelUr: 'لائیو کھلی ہے',
    reasonEn: `${asset.displayName} interbank Forex market is live.`,
    reasonUr: `${asset.displayName} لائیو فوریکس مارکیٹ کھلی ہے۔`,
  };
}
