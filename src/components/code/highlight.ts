import type { CodeLanguage } from '../../types';

export type TokenType = 'kw' | 'str' | 'num' | 'com' | 'fn' | 'tag' | 'attr' | 'const' | 'punc' | 'txt';

export interface Token {
  type: TokenType;
  value: string;
}

const PY_KW = 'def|return|if|else|elif|for|in|while|import|from|as|not|and|or|None|True|False|class|with|try|except|pass|break|continue|lambda|is|global|yield';
const JS_KW =
  'const|let|var|function|return|if|else|for|of|in|while|new|export|import|from|null|undefined|true|false|typeof|interface|type|class|extends|async|await|try|catch|throw|this';

const PY_SET = new Set(PY_KW.split('|'));
const JS_SET = new Set(JS_KW.split('|'));

function build(lang: CodeLanguage): RegExp {
  const parts: string[] = [];
  if (lang === 'python') parts.push('(?<com>#.*$)');
  else if (lang === 'html') parts.push('(?<com><!--.*?(?:-->|$)|\\/\\/.*$)');
  else parts.push('(?<com>\\/\\/.*$)');
  parts.push('(?<str>"(?:[^"\\\\]|\\\\.)*"?|\'(?:[^\'\\\\]|\\\\.)*\'?|`(?:[^`\\\\]|\\\\.)*`?)');
  if (lang === 'html') {
    parts.push('(?<tag><\\/?[a-zA-Z][\\w-]*|\\/?>(?=\\s*$|\\s*<)|<!doctype|<!DOCTYPE)');
    parts.push('(?<attr>\\b[a-z-]+(?==))');
  }
  parts.push('(?<num>\\b\\d+(?:\\.\\d+)?(?:e\\d+)?\\b)');
  parts.push(`(?<kw>\\b(?:${lang === 'python' ? PY_KW : JS_KW})\\b)`);
  parts.push('(?<const>\\b[A-Z][A-Z0-9_]{2,}\\b)');
  parts.push('(?<fn>\\b[a-zA-Z_$][\\w$]*(?=\\s*\\())');
  parts.push('(?<punc>[{}()[\\];,.=+\\-*/<>!?:&|%^~])');
  return new RegExp(parts.join('|'), 'g');
}

const cache = new Map<CodeLanguage, RegExp>();

export function highlightLine(line: string, lang: CodeLanguage): Token[] {
  let re = cache.get(lang);
  if (!re) {
    re = build(lang);
    cache.set(lang, re);
  }
  re.lastIndex = 0;
  const out: Token[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m[0] === '') {
      re.lastIndex++;
      continue;
    }
    if (m.index > last) out.push({ type: 'txt', value: line.slice(last, m.index) });
    const g = m.groups ?? {};
    let type: TokenType = 'txt';
    for (const key of ['com', 'str', 'tag', 'attr', 'num', 'kw', 'const', 'fn', 'punc'] as TokenType[]) {
      if (g[key] !== undefined) {
        type = key;
        break;
      }
    }
    if (type === 'kw' && !(lang === 'python' ? PY_SET : JS_SET).has(m[0])) type = 'txt';
    if (type === 'const' && m[0] !== m[0].toUpperCase()) type = 'txt';
    out.push({ type, value: m[0] });
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push({ type: 'txt', value: line.slice(last) });
  return out;
}
