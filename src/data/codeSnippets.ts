import type { CodeLanguage, ColorMode, ProjectSettings } from '../types';
import { paletteStops } from '../engine/color';
import { pixelEdge, spacingFor } from '../state/defaults';

export const LANGUAGE_LABELS: Record<CodeLanguage, string> = {
  python: 'Python',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  html: 'HTML',
};

export const LANGUAGE_FILES: Record<CodeLanguage, string> = {
  python: 'reconstruct.py',
  javascript: 'reconstruct.js',
  typescript: 'reconstruct.ts',
  html: 'reconstruct.html',
};

interface Params {
  pitch: number;
  pixel: number;
  contrast: number;
  brightness: number;
  mode: ColorMode;
  palette: string[];
  circle: boolean;
  assemble: number;
  radius: number;
  push: number;
  background: string;
}

const r2 = (v: number, d = 2) => Number(v.toFixed(d));

function params(s: ProjectSettings): Params {
  const p = s.particles;
  const pitch = r2(spacingFor(p), 1);
  return {
    pitch,
    pixel: r2(pixelEdge(p, pitch), 1),
    contrast: r2(p.contrast >= 0 ? 1 + p.contrast * 2 : 1 + p.contrast),
    brightness: Math.round(p.brightness * 128),
    mode: p.colorMode,
    palette: paletteStops(p.palette, p.customPalette),
    circle: p.shape === 'circle',
    assemble: r2(s.cinematic.formationDuration, 1),
    radius: Math.round(s.interaction.radius),
    push: r2(2 + s.interaction.strength * 8, 1),
    background: s.image.background,
  };
}

const hexToTuple = (hex: string) => {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return `(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

/* ---------------------------------------------------------------- Python */

function python(v: Params): string {
  const pal = v.palette.map(hexToTuple).join(', ');
  const draw = v.circle
    ? '            pygame.draw.circle(screen, p["color"], (int(x), int(y)), max(1, int(PIXEL / 2)))'
    : '            screen.fill(p["color"], (int(x - PIXEL / 2), int(y - PIXEL / 2), math.ceil(PIXEL), math.ceil(PIXEL)))';
  return `"""CODEMOTION - pixel reconstruction (Python + Pillow + pygame).

Every square is one cell of the photo: its colour is the average of the
image area it covers. Smaller PITCH = more pixels = more detail.
"""
import math
import random

import pygame
from PIL import Image

PITCH = ${v.pitch}          # px between pixel centres (sampling interval)
PIXEL = ${v.pixel}          # square edge in px (PITCH = seamless)
CONTRAST = ${v.contrast}       # 1 = unchanged
BRIGHTNESS = ${v.brightness}       # added to each channel
MODE = "${v.mode}"     # original | grayscale | palette
PALETTE = [${pal}]
ASSEMBLE_SECONDS = ${v.assemble}
RADIUS, PUSH = ${v.radius}, ${v.push}
BACKGROUND = ${hexToTuple(v.background)}
WIDTH, HEIGHT = 1280, 800


def tone(c):
    return max(0, min(255, int((c - 128) * CONTRAST + 128 + BRIGHTNESS)))


def colour(r, g, b):
    r, g, b = tone(r), tone(g), tone(b)
    if MODE == "original":
        return (r, g, b)
    lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
    if MODE == "grayscale":
        v = int(lum * 255)
        return (v, v, v)
    t = lum * (len(PALETTE) - 1)
    k = min(int(t), len(PALETTE) - 2)
    f = t - k
    a, b2 = PALETTE[k], PALETTE[k + 1]
    return tuple(int(a[i] + (b2[i] - a[i]) * f) for i in range(3))


def sample(path):
    img = Image.open(path).convert("RGBA")
    scale = min(WIDTH / img.width, HEIGHT / img.height) * 0.84
    cols = max(1, int(img.width * scale / PITCH))
    rows = max(1, int(img.height * scale / PITCH))
    # BOX = exact area average: each output pixel is the mean of its cell.
    cells = img.resize((cols, rows), Image.BOX)
    ox = (WIDTH - cols * PITCH) / 2
    oy = (HEIGHT - rows * PITCH) / 2
    pixels = []
    for row in range(rows):
        for col in range(cols):
            r, g, b, a = cells.getpixel((col, row))
            if a < 25:
                continue
            pixels.append({
                "tx": ox + (col + 0.5) * PITCH, "ty": oy + (row + 0.5) * PITCH,
                "sx": random.uniform(0, WIDTH), "sy": random.uniform(0, HEIGHT),
                "ox": 0.0, "oy": 0.0, "vx": 0.0, "vy": 0.0,
                "delay": random.random() * 0.4,
                "color": colour(r, g, b),
            })
    return pixels


def ease(t):
    return 4 * t ** 3 if t < 0.5 else 1 - (-2 * t + 2) ** 3 / 2


def main(path="photo.jpg"):
    pygame.init()
    screen = pygame.display.set_mode((WIDTH, HEIGHT))
    clock = pygame.time.Clock()
    pixels = sample(path)
    start = pygame.time.get_ticks()
    running = True
    while running:
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                running = False
        mx, my = pygame.mouse.get_pos()
        t = (pygame.time.get_ticks() - start) / 1000 / ASSEMBLE_SECONDS
        screen.fill(BACKGROUND)
        for p in pixels:
            k = ease(min(1.0, max(0.0, (t - p["delay"]) / 0.6)))
            dx, dy = p["tx"] - mx, p["ty"] - my
            d = math.hypot(dx, dy)
            if 0 < d < RADIUS:
                f = (1 - d / RADIUS) ** 2 * PUSH
                p["vx"] += dx / d * f
                p["vy"] += dy / d * f
            p["vx"] = (p["vx"] - p["ox"] * 0.08) * 0.86
            p["vy"] = (p["vy"] - p["oy"] * 0.08) * 0.86
            p["ox"] += p["vx"]
            p["oy"] += p["vy"]
            x = p["sx"] + (p["tx"] - p["sx"]) * k + p["ox"]
            y = p["sy"] + (p["ty"] - p["sy"]) * k + p["oy"]
${draw}
        pygame.display.flip()
        clock.tick(60)
    pygame.quit()


if __name__ == "__main__":
    main()
`;
}

/* ------------------------------------------------------ JS / TS / HTML */

function jsCore(v: Params, typed: boolean): string {
  const T = (t: string) => (typed ? t : '');
  const pal = v.palette.map((h) => `'${h}'`).join(', ');
  const iface = typed
    ? `interface Pixel {
  tx: number; ty: number;   // home: centre of its grid cell
  sx: number; sy: number;   // scattered start position
  ox: number; oy: number;   // pointer offset
  vx: number; vy: number;
  delay: number;
  color: string;            // averaged colour of the cell
}

`
    : '';
  const draw = v.circle
    ? `      ctx.beginPath();
      ctx.arc(x, y, PIXEL / 2, 0, Math.PI * 2);
      ctx.fill();`
    : `      ctx.fillRect(x - PIXEL / 2, y - PIXEL / 2, PIXEL, PIXEL);`;
  return `const PITCH = ${v.pitch};        // px between pixel centres (sampling interval)
const PIXEL = ${v.pixel};        // square edge in px (PITCH = seamless)
const CONTRAST = ${v.contrast};     // 1 = unchanged
const BRIGHTNESS = ${v.brightness};     // added to each channel
const MODE = '${v.mode}';   // 'original' | 'grayscale' | 'palette'
const PALETTE = [${pal}];
const ASSEMBLE_SECONDS = ${v.assemble};
const RADIUS = ${v.radius};
const PUSH = ${v.push};
const BACKGROUND = '${v.background}';

${iface}const tone = (c${T(': number')}) => Math.max(0, Math.min(255, (c - 128) * CONTRAST + 128 + BRIGHTNESS));
const hex = (h${T(': string')}) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const STOPS = PALETTE.map(hex);

function colour(r${T(': number')}, g${T(': number')}, b${T(': number')})${T(': string')} {
  r = tone(r); g = tone(g); b = tone(b);
  if (MODE === 'original') return \`rgb(\${r | 0},\${g | 0},\${b | 0})\`;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (MODE === 'grayscale') return \`rgb(\${(lum * 255) | 0},\${(lum * 255) | 0},\${(lum * 255) | 0})\`;
  const t = lum * (STOPS.length - 1);
  const k = Math.min(STOPS.length - 2, Math.floor(t));
  const f = t - k;
  const c = STOPS[k].map((v, i) => (v + (STOPS[k + 1][i] - v) * f) | 0);
  return \`rgb(\${c[0]},\${c[1]},\${c[2]})\`;
}

export function reconstruct(canvas${T(': HTMLCanvasElement')}, image${T(': CanvasImageSource & { width: number; height: number }')}) {
  const ctx = canvas.getContext('2d')${typed ? '!' : ''};
  const pointer = { x: -1e4, y: -1e4 };
  let pixels${T(': Pixel[]')} = [];
  let start = performance.now();
  let frameId = 0;

  function resize() {
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = canvas.clientWidth * dpr;
    canvas.height = canvas.clientHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sample();
  }

  // 1. Lay the image out, 2. shrink it so each output pixel is one grid
  // cell (the browser averages the cell), 3. read it with getImageData().
  function sample() {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    const scale = Math.min(W / image.width, H / image.height) * 0.84;
    const cols = Math.max(1, Math.floor((image.width * scale) / PITCH));
    const rows = Math.max(1, Math.floor((image.height * scale) / PITCH));
    const off = document.createElement('canvas');
    off.width = cols;
    off.height = rows;
    const octx = off.getContext('2d')${typed ? '!' : ''};
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(image, 0, 0, cols, rows);
    const data = octx.getImageData(0, 0, cols, rows).data;
    const ox = (W - cols * PITCH) / 2, oy = (H - rows * PITCH) / 2;
    pixels = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const i = (row * cols + col) * 4;
        if (data[i + 3] < 25) continue;
        pixels.push({
          tx: ox + (col + 0.5) * PITCH, ty: oy + (row + 0.5) * PITCH,
          sx: Math.random() * W, sy: Math.random() * H,
          ox: 0, oy: 0, vx: 0, vy: 0,
          delay: Math.random() * 0.4,
          color: colour(data[i], data[i + 1], data[i + 2]),
        });
      }
    }
    start = performance.now();
  }

  const ease = (t${T(': number')}) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

  function frame(now${T(': number')}) {
    const t = (now - start) / 1000 / ASSEMBLE_SECONDS;
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    for (const p of pixels) {
      const k = ease(Math.min(1, Math.max(0, (t - p.delay) / 0.6)));
      const dx = p.tx - pointer.x, dy = p.ty - pointer.y;
      const d = Math.hypot(dx, dy);
      if (d > 0 && d < RADIUS) {
        const f = (1 - d / RADIUS) ** 2 * PUSH;
        p.vx += (dx / d) * f;
        p.vy += (dy / d) * f;
      }
      p.vx = (p.vx - p.ox * 0.08) * 0.86;
      p.vy = (p.vy - p.oy * 0.08) * 0.86;
      p.ox += p.vx;
      p.oy += p.vy;
      const x = p.sx + (p.tx - p.sx) * k + p.ox;
      const y = p.sy + (p.ty - p.sy) * k + p.oy;
      ctx.fillStyle = p.color;
${draw}
    }
    frameId = requestAnimationFrame(frame);
  }

  const onMove = (e${T(': PointerEvent')}) => {
    const r = canvas.getBoundingClientRect();
    pointer.x = e.clientX - r.left;
    pointer.y = e.clientY - r.top;
  };
  canvas.addEventListener('pointermove', onMove);
  addEventListener('resize', resize);
  resize();
  frameId = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(frameId);
    canvas.removeEventListener('pointermove', onMove);
    removeEventListener('resize', resize);
  };
}
`;
}

function javascript(v: Params): string {
  return `// CODEMOTION - pixel reconstruction (vanilla JavaScript, ES module)
// Usage: reconstruct(document.querySelector('canvas'), imageElement)

${jsCore(v, false)}`;
}

function typescript(v: Params): string {
  return `// CODEMOTION - pixel reconstruction (TypeScript)
// Usage: const stop = reconstruct(canvas, await loadImage(url));

${jsCore(v, true)}`;
}

function html(v: Params): string {
  const core = jsCore(v, false).replace('export function', 'function');
  const indented = core
    .split('\n')
    .map((l) => (l ? `    ${l}` : l))
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>CODEMOTION - pixel reconstruction</title>
  <style>
    html, body { margin: 0; height: 100%; background: ${v.background}; color: #b4bccb; font: 14px system-ui; }
    canvas { display: block; width: 100vw; height: 100vh; }
    label { position: fixed; top: 16px; left: 16px; z-index: 1; }
  </style>
</head>
<body>
  <label>Pick a photo: <input type="file" accept="image/*" id="file"></label>
  <canvas id="stage"></canvas>
  <script>
${indented}
    let stop = null;
    document.getElementById('file').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const img = new Image();
      img.onload = () => {
        if (stop) stop();
        stop = reconstruct(document.getElementById('stage'), img);
      };
      img.src = URL.createObjectURL(file);
    });
  </script>
</body>
</html>
`;
}

export function buildCode(language: CodeLanguage, settings: ProjectSettings): string {
  const v = params(settings);
  switch (language) {
    case 'python':
      return python(v);
    case 'javascript':
      return javascript(v);
    case 'html':
      return html(v);
    default:
      return typescript(v);
  }
}
