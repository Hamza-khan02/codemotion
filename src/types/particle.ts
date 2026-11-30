/**
 * Pixel data model.
 *
 * Each "particle" is one square pixel of the reconstruction: it owns one cell
 * of the sampling grid and carries that cell's averaged image colour. The
 * engine stores pixels as a struct-of-arrays (typed arrays) for cache-friendly
 * iteration; `Particle` is the per-pixel view used by tooling and inspection.
 */

export const ParticleState = {
  Hidden: 0,
  Active: 1,
  Frozen: 2,
  Exploding: 3,
} as const;
export type ParticleStateValue = (typeof ParticleState)[keyof typeof ParticleState];

export interface Particle {
  index: number;
  /** Current position (canvas CSS pixels, square centre). */
  x: number;
  y: number;
  /** Home position: the centre of this pixel's grid cell. */
  targetX: number;
  targetY: number;
  velocityX: number;
  velocityY: number;
  size: number;
  /** Displayed colour (after brightness / contrast / colour mode). */
  color: { r: number; g: number; b: number };
  opacity: number;
  brightness: number;
  /** Depth 0 (far) .. 1 (near) — used for optional parallax. */
  depth: number;
  lifeState: ParticleStateValue;
  interacting: boolean;
}

export interface ParticleStore {
  count: number;
  capacity: number;
  /** Render position. */
  x: Float32Array;
  y: Float32Array;
  /** Kinematic base position (director output, before interaction offset). */
  bx: Float32Array;
  by: Float32Array;
  /** Home position (grid cell centre). */
  tx: Float32Array;
  ty: Float32Array;
  /** Scatter position used by the appearance and assembly stages. */
  sx: Float32Array;
  sy: Float32Array;
  /** Interaction displacement and its velocity. */
  ox: Float32Array;
  oy: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  /** Disintegration direction * magnitude. */
  ex: Float32Array;
  ey: Float32Array;
  /** Rendered size and base size (square edge, CSS px). */
  size: Float32Array;
  baseSize: Float32Array;
  /** Rendered alpha and base alpha. */
  alpha: Float32Array;
  baseAlpha: Float32Array;
  bright: Float32Array;
  z: Float32Array;
  /** Per-pixel stagger 0..1 and a random seed 0..1. */
  delay: Float32Array;
  seed: Float32Array;
  /** Displayed colour (what the renderer draws). */
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
  state: Uint8Array;
  /** 1 while being affected by an interaction this frame. */
  touched: Uint8Array;
}

/** Output of the image sampler: one entry per non-empty grid cell. */
export interface ParticleTargets {
  count: number;
  /** Cell centres (CSS px). */
  x: Float32Array;
  y: Float32Array;
  /** Averaged source colour of each cell. */
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
  /** Averaged source alpha of each cell (255 = opaque). */
  a: Uint8Array;
  /** Luminance 0..1 of each cell. */
  bright: Float32Array;
  /** Column / row of each pixel inside the sampled grid. */
  col: Int32Array;
  row: Int32Array;
  /** Maps `row * cols + col` → pixel index, or -1 for an empty cell. */
  cellIndex: Int32Array;
  cols: number;
  rows: number;
  /** Canvas position of the grid's top-left corner (CSS px). */
  gridX: number;
  gridY: number;
  /** Image placement inside the canvas (CSS px). */
  bounds: { x: number; y: number; width: number; height: number };
  /** Grid pitch in CSS px (may exceed the requested value to respect the cap). */
  spacing: number;
  sourceWidth: number;
  sourceHeight: number;
}

export function createParticleStore(capacity: number): ParticleStore {
  const f = () => new Float32Array(capacity);
  const u = () => new Uint8Array(capacity);
  return {
    count: 0,
    capacity,
    x: f(), y: f(),
    bx: f(), by: f(),
    tx: f(), ty: f(),
    sx: f(), sy: f(),
    ox: f(), oy: f(),
    vx: f(), vy: f(),
    ex: f(), ey: f(),
    size: f(), baseSize: f(),
    alpha: f(), baseAlpha: f(),
    bright: f(), z: f(),
    delay: f(), seed: f(),
    r: u(), g: u(), b: u(),
    state: u(), touched: u(),
  };
}

export function readParticle(store: ParticleStore, i: number): Particle {
  return {
    index: i,
    x: store.x[i], y: store.y[i],
    targetX: store.tx[i], targetY: store.ty[i],
    velocityX: store.vx[i], velocityY: store.vy[i],
    size: store.size[i],
    color: { r: store.r[i], g: store.g[i], b: store.b[i] },
    opacity: store.alpha[i],
    brightness: store.bright[i],
    depth: store.z[i],
    lifeState: store.state[i] as ParticleStateValue,
    interacting: store.touched[i] === 1,
  };
}
