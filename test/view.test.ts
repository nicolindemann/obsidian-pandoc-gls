import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { parse } from 'yaml';
import { Analyzer } from '../src/document.ts';
import { renderCodes } from '../src/reading.ts';

const { window } = new JSDOM('<body></body>', { pretendToBeVisual: true });
Object.assign(globalThis, {
  window,
  document: window.document,
  MutationObserver: window.MutationObserver,
  Node: window.Node,
  HTMLElement: window.HTMLElement,
  getComputedStyle: window.getComputedStyle,
  requestAnimationFrame: window.requestAnimationFrame,
  cancelAnimationFrame: window.cancelAnimationFrame,
});
window.Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
const { EditorSelection, EditorState } = await import('@codemirror/state');
const { EditorView } = await import('@codemirror/view');
const { livePreview } = await import('../src/live.ts');

const source = [
  '---',
  'acronyms:',
  '  - "CA: Conversational Agent"',
  '---',
  'First **(+CA)s** here, `(+CA)`, (+XX).',
  '',
  'Second (+CA) and (+^CA)[^1].',
  '',
  '| (+CA) |',
  '',
  '[^1]: Note (+CA).',
  '',
].join('\n');
const analyzer = new Analyzer(parse);

function html(markup: string, lines?: { start: number; end: number }): string {
  const el = window.document.createElement('div');
  el.innerHTML = markup;
  renderCodes(el, analyzer.analyze(source), lines);
  return el.textContent!;
}

const first = '<p>First <strong>(+CA)s</strong> here, <code>(+CA)</code>, (+XX).</p>';

test('reading view: sections in any order', () => {
  assert.equal(html('<p>Second (+CA) and (+^CA)</p>', { start: 6, end: 6 }), 'Second CA and CAs');
  for (let i = 0; i < 2; i++) {
    assert.equal(html(first, { start: 4, end: 4 }),
      'First Conversational Agent (CA)s here, (+CA), (+XX).');
  }
  assert.equal(html('<section class="footnotes"><li>Note (+CA).</li></section>', { start: 10, end: 10 }),
    'Note CA.');
});

test('reading view: section unknown', () => {
  assert.equal(html('<p>Second (+CA) and (+^CA)</p>'), 'Second CA and CAs');
  assert.equal(html(first + '<p>Second (+CA) and</p>'),
    'First Conversational Agent (CA)s here, (+CA), (+XX).Second CA and');
});

test('live preview: resolved until the cursor touches it', () => {
  let live = true;
  const view = new EditorView({
    parent: window.document.body,
    state: EditorState.create({ doc: source, extensions: [livePreview(analyzer, () => live)] }),
  });
  const text = () => view.contentDOM.textContent!;
  assert.match(text(), /First \*\*Conversational Agent \(CA\)s\*\* here, `\(\+CA\)`, \(\+XX\)/);
  assert.match(text(), /Second CA and CAs\[\^1\]/);
  assert.equal(view.contentDOM.querySelectorAll('.pandoc-gls-unknown').length, 1);

  const at = source.indexOf('(+CA)');
  view.dispatch({ selection: EditorSelection.cursor(at + 2) });
  assert.match(text(), /First \*\*\(\+CA\)s\*\*/);
  assert.equal(view.state.doc.toString(), source);

  // without the first use, the second paragraph spells it out
  view.dispatch({ changes: { from: at, to: at + 5 }, selection: { anchor: 0 } });
  assert.match(text(), /Second Conversational Agent \(CA\) and/);

  live = false;
  view.dispatch({ selection: { anchor: 1 } });
  assert.match(text(), /Second \(\+CA\) and/);
  view.destroy();
});
