import type { TradingBook } from '../types/trading';

export const TRADING_BOOKS: TradingBook[] = [
  {
    id: 'nison-candlesticks',
    title: 'Japanese Candlestick Charting Techniques',
    author: 'Steve Nison',
    year: 1991,
    category: 'Candlesticks',
    corePhilosophyEn:
      'Candlestick bodies and wicks expose immediate shifts in buyer-seller psychology. Reversal candles only carry weight when confirmed at support, resistance, or overextended trend extremes.',
    corePhilosophyUr:
      'کینڈل سٹک کی باڈی اور وک خریداروں اور بیچنے والوں کی نفسیات کو ظاہر کرتی ہیں۔ سپورٹ یا ریزسٹنس پر بننے والی ریورسل کینڈلز مضبوط بائے یا سیل سگنل دیتی ہیں۔',
    keyRules: [
      'Bullish Engulfing or Hammer after a downtrend near support signals a high-probability BUY.',
      'Bearish Engulfing or Shooting Star after an uptrend near resistance signals a SELL.',
      'A Doji after strong momentum signals exhaustion; wait for confirmation candle before entry.',
      'Morning Star (3-candle bottom) and Evening Star (3-candle top) confirm structural reversals.',
    ],
    signalBiasNote: 'Prioritize candlestick body-to-wick ratios and confirmation at key levels.',
  },
  {
    id: 'murphy-technical',
    title: 'Technical Analysis of the Financial Markets',
    author: 'John J. Murphy',
    year: 1999,
    category: 'Technical Analysis',
    corePhilosophyEn:
      'Market action discounts everything and prices move in trends. Trade in the direction of the dominant trend using confluence across moving averages, oscillators, and support-resistance polarity.',
    corePhilosophyUr:
      'مارکیٹ ٹرینڈ میں چلتی ہے۔ ہمیشہ بڑے ٹرینڈ کے ساتھ ٹریڈ کریں اور موونگ ایوریج، آر ایس آئی اور سپورٹ/ریزسٹنس کی تصدیق لیں۔',
    keyRules: [
      'Trend is intact while EMA 9 stays above EMA 21 and EMA 50 (uptrend) or below (downtrend).',
      'Broken resistance converts into new support (polarity principle) for pullback BUY entries.',
      'RSI divergences against price highs/lows warn of impending momentum reversal.',
      'MACD line crossing above signal line with expanding positive histogram confirms bullish impulse.',
    ],
    signalBiasNote: 'Require multi-indicator confluence (EMA alignment + RSI + MACD) before signaling.',
  },
  {
    id: 'brooks-price-action',
    title: 'Reading Price Charts Bar by Bar',
    author: 'Al Brooks',
    year: 2009,
    category: 'Price Action',
    corePhilosophyEn:
      'Every single bar provides institutional order-flow clues. Strong trend bars with small tails signal continuation, while overlapping bars and large opposing tails warn of trading-range traps.',
    corePhilosophyUr:
      'ہر ایک کینڈل ادارہ جاتی آرڈر فلو کا اشارہ دیتی ہے۔ مضبوط ٹرینڈ کینڈل تسلسل دکھاتی ہے جبکہ بڑی وک اور اوورلیپنگ کینڈلز ریجیکشن کی نشاندہی کرتی ہیں۔',
    keyRules: [
      'Two consecutive strong trend bars closing near their highs favor continuation BUY on pullback.',
      'Failed breakouts above a trading range top almost always reverse toward the opposite range edge.',
      'Second-entry pullbacks to EMA 21 in a healthy trend are the highest-probability scalping setups.',
      'Avoid entering mid-range when consecutive bars show long wicks on both sides (barbwire).',
    ],
    signalBiasNote: 'Analyze bar-by-bar close location, wick rejection, and second-entry pullbacks.',
  },
  {
    id: 'wyckoff-method',
    title: 'Studies in Tape Reading & The Wyckoff Method',
    author: 'Richard D. Wyckoff',
    year: 1931,
    category: 'Smart Money',
    corePhilosophyEn:
      'Composite institutional operators accumulate quietly at lows and distribute at highs. Springs (false breakdowns) and Upthrusts (false breakouts) trap retail traders right before sharp moves.',
    corePhilosophyUr:
      'بڑے ادارے کم قیمت پر جمع کرتے ہیں اور زیادہ قیمت پر فروخت کرتے ہیں۔ فالس بریک آؤٹ (اسپرنگ اور اپ تھرسٹ) کے بعد تیز مخالف حرکت آتی ہے۔',
    keyRules: [
      'A Spring that dips below support and closes strongly back inside triggers a sharp BUY rally.',
      'An Upthrust that pierces resistance and closes weakly back below triggers a fast SELL drop.',
      'Effort (high volume) without result (small price progress) signals absorption and reversal.',
      'Markup and markdown phases offer clean directional trades after a Sign of Strength (SOS).',
    ],
    signalBiasNote: 'Detect liquidity sweeps (Springs & Upthrusts) and volume-price absorption.',
  },
  {
    id: 'ict-smart-money',
    title: 'Smart Money Concepts & Institutional Order Flow',
    author: 'Institutional Price Action Compendium (ICT)',
    year: 2020,
    category: 'Smart Money',
    corePhilosophyEn:
      'Price seeks resting liquidity above equal highs and below equal lows, then displaces violently leaving Fair Value Gaps (FVG) and institutional Order Blocks that act as high-precision entry zones.',
    corePhilosophyUr:
      'قیمت ایکول ہائی اور ایکول لو کے پیچھے موجود لیکویڈیٹی سویپ کرتی ہے، پھر آرڈر بلاک اور فیئر ویلیو گیپ (FVG) سے درست بائے یا سیل ری ایکشن دیتی ہے۔',
    keyRules: [
      'Wait for a sweep of prior swing high/low followed by Market Structure Shift (MSS) before entry.',
      'Bullish Order Block (last down-candle before explosive move up) acts as prime BUY demand.',
      'Bearish Order Block (last up-candle before sharp drop) acts as prime SELL supply.',
      'Enter at Discount (below 50% of range) for BUY and Premium (above 50% of range) for SELL.',
    ],
    signalBiasNote: 'Look for liquidity sweeps, order blocks, fair value gaps, and premium/discount zones.',
  },
  {
    id: 'bulkowski-patterns',
    title: 'Encyclopedia of Chart Patterns',
    author: 'Thomas N. Bulkowski',
    year: 2000,
    category: 'Technical Analysis',
    corePhilosophyEn:
      'Statistically measured chart formations—Double Bottoms, Double Tops, Flags, Wedges, and Head & Shoulders—offer quantifiable breakout probabilities and predictable throwbacks.',
    corePhilosophyUr:
      'ڈبل باٹم، ڈبل ٹاپ، فلیگ، ویج اور ہیڈ اینڈ شولڈرز جیسے چارٹ پیٹرنز تاریخی اعداد و شمار کے مطابق بریک آؤٹ کی درست سمت بتاتے ہیں۔',
    keyRules: [
      'Double Bottom confirmation above neckline has a high historical continuation win rate for BUY.',
      'Double Top breakdown below neckline signals high-probability SELL follow-through.',
      'Tight Bull Flags after impulsive upward legs favor continuation BUY within 1-5 candles.',
      'Rising Wedges in uptrends break downward most often; Falling Wedges break upward.',
    ],
    signalBiasNote: 'Identify statistical chart structures and breakout/throwback completion.',
  },
  {
    id: 'coulling-vpa',
    title: 'A Complete Guide to Volume Price Analysis',
    author: 'Anna Coulling',
    year: 2013,
    category: 'Volume',
    corePhilosophyEn:
      'Volume validates price truth. A wide-spread candle backed by surging volume confirms genuine move strength, while a wide candle on low volume exposes a fakeout trap.',
    corePhilosophyUr:
      'والیوم قیمت کی سچائی کی تصدیق کرتا ہے۔ زیادہ والیوم کے ساتھ بڑی کینڈل اصل حرکت ہے، جبکہ کم والیوم پر بڑی کینڈل اکثر دھوکہ (فیک آؤٹ) ہوتی ہے۔',
    keyRules: [
      'Wide green candle + high volume breaking resistance = validated BUY continuation.',
      'Wide green candle + declining volume near resistance = buyer exhaustion trap, watch for SELL.',
      'Narrow candle + ultra-high volume at lows = stopping volume (smart money buying).',
      'Shooting star or hammer with climactic volume amplifies reversal reliability.',
    ],
    signalBiasNote: 'Cross-check candle spread against volume anomaly to filter false breakouts.',
  },
  {
    id: 'douglas-zone',
    title: 'Trading in the Zone',
    author: 'Mark Douglas',
    year: 2000,
    category: 'Psychology',
    corePhilosophyEn:
      'Any single trade outcome is probabilistic; edge plays out over a series of disciplined setups. Never revenge-trade after a loss or force an entry when market structure is unclear.',
    corePhilosophyUr:
      'ہر ایک ٹریڈ کا نتیجہ امکانات پر مبنی ہوتا ہے۔ لاس کے بعد جذباتی ریونج ٹریڈنگ نہ کریں اور غیر واضح مارکیٹ میں صرف واضح سیٹ اپ کا انتظار کریں۔',
    keyRules: [
      'Return WAIT instead of forcing BUY/SELL when indicators directly conflict.',
      'After 2 consecutive losses in the session journal, tighten confidence threshold above 75%.',
      'Define fixed stake size and expiry before clicking BUY or SELL.',
      'Accept losses objectively as data feedback to refine setup selection.',
    ],
    signalBiasNote: 'Enforce strict WAIT discipline on low-confluence setups and post-loss streaks.',
  },
  {
    id: 'bollinger-bands',
    title: 'Bollinger on Bollinger Bands',
    author: 'John Bollinger',
    year: 2001,
    category: 'Technical Analysis',
    corePhilosophyEn:
      'Volatility is cyclical: tight band squeezes precede explosive directional breakouts, while band rejections combined with RSI confirmation mark mean-reversion turning points.',
    corePhilosophyUr:
      'بولنجر بینڈز کا سکڑنا بڑے بریک آؤٹ کی علامت ہے، جبکہ اپر یا لوئر بینڈ سے ریجیکشن اور آر ایس آئی کی تصدیق ریورسل سگنل دیتی ہے۔',
    keyRules: [
      'Price piercing Lower Bollinger Band with RSI < 30 and bullish rejection wick favors BUY.',
      'Price piercing Upper Bollinger Band with RSI > 70 and bearish rejection wick favors SELL.',
      'A tight Bollinger Squeeze followed by a strong close outside the band signals breakout momentum.',
      'Never fade a "walking the band" trend without clear momentum divergence.',
    ],
    signalBiasNote: 'Evaluate Bollinger Band extremes, squeezes, and mean-reversion vs band-walk regimes.',
  },
  {
    id: 'elder-living',
    title: 'Trading for a Living',
    author: 'Dr. Alexander Elder',
    year: 1993,
    category: 'Technical Analysis',
    corePhilosophyEn:
      'Use the Triple Screen philosophy: align higher-timeframe tide with lower-timeframe wave oscillators, and protect capital via strict drawdown rules.',
    corePhilosophyUr:
      'ٹرپل اسکرین اصول کے مطابق بڑے ٹرینڈ کی سمت دیکھیں اور چھوٹے ٹائم فریم پر آسیلیٹرز (MACD، Stochastic) سے درست انٹری پوائنٹ تلاش کریں۔',
    keyRules: [
      'MACD Histogram slope turning upward from below zero is an early bullish momentum shift.',
      'Only take Stochastic oversold BUY signals when the EMA trend structure is flat or rising.',
      'Divergence between price and MACD Histogram is one of the strongest reversal warnings.',
      'Never risk more than 2% of total account balance on a single fixed-time trade.',
    ],
    signalBiasNote: 'Combine trend filter (EMA) with oscillator trigger (MACD Histogram & Stochastic).',
  },
  {
    id: 'schwager-wizards',
    title: 'Market Wizards',
    author: 'Jack D. Schwager',
    year: 1989,
    category: 'Psychology',
    corePhilosophyEn:
      'Top traders wait patiently for asymmetric setups where risk is minimal and confirmation is unmistakable, adapting swiftly when market regime shifts.',
    corePhilosophyUr:
      'کامیاب ٹریڈرز ہمیشہ بہترین اور واضح سیٹ اپ کا انتظار کرتے ہیں اور مارکیٹ کے بدلتے رجحان کے مطابق اپنی حکمت عملی کو ڈھالتے ہیں۔',
    keyRules: [
      'Best trades work almost immediately after entry; stagnant chops indicate wrong timing.',
      'Review recent winning vs losing patterns in your journal to double down on what works today.',
      'Adapt between trend-following and mean-reversion depending on volatility.',
    ],
    signalBiasNote: 'Weight session experience and market-regime adaptability in signal scoring.',
  },
  {
    id: 'livermore-operator',
    title: 'Reminiscences of a Stock Operator',
    author: 'Edwin Lefèvre (Jesse Livermore)',
    year: 1923,
    category: 'Price Action',
    corePhilosophyEn:
      'Follow the line of least resistance. Pivotal points—clean breaks of key psychological levels—separate real momentum moves from noisy oscillations.',
    corePhilosophyUr:
      'ہمیشہ مارکیٹ کی کم مزاحمت والی سمت (Line of Least Resistance) میں ٹریڈ کریں اور اہم پیوٹ پوائنٹس کے بریک پر نظر رکھیں۔',
    keyRules: [
      'Respect round psychological numbers and prior swing highs/lows as pivotal points.',
      'Never argue with the tape: if price decisively breaks support, bias flips to SELL.',
      'Patience to sit out noisy sideways candles protects trading capital.',
    ],
    signalBiasNote: 'Focus on pivotal level breaks and line-of-least-resistance momentum.',
  },
  {
    id: 'dow-theory',
    title: 'The Dow Theory',
    author: 'Robert Rhea (Charles Dow)',
    year: 1932,
    category: 'Price Action',
    corePhilosophyEn:
      'An uptrend is strictly defined by Higher Highs and Higher Lows; a downtrend by Lower Highs and Lower Lows. A trend remains in effect until a definitive reversal signal occurs.',
    corePhilosophyUr:
      'اپ ٹرینڈ کی پہچان ہائر ہائی اور ہائر لو ہے، جبکہ ڈاؤن ٹرینڈ لوئر ہائی اور لوئر لو سے بنتا ہے۔ جب تک اسٹرکچر نہ ٹوٹے ٹرینڈ برقرار رہتا ہے۔',
    keyRules: [
      'Higher High + Higher Low structure keeps default directional bias on BUY pullbacks.',
      'Lower High + Lower Low structure keeps default directional bias on SELL rallies.',
      'Break of structure (BOS) invalidates the previous trend immediately.',
    ],
    signalBiasNote: 'Anchor every signal to swing high/low market structure.',
  },
  {
    id: 'williams-secrets',
    title: 'Long-Term Secrets to Short-Term Trading',
    author: 'Larry Williams',
    year: 1999,
    category: 'Price Action',
    corePhilosophyEn:
      'Short-term explosions emerge from narrow-range contractions and sharp sentiment extremes. Measure candle range expansion to time 1–5 minute impulses.',
    corePhilosophyUr:
      'چھوٹی رینج والی کینڈلز کے بعد تیز بریک آؤٹ آتا ہے۔ شارٹ ٹرم ٹریڈنگ میں رینج کی توسیع اور مومینٹم کی رفتار پر توجہ دیں۔',
    keyRules: [
      'Inside bar or narrow-range consolidation breakout signals immediate short-term impulse.',
      'Extreme short-term RSI + rejection wick creates high-odds snapback scalps.',
      'Volatility expansion candles often follow through for 1–2 additional bars.',
    ],
    signalBiasNote: 'Time short-expiry entries around range contraction breakouts and snapbacks.',
  },
  {
    id: 'pring-momentum',
    title: 'Technical Analysis Explained',
    author: 'Martin J. Pring',
    year: 1980,
    category: 'Technical Analysis',
    corePhilosophyEn:
      'Momentum always leads price. By combining rate-of-change oscillators with moving average crossovers, traders spot exhaustion before the reversal candle finishes.',
    corePhilosophyUr:
      'مومینٹم ہمیشہ قیمت سے پہلے سمت بدلتا ہے۔ آسیلیٹرز اور موونگ ایوریج کراس اوور سے ریورسل کا قبل از وقت پتا چل جاتا ہے۔',
    keyRules: [
      'EMA 9 crossing above EMA 21 while RSI > 52 confirms fresh bullish momentum.',
      'EMA 9 crossing below EMA 21 while RSI < 48 confirms fresh bearish momentum.',
      'Extreme overbought/oversold readings without trend break warn of temporary pause.',
    ],
    signalBiasNote: 'Prioritize momentum lead indicators (EMA crossovers + Stochastic + RSI).',
  },
  {
    id: 'lien-forex',
    title: 'Day Trading and Swing Trading the Currency Market',
    author: 'Kathy Lien',
    year: 2005,
    category: 'Price Action',
    corePhilosophyEn:
      'Currency pairs respect session liquidity overlaps (London/New York), double Bollinger Band zones, and clean technical retracements more reliably than erratic illiquid hours.',
    corePhilosophyUr:
      'کرنسی پیئرز (EUR/USD، GBP/USD) لنڈن اور نیویارک سیشن میں صاف ٹرینڈ اور سپورٹ/ریزسٹنس کا احترام کرتے ہیں۔',
    keyRules: [
      'In trending Forex pairs, buy dips toward EMA 21 when price holds upper half of Bollinger Bands.',
      'In ranging Asian/off-peak sessions, fade extremes at support and resistance.',
      'Watch round numbers (.000, .500) on EUR/USD and GBP/USD for institutional reactions.',
    ],
    signalBiasNote: 'Respect Forex round-number psychology and Bollinger Band buy/sell zones.',
  },
  {
    id: 'volman-price-action',
    title: 'Understanding Price Action',
    author: 'Bob Volman',
    year: 2014,
    category: 'Price Action',
    corePhilosophyEn:
      'Short-term 1m–5m breakouts only survive when preceded by tight price buildup against EMA 20 and clean barrier clearance. Wide overlapping bars with long opposing tails destroy breakout traders.',
    corePhilosophyUr:
      '1 سے 5 منٹ کی ٹریڈنگ میں صرف تب بریک آؤٹ کامیاب ہوتا ہے جب کینڈلز EMA 20 کے قریب صاف بلڈ اپ کے بعد بریک کریں — اوورلیپنگ کینڈلز فیک آؤٹ ہوتی ہیں۔',
    keyRules: [
      'Require tight buildup/compression before breaking support or resistance on 1m–5m charts.',
      'Skip overlapping double-wick bars where buyer/seller control shifts bar-by-bar.',
      'First pullback touching EMA 21 after a clean breakout offers high-probability continuation.',
    ],
    signalBiasNote: 'Filter overlapping bar chop and enforce headroom/buildup quality on 1m–5m.',
  },
  {
    id: 'raschke-connors',
    title: 'Street Smarts: High Probability Short-Term Trading Strategies',
    author: 'Linda Raschke & Laurence Connors',
    year: 1995,
    category: 'Technical Analysis',
    corePhilosophyEn:
      'High ADX (>25–30) trends snap cleanly off EMA 20 pullbacks ("Holy Grail"), while failed breakouts beyond 20-bar extremes ("Turtle Soup") immediately reverse traps back inside range.',
    corePhilosophyUr:
      'مضبوط ADX ٹرینڈ میں EMA 21 پر پل بیک بہترین انٹری دیتا ہے، اور 20 کینڈلز کی حد توڑ کر فوری واپسی (Turtle Soup) تیز ریورسل دکھاتی ہے۔',
    keyRules: [
      'Holy Grail: When ADX > 25, enter in the dominant trend direction as price reclaims EMA 21.',
      'Turtle Soup: A false sweep beyond a 20-bar high/low that closes back inside triggers an immediate reversal.',
      'Never fight a rising ADX > 30 trend with counter-trend scalps.',
    ],
    signalBiasNote: 'Detect Holy Grail EMA pullbacks and 20-bar Turtle Soup false-breakout traps.',
  },
  {
    id: 'grimes-technical',
    title: 'The Art and Science of Technical Analysis',
    author: 'Adam Grimes',
    year: 2012,
    category: 'Technical Analysis',
    corePhilosophyEn:
      'Real trading edge only exists at statistical imbalances: trend pullbacks into mean value, verified breakouts with follow-through, and exhaustion failures at higher-timeframe structure.',
    corePhilosophyUr:
      'اصل منافع صرف وہاں ہوتا ہے جہاں بڑے ٹائم فریم (1D/1H) کا ڈھانچہ اور چھوٹے ٹائم فریم (5m/2m/1m) کا پل بیک ایک ساتھ متفق ہوں۔',
    keyRules: [
      'Random mid-range noise has zero statistical edge — stand aside in compressed mid-band chop.',
      'Align lower-timeframe execution bars with higher-timeframe structural direction (1D & 1H).',
      'Require clean candle range > 35% of ATR before risking capital.',
    ],
    signalBiasNote: 'Enforce top-down 1D/1H/5m/2m/1m coherence and block dead-range noise.',
  },
  {
    id: 'minervini-wizard',
    title: 'Trade Like a Stock Market Wizard',
    author: 'Mark Minervini',
    year: 2013,
    category: 'Price Action',
    corePhilosophyEn:
      'Never catch a falling knife against the Stage-4/Stage-2 primary trend. Wait for Volatility Contraction (VCP) followed by decisive volume-backed expansion in the dominant trend.',
    corePhilosophyUr:
      'کبھی بڑے ٹرینڈ کے خلاف گرتی ہوئی مارکیٹ کو نہ پکڑیں — ہمیشہ والیوم کے ساتھ بریک آؤٹ اور 1D/1H ٹرینڈ کے ساتھ انٹری لیں۔',
    keyRules: [
      'Respect Stage-2 (UP) and Stage-4 (DOWN) primary trend alignment from 1D and 1H charts.',
      'Confirm tightening pivot contraction followed by surging volume expansion candle.',
      'Avoid chasing extended moves far away from EMA 21 support/resistance.',
    ],
    signalBiasNote: 'Require 1D/1H Stage alignment and avoid chasing over-extended pivots.',
  },
];

export const DEFAULT_ACTIVE_BOOK_IDS = TRADING_BOOKS.map((b) => b.id);
