import test from 'node:test';
import assert from 'node:assert/strict';
import type { TradeRecord } from '../types/trading.ts';
import { evaluateTradingPsychology } from './tradingPsychologyEngine.ts';

function makeTrade(outcome: 'PROFIT' | 'LOSS', idx: number): TradeRecord {
  return {
    id: `t-${idx}`,
    asset: 'BTC/USDT',
    symbol: 'BTCUSDT',
    timeframe: '5m',
    direction: 'UP',
    stake: 25,
    payoutRate: 0.85,
    entryPrice: 90000,
    exitPrice: outcome === 'PROFIT' ? 90200 : 89800,
    entryTime: 1_760_000_000_000 - idx * 60_000,
    expirySeconds: 300,
    expiryTime: 1_760_000_300_000 - idx * 60_000,
    outcome,
    profitLoss: outcome === 'PROFIT' ? 21.25 : -25,
    patternName: 'Bullish Engulfing',
    confidence: 78,
    sourceMode: 'live-chart',
  };
}

test('Trading Psychology detects REVENGE_RISK after 3 consecutive losses and cuts risk to 0.25%', () => {
  const report = evaluateTradingPsychology({
    recentTrades: [makeTrade('LOSS', 1), makeTrade('LOSS', 2), makeTrade('LOSS', 3)],
    consecutiveLosses: 3,
    rsi14: 50,
    isCandidateUp: true,
    direction: 'UP',
    confirmed: true,
    posInRange: 0.5,
    expirySeconds: 300,
    rawEdge: 20,
  });
  assert.equal(report.mentalState, 'REVENGE_RISK');
  assert.equal(report.gameTier, 'C-GAME');
  assert.equal(report.warnRevengeTilt, true);
  assert.equal(report.recommendedRiskPct, 0.25);
});

test('Trading Psychology detects FOMO_CHASE when buying RSI euphoria top', () => {
  const report = evaluateTradingPsychology({
    recentTrades: [],
    consecutiveLosses: 0,
    rsi14: 76,
    isCandidateUp: true,
    direction: 'UP',
    confirmed: true,
    posInRange: 0.94,
    expirySeconds: 300,
    rawEdge: 18,
  });
  assert.equal(report.mentalState, 'FOMO_CHASE');
  assert.equal(report.crowdState, 'GREED_EUPHORIA');
  assert.equal(report.warnDoNotChase, true);
  assert.equal(report.recommendedRiskPct, 0);
});

test('Trading Psychology detects OVERCONFIDENCE_TILT on 4-win streak and caps risk at 0.5%', () => {
  const report = evaluateTradingPsychology({
    recentTrades: [makeTrade('PROFIT', 1), makeTrade('PROFIT', 2), makeTrade('PROFIT', 3), makeTrade('PROFIT', 4)],
    consecutiveLosses: 0,
    rsi14: 55,
    isCandidateUp: true,
    direction: 'UP',
    confirmed: true,
    posInRange: 0.5,
    expirySeconds: 300,
    rawEdge: 22,
  });
  assert.equal(report.mentalState, 'OVERCONFIDENCE_TILT');
  assert.equal(report.recommendedRiskPct, 0.5);
});

test('Trading Psychology rewards calm confirmed setup in DISCIPLINED_ZONE (A-GAME)', () => {
  const report = evaluateTradingPsychology({
    recentTrades: [makeTrade('PROFIT', 1), makeTrade('LOSS', 2)],
    consecutiveLosses: 0,
    rsi14: 54,
    isCandidateUp: true,
    direction: 'UP',
    confirmed: true,
    posInRange: 0.48,
    expirySeconds: 300,
    rawEdge: 24,
  });
  assert.equal(report.mentalState, 'DISCIPLINED_ZONE');
  assert.equal(report.gameTier, 'A-GAME');
  assert.equal(report.recommendedRiskPct, 1.0);
  assert.equal(report.booksApplied.length, 5);
});
