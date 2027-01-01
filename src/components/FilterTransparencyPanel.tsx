import React from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Clock,
} from 'lucide-react';
import type { Language } from '../types/trading';
import type { LivePatternReadout } from '../utils/patternEngine';
import { TRADING_BOOKS } from '../data/tradingBooks';

import type { ForexEngineProfile } from '../utils/forexEngineProfile';

interface FilterTransparencyPanelProps {
  livePattern: LivePatternReadout | null;
  otcOnlyMode: boolean;
  lang: Language;
  defaultOpen?: boolean;
  forexEngineProfile?: ForexEngineProfile;
  onChangeForexEngineProfile?: (profile: ForexEngineProfile) => void;
}

export const FilterTransparencyPanel: React.FC<FilterTransparencyPanelProps> = ({
  livePattern,
  otcOnlyMode,
  lang,
  defaultOpen = false,
  forexEngineProfile = 'LEGACY_BACKUP',
  onChangeForexEngineProfile,
}) => {
  const [open, setOpen] = React.useState(defaultOpen);

  if (!livePattern) return null;

  const isOtc = otcOnlyMode || livePattern.operatingMode === 'otc';
  const filters = livePattern.filterAudit ?? [];
  const passCount = filters.filter((f) => f.status === 'PASS').length;
  const blockCount = filters.filter((f) => f.status === 'BLOCK').length;
  const waitCount = filters.filter((f) => f.status === 'WAIT').length;
  const [showAllStrategies, setShowAllStrategies] = React.useState(false);
  const stratConsensus = livePattern.strategyConsensus;
  const sortedStrategies = [...(stratConsensus?.strategies ?? [])].sort((a, b) => {
    const aActive = a.bias === 'NEUTRAL' ? 0 : 1;
    const bActive = b.bias === 'NEUTRAL' ? 0 : 1;
    if (aActive !== bActive) return bActive - aActive;
    return b.strength - a.strength;
  });
  const visibleStrategies = showAllStrategies ? sortedStrategies : sortedStrategies.slice(0, 8);
  const dominantBooks = livePattern.weightedConsensus?.dominantBooks ?? [];

  return (
    <div
      data-testid="filter-transparency-panel"
      dir={lang === 'ur' ? 'rtl' : 'ltr'}
      className={`cyber-panel cyber-hud rounded-[4px] border-t border-[#26414e] text-[11px] ${
        lang === 'ur' ? 'urdu-text' : ''
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        data-testid="filter-transparency-toggle"
        aria-expanded={open}
        className="w-full px-2 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 hover:bg-[#10222a]/70 transition-colors cursor-pointer text-left"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <Layers className="w-3.5 h-3.5 text-[#00e5ff] shrink-0" />
          <span className="font-bold font-mono text-[#e6f4f9] whitespace-nowrap">
            {lang === 'ur'
              ? `لائیو فلٹرز، سٹریٹجیز اور ${TRADING_BOOKS.length} کتابوں کا برین`
              : `Live Filters, Strategies & ${TRADING_BOOKS.length}-Book MBBS Brain`}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded-[3px] font-mono text-[10px] font-bold ${
              isOtc
                ? 'cyber-btn-amber'
                : 'cyber-btn-green'
            }`}
          >
            {isOtc ? '16 OTC' : '16 FOREX'}
          </span>
          {filters.length > 0 && (
            <span className="font-mono tabular-nums text-[10px] flex items-center gap-1.5">
              <span className="text-emerald-400 font-semibold">{passCount} PASS</span>
              {blockCount > 0 && (
                <span className="text-red-400 font-semibold">{blockCount} BLOCK</span>
              )}
              {waitCount > 0 && (
                <span className="text-amber-300 font-semibold">{waitCount} WAIT</span>
              )}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-slate-400 shrink-0 text-[10px] font-semibold">
          <span className="hidden sm:inline">
            {open
              ? lang === 'ur'
                ? 'بند کریں'
                : 'Hide Details'
              : lang === 'ur'
                ? 'تمام فلٹرز اور سٹریٹجیز دیکھیں'
                : 'View Active Filters & Strategies'}
          </span>
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </div>
      </button>

      {open && (
        <div className="px-2 sm:px-4 pb-3 pt-2 border-t border-slate-800/70 space-y-3">
          {/* Forex Engine Profile Backup Switcher + EMA/RSI/ICT/VWAP Core 4 Strip + Smart News Phase */}
          {!isOtc && (
            <div className="space-y-2">
              {onChangeForexEngineProfile && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-cyan-500/30 bg-[#08131a]/90 px-2.5 py-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[10.5px] font-bold text-cyan-200">
                      {lang === 'ur' ? 'فوریکس انجن سیٹ اپ (بیک اپ کے ساتھ)' : 'Forex Engine Profile (with Backup)'}
                    </div>
                    <div className="text-[9.5px] text-slate-400">
                      {forexEngineProfile === 'PRO_CORE'
                        ? lang === 'ur'
                          ? 'EMA · RSI · ICT · VWAP مضبوط ہیں · بیک فلٹرز نرم کر دیے گئے ہیں'
                          : 'EMA · RSI · ICT · VWAP boosted · secondary filters eased'
                        : lang === 'ur'
                          ? 'پرانا سخت فلٹر بیک اپ سیٹ اپ فعال ہے'
                          : 'Original conservative backup setup active'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-testid="engine-profile-pro"
                      onClick={() => onChangeForexEngineProfile('PRO_CORE')}
                      className={`px-2 py-1 rounded-[3px] font-mono text-[10px] font-bold border transition cursor-pointer ${
                        forexEngineProfile === 'PRO_CORE'
                          ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                          : 'bg-slate-900/60 border-slate-700 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {lang === 'ur' ? 'PRO CORE آن' : 'PRO CORE'}
                    </button>
                    <button
                      type="button"
                      data-testid="engine-profile-backup"
                      onClick={() => onChangeForexEngineProfile('LEGACY_BACKUP')}
                      className={`px-2 py-1 rounded-[3px] font-mono text-[10px] font-bold border transition cursor-pointer ${
                        forexEngineProfile === 'LEGACY_BACKUP'
                          ? 'bg-amber-500/20 border-amber-400/70 text-amber-200'
                          : 'bg-slate-900/60 border-slate-700 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {lang === 'ur' ? 'بیک اپ (پرانا)' : 'Backup (Old)'}
                    </button>
                  </div>
                </div>
              )}

              {livePattern.corePillars && (
                <div
                  data-testid="core-four-pillars-strip"
                  className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
                >
                  {livePattern.corePillars.pillars.map((p) => {
                    const cls =
                      p.bias === 'UP'
                        ? 'border-emerald-500/45 bg-emerald-950/30 text-emerald-200'
                        : p.bias === 'DOWN'
                          ? 'border-rose-500/45 bg-rose-950/30 text-rose-200'
                          : 'border-slate-700/70 bg-slate-900/45 text-slate-300';
                    const arrow = p.bias === 'UP' ? '▲ UP' : p.bias === 'DOWN' ? '▼ DN' : '— FLAT';
                    return (
                      <div key={p.id} className={`rounded-[4px] border px-2 py-1.5 ${cls}`}>
                        <div className="flex items-center justify-between gap-1 font-mono text-[10px] font-bold">
                          <span>{p.id}</span>
                          <span>{arrow}</span>
                        </div>
                        <div className="text-[9.5px] opacity-85 truncate">
                          {lang === 'ur' ? p.detailUr : p.detailEn}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {livePattern.newsPhase && (
                <div
                  data-testid="smart-news-phase-card"
                  className={`rounded-[4px] border px-2.5 py-1.5 flex flex-col gap-0.5 ${
                    livePattern.newsPhase.phase === 'PRE_NEWS_FREEZE'
                      ? 'border-rose-500/50 bg-rose-950/30 text-rose-200'
                      : livePattern.newsPhase.phase === 'NEWS_TRADE_ACTIVE'
                        ? 'border-amber-500/50 bg-amber-950/30 text-amber-200'
                        : 'border-emerald-500/35 bg-emerald-950/20 text-emerald-200'
                  }`}
                >
                  <div className="font-mono text-[10px] font-bold">
                    {lang === 'ur' ? livePattern.newsPhase.labelUr : livePattern.newsPhase.labelEn}
                  </div>
                  <div className="text-[9.5px] opacity-90">
                    {lang === 'ur'
                      ? livePattern.newsPhase.psychologyNoteUr
                      : livePattern.newsPhase.psychologyNoteEn}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Active 12-Filter Live Audit Matrix */}
          {filters.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
              {filters.map((item) => {
                const badgeCls =
                  item.status === 'PASS'
                    ? 'border-emerald-500/35 bg-emerald-950/25'
                    : item.status === 'BLOCK'
                      ? 'border-red-500/45 bg-red-950/30'
                      : item.status === 'WAIT'
                        ? 'border-amber-500/40 bg-amber-950/25'
                        : 'border-slate-700/60 bg-slate-900/40';
                const statusTxtCls =
                  item.status === 'PASS'
                    ? 'text-emerald-300'
                    : item.status === 'BLOCK'
                      ? 'text-red-300'
                      : item.status === 'WAIT'
                        ? 'text-amber-300'
                        : 'text-slate-400';
                const Icon =
                  item.status === 'PASS'
                    ? ShieldCheck
                    : item.status === 'BLOCK'
                      ? ShieldAlert
                      : item.status === 'WAIT'
                        ? Clock
                        : ShieldOff;

                return (
                  <div
                    key={item.id}
                    className={`rounded-lg border px-2.5 py-2 space-y-0.5 ${badgeCls}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-100 text-[10.5px] leading-snug">
                        {lang === 'ur' ? item.labelUr : item.labelEn}
                      </span>
                      <span className={`inline-flex items-center gap-1 font-mono text-[9.5px] font-bold shrink-0 ${statusTxtCls}`}>
                        <Icon className="w-3 h-3" />
                        {item.status}
                      </span>
                    </div>
                    <p className="text-[10px] font-mono text-slate-300 leading-snug">
                      {lang === 'ur' ? item.detailUr : item.detailEn}
                    </p>
                    {item.sourceNote && (
                      <p className="text-[9.5px] text-slate-500 truncate">
                        {item.sourceNote}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Active Strategies Firing Now */}
          {visibleStrategies.length > 0 && (
            <div className="rounded-lg border border-slate-800 bg-[#0F172A]/80 p-2.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-sky-300 text-[11px] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isOtc
                    ? lang === 'ur'
                      ? 'ابھی چل رہی 16 کوٹیکس OTC سٹریٹجیز:'
                      : 'Active 16 Quotex OTC Strategies:'
                    : lang === 'ur'
                      ? 'ابھی چل رہی 16 فوریکس / ICT / SMC سٹریٹجیز:'
                      : 'Active 16 Forex / ICT / SMC Strategies:'}
                </span>
                <div className="flex items-center gap-2">
                  {stratConsensus && (
                    <span className="font-mono text-[10px] text-slate-300">
                      {stratConsensus.bullVotes} UP · {stratConsensus.bearVotes} DOWN ({stratConsensus.consensusBias})
                    </span>
                  )}
                  {sortedStrategies.length > 8 && (
                    <button
                      type="button"
                      onClick={() => setShowAllStrategies((p) => !p)}
                      className="text-[10px] font-semibold text-sky-300 hover:text-sky-200 underline cursor-pointer"
                    >
                      {showAllStrategies
                        ? lang === 'ur'
                          ? 'کم دکھائیں'
                          : 'Show Top 8'
                        : lang === 'ur'
                          ? `سب ${sortedStrategies.length} دکھائیں`
                          : `Show All ${sortedStrategies.length}`}
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {visibleStrategies.map((st) => (
                  <span
                    key={st.id}
                    title={lang === 'ur' ? st.reasonUr : st.reasonEn}
                    className={`px-2 py-0.5 rounded border font-mono text-[10px] ${
                      st.bias === 'UP'
                        ? 'border-emerald-500/40 bg-emerald-950/35 text-emerald-200'
                        : st.bias === 'DOWN'
                          ? 'border-red-500/40 bg-red-950/35 text-red-200'
                          : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {lang === 'ur' ? st.nameUr || st.name : st.name} · {st.bias} {st.strength}%
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Active MBBS Book Brain Summary */}
          <div
            data-testid="forty-book-audit-box"
            className="rounded-lg border border-slate-800 bg-[#0F172A]/75 px-2.5 py-2 space-y-2 text-[10px] text-slate-300"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-200">
                  <BookOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  {lang === 'ur'
                    ? `${TRADING_BOOKS.length} کتابوں کا MBBS برین فعال ہے`
                    : `${TRADING_BOOKS.length}-Book MBBS Trading Brain Active`}
                </span>
                {livePattern.fortyBookAudit && (
                  <span
                    data-testid="forty-book-mapped-badge"
                    className="px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold bg-emerald-950/70 border border-emerald-500/40 text-emerald-300"
                  >
                    {lang === 'ur'
                      ? `${livePattern.fortyBookAudit.mappedBooksCount}/${livePattern.fortyBookAudit.totalLibraryBooks} کتابیں لائیو کوڈ میں`
                      : `${livePattern.fortyBookAudit.mappedBooksCount}/${livePattern.fortyBookAudit.totalLibraryBooks} Books Mapped to Live Code`}
                  </span>
                )}
              </div>
              <span className="text-slate-400 truncate">
                {dominantBooks.length > 0
                  ? `${lang === 'ur' ? 'اہم کتابیں:' : 'Leading:'} ${dominantBooks.join(' · ')}`
                  : lang === 'ur'
                    ? 'کینڈلز، آرڈر فلو، ICT/SMC، اسٹاک مارکیٹ، کوانٹ اور رسک مینجمنٹ'
                    : 'Candlesticks · Orderflow · ICT/SMC · Stock Breakouts · Quant · FX Macro'}
              </span>
            </div>

            {livePattern.fortyBookAudit && livePattern.fortyBookAudit.checks.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5 pt-1 border-t border-slate-800/80">
                {livePattern.fortyBookAudit.checks.map((chk) => {
                  const chipCls =
                    chk.status === 'PASS'
                      ? chk.bias === 'UP'
                        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                        : chk.bias === 'DOWN'
                          ? 'border-red-500/40 bg-red-950/30 text-red-200'
                          : 'border-sky-500/35 bg-sky-950/25 text-sky-200'
                      : chk.status === 'BLOCK'
                        ? 'border-red-500/50 bg-red-950/35 text-red-200'
                        : 'border-slate-700/70 bg-slate-900/50 text-slate-300';
                  const statusColor =
                    chk.status === 'PASS'
                      ? 'text-emerald-300'
                      : chk.status === 'BLOCK'
                        ? 'text-red-300'
                        : 'text-slate-400';
                  return (
                    <div
                      key={chk.bookId}
                      data-testid={`book-check-${chk.bookId}`}
                      className={`rounded border px-2 py-1.5 space-y-0.5 ${chipCls}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-[10px] truncate text-slate-100">
                          {chk.bookTitle}
                        </span>
                        <span className={`font-mono text-[9px] font-bold shrink-0 ${statusColor}`}>
                          {chk.status}{chk.bias !== 'NEUTRAL' ? ` ${chk.bias}` : ''}
                        </span>
                      </div>
                      <p className="text-[9px] text-slate-400 truncate">
                        {chk.author} · {lang === 'ur' ? chk.ruleNameUr : chk.ruleNameEn}
                      </p>
                      <p className="text-[9.5px] font-mono leading-snug text-slate-200/90">
                        {lang === 'ur' ? chk.detailUr : chk.detailEn}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
