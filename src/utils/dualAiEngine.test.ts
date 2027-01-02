import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDualAiConsensus,
  parseStrictAiOpinion,
  type DualAiParticipantOpinion,
} from './dualAiEngine.ts';

function makePrimary(overrides: Partial<DualAiParticipantOpinion> = {}): DualAiParticipantOpinion {
  return {
    provider: 'PRIMARY_BRAIN',
    labelEn: 'Primary Trading Brain (Gemini)',
    labelUr: 'پرائمری ٹریڈنگ برین (جیمنائی)',
    model: 'gemini-3.5-flash-lite',
    configured: true,
    ok: true,
    latencyMs: 320,
    direction: 'UP',
    confidence: 80,
    entryZone: '1.0840 - 1.0845',
    targetPips: '12 pips',
    stopLoss: '1.0828',
    takeProfit: '1.0862',
    entryTiming: 'Next candle open',
    reasonEn: 'Clean demand zone rejection.',
    reasonUr: 'ڈیمانڈ زون سے مضبوط باؤنس۔',
    riskFlags: [],
    ...overrides,
  };
}

test('parseStrictAiOpinion strips markdown fences, clamps confidence, and rejects invalid JSON', () => {
  const fenced =
    '```json\n{"direction":"buy","confidence":140,"entryZone":"2650","targetPips":"25 pips","stopLoss":"2642","takeProfit":"2675","entryTiming":"Now","reasonEn":"Breakout","reasonUr":"بریک آؤٹ","riskFlags":["SPREAD"]}\n```';
  const parsed = parseStrictAiOpinion(fenced, {
    provider: 'PRIMARY_BRAIN',
    labelEn: 'Primary Trading Brain (Gemini)',
    labelUr: 'پرائمری ٹریڈنگ برین (جیمنائی)',
    model: 'gemini-3.5-flash-lite',
    latencyMs: 410,
  });
  assert.ok(parsed);
  assert.equal(parsed.direction, 'UP');
  assert.equal(parsed.confidence, 95);
  assert.deepEqual(parsed.riskFlags, ['SPREAD']);

  const bad = parseStrictAiOpinion('not json at all', {
    provider: 'PRIMARY_BRAIN',
    labelEn: 'Primary Trading Brain (Gemini)',
    labelUr: 'پرائمری ٹریڈنگ برین (جیمنائی)',
    model: 'gemini-3.5-flash-lite',
    latencyMs: 120,
  });
  assert.equal(bad, null);
});

test('computeDualAiConsensus confirms Gemini + 43-book engine alignment, blocks conflicts, and respects risk holds', () => {
  const agreed = computeDualAiConsensus({
    primary: makePrimary({ direction: 'UP', confidence: 82 }),
    engineDirection: 'UP',
    engineConfirmed: true,
  });
  assert.equal(agreed.verdict, 'GEMINI_CONFIRMED');
  assert.equal(agreed.direction, 'UP');
  assert.equal(agreed.combinedConfidence, 82);
  assert.equal(agreed.agreeCount, 1);

  const conflict = computeDualAiConsensus({
    primary: makePrimary({ direction: 'DOWN', confidence: 77 }),
    engineDirection: 'UP',
    engineConfirmed: true,
  });
  assert.equal(conflict.verdict, 'DISAGREE_HOLD');
  assert.equal(conflict.direction, 'SKIP');

  const skip = computeDualAiConsensus({
    primary: makePrimary({ direction: 'SKIP', confidence: 40 }),
    engineDirection: 'UP',
    engineConfirmed: true,
  });
  assert.equal(skip.verdict, 'DISAGREE_HOLD');
  assert.equal(skip.direction, 'SKIP');

  const blocked = computeDualAiConsensus({
    primary: makePrimary({ direction: 'UP', confidence: 90 }),
    engineDirection: 'SKIP',
    engineConfirmed: false,
    engineBlockReasonEn: 'Bull trap detected on candle wick.',
  });
  assert.equal(blocked.verdict, 'RISK_HOLD');
  assert.equal(blocked.direction, 'SKIP');

  const none = computeDualAiConsensus({
    primary: makePrimary({ configured: false, ok: false, direction: 'SKIP', confidence: 0 }),
    engineDirection: 'UP',
    engineConfirmed: true,
  });
  assert.equal(none.verdict, 'UNAVAILABLE');
  assert.equal(none.activeAiCount, 0);
});
