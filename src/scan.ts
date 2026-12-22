// Finds all acronym codes in a Markdown source and decides, in the order in
// which pandoc prints them, which one is the first use.

import { type Entries, type Entry, plain } from './entries.ts';

export interface Code {
  /** offset in the text that was searched */
  from: number;
  to: number;
  raw: string;
  key: string;
  expand: boolean;
  upper: boolean;
  plural: boolean;
  /** text of \glsdisp{KEY}{text} */
  display?: string;
  latex: boolean;
}

export interface Token extends Code {
  /** does the filter replace it, does it count as a use? */
  active: boolean;
  /** should Obsidian show it resolved? */
  visible: boolean;
  /** not part of the rendered text (raw LaTeX in code, %%comments%%) */
  hidden: boolean;
  footnote: boolean;
  first: boolean;
  entry?: Entry;
  /** what to show instead of raw */
  text: string;
}

const MARKERS: Record<string, [expand: boolean, upper: boolean]> = {
  '+': [true, false],
  '++': [true, true],
  '-': [false, false],
  '-+': [false, true],
};

const COMMANDS: Record<string, [expand: boolean, upper: boolean, plural: boolean]> = {
  gls: [true, false, false],
  Gls: [true, true, false],
  glspl: [true, false, true],
  Glspl: [true, true, true],
  glsentryname: [false, false, false],
  Glsentryname: [false, true, false],
  glsentryplural: [false, false, true],
  Glsentryplural: [false, true, true],
  glsentryshort: [false, false, false],
  acrshort: [false, false, false],
  glsdisp: [true, false, false],
};

const CODE = /\(([+-][+-]?)(\^?)([A-Za-z0-9\u0080-\uffff][\w\u0080-\uffff-]*)\)/y;
const COMMAND = /\\([A-Za-z]+)\*?(?:\[[^\]\n]*\])?\{([^{}\n]+)\}/y;

/** end of the {…} or […] group starting at i, or -1 */
function groupEnd(text: string, i: number): number {
  const open = text[i], close = open === '{' ? '}' : ']';
  let depth = 0;
  for (let j = i; j < text.length; j++) {
    const c = text[j];
    if (c === '\\') j++;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return j + 1;
    else if (c === '\n' && /\n[ \t]*\n/y.test(text.slice(j, j + 40))) return -1;
  }
  return -1;
}

function codeAt(text: string, i: number): Code | null {
  if (text[i] === '(') {
    CODE.lastIndex = i;
    const m = CODE.exec(text);
    if (!m || !MARKERS[m[1]] || /^\d+$/.test(m[3])) return null;
    const [expand, upper] = MARKERS[m[1]];
    return {
      from: i, to: CODE.lastIndex, raw: m[0], key: m[3],
      expand, upper, plural: m[2] === '^', latex: false,
    };
  }
  COMMAND.lastIndex = i;
  const m = COMMAND.exec(text);
  if (!m || !Object.hasOwn(COMMANDS, m[1])) return null;
  let to = COMMAND.lastIndex, display: string | undefined;
  if (m[1] === 'glsdisp') {
    const end = text[to] === '{' ? groupEnd(text, to) : -1;
    if (end < 0) return null;
    display = plain(text.slice(to + 1, end - 1));
    to = end;
  }
  const [expand, upper, plural] = COMMANDS[m[1]];
  return { from: i, to, raw: text.slice(i, to), key: m[2], expand, upper, plural, display, latex: true };
}

/** all codes in a piece of plain text, without regard to Markdown */
export function findCodes(text: string): Code[] {
  const out: Code[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '(' && text[i] !== '\\') continue;
    const code = codeAt(text, i);
    if (code) {
      out.push(code);
      i = code.to - 1;
    }
  }
  return out;
}

function upperFirst(s: string): string {
  const c = String.fromCodePoint(s.codePointAt(0) ?? 32);
  return c.toUpperCase() + s.slice(c.length);
}

export function resolve(code: Code, entry: Entry, first: boolean): string {
  if (code.display !== undefined) return code.display;
  const short = code.plural ? entry.shortPlural : entry.short;
  if (!code.expand || !first) return code.upper ? upperFirst(short) : short;
  const long = code.plural ? entry.longPlural : entry.long;
  return `${code.upper ? upperFirst(long) : long} (${short})`;
}

/** offset of the first character after the front matter */
export function bodyStart(source: string): number {
  const m = /^---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(source);
  return m ? m[0].length : 0;
}

export function scan(source: string, entries: Entries): Token[] {
  if (entries.size === 0) return [];

  const found: { token: Token; order: number; id?: string }[] = [];
  const references = new Map<string, number>();
  const start = bodyStart(source);
  let footnote: { id: string; end: number } | null = null;
  let caption: { order: number; end: number } | null = null;
  let comment = false;

  const add = (code: Code, options: { raw?: boolean; hidden?: boolean } = {}) => {
    const entry = entries.get(code.key);
    const active = !!entry && (code.latex || !options.raw);
    found.push({
      token: {
        ...code, entry, active,
        visible: !options.raw,
        hidden: !!options.hidden || comment,
        footnote: !!footnote,
        first: false,
        text: code.raw,
      },
      order: caption && code.from < caption.end ? caption.order : code.from,
      id: footnote?.id,
    });
  };
  // LaTeX that pandoc passes through: \gls works there, (+KEY) does not
  const addRaw = (from: number, to: number, hidden: boolean) => {
    for (const c of findCodes(source.slice(from, to))) {
      add({ ...c, from: c.from + from, to: c.to + from }, { raw: true, hidden });
    }
  };

  let i = start;
  while (i < source.length) {
    if (i === start || source[i - 1] === '\n') {
      if (footnote && i >= footnote.end) footnote = null;
      const eol = source.indexOf('\n', i);
      const line = source.slice(i, eol < 0 ? source.length : eol);

      const fence = /^[>\s]*?(`{3,}|~{3,})([^\n]*)$/.exec(line);
      if (fence && !(fence[1][0] === '`' && fence[2].includes('`'))) {
        const close = new RegExp(`\\n[> \\t]*${fence[1][0]}{${fence[1].length},}[ \\t]*(?=\\n|$)`, 'g');
        close.lastIndex = i + line.length;
        const m = close.exec(source);
        if (m) {
          const end = m.index + m[0].length;
          if (/^\s*\{=(latex|tex)\}/.test(fence[2])) addRaw(i, end, true);
          i = end;
          continue;
        }
      }

      const note = /^\[\^([^\]\s]+)\]:/.exec(line);
      if (note) {
        // continues until an unindented line follows a blank one
        const next = /\n[ \t]*\n(?=[^\s])|\n(?=\[\^[^\]\s]+\]:)/g;
        next.lastIndex = i;
        const m = next.exec(source);
        footnote = { id: note[1], end: m ? m.index + m[0].length : source.length };
        i += note[0].length;
        continue;
      }

      // pandoc prints the caption below a table before its content
      if (/^(?:[Tt]able)?:\s/.test(line)) {
        const m = /(?:^|\n)((?:[ \t]*\|[^\n]*\n)+)[ \t]*\n$/.exec(source.slice(Math.max(start, i - 50000), i));
        if (m) caption = { order: i - m[0].length - 0.5, end: i + line.length };
      }
    }

    const c = source[i];
    if (c === '\\') {
      const env = /\\begin\{([^}\n]+)\}/y;
      env.lastIndex = i;
      const m = env.exec(source);
      if (m) {
        const end = source.indexOf(`\\end{${m[1]}}`, i);
        if (end > 0) {
          addRaw(i, end, false);
          i = end + m[1].length + 6;
          continue;
        }
      }
      const code = codeAt(source, i);
      if (code) {
        add(code);
        i = code.to;
        continue;
      }
      const name = /\\[A-Za-z]+\*?/y;
      name.lastIndex = i;
      if (name.test(source)) {
        let end = name.lastIndex;
        while (source[end] === '{' || source[end] === '[') {
          const next = groupEnd(source, end);
          if (next < 0) break;
          end = next;
        }
        addRaw(i + 1, end, false);
        i = end;
      } else {
        i += source[i + 1] === '(' ? 1 : 2;
      }
    } else if (c === '`') {
      const ticks = /`+/y;
      ticks.lastIndex = i;
      const run = ticks.exec(source)![0];
      const inline = new RegExp(`${run}(?!\`)((?:(?!\\n[ \\t]*\\n)[\\s\\S])*?[^\`])${run}(?!\`)(\\{=(?:latex|tex)\\})?`, 'y');
      inline.lastIndex = i;
      const m = inline.exec(source);
      if (m?.[2]) addRaw(i, inline.lastIndex, true);
      i = m ? inline.lastIndex : i + run.length;
    } else if (c === '$') {
      const math = /\$\$(?:(?!\n[ \t]*\n)[\s\S])+?\$\$|\$(?=\S)(?:\\[\s\S]|(?!\n[ \t]*\n)[^$\\])*?(?<=\S)\$(?!\d)/y;
      math.lastIndex = i;
      i = math.test(source) ? math.lastIndex : i + 1;
    } else if (c === '<' && source.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i);
      i = end < 0 ? source.length : end + 3;
    } else if (c === '%' && source[i + 1] === '%') {
      comment = !comment;
      i += 2;
    } else if (c === '[' && source[i + 1] === '^') {
      const m = /^\[\^([^\]\s]+)\]/.exec(source.slice(i, i + 200));
      if (m && !references.has(m[1])) references.set(m[1], i);
      i += m ? m[0].length : 2;
    } else if (c === '(' && !(source[i - 1] === ']' && i > start)) {
      const code = codeAt(source, i);
      if (code) add(code);
      i = code ? code.to : i + 1;
    } else {
      i++;
    }
  }

  // footnotes are printed where they are referenced
  for (const f of found) {
    if (f.id === undefined) continue;
    const at = references.get(f.id);
    if (at === undefined) f.token.active = false;
    else f.order = at;
  }
  found.sort((a, b) => a.order - b.order || a.token.from - b.token.from);

  const used = new Set<string>();
  for (const { token } of found) {
    if (!token.active || !token.entry) continue;
    token.first = token.expand && !used.has(token.key);
    if (token.expand) used.add(token.key);
    token.text = resolve(token, token.entry, token.first);
  }
  return found.map((f) => f.token);
}
