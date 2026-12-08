import {
  EditorView,
  PluginValue,
  ViewPlugin,
  ViewUpdate
} from "@codemirror/view";
import { editorInfoField } from "obsidian";
import type { LanguageSetting } from "../../core/i18n";
import { createDiagramBaseName } from "./diagram-file-name";
import { ObsidianDiagramSurface } from "./diagram-surface";
import type { DiagramColorTheme } from "../../core/renderer";
import type { HostActions, MermaidBlockLocation } from "../../types/host";
import { createMermaidSourceSlice } from "../../core/visual-editor/fenced-source";

const WIDGET_SELECTOR = ".cm-embed-block.cm-lang-mermaid";
const HOST_CLASS = "mermaid-box-live-host";
const HIDDEN_CLASS = "mermaid-box-live-hidden";
const GUARD_CLASS = "mermaid-box-live-guard";
const CORE_OUTPUT_SELECTOR = ".mermaid, .mermaid-wrapper";
const FENCE_PATTERN = /^\s*(`{3,}|~{3,})\s*([A-Za-z0-9_+-]*)/;
const CLOSING_FENCE_PATTERN = /^\s*(`{3,}|~{3,})\s*$/;

interface LivePreviewHost {
  isOfficialRendererEnabled(): boolean;
  getMermaidLanguage(): LanguageSetting;
  getDiagramColorTheme(): DiagramColorTheme;
  getHostActions(): HostActions;
  registerLivePreviewRescan(callback: (force: boolean) => void): () => void;
}

interface MermaidSource {
  text: string;
  blockFrom: number;
  blockTo: number;
  sourceFrom: number;
  sourceTo: number;
}

interface ManagedEntry {
  source: string;
  block: MermaidBlockLocation;
  surface: ObsidianDiagramSurface;
}

export function createLivePreviewExtension(plugin: LivePreviewHost) {
  return ViewPlugin.fromClass(
    class implements PluginValue {
      private readonly managed = new Map<HTMLElement, ManagedEntry>();
      private readonly observer: MutationObserver;
      private readonly unregisterRescan: () => void;
      private animationFrame: number | null = null;
      private restoreScrollFrame: number | null = null;
      private forceRender = false;
      private destroyed = false;

      constructor(private readonly view: EditorView) {
        this.observer = new MutationObserver(() => this.schedule());
        this.observer.observe(view.dom, { childList: true, subtree: true });
        this.unregisterRescan = plugin.registerLivePreviewRescan((force) => {
          this.forceRender = this.forceRender || force;
          this.schedule();
        });
        this.schedule();
      }

      update(update: ViewUpdate): void {
        if (update.docChanged || update.viewportChanged) {
          this.schedule();
        }
      }

      docViewUpdate(): void {
        this.scan();
      }

      destroy(): void {
        this.destroyed = true;
        if (this.animationFrame !== null) {
          window.cancelAnimationFrame(this.animationFrame);
          this.animationFrame = null;
        }
        if (this.restoreScrollFrame !== null) {
          window.cancelAnimationFrame(this.restoreScrollFrame);
          this.restoreScrollFrame = null;
        }
        this.unregisterRescan();
        this.observer.disconnect();
        for (const [widget, entry] of Array.from(this.managed)) {
          this.dispose(widget, entry);
        }
        this.managed.clear();
      }

      private schedule(): void {
        if (this.animationFrame !== null || this.destroyed) {
          return;
        }

        this.animationFrame = window.requestAnimationFrame(() => {
          this.animationFrame = null;
          if (!this.destroyed) {
            this.scan();
          }
        });
      }

      private scan(): void {
        if (this.forceRender) {
          for (const [widget, entry] of Array.from(this.managed)) {
            this.dispose(widget, entry);
            this.managed.delete(widget);
          }
          this.forceRender = false;
        }

        for (const [widget, entry] of Array.from(this.managed)) {
          if (!widget.isConnected) {
            this.dispose(widget, entry);
            this.managed.delete(widget);
          }
        }

        const widgets = Array.from(
          this.view.dom.querySelectorAll<HTMLElement>(WIDGET_SELECTOR)
        );

        for (const widget of widgets) {
          this.ensureRenderer(widget);
        }
      }

      private ensureRenderer(widget: HTMLElement): void {
        if (!plugin.isOfficialRendererEnabled()) {
          this.releaseWidget(widget);
          return;
        }

        const source = this.findSource(widget);
        if (source === null) {
          return;
        }

        const current = this.managed.get(widget);
        const host = widget.querySelector<HTMLElement>(`:scope > .${HOST_CLASS}`);
        const sourcePath = this.getSourcePath();

        if (current && current.source === source.text && host) {
          current.block = createBlockLocation(sourcePath, source);
          this.hideCoreOutput(widget, host, current);
          return;
        }

        if (current) {
          this.dispose(widget, current);
          this.managed.delete(widget);
        }

        const nextHost = createDiv({ cls: HOST_CLASS });
        widget.appendChild(nextHost);

        let entry: ManagedEntry | null = null;
        const surface = new ObsidianDiagramSurface(nextHost, {
          source: source.text,
          exportBaseName: createDiagramBaseName(sourcePath),
          host: plugin.getHostActions(),
          getLanguage: () => plugin.getMermaidLanguage(),
          getColorTheme: () => plugin.getDiagramColorTheme(),
          getBlockLocation: () =>
            entry?.block ?? createBlockLocation(this.getSourcePath(), source),
          openSourceInPlace: () => {
            if (entry) {
              this.selectSource(entry.block);
            }
          }
        });
        entry = {
          source: source.text,
          block: createBlockLocation(sourcePath, source),
          surface
        };
        this.managed.set(widget, entry);

        void surface.refresh().then(() => {
          if (
            !this.destroyed &&
            widget.isConnected &&
            this.managed.get(widget)?.surface === surface
          ) {
            this.hideCoreOutput(widget, nextHost, entry);
          }
        });
      }

      private hideCoreOutput(
        widget: HTMLElement,
        host: HTMLElement,
        entry: ManagedEntry
      ): void {
        const viewer = host.querySelector(".mermaid-box-viewer");
        if (!viewer) {
          return;
        }

        widget.classList.add(GUARD_CLASS);
        for (const child of Array.from(widget.children)) {
          if (child !== host && child.matches(CORE_OUTPUT_SELECTOR)) {
            child.classList.add(HIDDEN_CLASS);
          } else {
            child.classList.remove(HIDDEN_CLASS);
          }
        }
      }

      private selectSource(block: MermaidBlockLocation): void {
        const max = this.view.state.doc.length;
        const from = Math.max(0, Math.min(block.sourceFrom, max));
        const scrollTop = this.view.scrollDOM.scrollTop;

        this.view.dispatch({
          selection: { anchor: from }
        });
        this.view.focus();
        if (this.restoreScrollFrame !== null) {
          window.cancelAnimationFrame(this.restoreScrollFrame);
        }
        this.restoreScrollFrame = window.requestAnimationFrame(() => {
          this.restoreScrollFrame = null;
          if (!this.destroyed) {
            this.view.scrollDOM.scrollTop = scrollTop;
          }
        });
      }

      private releaseWidget(widget: HTMLElement): void {
        const entry = this.managed.get(widget);
        if (entry) {
          this.dispose(widget, entry);
          this.managed.delete(widget);
        }

        widget.querySelector(`:scope > .${HOST_CLASS}`)?.remove();
        widget.classList.remove(GUARD_CLASS);
        for (const child of Array.from(widget.children)) {
          child.classList.remove(HIDDEN_CLASS);
        }
      }

      private dispose(widget: HTMLElement, entry: ManagedEntry): void {
        widget.classList.remove(GUARD_CLASS);
        for (const child of Array.from(widget.children)) {
          child.classList.remove(HIDDEN_CLASS);
        }

        entry.surface.destroy();
        widget.querySelector(`:scope > .${HOST_CLASS}`)?.remove();
      }

      private findSource(widget: HTMLElement): MermaidSource | null {
        let offset: number;

        try {
          offset = this.view.posAtDOM(widget, 0);
        } catch {
          return null;
        }

        const doc = this.view.state.doc;
        const line = doc.lineAt(Math.max(0, Math.min(offset, doc.length)));

        let openLine = -1;
        let fenceChar = "";
        let fenceLength = 0;

        for (let n = line.number; n >= 1; n--) {
          const match = doc.line(n).text.match(FENCE_PATTERN);
          if (!match) {
            continue;
          }

          if (match[2].toLowerCase() !== "mermaid") {
            return null;
          }

          openLine = n;
          fenceChar = match[1][0];
          fenceLength = match[1].length;
          break;
        }

        if (openLine === -1) {
          return null;
        }

        for (let n = openLine + 1; n <= doc.lines; n++) {
          const match = doc.line(n).text.match(CLOSING_FENCE_PATTERN);
          if (!match || match[1][0] !== fenceChar || match[1].length < fenceLength) {
            continue;
          }

          const open = doc.line(openLine);
          const close = doc.line(n);
          const contentStart = Math.min(open.to + 1, close.from);
          const contentEnd = close.from;
          const offsetInBlock = offset >= open.from - 1 && offset <= close.to + 1;

          if (!offsetInBlock) {
            return null;
          }

          const sourceSlice = createMermaidSourceSlice(
            doc.sliceString(contentStart, contentEnd),
            contentStart,
            contentEnd
          );
          return {
            text: sourceSlice.text,
            blockFrom: open.from,
            blockTo: close.to,
            sourceFrom: sourceSlice.sourceFrom,
            sourceTo: sourceSlice.sourceTo
          };
        }

        return null;
      }

      private getSourcePath(): string {
        return this.view.state.field(editorInfoField, false)?.file?.path ?? "";
      }
    }
  );
}

function createBlockLocation(
  filePath: string,
  source: MermaidSource
): MermaidBlockLocation {
  return {
    filePath,
    blockFrom: source.blockFrom,
    blockTo: source.blockTo,
    sourceFrom: source.sourceFrom,
    sourceTo: source.sourceTo
  };
}
