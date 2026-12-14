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
  experienceNoteEn: string;
  experienceNoteUr: string;
  factorsAligned: string[];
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

  // Pillar 1: Candlestick & ICT/Wyckoff Liquidity Sweep (Steve Nison / Al Brooks / Wyckoff)
  if (primary.bias === 'BULLISH') {
    bullScore += Math.round((primary.strength - 38) * 0.85);
    bullReasons.push(primary.name);
  } else if (primary.bias === 'BEARISH') {
    bearScore += Math.round((primary.strength - 38) * 0.85);
    bearReasons.push(primary.name);
  }

  // Pillar 2: Dow Theory Market Structure (Higher Highs/Lows vs Lower Highs/Lows)
  if (technical.structureBias === 'BULLISH') {
    bullScore += 14;
    bullReasons.push('Higher-High Structure');
  } else if (technical.structureBias === 'BEARISH') {
    bearScore += 14;
    bearReasons.push('Lower-Low Structure');
  }

  // Pillar 3: Dr. Alexander Elder Triple Screen EMA 9/21/50 stack
  if (technical.trend === 'UPTREND') {
    bullScore += 20;
    bullReasons.push('EMA 9/21 Uptrend');
    if (technical.ema21 > technical.ema50 && technical.ema50 > 0) {
      bullScore += 6;
    }
  } else if (technical.trend === 'DOWNTREND') {
    bearScore += 20;
    bearReasons.push('EMA 9/21 Downtrend');
    if (technical.ema21 < technical.ema50 && technical.ema50 > 0) {
      bearScore += 6;
    }
  }

  // Pillar 4: Momentum Confluence (RSI 14 + MACD Histogram + Stochastic %K/%D)
  if (technical.rsi14 <= 34) {
    bullScore += 18;
    bullReasons.push(`RSI Oversold (${technical.rsi14.toFixed(0)})`);
  } else if (technical.rsi14 >= 66) {
    bearScore += 18;
    bearReasons.push(`RSI Overbought (${technical.rsi14.toFixed(0)})`);
  } else if (technical.rsi14 > 53 && technical.macdHistogram > 0) {
    bullScore += 11;
    bullReasons.push('Bullish MACD Momentum');
  } else if (technical.rsi14 < 47 && technical.macdHistogram < 0) {
    bearScore += 11;
    bearReasons.push('Bearish MACD Momentum');
  }

  if (technical.stochasticK <= 25 && technical.stochasticK >= technical.stochasticD) {
    bullScore += 9;
    bullReasons.push('Stochastic Bull Cross');
  } else if (technical.stochasticK >= 75 && technical.stochasticK <= technical.stochasticD) {
    bearScore += 9;
    bearReasons.push('Stochastic Bear Cross');
  }

  // Pillar 5: Bollinger Bands & Key Support / Resistance Value Zone (John Bollinger)
  const range = Math.max(technical.resistanceLevel - technical.supportLevel, 1e-9);
  const posInRange = (technical.currentPrice - technical.supportLevel) / range;
  if (
    posInRange <= 0.24 ||
    (technical.bollingerLower > 0 && technical.currentPrice <= technical.bollingerLower * 1.0006)
  ) {
    bullScore += 15;
    bullReasons.push('Support / Lower Band Zone');
  } else if (
    posInRange >= 0.76 ||
    (technical.bollingerUpper > 0 && technical.currentPrice >= technical.bollingerUpper * 0.9994)
  ) {
    bearScore += 15;
    bearReasons.push('Resistance / Upper Band Zone');
  }

  // Pillar 6: Volume Price Analysis (Anna Coulling)
  const volRatio = technical.volumeRatio ?? 1;
  if (volRatio >= 1.2) {
    if (bullScore > bearScore) {
      bullScore += 8;
      bullReasons.push(`Volume Surge (${volRatio.toFixed(1)}x)`);
    } else if (bearScore > bullScore) {
      bearScore += 8;
      bearReasons.push(`Volume Surge (${volRatio.toFixed(1)}x)`);
    }
  }

  // Pillar 7: Personal Profit/Loss Experience Memory (Mark Douglas & Live Journal Adaptation)
  const settled = recentTrades
    .filter((tr) => tr.outcome === 'PROFIT' || tr.outcome === 'LOSS')
    .sort((a, b) => b.entryTime - a.entryTime);

  let consecutiveLosses = 0;
  let consecutiveWins = 0;
  for (const tr of settled) {
    if (tr.outcome === 'LOSS' && consecutiveWins === 0) consecutiveLosses++;
    else if (tr.outcome === 'PROFIT' && consecutiveLosses === 0) consecutiveWins++;
    else break;
  }

  // Learn from pattern-specific win/loss history
  const normalizedPattern = primary.name.toLowerCase();
  const samePatternTrades = settled.filter(
    (tr) => tr.patternName && tr.patternName.toLowerCase().includes(normalizedPattern.split(' ')[0])
  );
  const patternWins = samePatternTrades.filter((tr) => tr.outcome === 'PROFIT').length;
  const patternTotal = samePatternTrades.length;
  const patternWinRate = patternTotal > 0 ? patternWins / patternTotal : null;

  // Learn from same-asset recent performance
  const assetTrades = settled.filter((tr) => tr.asset === assetName).slice(0, 6);
  const assetWins = assetTrades.filter((tr) => tr.outcome === 'PROFIT').length;
  const assetLosses = assetTrades.filter((tr) => tr.outcome === 'LOSS').length;

  let experienceBoost = 0;
  let experienceNoteEn =
    settled.length === 0
      ? 'Fresh session — standard 100-year institutional filters active.'
      : `Session memory: ${settled.filter((t) => t.outcome === 'PROFIT').length}W / ${settled.filter((t) => t.outcome === 'LOSS').length}L guiding entry selectivity.`;
  let experienceNoteUr =
    settled.length === 0
      ? 'نیا سیشن — 100 سالہ معیاری ٹریڈنگ فلٹرز فعال ہیں۔'
      : `سیشن تجربہ: ${settled.filter((t) => t.outcome === 'PROFIT').length} پرافٹ / ${settled.filter((t) => t.outcome === 'LOSS').length} لاس کی بنیاد پر سگنل فلٹر ہو رہا ہے۔`;

  if (patternTotal >= 2 && patternWinRate !== null) {
    if (patternWinRate >= 0.65) {
      experienceBoost += 6;
      experienceNoteEn = `Proven setup: ${primary.name} won ${patternWins}/${patternTotal} times in your journal (+${experienceBoost}% edge).`;
      experienceNoteUr = `آزمودہ پیٹرن: ${primary.nameUr} آپ کے ریکارڈ میں ${patternTotal} میں سے ${patternWins} بار پرافٹ دے چکا ہے۔`;
    } else if (patternWinRate <= 0.35) {
      experienceBoost -= 8;
      experienceNoteEn = `Caution from history: ${primary.name} lost ${patternTotal - patternWins}/${patternTotal} times — requiring stronger confirmation.`;
      experienceNoteUr = `تجربے سے احتیاط: ${primary.nameUr} حالیہ ٹریڈز میں کمزور رہا، اس لیے سخت فلٹر لاگو ہے۔`;
    }
  } else if (consecutiveLosses >= 2) {
    experienceNoteEn = `Risk shield active after ${consecutiveLosses} straight losses — only taking high-confluence A+ setups.`;
    experienceNoteUr = `مسلسل ${consecutiveLosses} لاس کے بعد حفاظتی فلٹر آن ہے — صرف مضبوط A+ سیٹ اپ پر ٹریڈ۔`;
  } else if (consecutiveWins >= 2) {
    experienceNoteEn = `${consecutiveWins}-trade profit streak — maintaining disciplined institutional confluence.`;
    experienceNoteUr = `مسلسل ${consecutiveWins} پرافٹ کا تسلسل — مضبوط کنفرمیشن کے ساتھ نظم و ضبط برقرار۔`;
  } else if (assetLosses >= 2 && assetWins === 0) {
    experienceBoost -= 5;
    experienceNoteEn = `${assetName} had ${assetLosses} recent losses — tightening entry threshold.`;
    experienceNoteUr = `${assetName} پر حالیہ ${assetLosses} لاس کی وجہ سے انٹری فلٹر سخت کر دیا گیا ہے۔`;
  }

  const requiredEdge =
    consecutiveLosses >= 2 ? 28 : experienceBoost < 0 ? 22 : 16;
  const rawEdge = Math.abs(bullScore - bearScore);
  const adjustedEdge = Math.max(0, rawEdge + experienceBoost);
  const suggestedExpiry = timeframe === '1m' ? '1m' : timeframe === '5m' ? '5m' : timeframe;

  // Only force SKIP on Doji if there is ALSO no strong trend/structure edge (>= 24)
  const blockedByIndecision = primary.name === 'Doji Indecision' && rawEdge < 24;

  if (adjustedEdge < requiredEdge || blockedByIndecision) {
    return {
      direction: 'SKIP',
      confidence: Math.min(72, Math.max(52, 56 + Math.round(rawEdge * 0.45))),
      patternName: primary.name,
      patternNameUr: primary.nameUr,
      suggestedExpiry,
      headlineEn: `Wait: ${primary.name} — No Clean Edge Yet`,
      headlineUr: `انتظار: ${primary.nameUr} — صاف انٹری کا انتظار کریں`,
      reasonEn:
        consecutiveLosses >= 2
          ? `After ${consecutiveLosses} recent losses, AB Bot requires stronger A+ confluence on ${assetName}.`
          : `Conflicting pressure on ${assetName} (${primary.name}); waiting for a clean breakout or reversal.`,
      reasonUr:
        consecutiveLosses >= 2
          ? `مسلسل ${consecutiveLosses} لاس کے بعد اے بی بوٹ ${assetName} پر صرف مضبوط A+ پیٹرن کا انتظار کر رہا ہے۔`
          : `${assetName} پر ابھی واضح دباؤ نہیں (${primary.nameUr}) — صاف بریک آؤٹ یا ریورسل کا انتظار کریں۔`,
      experienceNoteEn,
      experienceNoteUr,
      factorsAligned: (bullScore >= bearScore ? bullReasons : bearReasons).slice(0, 3),
      consecutiveLosses,
    };
  }

  if (bullScore > bearScore) {
    const confidence = Math.min(94, Math.max(68, 58 + Math.round(adjustedEdge * 0.68)));
    const topFactors = bullReasons.slice(0, 4);
    return {
      direction: 'UP',
      confidence,
      patternName: primary.name,
      patternNameUr: primary.nameUr,
      suggestedExpiry,
      headlineEn: `TAKE UP (${suggestedExpiry}): ${topFactors.slice(0, 2).join(' + ')}`,
      headlineUr: `اپ (UP) ٹریڈ (${suggestedExpiry}): ${primary.nameUr}`,
      reasonEn: `${assetName} bullish confluence (${topFactors.join(' · ')}) favors an UP (${suggestedExpiry}) trade.`,
      reasonUr: `${assetName} پر ${topFactors.length} مضبوط اشارے (${primary.nameUr}، ٹرینڈ اور مومینٹم) ${suggestedExpiry} کے لیے UP (اپ) ٹریڈ کے حق میں ہیں۔`,
      experienceNoteEn,
      experienceNoteUr,
      factorsAligned: topFactors,
      consecutiveLosses,
    };
  }

  const confidence = Math.min(94, Math.max(68, 58 + Math.round(adjustedEdge * 0.68)));
  const topFactors = bearReasons.slice(0, 4);
  return {
    direction: 'DOWN',
    confidence,
    patternName: primary.name,
    patternNameUr: primary.nameUr,
    suggestedExpiry,
    headlineEn: `TAKE DOWN (${suggestedExpiry}): ${topFactors.slice(0, 2).join(' + ')}`,
    headlineUr: `ڈاؤن (DOWN) ٹریڈ (${suggestedExpiry}): ${primary.nameUr}`,
    reasonEn: `${assetName} bearish confluence (${topFactors.join(' · ')}) favors a DOWN (${suggestedExpiry}) trade.`,
    reasonUr: `${assetName} پر ${topFactors.length} مضبوط اشارے (${primary.nameUr}، ٹرینڈ اور سیل پریشر) ${suggestedExpiry} کے لیے DOWN (ڈاؤن) ٹریڈ کے حق میں ہیں۔`,
    experienceNoteEn,
    experienceNoteUr,
    factorsAligned: topFactors,
    consecutiveLosses,
  };
}
