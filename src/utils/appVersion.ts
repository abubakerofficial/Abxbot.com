export type UpdateScope = 'OTC' | 'FOREX' | 'BOTH';
export type LicenseScope = 'ALL' | 'OTC' | 'FOREX';

/**
 * Single source of truth for the displayed app version and update scope.
 * Bump APP_VERSION on every single update (even small fixes) so users and admin
 * can immediately confirm the new build is live on mobile and desktop.
 */
export const APP_VERSION = 'v0.5.14';
export const APP_UPDATE_SCOPE: UpdateScope = 'BOTH';
export const APP_UPDATE_NOTE_EN =
  'Added the Dual-AI Trading Desk pairing Primary Trading Brain with DeepSeek in parallel on the server for live cross-confirmation, entry zones, target pips, SL/TP, and honest disagreement holds. Add DEEPSEEK_API_KEY in Settings > Secrets to activate DeepSeek.';
export const APP_UPDATE_NOTE_UR =
  'نیا ڈوئل AI ٹریڈنگ ڈیسک شامل کر دیا گیا ہے جو سرور پر Primary Brain اور DeepSeek کو بیک وقت چلا کر دوہری کنفرمیشن، انٹری زون، ٹارگٹ پپس اور SL/TP دیتا ہے۔ DeepSeek فعال کرنے کے لیے Settings > Secrets میں DEEPSEEK_API_KEY شامل کریں۔';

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
