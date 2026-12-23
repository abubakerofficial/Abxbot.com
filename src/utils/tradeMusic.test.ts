import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getTradeMusicTargetVolume,
  shouldTradeMusicBePlaying,
  TRADE_MUSIC_SRC,
} from './tradeMusic.ts';

test('TRADE_MUSIC_SRC points to extracted uploaded trade beat MP3', () => {
  assert.equal(TRADE_MUSIC_SRC, '/audio/trade-beat.mp3');
});

test('shouldTradeMusicBePlaying waits during voice on 1m+ trades and plays right after', () => {
  assert.equal(
    shouldTradeMusicBePlaying({
      enabled: true,
      hasActiveTrade: true,
      voiceSpeaking: false,
      expirySeconds: 60,
    }),
    true
  );
  assert.equal(
    shouldTradeMusicBePlaying({
      enabled: true,
      hasActiveTrade: true,
      voiceSpeaking: true,
      expirySeconds: 60,
    }),
    false
  );
  assert.equal(
    shouldTradeMusicBePlaying({
      enabled: true,
      hasActiveTrade: false,
      voiceSpeaking: false,
      expirySeconds: 60,
    }),
    false
  );
  assert.equal(
    shouldTradeMusicBePlaying({
      enabled: false,
      hasActiveTrade: true,
      voiceSpeaking: false,
      expirySeconds: 60,
    }),
    false
  );
});

test('getTradeMusicTargetVolume plays softly right away on 5s/10s/30s OTC trades and swells when voice stops', () => {
  const duringVoice5s = getTradeMusicTargetVolume({
    enabled: true,
    hasActiveTrade: true,
    voiceSpeaking: true,
    expirySeconds: 5,
  });
  const afterVoice5s = getTradeMusicTargetVolume({
    enabled: true,
    hasActiveTrade: true,
    voiceSpeaking: false,
    expirySeconds: 5,
  });
  assert.ok(duringVoice5s > 0 && duringVoice5s < afterVoice5s);
  assert.equal(afterVoice5s, 0.55);
});
