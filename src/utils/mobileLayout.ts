export const STORAGE_PC_WINDOW_V2_KEY = 'ab_bot_pc_window_v2';

/**
 * Computes the default PC Window mode for a device.
 * - Desktop / wide non-touch screens (>= 1024px) default to ON (full PC layout).
 * - Mobile phones (e.g. Infinix Note 9 Pro, 360px-412px) and tablets default to OFF
 *   so the app opens in a crisp, readable native mobile layout instead of tiny PC mode.
 * - An explicit user toggle stored under v2 always wins.
 */
export function resolveInitialPcWindowMode(
  savedV2Value: string | null,
  viewportWidth?: number,
  isCoarsePointer?: boolean
): boolean {
  if (savedV2Value === '1') return true;
  if (savedV2Value === '0') return false;
  if (typeof viewportWidth === 'number' && Number.isFinite(viewportWidth)) {
    if (viewportWidth < 1024) return false;
  }
  if (isCoarsePointer === true) return false;
  return true;
}

export function isPhoneViewportWidth(viewportWidth?: number): boolean {
  return typeof viewportWidth === 'number' && Number.isFinite(viewportWidth) && viewportWidth < 640;
}
