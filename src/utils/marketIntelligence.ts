import { GoogleGenAI } from '@google/genai';
import { getAssetBySymbol } from '../data/assets.ts';
import type {
  ForexFactoryEvent,
  MarketIntelligenceReport,
  MarketIntelligenceSource,
  NewsCatalystEvent,
  NewsTargetPlan,
  NewsTradeAnalysisResult,
} from '../types/trading.ts';
import { fetchSwissquoteQuote } from './marketFeed.ts';

interface IntelligenceCacheEntry {
  fetchedAt: number;
  report: MarketIntelligenceReport;
}

interface SearchSentimentCacheEntry {
  fetchedAt: number;
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  headline: string;
  citations: Array<{ title: string; url: string }>;
}

const intelligenceCache = new Map<string, IntelligenceCacheEntry>();
const searchSentimentCache = new Map<string, SearchSentimentCacheEntry>();
const INTELLIGENCE_TTL_MS = 10_000;
const SEARCH_TTL_MS = 60_000;
const FF_CALENDAR_TTL_MS = 4 * 60_000;

export interface RawForexFactoryItem {
  title?: string;
  country?: string;
  date?: string;
  impact?: string;
  forecast?: string;
  previous?: string;
  actual?: string;
}

let ffCalendarCache: { fetchedAt: number; items: RawForexFactoryItem[] } | null = null;
let ffCalendarInFlight: Promise<RawForexFactoryItem[]> | null = null;

function formatPktCalendarTime(epochMs: number): string {
  const shifted = new Date(epochMs + 5 * 3600 * 1000);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const d = days[shifted.getUTCDay()];
  const h24 = shifted.getUTCHours();
  const mins = String(shifted.getUTCMinutes()).padStart(2, '0');
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${d} ${String(h12).padStart(2, '0')}:${mins} ${ampm} PKT`;
}

function formatPktDateLabel(epochMs: number): string {
  const shifted = new Date(epochMs + 5 * 3600 * 1000);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${days[shifted.getUTCDay()]}, ${String(shifted.getUTCDate()).padStart(2, '0')} ${months[shifted.getUTCMonth()]} ${shifted.getUTCFullYear()}`;
}

function formatPktFullDateTimeLabel(epochMs: number): string {
  const shifted = new Date(epochMs + 5 * 3600 * 1000);
  const h24 = shifted.getUTCHours();
  const mins = String(shifted.getUTCMinutes()).padStart(2, '0');
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${formatPktDateLabel(epochMs)} · ${String(h12).padStart(2, '0')}:${mins} ${ampm} PKT`;
}

function parseNumericMetric(raw: string): number | null {
  const cleaned = (raw || '').replace(/[,%$BKMkmb\s]/g, '').trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function getRelevantCurrencies(symbol: string, displayName: string): Set<string> {
  const clean = displayName.replace(/\s*\(OTC\)\s*/i, '').trim().toUpperCase();
  const upperSym = symbol.toUpperCase();
  const set = new Set<string>();

  if (/XAU|PAXG|XAG|GOLD|SILVER|BTC|ETH|SOL|BNB|XRP|DOGE|LTC|ADA|TON|USCRUDE|UKBRENT|NASDAQ|SPX/.test(`${upperSym} ${clean}`)) {
    set.add('USD');
  }
  const parts = clean.split('/');
  for (const p of parts) {
    const code = p.replace(/[^A-Z]/g, '').slice(0, 3);
    if (['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF', 'CNY'].includes(code)) {
      set.add(code);
    }
  }
  if (set.size === 0) set.add('USD');
  return set;
}

/**
 * Pure deterministic parser for Forex Factory public JSON calendar feed.
 * Computes exact PKT time, countdown in minutes, impact tier, directional forecast bias,
 * and pre/post-news freeze window around High-Impact releases.
 */
export function formatNewsCountdown(minutesUntil: number): string {
  if (minutesUntil === 0) return 'NOW';
  const abs = Math.abs(minutesUntil);
  const label =
    abs >= 120
      ? `${Math.floor(abs / 60)}h ${abs % 60}m`
      : `${abs}m`;
  return minutesUntil > 0 ? `in ${label}` : `${label} ago`;
}

export function buildEmptyNewsTarget(displayName: string): NewsTargetPlan {
  return {
    mode: 'NONE',
    direction: 'NEUTRAL',
    headlineEn: `No major upcoming or just-released news target on ${displayName}.`,
    headlineUr: `${displayName} پر ابھی یا کل کی کوئی بڑی ٹارگٹ نیوز نہیں۔`,
    confidenceBoost: 0,
  };
}

export function parseForexFactoryCalendar(
  rawItems: RawForexFactoryItem[],
  symbol: string,
  displayName: string,
  nowMs = Date.now()
): {
  events: ForexFactoryEvent[];
  upcomingEvents: ForexFactoryEvent[];
  recentEvents: ForexFactoryEvent[];
  nextHighImpactEvent: ForexFactoryEvent | null;
  newsFreezeActive: boolean;
  calendarBias: 'UP' | 'DOWN' | 'NEUTRAL';
  newsTarget: NewsTargetPlan;
} {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return {
      events: [],
      upcomingEvents: [],
      recentEvents: [],
      nextHighImpactEvent: null,
      newsFreezeActive: false,
      calendarBias: 'NEUTRAL',
      newsTarget: buildEmptyNewsTarget(displayName),
    };
  }

  const relevantCurrencies = getRelevantCurrencies(symbol, displayName);
  const clean = displayName.replace(/\s*\(OTC\)\s*/i, '').trim().toUpperCase();
  const isGoldCryptoOrQuoteUsd = /XAU|PAXG|XAG|GOLD|SILVER|BTC|ETH|SOL|BNB|XRP|DOGE|LTC|ADA|TON/i.test(`${symbol} ${clean}`);
  const pairParts = clean.split('/');
  const baseCurr = (pairParts[0] ?? '').replace(/[^A-Z]/g, '').slice(0, 3);
  const quoteCurr = (pairParts[1] ?? '').replace(/[^A-Z]/g, '').slice(0, 3);

  const parsed: ForexFactoryEvent[] = [];

  for (const item of rawItems) {
    const title = String(item.title ?? '').trim();
    const country = String(item.country ?? '').trim().toUpperCase();
    const dateIso = String(item.date ?? '').trim();
    if (!title || !country || !dateIso) continue;
    if (!relevantCurrencies.has(country)) continue;

    const rawImpact = String(item.impact ?? '').toUpperCase();
    const impact: ForexFactoryEvent['impact'] =
      rawImpact === 'HIGH' ? 'HIGH' : rawImpact === 'MEDIUM' ? 'MEDIUM' : 'LOW';
    if (impact === 'LOW') continue;

    const eventMs = Date.parse(dateIso);
    if (!Number.isFinite(eventMs)) continue;
    const minutesUntil = Math.round((eventMs - nowMs) / 60_000);
    // Keep: recent (-24h..0m) separately, and ALL upcoming events up to 31 days ahead (+0m..+44640m)
    if (minutesUntil < -1440 || minutesUntil > 44640) continue;

    const status: ForexFactoryEvent['status'] =
      minutesUntil < 0
        ? 'RECENT'
        : minutesUntil <= 12
          ? 'LIVE_WINDOW'
          : 'UPCOMING';

    const forecast = String(item.forecast ?? '').trim();
    const previous = String(item.previous ?? '').trim();
    const actual = String(item.actual ?? '').trim();

    // Directional expectation:
    // Priority 1: ACTUAL vs FORECAST (true institutional news surprise on live release!)
    // Priority 2: FORECAST vs PREVIOUS (upcoming / tomorrow expectation)
    let eventBias: ForexFactoryEvent['eventBias'] = 'NEUTRAL';
    const aVal = parseNumericMetric(actual);
    const fVal = parseNumericMetric(forecast);
    const pVal = parseNumericMetric(previous);
    const lowerTitle = title.toLowerCase();
    // Unemployment rate / jobless claims: lower number = stronger currency
    const inverseMetric = /(unemployment|jobless|claims)/.test(lowerTitle);

    const resolvePairBias = (currencyBullish: boolean): 'UP' | 'DOWN' | 'NEUTRAL' => {
      if (country === 'USD' && isGoldCryptoOrQuoteUsd) {
        return currencyBullish ? 'DOWN' : 'UP';
      }
      if (country === baseCurr) {
        return currencyBullish ? 'UP' : 'DOWN';
      }
      if (country === quoteCurr) {
        return currencyBullish ? 'DOWN' : 'UP';
      }
      return 'NEUTRAL';
    };

    if (aVal !== null && fVal !== null && Math.abs(aVal - fVal) > 1e-6) {
      const currencyBullish = inverseMetric ? aVal < fVal : aVal > fVal;
      eventBias = resolvePairBias(currencyBullish);
    } else if (fVal !== null && pVal !== null && Math.abs(fVal - pVal) > 1e-6) {
      const currencyBullish = inverseMetric ? fVal < pVal : fVal > pVal;
      eventBias = resolvePairBias(currencyBullish);
    }

    parsed.push({
      title,
      country,
      impact,
      dateIso,
      pktTimeLabel: formatPktCalendarTime(eventMs),
      pktDateLabel: formatPktDateLabel(eventMs),
      pktFullDateTimeLabel: formatPktFullDateTimeLabel(eventMs),
      minutesUntil,
      status,
      forecast,
      previous,
      actual: actual || undefined,
      eventBias,
    });
  }

  const upcomingEvents = parsed
    .filter((e) => e.status === 'LIVE_WINDOW' || e.status === 'UPCOMING')
    .sort((a, b) => a.minutesUntil - b.minutesUntil)
    .slice(0, 14);
  const recentEvents = parsed
    .filter((e) => e.status === 'RECENT')
    .sort((a, b) => b.minutesUntil - a.minutesUntil)
    .slice(0, 6);

  // Upcoming & LIVE first (NEVER bury upcoming news behind old releases!)
  const events = [...upcomingEvents, ...recentEvents.filter((e) => e.minutesUntil >= -60)].slice(0, 12);
  const nextHighImpactEvent =
    upcomingEvents.find((e) => e.impact === 'HIGH') ??
    upcomingEvents[0] ??
    recentEvents.find((e) => e.impact === 'HIGH' && e.minutesUntil >= -20) ??
    null;

  // Strict pre-release whipsaw guard (0..+12m before HIGH impact drop).
  // Once news has ACTUALLY released (minutesUntil < 0), we switch to LIVE_TARGET momentum mode instead of blindly freezing!
  const preReleaseHigh = events.find(
    (e) => e.impact === 'HIGH' && e.minutesUntil > 0 && e.minutesUntil <= 12
  );
  const justReleasedDirectional = events.find(
    (e) =>
      e.minutesUntil <= 0 &&
      e.minutesUntil >= -20 &&
      (e.impact === 'HIGH' || e.impact === 'MEDIUM') &&
      e.eventBias !== 'NEUTRAL'
  );
  const newsFreezeActive = Boolean(preReleaseHigh);

  // Near-term bias across just-released (-20..0) and upcoming (0..+120m) events
  let biasPts = 0;
  for (const e of events) {
    if (e.minutesUntil >= -20 && e.minutesUntil <= 120) {
      const w = e.impact === 'HIGH' ? (e.actual ? 3 : 2) : 1;
      if (e.eventBias === 'UP') biasPts += w;
      else if (e.eventBias === 'DOWN') biasPts -= w;
    }
  }
  const calendarBias: 'UP' | 'DOWN' | 'NEUTRAL' =
    biasPts >= 2 ? 'UP' : biasPts <= -2 ? 'DOWN' : 'NEUTRAL';

  // Build explicit NewsTargetPlan covering LIVE released news, PRE-RELEASE guard, and TOMORROW/UPCOMING news!
  let newsTarget: NewsTargetPlan = buildEmptyNewsTarget(displayName);
  if (justReleasedDirectional) {
    const dir = justReleasedDirectional.eventBias;
    const isActualSurprise = Boolean(justReleasedDirectional.actual && justReleasedDirectional.forecast);
    const whenText = formatNewsCountdown(justReleasedDirectional.minutesUntil);
    const nums = isActualSurprise
      ? `Actual ${justReleasedDirectional.actual} vs Forecast ${justReleasedDirectional.forecast}`
      : justReleasedDirectional.forecast
        ? `Forecast ${justReleasedDirectional.forecast} vs Prev ${justReleasedDirectional.previous || '—'}`
        : '';
    newsTarget = {
      mode: 'LIVE_TARGET',
      direction: dir,
      eventTitle: justReleasedDirectional.title,
      country: justReleasedDirectional.country,
      impact: justReleasedDirectional.impact,
      minutesUntil: justReleasedDirectional.minutesUntil,
      pktTimeLabel: justReleasedDirectional.pktTimeLabel,
      actual: justReleasedDirectional.actual,
      forecast: justReleasedDirectional.forecast,
      previous: justReleasedDirectional.previous,
      confidenceBoost: justReleasedDirectional.impact === 'HIGH' ? (isActualSurprise ? 24 : 20) : 14,
      headlineEn: `LIVE NEWS TARGET ${dir}: ${justReleasedDirectional.country} ${justReleasedDirectional.title} (${whenText})${nums ? ` · ${nums}` : ''} — follow post-release ${dir} momentum.`,
      headlineUr: `لائیو نیوز ٹارگٹ ${dir === 'UP' ? 'اوپر (UP)' : 'نیچے (DOWN)'}: ${justReleasedDirectional.country} ${justReleasedDirectional.title} (${whenText})${nums ? ` · ${nums}` : ''} — نیوز کے مطابق مارکیٹ ${dir === 'UP' ? 'اپ (UP)' : 'ڈاؤن (DOWN)'} ٹارگٹ ہے۔`,
    };
  } else if (preReleaseHigh) {
    const dir = preReleaseHigh.eventBias;
    const whenText = formatNewsCountdown(preReleaseHigh.minutesUntil);
    const inSetupWindow = preReleaseHigh.minutesUntil >= 5 && preReleaseHigh.minutesUntil <= 10;
    const planHintEn =
      dir !== 'NEUTRAL'
        ? inSetupWindow
          ? ` PRE-NEWS ${dir} SETUP (5–10m before release): Forecast ${preReleaseHigh.forecast || '—'} vs Prev ${preReleaseHigh.previous || '—'} — use strict SL (high spike risk on release).`
          : ` Expected target after drop: ${dir} (Forecast ${preReleaseHigh.forecast || '—'} vs Prev ${preReleaseHigh.previous || '—'}).`
        : ' Wait for Actual release direction — news spike risk is extreme.';
    const planHintUr =
      dir !== 'NEUTRAL'
        ? inSetupWindow
          ? ` 5–10 منٹ پہلے نیوز سیٹ اپ (${dir === 'UP' ? 'اوپر UP' : 'نیچے DOWN'}): فورکاسٹ ${preReleaseHigh.forecast || '—'} بمقابلہ پچھلا ${preReleaseHigh.previous || '—'} — سخت SL لازمی رکھیں، ریلیز پر تیز اسپائک ہو سکتی ہے۔`
          : ` ریلیز کے بعد متوقع ٹارگٹ: ${dir === 'UP' ? 'اوپر (UP)' : 'نیچے (DOWN)'}۔`
        : ' ایکچوئل ریلیز ڈائریکشن کا انتظار کریں۔';
    newsTarget = {
      mode: 'PRE_RELEASE_FREEZE',
      direction: dir,
      eventTitle: preReleaseHigh.title,
      country: preReleaseHigh.country,
      impact: preReleaseHigh.impact,
      minutesUntil: preReleaseHigh.minutesUntil,
      pktTimeLabel: preReleaseHigh.pktTimeLabel,
      forecast: preReleaseHigh.forecast,
      previous: preReleaseHigh.previous,
      confidenceBoost: inSetupWindow && dir !== 'NEUTRAL' ? 10 : 0,
      headlineEn: `${inSetupWindow ? 'PRE-NEWS SETUP' : 'PRE-RELEASE GUARD'} (${whenText}): ${preReleaseHigh.country} ${preReleaseHigh.title} at ${preReleaseHigh.pktTimeLabel}.${planHintEn}`,
      headlineUr: `${inSetupWindow ? 'نیوز سے پہلے سیٹ اپ' : 'نیوز ریلیز سے پہلے احتیاط'} (${whenText}): ${preReleaseHigh.country} ${preReleaseHigh.title} (${preReleaseHigh.pktTimeLabel})۔${planHintUr}`,
    };
  } else {
    const upcomingDirectional =
      events.find((e) => e.minutesUntil > 12 && e.impact === 'HIGH' && e.eventBias !== 'NEUTRAL') ??
      events.find((e) => e.minutesUntil > 12 && e.minutesUntil <= 180 && e.eventBias !== 'NEUTRAL') ??
      events.find((e) => e.minutesUntil > 12 && e.impact === 'HIGH') ??
      null;
    if (upcomingDirectional) {
      const dir = upcomingDirectional.eventBias;
      const whenText = formatNewsCountdown(upcomingDirectional.minutesUntil);
      const isTomorrow = upcomingDirectional.minutesUntil >= 360;
      const nums = upcomingDirectional.forecast
        ? `Forecast ${upcomingDirectional.forecast} vs Prev ${upcomingDirectional.previous || '—'}`
        : '';
      const prefixEn = isTomorrow ? 'TOMORROW/UPCOMING NEWS' : 'UPCOMING NEWS';
      const prefixUr = isTomorrow ? 'کل کی اہم نیوز الرٹ' : 'آنے والی نیوز';
      newsTarget = {
        mode: 'UPCOMING_TARGET',
        direction: dir,
        eventTitle: upcomingDirectional.title,
        country: upcomingDirectional.country,
        impact: upcomingDirectional.impact,
        minutesUntil: upcomingDirectional.minutesUntil,
        pktTimeLabel: upcomingDirectional.pktTimeLabel,
        forecast: upcomingDirectional.forecast,
        previous: upcomingDirectional.previous,
        confidenceBoost: 0,
        headlineEn: `${prefixEn} ${dir !== 'NEUTRAL' ? `TARGET ${dir}` : 'WATCH'} (FORECAST ONLY — WAIT): ${upcomingDirectional.country} ${upcomingDirectional.title} (${whenText} · ${upcomingDirectional.pktTimeLabel})${nums ? ` · ${nums}` : ''}. Do NOT enter blindly — wait for Actual release & live chart breakout.`,
        headlineUr: `${prefixUr} ${dir === 'UP' ? 'فورکاسٹ اندازہ اوپر (UP)' : dir === 'DOWN' ? 'فورکاسٹ اندازہ نیچے (DOWN)' : 'الرٹ'} (صرف اندازہ — انتظار کریں): ${upcomingDirectional.country} ${upcomingDirectional.title} (${upcomingDirectional.pktTimeLabel} · ${whenText})${nums ? ` · ${nums}` : ''} — اندھی ٹریڈ نہ لگائیں، پہلے لائیو کینڈل کنفرم ہونے دیں۔`,
      };
    }
  }

  return {
    events,
    upcomingEvents,
    recentEvents,
    nextHighImpactEvent,
    newsFreezeActive,
    calendarBias,
    newsTarget,
  };
}

/**
 * Generates standard recurring monthly high-impact macro watch dates (USD NFP, CPI, FOMC,
 * Core PCE, Jobless Claims, Retail Sales, EUR ECB, GBP BoE, JPY BoJ) for the next ~31 days
 * so traders always see what major monthly events are coming up even beyond Forex Factory's
 * 2-week JSON horizon. Clearly tagged with isScheduleEstimate: true.
 */
export function buildMonthlyMacroWatchEvents(
  symbol: string,
  displayName: string,
  nowMs = Date.now(),
  existingUpcoming: ForexFactoryEvent[] = []
): ForexFactoryEvent[] {
  const relevant = getRelevantCurrencies(symbol, displayName);
  const existingTitles = new Set(existingUpcoming.map((e) => e.title.toLowerCase()));

  const findNthWeekdayUtc = (year: number, month: number, weekday: number, nth: number, hourUtc: number, minuteUtc = 30) => {
    let count = 0;
    for (let day = 1; day <= 31; day++) {
      const d = new Date(Date.UTC(year, month, day, hourUtc, minuteUtc, 0));
      if (d.getUTCMonth() !== month) break;
      if (d.getUTCDay() === weekday) {
        count++;
        if (count === nth) return d.getTime();
      }
    }
    return null;
  };

  const templates: Array<{ country: string; title: string; weekday: number; nth: number; hourUtc: number; minuteUtc?: number }> = [
    { country: 'USD', title: 'ISM Manufacturing PMI', weekday: 1, nth: 1, hourUtc: 15, minuteUtc: 0 },
    { country: 'USD', title: 'Non-Farm Employment Change (NFP)', weekday: 5, nth: 1, hourUtc: 13, minuteUtc: 30 },
    { country: 'USD', title: 'CPI Inflation Rate (MoM / YoY)', weekday: 3, nth: 2, hourUtc: 13, minuteUtc: 30 },
    { country: 'USD', title: 'Retail Sales (MoM)', weekday: 2, nth: 3, hourUtc: 13, minuteUtc: 30 },
    { country: 'USD', title: 'FOMC Rate Decision & Statement', weekday: 3, nth: 3, hourUtc: 19, minuteUtc: 0 },
    { country: 'USD', title: 'Core PCE Price Index (MoM)', weekday: 5, nth: 4, hourUtc: 13, minuteUtc: 30 },
    { country: 'EUR', title: 'ECB Monetary Policy Rate Decision', weekday: 4, nth: 2, hourUtc: 13, minuteUtc: 15 },
    { country: 'GBP', title: 'BOE Official Bank Rate & MPC', weekday: 4, nth: 1, hourUtc: 12, minuteUtc: 0 },
    { country: 'GBP', title: 'UK CPI Inflation (YoY)', weekday: 3, nth: 3, hourUtc: 7, minuteUtc: 0 },
    { country: 'JPY', title: 'BOJ Policy Rate & Outlook', weekday: 5, nth: 3, hourUtc: 3, minuteUtc: 0 },
    { country: 'CAD', title: 'CAD Employment Change', weekday: 5, nth: 1, hourUtc: 13, minuteUtc: 30 },
    { country: 'AUD', title: 'RBA Cash Rate Decision', weekday: 2, nth: 1, hourUtc: 3, minuteUtc: 30 },
  ];

  const baseDate = new Date(nowMs);
  const results: ForexFactoryEvent[] = [];

  for (let monthOffset = 0; monthOffset <= 1; monthOffset++) {
    const ref = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() + monthOffset, 1));
    const y = ref.getUTCFullYear();
    const m = ref.getUTCMonth();

    for (const tpl of templates) {
      if (!relevant.has(tpl.country)) continue;
      const ms = findNthWeekdayUtc(y, m, tpl.weekday, tpl.nth, tpl.hourUtc, tpl.minuteUtc ?? 30);
      if (!ms || ms < nowMs + 60 * 60_000 || ms > nowMs + 35 * 24 * 60 * 60_000) continue;
      const key = tpl.title.toLowerCase();
      if (Array.from(existingTitles).some((t) => t.includes(key.slice(0, 10)))) continue;
      results.push({
        title: tpl.title,
        country: tpl.country,
        impact: 'HIGH',
        dateIso: new Date(ms).toISOString(),
        pktTimeLabel: formatPktCalendarTime(ms),
        pktDateLabel: formatPktDateLabel(ms),
        pktFullDateTimeLabel: formatPktFullDateTimeLabel(ms),
        minutesUntil: Math.round((ms - nowMs) / 60_000),
        status: 'UPCOMING',
        forecast: '',
        previous: '',
        eventBias: 'NEUTRAL',
        isScheduleEstimate: true,
      });
    }
  }

  return results.sort((a, b) => a.minutesUntil - b.minutesUntil).slice(0, 8);
}

async function fetchForexFactoryCalendar(): Promise<RawForexFactoryItem[]> {
  if (typeof window !== 'undefined') return [];
  if (ffCalendarCache && Date.now() - ffCalendarCache.fetchedAt < FF_CALENDAR_TTL_MS) {
    return ffCalendarCache.items;
  }
  if (!ffCalendarInFlight) {
    ffCalendarInFlight = Promise.all([
      fetchJsonWithTimeout<RawForexFactoryItem[]>(
        'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
        2500
      ),
      fetchJsonWithTimeout<RawForexFactoryItem[]>(
        'https://nfs.faireconomy.media/ff_calendar_nextweek.json',
        2500
      ),
    ])
      .then(([thisWeek, nextWeek]) => {
        const combined: RawForexFactoryItem[] = [];
        const seen = new Set<string>();
        for (const list of [thisWeek, nextWeek]) {
          if (!Array.isArray(list)) continue;
          for (const item of list) {
            const k = `${item.country ?? ''}:${item.date ?? ''}:${item.title ?? ''}`;
            if (seen.has(k)) continue;
            seen.add(k);
            combined.push(item);
          }
        }
        if (combined.length > 0) {
          ffCalendarCache = { fetchedAt: Date.now(), items: combined };
        } else {
          // Back off for TTL window on 429/empty so we keep existing cached items without hammering Cloudflare
          ffCalendarCache = {
            fetchedAt: Date.now(),
            items: ffCalendarCache?.items ?? [],
          };
        }
        return ffCalendarCache.items;
      })
      .finally(() => {
        ffCalendarInFlight = null;
      });
  }
  return ffCalendarInFlight;
}

export interface RssHeadlineItem {
  title: string;
  url: string;
  publisher: string;
  publishedAt?: string;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .trim();
}

export function parseRssHeadlines(xml: string): RssHeadlineItem[] {
  if (!xml || !xml.includes('<item')) return [];
  const items: RssHeadlineItem[] = [];
  const itemMatches = xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);
  for (const m of itemMatches) {
    const block = m[1] ?? '';
    const titleRaw = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '';
    const linkRaw = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i)?.[1] ?? '';
    const pubDateRaw = block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] ?? '';
    const sourceRaw = block.match(/<source\b[^>]*>([\s\S]*?)<\/source>/i)?.[1] ?? '';

    let title = decodeXmlEntities(titleRaw);
    let publisher = decodeXmlEntities(sourceRaw);
    const url = decodeXmlEntities(linkRaw);
    const publishedAt = decodeXmlEntities(pubDateRaw);

    if (!publisher && title.includes(' - ')) {
      const idx = title.lastIndexOf(' - ');
      const candidatePub = title.slice(idx + 3).trim();
      if (candidatePub.length >= 2 && candidatePub.length <= 42) {
        publisher = candidatePub;
        title = title.slice(0, idx).trim();
      }
    }
    if (!title || !url) continue;
    items.push({
      title,
      url,
      publisher: publisher || 'Market Wire',
      publishedAt: publishedAt || undefined,
    });
    if (items.length >= 12) break;
  }
  return items;
}

const TIER1_PUBLISHERS = /(reuters|bloomberg|fxstreet|forex\.com|kitco|coindesk|cnbc|wall street journal|wsj|financial times|marketwatch)/i;
const TIER2_PUBLISHERS = /(yahoo|investing\.com|dailyfx|stonex|the block|cointelegraph|benzinga|barrons|tradingeconomics)/i;
const HIGH_IMPACT_TERMS = /(fed|fomc|cpi|inflation|nfp|nonfarm|payroll|powell|ecb|boe|boj|rate cut|rate hike|interest rate|tariff|geopolitical|war|sanction|etf|central bank|gdp|recession|treasury yields)/i;

export function analyzeNewsCatalysts(
  headlines: RssHeadlineItem[],
  symbol: string,
  displayName: string
): {
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  events: NewsCatalystEvent[];
  analystVerdictEn: string;
  analystVerdictUr: string;
} {
  const cleanName = displayName.replace(/\s*\(OTC\)\s*/i, '').trim();
  const isGoldOrSilver = /XAU|PAXG|XAG|GOLD|SILVER/i.test(`${symbol} ${cleanName}`);
  const pairParts = cleanName.split('/');
  const baseCurr = (pairParts[0] ?? '').replace(/[^A-Z]/gi, '').toUpperCase();
  const quoteCurr = (pairParts[1] ?? '').replace(/[^A-Z]/gi, '').toUpperCase();
  const isUsdQuote = isGoldOrSilver || (quoteCurr === 'USD' && baseCurr !== 'USD');
  const isUsdBase = baseCurr === 'USD' && quoteCurr !== 'USD' && !isGoldOrSilver;

  const currencyPatterns: Record<string, RegExp> = {
    EUR: /\b(eur|euro|ecb|eurozone|lagarde|germany|french)\b/i,
    GBP: /\b(gbp|pound|sterling|cable|boe|bank of england|uk|britain|british|bailey)\b/i,
    JPY: /\b(jpy|yen|boj|bank of japan|japan|ueda)\b/i,
    USD: /\b(usd|dollar|dxy|fed|fomc|powell|federal reserve|us cpi|nonfarm|nfp|payroll|treasury|us inflation|us gdp)\b/i,
    AUD: /\b(aud|aussie|rba|australia|australian)\b/i,
    NZD: /\b(nzd|kiwi|rbnz|new zealand)\b/i,
    CAD: /\b(cad|loonie|boc|bank of canada|canada)\b/i,
    CHF: /\b(chf|franc|snb|switzerland|swiss)\b/i,
    XAU: /\b(gold|xau|bullion|precious metal)\b/i,
    XAG: /\b(silver|xag|bullion)\b/i,
    BTC: /\b(btc|bitcoin|etf|crypto|satoshi)\b/i,
  };
  const relevantCodes = new Set<string>();
  if (isGoldOrSilver) {
    relevantCodes.add(/XAG|SILVER/i.test(`${symbol} ${cleanName}`) ? 'XAG' : 'XAU');
    relevantCodes.add('USD');
  } else if (/BTC/i.test(symbol)) {
    relevantCodes.add('BTC');
    relevantCodes.add('USD');
  } else {
    if (baseCurr && currencyPatterns[baseCurr]) relevantCodes.add(baseCurr);
    if (quoteCurr && currencyPatterns[quoteCurr]) relevantCodes.add(quoteCurr);
  }
  const exclusiveForeignTags: Array<[string, RegExp]> = [
    ['EUR', /\b(ecb|eurozone|lagarde|eur\/usd|eur\/jpy|eur\/gbp)\b/i],
    ['JPY', /\b(boj|bank of japan|ueda|japanese yen|usd\/jpy)\b/i],
    ['GBP', /\b(boe|bank of england|bailey|british pound|gbp\/usd)\b/i],
    ['AUD', /\b(rba|reserve bank of australia|aud\/usd)\b/i],
    ['CAD', /\b(bank of canada|boc|usd\/cad)\b/i],
    ['CHF', /\b(snb|swiss national bank|usd\/chf)\b/i],
    ['NZD', /\b(rbnz|reserve bank of new zealand|nzd\/usd)\b/i],
  ];

  const usMacroOnlyPattern =
    /\b(dxy|fed|fomc|powell|federal reserve|us cpi|nonfarm|nfp|payroll|treasury|us inflation|us gdp|us dollar)\b/i;

  const isHeadlineRelevant = (title: string): boolean => {
    if (relevantCodes.size === 0) return true;
    const hitsForeignExclusive = exclusiveForeignTags.some(
      ([code, rx]) => !relevantCodes.has(code) && rx.test(title)
    );
    if (hitsForeignExclusive) {
      // If a headline targets another central bank / FX pair (e.g. BoE / GBP/USD),
      // only keep it if it also names this pair's own non-USD currency or a genuine US macro/Fed driver
      // (never match just the "USD" substring inside "GBP/USD").
      const matchesOwnNonUsd = Array.from(relevantCodes).some(
        (code) => code !== 'USD' && currencyPatterns[code]?.test(title)
      );
      const matchesUsMacro = relevantCodes.has('USD') && usMacroOnlyPattern.test(title);
      return matchesOwnNonUsd || matchesUsMacro;
    }
    return Array.from(relevantCodes).some((code) => currencyPatterns[code]?.test(title));
  };

  const nowMs = Date.now();
  // Strict 6-hour recency window so stale yesterday news never contaminates live setups
  const MAX_FRESH_NEWS_MS = 6 * 3600 * 1000;
  const events: NewsCatalystEvent[] = [];
  let weightedSum = 0;

  for (const h of headlines.slice(0, 12)) {
    if (!isHeadlineRelevant(h.title)) continue;
    const t = h.title.toLowerCase();
    const pubMs = h.publishedAt ? Date.parse(h.publishedAt) : NaN;
    const ageMs = Number.isFinite(pubMs) ? nowMs - pubMs : 0;
    const isFresh = !Number.isFinite(pubMs) || (ageMs >= -15 * 60_000 && ageMs <= MAX_FRESH_NEWS_MS);
    const recencyWeight = !Number.isFinite(pubMs) || ageMs <= 2 * 3600 * 1000 ? 1.0 : 0.5;
    let score = 0;

    // Direct asset direction cues
    if (/(surge|rally|soar|breakout|jumps|climbs|bullish|gains|etf inflow|safe-haven demand|record high|rebounds|hits fresh high|extends gains|tops )/.test(t)) {
      score += 1;
    }
    if (/(plunge|crash|drops|tumbles|slump|bearish|selloff|losses|retreats|under pressure|breaks lower|slides|falls below|weakens)/.test(t)) {
      score -= 1;
    }

    // Macro / Fed USD-inverse vs USD-base catalyst intelligence
    const strongUsdCue = /(stronger dollar|dollar surges|dollar rallies|fed hawkish|hawkish fed|rate hike|hot cpi|hot inflation|nfp beats|jobs beat|yields surge|powell hawkish|hold rates higher)/.test(t);
    const weakUsdCue = /(weaker dollar|dollar slides|dollar drops|fed rate cut|rate cut bets|dovish fed|cool cpi|cooling inflation|weak jobs|miss forecasts|yields fall)/.test(t);
    if (strongUsdCue) {
      if (isUsdQuote) score -= 1.25;
      else if (isUsdBase) score += 1.25;
    }
    if (weakUsdCue) {
      if (isUsdQuote) score += 1.25;
      else if (isUsdBase) score -= 1.25;
    }

    const authorityWeight = TIER1_PUBLISHERS.test(h.publisher)
      ? 1.6
      : TIER2_PUBLISHERS.test(h.publisher)
        ? 1.25
        : 1.0;

    const itemBias: NewsCatalystEvent['bias'] = !isFresh
      ? 'NEUTRAL'
      : score > 0.2
        ? 'UP'
        : score < -0.2
          ? 'DOWN'
          : 'NEUTRAL';
    const impact: NewsCatalystEvent['impact'] = !isFresh
      ? 'LOW'
      : HIGH_IMPACT_TERMS.test(h.title)
        ? 'HIGH'
        : Math.abs(score) >= 0.8
          ? 'MEDIUM'
          : 'LOW';

    if (isFresh) {
      weightedSum +=
        (itemBias === 'UP' ? 1 : itemBias === 'DOWN' ? -1 : 0) *
        authorityWeight *
        recencyWeight *
        (impact === 'HIGH' ? 1.3 : 1);
    }

    events.push({
      title: h.title,
      publisher: h.publisher,
      impact,
      bias: itemBias,
      url: h.url,
      publishedAt: h.publishedAt,
      publishedPktLabel: Number.isFinite(pubMs) ? formatPktFullDateTimeLabel(pubMs) : undefined,
    });
    if (events.length >= 8) break;
  }

  const ranked = [...events].sort((a, b) => {
    const aTier = TIER1_PUBLISHERS.test(a.publisher) ? 0 : TIER2_PUBLISHERS.test(a.publisher) ? 1 : 2;
    const bTier = TIER1_PUBLISHERS.test(b.publisher) ? 0 : TIER2_PUBLISHERS.test(b.publisher) ? 1 : 2;
    if (aTier !== bTier) return aTier - bTier;
    const aImp = a.impact === 'HIGH' ? 0 : a.impact === 'MEDIUM' ? 1 : 2;
    const bImp = b.impact === 'HIGH' ? 0 : b.impact === 'MEDIUM' ? 1 : 2;
    return aImp - bImp;
  });

  const bias: 'UP' | 'DOWN' | 'NEUTRAL' =
    weightedSum >= 1.1 ? 'UP' : weightedSum <= -1.1 ? 'DOWN' : 'NEUTRAL';

  const top = ranked[0];
  const highCount = ranked.filter((e) => e.impact === 'HIGH').length;
  const analystVerdictEn = top
    ? `${top.publisher}: "${top.title}" -> Analyst News Brain favors ${bias}${highCount > 0 ? ` (${highCount} high-impact macro catalyst)` : ''}.`
    : `No breaking macro shock on ${cleanName} — technical price action leads.`;
  const analystVerdictUr = top
    ? `${top.publisher} نیوز: "${top.title}" — ماہرین کی خبریں ابھی ${
        bias === 'UP' ? 'اوپر (UP)' : bias === 'DOWN' ? 'نیچے (DOWN)' : 'نیوٹرل'
      } کا اشارہ دے رہی ہیں${highCount > 0 ? ' (اہم ہائی امپیکٹ نیوز شامل)' : ''}۔`
    : `${cleanName} پر ابھی کوئی بڑی بریکنگ نیوز نہیں — چارٹ اور بک برین کی تائید جاری ہے۔`;

  return {
    bias,
    events: ranked.slice(0, 4),
    analystVerdictEn,
    analystVerdictUr,
  };
}

export interface ConsensusInput {
  symbol: string;
  displayName: string;
  sources: MarketIntelligenceSource[];
  orderbookBuyPct: number | null;
  sentimentValue: number | null;
  sentimentLabel: string;
  newsBias: 'UP' | 'DOWN' | 'NEUTRAL';
  newsEvents?: NewsCatalystEvent[];
  economicCalendar?: ForexFactoryEvent[];
  nextHighImpactEvent?: ForexFactoryEvent | null;
  newsFreezeActive?: boolean;
  newsTarget?: NewsTargetPlan;
  analystVerdictEn?: string;
  analystVerdictUr?: string;
  citations: Array<{ title: string; url: string }>;
  updatedAt?: number;
}

/**
 * Pure deterministic Multi-Source Consensus Calculator:
 * Combines live exchange tickers, Binance Orderbook depth imbalance, Macro/Yahoo spot,
 * Fear & Greed crowd sentiment, and Web News/Search bias.
 */
export function computeMultiSourceConsensus(input: ConsensusInput): MarketIntelligenceReport {
  const liveSources = input.sources.filter((s) => s.status === 'live');
  let netPoints = 0;
  let upVotes = 0;
  let downVotes = 0;

  for (const src of liveSources) {
    const weight = src.category === 'orderbook' ? 1.5 : src.category === 'search' ? 1.25 : 1.0;
    if (src.bias === 'UP') {
      netPoints += weight;
      upVotes++;
    } else if (src.bias === 'DOWN') {
      netPoints -= weight;
      downVotes++;
    }
  }

  // Strong orderbook wall amplifier
  if (input.orderbookBuyPct !== null) {
    if (input.orderbookBuyPct >= 66) netPoints += 0.75;
    else if (input.orderbookBuyPct <= 34) netPoints -= 0.75;
  }

  // Crowd macro Fear & Greed context tilt (mild weight)
  if (input.sentimentValue !== null) {
    if (input.sentimentValue >= 68) netPoints += 0.4;
    else if (input.sentimentValue <= 28) netPoints -= 0.4;
  }

  const maxPossible = Math.max(2.5, liveSources.length * 1.25 + 1.15);
  const consensusScore = Math.max(
    -100,
    Math.min(100, Math.round((netPoints / maxPossible) * 100))
  );

  const hasMixedVotes = upVotes >= 1 && downVotes >= 1;
  let consensusDirection: MarketIntelligenceReport['consensusDirection'] = 'NEUTRAL';
  if (hasMixedVotes && Math.abs(netPoints) < 1.35) {
    consensusDirection = 'CONFLICT';
  } else if (netPoints >= 1.25) {
    consensusDirection = 'UP';
  } else if (netPoints <= -1.25) {
    consensusDirection = 'DOWN';
  }

  const obText =
    input.orderbookBuyPct !== null ? ` · OB ${Math.round(input.orderbookBuyPct)}% Buy` : '';
  const sentText = input.sentimentLabel ? ` · ${input.sentimentLabel}` : '';

  const summaryEn =
    consensusDirection === 'UP'
      ? `${liveSources.length} external market sources favor UP (${upVotes} Bull vs ${downVotes} Bear)${obText}${sentText}.`
      : consensusDirection === 'DOWN'
        ? `${liveSources.length} external market sources favor DOWN (${downVotes} Bear vs ${upVotes} Bull)${obText}${sentText}.`
        : consensusDirection === 'CONFLICT'
          ? `Multi-source divergence (${upVotes} UP vs ${downVotes} DOWN across ${liveSources.length} feeds) — hold for clarity.`
          : `Checked ${liveSources.length} live feeds — market flow is neutral${obText}${sentText}.`;

  const summaryUr =
    consensusDirection === 'UP'
      ? `${liveSources.length} عالمی مارکیٹ ذرائع (ایکسچینج، آرڈر بک اور نیوز) اوپر (UP) کی تائید کر رہے ہیں (${upVotes} حق میں، ${downVotes} مخالف)${obText}۔`
      : consensusDirection === 'DOWN'
        ? `${liveSources.length} عالمی مارکیٹ ذرائع نیچے (DOWN) کی تائید کر رہے ہیں (${downVotes} حق میں، ${upVotes} مخالف)${obText}۔`
        : consensusDirection === 'CONFLICT'
          ? `مختلف ایکسچینجز اور ذرائع میں اختلاف ہے (${upVotes} اوپر بمقابلہ ${downVotes} نیچے) — غلط ٹریڈ سے بچیں۔`
          : `${liveSources.length} لائیو ذرائع چیک ہو چکے ہیں — مارکیٹ ابھی نیوٹرل ہے${obText}۔`;

  return {
    symbol: input.symbol,
    displayName: input.displayName,
    updatedAt: input.updatedAt ?? Date.now(),
    sourcesVisitedCount: liveSources.length,
    sources: input.sources,
    consensusDirection,
    consensusScore,
    orderbookBuyPct: input.orderbookBuyPct,
    sentimentLabel: input.sentimentLabel,
    sentimentValue: input.sentimentValue,
    newsBias: input.newsBias,
    newsEvents: input.newsEvents,
    economicCalendar: input.economicCalendar,
    nextHighImpactEvent: input.nextHighImpactEvent,
    newsFreezeActive: input.newsFreezeActive,
    newsTarget: input.newsTarget,
    analystVerdictEn: input.analystVerdictEn,
    analystVerdictUr: input.analystVerdictUr,
    summaryEn,
    summaryUr,
    citations: input.citations,
  };
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 2400,
  headers: Record<string, string> = {}
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; ABBotIntelligence/1.0)',
        ...headers,
      },
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function fetchBinanceDepthAnd24h(binanceSym: string): Promise<{
  depthSource: MarketIntelligenceSource | null;
  tickerSource: MarketIntelligenceSource | null;
  orderbookBuyPct: number | null;
}> {
  const depthUrls = [
    `https://data-api.binance.vision/api/v3/depth?symbol=${encodeURIComponent(binanceSym)}&limit=20`,
    `https://api.binance.com/api/v3/depth?symbol=${encodeURIComponent(binanceSym)}&limit=20`,
  ];
  const statsUrls = [
    `https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${encodeURIComponent(binanceSym)}`,
    `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(binanceSym)}`,
  ];

  const [depthJson, statsJson] = await Promise.all([
    (async () => {
      for (const u of depthUrls) {
        const res = await fetchJsonWithTimeout<{
          bids?: Array<[string, string]>;
          asks?: Array<[string, string]>;
        }>(u);
        if (res?.bids?.length && res?.asks?.length) return res;
      }
      return null;
    })(),
    (async () => {
      for (const u of statsUrls) {
        const res = await fetchJsonWithTimeout<{
          priceChangePercent?: string;
          lastPrice?: string;
          weightedAvgPrice?: string;
        }>(u);
        if (res?.lastPrice) return res;
      }
      return null;
    })(),
  ]);

  let orderbookBuyPct: number | null = null;
  let depthSource: MarketIntelligenceSource | null = null;
  if (depthJson?.bids?.length && depthJson?.asks?.length) {
    const bidNotional = depthJson.bids.reduce(
      (sum, [p, q]) => sum + (Number(p) || 0) * (Number(q) || 0),
      0
    );
    const askNotional = depthJson.asks.reduce(
      (sum, [p, q]) => sum + (Number(p) || 0) * (Number(q) || 0),
      0
    );
    const total = bidNotional + askNotional;
    if (total > 0) {
      orderbookBuyPct = Number(((bidNotional / total) * 100).toFixed(1));
      const bias: MarketIntelligenceSource['bias'] =
        orderbookBuyPct >= 57 ? 'UP' : orderbookBuyPct <= 43 ? 'DOWN' : 'NEUTRAL';
      depthSource = {
        source: 'Binance Orderbook',
        category: 'orderbook',
        status: 'live',
        bias,
        metricText: `${orderbookBuyPct.toFixed(0)}% Bid Depth`,
        url: `https://www.binance.com/en/trade/${binanceSym}`,
      };
    }
  }

  let tickerSource: MarketIntelligenceSource | null = null;
  if (statsJson?.lastPrice) {
    const last = Number(statsJson.lastPrice);
    const vwap24 = Number(statsJson.weightedAvgPrice);
    const chgPct = Number(statsJson.priceChangePercent) || 0;
    const aboveVwap = vwap24 > 0 ? last > vwap24 : chgPct > 0;
    const bias: MarketIntelligenceSource['bias'] =
      aboveVwap && chgPct >= 0.15
        ? 'UP'
        : !aboveVwap && chgPct <= -0.15
          ? 'DOWN'
          : 'NEUTRAL';
    tickerSource = {
      source: 'Binance Spot',
      category: 'exchange',
      status: 'live',
      bias,
      metricText: `${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}% (24h)`,
      url: `https://www.binance.com/en/trade/${binanceSym}`,
    };
  }

  return { depthSource, tickerSource, orderbookBuyPct };
}

async function fetchCoinbaseFeed(coinbasePair: string): Promise<MarketIntelligenceSource | null> {
  const stats = await fetchJsonWithTimeout<{ open?: string; last?: string }>(
    `https://api.exchange.coinbase.com/products/${encodeURIComponent(coinbasePair)}/stats`
  );
  if (!stats?.open || !stats?.last) return null;
  const open = Number(stats.open);
  const last = Number(stats.last);
  if (!Number.isFinite(open) || !Number.isFinite(last) || open <= 0) return null;
  const chgPct = ((last - open) / open) * 100;
  const bias: MarketIntelligenceSource['bias'] =
    chgPct >= 0.2 ? 'UP' : chgPct <= -0.2 ? 'DOWN' : 'NEUTRAL';
  return {
    source: 'Coinbase Pro',
    category: 'exchange',
    status: 'live',
    bias,
    metricText: `${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%`,
    url: `https://www.coinbase.com/advanced-trade/spot/${coinbasePair}`,
  };
}

async function fetchBybitFeed(bybitSymbol: string): Promise<MarketIntelligenceSource | null> {
  const data = await fetchJsonWithTimeout<{
    result?: {
      list?: Array<{
        price24hPcnt?: string;
        bid1Size?: string;
        ask1Size?: string;
      }>;
    };
  }>(`https://api.bybit.com/v5/market/tickers?category=spot&symbol=${encodeURIComponent(bybitSymbol)}`);
  const item = data?.result?.list?.[0];
  if (!item) return null;
  const pct = (Number(item.price24hPcnt) || 0) * 100;
  const bidSz = Number(item.bid1Size) || 0;
  const askSz = Number(item.ask1Size) || 0;
  const obLean = bidSz + askSz > 0 ? bidSz / (bidSz + askSz) : 0.5;
  const bias: MarketIntelligenceSource['bias'] =
    pct >= 0.2 || obLean >= 0.62 ? 'UP' : pct <= -0.2 || obLean <= 0.38 ? 'DOWN' : 'NEUTRAL';
  return {
    source: 'Bybit Spot',
    category: 'exchange',
    status: 'live',
    bias,
    metricText: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}% · Bid ${Math.round(obLean * 100)}%`,
    url: `https://www.bybit.com/en/trade/spot/${bybitSymbol.replace('USDT', '/USDT')}`,
  };
}

async function fetchOkxFeed(okxInstId: string): Promise<MarketIntelligenceSource | null> {
  const data = await fetchJsonWithTimeout<{
    data?: Array<{
      last?: string;
      open24h?: string;
      bidSz?: string;
      askSz?: string;
    }>;
  }>(`https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(okxInstId)}`);
  const item = data?.data?.[0];
  if (!item?.last || !item?.open24h) return null;
  const last = Number(item.last);
  const open = Number(item.open24h);
  if (!open || !last) return null;
  const pct = ((last - open) / open) * 100;
  const bias: MarketIntelligenceSource['bias'] =
    pct >= 0.2 ? 'UP' : pct <= -0.2 ? 'DOWN' : 'NEUTRAL';
  return {
    source: 'OKX Global',
    category: 'exchange',
    status: 'live',
    bias,
    metricText: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`,
    url: `https://www.okx.com/trade-spot/${okxInstId.toLowerCase()}`,
  };
}

async function fetchYahooMacroPulse(yahooSymbol: string): Promise<MarketIntelligenceSource | null> {
  const data = await fetchJsonWithTimeout<{
    chart?: {
      result?: Array<{
        meta?: { regularMarketPrice?: number; chartPreviousClose?: number };
        indicators?: { quote?: Array<{ close?: Array<number | null> }> };
      }>;
    };
  }>(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=5m&range=1d`
  );
  const res = data?.chart?.result?.[0];
  if (!res) return null;
  const closes = (res.indicators?.quote?.[0]?.close ?? []).filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
  );
  const last = res.meta?.regularMarketPrice ?? closes[closes.length - 1];
  const prevSession = res.meta?.chartPreviousClose ?? closes[0];
  const bar15mAgo = closes.length >= 4 ? closes[closes.length - 4] : prevSession;
  if (!last || !prevSession) return null;

  const sessionPct = ((last - prevSession) / prevSession) * 100;
  const shortPct = bar15mAgo ? ((last - bar15mAgo) / bar15mAgo) * 100 : sessionPct;
  const bias: MarketIntelligenceSource['bias'] =
    shortPct >= 0.03 && sessionPct >= 0
      ? 'UP'
      : shortPct <= -0.03 && sessionPct <= 0
        ? 'DOWN'
        : 'NEUTRAL';

  return {
    source: 'Yahoo Finance',
    category: 'macro',
    status: 'live',
    bias,
    metricText: `${sessionPct >= 0 ? '+' : ''}${sessionPct.toFixed(2)}% (15m ${shortPct >= 0 ? '+' : ''}${shortPct.toFixed(2)}%)`,
    url: `https://finance.yahoo.com/quote/${encodeURIComponent(yahooSymbol)}`,
  };
}

async function fetchFearAndGreedIndex(): Promise<{
  value: number | null;
  label: string;
  source: MarketIntelligenceSource | null;
}> {
  const data = await fetchJsonWithTimeout<{
    data?: Array<{ value?: string; value_classification?: string }>;
  }>('https://api.alternative.me/fng/?limit=1');
  const item = data?.data?.[0];
  const val = item?.value ? Number(item.value) : NaN;
  const label = item?.value_classification ?? '';
  if (!Number.isFinite(val)) {
    return { value: null, label: '', source: null };
  }
  const bias: MarketIntelligenceSource['bias'] =
    val >= 65 ? 'UP' : val <= 32 ? 'DOWN' : 'NEUTRAL';
  return {
    value: val,
    label: `${label} (${val})`,
    source: {
      source: 'Fear & Greed Index',
      category: 'macro',
      status: 'live',
      bias,
      metricText: `${val}/100 ${label}`,
      url: 'https://alternative.me/crypto/fear-and-greed-index/',
    },
  };
}

async function fetchCryptoCompareNewsBias(assetDisplayName: string): Promise<{
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  citations: Array<{ title: string; url: string }>;
  source: MarketIntelligenceSource | null;
}> {
  const data = await fetchJsonWithTimeout<{
    Data?: Array<{ title?: string; url?: string; source_info?: { name?: string } }>;
  }>('https://min-api.cryptocompare.com/data/v2/news/?lang=EN');
  const items = Array.isArray(data?.Data) ? data.Data : [];
  if (items.length === 0) {
    return { bias: 'NEUTRAL', citations: [], source: null };
  }

  const baseToken = assetDisplayName.split('/')[0].replace(/[^A-Z]/gi, '').toUpperCase();
  const relevant = items
    .filter((n) => (n.title ?? '').toUpperCase().includes(baseToken))
    .slice(0, 4);
  const sample = relevant.length > 0 ? relevant : items.slice(0, 4);

  let score = 0;
  for (const item of sample) {
    const t = (item.title ?? '').toLowerCase();
    if (/(surge|rally|bull|etf inflow|breakout|soar|gain|upgrade|approval|adopt)/.test(t)) score++;
    if (/(crash|plunge|bear|hack|liquidation|ban|sec sue|drop|selloff|tariff|recession)/.test(t)) score--;
  }

  const bias: 'UP' | 'DOWN' | 'NEUTRAL' = score >= 1 ? 'UP' : score <= -1 ? 'DOWN' : 'NEUTRAL';
  const citations = sample
    .filter((n) => n.url && n.title)
    .slice(0, 3)
    .map((n) => ({ title: String(n.title), url: String(n.url) }));

  return {
    bias,
    citations,
    source: {
      source: 'Global News Wire',
      category: 'search',
      status: 'live',
      bias,
      metricText: `${sample.length} Headlines (${bias})`,
      url: citations[0]?.url,
    },
  };
}

const searchInFlight = new Map<string, Promise<SearchSentimentCacheEntry | null>>();

async function runGeminiWebSearch(
  symbol: string,
  displayName: string
): Promise<SearchSentimentCacheEntry | null> {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
  if (!apiKey) return null;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: `Search live breaking market news, trader sentiment, central bank or macro catalysts today for ${displayName.replace(' (OTC)', '')}. On the very first line reply strictly BIAS: UP, BIAS: DOWN, or BIAS: NEUTRAL, followed by 1 concise sentence summarizing current live market pressure.`,
      tools: [{ type: 'google_search' }],
      store: false,
    });

    const text = (interaction.output_text ?? '').trim();
    const upper = text.toUpperCase();
    const bias: 'UP' | 'DOWN' | 'NEUTRAL' = upper.includes('BIAS: UP')
      ? 'UP'
      : upper.includes('BIAS: DOWN')
        ? 'DOWN'
        : 'NEUTRAL';

    const citations: Array<{ title: string; url: string }> = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url) {
                citations.push({
                  url: ann.url,
                  title: ann.title || ann.url,
                });
              }
            }
          }
        }
      }
    }

    const entry: SearchSentimentCacheEntry = {
      fetchedAt: Date.now(),
      bias,
      headline: text.replace(/^BIAS:\s*(UP|DOWN|NEUTRAL)\s*/i, '').slice(0, 140),
      citations: citations.slice(0, 4),
    };
    searchSentimentCache.set(symbol, entry);
    return entry;
  } catch {
    return null;
  }
}

async function fetchGeminiWebSearchSentiment(
  symbol: string,
  displayName: string
): Promise<SearchSentimentCacheEntry | null> {
  const cached = searchSentimentCache.get(symbol);
  if (cached && Date.now() - cached.fetchedAt < SEARCH_TTL_MS) {
    return cached;
  }

  let pending = searchInFlight.get(symbol);
  if (!pending) {
    pending = runGeminiWebSearch(symbol, displayName).finally(() => {
      searchInFlight.delete(symbol);
    });
    searchInFlight.set(symbol, pending);
  }

  // Wait up to 2400ms on first request; if still running, let it warm cache cleanly in background
  const timedOut = new Promise<null>((resolve) => {
    setTimeout(() => resolve(null), 2400);
  });

  return Promise.race([pending, timedOut]);
}

async function fetchTextWithTimeout(url: string, timeoutMs = 2400): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/rss+xml, application/xml, text/xml, */*',
        'User-Agent': 'Mozilla/5.0 (compatible; ABBotIntelligence/1.0)',
      },
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    return await resp.text();
  } catch {
    clearTimeout(timer);
    return null;
  }
}

function buildAssetNewsQuery(symbol: string, displayName: string): string {
  const clean = displayName.replace(/\s*\(OTC\)\s*/i, '').trim();
  if (/XAU|PAXG/i.test(symbol)) {
    return 'gold price XAU USD Fed Reuters FXStreet';
  }
  if (/XAG/i.test(symbol)) {
    return 'silver price XAG USD Reuters FXStreet';
  }
  if (/USCRUDE|UKBRENT/i.test(symbol)) {
    return 'crude oil WTI Brent price news Reuters';
  }
  if (/BTC/i.test(symbol)) {
    return 'Bitcoin BTC USD price news Reuters CoinDesk ETF';
  }
  if (/ETH|SOL|BNB|XRP|DOGE|LTC|ADA|TON/i.test(symbol)) {
    return `${clean.split('/')[0]} crypto price news Reuters CoinDesk`;
  }
  return `${clean.replace('/', ' ')} forex forecast news FXStreet Reuters`;
}

async function fetchUniversalNewsHeadlines(
  symbol: string,
  displayName: string,
  yahooSymbol?: string
): Promise<RssHeadlineItem[]> {
  if (typeof window !== 'undefined') return [];
  const q = buildAssetNewsQuery(symbol, displayName);
  const googleRssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`;
  const yahooRssUrl = yahooSymbol
    ? `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(yahooSymbol)}&region=US&lang=en-US`
    : null;

  const [googleXml, yahooXml] = await Promise.all([
    fetchTextWithTimeout(googleRssUrl, 2300),
    yahooRssUrl ? fetchTextWithTimeout(yahooRssUrl, 2000) : Promise.resolve(null),
  ]);

  const combined = [
    ...(googleXml ? parseRssHeadlines(googleXml) : []),
    ...(yahooXml ? parseRssHeadlines(yahooXml) : []),
  ];

  const deduped: RssHeadlineItem[] = [];
  const seen = new Set<string>();
  for (const item of combined) {
    const k = item.title.toLowerCase().slice(0, 60);
    if (seen.has(k)) continue;
    seen.add(k);
    deduped.push(item);
    if (deduped.length >= 10) break;
  }
  return deduped;
}

async function fetchSwissquoteIntelSource(pair: string): Promise<MarketIntelligenceSource | null> {
  const sq = await fetchSwissquoteQuote(pair);
  if (!sq || sq.bid <= 0 || sq.ask <= 0) return null;
  const spreadPips = sq.ask - sq.bid;
  const decimals = sq.mid > 100 ? 2 : 5;
  return {
    source: 'Swissquote Interbank',
    category: 'exchange',
    status: 'live',
    bias: 'NEUTRAL',
    metricText: `Bid ${sq.bid.toFixed(decimals)} · Spr ${spreadPips.toFixed(decimals)}`,
    url: 'https://www.swissquote.com/',
  };
}

/**
 * Queries multiple real market exchanges, Swissquote BBO, orderbook depth, macro sentiment,
 * Reuters/FXStreet/Yahoo breaking news RSS, and live web search across ALL asset classes.
 */
export async function fetchLiveMarketIntelligence(
  symbol: string
): Promise<MarketIntelligenceReport> {
  const cached = intelligenceCache.get(symbol);
  if (cached && Date.now() - cached.fetchedAt < INTELLIGENCE_TTL_MS) {
    return cached.report;
  }

  const asset = getAssetBySymbol(symbol);
  const binanceTarget = asset.binanceSymbol ?? asset.spotBinanceSymbol;
  const isCryptoRelated = asset.category === 'Crypto' || asset.category === 'Crypto OTC';

  const [
    binanceData,
    swissquoteSrc,
    coinbaseSrc,
    bybitSrc,
    okxSrc,
    yahooSrc,
    fngData,
    cryptoNewsData,
    rssHeadlines,
    geminiSearch,
    ffRawCalendar,
  ] = await Promise.all([
    binanceTarget
      ? fetchBinanceDepthAnd24h(binanceTarget)
      : Promise.resolve({ depthSource: null, tickerSource: null, orderbookBuyPct: null }),
    asset.swissquotePair ? fetchSwissquoteIntelSource(asset.swissquotePair) : Promise.resolve(null),
    asset.coinbasePair ? fetchCoinbaseFeed(asset.coinbasePair) : Promise.resolve(null),
    asset.bybitSymbol ? fetchBybitFeed(asset.bybitSymbol) : Promise.resolve(null),
    asset.okxInstId ? fetchOkxFeed(asset.okxInstId) : Promise.resolve(null),
    asset.yahooSymbol ? fetchYahooMacroPulse(asset.yahooSymbol) : Promise.resolve(null),
    isCryptoRelated
      ? fetchFearAndGreedIndex()
      : Promise.resolve({ value: null, label: '', source: null }),
    isCryptoRelated
      ? fetchCryptoCompareNewsBias(asset.displayName)
      : Promise.resolve({ bias: 'NEUTRAL' as const, citations: [], source: null }),
    fetchUniversalNewsHeadlines(symbol, asset.displayName, asset.yahooSymbol),
    fetchGeminiWebSearchSentiment(symbol, asset.displayName),
    fetchForexFactoryCalendar(),
  ]);

  const sources: MarketIntelligenceSource[] = [];
  if (swissquoteSrc) sources.push(swissquoteSrc);
  if (binanceData.depthSource) sources.push(binanceData.depthSource);
  if (binanceData.tickerSource) sources.push(binanceData.tickerSource);
  if (coinbaseSrc) sources.push(coinbaseSrc);
  if (bybitSrc) sources.push(bybitSrc);
  if (okxSrc) sources.push(okxSrc);
  if (yahooSrc) sources.push(yahooSrc);
  if (fngData.source) sources.push(fngData.source);

  const ffParsed = parseForexFactoryCalendar(ffRawCalendar, asset.symbol, asset.displayName, Date.now());
  if (ffParsed.events.length > 0) {
    const nextEv = ffParsed.nextHighImpactEvent ?? ffParsed.events[0];
    const minsText = formatNewsCountdown(nextEv.minutesUntil);
    sources.push({
      source: 'Forex Factory Calendar',
      category: 'macro',
      status: 'live',
      bias: ffParsed.newsTarget.direction !== 'NEUTRAL' ? ffParsed.newsTarget.direction : ffParsed.calendarBias,
      metricText: `${nextEv.country} ${nextEv.impact} · ${minsText}${ffParsed.newsTarget.direction !== 'NEUTRAL' ? ` (${ffParsed.newsTarget.direction})` : ''}`,
      url: 'https://www.forexfactory.com/calendar',
    });
  }

  const mergedHeadlines: RssHeadlineItem[] = [
    ...rssHeadlines,
    ...cryptoNewsData.citations.map((c) => ({
      title: c.title,
      url: c.url,
      publisher: 'CryptoCompare Wire',
    })),
  ];
  const catalystReport = analyzeNewsCatalysts(mergedHeadlines, asset.symbol, asset.displayName);

  const citations: Array<{ title: string; url: string }> = [];
  let newsBias: 'UP' | 'DOWN' | 'NEUTRAL' =
    catalystReport.bias !== 'NEUTRAL'
      ? catalystReport.bias
      : ffParsed.calendarBias !== 'NEUTRAL'
        ? ffParsed.calendarBias
        : cryptoNewsData.bias;

  if (catalystReport.events.length > 0) {
    const topEvent = catalystReport.events[0];
    sources.push({
      source: 'Reuters / FXStreet News',
      category: 'search',
      status: 'live',
      bias: catalystReport.bias,
      metricText: `${topEvent.publisher}: ${catalystReport.events.length} Headlines (${catalystReport.bias})`,
      url: topEvent.url,
    });
    for (const ev of catalystReport.events) {
      if (ev.url && !citations.some((x) => x.url === ev.url)) {
        citations.push({ title: `${ev.publisher}: ${ev.title}`, url: ev.url });
      }
    }
  }

  if (geminiSearch) {
    if (newsBias === 'NEUTRAL') newsBias = geminiSearch.bias;
    sources.push({
      source: 'Google Web Search',
      category: 'search',
      status: 'live',
      bias: geminiSearch.bias,
      metricText: geminiSearch.headline || `Live Search (${geminiSearch.bias})`,
      url: geminiSearch.citations[0]?.url,
    });
    for (const c of geminiSearch.citations) {
      if (!citations.some((x) => x.url === c.url)) citations.push(c);
    }
  } else if (cryptoNewsData.source && catalystReport.events.length === 0) {
    sources.push(cryptoNewsData.source);
  }

  for (const c of cryptoNewsData.citations) {
    if (!citations.some((x) => x.url === c.url)) citations.push(c);
  }

  let resolvedNewsTarget: NewsTargetPlan = ffParsed.newsTarget;
  if (
    resolvedNewsTarget.mode === 'NONE' &&
    newsBias !== 'NEUTRAL'
  ) {
    const topNews = catalystReport.events[0];
    resolvedNewsTarget = {
      mode: 'LIVE_TARGET',
      direction: newsBias,
      eventTitle: topNews?.title ?? `Live News Catalyst (${newsBias})`,
      impact: topNews?.impact ?? 'MEDIUM',
      headlineEn: `LIVE NEWS TARGET ${newsBias}: ${topNews?.title ?? `Breaking wire favors ${newsBias}`}`,
      headlineUr: `لائیو نیوز ٹارگٹ ${newsBias === 'UP' ? 'اوپر (UP)' : 'نیچے (DOWN)'}: ${topNews?.title ?? `تازہ خبریں ${newsBias === 'UP' ? 'اوپر' : 'نیچے'} کا اشارہ دے رہی ہیں`}`,
      confidenceBoost: topNews?.impact === 'HIGH' ? 18 : 11,
    };
  } else if (resolvedNewsTarget.mode === 'LIVE_TARGET' && resolvedNewsTarget.direction !== 'NEUTRAL') {
    newsBias = resolvedNewsTarget.direction;
  }

  const ffWarningEn = ffParsed.newsFreezeActive && ffParsed.nextHighImpactEvent
    ? ` ⚠️ Forex Factory PRE-RELEASE GUARD: ${ffParsed.nextHighImpactEvent.country} ${ffParsed.nextHighImpactEvent.title} (${ffParsed.nextHighImpactEvent.pktTimeLabel}).`
    : resolvedNewsTarget.mode !== 'NONE'
      ? ` ${resolvedNewsTarget.headlineEn}`
      : '';
  const ffWarningUr = ffParsed.newsFreezeActive && ffParsed.nextHighImpactEvent
    ? ` ⚠️ فوریکس فیکٹری نیوز ریلیز سے پہلے احتیاط: ${ffParsed.nextHighImpactEvent.country} ${ffParsed.nextHighImpactEvent.title} (${ffParsed.nextHighImpactEvent.pktTimeLabel})!`
    : resolvedNewsTarget.mode !== 'NONE'
      ? ` ${resolvedNewsTarget.headlineUr}`
      : '';

  const monthlyCalendar = buildMonthlyMacroWatchEvents(
    asset.symbol,
    asset.displayName,
    Date.now(),
    ffParsed.upcomingEvents
  );

  const report: MarketIntelligenceReport = {
    ...computeMultiSourceConsensus({
      symbol: asset.symbol,
      displayName: asset.displayName,
      sources,
      orderbookBuyPct: binanceData.orderbookBuyPct,
      sentimentValue: fngData.value,
      sentimentLabel: fngData.label,
      newsBias,
      newsEvents: catalystReport.events,
      economicCalendar: ffParsed.events,
      nextHighImpactEvent: ffParsed.nextHighImpactEvent,
      newsFreezeActive: ffParsed.newsFreezeActive,
      newsTarget: resolvedNewsTarget,
      analystVerdictEn: `${catalystReport.analystVerdictEn}${ffWarningEn}`.trim(),
      analystVerdictUr: `${catalystReport.analystVerdictUr}${ffWarningUr}`.trim(),
      citations: citations.slice(0, 4),
    }),
    upcomingCalendar: ffParsed.upcomingEvents,
    recentCalendar: ffParsed.recentEvents,
    monthlyCalendar,
  };

  intelligenceCache.set(symbol, { fetchedAt: Date.now(), report });
  return report;
}

/**
 * On-demand Google Search grounded News Trade Analyzer.
 * Searches live Google web news, upcoming monthly macro events, central bank tone,
 * and combines them with the bot's 41-book technical snapshot & trader psychology.
 */
export async function analyzeNewsTradeWithGoogleSearch(params: {
  symbol: string;
  timeframe: string;
  currentPrice: number;
  stopLoss?: number | null;
  takeProfit1?: number | null;
  takeProfit2?: number | null;
  technicalSummary?: string;
}): Promise<NewsTradeAnalysisResult> {
  const asset = getAssetBySymbol(params.symbol);
  const cleanName = asset.displayName.replace(/\s*\(OTC\)\s*/i, '').trim();
  const intel = await fetchLiveMarketIntelligence(asset.symbol);
  const upcoming = intel.upcomingCalendar ?? [];
  const monthly = intel.monthlyCalendar ?? [];
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();

  const defaultUpcomingList = [...upcoming.slice(0, 4), ...monthly.slice(0, 3)]
    .slice(0, 6)
    .map((ev) => ({
      title: `${ev.country} ${ev.title}`,
      dateLabel: ev.pktFullDateTimeLabel || ev.pktTimeLabel,
      impact: ev.impact,
      expectedBias: ev.eventBias,
    }));

  // Honest structured fallback built from real Forex Factory + RSS feed when Gemini key unavailable
  const buildFallback = (reasonEn: string, reasonUr: string): NewsTradeAnalysisResult => {
    const dir =
      intel.newsTarget?.direction === 'UP' || intel.newsTarget?.direction === 'DOWN'
        ? intel.newsTarget.direction === 'UP'
          ? 'BUY'
          : 'SELL'
        : intel.newsBias === 'UP'
          ? 'BUY'
          : intel.newsBias === 'DOWN'
            ? 'SELL'
            : 'WAIT';
    return {
      symbol: asset.symbol,
      assetName: asset.displayName,
      timeframe: params.timeframe,
      analyzedAt: Date.now(),
      usedGoogleSearch: false,
      verdict: dir,
      confidence: dir === 'WAIT' ? 45 : 68,
      entryPrice: params.currentPrice,
      stopLoss: params.stopLoss ?? null,
      takeProfit1: params.takeProfit1 ?? null,
      takeProfit2: params.takeProfit2 ?? null,
      headlineEn:
        dir === 'WAIT'
          ? `${cleanName} News Scan: WAIT for cleaner catalyst confirmation`
          : `${cleanName} News Bias: ${dir} (${params.timeframe.toUpperCase()})`,
      headlineUr:
        dir === 'WAIT'
          ? `${cleanName} نیوز سکین: واضح خبر اور چارٹ کنفرمیشن تک انتظار کریں`
          : `${cleanName} نیوز رجحان: ${dir === 'BUY' ? 'بائے (UP)' : 'سیل (DOWN)'} (${params.timeframe.toUpperCase()})`,
      psychologyNoteEn:
        'Never chase the first news spike wick. Wait for a closed candle confirming direction and keep SL strictly locked.',
      psychologyNoteUr:
        'نیوز کے پہلے تیز اسپائک پر جلد بازی نہ کریں۔ بند کینڈل کی کنفرمیشن کے بعد SL کے ساتھ انٹری لیں۔',
      bookBasisEn: '41-Book News & Liquidity Protocol: Trade post-release displacement + FVG/S&R alignment.',
      bookBasisUr: '41 کتابوں کا نیوز اصول: ریلیز کے بعد واضح کینڈل اور سپورٹ/ریزسٹنس کنفرمیشن پر ٹریڈ کریں۔',
      newsSummaryEn: reasonEn,
      newsSummaryUr: reasonUr,
      upcomingCatalysts: defaultUpcomingList,
      citations: intel.citations.slice(0, 5),
    };
  };

  if (!apiKey) {
    return buildFallback(
      intel.analystVerdictEn || 'Live RSS & Forex Factory calendar analyzed.',
      intel.analystVerdictUr || 'لائیو آر ایس ایس اور فوریکس فیکٹری کیلنڈر کا تجزیہ مکمل۔'
    );
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const todayStr = new Date().toISOString().slice(0, 10);
    const prompt = [
      `Today is ${todayStr}. Use Google Search right now to find the latest breaking news, central bank outlook, trader psychology, AND upcoming high-impact economic calendar events this week/month affecting ${cleanName}.`,
      `Active chart context: timeframe=${params.timeframe}, currentPrice=${params.currentPrice}, SL=${params.stopLoss ?? 'auto'}, TP1=${params.takeProfit1 ?? 'auto'}, TP2=${params.takeProfit2 ?? 'auto'}, technical=${params.technicalSummary ?? 'neutral'}.`,
      `Combine live Google Search news + crowd psychology + trading books (Elder Triple Screen, Murphy, ICT Liquidity/FVG, Mark Douglas Trading in the Zone discipline).`,
      `Return ONLY valid minified JSON with these exact keys (no markdown fences):`,
      `{"verdict":"BUY|SELL|WAIT","confidence":0-95,"headlineEn":"short","headlineUr":"short urdu","newsSummaryEn":"2 short sentences from live search","newsSummaryUr":"2 short urdu sentences","psychologyNoteEn":"1 discipline sentence","psychologyNoteUr":"1 urdu discipline sentence","bookBasisEn":"1 book/structure sentence","bookBasisUr":"1 urdu book sentence","upcomingCatalysts":[{"title":"event","dateLabel":"date pkt/utc","impact":"HIGH|MEDIUM","expectedBias":"UP|DOWN|NEUTRAL"}]}`,
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: prompt,
      tools: [{ type: 'google_search' }],
      store: false,
    });

    const rawText = (interaction.output_text ?? '').trim();
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    const parsedJson = jsonMatch ? (JSON.parse(jsonMatch[0]) as Record<string, unknown>) : null;

    const citations: Array<{ title: string; url: string }> = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && !citations.some((c) => c.url === ann.url)) {
                citations.push({ url: ann.url, title: ann.title || ann.url });
              }
            }
          }
        }
      }
    }

    if (!parsedJson) {
      return {
        ...buildFallback(rawText.slice(0, 260) || 'Google Search scan finished.', intel.analystVerdictUr || 'گوگل سرچ مکمل ہو گئی۔'),
        usedGoogleSearch: true,
        citations: citations.length > 0 ? citations.slice(0, 5) : intel.citations.slice(0, 5),
      };
    }

    const rawVerdict = String(parsedJson.verdict ?? 'WAIT').toUpperCase();
    const verdict: 'BUY' | 'SELL' | 'WAIT' =
      rawVerdict === 'BUY' ? 'BUY' : rawVerdict === 'SELL' ? 'SELL' : 'WAIT';
    const rawConf = Number(parsedJson.confidence);
    const confidence = Number.isFinite(rawConf) ? Math.max(30, Math.min(95, Math.round(rawConf))) : 60;
    const rawUpcoming = Array.isArray(parsedJson.upcomingCatalysts) ? parsedJson.upcomingCatalysts : [];
    const upcomingCatalysts = rawUpcoming
      .slice(0, 6)
      .map((item) => {
        const obj = (item ?? {}) as Record<string, unknown>;
        const imp = String(obj.impact ?? 'HIGH').toUpperCase();
        const b = String(obj.expectedBias ?? 'NEUTRAL').toUpperCase();
        return {
          title: String(obj.title ?? '').trim(),
          dateLabel: String(obj.dateLabel ?? '').trim(),
          impact: (imp === 'HIGH' ? 'HIGH' : imp === 'LOW' ? 'LOW' : 'MEDIUM') as 'HIGH' | 'MEDIUM' | 'LOW',
          expectedBias: (b === 'UP' ? 'UP' : b === 'DOWN' ? 'DOWN' : 'NEUTRAL') as 'UP' | 'DOWN' | 'NEUTRAL',
        };
      })
      .filter((x) => x.title.length > 0);

    return {
      symbol: asset.symbol,
      assetName: asset.displayName,
      timeframe: params.timeframe,
      analyzedAt: Date.now(),
      usedGoogleSearch: true,
      verdict,
      confidence,
      entryPrice: params.currentPrice,
      stopLoss: params.stopLoss ?? null,
      takeProfit1: params.takeProfit1 ?? null,
      takeProfit2: params.takeProfit2 ?? null,
      headlineEn: String(parsedJson.headlineEn ?? `${cleanName}: ${verdict}`).slice(0, 120),
      headlineUr: String(parsedJson.headlineUr ?? `${cleanName}: ${verdict}`).slice(0, 140),
      newsSummaryEn: String(parsedJson.newsSummaryEn ?? intel.analystVerdictEn ?? '').slice(0, 340),
      newsSummaryUr: String(parsedJson.newsSummaryUr ?? intel.analystVerdictUr ?? '').slice(0, 360),
      psychologyNoteEn: String(parsedJson.psychologyNoteEn ?? '').slice(0, 220),
      psychologyNoteUr: String(parsedJson.psychologyNoteUr ?? '').slice(0, 240),
      bookBasisEn: String(parsedJson.bookBasisEn ?? '').slice(0, 220),
      bookBasisUr: String(parsedJson.bookBasisUr ?? '').slice(0, 240),
      upcomingCatalysts: upcomingCatalysts.length > 0 ? upcomingCatalysts : defaultUpcomingList,
      citations: citations.length > 0 ? citations.slice(0, 6) : intel.citations.slice(0, 5),
    };
  } catch {
    return buildFallback(
      intel.analystVerdictEn || 'Live Google search timed out — using Forex Factory & RSS headlines.',
      intel.analystVerdictUr || 'گوگل سرچ مصروف تھی — فوریکس فیکٹری اور تازہ آر ایس ایس نیوز سے تجزیہ دیا گیا۔'
    );
  }
}
