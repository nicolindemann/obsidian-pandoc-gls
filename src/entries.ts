// Acronym definitions from the front matter, same forms as pandoc-gls-yaml

export interface Entry {
  key: string;
  short: string;
  long: string;
  shortPlural: string;
  longPlural: string;
}

export type Entries = Map<string, Entry>;

/** Markdown and LaTeX markup → plain text, as far as acronyms need it */
export function plain(value: unknown): string {
  return String(value ?? '')
    .replace(/\\[A-Za-z]+\s*\{([^{}]*)\}/g, '$1')
    .replace(/(\*\*|\*|`)(\S(?:.*?\S)?)\1/g, '$2')
    .replace(/(?<![A-Za-z0-9])_(\S(?:.*?\S)?)_(?![A-Za-z0-9])/g, '$1')
    .replace(/\\([^A-Za-z0-9\s])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function readEntry(item: unknown): Entry | null {
  let short: unknown, long: unknown, key: unknown, shortPlural: unknown, longPlural: unknown;
  if (typeof item === 'string') {
    const m = /^(.+?):\s+(.+)$/s.exec(item.trim());
    if (m) [, short, long] = m;
  } else if (item && typeof item === 'object' && !Array.isArray(item)) {
    const o = item as Record<string, unknown>;
    if (o.acronym != null) {
      short = o.acronym;
      long = o.phrase;
      key = o.key ?? o.identifier;
      shortPlural = o['acronym-plural'];
      longPlural = o['phrase-plural'];
    } else {
      const pairs = Object.entries(o);
      if (pairs.length === 1) [short, long] = pairs[0];
    }
  }
  const s = plain(short), l = plain(long);
  if (!s || !l) return null;
  return {
    key: key != null ? String(key) : s.replace(/\s/g, ''),
    short: s,
    long: l,
    shortPlural: shortPlural != null ? plain(shortPlural) : s + 's',
    longPlural: longPlural != null ? plain(longPlural) : l + 's',
  };
}

export function readEntries(frontmatter: unknown): Entries {
  const entries: Entries = new Map();
  const list = (frontmatter as Record<string, unknown> | null | undefined)?.acronyms;
  if (!Array.isArray(list)) return entries;
  for (const item of list) {
    const entry = readEntry(item);
    if (entry && !entries.has(entry.key)) entries.set(entry.key, entry);
  }
  return entries;
}
