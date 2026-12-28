import fs from 'node:fs';
import path from 'node:path';
import {
  createEmptyOtcSelfCorrectionState,
  getOtcLearningSummary,
  recordOtcOutcome,
  type OtcLessonEntry,
  type OtcLearningSummary,
  type OtcLossReasonCode,
  type OtcSelfCorrectionState,
} from './otcSelfCorrect.ts';
import {
  getSharedOtcLearningState as getMemoryState,
  setSharedOtcLearningState as setMemoryState,
} from './sharedOtcMemory.ts';

const DATA_DIR = path.resolve(process.cwd(), '.ab-bot-data');
const DATA_FILE = path.join(DATA_DIR, 'otc-learning.json');

const ALLOWED_REASONS = new Set<OtcLossReasonCode>([
  'COUNTER_TREND',
  'CHASING_EXHAUSTION',
  'INTO_SR_WALL',
  'WHIPSAW_CHOP',
  'MOMENTUM_REVERSAL',
]);

let loadedFromDisk = false;

function sanitizeState(raw: unknown): OtcSelfCorrectionState {
  if (!raw || typeof raw !== 'object') return createEmptyOtcSelfCorrectionState();
  const parsed = raw as Partial<OtcSelfCorrectionState>;
  return {
    penalties: parsed.penalties && typeof parsed.penalties === 'object' ? parsed.penalties : {},
    pairStats: parsed.pairStats && typeof parsed.pairStats === 'object' ? parsed.pairStats : {},
    lessons: Array.isArray(parsed.lessons) ? parsed.lessons.slice(0, 25) : [],
    recordedTradeIds: Array.isArray(parsed.recordedTradeIds) ? parsed.recordedTradeIds.slice(0, 120) : [],
    totalWins: typeof parsed.totalWins === 'number' && Number.isFinite(parsed.totalWins) ? parsed.totalWins : 0,
    totalLosses: typeof parsed.totalLosses === 'number' && Number.isFinite(parsed.totalLosses) ? parsed.totalLosses : 0,
    updatedAt: typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : 0,
  };
}

function persistToDisk(state: OtcSelfCorrectionState): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
  } catch {
    // Keep serving from in-memory state if container disk is read-only
  }
}

export function getSharedOtcLearningState(): OtcSelfCorrectionState {
  if (loadedFromDisk) return getMemoryState();
  loadedFromDisk = true;
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const loaded = sanitizeState(JSON.parse(raw));
      setMemoryState(loaded);
      return loaded;
    }
  } catch {
    // fall through to clean empty state
  }
  const empty = createEmptyOtcSelfCorrectionState();
  setMemoryState(empty);
  return empty;
}

export function getSharedOtcLearningSnapshot(): {
  state: OtcSelfCorrectionState;
  summary: OtcLearningSummary;
} {
  const state = getSharedOtcLearningState();
  return { state, summary: getOtcLearningSummary(state, Date.now()) };
}

export interface SharedOutcomeInput {
  outcome: 'PROFIT' | 'LOSS' | 'TIE';
  tradeId?: string;
  symbol: string;
  asset?: string;
  patternName?: string;
  direction?: 'UP' | 'DOWN';
  entryPrice?: number;
  exitPrice?: number;
  reasonCode?: string;
  lessonEn?: string;
  lessonUr?: string;
  recordedAt?: number;
}

export function recordSharedOtcOutcome(input: SharedOutcomeInput): {
  state: OtcSelfCorrectionState;
  summary: OtcLearningSummary;
} {
  const current = getSharedOtcLearningState();
  if (input.outcome === 'TIE') {
    return { state: current, summary: getOtcLearningSummary(current, Date.now()) };
  }

  const nowMs = Date.now();
  const safeSymbol = input.symbol.trim().toUpperCase().slice(0, 24);
  const safePattern = (input.patternName || 'Price Action Setup').trim().slice(0, 80);
  const safeTradeId = input.tradeId ? String(input.tradeId).trim().slice(0, 90) : undefined;
  const safeRecordedAt =
    typeof input.recordedAt === 'number' &&
    Number.isFinite(input.recordedAt) &&
    Math.abs(nowMs - input.recordedAt) < 10 * 60_000
      ? input.recordedAt
      : nowMs;

  let nextState: OtcSelfCorrectionState;
  if (input.outcome === 'LOSS') {
    const safeReason: OtcLossReasonCode = ALLOWED_REASONS.has(
      input.reasonCode as OtcLossReasonCode
    )
      ? (input.reasonCode as OtcLossReasonCode)
      : 'MOMENTUM_REVERSAL';
    const safeAsset = (input.asset || safeSymbol).trim().slice(0, 32);
    const lesson: OtcLessonEntry = {
      tradeId: safeTradeId || `srv-${safeSymbol}-${nowMs}`,
      symbol: safeSymbol,
      asset: safeAsset,
      patternName: safePattern,
      direction: input.direction === 'DOWN' ? 'DOWN' : 'UP',
      entryPrice: typeof input.entryPrice === 'number' && Number.isFinite(input.entryPrice) ? input.entryPrice : 0,
      exitPrice: typeof input.exitPrice === 'number' && Number.isFinite(input.exitPrice) ? input.exitPrice : 0,
      reasonCode: safeReason,
      penaltyPct: 6,
      lessonEn: (input.lessonEn || `Shared OTC reversal on ${safeAsset} (${safePattern}) — tightened filter across all devices.`)
        .trim()
        .slice(0, 280),
      lessonUr: (input.lessonUr || `${safeAsset} (${safePattern}) پر ریورسل آیا — تمام موبائلز کے لیے فلٹر سخت کر دیا گیا۔`)
        .trim()
        .slice(0, 280),
      recordedAt: safeRecordedAt,
    };
    nextState = recordOtcOutcome(current, 'LOSS', lesson);
  } else {
    nextState = recordOtcOutcome(current, 'PROFIT', {
      symbol: safeSymbol,
      patternName: safePattern,
      tradeId: safeTradeId,
      nowMs: safeRecordedAt,
    });
  }

  setMemoryState(nextState);
  persistToDisk(nextState);
  return { state: nextState, summary: getOtcLearningSummary(nextState, Date.now()) };
}
