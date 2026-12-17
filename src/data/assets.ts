import type { AssetPair } from '../types/trading';

export const QUOTEX_ASSETS: AssetPair[] = [
  // ─── FOREX LIVE PAIRS ─────────────────────────────────────────────────────
  { id: 'eur-usd', symbol: 'EURUSDT', displayName: 'EUR/USD', category: 'Forex', payout: 0.89, decimals: 5, basePrice: 1.0842, fxBase: 'EUR', fxQuote: 'USD', binanceSymbol: 'EURUSDT' },
  { id: 'gbp-usd', symbol: 'GBPUSDT', displayName: 'GBP/USD', category: 'Forex', payout: 0.87, decimals: 5, basePrice: 1.2715, fxBase: 'GBP', fxQuote: 'USD', binanceSymbol: 'GBPUSDT' },
  { id: 'aud-usd', symbol: 'AUDUSDT', displayName: 'AUD/USD', category: 'Forex', payout: 0.86, decimals: 5, basePrice: 0.6584, fxBase: 'AUD', fxQuote: 'USD', binanceSymbol: 'AUDUSDT' },
  { id: 'nzd-usd', symbol: 'NZDUSD', displayName: 'NZD/USD', category: 'Forex', payout: 0.86, decimals: 5, basePrice: 0.5945, fxBase: 'NZD', fxQuote: 'USD' },
  { id: 'usd-jpy', symbol: 'USDJPY', displayName: 'USD/JPY', category: 'Forex', payout: 0.87, decimals: 3, basePrice: 153.2, fxBase: 'USD', fxQuote: 'JPY' },
  { id: 'usd-cad', symbol: 'USDCAD', displayName: 'USD/CAD', category: 'Forex', payout: 0.86, decimals: 5, basePrice: 1.3925, fxBase: 'USD', fxQuote: 'CAD' },
  { id: 'usd-chf', symbol: 'USDCHF', displayName: 'USD/CHF', category: 'Forex', payout: 0.85, decimals: 5, basePrice: 0.8815, fxBase: 'USD', fxQuote: 'CHF' },
  { id: 'eur-gbp', symbol: 'EURGBP', displayName: 'EUR/GBP', category: 'Forex', payout: 0.86, decimals: 5, basePrice: 0.8525, fxBase: 'EUR', fxQuote: 'GBP' },
  { id: 'eur-jpy', symbol: 'EURJPY', displayName: 'EUR/JPY', category: 'Forex', payout: 0.87, decimals: 3, basePrice: 165.8, fxBase: 'EUR', fxQuote: 'JPY' },
  { id: 'gbp-jpy', symbol: 'GBPJPY', displayName: 'GBP/JPY', category: 'Forex', payout: 0.88, decimals: 3, basePrice: 194.6, fxBase: 'GBP', fxQuote: 'JPY' },
  { id: 'aud-chf', symbol: 'AUDCHF', displayName: 'AUD/CHF', category: 'Forex', payout: 0.85, decimals: 5, basePrice: 0.5805, fxBase: 'AUD', fxQuote: 'CHF' },
  { id: 'aud-jpy', symbol: 'AUDJPY', displayName: 'AUD/JPY', category: 'Forex', payout: 0.86, decimals: 3, basePrice: 100.85, fxBase: 'AUD', fxQuote: 'JPY' },
  { id: 'aud-cad', symbol: 'AUDCAD', displayName: 'AUD/CAD', category: 'Forex', payout: 0.85, decimals: 5, basePrice: 0.9165, fxBase: 'AUD', fxQuote: 'CAD' },
  { id: 'cad-jpy', symbol: 'CADJPY', displayName: 'CAD/JPY', category: 'Forex', payout: 0.85, decimals: 3, basePrice: 110.05, fxBase: 'CAD', fxQuote: 'JPY' },
  { id: 'chf-jpy', symbol: 'CHFJPY', displayName: 'CHF/JPY', category: 'Forex', payout: 0.85, decimals: 3, basePrice: 173.8, fxBase: 'CHF', fxQuote: 'JPY' },

  // ─── FOREX OTC & EXOTIC QUOTEX PAIRS (24/7) ───────────────────────────────
  { id: 'eur-usd-otc', symbol: 'EURUSD_OTC', displayName: 'EUR/USD (OTC)', category: 'Forex OTC', payout: 0.91, decimals: 5, basePrice: 1.0842, fxBase: 'EUR', fxQuote: 'USD' },
  { id: 'gbp-usd-otc', symbol: 'GBPUSD_OTC', displayName: 'GBP/USD (OTC)', category: 'Forex OTC', payout: 0.9, decimals: 5, basePrice: 1.2715, fxBase: 'GBP', fxQuote: 'USD' },
  { id: 'nzd-usd-otc', symbol: 'NZDUSD_OTC', displayName: 'NZD/USD (OTC)', category: 'Forex OTC', payout: 0.92, decimals: 5, basePrice: 0.5945, fxBase: 'NZD', fxQuote: 'USD' },
  { id: 'nzd-cad-otc', symbol: 'NZDCAD_OTC', displayName: 'NZD/CAD (OTC)', category: 'Forex OTC', payout: 0.91, decimals: 5, basePrice: 0.828, fxBase: 'NZD', fxQuote: 'CAD' },
  { id: 'nzd-chf-otc', symbol: 'NZDCHF_OTC', displayName: 'NZD/CHF (OTC)', category: 'Forex OTC', payout: 0.91, decimals: 5, basePrice: 0.524, fxBase: 'NZD', fxQuote: 'CHF' },
  { id: 'nzd-jpy-otc', symbol: 'NZDJPY_OTC', displayName: 'NZD/JPY (OTC)', category: 'Forex OTC', payout: 0.9, decimals: 3, basePrice: 91.1, fxBase: 'NZD', fxQuote: 'JPY' },
  { id: 'aud-chf-otc', symbol: 'AUDCHF_OTC', displayName: 'AUD/CHF (OTC)', category: 'Forex OTC', payout: 0.92, decimals: 5, basePrice: 0.5805, fxBase: 'AUD', fxQuote: 'CHF' },
  { id: 'aud-nzd-otc', symbol: 'AUDNZD_OTC', displayName: 'AUD/NZD (OTC)', category: 'Forex OTC', payout: 0.92, decimals: 5, basePrice: 1.1075, fxBase: 'AUD', fxQuote: 'NZD' },
  { id: 'aud-cad-otc', symbol: 'AUDCAD_OTC', displayName: 'AUD/CAD (OTC)', category: 'Forex OTC', payout: 0.9, decimals: 5, basePrice: 0.9165, fxBase: 'AUD', fxQuote: 'CAD' },
  { id: 'aud-jpy-otc', symbol: 'AUDJPY_OTC', displayName: 'AUD/JPY (OTC)', category: 'Forex OTC', payout: 0.9, decimals: 3, basePrice: 100.85, fxBase: 'AUD', fxQuote: 'JPY' },
  { id: 'usd-idr-otc', symbol: 'USDIDR_OTC', displayName: 'USD/IDR (OTC)', category: 'Forex OTC', payout: 0.93, decimals: 2, basePrice: 15850.0, fxBase: 'USD', fxQuote: 'IDR' },
  { id: 'usd-pkr-otc', symbol: 'USDPKR_OTC', displayName: 'USD/PKR (OTC)', category: 'Forex OTC', payout: 0.92, decimals: 2, basePrice: 278.5, fxBase: 'USD', fxQuote: 'PKR' },
  { id: 'usd-inr-otc', symbol: 'USDINR_OTC', displayName: 'USD/INR (OTC)', category: 'Forex OTC', payout: 0.92, decimals: 3, basePrice: 84.4, fxBase: 'USD', fxQuote: 'INR' },
  { id: 'usd-brl-otc', symbol: 'USDBRL_OTC', displayName: 'USD/BRL (OTC)', category: 'Forex OTC', payout: 0.93, decimals: 4, basePrice: 5.785, fxBase: 'USD', fxQuote: 'BRL' },
  { id: 'usd-try-otc', symbol: 'USDTRY_OTC', displayName: 'USD/TRY (OTC)', category: 'Forex OTC', payout: 0.91, decimals: 4, basePrice: 34.45, fxBase: 'USD', fxQuote: 'TRY' },
  { id: 'usd-mxn-otc', symbol: 'USDMXN_OTC', displayName: 'USD/MXN (OTC)', category: 'Forex OTC', payout: 0.91, decimals: 4, basePrice: 20.18, fxBase: 'USD', fxQuote: 'MXN' },
  { id: 'usd-bdt-otc', symbol: 'USDBDT_OTC', displayName: 'USD/BDT (OTC)', category: 'Forex OTC', payout: 0.92, decimals: 2, basePrice: 119.5, fxBase: 'USD', fxQuote: 'BDT' },
  { id: 'usd-egp-otc', symbol: 'USDEGP_OTC', displayName: 'USD/EGP (OTC)', category: 'Forex OTC', payout: 0.91, decimals: 3, basePrice: 49.2, fxBase: 'USD', fxQuote: 'EGP' },
  { id: 'usd-cop-otc', symbol: 'USDCOP_OTC', displayName: 'USD/COP (OTC)', category: 'Forex OTC', payout: 0.91, decimals: 2, basePrice: 4380.0, fxBase: 'USD', fxQuote: 'COP' },
  { id: 'usd-ars-otc', symbol: 'USDARS_OTC', displayName: 'USD/ARS (OTC)', category: 'Forex OTC', payout: 0.92, decimals: 2, basePrice: 1005.0, fxBase: 'USD', fxQuote: 'ARS' },
  { id: 'usd-zar-otc', symbol: 'USDZAR_OTC', displayName: 'USD/ZAR (OTC)', category: 'Forex OTC', payout: 0.9, decimals: 4, basePrice: 18.05, fxBase: 'USD', fxQuote: 'ZAR' },
  { id: 'usd-ngn-otc', symbol: 'USDNGN_OTC', displayName: 'USD/NGN (OTC)', category: 'Forex OTC', payout: 0.91, decimals: 2, basePrice: 1660.0, fxBase: 'USD', fxQuote: 'NGN' },
  { id: 'usd-jpy-otc', symbol: 'USDJPY_OTC', displayName: 'USD/JPY (OTC)', category: 'Forex OTC', payout: 0.9, decimals: 3, basePrice: 153.2, fxBase: 'USD', fxQuote: 'JPY' },
  { id: 'usd-cad-otc', symbol: 'USDCAD_OTC', displayName: 'USD/CAD (OTC)', category: 'Forex OTC', payout: 0.9, decimals: 5, basePrice: 1.3925, fxBase: 'USD', fxQuote: 'CAD' },
  { id: 'usd-chf-otc', symbol: 'USDCHF_OTC', displayName: 'USD/CHF (OTC)', category: 'Forex OTC', payout: 0.89, decimals: 5, basePrice: 0.8815, fxBase: 'USD', fxQuote: 'CHF' },
  { id: 'eur-gbp-otc', symbol: 'EURGBP_OTC', displayName: 'EUR/GBP (OTC)', category: 'Forex OTC', payout: 0.9, decimals: 5, basePrice: 0.8525, fxBase: 'EUR', fxQuote: 'GBP' },
  { id: 'eur-jpy-otc', symbol: 'EURJPY_OTC', displayName: 'EUR/JPY (OTC)', category: 'Forex OTC', payout: 0.9, decimals: 3, basePrice: 165.8, fxBase: 'EUR', fxQuote: 'JPY' },
  { id: 'eur-chf-otc', symbol: 'EURCHF_OTC', displayName: 'EUR/CHF (OTC)', category: 'Forex OTC', payout: 0.89, decimals: 5, basePrice: 0.9555, fxBase: 'EUR', fxQuote: 'CHF' },
  { id: 'eur-cad-otc', symbol: 'EURCAD_OTC', displayName: 'EUR/CAD (OTC)', category: 'Forex OTC', payout: 0.89, decimals: 5, basePrice: 1.5095, fxBase: 'EUR', fxQuote: 'CAD' },
  { id: 'eur-aud-otc', symbol: 'EURAUD_OTC', displayName: 'EUR/AUD (OTC)', category: 'Forex OTC', payout: 0.9, decimals: 5, basePrice: 1.6465, fxBase: 'EUR', fxQuote: 'AUD' },
  { id: 'eur-nzd-otc', symbol: 'EURNZD_OTC', displayName: 'EUR/NZD (OTC)', category: 'Forex OTC', payout: 0.91, decimals: 5, basePrice: 1.8235, fxBase: 'EUR', fxQuote: 'NZD' },
  { id: 'gbp-jpy-otc', symbol: 'GBPJPY_OTC', displayName: 'GBP/JPY (OTC)', category: 'Forex OTC', payout: 0.91, decimals: 3, basePrice: 194.6, fxBase: 'GBP', fxQuote: 'JPY' },
  { id: 'gbp-cad-otc', symbol: 'GBPCAD_OTC', displayName: 'GBP/CAD (OTC)', category: 'Forex OTC', payout: 0.9, decimals: 5, basePrice: 1.7705, fxBase: 'GBP', fxQuote: 'CAD' },
  { id: 'gbp-chf-otc', symbol: 'GBPCHF_OTC', displayName: 'GBP/CHF (OTC)', category: 'Forex OTC', payout: 0.89, decimals: 5, basePrice: 1.1205, fxBase: 'GBP', fxQuote: 'CHF' },
  { id: 'gbp-aud-otc', symbol: 'GBPAUD_OTC', displayName: 'GBP/AUD (OTC)', category: 'Forex OTC', payout: 0.9, decimals: 5, basePrice: 1.931, fxBase: 'GBP', fxQuote: 'AUD' },
  { id: 'gbp-nzd-otc', symbol: 'GBPNZD_OTC', displayName: 'GBP/NZD (OTC)', category: 'Forex OTC', payout: 0.91, decimals: 5, basePrice: 2.1385, fxBase: 'GBP', fxQuote: 'NZD' },
  { id: 'cad-chf-otc', symbol: 'CADCHF_OTC', displayName: 'CAD/CHF (OTC)', category: 'Forex OTC', payout: 0.89, decimals: 5, basePrice: 0.633, fxBase: 'CAD', fxQuote: 'CHF' },
  { id: 'cad-jpy-otc', symbol: 'CADJPY_OTC', displayName: 'CAD/JPY (OTC)', category: 'Forex OTC', payout: 0.89, decimals: 3, basePrice: 110.05, fxBase: 'CAD', fxQuote: 'JPY' },
  { id: 'chf-jpy-otc', symbol: 'CHFJPY_OTC', displayName: 'CHF/JPY (OTC)', category: 'Forex OTC', payout: 0.89, decimals: 3, basePrice: 173.8, fxBase: 'CHF', fxQuote: 'JPY' },

  // ─── CRYPTO OTC (QUOTEX 24/7 HIGH-PAYOUT) ───────────────────────────────────
  { id: 'btc-usd-otc', symbol: 'BTCUSD_OTC', displayName: 'BTC/USD (OTC)', category: 'Crypto OTC', payout: 0.92, decimals: 2, basePrice: 94250.0 },
  { id: 'eth-usd-otc', symbol: 'ETHUSD_OTC', displayName: 'ETH/USD (OTC)', category: 'Crypto OTC', payout: 0.91, decimals: 2, basePrice: 3420.5 },
  { id: 'sol-usd-otc', symbol: 'SOLUSD_OTC', displayName: 'SOL/USD (OTC)', category: 'Crypto OTC', payout: 0.91, decimals: 2, basePrice: 214.8 },
  { id: 'ton-usd-otc', symbol: 'TONUSD_OTC', displayName: 'TON/USD (OTC)', category: 'Crypto OTC', payout: 0.9, decimals: 3, basePrice: 5.65 },
  { id: 'xrp-usd-otc', symbol: 'XRPUSD_OTC', displayName: 'XRP/USD (OTC)', category: 'Crypto OTC', payout: 0.9, decimals: 4, basePrice: 2.385 },
  { id: 'doge-usd-otc', symbol: 'DOGEUSD_OTC', displayName: 'DOGE/USD (OTC)', category: 'Crypto OTC', payout: 0.9, decimals: 5, basePrice: 0.3915 },
  { id: 'ltc-usd-otc', symbol: 'LTCUSD_OTC', displayName: 'LTC/USD (OTC)', category: 'Crypto OTC', payout: 0.9, decimals: 2, basePrice: 98.4 },
  { id: 'bnb-usd-otc', symbol: 'BNBUSD_OTC', displayName: 'BNB/USD (OTC)', category: 'Crypto OTC', payout: 0.9, decimals: 2, basePrice: 692.3 },
  { id: 'ada-usd-otc', symbol: 'ADAUSD_OTC', displayName: 'ADA/USD (OTC)', category: 'Crypto OTC', payout: 0.9, decimals: 4, basePrice: 0.885 },
  { id: 'pepe-usd-otc', symbol: 'PEPEUSD_OTC', displayName: 'PEPE/USD (OTC)', category: 'Crypto OTC', payout: 0.91, decimals: 6, basePrice: 0.0000195 },

  // ─── CRYPTO LIVE 24/7 PAIRS ───────────────────────────────────────────────
  { id: 'btc-usd', symbol: 'BTCUSDT', displayName: 'BTC/USD', category: 'Crypto', payout: 0.91, decimals: 2, basePrice: 94250.0, binanceSymbol: 'BTCUSDT' },
  { id: 'eth-usd', symbol: 'ETHUSDT', displayName: 'ETH/USD', category: 'Crypto', payout: 0.89, decimals: 2, basePrice: 3420.5, binanceSymbol: 'ETHUSDT' },
  { id: 'usdc-usdt', symbol: 'USDCUSDT', displayName: 'USDC/USDT', category: 'Crypto', payout: 0.85, decimals: 4, basePrice: 1.0, binanceSymbol: 'USDCUSDT' },
  { id: 'sol-usd', symbol: 'SOLUSDT', displayName: 'SOL/USD', category: 'Crypto', payout: 0.88, decimals: 2, basePrice: 214.8, binanceSymbol: 'SOLUSDT' },
  { id: 'bnb-usd', symbol: 'BNBUSDT', displayName: 'BNB/USD', category: 'Crypto', payout: 0.87, decimals: 2, basePrice: 692.3, binanceSymbol: 'BNBUSDT' },
  { id: 'xrp-usd', symbol: 'XRPUSDT', displayName: 'XRP/USD', category: 'Crypto', payout: 0.86, decimals: 4, basePrice: 2.385, binanceSymbol: 'XRPUSDT' },
  { id: 'doge-usd', symbol: 'DOGEUSDT', displayName: 'DOGE/USD', category: 'Crypto', payout: 0.85, decimals: 5, basePrice: 0.3915, binanceSymbol: 'DOGEUSDT' },
  { id: 'ltc-usd', symbol: 'LTCUSDT', displayName: 'LTC/USD', category: 'Crypto', payout: 0.86, decimals: 2, basePrice: 98.4, binanceSymbol: 'LTCUSDT' },
  { id: 'ada-usd', symbol: 'ADAUSDT', displayName: 'ADA/USD', category: 'Crypto', payout: 0.85, decimals: 4, basePrice: 0.885, binanceSymbol: 'ADAUSDT' },
  { id: 'trx-usd', symbol: 'TRXUSDT', displayName: 'TRX/USD', category: 'Crypto', payout: 0.85, decimals: 5, basePrice: 0.245, binanceSymbol: 'TRXUSDT' },
  { id: 'ton-usd', symbol: 'TONUSDT', displayName: 'TON/USD', category: 'Crypto', payout: 0.87, decimals: 3, basePrice: 5.65, binanceSymbol: 'TONUSDT' },

  // ─── COMMODITIES ──────────────────────────────────────────────────────────
  { id: 'xau-usd', symbol: 'PAXGUSDT', displayName: 'XAU/USD (Gold)', category: 'Commodities', payout: 0.88, decimals: 2, basePrice: 2665.4, binanceSymbol: 'PAXGUSDT' },
  { id: 'xag-usd-otc', symbol: 'XAGUSD_OTC', displayName: 'XAG/USD Silver (OTC)', category: 'Commodities', payout: 0.89, decimals: 3, basePrice: 31.25 },
  { id: 'uscrude-otc', symbol: 'USCRUDE_OTC', displayName: 'USCrude Oil (OTC)', category: 'Commodities', payout: 0.88, decimals: 2, basePrice: 70.4 },
  { id: 'ukbrent-otc', symbol: 'UKBRENT_OTC', displayName: 'UKBrent Oil (OTC)', category: 'Commodities', payout: 0.88, decimals: 2, basePrice: 74.1 },

  // ─── STOCKS & INDICES (QUOTEX OTC) ────────────────────────────────────────
  { id: 'msft-otc', symbol: 'MSFT_OTC', displayName: 'Microsoft (OTC)', category: 'Stocks & Indices', payout: 0.89, decimals: 2, basePrice: 428.5 },
  { id: 'aapl-otc', symbol: 'AAPL_OTC', displayName: 'Apple (OTC)', category: 'Stocks & Indices', payout: 0.89, decimals: 2, basePrice: 234.8 },
  { id: 'intc-otc', symbol: 'INTC_OTC', displayName: 'Intel (OTC)', category: 'Stocks & Indices', payout: 0.88, decimals: 2, basePrice: 24.6 },
  { id: 'ba-otc', symbol: 'BA_OTC', displayName: 'Boeing (OTC)', category: 'Stocks & Indices', payout: 0.88, decimals: 2, basePrice: 158.4 },
  { id: 'meta-otc', symbol: 'META_OTC', displayName: 'Meta / Facebook (OTC)', category: 'Stocks & Indices', payout: 0.89, decimals: 2, basePrice: 592.0 },
  { id: 'nasdaq-otc', symbol: 'NASDAQ_OTC', displayName: 'NASDAQ 100 (OTC)', category: 'Stocks & Indices', payout: 0.87, decimals: 2, basePrice: 20950.0 },
  { id: 'us30-otc', symbol: 'US30_OTC', displayName: 'US30 Dow Jones (OTC)', category: 'Stocks & Indices', payout: 0.87, decimals: 2, basePrice: 43850.0 },
];

export const ASSET_CATEGORIES: AssetPair['category'][] = [
  'Crypto OTC',
  'Forex OTC',
  'Forex',
  'Crypto',
  'Commodities',
  'Stocks & Indices',
];

export const ALLOWED_SYMBOLS = new Set(QUOTEX_ASSETS.map((a) => a.symbol));

export function getAssetBySymbol(symbol: string): AssetPair {
  return QUOTEX_ASSETS.find((a) => a.symbol === symbol) ?? QUOTEX_ASSETS[0];
}
