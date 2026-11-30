import type { CinematicSettings, DirectorStatus, StageId, StageInfo } from '../types';
import { STAGE_LABELS, STAGE_ORDER } from '../types';

export interface StageSample {
  index: number;
  info: StageInfo;
  progress: number;
}

export type AdvanceResult = 'loop' | 'end' | null;

const MIN_STAGE = 0.05;

/**
 * The cinematic timeline. Pure time bookkeeping: it knows nothing about
 * particles. The engine reads `time` and derives every particle position from
 * it, so seeking backwards or forwards is always deterministic.
 */
export class Director {
  stages: StageInfo[] = [];
  total = 1;
  time = 0;
  playing = true;
  speed = 1;
  loop = true;
  finished = false;
  /** Set for the frame after a seek so listeners can skip sound cues. */
  seeking = false;
  /** Loops resume here — the boot sequence only plays on the first cycle. */
  loopFrom = 0;
  /** Completed cycles since the last restart. */
  cycle = 0;
  /** Stage start times, cached for the hot loop. */
  starts = { init: 0, appear: 0, form: 0, reveal: 0, disintegrate: 0 };
  durations = { init: 1, appear: 1, form: 1, reveal: 1, disintegrate: 1 };

  constructor(settings?: CinematicSettings) {
    if (settings) this.configure(settings);
  }

  configure(c: CinematicSettings): void {
    const durs: Record<StageId, number> = {
      init: Math.max(MIN_STAGE, c.initDuration),
      appear: Math.max(MIN_STAGE, c.appearDuration),
      form: Math.max(MIN_STAGE, c.formationDuration),
      reveal: Math.max(MIN_STAGE, c.holdDuration),
      disintegrate: Math.max(MIN_STAGE, c.disintegrationDuration),
    };
    let start = 0;
    this.stages = STAGE_ORDER.map((id) => {
      const info: StageInfo = { id, label: STAGE_LABELS[id], start, duration: durs[id] };
      this.starts[id] = start;
      this.durations[id] = durs[id];
      start += durs[id];
      return info;
    });
    this.total = start;
    this.loopFrom = this.starts.appear;
    this.loop = c.loop;
    if (this.time > this.total) this.time = this.total;
    if (this.finished && this.time < this.total) this.finished = false;
  }

  advance(dt: number): AdvanceResult {
    this.seeking = false;
    if (!this.playing) return null;
    this.time += dt * this.speed;
    if (this.time >= this.total) {
      if (this.loop) {
        const span = Math.max(0.05, this.total - this.loopFrom);
        this.time = this.loopFrom + ((this.time - this.total) % span);
        this.cycle++;
        return 'loop';
      }
      this.time = this.total;
      this.playing = false;
      this.finished = true;
      return 'end';
    }
    return null;
  }

  sample(t: number = this.time): StageSample {
    const stages = this.stages;
    for (let i = stages.length - 1; i >= 0; i--) {
      const s = stages[i];
      if (t >= s.start || i === 0) {
        const progress = Math.min(1, Math.max(0, (t - s.start) / s.duration));
        return { index: i, info: s, progress };
      }
    }
    return { index: 0, info: stages[0], progress: 0 };
  }

  play(): void {
    if (this.finished || this.time >= this.total) {
      this.time = 0;
      this.cycle = 0;
      this.finished = false;
      this.seeking = true;
    }
    this.playing = true;
  }

  pause(): void {
    this.playing = false;
  }

  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  restart(): void {
    this.time = 0;
    this.cycle = 0;
    this.finished = false;
    this.playing = true;
    this.seeking = true;
  }

  seek(t: number): void {
    this.time = Math.min(this.total, Math.max(0, t));
    if (this.time < this.loopFrom) this.cycle = 0;
    this.finished = this.time >= this.total && !this.loop;
    this.seeking = true;
  }

  seekStage(id: StageId): void {
    this.seek(this.starts[id] + 0.0001);
  }

  status(): DirectorStatus {
    const s = this.sample();
    return {
      time: this.time,
      total: this.total,
      stage: s.info.id,
      stageProgress: s.progress,
      playing: this.playing,
      speed: this.speed,
      loop: this.loop,
      finished: this.finished,
    };
  }
}
