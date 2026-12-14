export function computeResizedDimensions(
  width: number,
  height: number,
  maxEdge = 1280
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: maxEdge, height: Math.round((maxEdge * 9) / 16) };
  }
  const longest = Math.max(width, height);
  if (longest <= maxEdge) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function extractBase64FromDataUrl(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return '';
  return dataUrl.slice(commaIdx + 1).trim();
}

export function parseSafeJsonText<T>(
  rawText: string,
  httpStatus: number
): { ok: true; data: T } | { ok: false; error: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      ok: false,
      error:
        httpStatus === 413
          ? 'Image was too large for the server. Please try again.'
          : `Empty response from server (HTTP ${httpStatus}).`,
    };
  }
  try {
    const parsed = JSON.parse(trimmed) as T;
    return { ok: true, data: parsed };
  } catch {
    if (httpStatus === 413 || /payload too large|entity\.too\.large/i.test(trimmed)) {
      return {
        ok: false,
        error: 'Image size exceeded server limit. AB Bot auto-compresses images — please retry.',
      };
    }
    if (httpStatus === 401 || httpStatus === 403) {
      return {
        ok: false,
        error:
          'Server authorization or Gemini API key required (HTTP 403). Reload inside AI Studio and attach your Gemini API key in Settings > Secrets.',
      };
    }
    if (httpStatus >= 500) {
      return {
        ok: false,
        error: `Server temporarily unavailable (HTTP ${httpStatus}). Please tap Scan again.`,
      };
    }
    return {
      ok: false,
      error: `Unexpected server response (HTTP ${httpStatus}). Please try again.`,
    };
  }
}

export async function compressImageBlobToJpeg(
  blob: Blob,
  maxEdge = 1280,
  quality = 0.82
): Promise<{ dataUrl: string; base64: string; mimeType: 'image/jpeg' }> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read image format. Try PNG or JPG screenshot.'));
      el.src = objectUrl;
    });

    const target = computeResizedDimensions(img.naturalWidth || img.width, img.naturalHeight || img.height, maxEdge);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image canvas unavailable in this browser.');
    }
    ctx.fillStyle = '#0B0F17';
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.drawImage(img, 0, 0, target.width, target.height);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const base64 = extractBase64FromDataUrl(dataUrl);
    if (!base64) {
      throw new Error('Could not encode image for scanning.');
    }
    return { dataUrl, base64, mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
