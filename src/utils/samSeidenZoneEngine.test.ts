import test from 'node:test';
import assert from 'node:assert/strict';
import type { Candle } from '../types/trading.ts';
import { evaluateSamSeidenZones } from './samSeidenZoneEngine.ts';

function bar(time: number, open: number, high: number, low: number, close: number, volume = 100): Candle {
  return { time, open, high, low, close, volume };
}

test('Sam Seiden Book #41 detects FRESH DBR Demand with strong departure and exact proximal/distal SL', () => {
  const candles: Candle[] = [
    // Stable ATR baseline
    bar(0, 1.1050, 1.1055, 1.1045, 1.1048),
    bar(300, 1.1048, 1.1053, 1.1043, 1.1046),
    bar(600, 1.1046, 1.1050, 1.1040, 1.1042),
    bar(900, 1.1042, 1.1046, 1.1036, 1.1038),
    // Leg-in DROP
    bar(1200, 1.1038, 1.1039, 1.1016, 1.1018),
    // Compact BASE (2 tight candles)
    bar(1500, 1.1018, 1.1021, 1.1014, 1.1016),
    bar(1800, 1.1016, 1.1020, 1.1015, 1.1019),
    // Explosive Leg-out RALLY leaving FVG gap above base
    bar(2100, 1.1019, 1.1045, 1.1019, 1.1043),
    bar(2400, 1.1043, 1.1062, 1.1040, 1.1060),
    // Pullback hovering near upper area (still unmitigated / FRESH)
    bar(2700, 1.1060, 1.1061, 1.1048, 1.1050),
    bar(3000, 1.1050, 1.1054, 1.1045, 1.1048),
  ];

  const report = evaluateSamSeidenZones({
    candles,
    timeframe: '5m',
    currentPrice: 1.1022, // tapping proximal edge!
  });

  assert.equal(report.bookNumber, 41);
  assert.ok(report.bestDemand, 'Expected a DBR Demand zone');
  assert.equal(report.bestDemand!.pattern, 'DBR');
  assert.equal(report.bestDemand!.type, 'DEMAND');
  assert.equal(report.bestDemand!.freshness, 'FRESH');
  assert.equal(report.bestDemand!.testCount, 0);
  assert.equal(report.bestDemand!.hasImbalanceGap, true);
  assert.ok(report.bestDemand!.proximalLine > report.bestDemand!.distalLine);
  assert.ok(report.bestDemand!.stopLoss < report.bestDemand!.distalLine);
  assert.equal(report.bestDemand!.priceAtZone, true);
  assert.ok(report.bullBoost >= 6);
  assert.match(report.bestDemand!.labelEn, /S&D DEMAND \(FRESH\)/);
});

test('Sam Seiden Book #41 detects FRESH RBD Supply and downgrades zone tested 2+ times to WEAK_TESTED', () => {
  const baseCandles: Candle[] = [
    bar(-600, 1998, 2000, 1996, 1999),
    bar(-300, 1999, 2001, 1997, 2000),
    bar(0, 2000, 2002, 1998, 2001),
    bar(300, 2001, 2003, 1999, 2002),
    bar(600, 2002, 2004, 2000, 2003),
    // Leg-in RALLY
    bar(900, 2003, 2010, 2003, 2009),
    // Compact BASE
    bar(1200, 2009, 2011, 2008.5, 2010),
    // Explosive Leg-out DROP with gap
    bar(1500, 2010, 2010, 2001, 2001.5),
    bar(1800, 2001.5, 2002, 1996, 1996.5),
    // Stay below (FRESH)
    bar(2100, 1996.5, 1999, 1995, 1998),
    bar(2400, 1998, 2000, 1996, 1999),
  ];

  const freshReport = evaluateSamSeidenZones({
    candles: baseCandles,
    timeframe: '15m',
    currentPrice: 2008.2,
  });

  assert.ok(freshReport.bestSupply);
  assert.equal(freshReport.bestSupply!.pattern, 'RBD');
  assert.equal(freshReport.bestSupply!.freshness, 'FRESH');
  assert.ok(freshReport.bestSupply!.stopLoss > freshReport.bestSupply!.distalLine);
  assert.ok(freshReport.bearBoost >= 6);

  // Now simulate price retesting the Supply zone TWICE without closing above distal
  const testedTwice = [
    ...baseCandles,
    bar(2700, 1999, 2009.5, 1998, 2002), // Test #1
    bar(3000, 2002, 2003, 1998, 1999), // Away
    bar(3300, 1999, 2009.8, 1998.5, 2001), // Test #2
    bar(3600, 2001, 2003, 1999, 2002),
  ];

  const weakReport = evaluateSamSeidenZones({
    candles: testedTwice,
    timeframe: '15m',
    currentPrice: 2008.2,
  });

  assert.ok(weakReport.bestSupply);
  assert.equal(weakReport.bestSupply!.freshness, 'WEAK_TESTED');
  assert.ok(weakReport.bestSupply!.testCount >= 2);
  assert.ok(weakReport.bearBoost < 0);
  assert.ok(weakReport.bestSupply!.qualityScore < freshReport.bestSupply!.qualityScore);
});

test('Sam Seiden Book #41 detects RBR Demand and DBD Supply continuation bases', () => {
  const rbrCandles: Candle[] = [
    bar(-120, 99, 100, 98, 99.5),
    bar(-60, 99.5, 100.5, 98.5, 100),
    bar(0, 100, 101, 99, 100.5),
    bar(60, 100.5, 101.5, 99.5, 101),
    bar(120, 101, 104, 101, 103.5), // Rally leg-in
    bar(180, 103.5, 104.2, 103.2, 103.7), // Base
    bar(240, 103.7, 107.5, 103.7, 107.2), // Strong Rally leg-out
    bar(300, 107.2, 109.2, 107.0, 109.0),
    bar(360, 109.0, 109.5, 108.0, 108.4),
    bar(420, 108.4, 108.8, 107.5, 107.9),
  ];
  const rbr = evaluateSamSeidenZones({ candles: rbrCandles, timeframe: '1m', currentPrice: 104.4 });
  assert.ok(rbr.demandZones.some((z) => z.pattern === 'RBR' && z.freshness === 'FRESH'));

  const dbdCandles: Candle[] = [
    bar(-120, 121, 122, 120, 120.5),
    bar(-60, 120.5, 121.5, 119.5, 120),
    bar(0, 120, 121, 119, 119.5),
    bar(60, 119.5, 120.5, 118.5, 119),
    bar(120, 119, 119, 115.5, 116), // Drop leg-in
    bar(180, 116, 116.4, 115.4, 115.8), // Base
    bar(240, 115.8, 115.8, 112.0, 112.3), // Strong Drop leg-out
    bar(300, 112.3, 112.5, 110.2, 110.5),
    bar(360, 110.5, 111.5, 110.0, 111.0),
    bar(420, 111.0, 112.0, 110.8, 111.6),
  ];
  const dbd = evaluateSamSeidenZones({ candles: dbdCandles, timeframe: '1m', currentPrice: 115.2 });
  assert.ok(dbd.supplyZones.some((z) => z.pattern === 'DBD' && z.freshness === 'FRESH'));
});
