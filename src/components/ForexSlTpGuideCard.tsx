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

  const effectiveLot = lotSize ?? readSavedLotSize();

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
      className="mt-2 rounded-md border border-cyan-500/45 bg-[#07111a]/95 p-2.5 sm:p-3 text-slate-100 shadow-[0_0_24px_rgba(0,229,255,0.08)]"
    >
      {/* Top Header: Plain Title + Live Pips Covered */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Target className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-300 shrink-0" />
          <span className={`text-[11px] sm:text-xs font-extrabold tracking-wide text-cyan-100 ${isUr ? 'urdu-text' : 'uppercase'}`}>
            {isUr
              ? `${assetName} · سٹاپ لاس اور ٹیک پرافٹ گائیڈ`
              : `${assetName} · Stop Loss & Take Profit Guide`}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600/70 text-[9.5px] font-mono font-bold text-slate-200 whitespace-nowrap">
            {guide.direction === 'UP' ? (isUr ? 'BUY (اوپر)' : 'BUY') : isUr ? 'SELL (نیچے)' : 'SELL'}
          </span>
        </div>

        <div className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[10.5px] sm:text-xs">
          <span
            data-testid="forex-live-pips-badge"
            className={`px-2 py-0.5 rounded border font-extrabold whitespace-nowrap ${
              livePos
                ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-200'
                : liveNeg
                  ? 'bg-red-950/90 border-red-400/70 text-red-200'
                  : 'bg-slate-800 border-slate-600 text-slate-200'
            }`}
          >
            {signedPipsLabel} · {signedUsdLabel}
          </span>
          {isLiveTrade && (
            <span className={`hidden sm:inline text-[10px] font-semibold ${livePos ? 'text-emerald-300' : liveNeg ? 'text-red-300' : 'text-slate-300'} ${isUr ? 'urdu-text' : ''}`}>
              {statusText}
            </span>
          )}
        </div>
      </div>

      {/* Live Pips Progress Track: SL <--- Entry ---> TP1 */}
      {guide.slPrice !== null && guide.tp1Price !== null && (
        <div className="mb-2.5">
          <div className="flex items-center justify-between text-[9.5px] font-mono tabular-nums text-slate-400 mb-1">
            <span className="text-red-300 font-bold">
              {isUr ? 'سٹاپ لاس' : 'SL'} (-{guide.slPips?.toFixed(1)}p)
            </span>
            <span className="text-slate-300">
              {isUr ? 'انٹری' : 'Entry'} {formatPrice(guide.entryPrice, decimals)}
            </span>
            <span className="text-emerald-300 font-bold">
              {isUr ? 'ٹیک پرافٹ 1' : 'TP1'} (+{guide.tp1Pips?.toFixed(1)}p)
            </span>
          </div>
          <div className="relative h-2 w-full rounded-full bg-slate-900 border border-slate-700/80 overflow-hidden">
            <div className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-red-500/35 to-transparent" />
            <div className="absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-emerald-500/35 to-transparent" />
            <div className="absolute inset-y-0 left-1/2 w-[1.5px] bg-slate-300/80" />
            <div
              className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full border-2 border-white shadow ${
                livePos ? 'bg-emerald-400' : liveNeg ? 'bg-red-400' : 'bg-cyan-300'
              }`}
              style={{ left: `${guide.barPositionPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Actionable Price Boxes: Exact values to enter in MT5 / Exness */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {/* Stop Loss Box */}
        {guide.slPrice !== null && (
          <div className="rounded border border-red-500/55 bg-red-950/35 px-2.5 py-2 flex flex-col gap-1 min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className={`inline-flex items-center gap-1 text-[10px] sm:text-[10.5px] font-bold text-red-200 ${isUr ? 'urdu-text' : ''}`}>
                <ShieldAlert className="w-3 h-3 shrink-0" />
                {isUr ? 'سٹاپ لاس اتنا رکھیں' : 'Set Stop Loss (Max Loss)'}
              </span>
              <button
                type="button"
                data-testid="copy-sl-btn"
                onClick={() => handleCopy('sl', guide.slPrice!)}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-900/60 hover:bg-red-800/80 text-[9.5px] font-mono text-red-100 cursor-pointer shrink-0"
                aria-label="Copy Stop Loss price"
              >
                {copiedKey === 'sl' ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                {copiedKey === 'sl' ? (isUr ? 'کاپی' : 'Copied') : isUr ? 'کاپی' : 'Copy'}
              </button>
            </div>
            <div className="text-sm sm:text-base font-mono font-black text-white tabular-nums">
              {formatPrice(guide.slPrice, decimals)}
            </div>
            <div className="text-[10px] font-mono text-red-200/95 tabular-nums">
              -{guide.slPips?.toFixed(1)} pips · -${guide.slUsd?.toFixed(2)} ({guide.lotSize} lot)
            </div>
          </div>
        )}

        {/* Take Profit 1 Box */}
        {guide.tp1Price !== null && (
          <div className="rounded border border-emerald-500/60 bg-emerald-950/35 px-2.5 py-2 flex flex-col gap-1 min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className={`inline-flex items-center gap-1 text-[10px] sm:text-[10.5px] font-bold text-emerald-200 ${isUr ? 'urdu-text' : ''}`}>
                <Target className="w-3 h-3 shrink-0" />
                {isUr ? 'ٹیک پرافٹ 1 (محفوظ)' : 'Set Take Profit 1 (Safe)'}
              </span>
              <button
                type="button"
                data-testid="copy-tp1-btn"
                onClick={() => handleCopy('tp1', guide.tp1Price!)}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-900/60 hover:bg-emerald-800/80 text-[9.5px] font-mono text-emerald-100 cursor-pointer shrink-0"
                aria-label="Copy Take Profit 1 price"
              >
                {copiedKey === 'tp1' ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                {copiedKey === 'tp1' ? (isUr ? 'کاپی' : 'Copied') : isUr ? 'کاپی' : 'Copy'}
              </button>
            </div>
            <div className="text-sm sm:text-base font-mono font-black text-white tabular-nums">
              {formatPrice(guide.tp1Price, decimals)}
            </div>
            <div className="text-[10px] font-mono text-emerald-200/95 tabular-nums">
              +{guide.tp1Pips?.toFixed(1)} pips · +${guide.tp1Usd?.toFixed(2)}
              {guide.rr1 ? ` · R:R ${guide.rr1}` : ''}
            </div>
          </div>
        )}

        {/* Take Profit 2 Box */}
        {guide.tp2Price !== null && (
          <div className="rounded border border-cyan-500/55 bg-cyan-950/35 px-2.5 py-2 flex flex-col gap-1 min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className={`inline-flex items-center gap-1 text-[10px] sm:text-[10.5px] font-bold text-cyan-200 ${isUr ? 'urdu-text' : ''}`}>
                <TrendingUp className="w-3 h-3 shrink-0" />
                {isUr ? 'ٹیک پرافٹ 2 (بڑا ہدف)' : 'Take Profit 2 (Full Move)'}
              </span>
              <button
                type="button"
                data-testid="copy-tp2-btn"
                onClick={() => handleCopy('tp2', guide.tp2Price!)}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-cyan-900/60 hover:bg-cyan-800/80 text-[9.5px] font-mono text-cyan-100 cursor-pointer shrink-0"
                aria-label="Copy Take Profit 2 price"
              >
                {copiedKey === 'tp2' ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                {copiedKey === 'tp2' ? (isUr ? 'کاپی' : 'Copied') : isUr ? 'کاپی' : 'Copy'}
              </button>
            </div>
            <div className="text-sm sm:text-base font-mono font-black text-white tabular-nums">
              {formatPrice(guide.tp2Price, decimals)}
            </div>
            <div className="text-[10px] font-mono text-cyan-200/95 tabular-nums">
              +{guide.tp2Pips?.toFixed(1)} pips · +${guide.tp2Usd?.toFixed(2)}
              {guide.rr2 ? ` · R:R ${guide.rr2}` : ''}
              {guide.tp3Price !== null && guide.tp3Pips !== null
                ? ` · TP3 ${guide.tp3Pips.toFixed(0)}p`
                : ''}
            </div>
          </div>
        )}
      </div>

      {/* Plain Beginner Explanation Footer */}
      <p className={`mt-2 text-[10px] sm:text-[11px] text-slate-300 leading-snug ${isUr ? 'urdu-text' : ''}`}>
        {isUr
          ? `اپنے MT5 / Exness میں اوپر دیا گیا سٹاپ لاس (${guide.slPrice !== null ? formatPrice(guide.slPrice, decimals) : '—'}) اور ٹیک پرافٹ (${guide.tp1Price !== null ? formatPrice(guide.tp1Price, decimals) : '—'}) بالکل یہی رکھ دیں۔ یہ ٹریڈ محفوظ ٹارگٹ تک ${guide.tp1Pips?.toFixed(1) ?? '—'} pips${guide.tp2Pips ? ` اور بڑے ٹارگٹ تک ${guide.tp2Pips.toFixed(1)} pips` : ''} کور کر رہی ہے (لاٹ ${guide.lotSize} کے حساب سے تخمینہ)۔`
          : `Enter these exact Stop Loss (${guide.slPrice !== null ? formatPrice(guide.slPrice, decimals) : '—'}) and Take Profit (${guide.tp1Price !== null ? formatPrice(guide.tp1Price, decimals) : '—'}) prices in MT5 / Exness. Covers ${guide.tp1Pips?.toFixed(1) ?? '—'} pips to TP1${guide.tp2Pips ? ` and ${guide.tp2Pips.toFixed(1)} pips to TP2` : ''} (est. at ${guide.lotSize} lot).`}
      </p>
    </div>
  );
};
