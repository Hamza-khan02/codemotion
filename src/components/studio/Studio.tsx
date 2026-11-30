import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import { ParticleEngine } from '../../engine/ParticleEngine';
import { AudioEngine } from '../../audio/AudioEngine';
import { useSettings } from '../../state/store';
import { useEngineStatus, useHotkeys, useMediaQuery } from '../../hooks';
import { useToast } from '../ui/Toast';
import { ACCEPT_ATTR, canvasToBlob, loadImageFile, type LoadedImage } from '../../image/loadImage';
import { DEMOS, loadDemo, type DemoId } from '../../data/demos';
import { getProject, loadSessionImage, saveProject, saveSessionImage } from '../../storage/db';
import { CanvasRecorder } from '../../export/recorder';
import { downloadBlob, formatBytes, slugify, timestamp } from '../../export/download';
import { extensionForMime } from '../../utils/device';
import type { InteractionMode } from '../../types';
import {
  StudioContext,
  type ExportTab,
  type InspectorTab,
  type LeftTab,
  type ModalId,
  type ProjectRef,
  type RecordOptions,
  type RecordingState,
  type StudioApi,
} from './StudioContext';
import { Toolbar } from './Toolbar';
import { Rail } from './Rail';
import { LeftPanel } from './LeftPanel';
import { Inspector } from './Inspector';
import { StageView } from './StageView';
import { Timeline } from './Timeline';
import { ExportModal } from './modals/ExportModal';
import { ShortcutsModal } from './modals/ShortcutsModal';
import { SaveModal } from './modals/SaveModal';

const DEMO_KEY = 'codemotion:session:demo';
const PROJECT_KEY = 'codemotion:session:project';
const MODE_KEYS: InteractionMode[] = ['repel', 'attract', 'lens', 'explode', 'freeze', 'restore'];

function loadProjectRef(): ProjectRef {
  try {
    const raw = localStorage.getItem(PROJECT_KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<ProjectRef>;
      return { id: typeof v.id === 'string' ? v.id : null, name: typeof v.name === 'string' ? v.name : 'Untitled project' };
    }
  } catch {
    /* ignore */
  }
  return { id: null, name: 'Untitled project' };
}

export default function Studio({ onHome }: { onHome: () => void }) {
  const { settings, update, setMode, replace, reset, undo, redo } = useSettings();
  const toast = useToast();
  const isMobile = useMediaQuery('(max-width: 860px)');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [engine, setEngine] = useState<ParticleEngine | null>(null);
  const [audio] = useState(() => new AudioEngine(settings.audio));
  const status = useEngineStatus(engine);

  const [image, setImage] = useState<LoadedImage | null>(null);
  const [imageLoading, setImageLoading] = useState(true);
  const [project, setProject] = useState<ProjectRef>(loadProjectRef);
  const projectRef = useRef(project);
  projectRef.current = project;
  const [projectsVersion, setProjectsVersion] = useState(0);

  const [leftTab, setLeftTab] = useState<LeftTab>('source');
  const [panelOpen, setPanelOpen] = useState(() => typeof window === 'undefined' || window.innerWidth >= 1180);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('pixels');
  const [mobileSheet, setMobileSheet] = useState<'panel' | 'inspector' | null>(null);
  const [modal, setModal] = useState<ModalId | null>(null);
  const [exportTab, setExportTab] = useState<ExportTab>('image');
  const [showStats, setShowStats] = useState(true);
  const [cinema, setCinema] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [recording, setRecording] = useState<RecordingState>({ status: 'idle', elapsed: 0, fullCycle: false });
  const recorderRef = useRef<CanvasRecorder | null>(null);
  const cycleOffRef = useRef<(() => void) | null>(null);

  /* ------------------------------------------------------------ engine */

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = stageRef.current;
    if (!canvas || !container) return;
    const e = new ParticleEngine(canvas, settingsRef.current, { interactive: true, container });
    setEngine(e);
    e.start();
    return () => {
      e.destroy();
      setEngine(null);
    };
  }, []);

  useEffect(() => {
    engine?.setSettings(settings);
  }, [engine, settings]);

  useEffect(() => {
    if (!engine) return;
    engine.setImage(image ? { source: image.source, width: image.width, height: image.height } : null);
  }, [engine, image]);

  useEffect(() => {
    audio.setSettings(settings.audio);
  }, [audio, settings.audio]);

  useEffect(() => () => audio.dispose(), [audio]);

  useEffect(() => {
    try {
      localStorage.setItem(PROJECT_KEY, JSON.stringify(project));
    } catch {
      /* ignore */
    }
  }, [project]);

  // Sound cues follow the timeline.
  useEffect(() => {
    if (!engine) return;
    const offStage = engine.on('stage', ({ stage, seeking }) => {
      if (seeking) return;
      const s = settingsRef.current;
      if (stage === 'form') audio.formation(s.cinematic.formationDuration);
      else if (stage === 'reveal') audio.completion();
      else if (stage === 'disintegrate') {
        if (s.particles.effects.explosion) audio.explosion(1.6);
        else audio.whoosh(s.cinematic.disintegrationDuration);
      }
    });
    const offExplode = engine.on('explode', ({ power }) => audio.explosion(power));
    return () => {
      offStage();
      offExplode();
    };
  }, [engine, audio]);

  const playing = !!status && (settings.mode === 'playground' || status.director.playing);
  useEffect(() => {
    audio.setAmbientActive(playing && !!image);
  }, [audio, playing, image]);

  /* ------------------------------------------------------------ images */

  // Restore the last photo (or sample) from this device.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const session = await loadSessionImage().catch(() => null);
        if (cancelled) return;
        if (session) {
          const img = await loadImageFile(session.blob, session.name);
          if (!cancelled) setImage({ ...img, name: session.name });
          return;
        }
        const demo = localStorage.getItem(DEMO_KEY) as DemoId | null;
        if (demo && DEMOS.some((d) => d.id === demo)) setImage(loadDemo(demo));
      } catch {
        /* nothing to restore */
      } finally {
        if (!cancelled) setImageLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadFile = useCallback(
    async (file: Blob) => {
      setImageLoading(true);
      try {
        const img = await loadImageFile(file);
        setImage(img);
        localStorage.removeItem(DEMO_KEY);
        saveSessionImage({ blob: file, name: img.name }).catch(() => undefined);
        toast({ title: 'Photo loaded', description: `${img.name} · ${img.width} × ${img.height}`, tone: 'success' });
      } catch (err) {
        toast({
          title: 'Could not load this image',
          description: err instanceof Error ? err.message : String(err),
          tone: 'error',
        });
      } finally {
        setImageLoading(false);
      }
    },
    [toast],
  );

  const loadDemoImage = useCallback((id: DemoId) => {
    setImage(loadDemo(id));
    try {
      localStorage.setItem(DEMO_KEY, id);
    } catch {
      /* ignore */
    }
    saveSessionImage(null).catch(() => undefined);
  }, []);

  const openFilePicker = useCallback(() => fileInputRef.current?.click(), []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
      if (file) {
        e.preventDefault();
        void loadFile(file);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadFile]);

  const onDragOver = (e: DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!dragOver) setDragOver(true);
  };
  const onDragLeave = (e: DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDragOver(false);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i.test(f.name));
    if (file) void loadFile(file);
    else if (e.dataTransfer.files.length) toast({ title: 'That is not an image', description: 'Drop a PNG, JPG, WebP, GIF or SVG.', tone: 'error' });
  };

  /* ---------------------------------------------------------- projects */

  const saveProjectFn = useCallback(
    async (opts?: { asNew?: boolean; name?: string }) => {
      if (!engine || !image) {
        toast({ title: 'Nothing to save yet', description: 'Load a photo first.', tone: 'error' });
        return false;
      }
      try {
        const name = (opts?.name ?? projectRef.current.name).trim() || 'Untitled project';
        const side = Math.max(engine.renderer.cssWidth, engine.renderer.cssHeight);
        const thumbnail = await engine.exportPNG({
          scale: Math.min(1, 360 / Math.max(1, side)),
          background: 'canvas',
          includeGlow: true,
          frame: 'final',
        });
        const blob = image.blob ?? (await canvasToBlob(image.source));
        const saved = await saveProject({
          id: opts?.asNew ? null : projectRef.current.id,
          name,
          settings: settingsRef.current,
          image: blob,
          imageName: image.name,
          thumbnail,
        });
        setProject({ id: saved.id, name: saved.name });
        setProjectsVersion((v) => v + 1);
        toast({ title: opts?.asNew ? 'Saved as a new project' : 'Project saved', description: saved.name, tone: 'success' });
        return true;
      } catch (err) {
        toast({ title: 'Could not save', description: err instanceof Error ? err.message : String(err), tone: 'error' });
        return false;
      }
    },
    [engine, image, toast],
  );

  const openProjectFn = useCallback(
    async (id: string) => {
      try {
        const p = await getProject(id);
        if (!p) {
          toast({ title: 'Project not found', tone: 'error' });
          return;
        }
        replace(p.settings, { history: false });
        if (p.image) {
          const img = await loadImageFile(p.image, p.imageName ?? 'image');
          setImage({ ...img, name: p.imageName ?? img.name });
          localStorage.removeItem(DEMO_KEY);
          saveSessionImage({ blob: p.image, name: p.imageName ?? img.name }).catch(() => undefined);
        }
        setProject({ id: p.id, name: p.name });
        setMobileSheet(null);
        toast({ title: 'Project opened', description: p.name, tone: 'success' });
      } catch (err) {
        toast({ title: 'Could not open project', description: err instanceof Error ? err.message : String(err), tone: 'error' });
      }
    },
    [replace, toast],
  );

  const newProject = useCallback(() => {
    reset();
    setImage(null);
    localStorage.removeItem(DEMO_KEY);
    saveSessionImage(null).catch(() => undefined);
    setProject({ id: null, name: 'Untitled project' });
    setLeftTab('source');
  }, [reset]);

  /* --------------------------------------------------------- recording */

  const stopRecordingRef = useRef<() => void>(() => undefined);

  const stopRecording = useCallback(async () => {
    const rec = recorderRef.current;
    cycleOffRef.current?.();
    cycleOffRef.current = null;
    if (!rec || !rec.recording) return;
    setRecording((r) => ({ ...r, status: 'stopping' }));
    try {
      const { blob, mimeType, duration } = await rec.stop();
      downloadBlob(blob, `codemotion-${slugify(projectRef.current.name)}-${timestamp()}.${extensionForMime(mimeType)}`);
      toast({ title: 'Video saved', description: `${duration.toFixed(1)} s · ${formatBytes(blob.size)}`, tone: 'success' });
    } catch (err) {
      toast({ title: 'Recording failed', description: err instanceof Error ? err.message : String(err), tone: 'error' });
    } finally {
      engine?.setAlwaysRender(false);
      recorderRef.current = null;
      setRecording({ status: 'idle', elapsed: 0, fullCycle: false });
    }
  }, [engine, toast]);
  stopRecordingRef.current = () => void stopRecording();

  const startRecording = useCallback(
    (opts: RecordOptions) => {
      if (!engine) return;
      if (!CanvasRecorder.isSupported()) {
        toast({ title: 'Recording is not supported', description: 'This browser cannot record a canvas. Try Chrome, Edge or Firefox.', tone: 'error' });
        return;
      }
      const stream = engine.captureStream(opts.fps);
      if (!stream) {
        toast({ title: 'Recording is not supported', tone: 'error' });
        return;
      }
      const audioStream = opts.audio && audio.ready ? audio.getStream() : null;
      const rec = new CanvasRecorder();
      try {
        engine.setAlwaysRender(true);
        rec.start(stream, audioStream, { videoBitsPerSecond: opts.bitrate });
      } catch (err) {
        engine.setAlwaysRender(false);
        toast({ title: 'Could not start recording', description: err instanceof Error ? err.message : String(err), tone: 'error' });
        return;
      }
      recorderRef.current = rec;
      setRecording({ status: 'recording', elapsed: 0, fullCycle: opts.fullCycle });
      if (opts.fullCycle) {
        if (settingsRef.current.mode !== 'cinematic') setMode('cinematic');
        engine.restart();
        const off1 = engine.on('loop', () => stopRecordingRef.current());
        const off2 = engine.on('complete', () => stopRecordingRef.current());
        cycleOffRef.current = () => {
          off1();
          off2();
        };
      }
      setModal(null);
    },
    [engine, audio, toast, setMode],
  );

  useEffect(() => {
    if (recording.status !== 'recording') return;
    const id = setInterval(() => {
      setRecording((r) => (r.status === 'recording' ? { ...r, elapsed: recorderRef.current?.elapsed ?? 0 } : r));
    }, 250);
    return () => clearInterval(id);
  }, [recording.status]);

  useEffect(
    () => () => {
      cycleOffRef.current?.();
      recorderRef.current?.cancel();
    },
    [],
  );

  /* ---------------------------------------------------------------- UI */

  const openModal = useCallback((id: ModalId, tab?: ExportTab) => {
    if (tab) setExportTab(tab);
    setModal(id);
    setMobileSheet(null);
  }, []);

  const selectLeft = useCallback(
    (tab: LeftTab) => {
      if (isMobile) {
        setLeftTab(tab);
        setMobileSheet((s) => (s === 'panel' && leftTab === tab ? null : 'panel'));
        return;
      }
      if (panelOpen && leftTab === tab) setPanelOpen(false);
      else {
        setLeftTab(tab);
        setPanelOpen(true);
      }
    },
    [isMobile, panelOpen, leftTab],
  );

  const toggleInspector = useCallback(() => {
    if (isMobile) setMobileSheet((s) => (s === 'inspector' ? null : 'inspector'));
    else setInspectorOpen((v) => !v);
  }, [isMobile]);

  const toggleFullscreen = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.().catch(() => setCinema(true));
  }, []);

  useHotkeys([
    { combo: 'space', handler: () => engine?.toggle() },
    { combo: 'r', handler: () => engine?.restart() },
    { combo: 'l', handler: () => update('cinematic', { loop: !settingsRef.current.cinematic.loop }) },
    { combo: 'p', handler: () => setMode(settingsRef.current.mode === 'cinematic' ? 'playground' : 'cinematic') },
    ...MODE_KEYS.map((mode, i) => ({ combo: String(i + 1), handler: () => update('interaction', { mode }) })),
    { combo: 'i', handler: () => update('interaction', { inspector: !settingsRef.current.interaction.inspector }) },
    { combo: 'e', handler: () => engine?.explodeCenter() },
    { combo: 'x', handler: () => engine?.restoreAll() },
    { combo: 'mod+z', handler: undo, allowInInput: false },
    { combo: 'mod+shift+z', handler: redo },
    { combo: 'mod+y', handler: redo },
    { combo: 'mod+s', handler: () => (projectRef.current.id ? void saveProjectFn() : setModal('save')), allowInInput: true },
    { combo: 'mod+o', handler: openFilePicker, allowInInput: true },
    { combo: 'mod+e', handler: () => openModal('export', 'image'), allowInInput: true },
    { combo: 'f', handler: toggleFullscreen },
    { combo: 'h', handler: () => setCinema((v) => !v) },
    { combo: 'esc', handler: () => setCinema(false) },
    { combo: '?', handler: () => setModal('shortcuts') },
    { combo: 'arrowleft', handler: () => engine && engine.seek(engine.director.time - 1) },
    { combo: 'arrowright', handler: () => engine && engine.seek(engine.director.time + 1) },
    { combo: '[', handler: () => engine && seekStageBy(engine, -1) },
    { combo: ']', handler: () => engine && seekStageBy(engine, 1) },
  ], modal === null);

  const api = useMemo<StudioApi>(
    () => ({
      engine,
      audio,
      status,
      image,
      imageLoading,
      loadFile,
      loadDemo: loadDemoImage,
      openFilePicker,
      project,
      setProjectName: (name: string) => setProject((p) => ({ ...p, name })),
      saveProject: saveProjectFn,
      openProject: openProjectFn,
      newProject,
      projectsVersion,
      bumpProjects: () => setProjectsVersion((v) => v + 1),
      recording,
      startRecording,
      stopRecording: () => void stopRecording(),
      openModal,
      showStats,
      setShowStats,
      dragOver,
    }),
    [engine, audio, status, image, imageLoading, loadFile, loadDemoImage, openFilePicker, project, saveProjectFn,
      openProjectFn, newProject, projectsVersion, recording, startRecording, stopRecording, openModal, showStats, dragOver],
  );

  const className = ['studio', panelOpen ? '' : 'no-panel', inspectorOpen ? '' : 'no-inspector', cinema ? 'is-cinema' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <StudioContext.Provider value={api}>
      <div
        className={className}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        style={{ ['--stage-bg' as string]: settings.image.background } as CSSProperties}
      >
        <Toolbar
          onHome={onHome}
          inspectorOpen={isMobile ? mobileSheet === 'inspector' : inspectorOpen}
          onToggleInspector={toggleInspector}
          onToggleFullscreen={toggleFullscreen}
          onCinema={() => setCinema(true)}
        />
        <Rail
          active={leftTab}
          panelOpen={isMobile ? mobileSheet === 'panel' : panelOpen}
          inspectorOpen={mobileSheet === 'inspector'}
          onSelect={selectLeft}
          onInspector={toggleInspector}
          onHome={onHome}
        />
        <LeftPanel
          tab={leftTab}
          sheetOpen={mobileSheet === 'panel'}
          onClose={() => (isMobile ? setMobileSheet(null) : setPanelOpen(false))}
        />
        <StageView ref={stageRef} canvasRef={canvasRef} cinema={cinema} onExitCinema={() => setCinema(false)} />
        <Timeline />
        <Inspector
          tab={inspectorTab}
          onTab={setInspectorTab}
          sheetOpen={mobileSheet === 'inspector'}
          onClose={() => (isMobile ? setMobileSheet(null) : setInspectorOpen(false))}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPT_ATTR}
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void loadFile(f);
            e.target.value = '';
          }}
        />
        <ExportModal open={modal === 'export'} tab={exportTab} onTab={setExportTab} onClose={() => setModal(null)} />
        <ShortcutsModal open={modal === 'shortcuts'} onClose={() => setModal(null)} />
        <SaveModal open={modal === 'save'} onClose={() => setModal(null)} />
      </div>
    </StudioContext.Provider>
  );
}

function seekStageBy(engine: ParticleEngine, dir: 1 | -1): void {
  const d = engine.director;
  const idx = d.sample().index;
  const next = Math.max(0, Math.min(d.stages.length - 1, idx + dir));
  engine.seekStage(d.stages[next].id);
}
