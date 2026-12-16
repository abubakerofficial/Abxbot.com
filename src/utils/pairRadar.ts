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
  upcomingStatus?: 'READY' | 'INCOMING' | 'WAIT';
}

export const RADAR_WATCHLIST_SYMBOLS = [
  'EURUSDT',
  'GBPUSDT',
  'AUDUSDT',
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'PAXGUSDT',
  'NZDUSD_OTC',
  'AUDCHF_OTC',
  'USDIDR_OTC',
  'USDPKR_OTC',
  'GBPJPY_OTC',
  'EURJPY_OTC',
  'USDJPY_OTC',
  'USDCAD_OTC',
  'AUDCAD_OTC',
];

export async function scanQuotexWatchlist(
  timeframe: Timeframe,
  expirySeconds: number,
  recentTrades: TradeRecord[],
  symbols: string[] = RADAR_WATCHLIST_SYMBOLS
): Promise<PairRadarItem[]> {
  const preScreened = await Promise.all(
    symbols.map(async (symbol) => {
      try {
        const asset = getAssetBySymbol(symbol);
        const primaryFeed = await fetchMarketCandlesData(symbol, timeframe, 60);
        if (primaryFeed.candles.length < 10) return null;
        const tech = computeTechnicalSummary(primaryFeed.candles);
        const quickReadout = evaluateLivePattern(
          tech,
          asset.displayName,
          timeframe,
          recentTrades,
          expirySeconds,
          [],
          primaryFeed.candles,
          tech.trend
        );
        if (!quickReadout) return null;
        return { asset, candles: primaryFeed.candles, tech, quickReadout };
      } catch {
        return null;
      }
    })
  );

  const valid = preScreened.filter(
    (entry): entry is NonNullable<typeof entry> => entry !== null
  );

  const results = await Promise.all(
    valid.map(async ({ asset, candles, tech, quickReadout }): Promise<PairRadarItem> => {
      // Only fetch separate 1H candles when primary timeframe already shows a non-SKIP setup (cuts network load ~70%)
      if (timeframe === '1h' || quickReadout.direction === 'SKIP') {
        return {
          symbol: asset.symbol,
          displayName: asset.displayName,
          payout: asset.payout,
          direction: quickReadout.direction,
          confirmed: quickReadout.confirmed,
          confidence: quickReadout.confidence,
          checksPassed: quickReadout.checksPassed,
          totalChecks: quickReadout.totalChecks,
          htfTrend: tech.trend,
          price: tech.currentPrice,
          decimals: asset.decimals,
          upcomingStatus:
            quickReadout.confirmed && quickReadout.direction !== 'SKIP'
              ? 'READY'
              : quickReadout.direction !== 'SKIP' ||
                  (quickReadout.checksPassed >= 4 && quickReadout.confidence >= 62)
                ? 'INCOMING'
                : 'WAIT',
        };
      }

      try {
        const htfFeed = await fetchMarketCandlesData(asset.symbol, '1h', 40);
        const htfTrend =
          htfFeed.candles.length >= 10
            ? computeTechnicalSummary(htfFeed.candles).trend
            : tech.trend;
        const verified =
          evaluateLivePattern(
            tech,
            asset.displayName,
            timeframe,
            recentTrades,
            expirySeconds,
            [],
            candles,
            htfTrend
          ) ?? quickReadout;

        return {
          symbol: asset.symbol,
          displayName: asset.displayName,
          payout: asset.payout,
          direction: verified.direction,
          confirmed: verified.confirmed,
          confidence: verified.confidence,
          checksPassed: verified.checksPassed,
          totalChecks: verified.totalChecks,
          htfTrend,
          price: tech.currentPrice,
          decimals: asset.decimals,
          upcomingStatus:
            verified.confirmed && verified.direction !== 'SKIP'
              ? 'READY'
              : verified.direction !== 'SKIP' ||
                  (verified.checksPassed >= 4 && verified.confidence >= 62)
                ? 'INCOMING'
                : 'WAIT',
        };
      } catch {
        return {
          symbol: asset.symbol,
          displayName: asset.displayName,
          payout: asset.payout,
          direction: quickReadout.direction,
          confirmed: quickReadout.confirmed,
          confidence: quickReadout.confidence,
          checksPassed: quickReadout.checksPassed,
          totalChecks: quickReadout.totalChecks,
          htfTrend: tech.trend,
          price: tech.currentPrice,
          decimals: asset.decimals,
          upcomingStatus: quickReadout.confirmed ? 'READY' : 'INCOMING',
        };
      }
    })
  );

  return results.sort((a, b) => {
    if (a.confirmed !== b.confirmed) return a.confirmed ? -1 : 1;
    const aInc = a.upcomingStatus === 'INCOMING';
    const bInc = b.upcomingStatus === 'INCOMING';
    if (aInc !== bInc) return aInc ? -1 : 1;
    if ((a.direction !== 'SKIP') !== (b.direction !== 'SKIP')) {
      return a.direction !== 'SKIP' ? -1 : 1;
    }
    return b.confidence - a.confidence;
  });
}
