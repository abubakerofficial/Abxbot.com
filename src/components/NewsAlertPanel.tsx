import React, { useEffect } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  ExternalLink,
  Newspaper,
  Volume2,
  X,
} from 'lucide-react';
import type { Language, MarketIntelligenceReport } from '../types/trading';
import { GOLD_NEWS_CHECKLIST, matchGoldNewsItem } from '../utils/goldNewsEngine';
import { isOtcSymbol } from '../utils/pairRadar';

interface NewsAlertPanelProps {
  open: boolean;
  onClose: () => void;
  assetName: string;
  symbol: string;
  marketIntelligence?: MarketIntelligenceReport | null;
  lang: Language;
  onSpeakNews?: () => void;
}

export const NewsAlertPanel: React.FC<NewsAlertPanelProps> = ({
  open,
  onClose,
  assetName,
  symbol,
  marketIntelligence,
  lang,
  onSpeakNews,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isOtc = isOtcSymbol(symbol);
  const calendar = marketIntelligence?.economicCalendar ?? [];
  const headlines = marketIntelligence?.newsEvents ?? [];
  const freeze = Boolean(marketIntelligence?.newsFreezeActive);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'ur' ? 'لائیو نیوز اور فوریکس فیکٹری الرٹس' : 'Live News and Economic Calendar Alerts'}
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
                {lang === 'ur'
                  ? `لائیو نیوز اور اکنامک الرٹس — ${assetName}`
                  : `Live News & Economic Alerts — ${assetName}`}
              </h2>
              <p className="text-[10.5px] font-mono text-slate-400 truncate">
                {lang === 'ur'
                  ? 'صحیح تاریخ · وقت (PKT) · امپیکٹ · متوقع سمت (UP / DOWN)'
                  : 'Exact Date · PKT Time · Impact · Expected Market Direction'}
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
                <span>{lang === 'ur' ? 'سنیں' : 'Speak'}</span>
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
              {lang === 'ur'
                ? 'یہ OTC پیئر ہے جو بروکر کی پرائیویٹ کینڈلز پر چلتا ہے۔ اصلی فوریکس فیکٹری اور BTC نیوز دیکھنے کے لیے FOREX REAL MARKET موڈ یا کسی اصلی پیئر کو منتخب کریں۔'
                : 'OTC pairs run on private broker candles without macro releases. Switch to FOREX REAL MARKET or any real pair (EUR/USD, XAU/USD, BTC/USD) to see exact scheduled Forex Factory & breaking news.'}
            </div>
          )}

          {!isOtc && freeze && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-red-500/60 bg-red-950/40 text-red-100">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <div className="font-bold">
                  {lang === 'ur' ? 'نیوز فریز الرٹ — ہائی امپیکٹ نیوز قریب ہے!' : 'HIGH-IMPACT NEWS FREEZE ACTIVE'}
                </div>
                <p className="text-red-200/90 mt-0.5">
                  {lang === 'ur'
                    ? 'اگلے چند منٹ میں تیز اتار چڑھاؤ کا خطرہ ہے۔ نئی ٹریڈ لینے سے پہلے ریلیز مکمل ہونے کا انتظار کریں۔'
                    : 'Extreme volatility spike risk right around this scheduled release. Avoid opening new entries until candles stabilize.'}
                </p>
              </div>
            </div>
          )}

          {/* Upcoming Forex Factory Calendar */}
          {!isOtc && (
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'ur'
                      ? 'آنے والی فوریکس فیکٹری نیوز (تاریخ اور وقت)'
                      : 'Upcoming Economic Calendar (Date & Time PKT)'}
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

              {calendar.length === 0 ? (
                <div className="p-3 rounded-xl border border-slate-800 bg-[#0F1726] text-xs text-slate-400">
                  {lang === 'ur'
                    ? 'اس وقت اگلے 36 گھنٹوں میں اس پیئر کی کوئی ہائی/میڈیم فوریکس فیکٹری نیوز شیڈول نہیں ہے۔ نیچے تازہ بریکنگ نیوز دیکھیں۔'
                    : 'No scheduled high/medium Forex Factory release in the next 36h window right now — check live breaking headlines below.'}
                </div>
              ) : (
                <div className="space-y-2">
                  {calendar.map((ev, idx) => {
                    const matched = matchGoldNewsItem(ev.title);
                    const hasActual = Boolean(ev.actual && ev.actual.trim());
                    return (
                    <div
                      key={`${ev.country}-${ev.dateIso}-${idx}`}
                      className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                        ev.status === 'LIVE_WINDOW'
                          ? 'border-red-500/60 bg-red-950/30'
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
                          <span className="text-slate-400">
                            {ev.minutesUntil === 0
                              ? '· LIVE NOW'
                              : ev.minutesUntil > 0
                                ? `· in ${ev.minutesUntil >= 60 ? `${Math.floor(ev.minutesUntil / 60)}h ${ev.minutesUntil % 60}m` : `${ev.minutesUntil}m`}`
                                : `· ${Math.abs(ev.minutesUntil)}m ago`}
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
                            dir={lang === 'ur' ? 'rtl' : 'ltr'}
                            className={`text-[10.5px] leading-snug ${
                              matched.isInverse ? 'text-orange-200' : 'text-amber-200/85'
                            } ${lang === 'ur' ? 'urdu-text' : ''}`}
                          >
                            {lang === 'ur' ? matched.ruleUr : matched.ruleEn}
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
                            : '⚡ VOLATILE'}
                      </span>
                    </div>
                  );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Breaking Headlines */}
          {!isOtc && (
            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                {lang === 'ur'
                  ? `تازہ ترین بریکنگ نیوز (${assetName})`
                  : `Breaking Headlines (${assetName})`}
              </h3>

              {marketIntelligence?.analystVerdictEn && (
                <div
                  dir={lang === 'ur' ? 'rtl' : 'ltr'}
                  className="p-2.5 rounded-xl border border-cyan-500/30 bg-cyan-950/20 text-xs text-cyan-100 leading-relaxed"
                >
                  {lang === 'ur'
                    ? marketIntelligence.analystVerdictUr || marketIntelligence.analystVerdictEn
                    : marketIntelligence.analystVerdictEn}
                </div>
              )}

              {headlines.length === 0 ? (
                <div className="p-3 rounded-xl border border-slate-800 bg-[#0F1726] text-xs text-slate-400">
                  {lang === 'ur'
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
                {lang === 'ur'
                  ? 'گولڈ / USD نیوز چیٹ شیٹ (8 اہم خبریں)'
                  : 'GOLD / USD NEWS CHEAT SHEET (8 KEY EVENTS)'}
              </h3>
              <span className="text-[10px] font-mono text-slate-400">
                {lang === 'ur'
                  ? 'صرف ایکچوئل + چارٹ کنفرم پر ٹریڈ لیں'
                  : 'Never trade Forecast blindly — confirm chart!'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {GOLD_NEWS_CHECKLIST.map((item) => (
                <div
                  key={item.code}
                  dir={lang === 'ur' ? 'rtl' : 'ltr'}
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
                  <p className={`mt-1 text-[10.5px] leading-snug text-slate-300 ${lang === 'ur' ? 'urdu-text' : ''}`}>
                    {lang === 'ur' ? item.ruleUr : item.ruleEn}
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
