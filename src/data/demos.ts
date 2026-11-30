import type { LoadedImage } from '../image/loadImage';
import { SimplexNoise, createRandom } from '../engine/math';

export type DemoId = 'sunset' | 'profile' | 'orb';

export interface DemoInfo {
  id: DemoId;
  name: string;
  description: string;
}

/** Sample images, painted procedurally so the app ships without assets. */
export const DEMOS: DemoInfo[] = [
  { id: 'sunset', name: 'Lake sunset', description: 'Soft gradients, reflections and haze' },
  { id: 'profile', name: 'Portrait', description: 'Side-lit profile with rim light' },
  { id: 'orb', name: 'Planet', description: 'Ringed planet over a starfield' },
];

type Pt = [number, number];

/** Closed Catmull-Rom spline through the points. */
function smoothPath(ctx: CanvasRenderingContext2D, pts: Pt[]): void {
  const n = pts.length;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    ctx.bezierCurveTo(
      p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
      p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6,
      p2[0], p2[1],
    );
  }
  ctx.closePath();
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  return [c, ctx];
}

const PROFILE: Pt[] = [
  [585, 148], [500, 156], [438, 192], [402, 250], [392, 310], [384, 348],
  [398, 372], [392, 400], [366, 448], [338, 488], [350, 506], [378, 514],
  [376, 532], [364, 552], [380, 568], [368, 586], [388, 610], [380, 640],
  [392, 676], [428, 702], [478, 716], [470, 780], [462, 860], [440, 950],
  [330, 1010], [920, 1010], [730, 930], [690, 820], [705, 735], [752, 640],
  [775, 520], [762, 380], [718, 252], [655, 180],
];

function drawProfile(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(1000, 1000);

  // Halo behind the head.
  ctx.save();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(34, 229, 255, 0.45)';
  ctx.beginPath();
  ctx.arc(575, 440, 340, Math.PI * 0.62, Math.PI * 2.32);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(139, 92, 246, 0.5)';
  ctx.beginPath();
  ctx.arc(575, 440, 372, Math.PI * 1.05, Math.PI * 1.9);
  ctx.stroke();
  const rand = createRandom(11);
  for (let i = 0; i < 26; i++) {
    const a = Math.PI * (0.62 + rand() * 1.7);
    const r = 340 + (rand() - 0.5) * 70;
    ctx.fillStyle = `rgba(150, 235, 255, ${0.35 + rand() * 0.5})`;
    ctx.beginPath();
    ctx.arc(575 + Math.cos(a) * r, 440 + Math.sin(a) * r, 2 + rand() * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Head silhouette with a front-to-back colour ramp.
  smoothPath(ctx, PROFILE);
  const ramp = ctx.createLinearGradient(330, 300, 800, 700);
  ramp.addColorStop(0, '#f2fdff');
  ramp.addColorStop(0.22, '#67e8f9');
  ramp.addColorStop(0.55, '#3b82f6');
  ramp.addColorStop(1, '#6d28d9');
  ctx.fillStyle = ramp;
  ctx.fill();

  ctx.save();
  smoothPath(ctx, PROFILE);
  ctx.clip();

  // Volume: shadow towards the back and the neck.
  const shade = ctx.createRadialGradient(760, 760, 40, 700, 700, 520);
  shade.addColorStop(0, 'rgba(8, 6, 26, 0.85)');
  shade.addColorStop(1, 'rgba(8, 6, 26, 0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 1000, 1000);
  const key = ctx.createRadialGradient(420, 330, 10, 430, 360, 260);
  key.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
  key.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = key;
  ctx.fillRect(0, 0, 1000, 1000);

  // Contour lines give the particle field texture.
  ctx.lineWidth = 2.2;
  for (let k = 1; k <= 9; k++) {
    const f = 1 - k * 0.085;
    const ox = 600;
    const oy = 470;
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.06 + (k % 2) * 0.07})`;
    smoothPath(ctx, PROFILE.map(([x, y]) => [ox + (x - ox) * f, oy + (y - oy) * f] as Pt));
    ctx.stroke();
  }

  // Features.
  ctx.fillStyle = 'rgba(4, 10, 28, 0.85)';
  ctx.save();
  ctx.translate(425, 382);
  ctx.rotate(-0.12);
  ctx.beginPath();
  ctx.ellipse(0, 0, 17, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(4, 10, 28, 0.55)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(400, 352);
  ctx.quadraticCurveTo(428, 340, 458, 352);
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(368, 569);
  ctx.quadraticCurveTo(384, 572, 404, 566);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(366, 498);
  ctx.quadraticCurveTo(378, 494, 386, 504);
  ctx.stroke();
  // Ear.
  ctx.strokeStyle = 'rgba(4, 10, 28, 0.5)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.ellipse(622, 430, 34, 62, 0.15, -Math.PI * 0.55, Math.PI * 0.75);
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(626, 432, 16, 34, 0.15, -Math.PI * 0.4, Math.PI * 0.6);
  ctx.stroke();
  ctx.restore();

  // Rim light along the face.
  ctx.save();
  smoothPath(ctx, PROFILE);
  ctx.clip();
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(225, 252, 255, 0.85)';
  ctx.beginPath();
  for (let i = 1; i <= 21; i++) {
    const [x, y] = PROFILE[i];
    if (i === 1) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
  return c;
}

function drawOrb(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(1000, 1000);
  const rand = createRandom(5);
  for (let i = 0; i < 160; i++) {
    const x = rand() * 1000;
    const y = rand() * 1000;
    const r = rand() < 0.08 ? 2.6 : 1 + rand() * 1.4;
    ctx.fillStyle = `rgba(${200 + rand() * 55}, ${220 + rand() * 35}, 255, ${0.25 + rand() * 0.6})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const cx = 500;
  const cy = 500;
  const R = 270;
  const ringGrad = ctx.createLinearGradient(80, 0, 920, 0);
  ringGrad.addColorStop(0, 'rgba(139, 92, 246, 0.2)');
  ringGrad.addColorStop(0.5, 'rgba(110, 231, 255, 0.95)');
  ringGrad.addColorStop(1, 'rgba(139, 92, 246, 0.2)');
  const drawRing = (front: boolean) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.32);
    ctx.beginPath();
    if (front) ctx.rect(-600, 0, 1200, 600);
    else ctx.rect(-600, -600, 1200, 600);
    ctx.clip();
    for (let k = 0; k < 4; k++) {
      ctx.strokeStyle = ringGrad;
      ctx.globalAlpha = 0.9 - k * 0.18;
      ctx.lineWidth = 14 - k * 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, 430 + k * 26, 96 + k * 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  };

  drawRing(false);
  const body = ctx.createRadialGradient(cx - 95, cy - 110, 20, cx, cy, R);
  body.addColorStop(0, '#f4feff');
  body.addColorStop(0.25, '#7dd3fc');
  body.addColorStop(0.62, '#4f46e5');
  body.addColorStop(1, '#170c3a');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  ctx.lineWidth = 3;
  for (let k = -3; k <= 3; k++) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + k * 70, Math.sqrt(Math.max(0, R * R - (k * 70) ** 2)), 18, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * R * 0.8;
    ctx.fillStyle = 'rgba(10, 8, 40, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 14 + rand() * 30, 10 + rand() * 20, rand(), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  drawRing(true);
  return c;
}

function ridge(noise: SimplexNoise, x: number, base: number, amp: number, freq: number, seed: number): number {
  return (
    base -
    amp * (0.55 * (noise.noise2D(x * freq, seed) * 0.5 + 0.5) +
      0.3 * (noise.noise2D(x * freq * 2.3, seed + 7) * 0.5 + 0.5) +
      0.15 * (noise.noise2D(x * freq * 5.1, seed + 13) * 0.5 + 0.5))
  );
}

function drawSunset(): HTMLCanvasElement {
  const W = 1600;
  const H = 1000;
  const horizon = 640;
  const [c, ctx] = makeCanvas(W, H);
  const noise = new SimplexNoise(21);
  const rand = createRandom(8);

  // Sky.
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#0d0a2b');
  sky.addColorStop(0.28, '#2c1458');
  sky.addColorStop(0.52, '#7a2a6d');
  sky.addColorStop(0.72, '#d64d5c');
  sky.addColorStop(0.88, '#ff8f57');
  sky.addColorStop(1, '#ffc977');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, horizon);
  for (let i = 0; i < 220; i++) {
    const y = rand() * horizon * 0.45;
    ctx.fillStyle = `rgba(255, 245, 230, ${(0.15 + rand() * 0.7) * (1 - y / (horizon * 0.45))})`;
    ctx.fillRect(rand() * W, y, rand() < 0.1 ? 2.4 : 1.4, rand() < 0.1 ? 2.4 : 1.4);
  }

  // Wispy clouds lit from below.
  for (let k = 0; k < 7; k++) {
    const cy = 170 + k * 52 + rand() * 30;
    const cx = rand() * W;
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 420);
    g.addColorStop(0, `rgba(255, ${150 + k * 12}, ${120 + k * 6}, ${0.18 + rand() * 0.1})`);
    g.addColorStop(1, 'rgba(255, 150, 120, 0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, 0.12);
    ctx.translate(-cx, -cy);
    ctx.fillStyle = g;
    ctx.fillRect(cx - 420, cy - 420, 840, 840);
    ctx.restore();
  }

  // Sun and its glow.
  const sx = 820;
  const sy = horizon - 60;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(sx, sy, 20, sx, sy, 520);
  glow.addColorStop(0, 'rgba(255, 220, 160, 0.9)');
  glow.addColorStop(0.25, 'rgba(255, 160, 100, 0.35)');
  glow.addColorStop(1, 'rgba(255, 120, 90, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, horizon);
  ctx.restore();
  const disc = ctx.createRadialGradient(sx, sy - 20, 10, sx, sy, 118);
  disc.addColorStop(0, '#fffbe8');
  disc.addColorStop(0.7, '#ffe2a0');
  disc.addColorStop(1, '#ffb36b');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(sx, sy, 112, 0, Math.PI * 2);
  ctx.fill();

  // Mountain layers with atmospheric haze.
  const layers = [
    { base: horizon + 4, amp: 250, freq: 0.0016, seed: 1, top: '#8a3f74', bottom: '#6b2f63', haze: 0.0 },
    { base: horizon + 6, amp: 190, freq: 0.0024, seed: 2, top: '#55245a', bottom: '#3d1a48', haze: 0.12 },
    { base: horizon + 8, amp: 120, freq: 0.0036, seed: 3, top: '#2a1235', bottom: '#1c0c26', haze: 0.08 },
  ];
  for (const L of layers) {
    ctx.beginPath();
    ctx.moveTo(0, horizon + 10);
    for (let x = 0; x <= W; x += 4) ctx.lineTo(x, ridge(noise, x, L.base, L.amp, L.freq, L.seed));
    ctx.lineTo(W, horizon + 10);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, L.base - L.amp, 0, horizon);
    g.addColorStop(0, L.top);
    g.addColorStop(1, L.bottom);
    ctx.fillStyle = g;
    ctx.fill();
    if (L.haze > 0) {
      const hz = ctx.createLinearGradient(0, horizon - 140, 0, horizon + 10);
      hz.addColorStop(0, 'rgba(255, 140, 110, 0)');
      hz.addColorStop(1, `rgba(255, 140, 110, ${L.haze})`);
      ctx.fillStyle = hz;
      ctx.fillRect(0, horizon - 140, W, 150);
    }
  }

  // Lake: darker mirrored sky.
  const lake = ctx.createLinearGradient(0, horizon, 0, H);
  lake.addColorStop(0, '#e2795e');
  lake.addColorStop(0.18, '#8b3466');
  lake.addColorStop(0.55, '#33164f');
  lake.addColorStop(1, '#0c0820');
  ctx.fillStyle = lake;
  ctx.fillRect(0, horizon, W, H - horizon);
  // Mirrored mountains, softened.
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  for (let x = 0; x <= W; x += 4) {
    const top = ridge(noise, x, horizon + 8, 120, 0.0036, 3);
    ctx.lineTo(x, horizon + (horizon + 8 - top) * 0.6);
  }
  ctx.lineTo(W, horizon);
  ctx.closePath();
  ctx.fillStyle = '#1a0b24';
  ctx.fill();
  ctx.restore();

  // Sun path: broken ripples on the water.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let y = horizon + 6; y < H; y += 5 + (y - horizon) * 0.03) {
    const depth = (y - horizon) / (H - horizon);
    const half = 70 + depth * 160;
    const segs = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < segs; k++) {
      const w = (0.2 + rand() * 0.6) * half;
      const x = sx + (rand() - 0.5) * half * 1.8;
      ctx.fillStyle = `rgba(255, ${200 - depth * 80}, ${140 - depth * 60}, ${0.55 * (1 - depth) + 0.05})`;
      ctx.fillRect(x - w / 2, y, w, 2 + depth * 2.5);
    }
  }
  ctx.restore();

  // Foreground shore.
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 6) ctx.lineTo(x, ridge(noise, x, H + 20, 90, 0.004, 9) + (x < W * 0.35 ? 0 : 60));
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = '#07050f';
  ctx.fill();
  return c;
}

const cache = new Map<DemoId, HTMLCanvasElement>();

export function getDemoCanvas(id: DemoId): HTMLCanvasElement {
  let c = cache.get(id);
  if (!c) {
    c = id === 'orb' ? drawOrb() : id === 'profile' ? drawProfile() : drawSunset();
    cache.set(id, c);
  }
  return c;
}

export function loadDemo(id: DemoId): LoadedImage {
  const source = getDemoCanvas(id);
  const info = DEMOS.find((d) => d.id === id) ?? DEMOS[0];
  return {
    source,
    width: source.width,
    height: source.height,
    name: info.name,
    blob: null,
    kind: 'demo',
    demoId: id,
  };
}

const thumbCache = new Map<DemoId, string>();

/** Small preview on the app background colour, as a data URL. */
export function demoThumbnail(id: DemoId, size = 160): string {
  const hit = thumbCache.get(id);
  if (hit) return hit;
  const src = getDemoCanvas(id);
  const ratio = size / Math.max(src.width, src.height);
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#0b0d13';
  ctx.fillRect(0, 0, size, size);
  const w = src.width * ratio;
  const h = src.height * ratio;
  ctx.drawImage(src, (size - w) / 2, (size - h) / 2, w, h);
  const url = c.toDataURL('image/png');
  thumbCache.set(id, url);
  return url;
}
