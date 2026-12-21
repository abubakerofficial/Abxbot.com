export type GlobalSessionId =
  | 'LONDON_NY_OVERLAP'
  | 'LONDON_EUROPE'
  | 'NEW_YORK'
  | 'TOKYO_ASIA'
  | 'SYDNEY_PACIFIC'
  | 'ROLLOVER_QUIET'
  | 'OTC_24X7'
  | 'CRYPTO_24X7';

export type SessionRegime =
  | 'OVERLAP_BREAKOUT'
  | 'TREND_MOMENTUM'
  | 'ASIAN_RANGE'
  | 'LOW_LIQUIDITY'
  | 'CONTINUOUS_24X7';

export interface WorldSessionStatus {
  code: 'SYD' | 'TKY' | 'LDN' | 'NY' | 'CRYPTO' | 'OTC';
  nameEn: string;
  nameUr: string;
  isOpen: boolean;
  hoursPkt: string;
}

export interface GlobalSessionContext {
  sessionId: GlobalSessionId;
  activeHubs: Array<'London' | 'Europe' | 'New York' | 'Tokyo' | 'Sydney' | 'Quotex OTC' | 'Crypto'>;
  allSessions?: WorldSessionStatus[];
  sessionNameEn: string;
  sessionNameUr: string;
  regime: SessionRegime;
  regimeLabelEn: string;
  regimeLabelUr: string;
  pktTimeLabel: string;
  pktClockWithSeconds?: string;
  pktDayHourLabel: string;
  sessionRemainingLabel?: string;
  killZoneActive?: boolean;
  killZoneLabelEn?: string;
  killZoneLabelUr?: string;
  utcHour: number;
  pktHour: number;
  pktMinute: number;
  isWeekendFxPaused: boolean;
  scoreModifier: number;
  minEdgeAdjust: number;
  bestPairsHint: string;
  guidanceEn: string;
  guidanceUr: string;
}

const WEEKDAY_NAMES_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function formatPakistanClock(nowMs: number): {
  pktTimeLabel: string;
  pktClockWithSeconds: string;
  pktDayHourLabel: string;
  pktHour: number;
  pktMinute: number;
  pktSecond: number;
  pktDayIndex: number;
  utcHour: number;
  utcMinute: number;
  utcDayIndex: number;
} {
  const safeMs = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : Date.now();
  const utcDate = new Date(safeMs);
  const utcHour = utcDate.getUTCHours();
  const utcMinute = utcDate.getUTCMinutes();
  const utcDayIndex = utcDate.getUTCDay();

  // Pakistan Standard Time (Asia/Karachi) is strictly UTC+5 year-round (no DST)
  const pktDate = new Date(safeMs + 5 * 3600 * 1000);
  const pktHour = pktDate.getUTCHours();
  const pktMinute = pktDate.getUTCMinutes();
  const pktSecond = pktDate.getUTCSeconds();
  const pktDayIndex = pktDate.getUTCDay();

  const h12 = pktHour % 12 === 0 ? 12 : pktHour % 12;
  const ampm = pktHour >= 12 ? 'PM' : 'AM';
  const mm = String(pktMinute).padStart(2, '0');
  const ss = String(pktSecond).padStart(2, '0');
  const hh = String(h12).padStart(2, '0');
  const pktTimeLabel = `${hh}:${mm} ${ampm} PKT`;
  const pktClockWithSeconds = `${hh}:${mm}:${ss} ${ampm} PKT`;
  const pktDayHourLabel = `${WEEKDAY_NAMES_EN[pktDayIndex]} · ${pktTimeLabel}`;

  return {
    pktTimeLabel,
    pktClockWithSeconds,
    pktDayHourLabel,
    pktHour,
    pktMinute,
    pktSecond,
    pktDayIndex,
    utcHour,
    utcMinute,
    utcDayIndex,
  };
}

function formatRemainingToUtcHour(utcHour: number, utcMinute: number, endUtcHour: number): string {
  let remMin = (endUtcHour - utcHour) * 60 - utcMinute;
  if (remMin < 0) remMin += 24 * 60;
  const h = Math.floor(remMin / 60);
  const m = remMin % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m left` : `${m}m left`;
}

function getSilverBulletBadge(nowMs: number): {
  active: boolean;
  labelEn: string;
  labelUr: string;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      hour12: false,
      hour: '2-digit',
      timeZoneName: 'short',
    }).formatToParts(new Date(nowMs));
    const hRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const nyHour = hRaw === 24 ? 0 : hRaw;
    const isEdt = /EDT/i.test(parts.find((p) => p.type === 'timeZoneName')?.value ?? 'EST');
    if (nyHour === 3) return { active: true, labelEn: 'SB LIVE · London', labelUr: 'سلور بلٹ · لندن' };
    if (nyHour === 10) return { active: true, labelEn: 'SB LIVE · NY AM', labelUr: 'سلور بلٹ · نیویارک AM' };
    if (nyHour === 14) return { active: true, labelEn: 'SB LIVE · NY PM', labelUr: 'سلور بلٹ · نیویارک PM' };
    const next =
      nyHour < 3
        ? isEdt ? '12PM PKT' : '1PM PKT'
        : nyHour < 10
          ? isEdt ? '7PM PKT' : '8PM PKT'
          : nyHour < 14
            ? isEdt ? '11PM PKT' : '12AM PKT'
            : isEdt ? '12PM PKT' : '1PM PKT';
    return { active: false, labelEn: `Next SB ${next}`, labelUr: `اگلا SB ${next}` };
  } catch {
    return { active: false, labelEn: 'SB Watch', labelUr: 'SB واچ' };
  }
}

function detectMarketBucket(symbolOrName: string): 'otc' | 'crypto' | 'fx' {
  const upper = symbolOrName.toUpperCase();
  if (upper.includes('OTC')) return 'otc';
  if (
    /^(BTC|ETH|SOL|BNB|XRP|DOGE|LTC|ADA|TRX|TON|PEPE|USDC)/.test(upper) &&
    !upper.startsWith('BTCXAU')
  ) {
    return 'crypto';
  }
  return 'fx';
}

/**
 * Computes institutional global trading session context anchored on UTC + Pakistan Time (PKT, UTC+5):
 * - London & Europe (07:00–16:00 UTC / 12:00 PM–09:00 PM PKT)
 * - London–NY Overlap (12:00–16:00 UTC / 05:00 PM–09:00 PM PKT)
 * - New York (12:00–21:00 UTC / 05:00 PM–02:00 AM PKT)
 * - Tokyo / Asia (00:00–09:00 UTC / 05:00 AM–02:00 PM PKT)
 * - Sydney / Rollover (21:00–23:59 UTC / 02:00 AM–05:00 AM PKT)
 */
export function getGlobalMarketSession(
  nowMs = Date.now(),
  symbolOrName = 'PAXGUSDT'
): GlobalSessionContext {
  const clk = formatPakistanClock(nowMs);
  const { utcHour, utcMinute, utcDayIndex } = clk;
  const bucket = detectMarketBucket(symbolOrName);
  const sb = getSilverBulletBadge(nowMs);
  const commonClock = {
    pktClockWithSeconds: clk.pktClockWithSeconds,
    killZoneActive: sb.active,
    killZoneLabelEn: sb.labelEn,
    killZoneLabelUr: sb.labelUr,
  };

  const isWeekendFxPaused =
    utcDayIndex === 6 ||
    (utcDayIndex === 5 && utcHour >= 22) ||
    (utcDayIndex === 0 && utcHour < 22);

  // Live open/closed status for EVERY global market hub (exact UTC windows mapped to PKT UTC+5)
  const sydOpen = !isWeekendFxPaused && (utcHour >= 21 || utcHour < 6); // 02:00 AM–11:00 AM PKT
  const tkyOpen = !isWeekendFxPaused && utcHour >= 0 && utcHour < 9; // 05:00 AM–02:00 PM PKT
  const ldnOpen = !isWeekendFxPaused && utcHour >= 7 && utcHour < 16; // 12:00 PM–09:00 PM PKT
  const nyOpen = !isWeekendFxPaused && utcHour >= 12 && utcHour < 21; // 05:00 PM–02:00 AM PKT
  const allSessions: WorldSessionStatus[] = [
    { code: 'SYD', nameEn: 'Sydney', nameUr: 'سڈنی', isOpen: sydOpen, hoursPkt: '2AM–11AM PKT' },
    { code: 'TKY', nameEn: 'Tokyo', nameUr: 'ٹوکیو', isOpen: tkyOpen, hoursPkt: '5AM–2PM PKT' },
    { code: 'LDN', nameEn: 'London', nameUr: 'لندن', isOpen: ldnOpen, hoursPkt: '12PM–9PM PKT' },
    { code: 'NY', nameEn: 'New York', nameUr: 'نیویارک', isOpen: nyOpen, hoursPkt: '5PM–2AM PKT' },
    { code: 'CRYPTO', nameEn: 'Crypto 24/7', nameUr: 'کرپٹو 24/7', isOpen: true, hoursPkt: '24/7 Live' },
    { code: 'OTC', nameEn: 'OTC 24/7', nameUr: 'OTC 24/7', isOpen: true, hoursPkt: '24/7 Live' },
  ];

  const commonMeta = {
    ...commonClock,
    allSessions,
  };

  if (bucket === 'otc') {
    const londonWindow = ldnOpen;
    const nyWindow = nyOpen;
    const activeHubs: GlobalSessionContext['activeHubs'] = ['Quotex OTC'];
    if (londonWindow) activeHubs.push('London', 'Europe');
    if (nyWindow) activeHubs.push('New York');
    if (!londonWindow && !nyWindow && utcHour >= 0 && utcHour < 9) activeHubs.push('Tokyo');

    return {
      sessionId: 'OTC_24X7',
      activeHubs,
      sessionNameEn: 'Quotex OTC 24/7 (PKT Active)',
      sessionNameUr: 'کوٹیکس OTC 24/7 سیشن (پاکستان ٹائم)',
      regime: 'CONTINUOUS_24X7',
      regimeLabelEn: 'Closed-Candle S/R & Momentum',
      regimeLabelUr: 'کلوزڈ کینڈل S/R اور مومنٹم',
      pktTimeLabel: clk.pktTimeLabel,
      pktDayHourLabel: clk.pktDayHourLabel,
      ...commonMeta,
      sessionRemainingLabel: '24/7 Open',
      utcHour: clk.utcHour,
      pktHour: clk.pktHour,
      pktMinute: clk.pktMinute,
      isWeekendFxPaused,
      scoreModifier: 2,
      minEdgeAdjust: 0,
      bestPairsHint: 'XAU/USD Gold (OTC) · BTC/USD (OTC) · EUR/USD (OTC)',
      guidanceEn:
        'Quotex OTC runs 24/7 — strictly follow closed-candle confirmation, S/R boundaries, and single-trade discipline.',
      guidanceUr:
        'کوٹیکس OTC چوبیس گھنٹے چلتا ہے — صرف مکمل کینڈل کنفرمیشن اور سپورٹ/ریزسٹنس پر ایک وقت میں ایک ٹریڈ لیں۔',
    };
  }

  if (bucket === 'crypto') {
    const inOverlap = !isWeekendFxPaused && utcHour >= 12 && utcHour < 16;
    const inNyOrLondon = !isWeekendFxPaused && (utcHour >= 7 && utcHour < 21);
    return {
      sessionId: 'CRYPTO_24X7',
      activeHubs: inOverlap
        ? ['Crypto', 'London', 'New York']
        : inNyOrLondon
          ? ['Crypto', utcHour < 16 ? 'London' : 'New York']
          : ['Crypto', 'Tokyo'],
      sessionNameEn: inOverlap
        ? 'Crypto · London–NY Peak Flow'
        : inNyOrLondon
          ? 'Crypto · Western Session Flow'
          : 'Crypto 24/7 · Asia Liquidity',
      sessionNameUr: inOverlap
        ? 'کرپٹو · لندن و نیویارک پیک سیشن'
        : inNyOrLondon
          ? 'کرپٹو · یورپ/نیویارک فلو'
          : 'کرپٹو 24/7 · ایشیا سیشن',
      regime: inOverlap ? 'OVERLAP_BREAKOUT' : 'CONTINUOUS_24X7',
      regimeLabelEn: inOverlap ? 'Institutional Breakout Impulse' : '24/7 Trend & Orderflow',
      regimeLabelUr: inOverlap ? 'تیز بریک آؤٹ اور والیوم' : '24/7 ٹرینڈ اور آرڈر فلو',
      pktTimeLabel: clk.pktTimeLabel,
      pktDayHourLabel: clk.pktDayHourLabel,
      ...commonMeta,
      sessionRemainingLabel: inOverlap
        ? formatRemainingToUtcHour(utcHour, utcMinute, 16)
        : '24/7 Open',
      utcHour: clk.utcHour,
      pktHour: clk.pktHour,
      pktMinute: clk.pktMinute,
      isWeekendFxPaused,
      scoreModifier: inOverlap ? 4 : 2,
      minEdgeAdjust: inOverlap ? -1 : 0,
      bestPairsHint: 'BTC/USD · ETH/USD · SOL/USD',
      guidanceEn: inOverlap
        ? 'London–NY overlap drives peak BTC/Crypto breakouts and FVG continuation setups.'
        : 'Wait for Order Block retests or clean closed-candle breakouts; avoid mid-range chop.',
      guidanceUr: inOverlap
        ? 'لندن اور نیویارک اوورلیپ میں کرپٹو بریک آؤٹ اور ٹرینڈ تیز چلتا ہے — ٹرینڈ کے ساتھ ٹریڈ لیں۔'
        : 'سائیڈ ویز کینڈلز سے بچیں اور صاف آرڈر بلاک یا بریک آؤٹ ری ٹیسٹ پر انٹری لیں۔',
    };
  }

  // Weekend Forex / Metals pause
  if (isWeekendFxPaused) {
    return {
      sessionId: 'ROLLOVER_QUIET',
      activeHubs: ['Quotex OTC', 'Crypto'],
      sessionNameEn: 'Weekend FX/Metals Closed · Use OTC',
      sessionNameUr: 'ہفتہ وار فوریکس/گولڈ بند — OTC آن ہے',
      regime: 'LOW_LIQUIDITY',
      regimeLabelEn: 'Interbank Exchange Closed',
      regimeLabelUr: 'انٹربینک مارکیٹ بند',
      pktTimeLabel: clk.pktTimeLabel,
      pktDayHourLabel: clk.pktDayHourLabel,
      ...commonMeta,
      sessionRemainingLabel: 'Weekend Pause',
      utcHour: clk.utcHour,
      pktHour: clk.pktHour,
      pktMinute: clk.pktMinute,
      isWeekendFxPaused: true,
      scoreModifier: -10,
      minEdgeAdjust: 8,
      bestPairsHint: 'XAU/USD Gold (OTC) · BTC/USD · EUR/USD (OTC)',
      guidanceEn:
        'Live interbank Forex/Gold is closed for the weekend — switch to Quotex OTC or BTC/USD for live setups.',
      guidanceUr:
        'لائیو فوریکس اور گولڈ ویک اینڈ پر بند ہے — لائیو ٹریڈنگ کے لیے Quotex OTC یا BTC/USD منتخب کریں۔',
    };
  }

  // 12:00 - 15:59 UTC (05:00 PM - 08:59 PM PKT): London & New York Overlap (Prime Gold & EUR/USD volatility)
  if (utcHour >= 12 && utcHour < 16) {
    return {
      sessionId: 'LONDON_NY_OVERLAP',
      activeHubs: ['London', 'Europe', 'New York'],
      sessionNameEn: 'London + New York Overlap (Peak)',
      sessionNameUr: 'لندن + نیویارک اوورلیپ (پیک سیشن)',
      regime: 'OVERLAP_BREAKOUT',
      regimeLabelEn: 'High-Liquidity Trend & Breakouts',
      regimeLabelUr: 'ہائی والیوم بریک آؤٹ اور تیز ٹرینڈ',
      pktTimeLabel: clk.pktTimeLabel,
      pktDayHourLabel: clk.pktDayHourLabel,
      ...commonMeta,
      sessionRemainingLabel: formatRemainingToUtcHour(utcHour, utcMinute, 16),
      utcHour: clk.utcHour,
      pktHour: clk.pktHour,
      pktMinute: clk.pktMinute,
      isWeekendFxPaused: false,
      scoreModifier: 5,
      minEdgeAdjust: -1,
      bestPairsHint: 'XAU/USD Gold · EUR/USD · GBP/USD',
      guidanceEn:
        'Peak institutional liquidity (5–9 PM PKT): Gold & EUR/USD breakouts, FVG & Holy Grail pullbacks lead.',
      guidanceUr:
        'شام 5 سے رات 9 پاکستان ٹائم پر لندن اور نیویارک ایک ساتھ کھلتے ہیں — گولڈ اور فوریکس میں مضبوط ٹرینڈ ٹریڈز بنتی ہیں۔',
    };
  }

  // 07:00 - 11:59 UTC (12:00 PM - 04:59 PM PKT): Tokyo+London Overlap (07-09) & London/Europe (09-12)
  if (utcHour >= 7 && utcHour < 12) {
    const tkyLdnOverlap = utcHour < 9;
    return {
      sessionId: 'LONDON_EUROPE',
      activeHubs: tkyLdnOverlap ? ['Tokyo', 'London', 'Europe'] : ['London', 'Europe'],
      sessionNameEn: tkyLdnOverlap
        ? 'Tokyo + London + Europe Overlap'
        : 'London & Europe Session Active',
      sessionNameUr: tkyLdnOverlap
        ? 'ٹوکیو + لندن + یورپ اوورلیپ'
        : 'لندن اور یورپ سیشن فعال',
      regime: 'TREND_MOMENTUM',
      regimeLabelEn: tkyLdnOverlap ? 'Asia-to-Europe Breakout' : 'European Breakout & S/R Flip',
      regimeLabelUr: tkyLdnOverlap ? 'ایشیا ٹو یورپ بریک آؤٹ' : 'یورپین بریک آؤٹ اور ٹرینڈ مومنٹم',
      pktTimeLabel: clk.pktTimeLabel,
      pktDayHourLabel: clk.pktDayHourLabel,
      ...commonMeta,
      sessionRemainingLabel: formatRemainingToUtcHour(utcHour, utcMinute, tkyLdnOverlap ? 9 : 12),
      utcHour: clk.utcHour,
      pktHour: clk.pktHour,
      pktMinute: clk.pktMinute,
      isWeekendFxPaused: false,
      scoreModifier: 4,
      minEdgeAdjust: 0,
      bestPairsHint: 'EUR/USD · GBP/USD · EUR/JPY · XAU/USD Gold',
      guidanceEn: tkyLdnOverlap
        ? 'Tokyo + London overlap (12–2 PM PKT): JPY/EUR/Gold liquidity expands rapidly.'
        : 'London/Europe hours (2–5 PM PKT): watch Asian range sweeps (Turtle Soup) and S/R polarity flip trends.',
      guidanceUr: tkyLdnOverlap
        ? 'دوپہر 12 سے 2 پاکستان ٹائم میں ٹوکیو اور لندن دونوں ایک ساتھ کھلتے ہیں — تیز مووز بنتی ہیں۔'
        : 'دوپہر 2 سے شام 5 پاکستان ٹائم میں لندن/یورپ مارکیٹ ٹرینڈ بناتی ہے — S/R فلپ اور بریک آؤٹ فالو کریں۔',
    };
  }

  // 16:00 - 20:59 UTC (09:00 PM - 01:59 AM PKT): New York Session
  if (utcHour >= 16 && utcHour < 21) {
    return {
      sessionId: 'NEW_YORK',
      activeHubs: ['New York'],
      sessionNameEn: 'New York Session Active',
      sessionNameUr: 'نیویارک سیشن فعال',
      regime: 'TREND_MOMENTUM',
      regimeLabelEn: 'US Macro & Trend Continuation',
      regimeLabelUr: 'امریکی سیشن ٹرینڈ اور نیوز موو',
      pktTimeLabel: clk.pktTimeLabel,
      pktDayHourLabel: clk.pktDayHourLabel,
      ...commonMeta,
      sessionRemainingLabel: formatRemainingToUtcHour(utcHour, utcMinute, 21),
      utcHour: clk.utcHour,
      pktHour: clk.pktHour,
      pktMinute: clk.pktMinute,
      isWeekendFxPaused: false,
      scoreModifier: 3,
      minEdgeAdjust: 0,
      bestPairsHint: 'XAU/USD Gold · USD/CAD · USD/JPY · USCrude',
      guidanceEn:
        'New York session (9 PM–2 AM PKT): respect VWAP direction and US dollar/Gold macro trend.',
      guidanceUr:
        'رات 9 سے 2 بجے پاکستان ٹائم میں نیویارک سیشن چلتا ہے — VWAP اور امریکی ڈالر/گولڈ ٹرینڈ فالو کریں۔',
    };
  }

  // 21:00 - 23:59 UTC (02:00 AM - 04:59 AM PKT): NY Close Rollover / Thin Sydney open
  if (utcHour >= 21 && utcHour < 24) {
    return {
      sessionId: utcHour === 21 || utcHour === 22 ? 'ROLLOVER_QUIET' : 'SYDNEY_PACIFIC',
      activeHubs: ['Sydney'],
      sessionNameEn:
        utcHour < 23 ? 'NY Rollover · Low Liquidity Window' : 'Sydney Session Opening',
      sessionNameUr:
        utcHour < 23 ? 'رول اوور سیشن · کم لیکویڈیٹی (احتیاط)' : 'سڈنی سیشن اوپن',
      regime: 'LOW_LIQUIDITY',
      regimeLabelEn: 'Spread Widening / Strict Filter Only',
      regimeLabelUr: 'اسپریڈ زیادہ · صرف مضبوط کنفرم ٹریڈ',
      pktTimeLabel: clk.pktTimeLabel,
      pktDayHourLabel: clk.pktDayHourLabel,
      ...commonMeta,
      utcHour: clk.utcHour,
      pktHour: clk.pktHour,
      pktMinute: clk.pktMinute,
      isWeekendFxPaused: false,
      scoreModifier: -5,
      minEdgeAdjust: 6,
      bestPairsHint: 'AUD/USD · NZD/USD · Switch to OTC/Crypto if flat',
      guidanceEn:
        'Quiet post-NY rollover (2–5 AM PKT): stricter A+ confluence enforced to prevent wide-spread fakeouts.',
      guidanceUr:
        'رات 2 سے فجر 5 بجے پاکستان ٹائم پر مارکیٹ سست ہوتی ہے — صرف ہائی کنفرمیشن یا OTC/کرپٹو ٹریڈ لیں۔',
    };
  }

  // 00:00 - 06:59 UTC (05:00 AM - 11:59 AM PKT): Tokyo & Asian Range Session
  return {
    sessionId: 'TOKYO_ASIA',
    activeHubs: ['Tokyo', 'Sydney'],
    sessionNameEn: 'Tokyo & Asian Session Active',
    sessionNameUr: 'ٹوکیو اور ایشیائی سیشن فعال',
    regime: 'ASIAN_RANGE',
    regimeLabelEn: 'Range Support / Resistance Sweeps',
    regimeLabelUr: 'رینج سپورٹ / ریزسٹنس اور ریورسل',
    pktTimeLabel: clk.pktTimeLabel,
    pktDayHourLabel: clk.pktDayHourLabel,
    ...commonMeta,
    sessionRemainingLabel: formatRemainingToUtcHour(utcHour, utcMinute, 7),
    utcHour: clk.utcHour,
    pktHour: clk.pktHour,
    pktMinute: clk.pktMinute,
    isWeekendFxPaused: false,
    scoreModifier: 1,
    minEdgeAdjust: 1,
    bestPairsHint: 'USD/JPY · AUD/USD · NZD/USD · XAU/USD Gold',
    guidanceEn:
      'Tokyo/Asia hours (5 AM–12 PM PKT): clean S/R bounces & JPY/AUD setups perform better than mid-range breakouts.',
    guidanceUr:
      'صبح 5 سے دوپہر 12 بجے پاکستان ٹائم میں ایشیائی رینج چلتی ہے — سپورٹ/ریزسٹنس باؤنس اور JPY پیئرز بہتر چلتے ہیں۔',
  };
}
