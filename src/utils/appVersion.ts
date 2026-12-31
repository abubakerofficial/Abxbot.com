export type UpdateScope = 'OTC' | 'FOREX' | 'BOTH';
export type LicenseScope = 'ALL' | 'OTC' | 'FOREX';

/**
 * Single source of truth for the displayed app version and update scope.
 * Bump APP_VERSION on every single update (even small fixes) so users and admin
 * can immediately confirm the new build is live on mobile and desktop.
 */
export const APP_VERSION = 'v0.5.13';
export const APP_UPDATE_SCOPE: UpdateScope = 'BOTH';
export const APP_UPDATE_NOTE_EN =
  'Synced the 150-analyst council strictly with primary engine safety blocks (traps, flat feeds, chop, closed markets) so it never shouts BUY on a bull trap, and stopped council slope infighting from delaying valid Gold, Forex, BTC, and ETH signals.';
export const APP_UPDATE_NOTE_UR =
  '150 اینالسٹ کونسل کو مین انجن کے ساتھ مکمل سنک کر دیا گیا ہے تاکہ ٹریپ یا فریز فیڈ پر کبھی غلط BUY/SELL نہ آئے، اور گولڈ، فوریکس، BTC و ETH کے تیز کنفرم سگنلز کو کونسل کی آپسی لڑائی سے روکنا ختم کیا گیا۔';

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
