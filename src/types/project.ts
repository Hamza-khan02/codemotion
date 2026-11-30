import type { ProjectSettings } from './settings';

export interface SavedProject {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  settings: ProjectSettings;
  /** Original image file (kept locally in IndexedDB). */
  image: Blob | null;
  imageName: string | null;
  /** Small thumbnail for the project list. */
  thumbnail: Blob | null;
  version: number;
}

export interface SavedProjectSummary {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  imageName: string | null;
  thumbnailUrl: string | null;
}

export interface ProjectFile {
  app: 'codemotion';
  version: number;
  exportedAt: string;
  settings: ProjectSettings;
}
