import type { TradingBook } from '../types/trading.ts';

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
  {
    id: 'valtos-orderflow',
    title: 'Order Flow: Trading Setups',
    author: 'Michael Valtos',
    year: 2015,
    category: 'Volume',
    corePhilosophyEn:
      'Price moves because of aggressive market orders hitting passive limit liquidity. Delta imbalances, absorption at extremes, and exhausted volume spikes reveal true institutional intent before candlesticks finish.',
    corePhilosophyUr:
      'قیمت اصل میں آرڈر فلو (خرید و فروخت کے دباؤ) سے چلتی ہے۔ ڈیلٹا امبیلنس، ایبزارپشن اور والیوم ختم ہونے سے اداروں کی اگلی چال پہلے پتہ چل جاتی ہے۔',
    keyRules: [
      'Stacked buy/sell imbalances confirm aggressive institutional continuation.',
      'High volume with stalled price and rejection wick signals absorption reversal.',
      'Track Cumulative Delta divergence against price highs/lows at key levels.',
    ],
    signalBiasNote: 'Confirm entries with delta pressure, absorption wicks, and CVD divergence.',
  },
  {
    id: 'williams-vsa',
    title: 'Master the Markets (Volume Spread Analysis)',
    author: 'Tom Williams',
    year: 1993,
    category: 'Volume',
    corePhilosophyEn:
      'Spread (range), closing position, and volume uncover Smart Money accumulation and distribution. "No Supply" down bars on low volume confirm rallies; "No Demand" up bars warn of drops.',
    corePhilosophyUr:
      'کینڈل کی رینج، کلوزنگ پوزیشن اور والیوم سمارٹ منی کے راز کھولتے ہیں۔ کم والیوم پر ریٹریسمنٹ ٹرینڈ جاری رہنے کی نشانی ہوتی ہے۔',
    keyRules: [
      'Wide up-bar closing high on rising volume signals genuine institutional buying.',
      'Narrow low-volume pullback at support ("No Supply") favors continuation UP.',
      'Ultra-high volume stopping wick at range extreme warns of imminent reversal.',
    ],
    signalBiasNote: 'Weight candle spread-to-volume effort versus result on every setup.',
  },
  {
    id: 'dalton-mind-over-markets',
    title: 'Mind Over Markets',
    author: 'James Dalton',
    year: 1990,
    category: 'Price Action',
    corePhilosophyEn:
      'Auction Market Theory models markets as continuous two-way auctions seeking fair value (POC/Value Area). Breakouts beyond initial balance that hold attract momentum; failed auctions snap back to value.',
    corePhilosophyUr:
      'مارکیٹ ایک نیلامی (Auction) ہے جو ویلیو ایریا تلاش کرتی ہے۔ اگر بریک آؤٹ ناکام ہو تو قیمت فوراً واپس ویلیو زون میں لوٹ آتی ہے۔',
    keyRules: [
      'Failed auctions beyond session highs/lows trigger sharp mean-reversion moves.',
      'Strong range extension with single-print tails marks institutional conviction.',
      'Avoid chasing trades inside balanced mid-value rotation.',
    ],
    signalBiasNote: 'Respect session range boundaries and failed-auction snapbacks.',
  },
  {
    id: 'weis-wyckoff-tape',
    title: 'Trades About to Happen',
    author: 'David Weis',
    year: 2013,
    category: 'Volume',
    corePhilosophyEn:
      'Modern Wyckoff tape reading combines cumulative wave volume with Spring (false low break) and Upthrust (false high break) traps to time exact reversal entries.',
    corePhilosophyUr:
      'سپرننگ (سپورٹ کے نیچے فالس بریک) اور اپ تھرسٹ (ریزسٹنس کے اوپر فالس بریک) بڑے ریورسل کی سب سے مضبوط نشانی ہیں۔',
    keyRules: [
      'Compare cumulative wave volume to detect weakening buying/selling effort.',
      'Short-thrust and low-volume retest after a Spring/Upthrust confirm entry.',
      'Never fight large institutional wave expansion without a confirmed trap.',
    ],
    signalBiasNote: 'Detect Wyckoff Springs, Upthrusts, and cumulative wave exhaustion.',
  },
  {
    id: 'faith-turtle',
    title: 'Way of the Turtle',
    author: 'Curtis Faith',
    year: 2007,
    category: 'Technical Analysis',
    corePhilosophyEn:
      'Systematic trend-following captures outsized winners via Donchian channel breakouts, ATR-normalized risk sizing, and ruthless discipline ignoring emotional predictions.',
    corePhilosophyUr:
      'ڈونچین بریک آؤٹ اور ATR کے مطابق رسک مینجمنٹ سے بڑے ٹرینڈ پکڑے جاتے ہیں، اور جذباتی اندازوں کے بجائے صرف اصول پر عمل ہوتا ہے۔',
    keyRules: [
      'Size every position using ATR volatility (N) so all trades carry equal risk.',
      'Trade decisive breakouts of multi-bar highs/lows in the trend direction.',
      'Cut losers mechanically and let winning moves reach full target.',
    ],
    signalBiasNote: 'Normalize stop-loss and targets cleanly via ATR multiples.',
  },
  {
    id: 'tharp-financial-freedom',
    title: 'Trade Your Way to Financial Freedom',
    author: 'Van K. Tharp',
    year: 1998,
    category: 'Psychology',
    corePhilosophyEn:
      'Positive expectancy (R-multiples) and disciplined position sizing matter more than raw entry frequency. Only take setups with favorable reward-to-risk and strict capital preservation.',
    corePhilosophyUr:
      'ٹریڈنگ میں اصل کامیابی اچھے رسک-ٹو-ریوارڈ (1:2+) اور چھوٹے محفوظ رسک سائزنگ میں ہے، نہ کہ بار بار ٹریڈ لگانے میں۔',
    keyRules: [
      'Always define stop-loss (1R) before entry and target at least 1.5R–2.3R.',
      'Protect equity with daily drawdown limits and cooldowns after losses.',
      'Skip low-expectancy noisy setups unconditionally.',
    ],
    signalBiasNote: 'Require asymmetric R-multiple targets and strict daily risk guardrails.',
  },
  {
    id: 'miner-high-prob',
    title: 'High Probability Trading Strategies',
    author: 'Robert Miner',
    year: 2008,
    category: 'Technical Analysis',
    corePhilosophyEn:
      'Combine dual-timeframe momentum cycles, Fibonacci price projections, and pattern completion so entries align only when higher-timeframe momentum turns with lower-timeframe triggers.',
    corePhilosophyUr:
      'جب بڑے اور چھوٹے ٹائم فریم کا مومینٹم اور فیبوناچی لیول ایک ہی سمت میں ہوں تب سب سے زیادہ جیتنے کا امکان ہوتا ہے۔',
    keyRules: [
      'Execute lower-TF reversals only when higher-TF momentum exits extremes.',
      'Trail stops aggressively behind completed swing bars once target 1 hits.',
      'Avoid counter-trend trades while momentum stays pinned strong.',
    ],
    signalBiasNote: 'Sync dual-timeframe momentum cycles with Fibonacci retrace zones.',
  },
  {
    id: 'carney-harmonic',
    title: 'Harmonic Trading, Volume One',
    author: 'Scott Carney',
    year: 2010,
    category: 'Price Action',
    corePhilosophyEn:
      'Natural Fibonacci swing ratios (Gartley, Bat, Butterfly, Crab) create Potential Reversal Zones (PRZ) where price frequently pauses or reverses cleanly on confirmation candles.',
    corePhilosophyUr:
      'فیبوناچی ہارمونک پیٹرنز خاص ریورسل زون (PRZ) بناتے ہیں جہاں کنفرمیشن کینڈل کے ساتھ عمدہ ریورسل ملتا ہے۔',
    keyRules: [
      'Look for 0.382–0.618–0.786 Fibonacci confluence clusters at swing extremes.',
      'Always demand candlestick confirmation inside the PRZ before entry.',
      'Abort immediately if price closes decisively through the invalidation extreme.',
    ],
    signalBiasNote: 'Spot Golden Fibonacci confluence zones backed by rejection candles.',
  },
  {
    id: 'kaufman-systems',
    title: 'Trading Systems and Methods',
    author: 'Perry J. Kaufman',
    year: 1978,
    category: 'Technical Analysis',
    corePhilosophyEn:
      'Efficiency Ratio separates clean directional trends from random noise. Adapt indicators dynamically to volatility and regime rather than forcing static parameters on every market.',
    corePhilosophyUr:
      'ایفیشنسی ریشو صاف ٹرینڈ اور بے کار شور (Noise) میں فرق کرتا ہے۔ ہر مارکیٹ کے حالات کے مطابق سسٹم کو ڈھالنا ضروری ہے۔',
    keyRules: [
      'Use trend-following setups when efficiency ratio / ADX confirms direction.',
      'Switch to selective mean-reversion or stand aside when noise dominates.',
      'Validate every strategy rule out-of-sample on recent chart history.',
    ],
    signalBiasNote: 'Adapt consensus weights dynamically between trend and mean-reversion regimes.',
  },
  {
    id: 'steenbarger-coach',
    title: 'The Daily Trading Coach',
    author: 'Brett Steenbarger',
    year: 2009,
    category: 'Psychology',
    corePhilosophyEn:
      'Reviewing pair/session journal statistics objectively turns weaknesses into strengths. Eliminate tilt, revenge trading, and overtrading during poor win-rate windows.',
    corePhilosophyUr:
      'اپنے پچھلے پرافٹ/لاس کے ریکارڈ سے سیکھنا اور غصے یا جلدبازی (Revenge Trading) سے بچنا کامیاب ٹریڈر کی پہچان ہے۔',
    keyRules: [
      'Respect automatic cooldown locks after consecutive losing trades.',
      'Size up only on proven pair-session setups with positive history.',
      'End trading early when focus drops or volatility becomes erratic.',
    ],
    signalBiasNote: 'Apply adaptive journal memory and tilt-prevention cooldown rules.',
  },
  {
    id: 'harris-microstructure',
    title: 'Trading and Exchanges (Market Microstructure)',
    author: 'Larry Harris',
    year: 2003,
    category: 'Smart Money',
    corePhilosophyEn:
      'Bid-ask spreads, orderbook liquidity depth, and informed news traders dictate short-term price discovery. Wide spreads and pre-news illiquidity sharply inflate execution risk.',
    corePhilosophyUr:
      'بڈ-آسک سپریڈ، آرڈر بک کی گہرائی اور بڑی خبروں کے وقت لیکویڈیٹی کی کمی فوری قیمت کے جھٹکے پیدا کرتی ہے۔',
    keyRules: [
      'Stand aside when live spread widens abnormally above normal baseline.',
      'Respect scheduled Tier-1 news release windows where market makers pull depth.',
      'Read orderbook imbalance alongside tape aggression for short-horizon edge.',
    ],
    signalBiasNote: 'Guard against wide spreads and scheduled high-impact news liquidity vacuums.',
  },
  {
    id: 'dalton-profile',
    title: 'Markets in Profile',
    author: 'James Dalton',
    year: 2007,
    category: 'Smart Money',
    corePhilosophyEn:
      'Tracking excess at swing highs/lows, tempo, and timeframe participant behavior separates short-term noise traders from institutional money moving the real auction.',
    corePhilosophyUr:
      'سنگل ٹیلز اور ادارہ جاتی ایکسیس یہ بتاتے ہیں کہ مارکیٹ میں بڑے بینک خرید رہے ہیں یا چھوٹے ریٹیل ٹریڈرز پھنس رہے ہیں۔',
    keyRules: [
      'Strong excess tails confirm rejection of unfair prices.',
      'Inside-day compression sets up explosive directional expansion.',
      'Respect macro higher-timeframe control over short-term scalps.',
    ],
    signalBiasNote: 'Prioritize strong rejection excess tails and multi-timeframe alignment.',
  },
  {
    id: 'oneil-canslim',
    title: 'How to Make Money in Stocks (CAN SLIM)',
    author: "William J. O'Neil",
    year: 1988,
    category: 'Volume',
    corePhilosophyEn:
      'Breakouts from tight base consolidations on heavy institutional volume expansion outperform choppy mid-range trading across equities, indices, and macro leaders.',
    corePhilosophyUr:
      'بڑے والیوم کے ساتھ ٹائٹ بیس سے بریک آؤٹ مارکیٹ کی سب سے مضبوط حرکت پیدا کرتا ہے، خاص طور پر اسٹاکس، انڈیکسز اور گولڈ میں۔',
    keyRules: [
      'Confirm breakout candles carry volume >= 1.4x recent average.',
      'Avoid chasing extended breakouts more than 2% past pivot zone.',
      'Align momentum leaders with broad risk-on / risk-off index direction.',
    ],
    signalBiasNote: 'Favor volume-backed base breakouts and reject low-volume fakeouts.',
  },
  {
    id: 'nison-beyond-candlesticks',
    title: 'Beyond Candlesticks (Advanced Reversals & Kagi)',
    author: 'Steve Nison',
    year: 1994,
    category: 'Candlesticks',
    corePhilosophyEn:
      'Multi-bar reversal sequences (Three-Line Break, Kagi, Tower Tops/Bottoms) filter out single-candle noise and confirm genuine trend shifts across real and synthetic markets.',
    corePhilosophyUr:
      'ملٹی کینڈل پیٹرنز (تھری لائن بریک اور ٹاور باٹم/ٹاپ) ایک کینڈل کے شور کو ختم کر کے حقیقی ٹرینڈ تبدیلی کی تصدیق کرتے ہیں۔',
    keyRules: [
      'Require 2–3 closing bar confirmation after extreme reversal wicks.',
      'Blend candlestick anatomy with western trendlines and support/resistance polarity.',
      'Watch consecutive shrinking candle bodies as momentum exhaustion warnings.',
    ],
    signalBiasNote: 'Validate single-bar reversal spikes with multi-bar close structure.',
  },
  {
    id: 'chan-quantitative',
    title: 'Quantitative Trading',
    author: 'Ernest P. Chan',
    year: 2008,
    category: 'Technical Analysis',
    corePhilosophyEn:
      'Statistical edge requires separating mean-reverting regimes (range) from momentum regimes (trend), normalizing volatility with trimmed outlier-resistant metrics, and protecting against regime breakdown.',
    corePhilosophyUr:
      'اصل کوانٹ ایج یہ ہے کہ رینج مارکیٹ میں مین ریورژن اور ٹرینڈ میں مومینٹم حکمت عملی الگ لگائی جائے، اور فیک وِک آؤٹ لائرز کو نکال دیا جائے۔',
    keyRules: [
      'Trim freak-wick outlier ranges before calculating ATR targets.',
      'Verify setup expectancy across recent rolling window before sizing up.',
      'Cap TP1 targets realistically inside achievable timeframe volatility bounds.',
    ],
    signalBiasNote: 'Use trimmed volatility metrics and statistical regime classification.',
  },
  {
    id: 'donnelly-alpha-trader',
    title: 'Alpha Trader (Institutional FX & Macro)',
    author: 'Brent Donnelly',
    year: 2021,
    category: 'Smart Money',
    corePhilosophyEn:
      'FX traders win by pairing clean market narrative (upcoming central-bank catalysts, yield spreads, session liquidity) with disciplined execution and avoiding past priced-in news.',
    corePhilosophyUr:
      'فوریکس میں صرف آنے والی بڑی خبروں، سیشن لیکویڈیٹی اور ڈالر/بانڈ ییلڈ پر توجہ دیں — جو خبریں گزر چکی ہیں ان پر ٹریڈ نہ لیں۔',
    keyRules: [
      'Focus strictly on UPCOMING Tier-1 events; ignore stale passed news releases.',
      'Respect London/NY overlap momentum and avoid dead late-NY drift.',
      'Trade narratives where price action confirms macro catalyst direction.',
    ],
    signalBiasNote: 'Prioritize upcoming macro catalysts and London/NY liquidity conviction.',
  },
  {
    id: 'nekritin-naked-forex',
    title: 'Naked Forex (High-Probability Price Action)',
    author: 'Alex Nekritin & Walter Peters',
    year: 2012,
    category: 'Price Action',
    corePhilosophyEn:
      'Pure price action relies on clean horizontal zones, Last Kiss pullback retests, Kangaroo Tail rejections, and Trend-Line breaks without cluttering indicators.',
    corePhilosophyUr:
      'صاف ہاریزونٹل سپورٹ/ریزسٹنس زونز، لاسٹ کس ری ٹیسٹ اور کینگرو ٹیل ریجیکشن انڈیکیٹرز کے بغیر سب سے صاف انٹری دیتے ہیں۔',
    keyRules: [
      'Kangaroo Tail: Long wick (>65% range) sticking cleanly out of traffic signals sharp rejection.',
      'Last Kiss: Retest of a broken horizontal zone with small pause candle confirms breakout.',
      'Avoid entries stuck directly inside congested historical traffic.',
    ],
    signalBiasNote: 'Detect clean zone retests and high-wick Kangaroo Tail rejections.',
  },
  {
    id: 'hougaard-best-loser-wins',
    title: 'Best Loser Wins',
    author: 'Tom Hougaard',
    year: 2022,
    category: 'Psychology',
    corePhilosophyEn:
      'Most traders cut winners too early and hold losers too long. Secure risk early at realistic TP1, protect capital ruthlessly, and let only aligned high-conviction runners extend to TP2/TP3.',
    corePhilosophyUr:
      'اکثر لوگ منافع والی ٹریڈ جلدی بند کر دیتے ہیں اور لاس والی کو پکڑے رکھتے ہیں۔ TP1 پر محفوظ کریں اور صرف مضبوط ٹرینڈ کو TP2/TP3 تک جانے دیں۔',
    keyRules: [
      'Lock Break-Even immediately after realistic TP1 hits on Forex positions.',
      'Never average down into a losing counter-trend position.',
      'Scale conviction strictly on A+ multi-factor aligned setups.',
    ],
    signalBiasNote: 'Enforce realistic TP1 protection and structured TP2/TP3 runner logic.',
  },
  {
    id: 'beggs-price-action',
    title: 'YTC Price Action Trader',
    author: 'Lance Beggs',
    year: 2011,
    category: 'Price Action',
    corePhilosophyEn:
      'Read where trapped traders sit. Entering on failed pullback attempts (Failure Test / Trap) against weak counter-trend bounces produces clean directional expansion.',
    corePhilosophyUr:
      'جہاں مخالف ٹریڈرز پھنس جائیں (Trap/Failure Test)، وہیں سے قیمت تیز رفتاری سے اصلی سمت میں دوڑتی ہے — یہی بہترین انٹری زون ہوتا ہے۔',
    keyRules: [
      'Fade weak 2-leg pullback stalls right against dominant higher-TF structure.',
      'Require clear rejection momentum showing trapped counter-trend participants.',
      'Abort immediately when price accepts back through the trap swing.',
    ],
    signalBiasNote: 'Exploit trapped counter-trend pullback failures with tight invalidation.',
  },
  {
    id: 'schwager-new-wizards',
    title: 'The New Market Wizards',
    author: 'Jack D. Schwager',
    year: 1992,
    category: 'Psychology',
    corePhilosophyEn:
      'Elite traders combine asymmetric reward profiles, strict multi-timeframe confirmation, and adaptive switching between trending and mean-reverting market conditions.',
    corePhilosophyUr:
      'عالمی معیار کے ٹریڈرز ہمیشہ مارکیٹ کی حالت (ٹرینڈ یا رینج) دیکھ کر حکمت عملی بدلتے ہیں اور کم رسک پر زیادہ منافع ہدف رکھتے ہیں۔',
    keyRules: [
      'Match trade horizon (1m/5m/10m/15m) to current volatility regime.',
      'Preserve strict mode isolation between real interbank markets and synthetic OTC feeds.',
      'Stay patient in low-edge chop; strike decisively on high-confluence setups.',
    ],
    signalBiasNote: 'Harmonize trade duration, volatility regime, and market-mode isolation.',
  },
  {
    id: 'seiden-supply-demand',
    title: 'Supply & Demand Trading',
    author: 'Sam Seiden',
    year: 2012,
    category: 'Smart Money',
    corePhilosophyEn:
      'Price turns violently where institutional unfilled buy and sell orders remain trapped inside compact base candles (RBR, DBR, DBD, RBD). Fresh unmitigated bases with explosive departures offer the highest-probability risk/reward entries.',
    corePhilosophyUr:
      'مارکیٹ وہیں سے تیزی سے پلٹتی ہے جہاں بڑے اداروں کے باقی آرڈرز (Unfilled Orders) کمپیکٹ بیس کینڈلز (RBR/DBR/DBD/RBD) میں چھپے ہوں۔ صرف تازہ (Fresh) اور طاقتور اخراج والے زون سب سے مضبوط ہوتے ہیں۔',
    keyRules: [
      'Trade only clean Demand (RBR, DBR) and Supply (DBD, RBD) base zones.',
      'Prioritize Fresh (0-test unmitigated) zones; downgrade zones tested 2 or more times as weak.',
      'Require explosive Strong Departure candles (imbalance/FVG) immediately leaving the base.',
      'Enter at the Proximal Line (inner edge) and place a tight SL outside the Distal Line (outer edge).',
    ],
    signalBiasNote: 'Favor fresh RBR/DBR Demand and DBD/RBD Supply bases with explosive departure and proximal/distal risk framing.',
  },
  {
    id: 'lo-adaptive-markets',
    title: 'Adaptive Markets',
    author: 'Andrew W. Lo',
    year: 2017,
    category: 'Technical Analysis',
    corePhilosophyEn:
      'Markets evolve like living ecosystems — fixed static rules fail when volatility regimes shift. Adapt risk, confirmation thresholds, and trade duration continuously to the live market efficiency ratio and regime stability.',
    corePhilosophyUr:
      'مارکیٹ ایک زندہ ماحول کی طرح مسلسل بدلتی ہے — پرانے جامد اصول نئے ریجیم یا اسپائک میں ناکام ہو جاتے ہیں۔ ہمیشہ لائیو رفتار (Efficiency Ratio) اور وولٹیلیٹی دیکھ کر رسک اور دورانیہ تبدیل کریں (دولت مند بننے کے نئے راز)۔',
    keyRules: [
      'Measure Kaufman/Lo Efficiency Ratio (net move ÷ total path) before trusting trend continuation.',
      'In low-efficiency choppy regimes (ER <= 0.22), cut risk or WAIT instead of forcing trades.',
      'Switch dynamically between breakout continuation (high ER) and strict capital preservation during regime shocks.',
      'Match trade holding duration strictly to the active timeframe volatility ecology.',
    ],
    signalBiasNote: 'Adapt signal conviction and risk sizing dynamically to live efficiency ratio and volatility regime shifts.',
  },
  {
    id: 'peterson-investors-brain',
    title: "Inside the Investor's Brain",
    author: 'Richard L. Peterson',
    year: 2007,
    category: 'Psychology',
    corePhilosophyEn:
      'Neurofinance shows that fear, panic selling, FOMO euphoria spikes, and loss-aversion chasing create predictable crowd exhaustion traps. Control emotional impulses, respect hard per-trade risk caps, and avoid chasing vertical greed/fear candles.',
    corePhilosophyUr:
      'نیورو فنانس کے مطابق خوف، لالچ، پینک سیلنگ اور FOMO اسپائکس پر عام ٹریڈرز جذبات میں غلط ٹریڈ لگا کر اکاؤنٹ واش کر دیتے ہیں۔ سخت رسک حد رکھیں اور انتہائی جذباتی اسپائک کینڈل کے پیچھے نہ بھاگیں (انویسٹر کیسے سوچتا ہے؟)۔',
    keyRules: [
      'Never chase vertical euphoria green spikes or panic red flushes after 3+ stretched bars.',
      'Wait for emotional exhaustion wicks and structural reclaim before reversing against herd momentum.',
      'Enforce strict hard dollar risk caps (never risk 50–75% of a $100 account on one SL).',
      'Pause briefly after sharp losses to prevent revenge over-leveraging.',
    ],
    signalBiasNote: 'Detect crowd fear/euphoria exhaustion traps, block FOMO chasing, and enforce strict small-account risk discipline.',
  },
];

export const DEFAULT_ACTIVE_BOOK_IDS = TRADING_BOOKS.map((b) => b.id);
