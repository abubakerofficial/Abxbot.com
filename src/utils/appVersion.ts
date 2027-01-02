export type UpdateScope = 'OTC' | 'FOREX' | 'BOTH';
export type LicenseScope = 'ALL' | 'OTC' | 'FOREX';

/**
 * Single source of truth for the displayed app version and update scope.
 * Bump APP_VERSION on every single update (even small fixes) so users and admin
 * can immediately confirm the new build is live on mobile and desktop.
 */
export const APP_VERSION = 'v0.5.24';
export const APP_UPDATE_SCOPE: UpdateScope = 'BOTH';
export const APP_UPDATE_NOTE_EN =
  'Removed DeepSeek completely so the desk runs strictly on Google Gemini (GEMINI_API_KEY) + 43 trading books + indicators + LEGACY_BACKUP experience, and relaxed the over-strict generic chart backtest veto (8+ samples, <38% OTC / <36% FX) so clean high-score setups fire properly.';
export const APP_UPDATE_NOTE_UR =
  'DeepSeek مکمل ختم کر دیا گیا؛ اب بوٹ صرف Google Gemini API کی + 43 کتابوں + انڈیکیٹرز + LEGACY_BACKUP تجربے پر چلے گا۔ ساتھ ہی حد سے زیادہ سخت جنرک بیک ٹیسٹ ویٹو ہلکا کر دیا گیا ہے تاکہ صاف اور مضبوط سیٹ اپ ٹریڈز ضائع نہ ہوں۔';

export function normalizeUpdateScope(raw: unknown): UpdateScope {
  const upper = String(raw ?? '').trim().toUpperCase();
  if (upper === 'OTC') return 'OTC';
  if (upper === 'FOREX') return 'FOREX';
  return 'BOTH';
}

/**
 * Determines whether a published update should be delivered/announced to a user
 * holding a given license key scope.
 * - BOTH updates go to ALL, OTC, and FOREX key holders.
 * - OTC updates go to ALL and OTC key holders only.
 * - FOREX updates go to ALL and FOREX key holders only.
 */
export function doesUpdateApplyToKeyScope(
  updateScope: UpdateScope | undefined,
  licensedScope: LicenseScope | undefined
): boolean {
  const uScope = updateScope ?? 'BOTH';
  const kScope = licensedScope ?? 'ALL';
  if (uScope === 'BOTH' || kScope === 'ALL') return true;
  return uScope === kScope;
}

export function formatUpdateScopeLabel(
  updateScope: UpdateScope | undefined,
  lang: 'en' | 'ur'
): string {
  const scope = updateScope ?? 'BOTH';
  if (scope === 'OTC') return lang === 'ur' ? 'او ٹی سی اپ ڈیٹ' : 'OTC UPDATE';
  if (scope === 'FOREX') return lang === 'ur' ? 'فوریکس اپ ڈیٹ' : 'FOREX UPDATE';
  return lang === 'ur' ? 'او ٹی سی + فوریکس اپ ڈیٹ' : 'OTC + FOREX UPDATE';
}
