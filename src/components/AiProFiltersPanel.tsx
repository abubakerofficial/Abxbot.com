import React from 'react';
import {
  Activity,
  AlertTriangle,
  Brain,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Target,
} from 'lucide-react';
import type {
  AISignal,
  Candle,
  Language,
  MarketIntelligenceReport,
} from '../types/trading';
import type { LivePatternReadout } from '../utils/patternEngine';
import { formatPrice } from '../utils/indicators';
import {
  type AiProFiltersConfig,
  evaluateAiProFiltersSuite,
  loadAiProFiltersConfig,
  saveAiProFiltersConfig,
} from '../utils/aiProFilters';

interface AiProFiltersPanelProps {
  symbol?: string;
  decimals: number;
  livePattern: LivePatternReadout | null;
  signal: AISignal | null;
  candles?: Candle[];
  currentPrice: number;
  nowMs: number;
  otcOnlyMode: boolean;
  marketIntelligence?: MarketIntelligenceReport | null;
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
  livePattern,
  signal,
  candles,
  currentPrice,
  nowMs,
  otcOnlyMode,
  marketIntelligence,
  lang,
  defaultOpen = false,
}) => {
  const [open, setOpen] = React.useState(defaultOpen);
  const [config, setConfig] = React.useState<AiProFiltersConfig>(() => loadAiProFiltersConfig());

  const updateConfig = React.useCallback(
    (patch: Partial<AiProFiltersConfig>) => {
      setConfig((prev) => {
        const next = { ...prev, ...patch };
        saveAiProFiltersConfig(next);
        return next;
      });
    },
    []
  );

  const evaluation = React.useMemo(
    () =>
      evaluateAiProFiltersSuite({
        config,
        symbol,
        livePattern,
        signal,
        candles,
        currentPrice,
        nowMs,
        isOtcMode: otcOnlyMode || livePattern?.operatingMode === 'otc',
        marketIntelligence,
      }),
    [config, symbol, livePattern, signal, candles, currentPrice, nowMs, otcOnlyMode, marketIntelligence]
  );

  const { perceptron, recoveryZones, volatilityShield, newsPause } = evaluation;
  const isOtc = newsPause.isOtcIndependent;

  const statusToneClass =
    perceptron.displayStatus === 'BUY'
      ? 'border-emerald-500/55 bg-emerald-950/60 text-emerald-200'
      : perceptron.displayStatus === 'SELL'
        ? 'border-red-500/55 bg-red-950/60 text-red-200'
        : 'border-amber-500/55 bg-amber-950/55 text-amber-200';

  const scoreBarColor =
    perceptron.score >= config.confidenceThreshold
      ? perceptron.direction === 'DOWN'
        ? 'bg-red-400'
        : 'bg-emerald-400'
      : 'bg-amber-400';

  return (
    <div
      data-testid="ai-pro-filters-panel"
      dir={lang === 'ur' ? 'rtl' : 'ltr'}
      className={`cyber-panel cyber-hud rounded-[4px] border-t border-cyan-500/25 text-[11px] ${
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

          {/* Perceptron Confidence Compact Badge */}
          {config.perceptronEnabled && (
            <span
              data-testid="ai-pro-confidence-badge"
              className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[11px] font-bold tabular-nums whitespace-nowrap ${statusToneClass}`}
            >
              {perceptron.score}% · {perceptron.displayStatus}
            </span>
          )}

          {/* Volatility Shield Compact Alert */}
          {config.volatilityShieldEnabled && volatilityShield.active && (
            <span
              data-testid="ai-pro-volatility-badge"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border border-red-500/65 bg-red-950/75 text-red-200 font-mono text-[11px] font-bold whitespace-nowrap animate-pulse"
            >
              <AlertTriangle className="w-3 h-3 shrink-0" />
              HIGH VOLATILITY / SPIKE SHIELD ACTIVE
            </span>
          )}

          {/* Smart News Pause Compact Badge */}
          {config.newsPauseEnabled && newsPause.active && (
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
        </div>

        <div className="flex items-center gap-1.5 text-slate-400 shrink-0 text-[11px] font-semibold">
          <span className="hidden sm:inline">
            {open
              ? lang === 'ur'
                ? 'چھپائیں'
                : 'Hide Modules'
              : lang === 'ur'
                ? 'ماڈیولز کھولیں'
                : 'Configure Modules'}
          </span>
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </div>
      </button>

      {/* Expandable 4-Module Analytical Panel */}
      {open && (
        <div className="px-2 sm:px-4 pb-3 pt-2.5 border-t border-slate-800/80 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 bg-[#071117]/80 border border-slate-800/80 rounded-[4px] px-2.5 py-1.5">
            <span className="font-mono text-cyan-200 font-semibold">
              {lang === 'ur'
                ? 'صرف سگنل اور تجزیہ — کوئی آٹو ٹریڈ نہیں'
                : 'Signal & Analysis Level Only — No Auto-Execution'}
            </span>
            <span className="text-slate-400">
              {lang === 'ur'
                ? 'تمام موجودہ AB Bot فیچرز اور سٹریٹجیز مکمل محفوظ ہیں'
                : 'All existing AB Bot strategies & controls remain intact'}
            </span>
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
                  checked={config.perceptronEnabled}
                  onChange={() => updateConfig({ perceptronEnabled: !config.perceptronEnabled })}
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
                    title={`Threshold: ${config.confidenceThreshold}%`}
                    className="absolute top-0 bottom-0 w-[2px] bg-white/85"
                    style={{ left: `${config.confidenceThreshold}%` }}
                  />
                </div>

                {/* Threshold Slider */}
                <div className="flex items-center gap-2 pt-0.5">
                  <label
                    htmlFor="ai-pro-threshold-slider"
                    className="text-[11px] text-slate-300 font-mono whitespace-nowrap shrink-0"
                  >
                    {lang === 'ur' ? 'کم از کم حد:' : 'Min Threshold:'}{' '}
                    <strong className="text-cyan-200 tabular-nums">{config.confidenceThreshold}%</strong>
                  </label>
                  <input
                    id="ai-pro-threshold-slider"
                    data-testid="ai-pro-threshold-slider"
                    type="range"
                    min={50}
                    max={95}
                    step={1}
                    value={config.confidenceThreshold}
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
                  checked={config.recoveryZonesEnabled}
                  onChange={() =>
                    updateConfig({ recoveryZonesEnabled: !config.recoveryZonesEnabled })
                  }
                  label="Toggle Smart Recovery Zones"
                  testId="toggle-recovery-zones"
                />
              </div>

              {!config.recoveryZonesEnabled ? (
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
                config.volatilityShieldEnabled && volatilityShield.active
                  ? 'border-red-500/60 bg-red-950/35'
                  : 'border-cyan-500/25 bg-[#08131a]/85'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-mono text-[11.5px] font-bold text-cyan-200">
                    {volatilityShield.active && config.volatilityShieldEnabled ? (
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
                  checked={config.volatilityShieldEnabled}
                  onChange={() =>
                    updateConfig({ volatilityShieldEnabled: !config.volatilityShieldEnabled })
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
                config.newsPauseEnabled && newsPause.active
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
                        ? `ہائی امپیکٹ نیوز سے ±${config.newsPauseWindowMins} منٹ قبل/بعد پاز`
                        : `Auto-flags ±${config.newsPauseWindowMins}m before/after high-impact news`}
                  </p>
                </div>
                <ToggleSwitch
                  checked={config.newsPauseEnabled}
                  onChange={() => updateConfig({ newsPauseEnabled: !config.newsPauseEnabled })}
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
                        config.newsPauseWindowMins === mins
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
