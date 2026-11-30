import type { ColorMode, PaletteId, ParticleSettings } from '../types';
import { hexToRgb } from './math';

export interface PaletteInfo {
  id: PaletteId;
  name: string;
  /** Gradient stops from shadows to highlights. */
  stops: string[];
}

export const PALETTES: PaletteInfo[] = [
  { id: 'cyber', name: 'Cyber', stops: ['#04060c', '#0d2f52', '#1fb5d6', '#8ff3ff', '#f2feff'] },
  { id: 'synthwave', name: 'Synthwave', stops: ['#0a0420', '#4c1683', '#d6337f', '#ff8a5b', '#ffe29a'] },
  { id: 'sepia', name: 'Sepia', stops: ['#140d07', '#5a3c22', '#a7794d', '#dcbc8f', '#f8eedc'] },
  { id: 'matrix', name: 'Terminal', stops: ['#010603', '#033d12', '#0f8f33', '#4cf07a', '#d8ffe2'] },
  { id: 'thermal', name: 'Thermal', stops: ['#000004', '#3b0f70', '#b63679', '#fb8761', '#fcfdbf'] },
];

export function paletteStops(id: PaletteId, custom: [string, string, string]): string[] {
  if (id === 'custom') return custom;
  return PALETTES.find((p) => p.id === id)?.stops ?? PALETTES[0].stops;
}

/** 256-entry RGB lookup table interpolating evenly between the stops. */
export function buildGradientLut(stops: string[]): Uint8Array {
  const rgb = stops.map(hexToRgb);
  const lut = new Uint8Array(256 * 3);
  const segs = Math.max(1, rgb.length - 1);
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * segs;
    const k = Math.min(segs - 1, Math.floor(t));
    const f = t - k;
    const a = rgb[k];
    const b = rgb[Math.min(rgb.length - 1, k + 1)];
    lut[i * 3] = Math.round(a[0] + (b[0] - a[0]) * f);
    lut[i * 3 + 1] = Math.round(a[1] + (b[1] - a[1]) * f);
    lut[i * 3 + 2] = Math.round(a[2] + (b[2] - a[2]) * f);
  }
  return lut;
}

/** Brightness + contrast as one per-channel tone curve. */
export function buildToneLut(brightness: number, contrast: number): Uint8Array {
  const lut = new Uint8Array(256);
  const k = contrast >= 0 ? 1 + contrast * 2 : 1 + contrast;
  const offset = brightness * 128;
  for (let i = 0; i < 256; i++) {
    const v = (i - 128) * k + 128 + offset;
    lut[i] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
  }
  return lut;
}

export interface ColorPipeline {
  mode: ColorMode;
  tone: Uint8Array;
  saturation: number;
  gradient: Uint8Array | null;
  identity: boolean;
}

export function createPipeline(p: ParticleSettings): ColorPipeline {
  return {
    mode: p.colorMode,
    tone: buildToneLut(p.brightness, p.contrast),
    saturation: p.saturation,
    gradient: p.colorMode === 'palette' ? buildGradientLut(paletteStops(p.palette, p.customPalette)) : null,
    identity: p.colorMode === 'original' && p.brightness === 0 && p.contrast === 0 && p.saturation === 0,
  };
}

const out: [number, number, number] = [0, 0, 0];

/**
 * Maps a sampled colour to its displayed colour. Never invents colour: every
 * output is derived from the input pixel (or its luminance for palettes).
 * Returns a shared tuple — copy the values before the next call.
 */
export function applyPipeline(pl: ColorPipeline, r: number, g: number, b: number): [number, number, number] {
  if (pl.identity) {
    out[0] = r;
    out[1] = g;
    out[2] = b;
    return out;
  }
  let rr = pl.tone[r];
  let gg = pl.tone[g];
  let bb = pl.tone[b];
  if (pl.mode === 'original') {
    if (pl.saturation !== 0) {
      const l = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb;
      const s = 1 + pl.saturation;
      rr = l + (rr - l) * s;
      gg = l + (gg - l) * s;
      bb = l + (bb - l) * s;
      rr = rr < 0 ? 0 : rr > 255 ? 255 : rr;
      gg = gg < 0 ? 0 : gg > 255 ? 255 : gg;
      bb = bb < 0 ? 0 : bb > 255 ? 255 : bb;
    }
    out[0] = rr;
    out[1] = gg;
    out[2] = bb;
    return out;
  }
  const l = Math.round(0.2126 * rr + 0.7152 * gg + 0.0722 * bb);
  if (pl.mode === 'grayscale' || !pl.gradient) {
    out[0] = l;
    out[1] = l;
    out[2] = l;
    return out;
  }
  const k = Math.min(255, Math.max(0, l)) * 3;
  out[0] = pl.gradient[k];
  out[1] = pl.gradient[k + 1];
  out[2] = pl.gradient[k + 2];
  return out;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export function toHex(r: number, g: number, b: number): string {
  const h = (v: number) => Math.round(v).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}
