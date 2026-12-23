import type { Candle, NewsTargetPlan } from '../types/trading.ts';

export interface GoldNewsChecklistItem {
  number: number;
  code: 'NFP' | 'CPI' | 'FOMC' | 'PCE' | 'PPI' | 'GDP' | 'RETAIL' | 'UNEMPLOYMENT';
  shortLabel: string;
  titleEn: string;
  titleUr: string;
  /** True for Unemployment / Jobless Claims (higher reading = weaker USD = Gold UP). */
  isInverse: boolean;
  /** Gold direction when Actual reading comes HIGHER than Forecast. */
  higherReadingGoldDir: 'UP' | 'DOWN';
  /** Gold direction when Actual reading comes LOWER than Forecast. */
  lowerReadingGoldDir: 'UP' | 'DOWN';
  ruleEn: string;
  ruleUr: string;
  pattern: RegExp;
}

/**
 * Complete 8-event Gold / USD High-Impact News Cheat Sheet
 * matching the user's trading desk reference card.
 */
export const GOLD_NEWS_CHECKLIST: readonly GoldNewsChecklistItem[] = [
  {
    number: 1,
    code: 'NFP',
    shortLabel: 'NFP - JOBS',
    titleEn: 'Non-Farm Payrolls (Jobs)',
    titleUr: 'این ایف پی (امریکی نوکریاں)',
    isInverse: false,
    higherReadingGoldDir: 'DOWN',
    lowerReadingGoldDir: 'UP',
    ruleEn: 'Higher jobs → USD strong → Gold DOWN. Lower jobs → USD weak → Gold UP.',
    ruleUr: 'زیادہ نوکریاں → ڈالر مضبوط → گولڈ نیچے۔ کم نوکریاں → ڈالر کمزور → گولڈ اوپر۔',
    pattern: /\b(non-?farm|nfp|payroll|employment change)\b/i,
  },
  {
    number: 2,
    code: 'CPI',
    shortLabel: 'CPI - MEHNGAI',
    titleEn: 'Consumer Price Index (Inflation)',
    titleUr: 'سی پی آئی (مہنگائی)',
    isInverse: false,
    higherReadingGoldDir: 'DOWN',
    lowerReadingGoldDir: 'UP',
    ruleEn: 'Higher inflation → Hawkish Fed / USD strong → Gold DOWN. Lower CPI → Gold UP.',
    ruleUr: 'مہنگائی زیادہ → فیڈ سخت / ڈالر مضبوط → گولڈ نیچے۔ مہنگائی کم → گولڈ اوپر۔',
    pattern: /\b(cpi|consumer price)\b/i,
  },
  {
    number: 3,
    code: 'FOMC',
    shortLabel: 'FOMC - RATE',
    titleEn: 'Fed Interest Rate Decision (FOMC)',
    titleUr: 'ایف او ایم سی (شرح سود)',
    isInverse: false,
    higherReadingGoldDir: 'DOWN',
    lowerReadingGoldDir: 'UP',
    ruleEn: 'Rate hike / hawkish → USD strong → Gold DOWN. Rate cut / dovish → Gold UP.',
    ruleUr: 'شرح سود بڑھے / سخت بیان → گولڈ نیچے۔ کٹوتی / نرم بیان → گولڈ اوپر۔',
    pattern: /\b(fomc|federal funds rate|fed chair|powell|interest rate|rate statement|main refinancing)\b/i,
  },
  {
    number: 4,
    code: 'PCE',
    shortLabel: 'PCE - MEHNGAI',
    titleEn: 'PCE Price Index (Fed Inflation)',
    titleUr: 'پی سی ای (فیڈ مہنگائی انڈیکس)',
    isInverse: false,
    higherReadingGoldDir: 'DOWN',
    lowerReadingGoldDir: 'UP',
    ruleEn: 'Higher PCE → USD strong → Gold DOWN. Lower PCE → Rate cut hopes → Gold UP.',
    ruleUr: 'پی سی ای زیادہ → ڈالر مضبوط → گولڈ نیچے۔ کم ہو → گولڈ اوپر۔',
    pattern: /\b(pce|personal consumption)\b/i,
  },
  {
    number: 5,
    code: 'PPI',
    shortLabel: 'PPI - COST',
    titleEn: 'Producer Price Index (Factory Cost)',
    titleUr: 'پی پی آئی (پیداواری لاگت)',
    isInverse: false,
    higherReadingGoldDir: 'DOWN',
    lowerReadingGoldDir: 'UP',
    ruleEn: 'Higher cost (PPI) → Inflation risk / USD strong → Gold DOWN. Lower PPI → Gold UP.',
    ruleUr: 'لاگت زیادہ → ڈالر مضبوط → گولڈ نیچے۔ لاگت کم → گولڈ اوپر۔',
    pattern: /\b(ppi|producer price)\b/i,
  },
  {
    number: 6,
    code: 'GDP',
    shortLabel: 'GDP - GROWTH',
    titleEn: 'Gross Domestic Product (Growth)',
    titleUr: 'جی ڈی پی (معاشی ترقی)',
    isInverse: false,
    higherReadingGoldDir: 'DOWN',
    lowerReadingGoldDir: 'UP',
    ruleEn: 'Stronger GDP → USD strong → Gold DOWN. Weak GDP → Safe-haven Gold UP.',
    ruleUr: 'مضبوط گروتھ → ڈالر مضبوط → گولڈ نیچے۔ کمزور گروتھ → گولڈ اوپر۔',
    pattern: /\b(gdp|gross domestic)\b/i,
  },
  {
    number: 7,
    code: 'RETAIL',
    shortLabel: 'RETAIL - KHARCHA',
    titleEn: 'Retail Sales (Consumer Spending)',
    titleUr: 'ریٹیل سیلز (عوامی خرچ)',
    isInverse: false,
    higherReadingGoldDir: 'DOWN',
    lowerReadingGoldDir: 'UP',
    ruleEn: 'Higher spending → USD strong → Gold DOWN. Lower spending → USD weak → Gold UP.',
    ruleUr: 'زیادہ خرچ → ڈالر مضبوط → گولڈ نیچے۔ کم خرچ → ڈالر کمزور → گولڈ اوپر۔',
    pattern: /\b(retail sales?)\b/i,
  },
  {
    number: 8,
    code: 'UNEMPLOYMENT',
    shortLabel: 'UNEMPLOYMENT',
    titleEn: 'Unemployment Rate / Jobless Claims (INVERSE)',
    titleUr: 'بے روزگاری کی شرح (الٹا اثر!)',
    isInverse: true,
    higherReadingGoldDir: 'UP',
    lowerReadingGoldDir: 'DOWN',
    ruleEn: 'ULTA (INVERSE)! Higher unemployment → BAD for USD → Gold UP. Lower unemployment → Gold DOWN.',
    ruleUr: 'الٹا اصول (ULTA)! بے روزگاری زیادہ → ڈالر کمزور → گولڈ اوپر۔ بے روزگاری کم → گولڈ نیچے۔',
    pattern: /\b(unemployment|jobless|initial claims|continuing claims)\b/i,
  },
] as const;

export function matchGoldNewsItem(title?: string | null): GoldNewsChecklistItem | null {
  if (!title) return null;
  for (const item of GOLD_NEWS_CHECKLIST) {
    if (item.pattern.test(title)) {
      return item;
    }
  }
  return null;
}

export type NewsReactionStatusCode =
  | 'NONE'
  | 'FORECAST_ONLY'
  | 'PRE_RELEASE_GUARD'
  | 'REACTION_CONFIRMED'
  | 'NEWS_TRAP_OPPOSITE';

export interface NewsReactionAssessment {
  status: NewsReactionStatusCode;
  isOppositeTrap: boolean;
  forecastDirection: 'UP' | 'DOWN' | 'NEUTRAL';
  liveMarketDirection: 'UP' | 'DOWN' | 'RANGE';
  matchedRule: GoldNewsChecklistItem | null;
  badgeTextEn: string;
  badgeTextUr: string;
  adviceEn: string;
  adviceUr: string;
}

/**
 * Compares the news forecast/actual direction against LIVE candle structure.
 * Prevents beginners from blindly taking a BUY/UP trade purely because a news forecast says UP
 * when the real chart is actually breaking DOWN.
 */
export function evaluateNewsReactionStatus(input: {
  newsTarget?: NewsTargetPlan | null;
  candles: Candle[];
  liveDirection?: 'UP' | 'DOWN' | 'SKIP' | null;
}): NewsReactionAssessment {
  const target = input.newsTarget;
  if (!target || target.mode === 'NONE') {
    return {
      status: 'NONE',
      isOppositeTrap: false,
      forecastDirection: 'NEUTRAL',
      liveMarketDirection: 'RANGE',
      matchedRule: null,
      badgeTextEn: 'NO NEWS',
      badgeTextUr: 'نیوز نہیں',
      adviceEn: '',
      adviceUr: '',
    };
  }

  const matchedRule = matchGoldNewsItem(target.eventTitle);
  const forecastDirection = target.direction;

  // Measure live recent market impulse over the last 6 candles (plus current forming bar)
  const tail = input.candles.slice(-7);
  let liveMarketDirection: 'UP' | 'DOWN' | 'RANGE' = 'RANGE';
  if (tail.length >= 3) {
    const startClose = tail[0].open;
    const lastClose = tail[tail.length - 1].close;
    const avgRange =
      tail.reduce((sum, c) => sum + Math.max(0, c.high - c.low), 0) / tail.length;
    const netMove = lastClose - startClose;
    const bearBars = tail.slice(-4).filter((c) => c.close < c.open).length;
    const bullBars = tail.slice(-4).filter((c) => c.close > c.open).length;

    if (avgRange > 0 && netMove >= avgRange * 0.85 && bullBars >= 2) {
      liveMarketDirection = 'UP';
    } else if (avgRange > 0 && netMove <= -avgRange * 0.85 && bearBars >= 2) {
      liveMarketDirection = 'DOWN';
    } else if (input.liveDirection === 'UP') {
      liveMarketDirection = 'UP';
    } else if (input.liveDirection === 'DOWN') {
      liveMarketDirection = 'DOWN';
    }
  } else if (input.liveDirection === 'UP' || input.liveDirection === 'DOWN') {
    liveMarketDirection = input.liveDirection;
  }

  const isOppositeTrap =
    forecastDirection !== 'NEUTRAL' &&
    liveMarketDirection !== 'RANGE' &&
    forecastDirection !== liveMarketDirection;

  if (isOppositeTrap) {
    const oppDir = liveMarketDirection;
    return {
      status: 'NEWS_TRAP_OPPOSITE',
      isOppositeTrap: true,
      forecastDirection,
      liveMarketDirection: oppDir,
      matchedRule,
      badgeTextEn: `NEWS TRAP · LIVE ${oppDir}`,
      badgeTextUr: `نیوز ٹریپ · مارکیٹ ${oppDir === 'UP' ? 'اوپر' : 'نیچے'} جا رہی ہے`,
      adviceEn: `Warning: News forecast expected ${forecastDirection}, but live chart is moving ${oppDir}! DO NOT blindly enter ${forecastDirection} — follow confirmed chart structure.`,
      adviceUr: `خبردار! نیوز اندازہ ${forecastDirection === 'UP' ? 'اوپر (UP)' : 'نیچے (DOWN)'} تھا لیکن اصلی مارکیٹ ${oppDir === 'UP' ? 'اوپر (UP)' : 'نیچے (DOWN)'} جا رہی ہے! اندازے پر اندھی ٹریڈ نہ لگائیں — صرف کنفرم چارٹ دیکھیں۔`,
    };
  }

  if (target.mode === 'PRE_RELEASE_FREEZE') {
    return {
      status: 'PRE_RELEASE_GUARD',
      isOppositeTrap: false,
      forecastDirection,
      liveMarketDirection,
      matchedRule,
      badgeTextEn: `WAIT RELEASE · ${forecastDirection !== 'NEUTRAL' ? `FCST ${forecastDirection}` : 'VOLATILE'}`,
      badgeTextUr: `نیوز کا انتظار · ${forecastDirection !== 'NEUTRAL' ? `اندازہ ${forecastDirection}` : 'تیز حرکت'}`,
      adviceEn:
        'Forecast is NOT a confirmed trade. Wait for the actual release candle and MT5 chart breakout before entering.',
      adviceUr:
        'فورکاسٹ صرف اندازہ ہے، کنفرم ٹریڈ نہیں۔ پہلے اصلی نیوز کینڈل اور چارٹ بریک آؤٹ دیکھیں پھر انٹری لیں۔',
    };
  }

  if (
    target.mode === 'LIVE_TARGET' &&
    forecastDirection !== 'NEUTRAL' &&
    liveMarketDirection === forecastDirection
  ) {
    return {
      status: 'REACTION_CONFIRMED',
      isOppositeTrap: false,
      forecastDirection,
      liveMarketDirection,
      matchedRule,
      badgeTextEn: `NEWS CONFIRMED ${forecastDirection}`,
      badgeTextUr: `نیوز کنفرم ${forecastDirection === 'UP' ? 'اوپر ▲' : 'نیچے ▼'}`,
      adviceEn: `Actual news & live candles both confirm ${forecastDirection} momentum. Check Entry/SL/TP on the chart map.`,
      adviceUr: `نیوز اور لائیو کینڈلز دونوں ${forecastDirection === 'UP' ? 'اوپر (UP)' : 'نیچے (DOWN)'} کی تصدیق کر رہی ہیں۔ چارٹ پر SL/TP دیکھ کر ٹریڈ لیں۔`,
    };
  }

  return {
    status: 'FORECAST_ONLY',
    isOppositeTrap: false,
    forecastDirection,
    liveMarketDirection,
    matchedRule,
    badgeTextEn:
      forecastDirection !== 'NEUTRAL'
        ? `FORECAST ${forecastDirection} (WAIT)`
        : 'NEWS WATCH',
    badgeTextUr:
      forecastDirection !== 'NEUTRAL'
        ? `صرف فورکاسٹ ${forecastDirection} (انتظار)`
        : 'نیوز واچ',
    adviceEn:
      forecastDirection !== 'NEUTRAL'
        ? `Upcoming news forecast tilts ${forecastDirection} (NOT a live signal yet). Do NOT enter blindly — wait for the chart map & breakout.`
        : 'High-impact news upcoming. Wait for actual numbers & live chart confirmation.',
    adviceUr:
      forecastDirection !== 'NEUTRAL'
        ? `آنے والی نیوز کا صرف اندازہ ${forecastDirection === 'UP' ? 'اوپر (UP)' : 'نیچے (DOWN)'} ہے — ابھی ٹریڈ کا سگنل نہیں۔ اندھا دھند ٹریڈ نہ لگائیں۔`
        : 'بڑی نیوز آنے والی ہے — ایکچوئل نمبر اور لائیو چارٹ کنفرم ہونے کا انتظار کریں۔',
  };
}
