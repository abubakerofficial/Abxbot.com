import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle, NewsTargetPlan } from '../types/trading';
import {
  GOLD_NEWS_CHECKLIST,
  evaluateNewsReactionStatus,
  matchGoldNewsItem,
} from './goldNewsEngine';

function makeTrendCandles(dir: 'UP' | 'DOWN'): Candle[] {
  const bars: Candle[] = [];
  let price = 2700;
  for (let i = 0; i < 12; i++) {
    const delta = dir === 'UP' ? 1.8 : -1.8;
    const open = price;
    const close = price + delta;
    bars.push({
      time: 1700000000 + i * 60,
      open,
      high: Math.max(open, close) + 0.5,
      low: Math.min(open, close) - 0.5,
      close,
      volume: 100,
    });
    price = close;
  }
  return bars;
}

test('GOLD_NEWS_CHECKLIST contains all 8 events with UNEMPLOYMENT flagged ULTA (inverse)', () => {
  assert.equal(GOLD_NEWS_CHECKLIST.length, 8);
  assert.deepEqual(
    GOLD_NEWS_CHECKLIST.map((item) => item.code),
    ['NFP', 'CPI', 'FOMC', 'PCE', 'PPI', 'GDP', 'RETAIL', 'UNEMPLOYMENT']
  );

  const unemp = GOLD_NEWS_CHECKLIST[7];
  assert.equal(unemp.isInverse, true);
  assert.equal(unemp.higherReadingGoldDir, 'UP');
  assert.equal(unemp.lowerReadingGoldDir, 'DOWN');

  const nfp = GOLD_NEWS_CHECKLIST[0];
  assert.equal(nfp.isInverse, false);
  assert.equal(nfp.higherReadingGoldDir, 'DOWN');
  assert.equal(nfp.lowerReadingGoldDir, 'UP');
});

test('matchGoldNewsItem recognizes all 8 real Forex Factory titles', () => {
  assert.equal(matchGoldNewsItem('Non-Farm Employment Change')?.code, 'NFP');
  assert.equal(matchGoldNewsItem('Core CPI m/m')?.code, 'CPI');
  assert.equal(matchGoldNewsItem('FOMC Statement')?.code, 'FOMC');
  assert.equal(matchGoldNewsItem('Core PCE Price Index m/m')?.code, 'PCE');
  assert.equal(matchGoldNewsItem('PPI m/m')?.code, 'PPI');
  assert.equal(matchGoldNewsItem('Advance GDP q/q')?.code, 'GDP');
  assert.equal(matchGoldNewsItem('Core Retail Sales m/m')?.code, 'RETAIL');
  assert.equal(matchGoldNewsItem('Unemployment Rate')?.code, 'UNEMPLOYMENT');
  assert.equal(matchGoldNewsItem('Unemployment Rate')?.isInverse, true);
});

test('evaluateNewsReactionStatus detects NEWS_TRAP_OPPOSITE when live candles break against forecast', () => {
  const forecastUp: NewsTargetPlan = {
    mode: 'UPCOMING_TARGET',
    direction: 'UP',
    eventTitle: 'Core PCE Price Index m/m',
    headlineEn: 'Forecast UP',
    headlineUr: 'اندازہ اوپر',
    confidenceBoost: 0,
  };

  const trap = evaluateNewsReactionStatus({
    newsTarget: forecastUp,
    candles: makeTrendCandles('DOWN'),
    liveDirection: 'DOWN',
  });
  assert.equal(trap.status, 'NEWS_TRAP_OPPOSITE');
  assert.equal(trap.isOppositeTrap, true);
  assert.equal(trap.liveMarketDirection, 'DOWN');
  assert.equal(trap.matchedRule?.code, 'PCE');
  assert.match(trap.badgeTextEn, /NEWS TRAP/i);

  const liveConfirmed = evaluateNewsReactionStatus({
    newsTarget: { ...forecastUp, mode: 'LIVE_TARGET' },
    candles: makeTrendCandles('UP'),
    liveDirection: 'UP',
  });
  assert.equal(liveConfirmed.status, 'REACTION_CONFIRMED');
  assert.equal(liveConfirmed.isOppositeTrap, false);
});
