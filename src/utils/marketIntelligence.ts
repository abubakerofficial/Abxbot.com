import { GoogleGenAI } from '@google/genai';
import { getAssetBySymbol } from '../data/assets.ts';
import type {
  ForexFactoryEvent,
  MarketIntelligenceReport,
  MarketIntelligenceSource,
  NewsCatalystEvent,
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
export function parseForexFactoryCalendar(
  rawItems: RawForexFactoryItem[],
  symbol: string,
  displayName: string,
  nowMs = Date.now()
): {
  events: ForexFactoryEvent[];
  nextHighImpactEvent: ForexFactoryEvent | null;
  newsFreezeActive: boolean;
  calendarBias: 'UP' | 'DOWN' | 'NEUTRAL';
} {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { events: [], nextHighImpactEvent: null, newsFreezeActive: false, calendarBias: 'NEUTRAL' };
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
    // Focus strictly on UPCOMING news (keep only a brief 5-minute active release dust-settling window, ignore past news!)
    if (minutesUntil < -5 || minutesUntil > 2160) continue;

    const status: ForexFactoryEvent['status'] =
      minutesUntil >= -5 && minutesUntil <= 12
        ? 'LIVE_WINDOW'
        : 'UPCOMING';

    const forecast = String(item.forecast ?? '').trim();
    const previous = String(item.previous ?? '').trim();

    // Directional expectation when numeric forecast differs from previous
    let eventBias: ForexFactoryEvent['eventBias'] = 'NEUTRAL';
    const fVal = parseNumericMetric(forecast);
    const pVal = parseNumericMetric(previous);
    if (fVal !== null && pVal !== null && Math.abs(fVal - pVal) > 1e-6) {
      const lowerTitle = title.toLowerCase();
      // Unemployment rate / jobless claims: lower number = stronger currency
      const inverseMetric = /(unemployment|jobless|claims)/.test(lowerTitle);
      const currencyBullish = inverseMetric ? fVal < pVal : fVal > pVal;

      if (country === 'USD' && isGoldCryptoOrQuoteUsd) {
        eventBias = currencyBullish ? 'DOWN' : 'UP';
      } else if (country === baseCurr) {
        eventBias = currencyBullish ? 'UP' : 'DOWN';
      } else if (country === quoteCurr) {
        eventBias = currencyBullish ? 'DOWN' : 'UP';
      }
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
      eventBias,
    });
  }

  // Sort LIVE_WINDOW first, then nearest upcoming HIGH impact, then chronological
  parsed.sort((a, b) => {
    const rank = (e: ForexFactoryEvent) =>
      e.status === 'LIVE_WINDOW' ? 0 : e.status === 'UPCOMING' ? 1 : 2;
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    return Math.abs(a.minutesUntil) - Math.abs(b.minutesUntil);
  });

  const events = parsed.slice(0, 6);
  const nextHighImpactEvent =
    events.find((e) => e.impact === 'HIGH' && (e.status === 'LIVE_WINDOW' || e.status === 'UPCOMING')) ??
    null;
  const newsFreezeActive = Boolean(
    events.some((e) => e.impact === 'HIGH' && e.minutesUntil >= -5 && e.minutesUntil <= 12)
  );

  // Near-term UPCOMING (within next 120 min) bias across high/medium events — ignores past releases
  let biasPts = 0;
  for (const e of events) {
    if (e.minutesUntil >= -5 && e.minutesUntil <= 120) {
      const w = e.impact === 'HIGH' ? 2 : 1;
      if (e.eventBias === 'UP') biasPts += w;
      else if (e.eventBias === 'DOWN') biasPts -= w;
    }
  }
  const calendarBias: 'UP' | 'DOWN' | 'NEUTRAL' =
    biasPts >= 2 ? 'UP' : biasPts <= -2 ? 'DOWN' : 'NEUTRAL';

  return { events, nextHighImpactEvent, newsFreezeActive, calendarBias };
}

async function fetchForexFactoryCalendar(): Promise<RawForexFactoryItem[]> {
  if (typeof window !== 'undefined') return [];
  if (ffCalendarCache && Date.now() - ffCalendarCache.fetchedAt < FF_CALENDAR_TTL_MS) {
    return ffCalendarCache.items;
  }
  if (!ffCalendarInFlight) {
    ffCalendarInFlight = fetchJsonWithTimeout<RawForexFactoryItem[]>(
      'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
      2500
    )
      .then((res) => {
        const items = Array.isArray(res) ? res : [];
        if (items.length > 0) {
          ffCalendarCache = { fetchedAt: Date.now(), items };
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
    const minsText =
      nextEv.minutesUntil === 0
        ? 'NOW'
        : nextEv.minutesUntil > 0
          ? `in ${nextEv.minutesUntil}m`
          : `${Math.abs(nextEv.minutesUntil)}m ago`;
    sources.push({
      source: 'Forex Factory Calendar',
      category: 'macro',
      status: 'live',
      bias: ffParsed.calendarBias,
      metricText: `${nextEv.country} ${nextEv.impact} · ${minsText}`,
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

  const ffWarningEn = ffParsed.newsFreezeActive && ffParsed.nextHighImpactEvent
    ? ` ⚠️ Forex Factory HIGH-IMPACT: ${ffParsed.nextHighImpactEvent.country} ${ffParsed.nextHighImpactEvent.title} (${ffParsed.nextHighImpactEvent.pktTimeLabel}).`
    : ffParsed.nextHighImpactEvent
      ? ` Next Forex Factory Event: ${ffParsed.nextHighImpactEvent.country} ${ffParsed.nextHighImpactEvent.title} (${ffParsed.nextHighImpactEvent.pktTimeLabel}).`
      : '';
  const ffWarningUr = ffParsed.newsFreezeActive && ffParsed.nextHighImpactEvent
    ? ` ⚠️ فوریکس فیکٹری ہائی امپیکٹ نیوز: ${ffParsed.nextHighImpactEvent.country} ${ffParsed.nextHighImpactEvent.title} (${ffParsed.nextHighImpactEvent.pktTimeLabel}) — جھٹکے کا خطرہ!`
    : ffParsed.nextHighImpactEvent
      ? ` اگلی فوریکس فیکٹری نیوز: ${ffParsed.nextHighImpactEvent.country} ${ffParsed.nextHighImpactEvent.title} (${ffParsed.nextHighImpactEvent.pktTimeLabel})۔`
      : '';

  const report = computeMultiSourceConsensus({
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
    analystVerdictEn: `${catalystReport.analystVerdictEn}${ffWarningEn}`.trim(),
    analystVerdictUr: `${catalystReport.analystVerdictUr}${ffWarningUr}`.trim(),
    citations: citations.slice(0, 4),
  });

  intelligenceCache.set(symbol, { fetchedAt: Date.now(), report });
  return report;
}
