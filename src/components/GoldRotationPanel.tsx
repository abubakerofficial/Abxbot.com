import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, RotateCw, ShieldAlert, Zap } from 'lucide-react';
import type { Candle, Language, TechnicalSummary } from '../types/trading';
import type { BlueprintLevelLine, BlueprintZoneBox } from '../utils/chartBlueprint';
import {
  computeGoldProfitLockPlan,
  detectGoldMarketRegime,
  evaluateGoldTwoStageEntry,
  loadGoldRotationState,
  recordGoldStrategyOutcome,
  saveGoldRotationState,
  selectGoldActiveAndBackupStrategy,
  type GoldRotationState,
} from '../utils/goldRotationEngine';
import { speakTradeVoice } from '../utils/pipWidget';

interface GoldRotationPanelProps {
  candles: Candle[];
  spotPrice: number;
  technical: TechnicalSummary;
  zones: BlueprintZoneBox[];
  levels: BlueprintLevelLine[];
  newsFreezeActive: boolean;
  signalDirection?: 'UP' | 'DOWN' | null;
  entryPriceOverride?: number | null;
  stopLossOverride?: number | null;
  nowMs: number;
  lang: Language;
}

function isVoiceAlertsEnabled(): boolean {
  try {
    return window.localStorage.getItem('ab_bot_voice_alerts_v1') !== '0';
  } catch {
    return true;
  }
}

export const GoldRotationPanel: React.FC<GoldRotationPanelProps> = ({
  candles,
  spotPrice,
  technical,
  zones,
  levels,
  newsFreezeActive,
  signalDirection,
  entryPriceOverride,
  stopLossOverride,
  nowMs,
  lang,
}) => {
  const isUr = lang === 'ur';
  const [rotationState, setRotationState] = useState<GoldRotationState>(() =>
    loadGoldRotationState()
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const lastSpokenKeyRef = useRef<string>('');
  const lastSpokenAtRef = useRef<number>(0);

  const regime = useMemo(
    () =>
      detectGoldMarketRegime({
        candles,
        ema9: technical.ema9,
        ema21: technical.ema21,
        ema50: technical.ema50,
        atr14: technical.atr14,
        newsFreezeActive,
      }),
    [candles, technical.ema9, technical.ema21, technical.ema50, technical.atr14, newsFreezeActive]
  );

  const selection = useMemo(
    () => selectGoldActiveAndBackupStrategy(regime.regime, rotationState, nowMs),
    [regime.regime, rotationState, nowMs]
  );

  const twoStage = useMemo(
    () =>
      evaluateGoldTwoStageEntry({
        spot: spotPrice,
        candles,
        zones,
        levels,
        regime,
      }),
    [spotPrice, candles, zones, levels, regime]
  );

  // Trigger short Charon voice alert on Stage 1 APPROACHING (deduplicated per zone + 45s cooldown)
  useEffect(() => {
    if (
      twoStage.stage !== 'APPROACHING' ||
      !twoStage.voiceDedupeKey ||
      !twoStage.voiceTextEn ||
      !isVoiceAlertsEnabled()
    ) {
      return;
    }
    const now = Date.now();
    if (
      lastSpokenKeyRef.current === twoStage.voiceDedupeKey &&
      now - lastSpokenAtRef.current < 45_000
    ) {
      return;
    }
    lastSpokenKeyRef.current = twoStage.voiceDedupeKey;
    lastSpokenAtRef.current = now;
    speakTradeVoice(
      isUr && twoStage.voiceTextUr ? twoStage.voiceTextUr : twoStage.voiceTextEn,
      lang,
      'PRE_ALERT',
      twoStage.voiceDedupeKey,
      { dedupeWindowMs: 45_000 }
    );
  }, [twoStage.stage, twoStage.voiceDedupeKey, twoStage.voiceTextEn, twoStage.voiceTextUr, lang, isUr]);

  // Anchor Profit-Lock plan strictly to live signal/stage direction and nearest matching OB/FVG zone
  const effectiveDir: 'UP' | 'DOWN' =
    signalDirection ??
    twoStage.direction ??
    (technical.trend === 'DOWNTREND' ? 'DOWN' : 'UP');
  const matchingZone = useMemo(() => {
    if (zones.length === 0) return null;
    const match = zones.find((z) =>
      effectiveDir === 'UP'
        ? z.type === 'BULL_OB' || z.type === 'BULL_FVG'
        : z.type === 'BEAR_OB' || z.type === 'BEAR_FVG'
    );
    return match ?? zones[0];
  }, [zones, effectiveDir]);

  const effectiveEntry =
    typeof entryPriceOverride === 'number' && entryPriceOverride > 0
      ? entryPriceOverride
      : spotPrice;

  const profitLock = useMemo(() => {
    if (!Number.isFinite(effectiveEntry) || effectiveEntry <= 0) return null;
    return computeGoldProfitLockPlan({
      direction: effectiveDir,
      entryPrice: effectiveEntry,
      currentPrice: spotPrice > 0 ? spotPrice : effectiveEntry,
      zone: matchingZone,
      providedStopLoss: stopLossOverride,
    });
  }, [effectiveDir, effectiveEntry, spotPrice, matchingZone, stopLossOverride]);

  const handleLogOutcome = (outcome: 'WIN' | 'LOSS' | 'MISS') => {
    setRotationState((prev) => {
      const next = recordGoldStrategyOutcome(prev, selection.active.id, outcome, Date.now());
      saveGoldRotationState(next);
      return next;
    });
  };

  const handleCopy = (key: string, value: number) => {
    const text = value.toFixed(2);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1400);
  };

  const regimeClass =
    regime.regime === 'NEWS_SPIKE'
      ? 'bg-red-950/85 border-red-400/75 text-red-200 animate-pulse'
      : regime.regime === 'TRENDING'
        ? 'bg-emerald-950/75 border-emerald-400/60 text-emerald-200'
        : 'bg-amber-950/75 border-amber-400/60 text-amber-200';

  const stageClass =
    twoStage.stage === 'INSTANT_FIRE'
      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100 animate-pulse'
      : twoStage.stage === 'APPROACHING'
        ? 'bg-amber-500/25 border-amber-400 text-amber-100'
        : twoStage.stage === 'NEWS_HOLD'
          ? 'bg-red-500/25 border-red-400 text-red-100'
          : 'bg-slate-900 border-slate-700 text-slate-300';

  return (
    <div
      data-testid="xau-rotation-panel"
      dir={isUr ? 'rtl' : 'ltr'}
      className="border-t border-amber-500/35 bg-[#0c1117] px-3 py-2 flex flex-col gap-1.5 text-[10.5px]"
    >
      {/* Row 1: Regime + ACTIVE | BACKUP Rotation Badge + Outcome Quick-Log */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="px-1.5 py-0.5 rounded-[3px] bg-amber-500/20 border border-amber-400/55 text-amber-200 font-mono text-[9.5px] font-black whitespace-nowrap">
            XAUUSD MT5
          </span>

          <span
            data-testid="xau-active-backup-badge"
            className="px-2 py-0.5 rounded-[3px] bg-slate-900 border border-cyan-500/45 text-cyan-100 font-mono text-[9.5px] font-bold whitespace-nowrap"
          >
            ACTIVE: <b className="text-emerald-300">{selection.active.label}</b>
            <span className="text-slate-500 mx-1">|</span>
            BACKUP: <b className="text-amber-200">{selection.backup.label}</b>
          </span>

          <span
            data-testid="xau-regime-badge"
            className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[9.5px] font-extrabold whitespace-nowrap ${regimeClass} ${isUr ? 'urdu-text' : ''}`}
          >
            {isUr ? regime.labelUr : regime.labelEn}
          </span>

          {selection.demotedIds.length > 0 && (
            <span
              data-testid="xau-demoted-count"
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[3px] bg-rose-950/70 border border-rose-400/45 text-rose-200 font-mono text-[9px] font-bold whitespace-nowrap"
              title="Strategies paused for 15 minutes after 2 consecutive losses or misses"
            >
              <RotateCw className="w-2.5 h-2.5" />
              {selection.demotedIds.length} paused (15m)
            </span>
          )}
        </div>

        {/* Manual Broker Outcome / Auto-Demote Trigger */}
        <div className="flex items-center gap-1 shrink-0 font-mono text-[9.5px]">
          <span className="hidden sm:inline text-slate-400 mr-0.5">
            {isUr ? 'نتیجہ:' : 'Log:'}
          </span>
          <button
            type="button"
            data-testid="xau-log-win-btn"
            onClick={() => handleLogOutcome('WIN')}
            className="px-1.5 py-0.5 rounded bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-500/50 text-emerald-200 font-bold cursor-pointer"
          >
            W
          </button>
          <button
            type="button"
            data-testid="xau-log-loss-btn"
            onClick={() => handleLogOutcome('LOSS')}
            className="px-1.5 py-0.5 rounded bg-rose-950/80 hover:bg-rose-900 border border-rose-500/50 text-rose-200 font-bold cursor-pointer"
            title="2 consecutive losses auto-rotate for 15 minutes"
          >
            L
          </button>
          <button
            type="button"
            data-testid="xau-log-miss-btn"
            onClick={() => handleLogOutcome('MISS')}
            className="px-1.5 py-0.5 rounded bg-amber-950/80 hover:bg-amber-900 border border-amber-500/50 text-amber-200 font-bold cursor-pointer"
            title="2 consecutive misses auto-rotate for 15 minutes"
          >
            Miss
          </button>
        </div>
      </div>

      {/* Row 2: Zero-Lag 2-Stage Entry Status + Exness/MT5 1-Tap Copy Profit-Lock Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          data-testid="xau-two-stage-badge"
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] border font-mono text-[9.5px] font-bold ${stageClass} ${isUr ? 'urdu-text' : ''}`}
        >
          {twoStage.stage === 'INSTANT_FIRE' ? (
            <Zap className="w-3 h-3 shrink-0" />
          ) : twoStage.stage === 'NEWS_HOLD' ? (
            <ShieldAlert className="w-3 h-3 shrink-0" />
          ) : null}
          {isUr ? twoStage.reasonUr : twoStage.reasonEn}
        </span>

        {profitLock && (
          <div
            data-testid="xau-profit-lock-strip"
            className="flex flex-wrap items-center gap-1.5 font-mono text-[9.5px] sm:text-[10px] tabular-nums"
          >
            {(
              [
                { key: 'entry', label: 'ENTRY', price: profitLock.entryPrice, cls: 'bg-slate-900 border-slate-600 text-slate-100' },
                { key: 'sl', label: `SL (-${profitLock.slPips.toFixed(0)}p)`, price: profitLock.stopLoss, cls: 'bg-red-950/55 border-red-500/55 text-red-200' },
                { key: 'tp1', label: 'TP1 1:1.5', price: profitLock.tp1, cls: 'bg-emerald-950/55 border-emerald-500/55 text-emerald-200' },
                { key: 'tp2', label: 'TP2 1:2.5', price: profitLock.tp2, cls: 'bg-cyan-950/55 border-cyan-500/55 text-cyan-200' },
                { key: 'tp3', label: 'TP3 1:4', price: profitLock.tp3, cls: 'bg-violet-950/55 border-violet-500/55 text-violet-200' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                data-testid={`xau-copy-${item.key}-btn`}
                onClick={() => handleCopy(item.key, item.price)}
                className={`inline-flex items-center gap-1 px-1.5 py-[2px] rounded border cursor-pointer hover:brightness-125 whitespace-nowrap ${item.cls}`}
                title={`Copy ${item.label} for Exness MT5`}
              >
                <span className="opacity-80">{item.label}:</span>
                <b className="text-white">{item.price.toFixed(2)}</b>
                {copiedKey === item.key ? (
                  <Check className="w-2.5 h-2.5 text-emerald-300" />
                ) : (
                  <Copy className="w-2.5 h-2.5 opacity-75" />
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Row 3: Clear Breakeven Reminder (Glows when TP1 hits) */}
      {profitLock && (
        <div
          data-testid="xau-breakeven-note"
          className={`px-2 py-1 rounded border text-[10px] font-semibold flex items-center gap-1.5 ${
            profitLock.breakevenActive
              ? 'bg-emerald-950/85 border-emerald-400 text-emerald-100 animate-pulse'
              : 'bg-slate-900/70 border-slate-800 text-slate-300'
          } ${isUr ? 'urdu-text' : ''}`}
        >
          <span className="font-mono text-[9px] px-1 py-[1px] rounded bg-black/40 border border-current/30 uppercase shrink-0">
            BE
          </span>
          <span>{isUr ? profitLock.breakevenNoteUr : profitLock.breakevenNoteEn}</span>
        </div>
      )}
    </div>
  );
};
