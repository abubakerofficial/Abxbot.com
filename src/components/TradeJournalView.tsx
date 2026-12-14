import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { JournalStats, Language, TradeOutcome, TradeRecord } from '../types/trading';
import { t } from '../utils/i18n';
import { formatSignedCurrency } from '../utils/indicators';

interface TradeJournalViewProps {
  trades: TradeRecord[];
  stats: JournalStats;
  onManualSettle: (tradeId: string, outcome: 'PROFIT' | 'LOSS') => void;
  onDeleteTrade: (tradeId: string) => void;
  onClearAll: () => void;
  onGoToDesk: () => void;
  lang: Language;
}

type FilterType = 'ALL' | TradeOutcome;

export const TradeJournalView: React.FC<TradeJournalViewProps> = ({
  trades,
  stats,
  onManualSettle,
  onDeleteTrade,
  onClearAll,
  onGoToDesk,
  lang,
}) => {
  const [filter, setFilter] = useState<FilterType>('ALL');
  const [search, setSearch] = useState('');

  const filteredTrades = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trades.filter((tr) => {
      if (filter !== 'ALL' && tr.outcome !== filter) return false;
      if (!q) return true;
      return (
        tr.asset.toLowerCase().includes(q) ||
        tr.patternName.toLowerCase().includes(q) ||
        tr.direction.toLowerCase().includes(q)
      );
    });
  }, [trades, filter, search]);

  const handleExport = () => {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), stats, trades }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ab-bot-trade-log-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-slate-800/90">
        <div className="max-w-2xl space-y-1">
          <h1 className="text-xl font-bold text-slate-100 font-display">
            {t(lang, 'journalTitle')}
          </h1>
          <p
            className={`text-sm text-slate-400 ${lang === 'ur' ? 'urdu-text' : ''}`}
            dir={lang === 'ur' ? 'rtl' : 'ltr'}
          >
            {t(lang, 'journalSubtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            disabled={trades.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={onClearAll}
            disabled={trades.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-700 hover:bg-red-950/40 hover:border-red-800/60 hover:text-red-300 disabled:opacity-40 text-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Log</span>
          </button>
        </div>
      </div>

      {/* 4-Column Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-800/90 border border-slate-800/90 rounded-xl bg-[#101726]">
        <div className="p-4">
          <div className="text-xs text-slate-400">{t(lang, 'winRate')}</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-100">
            {stats.winRate.toFixed(1)}%
          </div>
          <div className="mt-0.5 text-xs text-slate-400 font-mono tabular-nums">
            {stats.wins} Profit · {stats.losses} Loss
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">{t(lang, 'netPnL')}</div>
          <div
            className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
              stats.netPnL > 0
                ? 'text-emerald-400'
                : stats.netPnL < 0
                  ? 'text-red-400'
                  : 'text-slate-100'
            }`}
          >
            {formatSignedCurrency(stats.netPnL)}
          </div>
          <div className="mt-0.5 text-xs text-slate-400 font-mono tabular-nums">
            Volume ${stats.totalVolume.toFixed(2)}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Session Streak</div>
          <div
            className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
              stats.currentStreak > 0
                ? 'text-emerald-400'
                : stats.currentStreak < 0
                  ? 'text-red-400'
                  : 'text-slate-300'
            }`}
          >
            {stats.currentStreak > 0
              ? `${stats.currentStreak} ${stats.currentStreak === 1 ? 'Win' : 'Wins'}`
              : stats.currentStreak < 0
                ? `${Math.abs(stats.currentStreak)} ${Math.abs(stats.currentStreak) === 1 ? 'Loss' : 'Losses'}`
                : 'Neutral'}
          </div>
          <div className="mt-0.5 text-xs text-slate-400 font-mono tabular-nums">
            {stats.active} Active · {stats.settledTrades} Settled
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-400">Strongest Setup</div>
          <div className="mt-1 text-sm font-semibold text-slate-100 truncate">
            {stats.bestPattern ? stats.bestPattern.name : 'Building experience...'}
          </div>
          <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {stats.bestPattern
              ? `${stats.bestPattern.winRate}% win rate (${stats.bestPattern.count} ${stats.bestPattern.count === 1 ? 'trade' : 'trades'})`
              : 'Settle trades to track accuracy'}
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter trade outcomes"
          className="flex items-center gap-1 p-1 bg-[#101726] border border-slate-800 rounded-lg"
        >
          {(['ALL', 'PROFIT', 'LOSS', 'ACTIVE'] as FilterType[]).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setFilter(item)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                filter === item
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item === 'ALL' ? 'All Trades' : item}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="journal-search" className="sr-only">
            Search trades
          </label>
          <input
            id="journal-search"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by pair, UP/DOWN, or setup..."
            className="w-full h-9 pl-9 pr-3 bg-[#101726] border border-slate-800 rounded-lg text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Ledger Table */}
      <div className="border border-slate-800/90 rounded-xl bg-[#101726] overflow-hidden">
        {filteredTrades.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-3">
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              {t(lang, 'emptyJournal')}
            </p>
            <button
              type="button"
              onClick={onGoToDesk}
              className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-lg cursor-pointer"
            >
              {t(lang, 'navDesk')}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0D131F] text-[11px] font-medium text-slate-400">
                  <th className="py-3 px-4">Time & Pair</th>
                  <th className="py-3 px-4">Direction</th>
                  <th className="py-3 px-4">Setup Detected</th>
                  <th className="py-3 px-4 text-right">Stake</th>
                  <th className="py-3 px-4 text-right">Result (PROFIT / LOSS)</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-xs">
                {filteredTrades.map((tr) => (
                  <tr key={tr.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-semibold text-slate-100">{tr.asset}</div>
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                        {new Date(tr.entryTime).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}{' '}
                        · {tr.timeframe}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-bold font-mono ${
                          tr.direction === 'UP' ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {tr.direction === 'UP' ? (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDownRight className="w-3.5 h-3.5" />
                        )}
                        {tr.direction}
                      </span>
                    </td>
                    <td className="py-3 px-4 max-w-[260px] truncate text-slate-200">
                      {tr.patternName}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                      ${tr.stake.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap font-mono tabular-nums">
                      {tr.outcome === 'PROFIT' && (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          PROFIT {formatSignedCurrency(tr.profitLoss)}
                        </span>
                      )}
                      {tr.outcome === 'LOSS' && (
                        <span className="inline-flex items-center gap-1 font-bold text-red-400">
                          <XCircle className="w-3.5 h-3.5" />
                          LOSS {formatSignedCurrency(tr.profitLoss)}
                        </span>
                      )}
                      {tr.outcome === 'ACTIVE' && (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-400">
                          <Clock className="w-3.5 h-3.5" />
                          ACTIVE
                        </span>
                      )}
                      {tr.outcome === 'TIE' && (
                        <span className="font-semibold text-slate-400">TIE $0.00</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {tr.outcome !== 'PROFIT' && (
                          <button
                            type="button"
                            onClick={() => onManualSettle(tr.id, 'PROFIT')}
                            aria-label={`Mark ${tr.asset} ${tr.direction} trade as profit`}
                            className="px-2 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-950/60 border border-emerald-800/50 rounded cursor-pointer"
                          >
                            Profit
                          </button>
                        )}
                        {tr.outcome !== 'LOSS' && (
                          <button
                            type="button"
                            onClick={() => onManualSettle(tr.id, 'LOSS')}
                            aria-label={`Mark ${tr.asset} ${tr.direction} trade as loss`}
                            className="px-2 py-1 text-[11px] font-medium text-red-300 hover:bg-red-950/60 border border-red-800/50 rounded cursor-pointer"
                          >
                            Loss
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteTrade(tr.id)}
                          aria-label={`Delete ${tr.asset} ${tr.direction} trade`}
                          className="p-1 text-slate-500 hover:text-red-400 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
