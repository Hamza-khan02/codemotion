import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { ProjectSettings } from '../../types';
import type { ParticleEngine } from '../../engine/ParticleEngine';
import { buildCode, LANGUAGE_FILES } from '../../data/codeSnippets';
import { useAnimationFrame } from '../../hooks';
import { CodeView } from './CodeView';

interface CodeOverlayProps {
  engine: ParticleEngine | null;
  settings: ProjectSettings;
  onType?: () => void;
}

/** Terminal that types the reconstruction code in sync with the timeline. */
export function CodeOverlay({ engine, settings, onType }: CodeOverlayProps) {
  const lang = settings.code.language;
  const code = useMemo(() => buildCode(lang, settings), [lang, settings]);
  const [typed, setTyped] = useState(0);
  const [visible, setVisible] = useState(false);
  const typedRef = useRef(0);
  const enabled = settings.mode === 'cinematic' && settings.cinematic.showCodeOverlay;

  useAnimationFrame(() => {
    if (!engine) return;
    const d = engine.director;
    const t = d.time;
    const show = t < d.starts.reveal + 0.35;
    setVisible(show);
    if (!show) return;
    const n = settings.code.autoStart ? Math.min(code.length, Math.floor(t * settings.code.typingSpeed)) : code.length;
    if (n !== typedRef.current) {
      if (n > typedRef.current && n - typedRef.current < 6 && d.playing) {
        const ch = code[n - 1];
        if (ch && ch.trim()) onType?.();
      }
      typedRef.current = n;
      setTyped(n);
    }
  }, enabled);

  const done = typed >= code.length;
  return (
    <AnimatePresence>
      {enabled && visible && (
        <motion.div
          className="code-overlay"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8, transition: { duration: 0.4 } }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          aria-hidden
        >
          <div className="code-overlay__bar">
            <span className="code-overlay__dots">
              <i />
              <i />
              <i />
            </span>
            <span className="code-overlay__file">{LANGUAGE_FILES[lang]}</span>
            <span className="code-overlay__status">{done ? 'ready' : 'typing'}</span>
          </div>
          <CodeView code={code} language={lang} typed={typed} tailLines={11} showCursor />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
