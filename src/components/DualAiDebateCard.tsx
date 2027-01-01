import React from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { Language, Timeframe } from '../types/trading';
import type {
  DualAiDebateResult,
  DualAiParticipantOpinion,
  DualAiStatus,
} from '../utils/dualAiEngine';

interface DualAiDebateCardProps {
  symbol?: string;
  timeframe: Timeframe;
  expirySeconds?: number;
  isOtcMode: boolean;
  lang: Language;
}

const VERDICT_TONES: Record<DualAiDebateResult['consensus']['verdict'], string> = {
  DUAL_CONFIRMED: 'border-emerald-400/80 bg-emerald-950/60 text-emerald-100',
  SINGLE_AI_ONLY: 'border-cyan-400/70 bg-cyan-950/50 text-cyan-100',
  DISAGREE_HOLD: 'border-amber-400/75 bg-amber-950/50 text-amber-100',
  RISK_HOLD: 'border-red-500/75 bg-red-950/55 text-red-100',
  UNAVAILABLE: 'border-slate-600/80 bg-slate-900/70 text-slate-200',
};

function directionChipClass(dir: DualAiParticipantOpinion['direction'], ok: boolean): string {
  if (!ok) return 'border-slate-600 bg-slate-900/80 text-slate-300';
  if (dir === 'UP') return 'border-emerald-400/70 bg-emerald-950/70 text-emerald-200';
  if (dir === 'DOWN') return 'border-red-400/70 bg-red-950/70 text-red-200';
  return 'border-amber-400/70 bg-amber-950/65 text-amber-200';
}

function directionLabel(dir: DualAiParticipantOpinion['direction'], lang: Language): string {
  if (dir === 'UP') return lang === 'ur' ? 'UP (بائے)' : 'UP (BUY)';
  if (dir === 'DOWN') return lang === 'ur' ? 'DOWN (سیل)' : 'DOWN (SELL)';
  return lang === 'ur' ? 'WAIT (انتظار)' : 'SKIP / WAIT';
}

export const DualAiDebateCard: React.FC<DualAiDebateCardProps> = ({
  symbol,
  timeframe,
  expirySeconds = 60,
  isOtcMode,
  lang,
}) => {
  const [status, setStatus] = React.useState<DualAiStatus | null>(null);
  const [statusState, setStatusState] = React.useState<'loading' | 'ready' | 'error'>('loading');
  const [result, setResult] = React.useState<DualAiDebateResult | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const activeSymbol = symbol || (isOtcMode ? 'EURUSD_OTC' : 'XAUUSD247');

  const fetchStatus = React.useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/dual-ai/status', { signal, cache: 'no-store' });
      if (!res.ok) {
        setStatusState('error');
        return;
      }
      const data = (await res.json()) as DualAiStatus;
      setStatus(data);
      setStatusState('ready');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setStatusState('error');
    }
  }, []);

  React.useEffect(() => {
    const controller = new AbortController();
    fetchStatus(controller.signal);
    return () => controller.abort();
  }, [fetchStatus]);

  // Clear stale pair debate when user switches symbol or timeframe.
  React.useEffect(() => {
    setResult((prev) =>
      prev && (prev.symbol !== activeSymbol || prev.timeframe !== timeframe) ? null : prev
    );
    setError(null);
  }, [activeSymbol, timeframe]);

  const runDebate = React.useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/dual-ai/debate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: activeSymbol,
            timeframe,
            expirySeconds,
            isOtcMode,
            forceRefresh,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            (data && typeof data.error === 'string' && data.error) ||
              `Dual-AI request failed (HTTP ${res.status})`
          );
        }
        const typed = data as DualAiDebateResult;
        setResult(typed);
        if (typed.status) {
          setStatus(typed.status);
          setStatusState('ready');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reach Dual-AI desk.');
      } finally {
        setLoading(false);
      }
    },
    [activeSymbol, timeframe, expirySeconds, isOtcMode]
  );

  const primaryLive = status?.primaryAiConfigured ?? false;
  const deepseekLive = status?.deepseekConfigured ?? false;
  const primaryLastError = Boolean(
    result &&
      result.symbol === activeSymbol &&
      result.timeframe === timeframe &&
      result.primary.configured &&
      !result.primary.ok
  );
  const deepseekLastError = Boolean(
    result &&
      result.symbol === activeSymbol &&
      result.timeframe === timeframe &&
      result.deepseek.configured &&
      !result.deepseek.ok
  );
  const missingKeyNames: string[] = [];
  if (status) {
    if (!status.primaryAiConfigured) missingKeyNames.push('GEMINI_API_KEY');
    if (!status.deepseekConfigured) missingKeyNames.push('DEEPSEEK_API_KEY');
  }
  const statusBadgeText = (isLive: boolean, hasCallError: boolean) => {
    if (statusState === 'loading') return lang === 'ur' ? 'چیک جاری' : 'CHECKING';
    if (statusState === 'error') return lang === 'ur' ? 'آف لائن' : 'API ERR';
    if (hasCallError) return lang === 'ur' ? 'ایرر' : 'ERROR';
    if (isLive) return 'LIVE';
    return lang === 'ur' ? 'کی درکار' : 'KEY PENDING';
  };
  const statusBadgeTone = (isLive: boolean, hasCallError: boolean) => {
    if (statusState === 'loading') return 'border-slate-600/70 bg-slate-900/60 text-slate-300';
    if (statusState === 'error' || hasCallError) {
      return 'border-red-500/65 bg-red-950/60 text-red-200';
    }
    if (isLive) return 'border-emerald-400/60 bg-emerald-950/55 text-emerald-200';
    return 'border-amber-500/50 bg-amber-950/45 text-amber-200';
  };

  const renderParticipantCard = (opinion: DualAiParticipantOpinion) => (
    <div
      key={opinion.provider}
      data-testid={`dual-ai-card-${opinion.provider.toLowerCase()}`}
      className="rounded-[4px] border border-slate-700/80 bg-[#050b12]/90 px-2.5 py-2 space-y-1.5 font-mono"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-[#e6f4f9] truncate">
            {lang === 'ur' ? opinion.labelUr : opinion.labelEn}
          </div>
          <div className="text-[10px] text-slate-400 truncate">
            {opinion.model}
            {opinion.latencyMs > 0 ? ` · ${opinion.latencyMs}ms` : ''}
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border text-[10px] font-bold whitespace-nowrap ${directionChipClass(
            opinion.direction,
            opinion.ok
          )}`}
        >
          {opinion.ok
            ? `${directionLabel(opinion.direction, lang)} ${opinion.confidence}%`
            : opinion.configured
              ? lang === 'ur'
                ? 'ایرر'
                : 'ERROR'
              : lang === 'ur'
                ? 'کی درکار'
                : 'KEY PENDING'}
        </span>
      </div>

      <p className="text-[11px] leading-snug text-slate-200">
        {lang === 'ur' ? opinion.reasonUr : opinion.reasonEn}
      </p>

      {opinion.ok && (
        <div className="grid grid-cols-2 gap-1 pt-0.5 text-[10px] text-slate-300">
          <div className="rounded-[3px] border border-slate-800 bg-slate-950/70 px-1.5 py-0.5 truncate">
            <span className="text-slate-500">{lang === 'ur' ? 'زون: ' : 'Entry: '}</span>
            {opinion.entryZone}
          </div>
          <div className="rounded-[3px] border border-slate-800 bg-slate-950/70 px-1.5 py-0.5 truncate">
            <span className="text-slate-500">{lang === 'ur' ? 'پپس: ' : 'Pips: '}</span>
            {opinion.targetPips}
          </div>
          <div className="rounded-[3px] border border-slate-800 bg-slate-950/70 px-1.5 py-0.5 truncate">
            <span className="text-slate-500">SL: </span>
            {opinion.stopLoss}
          </div>
          <div className="rounded-[3px] border border-slate-800 bg-slate-950/70 px-1.5 py-0.5 truncate">
            <span className="text-slate-500">TP: </span>
            {opinion.takeProfit}
          </div>
        </div>
      )}

      {opinion.riskFlags.length > 0 && opinion.ok && (
        <div className="flex flex-wrap gap-1 pt-0.5">
          {opinion.riskFlags.map((flag, idx) => (
            <span
              key={`${opinion.provider}-flag-${idx}`}
              className="px-1.5 py-0.5 rounded-[3px] border border-amber-500/40 bg-amber-950/40 text-amber-200 text-[9.5px] font-semibold"
            >
              {flag}
            </span>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <section
      data-testid="dual-ai-debate-card"
      aria-label={lang === 'ur' ? 'ڈوئل AI ٹریڈنگ ڈیسک' : 'Dual-AI Trading Desk'}
      className="rounded-[4px] border border-cyan-500/40 bg-gradient-to-br from-[#06121b] via-[#040a10] to-[#13080d] px-2.5 py-2.5 space-y-2"
    >
      {/* Header + status badges + run button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <Sparkles className="w-4 h-4 text-cyan-300 shrink-0" />
          <span className="font-mono text-[11.5px] font-black tracking-wide text-[#e6f4f9]">
            {lang === 'ur' ? 'ڈوئل AI کنفرمیشن ڈیسک' : 'Dual-AI Trading Desk'}
          </span>

          <span
            data-testid="dual-ai-primary-status"
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border font-mono text-[10px] font-bold whitespace-nowrap ${statusBadgeTone(
              primaryLive,
              primaryLastError
            )}`}
          >
            <Brain className="w-3 h-3 shrink-0" />
            Primary: {statusBadgeText(primaryLive, primaryLastError)}
          </span>

          <span
            data-testid="dual-ai-deepseek-status"
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border font-mono text-[10px] font-bold whitespace-nowrap ${statusBadgeTone(
              deepseekLive,
              deepseekLastError
            )}`}
          >
            <MessageSquare className="w-3 h-3 shrink-0" />
            DeepSeek: {statusBadgeText(deepseekLive, deepseekLastError)}
          </span>
        </div>

        <button
          type="button"
          data-testid="dual-ai-run-btn"
          disabled={loading}
          onClick={() => runDebate(Boolean(result))}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] border border-cyan-400/70 bg-cyan-600/30 hover:bg-cyan-500/40 disabled:opacity-60 text-cyan-50 font-mono text-[11px] font-bold cursor-pointer transition-colors shrink-0"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
          )}
          {loading
            ? lang === 'ur'
              ? 'تجزیہ جاری...'
              : 'Consulting AIs...'
            : result
              ? lang === 'ur'
                ? 'دوبارہ چیک کریں'
                : 'Re-run Debate'
              : lang === 'ur'
                ? 'دونوں AI سے کنفرم کریں'
                : 'Run Dual-AI Debate'}
        </button>
      </div>

      {/* Honest setup hint listing only missing server env vars (never renders an API key input box) */}
      {status && missingKeyNames.length > 0 && (
        <div
          data-testid="dual-ai-setup-note"
          className="rounded-[3px] border border-amber-500/35 bg-amber-950/25 px-2 py-1.5 text-[10.5px] text-amber-100/95 flex items-start gap-1.5"
        >
          <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
          <span>
            {lang === 'ur'
              ? `باقی AI آن کرنے کے لیے Vercel → Settings → Environment Variables (یا Settings > Secrets) میں ${missingKeyNames.join(', ')} شامل کریں۔ بغیر کی والے AI کا جعلی جواب نہیں دیا جاتا۔`
              : `Add ${missingKeyNames.join(', ')} in Vercel → Settings → Environment Variables (and Settings > Secrets for preview) to enable live parallel confirmation. Unconfigured AIs are never simulated.`}
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          data-testid="dual-ai-error"
          className="rounded-[3px] border border-red-500/60 bg-red-950/50 px-2 py-1.5 text-[11px] text-red-100 flex items-center gap-1.5"
        >
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Results: Verdict Banner + Side-by-Side Opinions + Compact Debate Log */}
      {result && (
        <div className="space-y-2">
          <div
            data-testid="dual-ai-verdict-banner"
            className={`rounded-[4px] border-2 px-2.5 py-2 font-mono space-y-1 ${VERDICT_TONES[result.consensus.verdict]}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11.5px] font-black">
                {result.consensus.verdict === 'DUAL_CONFIRMED' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {lang === 'ur' ? result.consensus.headlineUr : result.consensus.headlineEn}
                </span>
              </div>
              <span className="px-1.5 py-0.5 rounded-[3px] border border-white/25 bg-black/40 text-[10px] font-bold">
                {result.symbol} · {result.timeframe} · {result.totalLatencyMs}ms
                {result.cached ? ' · cached' : ''}
              </span>
            </div>
            <div className="text-[11px] opacity-95">
              {lang === 'ur' ? result.consensus.summaryUr : result.consensus.summaryEn}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {renderParticipantCard(result.primary)}
            {renderParticipantCard(result.deepseek)}
          </div>

          {result.consensus.debateLog.length > 0 && (
            <div className="rounded-[3px] border border-slate-800 bg-black/40 px-2 py-1.5 space-y-1 font-mono text-[10.5px]">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                {lang === 'ur' ? 'مباحثہ خلاصہ' : 'Desk Exchange'}
              </div>
              {result.consensus.debateLog.map((line, i) => (
                <div key={`debate-${i}`} className="text-slate-200 leading-snug">
                  <span className="font-bold text-cyan-300">
                    {line.speaker === 'PRIMARY_BRAIN'
                      ? 'Primary:'
                      : line.speaker === 'DEEPSEEK'
                        ? 'DeepSeek:'
                        : 'Desk:'}
                  </span>{' '}
                  {lang === 'ur' ? line.textUr : line.textEn}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
