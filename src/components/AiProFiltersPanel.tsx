import React from 'react';
import {
  Activity,
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import type {
  AISignal,
  Candle,
  Language,
  MarketIntelligenceReport,
  MultiHorizonReport,
  Timeframe,
} from '../types/trading';
import type { LivePatternReadout } from '../utils/patternEngine';
import { formatPrice } from '../utils/indicators';
import {
  type AiProFiltersConfig,
  evaluateAiProFiltersSuite,
  loadAiProFiltersConfig,
  resolveAutoProConfig,
  saveAiProFiltersConfig,
} from '../utils/aiProFilters';
import { evaluateAnalystCouncil150 } from '../utils/analystCouncil';
import { DualAiDebateCard } from './DualAiDebateCard';

interface AiProFiltersPanelProps {
  symbol?: string;
  decimals: number;
  timeframe?: Timeframe;
  expirySeconds?: number;
  livePattern: LivePatternReadout | null;
  signal: AISignal | null;
  candles?: Candle[];
  currentPrice: number;
  nowMs: number;
  otcOnlyMode: boolean;
  marketIntelligence?: MarketIntelligenceReport | null;
  multiHorizon?: MultiHorizonReport | null;
  lang: Language;
  defaultOpen?: boolean;
}

const PAUSE_WINDOWS = [5, 8, 10] as const;

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: () => void;
  label: string;
  testId: string;
}> = ({ checked, onChange, label, testId }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    data-testid={testId}
    onClick={onChange}
    className={`relative inline-flex h-[22px] w-[40px] shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
      checked
        ? 'border-cyan-400/70 bg-cyan-500/35'
        : 'border-slate-600/80 bg-slate-800/90'
    }`}
  >
    <span
      className={`inline-block h-[16px] w-[16px] rounded-full transition-transform ${
        checked ? 'translate-x-[20px] bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.6)]' : 'translate-x-[2px] bg-slate-400'
      }`}
    />
  </button>
);

export const AiProFiltersPanel: React.FC<AiProFiltersPanelProps> = ({
  symbol,
  decimals,
  timeframe = '5m',
  expirySeconds,
  livePattern,
  signal,
  candles,
  currentPrice,
  nowMs,
  otcOnlyMode,
  marketIntelligence,
  multiHorizon,
  lang,
  defaultOpen = false,
}) => {
  const [open, setOpen] = React.useState(defaultOpen);
  const [showRoster, setShowRoster] = React.useState(false);
  const [rosterFilter, setRosterFilter] = React.useState<'ALL' | 'BUY' | 'SELL' | 'WAIT'>('ALL');
  const [config, setConfig] = React.useState<AiProFiltersConfig>(() => loadAiProFiltersConfig());

  const isOtcMode = otcOnlyMode || livePattern?.operatingMode === 'otc';

  const updateConfig = React.useCallback(
    (patch: Partial<AiProFiltersConfig>) => {
      setConfig((prev) => {
        const autoBase = resolveAutoProConfig({ symbol, timeframe, isOtcMode });
        const base = prev.autoPreset === 'CUSTOM' ? prev : autoBase;
        const next: AiProFiltersConfig = { ...base, ...patch, autoPreset: 'CUSTOM' };
        saveAiProFiltersConfig(next);
        return next;
      });
    },
    [symbol, timeframe, isOtcMode]
  );

  const enableAutoPro = React.useCallback(() => {
    const autoCfg = resolveAutoProConfig({ symbol, timeframe, isOtcMode });
    setConfig(autoCfg);
    saveAiProFiltersConfig(autoCfg);
  }, [symbol, timeframe, isOtcMode]);

  const evaluation = React.useMemo(
    () =>
      evaluateAiProFiltersSuite({
        config,
        symbol,
        timeframe,
        expirySeconds,
        livePattern,
        signal,
        candles,
        currentPrice,
        nowMs,
        isOtcMode,
        marketIntelligence,
        multiHorizon,
      }),
    [
      config,
      symbol,
      timeframe,
      expirySeconds,
      livePattern,
      signal,
      candles,
      currentPrice,
      nowMs,
      isOtcMode,
      marketIntelligence,
      multiHorizon,
    ]
  );

  const {
    config: activeConfig,
    perceptron,
    recoveryZones,
    volatilityShield,
    newsPause,
    proReadiness,
  } = evaluation;

  const council = React.useMemo(
    () =>
      evaluateAnalystCouncil150({
        symbol,
        timeframe,
        expirySeconds,
        livePattern,
        candles,
        currentPrice,
        nowMs,
        isOtcMode,
        marketIntelligence,
        multiHorizon,
        includeRoster: showRoster,
      }),
    [symbol, timeframe, expirySeconds, livePattern, candles, currentPrice, nowMs, isOtcMode, marketIntelligence, multiHorizon, showRoster]
  );

  const filteredRoster = React.useMemo(() => {
    if (!showRoster || !council.analysts) return [];
    if (rosterFilter === 'ALL') return council.analysts;
    return council.analysts.filter((a) => a.vote === rosterFilter);
  }, [showRoster, council.analysts, rosterFilter]);

  const isOtc = newsPause.isOtcIndependent;

  const statusToneClass =
    perceptron.displayStatus === 'BUY'
      ? 'border-emerald-500/55 bg-emerald-950/60 text-emerald-200'
      : perceptron.displayStatus === 'SELL'
        ? 'border-red-500/55 bg-red-950/60 text-red-200'
        : 'border-amber-500/55 bg-amber-950/55 text-amber-200';

  const readinessToneClass =
    proReadiness.status === 'A+ TRADE READY'
      ? 'border-emerald-400/70 bg-emerald-950/70 text-emerald-200'
      : proReadiness.status === 'HOLD — NEWS PAUSE' || proReadiness.status === 'HOLD — SPIKE SHIELD'
        ? 'border-red-500/70 bg-red-950/75 text-red-200'
        : proReadiness.status === 'SCANNING'
          ? 'border-cyan-500/45 bg-cyan-950/45 text-cyan-200'
          : 'border-amber-500/60 bg-amber-950/60 text-amber-200';

  const scoreBarColor =
    perceptron.score >= activeConfig.confidenceThreshold
      ? perceptron.direction === 'DOWN'
        ? 'bg-red-400'
        : 'bg-emerald-400'
      : 'bg-amber-400';

  return (
    <div
      data-testid="ai-pro-filters-panel"
      dir={lang === 'ur' ? 'rtl' : 'ltr'}
      className={`cyber-panel cyber-hud rounded-[4px] border-t border-cyan-500/30 text-[11px] ${
        lang === 'ur' ? 'urdu-text' : ''
      }`}
    >
      {/* Always-visible compact header bar */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        data-testid="ai-pro-filters-toggle"
        aria-expanded={open}
        className="w-full px-2 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 hover:bg-[#10222a]/70 transition-colors cursor-pointer text-left"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <Brain className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
          <span className="font-bold font-mono text-[#e6f4f9] whitespace-nowrap text-[11px]">
            AI Pro Filters (Signal Intelligence)
          </span>

          {/* Auto-Pro active badge */}
          <span
            data-testid="ai-pro-mode-badge"
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border font-mono text-[11px] font-bold whitespace-nowrap ${
              proReadiness.autoModeActive
                ? 'border-cyan-400/60 bg-cyan-950/60 text-cyan-200'
                : 'border-slate-600 bg-slate-900/70 text-slate-300'
            }`}
          >
            <Sparkles className="w-3 h-3 shrink-0" />
            {proReadiness.autoModeActive ? 'AUTO-PRO' : 'CUSTOM'}
          </span>

          {/* A+ Readiness Badge */}
          <span
            data-testid="ai-pro-readiness-badge"
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border font-mono text-[11px] font-bold whitespace-nowrap ${readinessToneClass}`}
          >
            {proReadiness.status === 'A+ TRADE READY' && (
              <CheckCircle2 className="w-3 h-3 shrink-0" />
            )}
            {proReadiness.status}
          </span>

          {/* Timeframe → Trade duration match */}
          <span className="px-1.5 py-0.5 rounded-[3px] border border-slate-700/80 bg-slate-900/65 text-slate-200 font-mono text-[11px] font-semibold whitespace-nowrap">
            {proReadiness.timeframeMatchLabel}
          </span>

          {/* Perceptron Confidence Compact Badge */}
          {activeConfig.perceptronEnabled && (
            <span
              data-testid="ai-pro-confidence-badge"
              className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[11px] font-bold tabular-nums whitespace-nowrap ${statusToneClass}`}
            >
              {perceptron.score}% · {proReadiness.alignedCount}/{proReadiness.totalCount} TF
            </span>
          )}

          {/* Chief Owner + 150-Analyst Council Compact Badge */}
          <span
            data-testid="ai-pro-council-badge"
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border font-mono text-[11px] font-bold tabular-nums whitespace-nowrap ${
              council.ownerDecision.verdict === 'HOLD — FIGHTING' ||
              council.ownerDecision.verdict === 'HOLD — TOO LATE'
                ? 'border-amber-400/75 bg-amber-950/75 text-amber-200'
                : council.riskVetoActive
                  ? 'border-red-500/65 bg-red-950/70 text-red-200'
                  : council.ownerDecision.approved
                    ? council.ownerDecision.direction === 'BUY'
                      ? 'border-emerald-400/65 bg-emerald-950/70 text-emerald-200'
                      : 'border-red-400/65 bg-red-950/70 text-red-200'
                    : 'border-slate-600 bg-slate-900/75 text-slate-200'
            }`}
          >
            <Users className="w-3 h-3 shrink-0" />
            {council.ownerDecision.verdict === 'CONFIRM BUY'
              ? `OWNER BUY · ${council.buyVotes}B`
              : council.ownerDecision.verdict === 'CONFIRM SELL'
                ? `OWNER SELL · ${council.sellVotes}S`
                : council.ownerDecision.verdict === 'HOLD — FIGHTING'
                  ? `FIGHTING ${council.ownerDecision.conflictPct}%`
                  : council.ownerDecision.verdict === 'HOLD — TOO LATE'
                    ? `LATE ${council.ownerDecision.stretchRatio}x`
                    : `150: ${council.buyVotes}B / ${council.sellVotes}S`}
          </span>

          {/* Live Spike Radar Compact Pill */}
          {council.spikeRadar.status !== 'NORMAL' && (
            <span
              data-testid="ai-pro-spike-radar-badge"
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border font-mono text-[11px] font-bold tabular-nums whitespace-nowrap ${
                council.spikeRadar.status === 'ACTIVE_SPIKE_UP'
                  ? 'border-emerald-400/80 bg-emerald-950/80 text-emerald-200 animate-pulse'
                  : council.spikeRadar.status === 'ACTIVE_SPIKE_DOWN'
                    ? 'border-red-400/80 bg-red-950/80 text-red-200 animate-pulse'
                    : 'border-amber-400/80 bg-amber-950/80 text-amber-200 animate-pulse'
              }`}
            >
              <AlertTriangle className="w-3 h-3 shrink-0" />
              {council.spikeRadar.headlineEn}
            </span>
          )}

          {/* Volatility Shield Compact Alert */}
          {activeConfig.volatilityShieldEnabled && volatilityShield.active && (
            <span
              data-testid="ai-pro-volatility-badge"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border border-red-500/65 bg-red-950/75 text-red-200 font-mono text-[11px] font-bold whitespace-nowrap animate-pulse"
            >
              <AlertTriangle className="w-3 h-3 shrink-0" />
              HIGH VOLATILITY / SPIKE SHIELD ACTIVE
            </span>
          )}

          {/* Smart News Pause Compact Badge */}
          {activeConfig.newsPauseEnabled && newsPause.active && (
            <span
              data-testid="ai-pro-news-pause-badge"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border border-amber-400/70 bg-amber-950/75 text-amber-200 font-mono text-[11px] font-bold tabular-nums whitespace-nowrap animate-pulse"
            >
              <Clock className="w-3 h-3 shrink-0" />
              NEWS PAUSE {newsPause.countdownText ?? ''}
            </span>
          )}

          {isOtc && (
            <span className="px-1.5 py-0.5 rounded-[3px] border border-cyan-500/35 bg-cyan-950/40 text-cyan-200 font-mono text-[11px] font-semibold whitespace-nowrap">
              {lang === 'ur' ? 'OTC آزاد' : 'OTC Independent'}
            </span>
          )}

          <span
            data-testid="ai-pro-dual-ai-chip"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border border-red-500/45 bg-red-950/45 text-red-100 font-mono text-[10.5px] font-bold whitespace-nowrap"
          >
            <Sparkles className="w-3 h-3 text-cyan-300 shrink-0" />
            {lang === 'ur' ? 'Dual-AI: Primary + DeepSeek' : 'Dual-AI: Primary + DeepSeek'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-slate-400 shrink-0 text-[11px] font-semibold">
          <span className="hidden sm:inline">
            {open
              ? lang === 'ur'
                ? 'چھپائیں'
                : 'Hide Details'
              : lang === 'ur'
                ? 'زونز و تفصیل'
                : 'Zones & Details'}
          </span>
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </div>
      </button>

      {/* Expandable Auto-Pro Zone & Multi-Timeframe Intelligence Panel */}
      {open && (
        <div className="px-2 sm:px-4 pb-3 pt-2.5 border-t border-slate-800/80 space-y-2.5">
          {/* Auto-Pro Banner + One-Click Reset */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-cyan-500/30 bg-[#07131a]/90 px-2.5 py-2">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11.5px] font-bold text-cyan-200">
                <span>
                  {lang === 'ur'
                    ? proReadiness.actionHeadlineUr
                    : proReadiness.actionHeadlineEn}
                </span>
                <span className="text-slate-400 font-semibold">
                  ({proReadiness.autoModeLabel})
                </span>
              </div>
              <div className="text-[11px] text-slate-300">
                {proReadiness.blockReasonEn
                  ? lang === 'ur'
                    ? proReadiness.blockReasonUr
                    : proReadiness.blockReasonEn
                  : lang === 'ur'
                    ? 'سسٹم خودکار سیٹ ہے — جو ٹائم فریم چنیں گے (5m/10m/15m/1H) اسی کی ٹریڈ دے گا۔ کوئی آٹو ایگزیکیوشن نہیں۔'
                    : 'Auto-tuned for Forex safety — matches your selected timeframe (5m/10m/15m/1H) automatically. Signal & analysis only.'}
              </div>
            </div>
            <button
              type="button"
              data-testid="ai-pro-auto-btn"
              onClick={enableAutoPro}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] border font-mono text-[11px] font-bold cursor-pointer transition-colors shrink-0 ${
                proReadiness.autoModeActive
                  ? 'border-emerald-400/60 bg-emerald-950/60 text-emerald-200'
                  : 'border-cyan-400/70 bg-cyan-600/30 text-cyan-100 hover:bg-cyan-500/40'
              }`}
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              {proReadiness.autoModeActive
                ? lang === 'ur'
                  ? 'Auto-Pro فعال ہے'
                  : 'Auto-Pro Active'
                : lang === 'ur'
                  ? 'Auto-Pro آن کریں'
                  : 'Reset to Auto-Pro'}
            </button>
          </div>

          {/* 150-Analyst Backend Consensus Council (10 Desks × 15 Analysts + 43-Book Brain) */}
          <div
            data-testid="ai-pro-council-card"
            className={`rounded-[4px] border p-2.5 space-y-2 ab-3d-tile ${
              council.riskVetoActive
                ? 'border-red-500/60 bg-red-950/25'
                : council.approved
                  ? council.consensusDirection === 'BUY'
                    ? 'border-emerald-400/60 bg-emerald-950/25'
                    : 'border-red-400/60 bg-red-950/25'
                  : 'border-cyan-500/35 bg-[#061117]/90'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-mono text-[11.5px] font-bold text-cyan-100">
                <Users className="w-4 h-4 text-cyan-300 shrink-0" />
                <span>
                  {lang === 'ur'
                    ? '150 الگورتھمک اینالسٹ کونسل (43 کتابیں + بیک اینڈ)'
                    : '150 Algorithmic Analyst Council (Backend + 43 Books)'}
                </span>
              </div>
              <span
                className={`px-2 py-0.5 rounded-[3px] border font-mono text-[11px] font-bold tabular-nums ${
                  council.riskVetoActive
                    ? 'border-red-500/70 bg-red-950/80 text-red-200'
                    : council.approved
                      ? council.consensusDirection === 'BUY'
                        ? 'border-emerald-400/70 bg-emerald-950/80 text-emerald-200'
                        : 'border-red-400/70 bg-red-950/80 text-red-200'
                      : 'border-amber-500/55 bg-amber-950/55 text-amber-200'
                }`}
              >
                {lang === 'ur' ? council.statusLabelUr : council.statusLabelEn}
              </span>
            </div>

            {/* Live Spike Radar & Expected Price-Range Forecast */}
            <div
              data-testid="ai-pro-spike-radar-card"
              className={`rounded-[4px] border px-2.5 py-1.5 font-mono text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                council.spikeRadar.status === 'ACTIVE_SPIKE_UP'
                  ? 'border-emerald-400/70 bg-emerald-950/45 text-emerald-100'
                  : council.spikeRadar.status === 'ACTIVE_SPIKE_DOWN'
                    ? 'border-red-400/70 bg-red-950/45 text-red-100'
                    : council.spikeRadar.status === 'COILING_PRE_SPIKE'
                      ? 'border-amber-400/70 bg-amber-950/40 text-amber-100'
                      : 'border-slate-700/70 bg-slate-900/50 text-slate-300'
              }`}
            >
              <div className="min-w-0">
                <div className="font-bold">
                  {lang === 'ur' ? council.spikeRadar.headlineUr : council.spikeRadar.headlineEn}
                </div>
                <div className="text-[10px] opacity-90">
                  {lang === 'ur' ? council.spikeRadar.actionNoteUr : council.spikeRadar.actionNoteEn}
                </div>
              </div>
              <span className="px-1.5 py-0.5 rounded-[3px] border border-white/20 bg-black/40 text-[10px] font-bold shrink-0">
                {council.spikeRadar.windowLabelEn} · {council.spikeRadar.intensityPct}%
              </span>
            </div>

            {/* Dual-AI Trading Desk: Primary Brain + DeepSeek Parallel Cross-Check */}
            <DualAiDebateCard
              symbol={symbol}
              timeframe={timeframe}
              expirySeconds={expirySeconds}
              isOtcMode={isOtcMode}
              lang={lang}
            />

            {/* TIER 2: Chief Owner / Master Arbitrator Command Card */}
            <div
              data-testid="ai-pro-chief-owner-card"
              className={`rounded-[4px] border-2 px-2.5 py-2 space-y-1.5 font-mono ${
                council.ownerDecision.verdict === 'CONFIRM BUY'
                  ? 'border-emerald-400/80 bg-emerald-950/55 text-emerald-100'
                  : council.ownerDecision.verdict === 'CONFIRM SELL'
                    ? 'border-red-400/80 bg-red-950/55 text-red-100'
                    : council.ownerDecision.verdict === 'HOLD — FIGHTING' ||
                        council.ownerDecision.verdict === 'HOLD — TOO LATE'
                      ? 'border-amber-400/75 bg-amber-950/45 text-amber-100'
                      : council.ownerDecision.verdict === 'HOLD — RISK VETO'
                        ? 'border-red-500/75 bg-red-950/55 text-red-200'
                        : 'border-cyan-400/55 bg-[#061520] text-cyan-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11.5px] font-black tracking-wide">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'ur'
                      ? council.ownerDecision.headlineUr
                      : council.ownerDecision.headlineEn}
                  </span>
                </div>
                <span className="px-1.5 py-0.5 rounded-[3px] border border-white/25 bg-black/40 text-[10px] font-bold">
                  {council.ownerDecision.balanceStatus} · {council.ownerDecision.timingStatus.replace('_', ' ')}
                </span>
              </div>
              <div className="text-[11px] opacity-95">
                {lang === 'ur'
                  ? council.ownerDecision.orderUr
                  : council.ownerDecision.orderEn}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5">
                {council.ownerDecision.checks.map((chk) => (
                  <div
                    key={chk.id}
                    className={`rounded-[3px] border px-1.5 py-1 text-[10.5px] flex items-center justify-between gap-1 ${
                      chk.passed
                        ? 'border-emerald-400/50 bg-emerald-950/45 text-emerald-200'
                        : 'border-red-400/55 bg-red-950/45 text-red-200'
                    }`}
                  >
                    <span className="font-bold truncate">
                      {chk.passed ? '✓ ' : '✗ '}
                      {lang === 'ur' ? chk.labelUr : chk.labelEn}
                    </span>
                    <span className="opacity-90 shrink-0 tabular-nums">{chk.detail}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* TIER 1: 150-Analyst Test & Report Team Distribution Bar */}
            <div className="space-y-1">
              <div className="h-2.5 w-full rounded bg-slate-950 border border-slate-700/80 overflow-hidden flex">
                <div
                  className="h-full bg-emerald-400 transition-all duration-300"
                  style={{ width: `${(council.buyVotes / council.totalAnalysts) * 100}%` }}
                />
                <div
                  className="h-full bg-slate-600/80 transition-all duration-300"
                  style={{ width: `${(council.waitVotes / council.totalAnalysts) * 100}%` }}
                />
                <div
                  className="h-full bg-red-500 transition-all duration-300"
                  style={{ width: `${(council.sellVotes / council.totalAnalysts) * 100}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                <span className="text-emerald-300 font-bold">BUY: {council.buyVotes}/150</span>
                <span className="text-slate-300 font-semibold">WAIT: {council.waitVotes}/150</span>
                <span className="text-red-300 font-bold">SELL: {council.sellVotes}/150</span>
                <span className="text-cyan-200 font-semibold">
                  Target: {council.requiredVotes}/150
                </span>
              </div>
            </div>

            {/* 10 Trading Desks Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {council.desks.map((desk) => {
                const cls = desk.vetoActive
                  ? 'border-red-500/60 bg-red-950/50 text-red-200'
                  : desk.verdict === 'BUY'
                    ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-200'
                    : desk.verdict === 'SELL'
                      ? 'border-red-500/45 bg-red-950/35 text-red-200'
                      : 'border-slate-700/70 bg-slate-900/55 text-slate-300';
                return (
                  <div
                    key={desk.id}
                    className={`rounded-[3px] border px-1.5 py-1 font-mono ${cls}`}
                  >
                    <div className="text-[11px] font-bold truncate">
                      {lang === 'ur' ? desk.labelUr : desk.labelEn}
                    </div>
                    <div className="text-[11px] tabular-nums opacity-90">
                      {desk.vetoActive
                        ? 'VETO'
                        : `${desk.buy}B · ${desk.sell}S · ${desk.wait}W`}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live Forward Market Outlook & Active Trade Setup */}
            <div
              data-testid="ai-pro-council-outlook"
              className={`rounded-[4px] border px-2.5 py-2 space-y-1 font-mono ${
                council.tradePlan.action === 'BUY NOW'
                  ? 'border-emerald-400/70 bg-emerald-950/45 text-emerald-100'
                  : council.tradePlan.action === 'SELL NOW'
                    ? 'border-red-400/70 bg-red-950/45 text-red-100'
                    : council.tradePlan.action === 'HOLD (RISK VETO)'
                      ? 'border-red-500/65 bg-red-950/55 text-red-200'
                      : 'border-cyan-500/40 bg-[#07141d]/95 text-cyan-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5 font-bold">
                  <span className="px-1.5 py-0.5 rounded-[3px] border border-white/25 bg-black/35 text-[10.5px]">
                    {council.tradePlan.action}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-[3px] border border-cyan-400/50 bg-cyan-950/60 text-cyan-200 text-[10.5px]">
                    GRADE {council.tradePlan.grade}
                  </span>
                  <span className="text-slate-300 font-semibold text-[10.5px]">
                    {council.booksPerAnalyst}/{council.booksPerAnalyst} Books · Avg {council.avgExperienceYears}Y Exp
                  </span>
                </div>
                {council.tradePlan.entryZonePrice !== null && (
                  <span className="text-[11px] font-bold text-amber-200 tabular-nums">
                    {lang === 'ur' ? 'اہم لیول:' : 'Key Level:'}{' '}
                    {formatPrice(council.tradePlan.entryZonePrice, decimals)}
                  </span>
                )}
              </div>
              <div className="text-[11px] leading-relaxed opacity-95">
                {lang === 'ur' ? council.tradePlan.outlookUr : council.tradePlan.outlookEn}
              </div>
              <div className="text-[10.5px] text-slate-300">
                {lang === 'ur' ? council.tradePlan.nextStepUr : council.tradePlan.nextStepEn}
              </div>
            </div>

            {council.riskVetoReasonEn && (
              <div className="text-[11px] font-mono text-red-200 bg-red-950/55 border border-red-500/40 rounded-[3px] px-2 py-1">
                {lang === 'ur' ? council.riskVetoReasonUr : council.riskVetoReasonEn}
              </div>
            )}

            {/* Expandable Individual 150-Analyst Roster */}
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80">
              <button
                type="button"
                data-testid="ai-pro-council-roster-toggle"
                onClick={() => setShowRoster((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] border border-cyan-500/50 bg-cyan-950/50 hover:bg-cyan-900/60 font-mono text-[11px] font-bold text-cyan-100 cursor-pointer transition-colors"
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                {showRoster
                  ? lang === 'ur'
                    ? '150 اینالسٹس چھپائیں'
                    : 'Hide All 150 Analysts'
                  : lang === 'ur'
                    ? 'تمام 150 اینالسٹس اور تجربہ دیکھیں'
                    : 'View All 150 Analysts & Experience'}
                {showRoster ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {showRoster && (
                <div className="flex items-center gap-1 font-mono text-[10.5px]">
                  {(['ALL', 'BUY', 'SELL', 'WAIT'] as const).map((tab) => {
                    const count =
                      tab === 'ALL'
                        ? council.totalAnalysts
                        : tab === 'BUY'
                          ? council.buyVotes
                          : tab === 'SELL'
                            ? council.sellVotes
                            : council.waitVotes;
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setRosterFilter(tab)}
                        className={`px-2 py-0.5 rounded-[3px] border font-bold cursor-pointer transition-colors tabular-nums ${
                          rosterFilter === tab
                            ? tab === 'BUY'
                              ? 'border-emerald-400 bg-emerald-950/75 text-emerald-200'
                              : tab === 'SELL'
                                ? 'border-red-400 bg-red-950/75 text-red-200'
                                : 'border-cyan-400 bg-cyan-950/75 text-cyan-100'
                            : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {tab} ({count})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {showRoster && (
              <div
                data-testid="ai-pro-council-roster-grid"
                className="max-h-[260px] overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5"
              >
                {filteredRoster.map((a) => {
                  const vCls =
                    a.vote === 'BUY'
                      ? 'border-emerald-500/45 bg-emerald-950/30 text-emerald-200'
                      : a.vote === 'SELL'
                        ? 'border-red-500/45 bg-red-950/30 text-red-200'
                        : 'border-slate-700/75 bg-slate-900/55 text-slate-300';
                  return (
                    <div
                      key={a.id}
                      className={`rounded-[3px] border px-2 py-1.5 font-mono text-[10.5px] space-y-0.5 ${vCls}`}
                    >
                      <div className="flex items-center justify-between gap-1 font-bold">
                        <span className="truncate">
                          {a.id} · {a.codename}
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {a.vote} {a.confidencePct}%
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 text-[10px] opacity-90">
                        <span className="truncate">{a.specialty}</span>
                        <span className="shrink-0 font-bold text-cyan-200 tabular-nums">
                          {a.experienceYears}Y · {a.booksLoaded}B
                        </span>
                      </div>
                      <div className="text-[10px] opacity-75 truncate">
                        Focus: {a.bookRef}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Live Multi-Timeframe Scanner Strip (1m → 5m → 10m → 15m → 1H → 1D → 2D) */}
          <div
            data-testid="ai-pro-mtf-strip"
            className="rounded-[4px] border border-slate-700/70 bg-[#081219]/85 p-2 space-y-1.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
              <span className="font-bold text-slate-200">
                {lang === 'ur'
                  ? 'ملٹی ٹائم فریم کینڈل اسکین (1m تا 2D)'
                  : 'Multi-Timeframe Candle Scan (1m → 2D)'}
              </span>
              <span className="text-cyan-200 font-bold tabular-nums">
                {proReadiness.alignedCount}/{proReadiness.totalCount}{' '}
                {lang === 'ur' ? 'متفق' : 'Aligned'} · {proReadiness.timeframeMatchLabel}
              </span>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
              {proReadiness.timeframeStrip.map((item) => {
                const cls =
                  item.bias === 'UP'
                    ? 'border-emerald-500/50 bg-emerald-950/45 text-emerald-200'
                    : item.bias === 'DOWN'
                      ? 'border-red-500/50 bg-red-950/45 text-red-200'
                      : 'border-slate-700/70 bg-slate-900/60 text-slate-400';
                return (
                  <div
                    key={item.label}
                    className={`rounded-[3px] border px-1.5 py-1 text-center font-mono ${cls} ${
                      item.aligned ? 'ring-1 ring-white/40' : ''
                    }`}
                  >
                    <div className="text-[11px] font-bold">{item.label}</div>
                    <div className="text-[11px] font-semibold">
                      {item.bias === 'UP' ? '▲ UP' : item.bias === 'DOWN' ? '▼ DN' : '—'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Exact Zone Map (Demand / Supply / PDH / PDL / Current Zone) */}
          <div
            data-testid="ai-pro-zone-map"
            className="rounded-[4px] border border-sky-500/30 bg-[#08131d]/85 p-2 space-y-1.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-bold text-sky-200">
                <Crosshair className="w-3.5 h-3.5 shrink-0" />
                {lang === 'ur' ? 'اہم زون میپ (یہاں سے مارکیٹ مڑ سکتی ہے)' : 'Exact Zone Map (Demand · Supply · Liquidity)'}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded-[3px] border text-[11px] font-bold ${
                  proReadiness.marketZone === 'DISCOUNT'
                    ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200'
                    : proReadiness.marketZone === 'PREMIUM'
                      ? 'border-red-500/50 bg-red-950/50 text-red-200'
                      : 'border-slate-600 bg-slate-900/60 text-slate-200'
                }`}
              >
                {proReadiness.marketZone}
                {proReadiness.sweep !== 'NONE' ? ` · ${proReadiness.sweep}` : ''}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 font-mono text-[11px]">
              <div className="rounded-[3px] border border-emerald-500/30 bg-emerald-950/30 px-2 py-1">
                <div className="text-emerald-300 font-semibold">Demand / Buy Zone</div>
                <div className="text-white font-bold tabular-nums">
                  {proReadiness.nearestDemandPrice
                    ? formatPrice(proReadiness.nearestDemandPrice, decimals)
                    : '—'}
                </div>
              </div>
              <div className="rounded-[3px] border border-red-500/30 bg-red-950/30 px-2 py-1">
                <div className="text-red-300 font-semibold">Supply / Sell Zone</div>
                <div className="text-white font-bold tabular-nums">
                  {proReadiness.nearestSupplyPrice
                    ? formatPrice(proReadiness.nearestSupplyPrice, decimals)
                    : '—'}
                </div>
              </div>
              <div className="rounded-[3px] border border-slate-700/70 bg-slate-900/50 px-2 py-1">
                <div className="text-slate-400 font-semibold">PDH (Prev Day High)</div>
                <div className="text-slate-100 font-bold tabular-nums">
                  {proReadiness.pdh ? formatPrice(proReadiness.pdh, decimals) : '—'}
                </div>
              </div>
              <div className="rounded-[3px] border border-slate-700/70 bg-slate-900/50 px-2 py-1">
                <div className="text-slate-400 font-semibold">PDL (Prev Day Low)</div>
                <div className="text-slate-100 font-bold tabular-nums">
                  {proReadiness.pdl ? formatPrice(proReadiness.pdl, decimals) : '—'}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            {/* Module 1: Perceptron-Style AI Confidence Score */}
            <div
              data-testid="ai-pro-module-perceptron"
              className="rounded-[4px] border border-cyan-500/25 bg-[#08131a]/85 p-2.5 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-mono text-[11.5px] font-bold text-cyan-200">
                    <Brain className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {lang === 'ur'
                        ? '1. Perceptron AI اعتماد اسکور'
                        : '1. Perceptron AI Confidence Score'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {lang === 'ur'
                      ? 'EMA, RSI, ICT, FVG, VWAP اور زونز کا وزنی اسکور (0–100%)'
                      : 'Weighted EMA, RSI, ICT, FVG, VWAP & PA/Zones score (0–100%)'}
                  </p>
                </div>
                <ToggleSwitch
                  checked={activeConfig.perceptronEnabled}
                  onChange={() => updateConfig({ perceptronEnabled: !activeConfig.perceptronEnabled })}
                  label="Toggle Perceptron Confidence Score"
                  testId="toggle-perceptron"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 font-mono">
                  <span className={`px-2 py-0.5 rounded-[3px] border text-[11px] font-bold ${statusToneClass}`}>
                    {perceptron.displayStatus}
                  </span>
                  <span className="text-[13px] font-extrabold text-slate-100 tabular-nums">
                    {perceptron.score}%
                  </span>
                </div>

                {/* Progress bar with threshold marker */}
                <div className="relative h-2.5 w-full rounded bg-slate-900 border border-slate-700/70 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${scoreBarColor}`}
                    style={{ width: `${Math.max(2, Math.min(100, perceptron.score))}%` }}
                  />
                  <div
                    aria-hidden="true"
                    title={`Threshold: ${activeConfig.confidenceThreshold}%`}
                    className="absolute top-0 bottom-0 w-[2px] bg-white/85"
                    style={{ left: `${activeConfig.confidenceThreshold}%` }}
                  />
                </div>

                {/* Threshold Slider */}
                <div className="flex items-center gap-2 pt-0.5">
                  <label
                    htmlFor="ai-pro-threshold-slider"
                    className="text-[11px] text-slate-300 font-mono whitespace-nowrap shrink-0"
                  >
                    {lang === 'ur' ? 'کم از کم حد:' : 'Min Threshold:'}{' '}
                    <strong className="text-cyan-200 tabular-nums">{activeConfig.confidenceThreshold}%</strong>
                  </label>
                  <input
                    id="ai-pro-threshold-slider"
                    data-testid="ai-pro-threshold-slider"
                    type="range"
                    min={50}
                    max={95}
                    step={1}
                    value={activeConfig.confidenceThreshold}
                    onChange={(e) =>
                      updateConfig({ confidenceThreshold: Number(e.target.value) })
                    }
                    className="w-full accent-cyan-400 cursor-pointer h-1.5"
                  />
                </div>

                {/* 6 Factor Breakdown */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1">
                  {perceptron.factors.map((f) => {
                    const cls =
                      f.bias === 'UP'
                        ? 'border-emerald-500/35 bg-emerald-950/35 text-emerald-200'
                        : f.bias === 'DOWN'
                          ? 'border-red-500/35 bg-red-950/35 text-red-200'
                          : 'border-slate-700/60 bg-slate-900/50 text-slate-300';
                    return (
                      <div
                        key={f.id}
                        className={`rounded-[3px] border px-1.5 py-1 font-mono ${cls}`}
                        title={lang === 'ur' ? f.detailUr : f.detailEn}
                      >
                        <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                          <span className="truncate">{f.id === 'PA_ZONES' ? 'PA/Zone' : f.id}</span>
                          <span className="tabular-nums opacity-80">{f.weightPct}%</span>
                        </div>
                        <div className="text-[11px] font-semibold">
                          {f.bias === 'UP' ? '▲ UP' : f.bias === 'DOWN' ? '▼ DN' : '• FLAT'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Module 2: Smart Grid / Averaging Zone Alerts (Analytical Only) */}
            <div
              data-testid="ai-pro-module-recovery"
              className="rounded-[4px] border border-cyan-500/25 bg-[#08131a]/85 p-2.5 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-mono text-[11.5px] font-bold text-cyan-200">
                    <Layers className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {lang === 'ur'
                        ? '2. اسمارٹ ریکوری / DCA زونز'
                        : '2. Smart Grid / Averaging Zone Alerts'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Recovery Zone Levels (Analytical Only)
                  </p>
                </div>
                <ToggleSwitch
                  checked={activeConfig.recoveryZonesEnabled}
                  onChange={() =>
                    updateConfig({ recoveryZonesEnabled: !activeConfig.recoveryZonesEnabled })
                  }
                  label="Toggle Smart Recovery Zones"
                  testId="toggle-recovery-zones"
                />
              </div>

              {!activeConfig.recoveryZonesEnabled ? (
                <div className="text-[11px] text-slate-400 rounded-[3px] border border-slate-800 bg-slate-950/50 px-2.5 py-2">
                  {lang === 'ur'
                    ? 'یہ ماڈیول بند ہے — آن کرنے پر تجزیاتی ریکوری زون لیول نظر آئیں گے۔'
                    : 'Module OFF — toggle ON to display analytical recovery zone levels.'}
                </div>
              ) : recoveryZones.zones.length === 0 ? (
                <div className="text-[11px] text-slate-400 rounded-[3px] border border-slate-800 bg-slate-950/50 px-2.5 py-2">
                  {lang === 'ur'
                    ? 'فی الحال کوئی واضح BUY/SELL سگنل نہیں — سگنل بنتے ہی 1–2 DCA زونز ظاہر ہوں گے۔'
                    : 'Waiting for active BUY/SELL direction to project 1–2 recovery zone levels.'}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {recoveryZones.zones.map((z) => (
                    <div
                      key={z.tier}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-sky-500/35 bg-sky-950/30 px-2.5 py-1.5 font-mono"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-sky-200">
                          <Target className="w-3 h-3 shrink-0" />
                          <span>
                            DCA Zone {z.tier} · {z.sourceTag}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {lang === 'ur' ? z.noteUr : z.noteEn}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[12px] font-extrabold text-white tabular-nums">
                          {formatPrice(z.price, decimals)}
                        </div>
                        <div className="text-[11px] text-sky-300 tabular-nums">
                          {recoveryZones.direction === 'UP' ? '-' : '+'}
                          {z.distancePips} pips
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="text-[11px] text-amber-200/90 font-mono">
                    {lang === 'ur'
                      ? 'نوٹ: صرف تجزیاتی لیولز — کوئی آٹو ٹریڈ/مارٹینگیل نہیں۔'
                      : 'Analytical Only — shown alongside SL/TP with NO auto-execution.'}
                  </div>
                </div>
              )}
            </div>

            {/* Module 3: Volatility & Crash Shield Filter */}
            <div
              data-testid="ai-pro-module-volatility"
              className={`rounded-[4px] border p-2.5 space-y-2 ${
                activeConfig.volatilityShieldEnabled && volatilityShield.active
                  ? 'border-red-500/60 bg-red-950/35'
                  : 'border-cyan-500/25 bg-[#08131a]/85'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-mono text-[11.5px] font-bold text-cyan-200">
                    {volatilityShield.active && activeConfig.volatilityShieldEnabled ? (
                      <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    )}
                    <span>
                      {lang === 'ur'
                        ? '3. وولٹیلیٹی اور اسپائک شیلڈ'
                        : '3. Volatility & Crash Shield'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {lang === 'ur'
                      ? 'گولڈ، BTC اور فوریکس پر اچانک اسپائک کینڈل کی نگرانی'
                      : 'Monitors abnormal impulse spikes (XAUUSD, BTC, Forex)'}
                  </p>
                </div>
                <ToggleSwitch
                  checked={activeConfig.volatilityShieldEnabled}
                  onChange={() =>
                    updateConfig({ volatilityShieldEnabled: !activeConfig.volatilityShieldEnabled })
                  }
                  label="Toggle Volatility Crash Shield"
                  testId="toggle-volatility-shield"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] border text-[11px] font-bold ${
                    volatilityShield.active
                      ? 'border-red-500/65 bg-red-950/70 text-red-200'
                      : volatilityShield.severity === 'ELEVATED'
                        ? 'border-amber-500/55 bg-amber-950/55 text-amber-200'
                        : 'border-emerald-500/45 bg-emerald-950/45 text-emerald-200'
                  }`}
                >
                  <Activity className="w-3 h-3 shrink-0" />
                  {volatilityShield.badgeLabel}
                </span>
                <span className="text-[11px] text-slate-300 tabular-nums">
                  {volatilityShield.recentPeakRatio.toFixed(1)}x median
                </span>
              </div>

              <p className="text-[11px] text-slate-300">
                {lang === 'ur' ? volatilityShield.adviceUr : volatilityShield.adviceEn}
              </p>
            </div>

            {/* Module 4: Smart News Pause Timer Integration */}
            <div
              data-testid="ai-pro-module-news-pause"
              className={`rounded-[4px] border p-2.5 space-y-2 ${
                activeConfig.newsPauseEnabled && newsPause.active
                  ? 'border-amber-400/65 bg-amber-950/35'
                  : 'border-cyan-500/25 bg-[#08131a]/85'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-mono text-[11.5px] font-bold text-cyan-200">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {lang === 'ur'
                        ? '4. اسمارٹ نیوز پاز ٹائمر'
                        : '4. Smart News Pause Timer'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {isOtc
                      ? lang === 'ur'
                        ? 'کوٹیکس OTC موڈ — نیوز پاز سے مکمل آزاد'
                        : 'Quotex OTC Mode — independent & unaffected'
                      : lang === 'ur'
                        ? `ہائی امپیکٹ نیوز سے ±${activeConfig.newsPauseWindowMins} منٹ قبل/بعد پاز`
                        : `Auto-flags ±${activeConfig.newsPauseWindowMins}m before/after high-impact news`}
                  </p>
                </div>
                <ToggleSwitch
                  checked={activeConfig.newsPauseEnabled}
                  onChange={() => updateConfig({ newsPauseEnabled: !activeConfig.newsPauseEnabled })}
                  label="Toggle Smart News Pause Timer"
                  testId="toggle-news-pause"
                />
              </div>

              {!isOtc && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 font-mono">
                    {lang === 'ur' ? 'ونڈو:' : 'Window:'}
                  </span>
                  {PAUSE_WINDOWS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => updateConfig({ newsPauseWindowMins: mins })}
                      className={`px-2 py-0.5 rounded-[3px] border font-mono text-[11px] font-bold cursor-pointer transition-colors ${
                        activeConfig.newsPauseWindowMins === mins
                          ? 'border-cyan-400/70 bg-cyan-500/25 text-cyan-100'
                          : 'border-slate-700 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      ±{mins}m
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                <span
                  className={`px-2 py-0.5 rounded-[3px] border text-[11px] font-bold ${
                    newsPause.active
                      ? 'border-amber-400/70 bg-amber-950/75 text-amber-200'
                      : isOtc
                        ? 'border-cyan-500/40 bg-cyan-950/45 text-cyan-200'
                        : 'border-emerald-500/40 bg-emerald-950/45 text-emerald-200'
                  }`}
                >
                  {newsPause.statusLabel}
                  {newsPause.countdownText ? ` · ${newsPause.countdownText}` : ''}
                </span>
                {newsPause.eventTitle && (
                  <span className="text-[11px] text-slate-300 truncate max-w-[200px]">
                    {newsPause.country ? `${newsPause.country}: ` : ''}
                    {newsPause.eventTitle}
                  </span>
                )}
              </div>

              <p className="text-[11px] text-slate-300">
                {lang === 'ur' ? newsPause.adviceUr : newsPause.adviceEn}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
