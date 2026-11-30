import { Keyboard } from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { Kbd } from '../../ui/Controls';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD = isMac ? '⌘' : 'Ctrl';

const GROUPS: { title: string; items: [string[], string][] }[] = [
  {
    title: 'Playback',
    items: [
      [['Space'], 'Play / pause'],
      [['R'], 'Restart'],
      [['L'], 'Toggle loop'],
      [['←', '→'], 'Seek one second'],
      [['[', ']'], 'Previous / next stage'],
      [['P'], 'Cinematic ↔ Playground'],
    ],
  },
  {
    title: 'Pixels',
    items: [
      [['1'], 'Repel'],
      [['2'], 'Attract'],
      [['3'], 'Lens'],
      [['4'], 'Explode'],
      [['5'], 'Freeze'],
      [['6'], 'Restore'],
      [['I'], 'Pixel inspector'],
      [['E'], 'Explode from the centre'],
      [['X'], 'Restore every pixel'],
    ],
  },
  {
    title: 'Studio',
    items: [
      [[MOD, 'O'], 'Open a photo'],
      [[MOD, 'V'], 'Paste a photo'],
      [[MOD, 'S'], 'Save project'],
      [[MOD, 'E'], 'Export'],
      [[MOD, 'Z'], 'Undo'],
      [[MOD, 'Shift', 'Z'], 'Redo'],
      [['F'], 'Fullscreen stage'],
      [['H'], 'Presentation mode'],
      [['?'], 'This list'],
    ],
  },
];

export function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Keyboard shortcuts" icon={Keyboard} width={640}>
      {GROUPS.map((g) => (
        <div key={g.title} style={{ marginBottom: 18 }}>
          <span className="panel__label">{g.title}</span>
          <div className="shortcuts">
            {g.items.map(([keys, label]) => (
              <div className="shortcut" key={label}>
                <span>{label}</span>
                <span className="shortcut__keys">
                  {keys.map((k) => (
                    <Kbd key={k}>{k}</Kbd>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </Modal>
  );
}
