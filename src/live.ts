// Live Preview: shows the codes resolved until the cursor touches them

import { type EditorState, type Extension, RangeSetBuilder } from '@codemirror/state';
import {
  Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType,
} from '@codemirror/view';
import type { Analyzer } from './document.ts';
import { render } from './reading.ts';
import type { Token } from './scan.ts';

class AcronymWidget extends WidgetType {
  private token: Token;

  constructor(token: Token) {
    super();
    this.token = token;
  }

  eq(other: AcronymWidget): boolean {
    return other.token.text === this.token.text && other.token.entry?.long === this.token.entry?.long;
  }

  toDOM(view: EditorView): HTMLElement {
    return render(view.dom.ownerDocument, this.token);
  }

  ignoreEvent(): boolean {
    return false; // a click places the cursor and reveals the code
  }
}

export function livePreview(analyzer: Analyzer, enabled: (state: EditorState) => boolean): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      tokens: Token[] = [];

      constructor(view: EditorView) {
        this.read(view.state);
        this.decorations = this.build(view);
      }

      read(state: EditorState) {
        this.tokens = analyzer.analyze(state.doc.toString()).tokens
          .filter((t) => t.visible && !t.hidden && (t.active || !t.entry))
          .sort((a, b) => a.from - b.from);
      }

      update(update: ViewUpdate) {
        if (update.docChanged) this.read(update.state);
        if (update.docChanged || update.selectionSet || update.viewportChanged
            || enabled(update.state) !== enabled(update.startState)) {
          this.decorations = this.build(update.view);
        }
      }

      build(view: EditorView): DecorationSet {
        const builder = new RangeSetBuilder<Decoration>();
        if (!enabled(view.state)) return builder.finish();
        const { ranges } = view.state.selection;
        for (const t of this.tokens) {
          if (t.raw.includes('\n')) continue;
          if (!view.visibleRanges.some((r) => t.from >= r.from && t.to <= r.to)) continue;
          if (ranges.some((r) => r.from <= t.to && r.to >= t.from)) continue;
          builder.add(t.from, t.to, Decoration.replace({ widget: new AcronymWidget(t) }));
        }
        return builder.finish();
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}
