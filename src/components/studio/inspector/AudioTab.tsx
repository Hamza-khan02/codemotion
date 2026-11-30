import { Info, Volume2, VolumeX } from 'lucide-react';
import { AudioEngine } from '../../../audio/AudioEngine';
import { useSettings } from '../../../state/store';
import { Section, Slider, Toggle } from '../../ui/Controls';
import { useToast } from '../../ui/Toast';
import { useStudio } from '../StudioContext';
import type { AudioSettings } from '../../../types';

const CUES: { key: keyof Pick<AudioSettings, 'formation' | 'typing' | 'explosion' | 'completion' | 'ambient'>; label: string; desc: string }[] = [
  { key: 'formation', label: 'Reconstruction shimmer', desc: 'Rises while pixels fly home.' },
  { key: 'completion', label: 'Reveal chime', desc: 'When the photo is complete.' },
  { key: 'explosion', label: 'Bursts', desc: 'Explosions and explosive disintegration.' },
  { key: 'typing', label: 'Code typing', desc: 'Soft keystrokes from the code overlay.' },
  { key: 'ambient', label: 'Ambient pad', desc: 'A low drone while playing.' },
];

export function AudioTab() {
  const { settings, update } = useSettings();
  const { audio } = useStudio();
  const toast = useToast();
  const a = settings.audio;

  if (!AudioEngine.supported) {
    return (
      <div className="panel__pad">
        <div className="note note--warn">
          <Info size={14} aria-hidden />
          <span>This browser does not support the Web Audio API, so sound is unavailable.</span>
        </div>
      </div>
    );
  }

  return (
    <>
      <Section title="Sound" icon={a.enabled && !a.muted ? Volume2 : VolumeX}>
        <Toggle
          label="Enable sound"
          description="Every sound is synthesised live in your browser — no audio files."
          checked={a.enabled}
          onChange={async (enabled) => {
            update('audio', { enabled });
            if (enabled) {
              const ok = await audio.unlock();
              if (!ok) toast({ title: 'Audio is blocked', description: 'Click anywhere on the page, then try again.', tone: 'error' });
            }
          }}
        />
        <Toggle label="Mute" checked={a.muted} disabled={!a.enabled} onChange={(muted) => update('audio', { muted })} />
        <Slider
          label="Volume"
          value={a.volume}
          min={0}
          max={1}
          step={0.01}
          disabled={!a.enabled}
          format={(v) => `${Math.round(v * 100)}%`}
          onChange={(volume) => update('audio', { volume }, 'volume')}
        />
      </Section>
      <Section title="Cues" icon={Volume2}>
        {CUES.map((cue) => (
          <Toggle
            key={cue.key}
            label={cue.label}
            description={cue.desc}
            checked={a[cue.key]}
            disabled={!a.enabled}
            onChange={(v) => update('audio', { [cue.key]: v } as Partial<AudioSettings>)}
          />
        ))}
      </Section>
    </>
  );
}
