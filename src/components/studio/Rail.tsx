import type { LucideIcon } from 'lucide-react';
import { CodeXml, FolderOpen, Gauge, House, ImagePlus, Keyboard, SlidersHorizontal } from 'lucide-react';
import { useStudio, type LeftTab } from './StudioContext';

interface RailProps {
  active: LeftTab;
  panelOpen: boolean;
  inspectorOpen: boolean;
  onSelect: (tab: LeftTab) => void;
  onInspector: () => void;
  onHome: () => void;
}

const ITEMS: { id: LeftTab; label: string; icon: LucideIcon }[] = [
  { id: 'source', label: 'Image', icon: ImagePlus },
  { id: 'code', label: 'Code', icon: CodeXml },
  { id: 'projects', label: 'Projects', icon: FolderOpen },
];

export function Rail({ active, panelOpen, inspectorOpen, onSelect, onInspector, onHome }: RailProps) {
  const { openModal, showStats, setShowStats } = useStudio();
  return (
    <nav className="rail" aria-label="Studio sections">
      {ITEMS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          className={`rail__item${panelOpen && active === id ? ' is-active' : ''}`}
          aria-pressed={panelOpen && active === id}
          aria-label={label}
          data-tip={label}
          data-tip-side="right"
          onClick={() => onSelect(id)}
        >
          <Icon size={19} strokeWidth={1.8} aria-hidden />
          <span className="rail__label">{label}</span>
        </button>
      ))}
      <button
        type="button"
        className={`rail__item rail__mobile${inspectorOpen ? ' is-active' : ''}`}
        aria-pressed={inspectorOpen}
        onClick={onInspector}
      >
        <SlidersHorizontal size={19} strokeWidth={1.8} aria-hidden />
        <span className="rail__label">Controls</span>
      </button>
      <span className="rail__spacer" />
      <button
        type="button"
        className={`rail__item rail__desktop${showStats ? ' is-active' : ''}`}
        aria-pressed={showStats}
        aria-label="Performance overlay"
        data-tip="Performance overlay"
        data-tip-side="right"
        onClick={() => setShowStats(!showStats)}
      >
        <Gauge size={18} strokeWidth={1.8} aria-hidden />
      </button>
      <button
        type="button"
        className="rail__item rail__desktop"
        aria-label="Keyboard shortcuts"
        data-tip="Keyboard shortcuts  ·  ?"
        data-tip-side="right"
        onClick={() => openModal('shortcuts')}
      >
        <Keyboard size={18} strokeWidth={1.8} aria-hidden />
      </button>
      <button
        type="button"
        className="rail__item rail__desktop"
        aria-label="Home page"
        data-tip="Home page"
        data-tip-side="right"
        onClick={onHome}
      >
        <House size={18} strokeWidth={1.8} aria-hidden />
      </button>
    </nav>
  );
}
