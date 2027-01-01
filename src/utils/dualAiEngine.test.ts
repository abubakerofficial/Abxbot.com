import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDualAiConsensus,
  normalizeDeepSeekChatUrl,
  parseStrictAiOpinion,
  validateDeepSeekBaseUrl,
  type DualAiParticipantOpinion,
} from './dualAiEngine.ts';

function makeOpinion(
  provider: 'PRIMARY_BRAIN' | 'DEEPSEEK',
  overrides: Partial<DualAiParticipantOpinion> = {}
): DualAiParticipantOpinion {
  return {
    provider,
    labelEn: provider === 'PRIMARY_BRAIN' ? 'Primary Trading Brain' : 'DeepSeek Reasoner',
    labelUr: provider === 'PRIMARY_BRAIN' ? 'پرائمری ٹریڈنگ برین' : 'ڈیپ سیک ریزنر',
    model: provider === 'PRIMARY_BRAIN' ? 'gemini-helium' : 'deepseek-chat',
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

test('validateDeepSeekBaseUrl accepts public HTTPS hosts and blocks HTTP, loopback, and private IPs', () => {
  assert.equal(validateDeepSeekBaseUrl('https://api.deepseek.com').valid, true);
  assert.equal(validateDeepSeekBaseUrl('https://api.deepseek.com/v1/').baseUrl, 'https://api.deepseek.com/v1');
  assert.equal(validateDeepSeekBaseUrl(undefined).baseUrl, 'https://api.deepseek.com');

  assert.equal(validateDeepSeekBaseUrl('http://api.deepseek.com').valid, false);
  assert.equal(validateDeepSeekBaseUrl('https://localhost:8080').valid, false);
  assert.equal(validateDeepSeekBaseUrl('https://127.0.0.1').valid, false);
  assert.equal(validateDeepSeekBaseUrl('https://169.254.169.254').valid, false);
  assert.equal(validateDeepSeekBaseUrl('https://192.168.1.10').valid, false);
  assert.equal(validateDeepSeekBaseUrl('https://10.0.0.5').valid, false);
  assert.equal(validateDeepSeekBaseUrl('https://172.16.5.2').valid, false);
  assert.equal(validateDeepSeekBaseUrl('https://user:pass@api.deepseek.com').valid, false);
  assert.equal(validateDeepSeekBaseUrl('not-a-url').valid, false);
});

test('normalizeDeepSeekChatUrl avoids doubling /v1 or /chat/completions', () => {
  assert.equal(normalizeDeepSeekChatUrl('https://api.deepseek.com'), 'https://api.deepseek.com/chat/completions');
  assert.equal(normalizeDeepSeekChatUrl('https://api.deepseek.com/v1/'), 'https://api.deepseek.com/v1/chat/completions');
  assert.equal(
    normalizeDeepSeekChatUrl('https://api.deepseek.com/v1/chat/completions'),
    'https://api.deepseek.com/v1/chat/completions'
  );
});

test('parseStrictAiOpinion strips markdown fences, clamps confidence, and rejects invalid JSON', () => {
  const fenced = '```json\n{"direction":"buy","confidence":140,"entryZone":"2650","targetPips":"25 pips","stopLoss":"2642","takeProfit":"2675","entryTiming":"Now","reasonEn":"Breakout","reasonUr":"بریک آؤٹ","riskFlags":["SPREAD"]}\n```';
  const parsed = parseStrictAiOpinion(fenced, {
    provider: 'DEEPSEEK',
    labelEn: 'DeepSeek Reasoner',
    labelUr: 'ڈیپ سیک ریزنر',
    model: 'deepseek-chat',
    latencyMs: 410,
  });
  assert.ok(parsed);
  assert.equal(parsed.direction, 'UP');
  assert.equal(parsed.confidence, 95);
  assert.deepEqual(parsed.riskFlags, ['SPREAD']);

  const bad = parseStrictAiOpinion('not json at all', {
    provider: 'DEEPSEEK',
    labelEn: 'DeepSeek Reasoner',
    labelUr: 'ڈیپ سیک ریزنر',
    model: 'deepseek-chat',
    latencyMs: 120,
  });
  assert.equal(bad, null);
});

test('computeDualAiConsensus confirms dual agreement, blocks conflicts, honors engine blocks, and reports single-AI honestly', () => {
  const agreed = computeDualAiConsensus({
    primary: makeOpinion('PRIMARY_BRAIN', { direction: 'UP', confidence: 82 }),
    deepseek: makeOpinion('DEEPSEEK', { direction: 'UP', confidence: 78 }),
    engineDirection: 'UP',
    engineConfirmed: true,
  });
  assert.equal(agreed.verdict, 'DUAL_CONFIRMED');
  assert.equal(agreed.direction, 'UP');
  assert.equal(agreed.combinedConfidence, 80);
  assert.equal(agreed.agreeCount, 2);

  const conflict = computeDualAiConsensus({
    primary: makeOpinion('PRIMARY_BRAIN', { direction: 'UP', confidence: 80 }),
    deepseek: makeOpinion('DEEPSEEK', { direction: 'DOWN', confidence: 77 }),
    engineDirection: 'UP',
    engineConfirmed: true,
  });
  assert.equal(conflict.verdict, 'DISAGREE_HOLD');
  assert.equal(conflict.direction, 'SKIP');

  const blocked = computeDualAiConsensus({
    primary: makeOpinion('PRIMARY_BRAIN', { direction: 'UP', confidence: 90 }),
    deepseek: makeOpinion('DEEPSEEK', { direction: 'UP', confidence: 88 }),
    engineDirection: 'SKIP',
    engineConfirmed: false,
    engineBlockReasonEn: 'Bull trap detected on candle wick.',
  });
  assert.equal(blocked.verdict, 'RISK_HOLD');
  assert.equal(blocked.direction, 'SKIP');

  const single = computeDualAiConsensus({
    primary: makeOpinion('PRIMARY_BRAIN', { direction: 'DOWN', confidence: 79 }),
    deepseek: makeOpinion('DEEPSEEK', { configured: false, ok: false, direction: 'SKIP', confidence: 0 }),
    engineDirection: 'DOWN',
    engineConfirmed: true,
  });
  assert.equal(single.verdict, 'SINGLE_AI_ONLY');
  assert.equal(single.activeAiCount, 1);
  assert.equal(single.direction, 'DOWN');

  const none = computeDualAiConsensus({
    primary: makeOpinion('PRIMARY_BRAIN', { configured: false, ok: false, direction: 'SKIP', confidence: 0 }),
    deepseek: makeOpinion('DEEPSEEK', { configured: false, ok: false, direction: 'SKIP', confidence: 0 }),
    engineDirection: 'UP',
    engineConfirmed: true,
  });
  assert.equal(none.verdict, 'UNAVAILABLE');
  assert.equal(none.activeAiCount, 0);
});
