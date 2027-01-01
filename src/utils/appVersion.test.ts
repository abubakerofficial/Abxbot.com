import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_UPDATE_SCOPE,
  APP_VERSION,
  doesUpdateApplyToKeyScope,
  formatUpdateScopeLabel,
  normalizeUpdateScope,
} from './appVersion.ts';
import { parseVersionPayload } from './autoUpdate.ts';
import { buildPreEntryAlertCopy } from './mobileAlerts.ts';

test('APP_VERSION is bumped and scope helpers route updates cleanly to OTC, FOREX, and ALL keys', () => {
  assert.equal(APP_VERSION, 'v0.5.18');
  assert.equal(APP_UPDATE_SCOPE, 'BOTH');

  assert.equal(doesUpdateApplyToKeyScope('BOTH', 'ALL'), true);
  assert.equal(doesUpdateApplyToKeyScope('BOTH', 'OTC'), true);
  assert.equal(doesUpdateApplyToKeyScope('BOTH', 'FOREX'), true);

  assert.equal(doesUpdateApplyToKeyScope('OTC', 'ALL'), true);
  assert.equal(doesUpdateApplyToKeyScope('OTC', 'OTC'), true);
  assert.equal(doesUpdateApplyToKeyScope('OTC', 'FOREX'), false);

  assert.equal(doesUpdateApplyToKeyScope('FOREX', 'ALL'), true);
  assert.equal(doesUpdateApplyToKeyScope('FOREX', 'FOREX'), true);
  assert.equal(doesUpdateApplyToKeyScope('FOREX', 'OTC'), false);

  assert.equal(normalizeUpdateScope('otc'), 'OTC');
  assert.equal(normalizeUpdateScope('FOREX'), 'FOREX');
  assert.equal(normalizeUpdateScope('unknown'), 'BOTH');

  assert.equal(formatUpdateScopeLabel('OTC', 'ur'), 'او ٹی سی اپ ڈیٹ');
  assert.equal(formatUpdateScopeLabel('FOREX', 'en'), 'FOREX UPDATE');
  assert.equal(formatUpdateScopeLabel('BOTH', 'en'), 'OTC + FOREX UPDATE');
});

test('parseVersionPayload preserves scoped update metadata when present', () => {
  const parsed = parseVersionPayload(
    JSON.stringify({
      buildId: 'v058-2026-12-30',
      version: 'v0.5.8',
      updateScope: 'OTC',
      noteEn: 'OTC patch',
      noteUr: 'او ٹی سی اپ ڈیٹ',
    })
  );
  assert.deepEqual(parsed, {
    buildId: 'v058-2026-12-30',
    builtAt: undefined,
    version: 'v0.5.8',
    updateScope: 'OTC',
    noteEn: 'OTC patch',
    noteUr: 'او ٹی سی اپ ڈیٹ',
  });
});

test('buildPreEntryAlertCopy creates clear 1-2s pre-entry copy for OTC and Forex in Urdu & English', () => {
  const otcUr = buildPreEntryAlertCopy({
    assetName: 'EUR/USD (OTC)',
    direction: 'UP',
    confidence: 81,
    secondsAway: 2,
    marketMode: 'otc',
    lang: 'ur',
  });
  assert.match(otcUr.title, /2s/);
  assert.match(otcUr.title, /OTC/);
  assert.match(otcUr.body, /81%/);

  const fxEn = buildPreEntryAlertCopy({
    assetName: 'XAU/USD (Gold)',
    direction: 'DOWN',
    confidence: 84,
    secondsAway: 1,
    marketMode: 'forex',
    lang: 'en',
    vipTier: 'GOLD',
  });
  assert.match(fxEn.title, /VIP/);
  assert.match(fxEn.title, /FOREX/);
  assert.match(fxEn.title, /~1s/);
  assert.match(fxEn.body, /DOWN \(SELL\)/);
});
