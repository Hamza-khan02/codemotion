import type { LucideIcon } from 'lucide-react';
import { Bomb, Hand, Magnet, MousePointer2, RotateCcw, Snowflake, Zap, ZoomIn } from 'lucide-react';
import type { InteractionMode } from '../../../types';
import { useSettings } from '../../../state/store';
import { Button } from '../../ui/Button';
import { Section, Slider, Toggle } from '../../ui/Controls';
import { useStudio } from '../StudioContext';

export const MODE_INFO: { id: InteractionMode; label: string; hint: string; icon: LucideIcon }[] = [
  { id: 'repel', label: 'Repel', hint: 'Drag to part the pixels', icon: Hand },
  { id: 'attract', label: 'Attract', hint: 'Drag to gather pixels', icon: Magnet },
  { id: 'lens', label: 'Lens', hint: 'Magnify individual pixels', icon: ZoomIn },
  { id: 'explode', label: 'Explode', hint: 'Click for a burst', icon: Bomb },
  { id: 'freeze', label: 'Freeze', hint: 'Pin pixels where they are', icon: Snowflake },
  { id: 'restore', label: 'Restore', hint: 'Brush pixels back home', icon: RotateCcw },
];

export function InteractTab() {
  const { settings, update } = useSettings();
  const { engine } = useStudio();
  const ia = settings.interaction;
  return (
    <>
      <Section title="Pointer mode" icon={MousePointer2}>
        <div className="looks" role="radiogroup" aria-label="Pointer mode">
          {MODE_INFO.map((m, i) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={ia.mode === m.id}
                className={`look${ia.mode === m.id ? ' is-active' : ''}`}
                onClick={() => update('interaction', { mode: m.id })}
              >
                <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Icon size={13} aria-hidden /> {m.label}
                  <span className="mono" style={{ marginLeft: 'auto', color: 'var(--text-3)', fontSize: 10.5 }}>
                    {i + 1}
                  </span>
                </strong>
                <span>{m.hint}</span>
              </button>
            );
          })}
        </div>
        <div style={{ height: 14 }} />
        <Slider
          label="Radius"
          value={ia.radius}
          min={20}
          max={300}
          step={1}
          format={(v) => `${Math.round(v)} px`}
          onChange={(radius) => update('interaction', { radius }, 'radius')}
        />
        <Slider
          label="Strength"
          value={ia.strength}
          min={0}
          max={1}
          step={0.01}
          format={(v) => `${Math.round(v * 100)}%`}
          onChange={(strength) => update('interaction', { strength }, 'strength')}
        />
      </Section>

      <Section title="Pointer behaviour" icon={Zap}>
        <Toggle
          label="Nudge on hover"
          description={ia.inspector ? 'Paused while the pixel inspector is on.' : 'Moving the pointer pushes the pixels it passes.'}
          checked={ia.hoverPush}
          onChange={(hoverPush) => update('interaction', { hoverPush })}
        />
        <Toggle
          label="Pixel inspector"
          description="Hover a square to see its source colour and image coordinates."
          checked={ia.inspector}
          onChange={(inspector) => update('interaction', { inspector })}
        />
        <Toggle
          label="Pointer trail"
          description="A light streak follows the cursor."
          checked={ia.pointerTrail}
          onChange={(pointerTrail) => update('interaction', { pointerTrail })}
        />
      </Section>

      <Section title="Actions" icon={Bomb}>
        <div className="btn-row">
          <Button size="sm" icon={Bomb} onClick={() => engine?.explodeCenter()}>
            Explode
          </Button>
          <Button size="sm" icon={RotateCcw} onClick={() => engine?.restoreAll()}>
            Restore
          </Button>
        </div>
        <Button size="sm" variant="ghost" block icon={Snowflake} onClick={() => engine?.freezeAll()} style={{ marginTop: 6 }}>
          Freeze every pixel
        </Button>
        <p className="field__hint" style={{ marginTop: 8 }}>
          Shortcuts: <span className="mono">E</span> explode · <span className="mono">X</span> restore · <span className="mono">1–6</span> modes ·{' '}
          <span className="mono">I</span> inspector
        </p>
      </Section>
    </>
  );
}
