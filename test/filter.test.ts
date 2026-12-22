// The plugin has to show what pandoc prints: put the resolved text into the
// source and compare with the output of the filter. Needs pandoc.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { Analyzer } from '../src/document.ts';

const dir = new URL('.', import.meta.url).pathname;
const files = readdirSync(dir + 'cases').map((f) => `${dir}cases/${f}`);

function pandoc(input: string, ...args: string[]): Promise<string> {
  return new Promise((done, fail) => {
    const p = execFile('pandoc', ['-t', 'plain', '--wrap=none', ...args],
      { maxBuffer: 1e8 }, (e, out) => (e ? fail(e) : done(out)));
    p.stdin!.end(input);
  });
}

for (const file of files) {
  test(`same as the filter: ${file.split('/').pop()}`, async () => {
    const source = readFileSync(file, 'utf8');
    const { tokens } = new Analyzer(parse).analyze(source);
    assert.ok(tokens.length > 0);
    let out = '', pos = 0;
    for (const t of tokens.filter((t) => t.active).sort((a, b) => a.from - b.from)) {
      out += source.slice(pos, t.from) + t.text;
      pos = t.to;
    }
    out += source.slice(pos);
    const [mine, theirs] = await Promise.all([
      pandoc(out), pandoc(source, '--lua-filter', dir + 'pandoc-gls-yaml.lua'),
    ]);
    // column widths of tables depend on the source
    const lines = (s: string) => s.replace(/-{2,}/g, '--').replace(/ {2,}/g, '  ').split('\n');
    assert.deepEqual(lines(mine), lines(theirs));
  });
}
