import type { TechnicalSummary, Timeframe, TradeRecord } from '../types/trading';

export interface LivePatternReadout {
  direction: 'UP' | 'DOWN' | 'SKIP';
  confidence: number;
  patternName: string;
  patternNameUr: string;
  suggestedExpiry: string;
  headlineEn: string;
  headlineUr: string;
  reasonEn: string;
  reasonUr: string;
  consecutiveLosses: number;
}

export function evaluateLivePattern(
  technical: TechnicalSummary,
  assetName: string,
  timeframe: Timeframe,
  recentTrades: TradeRecord[]
): LivePatternReadout | null {
  if (technical.currentPrice <= 0) return null;

  const primary = technical.patterns[0] ?? {
    name: 'Price Action Structure',
    nameUr: 'پرائس ایکشن پیٹرن',
    bias: 'NEUTRAL' as const,
    bookReference: 'Technical Analysis',
    strength: 55,
  };

  let bullScore = 0;
  let bearScore = 0;
  const bullReasons: string[] = [];
  const bearReasons: string[] = [];

  // 1. Candlestick pattern weight (Steve Nison / Al Brooks / Thomas Bulkowski)
  if (primary.bias === 'BULLISH') {
    bullScore += Math.round((primary.strength - 40) * 0.85);
    bullReasons.push(primary.name);
  } else if (primary.bias === 'BEARISH') {
    bearScore += Math.round((primary.strength - 40) * 0.85);
    bearReasons.push(primary.name);
  }

  // 2. EMA 9/21 trend alignment (Dow / Elder Triple Screen)
  if (technical.trend === 'UPTREND') {
    bullScore += 22;
    bullReasons.push('EMA 9/21 Uptrend');
  } else if (technical.trend === 'DOWNTREND') {
    bearScore += 22;
    bearReasons.push('EMA 9/21 Downtrend');
  }

  // 3. Momentum (RSI 14 + MACD Histogram)
  if (technical.rsi14 <= 34) {
    bullScore += 18;
    bullReasons.push(`RSI Oversold (${technical.rsi14.toFixed(0)})`);
  } else if (technical.rsi14 >= 66) {
    bearScore += 18;
    bearReasons.push(`RSI Overbought (${technical.rsi14.toFixed(0)})`);
  } else if (technical.rsi14 > 54 && technical.macdHistogram > 0) {
    bullScore += 10;
    bullReasons.push('Positive MACD Momentum');
  } else if (technical.rsi14 < 46 && technical.macdHistogram < 0) {
    bearScore += 10;
    bearReasons.push('Negative MACD Momentum');
  }

  // 4. Support / Resistance & Bollinger proximity (John Bollinger / Wyckoff)
  const range = Math.max(technical.resistanceLevel - technical.supportLevel, 1e-9);
  const posInRange = (technical.currentPrice - technical.supportLevel) / range;
  if (posInRange <= 0.22 || (technical.bollingerLower > 0 && technical.currentPrice <= technical.bollingerLower * 1.0005)) {
    bullScore += 15;
    bullReasons.push('Near Support / Lower Band');
  } else if (posInRange >= 0.78 || (technical.bollingerUpper > 0 && technical.currentPrice >= technical.bollingerUpper * 0.9995)) {
    bearScore += 15;
    bearReasons.push('Near Resistance / Upper Band');
  }

  // 5. Session loss streak discipline (Mark Douglas)
  const settled = recentTrades
    .filter((tr) => tr.outcome === 'PROFIT' || tr.outcome === 'LOSS')
    .sort((a, b) => b.entryTime - a.entryTime);
  let consecutiveLosses = 0;
  for (const tr of settled) {
    if (tr.outcome === 'LOSS') consecutiveLosses++;
    else break;
  }

  const requiredEdge = consecutiveLosses >= 2 ? 28 : 16;
  const edge = Math.abs(bullScore - bearScore);
  const suggestedExpiry = timeframe === '1m' ? '1m' : timeframe === '5m' ? '5m' : timeframe;

  if (edge < requiredEdge || primary.name === 'Doji Indecision') {
    return {
      direction: 'SKIP',
      confidence: Math.min(72, Math.max(52, 58 + Math.round(edge * 0.4))),
      patternName: primary.name,
      patternNameUr: primary.nameUr,
      suggestedExpiry,
      headlineEn: `Wait: ${primary.name} — Waiting for Clean Entry`,
      headlineUr: `انتظار: ${primary.nameUr} — صاف انٹری کا انتظار کریں`,
      reasonEn:
        consecutiveLosses >= 2
          ? `After ${consecutiveLosses} recent losses, AB Bot requires stronger A+ confluence on ${assetName}.`
          : `Mixed momentum on ${assetName} (${primary.name}); waiting for a clear breakout or reversal.`,
      reasonUr:
        consecutiveLosses >= 2
          ? `مسلسل ${consecutiveLosses} لاس کے بعد اے بی بوٹ ${assetName} پر صرف مضبوط A+ پیٹرن کا انتظار کر رہا ہے۔`
          : `${assetName} پر ابھی واضح رجحان نہیں (${primary.nameUr}) — صاف سگنل کا انتظار کریں۔`,
      consecutiveLosses,
    };
  }

  if (bullScore > bearScore) {
    const confidence = Math.min(92, Math.max(66, 56 + Math.round(edge * 0.72)));
    return {
      direction: 'UP',
      confidence,
      patternName: primary.name,
      patternNameUr: primary.nameUr,
      suggestedExpiry,
      headlineEn: `Live Pattern UP: ${primary.name}`,
      headlineUr: `لائیو پیٹرن اپ (UP): ${primary.nameUr}`,
      reasonEn: `${assetName} bullish confluence (${bullReasons.slice(0, 3).join(' · ')}) favors an UP (${suggestedExpiry}) entry.`,
      reasonUr: `${assetName} پر ${primary.nameUr} اور مضبوط بائے مومینٹم کی بنیاد پر ${suggestedExpiry} کے لیے UP (اپ) پیٹرن بن رہا ہے۔`,
      consecutiveLosses,
    };
  }

  const confidence = Math.min(92, Math.max(66, 56 + Math.round(edge * 0.72)));
  return {
    direction: 'DOWN',
    confidence,
    patternName: primary.name,
    patternNameUr: primary.nameUr,
    suggestedExpiry,
    headlineEn: `Live Pattern DOWN: ${primary.name}`,
    headlineUr: `لائیو پیٹرن ڈاؤن (DOWN): ${primary.nameUr}`,
    reasonEn: `${assetName} bearish confluence (${bearReasons.slice(0, 3).join(' · ')}) favors a DOWN (${suggestedExpiry}) entry.`,
    reasonUr: `${assetName} پر ${primary.nameUr} اور سیل پریشر کی بنیاد پر ${suggestedExpiry} کے لیے DOWN (ڈاؤن) پیٹرن بن رہا ہے۔`,
    consecutiveLosses,
  };
}
