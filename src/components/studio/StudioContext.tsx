import { createContext, useContext } from 'react';
import type { EngineStatus, RecordingStatus } from '../../types';
import type { ParticleEngine } from '../../engine/ParticleEngine';
import type { AudioEngine } from '../../audio/AudioEngine';
import type { LoadedImage } from '../../image/loadImage';
import type { DemoId } from '../../data/demos';

export type ModalId = 'export' | 'shortcuts' | 'save';
export type LeftTab = 'source' | 'code' | 'projects';
export type InspectorTab = 'pixels' | 'effects' | 'motion' | 'interact' | 'audio';
export type ExportTab = 'image' | 'video' | 'project';

export interface RecordOptions {
  fullCycle: boolean;
  fps: number;
  bitrate: number;
  audio: boolean;
}

export interface RecordingState {
  status: RecordingStatus;
  elapsed: number;
  fullCycle: boolean;
}

export interface ProjectRef {
  id: string | null;
  name: string;
}

export interface StudioApi {
  engine: ParticleEngine | null;
  audio: AudioEngine;
  status: EngineStatus | null;

  image: LoadedImage | null;
  imageLoading: boolean;
  loadFile: (file: Blob) => Promise<void>;
  loadDemo: (id: DemoId) => void;
  openFilePicker: () => void;

  project: ProjectRef;
  setProjectName: (name: string) => void;
  saveProject: (opts?: { asNew?: boolean; name?: string }) => Promise<boolean>;
  openProject: (id: string) => Promise<void>;
  newProject: () => void;
  projectsVersion: number;
  bumpProjects: () => void;

  recording: RecordingState;
  startRecording: (opts: RecordOptions) => void;
  stopRecording: () => void;

  openModal: (id: ModalId, tab?: ExportTab) => void;
  showStats: boolean;
  setShowStats: (v: boolean) => void;
  /** A file is being dragged over the studio. */
  dragOver: boolean;
}

export const StudioContext = createContext<StudioApi | null>(null);

export function useStudio(): StudioApi {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside the studio.');
  return ctx;
}
