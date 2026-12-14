import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeResizedDimensions,
  extractBase64FromDataUrl,
  parseSafeJsonText,
} from './imagePrep';

test('computeResizedDimensions scales large iPhone 4032x3024 photo down to maxEdge preserving aspect ratio', () => {
  const res = computeResizedDimensions(4032, 3024, 1280);
  assert.equal(res.width, 1280);
  assert.equal(res.height, 960);
});

test('computeResizedDimensions preserves smaller images without upscaling', () => {
  const res = computeResizedDimensions(800, 600, 1280);
  assert.equal(res.width, 800);
  assert.equal(res.height, 600);
});

test('extractBase64FromDataUrl extracts clean payload', () => {
  assert.equal(extractBase64FromDataUrl('data:image/jpeg;base64,ABC123=='), 'ABC123==');
  assert.equal(extractBase64FromDataUrl('invalid'), '');
});

test('parseSafeJsonText handles HTML 413 Payload Too Large gracefully without SyntaxError', () => {
  const html = '<!DOCTYPE html><html><body><pre>PayloadTooLargeError: request entity too large</pre></body></html>';
  const result = parseSafeJsonText<{ error?: string }>(html, 413);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.error, /Image size exceeded/i);
  }
});

test('parseSafeJsonText parses valid JSON cleanly', () => {
  const result = parseSafeJsonText<{ signal: string }>('{"signal":"UP"}', 200);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.signal, 'UP');
  }
});

test('parseSafeJsonText explains HTTP 403 non-JSON responses clearly', () => {
  const result = parseSafeJsonText<{ error?: string }>('<html>403 Forbidden</html>', 403);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.error, /Gemini API key|Settings > Secrets/i);
  }
});
