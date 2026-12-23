import React, { useEffect } from 'react';
import { BookOpen, FileDown, ShieldCheck, X } from 'lucide-react';
import { TRADING_BOOKS } from '../data/tradingBooks';
import type { Language } from '../types/trading';
import { GOLD_NEWS_CHECKLIST } from '../utils/goldNewsEngine';

interface BotGuidePreviewModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
}

const FOREX_STRATEGIES = [
  'Orderflow Absorption',
  'CVD Delta Divergence',
  'ICT Fair Value Gap (FVG)',
  'Liquidity Sweep + MSS',
  'Session Range Breakout (ORB)',
  'VWAP Bounce / Reclaim',
  'EMA 9/21/50 Ribbon',
  'Bollinger Expansion',
  'S/R Polarity Retest',
  'Turtle Soup Sweep',
  'Holy Grail Pullback',
  'Micro Candle Extraction',
  'ICT Unicorn Model',
  'ICT 2022 Model',
  'ICT Silver Bullet',
  'SMC Institutional Method',
];

const OTC_STRATEGIES = [
  'Alligator Awakening',
  'CCI-14 Snipe Combo',
  '3-Indicator Confluence',
  'OTC Fakeout Reversal',
  'SNR Pinbar Rejection',
  'SuperTrend Impulse',
  'Parabolic SAR Dots',
  'EMA 5/13 Sniper Cross',
  'Stochastic 5/3/3 Hook',
  'Williams %R Snapback',
  'Donchian 10-Bar Break',
  'Round-Number Bounce',
  'ICT Unicorn (OTC-Isolated)',
  'ICT 2022 Model (OTC)',
  'ICT Silver Bullet (OTC)',
  'SMC Method (OTC)',
];

const TWELVE_FILTERS = [
  '1. Operating Mode (Forex Real vs OTC Isolated)',
  '2. 40-Book MBBS Consensus Score (0–100)',
  '3. Trend & Structure (EMA 9/21/50 + HH/HL)',
  '4. Candle Anatomy (31 Nison / Al Brooks Patterns)',
  '5. 16 Mode-Specific Strategy Votes',
  '6. Orderflow & Delta Pressure (CVD / Absorption)',
  '7. Multi-Timeframe Matrix (1m to 1D)',
  '8. Anti-Trap & 1s Micro-Impulse Guard',
  '9. Upcoming News Freeze (AUTO-OFF in OTC)',
  '10. Exchange Orderbook Flow (AUTO-OFF in OTC)',
  '11. Spread & Slippage Guard (AUTO-OFF in OTC)',
  '12. Session & Loss Cooldown Shield',
];

export const BotGuidePreviewModal: React.FC<BotGuidePreviewModalProps> = ({
  open,
  onClose,
  lang,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const isUr = lang === 'ur';

  return (
    <div
      data-testid="pdf-guide-preview-modal"
      role="dialog"
      aria-modal="true"
      aria-label="AB Bot Complete Inventory Guide Preview"
      dir={isUr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[90vh] flex flex-col rounded-lg border border-cyan-500/50 bg-[#07111a] text-slate-100 shadow-[0_0_40px_rgba(0,229,255,0.2)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-3 border-b border-cyan-500/30 bg-[#0b1824] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-4 h-4 text-cyan-300 shrink-0" />
            <div className="min-w-0">
              <div className={`text-xs sm:text-sm font-bold text-white truncate ${isUr ? 'urdu-text' : ''}`}>
                {isUr
                  ? 'AB Bot مکمل گائیڈ (صرف پریویو — لائیو ایپ میں چھپی ہوئی)'
                  : 'AB Bot Complete Inventory Guide (Preview Only — Hidden Live)'}
              </div>
              <div className="text-[10px] text-cyan-300/80 font-mono truncate">
                {TRADING_BOOKS.length} Books · 16 Forex + 16 OTC Strategies · 12 Filters · 8 Gold News Rules
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/docs/ab-bot-inventory.pdf"
              download="AB-Bot-Complete-Inventory.pdf"
              data-testid="pdf-modal-download-btn"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-emerald-500/55 bg-emerald-950/75 hover:bg-emerald-900/85 text-emerald-200 text-[11px] font-bold whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{isUr ? 'PDF ڈاؤن لوڈ' : 'Download PDF'}</span>
            </a>
            <button
              type="button"
              data-testid="pdf-modal-close-btn"
              onClick={onClose}
              aria-label="Close guide preview"
              className="inline-flex items-center justify-center w-8 h-8 rounded border border-slate-600 bg-slate-800/90 hover:bg-slate-700 text-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Inline Guide Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-5 text-xs sm:text-[13px] leading-relaxed">
          {/* Dual Mode Summary */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-md border border-cyan-500/35 bg-[#0a1926] p-3">
              <h3 className="text-cyan-300 font-bold text-xs uppercase tracking-wide mb-1.5">
                Forex Real Market Mode
              </h3>
              <ul className="space-y-1 text-slate-200 text-[11.5px] list-disc list-inside">
                <li>Timeframes: <b>1m, 2m, 5m, 15m, 1h, 2h, 4h, 1d</b></li>
                <li>1H / 2H / 4H Swing Engine with EMA 9/21/50, VWAP &amp; TP1/TP2/TP3</li>
                <li>Compact SL/TP &amp; Live Pips strip right under the timer bar</li>
                <li>Live News Brain, Orderbook Depth, CSM, SMT &amp; Spread Guard ON</li>
              </ul>
            </div>
            <div className="rounded-md border border-amber-500/35 bg-[#17140b] p-3">
              <h3 className="text-amber-300 font-bold text-xs uppercase tracking-wide mb-1.5">
                Quotex OTC Mode (Isolated)
              </h3>
              <ul className="space-y-1 text-slate-200 text-[11.5px] list-disc list-inside">
                <li>Strictly scoped horizons: <b>5s, 10s, 30s, 1m, 2m, 5m</b></li>
                <li>Fast 120ms local live-tick loop + ultra-short male voice call</li>
                <li>Damped wave generation to reduce fake micro-reversals</li>
                <li>News, orderbook, spread guard &amp; mid-trade warnings AUTO-OFF</li>
              </ul>
            </div>
          </section>

          {/* Zone Touch & Auto-Update v2 */}
          <section className="rounded-md border border-emerald-500/35 bg-[#081a18] p-3">
            <h3 className="text-emerald-300 font-bold text-xs uppercase tracking-wide mb-1.5">
              Chart Blueprint, Zone Touch Rotation &amp; Auto-Update v2
            </h3>
            <ul className="space-y-1 text-slate-200 text-[11.5px] list-disc list-inside">
              <li>Draws Session High/Low, BSL/SSL liquidity, Bull/Bear Order Blocks, FVG, Trendline, BOS/CHoCH &amp; Entry/SL/TP1/TP2/TP3 map.</li>
              <li><b>Live Zone Touch:</b> Detects APPROACHING / TOUCHED / MITIGATED and auto-marks the next aligned strategy zone inside the blueprint strip.</li>
              <li><b>Auto-Update v2:</b> Fixed spinning loop — removed SW unregister cycle, added 120s timestamped localStorage guard, verified against live <code>/version.json</code>, with 6s abort/failsafe timers.</li>
              <li><b>Trade Music:</b> Exact uploaded beat (<code>/audio/trade-beat.mp3</code>) with single header ON/OFF toggle and automatic ducking under short voice calls.</li>
            </ul>
          </section>

          {/* Strategies */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-md border border-slate-700 bg-[#0b1520] p-3">
              <h3 className="text-sky-300 font-bold text-xs uppercase tracking-wide mb-2">
                16 Forex Strategies
              </h3>
              <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-200 list-decimal list-inside">
                {FOREX_STRATEGIES.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </div>
            <div className="rounded-md border border-slate-700 bg-[#0b1520] p-3">
              <h3 className="text-amber-300 font-bold text-xs uppercase tracking-wide mb-2">
                16 Quotex OTC Strategies
              </h3>
              <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-200 list-decimal list-inside">
                {OTC_STRATEGIES.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </div>
          </section>

          {/* Gold News 8-Item Cheat Sheet */}
          <section className="rounded-md border border-yellow-500/35 bg-[#151208] p-3">
            <h3 className="text-yellow-300 font-bold text-xs uppercase tracking-wide mb-2">
              Gold News 8-Item Cheat Sheet
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead>
                  <tr className="border-b border-yellow-500/30 text-yellow-200">
                    <th className="py-1.5 pr-2">#</th>
                    <th className="py-1.5 pr-2">Event</th>
                    <th className="py-1.5 pr-2">Rule</th>
                  </tr>
                </thead>
                <tbody>
                  {GOLD_NEWS_CHECKLIST.map((item) => (
                    <tr key={item.code} className="border-b border-slate-800/80 last:border-0">
                      <td className="py-1.5 pr-2 font-mono font-bold text-yellow-300">{item.number}</td>
                      <td className="py-1.5 pr-2 whitespace-nowrap font-bold text-white">
                        {item.shortLabel}
                        {item.isInverse && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-black">
                            ULTA
                          </span>
                        )}
                      </td>
                      <td className={`py-1.5 text-slate-200 ${isUr ? 'urdu-text' : ''}`}>
                        {isUr ? item.ruleUr : item.ruleEn}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 12 Live Filters */}
          <section className="rounded-md border border-slate-700 bg-[#0b1520] p-3">
            <h3 className="text-cyan-300 font-bold text-xs uppercase tracking-wide mb-2">
              12 Live Transparency Filters
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 text-[11px] text-slate-200">
              {TWELVE_FILTERS.map((f) => (
                <div key={f} className="px-2 py-1 rounded bg-slate-900/80 border border-slate-800">
                  {f}
                </div>
              ))}
            </div>
          </section>

          {/* All 40 Trading Books */}
          <section className="rounded-md border border-violet-500/35 bg-[#0e0c1a] p-3">
            <h3 className="text-violet-300 font-bold text-xs uppercase tracking-wide mb-2">
              Complete {TRADING_BOOKS.length}-Book Trading MBBS Library
            </h3>
            <ol className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] text-slate-200 list-decimal list-inside">
              {TRADING_BOOKS.map((book) => (
                <li key={book.id}>
                  <span className="font-semibold text-white">{book.title}</span> — {book.author} ({book.year})
                </li>
              ))}
            </ol>
          </section>

          {/* Honest Risk Disclaimer */}
          <div className="rounded-md border border-amber-500/45 bg-amber-950/30 p-3 flex items-start gap-2 text-[11px] text-amber-100">
            <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <p className={isUr ? 'urdu-text' : ''}>
              {isUr
                ? 'ایماندارانہ نوٹ: کوئی بھی بوٹ 100٪ ون ریٹ کی ضمانت نہیں دے سکتا۔ Quotex OTC کے چارٹ بروکر کے اپنے پرائیویٹ فیڈ پر چلتے ہیں، اس لیے ہمیشہ پہلے ڈیمو پر ٹیسٹ کریں اور چھوٹے رسک کے ساتھ ٹریڈ کریں۔'
                : 'Honest Risk Note: No bot can guarantee a 100% win rate. Quotex OTC feeds are broker-private synthetic curves; always test on Demo first and manage risk strictly.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
