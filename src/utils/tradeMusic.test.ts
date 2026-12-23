import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldTradeMusicBePlaying, TRADE_MUSIC_SRC } from './tradeMusic.ts';

test('TRADE_MUSIC_SRC points to extracted uploaded trade beat MP3', () => {
  assert.equal(TRADE_MUSIC_SRC, '/audio/trade-beat.mp3');
});

test('shouldTradeMusicBePlaying plays only when enabled, trade is running, and voice is silent', () => {
  assert.equal(
    shouldTradeMusicBePlaying({ enabled: true, hasActiveTrade: true, voiceSpeaking: false }),
    true
  );
  // Waits silently while male voice call is speaking
  assert.equal(
    shouldTradeMusicBePlaying({ enabled: true, hasActiveTrade: true, voiceSpeaking: true }),
    false
  );
  // Stops when trade closes
  assert.equal(
    shouldTradeMusicBePlaying({ enabled: true, hasActiveTrade: false, voiceSpeaking: false }),
    false
  );
  // Stays muted when user toggled Music OFF
  assert.equal(
    shouldTradeMusicBePlaying({ enabled: false, hasActiveTrade: true, voiceSpeaking: false }),
    false
  );
});
