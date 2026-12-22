import {
  MarkdownView, Plugin, TFile, editorLivePreviewField, parseYaml,
} from 'obsidian';
import { Analyzer } from './document.ts';
import { livePreview } from './live.ts';
import { renderCodes } from './reading.ts';

export default class PandocGlsPlugin extends Plugin {
  private analyzer = new Analyzer(parseYaml);
  /** what the open reading views were rendered with */
  private signatures = new Map<string, string>();

  onload(): void {
    this.registerMarkdownPostProcessor(async (el, ctx) => {
      if (!/\([+-]|\\[A-Za-z]/.test(el.textContent ?? '')) return;
      const info = ctx.getSectionInfo(el);
      let source = info?.text;
      if (source === undefined) {
        const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
        if (!(file instanceof TFile)) return;
        source = await this.app.vault.cachedRead(file);
      }
      const analysis = this.analyzer.analyze(source);
      if (!this.signatures.has(ctx.sourcePath)) {
        this.signatures.set(ctx.sourcePath, analysis.signature);
      }
      renderCodes(el, analysis, info ? { start: info.lineStart, end: info.lineEnd } : undefined);
    });

    this.registerEditorExtension(
      livePreview(this.analyzer, (state) => state.field(editorLivePreviewField, false) ?? false),
    );

    // Obsidian only renders edited sections again, but an edit can move the
    // first use to another section
    const refresh = (file: TFile, source: string) => {
      const known = this.signatures.get(file.path);
      if (known === undefined) return;
      const { signature } = this.analyzer.analyze(source);
      if (signature === known) return;
      this.signatures.set(file.path, signature);
      for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
        if (leaf.view instanceof MarkdownView && leaf.view.file?.path === file.path) {
          leaf.view.previewMode.rerender(true);
        }
      }
    };
    this.registerEvent(this.app.metadataCache.on('changed', (file, data) => refresh(file, data)));
  }
}
