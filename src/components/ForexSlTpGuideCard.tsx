import React, { useMemo, useState } from 'react';
import { Check, Copy, ShieldAlert, Target, TrendingUp } from 'lucide-react';
import type { Language } from '../types/trading';
import { computeForexTradeGuide } from '../utils/forexTradeGuide';
import { formatPrice } from '../utils/indicators';

interface ForexSlTpGuideCardProps {
  symbol: string;
  assetName: string;
  decimals: number;
  direction: 'UP' | 'DOWN';
  entryPrice: number;
  currentPrice: number;
  stopLoss?: number | null;
  takeProfit1?: number | null;
  takeProfit2?: number | null;
  takeProfit3?: number | null;
  lotSize?: number;
  isLiveTrade: boolean;
  lang: Language;
}

function readSavedLotSize(): number {
  try {
    const raw = Number(localStorage.getItem('ab_bot_fx_lot_size'));
    if (Number.isFinite(raw) && raw >= 0.01 && raw <= 50) return raw;
  } catch {
    // ignore storage errors
  }
  return 0.01;
}

const LOT_PRESETS = [0.01, 0.05, 0.1, 0.5, 1] as const;

export const ForexSlTpGuideCard: React.FC<ForexSlTpGuideCardProps> = ({
  symbol,
  assetName,
  decimals,
  direction,
  entryPrice,
  currentPrice,
  stopLoss,
  takeProfit1,
  takeProfit2,
  takeProfit3,
  lotSize,
  isLiveTrade,
  lang,
}) => {
  const [copiedKey, setCopiedKey] = useState<'sl' | 'tp1' | 'tp2' | null>(null);
  const [savedLot, setSavedLot] = useState<number>(() => readSavedLotSize());

  const effectiveLot =
    typeof lotSize === 'number' && Number.isFinite(lotSize) && lotSize >= 0.01
      ? lotSize
      : savedLot;

  const handleCycleLot = () => {
    const idx = LOT_PRESETS.findIndex((v) => Math.abs(v - effectiveLot) < 0.001);
    const next = LOT_PRESETS[(idx + 1) % LOT_PRESETS.length];
    setSavedLot(next);
    try {
      localStorage.setItem('ab_bot_fx_lot_size', String(next));
    } catch {
      // ignore storage errors
    }
  };

  const guide = useMemo(
    () =>
      computeForexTradeGuide({
        symbol,
        direction,
        entryPrice,
        currentPrice,
        stopLoss,
        takeProfit1,
        takeProfit2,
        takeProfit3,
        lotSize: effectiveLot,
      }),
    [symbol, direction, entryPrice, currentPrice, stopLoss, takeProfit1, takeProfit2, takeProfit3, effectiveLot]
  );

  if (!guide || (guide.slPrice === null && guide.tp1Price === null)) return null;

  const handleCopy = (key: 'sl' | 'tp1' | 'tp2', val: number) => {
    const text = val.toFixed(Math.max(2, Math.min(5, decimals)));
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1500);
  };

  const isUr = lang === 'ur';
  const livePos = guide.livePips > 0.1;
  const liveNeg = guide.livePips < -0.1;
  const signedPipsLabel = `${guide.livePips > 0 ? '+' : ''}${guide.livePips.toFixed(1)} pips`;
  const signedUsdLabel = `${guide.liveUsd > 0 ? '+' : guide.liveUsd < 0 ? '-' : ''}$${Math.abs(guide.liveUsd).toFixed(2)}`;

  const statusText =
    guide.statusZone === 'TP2_HIT'
      ? isUr
        ? 'ٹیک پرافٹ 2 مکمل!'
        : 'TP2 TARGET HIT!'
      : guide.statusZone === 'TP1_HIT'
        ? isUr
          ? 'ٹیک پرافٹ 1 مکمل — پرافٹ محفوظ کریں'
          : 'TP1 HIT — SECURE PROFIT'
        : guide.statusZone === 'SL_HIT'
          ? isUr
            ? 'سٹاپ لاس ہٹ ہوا'
            : 'STOP LOSS HIT'
          : livePos
            ? isUr
              ? 'پرافٹ میں چل رہی ہے'
              : 'IN PROFIT'
            : liveNeg
              ? isUr
                ? 'احتیاط — مائنس میں'
                : 'DRAWDOWN'
              : isUr
                ? 'انٹری پر'
                : 'AT ENTRY';

  return (
    <div
      data-testid="forex-sl-tp-guide-card"
      dir={isUr ? 'rtl' : 'ltr'}
      className="mt-1 px-2 py-1 rounded border border-cyan-500/45 bg-[#07111a]/95 text-slate-100 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 text-[10px] sm:text-[11px] font-mono tabular-nums shadow-[0_0_16px_rgba(0,229,255,0.06)]"
    >
      {/* Left Cluster: Direction + Live Pips/$ + Mini Progress Track */}
      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
        <span
          className={`px-1.5 py-[1px] rounded text-[9.5px] font-extrabold whitespace-nowrap border ${
            guide.direction === 'UP'
              ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-300'
              : 'bg-red-950/80 border-red-500/60 text-red-300'
          }`}
        >
          {isLiveTrade
            ? guide.direction === 'UP'
              ? 'LIVE BUY'
              : 'LIVE SELL'
            : guide.direction === 'UP'
              ? 'READY BUY'
              : 'READY SELL'}
        </span>

        <span
          data-testid="forex-live-pips-badge"
          className={`px-1.5 py-[1px] rounded border font-extrabold whitespace-nowrap ${
            !isLiveTrade
              ? 'bg-cyan-950/75 border-cyan-400/60 text-cyan-200'
              : livePos
                ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-200'
                : liveNeg
                  ? 'bg-red-950/90 border-red-400/70 text-red-200'
                  : 'bg-slate-800 border-slate-600 text-slate-200'
          }`}
        >
          {isLiveTrade
            ? `${signedPipsLabel} · ${signedUsdLabel}`
            : isUr
              ? 'سیٹ اپ تیار · انٹری'
              : 'SETUP READY · PREVIEW'}
        </span>

        {guide.slPrice !== null && guide.tp1Price !== null && (
          <div
            className="hidden sm:block relative h-1.5 w-16 rounded-full bg-slate-900 border border-slate-700/80 overflow-hidden shrink-0"
            title={`${assetName} · ${statusText}`}
          >
            <div className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-red-500/40 to-transparent" />
            <div className="absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-emerald-500/40 to-transparent" />
            <div className="absolute inset-y-0 left-1/2 w-[1px] bg-slate-300/80" />
            <div
              className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-2 rounded-full border border-white ${
                livePos ? 'bg-emerald-400' : liveNeg ? 'bg-red-400' : 'bg-cyan-300'
              }`}
              style={{ left: `${guide.barPositionPct}%` }}
            />
          </div>
        )}

        {isLiveTrade && (
          <span
            className={`hidden md:inline text-[9.5px] font-semibold ${
              livePos ? 'text-emerald-300' : liveNeg ? 'text-red-300' : 'text-slate-300'
            } ${isUr ? 'urdu-text' : ''}`}
          >
            {statusText}
          </span>
        )}
      </div>

      {/* Right Cluster: Inline Copyable SL · TP1 · TP2 Strip */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
        {guide.slPrice !== null && (
          <div className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded bg-red-950/45 border border-red-500/45 whitespace-nowrap">
            <ShieldAlert className="w-2.5 h-2.5 text-red-300 shrink-0" />
            <span className={`text-[9.5px] text-red-300 font-bold ${isUr ? 'urdu-text' : ''}`}>
              {isUr ? 'SL:' : 'SL:'}
            </span>
            <span className="text-white font-bold">{formatPrice(guide.slPrice, decimals)}</span>
            <span className="text-red-200/85 text-[9px]">
              (-{guide.slPips?.toFixed(0)}p)
            </span>
            <button
              type="button"
              data-testid="copy-sl-btn"
              onClick={() => handleCopy('sl', guide.slPrice!)}
              className="p-0.5 rounded hover:bg-red-800/70 text-red-200 cursor-pointer"
              aria-label="Copy Stop Loss price"
              title={isUr ? 'سٹاپ لاس کاپی کریں' : 'Copy Stop Loss'}
            >
              {copiedKey === 'sl' ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
            </button>
          </div>
        )}

        {guide.tp1Price !== null && (
          <div className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded bg-emerald-950/45 border border-emerald-500/50 whitespace-nowrap">
            <Target className="w-2.5 h-2.5 text-emerald-300 shrink-0" />
            <span className="text-[9.5px] text-emerald-300 font-bold">TP1:</span>
            <span className="text-white font-bold">{formatPrice(guide.tp1Price, decimals)}</span>
            <span className="text-emerald-200/90 text-[9px]">
              (+{guide.tp1Pips?.toFixed(0)}p/${guide.tp1Usd?.toFixed(1)})
            </span>
            <button
              type="button"
              data-testid="copy-tp1-btn"
              onClick={() => handleCopy('tp1', guide.tp1Price!)}
              className="p-0.5 rounded hover:bg-emerald-800/70 text-emerald-200 cursor-pointer"
              aria-label="Copy Take Profit 1 price"
              title={isUr ? 'ٹیک پرافٹ 1 کاپی کریں' : 'Copy Take Profit 1'}
            >
              {copiedKey === 'tp1' ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
            </button>
          </div>
        )}

        {guide.tp2Price !== null && (
          <div className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded bg-cyan-950/45 border border-cyan-500/45 whitespace-nowrap">
            <TrendingUp className="w-2.5 h-2.5 text-cyan-300 shrink-0" />
            <span className="text-[9.5px] text-cyan-300 font-bold">TP2:</span>
            <span className="text-white font-bold">{formatPrice(guide.tp2Price, decimals)}</span>
            <span className="text-cyan-200/90 text-[9px]">
              (+{guide.tp2Pips?.toFixed(0)}p/${guide.tp2Usd?.toFixed(1)})
            </span>
            <button
              type="button"
              data-testid="copy-tp2-btn"
              onClick={() => handleCopy('tp2', guide.tp2Price!)}
              className="p-0.5 rounded hover:bg-cyan-800/70 text-cyan-200 cursor-pointer"
              aria-label="Copy Take Profit 2 price"
              title={isUr ? 'ٹیک پرافٹ 2 کاپی کریں' : 'Copy Take Profit 2'}
            >
              {copiedKey === 'tp2' ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
            </button>
          </div>
        )}

        <button
          type="button"
          data-testid="forex-lot-cycle-btn"
          onClick={handleCycleLot}
          className="px-1.5 py-[1px] rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-600/80 text-[9px] text-cyan-200 font-bold whitespace-nowrap cursor-pointer"
          title={
            isUr
              ? `لاٹ سائز تبدیل کریں (ابھی ${guide.lotSize} لاٹ) — Exness/MT5 کے برابر رکھیں`
              : `Tap to change lot size (now ${guide.lotSize} lot) to match Exness/MT5`
          }
        >
          {guide.rr1 ? `R:R ${guide.rr1} · ` : ''}
          {guide.lotSize}L
        </button>
      </div>
    </div>
  );
};
