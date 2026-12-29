import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeMobileViewportZoom,
  detectRealPhoneDevice,
  isPhoneViewportWidth,
  resolveInitialPcWindowMode,
} from './mobileLayout.ts';

test('mobile phones (Infinix Note 9 Pro 360px-412px) default PC Window mode to OFF', () => {
  assert.equal(resolveInitialPcWindowMode(null, 360, true, true), false);
  assert.equal(resolveInitialPcWindowMode(null, 390, true, true), false);
  assert.equal(resolveInitialPcWindowMode(null, 412, true, true), false);
  assert.equal(resolveInitialPcWindowMode('1', 980, true, true), false);
  assert.equal(resolveInitialPcWindowMode(null, 768, false), false);
  assert.equal(resolveInitialPcWindowMode(null, 1280, true), false);
});

test('desktop PC Chrome defaults PC Window mode to ON', () => {
  assert.equal(resolveInitialPcWindowMode(null, 1366, false, false), true);
  assert.equal(resolveInitialPcWindowMode(null, 1440, false, false), true);
  assert.equal(resolveInitialPcWindowMode(null, 1920, false, false), true);
});

test('explicit v2 user toggle overrides viewport default on desktops only', () => {
  assert.equal(resolveInitialPcWindowMode('1', 1024, false, false), true);
  assert.equal(resolveInitialPcWindowMode('0', 1440, false, false), false);
  assert.equal(resolveInitialPcWindowMode('1', 980, true, true), false);
});

test('detectRealPhoneDevice catches Infinix Note 9 Pro even in Desktop Site 980px mode', () => {
  assert.equal(
    detectRealPhoneDevice({
      screenWidth: 393,
      screenHeight: 873,
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
      isCoarsePointer: true,
      maxTouchPoints: 5,
    }),
    true
  );
  assert.equal(
    detectRealPhoneDevice({
      screenWidth: 1440,
      screenHeight: 900,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36',
      isCoarsePointer: false,
      maxTouchPoints: 0,
    }),
    false
  );
});

test('computeMobileViewportZoom scales up forced 980px desktop-site viewport on phones only', () => {
  assert.equal(computeMobileViewportZoom(360, 360, 800, true), 1);
  assert.equal(computeMobileViewportZoom(1440, 1440, 900, false), 1);
  const zoom = computeMobileViewportZoom(980, 393, 873, true);
  assert.ok(zoom >= 2.2 && zoom <= 2.6, `expected ~2.49 zoom for 980px phone viewport, got ${zoom}`);
});

test('isPhoneViewportWidth distinguishes phone widths cleanly', () => {
  assert.equal(isPhoneViewportWidth(360), true);
  assert.equal(isPhoneViewportWidth(412), true);
  assert.equal(isPhoneViewportWidth(640), false);
  assert.equal(isPhoneViewportWidth(1440), false);
});
