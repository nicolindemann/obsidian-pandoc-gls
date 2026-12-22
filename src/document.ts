import { type Entries, readEntries } from './entries.ts';
import { type Token, bodyStart, scan } from './scan.ts';

export interface Analysis {
  source: string;
  entries: Entries;
  /** in printing order */
  tokens: Token[];
  /** changes whenever some code has to be shown differently */
  signature: string;
}

/** Analyses note texts; keeps the last results, as every section asks again. */
export class Analyzer {
  private cache: Analysis[] = [];
  private yaml = new Map<string, Entries>();
  private parseYaml: (yaml: string) => unknown;

  constructor(parseYaml: (yaml: string) => unknown) {
    this.parseYaml = parseYaml;
  }

  analyze(source: string): Analysis {
    const hit = this.cache.find((a) => a.source === source);
    if (hit) return hit;
    const entries = this.entries(source.slice(0, bodyStart(source)));
    const tokens = scan(source, entries);
    const signature = JSON.stringify([
      [...entries.values()],
      tokens.map((t) => t.raw + (t.active ? (t.first ? '1' : '0') : '-')),
    ]);
    const analysis = { source, entries, tokens, signature };
    this.cache = [analysis, ...this.cache].slice(0, 6);
    return analysis;
  }

  private entries(frontmatter: string): Entries {
    if (!/^acronyms[ \t]*:/m.test(frontmatter)) return new Map();
    let entries = this.yaml.get(frontmatter);
    if (!entries) {
      try {
        entries = readEntries(this.parseYaml(frontmatter.replace(/^---.*\n|(?:---|\.\.\.)\s*$/g, '')));
      } catch {
        entries = new Map(); // invalid while typing
      }
      if (this.yaml.size > 20) this.yaml.clear();
      this.yaml.set(frontmatter, entries);
    }
    return entries;
  }
}
