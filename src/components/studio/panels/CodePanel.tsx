import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Play, Square } from 'lucide-react';
import { useSettings } from '../../../state/store';
import { buildCode, LANGUAGE_FILES, LANGUAGE_LABELS } from '../../../data/codeSnippets';
import { CodeView } from '../../code/CodeView';
import { IconButton } from '../../ui/Button';
import { Segmented, Slider, Toggle } from '../../ui/Controls';
import { useToast } from '../../ui/Toast';
import { downloadBlob } from '../../../export/download';
import { useStudio } from '../StudioContext';
import type { CodeLanguage } from '../../../types';

export function CodePanel() {
  const { settings, update } = useSettings();
  const { audio } = useStudio();
  const toast = useToast();
  const lang = settings.code.language;
  const code = useMemo(() => buildCode(lang, settings), [lang, settings]);
  const [typed, setTyped] = useState<number | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const rafRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Local "replay typing" animation.
  useEffect(() => {
    if (typed === undefined) return;
    let last = performance.now();
    let count = typed;
    const speed = settings.code.typingSpeed * 2.5;
    const loop = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const next = Math.min(code.length, count + speed * dt);
      if (Math.floor(next) > Math.floor(count)) {
        const ch = code[Math.floor(next) - 1];
        if (ch && ch.trim()) audio.typing();
      }
      count = next;
      if (count >= code.length) {
        setTyped(undefined);
        return;
      }
      setTyped(count);
      const el = scrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
    // Restart only when replay begins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed === undefined]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast({ title: 'Clipboard is not available', description: 'Use Download instead.', tone: 'error' });
    }
  };

  return (
    <div className="panel__pad">
      <Segmented<CodeLanguage>
        size="sm"
        value={lang}
        onChange={(language) => {
          setTyped(undefined);
          update('code', { language });
        }}
        options={(Object.keys(LANGUAGE_LABELS) as CodeLanguage[]).map((l) => ({ value: l, label: LANGUAGE_LABELS[l] }))}
      />
      <p className="field__hint" style={{ margin: '10px 0 12px' }}>
        A minimal, runnable version of the same algorithm — sample the photo into a grid, read each cell with
        <span className="mono"> getImageData()</span>, then fly every square home. It updates with your settings.
      </p>

      <div className="code-block">
        <div className="code-block__bar">
          <span>{LANGUAGE_FILES[lang]}</span>
          <IconButton
            icon={typed === undefined ? Play : Square}
            label={typed === undefined ? 'Replay typing' : 'Stop'}
            size="sm"
            tip="bottom"
            onClick={() => setTyped(typed === undefined ? 0 : undefined)}
          />
          <IconButton icon={copied ? Check : Copy} label={copied ? 'Copied' : 'Copy code'} size="sm" onClick={copy} />
          <IconButton
            icon={Download}
            label="Download file"
            size="sm"
            tip="left"
            onClick={() => downloadBlob(new Blob([code], { type: 'text/plain' }), LANGUAGE_FILES[lang])}
          />
        </div>
        <div className="code-block__scroll" ref={scrollRef}>
          <CodeView code={code} language={lang} typed={typed} showCursor={typed !== undefined} />
        </div>
      </div>

      <div style={{ marginTop: 16 }}>
        <Slider
          label="Typing speed"
          value={settings.code.typingSpeed}
          min={5}
          max={200}
          step={1}
          format={(v) => `${v} char/s`}
          onChange={(typingSpeed) => update('code', { typingSpeed }, 'typingSpeed')}
        />
        <Toggle
          label="Show code on stage"
          description="A terminal types the code while the image is read and rebuilt."
          checked={settings.cinematic.showCodeOverlay}
          onChange={(showCodeOverlay) => update('cinematic', { showCodeOverlay })}
        />
        <Toggle
          label="Type in sync with the timeline"
          description="Off shows the whole file at once."
          checked={settings.code.autoStart}
          onChange={(autoStart) => update('code', { autoStart })}
        />
      </div>
    </div>
  );
}
