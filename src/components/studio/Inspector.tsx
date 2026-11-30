import type { LucideIcon } from 'lucide-react';
import { Film, Grid3x3, MousePointer2, Sparkles, Volume2, X } from 'lucide-react';
import { IconButton } from '../ui/Button';
import type { InspectorTab } from './StudioContext';
import { PixelsTab } from './inspector/PixelsTab';
import { EffectsTab } from './inspector/EffectsTab';
import { MotionTab } from './inspector/MotionTab';
import { InteractTab } from './inspector/InteractTab';
import { AudioTab } from './inspector/AudioTab';

const TABS: { id: InspectorTab; label: string; icon: LucideIcon }[] = [
  { id: 'pixels', label: 'Pixels', icon: Grid3x3 },
  { id: 'effects', label: 'Effects', icon: Sparkles },
  { id: 'motion', label: 'Motion', icon: Film },
  { id: 'interact', label: 'Interact', icon: MousePointer2 },
  { id: 'audio', label: 'Audio', icon: Volume2 },
];

interface InspectorProps {
  tab: InspectorTab;
  onTab: (tab: InspectorTab) => void;
  sheetOpen: boolean;
  onClose: () => void;
}

export function Inspector({ tab, onTab, sheetOpen, onClose }: InspectorProps) {
  return (
    <aside className={`inspector${sheetOpen ? ' is-sheet-open' : ''}`} aria-label="Controls">
      <div className="inspector__inner">
        <div className="sheet-grip" aria-hidden />
        <div className="panel__head">
          <h2 className="panel__title">Controls</h2>
          <IconButton icon={X} label="Close controls" size="sm" onClick={onClose} tip="left" />
        </div>
        <div className="tabs" role="tablist" aria-label="Control groups">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls="inspector-panel"
              className={`tab${tab === id ? ' is-active' : ''}`}
              onClick={() => onTab(id)}
            >
              <Icon size={16} strokeWidth={1.9} aria-hidden />
              {label}
            </button>
          ))}
        </div>
        <div className="panel__body" role="tabpanel" id="inspector-panel" aria-labelledby={`tab-${tab}`}>
          {tab === 'pixels' && <PixelsTab />}
          {tab === 'effects' && <EffectsTab />}
          {tab === 'motion' && <MotionTab />}
          {tab === 'interact' && <InteractTab />}
          {tab === 'audio' && <AudioTab />}
        </div>
      </div>
    </aside>
  );
}
