import type { TradeDirection } from '../types/trading.ts';

export interface QueueableSignalItem {
  symbol: string;
  displayName: string;
  direction: TradeDirection;
  confidence: number;
  confirmed: boolean;
  vipTier: 'GOLD' | 'BTC' | null;
  mtfAligned?: boolean;
  detectedAt?: number;
}

export interface RankedSignalQueue<T extends QueueableSignalItem> {
  primary: T | null;
  queued: T[];
  totalCount: number;
}

function getPriorityRank(item: QueueableSignalItem): number {
  let score = 0;
  if (item.confirmed) score += 10_000;
  if (item.vipTier === 'GOLD') score += 5_000;
  else if (item.vipTier === 'BTC') score += 4_000;
  if (item.mtfAligned) score += 500;
  score += Math.max(0, Math.min(100, item.confidence)) * 3;
  return score;
}

/**
 * Deduplicates and deterministically queues simultaneous incoming trade alerts
 * so two trades arriving at the exact same second never freeze or confuse the desk.
 */
export function rankAndQueueIncomingSignals<T extends QueueableSignalItem>(
  items: T[]
): RankedSignalQueue<T> {
  if (!Array.isArray(items) || items.length === 0) {
    return { primary: null, queued: [], totalCount: 0 };
  }

  // Deduplicate by symbol, keeping the stronger/fresher entry
  const bySymbol = new Map<string, T>();
  for (const item of items) {
    const key = item.symbol.toUpperCase();
    const existing = bySymbol.get(key);
    if (!existing) {
      bySymbol.set(key, item);
      continue;
    }
    const existingRank = getPriorityRank(existing);
    const nextRank = getPriorityRank(item);
    if (
      nextRank > existingRank ||
      (nextRank === existingRank && (item.detectedAt ?? 0) > (existing.detectedAt ?? 0))
    ) {
      bySymbol.set(key, item);
    }
  }

  const sorted = Array.from(bySymbol.values()).sort((a, b) => {
    const diff = getPriorityRank(b) - getPriorityRank(a);
    if (diff !== 0) return diff;
    return (a.detectedAt ?? 0) - (b.detectedAt ?? 0);
  });

  return {
    primary: sorted[0] ?? null,
    queued: sorted.slice(1, 5),
    totalCount: sorted.length,
  };
}
