import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react';
import type { EngineMode, ParticleEffects, ProjectSettings } from '../types';
import { defaultProjectSettings, mergeSettings } from './defaults';

const STORAGE_KEY = 'codemotion:settings:v1';
const HISTORY_LIMIT = 80;
const COALESCE_MS = 700;

type Section = Exclude<keyof ProjectSettings, 'mode'>;

interface State {
  settings: ProjectSettings;
  past: ProjectSettings[];
  future: ProjectSettings[];
  lastKey: string | null;
  lastTime: number;
}

type Action =
  | { type: 'update'; updater: (s: ProjectSettings) => ProjectSettings; key?: string; at: number }
  | { type: 'replace'; settings: ProjectSettings; history: boolean }
  | { type: 'undo' }
  | { type: 'redo' };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'update': {
      const next = action.updater(state.settings);
      if (next === state.settings) return state;
      const coalesce = !!action.key && action.key === state.lastKey && action.at - state.lastTime < COALESCE_MS;
      return {
        settings: next,
        past: coalesce ? state.past : [...state.past, state.settings].slice(-HISTORY_LIMIT),
        future: [],
        lastKey: action.key ?? null,
        lastTime: action.at,
      };
    }
    case 'replace':
      return {
        settings: action.settings,
        past: action.history ? [...state.past, state.settings].slice(-HISTORY_LIMIT) : [],
        future: [],
        lastKey: null,
        lastTime: 0,
      };
    case 'undo': {
      if (!state.past.length) return state;
      const prev = state.past[state.past.length - 1];
      return {
        settings: prev,
        past: state.past.slice(0, -1),
        future: [state.settings, ...state.future].slice(0, HISTORY_LIMIT),
        lastKey: null,
        lastTime: 0,
      };
    }
    case 'redo': {
      if (!state.future.length) return state;
      const [next, ...rest] = state.future;
      return {
        settings: next,
        past: [...state.past, state.settings].slice(-HISTORY_LIMIT),
        future: rest,
        lastKey: null,
        lastTime: 0,
      };
    }
  }
}

function loadInitial(): ProjectSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return mergeSettings(JSON.parse(raw));
  } catch {
    /* corrupted or unavailable storage – fall back to defaults */
  }
  return defaultProjectSettings();
}

export interface SettingsApi {
  settings: ProjectSettings;
  /**
   * Shallow-merges `patch` into one settings section. Pass a stable `key`
   * (e.g. the slider id) so rapid changes collapse into one undo step.
   */
  update: <K extends Section>(section: K, patch: Partial<ProjectSettings[K]>, key?: string) => void;
  setEffect: (effect: keyof ParticleEffects, on: boolean) => void;
  setMode: (mode: EngineMode) => void;
  replace: (settings: ProjectSettings, opts?: { history?: boolean }) => void;
  reset: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

const SettingsContext = createContext<SettingsApi | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, () => ({
    settings: loadInitial(),
    past: [],
    future: [],
    lastKey: null,
    lastTime: 0,
  }));

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings));
      } catch {
        /* quota or privacy mode – autosave is best effort */
      }
    }, 400);
    return () => clearTimeout(id);
  }, [state.settings]);

  const update = useCallback(<K extends Section>(section: K, patch: Partial<ProjectSettings[K]>, key?: string) => {
    dispatch({
      type: 'update',
      key: key ? `${section}.${key}` : undefined,
      at: performance.now(),
      updater: (s) => {
        const current = s[section] as object;
        let changed = false;
        for (const k of Object.keys(patch)) {
          if ((current as Record<string, unknown>)[k] !== (patch as Record<string, unknown>)[k]) {
            changed = true;
            break;
          }
        }
        if (!changed) return s;
        return { ...s, [section]: { ...current, ...patch } };
      },
    });
  }, []);

  const setEffect = useCallback((effect: keyof ParticleEffects, on: boolean) => {
    dispatch({
      type: 'update',
      at: performance.now(),
      updater: (s) =>
        s.particles.effects[effect] === on
          ? s
          : { ...s, particles: { ...s.particles, effects: { ...s.particles.effects, [effect]: on } } },
    });
  }, []);

  const setMode = useCallback((mode: EngineMode) => {
    dispatch({ type: 'update', at: performance.now(), updater: (s) => (s.mode === mode ? s : { ...s, mode }) });
  }, []);

  const replace = useCallback((settings: ProjectSettings, opts?: { history?: boolean }) => {
    dispatch({ type: 'replace', settings, history: opts?.history ?? true });
  }, []);

  const reset = useCallback(() => {
    const d = defaultProjectSettings();
    dispatch({ type: 'replace', settings: d, history: true });
  }, []);

  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);

  const value = useMemo<SettingsApi>(
    () => ({
      settings: state.settings,
      update,
      setEffect,
      setMode,
      replace,
      reset,
      undo,
      redo,
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
    }),
    [state.settings, state.past.length, state.future.length, update, setEffect, setMode, replace, reset, undo, redo],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsApi {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside <SettingsProvider>.');
  return ctx;
}
