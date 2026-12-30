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
  timeframeLabel?: string;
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

function readSavedLeverage(): number {
  try {
    const raw = Number(localStorage.getItem('ab_bot_fx_leverage'));
    if ([100, 200, 500, 1000].includes(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return 500;
}

const LOT_PRESETS = [0.01, 0.05, 0.1, 0.5, 1] as const;
const LEVERAGE_PRESETS = [100, 200, 500, 1000] as const;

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
  timeframeLabel,
  isLiveTrade,
  lang,
}) => {
  const [copiedKey, setCopiedKey] = useState<'sl' | 'tp1' | 'tp2' | 'tp3' | null>(null);
  const [savedLot, setSavedLot] = useState<number>(() => readSavedLotSize());
  const [leverage, setLeverage] = useState<number>(() => readSavedLeverage());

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

  const handleCycleLeverage = () => {
    const idx = LEVERAGE_PRESETS.findIndex((v) => v === leverage);
    const next = LEVERAGE_PRESETS[(idx + 1) % LEVERAGE_PRESETS.length];
    setLeverage(next);
    try {
      localStorage.setItem('ab_bot_fx_leverage', String(next));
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
        leverage,
      }),
    [symbol, direction, entryPrice, currentPrice, stopLoss, takeProfit1, takeProfit2, takeProfit3, effectiveLot, leverage]
  );

  if (!guide || (guide.slPrice === null && guide.tp1Price === null)) return null;

  const handleCopy = (key: 'sl' | 'tp1' | 'tp2' | 'tp3', val: number) => {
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
  const tfText = timeframeLabel ? timeframeLabel.toUpperCase() : '';

  const statusText =
    guide.statusZone === 'TP2_HIT'
      ? isUr
        ? 'ٹیک پرافٹ 2 مکمل!'
        : 'TP2 TARGET HIT!'
      : guide.statusZone === 'TP1_HIT'
        ? isUr
          ? 'ٹیک پرافٹ 1 مکمل — SL بریک ایون+ کریں'
          : 'TP1 HIT — MOVE SL TO BE+'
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
      className="mt-1 px-2.5 py-2 rounded-lg border border-cyan-500/45 bg-[#07111a]/95 text-slate-100 flex flex-col gap-1.5 text-[10px] sm:text-[11px] font-mono tabular-nums shadow-[0_0_16px_rgba(0,229,255,0.06)]"
    >
      {/* Top Row: Direction, Timeframe, Live Pips/$, Margin, Lot & Leverage */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
          <span
            className={`px-1.5 py-[1px] rounded text-[9.5px] font-extrabold whitespace-nowrap border ${
              guide.direction === 'UP'
                ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-300'
                : 'bg-red-950/80 border-red-500/60 text-red-300'
            }`}
          >
            {isLiveTrade
              ? `${guide.direction === 'UP' ? 'LIVE BUY' : 'LIVE SELL'}${tfText ? ` · ${tfText}` : ''}`
              : `${guide.direction === 'UP' ? 'PLAN BUY' : 'PLAN SELL'}${tfText ? ` · ${tfText}` : ''}`}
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
              : `${isUr ? 'انٹری:' : 'Entry:'} ${formatPrice(guide.entryPrice, decimals)}`}
          </span>

          <span
            data-testid="forex-margin-badge"
            className="px-1.5 py-[1px] rounded bg-amber-950/55 border border-amber-500/45 text-amber-200 text-[9.5px] font-bold whitespace-nowrap"
          >
            {isUr ? 'مارجن:' : 'Margin:'} ~${guide.marginRequiredUsd.toFixed(2)}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="forex-lot-cycle-btn"
            onClick={handleCycleLot}
            className="px-1.5 py-[1px] rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-600/80 text-[9.5px] text-cyan-200 font-bold whitespace-nowrap cursor-pointer"
            title={
              isUr
                ? `لاٹ سائز تبدیل کریں (ابھی ${guide.lotSize} لاٹ) — Exness/MT5 کے برابر رکھیں`
                : `Tap to change lot size (now ${guide.lotSize} lot) to match Exness/MT5`
            }
          >
            {guide.lotSize}L (${guide.pipValueUsd.toFixed(2)}/p)
          </button>
          <button
            type="button"
            data-testid="forex-leverage-cycle-btn"
            onClick={handleCycleLeverage}
            className="px-1.5 py-[1px] rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-600/80 text-[9.5px] text-amber-200 font-bold whitespace-nowrap cursor-pointer"
            title={isUr ? 'لیوریج تبدیل کریں' : 'Tap to change leverage (Exness/MT5)'}
          >
            1:{guide.leverage}
          </button>
        </div>
      </div>

      {/* Middle Row: Clear Beginner-Friendly SL / TP1 / TP2 / TP3 Grid */}
      <div className="ab-sltp-grid grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {guide.slPrice !== null && (
          <div className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-red-950/45 border border-red-500/45 min-w-0">
            <div className="min-w-0">
              <div className={`flex items-center gap-1 text-[9px] text-red-300 font-bold ${isUr ? 'urdu-text' : ''}`}>
                <ShieldAlert className="w-2.5 h-2.5 shrink-0" />
                <span>{isUr ? 'SL (لاس حد)' : 'SL (Max Loss)'}</span>
              </div>
              <div className="text-white font-bold text-[10.5px] truncate">{formatPrice(guide.slPrice, decimals)}</div>
              <div className="text-red-200/90 text-[9px]">
                -{guide.slPips?.toFixed(1)}p · -${guide.slUsd?.toFixed(2)}
              </div>
            </div>
            <button
              type="button"
              data-testid="copy-sl-btn"
              onClick={() => handleCopy('sl', guide.slPrice!)}
              className="p-1 rounded hover:bg-red-800/70 text-red-200 cursor-pointer shrink-0"
              aria-label="Copy Stop Loss price"
            >
              {copiedKey === 'sl' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            </button>
          </div>
        )}

        {guide.tp1Price !== null && (
          <div className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-emerald-950/45 border border-emerald-500/50 min-w-0">
            <div className="min-w-0">
              <div className={`flex items-center gap-1 text-[9px] text-emerald-300 font-bold ${isUr ? 'urdu-text' : ''}`}>
                <Target className="w-2.5 h-2.5 shrink-0" />
                <span>{isUr ? `TP1 (${guide.rr1 ?? ''})` : `TP1 (${guide.rr1 ?? ''})`}</span>
              </div>
              <div className="text-white font-bold text-[10.5px] truncate">{formatPrice(guide.tp1Price, decimals)}</div>
              <div className="text-emerald-200/95 text-[9px]">
                +{guide.tp1Pips?.toFixed(1)}p · +${guide.tp1Usd?.toFixed(2)}
              </div>
            </div>
            <button
              type="button"
              data-testid="copy-tp1-btn"
              onClick={() => handleCopy('tp1', guide.tp1Price!)}
              className="p-1 rounded hover:bg-emerald-800/70 text-emerald-200 cursor-pointer shrink-0"
              aria-label="Copy Take Profit 1 price"
            >
              {copiedKey === 'tp1' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            </button>
          </div>
        )}

        {guide.tp2Price !== null && (
          <div className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-cyan-950/45 border border-cyan-500/45 min-w-0">
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[9px] text-cyan-300 font-bold">
                <TrendingUp className="w-2.5 h-2.5 shrink-0" />
                <span>TP2 ({guide.rr2 ?? ''})</span>
              </div>
              <div className="text-white font-bold text-[10.5px] truncate">{formatPrice(guide.tp2Price, decimals)}</div>
              <div className="text-cyan-200/95 text-[9px]">
                +{guide.tp2Pips?.toFixed(1)}p · +${guide.tp2Usd?.toFixed(2)}
              </div>
            </div>
            <button
              type="button"
              data-testid="copy-tp2-btn"
              onClick={() => handleCopy('tp2', guide.tp2Price!)}
              className="p-1 rounded hover:bg-cyan-800/70 text-cyan-200 cursor-pointer shrink-0"
              aria-label="Copy Take Profit 2 price"
            >
              {copiedKey === 'tp2' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            </button>
          </div>
        )}

        {guide.tp3Price !== null && (
          <div className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-violet-950/45 border border-violet-500/45 min-w-0">
            <div className="min-w-0">
              <div className={`flex items-center gap-1 text-[9px] text-violet-300 font-bold ${isUr ? 'urdu-text' : ''}`}>
                <TrendingUp className="w-2.5 h-2.5 shrink-0" />
                <span>{isUr ? 'TP3 (رنر)' : 'TP3 (Runner)'}</span>
              </div>
              <div className="text-white font-bold text-[10.5px] truncate">{formatPrice(guide.tp3Price, decimals)}</div>
              <div className="text-violet-200/95 text-[9px]">
                +{guide.tp3Pips?.toFixed(1)}p · +${guide.tp3Usd?.toFixed(2)}
              </div>
            </div>
            <button
              type="button"
              data-testid="copy-tp3-btn"
              onClick={() => handleCopy('tp3', guide.tp3Price!)}
              className="p-1 rounded hover:bg-violet-800/70 text-violet-200 cursor-pointer shrink-0"
              aria-label="Copy Take Profit 3 price"
            >
              {copiedKey === 'tp3' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            </button>
          </div>
        )}
      </div>

      {/* Bottom Simple Line for New Traders */}
      <div className={`flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[9.5px] text-slate-300 ${isUr ? 'urdu-text' : ''}`}>
        <span>
          {isUr
            ? `${assetName} · ${guide.lotSize} لاٹ (لیوریج 1:${guide.leverage}) پر تقریباً $${guide.marginRequiredUsd.toFixed(2)} مارجن لگے گا — 1 pip = $${guide.pipValueUsd.toFixed(2)}۔`
            : `${assetName} · ${guide.lotSize} Lot (1:${guide.leverage}) uses ~$${guide.marginRequiredUsd.toFixed(2)} margin — 1 pip = $${guide.pipValueUsd.toFixed(2)}.`}
        </span>
        {isLiveTrade && (
          <span className={`font-bold ${livePos ? 'text-emerald-300' : liveNeg ? 'text-red-300' : 'text-cyan-200'}`}>
            {statusText}
          </span>
        )}
      </div>

      {(() => {
        let acctBal = 100;
        try {
          const sb = Number(localStorage.getItem('ab_bot_fx_balance_usd'));
          if (Number.isFinite(sb) && sb >= 20) acctBal = sb;
        } catch {
          // ignore
        }
        const riskPct = guide.slUsd !== null ? (guide.slUsd / Math.max(20, acctBal)) * 100 : 0;
        if (guide.slUsd === null || riskPct <= 5.5) return null;
        return (
          <div
            data-testid="forex-high-risk-warning"
            className={`px-2 py-1 rounded bg-red-950/75 border border-red-400/75 text-red-100 text-[9.5px] sm:text-[10px] font-bold flex items-center gap-1.5 ${
              isUr ? 'urdu-text' : ''
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 text-red-300 shrink-0" />
            <span>
              {isUr
                ? `خطرہ: اس SL کا نقصان $${guide.slUsd.toFixed(2)} ہے (${riskPct.toFixed(0)}% آف $${acctBal} اکاؤنٹ) — لاٹ سائز 0.01L رکھیں یا ٹریڈ چھوڑ دیں!`
                : `HIGH RISK: SL loss is $${guide.slUsd.toFixed(2)} (${riskPct.toFixed(0)}% of $${acctBal} balance) — drop to 0.01L or skip trade!`}
            </span>
          </div>
        );
      })()}
    </div>
  );
};
