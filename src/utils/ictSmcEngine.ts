import type { Candle, Timeframe } from '../types/trading.ts';

export interface IctSmcSignalItem {
  id: 'ict_unicorn' | 'ict_2022_model' | 'ict_silver_bullet' | 'smc_method';
  name: string;
  nameUr: string;
  bias: 'UP' | 'DOWN' | 'NEUTRAL';
  strength: number; // 0..100
  active: boolean;
  reasonEn: string;
  reasonUr: string;
}

export interface SilverBulletWindowInfo {
  inWindow: boolean;
  windowNameEn: string;
  windowNameUr: string;
  pktRangeEn: string;
  nyHour: number;
}

export interface IctSmcSummary {
  unicorn: IctSmcSignalItem;
  model2022: IctSmcSignalItem;
  silverBullet: IctSmcSignalItem;
  smcMethod: IctSmcSignalItem;
  silverBulletWindow: SilverBulletWindowInfo;
  structureEvent: 'BULL_BOS' | 'BEAR_BOS' | 'BULL_CHOCH' | 'BEAR_CHOCH' | 'NONE';
  zone: 'DISCOUNT' | 'PREMIUM' | 'EQUILIBRIUM';
  rangePct: number; // 0..100
  hasBreakerBlock: 'BULLISH' | 'BEARISH' | 'NONE';
  hasFvgOverlap: boolean;
  activeCount: number;
  bullCount: number;
  bearCount: number;
  dominantBias: 'UP' | 'DOWN' | 'NEUTRAL';
  longHorizonReady: boolean; // True when 5m / 15m move is strongly backed by ICT/SMC
  items: IctSmcSignalItem[];
}

function getNewYorkHourMinute(nowMs: number): { hour: number; minute: number; tzName: string } {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    }).formatToParts(new Date(nowMs));
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const tz = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'EST';
    return { hour: h === 24 ? 0 : h, minute: m, tzName: tz };
  } catch {
    const d = new Date(nowMs - 5 * 3600 * 1000);
    return { hour: d.getUTCHours(), minute: d.getUTCMinutes(), tzName: 'EST' };
  }
}

/**
 * Computes exact DST-aware ICT Silver Bullet Killzone windows in NY time & PKT.
 * - London Open: 03:00–04:00 NY
 * - NY AM:       10:00–11:00 NY
 * - NY PM:       14:00–15:00 NY
 */
export function getSilverBulletWindow(nowMs = Date.now()): SilverBulletWindowInfo {
  const { hour, tzName } = getNewYorkHourMinute(nowMs);
  const isEdt = /EDT/i.test(tzName);
  const londonPkt = isEdt ? '12:00–1:00 PM PKT' : '1:00–2:00 PM PKT';
  const nyAmPkt = isEdt ? '7:00–8:00 PM PKT' : '8:00–9:00 PM PKT';
  const nyPmPkt = isEdt ? '11:00 PM–12:00 AM PKT' : '12:00–1:00 AM PKT';

  if (hour === 3) {
    return {
      inWindow: true,
      windowNameEn: 'London Open Silver Bullet',
      windowNameUr: 'لندن اوپن سلور بلٹ ونڈو',
      pktRangeEn: londonPkt,
      nyHour: hour,
    };
  }
  if (hour === 10) {
    return {
      inWindow: true,
      windowNameEn: 'NY AM Silver Bullet',
      windowNameUr: 'نیویارک AM سلور بلٹ ونڈو',
      pktRangeEn: nyAmPkt,
      nyHour: hour,
    };
  }
  if (hour === 14) {
    return {
      inWindow: true,
      windowNameEn: 'NY PM Silver Bullet',
      windowNameUr: 'نیویارک PM سلور بلٹ ونڈو',
      pktRangeEn: nyPmPkt,
      nyHour: hour,
    };
  }

  const nextWindow =
    hour < 3
      ? londonPkt
      : hour < 10
        ? nyAmPkt
        : hour < 14
          ? nyPmPkt
          : londonPkt;
  return {
    inWindow: false,
    windowNameEn: `Next SB: ${nextWindow}`,
    windowNameUr: `اگلی سلور بلٹ ونڈو: ${nextWindow}`,
    pktRangeEn: nextWindow,
    nyHour: hour,
  };
}

interface FvgZone {
  bias: 'BULLISH' | 'BEARISH';
  low: number;
  high: number;
  index: number;
}

function findRecentFvgs(bars: Candle[]): FvgZone[] {
  const out: FvgZone[] = [];
  const start = Math.max(2, bars.length - 14);
  for (let i = start; i < bars.length; i++) {
    const left = bars[i - 2];
    const right = bars[i];
    if (left.high < right.low) {
      out.push({ bias: 'BULLISH', low: left.high, high: right.low, index: i });
    } else if (left.low > right.high) {
      out.push({ bias: 'BEARISH', low: right.high, high: left.low, index: i });
    }
  }
  return out;
}

function detectRangeZone(bars: Candle[], currentPrice: number): {
  rangeHigh: number;
  rangeLow: number;
  rangePct: number;
  zone: 'DISCOUNT' | 'PREMIUM' | 'EQUILIBRIUM';
} {
  const slice = bars.slice(-30);
  const rangeHigh = Math.max(...slice.map((c) => c.high));
  const rangeLow = Math.min(...slice.map((c) => c.low));
  const span = Math.max(rangeHigh - rangeLow, 1e-9);
  const rangePct = Math.max(0, Math.min(100, Math.round(((currentPrice - rangeLow) / span) * 100)));
  const zone: 'DISCOUNT' | 'PREMIUM' | 'EQUILIBRIUM' =
    rangePct <= 46 ? 'DISCOUNT' : rangePct >= 54 ? 'PREMIUM' : 'EQUILIBRIUM';
  return { rangeHigh, rangeLow, rangePct, zone };
}

function detectSweepAndMss(bars: Candle[], avgBody: number): {
  bullSweep: boolean;
  bearSweep: boolean;
  bullMss: boolean;
  bearMss: boolean;
  structureEvent: IctSmcSummary['structureEvent'];
  displacementBull: boolean;
  displacementBear: boolean;
} {
  const len = bars.length;
  const recent = bars.slice(-10);
  const prior = bars.slice(Math.max(0, len - 24), Math.max(1, len - 6));
  const priorLow = Math.min(...prior.map((c) => c.low));
  const priorHigh = Math.max(...prior.map((c) => c.high));

  const recentLow = Math.min(...recent.map((c) => c.low));
  const recentHigh = Math.max(...recent.map((c) => c.high));
  const last = bars[len - 1];

  const bullSweep = recentLow < priorLow && last.close > priorLow;
  const bearSweep = recentHigh > priorHigh && last.close < priorHigh;

  // Internal swing points for BOS / CHoCH / MSS
  const midSlice = bars.slice(Math.max(0, len - 16), Math.max(1, len - 4));
  const internalHigh = Math.max(...midSlice.map((c) => c.high));
  const internalLow = Math.min(...midSlice.map((c) => c.low));

  const last5 = bars.slice(-5);
  const displacementBull = last5.some(
    (c) => c.close > c.open && Math.abs(c.close - c.open) >= avgBody * 1.45
  );
  const displacementBear = last5.some(
    (c) => c.close < c.open && Math.abs(c.close - c.open) >= avgBody * 1.45
  );

  const bullBreak = last.close > internalHigh && last.close > last.open;
  const bearBreak = last.close < internalLow && last.close < last.open;

  const bullMss = bullSweep && (bullBreak || last.close > midSlice[midSlice.length - 1].high) && displacementBull;
  const bearMss = bearSweep && (bearBreak || last.close < midSlice[midSlice.length - 1].low) && displacementBear;

  let structureEvent: IctSmcSummary['structureEvent'] = 'NONE';
  if (bullMss) structureEvent = 'BULL_CHOCH';
  else if (bearMss) structureEvent = 'BEAR_CHOCH';
  else if (bullBreak && displacementBull) structureEvent = 'BULL_BOS';
  else if (bearBreak && displacementBear) structureEvent = 'BEAR_BOS';

  return {
    bullSweep,
    bearSweep,
    bullMss,
    bearMss,
    structureEvent,
    displacementBull,
    displacementBear,
  };
}

/**
 * Pure institutional evaluator for the 4 requested ICT / SMC models:
 * 1) ICT Unicorn Setup (Breaker Block + overlapping FVG)
 * 2) ICT 2022 Mentorship Model (Liquidity Sweep -> MSS + Displacement -> FVG in Discount/Premium)
 * 3) ICT Silver Bullet (DST-aware NY/London Killzone + FVG displacement)
 * 4) SMC Method (BOS / CHoCH + Order Block + Liquidity + Premium/Discount zone)
 */
export function evaluateIctSmcModels(params: {
  candles: Candle[];
  timeframe: Timeframe;
  nowMs?: number;
}): IctSmcSummary {
  const { candles, timeframe, nowMs = Date.now() } = params;
  const silverBulletWindow = getSilverBulletWindow(nowMs);

  const emptyItem = (
    id: IctSmcSignalItem['id'],
    name: string,
    nameUr: string
  ): IctSmcSignalItem => ({
    id,
    name,
    nameUr,
    bias: 'NEUTRAL',
    strength: 42,
    active: false,
    reasonEn: 'Waiting for clear institutional footprint.',
    reasonUr: 'واضح ادارہ جاتی پیٹرن بننے کا انتظار ہے۔',
  });

  if (!candles || candles.length < 18) {
    const unicorn = emptyItem('ict_unicorn', 'ICT Unicorn Setup', 'ICT یونی کارن سیٹ اپ');
    const model2022 = emptyItem('ict_2022_model', 'ICT 2022 Model', 'ICT 2022 ماڈل');
    const silverBullet = emptyItem('ict_silver_bullet', 'ICT Silver Bullet', 'ICT سلور بلٹ');
    const smcMethod = emptyItem('smc_method', 'SMC Method (BOS/CHoCH)', 'SMC میتھڈ (BOS/OB)');
    return {
      unicorn,
      model2022,
      silverBullet,
      smcMethod,
      silverBulletWindow,
      structureEvent: 'NONE',
      zone: 'EQUILIBRIUM',
      rangePct: 50,
      hasBreakerBlock: 'NONE',
      hasFvgOverlap: false,
      activeCount: 0,
      bullCount: 0,
      bearCount: 0,
      dominantBias: 'NEUTRAL',
      longHorizonReady: false,
      items: [unicorn, model2022, silverBullet, smcMethod],
    };
  }

  // Use closed bars primarily so forming-candle wicks don't flicker signals across devices
  const closed = candles.length >= 20 ? candles.slice(0, -1) : candles;
  const last = closed[closed.length - 1];
  const avgBody =
    closed.slice(-18).reduce((s, c) => s + Math.abs(c.close - c.open), 0) /
    Math.max(1, Math.min(18, closed.length));

  const { rangePct, zone } = detectRangeZone(closed, last.close);
  const fvgs = findRecentFvgs(closed);
  const latestBullFvg = [...fvgs].reverse().find((f) => f.bias === 'BULLISH') ?? null;
  const latestBearFvg = [...fvgs].reverse().find((f) => f.bias === 'BEARISH') ?? null;
  const {
    bullSweep,
    bearSweep,
    bullMss,
    bearMss,
    structureEvent,
    displacementBull,
    displacementBear,
  } = detectSweepAndMss(closed, Math.max(avgBody, 1e-9));

  // Detect Institutional Breaker Block + Order Block from prior 16..4 bars
  const obWindow = closed.slice(Math.max(0, closed.length - 18), Math.max(1, closed.length - 2));
  const lastBearBar = [...obWindow].reverse().find((c) => c.close < c.open) ?? null;
  const lastBullBar = [...obWindow].reverse().find((c) => c.close > c.open) ?? null;

  // Bullish Breaker = prior bullish up-close candle broken cleanly below then violently reclaimed above
  const bullBreakerCand = obWindow.find((c, idx) => {
    if (c.close <= c.open || idx >= obWindow.length - 2) return false;
    const droppedBelow = obWindow.slice(idx + 1).some((x) => x.close < c.low);
    const reclaimedAbove = last.close >= c.low && last.close <= c.high * 1.003;
    return droppedBelow && reclaimedAbove;
  });
  // Bearish Breaker = prior bearish down-close candle broken above then violently rejected back below
  const bearBreakerCand = obWindow.find((c, idx) => {
    if (c.close >= c.open || idx >= obWindow.length - 2) return false;
    const pushedAbove = obWindow.slice(idx + 1).some((x) => x.close > c.high);
    const rejectedBelow = last.close <= c.high && last.close >= c.low * 0.997;
    return pushedAbove && rejectedBelow;
  });

  const bullFvgOverlap = Boolean(
    bullBreakerCand &&
      latestBullFvg &&
      latestBullFvg.low <= bullBreakerCand.high &&
      latestBullFvg.high >= bullBreakerCand.low
  );
  const bearFvgOverlap = Boolean(
    bearBreakerCand &&
      latestBearFvg &&
      latestBearFvg.low <= bearBreakerCand.high &&
      latestBearFvg.high >= bearBreakerCand.low
  );

  // 1) ICT Unicorn Setup (Breaker Block + overlapping FVG — strictly in Discount/Eq for BUY, Premium/Eq for SELL)
  let hasBreakerBlock: IctSmcSummary['hasBreakerBlock'] = 'NONE';
  const unicorn = emptyItem('ict_unicorn', 'ICT Unicorn Setup', 'ICT یونی کارن سیٹ اپ');
  const nearBullZone = Boolean(
    bullBreakerCand && last.close <= bullBreakerCand.high * 1.0015 && zone !== 'PREMIUM'
  );
  const nearBearZone = Boolean(
    bearBreakerCand && last.close >= bearBreakerCand.low * 0.9985 && zone !== 'DISCOUNT'
  );
  if (bullFvgOverlap && nearBullZone && (displacementBull || bullSweep)) {
    hasBreakerBlock = 'BULLISH';
    unicorn.bias = 'UP';
    unicorn.active = true;
    unicorn.strength = 92;
    unicorn.reasonEn = 'Bullish Unicorn: Breaker Block overlaps active FVG in value zone — high-conviction UP.';
    unicorn.reasonUr = 'بلش یونی کارن سیٹ اپ: ڈسکاؤنٹ/متوازن زون میں بریکر بلاک اور FVG ایک ساتھ ملے ہیں۔';
  } else if (bearFvgOverlap && nearBearZone && (displacementBear || bearSweep)) {
    hasBreakerBlock = 'BEARISH';
    unicorn.bias = 'DOWN';
    unicorn.active = true;
    unicorn.strength = 92;
    unicorn.reasonEn = 'Bearish Unicorn: Breaker Block overlaps active FVG in value zone — high-conviction DOWN.';
    unicorn.reasonUr = 'بیرش یونی کارن سیٹ اپ: پریمیم/متوازن زون میں بریکر بلاک اور FVG ایک ساتھ ملے ہیں۔';
  } else if (bullBreakerCand && bullSweep && zone === 'DISCOUNT') {
    hasBreakerBlock = 'BULLISH';
    unicorn.bias = 'UP';
    unicorn.active = true;
    unicorn.strength = 81;
    unicorn.reasonEn = 'Bullish Breaker retest after sell-side sweep in Discount (forming Unicorn).';
    unicorn.reasonUr = 'ڈسکاؤنٹ زون میں بلش بریکر ری ٹیسٹ (یونی کارن بن رہا ہے)۔';
  } else if (bearBreakerCand && bearSweep && zone === 'PREMIUM') {
    hasBreakerBlock = 'BEARISH';
    unicorn.bias = 'DOWN';
    unicorn.active = true;
    unicorn.strength = 81;
    unicorn.reasonEn = 'Bearish Breaker retest after buy-side sweep in Premium (forming Unicorn).';
    unicorn.reasonUr = 'پریمیم زون میں بیرش بریکر ری ٹیسٹ (یونی کارن بن رہا ہے)۔';
  }

  // 2) ICT 2022 Mentorship Model (Liquidity Sweep -> MSS + Displacement -> FVG in Discount/Premium)
  const model2022 = emptyItem('ict_2022_model', 'ICT 2022 Model', 'ICT 2022 ماڈل');
  const inBullFvg = Boolean(
    latestBullFvg && last.low <= latestBullFvg.high && last.close >= latestBullFvg.low
  );
  const inBearFvg = Boolean(
    latestBearFvg && last.high >= latestBearFvg.low && last.close <= latestBearFvg.high
  );
  if ((bullMss || (bullSweep && displacementBull)) && latestBullFvg && zone !== 'PREMIUM') {
    model2022.bias = 'UP';
    model2022.active = true;
    model2022.strength = inBullFvg ? 91 : 86;
    model2022.reasonEn = `ICT 2022 BUY: SSL sweep -> MSS displacement -> Bullish FVG in ${zone} (${rangePct}%).`;
    model2022.reasonUr = `ICT 2022 ماڈل BUY: لیکویڈیٹی سویپ کے بعد MSS اور ڈسکاؤنٹ FVG (${rangePct}%) پر کنفرم اپ۔`;
  } else if ((bearMss || (bearSweep && displacementBear)) && latestBearFvg && zone !== 'DISCOUNT') {
    model2022.bias = 'DOWN';
    model2022.active = true;
    model2022.strength = inBearFvg ? 91 : 86;
    model2022.reasonEn = `ICT 2022 SELL: BSL sweep -> MSS displacement -> Bearish FVG in ${zone} (${rangePct}%).`;
    model2022.reasonUr = `ICT 2022 ماڈل SELL: لیکویڈیٹی سویپ کے بعد MSS اور پریمیم FVG (${rangePct}%) پر کنفرم ڈاؤن۔`;
  } else if (bullSweep && displacementBull && zone === 'DISCOUNT') {
    model2022.bias = 'UP';
    model2022.active = true;
    model2022.strength = 80;
    model2022.reasonEn = `ICT 2022 BUY forming: SSL sweep + displacement in Discount (${rangePct}%).`;
    model2022.reasonUr = `ICT 2022 ماڈل BUY بن رہا ہے: ڈسکاؤنٹ زون (${rangePct}%) میں سویپ اور ڈسپلیسمنٹ۔`;
  } else if (bearSweep && displacementBear && zone === 'PREMIUM') {
    model2022.bias = 'DOWN';
    model2022.active = true;
    model2022.strength = 80;
    model2022.reasonEn = `ICT 2022 SELL forming: BSL sweep + displacement in Premium (${rangePct}%).`;
    model2022.reasonUr = `ICT 2022 ماڈل SELL بن رہا ہے: پریمیم زون (${rangePct}%) میں سویپ اور ڈسپلیسمنٹ۔`;
  }

  // 3) ICT Silver Bullet (Killzone window + FVG displacement)
  const silverBullet = emptyItem('ict_silver_bullet', 'ICT Silver Bullet', 'ICT سلور بلٹ');
  if (silverBulletWindow.inWindow) {
    if (latestBullFvg && (displacementBull || inBullFvg || bullSweep) && zone !== 'PREMIUM') {
      silverBullet.bias = 'UP';
      silverBullet.active = true;
      silverBullet.strength = 90;
      silverBullet.reasonEn = `${silverBulletWindow.windowNameEn} LIVE: Bullish FVG entry active (${silverBulletWindow.pktRangeEn}).`;
      silverBullet.reasonUr = `${silverBulletWindow.windowNameUr} لائیو: بلش FVG انٹری کنفرم (${silverBulletWindow.pktRangeEn})۔`;
    } else if (latestBearFvg && (displacementBear || inBearFvg || bearSweep) && zone !== 'DISCOUNT') {
      silverBullet.bias = 'DOWN';
      silverBullet.active = true;
      silverBullet.strength = 90;
      silverBullet.reasonEn = `${silverBulletWindow.windowNameEn} LIVE: Bearish FVG entry active (${silverBulletWindow.pktRangeEn}).`;
      silverBullet.reasonUr = `${silverBulletWindow.windowNameUr} لائیو: بیرش FVG انٹری کنفرم (${silverBulletWindow.pktRangeEn})۔`;
    } else {
      silverBullet.reasonEn = `${silverBulletWindow.windowNameEn} ACTIVE — watching for FVG displacement.`;
      silverBullet.reasonUr = `${silverBulletWindow.windowNameUr} آن ہے — FVG ڈسپلیسمنٹ کا انتظار ہے۔`;
    }
  } else if (latestBullFvg && inBullFvg && displacementBull && zone === 'DISCOUNT') {
    silverBullet.bias = 'UP';
    silverBullet.active = true;
    silverBullet.strength = 72;
    silverBullet.reasonEn = `FVG Silver Bullet pattern forming (outside Killzone · ${silverBulletWindow.windowNameEn}).`;
    silverBullet.reasonUr = `سلور بلٹ طرز کا FVG سیٹ اپ (اگلی ونڈو: ${silverBulletWindow.pktRangeEn})۔`;
  } else if (latestBearFvg && inBearFvg && displacementBear && zone === 'PREMIUM') {
    silverBullet.bias = 'DOWN';
    silverBullet.active = true;
    silverBullet.strength = 72;
    silverBullet.reasonEn = `FVG Silver Bullet pattern forming (outside Killzone · ${silverBulletWindow.windowNameEn}).`;
    silverBullet.reasonUr = `سلور بلٹ طرز کا FVG سیٹ اپ (اگلی ونڈو: ${silverBulletWindow.pktRangeEn})۔`;
  } else {
    silverBullet.reasonEn = `Waiting for Killzone (${silverBulletWindow.windowNameEn}).`;
    silverBullet.reasonUr = `کل زون کا انتظار ہے (${silverBulletWindow.windowNameUr})۔`;
  }

  // 4) SMC Method (BOS / CHoCH + Order Block + Discount/Premium Zone)
  const smcMethod = emptyItem('smc_method', 'SMC Method (BOS/CHoCH)', 'SMC میتھڈ (BOS/OB)');
  const retestingBullOb = Boolean(
    lastBearBar && last.low <= lastBearBar.high && last.close >= lastBearBar.low
  );
  const retestingBearOb = Boolean(
    lastBullBar && last.high >= lastBullBar.low && last.close <= lastBullBar.high
  );
  if (
    (structureEvent === 'BULL_BOS' || structureEvent === 'BULL_CHOCH' || (bullSweep && retestingBullOb)) &&
    zone !== 'PREMIUM'
  ) {
    smcMethod.bias = 'UP';
    smcMethod.active = true;
    smcMethod.strength = structureEvent === 'BULL_CHOCH' ? 89 : 84;
    const tag =
      structureEvent === 'BULL_CHOCH'
        ? 'Bullish CHoCH'
        : structureEvent === 'BULL_BOS'
          ? 'Bullish BOS'
          : 'Demand OB Retest';
    smcMethod.reasonEn = `SMC BUY (${tag}) in ${zone} (${rangePct}%)${retestingBullOb ? ' + Order Block hold' : ''}.`;
    smcMethod.reasonUr = `SMC میتھڈ BUY (${tag}) — ڈسکاؤنٹ زون (${rangePct}%) اور آرڈر بلاک سپورٹ۔`;
  } else if (
    (structureEvent === 'BEAR_BOS' || structureEvent === 'BEAR_CHOCH' || (bearSweep && retestingBearOb)) &&
    zone !== 'DISCOUNT'
  ) {
    smcMethod.bias = 'DOWN';
    smcMethod.active = true;
    smcMethod.strength = structureEvent === 'BEAR_CHOCH' ? 89 : 84;
    const tag =
      structureEvent === 'BEAR_CHOCH'
        ? 'Bearish CHoCH'
        : structureEvent === 'BEAR_BOS'
          ? 'Bearish BOS'
          : 'Supply OB Retest';
    smcMethod.reasonEn = `SMC SELL (${tag}) in ${zone} (${rangePct}%)${retestingBearOb ? ' + Order Block hold' : ''}.`;
    smcMethod.reasonUr = `SMC میتھڈ SELL (${tag}) — پریمیم زون (${rangePct}%) اور آرڈر بلاک ریزسٹنس۔`;
  }

  const items = [unicorn, model2022, silverBullet, smcMethod];
  const bullCount = items.filter((i) => i.bias === 'UP').length;
  const bearCount = items.filter((i) => i.bias === 'DOWN').length;
  const activeCount = bullCount + bearCount;
  const dominantBias: IctSmcSummary['dominantBias'] =
    bullCount > bearCount && bullCount >= 1
      ? 'UP'
      : bearCount > bullCount && bearCount >= 1
        ? 'DOWN'
        : 'NEUTRAL';

  const isLongTf = timeframe === '5m' || timeframe === '15m' || timeframe === '30m' || timeframe === '1h' || timeframe === '4h' || timeframe === '1d';
  const longHorizonReady = Boolean(
    isLongTf &&
      ((bullCount >= 2 && bearCount === 0) || (bearCount >= 2 && bullCount === 0))
  );

  return {
    unicorn,
    model2022,
    silverBullet,
    smcMethod,
    silverBulletWindow,
    structureEvent,
    zone,
    rangePct,
    hasBreakerBlock,
    hasFvgOverlap: bullFvgOverlap || bearFvgOverlap,
    activeCount,
    bullCount,
    bearCount,
    dominantBias,
    longHorizonReady,
    items,
  };
}
