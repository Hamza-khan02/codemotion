import { useEffect, useRef, useState } from 'react';
import type { EngineStatus } from '../types';
import type { ParticleEngine } from '../engine/ParticleEngine';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false,
  );
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

/** Subscribes to the engine's throttled status events. */
export function useEngineStatus(engine: ParticleEngine | null): EngineStatus | null {
  const [status, setStatus] = useState<EngineStatus | null>(null);
  useEffect(() => {
    if (!engine) return;
    setStatus(engine.getStatus());
    return engine.on('status', setStatus);
  }, [engine]);
  return status;
}

export interface Hotkey {
  /** e.g. "space", "r", "mod+z", "mod+shift+z", "?" */
  combo: string;
  handler: (e: KeyboardEvent) => void;
  /** Fire even while typing in an input. */
  allowInInput?: boolean;
}

function matches(combo: string, e: KeyboardEvent): boolean {
  const parts = combo.toLowerCase().split('+');
  const key = parts[parts.length - 1];
  const mod = parts.includes('mod');
  const shift = parts.includes('shift');
  const alt = parts.includes('alt');
  const isMod = e.metaKey || e.ctrlKey;
  if (mod !== isMod) return false;
  if (alt !== e.altKey) return false;
  const k = e.key.toLowerCase();
  if (key === '?') return k === '?';
  if (shift !== e.shiftKey) return false;
  if (key === 'space') return k === ' ' || e.code === 'Space';
  if (key === 'esc') return k === 'escape';
  return k === key;
}

export function useHotkeys(hotkeys: Hotkey[], enabled = true): void {
  const ref = useRef(hotkeys);
  ref.current = hotkeys;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat && !e.key.startsWith('Arrow')) return;
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      const inRange = target instanceof HTMLInputElement && target.type === 'range';
      for (const h of ref.current) {
        if (!matches(h.combo, e)) continue;
        if (typing && !inRange && !h.allowInInput) continue;
        if (inRange && /^(arrow|home|end|pageup|pagedown)/.test(e.key.toLowerCase())) continue;
        e.preventDefault();
        h.handler(e);
        return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}

/** Calls `fn` on every animation frame while mounted. */
export function useAnimationFrame(fn: (dt: number) => void, active = true): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? (t - last) / 1000 : 0;
      last = t;
      ref.current(dt);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
}
