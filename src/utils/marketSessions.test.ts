import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPakistanClock, getGlobalMarketSession } from './marketSessions';

test('formatPakistanClock converts UTC timestamps strictly to PKT UTC+5', () => {
  // Wed 13:30 UTC -> Wed 06:30 PM PKT
  const ts = Date.UTC(2026, 2, 18, 13, 30, 0);
  const pkt = formatPakistanClock(ts);
  assert.equal(pkt.utcHour, 13);
  assert.equal(pkt.pktHour, 18);
  assert.equal(pkt.pktMinute, 30);
  assert.equal(pkt.pktTimeLabel, '06:30 PM PKT');
  assert.match(pkt.pktDayHourLabel, /06:30 PM PKT/);
});

test('getGlobalMarketSession identifies London+New York Overlap, London, Tokyo, Rollover, and Quotex OTC 24/7', () => {
  // Wed 13:00 UTC (18:00 PKT) -> London + New York Overlap
  const overlapTs = Date.UTC(2026, 2, 18, 13, 0, 0);
  const overlap = getGlobalMarketSession(overlapTs, 'PAXGUSDT');
  assert.equal(overlap.sessionId, 'LONDON_NY_OVERLAP');
  assert.equal(overlap.regime, 'OVERLAP_BREAKOUT');
  assert.ok(overlap.activeHubs.includes('London'));
  assert.ok(overlap.activeHubs.includes('New York'));
  assert.ok(overlap.scoreModifier > 0);

  // Wed 09:00 UTC (14:00 PKT) -> London & Europe
  const londonTs = Date.UTC(2026, 2, 18, 9, 0, 0);
  const london = getGlobalMarketSession(londonTs, 'EURUSDT');
  assert.equal(london.sessionId, 'LONDON_EUROPE');
  assert.ok(london.activeHubs.includes('London'));
  assert.ok(london.activeHubs.includes('Europe'));

  // Wed 03:00 UTC (08:00 AM PKT) -> Tokyo Asia
  const tokyoTs = Date.UTC(2026, 2, 18, 3, 0, 0);
  const tokyo = getGlobalMarketSession(tokyoTs, 'USDJPY');
  assert.equal(tokyo.sessionId, 'TOKYO_ASIA');
  assert.equal(tokyo.regime, 'ASIAN_RANGE');

  // Wed 22:30 UTC -> Rollover Quiet low-liquidity
  const rolloverTs = Date.UTC(2026, 2, 18, 22, 30, 0);
  const rollover = getGlobalMarketSession(rolloverTs, 'PAXGUSDT');
  assert.equal(rollover.sessionId, 'ROLLOVER_QUIET');
  assert.equal(rollover.regime, 'LOW_LIQUIDITY');
  assert.ok(rollover.minEdgeAdjust >= 6);

  // Quotex OTC runs 24/7 even on Saturday
  const satTs = Date.UTC(2026, 2, 21, 14, 0, 0);
  const otcSat = getGlobalMarketSession(satTs, 'XAUUSD_OTC');
  assert.equal(otcSat.sessionId, 'OTC_24X7');
  assert.equal(otcSat.isWeekendFxPaused, true);
  assert.ok(otcSat.activeHubs.includes('Quotex OTC'));
});
