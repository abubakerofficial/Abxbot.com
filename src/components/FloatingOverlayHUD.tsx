import React from 'react';
import { ArrowDownRight, ArrowUpRight, Ban, RefreshCw, X } from 'lucide-react';
import type { AISignal, Language, TradeRecord } from '../types/trading';
import { formatSignedCurrency } from '../utils/indicators';
import { formatCycleHeadline, type TradeCycleState } from '../utils/tradeCycle';

interface FloatingOverlayHUDProps {
  signal: AISignal | null;
  tradeCycle?: TradeCycleState | null;
  activeTrade: TradeRecord | null;
  lastSettledTrade: TradeRecord | null;
  currentPrice: number;
  nowMs: number;
  isScanning: boolean;
  lang: Language;
  onScan: () => void;
  onQuickOutcome: (outcome: 'PROFIT' | 'LOSS') => void;
  onClose: () => void;
}

export const FloatingOverlayHUD: React.FC<FloatingOverlayHUDProps> = ({
  signal,
  tradeCycle,
  activeTrade,
  lastSettledTrade,
  currentPrice,
  nowMs,
  isScanning,
  lang,
  onScan,
  onQuickOutcome,
  onClose,
}) => {
  const remainingSec = activeTrade
    ? Math.min(
        activeTrade.expirySeconds,
        Math.max(0, Math.ceil((activeTrade.expiryTime - nowMs) / 1000))
      )
    : 0;

  const isLiveTie = Boolean(activeTrade && currentPrice === activeTrade.entryPrice);
  const isLiveProfit = Boolean(
    activeTrade &&
      !isLiveTie &&
      ((activeTrade.direction === 'UP' && currentPrice > activeTrade.entryPrice) ||
        (activeTrade.direction === 'DOWN' && currentPrice < activeTrade.entryPrice))
  );

  const cycleDir =
    tradeCycle?.phase === 'LOCKED'
      ? tradeCycle.locked?.direction
      : tradeCycle?.phase === 'GET_READY'
        ? tradeCycle.pending?.direction
        : tradeCycle?.phase === 'PRE_ALERT'
          ? tradeCycle.preAlert?.direction
          : null;

  const verdictColor =
    signal?.signal === 'UP' || cycleDir === 'UP'
      ? tradeCycle?.phase === 'PRE_ALERT' || tradeCycle?.phase === 'GET_READY'
        ? 'text-sky-400'
        : 'text-emerald-400'
      : signal?.signal === 'DOWN' || cycleDir === 'DOWN'
        ? tradeCycle?.phase === 'PRE_ALERT' || tradeCycle?.phase === 'GET_READY'
          ? 'text-sky-400'
          : 'text-red-400'
        : 'text-amber-400';

  return (
    <aside
      aria-label="AB Bot Floating Quotex Bar"
      className="fixed top-16 left-1/2 -translate-x-1/2 z-50 w-[min(94vw,460px)] bg-[#0F172A]/95 backdrop-blur-md border border-slate-600 rounded-xl shadow-2xl text-slate-100"
    >
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-800">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <span>AB Bot by Abubakar</span>
          <span className="text-slate-500">·</span>
          <span className="font-mono text-slate-400">{tradeCycle?.asset ?? signal?.asset ?? 'Quotex'}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close floating bar"
          className="p-1 text-slate-400 hover:text-slate-100 rounded cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className={`flex items-center gap-1 text-base font-extrabold font-display ${verdictColor}`}>
            {(signal?.signal === 'UP' || cycleDir === 'UP') && <ArrowUpRight className="w-5 h-5" />}
            {(signal?.signal === 'DOWN' || cycleDir === 'DOWN') && <ArrowDownRight className="w-5 h-5" />}
            {!cycleDir && signal?.signal === 'SKIP' && <Ban className="w-4 h-4" />}
            <span>
              {tradeCycle && tradeCycle.phase !== 'WAITING'
                ? formatCycleHeadline(tradeCycle, lang, nowMs)
                : !signal
                  ? lang === 'ur'
                    ? 'سکین کریں'
                    : 'READY'
                  : signal.signal === 'UP'
                    ? 'UP (BUY)'
                    : signal.signal === 'DOWN'
                      ? 'DOWN (SELL)'
                      : 'SKIP'}
            </span>
            {signal && (
              <span className="text-xs font-mono text-slate-300 ml-1 tabular-nums">
                {signal.confidence}%
              </span>
            )}
          </div>
          {activeTrade ? (
            <div className="text-[11px] font-mono tabular-nums text-slate-300">
              {activeTrade.direction} · {remainingSec}s ·{' '}
              <span
                className={
                  isLiveTie
                    ? 'text-amber-400 font-semibold'
                    : isLiveProfit
                      ? 'text-emerald-400 font-semibold'
                      : 'text-red-400 font-semibold'
                }
              >
                {isLiveTie ? 'AT ENTRY' : isLiveProfit ? 'IN PROFIT' : 'IN LOSS'}
              </span>
            </div>
          ) : lastSettledTrade ? (
            <div className="text-[11px] font-mono tabular-nums text-slate-400">
              Last: {lastSettledTrade.outcome}{' '}
              <span
                className={
                  lastSettledTrade.outcome === 'PROFIT' ? 'text-emerald-400' : 'text-red-400'
                }
              >
                {formatSignedCurrency(lastSettledTrade.profitLoss)}
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onScan}
            disabled={isScanning}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-md cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{lang === 'ur' ? 'سکین' : 'Scan'}</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickOutcome('PROFIT')}
            className="px-2.5 py-1.5 text-xs font-bold bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 rounded-md cursor-pointer whitespace-nowrap"
          >
            PROFIT
          </button>
          <button
            type="button"
            onClick={() => onQuickOutcome('LOSS')}
            className="px-2.5 py-1.5 text-xs font-bold bg-red-600/20 hover:bg-red-600/35 text-red-300 border border-red-500/40 rounded-md cursor-pointer whitespace-nowrap"
          >
            LOSS
          </button>
        </div>
      </div>
    </aside>
  );
};
