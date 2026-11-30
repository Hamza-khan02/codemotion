import type { ParticleShape, ParticleStore } from '../types';
import { fract } from './math';

export interface PointerTrailPoint {
  x: number;
  y: number;
  t: number;
}

export interface Shockwave {
  x: number;
  y: number;
  t0: number;
  duration: number;
  maxRadius: number;
  color: [number, number, number];
}

export interface CanvasMessage {
  text: string;
  alpha: number;
  /** Vertical position as a fraction of the canvas height. */
  y: number;
  size: 'sm' | 'md' | 'lg';
  mono?: boolean;
}

export interface DotLayer {
  count: number;
  x: Float32Array;
  y: Float32Array;
  alpha: Float32Array;
  size: Float32Array;
  color: [number, number, number];
}

export interface Scanline {
  y: number;
  x0: number;
  x1: number;
  alpha: number;
}

export interface Highlight {
  x: number;
  y: number;
  size: number;
}

export interface RenderFrame {
  time: number;
  dt: number;
  shape: ParticleShape;
  glow: boolean;
  glowStrength: number;
  glowPulse: number;
  blur: boolean;
  trail: boolean;
  trailLength: number;
  sparkle: boolean;
  /** Light backgrounds switch overlays to dark ink. */
  theme: 'dark' | 'light';
  pointerTrail: PointerTrailPoint[] | null;
  shockwaves: Shockwave[];
  messages: CanvasMessage[];
  dots: DotLayer | null;
  scanline: Scanline | null;
  highlight: Highlight | null;
  /** Pixel indices drawn a second time on top (e.g. magnified by the lens). */
  overlay: Int32Array | null;
  overlayCount: number;
}

export interface RendererOptions {
  /** Force a specific device-pixel scale (used for exports). */
  forcedScale?: number;
  maxPixelRatio?: number;
  pixelBudget?: number;
  supportsFilter?: boolean;
}

const MAX_KERNEL = 64;
const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 0x04;

function pack(r: number, g: number, b: number, a: number): number {
  return LITTLE_ENDIAN
    ? ((a << 24) | (b << 16) | (g << 8) | r) >>> 0
    : ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
}

/**
 * Software pixel renderer.
 *
 * Pixels are composited into an ImageData buffer with standard "over"
 * blending, so an opaque square shows exactly its own colour — nothing is
 * added, tinted or averaged with neighbours. Square edges are snapped to the
 * device-pixel grid from both sides, which makes adjacent squares tile with no
 * seams and no overlaps at any density.
 */
export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private layer: HTMLCanvasElement;
  private lctx: CanvasRenderingContext2D;
  private trailLayer: HTMLCanvasElement;
  private tctx: CanvasRenderingContext2D;
  private glowA: HTMLCanvasElement;
  private gactx: CanvasRenderingContext2D;
  private glowB: HTMLCanvasElement;
  private gbctx: CanvasRenderingContext2D;
  private imageData: ImageData | null = null;
  private data: Uint8ClampedArray = new Uint8ClampedArray(0);
  private data32: Uint32Array = new Uint32Array(0);
  private kernels: Float32Array[] = [];
  private trailDirty = false;

  cssWidth = 1;
  cssHeight = 1;
  /** Device pixels per CSS pixel actually used. */
  scale = 1;
  width = 1;
  height = 1;
  readonly supportsFilter: boolean;
  /** Solid colour painted under everything (null = transparent canvas). */
  background: string | null = null;
  private options: RendererOptions;

  constructor(canvas: HTMLCanvasElement, options: RendererOptions = {}) {
    this.canvas = canvas;
    this.options = options;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('Canvas 2D context is not available in this browser.');
    this.ctx = ctx;
    this.layer = document.createElement('canvas');
    this.lctx = this.must(this.layer.getContext('2d'));
    this.trailLayer = document.createElement('canvas');
    this.tctx = this.must(this.trailLayer.getContext('2d'));
    this.glowA = document.createElement('canvas');
    this.gactx = this.must(this.glowA.getContext('2d'));
    this.glowB = document.createElement('canvas');
    this.gbctx = this.must(this.glowB.getContext('2d'));
    this.supportsFilter = options.supportsFilter ?? 'filter' in ctx;
    this.buildKernels();
  }

  private must(ctx: CanvasRenderingContext2D | null): CanvasRenderingContext2D {
    if (!ctx) throw new Error('Could not create an offscreen canvas context.');
    return ctx;
  }

  /** Anti-aliased disc coverage masks for circle pixels. */
  private buildKernels(): void {
    for (let w = 1; w <= MAX_KERNEL; w++) {
      const k = new Float32Array(w * w);
      const r = w / 2;
      for (let y = 0; y < w; y++) {
        for (let x = 0; x < w; x++) {
          const dx = x + 0.5 - r;
          const dy = y + 0.5 - r;
          const d = Math.sqrt(dx * dx + dy * dy);
          k[y * w + x] = Math.max(0, Math.min(1, r - d + 0.5));
        }
      }
      this.kernels[w] = k;
    }
  }

  resize(cssWidth: number, cssHeight: number): void {
    const w = Math.max(1, Math.round(cssWidth));
    const h = Math.max(1, Math.round(cssHeight));
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    let scale = this.options.forcedScale ?? Math.min(dpr, this.options.maxPixelRatio ?? 2);
    const budget = this.options.pixelBudget ?? 2_400_000;
    if (!this.options.forcedScale && w * h * scale * scale > budget) {
      scale = Math.max(0.6, Math.sqrt(budget / (w * h)));
    }
    const W = Math.max(1, Math.round(w * scale));
    const H = Math.max(1, Math.round(h * scale));
    if (W === this.width && H === this.height && this.imageData) {
      this.cssWidth = w;
      this.cssHeight = h;
      return;
    }
    this.cssWidth = w;
    this.cssHeight = h;
    this.scale = scale;
    this.width = W;
    this.height = H;
    this.canvas.width = W;
    this.canvas.height = H;
    if (!this.options.forcedScale) {
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
    }
    this.layer.width = W;
    this.layer.height = H;
    this.trailLayer.width = W;
    this.trailLayer.height = H;
    this.glowA.width = Math.max(1, Math.round(W / 4));
    this.glowA.height = Math.max(1, Math.round(H / 4));
    this.glowB.width = Math.max(1, Math.round(W / 10));
    this.glowB.height = Math.max(1, Math.round(H / 10));
    this.imageData = this.lctx.createImageData(W, H);
    this.data = this.imageData.data;
    this.data32 = new Uint32Array(this.data.buffer, this.data.byteOffset, this.data.byteLength >> 2);
    this.trailDirty = false;
  }

  clear(): void {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.globalAlpha = 1;
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.tctx.clearRect(0, 0, this.width, this.height);
    this.trailDirty = false;
  }

  /* --------------------------------------------------------------------- */

  render(store: ParticleStore, frame: RenderFrame): void {
    if (!this.imageData) return;
    this.data32.fill(0);

    if (frame.dots && frame.dots.count > 0) this.drawDots(frame.dots);
    this.drawPixels(store, frame);
    this.lctx.putImageData(this.imageData, 0, 0);

    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.filter = 'none';
    ctx.clearRect(0, 0, W, H);
    if (this.background) {
      ctx.fillStyle = this.background;
      ctx.fillRect(0, 0, W, H);
    }

    const blurFilter = frame.blur && this.supportsFilter ? `blur(${Math.max(1, this.scale * 0.9).toFixed(2)}px)` : 'none';

    if (frame.trail) {
      // Fade previous frames, then stamp the current pixels on top. Opaque
      // pixels fully replace their ghosts, so the resting image is unchanged.
      const tctx = this.tctx;
      const keepPerFrame = 0.35 + frame.trailLength * 0.6;
      const keep = Math.pow(keepPerFrame, Math.min(4, frame.dt * 60));
      tctx.globalCompositeOperation = 'destination-out';
      tctx.globalAlpha = 1;
      tctx.fillStyle = `rgba(0,0,0,${(1 - keep).toFixed(4)})`;
      tctx.fillRect(0, 0, W, H);
      tctx.globalCompositeOperation = 'source-over';
      if (this.supportsFilter) tctx.filter = blurFilter;
      tctx.drawImage(this.layer, 0, 0);
      if (this.supportsFilter) tctx.filter = 'none';
      this.trailDirty = true;
      ctx.drawImage(this.trailLayer, 0, 0);
    } else {
      if (this.trailDirty) {
        this.tctx.clearRect(0, 0, W, H);
        this.trailDirty = false;
      }
      if (this.supportsFilter) ctx.filter = blurFilter;
      ctx.drawImage(this.layer, 0, 0);
      if (this.supportsFilter) ctx.filter = 'none';
    }

    if (frame.glow && frame.glowStrength > 0.01) this.drawGlow(frame);
    if (frame.scanline && frame.scanline.alpha > 0.01) this.drawScanline(frame);
    if (frame.shockwaves.length) this.drawShockwaves(frame);
    if (frame.pointerTrail && frame.pointerTrail.length > 1) this.drawPointerTrail(frame);
    if (frame.highlight) this.drawHighlight(frame.highlight, frame.theme);
    if (frame.messages.length) this.drawMessages(frame);

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  /* ----------------------------------------------------------- pixel pass */

  private drawDots(dots: DotLayer): void {
    const s = this.scale;
    const [r, g, b] = dots.color;
    for (let i = 0; i < dots.count; i++) {
      const a = dots.alpha[i];
      if (a <= 0.01) continue;
      this.stampSquare(dots.x[i] * s, dots.y[i] * s, dots.size[i] * s, r, g, b, a);
    }
  }

  private drawPixels(store: ParticleStore, frame: RenderFrame): void {
    const count = store.count;
    const circle = frame.shape === 'circle';
    for (let i = 0; i < count; i++) this.drawPixel(store, frame, i, circle);
    if (frame.overlay && frame.overlayCount > 0) {
      const ov = frame.overlay;
      for (let k = 0; k < frame.overlayCount; k++) this.drawPixel(store, frame, ov[k], circle);
    }
  }

  private drawPixel(store: ParticleStore, frame: RenderFrame, i: number, circle: boolean): void {
    let a = store.alpha[i];
    if (a <= 0.004) return;
    const s = this.scale;
    let size = store.size[i] * s;
    if (size <= 0.05) return;
    if (frame.sparkle) {
      const f = fract(store.seed[i] * 53.17 + frame.time * 0.5);
      if (f > 0.985) {
        const pulse = Math.sin(((f - 0.985) / 0.015) * Math.PI);
        size *= 1 + pulse * 0.6;
        a = Math.min(1, a * (1 + pulse));
      }
    }
    const x = store.x[i] * s;
    const y = store.y[i] * s;
    if (circle && size >= 2.5) this.stampCircle(x, y, size, store.r[i], store.g[i], store.b[i], a);
    else this.stampSquare(x, y, size, store.r[i], store.g[i], store.b[i], a);
  }

  /** Composites one pixel of colour (r,g,b) with alpha `a` (0..1) over the buffer. */
  private blend(q: number, r: number, g: number, b: number, a: number): void {
    const data = this.data;
    const da = data[q + 3];
    if (da === 0) {
      data[q] = r;
      data[q + 1] = g;
      data[q + 2] = b;
      data[q + 3] = a * 255;
      return;
    }
    const dA = da / 255;
    const oa = a + dA * (1 - a);
    const kd = (dA * (1 - a)) / oa;
    const ks = a / oa;
    data[q] = r * ks + data[q] * kd;
    data[q + 1] = g * ks + data[q + 1] * kd;
    data[q + 2] = b * ks + data[q + 2] * kd;
    data[q + 3] = oa * 255;
  }

  private stampSquare(cx: number, cy: number, size: number, r: number, g: number, b: number, a: number): void {
    const W = this.width;
    const H = this.height;
    const half = size / 2;
    let x0 = Math.round(cx - half);
    let x1 = Math.round(cx + half);
    let y0 = Math.round(cy - half);
    let y1 = Math.round(cy + half);
    if (x1 <= x0) {
      x0 = Math.floor(cx);
      x1 = x0 + 1;
    }
    if (y1 <= y0) {
      y0 = Math.floor(cy);
      y1 = y0 + 1;
    }
    // Sub-pixel squares fade by coverage instead of popping.
    if (size < 1) a *= size * size;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W) x1 = W;
    if (y1 > H) y1 = H;
    if (x0 >= x1 || y0 >= y1) return;
    if (a >= 0.996) {
      const c = pack(r, g, b, 255);
      const d32 = this.data32;
      for (let y = y0; y < y1; y++) {
        const row = y * W;
        if (x1 - x0 === 1) d32[row + x0] = c;
        else d32.fill(c, row + x0, row + x1);
      }
      return;
    }
    for (let y = y0; y < y1; y++) {
      let q = (y * W + x0) << 2;
      for (let x = x0; x < x1; x++) {
        this.blend(q, r, g, b, a);
        q += 4;
      }
    }
  }

  private stampCircle(cx: number, cy: number, size: number, r: number, g: number, b: number, a: number): void {
    const W = this.width;
    const H = this.height;
    let w = Math.round(size);
    if (w > MAX_KERNEL) w = MAX_KERNEL;
    if (w < 1) w = 1;
    const x0 = Math.round(cx - w / 2);
    const y0 = Math.round(cy - w / 2);
    if (x0 + w <= 0 || y0 + w <= 0 || x0 >= W || y0 >= H) return;
    const xs = x0 < 0 ? -x0 : 0;
    const ys = y0 < 0 ? -y0 : 0;
    const xe = x0 + w > W ? W - x0 : w;
    const ye = y0 + w > H ? H - y0 : w;
    const kernel = this.kernels[w];
    for (let y = ys; y < ye; y++) {
      let q = ((y0 + y) * W + x0 + xs) << 2;
      let ki = y * w + xs;
      for (let x = xs; x < xe; x++) {
        const k = kernel[ki++];
        if (k > 0.01) this.blend(q, r, g, b, a * k);
        q += 4;
      }
    }
  }

  /* -------------------------------------------------------------- overlays */

  private drawGlow(frame: RenderFrame): void {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const strength = Math.min(1.4, frame.glowStrength * (1 + frame.glowPulse * 0.6));
    const ga = this.gactx;
    const gb = this.gbctx;
    ga.globalCompositeOperation = 'source-over';
    ga.clearRect(0, 0, this.glowA.width, this.glowA.height);
    ga.imageSmoothingEnabled = true;
    if (this.supportsFilter) ga.filter = `blur(${(1.5 * Math.max(1, this.scale)).toFixed(1)}px)`;
    ga.drawImage(this.layer, 0, 0, this.glowA.width, this.glowA.height);
    if (this.supportsFilter) ga.filter = 'none';
    gb.clearRect(0, 0, this.glowB.width, this.glowB.height);
    gb.imageSmoothingEnabled = true;
    if (this.supportsFilter) gb.filter = `blur(${(1.2 * Math.max(1, this.scale)).toFixed(1)}px)`;
    gb.drawImage(this.glowA, 0, 0, this.glowB.width, this.glowB.height);
    if (this.supportsFilter) gb.filter = 'none';
    ctx.globalCompositeOperation = frame.theme === 'light' ? 'multiply' : 'lighter';
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = Math.min(1, strength * 0.8);
    ctx.drawImage(this.glowB, 0, 0, W, H);
    ctx.globalAlpha = Math.min(1, strength * 0.4);
    ctx.drawImage(this.glowA, 0, 0, W, H);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawScanline(frame: RenderFrame): void {
    const sl = frame.scanline;
    if (!sl) return;
    const ctx = this.ctx;
    const s = this.scale;
    const y = sl.y * s;
    const x0 = sl.x0 * s;
    const x1 = sl.x1 * s;
    const light = frame.theme === 'light';
    const ink = light ? '0, 120, 150' : '34, 229, 255';
    ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';
    const band = ctx.createLinearGradient(0, y - 46 * s, 0, y);
    band.addColorStop(0, `rgba(${ink}, 0)`);
    band.addColorStop(1, `rgba(${ink}, ${(0.16 * sl.alpha).toFixed(3)})`);
    ctx.fillStyle = band;
    ctx.fillRect(x0, y - 46 * s, x1 - x0, 46 * s);
    const line = ctx.createLinearGradient(x0, 0, x1, 0);
    line.addColorStop(0, `rgba(${ink}, 0)`);
    line.addColorStop(0.15, `rgba(${ink}, ${(0.9 * sl.alpha).toFixed(3)})`);
    line.addColorStop(0.85, `rgba(${ink}, ${(0.9 * sl.alpha).toFixed(3)})`);
    line.addColorStop(1, `rgba(${ink}, 0)`);
    ctx.fillStyle = line;
    ctx.fillRect(x0, y - Math.max(1, s), x1 - x0, Math.max(1.5, 1.5 * s));
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawShockwaves(frame: RenderFrame): void {
    const ctx = this.ctx;
    const s = this.scale;
    const light = frame.theme === 'light';
    ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';
    ctx.lineCap = 'round';
    for (const wave of frame.shockwaves) {
      const age = (frame.time - wave.t0) / wave.duration;
      if (age < 0 || age > 1) continue;
      const eased = 1 - Math.pow(1 - age, 3);
      const radius = wave.maxRadius * eased * s;
      const alpha = (1 - age) * (light ? 0.5 : 0.7);
      const [r, g, b] = light ? [20, 110, 140] : wave.color;
      ctx.beginPath();
      ctx.arc(wave.x * s, wave.y * s, Math.max(1, radius), 0, Math.PI * 2);
      ctx.lineWidth = Math.max(1, (2.5 - age * 2) * s);
      ctx.strokeStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawPointerTrail(frame: RenderFrame): void {
    const pts = frame.pointerTrail;
    if (!pts) return;
    const ctx = this.ctx;
    const s = this.scale;
    const now = frame.time;
    const light = frame.theme === 'light';
    ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const age = now - b.t;
      if (age > 0.45) continue;
      const k = 1 - age / 0.45;
      ctx.beginPath();
      ctx.moveTo(a.x * s, a.y * s);
      ctx.lineTo(b.x * s, b.y * s);
      ctx.lineWidth = (1 + k * 3) * s;
      ctx.strokeStyle = light ? `rgba(10,110,140,${(k * 0.5).toFixed(3)})` : `rgba(120,236,255,${(k * 0.5).toFixed(3)})`;
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawHighlight(h: Highlight, theme: 'dark' | 'light'): void {
    const ctx = this.ctx;
    const s = this.scale;
    const size = Math.max(6, h.size * s + 4 * s);
    const x = Math.round(h.x * s - size / 2) + 0.5;
    const y = Math.round(h.y * s - size / 2) + 0.5;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineWidth = Math.max(1, 2 * s);
    ctx.strokeStyle = theme === 'light' ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.7)';
    ctx.strokeRect(x - s, y - s, size + 2 * s, size + 2 * s);
    ctx.lineWidth = Math.max(1, 1.25 * s);
    ctx.strokeStyle = theme === 'light' ? 'rgba(10,14,22,0.95)' : 'rgba(255,255,255,0.95)';
    ctx.strokeRect(x, y, size, size);
    ctx.restore();
  }

  private drawMessages(frame: RenderFrame): void {
    const ctx = this.ctx;
    const s = this.scale;
    const W = this.width;
    const H = this.height;
    const light = frame.theme === 'light';
    for (const m of frame.messages) {
      if (m.alpha <= 0.01 || !m.text) continue;
      const base = m.size === 'lg' ? 28 : m.size === 'md' ? 15 : 12;
      const px = Math.max(10, Math.min(base, this.cssWidth / 24)) * s;
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = Math.min(1, m.alpha);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${m.size === 'lg' ? 600 : 500} ${px}px ${m.mono ? 'JetBrains Mono, Cascadia Code, Consolas, monospace' : 'Inter, Segoe UI, system-ui, sans-serif'}`;
      const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
      if ('letterSpacing' in c) c.letterSpacing = m.size === 'lg' ? `${0.04 * px}px` : `${0.16 * px}px`;
      const text = m.size === 'lg' ? m.text : m.text.toUpperCase();
      if (!light) {
        ctx.shadowColor = 'rgba(34,229,255,0.45)';
        ctx.shadowBlur = 16 * s;
      }
      ctx.fillStyle = light
        ? m.size === 'lg' ? 'rgba(12,15,22,0.95)' : 'rgba(30,60,72,0.9)'
        : m.size === 'lg' ? 'rgba(244,246,251,0.98)' : 'rgba(170,216,232,0.92)';
      ctx.fillText(text, W / 2, H * m.y);
      ctx.restore();
    }
  }
}
