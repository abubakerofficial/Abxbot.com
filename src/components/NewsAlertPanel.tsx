import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CalendarRange,
  ExternalLink,
  Loader2,
  Newspaper,
  Search,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ForexFactoryEvent,
  Language,
  MarketIntelligenceReport,
  NewsTradeAnalysisResult,
} from '../types/trading';
import { GOLD_NEWS_CHECKLIST, matchGoldNewsItem } from '../utils/goldNewsEngine';
import { isOtcSymbol } from '../utils/pairRadar';

interface NewsAlertPanelProps {
  open: boolean;
  onClose: () => void;
  assetName: string;
  symbol: string;
  timeframe?: string;
  currentPrice?: number;
  stopLoss?: number | null;
  takeProfit1?: number | null;
  takeProfit2?: number | null;
  technicalSummary?: string;
  marketIntelligence?: MarketIntelligenceReport | null;
  lang: Language;
  onSpeakNews?: () => void;
  onApplyNewsTrade?: (result: NewsTradeAnalysisResult) => void;
}

function formatCountdownBadge(minutesUntil: number, isUr: boolean): string {
  if (minutesUntil === 0) return isUr ? 'ابھی لائیو' : 'LIVE NOW';
  const abs = Math.abs(minutesUntil);
  const days = Math.floor(abs / 1440);
  const hrs = Math.floor((abs % 1440) / 60);
  const mins = abs % 60;
  const span =
    days >= 1
      ? `${days}d ${hrs}h`
      : hrs >= 1
        ? `${hrs}h ${mins}m`
        : `${mins}m`;
  if (minutesUntil > 0) return isUr ? `${span} بعد` : `in ${span}`;
  return isUr ? `${span} پہلے` : `${span} ago`;
}

export const NewsAlertPanel: React.FC<NewsAlertPanelProps> = ({
  open,
  onClose,
  assetName,
  symbol,
  timeframe = '15m',
  currentPrice = 0,
  stopLoss = null,
  takeProfit1 = null,
  takeProfit2 = null,
  technicalSummary,
  marketIntelligence,
  lang,
  onSpeakNews,
  onApplyNewsTrade,
}) => {
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<NewsTradeAnalysisResult | null>(null);
  const [showPast, setShowPast] = useState(false);

  useEffect(() => {
    setAnalysisResult(null);
    setAnalysisError(null);
  }, [symbol]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isUr = lang === 'ur';
  const isOtc = isOtcSymbol(symbol);
  const allCal = marketIntelligence?.economicCalendar ?? [];
  const upcomingCalendar: ForexFactoryEvent[] =
    marketIntelligence?.upcomingCalendar && marketIntelligence.upcomingCalendar.length > 0
      ? marketIntelligence.upcomingCalendar
      : allCal.filter((e) => e.minutesUntil >= 0 || e.status === 'LIVE_WINDOW');
  const recentCalendar: ForexFactoryEvent[] =
    marketIntelligence?.recentCalendar && marketIntelligence.recentCalendar.length > 0
      ? marketIntelligence.recentCalendar
      : allCal.filter((e) => e.minutesUntil < 0 && e.status === 'RECENT');
  const monthlyCalendar: ForexFactoryEvent[] = marketIntelligence?.monthlyCalendar ?? [];
  const headlines = marketIntelligence?.newsEvents ?? [];
  const freeze = Boolean(marketIntelligence?.newsFreezeActive);

  const handleRunNewsSearchAnalysis = async () => {
    if (isOtc || analyzing) return;
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const resp = await fetch('/api/news/analyze-trade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          timeframe,
          currentPrice,
          stopLoss,
          takeProfit1,
          takeProfit2,
          technicalSummary,
        }),
      });
      if (!resp.ok) {
        const errData = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'News search failed');
      }
      const data = (await resp.json()) as NewsTradeAnalysisResult;
      setAnalysisResult(data);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Unable to analyze news right now.');
    } finally {
      setAnalyzing(false);
    }
  };

  const renderCalendarCard = (ev: ForexFactoryEvent, idx: number, prefix: string) => {
    const matched = matchGoldNewsItem(ev.title);
    const hasActual = Boolean(ev.actual && ev.actual.trim());
    return (
      <div
        key={`${prefix}-${ev.country}-${ev.dateIso}-${idx}`}
        className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
          ev.status === 'LIVE_WINDOW'
            ? 'border-red-500/60 bg-red-950/30'
            : ev.isScheduleEstimate
              ? 'border-violet-500/35 bg-violet-950/15'
              : ev.impact === 'HIGH'
                ? 'border-amber-500/40 bg-[#121928]'
                : 'border-slate-800 bg-[#0F1726]'
        }`}
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono">
            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-100 font-bold">
              {ev.country}
            </span>
            <span
              className={`font-bold ${
                ev.impact === 'HIGH' ? 'text-red-400' : 'text-amber-300'
              }`}
            >
              {ev.impact}
            </span>
            {ev.isScheduleEstimate && (
              <span className="px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-400/40 text-violet-200 text-[9.5px] font-bold">
                {isUr ? 'ماہانہ شیڈول' : 'MONTHLY EST.'}
              </span>
            )}
            {matched && (
              <span
                className={`px-1.5 py-0.5 rounded font-bold text-[10px] border ${
                  matched.isInverse
                    ? 'border-orange-500/70 bg-orange-500/20 text-orange-200'
                    : 'border-amber-400/50 bg-amber-400/15 text-amber-200'
                }`}
              >
                #{matched.number} {matched.code}
                {matched.isInverse ? ' · ULTA' : ''}
              </span>
            )}
            <span className="text-sky-300 font-semibold">
              {ev.pktFullDateTimeLabel || ev.pktTimeLabel}
            </span>
            <span className={ev.minutesUntil >= 0 ? 'text-emerald-300 font-bold' : 'text-slate-400'}>
              · {formatCountdownBadge(ev.minutesUntil, isUr)}
            </span>
          </div>
          <div className="text-xs font-semibold text-slate-100">{ev.title}</div>
          {(ev.actual || ev.forecast || ev.previous) && (
            <div className="text-[10.5px] font-mono text-slate-400">
              {ev.actual ? `Actual: ${ev.actual}  ·  ` : ''}
              {ev.forecast ? `Forecast: ${ev.forecast}` : ''}
              {ev.forecast && ev.previous ? '  ·  ' : ''}
              {ev.previous ? `Previous: ${ev.previous}` : ''}
            </div>
          )}
          {matched && (
            <div
              dir={isUr ? 'rtl' : 'ltr'}
              className={`text-[10.5px] leading-snug ${
                matched.isInverse ? 'text-orange-200' : 'text-amber-200/85'
              } ${isUr ? 'urdu-text' : ''}`}
            >
              {isUr ? matched.ruleUr : matched.ruleEn}
            </div>
          )}
        </div>
        <span
          className={`shrink-0 self-start sm:self-center px-2.5 py-1 rounded-lg font-mono text-[10.5px] font-bold border text-center ${
            ev.eventBias === 'UP'
              ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
              : ev.eventBias === 'DOWN'
                ? 'border-red-500/40 bg-red-950/40 text-red-300'
                : 'border-slate-700 bg-slate-900 text-slate-300'
          }`}
        >
          {ev.eventBias === 'UP'
            ? `${hasActual ? 'ACTUAL' : 'FCST'} ▲ UP`
            : ev.eventBias === 'DOWN'
              ? `${hasActual ? 'ACTUAL' : 'FCST'} ▼ DOWN`
              : ev.isScheduleEstimate
                ? isUr
                  ? 'اہم خبر'
                  : 'WATCH'
                : '⚡ VOLATILE'}
        </span>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isUr ? 'لائیو نیوز اور فوریکس فیکٹری الرٹس' : 'Live News and Economic Calendar Alerts'}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-slate-700/80 bg-[#0B111E] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 bg-[#0F1726]">
          <div className="flex items-center gap-2 min-w-0">
            <Newspaper className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-100 truncate">
                {isUr
                  ? `آنے والی نیوز اور اکنامک الرٹس — ${assetName}`
                  : `Upcoming News & Economic Alerts — ${assetName}`}
              </h2>
              <p className="text-[10.5px] font-mono text-slate-400 truncate">
                {isUr
                  ? 'آنے والی اور ماہانہ خبریں · گوگل سرچ تجزیہ · سائیکالوجی · PKT وقت'
                  : 'Upcoming & Monthly Calendar · Live Search Analysis · PKT Time'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onSpeakNews && !isOtc && (
              <button
                type="button"
                onClick={onSpeakNews}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-500/40 bg-sky-950/40 hover:bg-sky-900/50 text-sky-200 text-xs font-semibold cursor-pointer transition-colors"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{isUr ? 'سنیں' : 'Speak'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close news alerts panel"
              className="p-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {isOtc && (
            <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-950/25 text-xs text-amber-200">
              {isUr
                ? 'یہ OTC پیئر ہے جو بروکر کی پرائیویٹ کینڈلز پر چلتا ہے۔ اصلی فوریکس فیکٹری، ماہانہ خبریں اور گوگل سرچ نیوز ٹریڈ کے لیے FOREX REAL MARKET موڈ یا کسی اصلی پیئر کو منتخب کریں۔'
                : 'OTC pairs run on private broker candles without macro releases. Switch to FOREX REAL MARKET or any real pair (EUR/USD, XAU/USD, BTC/USD) for upcoming monthly calendars & live search news trade analysis.'}
            </div>
          )}

          {/* Live Google Search + Psychology + 41-Book News Trade Analyzer */}
          {!isOtc && (
            <section className="p-3 rounded-xl border border-cyan-500/40 bg-gradient-to-br from-[#0c1d2b] to-[#0a1320] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-cyan-200">
                    <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                    <span>
                      {isUr
                        ? 'گوگل سرچ + برین + کتابیں: نیوز ٹریڈ اینالائزر'
                        : 'Google Search + Psychology + 41-Book News Trade'}
                    </span>
                  </div>
                  <p className={`text-[10.5px] text-slate-300 mt-0.5 ${isUr ? 'urdu-text' : ''}`}>
                    {isUr
                      ? 'تازہ گوگل خبریں، آنے والی ماہانہ ریلیز، ٹریڈر سائیکالوجی اور چارٹ کو ملا کر بہترین BUY/SELL/WAIT نکالتا ہے۔'
                      : `Searches live web news, upcoming macro catalysts, crowd psychology & book rules for ${assetName} (${timeframe.toUpperCase()}).`}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="search-news-trade-btn"
                  onClick={handleRunNewsSearchAnalysis}
                  disabled={analyzing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer transition-colors shrink-0"
                >
                  {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  <span>
                    {analyzing
                      ? isUr
                        ? 'سرچ جاری...'
                        : 'Searching...'
                      : isUr
                        ? 'نیوز سرچ و ٹریڈ'
                        : 'Search News Trade'}
                  </span>
                </button>
              </div>

              {analysisError && (
                <div className="p-2 rounded-lg border border-red-500/40 bg-red-950/35 text-[11px] text-red-200">
                  {analysisError}
                </div>
              )}

              {analysisResult && (
                <div
                  data-testid="news-trade-analysis-card"
                  dir={isUr ? 'rtl' : 'ltr'}
                  className="p-3 rounded-xl border border-slate-700/80 bg-[#071019] space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded font-mono font-black text-[11px] border ${
                          analysisResult.verdict === 'BUY'
                            ? 'bg-emerald-950 border-emerald-400 text-emerald-300'
                            : analysisResult.verdict === 'SELL'
                              ? 'bg-red-950 border-red-400 text-red-300'
                              : 'bg-amber-950 border-amber-400 text-amber-300'
                        }`}
                      >
                        {analysisResult.verdict} · {analysisResult.confidence}%
                      </span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-200">
                        {analysisResult.usedGoogleSearch ? 'LIVE GOOGLE SEARCH' : 'CALENDAR + RSS'}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {analysisResult.timeframe.toUpperCase()}
                      </span>
                    </div>
                    {onApplyNewsTrade && analysisResult.verdict !== 'WAIT' && (
                      <button
                        type="button"
                        data-testid="apply-news-trade-btn"
                        onClick={() => {
                          onApplyNewsTrade(analysisResult);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {isUr ? 'یہ ٹریڈ ڈیسک پر لگائیں' : 'Apply Trade on Desk'}
                      </button>
                    )}
                  </div>

                  <div className={`font-bold text-slate-100 ${isUr ? 'urdu-text' : ''}`}>
                    {isUr ? analysisResult.headlineUr : analysisResult.headlineEn}
                  </div>
                  <p className={`text-[11px] text-slate-300 leading-relaxed ${isUr ? 'urdu-text' : ''}`}>
                    {isUr ? analysisResult.newsSummaryUr : analysisResult.newsSummaryEn}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10.5px]">
                    <div className={`p-2 rounded-lg bg-violet-950/30 border border-violet-500/30 text-violet-100 ${isUr ? 'urdu-text' : ''}`}>
                      <strong className="text-violet-300 block mb-0.5">
                        {isUr ? 'سائیکالوجی و ڈسپلن:' : 'Psychology:'}
                      </strong>
                      {isUr ? analysisResult.psychologyNoteUr : analysisResult.psychologyNoteEn}
                    </div>
                    <div className={`p-2 rounded-lg bg-amber-950/25 border border-amber-500/30 text-amber-100 ${isUr ? 'urdu-text' : ''}`}>
                      <strong className="text-amber-300 block mb-0.5">
                        {isUr ? 'کتابوں و اسٹرکچر کا حوالہ:' : 'Book / Structure Basis:'}
                      </strong>
                      {isUr ? analysisResult.bookBasisUr : analysisResult.bookBasisEn}
                    </div>
                  </div>
                  {analysisResult.citations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800">
                      <span className="text-[9.5px] font-mono text-slate-400">Sources:</span>
                      {analysisResult.citations.slice(0, 4).map((c, idx) => (
                        <a
                          key={`${c.url}-${idx}`}
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[10px] font-mono text-sky-400 hover:underline truncate max-w-[180px]"
                        >
                          {c.title}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {!isOtc && freeze && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-red-500/60 bg-red-950/40 text-red-100">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <div className="font-bold">
                  {isUr ? 'نیوز فریز الرٹ — ہائی امپیکٹ نیوز قریب ہے!' : 'HIGH-IMPACT NEWS FREEZE ACTIVE'}
                </div>
                <p className="text-red-200/90 mt-0.5">
                  {isUr
                    ? 'اگلے چند منٹ میں تیز اتار چڑھاؤ کا خطرہ ہے۔ نئی ٹریڈ لینے سے پہلے ریلیز مکمل ہونے کا انتظار کریں۔'
                    : 'Extreme volatility spike risk right around this scheduled release. Avoid opening new entries until candles stabilize.'}
                </p>
              </div>
            </div>
          )}

          {/* 1. UPCOMING Forex Factory Events (This Week & Next Week) */}
          {!isOtc && (
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-300">
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>
                    {isUr
                      ? `آنے والی خبریں (لائیو شیڈول · ${upcomingCalendar.length})`
                      : `Upcoming Releases (This & Next Week · ${upcomingCalendar.length})`}
                  </span>
                </h3>
                <a
                  href="https://www.forexfactory.com/calendar"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-sky-400 hover:underline"
                >
                  <span>ForexFactory</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {upcomingCalendar.length === 0 ? (
                <div className="p-3 rounded-xl border border-slate-800 bg-[#0F1726] text-xs text-slate-400">
                  {isUr
                    ? 'اس ہفتے اور اگلے ہفتے کی کوئی نئی ہائی/میڈیم نیوز فیڈ میں نہیں ملی — نیچے اس مہینے کا بڑا کیلنڈر دیکھیں یا گوگل سرچ کریں۔'
                    : 'No upcoming high/medium releases returned for this/next week right now — check the Monthly Watch calendar below or run Google Search above.'}
                </div>
              ) : (
                <div className="space-y-2">
                  {upcomingCalendar.map((ev, idx) => renderCalendarCard(ev, idx, 'up'))}
                </div>
              )}
            </section>
          )}

          {/* 2. THIS MONTH'S Key Macro Watch Calendar */}
          {!isOtc && monthlyCalendar.length > 0 && (
            <section className="space-y-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-violet-300">
                <CalendarRange className="w-3.5 h-3.5" />
                <span>
                  {isUr
                    ? 'اس مہینے کی آنے والی بڑی خبریں (ماہانہ کیلنڈر)'
                    : 'Upcoming This Month — Major Macro Calendar'}
                </span>
              </h3>
              <div className="space-y-2">
                {monthlyCalendar.map((ev, idx) => renderCalendarCard(ev, idx, 'mo'))}
              </div>
            </section>
          )}

          {/* 3. Past / Recent Released Events (Collapsible so upcoming news stays first!) */}
          {!isOtc && recentCalendar.length > 0 && (
            <section className="space-y-2">
              <button
                type="button"
                onClick={() => setShowPast((v) => !v)}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl border border-slate-800 bg-[#0F1726] hover:bg-slate-900 text-xs font-semibold text-slate-400 cursor-pointer"
              >
                <span>
                  {isUr
                    ? `گزری ہوئی خبریں (${recentCalendar.length})`
                    : `Recently Released / Past News (${recentCalendar.length})`}
                </span>
                <span className="font-mono text-[10px]">{showPast ? 'Hide ▲' : 'Show ▼'}</span>
              </button>
              {showPast && (
                <div className="space-y-2 opacity-80">
                  {recentCalendar.map((ev, idx) => renderCalendarCard(ev, idx, 'past'))}
                </div>
              )}
            </section>
          )}

          {/* Breaking Headlines */}
          {!isOtc && (
            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                {isUr
                  ? `تازہ ترین بریکنگ نیوز (${assetName})`
                  : `Breaking Headlines (${assetName})`}
              </h3>

              {marketIntelligence?.analystVerdictEn && (
                <div
                  dir={isUr ? 'rtl' : 'ltr'}
                  className="p-2.5 rounded-xl border border-cyan-500/30 bg-cyan-950/20 text-xs text-cyan-100 leading-relaxed"
                >
                  {isUr
                    ? marketIntelligence.analystVerdictUr || marketIntelligence.analystVerdictEn
                    : marketIntelligence.analystVerdictEn}
                </div>
              )}

              {headlines.length === 0 ? (
                <div className="p-3 rounded-xl border border-slate-800 bg-[#0F1726] text-xs text-slate-400">
                  {isUr
                    ? 'نیوز فیڈ لوڈ ہو رہی ہے — چند سیکنڈ انتظار کریں۔'
                    : 'Fetching latest breaking headlines for this pair...'}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {headlines.slice(0, 10).map((ev, idx) => (
                    <a
                      key={`${ev.publisher}-${idx}-${ev.url ?? ev.title}`}
                      href={ev.url || '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-start justify-between gap-2.5 p-2.5 rounded-xl border border-slate-800 bg-[#0F1726] hover:border-slate-600 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                          <span className="font-bold text-slate-200">{ev.publisher}</span>
                          <span
                            className={
                              ev.impact === 'HIGH'
                                ? 'text-amber-300 font-bold'
                                : ev.impact === 'MEDIUM'
                                  ? 'text-sky-300'
                                  : 'text-slate-500'
                            }
                          >
                            {ev.impact}
                          </span>
                          {ev.publishedPktLabel && (
                            <span className="text-slate-400">{ev.publishedPktLabel}</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-200 mt-0.5 leading-snug">{ev.title}</div>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[11px] font-bold ${
                          ev.bias === 'UP'
                            ? 'text-emerald-400'
                            : ev.bias === 'DOWN'
                              ? 'text-red-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {ev.bias === 'UP' ? '▲ UP' : ev.bias === 'DOWN' ? '▼ DN' : '—'}
                      </span>
                    </a>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Complete 8-Event Gold / USD News Cheat Sheet */}
          <section data-testid="gold-news-cheatsheet" className="space-y-2 pt-1 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                {isUr
                  ? 'گولڈ / USD نیوز چیٹ شیٹ (8 اہم خبریں)'
                  : 'GOLD / USD NEWS CHEAT SHEET (8 KEY EVENTS)'}
              </h3>
              <span className="text-[10px] font-mono text-slate-400">
                {isUr
                  ? 'صرف ایکچوئل + چارٹ کنفرم پر ٹریڈ لیں'
                  : 'Never trade Forecast blindly — confirm chart!'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {GOLD_NEWS_CHECKLIST.map((item) => (
                <div
                  key={item.code}
                  dir={isUr ? 'rtl' : 'ltr'}
                  className={`p-2.5 rounded-xl border ${
                    item.isInverse
                      ? 'border-orange-500/60 bg-orange-950/25'
                      : 'border-slate-800 bg-[#0F1726]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-400 text-[#050a0c] font-mono font-black text-[11px] shrink-0">
                        {item.number}
                      </span>
                      <span className="font-mono font-extrabold text-xs text-slate-100 truncate">
                        {item.shortLabel}
                      </span>
                    </div>
                    {item.isInverse && (
                      <span className="px-1.5 py-0.5 rounded bg-orange-500 text-white font-mono text-[9.5px] font-black tracking-wide shrink-0">
                        ULTA
                      </span>
                    )}
                  </div>
                  <p className={`mt-1 text-[10.5px] leading-snug text-slate-300 ${isUr ? 'urdu-text' : ''}`}>
                    {isUr ? item.ruleUr : item.ruleEn}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
