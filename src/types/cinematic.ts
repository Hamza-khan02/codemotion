export type StageId = 'init' | 'appear' | 'form' | 'reveal' | 'disintegrate';

export interface StageInfo {
  id: StageId;
  label: string;
  start: number;
  duration: number;
}

export interface DirectorStatus {
  time: number;
  total: number;
  stage: StageId;
  stageProgress: number;
  playing: boolean;
  speed: number;
  loop: boolean;
  finished: boolean;
}

export interface GridInfo {
  cols: number;
  rows: number;
  /** Grid pitch in CSS px. */
  pitch: number;
}

export interface EngineStatus {
  fps: number;
  particleCount: number;
  director: DirectorStatus;
  hasImage: boolean;
  grid: GridInfo | null;
}

/** The pixel under the pointer, for the pixel inspector. */
export interface PixelInfo {
  index: number;
  col: number;
  row: number;
  /** Canvas position of the square centre (CSS px). */
  x: number;
  y: number;
  /** Matching coordinate in the original image (source pixels). */
  sourceX: number;
  sourceY: number;
  /** Averaged source colour of the cell. */
  source: [number, number, number];
  /** Colour as displayed after adjustments. */
  display: [number, number, number];
}

export const STAGE_ORDER: StageId[] = ['init', 'appear', 'form', 'reveal', 'disintegrate'];

export const STAGE_LABELS: Record<StageId, string> = {
  init: 'Initialization',
  appear: 'Pixel Scatter',
  form: 'Reconstruction',
  reveal: 'Final Reveal',
  disintegrate: 'Disintegration',
};

export const STAGE_HINTS: Record<StageId, string> = {
  init: 'The image is read pixel by pixel with getImageData().',
  appear: 'Every sampled pixel appears at a scattered position.',
  form: 'Pixels travel home and rebuild the photograph.',
  reveal: 'The reconstruction holds — every square is a real image cell.',
  disintegrate: 'Pixels break apart, then return for the next cycle.',
};
