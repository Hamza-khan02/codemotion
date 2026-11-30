import { Clapperboard, Hand, MessageSquareText, Route, Timer } from 'lucide-react';
import type { EngineMode, SpawnPattern } from '../../../types';
import { useSettings } from '../../../state/store';
import { Section, Segmented, Slider, TextField, Toggle } from '../../ui/Controls';

const sec = (v: number) => `${v.toFixed(1)} s`;

export function MotionTab() {
  const { settings, update, setMode, setEffect } = useSettings();
  const c = settings.cinematic;
  const total = c.initDuration + c.appearDuration + c.formationDuration + c.holdDuration + c.disintegrationDuration;

  return (
    <>
      <Section title="Mode" icon={Clapperboard}>
        <Segmented<EngineMode>
          value={settings.mode}
          onChange={setMode}
          options={[
            { value: 'cinematic', label: 'Cinematic', icon: Clapperboard },
            { value: 'playground', label: 'Playground', icon: Hand },
          ]}
        />
        <p className="field__hint" style={{ marginTop: 8 }}>
          {settings.mode === 'cinematic'
            ? 'A timed sequence: the photo is read, pixels scatter, rebuild the image, hold, then disintegrate and return.'
            : 'The finished reconstruction stays on screen for free interaction. The timeline is paused.'}
        </p>
      </Section>

      <Section title="Timeline" icon={Timer} aside={<span className="field__value mono">{sec(total)}</span>}>
        <Slider label="Read pixels" value={c.initDuration} min={0} max={8} step={0.1} format={sec} onChange={(initDuration) => update('cinematic', { initDuration }, 'initDuration')} />
        <Slider label="Scatter" value={c.appearDuration} min={0.2} max={8} step={0.1} format={sec} onChange={(appearDuration) => update('cinematic', { appearDuration }, 'appearDuration')} />
        <Slider label="Reconstruction" value={c.formationDuration} min={0.5} max={12} step={0.1} format={sec} onChange={(formationDuration) => update('cinematic', { formationDuration }, 'formationDuration')} />
        <Slider label="Hold" value={c.holdDuration} min={0.5} max={30} step={0.5} format={sec} onChange={(holdDuration) => update('cinematic', { holdDuration }, 'holdDuration')} />
        <Slider label="Disintegration" value={c.disintegrationDuration} min={0.5} max={10} step={0.1} format={sec} onChange={(disintegrationDuration) => update('cinematic', { disintegrationDuration }, 'disintegrationDuration')} />
        <Slider label="Caption fade" value={c.transitionDuration} min={0} max={2} step={0.05} format={sec} onChange={(transitionDuration) => update('cinematic', { transitionDuration }, 'transitionDuration')} />
        <Toggle
          label="Loop"
          description="After disintegrating, pixels fly back and rebuild the photo."
          checked={c.loop}
          onChange={(loop) => update('cinematic', { loop })}
        />
      </Section>

      <Section title="Choreography" icon={Route}>
        <Segmented<SpawnPattern>
          label="Scatter from"
          size="sm"
          columns={2}
          value={c.spawnPattern}
          onChange={(spawnPattern) => update('cinematic', { spawnPattern })}
          options={[
            { value: 'random', label: 'Everywhere' },
            { value: 'edges', label: 'Edges' },
            { value: 'center', label: 'Centre' },
            { value: 'bottom', label: 'Below' },
          ]}
        />
        <Segmented<'dust' | 'burst'>
          label="Disintegration"
          size="sm"
          value={settings.particles.effects.explosion ? 'burst' : 'dust'}
          onChange={(v) => setEffect('explosion', v === 'burst')}
          options={[
            { value: 'dust', label: 'Dust sweep' },
            { value: 'burst', label: 'Explosive burst' },
          ]}
        />
      </Section>

      <Section title="Captions" icon={MessageSquareText}>
        <Toggle label="Show captions" checked={c.showMessages} onChange={(showMessages) => update('cinematic', { showMessages })} />
        {c.showMessages && (
          <>
            <TextField
              label="While reading"
              value={c.initMessage}
              onChange={(initMessage) => update('cinematic', { initMessage }, 'initMessage')}
              placeholder="Reading pixel data…"
            />
            <TextField
              label="At the reveal"
              value={c.finalMessage}
              onChange={(finalMessage) => update('cinematic', { finalMessage }, 'finalMessage')}
              placeholder="Optional caption under the image"
            />
          </>
        )}
      </Section>
    </>
  );
}
