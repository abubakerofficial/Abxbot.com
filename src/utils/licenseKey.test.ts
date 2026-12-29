import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCustomDuration,
  buildShareableKeyLink,
  formatRemainingDuration,
  generateDeviceId,
  generateLicenseKeyCode,
  hashLicenseKey,
  isAdminPanelAllowedHost,
  isAdminPathRequested,
  isAdminRouteAllowedHost,
  isValidLicenseKeyFormat,
  LICENSE_DURATION_PRESETS,
  normalizeAccessScope,
  normalizeLicenseKey,
  readLicenseKeyFromUrl,
  resolveEffectiveStatus,
} from './licenseKey.ts';

test('duration presets cover 1h, 12h, 24h, 7d, 15d, 30d accurately', () => {
  const ids = LICENSE_DURATION_PRESETS.map((p) => p.id);
  assert.deepEqual(ids, ['1h', '12h', '24h', '7d', '15d', '30d']);
  assert.equal(LICENSE_DURATION_PRESETS.find((p) => p.id === '1h')?.durationMs, 3_600_000);
  assert.equal(LICENSE_DURATION_PRESETS.find((p) => p.id === '12h')?.durationMs, 43_200_000);
  assert.equal(LICENSE_DURATION_PRESETS.find((p) => p.id === '24h')?.durationMs, 86_400_000);
  assert.equal(LICENSE_DURATION_PRESETS.find((p) => p.id === '7d')?.durationMs, 604_800_000);
  assert.equal(LICENSE_DURATION_PRESETS.find((p) => p.id === '15d')?.durationMs, 1_296_000_000);
  assert.equal(LICENSE_DURATION_PRESETS.find((p) => p.id === '30d')?.durationMs, 2_592_000_000);
});

test('generateLicenseKeyCode produces valid normalized high-entropy format', () => {
  const code = generateLicenseKeyCode();
  assert.equal(isValidLicenseKeyFormat(code), true);
  assert.equal(normalizeLicenseKey(`  ${code.toLowerCase()}  `), code);
  const code2 = generateLicenseKeyCode();
  assert.notEqual(code, code2);
});

test('hashLicenseKey returns deterministic 64-char hex digest regardless of case/spacing', async () => {
  const code = 'AB-2345-ABCD-EFGH-JKLM';
  const h1 = await hashLicenseKey(code);
  const h2 = await hashLicenseKey(`  ${code.toLowerCase()} `);
  assert.equal(h1.length, 64);
  assert.match(h1, /^[a-f0-9]{64}$/);
  assert.equal(h1, h2);
});

test('buildCustomDuration enforces valid bounds', () => {
  assert.deepEqual(buildCustomDuration(6, 'hours'), {
    durationMs: 6 * 3_600_000,
    durationLabel: '6h',
  });
  assert.deepEqual(buildCustomDuration(3, 'days'), {
    durationMs: 3 * 86_400_000,
    durationLabel: '3d',
  });
  assert.equal(buildCustomDuration(0, 'hours'), null);
  assert.equal(buildCustomDuration(999, 'days'), null);
});

test('resolveEffectiveStatus locks out active keys at exact expiration and preserves revoked', () => {
  const now = 1_700_000_000_000;
  assert.equal(resolveEffectiveStatus('UNUSED', null, now), 'UNUSED');
  assert.equal(resolveEffectiveStatus('ACTIVE', now + 1000, now), 'ACTIVE');
  assert.equal(resolveEffectiveStatus('ACTIVE', now, now), 'EXPIRED');
  assert.equal(resolveEffectiveStatus('ACTIVE', now - 10, now), 'EXPIRED');
  assert.equal(resolveEffectiveStatus('REVOKED', now + 100_000, now), 'REVOKED');
});

test('formatRemainingDuration renders clean countdowns in EN and UR', () => {
  assert.equal(formatRemainingDuration(0, 'en'), 'EXPIRED');
  assert.equal(formatRemainingDuration(0, 'ur'), 'ختم ہو گیا');
  assert.equal(formatRemainingDuration(3_661_000, 'en'), '01:01:01');
  assert.equal(formatRemainingDuration(2 * 86_400_000 + 3 * 3_600_000 + 5 * 60_000, 'en'), '2d 3h 05m');
});

test('shareable link round-trips license key safely and ignores malformed URLs', () => {
  const code = generateLicenseKeyCode();
  const link = buildShareableKeyLink('https://example.com/?mode=forex', code);
  const parsed = new URL(link);
  assert.equal(readLicenseKeyFromUrl(parsed.search), code);
  assert.equal(readLicenseKeyFromUrl('?key=NOT-VALID'), null);
});

test('generateDeviceId produces valid unique device identifier', () => {
  const d1 = generateDeviceId();
  const d2 = generateDeviceId();
  assert.match(d1, /^[a-zA-Z0-9_-]{8,64}$/);
  assert.notEqual(d1, d2);
});

test('isAdminPanelAllowedHost restricts Admin UI buttons strictly to Google Preview / local dev', () => {
  assert.equal(isAdminPanelAllowedHost('localhost'), true);
  assert.equal(isAdminPanelAllowedHost('127.0.0.1'), true);
  assert.equal(
    isAdminPanelAllowedHost('ais-dev-5vgagz3qowq5rbjttu5q7u-351990971577.asia-east1.run.app'),
    true
  );
  assert.equal(
    isAdminPanelAllowedHost('ais-pre-5vgagz3qowq5rbjttu5q7u-351990971577.asia-east1.run.app'),
    false
  );
  assert.equal(isAdminPanelAllowedHost('abxbot-com.vercel.app'), false);
  assert.equal(isAdminPanelAllowedHost('evil.example.com'), false);
});

test('isAdminRouteAllowedHost allows direct /admin route on valid hosts while hiding buttons on public domains', () => {
  assert.equal(isAdminRouteAllowedHost('abxbot-com.vercel.app'), true);
  assert.equal(isAdminRouteAllowedHost('www.abxbot-com.vercel.app'), true);
  assert.equal(isAdminRouteAllowedHost('localhost'), true);
  assert.equal(isAdminRouteAllowedHost('ais-pre-example.run.app'), true);
  assert.equal(isAdminRouteAllowedHost(''), false);
  assert.equal(isAdminPathRequested('/admin', '', ''), true);
  assert.equal(isAdminPathRequested('/admin/', '', ''), true);
  assert.equal(isAdminPathRequested('/', '#admin', ''), true);
  assert.equal(isAdminPathRequested('/', '', '?admin=1'), true);
  assert.equal(isAdminPathRequested('/', '', ''), false);
});

test('normalizeAccessScope preserves ALL/OTC/FOREX and defaults legacy keys to ALL', () => {
  assert.equal(normalizeAccessScope('OTC'), 'OTC');
  assert.equal(normalizeAccessScope('FOREX'), 'FOREX');
  assert.equal(normalizeAccessScope('ALL'), 'ALL');
  assert.equal(normalizeAccessScope(undefined), 'ALL');
  assert.equal(normalizeAccessScope('INVALID'), 'ALL');
});
