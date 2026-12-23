import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_UPDATE_LOOP_COOLDOWN_MS,
  buildCacheBustUrl,
  canCheckForUpdate,
  evaluateAutoUpdateAction,
  isReloadGuardActive,
  parseReloadGuard,
  parseVersionPayload,
  shouldClearReloadGuard,
  stripCacheBustParam,
} from './autoUpdate';

test('evaluateAutoUpdateAction returns none when build IDs match or are missing', () => {
  assert.equal(
    evaluateAutoUpdateAction({
      localBuildId: '2026-12-22T10:00:00.000Z',
      remoteBuildId: '2026-12-22T10:00:00.000Z',
      lastReloadedBuildId: null,
      isTradeActive: false,
    }),
    'none'
  );
  assert.equal(
    evaluateAutoUpdateAction({
      localBuildId: '',
      remoteBuildId: '2026-12-22T11:00:00.000Z',
      lastReloadedBuildId: null,
      isTradeActive: false,
    }),
    'none'
  );
  assert.equal(
    evaluateAutoUpdateAction({
      localBuildId: '2026-12-22T10:00:00.000Z',
      remoteBuildId: '',
      lastReloadedBuildId: null,
      isTradeActive: false,
    }),
    'none'
  );
});

test('evaluateAutoUpdateAction auto-reloads immediately when idle on a new deploy', () => {
  assert.equal(
    evaluateAutoUpdateAction({
      localBuildId: '2026-12-22T10:00:00.000Z',
      remoteBuildId: '2026-12-22T12:00:00.000Z',
      lastReloadedBuildId: null,
      isTradeActive: false,
    }),
    'auto_reload'
  );
});

test('evaluateAutoUpdateAction defers reload during an active trade', () => {
  assert.equal(
    evaluateAutoUpdateAction({
      localBuildId: '2026-12-22T10:00:00.000Z',
      remoteBuildId: '2026-12-22T12:00:00.000Z',
      lastReloadedBuildId: null,
      isTradeActive: true,
    }),
    'notify_defer'
  );
});

test('evaluateAutoUpdateAction prevents infinite reload loop for the same remote build', () => {
  assert.equal(
    evaluateAutoUpdateAction({
      localBuildId: '2026-12-22T10:00:00.000Z',
      remoteBuildId: '2026-12-22T12:00:00.000Z',
      lastReloadedBuildId: '2026-12-22T12:00:00.000Z',
      isTradeActive: false,
    }),
    'none'
  );
  // A newer third build should trigger again
  assert.equal(
    evaluateAutoUpdateAction({
      localBuildId: '2026-12-22T10:00:00.000Z',
      remoteBuildId: '2026-12-22T13:00:00.000Z',
      lastReloadedBuildId: '2026-12-22T12:00:00.000Z',
      isTradeActive: false,
    }),
    'auto_reload'
  );
});

test('canCheckForUpdate skips backgrounded, offline, and throttled checks', () => {
  assert.equal(
    canCheckForUpdate({
      isVisible: false,
      isOnline: true,
      lastCheckedAt: 0,
      nowMs: 20_000,
    }),
    false
  );
  assert.equal(
    canCheckForUpdate({
      isVisible: true,
      isOnline: false,
      lastCheckedAt: 0,
      nowMs: 20_000,
    }),
    false
  );
  assert.equal(
    canCheckForUpdate({
      isVisible: true,
      isOnline: true,
      lastCheckedAt: 15_000,
      nowMs: 20_000,
      minIntervalMs: 10_000,
    }),
    false
  );
  assert.equal(
    canCheckForUpdate({
      isVisible: true,
      isOnline: true,
      lastCheckedAt: 5_000,
      nowMs: 20_000,
      minIntervalMs: 10_000,
    }),
    true
  );
});

test('parseVersionPayload validates JSON and ignores HTML SPA fallbacks', () => {
  assert.equal(parseVersionPayload('<!doctype html><html></html>'), null);
  assert.equal(parseVersionPayload('{"buildId":""}'), null);
  assert.equal(parseVersionPayload('{bad json'), null);
  assert.deepEqual(
    parseVersionPayload('{"buildId":"2026-12-22T14:00:00Z","builtAt":"2026-12-22T14:00:00Z"}'),
    { buildId: '2026-12-22T14:00:00Z', builtAt: '2026-12-22T14:00:00Z' }
  );
});

test('buildCacheBustUrl and stripCacheBustParam handle query params cleanly', () => {
  const busted = buildCacheBustUrl('https://abbot.vercel.app/?symbol=EURUSD', 'abc1234-2026-12-23T14:00:00Z');
  assert.match(busted, /\?symbol=EURUSD&_abv=[a-zA-Z0-9_-]+$/);
  assert.equal(stripCacheBustParam(busted), '/?symbol=EURUSD');
  assert.equal(stripCacheBustParam('https://abbot.vercel.app/?symbol=EURUSD'), null);
});

test('shouldClearReloadGuard clears guard once local build matches target build', () => {
  assert.equal(shouldClearReloadGuard('abc-123', 'abc-123'), true);
  assert.equal(shouldClearReloadGuard('abc-123', 'def-456'), false);
  assert.equal(shouldClearReloadGuard('abc-123', null), false);
});

test('parseReloadGuard and isReloadGuardActive enforce cooldown loop breaker', () => {
  const now = 1_000_000;
  assert.deepEqual(parseReloadGuard('legacy-build'), { buildId: 'legacy-build', ts: 0 });
  const entry = parseReloadGuard(JSON.stringify({ buildId: 'build-v2', ts: now - 15_000 }));
  assert.deepEqual(entry, { buildId: 'build-v2', ts: now - 15_000 });
  // Same build is always blocked
  assert.equal(isReloadGuardActive(entry, 'build-v2', now), true);
  // Different build within cooldown is blocked to prevent rapid spinner loops
  assert.equal(isReloadGuardActive(entry, 'build-v3', now), true);
  // Different build after cooldown expires is allowed
  assert.equal(
    isReloadGuardActive(entry, 'build-v3', now + AUTO_UPDATE_LOOP_COOLDOWN_MS + 1_000),
    false
  );
});
