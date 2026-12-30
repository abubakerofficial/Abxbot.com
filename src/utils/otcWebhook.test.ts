import test from 'node:test';
import assert from 'node:assert/strict';
import otcTradeHandler from '../../api/otc-trade.ts';
import {
  appendOtcWebhookLog,
  buildOtcWebhookPayload,
  DEFAULT_OTC_WEBHOOK_SETTINGS,
  DEFAULT_OTC_WEBHOOK_URL,
  isPrivateOrReservedIp,
  OTC_WEBHOOK_MAX_LOGS,
  validateWebhookUrl,
} from './otcWebhook.ts';

function createMockRes() {
  let statusCode = 200;
  let jsonBody: unknown = null;
  const headers: Record<string, string> = {};
  return {
    get statusCode() {
      return statusCode;
    },
    get jsonBody() {
      return jsonBody;
    },
    get headers() {
      return headers;
    },
    setHeader(name: string, value: string) {
      headers[name] = value;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: unknown) {
      jsonBody = body;
    },
  };
}

test('default OTC webhook settings start strictly OFF and point to /api/otc_trade', () => {
  assert.equal(DEFAULT_OTC_WEBHOOK_SETTINGS.enabled, false);
  assert.equal(DEFAULT_OTC_WEBHOOK_SETTINGS.url, DEFAULT_OTC_WEBHOOK_URL);
  assert.equal(DEFAULT_OTC_WEBHOOK_URL, '/api/otc_trade');
});

test('validateWebhookUrl allows built-in /api/otc_trade, /api/otc-trade, and valid HTTPS URLs while blocking unsafe targets', () => {
  assert.equal(validateWebhookUrl('/api/otc_trade').valid, true);
  assert.equal(validateWebhookUrl('/api/otc_trade').normalized, '/api/otc_trade');
  assert.equal(validateWebhookUrl('/api/otc-trade').valid, true);
  assert.equal(validateWebhookUrl('/api/otc-trade').normalized, '/api/otc-trade');
  assert.equal(validateWebhookUrl('https://my-bot.up.railway.app/trade').valid, true);
  assert.equal(validateWebhookUrl('https://otc-demo.onrender.com/webhook').valid, true);
  assert.equal(validateWebhookUrl('http://my-bot.up.railway.app/trade').valid, false);
  assert.equal(validateWebhookUrl('/api/other-route').valid, false);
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

test('/api/otc-trade handles PING, demo signal, bad payloads, and optional API_SECRET_KEY', async () => {
  const prevSecret = process.env.API_SECRET_KEY;
  try {
    delete process.env.API_SECRET_KEY;

    // GET -> 405
    const resGet = createMockRes();
    await otcTradeHandler({ method: 'GET' }, resGet);
    assert.equal(resGet.statusCode, 405);

    // PING -> 200
    const resPing = createMockRes();
    await otcTradeHandler({ method: 'POST', body: { type: 'PING' } }, resPing);
    assert.equal(resPing.statusCode, 200);
    assert.deepEqual(resPing.jsonBody, {
      status: 'connected',
      message: 'Vercel OTC Backend is Live',
    });

    // Valid demo signal -> 200
    const resSig = createMockRes();
    await otcTradeHandler(
      {
        method: 'POST',
        body: {
          source: 'AB_Bot',
          mode: 'QUOTEX_OTC_DEMO',
          pair: 'USD/PKR OTC',
          action: 'CALL',
          amount: 5,
          duration: '1m',
          confidence: 89,
          timestamp: '2026-12-30 19:00:00 PKT',
        },
      },
      resSig
    );
    assert.equal(resSig.statusCode, 200);
    assert.equal((resSig.jsonBody as { status: string }).status, 'demo_received');
    assert.equal((resSig.jsonBody as { pair: string }).pair, 'USD/PKR OTC');
    assert.equal((resSig.jsonBody as { action: string }).action, 'CALL');

    // Invalid payload -> 400
    const resBad = createMockRes();
    await otcTradeHandler({ method: 'POST', body: { foo: 'bar' } }, resBad);
    assert.equal(resBad.statusCode, 400);

    // Optional API_SECRET_KEY enforcement
    process.env.API_SECRET_KEY = 'demo-secret-123';
    const resNoKey = createMockRes();
    await otcTradeHandler({ method: 'POST', body: { type: 'PING' }, headers: {} }, resNoKey);
    assert.equal(resNoKey.statusCode, 401);

    const resBadKey = createMockRes();
    await otcTradeHandler(
      { method: 'POST', body: { type: 'PING' }, headers: { 'x-api-key': 'wrong' } },
      resBadKey
    );
    assert.equal(resBadKey.statusCode, 401);

    const resGoodKey = createMockRes();
    await otcTradeHandler(
      { method: 'POST', body: { type: 'PING' }, headers: { 'X-API-Key': 'demo-secret-123' } },
      resGoodKey
    );
    assert.equal(resGoodKey.statusCode, 200);
    assert.deepEqual(resGoodKey.jsonBody, {
      status: 'connected',
      message: 'Vercel OTC Backend is Live',
    });
  } finally {
    if (prevSecret === undefined) delete process.env.API_SECRET_KEY;
    else process.env.API_SECRET_KEY = prevSecret;
  }
});
