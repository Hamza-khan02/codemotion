import type {
  AudioSettings,
  CinematicSettings,
  CodeVisualizerSettings,
  DensityPreset,
  ImageSettings,
  InteractionSettings,
  ParticleSettings,
  ProjectSettings,
  SpeedPreset,
} from '../types';
import { getDeviceProfile } from '../utils/device';

/** Grid pitch (CSS px between pixel centres) for each density preset. */
export const DENSITY_SPACING: Record<Exclude<DensityPreset, 'custom'>, number> = {
  low: 10,
  medium: 5,
  high: 3,
  ultra: 2,
};

export const MIN_SPACING = 1.5;
export const MAX_SPACING = 32;
export const MAX_PIXELS_LIMIT = 260_000;

export const SPEED_MULTIPLIER: Record<Exclude<SpeedPreset, 'custom'>, number> = {
  slow: 0.6,
  normal: 1,
  fast: 1.7,
};

export const DEFAULT_BACKGROUND = '#07080c';

export function spacingFor(settings: ParticleSettings): number {
  return settings.density === 'custom'
    ? Math.max(MIN_SPACING, Math.min(MAX_SPACING, settings.customSpacing))
    : DENSITY_SPACING[settings.density];
}

/** The density preset matching a pitch, if any. */
export function presetForSpacing(spacing: number): Exclude<DensityPreset, 'custom'> | null {
  for (const key of Object.keys(DENSITY_SPACING) as Exclude<DensityPreset, 'custom'>[]) {
    if (Math.abs(DENSITY_SPACING[key] - spacing) < 0.05) return key;
  }
  return null;
}

/** Rendered square edge for a given grid pitch, in CSS px. */
export function pixelEdge(settings: ParticleSettings, pitch: number): number {
  return Math.max(0.35, pitch * settings.pixelSize - settings.pixelGap);
}

export function speedFor(settings: ParticleSettings): number {
  return settings.speed === 'custom'
    ? Math.max(0.1, Math.min(4, settings.customSpeed))
    : SPEED_MULTIPLIER[settings.speed];
}

export function defaultParticleSettings(): ParticleSettings {
  const device = getDeviceProfile();
  return {
    density: device.tier === 'low' ? 'low' : device.tier === 'high' ? 'high' : 'medium',
    customSpacing: 4,
    pixelSize: 1,
    pixelGap: 0,
    shape: 'square',
    colorMode: 'original',
    palette: 'cyber',
    customPalette: ['#0b1026', '#3b82f6', '#e0fbff'],
    brightness: 0,
    contrast: 0,
    saturation: 0,
    effects: {
      glow: false,
      blur: false,
      trail: true,
      sparkle: false,
      noise: false,
      wave: false,
      explosion: false,
    },
    glowStrength: 0.4,
    trailLength: 0.35,
    noiseAmount: 0.3,
    speed: 'normal',
    customSpeed: 1,
    brightnessThreshold: 0,
    alphaThreshold: 0.1,
    sizeByBrightness: false,
    depth: false,
    maxParticles: device.maxParticles,
  };
}

export function defaultCinematicSettings(): CinematicSettings {
  return {
    initDuration: 2.2,
    appearDuration: 1.6,
    formationDuration: 3.8,
    holdDuration: 5,
    disintegrationDuration: 3,
    transitionDuration: 0.6,
    loop: true,
    spawnPattern: 'random',
    initMessage: 'Reading pixel data…',
    finalMessage: '',
    showMessages: true,
    showCodeOverlay: true,
  };
}

export function defaultImageSettings(): ImageSettings {
  return { scale: 1, offsetX: 0, offsetY: 0, fit: 'contain', background: DEFAULT_BACKGROUND };
}

export function defaultInteractionSettings(): InteractionSettings {
  return {
    mode: 'repel',
    radius: 90,
    strength: 0.55,
    pointerTrail: false,
    hoverPush: true,
    inspector: false,
  };
}

export function defaultAudioSettings(): AudioSettings {
  return {
    enabled: false,
    muted: false,
    volume: 0.6,
    formation: true,
    typing: true,
    explosion: true,
    completion: true,
    ambient: true,
  };
}

export function defaultCodeSettings(): CodeVisualizerSettings {
  return { language: 'typescript', typingSpeed: 45, autoStart: true };
}

export function defaultProjectSettings(): ProjectSettings {
  return {
    particles: defaultParticleSettings(),
    cinematic: defaultCinematicSettings(),
    image: defaultImageSettings(),
    interaction: defaultInteractionSettings(),
    audio: defaultAudioSettings(),
    code: defaultCodeSettings(),
    mode: 'cinematic',
  };
}

/* ------------------------------------------------------------ validation */

const ENUMS = {
  density: ['low', 'medium', 'high', 'ultra', 'custom'],
  colorMode: ['original', 'grayscale', 'palette'],
  palette: ['cyber', 'synthwave', 'sepia', 'matrix', 'thermal', 'custom'],
  speed: ['slow', 'normal', 'fast', 'custom'],
  shape: ['square', 'circle'],
  spawnPattern: ['random', 'edges', 'center', 'bottom'],
  mode: ['repel', 'attract', 'lens', 'explode', 'freeze', 'restore'],
  fit: ['contain', 'cover'],
  language: ['python', 'javascript', 'typescript', 'html'],
} as const;

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

const clampNum = (v: number, min: number, max: number, fallback: number) =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

function pick<T extends string>(value: string, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Clamps numbers and rejects unknown enum values (e.g. from older versions). */
export function sanitizeSettings(s: ProjectSettings): ProjectSettings {
  const d = defaultProjectSettings();
  const p = s.particles;
  const palette = Array.isArray(p.customPalette) && p.customPalette.length === 3 && p.customPalette.every((c) => typeof c === 'string' && HEX.test(c))
    ? (p.customPalette.slice() as [string, string, string])
    : d.particles.customPalette;
  return {
    ...s,
    particles: {
      ...p,
      density: pick(p.density, ENUMS.density, d.particles.density),
      customSpacing: clampNum(p.customSpacing, MIN_SPACING, MAX_SPACING, d.particles.customSpacing),
      pixelSize: clampNum(p.pixelSize, 0.15, 1.8, 1),
      pixelGap: clampNum(p.pixelGap, 0, 8, 0),
      shape: pick(p.shape, ENUMS.shape, 'square'),
      colorMode: pick(p.colorMode, ENUMS.colorMode, 'original'),
      palette: pick(p.palette, ENUMS.palette, 'cyber'),
      customPalette: palette,
      brightness: clampNum(p.brightness, -1, 1, 0),
      contrast: clampNum(p.contrast, -1, 1, 0),
      saturation: clampNum(p.saturation, -1, 1, 0),
      glowStrength: clampNum(p.glowStrength, 0, 1, d.particles.glowStrength),
      trailLength: clampNum(p.trailLength, 0, 1, d.particles.trailLength),
      noiseAmount: clampNum(p.noiseAmount, 0, 1, d.particles.noiseAmount),
      speed: pick(p.speed, ENUMS.speed, 'normal'),
      customSpeed: clampNum(p.customSpeed, 0.1, 4, 1),
      brightnessThreshold: clampNum(p.brightnessThreshold, 0, 0.9, 0),
      alphaThreshold: clampNum(p.alphaThreshold, 0, 1, 0.1),
      maxParticles: Math.round(clampNum(p.maxParticles, 1000, MAX_PIXELS_LIMIT, d.particles.maxParticles)),
    },
    cinematic: {
      ...s.cinematic,
      initDuration: clampNum(s.cinematic.initDuration, 0, 20, 2.2),
      appearDuration: clampNum(s.cinematic.appearDuration, 0.1, 20, 1.6),
      formationDuration: clampNum(s.cinematic.formationDuration, 0.2, 30, 3.8),
      holdDuration: clampNum(s.cinematic.holdDuration, 0.2, 60, 5),
      disintegrationDuration: clampNum(s.cinematic.disintegrationDuration, 0.2, 20, 3),
      transitionDuration: clampNum(s.cinematic.transitionDuration, 0, 3, 0.6),
      spawnPattern: pick(s.cinematic.spawnPattern, ENUMS.spawnPattern, 'random'),
      initMessage: String(s.cinematic.initMessage).slice(0, 120),
      finalMessage: String(s.cinematic.finalMessage).slice(0, 120),
    },
    image: {
      ...s.image,
      scale: clampNum(s.image.scale, 0.25, 3, 1),
      offsetX: clampNum(s.image.offsetX, -1, 1, 0),
      offsetY: clampNum(s.image.offsetY, -1, 1, 0),
      fit: pick(s.image.fit, ENUMS.fit, 'contain'),
      background: HEX.test(s.image.background) ? s.image.background : DEFAULT_BACKGROUND,
    },
    interaction: {
      ...s.interaction,
      mode: pick(s.interaction.mode, ENUMS.mode, 'repel'),
      radius: clampNum(s.interaction.radius, 10, 400, 90),
      strength: clampNum(s.interaction.strength, 0, 1, 0.55),
    },
    audio: { ...s.audio, volume: clampNum(s.audio.volume, 0, 1, 0.6) },
    code: {
      ...s.code,
      language: pick(s.code.language, ENUMS.language, 'typescript'),
      typingSpeed: clampNum(s.code.typingSpeed, 5, 400, 45),
    },
    mode: s.mode === 'playground' ? 'playground' : 'cinematic',
  };
}

/** Deep-merges a possibly partial / outdated settings object onto defaults. */
export function mergeSettings(input: unknown): ProjectSettings {
  const base = defaultProjectSettings();
  if (!input || typeof input !== 'object') return base;
  const src = input as Partial<Record<keyof ProjectSettings, unknown>>;
  const mergeSection = <T extends object>(target: T, value: unknown): T => {
    if (!value || typeof value !== 'object') return target;
    const out = { ...target } as Record<string, unknown>;
    for (const key of Object.keys(target)) {
      const v = (value as Record<string, unknown>)[key];
      const t = (target as Record<string, unknown>)[key];
      if (v === undefined || v === null) continue;
      if (Array.isArray(t)) {
        if (Array.isArray(v)) out[key] = v;
      } else if (t && typeof t === 'object') {
        out[key] = mergeSection(t as object, v);
      } else if (typeof v === typeof t) {
        out[key] = v;
      }
    }
    return out as T;
  };
  return sanitizeSettings({
    particles: mergeSection(base.particles, src.particles),
    cinematic: mergeSection(base.cinematic, src.cinematic),
    image: mergeSection(base.image, src.image),
    interaction: mergeSection(base.interaction, src.interaction),
    audio: mergeSection(base.audio, src.audio),
    code: mergeSection(base.code, src.code),
    mode: src.mode === 'playground' ? 'playground' : 'cinematic',
  });
}
