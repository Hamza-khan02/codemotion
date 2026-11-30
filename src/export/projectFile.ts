import type { ProjectFile, ProjectSettings } from '../types';
import { SETTINGS_VERSION } from '../types';
import { mergeSettings } from '../state/defaults';

export function serializeProject(settings: ProjectSettings): Blob {
  const file: ProjectFile = {
    app: 'codemotion',
    version: SETTINGS_VERSION,
    exportedAt: new Date().toISOString(),
    settings,
  };
  return new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
}

export class ProjectFileError extends Error {}

/** Parses and validates a `.codemotion.json` file, filling any gaps with defaults. */
export async function parseProjectFile(file: Blob): Promise<ProjectSettings> {
  if (file.size > 2 * 1024 * 1024) throw new ProjectFileError('Project files are small JSON documents — this file is too large.');
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new ProjectFileError('This file is not valid JSON.');
  }
  if (!data || typeof data !== 'object') throw new ProjectFileError('This is not a CODEMOTION project file.');
  const obj = data as Partial<ProjectFile>;
  if (obj.app !== 'codemotion' || !obj.settings) {
    throw new ProjectFileError('This is not a CODEMOTION project file.');
  }
  if (typeof obj.version === 'number' && obj.version > SETTINGS_VERSION) {
    throw new ProjectFileError('This project was made with a newer version of CODEMOTION.');
  }
  return mergeSettings(obj.settings);
}
