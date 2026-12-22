// Reading view: replaces the codes in rendered HTML

import type { Analysis } from './document.ts';
import { type Token, findCodes } from './scan.ts';

const SKIP = 'code, pre, .math, .frontmatter, .pandoc-gls, .pandoc-gls-unknown';
const BLOCK = 'p, li, td, th, h1, h2, h3, h4, h5, h6, dd, dt, .callout-title, div';

export function render(doc: Document, token: Token): HTMLElement {
  const span = doc.createElement('span');
  span.textContent = token.text;
  if (token.entry) {
    span.className = 'pandoc-gls';
    span.title = token.entry.long;
  } else {
    span.className = 'pandoc-gls-unknown';
    span.title = `“${token.key}” is not defined in “acronyms”`;
  }
  return span;
}

const letters = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '');

/** Does the text around a code in the HTML fit to this place in the source? */
function fits(before: string, after: string, source: string, token: Token): boolean {
  const b = letters(before).slice(-20), a = letters(after).slice(0, 20);
  return letters(source.slice(Math.max(0, token.from - 200), token.from)).endsWith(b)
    && letters(source.slice(token.to, token.to + 200)).startsWith(a);
}

/**
 * lines: the part of the source that el shows, if Obsidian knows it. Otherwise
 * (embeds, tables in Live Preview, PDF export) first uses are recognised by
 * the text around them.
 */
export function renderCodes(
  el: HTMLElement, analysis: Analysis, lines?: { start: number; end: number },
): void {
  const { source, tokens } = analysis;
  if (analysis.entries.size === 0) return;
  const doc = el.ownerDocument;

  let from = 0, to = source.length;
  if (lines) {
    let line = 0;
    for (let i = 0; i <= source.length && line <= lines.end; line++) {
      if (line === lines.start) from = i;
      const eol = source.indexOf('\n', i);
      to = eol < 0 ? source.length : eol;
      if (eol < 0) break;
      i = eol + 1;
    }
  }
  const shown = tokens.filter((t) => !t.hidden);
  const queue = (list: Token[]) => {
    const map = new Map<string, Token[]>();
    for (const t of list) map.set(t.raw, [...(map.get(t.raw) ?? []), t]);
    return map;
  };
  const section = queue(shown.filter((t) => !t.footnote && t.from >= from && t.to <= to)
    .sort((a, b) => a.from - b.from));
  const notes = queue(shown.filter((t) => t.footnote));
  const seen = new Set<Token>();

  const nodes: Text[] = [];
  const walker = doc.createTreeWalker(el, 4 /* SHOW_TEXT */);
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);

  for (const node of nodes) {
    const text = node.data;
    if (!/\([+-]|\\[A-Za-z]/.test(text) || node.parentElement?.closest(SKIP)) continue;
    const codes = findCodes(text);
    if (codes.length === 0) continue;

    const inNote = !!node.parentElement?.closest('.footnotes');
    const block = (node.parentElement?.closest(BLOCK) ?? el) as HTMLElement;
    let blockBefore = '', blockAfter = '';
    if (!lines && !inNote) {
      const range = doc.createRange();
      range.selectNodeContents(block);
      range.setEndBefore(node);
      blockBefore = range.toString();
      range.selectNodeContents(block);
      range.setStartAfter(node);
      blockAfter = range.toString();
    }

    const out: (string | Node)[] = [];
    let pos = 0;
    for (const code of codes) {
      let token: Token | undefined;
      if (lines || inNote) {
        token = (inNote ? notes : section).get(code.raw)?.shift();
      } else {
        const same = shown.filter((t) => t.raw === code.raw && !t.footnote);
        token = same.find((t) => t.first && !seen.has(t)
          && fits(blockBefore + text.slice(0, code.from), text.slice(code.to) + blockAfter, source, t))
          ?? same.find((t) => !t.first);
      }
      if (!token) continue;
      seen.add(token);
      if (!token.visible || (token.entry && !token.active)) continue;
      out.push(text.slice(pos, code.from), render(doc, token));
      pos = code.to;
    }
    if (out.length === 0) continue;
    out.push(text.slice(pos));
    node.replaceWith(...out);
  }
}
