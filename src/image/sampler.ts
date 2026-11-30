import type { ImageFit, ParticleTargets } from '../types';

export interface SampleOptions {
  canvasWidth: number;
  canvasHeight: number;
  /** Requested grid pitch in CSS px (distance between pixel centres). */
  spacing: number;
  maxParticles: number;
  /** Cells darker than this (0..1) are left empty. */
  brightnessThreshold: number;
  /** Cells more transparent than this (0..1) are left empty. */
  alphaThreshold: number;
  fit: ImageFit;
  scale: number;
  offsetX: number;
  offsetY: number;
  /** Margin kept free around a `contain` image, as a fraction of the canvas. */
  padding?: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where the image sits on the canvas (aspect ratio always preserved). */
export function computeImageRect(srcW: number, srcH: number, o: SampleOptions): Rect {
  const W = o.canvasWidth;
  const H = o.canvasHeight;
  const pad = o.padding ?? 0.08;
  let r: number;
  if (o.fit === 'cover') {
    r = Math.max(W / srcW, H / srcH);
  } else {
    r = Math.min((W * (1 - pad * 2)) / srcW, (H * (1 - pad * 2)) / srcH);
  }
  const w = srcW * r * o.scale;
  const h = srcH * r * o.scale;
  return {
    x: (W - w) / 2 + o.offsetX * W,
    y: (H - h) / 2 + o.offsetY * H,
    width: w,
    height: h,
  };
}

let scratchA: HTMLCanvasElement | null = null;
let scratchB: HTMLCanvasElement | null = null;

function scratch(which: 'a' | 'b', w: number, h: number): CanvasRenderingContext2D {
  let c = which === 'a' ? scratchA : scratchB;
  if (!c) {
    c = document.createElement('canvas');
    if (which === 'a') scratchA = c;
    else scratchB = c;
  }
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

/**
 * Draws a source region into a `dw × dh` grid so that every output pixel is
 * the average colour of its cell. Large reductions are done in halving steps
 * so pixels are averaged instead of skipped (which would alias).
 */
function drawCells(
  src: CanvasImageSource,
  sx: number, sy: number, sw: number, sh: number,
  dw: number, dh: number,
): CanvasRenderingContext2D {
  let current: CanvasImageSource = src;
  let cx = sx, cy = sy, cw = sw, ch = sh;
  let flip = true;
  while (cw / 2 >= dw && ch / 2 >= dh) {
    const nw = Math.max(dw, Math.round(cw / 2));
    const nh = Math.max(dh, Math.round(ch / 2));
    const ctx = scratch(flip ? 'a' : 'b', nw, nh);
    ctx.drawImage(current, cx, cy, cw, ch, 0, 0, nw, nh);
    current = ctx.canvas;
    cx = 0; cy = 0; cw = nw; ch = nh;
    flip = !flip;
  }
  const out = scratch(flip ? 'a' : 'b', dw, dh);
  out.drawImage(current, cx, cy, cw, ch, 0, 0, dw, dh);
  return out;
}

function emptyTargets(rect: Rect, spacing: number, srcW: number, srcH: number): ParticleTargets {
  return {
    count: 0,
    x: new Float32Array(0), y: new Float32Array(0),
    r: new Uint8Array(0), g: new Uint8Array(0), b: new Uint8Array(0), a: new Uint8Array(0),
    bright: new Float32Array(0),
    col: new Int32Array(0), row: new Int32Array(0),
    cellIndex: new Int32Array(0),
    cols: 0, rows: 0, gridX: rect.x, gridY: rect.y,
    bounds: { ...rect },
    spacing,
    sourceWidth: srcW,
    sourceHeight: srcH,
  };
}

/**
 * Reconstructs the image as a grid of square pixels.
 *
 * The image is laid out on the canvas (aspect ratio preserved), covered by a
 * uniform square grid, and every grid cell becomes one pixel whose colour is
 * the average of the image area it covers — read with getImageData(). Higher
 * density = smaller cells = more detail. If the requested density would exceed
 * `maxParticles`, the pitch grows until the grid fits.
 */
export function sampleImage(source: CanvasImageSource, srcW: number, srcH: number, o: SampleOptions): ParticleTargets {
  const rect = computeImageRect(srcW, srcH, o);
  const W = o.canvasWidth;
  const H = o.canvasHeight;
  let pitch = Math.max(1, o.spacing);
  if (rect.width < 1 || rect.height < 1 || o.maxParticles <= 0) return emptyTargets(rect, pitch, srcW, srcH);

  const visW = Math.max(0, Math.min(W, rect.x + rect.width) - Math.max(0, rect.x));
  const visH = Math.max(0, Math.min(H, rect.y + rect.height) - Math.max(0, rect.y));
  if (visW < 1 || visH < 1) return emptyTargets(rect, pitch, srcW, srcH);
  const estimate = (visW / pitch) * (visH / pitch);
  if (estimate > o.maxParticles) pitch *= Math.sqrt(estimate / o.maxParticles);

  let c0 = 0, c1 = 0, r0 = 0, r1 = 0, gx = 0, gy = 0;
  for (let attempt = 0; attempt < 8; attempt++) {
    // Whole cells across the image, centred so any remainder is split evenly.
    const nC = Math.max(1, Math.floor(rect.width / pitch + 1e-6));
    const nR = Math.max(1, Math.floor(rect.height / pitch + 1e-6));
    gx = rect.x + (rect.width - nC * pitch) / 2;
    gy = rect.y + (rect.height - nR * pitch) / 2;
    // Keep only cells that are fully on the canvas.
    c0 = Math.max(0, Math.ceil(-gx / pitch - 1e-6));
    c1 = Math.min(nC, Math.floor((W - gx) / pitch + 1e-6));
    r0 = Math.max(0, Math.ceil(-gy / pitch - 1e-6));
    r1 = Math.min(nR, Math.floor((H - gy) / pitch + 1e-6));
    if ((c1 - c0) * (r1 - r0) <= o.maxParticles) break;
    pitch *= 1.03;
  }
  const cols = c1 - c0;
  const rows = r1 - r0;
  if (cols <= 0 || rows <= 0) return emptyTargets(rect, pitch, srcW, srcH);

  // Source region covered by the visible cells.
  const kx = srcW / rect.width;
  const ky = srcH / rect.height;
  const sx = (gx + c0 * pitch - rect.x) * kx;
  const sy = (gy + r0 * pitch - rect.y) * ky;
  const sw = cols * pitch * kx;
  const sh = rows * pitch * ky;
  const ctx = drawCells(source, sx, sy, sw, sh, cols, rows);
  const data = ctx.getImageData(0, 0, cols, rows).data;

  const total = cols * rows;
  const x = new Float32Array(total);
  const y = new Float32Array(total);
  const r = new Uint8Array(total);
  const g = new Uint8Array(total);
  const b = new Uint8Array(total);
  const a = new Uint8Array(total);
  const bright = new Float32Array(total);
  const col = new Int32Array(total);
  const row = new Int32Array(total);
  const cellIndex = new Int32Array(total).fill(-1);
  const at = Math.max(1, o.alphaThreshold * 255);
  const bt = o.brightnessThreshold;
  const originX = gx + c0 * pitch;
  const originY = gy + r0 * pitch;
  let n = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const cell = j * cols + i;
      const p = cell << 2;
      const alpha = data[p + 3];
      if (alpha < at) continue;
      const cr = data[p];
      const cg = data[p + 1];
      const cb = data[p + 2];
      const luma = (0.2126 * cr + 0.7152 * cg + 0.0722 * cb) / 255;
      if (bt > 0 && luma < bt) continue;
      x[n] = originX + (i + 0.5) * pitch;
      y[n] = originY + (j + 0.5) * pitch;
      r[n] = cr;
      g[n] = cg;
      b[n] = cb;
      a[n] = alpha;
      bright[n] = luma;
      col[n] = i;
      row[n] = j;
      cellIndex[cell] = n;
      n++;
    }
  }

  return {
    count: n,
    x: x.subarray(0, n), y: y.subarray(0, n),
    r: r.subarray(0, n), g: g.subarray(0, n), b: b.subarray(0, n), a: a.subarray(0, n),
    bright: bright.subarray(0, n),
    col: col.subarray(0, n), row: row.subarray(0, n),
    cellIndex,
    cols,
    rows,
    gridX: originX,
    gridY: originY,
    bounds: { ...rect },
    spacing: pitch,
    sourceWidth: srcW,
    sourceHeight: srcH,
  };
}

/** Source-image coordinate of a grid cell's centre. */
export function cellToSource(t: ParticleTargets, col: number, row: number): [number, number] {
  const cx = t.gridX + (col + 0.5) * t.spacing;
  const cy = t.gridY + (row + 0.5) * t.spacing;
  return [
    Math.round(((cx - t.bounds.x) / t.bounds.width) * t.sourceWidth),
    Math.round(((cy - t.bounds.y) / t.bounds.height) * t.sourceHeight),
  ];
}
