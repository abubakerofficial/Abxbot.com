import React from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  PictureInPicture2,
  Power,
  RefreshCw,
  ScanLine,
} from 'lucide-react';
import type { AISignal, Language, TradeRecord } from '../types/trading';
import { t } from '../utils/i18n';
import { formatSignedCurrency } from '../utils/indicators';
import {
  formatExpiryLabel,
  formatExpiryLabelUr,
  type LivePatternReadout,
} from '../utils/patternEngine';

const EXPIRY_HORIZONS = [
  { label: '5s', seconds: 5 },
  { label: '15s', seconds: 15 },
  { label: '30s', seconds: 30 },
  { label: '1m', seconds: 60 },
  { label: '2m', seconds: 120 },
  { label: '5m', seconds: 300 },
];

interface TopBotBarProps {
  assetName: string;
  expirySeconds: number;
  onSelectExpiry: (seconds: number) => void;
  signal: AISignal | null;
  livePattern: LivePatternReadout | null;
  isScanning: boolean;
  scanError: string | null;
  autoScan: boolean;
  onToggleAutoScan: () => void;
  onScanNow: () => void;
  activeTrade: TradeRecord | null;
  lastSettledTrade: TradeRecord | null;
  currentPrice: number;
  nowMs: number;
  onManualSettle: (tradeId: string, outcome: 'PROFIT' | 'LOSS') => void;
  onLaunchFloatBar: () => void;
  lang: Language;
}

export const TopBotBar: React.FC<TopBotBarProps> = ({
  assetName,
  expirySeconds,
  onSelectExpiry,
  signal,
  livePattern,
  isScanning,
  scanError,
  autoScan,
  onToggleAutoScan,
  onScanNow,
  activeTrade,
  lastSettledTrade,
  currentPrice,
  nowMs,
  onManualSettle,
  onLaunchFloatBar,
  lang,
}) => {
  const remainingSec = activeTrade
    ? Math.min(
        activeTrade.expirySeconds,
        Math.max(0, Math.ceil((activeTrade.expiryTime - nowMs) / 1000))
      )
    : 0;

  const isTie = Boolean(activeTrade && currentPrice === activeTrade.entryPrice);
  const isLiveProfit = Boolean(
    activeTrade &&
      !isTie &&
      ((activeTrade.direction === 'UP' && currentPrice > activeTrade.entryPrice) ||
        (activeTrade.direction === 'DOWN' && currentPrice < activeTrade.entryPrice))
  );

  const effectiveDir = signal?.signal ?? livePattern?.direction ?? null;
  const expiryLabel = formatExpiryLabel(expirySeconds);
  const expiryLabelUr = formatExpiryLabelUr(expirySeconds);
  const isConfirmed = Boolean(signal?.shouldTrade || livePattern?.confirmed);

  const verdictLabel = !effectiveDir
    ? lang === 'ur'
      ? 'سکین کے لیے تیار'
      : 'READY TO SCAN'
    : effectiveDir === 'UP'
      ? lang === 'ur'
        ? `${isConfirmed ? 'کنفرم ' : ''}اگلے ${expiryLabelUr}: اپ (UP) جائے گی`
        : `${isConfirmed ? 'CONFIRMED ' : ''}NEXT ${expiryLabel.toUpperCase()}: UP (BUY)`
      : effectiveDir === 'DOWN'
        ? lang === 'ur'
          ? `${isConfirmed ? 'کنفرم ' : ''}اگلے ${expiryLabelUr}: ڈاؤن (DOWN) جائے گی`
          : `${isConfirmed ? 'CONFIRMED ' : ''}NEXT ${expiryLabel.toUpperCase()}: DOWN (SELL)`
        : lang === 'ur'
          ? `انتظار (${expiryLabelUr}) — کنفرمیشن جاری`
          : `WAIT (${expiryLabel.toUpperCase()}) — NO ENTRY YET`;

  const verdictClass = !effectiveDir
    ? 'text-slate-200'
    : effectiveDir === 'UP'
      ? 'text-emerald-400'
      : effectiveDir === 'DOWN'
        ? 'text-red-400'
        : 'text-amber-400';

  return (
    <section
      aria-label="AB Bot Top Signal Bar"
      data-testid="top-bot-bar"
      className="border border-slate-700/90 rounded-xl bg-[#0F172A] overflow-hidden"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 px-4 py-3">
        {/* Left: Compact AB Bot Identity + Live Next-Horizon UP / DOWN / WAIT Decision */}
        <div className="flex items-center gap-3.5 min-w-0 lg:flex-1">
          <div className="shrink-0 max-w-full">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400">
              <span>
                AB Bot · {assetName} · {signal ? '100Y AI Agent' : `100Y ${expiryLabel.toUpperCase()} Engine`}
              </span>
              <div
                role="group"
                aria-label="Forecast expiry horizon"
                className="inline-flex items-center gap-0.5 p-0.5 bg-[#0B0F17] border border-slate-800 rounded-md"
              >
                {EXPIRY_HORIZONS.map((opt) => (
                  <button
                    key={opt.seconds}
                    type="button"
                    onClick={() => onSelectExpiry(opt.seconds)}
                    className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded transition-colors cursor-pointer ${
                      expirySeconds === opt.seconds
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div
              data-testid="ai-signal-result"
              className={`mt-1 flex flex-wrap items-center gap-1.5 text-base sm:text-lg font-extrabold font-display tracking-tight ${verdictClass}`}
            >
              {effectiveDir === 'UP' && <ArrowUpRight className="w-5 h-5 shrink-0" />}
              {effectiveDir === 'DOWN' && <ArrowDownRight className="w-5 h-5 shrink-0" />}
              {effectiveDir === 'SKIP' && <Ban className="w-4 h-4 shrink-0" />}
              <span
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={lang === 'ur' ? 'urdu-text' : ''}
              >
                {verdictLabel}
              </span>
              {(signal || livePattern) && (
                <span className="text-xs font-mono font-semibold text-slate-300 ml-1 tabular-nums">
                  {signal
                    ? `${signal.confidence}% · ${signal.suggestedExpiry}`
                    : livePattern
                      ? `${livePattern.confidence}% · ${livePattern.checksPassed}/${livePattern.totalChecks}`
                      : ''}
                </span>
              )}
            </div>
          </div>

          <div className="hidden md:block h-8 w-px bg-slate-800 shrink-0" aria-hidden="true" />

          {/* Crisp 1-line Urdu / English Guidance */}
          <div className="hidden md:block min-w-0 flex-1">
            {signal ? (
              <p
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`text-xs text-slate-200 truncate ${lang === 'ur' ? 'urdu-text' : ''}`}
              >
                {lang === 'ur'
                  ? signal.shortVerdictUr || signal.summaryUr
                  : signal.shortVerdictEn || signal.summaryEn}
              </p>
            ) : livePattern ? (
              <p
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`text-xs text-slate-200 truncate ${lang === 'ur' ? 'urdu-text' : ''}`}
              >
                {lang === 'ur'
                  ? `پیٹرن: ${livePattern.patternNameUr} · ${livePattern.confirmed ? 'A+ کنفرم' : livePattern.direction === 'SKIP' ? 'انتظار' : 'مضبوط'}`
                  : `Pattern: ${livePattern.patternName} · ${livePattern.grade}`}
              </p>
            ) : (
              <p
                dir={lang === 'ur' ? 'rtl' : 'ltr'}
                className={`text-xs text-slate-400 truncate ${lang === 'ur' ? 'urdu-text' : ''}`}
              >
                {t(lang, 'readyPrompt')}
              </p>
            )}
            {lastSettledTrade && !activeTrade && (
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                Last: {lastSettledTrade.asset} {lastSettledTrade.direction}{' '}
                <span
                  className={
                    lastSettledTrade.outcome === 'PROFIT'
                      ? 'text-emerald-400 font-semibold'
                      : 'text-red-400 font-semibold'
                  }
                >
                  {lastSettledTrade.outcome} {formatSignedCurrency(lastSettledTrade.profitLoss)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Active Trade Live Status or Scan / Auto-Scan / Float Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeTrade && (
            <div className="flex items-center gap-2 pr-2 mr-1 border-r border-slate-800 text-xs font-mono tabular-nums">
              <span className="text-slate-200 font-semibold">
                {activeTrade.direction} {remainingSec}s
              </span>
              <span
                className={
                  isTie
                    ? 'text-amber-400 font-bold'
                    : isLiveProfit
                      ? 'text-emerald-400 font-bold'
                      : 'text-red-400 font-bold'
                }
              >
                {isTie ? 'AT ENTRY' : isLiveProfit ? 'IN PROFIT' : 'IN LOSS'}
              </span>
              <button
                type="button"
                onClick={() => onManualSettle(activeTrade.id, 'PROFIT')}
                className="px-2 py-1 text-[11px] font-bold bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 rounded cursor-pointer whitespace-nowrap"
              >
                {t(lang, 'markProfit')}
              </button>
              <button
                type="button"
                onClick={() => onManualSettle(activeTrade.id, 'LOSS')}
                className="px-2 py-1 text-[11px] font-bold bg-red-600/20 hover:bg-red-600/35 text-red-300 border border-red-500/40 rounded cursor-pointer whitespace-nowrap"
              >
                {t(lang, 'markLoss')}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleAutoScan}
            aria-pressed={autoScan}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              autoScan
                ? 'bg-emerald-600/20 border-emerald-500/50 text-emerald-300'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{autoScan ? t(lang, 'autoScanOn') : t(lang, 'autoScanOff')}</span>
          </button>

          <button
            type="button"
            onClick={onScanNow}
            disabled={isScanning}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {isScanning ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ScanLine className="w-3.5 h-3.5" />
            )}
            <span>{isScanning ? t(lang, 'scanningBtn') : t(lang, 'scanNowBtn')}</span>
          </button>

          <button
            type="button"
            onClick={onLaunchFloatBar}
            title="Float compact AB Bot bar on top of your Quotex window"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t(lang, 'floatOverQuotex')}</span>
          </button>
        </div>
      </div>

      {/* Inline AI Explanation Strip (only when signal or error exists) */}
      {scanError && (
        <div
          role="alert"
          className="px-4 py-2 border-t border-red-900/60 bg-red-950/35 text-xs text-red-200 flex items-center gap-2 break-words"
        >
          <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
          <span>{scanError}</span>
        </div>
      )}

      {signal && !scanError && (
        <div className="px-4 py-2.5 border-t border-slate-800/90 bg-[#0B0F17]/75 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5 max-w-3xl">
            {signal.summaryUr && (
              <p dir="rtl" className="urdu-text text-slate-100">
                {signal.summaryUr}
              </p>
            )}
            <p className="text-slate-400">{signal.summaryEn}</p>
          </div>
          {signal.experienceNote && (
            <div className="text-[11px] text-slate-400 max-w-xs">
              <span className="text-slate-200 font-semibold">Experience: </span>
              {signal.experienceNote}
            </div>
          )}
        </div>
      )}

      {!signal && livePattern && !scanError && (
        <div className="px-4 py-2 border-t border-slate-800/80 bg-[#0B0F17]/65 flex flex-wrap items-center justify-between gap-2 text-xs">
          <p
            dir={lang === 'ur' ? 'rtl' : 'ltr'}
            className={`text-slate-300 ${lang === 'ur' ? 'urdu-text' : ''}`}
          >
            {lang === 'ur' ? livePattern.reasonUr : livePattern.reasonEn}
          </p>
          <span
            dir={lang === 'ur' ? 'rtl' : 'ltr'}
            className={`text-[11px] text-slate-400 ${lang === 'ur' ? 'urdu-text' : ''}`}
          >
            {lang === 'ur' ? livePattern.experienceNoteUr : livePattern.experienceNoteEn}
          </span>
        </div>
      )}
    </section>
  );
};
