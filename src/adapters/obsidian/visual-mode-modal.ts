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
  private titleDragCleanup: (() => void) | null = null;
  private titleDrag:
    | {
        readonly pointerId: number;
        readonly startX: number;
        readonly startY: number;
        readonly offsetX: number;
        readonly offsetY: number;
      }
    | null = null;
  private titleOffsetX = 0;
  private titleOffsetY = 0;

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
    this.modalEl.style.removeProperty("translate");
    this.titleOffsetX = 0;
    this.titleOffsetY = 0;
    this.setTitle(text.visualModeTitle);
    this.bindTitleDrag();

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
      gridEnabledByDefault: true,
      viewerLayoutMode: "fill",
      editorEnabled:
        this.options.getVisualEditorEnabled() &&
        this.options.request.source.trim().length > 0,
      autoEnterEdit: true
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
    this.titleDragCleanup?.();
    this.titleDragCleanup = null;
    this.titleDrag = null;
    this.surface?.destroy();
    this.surface = null;
    this.contentHost?.remove();
    this.contentHost = null;
    this.contentEl.empty();
    this.modalEl.classList.remove("mermaid-box-visual-mode-modal");
    this.modalEl.style.removeProperty("translate");
    this.allowClose = false;
    this.options.onClosed?.(this);
  }

  private bindTitleDrag(): void {
    const titlebar =
      this.modalEl.querySelector<HTMLElement>(".modal-titlebar") ??
      this.titleEl;
    const handlePointerDown = (event: PointerEvent): void => {
      if (
        event.button !== 0 ||
        (event.target instanceof Element &&
          event.target.closest(
            "button, a, input, select, textarea, [role='button']"
          ) !== null)
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.titleDrag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        offsetX: this.titleOffsetX,
        offsetY: this.titleOffsetY
      };
      titlebar.setPointerCapture(event.pointerId);
      titlebar.classList.add("is-dragging");
    };
    const handlePointerMove = (event: PointerEvent): void => {
      const drag = this.titleDrag;
      if (!drag || drag.pointerId !== event.pointerId) {
        return;
      }
      this.titleOffsetX = drag.offsetX + event.clientX - drag.startX;
      this.titleOffsetY = drag.offsetY + event.clientY - drag.startY;
      this.modalEl.style.setProperty(
        "translate",
        `${this.titleOffsetX}px ${this.titleOffsetY}px`
      );
      event.preventDefault();
      event.stopPropagation();
    };
    const finishDrag = (event: PointerEvent): void => {
      if (this.titleDrag?.pointerId !== event.pointerId) {
        return;
      }
      this.titleDrag = null;
      titlebar.classList.remove("is-dragging");
      if (titlebar.hasPointerCapture(event.pointerId)) {
        titlebar.releasePointerCapture(event.pointerId);
      }
    };
    titlebar.addEventListener("pointerdown", handlePointerDown);
    titlebar.addEventListener("pointermove", handlePointerMove);
    titlebar.addEventListener("pointerup", finishDrag);
    titlebar.addEventListener("pointercancel", finishDrag);
    this.titleDragCleanup = () => {
      titlebar.removeEventListener("pointerdown", handlePointerDown);
      titlebar.removeEventListener("pointermove", handlePointerMove);
      titlebar.removeEventListener("pointerup", finishDrag);
      titlebar.removeEventListener("pointercancel", finishDrag);
      titlebar.classList.remove("is-dragging");
    };
  }
}
