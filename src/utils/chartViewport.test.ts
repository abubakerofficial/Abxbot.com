import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeChartSliceRange,
  formatVisibleSpanLabel,
  stepTimeframeOnZoom,
} from './chartViewport';

test('computeChartSliceRange clamps zoom visibleCount and horizontal panOffset cleanly', () => {
  const defaultLive = computeChartSliceRange(220, 56, 0);
  assert.equal(defaultLive.startIdx, 164);
  assert.equal(defaultLive.endIdx, 220);
  assert.equal(defaultLive.visibleCount, 56);
  assert.equal(defaultLive.isAtLiveEdge, true);

  const zoomedInMin = computeChartSliceRange(220, 4, 0);
  assert.equal(zoomedInMin.visibleCount, 14);
  assert.equal(zoomedInMin.startIdx, 206);

  const zoomedOutMax = computeChartSliceRange(220, 500, 0);
  assert.equal(zoomedOutMax.visibleCount, 220);
  assert.equal(zoomedOutMax.startIdx, 0);
  assert.equal(zoomedOutMax.maxPan, 0);

  const pannedLeft = computeChartSliceRange(220, 50, 999);
  assert.equal(pannedLeft.panOffset, 170);
  assert.equal(pannedLeft.startIdx, 0);
  assert.equal(pannedLeft.endIdx, 50);
  assert.equal(pannedLeft.isAtLiveEdge, false);
});

test('stepTimeframeOnZoom steps cleanly between 1m, 1h, 4h, and 1d charts and formats spans', () => {
  assert.equal(stepTimeframeOnZoom('1m', 'out'), '2m');
  assert.equal(stepTimeframeOnZoom('15m', 'out'), '30m');
  assert.equal(stepTimeframeOnZoom('30m', 'out'), '1h');
  assert.equal(stepTimeframeOnZoom('1h', 'out'), '4h');
  assert.equal(stepTimeframeOnZoom('4h', 'out'), '1d');
  assert.equal(stepTimeframeOnZoom('1d', 'out'), null);
  assert.equal(stepTimeframeOnZoom('1d', 'in'), '4h');
  assert.equal(stepTimeframeOnZoom('4h', 'in'), '1h');
  assert.equal(stepTimeframeOnZoom('1m', 'in'), null);

  assert.equal(formatVisibleSpanLabel(45, '1m'), '45m');
  assert.equal(formatVisibleSpanLabel(12, '1h'), '12H');
  assert.equal(formatVisibleSpanLabel(24, '1h'), '1D');
  assert.equal(formatVisibleSpanLabel(6, '4h'), '1D');
  assert.equal(formatVisibleSpanLabel(90, '1d'), '90D');
});
