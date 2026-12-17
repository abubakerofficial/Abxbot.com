import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AssetPair, Candle, TradeRecord } from '../types/trading';
import { calculateBollingerBands, calculateEMA, formatPrice, formatSignedCurrency } from '../utils/indicators';

export interface LiveQuoteSnapshot {
  symbol: string;
  price: number;
  timeMs: number;
}

interface CandlestickChartProps {
  candles: Candle[];
  asset: AssetPair;
  trades: TradeRecord[];
  showEMA: boolean;
  showBollinger: boolean;
  nowMs: number;
  liveQuoteRef?: React.RefObject<LiveQuoteSnapshot | null>;
}

export const CandlestickChart: React.FC<CandlestickChartProps> = ({
  candles,
  asset,
  trades,
  showEMA,
  showBollinger,
  nowMs,
  liveQuoteRef,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [size, setSize] = useState({ width: 800, height: 420 });

  // Precompute indicator curves only when candles array changes (avoids O(N^2) math inside rAF loop)
  const indicatorCache = useMemo(() => {
    if (candles.length === 0) {
      return {
        allCloses: [] as number[],
        ema9Base: [] as number[],
        ema21Base: [] as number[],
        bbUpperBase: [] as number[],
        bbLowerBase: [] as number[],
        offset: 0,
      };
    }
    const allCloses = candles.map((c) => c.close);
    const visibleLen = Math.min(65, candles.length);
    const offset = candles.length - visibleLen;
    const ema9Base = calculateEMA(allCloses, 9);
    const ema21Base = calculateEMA(allCloses, 21);
    const bbUpperBase: number[] = [];
    const bbLowerBase: number[] = [];
    for (let i = offset; i < candles.length; i++) {
      const slice = allCloses.slice(Math.max(0, i - 19), i + 1);
      const bb = calculateBollingerBands(slice, 20, 2);
      bbUpperBase.push(bb.upper);
      bbLowerBase.push(bb.lower);
    }
    return { allCloses, ema9Base, ema21Base, bbUpperBase, bbLowerBase, offset };
  }, [candles]);

  const latestPropsRef = useRef({
    candles,
    asset,
    trades,
    showEMA,
    showBollinger,
    hoverIdx,
    size,
    nowMs,
    indicatorCache,
  });
  latestPropsRef.current = {
    candles,
    asset,
    trades,
    showEMA,
    showBollinger,
    hoverIdx,
    size,
    nowMs,
    indicatorCache,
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

  useEffect(() => {
    let rafId = 0;
    let disposed = false;
    let lastDrawAt = 0;

    const drawFrame = (frameTs: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(drawFrame);

      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }

      const isMobileLike =
        typeof window !== 'undefined' &&
        (window.innerWidth < 1024 || Boolean(window.matchMedia?.('(pointer: coarse)').matches));
      // Cool mobile cadence (~18fps) vs crisp desktop (~30fps) stops CPU/GPU overheating while keeping ticks fluid
      const minFrameIntervalMs = isMobileLike ? 55 : 33;
      if (frameTs - lastDrawAt < minFrameIntervalMs) {
        return;
      }
      lastDrawAt = frameTs;

      const {
        candles: baseCandles,
        asset: currAsset,
        trades: currTrades,
        showEMA: drawEma,
        showBollinger: drawBb,
        hoverIdx: currHoverIdx,
        size: currSize,
        nowMs: propNowMs,
        indicatorCache: cachedInd,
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
          const liveSnap = liveQuoteRef?.current;
          const targetPrice =
            liveSnap && liveSnap.symbol === currAsset.symbol && liveSnap.price > 0
              ? liveSnap.price
              : rawLast.close;

          if (smoothedPriceRef.current.symbol !== currAsset.symbol) {
            smoothedPriceRef.current = { symbol: currAsset.symbol, price: targetPrice };
          } else {
            const diff = targetPrice - smoothedPriceRef.current.price;
            smoothedPriceRef.current.price =
              Math.abs(diff) < Math.pow(10, -(currAsset.decimals + 3))
                ? targetPrice
                : smoothedPriceRef.current.price + diff * 0.52;
          }

          const displayPrice = smoothedPriceRef.current.price;
          const effectiveCandles =
            displayPrice > 0
              ? [
                  ...baseCandles.slice(0, -1),
                  {
                    ...rawLast,
                    close: displayPrice,
                    high: Math.max(rawLast.high, displayPrice),
                    low: Math.min(rawLast.low, displayPrice),
                  },
                ]
              : baseCandles;

          const effectiveNowMs = Math.max(propNowMs, Date.now());

          // Clear dark canvas
          ctx.fillStyle = '#0D131F';
          ctx.fillRect(0, 0, width, height);

          const padLeft = width < 480 ? 8 : 14;
          const padRight = width < 480 ? 62 : 76;
          const padTop = width < 520 ? 36 : 34;
          const padBottom = 26;
          const chartW = Math.max(100, width - padLeft - padRight);
          const chartH = Math.max(120, height - padTop - padBottom);
          const priceAreaH = chartH * 0.82;
          const volAreaTop = padTop + priceAreaH + 8;
          const volAreaH = chartH - priceAreaH - 8;

          const visibleCandles = effectiveCandles.slice(-65);
          const offset = effectiveCandles.length - visibleCandles.length;
          const ema9All = cachedInd.ema9Base;
          const ema21All = cachedInd.ema21Base;
          const bbUpperSeries = cachedInd.bbUpperBase;
          const bbLowerSeries = cachedInd.bbLowerBase;

          const assetTrades = currTrades.filter((t) => t.symbol === currAsset.symbol);
          const activeTrades = assetTrades.filter((t) => t.outcome === 'ACTIVE');

          let minPrice = Infinity;
          let maxPrice = -Infinity;
          let maxVol = 0;

          for (let i = 0; i < visibleCandles.length; i++) {
            const c = visibleCandles[i];
            if (c.low < minPrice) minPrice = c.low;
            if (c.high > maxPrice) maxPrice = c.high;
            if (c.volume > maxVol) maxVol = c.volume;
            if (drawBb) {
              if (bbLowerSeries[i] < minPrice) minPrice = bbLowerSeries[i];
              if (bbUpperSeries[i] > maxPrice) maxPrice = bbUpperSeries[i];
            }
          }

          for (const t of activeTrades) {
            if (t.entryPrice < minPrice) minPrice = t.entryPrice;
            if (t.entryPrice > maxPrice) maxPrice = t.entryPrice;
          }

          const rawRange = Math.max(maxPrice - minPrice, currAsset.basePrice * 0.0005);
          minPrice -= rawRange * 0.08;
          maxPrice += rawRange * 0.08;
          const priceRange = maxPrice - minPrice;

          const priceToY = (p: number) =>
            padTop + ((maxPrice - p) / priceRange) * priceAreaH;
          const stepX = chartW / Math.max(visibleCandles.length, 1);
          const indexToX = (idx: number) => padLeft + idx * stepX + stepX / 2;

          // Horizontal gridlines & right-axis prices
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
          ctx.lineWidth = 1;
          ctx.font = '11px "JetBrains Mono", monospace';
          ctx.fillStyle = '#64748B';
          ctx.textAlign = 'left';

          const gridRows = 5;
          for (let i = 0; i <= gridRows; i++) {
            const y = padTop + (priceAreaH / gridRows) * i;
            const val = maxPrice - (priceRange / gridRows) * i;
            ctx.beginPath();
            ctx.moveTo(padLeft, y);
            ctx.lineTo(width - padRight, y);
            ctx.stroke();

            ctx.fillText(formatPrice(val, currAsset.decimals), width - padRight + 8, y + 4);
          }

          // Time axis labels
          ctx.textAlign = 'center';
          const labelEvery = Math.max(6, Math.floor(visibleCandles.length / 6));
          for (let i = 0; i < visibleCandles.length; i += labelEvery) {
            const c = visibleCandles[i];
            const x = indexToX(i);
            const dt = new Date(c.time * 1000);
            const timeStr = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
            ctx.fillStyle = '#64748B';
            ctx.fillText(timeStr, x, height - 10);
          }

          // Bollinger Bands channel
          if (drawBb && visibleCandles.length > 1) {
            ctx.beginPath();
            for (let i = 0; i < visibleCandles.length; i++) {
              const x = indexToX(i);
              const y = priceToY(bbUpperSeries[i]);
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            for (let i = visibleCandles.length - 1; i >= 0; i--) {
              const x = indexToX(i);
              const y = priceToY(bbLowerSeries[i]);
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
              const y = priceToY(bbUpperSeries[i]);
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();

            ctx.beginPath();
            for (let i = 0; i < visibleCandles.length; i++) {
              const x = indexToX(i);
              const y = priceToY(bbLowerSeries[i]);
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.setLineDash([]);
          }

          // Volume histogram
          const bodyWidth = Math.max(3, Math.min(11, stepX * 0.65));
          for (let i = 0; i < visibleCandles.length; i++) {
            const c = visibleCandles[i];
            const x = indexToX(i);
            const isUp = c.close >= c.open;
            const vh = maxVol > 0 ? (c.volume / maxVol) * volAreaH : 0;
            ctx.fillStyle = isUp ? 'rgba(16, 185, 129, 0.22)' : 'rgba(239, 68, 68, 0.22)';
            ctx.fillRect(x - bodyWidth / 2, volAreaTop + volAreaH - vh, bodyWidth, vh);
          }

          // Candlesticks
          for (let i = 0; i < visibleCandles.length; i++) {
            const c = visibleCandles[i];
            const x = indexToX(i);
            const isUp = c.close >= c.open;
            const color = isUp ? '#10B981' : '#EF4444';

            const yHigh = priceToY(c.high);
            const yLow = priceToY(c.low);
            const yOpen = priceToY(c.open);
            const yClose = priceToY(c.close);

            ctx.strokeStyle = color;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(x, yHigh);
            ctx.lineTo(x, yLow);
            ctx.stroke();

            const top = Math.min(yOpen, yClose);
            const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
            ctx.fillStyle = color;
            ctx.fillRect(x - bodyWidth / 2, top, bodyWidth, bodyH);
          }

          // EMA lines
          if (drawEma && visibleCandles.length > 1) {
            const drawLine = (series: number[], stroke: string) => {
              ctx.strokeStyle = stroke;
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              for (let i = 0; i < visibleCandles.length; i++) {
                const x = indexToX(i);
                const y = priceToY(series[offset + i]);
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              }
              ctx.stroke();
            };
            drawLine(ema9All, '#F59E0B');
            drawLine(ema21All, '#38BDF8');
          }

          // Current Live Price Line + Smooth 60fps Pulse Tip
          const lastCandle = visibleCandles[visibleCandles.length - 1];
          const lastX = indexToX(visibleCandles.length - 1);
          const lastY = priceToY(lastCandle.close);
          const isLastUp = lastCandle.close >= lastCandle.open;
          const lastColor = isLastUp ? '#10B981' : '#EF4444';

          ctx.strokeStyle = lastColor;
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(padLeft, lastY);
          ctx.lineTo(width - padRight, lastY);
          ctx.stroke();
          ctx.setLineDash([]);

          // Live tick beacon on forming candle tip
          const pulsePhase = (effectiveNowMs % 1000) / 1000;
          ctx.beginPath();
          ctx.arc(lastX, lastY, 3 + pulsePhase * 4.5, 0, Math.PI * 2);
          ctx.strokeStyle = isLastUp
            ? `rgba(16, 185, 129, ${(1 - pulsePhase) * 0.55})`
            : `rgba(239, 68, 68, ${(1 - pulsePhase) * 0.55})`;
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(lastX, lastY, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = '#F8FAFC';
          ctx.fill();

          // Right-axis price tag
          ctx.fillStyle = lastColor;
          ctx.fillRect(width - padRight + 2, lastY - 10, padRight - 6, 20);
          ctx.fillStyle = '#0B0F17';
          ctx.font = '600 11px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText(
            formatPrice(targetPrice, currAsset.decimals),
            width - padRight + 6,
            lastY + 4
          );

          // Active trade entry horizontal line + live IN PROFIT / AT ENTRY / IN LOSS banner
          for (const trade of activeTrades) {
            const ey = priceToY(trade.entryPrice);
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
            const label = `${trade.direction} ENTRY ${formatPrice(trade.entryPrice, currAsset.decimals)} · ${remainingSec}s · ${statusText}`;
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

          // Settled trade PROFIT / LOSS markers stamped directly onto their matching visible candle
          const settledTrades = assetTrades
            .filter((t) => t.outcome === 'PROFIT' || t.outcome === 'LOSS')
            .slice(0, 6);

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
            const clampedY = Math.max(padTop + 14, Math.min(padTop + priceAreaH - 14, yAnchor));

            const stamp = `${isProfit ? 'PROFIT' : 'LOSS'} ${formatSignedCurrency(trade.profitLoss)}`;
            ctx.font = '700 10px "JetBrains Mono", monospace';
            const tw = ctx.measureText(stamp).width + 12;
            const bx = Math.max(padLeft + 4, Math.min(width - padRight - tw - 4, x - tw / 2));

            ctx.fillStyle = isProfit ? '#059669' : '#DC2626';
            ctx.fillRect(bx, clampedY - 9, tw, 18);
            ctx.fillStyle = '#FFFFFF';
            ctx.textAlign = 'center';
            ctx.fillText(stamp, bx + tw / 2, clampedY + 3.5);
          });

          // Hover crosshair
          if (currHoverIdx !== null && currHoverIdx >= 0 && currHoverIdx < visibleCandles.length) {
            const hx = indexToX(currHoverIdx);
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
            ctx.lineWidth = 1;
            ctx.setLineDash([2, 3]);
            ctx.beginPath();
            ctx.moveTo(hx, padTop);
            ctx.lineTo(hx, padTop + chartH);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [liveQuoteRef]);

  const visibleCandles = candles.slice(-65);
  const inspected =
    hoverIdx !== null && visibleCandles[hoverIdx]
      ? visibleCandles[hoverIdx]
      : visibleCandles[visibleCandles.length - 1];

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const padLeft = size.width < 480 ? 8 : 14;
    const padRight = size.width < 480 ? 62 : 76;
    const chartW = Math.max(100, size.width - padLeft - padRight);
    if (x < padLeft || x > padLeft + chartW || visibleCandles.length === 0) {
      setHoverIdx(null);
      return;
    }
    const idx = Math.min(
      visibleCandles.length - 1,
      Math.max(0, Math.floor(((x - padLeft) / chartW) * visibleCandles.length))
    );
    setHoverIdx(idx);
  };

  return (
    <div
      ref={containerRef}
      data-testid="candlestick-chart"
      className="relative w-full h-[300px] sm:h-[420px] bg-[#0D131F] overflow-hidden select-none"
    >
      {inspected && (
        <div className="pointer-events-none absolute top-2 left-2.5 sm:left-3 right-16 z-10 flex items-center gap-x-2.5 text-[10px] sm:text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap overflow-hidden">
          <span className="text-slate-200 font-semibold truncate">{asset.displayName}</span>
          <span>O {formatPrice(inspected.open, asset.decimals)}</span>
          <span className="hidden sm:inline">H {formatPrice(inspected.high, asset.decimals)}</span>
          <span className="hidden sm:inline">L {formatPrice(inspected.low, asset.decimals)}</span>
          <span className={inspected.close >= inspected.open ? 'text-emerald-400' : 'text-red-400'}>
            C {formatPrice(inspected.close, asset.decimals)}
          </span>
          {showEMA && (
            <>
              <span className="hidden sm:inline text-amber-400">EMA 9</span>
              <span className="hidden sm:inline text-sky-400">EMA 21</span>
            </>
          )}
        </div>
      )}
      <canvas
        ref={canvasRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
        className="block w-full h-full cursor-crosshair"
      />
    </div>
  );
};
