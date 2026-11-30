import { X } from 'lucide-react';
import { IconButton } from '../ui/Button';
import type { LeftTab } from './StudioContext';
import { SourcePanel } from './panels/SourcePanel';
import { CodePanel } from './panels/CodePanel';
import { ProjectsPanel } from './panels/ProjectsPanel';

const TITLES: Record<LeftTab, string> = {
  source: 'Image',
  code: 'Code',
  projects: 'Projects',
};

export function LeftPanel({ tab, sheetOpen, onClose }: { tab: LeftTab; sheetOpen: boolean; onClose: () => void }) {
  return (
    <aside className={`panel${sheetOpen ? ' is-sheet-open' : ''}`} aria-label={TITLES[tab]}>
      <div className="panel__inner">
        <div className="sheet-grip" aria-hidden />
        <div className="panel__head">
          <h2 className="panel__title">{TITLES[tab]}</h2>
          <IconButton icon={X} label="Close panel" size="sm" onClick={onClose} tip="left" />
        </div>
        <div className="panel__body">
          {tab === 'source' && <SourcePanel />}
          {tab === 'code' && <CodePanel />}
          {tab === 'projects' && <ProjectsPanel />}
        </div>
      </div>
    </aside>
  );
}
