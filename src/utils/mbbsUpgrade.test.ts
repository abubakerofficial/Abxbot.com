import test from 'node:test';
import assert from 'node:assert/strict';
import { TRADING_BOOKS } from '../data/tradingBooks';
import { parseForexFactoryCalendar } from './marketIntelligence';
import { evaluateLivePattern } from './patternEngine';
import type { TechnicalSummary } from '../types/trading';

function makeBullTech(): TechnicalSummary {
  return {
    currentPrice: 1.0845,
    priceChangePct: 0.25,
    rsi14: 54,
    ema9: 1.0842,
    ema21: 1.0836,
    ema50: 1.0825,
    macdLine: 0.0003,
    macdSignal: 0.0001,
    macdHistogram: 0.0002,
    bollingerUpper: 1.0865,
    bollingerMiddle: 1.084,
    bollingerLower: 1.0815,
    stochasticK: 62,
    stochasticD: 54,
    supportLevel: 1.082,
    resistanceLevel: 1.087,
    atr14: 0.0012,
    trend: 'UPTREND',
    structureBias: 'BULLISH',
    patterns: [
      {
        name: 'Bullish Engulfing',
        nameUr: 'بلش اینگلفنگ',
        bias: 'BULLISH',
        bookReference: 'Steve Nison',
        strength: 84,
      },
    ],
  };
}

test('TRADING_BOOKS library contains all 40 institutional MBBS books with unique IDs', () => {
  assert.equal(TRADING_BOOKS.length, 40);
  const uniqueIds = new Set(TRADING_BOOKS.map((b) => b.id));
  assert.equal(uniqueIds.size, 40);
  assert.ok(TRADING_BOOKS.some((b) => b.id === 'donnelly-alpha-trader'));
  assert.ok(TRADING_BOOKS.some((b) => b.id === 'chan-quantitative'));
  assert.ok(TRADING_BOOKS.some((b) => b.id === 'oneil-canslim'));
  assert.ok(TRADING_BOOKS.some((b) => b.id === 'hougaard-best-loser-wins'));
});

test('parseForexFactoryCalendar strictly ignores past news and focuses only on upcoming events', () => {
  const nowMs = Date.UTC(2026, 11, 21, 13, 0, 0);
  const pastIso = new Date(nowMs - 45 * 60_000).toISOString();
  const futureIso = new Date(nowMs + 40 * 60_000).toISOString();

  const parsed = parseForexFactoryCalendar(
    [
      {
        title: 'Old Passed CPI Release',
        country: 'USD',
        date: pastIso,
        impact: 'High',
        forecast: '3.5%',
        previous: '2.9%',
      },
      {
        title: 'Upcoming ISM Manufacturing PMI',
        country: 'USD',
        date: futureIso,
        impact: 'High',
        forecast: '48.2',
        previous: '50.1',
      },
    ],
    'EURUSDT',
    'EUR/USD',
    nowMs
  );

  assert.equal(parsed.events.length, 1, 'past news from 45m ago must be ignored');
  assert.equal(parsed.events[0].title, 'Upcoming ISM Manufacturing PMI');
  assert.equal(parsed.nextHighImpactEvent?.title, 'Upcoming ISM Manufacturing PMI');
  assert.equal(parsed.calendarBias, 'UP', 'upcoming weaker USD forecast should bias EUR/USD UP');
});

test('evaluateLivePattern populates 12-item filterAudit and isolates OTC AUTO-OFF flags', () => {
  const forexRes = evaluateLivePattern(makeBullTech(), 'EUR/USD', '5m', [], 300, [], [], 'UPTREND', null, null, Date.now(), undefined, {
    operatingMode: 'forex',
  });
  assert.ok(forexRes?.filterAudit && forexRes.filterAudit.length === 12);
  const fxNews = forexRes.filterAudit.find((f) => f.id === 'news');
  assert.equal(fxNews?.status, 'PASS');

  const otcRes = evaluateLivePattern(makeBullTech(), 'EUR/USD (OTC)', '5m', [], 300, [], [], 'UPTREND', null, null, Date.now(), undefined, {
    operatingMode: 'otc',
  });
  assert.ok(otcRes?.filterAudit && otcRes.filterAudit.length === 12);
  const otcNews = otcRes.filterAudit.find((f) => f.id === 'news');
  const otcMulti = otcRes.filterAudit.find((f) => f.id === 'multisource');
  const otcSpread = otcRes.filterAudit.find((f) => f.id === 'spread');
  assert.equal(otcNews?.status, 'OFF');
  assert.equal(otcMulti?.status, 'OFF');
  assert.equal(otcSpread?.status, 'OFF');
});

test('parseForexFactoryCalendar targets just-released news using ACTUAL vs FORECAST surprise and plans tomorrow news', () => {
  const nowMs = Date.UTC(2026, 11, 21, 13, 35, 0);
  const justReleasedIso = new Date(nowMs - 5 * 60_000).toISOString();
  const tomorrowIso = new Date(nowMs + 18 * 3600_000).toISOString();

  // Case 1: Just-released USD CPI came BELOW forecast (actual 2.8% vs forecast 3.2%) => weaker USD => EUR/USD UP!
  const live = parseForexFactoryCalendar(
    [
      {
        title: 'CPI m/m',
        country: 'USD',
        date: justReleasedIso,
        impact: 'High',
        actual: '2.8%',
        forecast: '3.2%',
        previous: '3.1%',
      },
    ],
    'EURUSDT',
    'EUR/USD',
    nowMs
  );
  assert.equal(live.newsFreezeActive, false, 'released news should switch to LIVE_TARGET instead of blind freeze');
  assert.equal(live.newsTarget.mode, 'LIVE_TARGET');
  assert.equal(live.newsTarget.direction, 'UP');
  assert.ok(live.newsTarget.confidenceBoost >= 20);
  assert.match(live.newsTarget.headlineEn, /LIVE NEWS TARGET UP/i);

  // Case 2: Tomorrow High-Impact NFP stronger USD forecast => EUR/USD DOWN target plan
  const tomorrow = parseForexFactoryCalendar(
    [
      {
        title: 'Non-Farm Employment Change',
        country: 'USD',
        date: tomorrowIso,
        impact: 'High',
        forecast: '260K',
        previous: '180K',
      },
    ],
    'EURUSDT',
    'EUR/USD',
    nowMs
  );
  assert.equal(tomorrow.newsFreezeActive, false);
  assert.equal(tomorrow.newsTarget.mode, 'UPCOMING_TARGET');
  assert.equal(tomorrow.newsTarget.direction, 'DOWN');
  assert.match(tomorrow.newsTarget.headlineEn, /TOMORROW\/UPCOMING NEWS TARGET DOWN/i);
});

test('buildVoiceAnnouncement announces Well, start trade now! on locked ENTRY in EN and UR', async () => {
  const { buildVoiceAnnouncement } = await import('./pipWidget');
  const enFx = buildVoiceAnnouncement({
    event: 'ENTRY',
    assetName: 'EUR/USD',
    direction: 'UP',
    confidence: 88,
    expiryLabel: '5m',
    marketMode: 'forex',
    lang: 'en',
  });
  const urOtc = buildVoiceAnnouncement({
    event: 'ENTRY',
    assetName: 'EUR/USD (OTC)',
    direction: 'DOWN',
    confidence: 85,
    expiryLabel: '5m',
    marketMode: 'otc',
    lang: 'ur',
  });
  assert.match(enFx, /Well, start trade now!/i);
  assert.match(urOtc, /Well, start trade now!/i);
});

