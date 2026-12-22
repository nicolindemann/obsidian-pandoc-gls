import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from 'yaml';
import { Analyzer } from '../src/document.ts';

const head = '---\nacronyms:\n  - "CA: Conversational Agent"\n  - "AI: Artificial Intelligence"\n---\n';
const analyzer = new Analyzer(parse);
/** resolved codes in source order */
const texts = (body: string) => [...analyzer.analyze(head + body).tokens]
  .sort((a, b) => a.from - b.from).map((t) => t.text);

const LONG = 'Conversational Agent (CA)';

test('code, math and comments are no use', () => {
  assert.deepEqual(texts('`(+CA)` ``a ` (+CA)`` $x(+CA)$ $$(+CA)$$ <!-- (+CA) -->\n\n```\n(+CA)\n```\n\n~~~ js\n(+CA)\n~~~\n(+CA)'), [LONG]);
});

test('dollar signs in text are no math', () => {
  assert.deepEqual(texts('5$ and (+CA) for 6$'), [LONG]);
});

test('\\gls counts and is resolved', () => {
  assert.deepEqual(texts('\\gls{CA} (+CA) \\glsdisp{AI}{machine \\textit{learning} (AI)} (+AI)'),
    [LONG, 'CA', 'machine learning (AI)', 'AI']);
});

test('raw LaTeX: \\gls counts, (+KEY) stays', () => {
  assert.deepEqual(texts('\\begin{table}\n(+CA) \\gls{AI}\n\\end{table}\n\n(+CA) (+AI)'),
    ['(+CA)', 'Artificial Intelligence (AI)', LONG, 'AI']);
  assert.deepEqual(texts('\\textbf{(+CA)} (+CA)'), ['(+CA)', LONG]);
  assert.deepEqual(texts('`\\gls{CA}`{=latex} (+CA)'), [LONG, 'CA']);
  assert.deepEqual(texts('```{=latex}\n\\gls{CA}\n```\n(+CA)'), [LONG, 'CA']);
});

test('footnotes count where they are referenced', () => {
  assert.deepEqual(texts('(-CA)[^b] (+CA)\n\n[^a]: unused (+AI)\n\n[^b]: (+CA)\n\n    (+AI)\n\n(+AI)'),
    ['CA', 'CA', '(+AI)', LONG, 'Artificial Intelligence (AI)', 'AI']);
});

test('a caption below a table comes first', () => {
  assert.deepEqual(texts('| a | b |\n|---|---|\n| (+CA) | x |\n\n: About (+CA)\n'), ['CA', LONG]);
});

test('unknown keys, numbers, links', () => {
  assert.deepEqual(texts('(+XX) (-1) (+49) [x](+CA)'), ['(+XX)']);
});

test('without definitions nothing happens', () => {
  assert.deepEqual(analyzer.analyze('(+CA)').tokens, []);
  assert.deepEqual(analyzer.analyze('---\nacronyms: [\n---\n(+CA)').tokens, []);
});
