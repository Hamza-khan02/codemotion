import { Circle, Frame, Grid3x3, Palette, RotateCcw, ScanSearch, Square, WandSparkles } from 'lucide-react';
import type { ColorMode, DensityPreset, ImageFit, PaletteId, ParticleSettings, ParticleShape } from '../../../types';
import { useSettings } from '../../../state/store';
import {
  DEFAULT_BACKGROUND,
  MAX_PIXELS_LIMIT,
  MAX_SPACING,
  MIN_SPACING,
  pixelEdge,
  spacingFor,
} from '../../../state/defaults';
import { PALETTES, paletteStops } from '../../../engine/color';
import { getDeviceProfile } from '../../../utils/device';
import { Button } from '../../ui/Button';
import { ColorField, Section, Segmented, Slider, Toggle } from '../../ui/Controls';
import { useStudio } from '../StudioContext';

const signed = (v: number) => (Math.abs(v) < 0.005 ? '0' : `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}`);
const pct = (v: number) => `${Math.round(v * 100)}%`;

interface Look {
  name: string;
  hint: string;
  patch: (p: ParticleSettings) => Partial<ParticleSettings>;
}

const neutral = { brightness: 0, contrast: 0, saturation: 0 };

const LOOKS: Look[] = [
  {
    name: 'Photo',
    hint: 'Seamless squares, true colour',
    patch: (p) => ({
      ...neutral, density: 'high', pixelSize: 1, pixelGap: 0, shape: 'square', colorMode: 'original',
      sizeByBrightness: false, effects: { ...p.effects, glow: false },
    }),
  },
  {
    name: 'Mosaic',
    hint: 'Tiles with crisp grout lines',
    patch: (p) => ({
      ...neutral, density: 'custom', customSpacing: 9, pixelSize: 1, pixelGap: 1.5, shape: 'square',
      colorMode: 'original', sizeByBrightness: false, effects: { ...p.effects, glow: false },
    }),
  },
  {
    name: 'LED wall',
    hint: 'Round diodes with bloom',
    patch: (p) => ({
      ...neutral, density: 'custom', customSpacing: 7, pixelSize: 0.86, pixelGap: 0, shape: 'circle',
      colorMode: 'original', sizeByBrightness: false, glowStrength: 0.55, effects: { ...p.effects, glow: true },
    }),
  },
  {
    name: 'Halftone',
    hint: 'Dots sized by brightness',
    patch: (p) => ({
      ...neutral, contrast: 0.15, density: 'custom', customSpacing: 7, pixelSize: 1.3, pixelGap: 0, shape: 'circle',
      colorMode: 'grayscale', sizeByBrightness: true, effects: { ...p.effects, glow: false },
    }),
  },
  {
    name: '8-bit',
    hint: 'Chunky retro pixels',
    patch: (p) => ({
      ...neutral, contrast: 0.12, saturation: 0.25, density: 'custom', customSpacing: 16, pixelSize: 1, pixelGap: 0,
      shape: 'square', colorMode: 'original', sizeByBrightness: false, effects: { ...p.effects, glow: false },
    }),
  },
  {
    name: 'Noir',
    hint: 'High-contrast monochrome',
    patch: () => ({ brightness: -0.04, contrast: 0.32, saturation: 0, colorMode: 'grayscale', sizeByBrightness: false }),
  },
];

const BACKGROUNDS = [
  { name: 'Ink', value: DEFAULT_BACKGROUND },
  { name: 'Graphite', value: '#16181d' },
  { name: 'Midnight', value: '#0a1124' },
  { name: 'Plum', value: '#170b20' },
  { name: 'Paper', value: '#f2efe8' },
  { name: 'White', value: '#ffffff' },
];

function ramp(stops: string[]): string {
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

export function PixelsTab() {
  const { settings, update, setEffect } = useSettings();
  const { status } = useStudio();
  const p = settings.particles;
  const img = settings.image;
  const pitch = spacingFor(p);
  const actualPitch = status?.grid?.pitch ?? pitch;
  const capped = actualPitch > pitch + 0.05;
  const edge = pixelEdge(p, actualPitch);
  const device = getDeviceProfile();
  const adjusted = p.brightness !== 0 || p.contrast !== 0 || p.saturation !== 0;
  const placed = img.scale !== 1 || img.offsetX !== 0 || img.offsetY !== 0 || img.fit !== 'contain';

  return (
    <>
      <Section title="Looks" icon={WandSparkles}>
        <div className="looks">
          {LOOKS.map((look) => (
            <button key={look.name} type="button" className="look" onClick={() => update('particles', look.patch(p))}>
              <strong>{look.name}</strong>
              <span>{look.hint}</span>
            </button>
          ))}
        </div>
      </Section>

      <Section title="Pixel grid" icon={Grid3x3}>
        <Segmented<Exclude<DensityPreset, 'custom'>>
          label="Pixel Density"
          size="sm"
          value={p.density === 'custom' ? null : p.density}
          onChange={(density) => update('particles', { density })}
          options={[
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
            { value: 'high', label: 'High' },
            { value: 'ultra', label: 'Ultra' },
          ]}
        />
        <Slider
          label="Fine density"
          value={100 / pitch}
          min={100 / MAX_SPACING}
          max={100 / MIN_SPACING}
          step={0.1}
          format={() => `${pitch.toFixed(1)} px grid`}
          onChange={(v) => update('particles', { density: 'custom', customSpacing: Math.round((100 / v) * 10) / 10 }, 'density')}
          hint={
            capped
              ? `Limited to a ${actualPitch.toFixed(1)} px grid by the pixel limit (Sampling ↓).`
              : 'Smaller grid = more pixels = a more detailed, accurate photo.'
          }
        />
        {status?.grid && (
          <div className="stat-grid" style={{ marginTop: 12 }}>
            <div className="stat">
              <span className="stat__label">Pixels</span>
              <span className="stat__value">{status.particleCount.toLocaleString()}</span>
            </div>
            <div className="stat">
              <span className="stat__label">Grid</span>
              <span className="stat__value">
                {status.grid.cols}×{status.grid.rows}
              </span>
            </div>
            <div className="stat">
              <span className="stat__label">FPS</span>
              <span className="stat__value">{status.fps}</span>
            </div>
          </div>
        )}
        <div style={{ height: 14 }} />
        <Slider
          label="Pixel Size"
          value={p.pixelSize}
          min={0.15}
          max={1.6}
          step={0.01}
          format={pct}
          onChange={(pixelSize) => update('particles', { pixelSize }, 'pixelSize')}
          hint={`${edge.toFixed(1)} px squares · 100% makes neighbours touch.`}
        />
        <Slider
          label="Pixel Spacing"
          value={p.pixelGap}
          min={0}
          max={6}
          step={0.25}
          format={(v) => (v === 0 ? 'none' : `${v} px`)}
          onChange={(pixelGap) => update('particles', { pixelGap }, 'pixelGap')}
          hint="Gap between neighbouring pixels."
        />
        <div style={{ height: 14 }} />
        <Segmented<ParticleShape>
          label="Pixel Shape"
          value={p.shape}
          onChange={(shape) => update('particles', { shape })}
          options={[
            { value: 'square', label: 'Square', icon: Square },
            { value: 'circle', label: 'Circle', icon: Circle },
          ]}
        />
        <div style={{ height: 10 }} />
        <Toggle
          label="Halftone"
          description="Pixel size follows brightness."
          checked={p.sizeByBrightness}
          onChange={(sizeByBrightness) => update('particles', { sizeByBrightness })}
        />
      </Section>

      <Section
        title="Colour"
        icon={Palette}
        aside={
          adjusted ? (
            <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => update('particles', neutral)}>
              Reset
            </Button>
          ) : null
        }
      >
        <Segmented<ColorMode>
          label="Colour mode"
          size="sm"
          value={p.colorMode}
          onChange={(colorMode) => update('particles', { colorMode })}
          options={[
            { value: 'original', label: 'Original' },
            { value: 'grayscale', label: 'Grayscale' },
            { value: 'palette', label: 'Palette' },
          ]}
        />
        {p.colorMode === 'palette' && (
          <>
            <div style={{ height: 12 }} />
            <div className="swatches" role="radiogroup" aria-label="Palette">
              {[...PALETTES.map((x) => ({ id: x.id, name: x.name })), { id: 'custom' as PaletteId, name: 'Custom' }].map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="radio"
                  aria-checked={p.palette === x.id}
                  className={`swatch-opt${p.palette === x.id ? ' is-active' : ''}`}
                  onClick={() => update('particles', { palette: x.id })}
                >
                  <span className="swatch-opt__ramp" style={{ background: ramp(paletteStops(x.id, p.customPalette)) }} />
                  {x.name}
                </button>
              ))}
            </div>
            <p className="field__hint" style={{ marginTop: 8 }}>
              Each pixel's brightness is mapped onto the palette, so the photo stays recognisable.
            </p>
            {p.palette === 'custom' && (
              <div style={{ marginTop: 12 }}>
                {(['Shadows', 'Midtones', 'Highlights'] as const).map((label, k) => (
                  <ColorField
                    key={label}
                    label={label}
                    value={p.customPalette[k]}
                    onChange={(v) => {
                      const next = [...p.customPalette] as [string, string, string];
                      next[k] = v;
                      update('particles', { customPalette: next, palette: 'custom' }, `palette${k}`);
                    }}
                  />
                ))}
              </div>
            )}
          </>
        )}
        <div style={{ height: 14 }} />
        <Slider
          label="Brightness"
          value={p.brightness}
          min={-1}
          max={1}
          step={0.01}
          format={signed}
          onChange={(brightness) => update('particles', { brightness }, 'brightness')}
        />
        <Slider
          label="Contrast"
          value={p.contrast}
          min={-1}
          max={1}
          step={0.01}
          format={signed}
          onChange={(contrast) => update('particles', { contrast }, 'contrast')}
        />
        <Slider
          label="Saturation"
          value={p.saturation}
          min={-1}
          max={1}
          step={0.01}
          format={signed}
          disabled={p.colorMode !== 'original'}
          onChange={(saturation) => update('particles', { saturation }, 'saturation')}
        />
        <div style={{ height: 14 }} />
        <Toggle label="Glow" description="Soft bloom around bright pixels." checked={p.effects.glow} onChange={(on) => setEffect('glow', on)} />
        {p.effects.glow && (
          <Slider
            label="Glow strength"
            value={p.glowStrength}
            min={0}
            max={1}
            step={0.01}
            format={pct}
            onChange={(glowStrength) => update('particles', { glowStrength }, 'glowStrength')}
          />
        )}
      </Section>

      <Section
        title="Canvas"
        icon={Frame}
        aside={
          placed ? (
            <Button
              size="sm"
              variant="ghost"
              icon={RotateCcw}
              onClick={() => update('image', { scale: 1, offsetX: 0, offsetY: 0, fit: 'contain' })}
            >
              Reset
            </Button>
          ) : null
        }
      >
        <div className="field">
          <span className="field__label">Background</span>
          <div className="bg-swatches">
            {BACKGROUNDS.map((b) => (
              <button
                key={b.value}
                type="button"
                className={`bg-swatch${img.background.toLowerCase() === b.value ? ' is-active' : ''}`}
                style={{ background: b.value }}
                aria-label={`${b.name} background`}
                title={b.name}
                onClick={() => update('image', { background: b.value })}
              />
            ))}
          </div>
        </div>
        <ColorField label="Custom background" value={img.background} onChange={(background) => update('image', { background }, 'background')} />
        <div style={{ height: 14 }} />
        <Slider
          label="Image Scale"
          value={img.scale}
          min={0.25}
          max={3}
          step={0.01}
          format={pct}
          onChange={(scale) => update('image', { scale }, 'scale')}
        />
        <Segmented<ImageFit>
          label="Fit"
          size="sm"
          value={img.fit}
          onChange={(fit) => update('image', { fit })}
          options={[
            { value: 'contain', label: 'Whole image' },
            { value: 'cover', label: 'Fill canvas' },
          ]}
        />
        <Slider
          label="Horizontal position"
          value={img.offsetX}
          min={-0.5}
          max={0.5}
          step={0.005}
          format={signed}
          onChange={(offsetX) => update('image', { offsetX }, 'offsetX')}
        />
        <Slider
          label="Vertical position"
          value={img.offsetY}
          min={-0.5}
          max={0.5}
          step={0.005}
          format={signed}
          onChange={(offsetY) => update('image', { offsetY }, 'offsetY')}
        />
      </Section>

      <Section title="Sampling" icon={ScanSearch} defaultOpen={false}>
        <Slider
          label="Pixel limit"
          value={p.maxParticles}
          min={5000}
          max={MAX_PIXELS_LIMIT}
          step={5000}
          format={(v) => `${Math.round(v / 1000)}k`}
          onChange={(maxParticles) => update('particles', { maxParticles }, 'maxParticles')}
          hint={`Safety cap for very dense grids. This device's default is ${Math.round(device.maxParticles / 1000)}k.`}
        />
        <Slider
          label="Skip dark cells"
          value={p.brightnessThreshold}
          min={0}
          max={0.6}
          step={0.01}
          format={(v) => (v === 0 ? 'off' : `< ${Math.round(v * 100)}%`)}
          onChange={(brightnessThreshold) => update('particles', { brightnessThreshold }, 'brightnessThreshold')}
          hint="Leaves very dark cells empty — handy for photos on black. Keep off for a faithful reconstruction."
        />
        <Slider
          label="Skip transparent cells"
          value={p.alphaThreshold}
          min={0}
          max={1}
          step={0.01}
          format={pct}
          onChange={(alphaThreshold) => update('particles', { alphaThreshold }, 'alphaThreshold')}
        />
      </Section>
    </>
  );
}
