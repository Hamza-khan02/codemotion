import type {
  EngineStatus,
  ParticleStore,
  ParticleTargets,
  PixelInfo,
  ProjectSettings,
  StageId,
} from '../types';
import { ParticleState, createParticleStore } from '../types';
import { Director } from './Director';
import {
  Renderer,
  type CanvasMessage,
  type DotLayer,
  type Highlight,
  type PointerTrailPoint,
  type RenderFrame,
  type Scanline,
  type Shockwave,
} from './Renderer';
import { SpatialGrid } from './SpatialGrid';
import { SimplexNoise, clamp01, createRandom, easeInCubic, easeInOutCubic, easeOutCubic } from './math';
import { applyPipeline, createPipeline, relativeLuminance, type ColorPipeline } from './color';
import { cellToSource, sampleImage } from '../image/sampler';
import { DEFAULT_BACKGROUND, pixelEdge, spacingFor, speedFor } from '../state/defaults';
import { getDeviceProfile } from '../utils/device';

/* ------------------------------------------------------------------------ */

export interface EngineEvents {
  status: EngineStatus;
  stage: { stage: StageId; seeking: boolean };
  explode: { x: number; y: number; power: number };
  loop: null;
  complete: null;
  sampled: { count: number; spacing: number; cols: number; rows: number; ms: number };
  hover: PixelInfo | null;
}

type Listener<T> = (payload: T) => void;

export interface EngineOptions {
  /** Attach pointer listeners to the canvas. */
  interactive?: boolean;
  /** Element whose size the canvas follows. Defaults to the canvas parent. */
  container?: HTMLElement | null;
  /** Free margin around a `contain` image, as a fraction of the canvas. */
  padding?: number;
  maxPixelRatio?: number;
  pixelBudget?: number;
}

export interface ImageInput {
  source: CanvasImageSource;
  width: number;
  height: number;
}

export interface PngExportOptions {
  scale: number;
  /** `canvas` uses the project background colour. */
  background: 'transparent' | 'canvas';
  includeGlow: boolean;
  /** `final` renders every pixel at home — the finished reconstruction. */
  frame: 'current' | 'final';
  includeMessages?: boolean;
}

/** Hard ceiling for exported bitmaps (~8K at 16:9). */
export const MAX_EXPORT_PIXELS = 33_000_000;

const MAX_SCAN_DOTS = 3200;

interface Snapshot {
  x: Float32Array;
  y: Float32Array;
  alpha: Float32Array;
  size: Float32Array;
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
}

/* ------------------------------------------------------------------------ */

/**
 * Pixel reconstruction engine.
 *
 * An image is sampled into a grid of square pixels (see `sampleImage`). Every
 * pixel keeps the averaged colour of its grid cell and a home position at the
 * cell centre. The cinematic timeline scatters the pixels, flies them home to
 * rebuild the photograph, holds the reconstruction, and disintegrates it.
 * All stage motion is a pure function of director time, so scrubbing is
 * deterministic; pointer interaction is layered on top as spring offsets.
 */
export class ParticleEngine {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: Renderer;
  readonly director: Director;

  private settings: ProjectSettings;
  private store: ParticleStore;

  /* Per-pixel buffers beyond the public store. */
  private cx = new Float32Array(0); // flight curve control point
  private cy = new Float32Array(0);
  private sw = new Float32Array(0); // disintegration sweep order
  private fx = new Float32Array(0); // frozen position
  private fy = new Float32Array(0);
  private pr = new Uint8Array(0); // processed (display) colour
  private pg = new Uint8Array(0);
  private pb = new Uint8Array(0);
  private mx = new Float32Array(0); // morph source
  private my = new Float32Array(0);
  private ma = new Float32Array(0);
  private ms = new Float32Array(0);
  private mr = new Uint8Array(0);
  private mg = new Uint8Array(0);
  private mb = new Uint8Array(0);
  private lensW = new Float32Array(0);
  private overlayBuf = new Int32Array(0);
  private overlayCount = 0;
  private overlaySort: number[] = [];

  private targets: ParticleTargets | null = null;
  private image: ImageInput | null = null;
  private pipeline: ColorPipeline | null = null;
  private grid: SpatialGrid;
  private queryBuf: Int32Array;
  private noise = new SimplexNoise(7);

  private options: EngineOptions;
  private container: HTMLElement | null;
  private resizeObserver: ResizeObserver | null = null;
  private listeners = new Map<keyof EngineEvents, Set<Listener<never>>>();

  private raf = 0;
  private running = false;
  private destroyed = false;
  private lastTs = 0;
  private clock = 0;

  private sampleTimer: ReturnType<typeof setTimeout> | null = null;
  private restartOnSample = false;
  private returnSpawns = false;

  private morphActive = false;
  private morphStart = -100;
  private morphDuration = 1;
  private morphStagger = 0.25;
  /** Radial morphs ripple out from the image centre so neighbours stay in sync. */
  private morphRadial = false;
  private morphCx = 0;
  private morphCy = 0;
  private morphInvR = 0;

  private lastStage: StageId | null = null;
  private pointer = { x: 0, y: 0, speed: 0, inside: false, down: false, id: -1, lastT: 0, lastBurst: 0 };
  private parallaxX = 0;
  private parallaxY = 0;
  private trail: PointerTrailPoint[] = [];
  private shockwaves: Shockwave[] = [];
  private glowKick = 0;
  private springCount = 0;
  private hoverIndex = -1;

  private forceFrames = 2;
  private lastActive = 0;
  private alwaysRender = false;
  private theme: 'dark' | 'light' = 'dark';

  private fps = 60;
  private fpsFrames = 0;
  private fpsTime = 0;
  private statusTime = 0;

  private scanIdx = new Int32Array(0);
  private dots: DotLayer = {
    count: 0,
    x: new Float32Array(MAX_SCAN_DOTS),
    y: new Float32Array(MAX_SCAN_DOTS),
    alpha: new Float32Array(MAX_SCAN_DOTS),
    size: new Float32Array(MAX_SCAN_DOTS),
    color: [110, 225, 255],
  };
  private scanline: Scanline = { y: 0, x0: 0, x1: 0, alpha: 0 };
  private highlight: Highlight = { x: 0, y: 0, size: 0 };
  private messages: CanvasMessage[] = [];
  private frameData: RenderFrame;

  constructor(canvas: HTMLCanvasElement, settings: ProjectSettings, options: EngineOptions = {}) {
    const device = getDeviceProfile();
    this.canvas = canvas;
    this.options = options;
    this.settings = settings;
    this.renderer = new Renderer(canvas, {
      maxPixelRatio: options.maxPixelRatio ?? device.maxPixelRatio,
      pixelBudget: options.pixelBudget ?? device.pixelBudget,
      supportsFilter: device.supportsCanvasFilter,
    });
    this.director = new Director(settings.cinematic);
    const capacity = Math.max(4096, Math.min(settings.particles.maxParticles, 60000));
    this.store = createParticleStore(capacity);
    this.allocateExtras(capacity);
    this.grid = new SpatialGrid(capacity, 32);
    this.queryBuf = new Int32Array(capacity);
    this.applyBackground();

    this.frameData = {
      time: 0,
      dt: 0,
      shape: settings.particles.shape,
      glow: false,
      glowStrength: 0.4,
      glowPulse: 0,
      blur: false,
      trail: false,
      trailLength: 0.4,
      sparkle: false,
      theme: this.theme,
      pointerTrail: null,
      shockwaves: this.shockwaves,
      messages: this.messages,
      dots: null,
      scanline: null,
      highlight: null,
      overlay: null,
      overlayCount: 0,
    };

    this.container = options.container ?? canvas.parentElement;
    if (this.container && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        const r = entries[0]?.contentRect;
        if (r) this.resize(r.width, r.height);
      });
      this.resizeObserver.observe(this.container);
      const r = this.container.getBoundingClientRect();
      this.renderer.resize(r.width || 1, r.height || 1);
    }

    if (options.interactive) this.attachPointer();
  }

  /* ---------------------------------------------------------------- events */

  on<K extends keyof EngineEvents>(type: K, fn: Listener<EngineEvents[K]>): () => void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn as Listener<never>);
    return () => {
      set?.delete(fn as Listener<never>);
    };
  }

  private emit<K extends keyof EngineEvents>(type: K, payload: EngineEvents[K]): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const fn of set) (fn as Listener<EngineEvents[K]>)(payload);
  }

  /* -------------------------------------------------------------- lifecycle */

  start(): void {
    if (this.running || this.destroyed) return;
    this.running = true;
    this.lastTs = 0;
    this.invalidate();
    this.raf = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  get isRunning(): boolean {
    return this.running;
  }

  destroy(): void {
    this.destroyed = true;
    this.stop();
    this.resizeObserver?.disconnect();
    this.detachPointer();
    if (this.sampleTimer) clearTimeout(this.sampleTimer);
    this.listeners.clear();
  }

  /** Forces the next frames to render even if nothing moved. */
  invalidate(): void {
    this.forceFrames = Math.max(this.forceFrames, 2);
  }

  resize(w: number, h: number): void {
    if (w < 2 || h < 2) return;
    const prevW = this.renderer.cssWidth;
    const prevH = this.renderer.cssHeight;
    this.renderer.resize(w, h);
    if (Math.abs(prevW - this.renderer.cssWidth) > 0.5 || Math.abs(prevH - this.renderer.cssHeight) > 0.5) {
      this.requestSample(this.store.count ? 140 : 0);
    }
    this.invalidate();
    if (!this.running) this.renderOnce();
  }

  /* --------------------------------------------------------------- settings */

  setSettings(next: ProjectSettings): void {
    const prev = this.settings;
    if (prev === next) return;
    this.settings = next;
    const pp = prev.particles;
    const np = next.particles;
    const pi = prev.image;
    const ni = next.image;

    if (prev.cinematic !== next.cinematic) this.director.configure(next.cinematic);
    if (pi.background !== ni.background) this.applyBackground();

    const needsSample =
      pp.density !== np.density ||
      (np.density === 'custom' && pp.customSpacing !== np.customSpacing) ||
      pp.brightnessThreshold !== np.brightnessThreshold ||
      pp.alphaThreshold !== np.alphaThreshold ||
      pp.maxParticles !== np.maxParticles ||
      pi.scale !== ni.scale ||
      pi.offsetX !== ni.offsetX ||
      pi.offsetY !== ni.offsetY ||
      pi.fit !== ni.fit;

    const colorChanged =
      pp.colorMode !== np.colorMode ||
      pp.palette !== np.palette ||
      pp.customPalette !== np.customPalette ||
      pp.brightness !== np.brightness ||
      pp.contrast !== np.contrast ||
      pp.saturation !== np.saturation;
    // The colour lookup must be rebuilt even when a resample is pending.
    if (colorChanged) this.pipeline = null;

    if (needsSample) {
      this.requestSample(90);
    } else {
      if (prev.cinematic.spawnPattern !== next.cinematic.spawnPattern || pp.effects.explosion !== np.effects.explosion) {
        this.computeSpawns();
      }
      const sizeChanged =
        pp.pixelSize !== np.pixelSize ||
        pp.pixelGap !== np.pixelGap ||
        pp.sizeByBrightness !== np.sizeByBrightness ||
        pp.depth !== np.depth ||
        (pi.background !== ni.background && np.sizeByBrightness);
      if (colorChanged || sizeChanged) this.applyStyle(true);
    }

    if (prev.mode !== next.mode) {
      this.captureMorph(1.1, 0.3);
      if (next.mode === 'cinematic') {
        this.director.restart();
        this.lastStage = null;
      }
      this.emitStatus();
    }
    if (!next.interaction.inspector && this.hoverIndex !== -1) {
      this.hoverIndex = -1;
      this.emit('hover', null);
    }
    this.invalidate();
    if (!this.running) this.renderOnce();
  }

  getSettings(): ProjectSettings {
    return this.settings;
  }

  private applyBackground(): void {
    const bg = this.settings.image.background || DEFAULT_BACKGROUND;
    this.renderer.background = bg;
    this.theme = relativeLuminance(bg) > 0.55 ? 'light' : 'dark';
    this.dots.color = this.theme === 'light' ? [0, 105, 135] : [110, 225, 255];
  }

  /** New image. In cinematic mode the show restarts so the photo is read and rebuilt. */
  setImage(image: ImageInput | null, opts: { restart?: boolean } = {}): void {
    this.image = image;
    this.restartOnSample = opts.restart ?? this.settings.mode === 'cinematic';
    this.requestSample(0);
  }

  get hasImage(): boolean {
    return this.image !== null;
  }

  get particleCount(): number {
    return this.store.count;
  }

  getTargets(): ParticleTargets | null {
    return this.targets;
  }

  /* --------------------------------------------------------------- sampling */

  requestSample(delayMs = 0): void {
    if (this.sampleTimer) clearTimeout(this.sampleTimer);
    if (delayMs <= 0) {
      this.sampleTimer = null;
      this.resample();
      return;
    }
    this.sampleTimer = setTimeout(() => {
      this.sampleTimer = null;
      this.resample();
    }, delayMs);
  }

  private resample(): void {
    const t0 = performance.now();
    const W = this.renderer.cssWidth;
    const H = this.renderer.cssHeight;
    if (!this.image || W < 4 || H < 4) {
      this.targets = null;
      this.store.count = 0;
      this.scanIdx = new Int32Array(0);
      this.emitStatus();
      this.invalidate();
      if (!this.running) this.renderOnce();
      return;
    }
    const p = this.settings.particles;
    const img = this.settings.image;
    const targets = sampleImage(this.image.source, this.image.width, this.image.height, {
      canvasWidth: W,
      canvasHeight: H,
      spacing: spacingFor(p),
      maxParticles: Math.max(500, p.maxParticles),
      brightnessThreshold: p.brightnessThreshold,
      alphaThreshold: p.alphaThreshold,
      fit: img.fit,
      scale: img.scale,
      offsetX: img.offsetX,
      offsetY: img.offsetY,
      padding: this.options.padding ?? 0.09,
    });
    const restart = this.restartOnSample;
    this.restartOnSample = false;
    this.loadTargets(targets, restart);
    if (restart && this.settings.mode === 'cinematic') {
      this.director.restart();
      this.lastStage = null;
    }
    this.emit('sampled', {
      count: targets.count,
      spacing: targets.spacing,
      cols: targets.cols,
      rows: targets.rows,
      ms: performance.now() - t0,
    });
    this.emitStatus();
    this.invalidate();
    if (!this.running) this.renderOnce();
  }

  private allocateExtras(capacity: number): void {
    const f = () => new Float32Array(capacity);
    const u = () => new Uint8Array(capacity);
    this.cx = f();
    this.cy = f();
    this.sw = f();
    this.fx = f();
    this.fy = f();
    this.pr = u();
    this.pg = u();
    this.pb = u();
    this.mx = f();
    this.my = f();
    this.ma = f();
    this.ms = f();
    this.mr = u();
    this.mg = u();
    this.mb = u();
    this.lensW = f();
    this.overlayBuf = new Int32Array(capacity);
  }

  private grow(capacity: number): void {
    this.store = createParticleStore(capacity);
    this.allocateExtras(capacity);
    this.grid.ensureCapacity(capacity);
    this.queryBuf = new Int32Array(capacity);
  }

  private snapshot(): Snapshot | null {
    const s = this.store;
    const n = s.count;
    if (n === 0) return null;
    return {
      x: s.x.slice(0, n),
      y: s.y.slice(0, n),
      alpha: s.alpha.slice(0, n),
      size: s.size.slice(0, n),
      r: s.r.slice(0, n),
      g: s.g.slice(0, n),
      b: s.b.slice(0, n),
    };
  }

  /**
   * Installs a new pixel grid. Unless the show restarts, each new pixel morphs
   * from the old pixel that covered the same spot, so density changes split
   * big squares into small ones (or merge them) instead of shuffling.
   */
  private loadTargets(t: ParticleTargets, restart: boolean): void {
    const old = this.targets;
    const snap = restart ? null : this.snapshot();
    if (t.count > this.store.capacity) this.grow(Math.min(Math.ceil(t.count * 1.15), Math.max(t.count, 300_000)));
    const s = this.store;
    const n = t.count;
    const rand = createRandom(4242);
    for (let i = 0; i < n; i++) {
      s.tx[i] = t.x[i];
      s.ty[i] = t.y[i];
      s.bx[i] = t.x[i];
      s.by[i] = t.y[i];
      s.bright[i] = t.bright[i];
      s.seed[i] = rand();
      s.z[i] = clamp01(0.35 * rand() + 0.65 * t.bright[i]);
      s.ox[i] = 0;
      s.oy[i] = 0;
      s.vx[i] = 0;
      s.vy[i] = 0;
      s.state[i] = ParticleState.Active;
      s.touched[i] = 0;
    }
    s.count = n;
    this.targets = t;
    this.morphActive = false;
    this.buildScanIndex();
    this.computeSpawns();
    this.applyStyle(false);

    const mode = this.settings.mode;
    if (snap && old) {
      // Morph from whichever old pixel covered this cell.
      for (let i = 0; i < n; i++) {
        const c = Math.floor((t.x[i] - old.gridX) / old.spacing);
        const r = Math.floor((t.y[i] - old.gridY) / old.spacing);
        const j = c >= 0 && r >= 0 && c < old.cols && r < old.rows ? old.cellIndex[r * old.cols + c] : -1;
        if (j >= 0 && j < snap.x.length) {
          this.mx[i] = snap.x[j];
          this.my[i] = snap.y[j];
          this.ma[i] = snap.alpha[j];
          this.ms[i] = snap.size[j];
          this.mr[i] = snap.r[j];
          this.mg[i] = snap.g[j];
          this.mb[i] = snap.b[j];
        } else {
          this.mx[i] = t.x[i];
          this.my[i] = t.y[i];
          this.ma[i] = 0;
          this.ms[i] = s.baseSize[i];
          this.mr[i] = this.pr[i];
          this.mg[i] = this.pg[i];
          this.mb[i] = this.pb[i];
        }
        s.x[i] = this.mx[i];
        s.y[i] = this.my[i];
      }
      this.startMorph(0.9, 0.35, true);
    } else if (mode === 'playground') {
      // Assemble from the scatter positions.
      for (let i = 0; i < n; i++) {
        this.mx[i] = s.sx[i];
        this.my[i] = s.sy[i];
        this.ma[i] = 0;
        this.ms[i] = s.baseSize[i];
        this.mr[i] = this.pr[i];
        this.mg[i] = this.pg[i];
        this.mb[i] = this.pb[i];
        s.x[i] = s.sx[i];
        s.y[i] = s.sy[i];
      }
      this.startMorph(1.6, 0.45);
    } else {
      for (let i = 0; i < n; i++) {
        s.x[i] = s.sx[i];
        s.y[i] = s.sy[i];
        s.alpha[i] = 0;
      }
    }
    this.hoverIndex = -1;
  }

  /** A regular sub-grid of pixels used by the "reading pixels" scan. */
  private buildScanIndex(): void {
    const t = this.targets;
    if (!t || t.count === 0) {
      this.scanIdx = new Int32Array(0);
      return;
    }
    const k = Math.max(1, Math.ceil(Math.sqrt((t.cols * t.rows) / MAX_SCAN_DOTS)));
    const out: number[] = [];
    for (let r = Math.floor(k / 2); r < t.rows; r += k) {
      for (let c = Math.floor(k / 2); c < t.cols; c += k) {
        const idx = t.cellIndex[r * t.cols + c];
        if (idx >= 0) out.push(idx);
        if (out.length >= MAX_SCAN_DOTS) break;
      }
      if (out.length >= MAX_SCAN_DOTS) break;
    }
    this.scanIdx = Int32Array.from(out);
  }

  /** Scatter points, flight curves, stagger and disintegration vectors. */
  private computeSpawns(): void {
    const t = this.targets;
    const s = this.store;
    this.returnSpawns = false;
    if (!t || s.count === 0) return;
    const W = this.renderer.cssWidth;
    const H = this.renderer.cssHeight;
    const b = t.bounds;
    const icx = b.x + b.width / 2;
    const icy = b.y + b.height / 2;
    const maxR = Math.max(1, Math.hypot(b.width, b.height) / 2);
    const pattern = this.settings.cinematic.spawnPattern;
    const explosive = this.settings.particles.effects.explosion;
    const big = Math.max(W, H);
    const small = Math.min(W, H);
    const rand = createRandom(1337 + s.count);
    const noise = this.noise;
    for (let i = 0; i < s.count; i++) {
      const tx = s.tx[i];
      const ty = s.ty[i];
      const dxC = tx - icx;
      const dyC = ty - icy;
      const rn = clamp01(Math.hypot(dxC, dyC) / maxR);
      const xn = clamp01((tx - b.x) / Math.max(1, b.width));
      const yn = clamp01((ty - b.y) / Math.max(1, b.height));
      const r1 = rand();
      const r2 = rand();
      const r3 = rand();
      const r4 = rand();
      const r5 = rand();
      let sx: number;
      let sy: number;
      let delay: number;
      let curve: number;
      switch (pattern) {
        case 'edges': {
          const a = Math.atan2(dyC, dxC) + (r1 - 0.5) * 0.7;
          const d = big * (0.62 + r2 * 0.3);
          sx = W / 2 + Math.cos(a) * d;
          sy = H / 2 + Math.sin(a) * d;
          delay = 0.5 * r3 + 0.5 * (1 - rn);
          curve = (r4 - 0.5) * 0.5;
          break;
        }
        case 'center': {
          const a = r1 * Math.PI * 2;
          const d = r2 * r2 * small * 0.05;
          sx = icx + Math.cos(a) * d;
          sy = icy + Math.sin(a) * d;
          delay = 0.25 * r3 + 0.75 * rn;
          curve = 0.22 + r4 * 0.3;
          break;
        }
        case 'bottom': {
          sx = tx + (r1 - 0.5) * W * 0.35;
          sy = H + 16 + r2 * H * 0.4;
          delay = 0.3 * r3 + 0.7 * (1 - yn);
          curve = (r4 - 0.5) * 0.45;
          break;
        }
        default: {
          sx = -0.05 * W + r1 * 1.1 * W;
          sy = -0.05 * H + r2 * 1.1 * H;
          delay = 0.55 * r3 + 0.45 * rn;
          curve = (r4 - 0.5) * 0.6;
        }
      }
      s.sx[i] = sx;
      s.sy[i] = sy;
      s.delay[i] = clamp01(delay);
      this.setCurve(i, curve);

      if (explosive) {
        const a = Math.atan2(dyC, dxC) + noise.noise2D(tx * 0.006, ty * 0.006) * 0.6;
        const m = (0.45 + r5 * 0.75) * big * 0.55;
        s.ex[i] = Math.cos(a) * m;
        s.ey[i] = Math.sin(a) * m;
        this.sw[i] = 0.65 * rn + 0.35 * r3;
      } else {
        const a = -0.38 + noise.noise2D(tx * 0.004, ty * 0.004) * 1.15;
        const m = 140 + r5 * 420;
        s.ex[i] = Math.cos(a) * m;
        s.ey[i] = Math.sin(a) * m - 40 * r2;
        this.sw[i] = 0.78 * xn + 0.22 * r1;
      }
    }
  }

  /** After a loop, pixels fly home from wherever they disintegrated to. */
  private computeReturnSpawns(): void {
    const s = this.store;
    for (let i = 0; i < s.count; i++) {
      const sd = s.seed[i];
      s.sx[i] = s.tx[i] + s.ex[i] + Math.sin(6 + sd * 20) * 22;
      s.sy[i] = s.ty[i] + s.ey[i] + Math.cos(5 + sd * 17) * 22;
      this.setCurve(i, (sd - 0.5) * 0.45);
    }
    this.returnSpawns = true;
  }

  private setCurve(i: number, curve: number): void {
    const s = this.store;
    const sx = s.sx[i];
    const sy = s.sy[i];
    const vx = s.tx[i] - sx;
    const vy = s.ty[i] - sy;
    const len = Math.hypot(vx, vy) || 1;
    this.cx[i] = (sx + s.tx[i]) / 2 + (-vy / len) * curve * len;
    this.cy[i] = (sy + s.ty[i]) / 2 + (vx / len) * curve * len;
  }

  /**
   * Displayed colour and size of every pixel. Colours always derive from the
   * sampled cell (adjusted by brightness / contrast / saturation or mapped by
   * luminance for grayscale and palettes) — nothing is invented.
   */
  private applyStyle(morph: boolean): void {
    const t = this.targets;
    const s = this.store;
    if (!t) return;
    if (morph && s.count > 0) this.captureMorph(0.45, 0.15, true);
    const p = this.settings.particles;
    if (!this.pipeline) this.pipeline = createPipeline(p);
    const pl = this.pipeline;
    const edge = pixelEdge(p, t.spacing);
    const halftone = p.sizeByBrightness;
    const lightBg = this.theme === 'light';
    const depth = p.depth;
    for (let i = 0; i < s.count; i++) {
      const c = applyPipeline(pl, t.r[i], t.g[i], t.b[i]);
      const r = c[0];
      const g = c[1];
      const b = c[2];
      this.pr[i] = r;
      this.pg[i] = g;
      this.pb[i] = b;
      let size = edge;
      if (halftone) {
        const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        size *= 0.12 + 0.88 * Math.sqrt(lightBg ? 1 - l : l);
      }
      if (depth) size *= 0.82 + 0.36 * s.z[i];
      s.baseSize[i] = size;
      s.baseAlpha[i] = t.a[i] / 255;
      if (!this.morphActive) {
        s.r[i] = r;
        s.g[i] = g;
        s.b[i] = b;
      }
    }
  }

  /** Records the current look of every pixel as the start of a morph. */
  private captureMorph(duration: number, stagger: number, keepState = false): void {
    const s = this.store;
    for (let i = 0; i < s.count; i++) {
      this.mx[i] = s.x[i];
      this.my[i] = s.y[i];
      this.ma[i] = s.alpha[i];
      this.ms[i] = s.size[i];
      this.mr[i] = s.r[i];
      this.mg[i] = s.g[i];
      this.mb[i] = s.b[i];
      if (!keepState) {
        if (s.state[i] === ParticleState.Frozen) s.state[i] = ParticleState.Active;
        s.ox[i] = 0;
        s.oy[i] = 0;
        s.vx[i] = 0;
        s.vy[i] = 0;
      }
    }
    if (keepState) {
      // Offsets stay live; the morph source is the base position.
      for (let i = 0; i < s.count; i++) {
        this.mx[i] -= s.ox[i];
        this.my[i] -= s.oy[i];
      }
    }
    this.startMorph(duration, stagger);
  }

  private startMorph(duration: number, stagger: number, radial = false): void {
    this.morphStart = this.clock;
    this.morphDuration = duration;
    this.morphStagger = stagger;
    this.morphActive = true;
    this.morphRadial = radial;
    const b = this.targets?.bounds;
    if (b) {
      this.morphCx = b.x + b.width / 2;
      this.morphCy = b.y + b.height / 2;
      this.morphInvR = 1 / Math.max(1, Math.hypot(b.width, b.height) / 2);
    }
  }

  /* -------------------------------------------------------------- transport */

  play(): void {
    this.director.play();
    this.invalidate();
    this.emitStatus();
  }

  pause(): void {
    this.director.pause();
    this.emitStatus();
  }

  toggle(): void {
    this.director.toggle();
    this.invalidate();
    this.emitStatus();
  }

  restart(): void {
    this.director.restart();
    this.lastStage = null;
    this.invalidate();
    this.emitStatus();
  }

  seek(t: number): void {
    this.director.seek(t);
    this.invalidate();
    if (!this.running) this.renderOnce();
    this.emitStatus();
  }

  seekStage(id: StageId): void {
    this.director.seekStage(id);
    this.invalidate();
    this.emitStatus();
  }

  setSpeed(speed: number): void {
    this.director.speed = Math.max(0.1, Math.min(4, speed));
    this.emitStatus();
  }

  setLoop(loop: boolean): void {
    this.director.loop = loop;
    this.emitStatus();
  }

  /** Overrides the painted background (e.g. while recording). null = project colour. */
  setBackgroundOverride(color: string | null): void {
    if (color) this.renderer.background = color;
    else this.applyBackground();
    this.invalidate();
  }

  /* ------------------------------------------------------------ interaction */

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.updatePointer(e);
    this.pointer.down = true;
    this.pointer.id = e.pointerId;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (this.settings.interaction.mode === 'explode') {
      this.explodeAt(this.pointer.x, this.pointer.y, 1);
      this.pointer.lastBurst = this.clock;
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.updatePointer(e);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.pointer.id) {
      this.pointer.down = false;
      this.pointer.id = -1;
    }
    if (e.pointerType !== 'mouse') this.leavePointer();
  };

  private onPointerLeave = (e: PointerEvent): void => {
    if (this.pointer.down && e.pointerId === this.pointer.id) return;
    this.leavePointer();
  };

  private leavePointer(): void {
    this.pointer.inside = false;
    if (this.hoverIndex !== -1) {
      this.hoverIndex = -1;
      this.emit('hover', null);
    }
    this.invalidate();
  }

  private updatePointer(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const p = this.pointer;
    const now = this.clock;
    if (p.inside) {
      const dt = Math.max(1 / 240, now - p.lastT);
      const v = Math.hypot(x - p.x, y - p.y) / dt;
      p.speed = p.speed * 0.6 + Math.min(4000, v) * 0.4;
    }
    p.x = x;
    p.y = y;
    p.lastT = now;
    p.inside = true;
    if (this.settings.interaction.pointerTrail) {
      const last = this.trail[this.trail.length - 1];
      if (!last || Math.abs(last.x - x) + Math.abs(last.y - y) > 2) this.trail.push({ x, y, t: now });
      if (this.trail.length > 48) this.trail.shift();
    }
  }

  private attachPointer(): void {
    const c = this.canvas;
    c.addEventListener('pointerdown', this.onPointerDown);
    c.addEventListener('pointermove', this.onPointerMove);
    c.addEventListener('pointerup', this.onPointerUp);
    c.addEventListener('pointercancel', this.onPointerUp);
    c.addEventListener('pointerleave', this.onPointerLeave);
  }

  private detachPointer(): void {
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.onPointerDown);
    c.removeEventListener('pointermove', this.onPointerMove);
    c.removeEventListener('pointerup', this.onPointerUp);
    c.removeEventListener('pointercancel', this.onPointerUp);
    c.removeEventListener('pointerleave', this.onPointerLeave);
  }

  /** Radial impulse + shockwave. `power` scales radius and force. */
  explodeAt(x: number, y: number, power = 1): void {
    const s = this.store;
    if (s.count === 0) return;
    const ia = this.settings.interaction;
    const radius = ia.radius * 1.8 * power;
    this.grid.build(s.x, s.y, s.count, this.renderer.cssWidth, this.renderer.cssHeight);
    const n = this.grid.query(x, y, radius, this.queryBuf);
    const force = (0.35 + ia.strength) * 1500 * Math.sqrt(power);
    for (let k = 0; k < n; k++) {
      const i = this.queryBuf[k];
      const dx = s.x[i] - x;
      const dy = s.y[i] - y;
      const d = Math.hypot(dx, dy) || 0.001;
      let w = 1 - d / radius;
      if (w <= 0) continue;
      w = Math.pow(w, 1.25);
      if (s.state[i] === ParticleState.Frozen) this.unfreeze(i);
      const imp = w * force * (0.65 + s.seed[i] * 0.7);
      const jitter = (s.seed[i] - 0.5) * 0.5;
      s.vx[i] += (dx / d) * imp - (dy / d) * imp * jitter;
      s.vy[i] += (dy / d) * imp + (dx / d) * imp * jitter;
      s.state[i] = ParticleState.Exploding;
    }
    this.shockwaves.push({ x, y, t0: this.clock, duration: 0.9, maxRadius: radius * 1.15, color: [90, 220, 255] });
    if (this.shockwaves.length > 8) this.shockwaves.shift();
    this.glowKick = Math.min(1, this.glowKick + 0.7 * power);
    this.springCount = Math.max(this.springCount, n);
    this.invalidate();
    this.emit('explode', { x, y, power });
  }

  explodeCenter(): void {
    const b = this.targets?.bounds;
    const x = b ? b.x + b.width / 2 : this.renderer.cssWidth / 2;
    const y = b ? b.y + b.height / 2 : this.renderer.cssHeight / 2;
    this.explodeAt(x, y, 2.2);
  }

  private unfreeze(i: number): void {
    const s = this.store;
    s.state[i] = ParticleState.Active;
    s.ox[i] = this.fx[i] - s.bx[i];
    s.oy[i] = this.fy[i] - s.by[i];
    s.vx[i] = 0;
    s.vy[i] = 0;
  }

  restoreAll(): void {
    const s = this.store;
    let n = 0;
    for (let i = 0; i < s.count; i++) {
      if (s.state[i] === ParticleState.Frozen) {
        this.unfreeze(i);
        n++;
      } else s.state[i] = ParticleState.Active;
    }
    this.springCount = Math.max(this.springCount, n);
    this.invalidate();
  }

  freezeAll(): void {
    const s = this.store;
    for (let i = 0; i < s.count; i++) {
      s.state[i] = ParticleState.Frozen;
      this.fx[i] = s.x[i];
      this.fy[i] = s.y[i];
      s.vx[i] = 0;
      s.vy[i] = 0;
    }
    this.invalidate();
  }

  /* ------------------------------------------------------------------ loop */

  private tick = (ts: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.tick);
    const dt = this.lastTs ? Math.min(0.1, (ts - this.lastTs) / 1000) : 1 / 60;
    this.lastTs = ts;
    this.step(dt);
  };

  /** Advance one frame and render (skipped while the picture is static). */
  step(dt: number): void {
    this.clock += dt;
    this.update(dt, false);

    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = this.fpsFrames / this.fpsTime;
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
    this.statusTime += dt;
    if (this.statusTime >= 0.25) {
      this.statusTime = 0;
      this.emitStatus();
    }
  }

  renderOnce(): void {
    this.update(0, true);
  }

  /** Returns true when a frame was rendered. */
  private update(dt: number, force: boolean): boolean {
    const settings = this.settings;
    const cinematic = settings.mode === 'cinematic';
    const dir = this.director;

    if (cinematic && dt > 0) {
      const res = dir.advance(dt);
      if (res === 'loop') {
        this.computeReturnSpawns();
        this.emit('loop', null);
      } else if (res === 'end') {
        this.emit('complete', null);
        this.emitStatus();
      }
    }
    if (cinematic) {
      const stage = dir.sample().info.id;
      if (stage !== this.lastStage) {
        const seeking = dir.seeking || (this.lastStage === null && dir.time > 0.1);
        this.lastStage = stage;
        if (stage === 'init') {
          if (this.returnSpawns) this.computeSpawns();
          this.restoreAll();
        }
        if (!seeking) this.onStageEnter(stage);
        this.emit('stage', { stage, seeking });
        this.emitStatus();
        this.invalidate();
      }
    }

    const ptr = this.pointer;
    const ia = settings.interaction;
    const fx = settings.particles.effects;
    ptr.speed *= Math.exp(-dt * 5);
    while (this.trail.length && this.clock - this.trail[0].t > 0.5) this.trail.shift();
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const w = this.shockwaves[i];
      if (this.clock - w.t0 > w.duration) this.shockwaves.splice(i, 1);
    }
    this.glowKick *= Math.exp(-dt * 2.6);

    if (ptr.down && ia.mode === 'explode' && this.clock - ptr.lastBurst > 0.14 && ptr.speed > 220) {
      ptr.lastBurst = this.clock;
      this.explodeAt(ptr.x, ptr.y, 0.55);
    }

    // Is anything changing this frame?
    const pointerLive = !!this.options.interactive && ptr.inside &&
      (ptr.down || ia.hoverPush || ia.inspector || ia.mode === 'lens');
    let active = force || this.alwaysRender || this.forceFrames > 0 || this.morphActive || pointerLive ||
      this.springCount > 0 || this.shockwaves.length > 0 || this.trail.length > 0 || this.glowKick > 0.01 ||
      fx.noise || fx.wave || fx.sparkle ||
      Math.abs(this.parallaxX) + Math.abs(this.parallaxY) > 0.002;
    if (cinematic && dir.playing && !active) {
      const t = dir.time;
      const S = dir.starts;
      const trans = Math.max(0.15, settings.cinematic.transitionDuration);
      if (t < S.reveal + 2.2 || t > S.disintegrate - trans - 0.2) active = true;
    }
    if (active) this.lastActive = this.clock;
    // Trails need a moment to fade after the last motion.
    const settle = fx.trail ? 1.2 : 0.1;
    if (!active && this.clock - this.lastActive > settle) return false;
    if (this.forceFrames > 0) this.forceFrames--;

    // Parallax follows the pointer when depth is on.
    const W = this.renderer.cssWidth;
    const H = this.renderer.cssHeight;
    const pxTarget = settings.particles.depth && ptr.inside ? (ptr.x - W / 2) / (W / 2) : 0;
    const pyTarget = settings.particles.depth && ptr.inside ? (ptr.y - H / 2) / (H / 2) : 0;
    const pk = 1 - Math.exp(-dt * 3);
    this.parallaxX += (pxTarget - this.parallaxX) * pk;
    this.parallaxY += (pyTarget - this.parallaxY) * pk;

    this.updateBase(cinematic);
    this.updateOverlay(cinematic);
    this.integrate(dt);
    this.updateHover();
    this.renderer.render(this.store, this.prepareFrame(dt));
    return true;
  }

  private onStageEnter(stage: StageId): void {
    const b = this.targets?.bounds;
    const x = b ? b.x + b.width / 2 : this.renderer.cssWidth / 2;
    const y = b ? b.y + b.height / 2 : this.renderer.cssHeight / 2;
    const size = b ? Math.max(b.width, b.height) : 400;
    if (stage === 'reveal') {
      this.shockwaves.push({ x, y, t0: this.clock, duration: 1.4, maxRadius: size * 0.75, color: [120, 230, 255] });
    } else if (stage === 'disintegrate' && this.settings.particles.effects.explosion) {
      this.shockwaves.push({ x, y, t0: this.clock, duration: 1.1, maxRadius: size, color: [170, 140, 255] });
      this.glowKick = 1;
    }
  }

  /** Pass 1: kinematic base position, alpha, size (and morphing colour). */
  private updateBase(cinematic: boolean): void {
    const s = this.store;
    const n = s.count;
    if (n === 0) return;
    const p = this.settings.particles;
    const fx = p.effects;
    const sp = speedFor(p);
    const clock = this.clock;
    const dir = this.director;
    const t = dir.time;
    const S = dir.starts;
    const D = dir.durations;
    const appearSpan = D.appear * 0.55;
    const appearStagger = D.appear * 0.45;
    const formSpan = D.form * 0.62;
    const formStagger = D.form * 0.38;
    const disSpan = D.disintegrate * 0.5;
    const disStagger = D.disintegrate * 0.5;
    const explosive = fx.explosion;
    const noiseAmp = fx.noise ? p.noiseAmount * 3.4 : 0;
    const waveAmp = fx.wave ? 7 : 0;
    const depth = p.depth;
    const parX = this.parallaxX * 16;
    const parY = this.parallaxY * 12;

    let morphing = this.morphActive;
    const morphLen = this.morphDuration * (1 - this.morphStagger);
    const morphStagger = this.morphDuration * this.morphStagger;
    if (morphing && clock - this.morphStart > this.morphDuration + 0.05) {
      // Finished: settle colours and stop morphing.
      morphing = false;
      this.morphActive = false;
      s.r.set(this.pr.subarray(0, n));
      s.g.set(this.pg.subarray(0, n));
      s.b.set(this.pb.subarray(0, n));
    }

    const { bx, by, sx, sy, tx, ty, seed, delay, baseAlpha, baseSize, alpha, size, z, ex, ey } = s;
    const { cx, cy, sw, mx, my, ma, ms, mr, mg, mb, pr, pg, pb } = this;
    const radial = this.morphRadial;
    const mcx = this.morphCx;
    const mcy = this.morphCy;
    const minvR = this.morphInvR;
    const sr = s.r;
    const sg = s.g;
    const sbb = s.b;

    for (let i = 0; i < n; i++) {
      const dl = delay[i];
      const sd = seed[i];
      let a = 1;
      let f = 1;
      let g = 0;
      if (cinematic) {
        a = clamp01((t - S.appear - dl * appearStagger) / appearSpan);
        f = clamp01((t - S.form - dl * formStagger) / formSpan);
        g = clamp01((t - S.disintegrate - sw[i] * disStagger) / disSpan);
      }

      let px: number;
      let py: number;
      let al: number;
      let sz: number;

      if (a <= 0 || g >= 1) {
        px = g >= 1 ? tx[i] + ex[i] : sx[i];
        py = g >= 1 ? ty[i] + ey[i] : sy[i];
        al = 0;
        sz = baseSize[i];
      } else if (f >= 1 && g <= 0 && a >= 1 && noiseAmp === 0 && waveAmp === 0) {
        // At home: exactly the reconstructed image.
        px = tx[i];
        py = ty[i];
        al = baseAlpha[i];
        sz = baseSize[i];
      } else {
        const fe = f >= 1 ? 1 : easeInOutCubic(f);
        if (fe < 1) {
          const u = 1 - fe;
          const amp = 12 * u;
          const dx = Math.sin(clock * 0.9 * sp + sd * 31.4) * amp + Math.sin(clock * 0.43 * sp + sd * 12.1) * amp * 0.6;
          const dy = Math.cos(clock * 0.77 * sp + sd * 27.3) * amp + Math.cos(clock * 0.51 * sp + sd * 8.7) * amp * 0.6;
          const p0x = sx[i] + dx;
          const p0y = sy[i] + dy;
          px = u * u * p0x + 2 * u * fe * cx[i] + fe * fe * tx[i];
          py = u * u * p0y + 2 * u * fe * cy[i] + fe * fe * ty[i];
        } else {
          px = tx[i];
          py = ty[i];
        }
        const settle = fe * (1 - g);
        if (noiseAmp > 0 && settle > 0) {
          const amp = noiseAmp * settle;
          px += Math.sin(clock * 1.7 * sp + sd * 50) * amp + Math.sin(clock * 0.9 * sp + ty[i] * 0.045) * amp * 0.6;
          py += Math.cos(clock * 1.3 * sp + sd * 41) * amp + Math.cos(clock * 0.7 * sp + tx[i] * 0.04) * amp * 0.6;
        }
        if (waveAmp > 0 && settle > 0) {
          const amp = waveAmp * settle;
          py += Math.sin(tx[i] * 0.022 + clock * 2.4 * sp) * amp;
          px += Math.cos(ty[i] * 0.018 + clock * 1.8 * sp) * amp * 0.35;
        }
        const ae = easeOutCubic(a);
        const flight = Math.sin(fe * Math.PI);
        al = baseAlpha[i] * ae * (0.55 + 0.45 * fe);
        sz = baseSize[i] * (0.8 + 0.2 * fe) * (1 + 0.25 * flight);
        if (g > 0) {
          const ge = explosive ? easeOutCubic(g) : easeInCubic(g);
          const curl = 22 * g;
          px += ex[i] * ge + Math.sin(g * 6 + sd * 20) * curl;
          py += ey[i] * ge + Math.cos(g * 5 + sd * 17) * curl;
          const k = 1 - g;
          al *= k * Math.sqrt(k);
          sz *= 1 - 0.6 * g;
        }
      }

      if (depth) {
        const zz = z[i] - 0.5;
        px += parX * zz;
        py += parY * zz;
      }

      if (morphing) {
        const order = radial
          ? Math.min(1, Math.sqrt((tx[i] - mcx) * (tx[i] - mcx) + (ty[i] - mcy) * (ty[i] - mcy)) * minvR)
          : dl;
        const mk = clamp01((clock - this.morphStart - order * morphStagger) / morphLen);
        if (mk < 1) {
          const e = easeInOutCubic(mk);
          px = mx[i] + (px - mx[i]) * e;
          py = my[i] + (py - my[i]) * e;
          al = ma[i] + (al - ma[i]) * e;
          sz = ms[i] + (sz - ms[i]) * e;
          // Slight overlap mid-transition so splitting squares never open gaps.
          if (radial) sz *= 1 + 0.2 * Math.sin(Math.PI * e);
          sr[i] = mr[i] + (pr[i] - mr[i]) * e;
          sg[i] = mg[i] + (pg[i] - mg[i]) * e;
          sbb[i] = mb[i] + (pb[i] - mb[i]) * e;
        } else {
          sr[i] = pr[i];
          sg[i] = pg[i];
          sbb[i] = pb[i];
        }
      }

      bx[i] = px;
      by[i] = py;
      alpha[i] = al;
      size[i] = sz;
    }
  }

  /** Pass 2: pointer forces, spring integration and final positions. */
  private integrate(dt: number): void {
    const s = this.store;
    const n = s.count;
    this.overlayCount = 0;
    if (n === 0) {
      this.springCount = 0;
      return;
    }
    const ia = this.settings.interaction;
    const ptr = this.pointer;
    const interactive = !!this.options.interactive;
    const h = Math.min(dt, 1 / 20);
    const { x, y, bx, by, ox, oy, vx, vy, alpha, size, state, touched } = s;
    const { fx, fy, lensW } = this;
    const lens = ia.mode === 'lens';

    touched.fill(0, 0, n);

    // Hover push pauses while the inspector is on, so pixels stay put.
    const hoverPush = ia.hoverPush && !ia.inspector;
    const wantGrid = interactive && ptr.inside && (ptr.down || hoverPush || ia.inspector || lens);
    if (wantGrid) this.grid.build(x, y, n, this.renderer.cssWidth, this.renderer.cssHeight);

    if (wantGrid && (ptr.down || hoverPush || lens)) {
      const R = Math.max(10, ia.radius);
      const str = ia.strength;
      const cnt = this.grid.query(ptr.x, ptr.y, R, this.queryBuf);
      const motion = Math.min(1.4, Math.max(0.12, ptr.speed / 900));
      const mode = ia.mode;
      for (let k = 0; k < cnt; k++) {
        const i = this.queryBuf[k];
        if (alpha[i] <= 0.01) continue;
        const dx = x[i] - ptr.x;
        const dy = y[i] - ptr.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 0.001;
        const nx = dx / d;
        const ny = dy / d;
        let w = 1 - d / R;
        if (w <= 0) continue;
        if (lens) {
          touched[i] = 1;
          this.overlayBuf[this.overlayCount++] = i;
          continue;
        }
        w *= w;
        touched[i] = 1;
        if (state[i] === ParticleState.Frozen) {
          if (ptr.down && mode === 'restore') this.unfreeze(i);
          continue;
        }
        if (h <= 0) continue;
        if (ptr.down) {
          if (mode === 'repel') {
            const f = w * str * 9000 * h;
            vx[i] += nx * f;
            vy[i] += ny * f;
          } else if (mode === 'attract') {
            const f = w * str * 7000 * Math.min(1, d / 40) * h;
            vx[i] -= nx * f;
            vy[i] -= ny * f;
          } else if (mode === 'freeze') {
            state[i] = ParticleState.Frozen;
            fx[i] = x[i];
            fy[i] = y[i];
            vx[i] = 0;
            vy[i] = 0;
          } else if (mode === 'restore') {
            ox[i] *= 0.82;
            oy[i] *= 0.82;
            vx[i] *= 0.6;
            vy[i] *= 0.6;
          }
        } else if (hoverPush) {
          const f = w * str * 4200 * motion * h;
          vx[i] += nx * f;
          vy[i] += ny * f;
        }
      }
    }

    const sp = speedFor(this.settings.particles);
    const kSpring = 32 * sp;
    const damp = 2 * Math.sqrt(kSpring) * 0.55;
    let springs = 0;
    for (let i = 0; i < n; i++) {
      if (state[i] === ParticleState.Frozen) {
        x[i] = fx[i];
        y[i] = fy[i];
        continue;
      }
      let o1 = ox[i];
      let o2 = oy[i];
      let v1 = vx[i];
      let v2 = vy[i];
      if (o1 !== 0 || o2 !== 0 || v1 !== 0 || v2 !== 0) {
        if (h > 0) {
          v1 += (-kSpring * o1 - damp * v1) * h;
          v2 += (-kSpring * o2 - damp * v2) * h;
          o1 += v1 * h;
          o2 += v2 * h;
        }
        if (Math.abs(o1) + Math.abs(o2) < 0.02 && Math.abs(v1) + Math.abs(v2) < 0.05) {
          o1 = o2 = v1 = v2 = 0;
          if (state[i] === ParticleState.Exploding) state[i] = ParticleState.Active;
        } else springs++;
        ox[i] = o1;
        oy[i] = o2;
        vx[i] = v1;
        vy[i] = v2;
      }
      x[i] = bx[i] + o1;
      y[i] = by[i] + o2;
    }
    this.springCount = springs;

    if (lens && this.overlayCount > 0) {
      // Fisheye magnifier: content under the lens is zoomed by M at the centre,
      // easing to 1 at the rim: d2 = R * (1 - (1 - d / R) ^ M). Pixels grow by
      // the same local factor, so the magnified squares still tile.
      const R = Math.max(10, ia.radius);
      const M = 1 + (ptr.down ? 2.4 : 1.5) * (0.35 + ia.strength);
      const ord = this.overlaySort;
      ord.length = 0;
      for (let k = 0; k < this.overlayCount; k++) {
        const i = this.overlayBuf[k];
        const dx = x[i] - ptr.x;
        const dy = y[i] - ptr.y;
        const u = Math.sqrt(dx * dx + dy * dy) / R;
        if (u >= 1) continue;
        lensW[i] = 1 - u;
        ord.push(i);
      }
      ord.sort((p, q) => lensW[p] - lensW[q]);
      this.overlayCount = ord.length;
      for (let k = 0; k < ord.length; k++) {
        const i = ord[k];
        this.overlayBuf[k] = i;
        const u = 1 - lensW[i];
        const scale = u > 0.0005 ? (1 - Math.pow(1 - u, M)) / u : M;
        x[i] = ptr.x + (x[i] - ptr.x) * scale;
        y[i] = ptr.y + (y[i] - ptr.y) * scale;
        size[i] *= scale;
      }
    }
  }

  /** Pixel inspector: finds the pixel under the pointer. */
  private updateHover(): void {
    const ia = this.settings.interaction;
    const t = this.targets;
    if (!ia.inspector || !this.pointer.inside || !t || this.store.count === 0) {
      if (this.hoverIndex !== -1) {
        this.hoverIndex = -1;
        this.emit('hover', null);
      }
      return;
    }
    // The image cell under the pointer: an exact grid lookup.
    const c = Math.floor((this.pointer.x - t.gridX) / t.spacing);
    const r = Math.floor((this.pointer.y - t.gridY) / t.spacing);
    let best = c >= 0 && r >= 0 && c < t.cols && r < t.rows ? t.cellIndex[r * t.cols + c] : -1;
    if (best >= 0 && this.store.alpha[best] < 0.2) best = -1;
    if (best !== this.hoverIndex) {
      this.hoverIndex = best;
      this.emit('hover', best >= 0 ? this.pixelInfo(best) : null);
    }
  }

  pixelInfo(i: number): PixelInfo | null {
    const t = this.targets;
    if (!t || i < 0 || i >= this.store.count) return null;
    const [sx, sy] = cellToSource(t, t.col[i], t.row[i]);
    return {
      index: i,
      col: t.col[i],
      row: t.row[i],
      x: this.store.tx[i],
      y: this.store.ty[i],
      sourceX: sx,
      sourceY: sy,
      source: [t.r[i], t.g[i], t.b[i]],
      display: [this.pr[i], this.pg[i], this.pb[i]],
    };
  }

  /** "Reading pixel data" scan, canvas messages. */
  private updateOverlay(cinematic: boolean): void {
    this.messages.length = 0;
    this.frameData.dots = null;
    this.frameData.scanline = null;
    if (!cinematic) return;
    const dir = this.director;
    const c = this.settings.cinematic;
    const tgt = this.targets;
    const t = dir.time;
    const S = dir.starts;
    const H = this.renderer.cssHeight;
    const trans = Math.max(0.15, c.transitionDuration);
    const initEnd = S.appear;
    const fadeIn = clamp01(t / 0.3);
    const fadeOut = 1 - clamp01((t - (initEnd - trans * 0.4)) / (trans * 1.4));
    const scanAlpha = dir.cycle === 0 ? fadeIn * fadeOut : 0;
    const progress = clamp01(t / Math.max(0.05, initEnd - 0.15));

    if (scanAlpha > 0.005 && tgt && tgt.count > 0) {
      const gridH = tgt.rows * tgt.spacing;
      const gridW = tgt.cols * tgt.spacing;
      const scanY = tgt.gridY + progress * gridH;
      const d = this.dots;
      const s = this.store;
      const idx = this.scanIdx;
      const dotSize = Math.max(1.2, Math.min(2.4, tgt.spacing * 0.5));
      let m = 0;
      for (let k = 0; k < idx.length; k++) {
        const i = idx[k];
        const ty = s.ty[i];
        if (ty > scanY) continue;
        const near = clamp01(1 - (scanY - ty) / 36);
        d.x[m] = s.tx[i];
        d.y[m] = ty;
        d.alpha[m] = scanAlpha * Math.min(1, 0.1 + 0.55 * s.bright[i] + near * 0.6);
        d.size[m] = dotSize * (1 + near * 0.5);
        m++;
      }
      d.count = m;
      this.frameData.dots = d;
      const sl = this.scanline;
      sl.y = scanY;
      sl.x0 = tgt.gridX - 24;
      sl.x1 = tgt.gridX + gridW + 24;
      sl.alpha = scanAlpha * (progress < 1 ? 1 : 0);
      this.frameData.scanline = sl;
    }

    if (!c.showMessages || !tgt || tgt.count === 0) return;
    if (scanAlpha > 0.005) {
      const text = c.initMessage ? `${c.initMessage}  ${Math.round(progress * 100)}%` : `${Math.round(progress * 100)}%`;
      this.messages.push({ text, alpha: scanAlpha, y: 0.935, size: 'md', mono: true });
      if (tgt && tgt.count > 0 && H >= 460) {
        this.messages.push({
          text: `${tgt.cols} × ${tgt.rows} grid  ·  ${tgt.count.toLocaleString()} pixels`,
          alpha: scanAlpha * 0.75,
          y: 0.968,
          size: 'sm',
          mono: true,
        });
      }
    }
    if (c.finalMessage) {
      const inA = clamp01((t - S.reveal - 0.5) / 0.9);
      const outA = 1 - clamp01((t - (S.disintegrate - trans)) / trans);
      const a = easeOutCubic(inA) * outA;
      if (a > 0.005) this.messages.push({ text: c.finalMessage, alpha: a, y: 0.945, size: 'lg' });
    }
  }

  private prepareFrame(dt: number): RenderFrame {
    const p = this.settings.particles;
    const fx = p.effects;
    const f = this.frameData;
    const dir = this.director;
    f.time = this.clock;
    f.dt = dt;
    f.shape = p.shape;
    f.glow = fx.glow;
    f.glowStrength = p.glowStrength;
    let pulse = this.glowKick;
    if (this.settings.mode === 'cinematic') {
      const t = dir.time;
      const S = dir.starts;
      if (t >= S.reveal && t < S.disintegrate) pulse = Math.max(pulse, Math.exp(-(t - S.reveal) * 2.2));
    }
    f.glowPulse = pulse;
    f.blur = fx.blur;
    f.trail = fx.trail;
    f.trailLength = p.trailLength;
    f.sparkle = fx.sparkle;
    f.theme = this.theme;
    f.pointerTrail = this.options.interactive && this.settings.interaction.pointerTrail && this.trail.length > 1 ? this.trail : null;
    f.shockwaves = this.shockwaves;
    f.messages = this.messages;
    f.overlay = this.overlayCount > 0 ? this.overlayBuf : null;
    f.overlayCount = this.overlayCount;
    if (this.hoverIndex >= 0 && this.hoverIndex < this.store.count) {
      const s = this.store;
      this.highlight.x = s.x[this.hoverIndex];
      this.highlight.y = s.y[this.hoverIndex];
      this.highlight.size = s.size[this.hoverIndex];
      f.highlight = this.highlight;
    } else {
      f.highlight = null;
    }
    return f;
  }

  /* ----------------------------------------------------------------- status */

  getStatus(): EngineStatus {
    const t = this.targets;
    return {
      fps: Math.round(this.fps),
      particleCount: this.store.count,
      director: this.director.status(),
      hasImage: this.image !== null,
      grid: t && t.count > 0 ? { cols: t.cols, rows: t.rows, pitch: t.spacing } : null,
    };
  }

  private emitStatus(): void {
    if (!this.listeners.get('status')?.size) return;
    this.emit('status', this.getStatus());
  }

  /* ----------------------------------------------------------------- export */

  /** Largest scale allowed for the current canvas size. */
  maxExportScale(): number {
    const area = this.renderer.cssWidth * this.renderer.cssHeight;
    return Math.max(0.5, Math.floor(Math.sqrt(MAX_EXPORT_PIXELS / Math.max(1, area)) * 10) / 10);
  }

  exportSize(scale: number): { width: number; height: number } {
    const k = Math.min(scale, this.maxExportScale());
    return {
      width: Math.round(this.renderer.cssWidth * k),
      height: Math.round(this.renderer.cssHeight * k),
    };
  }

  async exportPNG(o: PngExportOptions): Promise<Blob> {
    const scale = Math.min(o.scale, this.maxExportScale());
    const canvas = document.createElement('canvas');
    const r = new Renderer(canvas, { forcedScale: scale, supportsFilter: this.renderer.supportsFilter });
    r.resize(this.renderer.cssWidth, this.renderer.cssHeight);
    r.background = o.background === 'canvas' ? this.settings.image.background : null;
    const s = this.store;
    const view: ParticleStore =
      o.frame === 'final'
        ? { ...s, x: s.tx, y: s.ty, alpha: s.baseAlpha, size: s.baseSize, r: this.pr, g: this.pg, b: this.pb }
        : s;
    const base = this.prepareFrame(0);
    const finalMsg = this.settings.cinematic.finalMessage;
    const frame: RenderFrame = {
      ...base,
      trail: false,
      sparkle: false,
      pointerTrail: null,
      shockwaves: [],
      dots: null,
      scanline: null,
      highlight: null,
      overlay: o.frame === 'final' ? null : base.overlay,
      glow: o.includeGlow && base.glow,
      glowPulse: 0,
      messages: o.includeMessages && finalMsg ? [{ text: finalMsg, alpha: 1, y: 0.945, size: 'lg' }] : [],
    };
    r.render(view, frame);
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode PNG.'))), 'image/png');
    });
  }

  captureStream(fps: number): MediaStream | null {
    const c = this.canvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream };
    return typeof c.captureStream === 'function' ? c.captureStream(fps) : null;
  }

  /** Keeps rendering every frame (recordings need a steady stream). */
  setAlwaysRender(on: boolean): void {
    this.alwaysRender = on;
    this.invalidate();
  }
}
