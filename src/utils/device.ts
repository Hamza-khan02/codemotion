export interface DeviceProfile {
  tier: 'low' | 'mid' | 'high';
  isMobile: boolean;
  isTouch: boolean;
  reducedMotion: boolean;
  maxParticles: number;
  maxPixelRatio: number;
  /** Pixel budget for the internal particle buffer. */
  pixelBudget: number;
  supportsCanvasFilter: boolean;
  supportsMediaRecorder: boolean;
  supportsCaptureStream: boolean;
}

let cached: DeviceProfile | null = null;

export function getDeviceProfile(): DeviceProfile {
  if (cached) return cached;
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  const ua = nav?.userAgent ?? '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (nav?.maxTouchPoints ?? 0) > 1 && window.innerWidth < 900;
  const isTouch = (nav?.maxTouchPoints ?? 0) > 0 || 'ontouchstart' in window;
  const cores = nav?.hardwareConcurrency ?? 4;
  const memory = (nav as unknown as { deviceMemory?: number } | null)?.deviceMemory ?? 4;
  const reducedMotion =
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;

  let tier: DeviceProfile['tier'] = 'mid';
  if (isMobile || cores <= 2 || memory <= 2) tier = 'low';
  else if (cores >= 8 && memory >= 8) tier = 'high';

  const maxParticles = tier === 'high' ? 140000 : tier === 'mid' ? 80000 : 30000;
  const pixelBudget = tier === 'high' ? 3_200_000 : tier === 'mid' ? 2_400_000 : 1_200_000;
  const maxPixelRatio = tier === 'low' ? 1.5 : 2;

  let supportsCanvasFilter = false;
  try {
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    supportsCanvasFilter = !!ctx && 'filter' in ctx;
  } catch {
    supportsCanvasFilter = false;
  }

  const supportsMediaRecorder = typeof MediaRecorder !== 'undefined';
  const supportsCaptureStream =
    typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;

  cached = {
    tier,
    isMobile,
    isTouch,
    reducedMotion,
    maxParticles,
    maxPixelRatio,
    pixelBudget,
    supportsCanvasFilter,
    supportsMediaRecorder,
    supportsCaptureStream,
  };
  return cached;
}

export function pickRecordingMimeType(withAudio = false): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = withAudio
    ? [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4;codecs=avc1,mp4a',
        'video/mp4',
      ]
    : [
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
        'video/mp4;codecs=avc1',
        'video/mp4',
      ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c)) return c;
    } catch {
      /* ignore */
    }
  }
  return null;
}

export function extensionForMime(mime: string): string {
  return mime.includes('mp4') ? 'mp4' : 'webm';
}
