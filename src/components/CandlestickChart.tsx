import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Maximize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import type { AssetPair, Candle, MarketSessionStatus, Timeframe, TradeRecord } from '../types/trading';
import {
  computeChartSliceRange,
  DEFAULT_VISIBLE_BARS,
  formatVisibleSpanLabel,
  MAX_VISIBLE_BARS,
  MIN_VISIBLE_BARS,
  stepTimeframeOnZoom,
} from '../utils/chartViewport';
import { formatFeedBadgeInfo, type FeedSourceType } from '../utils/exnessBridge';
import type { ChartBlueprint } from '../utils/chartBlueprint';
import type { SmartMoneyTrapReport } from '../utils/smartMoneyTrapEngine';
import type { IctSmcSuiteReport } from '../utils/ictSmcSuiteEngine';
import type { SamSeidenReport } from '../utils/samSeidenZoneEngine';
import { calculateBollingerBands, calculateEMA, formatPrice, formatSignedCurrency } from '../utils/indicators';
import { getIntervalStepSeconds } from '../utils/marketFeed';

export interface LiveQuoteSnapshot {
  symbol: string;
  price: number;
  bid?: number;
  ask?: number;
  timeMs: number;
  feedSource?: FeedSourceType;
  exnessSymbol?: string | null;
  spreadPips?: number | null;
  latencyMs?: number | null;
}

export interface ChartFeedTelemetry {
  feedSource?: FeedSourceType | string;
  exnessSymbol?: string | null;
  bid?: number | null;
  ask?: number | null;
  spreadPips?: number | null;
  latencyMs?: number | null;
}

export interface CandlestickChartHandle {
  /** Ultra-low-latency direct tick injection without triggering React re-renders. */
  update: (tick: LiveQuoteSnapshot) => void;
}

/**
 * Formats an epoch timestamp strictly in PKT (UTC+5) 12-hour AM/PM format
 * so the chart X-axis matches Exness & the TopBotBar identically on every device.
 */
export function formatPktChartTime(
  epochMs: number,
  timeframe: Timeframe,
  includeDate = false
): string {
  const shifted = new Date(epochMs + 5 * 3600 * 1000);
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const h24 = shifted.getUTCHours();
  const mins = String(shifted.getUTCMinutes()).padStart(2, '0');
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;

  if (timeframe === '1d') return `${dd}/${mm}`;
  if (includeDate) return `${dd}/${mm} ${h12}:${mins} ${ampm}`;
  if (timeframe === '1h' || timeframe === '2h' || timeframe === '4h') return `${dd}/${mm} ${h12}${ampm}`;
  return `${h12}:${mins} ${ampm}`;
}

export interface ChartKeyLevels {
  pdh?: number;
  pdl?: number;
  high2d?: number;
  low2d?: number;
}

interface CandlestickChartProps {
  candles: Candle[];
  asset: AssetPair;
  timeframe?: Timeframe;
  onSelectTimeframe?: (tf: Timeframe) => void;
  trades: TradeRecord[];
  showEMA: boolean;
  showBollinger: boolean;
  nowMs: number;
  liveQuoteRef?: React.RefObject<LiveQuoteSnapshot | null>;
  marketStatus?: MarketSessionStatus;
  keyLevels?: ChartKeyLevels | null;
  feedTelemetry?: ChartFeedTelemetry | null;
  blueprint?: ChartBlueprint | null;
  showMT5Map?: boolean;
  hideMacroTimeframeButtons?: boolean;
  endingWallPrice?: number | null;
  holdLabel?: string | null;
  endingPointTrap?: boolean;
  smartMoneyTrap?: SmartMoneyTrapReport | null;
  ictSuite?: IctSmcSuiteReport | null;
  samSeiden?: SamSeidenReport | null;
}

export const CandlestickChart = forwardRef<CandlestickChartHandle, CandlestickChartProps>(({
  candles,
  asset,
  timeframe = '1m',
  onSelectTimeframe,
  trades,
  showEMA,
  showBollinger,
  nowMs,
  liveQuoteRef,
  marketStatus,
  keyLevels,
  feedTelemetry,
  blueprint,
  showMT5Map = true,
  hideMacroTimeframeButtons = false,
  endingWallPrice = null,
  holdLabel = null,
  endingPointTrap = false,
  smartMoneyTrap = null,
  ictSuite = null,
  samSeiden = null,
}, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imperativeQuoteRef = useRef<LiveQuoteSnapshot | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      update: (tick: LiveQuoteSnapshot) => {
        imperativeQuoteRef.current = tick;
        if (liveQuoteRef && 'current' in liveQuoteRef) {
          (liveQuoteRef as React.MutableRefObject<LiveQuoteSnapshot | null>).current = tick;
        }
      },
    }),
    [liveQuoteRef]
  );
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverY, setHoverY] = useState<number | null>(null);
  const [size, setSize] = useState({ width: 800, height: 420 });
  const [visibleCount, setVisibleCount] = useState<number>(DEFAULT_VISIBLE_BARS);
  const [panOffset, setPanOffset] = useState<number>(0);
  const [isDragging, setIsDragging] = useState(false);

  const visibleCountRef = useRef<number>(visibleCount);
  visibleCountRef.current = visibleCount;
  const panOffsetRef = useRef<number>(panOffset);
  panOffsetRef.current = panOffset;
  const lastTfEscalationRef = useRef<number>(0);

  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startPan: number;
  }>({ active: false, startX: 0, startPan: 0 });

  const pinchStateRef = useRef<{
    active: boolean;
    startDist: number;
    startVisibleCount: number;
  }>({ active: false, startDist: 0, startVisibleCount: DEFAULT_VISIBLE_BARS });

  // Reset pan back to live edge when switching symbol or timeframe
  useEffect(() => {
    setPanOffset(0);
    setVisibleCount(DEFAULT_VISIBLE_BARS);
  }, [asset.symbol, timeframe]);

  // Precompute indicator curves across all loaded candles (only when candles array updates, never inside rAF)
  const indicatorCache = useMemo(() => {
    if (candles.length === 0) {
      return {
        ema9Base: [] as number[],
        ema21Base: [] as number[],
        ema50Base: [] as number[],
        vwapBase: [] as number[],
        bbUpperBase: [] as number[],
        bbLowerBase: [] as number[],
      };
    }
    const allCloses = candles.map((c) => c.close);
    const ema9Base = calculateEMA(allCloses, 9);
    const ema21Base = calculateEMA(allCloses, 21);
    const ema50Base = calculateEMA(allCloses, 50);
    const vwapBase: number[] = new Array(candles.length);
    let cumPv = 0;
    let cumVol = 0;
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const typical = (c.high + c.low + c.close) / 3;
      const vol = Math.max(0.0001, c.volume > 0 ? c.volume : 1);
      cumPv += typical * vol;
      cumVol += vol;
      vwapBase[i] = cumPv / cumVol;
    }
    const bbUpperBase: number[] = new Array(candles.length);
    const bbLowerBase: number[] = new Array(candles.length);
    for (let i = 0; i < candles.length; i++) {
      const slice = allCloses.slice(Math.max(0, i - 19), i + 1);
      const bb = calculateBollingerBands(slice, 20, 2);
      bbUpperBase[i] = bb.upper;
      bbLowerBase[i] = bb.lower;
    }
    return { ema9Base, ema21Base, ema50Base, vwapBase, bbUpperBase, bbLowerBase };
  }, [candles]);

  const sliceRange = useMemo(
    () => computeChartSliceRange(candles.length, visibleCount, panOffset),
    [candles.length, visibleCount, panOffset]
  );

  const latestPropsRef = useRef({
    candles,
    asset,
    timeframe,
    trades,
    showEMA,
    showBollinger,
    hoverIdx,
    hoverY,
    size,
    nowMs,
    indicatorCache,
    sliceRange,
    marketStatus,
    keyLevels,
    blueprint,
    showMT5Map,
    endingWallPrice,
    holdLabel,
    endingPointTrap,
    smartMoneyTrap,
    ictSuite,
    samSeiden,
  });
  latestPropsRef.current = {
    candles,
    asset,
    timeframe,
    trades,
    showEMA,
    showBollinger,
    hoverIdx,
    hoverY,
    size,
    nowMs,
    indicatorCache,
    sliceRange,
    marketStatus,
    keyLevels,
    blueprint,
    showMT5Map,
    endingWallPrice,
    holdLabel,
    endingPointTrap,
    smartMoneyTrap,
    ictSuite,
    samSeiden,
  };

  const smoothedPriceRef = useRef<{ symbol: string; price: number }>({
    symbol: asset.symbol,
    price: candles[candles.length - 1]?.close ?? asset.basePrice,
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const applyZoomFactor = useCallback(
    (factor: number, allowTimeframeStep = true) => {
      const total = latestPropsRef.current.candles.length;
      const maxAllowed = Math.max(MIN_VISIBLE_BARS, Math.min(total || MAX_VISIBLE_BARS, MAX_VISIBLE_BARS));
      const minAllowed = Math.min(MIN_VISIBLE_BARS, maxAllowed);
      const curr = visibleCountRef.current;
      const next = Math.round(curr * factor);

      // Step timeframe naturally if zooming past boundary (1m -> 2m -> 5m -> 15m -> 1h -> 1d)
      if (allowTimeframeStep && onSelectTimeframe) {
        const now = Date.now();
        if (now - lastTfEscalationRef.current > 450) {
          if (factor > 1.05 && curr >= maxAllowed - 2) {
            const upTf = stepTimeframeOnZoom(latestPropsRef.current.timeframe, 'out');
            if (upTf) {
              lastTfEscalationRef.current = now;
              onSelectTimeframe(upTf);
              setVisibleCount(Math.min(72, maxAllowed));
              setPanOffset(0);
              return;
            }
          } else if (factor < 0.95 && curr <= minAllowed + 1) {
            const downTf = stepTimeframeOnZoom(latestPropsRef.current.timeframe, 'in');
            if (downTf) {
              lastTfEscalationRef.current = now;
              onSelectTimeframe(downTf);
              setVisibleCount(Math.min(56, maxAllowed));
              setPanOffset(0);
              return;
            }
          }
        }
      }

      const clamped = Math.max(minAllowed, Math.min(maxAllowed, next));
      setVisibleCount(clamped);
      setPanOffset((prev) => Math.max(0, Math.min(Math.max(0, total - clamped), prev)));
    },
    [onSelectTimeframe]
  );

  // Direct mouse-wheel zoom smoothly over the chart canvas (never jumps the page up!); Shift+Wheel or trackpad horizontal pans candles
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      const wantHorizontalPan =
        e.shiftKey || (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 4);
      if (wantHorizontalPan) {
        e.preventDefault();
        e.stopPropagation();
        const rawDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        const barDelta = rawDelta > 0 ? -3 : 3;
        const maxPan = Math.max(
          0,
          latestPropsRef.current.candles.length - visibleCountRef.current
        );
        setPanOffset((prev) => Math.max(0, Math.min(maxPan, prev + barDelta)));
        return;
      }
      if (Math.abs(e.deltaY) < 2) return;
      e.preventDefault();
      e.stopPropagation();
      const zoomFactor = e.deltaY > 0 ? 1.14 : 0.88;
      applyZoomFactor(zoomFactor, false);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [applyZoomFactor]);

  useEffect(() => {
    let rafId = 0;
    let disposed = false;
    let lastDrawAt = 0;
    let lastDirtySig = '';

    const drawFrame = (frameTs: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(drawFrame);

      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }

      const peek = latestPropsRef.current;
      const peekCandles = peek.candles;
      const peekLast = peekCandles[peekCandles.length - 1];
      const peekImp = imperativeQuoteRef.current;
      const peekProp = liveQuoteRef?.current;
      const peekLive =
        peekImp && (!peekProp || peekImp.timeMs >= peekProp.timeMs) ? peekImp : peekProp;
      const peekPrice =
        peekLive && peekLive.symbol === peek.asset.symbol && peekLive.price > 0
          ? peekLive.price
          : peekLast?.close ?? 0;
      const peekSec = Math.floor(Math.max(peek.nowMs, Date.now()) / 1000);
      const dirtySig = [
        peek.asset.symbol,
        peek.timeframe,
        peekCandles.length,
        peekLast?.time ?? 0,
        peekLast?.close ?? 0,
        peekPrice,
        peekLive?.bid ?? 0,
        peekLive?.ask ?? 0,
        peekSec,
        peek.hoverIdx ?? -1,
        peek.hoverY ?? -1,
        peek.size.width,
        peek.size.height,
        peek.sliceRange.startIdx,
        peek.sliceRange.endIdx,
        peek.showEMA ? 1 : 0,
        peek.showBollinger ? 1 : 0,
        peek.showMT5Map ? 1 : 0,
        peek.trades.length,
        peek.blueprint?.plan.entryPrice ?? 0,
      ].join('|');

      const stateChanged = dirtySig !== lastDirtySig;
      const isMobileLike =
        typeof window !== 'undefined' &&
        (window.innerWidth < 1024 || Boolean(window.matchMedia?.('(pointer: coarse)').matches));
      // Instant draw on any real tick/interaction; calm ~8fps idle pulse redraw to keep PC & mobile buttery smooth
      const minIntervalMs = stateChanged ? (isMobileLike ? 24 : 15) : isMobileLike ? 180 : 125;
      if (frameTs - lastDrawAt < minIntervalMs) {
        return;
      }
      lastDrawAt = frameTs;
      lastDirtySig = dirtySig;

      const {
        candles: baseCandles,
        asset: currAsset,
        timeframe: currTf,
        trades: currTrades,
        showEMA: drawEma,
        showBollinger: drawBb,
        hoverIdx: currHoverIdx,
        hoverY: currHoverY,
        size: currSize,
        nowMs: propNowMs,
        indicatorCache: cachedInd,
        sliceRange: currSlice,
        marketStatus: currMarketStatus,
        keyLevels: currKeyLevels,
        blueprint: currBlueprint,
        showMT5Map: drawMT5Map,
        endingWallPrice: currEndingWall,
        holdLabel: currHoldLabel,
        endingPointTrap: currEndingTrap,
        smartMoneyTrap: currSmartMoneyTrap,
        ictSuite: currIctSuite,
        samSeiden: currSamSeiden,
      } = latestPropsRef.current;

      const canvas = canvasRef.current;
      if (canvas && baseCandles.length > 0) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const width = currSize.width;
        const height = currSize.height;
        const targetW = Math.floor(width * dpr);
        const targetH = Math.floor(height * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
          canvas.style.width = `${width}px`;
          canvas.style.height = `${height}px`;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          const rawLast = baseCandles[baseCandles.length - 1];
          const impSnap = imperativeQuoteRef.current;
          const propSnap = liveQuoteRef?.current;
          const liveSnap =
            impSnap && (!propSnap || impSnap.timeMs >= propSnap.timeMs) ? impSnap : propSnap;
          const targetPrice =
            liveSnap && liveSnap.symbol === currAsset.symbol && liveSnap.price > 0
              ? liveSnap.price
              : rawLast.close;

          if (smoothedPriceRef.current.symbol !== currAsset.symbol) {
            smoothedPriceRef.current = { symbol: currAsset.symbol, price: targetPrice };
          } else {
            // Zero artificial lag: snap immediately to latest live tick/WebSocket price
            smoothedPriceRef.current.price = targetPrice;
          }

          const displayPrice = smoothedPriceRef.current.price;
          const lastBaseIdx = baseCandles.length - 1;
          const liveLastCandle =
            displayPrice > 0
              ? {
                  ...rawLast,
                  close: displayPrice,
                  high: Math.max(rawLast.high, displayPrice),
                  low: Math.min(rawLast.low, displayPrice),
                }
              : rawLast;

          const effectiveNowMs = Math.max(propNowMs, Date.now());

          // Authentic MT5 / Exness Pro Terminal obsidian background
          ctx.clearRect(0, 0, width, height);
          ctx.fillStyle = '#060A0F';
          ctx.fillRect(0, 0, width, height);

          const padLeft = width < 480 ? 6 : 14;
          const padRight = width < 480 ? 68 : 82;
          const padTop = width < 640 ? 52 : 38;
          const padBottom = width < 480 ? 22 : 26;
          const chartW = Math.max(100, width - padLeft - padRight);
          const chartH = Math.max(120, height - padTop - padBottom);
          const priceAreaH = chartH * 0.82;
          const volAreaTop = padTop + priceAreaH + 8;
          const volAreaH = chartH - priceAreaH - 8;

          const startIdx = Math.max(0, Math.min(lastBaseIdx, currSlice.startIdx));
          const endIdx = Math.max(startIdx + 1, Math.min(baseCandles.length, currSlice.endIdx));
          const visibleCandles = baseCandles.slice(startIdx, endIdx);
          if (endIdx === baseCandles.length && visibleCandles.length > 0) {
            visibleCandles[visibleCandles.length - 1] = liveLastCandle;
          }
          const offset = startIdx;

          const ema9All = cachedInd.ema9Base;
          const ema21All = cachedInd.ema21Base;
          const ema50All = cachedInd.ema50Base;
          const vwapAll = cachedInd.vwapBase;
          const bbUpperAll = cachedInd.bbUpperBase;
          const bbLowerAll = cachedInd.bbLowerBase;

          const assetTrades = currTrades.filter((t) => t.symbol === currAsset.symbol);
          const activeTrades = assetTrades.filter((t) => t.outcome === 'ACTIVE');

          const isCompactMobile = width < 480;
          let minPrice = Infinity;
          let maxPrice = -Infinity;
          let maxVol = 0;

          for (let i = 0; i < visibleCandles.length; i++) {
            const c = visibleCandles[i];
            if (c.low < minPrice) minPrice = c.low;
            if (c.high > maxPrice) maxPrice = c.high;
            if (c.volume > maxVol) maxVol = c.volume;
          }

          const candleMin = minPrice;
          const candleMax = maxPrice;
          const candleSpan = Math.max(candleMax - candleMin, currAsset.basePrice * 0.0005);

          // Allow Bollinger Bands to breathe slightly without squashing candles flat
          if (drawBb) {
            const bbCap = candleSpan * 0.25;
            for (let i = 0; i < visibleCandles.length; i++) {
              if (offset + i < bbUpperAll.length) {
                const clampedLow = Math.max(bbLowerAll[offset + i], candleMin - bbCap);
                const clampedHigh = Math.min(bbUpperAll[offset + i], candleMax + bbCap);
                if (clampedLow < minPrice) minPrice = clampedLow;
                if (clampedHigh > maxPrice) maxPrice = clampedHigh;
              }
            }
          }

          if (currSlice.isAtLiveEdge) {
            for (const t of activeTrades) {
              if (t.entryPrice < minPrice) minPrice = t.entryPrice;
              if (t.entryPrice > maxPrice) maxPrice = t.entryPrice;
              if (typeof t.stopLoss === 'number' && t.stopLoss > 0) {
                if (t.stopLoss < minPrice) minPrice = t.stopLoss;
                if (t.stopLoss > maxPrice) maxPrice = t.stopLoss;
              }
              if (typeof t.takeProfit === 'number' && t.takeProfit > 0) {
                if (t.takeProfit < minPrice) minPrice = t.takeProfit;
                if (t.takeProfit > maxPrice) maxPrice = t.takeProfit;
              }
            }
          }

          const includeBlueprintProjection = Boolean(
            drawMT5Map && currBlueprint && currSlice.isAtLiveEdge
          );
          if (includeBlueprintProjection && currBlueprint) {
            const p = currBlueprint.plan;
            const projPrices = [p.stopLoss, p.tp1];
            // Include tp2 only when close to visible candles so bars stay crisp & Exness-proportioned
            const tp2MaxRatio = isCompactMobile ? 0.72 : 0.9;
            if (Math.abs(p.tp2 - p.entryPrice) <= candleSpan * tp2MaxRatio) {
              projPrices.push(p.tp2);
            }
            const projCap = candleSpan * (isCompactMobile ? 0.36 : 0.45);
            for (const val of projPrices) {
              if (Number.isFinite(val) && val > 0) {
                const clampedVal = Math.max(
                  candleMin - projCap,
                  Math.min(candleMax + projCap, val)
                );
                if (clampedVal < minPrice) minPrice = clampedVal;
                if (clampedVal > maxPrice) maxPrice = clampedVal;
              }
            }
          }

          const rawRange = Math.max(maxPrice - minPrice, currAsset.basePrice * 0.0005);
          const yPadRatio = isCompactMobile ? 0.055 : 0.07;
          minPrice -= rawRange * yPadRatio;
          maxPrice += rawRange * yPadRatio;
          const priceRange = maxPrice - minPrice;

          const priceToY = (p: number) =>
            padTop + ((maxPrice - p) / priceRange) * priceAreaH;
          const futureSlots = includeBlueprintProjection ? (width < 480 ? 5 : 8) : 0;
          const stepX = chartW / Math.max(visibleCandles.length + futureSlots, 1);
          const indexToX = (idx: number) => padLeft + idx * stepX + stepX / 2;

          // MT5 / Exness Horizontal & Vertical Dashed Grid Matrix + Right-Axis Prices
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 4]);
          ctx.font = '10.5px "JetBrains Mono", monospace';
          ctx.fillStyle = '#7C8BA1';
          ctx.textAlign = 'left';

          const gridRows = 5;
          for (let i = 0; i <= gridRows; i++) {
            const y = padTop + (priceAreaH / gridRows) * i;
            const val = maxPrice - (priceRange / gridRows) * i;
            ctx.beginPath();
            ctx.moveTo(padLeft, y);
            ctx.lineTo(width - padRight, y);
            ctx.stroke();

            ctx.fillText(formatPrice(val, currAsset.decimals), width - padRight + 6, y + 3.5);
          }

          // Time axis labels + vertical dashed MT5 gridlines (Synced PKT UTC+5 like Exness)
          ctx.textAlign = 'center';
          const labelEvery = Math.max(5, Math.floor(visibleCandles.length / 5));
          for (let i = 0; i < visibleCandles.length; i += labelEvery) {
            const c = visibleCandles[i];
            const x = indexToX(i);
            if (x < padLeft + 26 || x > width - padRight - 42) continue;
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
            ctx.beginPath();
            ctx.moveTo(x, padTop);
            ctx.lineTo(x, padTop + chartH);
            ctx.stroke();

            const timeStr = formatPktChartTime(c.time * 1000, currTf, false);
            ctx.fillStyle = '#7C8BA1';
            ctx.fillText(timeStr, x, height - 7);
          }
          ctx.setLineDash([]);

          // Right separator axis line like MT5/Exness
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(width - padRight, padTop - 4);
          ctx.lineTo(width - padRight, padTop + chartH + 2);
          ctx.stroke();

          // Always stamp the exact live forming candle PKT clock at the right edge matching Exness
          if (currSlice.isAtLiveEdge && visibleCandles.length > 0) {
            const lastBarX = Math.min(width - padRight - 24, indexToX(visibleCandles.length - 1));
            const liveClockStr = formatPktChartTime(effectiveNowMs, currTf, false);
            ctx.fillStyle = '#38BDF8';
            ctx.font = '600 9.5px "JetBrains Mono", monospace';
            ctx.fillText(liveClockStr, lastBarX, height - 7);
            ctx.font = '10.5px "JetBrains Mono", monospace';
          }

          // Bollinger Bands channel
          if (drawBb && visibleCandles.length > 1 && bbUpperAll.length >= offset + visibleCandles.length) {
            ctx.beginPath();
            for (let i = 0; i < visibleCandles.length; i++) {
              const x = indexToX(i);
              const y = priceToY(bbUpperAll[offset + i]);
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            for (let i = visibleCandles.length - 1; i >= 0; i--) {
              const x = indexToX(i);
              const y = priceToY(bbLowerAll[offset + i]);
              ctx.lineTo(x, y);
            }
            ctx.closePath();
            ctx.fillStyle = 'rgba(59, 130, 246, 0.06)';
            ctx.fill();

            ctx.strokeStyle = 'rgba(59, 130, 246, 0.35)';
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            for (let i = 0; i < visibleCandles.length; i++) {
              const x = indexToX(i);
              const y = priceToY(bbUpperAll[offset + i]);
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();

            ctx.beginPath();
            for (let i = 0; i < visibleCandles.length; i++) {
              const x = indexToX(i);
              const y = priceToY(bbLowerAll[offset + i]);
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.setLineDash([]);
          }

          // Volume histogram (scales cleanly when zoomed way out to 200+ bars or way in to 14 bars)
          const bodyWidth = Math.max(1.5, Math.min(18, stepX * 0.68));
          for (let i = 0; i < visibleCandles.length; i++) {
            const c = visibleCandles[i];
            const x = indexToX(i);
            const isUp = c.close >= c.open;
            const vh = maxVol > 0 ? (c.volume / maxVol) * volAreaH : 0;
            ctx.fillStyle = isUp ? 'rgba(16, 185, 129, 0.22)' : 'rgba(239, 68, 68, 0.22)';
            ctx.fillRect(x - bodyWidth / 2, volAreaTop + volAreaH - vh, bodyWidth, vh);
          }

          // Multi-Horizon Key Levels (PDH / PDL / 2D High / 2D Low)
          const placedLeftLabelYs: number[] = [];
          if (currKeyLevels) {
            const levelSpecs: Array<{ label: string; value?: number; stroke: string; text: string }> = [
              { label: 'PDH', value: currKeyLevels.pdh, stroke: 'rgba(251, 191, 36, 0.42)', text: '#FBBF24' },
              { label: 'PDL', value: currKeyLevels.pdl, stroke: 'rgba(56, 189, 248, 0.42)', text: '#38BDF8' },
              { label: '2D H', value: currKeyLevels.high2d, stroke: 'rgba(168, 85, 247, 0.34)', text: '#C084FC' },
              { label: '2D L', value: currKeyLevels.low2d, stroke: 'rgba(168, 85, 247, 0.34)', text: '#C084FC' },
            ];
            for (const spec of levelSpecs) {
              if (typeof spec.value !== 'number' || !(spec.value > 0)) continue;
              const ly = priceToY(spec.value);
              if (ly < padTop + 4 || ly > padTop + priceAreaH - 4) continue;
              ctx.strokeStyle = spec.stroke;
              ctx.lineWidth = 1;
              ctx.setLineDash([4, 4]);
              ctx.beginPath();
              ctx.moveTo(padLeft, ly);
              ctx.lineTo(width - padRight, ly);
              ctx.stroke();
              ctx.setLineDash([]);
              const textY = Math.max(padTop + 9, ly - 3);
              if (!placedLeftLabelYs.some((py) => Math.abs(py - textY) < 11)) {
                ctx.font = '600 9px "JetBrains Mono", monospace';
                ctx.fillStyle = spec.text;
                ctx.textAlign = 'left';
                ctx.fillText(`${spec.label} ${formatPrice(spec.value, currAsset.decimals)}`, padLeft + 4, textY);
                placedLeftLabelYs.push(textY);
              }
            }
          }

          // v0.4 Per-Timeframe Market Structure Zigzag (HH/HL/LH/LL), Buyer/Seller Origins (B↑/S↓), OTE, BPR & Breaker
          if (currIctSuite && visibleCandles.length >= 8) {
            const firstVisT = visibleCandles[0].time;
            const mapTimeToX = (t: number): number => {
              let best = 0;
              for (let i = 0; i < visibleCandles.length; i++) {
                if (visibleCandles[i].time <= t) best = i;
                else break;
              }
              return indexToX(best);
            };

            // OTE 0.618–0.786 Fibonacci pocket (subtle indigo strip)
            if (currIctSuite.oteZone) {
              const ote = currIctSuite.oteZone;
              const yTop = Math.max(padTop + 2, Math.min(padTop + priceAreaH - 4, priceToY(ote.topPrice)));
              const yBot = Math.max(padTop + 2, Math.min(padTop + priceAreaH - 4, priceToY(ote.bottomPrice)));
              const h = Math.max(4, Math.abs(yBot - yTop));
              const yBox = Math.min(yTop, yBot);
              ctx.fillStyle = ote.inZone ? 'rgba(99, 102, 241, 0.16)' : 'rgba(99, 102, 241, 0.07)';
              ctx.fillRect(padLeft, yBox, width - padRight - padLeft, h);
              const oteLabelY = Math.max(padTop + 10, yBox + 9);
              if (!placedLeftLabelYs.some((py) => Math.abs(py - oteLabelY) < 12)) {
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.fillStyle = '#A5B4FC';
                ctx.textAlign = 'left';
                const oteText = isCompactMobile
                  ? ote.inZone
                    ? 'OTE*'
                    : 'OTE'
                  : ote.inZone
                    ? 'OTE 0.705 (ACTIVE)'
                    : 'OTE 0.618–0.786';
                ctx.fillText(oteText, padLeft + 6, oteLabelY);
                placedLeftLabelYs.push(oteLabelY);
              }
            }

            // BPR (Balanced Price Range) magnet band
            if (currIctSuite.bprZone) {
              const bpr = currIctSuite.bprZone;
              const xS = bpr.startTime <= firstVisT ? padLeft : mapTimeToX(bpr.startTime);
              const yT = Math.max(padTop + 2, Math.min(padTop + priceAreaH - 4, priceToY(bpr.topPrice)));
              const yB = Math.max(padTop + 2, Math.min(padTop + priceAreaH - 4, priceToY(bpr.bottomPrice)));
              const h = Math.max(4, Math.abs(yB - yT));
              ctx.fillStyle = 'rgba(245, 158, 11, 0.11)';
              ctx.fillRect(xS, Math.min(yT, yB), Math.max(18, width - padRight - xS), h);
              const bprLabelY = Math.min(yT, yB) + Math.min(h, 9);
              if (!isCompactMobile && !placedLeftLabelYs.some((py) => Math.abs(py - bprLabelY) < 12)) {
                ctx.font = '700 7.5px "JetBrains Mono", monospace';
                ctx.fillStyle = '#FCD34D';
                ctx.textAlign = 'left';
                ctx.fillText('BPR', Math.min(xS + 3, width - padRight - 140), bprLabelY);
                placedLeftLabelYs.push(bprLabelY);
              }
            }

            // Breaker Block dashed box
            if (currIctSuite.breakerZone) {
              const bb = currIctSuite.breakerZone;
              const xS = bb.startTime <= firstVisT ? padLeft : mapTimeToX(bb.startTime);
              const yT = Math.max(padTop + 2, Math.min(padTop + priceAreaH - 4, priceToY(bb.topPrice)));
              const yB = Math.max(padTop + 2, Math.min(padTop + priceAreaH - 4, priceToY(bb.bottomPrice)));
              ctx.strokeStyle = bb.type === 'BULL_BREAKER' ? 'rgba(45, 212, 191, 0.55)' : 'rgba(244, 114, 182, 0.55)';
              ctx.lineWidth = 1;
              ctx.setLineDash([2, 2]);
              ctx.strokeRect(xS, Math.min(yT, yB), Math.max(18, width - padRight - xS), Math.max(4, Math.abs(yB - yT)));
              ctx.setLineDash([]);
            }

            // Per-Timeframe Swing Structure Zigzag (HH / HL / LH / LL)
            const visPts = currIctSuite.structurePoints.filter((pt) => pt.time >= firstVisT);
            if (visPts.length >= 2) {
              ctx.strokeStyle =
                currIctSuite.structureTrend === 'BULLISH'
                  ? 'rgba(52, 211, 153, 0.45)'
                  : currIctSuite.structureTrend === 'BEARISH'
                    ? 'rgba(251, 113, 133, 0.45)'
                    : 'rgba(148, 163, 184, 0.35)';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              visPts.forEach((pt, idx) => {
                const px = mapTimeToX(pt.time);
                const py = priceToY(pt.price);
                if (idx === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              });
              ctx.stroke();

              ctx.font = '700 8px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              for (const pt of visPts.slice(isCompactMobile ? -3 : -6)) {
                const px = mapTimeToX(pt.time);
                if (px > width - padRight - 14) continue;
                const pyRaw = priceToY(pt.price);
                const py = pt.isHigh
                  ? Math.max(padTop + 9, pyRaw - 5)
                  : Math.min(padTop + priceAreaH - 3, pyRaw + 10);
                ctx.fillStyle =
                  pt.label === 'HH' || pt.label === 'HL'
                    ? '#6EE7B7'
                    : pt.label === 'LH' || pt.label === 'LL'
                      ? '#FDA4AF'
                      : '#CBD5E1';
                ctx.fillText(pt.label, px, py);
              }
            }

            // Buyer / Seller Origin Pivot Markers (B↑ / S↓) — hidden on tight mobile zoom to avoid piling over candles
            if (!isCompactMobile || stepX >= 14) {
              ctx.font = '800 8px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              for (const o of currIctSuite.origins) {
                if (o.time < firstVisT) continue;
                const ox = mapTimeToX(o.time);
                if (ox > width - padRight - 22) continue;
                const oyRaw = priceToY(o.price);
                const oy =
                  o.side === 'BUYER'
                    ? Math.min(padTop + priceAreaH - 4, oyRaw + 19)
                    : Math.max(padTop + 12, oyRaw - 14);
                ctx.fillStyle = o.side === 'BUYER' ? '#10B981' : '#F43F5E';
                ctx.fillText(o.label, ox, oy);
              }
            }
          }

          // Book #41: Sam Seiden Supply & Demand Base Zones (FRESH / TESTED / WEAK) with Proximal & Distal edges
          if (currSamSeiden && visibleCandles.length >= 6) {
            const firstVisT = visibleCandles[0].time;
            const sdTimeToX = (t: number): number => {
              let best = 0;
              for (let i = 0; i < visibleCandles.length; i++) {
                if (visibleCandles[i].time <= t) best = i;
                else break;
              }
              return indexToX(best);
            };
            const sdZones = [
              ...(currSamSeiden.bestDemand ? [currSamSeiden.bestDemand] : []),
              ...(currSamSeiden.bestSupply ? [currSamSeiden.bestSupply] : []),
            ];
            for (const z of sdZones) {
              const xStart = z.baseStartTime <= firstVisT ? padLeft : sdTimeToX(z.baseStartTime);
              const xEnd = width - padRight;
              const yProx = Math.max(padTop + 2, Math.min(padTop + priceAreaH - 4, priceToY(z.proximalLine)));
              const yDist = Math.max(padTop + 2, Math.min(padTop + priceAreaH - 4, priceToY(z.distalLine)));
              const yTop = Math.min(yProx, yDist);
              const boxH = Math.max(6, Math.abs(yDist - yProx));
              const isDemand = z.type === 'DEMAND';
              const isFresh = z.freshness === 'FRESH';
              const isWeak = z.freshness === 'WEAK_TESTED';

              // Transparent shaded institutional order zone
              ctx.fillStyle = isDemand
                ? isFresh
                  ? 'rgba(16, 185, 129, 0.14)'
                  : isWeak
                    ? 'rgba(16, 185, 129, 0.05)'
                    : 'rgba(16, 185, 129, 0.09)'
                : isFresh
                  ? 'rgba(244, 63, 94, 0.14)'
                  : isWeak
                    ? 'rgba(244, 63, 94, 0.05)'
                    : 'rgba(244, 63, 94, 0.09)';
              ctx.fillRect(xStart, yTop, Math.max(24, xEnd - xStart), boxH);

              // Solid Proximal Line (Entry Edge)
              ctx.strokeStyle = isDemand
                ? isFresh
                  ? 'rgba(52, 211, 153, 0.8)'
                  : 'rgba(52, 211, 153, 0.4)'
                : isFresh
                  ? 'rgba(251, 113, 133, 0.8)'
                  : 'rgba(251, 113, 133, 0.4)';
              ctx.lineWidth = isFresh ? 1.4 : 0.9;
              ctx.beginPath();
              ctx.moveTo(xStart, yProx);
              ctx.lineTo(xEnd, yProx);
              ctx.stroke();

              // Dashed Distal Line (Tight SL Edge)
              ctx.setLineDash([3, 3]);
              ctx.lineWidth = 0.9;
              ctx.beginPath();
              ctx.moveTo(xStart, yDist);
              ctx.lineTo(xEnd, yDist);
              ctx.stroke();
              ctx.setLineDash([]);

              // Crisp left-anchored label away from right-edge price badges (shared collision check)
              const tagText = isCompactMobile
                ? isDemand
                  ? 'DEMAND'
                  : 'SUPPLY'
                : `${z.labelEn} · ${z.pattern}`;
              ctx.font = '700 8px "JetBrains Mono", monospace';
              const tw = ctx.measureText(tagText).width;
              const lx = Math.min(Math.max(padLeft + 4, xStart + 4), Math.max(padLeft + 4, xEnd - tw - 110));
              const ly = Math.max(padTop + 10, Math.min(padTop + priceAreaH - 6, isDemand ? yTop + 9 : yTop - 3));
              if (!placedLeftLabelYs.some((py) => Math.abs(py - ly) < 12)) {
                ctx.fillStyle = 'rgba(7, 16, 25, 0.72)';
                ctx.fillRect(lx - 2, ly - 8, tw + 4, 10);
                ctx.fillStyle = isDemand ? '#6EE7B7' : '#FDA4AF';
                ctx.textAlign = 'left';
                ctx.fillText(tagText, lx, ly);
                placedLeftLabelYs.push(ly);
              }
            }
          }

          // Institutional Buyers / Sellers Zones & Retail Trap Sweep Marker
          if (currSmartMoneyTrap && visibleCandles.length >= 6) {
            const firstVisTime = visibleCandles[0].time;
            const findTrapTimeX = (t: number): number => {
              let best = 0;
              for (let i = 0; i < visibleCandles.length; i++) {
                if (visibleCandles[i].time <= t) best = i;
                else break;
              }
              return indexToX(best);
            };
            const drawFootprintZone = (
              zone: NonNullable<SmartMoneyTrapReport['buyerZone']>,
              isBuyer: boolean
            ) => {
              const xStart = zone.time <= firstVisTime ? padLeft : findTrapTimeX(zone.time);
              const yTop = Math.max(padTop + 2, Math.min(padTop + priceAreaH - 4, priceToY(zone.high)));
              const yBot = Math.max(padTop + 2, Math.min(padTop + priceAreaH - 4, priceToY(zone.low)));
              const yBox = Math.min(yTop, yBot);
              const h = Math.max(6, Math.abs(yBot - yTop));
              const wBox = Math.max(20, width - padRight - xStart);
              ctx.fillStyle = isBuyer ? 'rgba(16, 185, 129, 0.12)' : 'rgba(244, 63, 94, 0.12)';
              ctx.fillRect(xStart, yBox, wBox, h);
              ctx.strokeStyle = isBuyer ? 'rgba(52, 211, 153, 0.55)' : 'rgba(251, 113, 133, 0.55)';
              ctx.lineWidth = 1;
              ctx.setLineDash([4, 3]);
              ctx.strokeRect(xStart, yBox, wBox, h);
              ctx.setLineDash([]);
              const zText = isCompactMobile
                ? isBuyer
                  ? `BUY ${zone.strengthPct}%`
                  : `SELL ${zone.strengthPct}%`
                : isBuyer
                  ? `BUYERS ${zone.strengthPct}%`
                  : `SELLERS ${zone.strengthPct}%`;
              ctx.font = '700 8px "JetBrains Mono", monospace';
              const zW = ctx.measureText(zText).width;
              const zLabelX = Math.max(padLeft + 4, Math.min(xStart, width - padRight - zW - 150));
              const zLabelY = isBuyer ? Math.min(padTop + priceAreaH - 12, yBox + h - 2) : Math.max(padTop + 10, yBox + 9);
              if (!placedLeftLabelYs.some((py) => Math.abs(py - zLabelY) < 12)) {
                ctx.fillStyle = isBuyer ? 'rgba(6, 78, 59, 0.88)' : 'rgba(136, 19, 55, 0.88)';
                ctx.fillRect(zLabelX - 2, zLabelY - 8, zW + 5, 11);
                ctx.fillStyle = isBuyer ? '#6EE7B7' : '#FDA4AF';
                ctx.textAlign = 'left';
                ctx.fillText(zText, zLabelX, zLabelY);
                placedLeftLabelYs.push(zLabelY);
              }
            };
            if (currSmartMoneyTrap.buyerZone) {
              drawFootprintZone(currSmartMoneyTrap.buyerZone, true);
            }
            if (currSmartMoneyTrap.sellerZone) {
              drawFootprintZone(currSmartMoneyTrap.sellerZone, false);
            }
            if (currSmartMoneyTrap.activeTrap) {
              const tr = currSmartMoneyTrap.activeTrap;
              const tx = Math.max(padLeft + 26, Math.min(width - padRight - 26, findTrapTimeX(tr.time)));
              const tyRaw = priceToY(tr.trapPrice);
              const isBullishReversal = tr.expectedDirection === 'UP';
              const ty = Math.max(
                padTop + 14,
                Math.min(padTop + priceAreaH - 14, isBullishReversal ? tyRaw + 12 : tyRaw - 12)
              );
              const badgeTxt =
                tr.kind === 'BEAR_TRAP'
                  ? 'BEAR TRAP ↑'
                  : tr.kind === 'BULL_TRAP'
                    ? 'BULL TRAP ↓'
                    : tr.expectedDirection === 'UP'
                      ? 'FAKEOUT ↑'
                      : 'FAKEOUT ↓';
              ctx.font = '800 8.5px "JetBrains Mono", monospace';
              const bw = ctx.measureText(badgeTxt).width + 10;
              ctx.fillStyle = isBullishReversal ? 'rgba(6, 78, 59, 0.94)' : 'rgba(136, 19, 55, 0.94)';
              ctx.strokeStyle = isBullishReversal ? '#34D399' : '#FB7185';
              ctx.lineWidth = 1.1;
              ctx.fillRect(tx - bw / 2, ty - 7, bw, 14);
              ctx.strokeRect(tx - bw / 2, ty - 7, bw, 14);
              ctx.fillStyle = isBullishReversal ? '#A7F3D0' : '#FECDD3';
              ctx.textAlign = 'center';
              ctx.fillText(badgeTxt, tx, ty + 3);
            }
          }

          // MT5-Style Institutional Blueprint Layer (OB / FVG Zones, Session High/Low, BSL/SSL, Trendline, BOS/CHoCH)
          if (drawMT5Map && currBlueprint && visibleCandles.length >= 4) {
            const firstVisibleTime = visibleCandles[0].time;
            const findTimeX = (t: number): number => {
              let best = 0;
              for (let i = 0; i < visibleCandles.length; i++) {
                if (visibleCandles[i].time <= t) best = i;
                else break;
              }
              return indexToX(best);
            };

            // 1. Order Block & Fair Value Gap shaded zones
            for (const zone of currBlueprint.zones) {
              const xStart =
                zone.startTime <= firstVisibleTime ? padLeft : findTimeX(zone.startTime);
              const yTop = Math.max(padTop, Math.min(padTop + priceAreaH, priceToY(zone.topPrice)));
              const yBot = Math.max(padTop, Math.min(padTop + priceAreaH, priceToY(zone.bottomPrice)));
              const h = Math.max(4, Math.abs(yBot - yTop));
              const yBox = Math.min(yTop, yBot);
              const wBox = Math.max(12, width - padRight - xStart);
              const isBull = zone.type === 'BULL_OB' || zone.type === 'BULL_FVG';
              const isFvg = zone.type === 'BULL_FVG' || zone.type === 'BEAR_FVG';

              ctx.fillStyle = isBull
                ? isFvg
                  ? 'rgba(0, 229, 255, 0.11)'
                  : 'rgba(0, 255, 156, 0.11)'
                : isFvg
                  ? 'rgba(255, 184, 0, 0.11)'
                  : 'rgba(255, 59, 92, 0.12)';
              ctx.fillRect(xStart, yBox, wBox, h);

              ctx.strokeStyle = isBull
                ? isFvg
                  ? 'rgba(0, 229, 255, 0.5)'
                  : 'rgba(0, 255, 156, 0.55)'
                : isFvg
                  ? 'rgba(255, 184, 0, 0.5)'
                  : 'rgba(255, 59, 92, 0.55)';
              ctx.lineWidth = 1;
              if (isFvg) ctx.setLineDash([3, 3]);
              ctx.strokeRect(xStart, yBox, wBox, h);
              ctx.setLineDash([]);

              const zoneLabelY = yBox + Math.min(h - 2, 10);
              if (!placedLeftLabelYs.some((py) => Math.abs(py - zoneLabelY) < 12)) {
                ctx.font = '700 8.5px "JetBrains Mono", monospace';
                ctx.fillStyle = isBull
                  ? isFvg
                    ? '#67E8F9'
                    : '#6EE7B7'
                  : isFvg
                    ? '#FCD34D'
                    : '#FDA4AF';
                ctx.textAlign = 'left';
                ctx.fillText(zone.label, xStart + 4, zoneLabelY);
                placedLeftLabelYs.push(zoneLabelY);
              }
            }

            // 2. Session High / Low & BSL / SSL Liquidity Lines (right-aligned away from PDH/PDL labels)
            const placedRightLabelYs: number[] = [];
            const levelLabelRightX =
              currSlice.isAtLiveEdge && activeTrades.length === 0
                ? Math.max(padLeft + 70, indexToX(visibleCandles.length - 1) - 8)
                : width - padRight - 6;
            const minRightSpacing = isCompactMobile ? 13 : 11;
            for (const lvl of currBlueprint.levels) {
              const ly = priceToY(lvl.price);
              if (ly < padTop + 6 || ly > padTop + priceAreaH - 6) continue;
              const isHigh = lvl.kind === 'BSL' || lvl.kind === 'SESS_HIGH';
              const isSess = lvl.kind === 'SESS_HIGH' || lvl.kind === 'SESS_LOW';
              ctx.strokeStyle = isSess
                ? 'rgba(56, 189, 248, 0.42)'
                : isHigh
                  ? 'rgba(251, 191, 36, 0.58)'
                  : 'rgba(167, 139, 250, 0.58)';
              ctx.lineWidth = isSess ? 1 : 1.1;
              ctx.setLineDash(isSess ? [6, 4] : [3, 3]);
              ctx.beginPath();
              ctx.moveTo(padLeft, ly);
              ctx.lineTo(width - padRight, ly);
              ctx.stroke();
              ctx.setLineDash([]);
              const textY = isHigh ? Math.max(padTop + 9, ly - 3) : Math.min(padTop + priceAreaH - 3, ly + 9);
              if (!placedRightLabelYs.some((py) => Math.abs(py - textY) < minRightSpacing)) {
                ctx.font = '700 8.5px "JetBrains Mono", monospace';
                ctx.fillStyle = isSess ? '#7DD3FC' : isHigh ? '#FCD34D' : '#C4B5FD';
                ctx.textAlign = 'right';
                ctx.fillText(`${lvl.label}`, levelLabelRightX, textY);
                placedRightLabelYs.push(textY);
              }
            }

            // 3. Dynamic Swing-to-Swing Trendline
            if (currBlueprint.trendline) {
              const tl = currBlueprint.trendline;
              const x1 = findTimeX(tl.t1);
              const x2 = findTimeX(tl.t2);
              if (x2 > x1 + 6) {
                const y1 = priceToY(tl.p1);
                const y2 = priceToY(tl.p2);
                const slope = (y2 - y1) / (x2 - x1);
                const projX = Math.min(width - padRight, x2 + stepX * 5);
                const projY = Math.max(padTop, Math.min(padTop + priceAreaH, y2 + slope * (projX - x2)));
                ctx.strokeStyle =
                  tl.kind === 'SUPPORT_TREND'
                    ? 'rgba(0, 255, 156, 0.72)'
                    : 'rgba(255, 59, 92, 0.72)';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(x1, Math.max(padTop, Math.min(padTop + priceAreaH, y1)));
                ctx.lineTo(projX, projY);
                ctx.stroke();
              }
            }

            // 4. Structure Break Tag (BOS / CHoCH)
            if (currBlueprint.structureBreak) {
              const sb = currBlueprint.structureBreak;
              const bx = findTimeX(sb.time);
              const by = Math.max(padTop + 12, Math.min(padTop + priceAreaH - 6, priceToY(sb.price)));
              ctx.strokeStyle = sb.isBull ? 'rgba(0, 255, 156, 0.85)' : 'rgba(255, 59, 92, 0.85)';
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.moveTo(bx, by);
              ctx.lineTo(Math.min(width - padRight, indexToX(visibleCandles.length - 1)), by);
              ctx.stroke();
              ctx.font = '800 9px "JetBrains Mono", monospace';
              ctx.fillStyle = sb.isBull ? '#00ff9c' : '#ff3b5c';
              ctx.textAlign = 'left';
              ctx.fillText(sb.label, bx + 2, sb.isBull ? by - 4 : by + 10);
            }
          }

          // Candlesticks (Crisp MT5 / Exness #00C875 / #F6465D palette)
          for (let i = 0; i < visibleCandles.length; i++) {
            const c = visibleCandles[i];
            const x = indexToX(i);
            const isUp = c.close >= c.open;
            const color = isUp ? '#00C875' : '#F6465D';

            const yHigh = priceToY(c.high);
            const yLow = priceToY(c.low);
            const yOpen = priceToY(c.open);
            const yClose = priceToY(c.close);

            ctx.strokeStyle = color;
            ctx.lineWidth = stepX < 4 ? 1 : 1.25;
            ctx.beginPath();
            ctx.moveTo(x, yHigh);
            ctx.lineTo(x, yLow);
            ctx.stroke();

            const top = Math.min(yOpen, yClose);
            const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
            ctx.fillStyle = color;
            ctx.fillRect(x - bodyWidth / 2, top, bodyWidth, bodyH);
          }

          // EMA 9 / 21 / 50 + Institutional VWAP curves
          if (drawEma && visibleCandles.length > 1 && ema9All.length >= offset + visibleCandles.length) {
            const drawLine = (series: number[], stroke: string, lineWidth = 1.45) => {
              ctx.strokeStyle = stroke;
              ctx.lineWidth = lineWidth;
              ctx.beginPath();
              for (let i = 0; i < visibleCandles.length; i++) {
                const x = indexToX(i);
                const y = priceToY(series[offset + i]);
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              }
              ctx.stroke();
            };
            drawLine(ema9All, '#F59E0B', 1.35);
            drawLine(ema21All, '#38BDF8', 1.45);
            if (ema50All.length >= offset + visibleCandles.length) {
              drawLine(ema50All, '#A78BFA', 1.6);
            }
          }
          if (drawMT5Map && visibleCandles.length > 2 && vwapAll.length >= offset + visibleCandles.length) {
            ctx.save();
            ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
            ctx.lineWidth = 1.25;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            for (let i = 0; i < visibleCandles.length; i++) {
              const x = indexToX(i);
              const y = priceToY(vwapAll[offset + i]);
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.restore();
          }

          // MT5 Projected Position Box (Entry → SL / TP1 / TP2) + Future Path Arrow
          // Only draw when a clear UP or DOWN direction exists (never draw a confusing fake BUY box during WAIT!)
          if (
            drawMT5Map &&
            currBlueprint &&
            currSlice.isAtLiveEdge &&
            visibleCandles.length >= 2 &&
            activeTrades.length === 0 &&
            (currBlueprint.plan.isConfirmedSignal || currBlueprint.plan.direction !== 'WAIT')
          ) {
            const p = currBlueprint.plan;
            const isBuyPlan = p.direction !== 'DOWN';
            const lastX = indexToX(visibleCandles.length - 1);
            const rightEdgeX = width - padRight - 2;
            const boxW = Math.max(24, rightEdgeX - lastX);
            const entryY = Math.max(padTop + 6, Math.min(padTop + priceAreaH - 6, priceToY(p.entryPrice)));
            const slY = Math.max(padTop + 4, Math.min(padTop + priceAreaH - 4, priceToY(p.stopLoss)));
            const tp1Y = Math.max(padTop + 4, Math.min(padTop + priceAreaH - 4, priceToY(p.tp1)));
            const tp2Y = Math.max(padTop + 4, Math.min(padTop + priceAreaH - 4, priceToY(p.tp2)));

            // Reward box (Entry -> TP1) & Risk box (Entry -> SL)
            const rewardTop = Math.min(entryY, tp1Y);
            const rewardH = Math.max(4, Math.abs(tp1Y - entryY));
            const riskTop = Math.min(entryY, slY);
            const riskH = Math.max(4, Math.abs(slY - entryY));

            ctx.fillStyle = p.isConfirmedSignal
              ? 'rgba(0, 255, 156, 0.16)'
              : 'rgba(16, 185, 129, 0.09)';
            ctx.fillRect(lastX, rewardTop, boxW, rewardH);
            ctx.fillStyle = 'rgba(255, 59, 92, 0.13)';
            ctx.fillRect(lastX, riskTop, boxW, riskH);

            // Dotted SL / TP1 / TP2 guide lines inside future margin
            const drawProjLine = (y: number, stroke: string, text: string, labelColor: string) => {
              ctx.strokeStyle = stroke;
              ctx.lineWidth = 1.1;
              ctx.setLineDash([3, 3]);
              ctx.beginPath();
              ctx.moveTo(lastX, y);
              ctx.lineTo(rightEdgeX, y);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.font = '700 8.5px "JetBrains Mono", monospace';
              ctx.fillStyle = labelColor;
              ctx.textAlign = 'right';
              ctx.fillText(text, rightEdgeX - 2, y < entryY ? Math.max(padTop + 9, y - 2) : Math.min(padTop + priceAreaH - 2, y + 9));
            };
            const tp3Y = Math.max(padTop + 4, Math.min(padTop + priceAreaH - 4, priceToY(p.tp3)));
            const slArrow = isBuyPlan ? '▼' : '▲';
            const tpArrow = isBuyPlan ? '▲' : '▼';
            drawProjLine(
              slY,
              '#ff3b5c',
              boxW >= 96
                ? `SL ${slArrow} LOSS ${formatPrice(p.stopLoss, currAsset.decimals)}`
                : `SL ${slArrow} -${p.slPips}p`,
              '#FDA4AF'
            );
            drawProjLine(
              tp1Y,
              '#00ff9c',
              boxW >= 96
                ? `TP1 ${tpArrow} PROFIT ${formatPrice(p.tp1, currAsset.decimals)}`
                : `TP1 ${tpArrow} +${p.tp1Pips}p`,
              '#6EE7B7'
            );
            if (Math.abs(tp2Y - tp1Y) > 13 && tp2Y >= padTop + 6 && tp2Y <= padTop + priceAreaH - 6) {
              drawProjLine(
                tp2Y,
                '#00e5ff',
                boxW >= 82 ? `TP2 ${tpArrow} +${p.tp2Pips}p` : 'TP2',
                '#67E8F9'
              );
            }
            if (Math.abs(tp3Y - tp2Y) > 13 && tp3Y >= padTop + 6 && tp3Y <= padTop + priceAreaH - 6) {
              drawProjLine(
                tp3Y,
                '#a78bfa',
                boxW >= 82 ? `TP3 ${tpArrow} +${p.tp3Pips}p` : 'TP3',
                '#DDD6FE'
              );
            }

            // Ending-Point / Exhaustion Wall & Long-Hold horizon label on Forex chart
            if (typeof currEndingWall === 'number' && currEndingWall > 0 && currEndingTrap) {
              const wallY = priceToY(currEndingWall);
              if (wallY >= padTop + 6 && wallY <= padTop + priceAreaH - 6) {
                ctx.strokeStyle = '#F59E0B';
                ctx.lineWidth = 1.4;
                ctx.setLineDash([5, 3]);
                ctx.beginPath();
                ctx.moveTo(padLeft, wallY);
                ctx.lineTo(rightEdgeX, wallY);
                ctx.stroke();
                ctx.setLineDash([]);
                const wallLabel = `END WALL ${formatPrice(currEndingWall, currAsset.decimals)}`;
                ctx.font = '700 8.5px "JetBrains Mono", monospace';
                const wW = ctx.measureText(wallLabel).width;
                ctx.fillStyle = 'rgba(120, 53, 15, 0.92)';
                ctx.fillRect(rightEdgeX - wW - 8, Math.max(padTop + 2, wallY - 12), wW + 6, 12);
                ctx.fillStyle = '#FDE68A';
                ctx.textAlign = 'right';
                ctx.fillText(wallLabel, rightEdgeX - 5, Math.max(padTop + 11, wallY - 3));
              }
            }
            if (currHoldLabel && boxW >= 54) {
              const holdY = Math.max(padTop + 14, Math.min(padTop + priceAreaH - 18, entryY + (isBuyPlan ? -14 : 14)));
              ctx.font = '700 8px "JetBrains Mono", monospace';
              const hTxt = currHoldLabel.slice(0, 18);
              const hW = ctx.measureText(hTxt).width;
              ctx.fillStyle = 'rgba(8, 51, 68, 0.9)';
              ctx.fillRect(rightEdgeX - hW - 8, holdY - 9, hW + 6, 12);
              ctx.fillStyle = '#67E8F9';
              ctx.textAlign = 'right';
              ctx.fillText(hTxt, rightEdgeX - 5, holdY);
            }

            // Projected Path Curve / Arrow showing where price is mapped to travel next
            const midX = lastX + boxW * 0.42;
            const endX = rightEdgeX - 6;
            const pullY = isBuyPlan
              ? Math.min(slY - 3, entryY + Math.min(10, Math.abs(slY - entryY) * 0.25))
              : Math.max(slY + 3, entryY - Math.min(10, Math.abs(slY - entryY) * 0.25));
            const arrowColor = p.direction === 'WAIT' ? '#38BDF8' : isBuyPlan ? '#00ff9c' : '#ff3b5c';

            ctx.strokeStyle = arrowColor;
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(lastX, entryY);
            ctx.lineTo(midX, pullY);
            ctx.lineTo(endX, tp1Y);
            ctx.stroke();
            ctx.setLineDash([]);

            // Arrowhead at TP1
            const ang = Math.atan2(tp1Y - pullY, endX - midX);
            ctx.fillStyle = arrowColor;
            ctx.beginPath();
            ctx.moveTo(endX, tp1Y);
            ctx.lineTo(endX - 7 * Math.cos(ang - 0.45), tp1Y - 7 * Math.sin(ang - 0.45));
            ctx.lineTo(endX - 7 * Math.cos(ang + 0.45), tp1Y - 7 * Math.sin(ang + 0.45));
            ctx.closePath();
            ctx.fill();

            // Compact plan badge placed strictly inside the right-side future R:R box so live candles stay unobstructed
            const shortMode = boxW < 64;
            const planTag = p.isConfirmedSignal
              ? shortMode
                ? isBuyPlan
                  ? 'BUY'
                  : 'SELL'
                : `${isBuyPlan ? 'BUY' : 'SELL'} ${p.riskRewardLabel}`
              : p.direction === 'WAIT'
                ? shortMode
                  ? 'WAIT'
                  : 'MAP WAIT'
                : shortMode
                  ? isBuyPlan
                    ? 'BUY*'
                    : 'SELL*'
                  : `PLAN ${isBuyPlan ? 'BUY' : 'SELL'}`;
            ctx.font = '800 8px "JetBrains Mono", monospace';
            const pw = Math.min(boxW - 4, ctx.measureText(planTag).width + 8);
            const tagX = Math.max(lastX + 2, rightEdgeX - pw - 2);
            const tagY = isBuyPlan
              ? Math.max(rewardTop + 14, Math.min(padTop + priceAreaH - 18, entryY - 18))
              : Math.min(riskTop + riskH - 18, Math.max(padTop + 6, entryY + 6));
            ctx.fillStyle =
              p.direction === 'WAIT'
                ? 'rgba(12, 74, 110, 0.94)'
                : isBuyPlan
                  ? 'rgba(6, 78, 59, 0.95)'
                  : 'rgba(127, 29, 29, 0.95)';
            ctx.fillRect(tagX, tagY, pw, 13);
            ctx.fillStyle = '#F8FAFC';
            ctx.textAlign = 'center';
            ctx.fillText(planTag, tagX + pw / 2, tagY + 9.5);
          }

          // Current Live Price Line + Smooth Pulse Tip
          const globalLast = liveLastCandle;
          const isLastUp = globalLast.close >= globalLast.open;
          const lastColor = isLastUp ? '#10B981' : '#EF4444';
          const liveY = priceToY(globalLast.close);
          const clampedLiveY = Math.max(padTop + 8, Math.min(padTop + priceAreaH - 8, liveY));

          if (liveY >= padTop && liveY <= padTop + priceAreaH) {
            ctx.strokeStyle = lastColor;
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(padLeft, liveY);
            ctx.lineTo(width - padRight, liveY);
            ctx.stroke();
            ctx.setLineDash([]);

            if (currSlice.isAtLiveEdge && (!currMarketStatus || currMarketStatus.isOpen)) {
              const lastX = indexToX(visibleCandles.length - 1);
              const pulsePhase = (effectiveNowMs % 1000) / 1000;
              ctx.beginPath();
              ctx.arc(lastX, liveY, 3 + pulsePhase * 4.5, 0, Math.PI * 2);
              ctx.strokeStyle = isLastUp
                ? `rgba(16, 185, 129, ${(1 - pulsePhase) * 0.55})`
                : `rgba(239, 68, 68, ${(1 - pulsePhase) * 0.55})`;
              ctx.lineWidth = 1.5;
              ctx.stroke();

              ctx.beginPath();
              ctx.arc(lastX, liveY, 2.5, 0, Math.PI * 2);
              ctx.fillStyle = '#F8FAFC';
              ctx.fill();
            }
          }

          const hasLiveBbo =
            liveSnap &&
            liveSnap.symbol === currAsset.symbol &&
            typeof liveSnap.bid === 'number' &&
            typeof liveSnap.ask === 'number' &&
            liveSnap.bid > 0 &&
            liveSnap.ask > 0 &&
            liveSnap.ask >= liveSnap.bid &&
            !(currMarketStatus && !currMarketStatus.isOpen);

          const isClosedMarket = Boolean(currMarketStatus && !currMarketStatus.isOpen);
          const stepSecTf = getIntervalStepSeconds(currTf);
          const nowExactSec = Math.floor(effectiveNowMs / 1000);
          const remCandleSec = Math.max(0, stepSecTf - (nowExactSec % stepSecTf));
          const cdText = isClosedMarket
            ? 'CLOSED'
            : remCandleSec >= 3600
              ? `${Math.floor(remCandleSec / 3600)}h:${String(Math.floor((remCandleSec % 3600) / 60)).padStart(2, '0')}`
              : `${String(Math.floor(remCandleSec / 60)).padStart(2, '0')}:${String(remCandleSec % 60).padStart(2, '0')}`;

          if (hasLiveBbo && liveSnap.bid && liveSnap.ask) {
            // MT5 / Exness-style live ASK (blue) and BID (red) dotted lines & right-axis tags
            const askRawY = priceToY(liveSnap.ask);
            const bidRawY = priceToY(liveSnap.bid);
            const askLineY = Math.max(padTop + 10, Math.min(padTop + priceAreaH - 42, askRawY));
            const bidLineY = Math.max(padTop + 30, Math.min(padTop + priceAreaH - 22, bidRawY));
            const separatedBidY = bidLineY - askLineY < 20 ? Math.min(padTop + priceAreaH - 22, askLineY + 20) : bidLineY;
            const bboDecimals =
              currAsset.symbol === 'PAXGUSDT' ? 3 : currAsset.decimals;

            // Blue Ask line
            ctx.strokeStyle = 'rgba(14, 165, 233, 0.72)';
            ctx.lineWidth = 1;
            ctx.setLineDash([2, 3]);
            ctx.beginPath();
            ctx.moveTo(padLeft, askRawY >= padTop && askRawY <= padTop + priceAreaH ? askRawY : askLineY);
            ctx.lineTo(width - padRight, askRawY >= padTop && askRawY <= padTop + priceAreaH ? askRawY : askLineY);
            ctx.stroke();

            // Red Bid line
            ctx.strokeStyle = 'rgba(239, 68, 68, 0.78)';
            ctx.beginPath();
            ctx.moveTo(padLeft, bidRawY >= padTop && bidRawY <= padTop + priceAreaH ? bidRawY : separatedBidY);
            ctx.lineTo(width - padRight, bidRawY >= padTop && bidRawY <= padTop + priceAreaH ? bidRawY : separatedBidY);
            ctx.stroke();
            ctx.setLineDash([]);

            // Right-axis ASK blue pill
            ctx.fillStyle = '#0EA5E9';
            ctx.fillRect(width - padRight + 2, askLineY - 9, padRight - 4, 18);
            ctx.fillStyle = '#05080F';
            ctx.font = '700 10px "JetBrains Mono", monospace';
            ctx.textAlign = 'left';
            ctx.fillText(formatPrice(liveSnap.ask, bboDecimals), width - padRight + 5, askLineY + 3.5);

            // Right-axis BID red pill
            ctx.fillStyle = '#EF4444';
            ctx.fillRect(width - padRight + 2, separatedBidY - 9, padRight - 4, 18);
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(formatPrice(liveSnap.bid, bboDecimals), width - padRight + 5, separatedBidY + 3.5);

            // Countdown cleanly under Bid tag
            const cdY = Math.min(padTop + priceAreaH - 12, separatedBidY + 10);
            ctx.fillStyle = '#0B1220';
            ctx.fillRect(width - padRight + 2, cdY, padRight - 4, 15);
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
            ctx.lineWidth = 0.8;
            ctx.strokeRect(width - padRight + 2, cdY, padRight - 4, 15);
            ctx.fillStyle = '#38BDF8';
            ctx.font = '600 9.5px "JetBrains Mono", monospace';
            ctx.fillText(cdText, width - padRight + 5, cdY + 11);

            // Live Spread neatly anchored in the empty bottom-right axis intersection corner
            const spreadVal = liveSnap.ask - liveSnap.bid;
            if (spreadVal >= 0 && Number.isFinite(spreadVal)) {
              const sprTxt = `SPR ${formatPrice(spreadVal, currAsset.decimals > 3 ? 4 : 2)}`;
              const sprBoxY = height - padBottom + 4;
              const sprBoxH = Math.max(14, padBottom - 7);
              ctx.fillStyle = '#0B1220';
              ctx.fillRect(width - padRight + 2, sprBoxY, padRight - 4, sprBoxH);
              ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
              ctx.lineWidth = 0.8;
              ctx.strokeRect(width - padRight + 2, sprBoxY, padRight - 4, sprBoxH);
              ctx.fillStyle = '#94A3B8';
              ctx.font = '600 8.5px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              ctx.fillText(sprTxt, width - padRight + padRight / 2, sprBoxY + sprBoxH / 2 + 3);
              ctx.textAlign = 'left';
            }
          } else {
            // Right-axis live price tag + zero-delay wall-clock candle countdown (or CLOSED tag)
            ctx.fillStyle = isClosedMarket ? '#64748B' : lastColor;
            ctx.fillRect(width - padRight + 2, clampedLiveY - 10, padRight - 6, 20);
            ctx.fillStyle = '#0B0F17';
            ctx.font = '600 11px "JetBrains Mono", monospace';
            ctx.textAlign = 'left';
            ctx.fillText(
              formatPrice(targetPrice, currAsset.decimals),
              width - padRight + 6,
              clampedLiveY + 4
            );

            const cdY = Math.min(padTop + priceAreaH - 6, clampedLiveY + 11);
            ctx.fillStyle = isClosedMarket ? '#451A03' : '#0F172A';
            ctx.fillRect(width - padRight + 2, cdY, padRight - 6, 15);
            ctx.strokeStyle = isClosedMarket ? 'rgba(245, 158, 11, 0.55)' : 'rgba(148, 163, 184, 0.35)';
            ctx.lineWidth = 0.8;
            ctx.strokeRect(width - padRight + 2, cdY, padRight - 6, 15);
            ctx.fillStyle = isClosedMarket ? '#FBBF24' : '#94A3B8';
            ctx.font = '600 10px "JetBrains Mono", monospace';
            ctx.fillText(cdText, width - padRight + 6, cdY + 11);
          }

          // Active trade entry horizontal line + optional Forex SL / TP1 lines + live status banner
          for (const trade of activeTrades) {
            if (typeof trade.takeProfit === 'number' && trade.takeProfit > 0) {
              const tpy = priceToY(trade.takeProfit);
              if (tpy >= padTop && tpy <= padTop + priceAreaH) {
                ctx.strokeStyle = '#10B981';
                ctx.lineWidth = 1.25;
                ctx.setLineDash([4, 4]);
                ctx.beginPath();
                ctx.moveTo(padLeft, tpy);
                ctx.lineTo(width - padRight, tpy);
                ctx.stroke();
                ctx.setLineDash([]);
                const tpLabel = `TP ${formatPrice(trade.takeProfit, currAsset.decimals)}`;
                ctx.font = '700 10px "JetBrains Mono", monospace';
                const tpW = ctx.measureText(tpLabel).width;
                const tpBoxY = Math.max(padTop + 2, tpy - 17);
                ctx.fillStyle = 'rgba(6, 78, 59, 0.92)';
                ctx.fillRect(width - padRight - tpW - 14, tpBoxY, tpW + 10, 15);
                ctx.fillStyle = '#A7F3D0';
                ctx.textAlign = 'right';
                ctx.fillText(tpLabel, width - padRight - 9, tpBoxY + 11);
              }
            }
            if (typeof trade.stopLoss === 'number' && trade.stopLoss > 0) {
              const sly = priceToY(trade.stopLoss);
              if (sly >= padTop && sly <= padTop + priceAreaH) {
                ctx.strokeStyle = '#EF4444';
                ctx.lineWidth = 1.25;
                ctx.setLineDash([4, 4]);
                ctx.beginPath();
                ctx.moveTo(padLeft, sly);
                ctx.lineTo(width - padRight, sly);
                ctx.stroke();
                ctx.setLineDash([]);
                const slLabel = `SL ${formatPrice(trade.stopLoss, currAsset.decimals)}`;
                ctx.font = '700 10px "JetBrains Mono", monospace';
                const slW = ctx.measureText(slLabel).width;
                const slBoxY = Math.min(padTop + priceAreaH - 17, sly + 3);
                ctx.fillStyle = 'rgba(127, 29, 29, 0.92)';
                ctx.fillRect(width - padRight - slW - 14, slBoxY, slW + 10, 15);
                ctx.fillStyle = '#FECACA';
                ctx.textAlign = 'right';
                ctx.fillText(slLabel, width - padRight - 9, slBoxY + 11);
              }
            }

            const ey = priceToY(trade.entryPrice);
            if (ey < padTop || ey > padTop + priceAreaH) continue;
            const liveSpot = targetPrice;
            const isTie = liveSpot === trade.entryPrice;
            const isCurrentlyWinning =
              !isTie &&
              ((trade.direction === 'UP' && liveSpot > trade.entryPrice) ||
                (trade.direction === 'DOWN' && liveSpot < trade.entryPrice));
            const lineColor = trade.direction === 'UP' ? '#10B981' : '#EF4444';

            ctx.strokeStyle = lineColor;
            ctx.lineWidth = 1.5;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.moveTo(padLeft, ey);
            ctx.lineTo(width - padRight, ey);
            ctx.stroke();
            ctx.setLineDash([]);

            const remainingSec = Math.min(
              trade.expirySeconds,
              Math.max(0, Math.ceil((trade.expiryTime - effectiveNowMs) / 1000))
            );
            const statusText = isTie ? 'AT ENTRY' : isCurrentlyWinning ? 'IN PROFIT' : 'IN LOSS';
            const label =
              trade.tradeMode === 'forex'
                ? `${trade.direction === 'UP' ? 'BUY' : 'SELL'} ${formatPrice(trade.entryPrice, currAsset.decimals)} · ${statusText}`
                : `${trade.direction} ENTRY ${formatPrice(trade.entryPrice, currAsset.decimals)} · ${remainingSec}s · ${statusText}`;
            ctx.font = '600 11px "JetBrains Mono", monospace';
            const textW = ctx.measureText(label).width;
            const tagX = padLeft + 10;
            const tagY = Math.max(padTop + 4, Math.min(padTop + priceAreaH - 22, ey - 22));

            ctx.fillStyle = isTie
              ? 'rgba(120, 53, 15, 0.94)'
              : isCurrentlyWinning
                ? 'rgba(6, 78, 59, 0.94)'
                : 'rgba(127, 29, 29, 0.94)';
            ctx.strokeStyle = isTie ? '#F59E0B' : isCurrentlyWinning ? '#10B981' : '#EF4444';
            ctx.lineWidth = 1;
            ctx.fillRect(tagX, tagY, textW + 16, 20);
            ctx.strokeRect(tagX, tagY, textW + 16, 20);

            ctx.fillStyle = '#F8FAFC';
            ctx.textAlign = 'left';
            ctx.fillText(label, tagX + 8, tagY + 14);
          }

          // Settled trade PROFIT / LOSS markers stamped onto matching visible candles
          // Cap count and avoid overlapping badges on compact phone screens
          const maxStamps = width < 520 ? 2 : 5;
          const settledTrades = assetTrades
            .filter((t) => t.outcome === 'PROFIT' || t.outcome === 'LOSS')
            .slice(0, maxStamps);
          const placedRects: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

          const stepSec =
            visibleCandles.length >= 2
              ? Math.max(60, visibleCandles[1].time - visibleCandles[0].time)
              : 60;
          const firstWindowSec = visibleCandles[0]?.time ?? 0;
          const lastWindowSec = (visibleCandles[visibleCandles.length - 1]?.time ?? 0) + stepSec;

          settledTrades.forEach((trade) => {
            const targetSec = Math.floor(trade.entryTime / 1000);
            if (targetSec < firstWindowSec || targetSec > lastWindowSec) {
              return;
            }
            let matchIdx = -1;
            for (let i = visibleCandles.length - 1; i >= 0; i--) {
              if (visibleCandles[i].time <= targetSec) {
                matchIdx = i;
                break;
              }
            }
            if (matchIdx === -1) {
              matchIdx = visibleCandles.findIndex((c) => c.time >= targetSec);
            }
            const candle = matchIdx >= 0 ? visibleCandles[matchIdx] : undefined;
            if (!candle) return;

            const x = indexToX(matchIdx);
            const isProfit = trade.outcome === 'PROFIT';
            const yAnchor = isProfit ? priceToY(candle.high) - 18 : priceToY(candle.low) + 18;
            let clampedY = Math.max(padTop + 14, Math.min(padTop + priceAreaH - 14, yAnchor));

            const stamp = `${isProfit ? 'PROFIT' : 'LOSS'} ${formatSignedCurrency(trade.profitLoss)}`;
            ctx.font = width < 520 ? '700 9px "JetBrains Mono", monospace' : '700 10px "JetBrains Mono", monospace';
            const tw = ctx.measureText(stamp).width + 10;
            const th = width < 520 ? 15 : 18;
            const bx = Math.max(padLeft + 4, Math.min(width - padRight - tw - 4, x - tw / 2));

            const overlaps = (y: number) =>
              placedRects.some(
                (r) =>
                  bx < r.x2 + 2 &&
                  bx + tw + 2 > r.x1 &&
                  y - th / 2 < r.y2 + 2 &&
                  y + th / 2 + 2 > r.y1
              );
            if (overlaps(clampedY)) {
              const shift = isProfit ? -(th + 4) : th + 4;
              const altY = Math.max(padTop + 12, Math.min(padTop + priceAreaH - 12, clampedY + shift));
              if (overlaps(altY)) return;
              clampedY = altY;
            }
            placedRects.push({ x1: bx, y1: clampedY - th / 2, x2: bx + tw, y2: clampedY + th / 2 });

            ctx.fillStyle = isProfit ? '#059669' : '#DC2626';
            ctx.fillRect(bx, clampedY - th / 2, tw, th);
            ctx.fillStyle = '#FFFFFF';
            ctx.textAlign = 'center';
            ctx.fillText(stamp, bx + tw / 2, clampedY + (width < 520 ? 3 : 3.5));
          });

          // Full MT5 / Exness crosshair (vertical + horizontal + exact price & time axis pills)
          if (currHoverIdx !== null && currHoverIdx >= 0 && currHoverIdx < visibleCandles.length) {
            const hx = indexToX(currHoverIdx);
            const hBar = visibleCandles[currHoverIdx];
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(hx, padTop);
            ctx.lineTo(hx, padTop + chartH);
            ctx.stroke();

            if (currHoverY !== null && currHoverY >= padTop && currHoverY <= padTop + priceAreaH) {
              ctx.beginPath();
              ctx.moveTo(padLeft, currHoverY);
              ctx.lineTo(width - padRight, currHoverY);
              ctx.stroke();
              const hoveredPrice = maxPrice - ((currHoverY - padTop) / priceAreaH) * priceRange;
              ctx.setLineDash([]);
              ctx.fillStyle = '#1E293B';
              ctx.fillRect(width - padRight + 2, currHoverY - 9, padRight - 4, 18);
              ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)';
              ctx.lineWidth = 0.8;
              ctx.strokeRect(width - padRight + 2, currHoverY - 9, padRight - 4, 18);
              ctx.fillStyle = '#F8FAFC';
              ctx.font = '600 10px "JetBrains Mono", monospace';
              ctx.textAlign = 'left';
              ctx.fillText(formatPrice(hoveredPrice, currAsset.decimals), width - padRight + 5, currHoverY + 3.5);
            }
            ctx.setLineDash([]);

            const hTimeStr = `${formatPktChartTime(hBar.time * 1000, currTf, true)} PKT`;
            ctx.font = '600 9.5px "JetBrains Mono", monospace';
            const htW = ctx.measureText(hTimeStr).width + 10;
            const htX = Math.max(padLeft, Math.min(width - padRight - htW, hx - htW / 2));
            ctx.fillStyle = '#1E293B';
            ctx.fillRect(htX, height - padBottom + 3, htW, 17);
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
            ctx.lineWidth = 0.8;
            ctx.strokeRect(htX, height - padBottom + 3, htW, 17);
            ctx.fillStyle = '#F8FAFC';
            ctx.textAlign = 'center';
            ctx.fillText(hTimeStr, htX + htW / 2, height - padBottom + 15);
          }
        }
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [liveQuoteRef]);

  const visibleCandles = candles.slice(sliceRange.startIdx, sliceRange.endIdx);
  const inspected =
    hoverIdx !== null && visibleCandles[hoverIdx]
      ? visibleCandles[hoverIdx]
      : visibleCandles[visibleCandles.length - 1];

  const getChartWidthPx = () => {
    const padLeft = size.width < 480 ? 6 : 14;
    const padRight = size.width < 480 ? 60 : 76;
    return Math.max(100, size.width - padLeft - padRight);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startPan: panOffsetRef.current,
    };
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const padLeft = size.width < 480 ? 6 : 14;
    const chartW = getChartWidthPx();

    if (dragStateRef.current.active && visibleCandles.length > 0) {
      const dx = e.clientX - dragStateRef.current.startX;
      const pxPerBar = chartW / Math.max(1, visibleCandles.length);
      const barsDelta = Math.round(dx / Math.max(2, pxPerBar));
      const maxPan = Math.max(0, candles.length - sliceRange.visibleCount);
      setPanOffset(Math.max(0, Math.min(maxPan, dragStateRef.current.startPan + barsDelta)));
      return;
    }

    const y = e.clientY - rect.top;
    if (x < padLeft || x > padLeft + chartW || visibleCandles.length === 0) {
      setHoverIdx(null);
      setHoverY(null);
      return;
    }
    const idx = Math.min(
      visibleCandles.length - 1,
      Math.max(0, Math.floor(((x - padLeft) / chartW) * visibleCandles.length))
    );
    setHoverIdx(idx);
    setHoverY(y);
  };

  const stopMouseDrag = () => {
    dragStateRef.current.active = false;
    setIsDragging(false);
  };

  const touchAxisRef = useRef<{ startX: number; startY: number; axis: 'pending' | 'x' | 'y' }>({
    startX: 0,
    startY: 0,
    axis: 'pending',
  });

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      pinchStateRef.current = {
        active: true,
        startDist: Math.max(10, dist),
        startVisibleCount: visibleCountRef.current,
      };
      dragStateRef.current.active = false;
      touchAxisRef.current.axis = 'pending';
      setIsDragging(false);
      return;
    }
    if (e.touches.length === 1) {
      pinchStateRef.current.active = false;
      touchAxisRef.current = {
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        axis: 'pending',
      };
      dragStateRef.current = {
        active: true,
        startX: e.touches[0].clientX,
        startPan: panOffsetRef.current,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2 && pinchStateRef.current.active) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const ratio = pinchStateRef.current.startDist / Math.max(10, dist);
      const total = candles.length || MAX_VISIBLE_BARS;
      const maxAllowed = Math.max(MIN_VISIBLE_BARS, Math.min(total, MAX_VISIBLE_BARS));
      const minAllowed = Math.min(MIN_VISIBLE_BARS, maxAllowed);
      const next = Math.max(
        minAllowed,
        Math.min(maxAllowed, Math.round(pinchStateRef.current.startVisibleCount * ratio))
      );
      setVisibleCount(next);
      setPanOffset((prev) => Math.max(0, Math.min(Math.max(0, total - next), prev)));
      return;
    }

    if (e.touches.length === 1 && dragStateRef.current.active && visibleCandles.length > 0) {
      const dx = e.touches[0].clientX - touchAxisRef.current.startX;
      const dy = e.touches[0].clientY - touchAxisRef.current.startY;
      if (touchAxisRef.current.axis === 'pending') {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        touchAxisRef.current.axis = Math.abs(dy) >= Math.abs(dx) * 0.65 || Math.abs(dx) < 16 ? 'y' : 'x';
        if (touchAxisRef.current.axis === 'y') {
          dragStateRef.current.active = false;
          setIsDragging(false);
          return;
        }
        setIsDragging(true);
      }
      if (touchAxisRef.current.axis !== 'x') return;

      const chartW = getChartWidthPx();
      const pxPerBar = chartW / Math.max(1, visibleCandles.length);
      const barsDelta = Math.round(dx / Math.max(2, pxPerBar));
      const maxPan = Math.max(0, candles.length - sliceRange.visibleCount);
      setPanOffset(Math.max(0, Math.min(maxPan, dragStateRef.current.startPan + barsDelta)));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length < 2) {
      pinchStateRef.current.active = false;
    }
    if (e.touches.length === 0) {
      dragStateRef.current.active = false;
      touchAxisRef.current.axis = 'pending';
      setIsDragging(false);
    }
  };

  const visibleSpan = formatVisibleSpanLabel(visibleCandles.length, timeframe);

  return (
    <div
      ref={containerRef}
      data-testid="candlestick-chart"
      className="relative w-full h-[234px] min-[390px]:h-[290px] sm:h-[360px] xl:h-[390px] 2xl:h-[460px] bg-[#0D131F] overflow-hidden overscroll-contain select-none"
    >
      {inspected && (
        <div className="pointer-events-none absolute top-2 left-2.5 sm:left-3 right-14 sm:right-[235px] z-10 flex items-center gap-x-2 text-[10px] sm:text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap overflow-hidden">
          <span className="text-slate-200 font-semibold truncate">{asset.displayName}</span>
          <span className="px-1.5 py-0.5 rounded bg-slate-800/80 text-sky-300 font-semibold">
            {timeframe} · {visibleSpan}
          </span>
          {feedTelemetry && (() => {
            const isOtc = feedTelemetry.feedSource === 'OTC_SYNC' || asset.symbol.endsWith('_OTC');
            const badge = formatFeedBadgeInfo(feedTelemetry.feedSource, {
              isOtc,
              exnessSymbol: feedTelemetry.exnessSymbol,
              compact: true,
            });
            return (
              <span
                data-testid="chart-feed-telemetry"
                className={`hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold tracking-tight shrink-0 ${
                  badge.tone === 'otc'
                    ? 'bg-sky-950/90 border border-sky-500/50 text-sky-300'
                    : 'bg-emerald-950/90 border border-emerald-500/60 text-emerald-300'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    badge.tone === 'otc' ? 'bg-sky-400' : 'bg-emerald-400'
                  }`}
                />
                <span>{badge.label}</span>
                {typeof feedTelemetry.spreadPips === 'number' && feedTelemetry.spreadPips >= 0 && (
                  <span className="text-slate-200/90">
                    {feedTelemetry.spreadPips.toFixed(1)}p
                  </span>
                )}
                {typeof feedTelemetry.latencyMs === 'number' && feedTelemetry.latencyMs >= 0 && (
                  <span className="text-slate-300/80">{Math.round(feedTelemetry.latencyMs)}ms</span>
                )}
              </span>
            );
          })()}
          {marketStatus && !marketStatus.isOpen && (
            <span
              data-testid="chart-market-closed-tag"
              className="px-1.5 py-0.5 rounded bg-amber-950/90 border border-amber-500/60 text-amber-300 font-bold uppercase shrink-0"
            >
              Market Closed
            </span>
          )}
          <span className="hidden lg:inline">O {formatPrice(inspected.open, asset.decimals)}</span>
          <span className="hidden xl:inline">H {formatPrice(inspected.high, asset.decimals)}</span>
          <span className="hidden xl:inline">L {formatPrice(inspected.low, asset.decimals)}</span>
          <span className={`shrink-0 ${inspected.close >= inspected.open ? 'text-emerald-400' : 'text-red-400'}`}>
            C {formatPrice(inspected.close, asset.decimals)}
          </span>
          {showEMA && (
            <>
              <span className="hidden 2xl:inline text-amber-400">EMA 9</span>
              <span className="hidden 2xl:inline text-sky-400">EMA 21</span>
              <span className="hidden 2xl:inline text-violet-400">EMA 50</span>
            </>
          )}
          {showMT5Map && (
            <span className="hidden 2xl:inline text-cyan-300">VWAP</span>
          )}
        </div>
      )}

      {/* Interactive Hand Zoom In / Zoom Out / 1H / 1D / Live Reset HUD */}
      <div
        data-testid="chart-zoom-controls"
        className="absolute top-7 left-2.5 sm:top-1.5 sm:left-auto sm:right-[82px] z-10 inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0B0F17]/95 border border-slate-700/80"
      >
        <button
          type="button"
          data-testid="chart-zoom-in-btn"
          title="Zoom In (Closer Candles)"
          aria-label="Zoom in chart"
          onClick={() => applyZoomFactor(0.72, true)}
          className="p-1.5 rounded text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer transition-colors"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          data-testid="chart-zoom-out-btn"
          title="Zoom Out (Wider / 1H / 1D View)"
          aria-label="Zoom out chart"
          onClick={() => applyZoomFactor(1.42, true)}
          className="p-1.5 rounded text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer transition-colors"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        {onSelectTimeframe && !hideMacroTimeframeButtons && (
          <>
            <button
              type="button"
              data-testid="chart-zoom-1h-btn"
              onClick={() => {
                onSelectTimeframe('1h');
                setVisibleCount(72);
                setPanOffset(0);
              }}
              className={`px-1.5 py-1 rounded text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                timeframe === '1h'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              1H
            </button>
            <button
              type="button"
              data-testid="chart-zoom-2h-btn"
              onClick={() => {
                onSelectTimeframe('2h');
                setVisibleCount(60);
                setPanOffset(0);
              }}
              className={`px-1.5 py-1 rounded text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                timeframe === '2h'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              2H
            </button>
            <button
              type="button"
              data-testid="chart-zoom-1d-btn"
              onClick={() => {
                onSelectTimeframe('1d');
                setVisibleCount(90);
                setPanOffset(0);
              }}
              className={`px-1.5 py-1 rounded text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                timeframe === '1d'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              1D
            </button>
          </>
        )}
        <button
          type="button"
          data-testid="chart-zoom-reset-btn"
          title={sliceRange.isAtLiveEdge ? 'Reset Default Zoom' : 'Return to Live Candle'}
          aria-label="Reset chart zoom and jump to live candle"
          onClick={() => {
            setVisibleCount(DEFAULT_VISIBLE_BARS);
            setPanOffset(0);
          }}
          className={`inline-flex items-center gap-1 px-1.5 py-1 rounded text-[10px] font-mono font-bold cursor-pointer transition-colors ${
            !sliceRange.isAtLiveEdge
              ? 'bg-emerald-600 text-white'
              : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          {!sliceRange.isAtLiveEdge ? (
            <>
              <Maximize2 className="w-3 h-3" />
              <span>LIVE</span>
            </>
          ) : (
            <RotateCcw className="w-3 h-3" />
          )}
        </button>
      </div>

      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopMouseDrag}
        onMouseLeave={() => {
          stopMouseDrag();
          setHoverIdx(null);
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={{ touchAction: 'pan-y' }}
        className={`block w-full h-full ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
      />
    </div>
  );
});

CandlestickChart.displayName = 'CandlestickChart';
