import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldTradeMusicBePlaying } from './tradeMusic';

test('shouldTradeMusicBePlaying waits silently while voice call is speaking', () => {
  assert.equal(
    shouldTradeMusicBePlaying({ enabled: true, hasActiveTrade: true, voiceSpeaking: true }),
    false
  );
});

test('shouldTradeMusicBePlaying starts immediately once voice finishes on active trade', () => {
  assert.equal(
    shouldTradeMusicBePlaying({ enabled: true, hasActiveTrade: true, voiceSpeaking: false }),
    true
  );
});

test('shouldTradeMusicBePlaying stops when trade finishes or music toggle is OFF', () => {
  assert.equal(
    shouldTradeMusicBePlaying({ enabled: true, hasActiveTrade: false, voiceSpeaking: false }),
    false
  );
  assert.equal(
    shouldTradeMusicBePlaying({ enabled: false, hasActiveTrade: true, voiceSpeaking: false }),
    false
  );
});
