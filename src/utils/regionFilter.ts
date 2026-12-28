export type RegionCode =
  | 'PK'
  | 'GB'
  | 'JP'
  | 'AE'
  | 'IN'
  | 'TH'
  | 'ZA'
  | 'SG'
  | 'AU'
  | 'EU'
  | 'US'
  | 'GLOBAL';

export interface RegionProfile {
  code: RegionCode;
  flag: string;
  nameEn: string;
  nameUr: string;
  brokerLabelEn: string;
  brokerLabelUr: string;
  /** Symbols locked/unavailable on Exness/MT5 retail accounts in this region (Forex Real Market only). */
  blockedSymbols: readonly string[];
  /** Preferred regional symbols prioritized first in radar/dropdown when open. */
  prioritySymbols: readonly string[];
  noteEn: string;
  noteUr: string;
}

const EU_COUNTRY_CODES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR',
  'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
  'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'NO', 'CH',
]);

const GULF_COUNTRY_CODES = new Set(['AE', 'SA', 'QA', 'KW', 'BH', 'OM']);

const ALL_CRYPTO_SYMBOLS = [
  'BTCUSDT',
  'BTCUSDT_LIVE',
  'ETHUSDT',
  'USDCUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'DOGEUSDT',
  'LTCUSDT',
  'ADAUSDT',
  'TRXUSDT',
  'TONUSDT',
  'ETHBTC',
  'BTCJPY',
  'BTCTHB',
  'BTCXAG',
  'BTCZAR',
] as const;

const REGIONAL_BTC_CROSSES = ['BTCJPY', 'BTCTHB', 'BTCZAR', 'BTCXAG'] as const;

export const REGION_PROFILES: Record<RegionCode, RegionProfile> = {
  PK: {
    code: 'PK',
    flag: 'PK',
    nameEn: 'Pakistan',
    nameUr: 'پاکستان',
    brokerLabelEn: 'Exness / MT5 PK',
    brokerLabelUr: 'ایکس این ایکس / MT5 پاکستان',
    blockedSymbols: REGIONAL_BTC_CROSSES,
    prioritySymbols: ['PAXGUSDT', 'BTCUSDT', 'EURUSDT', 'GBPUSDT', 'USDJPY', 'XAGUSD', 'USCRUDE', 'USDPKR'],
    noteEn: 'Locked in PK accounts (BTC/JPY, BTC/THB, BTC/ZAR, BTC/XAG) are auto-blocked.',
    noteUr: 'پاکستان اکاؤنٹ میں بند پیئرز (BTC/JPY, BTC/THB, BTC/ZAR, BTC/XAG) خودکار طور پر بلاک ہیں۔',
  },
  JP: {
    code: 'JP',
    flag: 'JP',
    nameEn: 'Japan',
    nameUr: 'جاپان',
    brokerLabelEn: 'Exness / MT5 JP',
    brokerLabelUr: 'ایکس این ایکس / MT5 جاپان',
    blockedSymbols: ['BTCTHB', 'BTCZAR', 'USDPKR', 'USDINR'],
    prioritySymbols: ['USDJPY', 'BTCJPY', 'EURJPY', 'GBPJPY', 'JP225', 'PAXGUSDT', 'BTCUSDT'],
    noteEn: 'BTC/JPY, JPY crosses & Nikkei 225 (JP225) are enabled for Japan.',
    noteUr: 'جاپان کے لیے BTC/JPY، JPY پیئرز اور Nikkei 225 آن ہیں۔',
  },
  GB: {
    code: 'GB',
    flag: 'UK',
    nameEn: 'United Kingdom',
    nameUr: 'برطانیہ (لندن)',
    brokerLabelEn: 'FCA Retail UK',
    brokerLabelUr: 'برطانیہ FCA فوریکس',
    blockedSymbols: [...ALL_CRYPTO_SYMBOLS, 'USDPKR', 'USDINR'],
    prioritySymbols: ['GBPUSDT', 'EURGBP', 'GBPJPY', 'UK100', 'PAXGUSDT', 'EURUSDT', 'USCRUDE'],
    noteEn: 'UK FCA mode: Forex, Metals & UK100 active; retail Crypto CFDs blocked.',
    noteUr: 'لندن / یو کے موڈ: فوریکس، گولڈ اور UK100 آن؛ کرپٹو CFD بند ہیں۔',
  },
  AE: {
    code: 'AE',
    flag: 'AE',
    nameEn: 'UAE / Gulf',
    nameUr: 'دبئی / خلیج',
    brokerLabelEn: 'Exness / MT5 UAE',
    brokerLabelUr: 'ایکس این ایکس / MT5 دبئی',
    blockedSymbols: [...REGIONAL_BTC_CROSSES, 'USDPKR'],
    prioritySymbols: ['PAXGUSDT', 'BTCUSDT', 'EURUSDT', 'GBPUSDT', 'USCRUDE', 'USTEC', 'US30'],
    noteEn: 'Gulf mode: Major FX, Gold, Oil, Indices & USD Crypto active.',
    noteUr: 'دبئی / خلیج موڈ: میجر فوریکس، گولڈ، آئل اور USD کرپٹو آن ہیں۔',
  },
  IN: {
    code: 'IN',
    flag: 'IN',
    nameEn: 'India',
    nameUr: 'انڈیا',
    brokerLabelEn: 'Exness / MT5 IN',
    brokerLabelUr: 'ایکس این ایکس / MT5 انڈیا',
    blockedSymbols: [...REGIONAL_BTC_CROSSES, 'USDPKR'],
    prioritySymbols: ['PAXGUSDT', 'BTCUSDT', 'EURUSDT', 'USDINR', 'GBPUSDT', 'USDJPY', 'XAGUSD'],
    noteEn: 'India mode: USD/INR, FX majors, Gold & USD Crypto active.',
    noteUr: 'انڈیا موڈ: USD/INR، میجر فوریکس، گولڈ اور USD کرپٹو آن ہیں۔',
  },
  TH: {
    code: 'TH',
    flag: 'TH',
    nameEn: 'Thailand',
    nameUr: 'تھائی لینڈ',
    brokerLabelEn: 'Exness / MT5 TH',
    brokerLabelUr: 'ایکس این ایکس / MT5 تھائی لینڈ',
    blockedSymbols: ['BTCJPY', 'BTCZAR', 'USDPKR', 'USDINR'],
    prioritySymbols: ['BTCTHB', 'BTCUSDT', 'PAXGUSDT', 'EURUSDT', 'USDJPY', 'XAGUSD'],
    noteEn: 'Thailand mode: BTC/THB, FX majors & Gold enabled.',
    noteUr: 'تھائی لینڈ موڈ: BTC/THB، میجر فوریکس اور گولڈ آن ہیں۔',
  },
  ZA: {
    code: 'ZA',
    flag: 'ZA',
    nameEn: 'South Africa',
    nameUr: 'جنوبی افریقہ',
    brokerLabelEn: 'FSCA / MT5 ZA',
    brokerLabelUr: 'ایکس این ایکس / MT5 جنوبی افریقہ',
    blockedSymbols: ['BTCJPY', 'BTCTHB', 'USDPKR', 'USDINR'],
    prioritySymbols: ['BTCZAR', 'USDZAR', 'PAXGUSDT', 'BTCUSDT', 'EURUSDT', 'GBPUSDT'],
    noteEn: 'South Africa mode: BTC/ZAR, USD/ZAR, FX majors & Gold enabled.',
    noteUr: 'جنوبی افریقہ موڈ: BTC/ZAR، USD/ZAR اور گولڈ آن ہیں۔',
  },
  SG: {
    code: 'SG',
    flag: 'SG',
    nameEn: 'Singapore',
    nameUr: 'سنگاپور',
    brokerLabelEn: 'MT5 SG',
    brokerLabelUr: 'MT5 سنگاپور',
    blockedSymbols: [...REGIONAL_BTC_CROSSES, 'USDPKR', 'USDINR'],
    prioritySymbols: ['USDSGD', 'USDJPY', 'EURUSDT', 'PAXGUSDT', 'BTCUSDT', 'USTEC'],
    noteEn: 'Singapore mode: USD/SGD, Asian FX, Gold & USD Crypto active.',
    noteUr: 'سنگاپور موڈ: USD/SGD، ایشین پیئرز، گولڈ اور USD کرپٹو آن ہیں۔',
  },
  AU: {
    code: 'AU',
    flag: 'AU',
    nameEn: 'Australia',
    nameUr: 'آسٹریلیا',
    brokerLabelEn: 'ASIC / MT5 AU',
    brokerLabelUr: 'ASIC / MT5 آسٹریلیا',
    blockedSymbols: [...REGIONAL_BTC_CROSSES, 'USDPKR', 'USDINR'],
    prioritySymbols: ['AUDUSDT', 'AUDJPY', 'AUDNZD', 'XAUAUD', 'PAXGUSDT', 'EURUSDT'],
    noteEn: 'Australia mode: AUD pairs, Gold/AUD & major markets active.',
    noteUr: 'آسٹریلیا موڈ: AUD پیئرز اور گولڈ آن ہیں۔',
  },
  EU: {
    code: 'EU',
    flag: 'EU',
    nameEn: 'Europe',
    nameUr: 'یورپ (EU)',
    brokerLabelEn: 'ESMA / MT5 EU',
    brokerLabelUr: 'یورپ ESMA فوریکس',
    blockedSymbols: [...REGIONAL_BTC_CROSSES, 'USDPKR', 'USDINR'],
    prioritySymbols: ['EURUSDT', 'EURGBP', 'EURJPY', 'DE30', 'PAXGUSDT', 'XAUEUR', 'BTCUSDT'],
    noteEn: 'Europe mode: EUR crosses, DAX 40 (DE30) & Gold active.',
    noteUr: 'یورپ موڈ: EUR پیئرز، DAX 40 اور گولڈ آن ہیں۔',
  },
  US: {
    code: 'US',
    flag: 'US',
    nameEn: 'United States',
    nameUr: 'امریکہ (US)',
    brokerLabelEn: 'CFTC / NFA US',
    brokerLabelUr: 'امریکہ CFTC فوریکس',
    blockedSymbols: [
      ...REGIONAL_BTC_CROSSES,
      'USDPKR',
      'USDINR',
      'PAXGUSDT',
      'XAUUSD247',
      'XAGUSD',
      'XAUAUD',
      'XAUGBP',
      'XAUEUR',
      'XAGEUR',
      'XAGGBP',
      'XAGAUD',
      'XPTUSD',
      'XPDUSD',
      'XCUUSD',
      'XNIUSD',
      'XPBUSD',
      'XALUSD',
      'XZNUSD',
      'USCRUDE',
      'UKBRENT',
      'USTEC',
      'US30',
      'US500',
      'DE30',
      'UK100',
      'JP225',
    ],
    prioritySymbols: ['EURUSDT', 'USDJPY', 'GBPUSDT', 'USDCAD', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
    noteEn: 'US CFTC mode: Spot FX & USD Crypto active; retail CFDs blocked.',
    noteUr: 'امریکہ موڈ: اسپاٹ فوریکس اور USD کرپٹو آن؛ CFD پیئرز بند ہیں۔',
  },
  GLOBAL: {
    code: 'GLOBAL',
    flag: 'GL',
    nameEn: 'Global (All)',
    nameUr: 'گلوبل (تمام پیئرز)',
    brokerLabelEn: 'Global Market',
    brokerLabelUr: 'گلوبل مارکیٹ',
    blockedSymbols: [],
    prioritySymbols: ['PAXGUSDT', 'BTCUSDT', 'EURUSDT', 'GBPUSDT', 'USDJPY', 'XAGUSD', 'USCRUDE'],
    noteEn: 'Showing all open global Forex, Metals, Indices & Crypto pairs.',
    noteUr: 'پوری دنیا کے تمام اوپن فوریکس، گولڈ، انڈیکس اور کرپٹو پیئرز آن ہیں۔',
  },
};

export const REGION_SELECTOR_OPTIONS: Array<{
  value: 'AUTO' | RegionCode;
  labelEn: string;
  labelUr: string;
}> = [
  { value: 'AUTO', labelEn: 'Auto (My IP)', labelUr: 'آٹو (میری IP)' },
  { value: 'PK', labelEn: 'Pakistan (PK)', labelUr: 'پاکستان (PK)' },
  { value: 'GB', labelEn: 'United Kingdom (UK)', labelUr: 'برطانیہ / لندن (UK)' },
  { value: 'JP', labelEn: 'Japan (JP)', labelUr: 'جاپان (JP)' },
  { value: 'AE', labelEn: 'UAE / Dubai (AE)', labelUr: 'دبئی / خلیج (AE)' },
  { value: 'IN', labelEn: 'India (IN)', labelUr: 'انڈیا (IN)' },
  { value: 'EU', labelEn: 'Europe (EU)', labelUr: 'یورپ (EU)' },
  { value: 'US', labelEn: 'United States (US)', labelUr: 'امریکہ (US)' },
  { value: 'TH', labelEn: 'Thailand (TH)', labelUr: 'تھائی لینڈ (TH)' },
  { value: 'ZA', labelEn: 'South Africa (ZA)', labelUr: 'جنوبی افریقہ (ZA)' },
  { value: 'SG', labelEn: 'Singapore (SG)', labelUr: 'سنگاپور (SG)' },
  { value: 'AU', labelEn: 'Australia (AU)', labelUr: 'آسٹریلیا (AU)' },
  { value: 'GLOBAL', labelEn: 'Global (All Open)', labelUr: 'گلوبل (تمام)' },
];

export function normalizeCountryToRegionCode(countryCode: string | null | undefined): RegionCode {
  const cc = (countryCode ?? '').trim().toUpperCase();
  if (!cc || cc === 'XX' || cc === 'T1' || cc === 'ZZ' || cc === 'GLOBAL') return 'GLOBAL';
  if (cc === 'PK') return 'PK';
  if (cc === 'JP') return 'JP';
  if (cc === 'GB' || cc === 'UK') return 'GB';
  if (cc === 'US') return 'US';
  if (cc === 'IN') return 'IN';
  if (cc === 'TH') return 'TH';
  if (cc === 'ZA') return 'ZA';
  if (cc === 'SG') return 'SG';
  if (cc === 'AU') return 'AU';
  if (cc === 'EU' || EU_COUNTRY_CODES.has(cc)) return 'EU';
  if (GULF_COUNTRY_CODES.has(cc)) return 'AE';
  return 'GLOBAL';
}

export function resolveRegionProfile(countryCode: string | null | undefined): RegionProfile {
  return REGION_PROFILES[normalizeCountryToRegionCode(countryCode)];
}

export function isValidRegionParam(value: string | null | undefined): boolean {
  const v = (value ?? '').trim().toUpperCase();
  return v === 'GLOBAL' || /^[A-Z]{2}$/.test(v);
}

/**
 * Checks whether a Forex Real Market symbol is allowed for the given country/region.
 * Quotex OTC symbols (`_OTC`) are NEVER blocked by this filter.
 */
export function isSymbolAllowedInRegion(
  symbol: string,
  countryCode: string | null | undefined
): boolean {
  const s = (symbol ?? '').trim().toUpperCase();
  if (!s) return false;
  if (s.includes('_OTC')) return true;
  const profile = resolveRegionProfile(countryCode);
  return !profile.blockedSymbols.includes(s);
}

export function filterSymbolsForRegion(
  symbols: string[],
  countryCode: string | null | undefined
): string[] {
  const profile = resolveRegionProfile(countryCode);
  if (profile.blockedSymbols.length === 0) return symbols;
  const blocked = new Set(profile.blockedSymbols);
  return symbols.filter((sym) => {
    const s = sym.toUpperCase();
    return s.includes('_OTC') || !blocked.has(s);
  });
}

export function filterRadarItemsForRegion<T extends { symbol: string; isOtc?: boolean }>(
  items: T[],
  countryCode: string | null | undefined
): T[] {
  const profile = resolveRegionProfile(countryCode);
  if (profile.blockedSymbols.length === 0) return items;
  const blocked = new Set(profile.blockedSymbols);
  return items.filter((item) => {
    if (item.isOtc) return true;
    const s = item.symbol.toUpperCase();
    return s.includes('_OTC') || !blocked.has(s);
  });
}

export function inferCountryFromTimezone(timeZone?: string | null): string | null {
  const tz = (timeZone ?? '').trim();
  if (!tz) return null;
  if (tz === 'Asia/Karachi') return 'PK';
  if (tz === 'Europe/London' || tz === 'Europe/Belfast') return 'GB';
  if (tz === 'Asia/Tokyo') return 'JP';
  if (tz === 'Asia/Dubai' || tz === 'Asia/Riyadh' || tz === 'Asia/Qatar' || tz === 'Asia/Kuwait' || tz === 'Asia/Bahrain' || tz === 'Asia/Muscat') return 'AE';
  if (tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta') return 'IN';
  if (tz === 'Asia/Bangkok') return 'TH';
  if (tz === 'Africa/Johannesburg') return 'ZA';
  if (tz === 'Asia/Singapore') return 'SG';
  if (tz.startsWith('Australia/')) return 'AU';
  if (
    tz.startsWith('America/New_York') ||
    tz.startsWith('America/Chicago') ||
    tz.startsWith('America/Denver') ||
    tz.startsWith('America/Los_Angeles') ||
    tz.startsWith('America/Phoenix') ||
    tz.startsWith('America/Anchorage') ||
    tz.startsWith('Pacific/Honolulu')
  ) {
    return 'US';
  }
  if (tz.startsWith('Europe/')) return 'EU';
  return null;
}

export function pickSafeRegionFallbackSymbol(
  currentSymbol: string,
  countryCode: string | null | undefined
): string {
  if (isSymbolAllowedInRegion(currentSymbol, countryCode)) return currentSymbol;
  const profile = resolveRegionProfile(countryCode);
  for (const sym of profile.prioritySymbols) {
    if (isSymbolAllowedInRegion(sym, countryCode)) return sym;
  }
  return 'EURUSDT';
}
