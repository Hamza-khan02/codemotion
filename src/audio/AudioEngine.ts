import type { AudioSettings } from '../types';

type Ctor = typeof AudioContext;

interface AmbientVoice {
  gain: GainNode;
  nodes: AudioScheduledSourceNode[];
}

/**
 * Every sound is synthesised with WebAudio — no audio files are shipped.
 * The context is created lazily from a user gesture (`unlock`).
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private ambient: AmbientVoice | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private lastTyping = 0;
  private settings: AudioSettings;
  private ambientWanted = false;

  constructor(settings: AudioSettings) {
    this.settings = settings;
  }

  static get supported(): boolean {
    return typeof window !== 'undefined' && !!(window.AudioContext || (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext);
  }

  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  private get audible(): boolean {
    return !!this.ctx && this.settings.enabled && !this.settings.muted && this.settings.volume > 0;
  }

  /** Must be called from a user gesture before any sound can play. */
  async unlock(): Promise<boolean> {
    if (!AudioEngine.supported) return false;
    if (!this.ctx) {
      const C: Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: Ctor }).webkitAudioContext;
      const ctx = new C({ latencyHint: 'interactive' });
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 10;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.2;
      const master = ctx.createGain();
      master.gain.value = 0;
      const bus = ctx.createGain();
      bus.gain.value = 1;
      bus.connect(comp);
      comp.connect(master);
      master.connect(ctx.destination);
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.ctx = ctx;
      this.master = master;
      this.bus = bus;
      this.noise = buf;
      this.applyVolume();
    }
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        return false;
      }
    }
    this.syncAmbient();
    return this.ctx.state === 'running';
  }

  setSettings(s: AudioSettings): void {
    this.settings = s;
    this.applyVolume();
    this.syncAmbient();
  }

  private applyVolume(): void {
    if (!this.ctx || !this.master) return;
    const v = this.settings.enabled && !this.settings.muted ? this.settings.volume * 0.9 : 0;
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /** Audio track for screen recordings (null until unlocked). */
  getStream(): MediaStream | null {
    if (!this.ctx || !this.master) return null;
    if (!this.streamDest) {
      this.streamDest = this.ctx.createMediaStreamDestination();
      this.master.connect(this.streamDest);
    }
    return this.streamDest.stream;
  }

  /* --------------------------------------------------------------- voices */

  private noiseSource(): AudioBufferSourceNode | null {
    if (!this.ctx || !this.noise) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.loopStart = Math.random();
    return src;
  }

  typing(): void {
    if (!this.audible || !this.settings.typing || !this.ctx || !this.bus) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTyping < 0.035) return;
    this.lastTyping = now;
    const src = this.noiseSource();
    if (!src) return;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600 + Math.random() * 2200;
    bp.Q.value = 3.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    src.connect(bp).connect(g).connect(this.bus);
    src.start(now, Math.random() * 1.5);
    src.stop(now + 0.05);
  }

  /** Rising shimmer that lasts roughly `duration` seconds. */
  formation(duration: number): void {
    if (!this.audible || !this.settings.formation || !this.ctx || !this.bus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const d = Math.max(0.8, Math.min(8, duration));
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.exponentialRampToValueAtTime(0.22, now + d * 0.55);
    out.gain.exponentialRampToValueAtTime(0.0001, now + d + 0.6);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(400, now);
    lp.frequency.exponentialRampToValueAtTime(5200, now + d);
    lp.Q.value = 6;
    lp.connect(out).connect(this.bus);
    const base = [220, 277.18, 329.63, 440];
    for (const f of base) {
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(f * 0.5, now);
        o.frequency.exponentialRampToValueAtTime(f, now + d);
        o.detune.value = det;
        o.connect(lp);
        o.start(now);
        o.stop(now + d + 0.7);
      }
    }
    const n = this.noiseSource();
    if (n) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.2;
      bp.frequency.setValueAtTime(600, now);
      bp.frequency.exponentialRampToValueAtTime(7000, now + d);
      const ng = ctx.createGain();
      ng.gain.value = 0.35;
      n.connect(bp).connect(ng).connect(out);
      n.start(now);
      n.stop(now + d + 0.7);
    }
  }

  /** Soft airy sweep (non-explosive disintegration). */
  whoosh(duration: number): void {
    if (!this.audible || !this.settings.formation || !this.ctx || !this.bus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const d = Math.max(0.6, Math.min(6, duration));
    const n = this.noiseSource();
    if (!n) return;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(4800, now);
    bp.frequency.exponentialRampToValueAtTime(350, now + d);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.3, now + d * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, now + d);
    n.connect(bp).connect(g).connect(this.bus);
    n.start(now);
    n.stop(now + d + 0.1);
  }

  explosion(power = 1): void {
    if (!this.audible || !this.settings.explosion || !this.ctx || !this.bus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const p = Math.max(0.3, Math.min(2.5, power));
    const n = this.noiseSource();
    if (n) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3800, now);
      lp.frequency.exponentialRampToValueAtTime(120, now + 0.7 * p);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.55 * Math.min(1, p), now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.9 * p);
      n.connect(lp).connect(g).connect(this.bus);
      n.start(now);
      n.stop(now + p + 0.1);
    }
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, now);
    o.frequency.exponentialRampToValueAtTime(32, now + 0.6 * p);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, now);
    og.gain.exponentialRampToValueAtTime(0.6, now + 0.012);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.75 * p);
    o.connect(og).connect(this.bus);
    o.start(now);
    o.stop(now + p);
  }

  completion(): void {
    if (!this.audible || !this.settings.completion || !this.ctx || !this.bus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.23;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const wet = ctx.createGain();
    wet.gain.value = 0.4;
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(this.bus);
    const notes = [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((f, i) => {
      const t = now + i * 0.07;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.value = f * 2.01;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
      const g2 = ctx.createGain();
      g2.gain.value = 0.25;
      o.connect(g);
      o2.connect(g2).connect(g);
      g.connect(this.bus!);
      g.connect(delay);
      o.start(t);
      o2.start(t);
      o.stop(t + 2.5);
      o2.stop(t + 2.5);
    });
  }

  /* -------------------------------------------------------------- ambient */

  setAmbientActive(active: boolean): void {
    this.ambientWanted = active;
    this.syncAmbient();
  }

  private syncAmbient(): void {
    const want = this.ambientWanted && this.audible && this.settings.ambient;
    if (want && !this.ambient) this.startAmbient();
    else if (!want && this.ambient) this.stopAmbient();
  }

  private startAmbient(): void {
    if (!this.ctx || !this.bus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.1, now + 2.5);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    lp.Q.value = 0.7;
    lp.connect(gain).connect(this.bus);
    const nodes: AudioScheduledSourceNode[] = [];
    const freqs = [55, 82.41, 110, 164.81];
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i % 2 ? 'triangle' : 'sawtooth';
      o.frequency.value = f;
      o.detune.value = (i - 1.5) * 7;
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.55 : 0.28;
      o.connect(g).connect(lp);
      o.start(now);
      nodes.push(o);
    });
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 320;
    lfo.connect(lfoGain).connect(lp.frequency);
    lfo.start(now);
    nodes.push(lfo);
    this.ambient = { gain, nodes };
  }

  private stopAmbient(): void {
    if (!this.ctx || !this.ambient) return;
    const { gain, nodes } = this.ambient;
    const now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
    for (const n of nodes) n.stop(now + 1.3);
    this.ambient = null;
  }

  dispose(): void {
    this.stopAmbient();
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) void ctx.close();
  }
}
