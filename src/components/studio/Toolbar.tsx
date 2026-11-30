import { Clapperboard, Download, Expand, Hand, Maximize, PanelRight, Redo2, Save, Undo2 } from 'lucide-react';
import { useSettings } from '../../state/store';
import { Logo } from '../ui/Logo';
import { Button, IconButton } from '../ui/Button';
import { Segmented } from '../ui/Controls';
import { useStudio } from './StudioContext';
import type { EngineMode } from '../../types';

export function formatClock(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${String(m).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
}

interface ToolbarProps {
  onHome: () => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onToggleFullscreen: () => void;
  onCinema: () => void;
}

export function Toolbar({ onHome, inspectorOpen, onToggleInspector, onToggleFullscreen, onCinema }: ToolbarProps) {
  const { settings, setMode, undo, redo, canUndo, canRedo } = useSettings();
  const { project, setProjectName, saveProject, openModal, recording, stopRecording, image } = useStudio();
  const isRecording = recording.status === 'recording' || recording.status === 'stopping';

  return (
    <header className="toolbar">
      <button type="button" className="toolbar__brand" onClick={onHome} aria-label="CODEMOTION — back to the home page">
        <Logo size={26} />
      </button>
      <span className="toolbar__sep" />
      <div className="toolbar__project">
        <input
          className="toolbar__name"
          value={project.name}
          onChange={(e) => setProjectName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          aria-label="Project name"
          maxLength={80}
          spellCheck={false}
        />
        {project.id && <span className="toolbar__saved">Saved locally</span>}
      </div>

      <div className="toolbar__center">
        <Segmented<EngineMode>
          size="sm"
          value={settings.mode}
          onChange={setMode}
          options={[
            { value: 'cinematic', label: 'Cinematic', icon: Clapperboard, title: 'Timeline: scatter → reconstruct → disintegrate (P)' },
            { value: 'playground', label: 'Playground', icon: Hand, title: 'Free interaction with the finished image (P)' },
          ]}
        />
      </div>

      <div className="toolbar__right">
        <IconButton icon={Undo2} label="Undo" shortcut="Ctrl+Z" disabled={!canUndo} onClick={undo} className="toolbar__hide-sm" />
        <IconButton icon={Redo2} label="Redo" shortcut="Ctrl+Shift+Z" disabled={!canRedo} onClick={redo} className="toolbar__hide-sm" />
        <span className="toolbar__sep toolbar__hide-sm" />
        <IconButton
          icon={Save}
          label={project.id ? 'Save project' : 'Save as project'}
          shortcut="Ctrl+S"
          disabled={!image}
          onClick={() => (project.id ? void saveProject() : openModal('save'))}
          className="toolbar__hide-sm"
        />
        <button
          type="button"
          className={`rec-btn${isRecording ? ' is-recording' : ''}`}
          onClick={() => (isRecording ? stopRecording() : openModal('export', 'video'))}
          disabled={!image && !isRecording}
          aria-label={isRecording ? 'Stop recording' : 'Record video'}
        >
          <span className="rec-btn__dot" aria-hidden />
          <span className="mono rec-btn__label">{isRecording ? formatClock(recording.elapsed) : 'Record'}</span>
        </button>
        <Button
          variant="primary"
          size="sm"
          icon={Download}
          onClick={() => openModal('export', 'image')}
          disabled={!image}
          className="toolbar__export"
          aria-label="Export"
        >
          Export
        </Button>
        <span className="toolbar__sep toolbar__hide-sm" />
        <IconButton icon={Expand} label="Presentation mode" shortcut="H" onClick={onCinema} className="toolbar__hide-sm" />
        <IconButton icon={Maximize} label="Fullscreen stage" shortcut="F" onClick={onToggleFullscreen} className="toolbar__hide-sm" />
        <IconButton
          icon={PanelRight}
          label={inspectorOpen ? 'Hide controls' : 'Show controls'}
          active={inspectorOpen}
          onClick={onToggleInspector}
          className="toolbar__hide-sm"
          tip="left"
        />
      </div>
    </header>
  );
}
