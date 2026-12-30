import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Link2,
  Loader2,
  Send,
  Webhook,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_OTC_WEBHOOK_URL,
  OTC_WEBHOOK_AMOUNT_PRESETS,
  OTC_WEBHOOK_DURATIONS,
  dispatchOtcWebhook,
  formatShortPktClock,
  normalizeWebhookAmount,
  normalizeWebhookDuration,
  validateWebhookUrl,
  type OtcWebhookDuration,
  type OtcWebhookLogEntry,
  type OtcWebhookSettings,
} from '../utils/otcWebhook';

interface OtcWebhookPanelProps {
  settings: OtcWebhookSettings;
  secretKey: string;
  logs: OtcWebhookLogEntry[];
  onChangeSettings: (next: OtcWebhookSettings) => void;
  onChangeSecretKey: (next: string) => void;
  onAppendLog: (entry: OtcWebhookLogEntry) => void;
  defaultOpen?: boolean;
}

type PingState =
  | { kind: 'idle' }
  | { kind: 'testing' }
  | { kind: 'connected'; detail: string }
  | { kind: 'failed'; detail: string };

export const OtcWebhookPanel: React.FC<OtcWebhookPanelProps> = ({
  settings,
  secretKey,
  logs,
  onChangeSettings,
  onChangeSecretKey,
  onAppendLog,
  defaultOpen = false,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const [pingState, setPingState] = useState<PingState>({ kind: 'idle' });
  const [urlError, setUrlError] = useState<string | null>(null);

  const handleToggleEnabled = () => {
    const nextEnabled = !settings.enabled;
    onChangeSettings({ ...settings, enabled: nextEnabled });
    if (!nextEnabled) {
      setPingState({ kind: 'idle' });
    }
  };

  const handleUrlChange = (val: string) => {
    onChangeSettings({ ...settings, url: val });
    setPingState({ kind: 'idle' });
    if (!val.trim()) {
      setUrlError(null);
      return;
    }
    const check = validateWebhookUrl(val);
    setUrlError(check.valid ? null : check.error || 'Invalid HTTPS URL.');
  };

  const handleAmountChange = (raw: string) => {
    const parsed = Number(raw);
    onChangeSettings({
      ...settings,
      amount: Number.isFinite(parsed) && parsed > 0 ? normalizeWebhookAmount(parsed) : 1,
    });
  };

  const handleDurationChange = (raw: string) => {
    onChangeSettings({
      ...settings,
      duration: normalizeWebhookDuration(raw) as OtcWebhookDuration,
    });
  };

  const handleTestConnection = async () => {
    const check = validateWebhookUrl(settings.url);
    if (!check.valid) {
      const msg = check.error || 'Enter a valid HTTPS Backend Webhook URL.';
      setUrlError(msg);
      setPingState({ kind: 'failed', detail: msg });
      onAppendLog({
        id: `ping-${Date.now()}`,
        status: 'Error',
        pair: 'SYSTEM',
        action: 'PING',
        time: formatShortPktClock(),
        detail: msg,
      });
      return;
    }

    setUrlError(null);
    setPingState({ kind: 'testing' });
    try {
      const result = await dispatchOtcWebhook({
        url: settings.url,
        secretKey,
        payload: { type: 'PING' },
      });
      if (result.ok) {
        const msg =
          result.message ||
          (result.httpStatus ? `HTTP ${result.httpStatus}` : 'Connected');
        setPingState({
          kind: 'connected',
          detail: msg,
        });
        onAppendLog({
          id: `ping-${Date.now()}`,
          status: 'Sent',
          pair: 'SYSTEM',
          action: 'PING',
          time: formatShortPktClock(),
          httpStatus: result.httpStatus,
          detail: result.message || 'Connection verified',
        });
      } else {
        const msg = result.error || 'Connection failed.';
        setPingState({ kind: 'failed', detail: msg });
        onAppendLog({
          id: `ping-${Date.now()}`,
          status: 'Error',
          pair: 'SYSTEM',
          action: 'PING',
          time: formatShortPktClock(),
          httpStatus: result.httpStatus,
          detail: msg,
        });
      }
    } catch {
      setPingState({ kind: 'failed', detail: 'Unable to reach backend server.' });
      onAppendLog({
        id: `ping-${Date.now()}`,
        status: 'Error',
        pair: 'SYSTEM',
        action: 'PING',
        time: formatShortPktClock(),
        detail: 'Unexpected network error',
      });
    }
  };

  return (
    <div
      className="rounded-lg border border-red-900/55 bg-zinc-950/95 shadow-[0_0_20px_rgba(127,29,29,0.2)] overflow-hidden"
      data-testid="otc-webhook-panel"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-red-950/20 transition-colors cursor-pointer"
        aria-expanded={open}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-red-700/50 bg-red-950/60 text-red-400">
            <Webhook className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold tracking-wide text-zinc-100 uppercase">
                Experimental OTC Webhook
              </span>
              <span
                className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                  settings.enabled
                    ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                }`}
              >
                {settings.enabled ? 'ON' : 'OFF'}
              </span>
            </div>
            <p className="text-[9px] text-zinc-400 truncate">
              OTC Auto-Trade Webhook Connector (Demo Mode)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 text-[10px] text-red-300/90 font-medium">
          <span className="hidden sm:inline">{open ? 'Hide' : 'Configure'}</span>
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </div>
      </button>

      {open && (
        <div className="border-t border-red-900/40 px-3 py-2.5 space-y-2.5 bg-black/75">
          {/* Warning label */}
          <div className="flex items-start gap-2 rounded border border-amber-700/45 bg-amber-950/30 px-2.5 py-1.5 text-[10px] text-amber-200/95">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" />
            <span>Experimental Demo Use Only — Unofficial Backend Required</span>
          </div>

          {/* ON/OFF toggle */}
          <div className="flex items-center justify-between gap-3 rounded border border-zinc-800 bg-zinc-950 px-2.5 py-2">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-zinc-100">
                Enable OTC Webhook (Demo Experiment)
              </div>
              <div className="text-[9px] text-zinc-400">
                Dispatches newly locked Quotex OTC signals only. Default is OFF.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.enabled}
              aria-label="Enable OTC Webhook (Demo Experiment)"
              onClick={handleToggleEnabled}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                settings.enabled
                  ? 'bg-red-600 border-red-400'
                  : 'bg-zinc-800 border-zinc-600'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                  settings.enabled ? 'translate-x-4' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          {/* URL & Optional Secret Auth Key */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="flex items-center justify-between gap-2 text-[10px] font-semibold text-zinc-300">
                <span className="flex items-center gap-1">
                  <Link2 className="h-3 w-3 text-red-400" />
                  Backend Webhook URL
                </span>
                {settings.url.trim() !== DEFAULT_OTC_WEBHOOK_URL && (
                  <button
                    type="button"
                    onClick={() => handleUrlChange(DEFAULT_OTC_WEBHOOK_URL)}
                    className="text-[9px] font-mono text-red-300 hover:text-red-200 underline cursor-pointer"
                  >
                    Use /api/otc_trade
                  </button>
                )}
              </span>
              <input
                type="text"
                inputMode="url"
                value={settings.url}
                onChange={(e) => handleUrlChange(e.target.value)}
                placeholder="/api/otc_trade"
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-[11px] text-zinc-100 placeholder:text-zinc-600 focus:border-red-500/70 focus:outline-none font-mono"
              />
              {urlError && <span className="block text-[9px] text-red-400">{urlError}</span>}
              {!urlError && settings.url.trim() === DEFAULT_OTC_WEBHOOK_URL && (
                <span className="block text-[9px] text-emerald-400/85">
                  Using built-in Vercel Python API ({DEFAULT_OTC_WEBHOOK_URL})
                </span>
              )}
            </label>

            <label className="block space-y-1">
              <span className="flex items-center gap-1 text-[10px] font-semibold text-zinc-300">
                <KeyRound className="h-3 w-3 text-red-400" />
                Secret Auth Key <span className="text-zinc-500 font-normal">(x-api-key, optional)</span>
              </span>
              <input
                type="password"
                value={secretKey}
                onChange={(e) => onChangeSecretKey(e.target.value)}
                placeholder="Optional backend API secret"
                autoComplete="off"
                className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-[11px] text-zinc-100 placeholder:text-zinc-600 focus:border-red-500/70 focus:outline-none font-mono"
              />
              <span className="block text-[9px] text-zinc-500">
                Stored in memory only for safety.
              </span>
            </label>
          </div>

          {/* Demo Amount & Trade Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="space-y-1">
              <span className="block text-[10px] font-semibold text-zinc-300">
                Default Demo Trade Amount ($)
              </span>
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-1">
                  {OTC_WEBHOOK_AMOUNT_PRESETS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => onChangeSettings({ ...settings, amount: amt })}
                      className={`px-2 py-1 rounded text-[10px] font-mono font-bold border transition-colors cursor-pointer ${
                        settings.amount === amt
                          ? 'border-red-500 bg-red-900/50 text-red-100'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                      }`}
                    >
                      ${amt}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  step={1}
                  value={settings.amount}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  aria-label="Default Demo Trade Amount ($)"
                  className="w-20 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] font-mono text-zinc-100 focus:border-red-500/70 focus:outline-none"
                />
              </div>
            </div>

            <label className="block space-y-1">
              <span className="block text-[10px] font-semibold text-zinc-300">
                Trade Duration
              </span>
              <select
                value={settings.duration}
                onChange={(e) => handleDurationChange(e.target.value)}
                className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-[11px] font-mono text-zinc-100 focus:border-red-500/70 focus:outline-none"
              >
                {OTC_WEBHOOK_DURATIONS.map((dur) => (
                  <option key={dur} value={dur}>
                    {dur}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Test Connection */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => void handleTestConnection()}
              disabled={pingState.kind === 'testing'}
              className="inline-flex items-center gap-1.5 rounded border border-red-600/70 bg-red-950/60 hover:bg-red-900/60 disabled:opacity-60 px-2.5 py-1.5 text-[10px] font-bold text-red-100 transition-colors cursor-pointer"
            >
              {pingState.kind === 'testing' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Send className="h-3 w-3" />
              )}
              Test Connection
            </button>

            {pingState.kind === 'connected' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Connected — {pingState.detail}
              </span>
            )}
            {pingState.kind === 'failed' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-400">
                <XCircle className="h-3.5 w-3.5" />
                Failed: {pingState.detail}
              </span>
            )}
          </div>

          {/* Compact Live Webhook Status Log (Last 5 entries) */}
          <div className="rounded border border-zinc-800/90 bg-zinc-950/90 overflow-hidden">
            <div className="flex items-center justify-between px-2.5 py-1 border-b border-zinc-800/80 bg-zinc-900/60">
              <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-300">
                Live Webhook Status Log (Last 5)
              </span>
              <span className="text-[9px] font-mono text-zinc-500">
                {logs.length}/5
              </span>
            </div>
            {logs.length === 0 ? (
              <div className="px-2.5 py-2 text-[10px] text-zinc-500 font-mono">
                No webhook requests sent yet.
              </div>
            ) : (
              <ul className="divide-y divide-zinc-800/70">
                {logs.slice(0, 5).map((entry) => {
                  const statusTone =
                    entry.status === 'Error'
                      ? 'text-red-400 border-red-800/60 bg-red-950/40'
                      : entry.status === 'Demo Triggered'
                        ? 'text-emerald-300 border-emerald-700/50 bg-emerald-950/40'
                        : 'text-sky-300 border-sky-700/50 bg-sky-950/40';
                  return (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[10px] font-mono"
                      title={entry.detail}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold shrink-0 ${statusTone}`}>
                          {entry.status}
                        </span>
                        <span className="text-zinc-200 truncate">{entry.pair}</span>
                        <span
                          className={`text-[9px] font-bold shrink-0 ${
                            entry.action === 'CALL'
                              ? 'text-emerald-400'
                              : entry.action === 'PUT'
                                ? 'text-red-400'
                                : 'text-zinc-400'
                          }`}
                        >
                          {entry.action}
                        </span>
                      </div>
                      <span className="text-[9px] text-zinc-500 shrink-0">{entry.time}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
