import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { DensityPreset, ProjectSettings, StageId } from '../../types';
import { ParticleEngine } from '../../engine/ParticleEngine';
import { defaultProjectSettings } from '../../state/defaults';
import type { LoadedImage } from '../../image/loadImage';
import { useMediaQuery } from '../../hooks';

export const HERO_BG = '#090b11';

function heroSettings(density: Exclude<DensityPreset, 'custom'>): ProjectSettings {
  const base = defaultProjectSettings();
  return {
    ...base,
    mode: 'cinematic',
    particles: {
      ...base.particles,
      density,
      pixelSize: 1,
      pixelGap: 0,
      shape: 'square',
      maxParticles: Math.min(base.particles.maxParticles, 90_000),
      effects: { ...base.particles.effects, trail: true, glow: false },
    },
    cinematic: {
      ...base.cinematic,
      initDuration: 1.6,
      appearDuration: 1.2,
      formationDuration: 3.4,
      holdDuration: 4.4,
      disintegrationDuration: 2.6,
      showCodeOverlay: false,
      showMessages: false,
      initMessage: 'Reading pixel data…',
      finalMessage: '',
      loop: true,
    },
    image: { ...base.image, background: HERO_BG },
    interaction: { ...base.interaction, mode: 'repel', hoverPush: true, radius: 80, inspector: false },
    audio: { ...base.audio, enabled: false },
  };
}

interface HeroCanvasProps {
  image: LoadedImage;
  density: Exclude<DensityPreset, 'custom'>;
  onStage?: (stage: StageId) => void;
  onDropFile?: (file: File) => void;
}

export function HeroCanvas({ image, density, onStage, onDropFile }: HeroCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<ParticleEngine | null>(null);
  const [over, setOver] = useState(false);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const settings = useMemo(() => heroSettings(density), [density]);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const e = new ParticleEngine(canvas, settingsRef.current, { interactive: true, container: wrap, padding: 0.07 });
    setEngine(e);
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) e.start();
        else e.stop();
      },
      { threshold: 0.02 },
    );
    io.observe(wrap);
    return () => {
      io.disconnect();
      e.destroy();
      setEngine(null);
    };
  }, []);

  useEffect(() => {
    engine?.setSettings(settings);
  }, [engine, settings]);

  useEffect(() => {
    if (!engine) return;
    engine.setImage({ source: image.source, width: image.width, height: image.height }, { restart: true });
    if (reduced) {
      engine.seekStage('reveal');
      engine.pause();
    }
  }, [engine, image, reduced]);

  useEffect(() => {
    if (!engine || !onStage) return;
    return engine.on('stage', ({ stage }) => onStage(stage));
  }, [engine, onStage]);

  const onDragOver = (e: DragEvent) => {
    if (!onDropFile || !Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    setOver(true);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = Array.from(e.dataTransfer.files).find((x) => x.type.startsWith('image/'));
    if (f) onDropFile?.(f);
  };

  return (
    <div
      ref={wrapRef}
      className={`hero-stage${over ? ' is-over' : ''}`}
      onDragOver={onDragOver}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <canvas ref={canvasRef} role="img" aria-label={`Live pixel reconstruction of ${image.name}`} />
    </div>
  );
}
