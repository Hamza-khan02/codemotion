import { Aperture, Gauge, Info, Layers, Sparkles, Spline, Waves, Wind } from 'lucide-react';
import type { SpeedPreset } from '../../../types';
import { useSettings } from '../../../state/store';
import { Section, Segmented, Slider, Toggle } from '../../ui/Controls';

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function EffectsTab() {
  const { settings, update, setEffect } = useSettings();
  const p = settings.particles;
  const fx = p.effects;
  return (
    <>
      <div className="panel__pad" style={{ paddingBottom: 4 }}>
        <div className="note">
          <Info size={14} aria-hidden />
          <span>Effects only add motion. With them off, the resting image is an exact pixel reconstruction.</span>
        </div>
      </div>

      <Section title="Motion effects" icon={Sparkles}>
        <Toggle icon={Spline} label="Motion trails" description="Streaks while pixels travel." checked={fx.trail} onChange={(v) => setEffect('trail', v)} />
        {fx.trail && (
          <Slider
            label="Trail length"
            value={p.trailLength}
            min={0}
            max={1}
            step={0.01}
            format={pct}
            onChange={(trailLength) => update('particles', { trailLength }, 'trailLength')}
          />
        )}
        <Toggle icon={Wind} label="Drift" description="Pixels breathe around their home." checked={fx.noise} onChange={(v) => setEffect('noise', v)} />
        {fx.noise && (
          <Slider
            label="Drift amount"
            value={p.noiseAmount}
            min={0}
            max={1}
            step={0.01}
            format={pct}
            onChange={(noiseAmount) => update('particles', { noiseAmount }, 'noiseAmount')}
          />
        )}
        <Toggle icon={Waves} label="Wave" description="A ripple travels across the image." checked={fx.wave} onChange={(v) => setEffect('wave', v)} />
        <Toggle icon={Sparkles} label="Twinkle" description="Random pixels flash briefly." checked={fx.sparkle} onChange={(v) => setEffect('sparkle', v)} />
        <Toggle icon={Aperture} label="Soft focus" description="A light blur over the pixel layer." checked={fx.blur} onChange={(v) => setEffect('blur', v)} />
        <Toggle
          icon={Layers}
          label="Depth parallax"
          description="Bright pixels float forward and follow the pointer."
          checked={p.depth}
          onChange={(depth) => update('particles', { depth })}
        />
      </Section>

      <Section title="Speed" icon={Gauge}>
        <Segmented<SpeedPreset>
          size="sm"
          value={p.speed}
          onChange={(speed) => update('particles', { speed })}
          options={[
            { value: 'slow', label: 'Slow' },
            { value: 'normal', label: 'Normal' },
            { value: 'fast', label: 'Fast' },
            { value: 'custom', label: 'Custom' },
          ]}
        />
        {p.speed === 'custom' && (
          <Slider
            label="Speed multiplier"
            value={p.customSpeed}
            min={0.1}
            max={4}
            step={0.05}
            format={(v) => `${v.toFixed(2)}×`}
            onChange={(customSpeed) => update('particles', { customSpeed }, 'customSpeed')}
          />
        )}
        <p className="field__hint" style={{ marginTop: 10 }}>
          Affects drift, waves and how quickly pushed pixels spring back. Stage timing lives in Motion.
        </p>
      </Section>
    </>
  );
}
