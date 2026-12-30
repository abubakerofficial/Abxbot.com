import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendOtcWebhookLog,
  buildOtcWebhookPayload,
  DEFAULT_OTC_WEBHOOK_SETTINGS,
  isPrivateOrReservedIp,
  OTC_WEBHOOK_MAX_LOGS,
  validateWebhookUrl,
} from './otcWebhook.ts';

test('default OTC webhook settings start strictly OFF', () => {
  assert.equal(DEFAULT_OTC_WEBHOOK_SETTINGS.enabled, false);
  assert.equal(DEFAULT_OTC_WEBHOOK_SETTINGS.url, '');
});

test('validateWebhookUrl allows valid Railway/Render HTTPS URLs and blocks unsafe targets', () => {
  assert.equal(validateWebhookUrl('https://my-bot.up.railway.app/trade').valid, true);
  assert.equal(validateWebhookUrl('https://otc-demo.onrender.com/webhook').valid, true);
  assert.equal(validateWebhookUrl('http://my-bot.up.railway.app/trade').valid, false);
  assert.equal(validateWebhookUrl('https://localhost/trade').valid, false);
  assert.equal(validateWebhookUrl('https://127.0.0.1/trade').valid, false);
  assert.equal(validateWebhookUrl('https://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateWebhookUrl('https://192.168.1.5/trade').valid, false);
  assert.equal(validateWebhookUrl('https://user:pass@my-bot.up.railway.app/trade').valid, false);
  assert.equal(validateWebhookUrl('https://my-bot.up.railway.app:8443/trade').valid, false);
  assert.equal(validateWebhookUrl('javascript:alert(1)').valid, false);
});

test('isPrivateOrReservedIp blocks loopback, private, link-local, and metadata ranges', () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.4'), true);
  assert.equal(isPrivateOrReservedIp('172.16.5.2'), true);
  assert.equal(isPrivateOrReservedIp('192.168.0.1'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('34.117.59.81'), false);
});

test('buildOtcWebhookPayload outputs exact requested JSON format with PKT timestamp', () => {
  const callPayload = buildOtcWebhookPayload({
    pair: 'USD/PKR OTC',
    direction: 'UP',
    amount: 5,
    duration: '30s',
    confidence: 88.4,
    nowMs: Date.parse('2026-12-30T14:00:00Z'),
  });
  assert.deepEqual(callPayload, {
    source: 'AB_Bot',
    mode: 'QUOTEX_OTC_DEMO',
    pair: 'USD/PKR OTC',
    action: 'CALL',
    amount: 5,
    duration: '30s',
    confidence: 88,
    timestamp: '2026-12-30 19:00:00 PKT',
  });

  const putPayload = buildOtcWebhookPayload({
    pair: 'EUR/USD OTC',
    direction: 'DOWN',
    amount: 2,
    duration: '1m',
    confidence: 82,
    nowMs: Date.parse('2026-12-30T14:00:00Z'),
  });
  assert.equal(putPayload.action, 'PUT');
  assert.equal(putPayload.mode, 'QUOTEX_OTC_DEMO');
});

test('appendOtcWebhookLog caps history at last 5 entries newest first', () => {
  let logs = [] as ReturnType<typeof appendOtcWebhookLog>;
  for (let i = 1; i <= 7; i += 1) {
    logs = appendOtcWebhookLog(logs, {
      id: `log-${i}`,
      status: i % 2 === 0 ? 'Demo Triggered' : 'Error',
      pair: 'USD/PKR OTC',
      action: 'CALL',
      time: `07:00:0${i} PM PKT`,
    });
  }
  assert.equal(logs.length, OTC_WEBHOOK_MAX_LOGS);
  assert.equal(logs[0].id, 'log-7');
  assert.equal(logs[4].id, 'log-3');
});
