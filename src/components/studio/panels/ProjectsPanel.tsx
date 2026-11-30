import { useEffect, useRef, useState } from 'react';
import { Check, FileUp, FolderOpen, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import type { SavedProjectSummary } from '../../../types';
import { deleteProject, listProjects, renameProject, revokeSummaries, storageAvailable } from '../../../storage/db';
import { parseProjectFile, serializeProject } from '../../../export/projectFile';
import { downloadBlob, slugify } from '../../../export/download';
import { useSettings } from '../../../state/store';
import { Button, IconButton } from '../../ui/Button';
import { useToast } from '../../ui/Toast';
import { useStudio } from '../StudioContext';

function when(t: number): string {
  const d = new Date(t);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? `Today, ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

export function ProjectsPanel() {
  const { project, saveProject, openProject, newProject, projectsVersion, bumpProjects, openModal, image } = useStudio();
  const { settings, replace } = useSettings();
  const toast = useToast();
  const [items, setItems] = useState<SavedProjectSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!storageAvailable()) {
      setError('Saving needs IndexedDB, which this browser does not provide.');
      return;
    }
    let alive = true;
    let current: SavedProjectSummary[] = [];
    listProjects()
      .then((list) => {
        if (!alive) {
          revokeSummaries(list);
          return;
        }
        current = list;
        setItems(list);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not read saved projects.'));
    return () => {
      alive = false;
      revokeSummaries(current);
    };
  }, [projectsVersion]);

  const remove = async (id: string) => {
    try {
      await deleteProject(id);
      setConfirm(null);
      bumpProjects();
      toast({ title: 'Project deleted', tone: 'info' });
    } catch (e) {
      toast({ title: 'Could not delete', description: e instanceof Error ? e.message : String(e), tone: 'error' });
    }
  };

  const commitRename = async (id: string) => {
    const name = draft.trim();
    setEditing(null);
    if (!name) return;
    await renameProject(id, name).catch(() => undefined);
    bumpProjects();
  };

  return (
    <>
      <div className="panel__pad">
        <span className="panel__label">This project</span>
        <div className="btn-row">
          <Button
            variant="primary"
            size="sm"
            icon={Save}
            disabled={!image}
            onClick={() => (project.id ? void saveProject() : openModal('save'))}
          >
            {project.id ? 'Save' : 'Save project'}
          </Button>
          <Button size="sm" icon={Plus} onClick={newProject}>
            New
          </Button>
        </div>
        {project.id && (
          <Button size="sm" variant="ghost" block disabled={!image} onClick={() => openModal('save')} style={{ marginTop: 6 }}>
            Save as a copy…
          </Button>
        )}
      </div>

      <div className="panel__pad">
        <span className="panel__label">Saved on this device</span>
        {error && <div className="note note--warn">{error}</div>}
        {!error && items === null && <p className="field__hint">Loading…</p>}
        {!error && items?.length === 0 && (
          <div className="empty">
            <FolderOpen size={26} />
            <span>No saved projects yet. Saving keeps the photo, every setting and a thumbnail in this browser.</span>
          </div>
        )}
        {!error && items && items.length > 0 && (
          <div className="projects">
            {items.map((p) => (
              <div key={p.id} className={`project${p.id === project.id ? ' is-current' : ''}`}>
                {p.thumbnailUrl ? <img className="project__thumb" src={p.thumbnailUrl} alt="" /> : <span className="project__thumb" />}
                {editing === p.id ? (
                  <input
                    className="input"
                    value={draft}
                    autoFocus
                    maxLength={80}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => void commitRename(p.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void commitRename(p.id);
                      if (e.key === 'Escape') setEditing(null);
                    }}
                    aria-label="Project name"
                  />
                ) : (
                  <button type="button" className="project__open" onClick={() => void openProject(p.id)} title="Open project">
                    <span className="project__name">{p.name}</span>
                    <span className="project__date">{when(p.updatedAt)}</span>
                  </button>
                )}
                {confirm === p.id ? (
                  <div className="project__confirm">
                    <IconButton icon={Check} label="Confirm delete" size="sm" tone="danger" tip="left" onClick={() => void remove(p.id)} />
                    <IconButton icon={X} label="Cancel" size="sm" tip="left" onClick={() => setConfirm(null)} />
                  </div>
                ) : (
                  editing !== p.id && (
                    <div className="project__actions">
                      <IconButton
                        icon={Pencil}
                        label="Rename"
                        size="sm"
                        tip="left"
                        onClick={() => {
                          setDraft(p.name);
                          setEditing(p.id);
                        }}
                      />
                      <IconButton icon={Trash2} label="Delete" size="sm" tip="left" onClick={() => setConfirm(p.id)} />
                    </div>
                  )
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="panel__pad">
        <span className="panel__label">Settings file</span>
        <p className="field__hint" style={{ marginBottom: 10 }}>
          Share a look as a small <span className="mono">.json</span> file. It holds settings only — never your photo.
        </p>
        <div className="btn-row">
          <Button
            size="sm"
            onClick={() => downloadBlob(serializeProject(settings), `${slugify(project.name)}.codemotion.json`)}
          >
            Export
          </Button>
          <Button size="sm" icon={FileUp} onClick={() => importRef.current?.click()}>
            Import
          </Button>
        </div>
        <input
          ref={importRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              replace(await parseProjectFile(f));
              toast({ title: 'Settings imported', description: 'Undo with Ctrl+Z.', tone: 'success' });
            } catch (err) {
              toast({ title: 'Could not import', description: err instanceof Error ? err.message : String(err), tone: 'error' });
            }
          }}
        />
      </div>
    </>
  );
}
