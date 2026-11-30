import type { ProjectSettings, SavedProject, SavedProjectSummary } from '../types';
import { SETTINGS_VERSION } from '../types';
import { mergeSettings } from '../state/defaults';

const DB_NAME = 'codemotion';
const DB_VERSION = 1;
const PROJECTS = 'projects';
const SESSION = 'session';

let dbPromise: Promise<IDBDatabase> | null = null;

export function storageAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  if (!storageAvailable()) return Promise.reject(new Error('Local storage is not available in this browser.'));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PROJECTS)) {
        const store = db.createObjectStore(PROJECTS, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt');
      }
      if (!db.objectStoreNames.contains(SESSION)) db.createObjectStore(SESSION);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Could not open local storage.'));
    };
    req.onblocked = () => reject(new Error('Local storage is blocked by another tab.'));
  });
  return dbPromise;
}

function run<T>(storeName: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const req = fn(tx.objectStore(storeName));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('Storage request failed.'));
        tx.onabort = () => reject(tx.error ?? new Error('Storage transaction aborted (the disk may be full).'));
      }),
  );
}

export function newProjectId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function saveProject(input: {
  id?: string | null;
  name: string;
  settings: ProjectSettings;
  image: Blob | null;
  imageName: string | null;
  thumbnail: Blob | null;
}): Promise<SavedProject> {
  const now = Date.now();
  let createdAt = now;
  if (input.id) {
    const existing = await getProject(input.id).catch(() => null);
    if (existing) createdAt = existing.createdAt;
  }
  const project: SavedProject = {
    id: input.id || newProjectId(),
    name: input.name.trim() || 'Untitled project',
    createdAt,
    updatedAt: now,
    settings: input.settings,
    image: input.image,
    imageName: input.imageName,
    thumbnail: input.thumbnail,
    version: SETTINGS_VERSION,
  };
  await run(PROJECTS, 'readwrite', (s) => s.put(project));
  return project;
}

export async function getProject(id: string): Promise<SavedProject | null> {
  const p = await run<SavedProject | undefined>(PROJECTS, 'readonly', (s) => s.get(id));
  if (!p) return null;
  return { ...p, settings: mergeSettings(p.settings) };
}

/**
 * Lists projects newest first. Thumbnail object URLs must be released with
 * `revokeSummaries` when no longer displayed.
 */
export async function listProjects(): Promise<SavedProjectSummary[]> {
  const all = await run<SavedProject[]>(PROJECTS, 'readonly', (s) => s.getAll());
  return all
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((p) => ({
      id: p.id,
      name: p.name,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      imageName: p.imageName,
      thumbnailUrl: p.thumbnail ? URL.createObjectURL(p.thumbnail) : null,
    }));
}

export function revokeSummaries(list: SavedProjectSummary[]): void {
  for (const p of list) if (p.thumbnailUrl) URL.revokeObjectURL(p.thumbnailUrl);
}

export async function deleteProject(id: string): Promise<void> {
  await run(PROJECTS, 'readwrite', (s) => s.delete(id));
}

export async function renameProject(id: string, name: string): Promise<void> {
  const p = await run<SavedProject | undefined>(PROJECTS, 'readonly', (s) => s.get(id));
  if (!p) return;
  await run(PROJECTS, 'readwrite', (s) => s.put({ ...p, name: name.trim() || p.name, updatedAt: Date.now() }));
}

/* ------------------------------------------------------------- session */

export interface SessionImage {
  blob: Blob;
  name: string;
}

export async function saveSessionImage(image: SessionImage | null): Promise<void> {
  if (!storageAvailable()) return;
  await run<unknown>(SESSION, 'readwrite', (s) =>
    image ? (s.put(image, 'image') as IDBRequest<unknown>) : (s.delete('image') as IDBRequest<unknown>),
  );
}

export async function loadSessionImage(): Promise<SessionImage | null> {
  if (!storageAvailable()) return null;
  const v = await run<SessionImage | undefined>(SESSION, 'readonly', (s) => s.get('image'));
  return v && v.blob instanceof Blob ? v : null;
}
