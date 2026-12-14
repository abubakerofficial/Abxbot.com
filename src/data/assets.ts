import type { AssetPair } from '../types/trading';

export const QUOTEX_ASSETS: AssetPair[] = [
  {
    id: 'eur-usd',
    symbol: 'EURUSDT',
    displayName: 'EUR/USD',
    category: 'Forex',
    payout: 0.89,
    decimals: 5,
    basePrice: 1.0842,
  },
  {
    id: 'gbp-usd',
    symbol: 'GBPUSDT',
    displayName: 'GBP/USD',
    category: 'Forex',
    payout: 0.87,
    decimals: 5,
    basePrice: 1.2715,
  },
  {
    id: 'aud-usd',
    symbol: 'AUDUSDT',
    displayName: 'AUD/USD',
    category: 'Forex',
    payout: 0.85,
    decimals: 5,
    basePrice: 0.6584,
  },
  {
    id: 'btc-usd',
    symbol: 'BTCUSDT',
    displayName: 'BTC/USD',
    category: 'Crypto',
    payout: 0.91,
    decimals: 2,
    basePrice: 94250.0,
  },
  {
    id: 'eth-usd',
    symbol: 'ETHUSDT',
    displayName: 'ETH/USD',
    category: 'Crypto',
    payout: 0.88,
    decimals: 2,
    basePrice: 3420.5,
  },
  {
    id: 'xau-usd',
    symbol: 'PAXGUSDT',
    displayName: 'XAU/USD (Gold)',
    category: 'Commodities',
    payout: 0.86,
    decimals: 2,
    basePrice: 2665.4,
  },
  {
    id: 'sol-usd',
    symbol: 'SOLUSDT',
    displayName: 'SOL/USD',
    category: 'Crypto',
    payout: 0.86,
    decimals: 2,
    basePrice: 214.8,
  },
  {
    id: 'bnb-usd',
    symbol: 'BNBUSDT',
    displayName: 'BNB/USD',
    category: 'Crypto',
    payout: 0.85,
    decimals: 2,
    basePrice: 692.3,
  },
  {
    id: 'xrp-usd',
    symbol: 'XRPUSDT',
    displayName: 'XRP/USD',
    category: 'Crypto',
    payout: 0.84,
    decimals: 4,
    basePrice: 2.385,
  },
  {
    id: 'doge-usd',
    symbol: 'DOGEUSDT',
    displayName: 'DOGE/USD',
    category: 'Crypto',
    payout: 0.83,
    decimals: 5,
    basePrice: 0.3915,
  },
];

export const ALLOWED_SYMBOLS = new Set(QUOTEX_ASSETS.map((a) => a.symbol));

export function getAssetBySymbol(symbol: string): AssetPair {
  return QUOTEX_ASSETS.find((a) => a.symbol === symbol) ?? QUOTEX_ASSETS[0];
}
