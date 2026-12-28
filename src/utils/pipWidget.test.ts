import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPipWidgetModel, detectQuotexConnectMode } from './pipWidget';
import type { AISignal, TradeRecord } from '../types/trading';

test('detectQuotexConnectMode selects mobile mode and video-pip on mobile browsers without getDisplayMedia', () => {
  const profile = detectQuotexConnectMode({
    isCoarsePointer: true,
    viewportWidth: 390,
    hasDisplayMedia: false,
    hasDocumentPip: false,
    hasVideoPip: true,
  });

  assert.equal(profile.recommendedMode, 'mobile');
  assert.equal(profile.canScreenShare, false);
  assert.equal(profile.pipMethod, 'video-pip');
});

test('detectQuotexConnectMode selects desktop mode with document-pip on desktop Chrome', () => {
  const profile = detectQuotexConnectMode({
    isCoarsePointer: false,
    viewportWidth: 1440,
    hasDisplayMedia: true,
    hasDocumentPip: true,
    hasVideoPip: true,
  });

  assert.equal(profile.recommendedMode, 'desktop');
  assert.equal(profile.canScreenShare, true);
  assert.equal(profile.pipMethod, 'document-pip');
});

test('detectQuotexConnectMode falls back to in-app HUD when no PiP API exists', () => {
  const profile = detectQuotexConnectMode({
    isCoarsePointer: true,
    viewportWidth: 390,
    hasDisplayMedia: false,
    hasDocumentPip: false,
    hasVideoPip: false,
  });

  assert.equal(profile.recommendedMode, 'mobile');
  assert.equal(profile.pipMethod, 'in-app');
});

test('buildPipWidgetModel formats UP signal and active trade countdown accurately', () => {
  const now = 1_700_000_000_000;
  const signal: AISignal = {
    id: 'sig-1',
    timestamp: now,
    asset: 'EUR/USD',
    timeframe: '1m',
    sourceMode: 'live-chart',
    signal: 'UP',
    shouldTrade: true,
    confidence: 88,
    suggestedExpiry: '1m',
    patternDetected: 'Bullish Engulfing',
    shortVerdictEn: 'Take UP — strong support bounce',
    shortVerdictUr: 'ابھی اپ ٹریڈ لگائیں',
    summaryEn: 'Bullish reversal at support.',
    summaryUr: 'سپورٹ سے مضبوط ریورسل۔',
    experienceNote: 'Aligned with recent wins.',
    riskWarning: 'Invalid below 1.0815.',
  };

  const activeTrade: TradeRecord = {
    id: 'tr-1',
    asset: 'EUR/USD',
    symbol: 'EURUSDT',
    timeframe: '1m',
    direction: 'UP',
    stake: 50,
    payoutRate: 0.89,
    entryPrice: 1.082,
    entryTime: now - 20_000,
    expirySeconds: 60,
    expiryTime: now + 40_000,
    outcome: 'ACTIVE',
    profitLoss: 0,
    patternName: 'Bullish Engulfing',
    confidence: 88,
    sourceMode: 'live-chart',
  };

  const model = buildPipWidgetModel({
    assetName: 'EUR/USD',
    timeframe: '1m',
    currentPrice: 1.0825,
    decimals: 5,
    signal,
    activeTrade,
    lastSettledTrade: null,
    nowMs: now,
    isScanning: false,
    autoScan: true,
    winRate: 75,
    lang: 'en',
  });

  assert.equal(model.headerLeft, 'AB Bot · EUR/USD (1m)');
  assert.equal(model.accentColor, '#34D399');
  assert.match(model.headline, /UP/);
  assert.equal(model.confidenceText, '88% · 1m');
  assert.equal(model.subline, 'Active UP · 40s left · IN PROFIT');
  assert.equal(model.footerLeft, 'Win Rate: 75.0%');
});

test('buildPipWidgetModel formats DOWN signal in Urdu and last LOSS footer', () => {
  const now = 1_700_000_000_000;
  const signal: AISignal = {
    id: 'sig-2',
    timestamp: now,
    asset: 'BTC/USD',
    timeframe: '5m',
    sourceMode: 'quotex-vision',
    signal: 'DOWN',
    shouldTrade: true,
    confidence: 83,
    suggestedExpiry: '5m',
    patternDetected: 'Shooting Star',
    shortVerdictEn: 'Take DOWN — rejection at resistance',
    shortVerdictUr: 'ابھی ڈاؤن ٹریڈ لگائیں',
    summaryEn: 'Rejection wick at resistance.',
    summaryUr: 'مزاحمت پر مضبوط ردعمل۔',
    experienceNote: 'Strict stop discipline.',
    riskWarning: 'Watch breakout.',
  };

  const lastSettled: TradeRecord = {
    id: 'tr-2',
    asset: 'BTC/USD',
    symbol: 'BTCUSDT',
    timeframe: '5m',
    direction: 'UP',
    stake: 25,
    payoutRate: 0.9,
    entryPrice: 94000,
    exitPrice: 93900,
    entryTime: now - 120_000,
    expirySeconds: 60,
    expiryTime: now - 60_000,
    outcome: 'LOSS',
    profitLoss: -25,
    patternName: 'Pullback',
    confidence: 70,
    sourceMode: 'live-chart',
  };

  const model = buildPipWidgetModel({
    assetName: 'BTC/USD',
    timeframe: '5m',
    currentPrice: 93850.5,
    decimals: 2,
    signal,
    activeTrade: null,
    lastSettledTrade: lastSettled,
    nowMs: now,
    isScanning: false,
    autoScan: false,
    winRate: 60,
    lang: 'ur',
  });

  assert.equal(model.accentColor, '#F87171');
  assert.match(model.headline, /ڈاؤن/);
  assert.equal(model.subline, 'ابھی ڈاؤن ٹریڈ لگائیں');
  assert.equal(model.footerLeft, 'Last: LOSS -$25.00');
  assert.equal(model.footerLeftColor, '#F87171');
});

test('buildPipWidgetModel SKIP/WAIT headline never contains a video pause symbol', () => {
  const model = buildPipWidgetModel({
    assetName: 'EUR/USD',
    timeframe: '1m',
    currentPrice: 1.0748,
    decimals: 5,
    signal: null,
    livePattern: {
      direction: 'SKIP',
      confirmed: false,
      grade: 'WAIT',
      checksPassed: 1,
      totalChecks: 6,
      confidence: 62,
      patternName: 'Doji Indecision',
      patternNameUr: 'ڈوجی',
      expirySeconds: 60,
      suggestedExpiry: '1m',
      expiryLabelUr: '1 منٹ',
      horizonType: 'standard',
      headlineEn: 'Wait: Doji Indecision',
      headlineUr: 'انتظار کریں',
      reasonEn: 'Waiting for clear edge.',
      reasonUr: 'واضح سگنل کا انتظار۔',
      experienceNoteEn: 'Fresh session.',
      experienceNoteUr: 'نیا سیشن۔',
      factorsAligned: [],
      consecutiveLosses: 0,
    },
    activeTrade: null,
    lastSettledTrade: null,
    nowMs: Date.now(),
    isScanning: false,
    autoScan: false,
    winRate: 70,
    lang: 'en',
  });

  assert.equal(model.headline.includes('⏸'), false);
  assert.match(model.headline, /WAIT/);
});

test('buildVoiceAnnouncement names exact pair, direction, WIN/LOSS outcome, and next trade prompt', async () => {
  const { buildVoiceAnnouncement, formatSpokenAssetName } = await import('./pipWidget');
  assert.equal(formatSpokenAssetName('USDC/USDT'), 'USDC USDT');
  assert.equal(formatSpokenAssetName('NZD/USD (OTC)'), 'NZD USD OTC');

  const entryMsg = buildVoiceAnnouncement({
    event: 'ENTRY',
    assetName: 'USDC/USDT',
    direction: 'UP',
    confidence: 86,
    expiryLabel: '1m',
    lang: 'en',
  });
  assert.match(entryMsg, /Well, start trade now!/i);
  assert.match(entryMsg, /USDC USDT/);
  assert.match(entryMsg, /UP/);

  const winMsg = buildVoiceAnnouncement({
    event: 'SETTLED',
    assetName: 'EUR/USD',
    outcome: 'PROFIT',
    lang: 'ur',
  });
  assert.match(winMsg, /Win!/i);
  assert.match(winMsg, /EUR USD/);
  assert.match(winMsg, /Let's start next trade/i);

  const lossMsg = buildVoiceAnnouncement({
    event: 'SETTLED',
    assetName: 'BTC/USD',
    outcome: 'LOSS',
    lang: 'en',
  });
  assert.match(lossMsg, /Loss on Bitcoin USD/i);
  assert.match(lossMsg, /Let's start next trade/i);

  const preAlertMsg = buildVoiceAnnouncement({
    event: 'PRE_ALERT',
    assetName: 'BTC/USD (OTC)',
    direction: 'UP',
    leadSeconds: 15,
    lang: 'en',
  });
  assert.match(preAlertMsg, /15 seconds/i);
  assert.match(preAlertMsg, /Bitcoin USD OTC/i);
  assert.match(preAlertMsg, /UP/);

  const forexPreEn = buildVoiceAnnouncement({
    event: 'PRE_ALERT',
    assetName: 'BTC/USDT',
    direction: 'UP',
    leadSeconds: 10,
    expiryLabel: '1m',
    marketMode: 'forex',
    lang: 'en',
  });
  assert.match(forexPreEn, /Forex BUY/i);
  assert.match(forexPreEn, /Open the Forex pair/i);
  assert.doesNotMatch(forexPreEn, /Quotex/i);

  const forexPreUr = buildVoiceAnnouncement({
    event: 'PRE_ALERT',
    assetName: 'BTC/USDT',
    direction: 'DOWN',
    leadSeconds: 10,
    expiryLabel: '1m',
    marketMode: 'forex',
    lang: 'ur',
  });
  assert.match(forexPreUr, /Forex par Bitcoin USDT mein SELL/i);
  assert.match(forexPreUr, /Forex pair khol lein/i);
  assert.doesNotMatch(forexPreUr, /Quotex/i);

  const forexEntryEn = buildVoiceAnnouncement({
    event: 'ENTRY',
    assetName: 'EUR/USD',
    direction: 'UP',
    confidence: 88,
    expiryLabel: '5m',
    marketMode: 'forex',
    lang: 'en',
  });
  assert.match(forexEntryEn, /Forex trade confirmed/i);
  assert.match(forexEntryEn, /BUY on EUR USD/i);
  assert.doesNotMatch(forexEntryEn, /Quotex/i);
});

test('selectNaturalFemaleVoice is permanently locked to male-only voices (zero female voice ever)', async () => {
  const { selectNaturalFemaleVoice, isVerifiedMaleVoiceName } = await import('./pipWidget');
  const voices = [
    { name: 'eSpeak David English', lang: 'en-US' },
    { name: 'Microsoft Daniel', lang: 'en-GB' },
    { name: 'Microsoft Ava Online (Natural) - English (United States)', lang: 'en-US' },
    { name: 'Compact English', lang: 'en-US' },
  ];
  const selected = selectNaturalFemaleVoice(voices, 'en');
  assert.equal(selected?.name, 'Microsoft Daniel');
  assert.equal(isVerifiedMaleVoiceName('Microsoft Daniel'), true);
  assert.equal(isVerifiedMaleVoiceName('Samantha'), false);
  assert.equal(isVerifiedMaleVoiceName('Microsoft Ava Online (Natural) - English (United States)'), false);

  const safariVoices = [
    { name: 'Alex', lang: 'en-US' },
    { name: 'Samantha', lang: 'en-US' },
  ];
  assert.equal(selectNaturalFemaleVoice(safariVoices, 'en')?.name, 'Alex');
});

test('buildPipWidgetModel formats PRE_ALERT phase clearly with sky-blue highlight', () => {
  const now = 1_700_000_000_000;
  const model = buildPipWidgetModel({
    assetName: 'BTC/USD (OTC)',
    timeframe: '1m',
    currentPrice: 94210.5,
    decimals: 2,
    signal: null,
    tradeCycle: {
      phase: 'PRE_ALERT',
      asset: 'BTC/USD (OTC)',
      expirySeconds: 60,
      waitStartedAt: now - 4000,
      preAlert: {
        direction: 'UP',
        startedAt: now - 1000,
        targetEntryAt: now + 14_000,
        leadSeconds: 15,
        patternName: 'Bullish Engulfing',
        patternNameUr: 'بلش اینگلفنگ',
        confidence: 68,
        checksPassed: 3,
        totalChecks: 6,
      },
      pending: null,
      locked: null,
      lastOutcome: null,
      nextReadyUntil: 0,
    },
    activeTrade: null,
    lastSettledTrade: null,
    nowMs: now,
    isScanning: false,
    autoScan: true,
    winRate: 80,
    lang: 'en',
  });

  assert.equal(model.accentColor, '#38BDF8');
  assert.match(model.headline, /UPCOMING IN ~14s/i);
  assert.equal(model.confidenceText, 'IN ~14s');
});

test('voice announcements specify exact duration and TAKE/END instructions and suppress rival alerts during active trade lock', async () => {
  const {
    buildVoiceAnnouncement,
    createCalmAlertQueueState,
    enqueueCalmVoiceAlert,
  } = await import('./pipWidget');

  const fiveMinEntry = buildVoiceAnnouncement({
    event: 'ENTRY',
    assetName: 'XAU/USD (Gold)',
    direction: 'UP',
    confidence: 89,
    expiryLabel: '5m',
    lang: 'en',
  });
  assert.match(fiveMinEntry, /5 minutes/i);
  assert.match(fiveMinEntry, /End trade after 5 minutes/i);

  const settledClose = buildVoiceAnnouncement({
    event: 'SETTLED',
    assetName: 'XAU/USD (Gold)',
    outcome: 'PROFIT',
    lang: 'en',
  });
  assert.match(settledClose, /Trade ended — close/i);

  const q0 = createCalmAlertQueueState();
  const dropped = enqueueCalmVoiceAlert(
    q0,
    {
      event: 'PRE_ALERT',
      text: 'Incoming BTC UP',
      lang: 'en',
      dedupeKey: 'PRE_ALERT:BTC:UP',
    },
    10_000,
    4500,
    true
  );
  assert.equal(dropped.action, 'DROPPED_LOWER_PRIORITY');

  const allowedSettled = enqueueCalmVoiceAlert(
    q0,
    {
      event: 'SETTLED',
      text: 'Win! Trade ended — close position!',
      lang: 'en',
      dedupeKey: 'SETTLED:GOLD:PROFIT',
    },
    10_500,
    4500,
    true
  );
  assert.equal(allowedSettled.action, 'SPEAK_NOW');
});

test('buildPipWidgetModel shows MARKET IS CLOSED and suppresses UP/DOWN signals when marketStatus is closed', () => {
  const model = buildPipWidgetModel({
    assetName: 'XAU/USD (Gold)',
    timeframe: '1m',
    currentPrice: 3701.7,
    decimals: 2,
    signal: {
      id: 'sig-old',
      timestamp: 1000,
      asset: 'XAU/USD (Gold)',
      timeframe: '1m',
      sourceMode: 'live-chart',
      signal: 'UP',
      shouldTrade: true,
      confidence: 90,
      suggestedExpiry: '1m',
      patternDetected: 'Engulfing',
      shortVerdictEn: 'UP',
      shortVerdictUr: 'اپ',
      summaryEn: 'Old signal',
      summaryUr: 'پرانا سگنل',
      experienceNote: '',
      riskWarning: '',
    },
    marketStatus: {
      isOpen: false,
      marketType: 'metals',
      statusLabelEn: 'Market is Closed',
      statusLabelUr: 'مارکیٹ بند ہے',
      reasonEn: 'XAU/USD (Gold) market is closed for the weekend.',
      reasonUr: 'XAU/USD ویک اینڈ کی وجہ سے بند ہے۔',
    },
    activeTrade: null,
    lastSettledTrade: null,
    nowMs: 2000,
    isScanning: false,
    autoScan: true,
    winRate: 70,
    lang: 'en',
  });

  assert.equal(model.headline, 'MARKET IS CLOSED');
  assert.equal(model.confidenceText, 'CLOSED');
  assert.equal(model.accentColor, '#F59E0B');
  assert.match(model.headerRight, /CLOSED/);
});

test('voice engine builds MARKET_CLOSED and MARKET_UPDATE briefings and allows TOGGLE/MARKET_CLOSED even during active trade lock', async () => {
  const {
    buildVoiceAnnouncement,
    createCalmAlertQueueState,
    enqueueCalmVoiceAlert,
  } = await import('./pipWidget');

  const closedEn = buildVoiceAnnouncement({
    event: 'MARKET_CLOSED',
    assetName: 'XAU/USD (Gold)',
    lang: 'en',
  });
  assert.match(closedEn, /Gold USD/i);
  assert.match(closedEn, /closed/i);

  const closedUr = buildVoiceAnnouncement({
    event: 'MARKET_CLOSED',
    assetName: 'XAU/USD (Gold)',
    lang: 'ur',
  });
  assert.match(closedUr, /band hai/i);

  const briefing = buildVoiceAnnouncement({
    event: 'MARKET_UPDATE',
    assetName: 'BTC/USD',
    direction: 'UP',
    confidence: 84,
    expiryLabel: '1m',
    lang: 'en',
  });
  assert.match(briefing, /Bitcoin USD/i);
  assert.match(briefing, /UP/);

  const q0 = createCalmAlertQueueState();
  const toggleAllowed = enqueueCalmVoiceAlert(
    q0,
    {
      event: 'TOGGLE',
      text: 'AB Bot voice alerts enabled.',
      lang: 'en',
      dedupeKey: 'TOGGLE:en',
    },
    5_000,
    800,
    true
  );
  assert.equal(toggleAllowed.action, 'SPEAK_NOW');

  const closedBehindToggle = enqueueCalmVoiceAlert(
    toggleAllowed.nextState,
    {
      event: 'MARKET_CLOSED',
      text: closedEn,
      lang: 'en',
      dedupeKey: 'MARKET_CLOSED:XAU',
    },
    5_100,
    12_000,
    true
  );
  assert.equal(closedBehindToggle.action, 'QUEUED');

  const preAlertState = enqueueCalmVoiceAlert(
    createCalmAlertQueueState(),
    {
      event: 'PRE_ALERT',
      text: 'Incoming EUR UP',
      lang: 'en',
      dedupeKey: 'PRE_ALERT:EUR:UP',
    },
    6_000,
    4500,
    false
  );
  const closedPreemptsPreAlert = enqueueCalmVoiceAlert(
    preAlertState.nextState,
    {
      event: 'MARKET_CLOSED',
      text: closedEn,
      lang: 'en',
      dedupeKey: 'MARKET_CLOSED:XAU',
    },
    6_100,
    12_000,
    true
  );
  assert.equal(closedPreemptsPreAlert.action, 'PREEMPT_ENTRY');
});

test('selectNaturalMaleVoice prefers natural neural male voices over female and robotic voices', async () => {
  const { selectNaturalMaleVoice } = await import('./pipWidget');
  const voices = [
    { name: 'eSpeak en-us', lang: 'en-US' },
    { name: 'Microsoft Aria Online (Natural) - English (United States)', lang: 'en-US' },
    { name: 'Google UK English Male', lang: 'en-GB' },
    { name: 'Microsoft Andrew Online (Natural) - English (United States)', lang: 'en-US' },
  ];
  const chosen = selectNaturalMaleVoice(voices, 'en');
  assert.ok(chosen);
  assert.match(chosen.name, /Andrew/i);
});

test('PERMANENT_VOICE_PROFILE locks deep baritone male voice and blocks iOS Safari female voices', async () => {
  const { PERMANENT_VOICE_PROFILE, selectNaturalMaleVoice } = await import('./pipWidget');
  assert.equal(PERMANENT_VOICE_PROFILE.gender, 'male');
  assert.equal(PERMANENT_VOICE_PROFILE.serverVoice, 'Charon');
  assert.ok(PERMANENT_VOICE_PROFILE.browserPitch <= 0.82);

  const iosSafariVoices = [
    { name: 'Samantha', lang: 'en-US' },
    { name: 'Lekha', lang: 'hi-IN' },
    { name: 'Karen', lang: 'en-AU' },
    { name: 'Zoe', lang: 'en-US' },
    { name: 'Daniel', lang: 'en-GB' },
  ];
  const chosenEn = selectNaturalMaleVoice(iosSafariVoices, 'en');
  const chosenUr = selectNaturalMaleVoice(iosSafariVoices, 'ur');
  assert.equal(chosenEn?.name, 'Daniel');
  assert.equal(chosenUr?.name, 'Daniel');
});

test('resolveStaticMaleClipUrl maps Voice ON and trade start phrases to permanent studio Charon MP3 files', async () => {
  const { resolveStaticMaleClipUrl } = await import('./pipWidget');
  assert.equal(resolveStaticMaleClipUrl('AB Bot voice alerts enabled.'), '/audio/voice-on-ab.mp3');
  assert.equal(resolveStaticMaleClipUrl('AB Bot voice alerts chalu ho gaye hain.'), '/audio/voice-on-ab.mp3');
  assert.equal(resolveStaticMaleClipUrl('Forex voice alerts enabled.'), '/audio/voice-on-forex.mp3');
  assert.equal(resolveStaticMaleClipUrl('Well, start trade now! Take UP on EUR/USD for 1 minute.'), '/audio/start-trade-now.mp3');
  assert.equal(resolveStaticMaleClipUrl('Random dynamic readout'), null);
});

test('selectNaturalMaleVoice rejects Android female voice codes and selects Android male voices only', async () => {
  const { isFemaleVoiceName, isVerifiedMaleVoiceName, selectNaturalMaleVoice } = await import('./pipWidget');
  assert.equal(isFemaleVoiceName('en-us-x-sfg-local'), true);
  assert.equal(isFemaleVoiceName('en-gb-x-sfb-local'), true);
  assert.equal(isFemaleVoiceName('Google US English'), true);
  assert.equal(isVerifiedMaleVoiceName('Google US English'), false);
  assert.equal(isVerifiedMaleVoiceName('en-us-x-tpd-local'), true);
  assert.equal(isVerifiedMaleVoiceName('en-gb-x-rjs-local'), true);
  assert.equal(isVerifiedMaleVoiceName('Kathleen'), false); // must NOT match 'lee' substring!

  const androidVoices = [
    { name: 'Google US English', lang: 'en-US' },
    { name: 'en-us-x-sfg-local', lang: 'en-US' },
    { name: 'en-gb-x-sfb-local', lang: 'en-GB' },
    { name: 'en-us-x-tpd-local', lang: 'en-US' },
  ];
  const chosen = selectNaturalMaleVoice(androidVoices, 'en');
  assert.equal(chosen?.name, 'en-us-x-tpd-local');
});
