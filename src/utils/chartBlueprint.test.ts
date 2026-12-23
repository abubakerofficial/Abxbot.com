import test from 'node:test';
import assert from 'node:assert/strict';
import { getAssetBySymbol } from '../data/assets';
import type { Candle } from '../types/trading';
import { buildChartBlueprint, getSessionPlaybook } from './chartBlueprint';
import { getGlobalMarketSession } from './marketSessions';

function makeStructuredBars(): Candle[] {
  const bars: Candle[] = [];
  // Build range -> swing low -> strong bullish displacement leaving OB + FVG
  const closes = [
    2700, 2701, 2702, 2700.5, 2699, 2698.5, 2700, 2701.5, 2702.2, 2701,
    2699.5, 2698.2, 2697.8, 2697.1, 2698.9, 2701.8, 2704.6, 2707.2, 2708.5, 2709.4,
    2710.1, 2711.4, 2712.0, 2711.2, 2712.8, 2714.0,
  ];
  for (let i = 0; i < closes.length; i++) {
    const prev = i === 0 ? closes[0] - 0.5 : closes[i - 1];
    const close = closes[i];
    bars.push({
      time: 1700000000 + i * 60,
      open: prev,
      high: Math.max(prev, close) + 0.4,
      low: Math.min(prev, close) - 0.4,
      close,
      volume: 120 + i * 4,
    });
  }
  return bars;
}

test('getSessionPlaybook picks distinct tailored strategy for each trading session and OTC', () => {
  const overlap = getGlobalMarketSession(Date.UTC(2026, 2, 18, 13, 0, 0), 'PAXGUSDT');
  const london = getGlobalMarketSession(Date.UTC(2026, 2, 18, 9, 0, 0), 'EURUSDT');
  const tokyo = getGlobalMarketSession(Date.UTC(2026, 2, 18, 3, 0, 0), 'USDJPY');
  const otc = getGlobalMarketSession(Date.UTC(2026, 2, 18, 13, 0, 0), 'XAUUSD_OTC');

  assert.equal(getSessionPlaybook(overlap, 'PAXGUSDT').strategyCode, 'LDN-NY-FVG');
  assert.equal(getSessionPlaybook(london, 'EURUSDT').strategyCode, 'LDN-SWEEP');
  assert.equal(getSessionPlaybook(tokyo, 'USDJPY').strategyCode, 'ASIA-RANGE');
  assert.equal(getSessionPlaybook(otc, 'XAUUSD_OTC').strategyCode, 'OTC-SR-FLIP');
});

test('buildChartBlueprint marks session levels, zones, trendline, BOS, and valid Entry/SL/TP1/TP2 roadmap', () => {
  const asset = getAssetBySymbol('PAXGUSDT');
  const session = getGlobalMarketSession(Date.UTC(2026, 2, 18, 13, 0, 0), 'PAXGUSDT');
  const bars = makeStructuredBars();
  const bp = buildChartBlueprint({
    candles: bars,
    asset,
    timeframe: '5m',
    session,
    currentPrice: 2714.0,
    signalDirection: 'UP',
    signalConfirmed: true,
    lotSize: 0.1,
  });

  assert.equal(bp.playbook.strategyCode, 'LDN-NY-FVG');
  assert.ok(bp.levels.some((l) => l.kind === 'SESS_HIGH'));
  assert.ok(bp.levels.some((l) => l.kind === 'SESS_LOW'));
  assert.ok(bp.zones.length >= 1, 'Expected at least one OB or FVG zone on displacement');
  assert.ok(bp.plan.isConfirmedSignal);
  assert.equal(bp.plan.direction, 'UP');
  assert.ok(bp.plan.stopLoss < bp.plan.entryPrice);
  assert.ok(bp.plan.tp1 > bp.plan.entryPrice);
  assert.ok(bp.plan.tp2 > bp.plan.tp1);
  assert.ok(bp.plan.tp3 > bp.plan.tp2);
  assert.ok(bp.plan.tp1Usd > 0 && bp.plan.tp2Usd > bp.plan.tp1Usd);
  assert.ok(bp.swingRecord.sampleBars >= 20);
  assert.ok(bp.swingRecord.avgBarPips > 0);
  assert.match(bp.swingRecord.noteEn, /Record/i);
  assert.ok(bp.activeZoneTouch !== null, 'Expected activeZoneTouch tracking state');
});

test('buildChartBlueprint detects live zone touch and rotates to the next strategy zone', () => {
  const asset = getAssetBySymbol('PAXGUSDT');
  const session = getGlobalMarketSession(Date.UTC(2026, 2, 18, 13, 0, 0), 'PAXGUSDT');
  const bars = makeStructuredBars();
  const initialBp = buildChartBlueprint({
    candles: bars,
    asset,
    timeframe: '5m',
    session,
    currentPrice: 2714.0,
    lotSize: 0.1,
  });
  const firstZone = initialBp.zones[0];
  assert.ok(firstZone, 'Expected at least one drawn zone');
  const touchPrice = (firstZone.topPrice + firstZone.bottomPrice) / 2;

  const touchedBp = buildChartBlueprint({
    candles: bars,
    asset,
    timeframe: '5m',
    session,
    currentPrice: touchPrice,
    lotSize: 0.1,
  });
  assert.ok(touchedBp.activeZoneTouch, 'Expected activeZoneTouch when spot enters a zone');
  assert.equal(touchedBp.activeZoneTouch.status, 'TOUCHED');
  assert.ok(touchedBp.activeZoneTouch.nextZoneLabel.length > 0);
  assert.match(touchedBp.activeZoneTouch.noteEn, /TOUCHED/i);
});

