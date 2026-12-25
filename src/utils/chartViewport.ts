import type { Candle, Timeframe } from '../types/trading.ts';
import { getIntervalStepSeconds } from './marketFeed.ts';

export const MIN_VISIBLE_BARS = 14;
export const DEFAULT_VISIBLE_BARS = 56;
export const MAX_VISIBLE_BARS = 240;

export const TIMEFRAME_ZOOM_ORDER: Timeframe[] = ['1m', '2m', '5m', '10m', '15m', '30m', '1h', '2h', '4h', '1d'];

export interface ChartSliceRange {
  startIdx: number;
  endIdx: number;
  visibleCount: number;
  panOffset: number;
  maxPan: number;
  isAtLiveEdge: boolean;
}

export function computeChartSliceRange(
  totalCandles: number,
  visibleCount: number,
  panOffset: number
): ChartSliceRange {
  if (totalCandles <= 0) {
    return {
      startIdx: 0,
      endIdx: 0,
      visibleCount: 0,
      panOffset: 0,
      maxPan: 0,
      isAtLiveEdge: true,
    };
  }

  const minBars = Math.min(MIN_VISIBLE_BARS, totalCandles);
  const maxBars = Math.min(totalCandles, MAX_VISIBLE_BARS);
  const clampedVisible = Math.max(minBars, Math.min(maxBars, Math.round(visibleCount)));
  const maxPan = Math.max(0, totalCandles - clampedVisible);
  const clampedPan = Math.max(0, Math.min(maxPan, Math.round(panOffset)));
  const endIdx = totalCandles - clampedPan;
  const startIdx = Math.max(0, endIdx - clampedVisible);

  return {
    startIdx,
    endIdx,
    visibleCount: endIdx - startIdx,
    panOffset: clampedPan,
    maxPan,
    isAtLiveEdge: clampedPan === 0,
  };
}

export function stepTimeframeOnZoom(
  current: Timeframe,
  direction: 'in' | 'out'
): Timeframe | null {
  const idx = TIMEFRAME_ZOOM_ORDER.indexOf(current);
  if (idx === -1) return null;
  if (direction === 'out') {
    return idx < TIMEFRAME_ZOOM_ORDER.length - 1 ? TIMEFRAME_ZOOM_ORDER[idx + 1] : null;
  }
  return idx > 0 ? TIMEFRAME_ZOOM_ORDER[idx - 1] : null;
}

export function formatVisibleSpanLabel(
  visibleCandlesCount: number,
  timeframe: Timeframe
): string {
  const count = Math.max(1, visibleCandlesCount);
  const totalSeconds = count * getIntervalStepSeconds(timeframe);
  if (totalSeconds < 3600) {
    return `${Math.max(1, Math.round(totalSeconds / 60))}m`;
  }
  if (totalSeconds < 86400) {
    const hrs = totalSeconds / 3600;
    return `${hrs >= 10 ? Math.round(hrs) : hrs.toFixed(1).replace(/\.0$/, '')}H`;
  }
  const days = totalSeconds / 86400;
  return `${days >= 10 ? Math.round(days) : days.toFixed(1).replace(/\.0$/, '')}D`;
}
