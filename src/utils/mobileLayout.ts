export const STORAGE_PC_WINDOW_V2_KEY = 'ab_bot_pc_window_v2';

export interface DeviceEnvInfo {
  screenWidth?: number;
  screenHeight?: number;
  userAgent?: string;
  isCoarsePointer?: boolean;
  maxTouchPoints?: number;
}

/**
 * Detects an actual mobile phone (e.g. Infinix Note 9 Pro, Android phone, iPhone)
 * EVEN IF the mobile browser has "Desktop site" enabled (reporting ~980px width / desktop UA).
 */
export function detectRealPhoneDevice(env: DeviceEnvInfo): boolean {
  const ua = env.userAgent ?? '';
  if (/Android.*Mobile|iPhone|iPod|Infinix|Tecno|Itel|Redmi|POCO|SM-[A-Z]\d+/i.test(ua)) {
    return true;
  }
  const sw = env.screenWidth;
  const sh = env.screenHeight;
  const hasValidScreen =
    typeof sw === 'number' && Number.isFinite(sw) && sw > 0 &&
    typeof sh === 'number' && Number.isFinite(sh) && sh > 0;
  const minDim = hasValidScreen ? Math.min(sw, sh) : Infinity;
  const hasTouch = env.isCoarsePointer === true || (env.maxTouchPoints ?? 0) > 0;
  if (minDim <= 560 && hasTouch) return true;
  if (minDim <= 480) return true;
  return false;
}

/**
 * Computes a zoom scale factor ONLY when a real phone browser forces a wide
 * desktop-like layout viewport (e.g. 980px "Desktop site" mode on a 360px Infinix screen).
 * Returns 1 on normal mobile viewports (<= 540px) and on all desktop/laptop browsers.
 */
export function computeMobileViewportZoom(
  viewportWidth?: number,
  screenWidth?: number,
  screenHeight?: number,
  isPhone?: boolean
): number {
  if (!isPhone) return 1;
  if (typeof viewportWidth !== 'number' || !Number.isFinite(viewportWidth) || viewportWidth <= 540) {
    return 1;
  }
  const hasScreen =
    typeof screenWidth === 'number' && Number.isFinite(screenWidth) && screenWidth > 0 &&
    typeof screenHeight === 'number' && Number.isFinite(screenHeight) && screenHeight > 0;
  const minDim = hasScreen ? Math.min(screenWidth, screenHeight) : 390;
  const targetWidth = Math.max(360, Math.min(430, minDim));
  const rawZoom = viewportWidth / targetWidth;
  return Math.max(1, Math.min(2.75, Math.round(rawZoom * 100) / 100));
}

/**
 * Computes the default PC Window mode for a device.
 * - Real mobile phones ALWAYS stay OFF (desktop mode is strictly for desktop/laptop).
 * - Desktop / wide non-touch screens (>= 1024px) default to ON.
 * - An explicit v2 user toggle only applies on non-phone devices.
 */
export function resolveInitialPcWindowMode(
  savedV2Value: string | null,
  viewportWidth?: number,
  isCoarsePointer?: boolean,
  isRealPhone?: boolean
): boolean {
  if (isRealPhone === true) return false;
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
