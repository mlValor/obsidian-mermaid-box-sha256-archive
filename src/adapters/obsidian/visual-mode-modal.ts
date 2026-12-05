import { App, Modal } from "obsidian";
import type { LanguageSetting } from "../../core/i18n";
import type { DiagramColorTheme } from "../../core/renderer";
import type { HostActions, OpenVisualModeRequest } from "../../types/host";
import { createDiagramBaseName } from "./diagram-file-name";
import { ObsidianDiagramSurface } from "./diagram-surface";
import { getStrings } from "./i18n";

export interface VisualModeModalOptions {
  readonly request: OpenVisualModeRequest;
  readonly host: HostActions;
  readonly getLanguage: () => LanguageSetting;
  readonly getColorTheme: () => DiagramColorTheme;
  readonly getVisualEditorEnabled: () => boolean;
  readonly onClosed?: (modal: VisualModeModal) => void;
}

/**
 * Hosts an enlarged, isolated copy of the shared diagram surface. The modal
 * never writes source or layout state; it only turns the existing read-only
 * viewer into a focused workspace for the next Visual Mode editing slice.
 */
export class VisualModeModal extends Modal {
  private readonly options: VisualModeModalOptions;
  private surface: ObsidianDiagramSurface | null = null;
  private contentHost: HTMLElement | null = null;
  private allowClose = false;

  constructor(app: App, options: VisualModeModalOptions) {
    super(app);
    this.options = options;
  }

  get filePath(): string {
    return this.options.request.block.filePath;
  }

  onOpen(): void {
    const text = getStrings(this.options.getLanguage());
    this.modalEl.classList.add("mermaid-box-visual-mode-modal");
    this.contentEl.classList.add("mermaid-box-visual-mode-modal-content");
    this.setTitle(text.visualModeTitle);

    const contentHost = document.createElement("div");
    contentHost.className = "mermaid-box-visual-mode";
    this.contentEl.replaceChildren(contentHost);
    this.contentHost = contentHost;

    const surface = new ObsidianDiagramSurface(contentHost, {
      source: this.options.request.source,
      exportBaseName: createDiagramBaseName(
        this.options.request.block.filePath
      ),
      host: this.options.host,
      getLanguage: this.options.getLanguage,
      getColorTheme: this.options.getColorTheme,
      getBlockLocation: () => this.options.request.block,
      allowVisualMode: false,
      interactionEnabledByDefault: true,
      showInteractionToggle: false,
      editorEnabled:
        this.options.getVisualEditorEnabled() &&
        this.options.request.source.trim().length > 0,
      editorTitleElement: this.titleEl,
      onRequestClose: () => this.close()
    });
    this.surface = surface;
    void surface.refresh();
  }

  refresh(): void {
    if (!this.surface) {
      return;
    }

    this.setTitle(getStrings(this.options.getLanguage()).visualModeTitle);
    void this.surface.refresh();
  }

  override close(): void {
    if (!this.allowClose && this.surface?.requestHostClose(() => {
      this.allowClose = true;
      this.close();
    })) {
      return;
    }
    this.allowClose = true;
    super.close();
  }

  forceClose(): void {
    this.allowClose = true;
    super.close();
  }

  onClose(): void {
    this.surface?.destroy();
    this.surface = null;
    this.contentHost?.remove();
    this.contentHost = null;
    this.contentEl.empty();
    this.modalEl.classList.remove("mermaid-box-visual-mode-modal");
    this.allowClose = false;
    this.options.onClosed?.(this);
  }
}
