import { useMemo, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { Clapperboard, Hand, Pause, Play, Repeat, SkipBack } from 'lucide-react';
import { STAGE_HINTS, STAGE_LABELS, STAGE_ORDER, type StageId } from '../../types';
import { useSettings } from '../../state/store';
import { useAnimationFrame } from '../../hooks';
import { Button, IconButton } from '../ui/Button';
import { Select } from '../ui/Controls';
import { useStudio } from './StudioContext';
import { formatClock } from './Toolbar';

const SPEEDS = ['0.25', '0.5', '1', '1.5', '2'] as const;

interface Seg {
  id: StageId;
  label: string;
  start: number;
  dur: number;
}

export function Timeline() {
  const { settings, setMode, update } = useSettings();
  const { engine, status } = useStudio();
  const c = settings.cinematic;
  const trackRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const fillRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const scrub = useRef<{ wasPlaying: boolean } | null>(null);

  const segs = useMemo<Seg[]>(() => {
    const durs = [c.initDuration, c.appearDuration, c.formationDuration, c.holdDuration, c.disintegrationDuration].map((v) =>
      Math.max(0.05, v),
    );
    let start = 0;
    return STAGE_ORDER.map((id, i) => {
      const s = { id, label: STAGE_LABELS[id], start, dur: durs[i] };
      start += durs[i];
      return s;
    });
  }, [c.initDuration, c.appearDuration, c.formationDuration, c.holdDuration, c.disintegrationDuration]);
  const total = segs[segs.length - 1].start + segs[segs.length - 1].dur;

  const cinematic = settings.mode === 'cinematic';

  useAnimationFrame(() => {
    const track = trackRef.current;
    if (!engine || !track) return;
    const t = engine.director.time;
    const children = track.querySelectorAll<HTMLElement>('.timeline__seg');
    let x = 0;
    segs.forEach((s, i) => {
      const el = children[i];
      const k = Math.min(1, Math.max(0, (t - s.start) / s.dur));
      const fill = fillRefs.current[i];
      if (fill) fill.style.transform = `scaleX(${k})`;
      if (el && t >= s.start && (t < s.start + s.dur || i === segs.length - 1)) x = el.offsetLeft + k * el.offsetWidth;
    });
    if (headRef.current) headRef.current.style.left = `${x}px`;
    if (timeRef.current) timeRef.current.textContent = formatClock(t);
  }, cinematic);

  const timeAt = (clientX: number): number => {
    const track = trackRef.current;
    if (!track) return 0;
    const children = track.querySelectorAll<HTMLElement>('.timeline__seg');
    for (let i = 0; i < segs.length; i++) {
      const r = children[i]?.getBoundingClientRect();
      if (!r) continue;
      if (clientX <= r.right + 1.5 || i === segs.length - 1) {
        const k = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
        return segs[i].start + k * segs[i].dur;
      }
    }
    return 0;
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!engine || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrub.current = { wasPlaying: engine.director.playing };
    engine.pause();
    engine.seek(timeAt(e.clientX));
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!engine || !scrub.current) return;
    engine.seek(timeAt(e.clientX));
  };
  const onUp = () => {
    if (!engine || !scrub.current) return;
    if (scrub.current.wasPlaying) engine.play();
    scrub.current = null;
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!engine) return;
    const t = engine.director.time;
    if (e.key === 'Home') engine.seek(0);
    else if (e.key === 'End') engine.seek(total - 0.01);
    else if (e.key === 'ArrowLeft') engine.seek(t - (e.shiftKey ? 2 : 0.5));
    else if (e.key === 'ArrowRight') engine.seek(t + (e.shiftKey ? 2 : 0.5));
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  if (!cinematic) {
    return (
      <div className="timeline">
        <div className="timeline__bar" style={{ flex: 1 }}>
          <div className="timeline__playground">
            <Hand size={18} aria-hidden />
            <span>
              <b>Playground.</b>
              <span className="timeline__hide-sm">
                {' '}
                The reconstruction stays on screen — drag across it, magnify pixels with the lens, or press 1–6 to switch tools.
              </span>
            </span>
          </div>
          <Button size="sm" icon={Clapperboard} onClick={() => setMode('cinematic')}>
            Back to cinematic
          </Button>
        </div>
      </div>
    );
  }

  const d = status?.director;
  const playing = d?.playing ?? false;
  const activeStage = d?.stage ?? 'init';

  return (
    <div className="timeline">
      <div className="timeline__bar">
        <IconButton icon={SkipBack} label="Restart" shortcut="R" onClick={() => engine?.restart()} tip="top" />
        <button
          type="button"
          className="timeline__play"
          onClick={() => engine?.toggle()}
          aria-label={playing ? 'Pause' : 'Play'}
          data-tip={`${playing ? 'Pause' : 'Play'}  ·  Space`}
          data-tip-side="top"
        >
          {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" style={{ marginLeft: 2 }} />}
        </button>
        <span className="timeline__time">
          <span ref={timeRef} style={{ color: 'var(--text-0)' }}>
            00:00.0
          </span>
          <span> / {formatClock(total)}</span>
        </span>
        <span className="timeline__stage timeline__hide-sm" title={STAGE_HINTS[activeStage]}>
          <b>{STAGE_LABELS[activeStage]}</b>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{STAGE_HINTS[activeStage]}</span>
        </span>
        <div className="timeline__right">
          <IconButton
            icon={Repeat}
            label={c.loop ? 'Loop on' : 'Loop off'}
            shortcut="L"
            active={c.loop}
            onClick={() => update('cinematic', { loop: !c.loop })}
            tip="top"
          />
          <div style={{ width: 84 }}>
            <Select
              compact
              ariaLabel="Playback speed"
              value={(SPEEDS as readonly string[]).includes(String(d?.speed ?? 1)) ? (String(d?.speed ?? 1) as (typeof SPEEDS)[number]) : '1'}
              onChange={(v) => engine?.setSpeed(Number(v))}
              options={SPEEDS.map((s) => ({ value: s, label: `${s}×` }))}
            />
          </div>
        </div>
      </div>
      <div
        className="timeline__track"
        ref={trackRef}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
        role="slider"
        tabIndex={0}
        aria-label="Timeline"
        aria-valuemin={0}
        aria-valuemax={Math.round(total * 10) / 10}
        aria-valuenow={Math.round((d?.time ?? 0) * 10) / 10}
        aria-valuetext={`${formatClock(d?.time ?? 0)} — ${STAGE_LABELS[activeStage]}`}
      >
        {segs.map((s, i) => (
          <div key={s.id} className={`timeline__seg${activeStage === s.id ? ' is-active' : ''}`} style={{ flex: `${s.dur} 1 0` }}>
            <span
              className="timeline__seg-fill"
              ref={(el) => {
                fillRefs.current[i] = el;
              }}
            />
            <span className="timeline__seg-label">{s.label}</span>
            <span className="timeline__seg-dur">{s.dur.toFixed(1)}s</span>
          </div>
        ))}
        <div className="timeline__playhead" ref={headRef} />
      </div>
    </div>
  );
}
