import { memo, useMemo } from 'react';
import type { CodeLanguage } from '../../types';
import { highlightLine } from './highlight';

export interface CodeViewProps {
  code: string;
  language: CodeLanguage;
  /** Number of characters revealed; undefined shows everything. */
  typed?: number;
  /** Only render the last N lines of the revealed text. */
  tailLines?: number;
  showCursor?: boolean;
  lineNumbers?: boolean;
  className?: string;
}

const Line = memo(function Line({ text, language }: { text: string; language: CodeLanguage }) {
  const tokens = useMemo(() => highlightLine(text, language), [text, language]);
  return (
    <>
      {tokens.map((t, i) =>
        t.type === 'txt' ? <span key={i}>{t.value}</span> : <span key={i} className={`tok-${t.type}`}>{t.value}</span>,
      )}
    </>
  );
});

export function CodeView({ code, language, typed, tailLines, showCursor, lineNumbers = true, className }: CodeViewProps) {
  const visible = typed === undefined ? code : code.slice(0, Math.max(0, Math.min(code.length, typed)));
  const all = visible.split('\n');
  const start = tailLines ? Math.max(0, all.length - tailLines) : 0;
  const lines = all.slice(start);
  const done = typed === undefined || typed >= code.length;
  return (
    <pre className={`code ${className ?? ''}`} aria-label={`${language} source code`}>
      <code>
        {lines.map((text, i) => {
          const isLast = i === lines.length - 1;
          return (
            <span className="code__line" key={start + i}>
              {lineNumbers && (
                <span className="code__ln" aria-hidden>
                  {start + i + 1}
                </span>
              )}
              <span className="code__text">
                <Line text={text} language={language} />
                {showCursor && isLast && <span className={`code__cursor${done ? ' is-idle' : ''}`} aria-hidden />}
              </span>
            </span>
          );
        })}
      </code>
    </pre>
  );
}
