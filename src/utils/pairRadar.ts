import { getAssetBySymbol } from '../data/assets';
import type { Timeframe, TradeRecord } from '../types/trading';
import { computeTechnicalSummary } from './indicators';
import { fetchMarketCandlesData } from './marketFeed';
import { evaluateLivePattern } from './patternEngine';

export interface PairRadarItem {
  symbol: string;
  displayName: string;
  payout: number;
  direction: 'UP' | 'DOWN' | 'SKIP';
  confirmed: boolean;
  confidence: number;
  checksPassed: number;
  totalChecks: number;
  htfTrend: 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
  price: number;
  decimals: number;
}

export const RADAR_WATCHLIST_SYMBOLS = [
  'EURUSDT',
  'NZDUSD_OTC',
  'AUDCHF_OTC',
  'USDIDR_OTC',
  'USDPKR_OTC',
  'GBPJPY_OTC',
  'BTCUSDT',
  'PAXGUSDT',
];

export async function scanQuotexWatchlist(
  timeframe: Timeframe,
  expirySeconds: number,
  recentTrades: TradeRecord[],
  symbols: string[] = RADAR_WATCHLIST_SYMBOLS
): Promise<PairRadarItem[]> {
  const results = await Promise.all(
    symbols.map(async (symbol): Promise<PairRadarItem | null> => {
      try {
        const asset = getAssetBySymbol(symbol);
        const [primaryFeed, htfFeed] = await Promise.all([
          fetchMarketCandlesData(symbol, timeframe, 60),
          timeframe === '1h'
            ? Promise.resolve(null)
            : fetchMarketCandlesData(symbol, '1h', 40),
        ]);

        if (primaryFeed.candles.length < 10) return null;
        const tech = computeTechnicalSummary(primaryFeed.candles);
        const htfTrend = htfFeed && htfFeed.candles.length >= 10
          ? computeTechnicalSummary(htfFeed.candles).trend
          : tech.trend;

        const readout = evaluateLivePattern(
          tech,
          asset.displayName,
          timeframe,
          recentTrades,
          expirySeconds,
          [],
          primaryFeed.candles,
          htfTrend
        );

        if (!readout) return null;

        return {
          symbol: asset.symbol,
          displayName: asset.displayName,
          payout: asset.payout,
          direction: readout.direction,
          confirmed: readout.confirmed,
          confidence: readout.confidence,
          checksPassed: readout.checksPassed,
          totalChecks: readout.totalChecks,
          htfTrend,
          price: tech.currentPrice,
          decimals: asset.decimals,
        };
      } catch {
        return null;
      }
    })
  );

  return results
    .filter((item): item is PairRadarItem => item !== null)
    .sort((a, b) => {
      if (a.confirmed !== b.confirmed) return a.confirmed ? -1 : 1;
      if ((a.direction !== 'SKIP') !== (b.direction !== 'SKIP')) {
        return a.direction !== 'SKIP' ? -1 : 1;
      }
      return b.confidence - a.confidence;
    });
}
