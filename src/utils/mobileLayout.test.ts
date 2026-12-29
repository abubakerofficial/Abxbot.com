import assert from 'node:assert/strict';
import test from 'node:test';
import { isPhoneViewportWidth, resolveInitialPcWindowMode } from './mobileLayout.ts';

test('mobile phones (Infinix Note 9 Pro 360px-412px) default PC Window mode to OFF', () => {
  assert.equal(resolveInitialPcWindowMode(null, 360, true), false);
  assert.equal(resolveInitialPcWindowMode(null, 390, true), false);
  assert.equal(resolveInitialPcWindowMode(null, 412, true), false);
  assert.equal(resolveInitialPcWindowMode(null, 768, false), false);
  assert.equal(resolveInitialPcWindowMode(null, 1280, true), false);
});

test('desktop PC Chrome defaults PC Window mode to ON', () => {
  assert.equal(resolveInitialPcWindowMode(null, 1366, false), true);
  assert.equal(resolveInitialPcWindowMode(null, 1440, false), true);
  assert.equal(resolveInitialPcWindowMode(null, 1920, false), true);
});

test('explicit v2 user toggle overrides viewport default', () => {
  assert.equal(resolveInitialPcWindowMode('1', 360, true), true);
  assert.equal(resolveInitialPcWindowMode('0', 1440, false), false);
});

test('isPhoneViewportWidth distinguishes phone widths cleanly', () => {
  assert.equal(isPhoneViewportWidth(360), true);
  assert.equal(isPhoneViewportWidth(412), true);
  assert.equal(isPhoneViewportWidth(640), false);
  assert.equal(isPhoneViewportWidth(1440), false);
});
