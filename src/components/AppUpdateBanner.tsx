import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Language } from '../types/trading';
import {
  doesUpdateApplyToKeyScope,
  formatUpdateScopeLabel,
  type LicenseScope,
} from '../utils/appVersion';
import {
  applyPendingUpdateNow,
  getAutoUpdateState,
  subscribeAutoUpdate,
  type AutoUpdateState,
} from '../utils/autoUpdate';

interface AppUpdateBannerProps {
  lang: Language;
  licensedScope?: LicenseScope;
}

export const AppUpdateBanner: React.FC<AppUpdateBannerProps> = ({
  lang,
  licensedScope = 'ALL',
}) => {
  const [updateState, setUpdateState] = useState<AutoUpdateState>(() => getAutoUpdateState());

  useEffect(() => {
    return subscribeAutoUpdate(setUpdateState);
  }, []);

  if (updateState.status === 'idle') return null;
  if (!doesUpdateApplyToKeyScope(updateState.updateScope, licensedScope)) return null;

  const isUpdating = updateState.status === 'updating';
  const scopeLabel = formatUpdateScopeLabel(updateState.updateScope, lang);
  const noteText = lang === 'ur' ? updateState.noteUr : updateState.noteEn;

  return (
    <div
      data-testid="app-update-banner"
      role="status"
      aria-live="polite"
      dir={lang === 'ur' ? 'rtl' : 'ltr'}
      className="bg-[#071822]/95 border-b border-[#00e5ff]/55 px-3 sm:px-6 py-2 flex flex-wrap items-center justify-center gap-2 text-xs text-[#e6f4f9] shadow-[0_0_24px_rgba(0,229,255,0.18)]"
    >
      <RefreshCw
        className={`w-3.5 h-3.5 text-[#00e5ff] shrink-0 ${isUpdating ? 'animate-spin' : ''}`}
      />
      <span className="px-1.5 py-0.5 rounded-[3px] bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 font-mono text-[10px] font-bold">
        {updateState.remoteVersion ? `${updateState.remoteVersion} · ` : ''}
        {scopeLabel}
      </span>
      <span className={`font-semibold text-center ${lang === 'ur' ? 'urdu-text' : ''}`}>
        {isUpdating
          ? lang === 'ur'
            ? 'نیا ورژن آ گیا ہے — ایپ خود بخود اپ ڈیٹ ہو رہی ہے...'
            : 'New version live — updating AB Bot automatically...'
          : noteText
            ? noteText
            : lang === 'ur'
              ? 'نئی اپ ڈیٹ تیار ہے — ٹریڈ مکمل ہوتے ہی خود بخود ریفریش ہوگی'
              : 'New update ready — refreshes automatically after your active trade'}
      </span>
      {!isUpdating && (
        <button
          type="button"
          data-testid="app-update-now-btn"
          onClick={() => void applyPendingUpdateNow(updateState.remoteBuildId)}
          className="cyber-btn-cyan px-3 py-1 rounded-[4px] font-mono text-[11px] font-bold cursor-pointer whitespace-nowrap"
        >
          {lang === 'ur' ? 'ابھی اپ ڈیٹ کریں' : 'UPDATE NOW'}
        </button>
      )}
    </div>
  );
};

