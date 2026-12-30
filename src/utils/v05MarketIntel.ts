import type { TradeDirection } from '../types/trading.ts';
import type { LivePatternReadout } from './patternEngine.ts';
import {
  formatPakistanClock,
  getGlobalMarketSession,
  type GlobalSessionContext,
} from './marketSessions.ts';

export type V05MarketCondition =
  | 'TRENDING_BULL'
  | 'TRENDING_BEAR'
  | 'BREAKOUT_EXPANSION'
  | 'ACCUMULATION'
  | 'DISTRIBUTION'
  | 'RANGING_CHOP';

export type V05ReadinessState =
  | 'TRADE_NOW'
  | 'GET_READY'
  | 'WAIT_CLEAN_SETUP'
  | 'MARKET_CLOSED';

export interface V05MarketIntelInput {
  assetName: string;
  symbol: string;
  timeframe: string;
  expirySeconds: number;
  nowMs: number;
  isOtc: boolean;
  isMarketOpen: boolean;
  livePattern: LivePatternReadout | null;
  sessionContext?: GlobalSessionContext | null;
  hasActiveTrade?: boolean;
  activeDirection?: TradeDirection | null;
  activeEntryPrice?: number;
  activeEntryMs?: number;
  activeExpiryMs?: number;
  activeStopLoss?: number;
  activeTakeProfit?: number;
  activeTakeProfit2?: number;
  currentPrice?: number;
}

export interface V05MarketIntel {
  version: 'v0.5';
  marketCondition: V05MarketCondition;
  conditionLabelEn: string;
  conditionLabelUr: string;
  conditionTone: 'bull' | 'bear' | 'amber' | 'cyan' | 'neutral';
  readinessState: V05ReadinessState;
  readinessLabelEn: string;
  readinessLabelUr: string;
  timezoneTag: string;
  pktNowLabel: string;
  activeSessionLabelEn: string;
  activeSessionLabelUr: string;
  killzoneTagEn: string;
  killzoneTagUr: string;
  killzoneActive: boolean;
  entryTimePkt: string;
  exitTimePkt: string;
  nextWindowPkt: string;
  nextWindowCountdownSec: number;
  entryPrice: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  direction: TradeDirection | null;
  confidencePct: number;
  riskRewardLabel: string;
  planSummaryEn: string;
  planSummaryUr: string;
}

export function formatShortPktTime(ms: number): string {
  const pkt = formatPakistanClock(ms);
  const hour12 = pkt.pktHour % 12 === 0 ? 12 : pkt.pktHour % 12;
  const ampm = pkt.pktHour >= 12 ? 'PM' : 'AM';
  const mm = String(pkt.pktMinute).padStart(2, '0');
  const ss = String(pkt.pktSecond).padStart(2, '0');
  return `${String(hour12).padStart(2, '0')}:${mm}:${ss} ${ampm}`;
}

export function parseTimeframeToSeconds(timeframe: string, fallbackSec: number): number {
  const clean = timeframe.trim().toLowerCase();
  const match = clean.match(/^(\d+)(s|m|h|d)$/);
  if (!match) return Math.max(5, fallbackSec);
  const n = Number(match[1]);
  const unit = match[2];
  if (!Number.isFinite(n) || n <= 0) return Math.max(5, fallbackSec);
  if (unit === 's') return n;
  if (unit === 'm') return n * 60;
  if (unit === 'h') return n * 3600;
  return n * 86400;
}

export function getCanonicalMarketBase(symbolOrName: string): string {
  const upper = symbolOrName.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (upper.includes('XAU') || upper.includes('PAXG') || upper.includes('GOLD')) {
    return upper.includes('OTC') ? 'XAUUSD_OTC' : 'XAUUSD';
  }
  if (upper.includes('BTC')) {
    return upper.includes('OTC') ? 'BTCUSD_OTC' : 'BTCUSD';
  }
  if (upper.includes('ETH')) {
    return upper.includes('OTC') ? 'ETHUSD_OTC' : 'ETHUSD';
  }
  if (upper.includes('SOL')) {
    return upper.includes('OTC') ? 'SOLUSD_OTC' : 'SOLUSD';
  }
  return upper;
}

function classifyCondition(
  livePattern: LivePatternReadout | null,
  activeDirection: TradeDirection | null
): {
  condition: V05MarketCondition;
  labelEn: string;
  labelUr: string;
  tone: V05MarketIntel['conditionTone'];
} {
  const regime = livePattern?.bookBrain?.regime;
  const po3 = livePattern?.ictSuite?.po3Phase;
  const dir =
    activeDirection ??
    (livePattern?.direction && livePattern.direction !== 'SKIP'
      ? livePattern.direction
      : null);

  if (po3 === 'MANIPULATION') {
    return {
      condition: 'BREAKOUT_EXPANSION',
      labelEn: dir === 'DOWN' ? 'LIQUIDITY SWEEP ▼' : 'LIQUIDITY SWEEP ▲',
      labelUr: dir === 'DOWN' ? 'نیچے سویپ (ٹرائپ)' : 'اوپر سویپ (ٹرائپ)',
      tone: 'amber',
    };
  }
  if (po3 === 'ACCUMULATION') {
    return {
      condition: 'ACCUMULATION',
      labelEn: 'ACCUMULATION (RANGE)',
      labelUr: 'اکٹھا ہونا (رینج)',
      tone: 'cyan',
    };
  }
  if (po3 === 'DISTRIBUTION') {
    return {
      condition: 'DISTRIBUTION',
      labelEn: dir === 'DOWN' ? 'EXPANSION ▼' : 'EXPANSION ▲',
      labelUr: dir === 'DOWN' ? 'تیز مندی (ایکسپینشن)' : 'تیز تیزی (ایکسپینشن)',
      tone: dir === 'DOWN' ? 'bear' : 'bull',
    };
  }
  if (regime === 'STRONG_TREND' || regime === 'TRENDING') {
    if (livePattern?.htfTrend === 'UPTREND' || dir === 'UP') {
      return {
        condition: 'TRENDING_BULL',
        labelEn: 'TRENDING BULL ▲',
        labelUr: 'تیزی کا ٹرینڈ ▲',
        tone: 'bull',
      };
    }
    if (livePattern?.htfTrend === 'DOWNTREND' || dir === 'DOWN') {
      return {
        condition: 'TRENDING_BEAR',
        labelEn: 'TRENDING BEAR ▼',
        labelUr: 'مندی کا ٹرینڈ ▼',
        tone: 'bear',
      };
    }
  }
  if (livePattern?.htfTrend === 'UPTREND' && livePattern.confidence >= 65) {
    return {
      condition: 'TRENDING_BULL',
      labelEn: 'BULLISH STRUCTURE ▲',
      labelUr: 'اوپر کا سٹرکچر ▲',
      tone: 'bull',
    };
  }
  if (livePattern?.htfTrend === 'DOWNTREND' && livePattern.confidence >= 65) {
    return {
      condition: 'TRENDING_BEAR',
      labelEn: 'BEARISH STRUCTURE ▼',
      labelUr: 'نیچے کا سٹرکچر ▼',
      tone: 'bear',
    };
  }
  return {
    condition: 'RANGING_CHOP',
    labelEn: 'RANGING / CHOP',
    labelUr: 'سائیڈ ویز مارکیٹ',
    tone: 'amber',
  };
}

export function buildV05MarketIntel(input: V05MarketIntelInput): V05MarketIntel {
  const {
    assetName,
    symbol,
    timeframe,
    expirySeconds,
    nowMs,
    isOtc,
    isMarketOpen,
    livePattern,
    hasActiveTrade = false,
    activeDirection = null,
    activeEntryPrice,
    activeEntryMs,
    activeExpiryMs,
    activeStopLoss,
    activeTakeProfit,
    activeTakeProfit2,
    currentPrice,
  } = input;

  const session =
    input.sessionContext ?? getGlobalMarketSession(nowMs, isOtc ? `${symbol} (OTC)` : symbol);
  const pktNowLabel = `${formatShortPktTime(nowMs)} PKT`;
  const tfSec = parseTimeframeToSeconds(timeframe, Math.max(60, expirySeconds));
  const stepMs = tfSec * 1000;
  const nextCandleMs = Math.ceil((nowMs + 1000) / stepMs) * stepMs;
  const nextWindowCountdownSec = Math.max(1, Math.round((nextCandleMs - nowMs) / 1000));
  const nextWindowPkt = `${formatShortPktTime(nextCandleMs)} PKT`;

  const resolvedDir: TradeDirection | null =
    activeDirection ??
    (livePattern?.direction && livePattern.direction !== 'SKIP' ? livePattern.direction : null);

  const cond = classifyCondition(livePattern, resolvedDir);

  let readinessState: V05ReadinessState = 'WAIT_CLEAN_SETUP';
  let readinessLabelEn = 'SCANNING MARKET';
  let readinessLabelUr = 'مارکیٹ ریڈ ہو رہی ہے';

  if (!isMarketOpen) {
    readinessState = 'MARKET_CLOSED';
    readinessLabelEn = 'MARKET CLOSED';
    readinessLabelUr = 'مارکیٹ بند ہے';
  } else if (hasActiveTrade && resolvedDir) {
    readinessState = 'TRADE_NOW';
    readinessLabelEn = resolvedDir === 'UP' ? 'LIVE BUY ACTIVE' : 'LIVE SELL ACTIVE';
    readinessLabelUr = resolvedDir === 'UP' ? 'BUY ٹریڈ چل رہی ہے' : 'SELL ٹریڈ چل رہی ہے';
  } else if (livePattern?.confirmed && resolvedDir) {
    readinessState = 'GET_READY';
    readinessLabelEn = resolvedDir === 'UP' ? 'READY · BUY SETUP' : 'READY · SELL SETUP';
    readinessLabelUr = resolvedDir === 'UP' ? 'تیار · BUY سگنل' : 'تیار · SELL سگنل';
  }

  const effectiveEntryMs =
    hasActiveTrade && activeEntryMs && activeEntryMs > 0
      ? activeEntryMs
      : livePattern?.confirmed
        ? nowMs
        : nextCandleMs;

  const maxHoldForTfSec =
    expirySeconds <= 120
      ? Math.max(60, expirySeconds * 3)
      : expirySeconds <= 600
        ? expirySeconds * 2
        : expirySeconds <= 1800
          ? Math.round(expirySeconds * 1.67)
          : expirySeconds <= 3600
            ? expirySeconds * 2
            : Math.min(172800, expirySeconds * 2);

  const holdDurationSec =
    livePattern?.forexHoldPlan && livePattern.forexHoldPlan.estimatedHoldMinutes > 0 && !isOtc
      ? Math.min(maxHoldForTfSec, Math.max(expirySeconds, livePattern.forexHoldPlan.estimatedHoldMinutes * 60))
      : Math.max(5, expirySeconds);

  const effectiveExitMs =
    hasActiveTrade && activeExpiryMs && activeExpiryMs > effectiveEntryMs
      ? activeExpiryMs
      : effectiveEntryMs + holdDurationSec * 1000;

  const entryTimePkt =
    readinessState === 'TRADE_NOW'
      ? `${formatShortPktTime(effectiveEntryMs)} PKT`
      : readinessState === 'GET_READY'
        ? `NOW · ${formatShortPktTime(nowMs)} PKT`
        : `${formatShortPktTime(nextCandleMs)} PKT`;

  const exitTimePkt = `${formatShortPktTime(effectiveExitMs)} PKT`;

  const entryPrice =
    activeEntryPrice && activeEntryPrice > 0
      ? activeEntryPrice
      : livePattern?.tradeSetup?.entryPrice && livePattern.tradeSetup.entryPrice > 0
        ? livePattern.tradeSetup.entryPrice
        : currentPrice && currentPrice > 0
          ? currentPrice
          : null;
  const stopLoss = activeStopLoss ?? livePattern?.tradeSetup?.stopLoss ?? null;
  const takeProfit1 = activeTakeProfit ?? livePattern?.tradeSetup?.takeProfit1 ?? null;
  const takeProfit2 = activeTakeProfit2 ?? livePattern?.tradeSetup?.takeProfit2 ?? null;
  const riskRewardLabel =
    livePattern?.tradeSetup?.riskRewardRatio ??
    (entryPrice && stopLoss && takeProfit1 && Math.abs(entryPrice - stopLoss) > 0
      ? `1:${(Math.abs(takeProfit1 - entryPrice) / Math.abs(entryPrice - stopLoss)).toFixed(1)}`
      : isOtc
        ? 'Binary Payout'
        : '—');

  const confidencePct = livePattern?.confidence ?? 0;
  const killzoneActive = Boolean(session.killZoneActive);
  const killzoneTagEn = session.killZoneLabelEn ?? (isOtc ? 'OTC 24/7' : session.regimeLabelEn);
  const killzoneTagUr = session.killZoneLabelUr ?? (isOtc ? 'او ٹی سی 24/7' : session.regimeLabelUr);

  let planSummaryEn = '';
  let planSummaryUr = '';
  if (!isMarketOpen) {
    planSummaryEn = `${assetName} is closed right now. Switch to an open Crypto or OTC pair.`;
    planSummaryUr = `${assetName} ابھی بند ہے، اوپن کرپٹو یا OTC پیئر پر سوئچ کریں۔`;
  } else if (readinessState === 'TRADE_NOW' && resolvedDir) {
    planSummaryEn = `${cond.labelEn} · Active ${resolvedDir === 'UP' ? 'BUY' : 'SELL'} entered at ${entryTimePkt}, planned exit ${exitTimePkt}.`;
    planSummaryUr = `${cond.labelUr} · ${resolvedDir === 'UP' ? 'BUY' : 'SELL'} انٹری ${entryTimePkt} پر لگ چکی، ایگزٹ ٹائم ${exitTimePkt}۔`;
  } else if (readinessState === 'GET_READY' && resolvedDir) {
    planSummaryEn = `${cond.labelEn} (${confidencePct}%) · Take ${resolvedDir === 'UP' ? 'BUY' : 'SELL'} NOW (${entryTimePkt}) → Exit window ${exitTimePkt}.`;
    planSummaryUr = `${cond.labelUr} (${confidencePct}%) · ابھی ${resolvedDir === 'UP' ? 'BUY' : 'SELL'} انٹری (${entryTimePkt}) ← ایگزٹ ${exitTimePkt}۔`;
  } else {
    planSummaryEn = `${cond.labelEn} · Waiting for clean A+ trigger on ${nextWindowPkt} (${nextWindowCountdownSec}s).`;
    planSummaryUr = `${cond.labelUr} · اگلی صاف کینڈل انٹری ${nextWindowPkt} (${nextWindowCountdownSec}s بعد) کا انتظار۔`;
  }

  return {
    version: 'v0.5',
    marketCondition: cond.condition,
    conditionLabelEn: cond.labelEn,
    conditionLabelUr: cond.labelUr,
    conditionTone: cond.tone,
    readinessState,
    readinessLabelEn,
    readinessLabelUr,
    timezoneTag: 'PKT (UTC+5)',
    pktNowLabel,
    activeSessionLabelEn: session.sessionNameEn,
    activeSessionLabelUr: session.sessionNameUr,
    killzoneTagEn,
    killzoneTagUr,
    killzoneActive,
    entryTimePkt,
    exitTimePkt,
    nextWindowPkt,
    nextWindowCountdownSec,
    entryPrice,
    stopLoss,
    takeProfit1,
    takeProfit2,
    direction: resolvedDir,
    confidencePct,
    riskRewardLabel,
    planSummaryEn,
    planSummaryUr,
  };
}
