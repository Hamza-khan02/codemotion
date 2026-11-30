export type DensityPreset = 'low' | 'medium' | 'high' | 'ultra' | 'custom';
/** original = sampled colours, grayscale = luminance, palette = luminance mapped through a palette. */
export type ColorMode = 'original' | 'grayscale' | 'palette';
export type PaletteId = 'cyber' | 'synthwave' | 'sepia' | 'matrix' | 'thermal' | 'custom';
export type SpeedPreset = 'slow' | 'normal' | 'fast' | 'custom';
export type ParticleShape = 'square' | 'circle';
export type SpawnPattern = 'random' | 'edges' | 'center' | 'bottom';
export type InteractionMode = 'repel' | 'attract' | 'lens' | 'explode' | 'freeze' | 'restore';
export type ImageFit = 'contain' | 'cover';
export type EngineMode = 'cinematic' | 'playground';
export type CodeLanguage = 'python' | 'javascript' | 'typescript' | 'html';

export interface ParticleEffects {
  glow: boolean;
  /** Soft focus. */
  blur: boolean;
  /** Motion trails while pixels travel. */
  trail: boolean;
  /** Occasional twinkle on random pixels. */
  sparkle: boolean;
  /** Gentle drift of every pixel around its home. */
  noise: boolean;
  wave: boolean;
  /** Radial burst instead of a dust sweep when disintegrating. */
  explosion: boolean;
}

/**
 * Pixel reconstruction settings. (The interface keeps its historical name.)
 * Every rendered square takes its colour from the corresponding cell of the
 * source image; these settings only control sampling and presentation.
 */
export interface ParticleSettings {
  density: DensityPreset;
  /** Grid pitch (sampling interval) in CSS px when density is custom. */
  customSpacing: number;
  /** Square edge as a fraction of the grid pitch — 1 means tiles touch. */
  pixelSize: number;
  /** Gap between neighbouring pixels in CSS px. */
  pixelGap: number;
  shape: ParticleShape;
  colorMode: ColorMode;
  palette: PaletteId;
  /** Shadows, midtones, highlights for the custom palette. */
  customPalette: [string, string, string];
  /** -1 .. 1, 0 = unchanged. */
  brightness: number;
  /** -1 .. 1, 0 = unchanged. */
  contrast: number;
  /** -1 .. 1, 0 = unchanged, -1 = grayscale. */
  saturation: number;
  effects: ParticleEffects;
  glowStrength: number;      // 0..1
  trailLength: number;       // 0..1
  noiseAmount: number;       // 0..1
  speed: SpeedPreset;
  customSpeed: number;       // multiplier
  /** Cells darker than this (0..1) are left empty. 0 keeps every pixel. */
  brightnessThreshold: number;
  /** Cells more transparent than this (0..1) are left empty. */
  alphaThreshold: number;
  /** Halftone: square size follows brightness. */
  sizeByBrightness: boolean;
  /** Bright pixels sit "closer" and parallax with the pointer. */
  depth: boolean;
  /** Hard cap for the number of pixels (device-dependent default). */
  maxParticles: number;
}

export interface CinematicSettings {
  initDuration: number;
  appearDuration: number;
  formationDuration: number;
  holdDuration: number;
  disintegrationDuration: number;
  /** Cross-fade length for overlays between stages, seconds. */
  transitionDuration: number;
  loop: boolean;
  spawnPattern: SpawnPattern;
  initMessage: string;
  finalMessage: string;
  showMessages: boolean;
  showCodeOverlay: boolean;
}

export interface ImageSettings {
  scale: number;    // 0.25 .. 3
  offsetX: number;  // -1 .. 1 (fraction of canvas width)
  offsetY: number;  // -1 .. 1
  fit: ImageFit;
  /** Canvas background colour (also used for exports and recordings). */
  background: string;
}

export interface InteractionSettings {
  mode: InteractionMode;
  radius: number;    // CSS px
  strength: number;  // 0..1
  pointerTrail: boolean;
  /** Moving the pointer nudges the pixels it passes over. */
  hoverPush: boolean;
  /** Show the source colour and coordinates of the pixel under the pointer. */
  inspector: boolean;
}

export interface AudioSettings {
  enabled: boolean;
  muted: boolean;
  volume: number; // 0..1
  formation: boolean;
  typing: boolean;
  explosion: boolean;
  completion: boolean;
  ambient: boolean;
}

export interface CodeVisualizerSettings {
  language: CodeLanguage;
  typingSpeed: number; // characters per second
  /** Type the code in sync with the timeline (off = show it all at once). */
  autoStart: boolean;
}

export interface ProjectSettings {
  particles: ParticleSettings;
  cinematic: CinematicSettings;
  image: ImageSettings;
  interaction: InteractionSettings;
  audio: AudioSettings;
  code: CodeVisualizerSettings;
  mode: EngineMode;
}

export const SETTINGS_VERSION = 2;

export interface ExportConfig {
  /** Output scale relative to the canvas CSS size. */
  scale: number;
  background: 'transparent' | 'solid';
  backgroundColor: string;
  includeGlow: boolean;
}

export interface RecordingConfig {
  mimeType: string;
  fps: number;
  videoBitsPerSecond: number;
}

export type RecordingStatus = 'idle' | 'recording' | 'stopping' | 'unsupported' | 'error';
