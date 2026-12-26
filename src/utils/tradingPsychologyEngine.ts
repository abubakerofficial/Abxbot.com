import type { TradeRecord } from '../types/trading.ts';

export type TraderMentalState =
  | 'DISCIPLINED_ZONE'
  | 'REVENGE_RISK'
  | 'FOMO_CHASE'
  | 'OVERCONFIDENCE_TILT'
  | 'HESITATION_TRAP'
  | 'RECOVERY_RESET';

export type CrowdPsychologyState =
  | 'GREED_EUPHORIA'
  | 'PANIC_CAPITULATION'
  | 'SMART_ABSORPTION'
  | 'INDECISION_FEAR'
  | 'BALANCED';

export interface TradingPsychologyReport {
  mentalState: TraderMentalState;
  mentalLabelEn: string;
  mentalLabelUr: string;
  gameTier: 'A-GAME' | 'B-GAME' | 'C-GAME';
  crowdState: CrowdPsychologyState;
  crowdLabelEn: string;
  crowdLabelUr: string;
  disciplineScore: number; // 0-100
  recommendedRiskPct: number; // e.g. 1.0, 0.5, 0.25, 0
  mentorQuoteEn: string;
  mentorQuoteUr: string;
  mentorBook: string;
  ruleHeadlineEn: string;
  ruleHeadlineUr: string;
  actionGuideEn: string;
  actionGuideUr: string;
  warnDoNotChase: boolean;
  warnRevengeTilt: boolean;
  edgeAdjustment: number; // small realistic confidence nudge (-4 to +3)
  booksApplied: string[];
}

export interface TradingPsychologyInput {
  recentTrades: TradeRecord[];
  consecutiveLosses: number;
  rsi14: number;
  isCandidateUp: boolean;
  direction: 'UP' | 'DOWN' | 'SKIP';
  confirmed: boolean;
  posInRange: number; // 0..1
  atrRatio?: number;
  hasVeto?: boolean;
  expirySeconds: number;
  rawEdge: number;
  hasBigWinStreak?: boolean;
}

const PSYCHOLOGY_BOOKS = [
  'Mark Douglas — Trading in the Zone',
  'Brett Steenbarger — The Daily Trading Coach',
  'Tom Hougaard — Best Loser Wins',
  'Jared Tendler — The Mental Game of Trading',
  'Van Tharp — R-Multiple Risk Discipline',
];

/**
 * World-Class Trading Psychology Brain:
 * Detects both TRADER mindset traps (Revenge, FOMO, Overconfidence, Hesitation)
 * and MARKET CROWD psychology (Greed Euphoria, Panic Capitulation, Smart Absorption)
 * to enforce calm, probabilistic execution & capital protection.
 */
export function evaluateTradingPsychology(
  input: TradingPsychologyInput
): TradingPsychologyReport {
  const {
    recentTrades,
    consecutiveLosses,
    rsi14,
    isCandidateUp,
    direction,
    confirmed,
    posInRange,
    rawEdge,
  } = input;

  const settled = recentTrades.filter(
    (t) => t.outcome === 'PROFIT' || t.outcome === 'LOSS'
  );
  const lastFive = settled.slice(0, 5);
  const recentLosses = lastFive.filter((t) => t.outcome === 'LOSS').length;
  const recentWins = lastFive.filter((t) => t.outcome === 'PROFIT').length;

  // 1. Evaluate Market Crowd Psychology (Fear / Greed / Absorption)
  let crowdState: CrowdPsychologyState = 'BALANCED';
  let crowdLabelEn = 'Balanced Orderflow';
  let crowdLabelUr = 'متوازن مارکیٹ نفسیات';
  if (rsi14 >= 72 || (posInRange >= 0.9 && rsi14 >= 65)) {
    crowdState = 'GREED_EUPHORIA';
    crowdLabelEn = 'Retail Greed / Euphoria';
    crowdLabelUr = 'ریٹیل لالچ (بہت مہنگا زون)';
  } else if (rsi14 <= 28 || (posInRange <= 0.1 && rsi14 <= 35)) {
    crowdState = 'PANIC_CAPITULATION';
    crowdLabelEn = 'Retail Panic / Fear Selloff';
    crowdLabelUr = 'ریٹیل خوف (بہت سستا زون)';
  } else if (
    (posInRange <= 0.25 && rsi14 >= 36 && rsi14 <= 48) ||
    (posInRange >= 0.75 && rsi14 >= 52 && rsi14 <= 64)
  ) {
    crowdState = 'SMART_ABSORPTION';
    crowdLabelEn = 'Smart Money Absorption';
    crowdLabelUr = 'بڑے کھلاڑیوں کا خاموش آرڈر جمع کرنا';
  } else if (rawEdge < 10 || direction === 'SKIP') {
    crowdState = 'INDECISION_FEAR';
    crowdLabelEn = 'Crowd Hesitation / Doubt';
    crowdLabelUr = 'مارکیٹ میں ہچکچاہٹ اور بے یقینی';
  }

  // 2. Detect FOMO Chasing (trying to buy euphoria top or sell panic floor)
  const fomoChasing =
    (isCandidateUp && crowdState === 'GREED_EUPHORIA') ||
    (!isCandidateUp && crowdState === 'PANIC_CAPITULATION');

  // 3. Detect Trader Mental State (A-Game / B-Game / C-Game)
  const winStreak =
    input.hasBigWinStreak ??
    (settled.length >= 4 &&
      settled.slice(0, 4).every((t) => t.outcome === 'PROFIT'));

  let mentalState: TraderMentalState = 'DISCIPLINED_ZONE';
  let gameTier: TradingPsychologyReport['gameTier'] = 'A-GAME';
  let disciplineScore = 88;
  let recommendedRiskPct = 1.0;
  let edgeAdjustment = 2;
  let mentorBook = PSYCHOLOGY_BOOKS[0];
  let mentalLabelEn = 'In The Zone (Calm & Probabilistic)';
  let mentalLabelUr = 'پُرسکون ذہن (A-Game ڈسپلن)';
  let ruleHeadlineEn = 'Follow the plan, accept any single outcome';
  let ruleHeadlineUr = 'پلان کے مطابق چلیں — ایک ٹریڈ سے پریشان نہ ہوں';
  let actionGuideEn = 'Risk 1% max, keep SL fixed, never move Stop Loss wider.';
  let actionGuideUr = 'زیادہ سے زیادہ 1% رسک لیں، SL فکس رکھیں اور لاس کے ڈر سے SL آگے نہ بڑھائیں۔';
  let mentorQuoteEn = 'Mark Douglas: Anything can happen on any single trade — your edge plays out over 20+ trades.';
  let mentorQuoteUr = 'مارک ڈگلس: کسی ایک ٹریڈ میں کچھ بھی ہو سکتا ہے — اصل منافع ڈسپلن اور 20+ ٹریڈز کی پابندی سے بنتا ہے۔';

  if (consecutiveLosses >= 3 || recentLosses >= 4) {
    mentalState = 'REVENGE_RISK';
    gameTier = 'C-GAME';
    disciplineScore = Math.max(28, 56 - consecutiveLosses * 7);
    recommendedRiskPct = 0.25;
    edgeAdjustment = -3;
    mentorBook = PSYCHOLOGY_BOOKS[3];
    mentalLabelEn = 'Revenge / Tilt Warning';
    mentalLabelUr = 'ریوینج / غصے میں ٹریڈ کا خطرہ';
    ruleHeadlineEn = `${consecutiveLosses} losses in a row — cut lot size to 0.25%`;
    ruleHeadlineUr = `مسلسل ${consecutiveLosses} لاس ہو چکے — اب غصے میں بڑی لوٹ ہرگز نہ لگائیں`;
    actionGuideEn = 'Take a 5-minute breath. Never double your lot to win back yesterday’s loss.';
    actionGuideUr = '5 منٹ گہرا سانس لیں۔ کل کا لاس پورا کرنے کے لیے لوٹ ڈبل نہ کریں — چھوٹی محفوظ لوٹ (0.01) سے سکون سے چلیں۔';
    mentorQuoteEn = 'Jared Tendler: Revenge trading turns a small controlled loss into an account blowout.';
    mentorQuoteUr = 'جیرڈ ٹینڈلر: بدلے کی ٹریڈ چھوٹے نقصان کو بڑے اکاؤنٹ واش میں بدل دیتی ہے۔';
  } else if (fomoChasing) {
    mentalState = 'FOMO_CHASE';
    gameTier = 'C-GAME';
    disciplineScore = 44;
    recommendedRiskPct = 0.0;
    edgeAdjustment = -4;
    mentorBook = PSYCHOLOGY_BOOKS[2];
    mentalLabelEn = 'FOMO Trap (Chasing Extended Move)';
    mentalLabelUr = 'FOMO ٹریپ (بھاگتی کینڈل کے پیچھے دوڑنا)';
    ruleHeadlineEn = isCandidateUp
      ? 'Crowd is greedy at the top — wait for pullback'
      : 'Crowd is panicking at the bottom — wait for bounce';
    ruleHeadlineUr = isCandidateUp
      ? 'مارکیٹ بہت اوپر جا چکی ہے — پل بیک کا انتظار کریں'
      : 'مارکیٹ بہت نیچے گر چکی ہے — ری ٹیسٹ کا انتظار کریں';
    actionGuideEn = 'Skip this stretched entry. Let price pull back to Entry / S&D zone first.';
    actionGuideUr = 'بھاگتی ہوئی کینڈل پر ٹریڈ مت لیں۔ قیمت کو واپس اپنے زون یا سپورٹ/ریزسٹنس تک آنے دیں۔';
    mentorQuoteEn = 'Tom Hougaard: The crowd loves comfort at extremes — professionals wait patiently for the trap.';
    mentorQuoteUr = 'ٹام ہاؤگارڈ: عام ٹریڈر آخری کینڈل دیکھ کر گھبراتا یا لالچ کرتا ہے — پروفیشنل صبر سے واپسی کا انتظار کرتا ہے۔';
  } else if (winStreak || recentWins >= 4) {
    mentalState = 'OVERCONFIDENCE_TILT';
    gameTier = 'B-GAME';
    disciplineScore = 72;
    recommendedRiskPct = 0.5;
    edgeAdjustment = 0;
    mentorBook = PSYCHOLOGY_BOOKS[4];
    mentalLabelEn = 'Win-Streak Euphoria Check';
    mentalLabelUr = 'زیادہ پرافٹ کے بعد احتیاط (اوور کانفیڈنس چیک)';
    ruleHeadlineEn = 'Protect your gains — do NOT raise lot size after wins';
    ruleHeadlineUr = 'اپنا منافع بچائیں — مسلسل جیت کے بعد لوٹ سائز نہ بڑھائیں';
    actionGuideEn = 'Stay humble at 0.5%–1% risk. One reckless big trade can erase 5 winning trades.';
    actionGuideUr = 'کامیابی پر جذباتی نہ ہوں۔ ایک بڑی لاپرواہ ٹریڈ 5 جیتے ہوئے منافع مٹا سکتی ہے۔';
    mentorQuoteEn = 'Van Tharp: Position sizing controls survival far more than entry predictions.';
    mentorQuoteUr = 'وان تھارپ: اصل کامیابی صحیح اینٹری سے زیادہ درست لوٹ سائز اور رسک کنٹرول میں ہے۔';
  } else if (consecutiveLosses === 2) {
    mentalState = 'RECOVERY_RESET';
    gameTier = 'B-GAME';
    disciplineScore = 64;
    recommendedRiskPct = 0.5;
    edgeAdjustment = -1;
    mentorBook = PSYCHOLOGY_BOOKS[1];
    mentalLabelEn = 'Calm Recovery Mode (Half Risk)';
    mentalLabelUr = 'ریکوری موڈ (نصف رسک، پرسکون ذہن)';
    ruleHeadlineEn = '2 losses absorbed — trade A+ confirmed setups at 0.5% risk';
    ruleHeadlineUr = '2 لاس کے بعد پرسکون رہیں — صرف کنفرم سیٹ اپ پر آدھا رسک لیں';
    actionGuideEn = 'Focus on clean execution, not on recovering P&L on a single candle.';
    actionGuideUr = 'ایک ہی ٹریڈ میں سب کچھ واپس لینے کا نہ سوچیں — چھوٹے درست قدم اٹھائیں۔';
    mentorQuoteEn = 'Brett Steenbarger: Best traders reset their mind immediately after every loss.';
    mentorQuoteUr = 'بریٹ اسٹین بارگر: بہترین ٹریڈر ہر لاس کے بعد فوراً اپنا ذہن ری سیٹ کرتا ہے۔';
  } else if (!confirmed || direction === 'SKIP') {
    mentalState = 'HESITATION_TRAP';
    gameTier = 'B-GAME';
    disciplineScore = 76;
    recommendedRiskPct = 0.5;
    edgeAdjustment = 0;
    mentorBook = PSYCHOLOGY_BOOKS[1];
    mentalLabelEn = 'Patience Mode (No Clear Edge Yet)';
    mentalLabelUr = 'صبر کا موڈ (صاف ٹریڈ کا انتظار)';
    ruleHeadlineEn = 'Sitting in cash IS a position — never force a bored trade';
    ruleHeadlineUr = 'جب گراف صاف نہ ہو تو انتظار کرنا بھی بہترین ٹریڈنگ ہے';
    actionGuideEn = 'Wait until Chart Plan shows BUY ▲ or SELL ▼ with fixed SL/TP before clicking.';
    actionGuideUr = 'جب تک چارٹ واضح BUY ▲ یا SELL ▼ اور SL/TP نہ دکھائے، جلد بازی نہ کریں۔';
    mentorQuoteEn = 'Brett Steenbarger: Discipline means doing nothing when the market offers nothing.';
    mentorQuoteUr = 'بریٹ اسٹین بارگر: بوریت میں ٹریڈ لینا سب سے بڑی غلطی ہے — صرف صاف موقع پر عمل کریں۔';
  }

  return {
    mentalState,
    mentalLabelEn,
    mentalLabelUr,
    gameTier,
    crowdState,
    crowdLabelEn,
    crowdLabelUr,
    disciplineScore,
    recommendedRiskPct,
    mentorQuoteEn,
    mentorQuoteUr,
    mentorBook,
    ruleHeadlineEn,
    ruleHeadlineUr,
    actionGuideEn,
    actionGuideUr,
    warnDoNotChase: mentalState === 'FOMO_CHASE',
    warnRevengeTilt: mentalState === 'REVENGE_RISK',
    edgeAdjustment,
    booksApplied: PSYCHOLOGY_BOOKS,
  };
}
