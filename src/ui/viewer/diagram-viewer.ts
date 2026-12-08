import {
  calculateFitPageViewport,
  calculateMermaidDefaultViewport,
  createInitialViewerState,
  VIEWPORT_MAX_SCALE,
  VIEWPORT_MIN_SCALE,
  type ViewerFitMode,
  type ViewerContentSize,
  type ViewerViewportState
} from "./viewer-state";
import type { PngExportScale } from "../export/png-export";
import { ViewportController } from "./viewport-controller";

export interface DiagramViewerLabels {
  readonly viewer: string;
  readonly viewport: string;
  readonly toolbar: string;
  readonly toolbarToggle: string;
  readonly visualMode: string;
  readonly interactionEnable: string;
  readonly interactionDisable: string;
  readonly gridEnable: string;
  readonly gridDisable: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
  readonly fitWidth: string;
  readonly actualSize: string;
  readonly copySource: string;
  readonly exportMenu: string;
  readonly exportMmd: string;
  readonly exportSvg: string;
  readonly exportPng: string;
  readonly exportPngScale: (scale: PngExportScale) => string;
  readonly exportPngAction: string;

  readonly openSource: string;
  readonly zoomStatus: (percent: number) => string;
  readonly canvasStatus: (
    percent: number,
    fitMode: ViewerFitMode
  ) => string;
}

export type DiagramViewerStatusTone = "info" | "success" | "error";

export interface DiagramPngExportRequest {
  readonly scale: PngExportScale;
}

export interface DiagramViewerActions {
  readonly onVisualMode?: () => void;
  readonly onCopySource?: () => void;
  readonly onExportMmd?: () => void;
  readonly onExportSvg?: () => void;
  readonly onExportPng?: (request: DiagramPngExportRequest) => void;
  readonly onOpenSource?: () => void;
}

export interface DiagramViewerOptions {
  readonly labels: DiagramViewerLabels;
  readonly actions?: DiagramViewerActions;
  readonly interaction?: DiagramViewerInteractionOptions;
  readonly layoutMode?: "natural" | "fill";
  readonly onLayoutChange?: (state: ViewerViewportState) => void;
}

export interface DiagramViewerInteractionOptions {
  readonly enabledByDefault?: boolean;
  readonly showToggle?: boolean;
  readonly gridEnabledByDefault?: boolean;
}

const MESSAGE_MIN_HEIGHT = 180;
const MESSAGE_MAX_HEIGHT = 320;
const SCALE_EPSILON = 0.0001;
let nextViewerId = 1;

export class DiagramViewer {
  private readonly hostElement: HTMLElement;
  private readonly rootElement: HTMLElement;
  private readonly viewerLabelElement: HTMLElement;
  private readonly toolbarElement: HTMLElement;
  private readonly toolbarLabelElement: HTMLElement;
  private readonly toolbarToggleButton: HTMLButtonElement;
  private readonly toolbarActionsElement: HTMLElement;
  private readonly visualModeButton: HTMLButtonElement;
  private readonly interactionButton: HTMLButtonElement;
  private readonly gridButton: HTMLButtonElement;
  private readonly zoomControlsElement: HTMLElement;
  private readonly zoomOutButton: HTMLButtonElement;
  private readonly zoomInButton: HTMLButtonElement;
  private readonly fitWidthButton: HTMLButtonElement;
  private readonly actualSizeButton: HTMLButtonElement;
  private readonly copySourceButton: HTMLButtonElement;
  private readonly exportMenuElement: HTMLDetailsElement;
  private readonly exportMenuSummaryElement: HTMLElement;
  private readonly exportMmdButton: HTMLButtonElement;
  private readonly exportSvgButton: HTMLButtonElement;
  private readonly exportPngGroupElement: HTMLFieldSetElement;
  private readonly exportPngLegendElement: HTMLLegendElement;
  private readonly exportPngScaleLabelElement: HTMLLabelElement;
  private readonly exportPngScaleInput: HTMLInputElement;
  private readonly exportPngButton: HTMLButtonElement;

  private readonly openSourceButton: HTMLButtonElement;
  private readonly zoomBadgeElement: HTMLOutputElement;
  private readonly zoomStatusElement: HTMLElement;
  private readonly viewportElement: HTMLElement;
  private readonly viewportLabelElement: HTMLElement;
  private readonly renderedElement: HTMLElement;
  private readonly footerElement: HTMLElement;
  private readonly viewportController: ViewportController;

  private readonly resizeObserver: ResizeObserver | null;
  private readonly actions: DiagramViewerActions;
  private readonly actionCleanups: Array<() => void> = [];
  private labels: DiagramViewerLabels;
  private animationFrame: number | null = null;
  private layoutSignature = "";
  private preservedViewForNextLayout: ViewerViewportState | null = null;
  private hasInteractiveContent = false;
  private toolbarExpanded = false;
  private interactionEnabled: boolean;
  private gridEnabled: boolean;
  private readonly interactionToggleVisible: boolean;
  private readonly layoutMode: "natural" | "fill";
  private destroyed = false;

  constructor(hostElement: HTMLElement, options: DiagramViewerOptions) {
    this.hostElement = hostElement;
    this.labels = options.labels;
    this.actions = options.actions ?? {};
    this.interactionEnabled = options.interaction?.enabledByDefault === true;
    this.interactionToggleVisible = options.interaction?.showToggle !== false;
    this.gridEnabled = options.interaction?.gridEnabledByDefault === true;
    this.layoutMode = options.layoutMode === "fill" ? "fill" : "natural";
    this.rootElement = document.createElement("section");
    this.rootElement.className = "mermaid-box-viewer";
    this.rootElement.classList.toggle(
      "is-fill-mode",
      this.layoutMode === "fill"
    );
    this.rootElement.setAttribute("role", "group");
    const viewerLabelId = `mermaid-box-viewer-label-${nextViewerId++}`;
    this.viewerLabelElement = document.createElement("span");
    this.viewerLabelElement.className = "mermaid-box-visually-hidden";
    this.viewerLabelElement.id = viewerLabelId;
    this.rootElement.setAttribute("aria-labelledby", viewerLabelId);

    this.toolbarElement = document.createElement("div");
    this.toolbarElement.className = "mermaid-box-viewer-toolbar";
    this.toolbarElement.setAttribute("role", "toolbar");
    this.toolbarElement.setAttribute("aria-orientation", "horizontal");
    const toolbarLabelId = `mermaid-box-viewer-toolbar-label-${nextViewerId++}`;
    this.toolbarLabelElement = document.createElement("span");
    this.toolbarLabelElement.className = "mermaid-box-visually-hidden";
    this.toolbarLabelElement.id = toolbarLabelId;
    this.toolbarElement.setAttribute("aria-labelledby", toolbarLabelId);

    const actionsId = `mermaid-box-viewer-actions-${nextViewerId++}`;
    this.toolbarToggleButton = createToolbarButton(
      "mermaid-box-viewer-toolbar-toggle",
      "⋯"
    );
    this.toolbarToggleButton.setAttribute("aria-controls", actionsId);
    this.toolbarToggleButton.setAttribute("aria-expanded", "false");

    this.toolbarActionsElement = document.createElement("div");
    this.toolbarActionsElement.className = "mermaid-box-viewer-toolbar-actions";
    this.toolbarActionsElement.id = actionsId;

    this.visualModeButton = createToolbarIconButton(
      "mermaid-box-viewer-toolbar-button mermaid-box-viewer-toolbar-button--icon",
      "expand"
    );
    this.interactionButton = createToolbarIconButton(
      "mermaid-box-viewer-toolbar-button mermaid-box-viewer-toolbar-button--icon mermaid-box-viewer-interaction-toggle",
      "move"
    );
    this.interactionButton.setAttribute("aria-pressed", "false");
    this.gridButton = createToolbarIconButton(
      "mermaid-box-viewer-toolbar-button mermaid-box-viewer-toolbar-button--icon mermaid-box-viewer-grid-toggle",
      "grid"
    );
    this.gridButton.setAttribute("aria-pressed", "false");
    this.zoomControlsElement = document.createElement("div");
    this.zoomControlsElement.className = "mermaid-box-viewer-zoom-controls";
    this.zoomOutButton = createToolbarButton(
      "mermaid-box-viewer-toolbar-button",
      "−"
    );
    this.zoomInButton = createToolbarButton(
      "mermaid-box-viewer-toolbar-button",
      "+"
    );
    this.fitWidthButton = createToolbarIconButton(
      "mermaid-box-viewer-toolbar-button mermaid-box-viewer-toolbar-button--icon",
      "fit-width"
    );
    this.actualSizeButton = createToolbarButton(
      "mermaid-box-viewer-toolbar-button mermaid-box-viewer-toolbar-button--text",
      "1:1"
    );
    this.copySourceButton = createToolbarButton(
      "mermaid-box-viewer-toolbar-button",
      "⧉"
    );
    this.exportMmdButton = createToolbarButton(
      "mermaid-box-viewer-export-item",
      "MMD"
    );
    this.exportSvgButton = createToolbarButton(
      "mermaid-box-viewer-export-item",
      "SVG"
    );
    this.exportPngGroupElement = document.createElement("fieldset");
    this.exportPngGroupElement.className = "mermaid-box-viewer-png-export";
    this.exportPngLegendElement = document.createElement("legend");
    this.exportPngLegendElement.className = "mermaid-box-viewer-png-legend";
    const pngScaleId = `${actionsId}-png-scale`;
    this.exportPngScaleLabelElement = document.createElement("label");
    this.exportPngScaleLabelElement.className =
      "mermaid-box-viewer-png-scale-label";
    this.exportPngScaleLabelElement.htmlFor = pngScaleId;
    this.exportPngScaleInput = document.createElement("input");
    this.exportPngScaleInput.type = "range";
    this.exportPngScaleInput.className = "mermaid-box-viewer-png-scale-range";
    this.exportPngScaleInput.id = pngScaleId;
    this.exportPngScaleInput.min = "1";
    this.exportPngScaleInput.max = "5";
    this.exportPngScaleInput.step = "1";
    this.exportPngScaleInput.value = "2";
    this.exportPngButton = createToolbarButton(
      "mermaid-box-viewer-export-item mermaid-box-viewer-png-export-button",
      "PNG"
    );
    this.exportPngGroupElement.append(
      this.exportPngLegendElement,
      this.exportPngScaleLabelElement,
      this.exportPngScaleInput,
      this.exportPngButton
    );
    this.openSourceButton = createToolbarButton(
      "mermaid-box-viewer-toolbar-button mermaid-box-viewer-toolbar-button--text",
      "</>"
    );
    this.zoomBadgeElement = document.createElement("output");
    this.zoomBadgeElement.className = "mermaid-box-viewer-zoom-badge";
    this.zoomBadgeElement.setAttribute("aria-hidden", "true");
    this.zoomStatusElement = document.createElement("span");
    this.zoomStatusElement.className = "mermaid-box-visually-hidden";
    this.zoomStatusElement.setAttribute("role", "status");
    this.zoomStatusElement.setAttribute("aria-live", "polite");
    this.zoomStatusElement.setAttribute("aria-atomic", "true");
    this.zoomControlsElement.append(
      this.zoomOutButton,
      this.zoomBadgeElement,
      this.zoomInButton
    );

    this.exportMenuElement = document.createElement("details");
    this.exportMenuElement.className = "mermaid-box-viewer-export-menu";
    this.exportMenuSummaryElement = document.createElement("summary");
    this.exportMenuSummaryElement.className =
      "mermaid-box-viewer-toolbar-button mermaid-box-viewer-export-summary";
    this.exportMenuSummaryElement.textContent = "⇩";
    const exportMenuContent = document.createElement("div");
    exportMenuContent.className = "mermaid-box-viewer-export-menu-content";
    exportMenuContent.append(
      this.exportMmdButton,
      this.exportSvgButton,
      this.exportPngGroupElement
    );
    this.exportMenuElement.append(
      this.exportMenuSummaryElement,
      exportMenuContent
    );

    this.toolbarActionsElement.append(
      this.visualModeButton,
      this.interactionButton,
      this.gridButton,
      this.fitWidthButton,
      this.actualSizeButton,
      this.copySourceButton,
      this.exportMenuElement,
      this.openSourceButton
    );
    this.toolbarElement.append(
      this.toolbarLabelElement,
      this.toolbarToggleButton,
      this.toolbarActionsElement,
      this.zoomControlsElement
    );

    this.viewportElement = document.createElement("div");
    this.viewportElement.className = "mermaid-box-viewer-viewport";
    const viewportLabelId = `${actionsId}-viewport-label`;
    this.viewportLabelElement = document.createElement("span");
    this.viewportLabelElement.className = "mermaid-box-visually-hidden";
    this.viewportLabelElement.id = viewportLabelId;
    this.viewportElement.setAttribute("aria-labelledby", viewportLabelId);

    this.renderedElement = document.createElement("div");
    this.renderedElement.className = "mermaid-box-rendered";

    this.footerElement = document.createElement("div");
    this.footerElement.className = "mermaid-box-viewer-footer";
    this.footerElement.hidden = true;

    this.viewportElement.append(this.viewportLabelElement, this.renderedElement);
    this.rootElement.append(
      this.viewerLabelElement,
      this.toolbarElement,
      this.viewportElement,
      this.footerElement,
      this.zoomStatusElement
    );

    this.viewportController = new ViewportController(
      this.viewportElement,
      this.renderedElement,
      {
        onStateChange: (state) => {
          this.rootElement.dataset.fitMode = state.fitMode;
          this.syncToolbarState(state);
          options.onLayoutChange?.(state);
        }
      }
    );
    this.viewportController.setGestureInteractionEnabled(
      this.interactionEnabled
    );
    this.bindToolbarEvents();
    this.setLabels(options.labels);
    this.hostElement.replaceChildren(this.rootElement);

    this.resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            this.scheduleLayout();
          });
    this.resizeObserver?.observe(this.viewportElement);
    this.resizeObserver?.observe(this.rootElement);
    this.refreshLayout();
  }

  get element(): HTMLElement {
    return this.rootElement;
  }

  get rendered(): HTMLElement {
    return this.renderedElement;
  }

  get viewport(): HTMLElement {
    return this.viewportElement;
  }

  get toolbar(): HTMLElement {
    return this.toolbarElement;
  }

  get layoutState(): ViewerViewportState {
    return this.viewportController.layoutState;
  }

  zoomIn(): void {
    this.viewportController.zoomIn();
  }

  zoomOut(): void {
    this.viewportController.zoomOut();
  }

  fitWidth(): void {
    this.viewportController.fitWidth();
  }

  setActualSize(): void {
    this.viewportController.setActualSize();
  }

  resetView(): void {
    this.viewportController.resetView();
  }

  get gridBackgroundEnabled(): boolean {
    return this.gridEnabled;
  }

  toggleGridBackground(): void {
    this.setGridBackgroundEnabled(!this.gridEnabled);
  }

  setGridBackgroundEnabled(enabled: boolean): void {
    this.gridEnabled = enabled;
    this.syncGridControl();
  }

  showStatus(message: string, tone: DiagramViewerStatusTone = "info"): void {
    this.footerElement.hidden = false;
    this.footerElement.textContent = message;
    this.footerElement.dataset.tone = tone;
    this.footerElement.setAttribute(
      "role",
      tone === "error" ? "alert" : "status"
    );
    this.footerElement.setAttribute("aria-live", tone === "error" ? "assertive" : "polite");
  }

  clearStatus(): void {
    this.footerElement.hidden = true;
    this.footerElement.textContent = "";
    this.footerElement.removeAttribute("role");
    this.footerElement.removeAttribute("aria-live");
    delete this.footerElement.dataset.tone;
  }

  setLabels(labels: DiagramViewerLabels): void {
    this.labels = labels;
    this.viewerLabelElement.textContent = labels.viewer;
    this.toolbarLabelElement.textContent = labels.toolbar;
    this.toolbarToggleButton.setAttribute("aria-label", labels.toolbarToggle);
    setButtonLabel(this.visualModeButton, labels.visualMode);
    this.syncInteractionControl();
    this.syncGridControl();
    setButtonLabel(this.zoomOutButton, labels.zoomOut);
    setButtonLabel(this.zoomInButton, labels.zoomIn);
    setButtonLabel(this.fitWidthButton, labels.fitWidth);
    setButtonLabel(this.actualSizeButton, labels.actualSize);
    setButtonLabel(this.copySourceButton, labels.copySource);
    setButtonLabel(this.exportMenuSummaryElement, labels.exportMenu);
    setButtonLabel(this.exportMmdButton, labels.exportMmd);
    setButtonLabel(this.exportSvgButton, labels.exportSvg);
    this.exportPngLegendElement.textContent = labels.exportPng;
    this.syncPngScaleControl();
    setButtonLabel(this.exportPngButton, labels.exportPngAction);
    setButtonLabel(this.openSourceButton, labels.openSource);
    this.syncToolbarState(this.viewportController.layoutState);
  }

  refreshLayout(): void {
    this.preservedViewForNextLayout = null;
    this.updateLayout(true);
  }

  /**
   * Refreshes SVG measurements without replacing the user's camera state.
   * Visual editor operations must not jump back to the default fit whenever
   * Mermaid re-renders after a source edit.
   */
  refreshLayoutPreservingView(
    previousState: ViewerViewportState = this.layoutState
  ): void {
    this.preservedViewForNextLayout = previousState;
    this.updateLayout(true, previousState);
  }

  preserveViewForNextLayout(
    previousState: ViewerViewportState = this.layoutState
  ): void {
    this.preservedViewForNextLayout = previousState;
  }

  setToolbarVisible(visible: boolean): void {
    this.toolbarElement.hidden = !visible;
    this.scheduleLayout();
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }

    this.destroyed = true;
    if (this.animationFrame !== null) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
    this.resizeObserver?.disconnect();
    this.viewportController.destroy();
    for (const cleanup of this.actionCleanups.splice(0)) {
      cleanup();
    }
    this.toolbarElement.removeEventListener("keydown", this.handleToolbarKeyDown);
    this.exportMenuElement.removeEventListener(
      "toggle",
      this.handleExportMenuToggle
    );
    document.removeEventListener(
      "pointerdown",
      this.handleDocumentPointerDown,
      true
    );
    this.renderedElement.replaceChildren();
    this.rootElement.remove();
    this.hostElement.replaceChildren();
  }

  private bindToolbarEvents(): void {
    this.bindAction(this.toolbarToggleButton, () => {
      this.setToolbarExpanded(!this.toolbarExpanded);
    });
    this.bindAction(this.visualModeButton, () => this.actions.onVisualMode?.());
    this.bindAction(this.interactionButton, () => {
      this.setInteractionEnabled(!this.interactionEnabled);
    });
    this.bindAction(this.gridButton, () => this.toggleGridBackground());
    this.bindAction(this.zoomOutButton, () => this.zoomOut());
    this.bindAction(this.zoomInButton, () => this.zoomIn());
    this.bindAction(this.fitWidthButton, () => this.fitWidth());
    this.bindAction(this.actualSizeButton, () => this.setActualSize());
    this.bindAction(this.copySourceButton, () => this.actions.onCopySource?.());
    this.bindAction(this.exportMmdButton, () => {
      this.closeExportMenu();
      this.actions.onExportMmd?.();
    });
    this.bindAction(this.exportSvgButton, () => {
      this.closeExportMenu();
      this.actions.onExportSvg?.();
    });
    const handlePngScaleInput = (): void => {
      this.syncPngScaleControl();
    };
    this.exportPngScaleInput.addEventListener("input", handlePngScaleInput);
    this.actionCleanups.push(() => {
      this.exportPngScaleInput.removeEventListener("input", handlePngScaleInput);
    });
    this.bindAction(this.exportPngButton, () => {
      this.requestPngExport(readPngExportScale(this.exportPngScaleInput.value));
    });
    this.bindAction(this.openSourceButton, () => this.actions.onOpenSource?.());
    this.exportMenuElement.addEventListener("toggle", this.handleExportMenuToggle);
    this.toolbarElement.addEventListener("keydown", this.handleToolbarKeyDown);
    document.addEventListener("pointerdown", this.handleDocumentPointerDown, true);
  }

  private requestPngExport(scale: PngExportScale): void {
    this.closeExportMenu();
    this.actions.onExportPng?.({ scale });
  }

  private syncPngScaleControl(): void {
    const scale = readPngExportScale(this.exportPngScaleInput.value);
    const label = this.labels.exportPngScale(scale);
    this.exportPngScaleLabelElement.textContent = label;
    this.exportPngScaleInput.setAttribute("aria-label", label);
    this.exportPngScaleInput.setAttribute("aria-valuetext", `${scale}×`);
  }

  private bindAction(element: HTMLElement, action: () => void): void {
    const handler = (): void => {
      if (element instanceof HTMLButtonElement && element.disabled) {
        return;
      }
      action();
    };
    element.addEventListener("click", handler);
    this.actionCleanups.push(() => element.removeEventListener("click", handler));
  }

  private readonly handleToolbarKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") {
      return;
    }

    if (this.exportMenuElement.open) {
      this.closeExportMenu();
      this.exportMenuSummaryElement.focus();
      event.preventDefault();
      return;
    }

    if (this.toolbarExpanded) {
      this.setToolbarExpanded(false);
      this.toolbarToggleButton.focus();
      event.preventDefault();
    }
  };

  private readonly handleDocumentPointerDown = (event: PointerEvent): void => {
    if (event.target instanceof Node && this.toolbarElement.contains(event.target)) {
      return;
    }
    this.setToolbarExpanded(false);
    this.closeExportMenu();
  };

  private readonly handleExportMenuToggle = (): void => {
    if (!this.exportMenuElement.open) {
      return;
    }
    this.setToolbarExpanded(true);
  };

  private setToolbarExpanded(expanded: boolean): void {
    this.toolbarExpanded = expanded;
    this.toolbarElement.classList.toggle("is-toolbar-expanded", expanded);
    this.toolbarElement.classList.toggle("is-toolbar-collapsed", !expanded);
    this.toolbarToggleButton.setAttribute("aria-expanded", String(expanded));
  }

  private setInteractionEnabled(enabled: boolean): void {
    if (this.interactionEnabled === enabled) {
      return;
    }

    this.interactionEnabled = enabled;
    this.viewportController.setGestureInteractionEnabled(enabled);
    this.syncInteractionControl();
  }

  private syncInteractionControl(): void {
    const enabled = this.interactionEnabled && this.hasInteractiveContent;
    this.rootElement.dataset.interaction = enabled ? "enabled" : "disabled";
    this.interactionButton.hidden = !this.interactionToggleVisible;
    this.interactionButton.setAttribute("aria-pressed", String(enabled));
    this.interactionButton.setAttribute(
      "aria-label",
      enabled
        ? this.labels.interactionDisable
        : this.labels.interactionEnable
    );
    this.interactionButton.classList.toggle("is-active", enabled);
    this.interactionButton.disabled = !this.hasInteractiveContent;
  }

  private syncGridControl(): void {
    const enabled = this.gridEnabled;
    this.gridButton.setAttribute("aria-pressed", String(enabled));
    this.gridButton.setAttribute(
      "aria-label",
      enabled ? this.labels.gridDisable : this.labels.gridEnable
    );
    this.gridButton.classList.toggle(
      "is-active",
      enabled && this.hasInteractiveContent
    );
    this.gridButton.disabled = !this.hasInteractiveContent;
    this.viewportElement.classList.toggle(
      "mermaid-box-viewer-grid-enabled",
      enabled && this.hasInteractiveContent
    );
  }

  private closeExportMenu(): void {
    this.exportMenuElement.open = false;
  }

  private syncToolbarState(state: ViewerViewportState): void {
    const percent = Math.max(1, Math.round(state.scale * 100));
    this.zoomBadgeElement.textContent = `${percent}%`;
    this.zoomStatusElement.textContent = this.labels.zoomStatus(percent);
    this.viewportLabelElement.textContent = this.labels.canvasStatus(
      percent,
      state.fitMode
    );
    this.rootElement.dataset.zoom = String(percent);

    const canTransform = this.hasInteractiveContent;
    this.zoomOutButton.disabled =
      !canTransform || state.scale <= VIEWPORT_MIN_SCALE + SCALE_EPSILON;
    this.zoomInButton.disabled =
      !canTransform || state.scale >= VIEWPORT_MAX_SCALE - SCALE_EPSILON;
    this.fitWidthButton.disabled = !canTransform;
    this.actualSizeButton.disabled = !canTransform;
    const canVisualMode = this.actions.onVisualMode !== undefined;
    this.visualModeButton.hidden = !canVisualMode;
    this.visualModeButton.disabled = !canTransform || !canVisualMode;
    this.syncInteractionControl();
    this.syncGridControl();
    this.copySourceButton.disabled = this.actions.onCopySource === undefined;
    this.openSourceButton.hidden = this.actions.onOpenSource === undefined;
    this.openSourceButton.disabled = this.actions.onOpenSource === undefined;
    this.exportMmdButton.disabled = this.actions.onExportMmd === undefined;
    this.exportSvgButton.disabled =
      !canTransform || this.actions.onExportSvg === undefined;
    const pngExportDisabled =
      !canTransform || this.actions.onExportPng === undefined;
    this.exportPngGroupElement.disabled = pngExportDisabled;
    this.exportPngScaleInput.disabled = pngExportDisabled;
    this.exportPngButton.disabled = pngExportDisabled;

    const canExport =
      this.actions.onExportMmd !== undefined ||
      (canTransform &&
        (this.actions.onExportSvg !== undefined ||
          this.actions.onExportPng !== undefined));
    this.exportMenuSummaryElement.tabIndex = canExport ? 0 : -1;
    this.exportMenuSummaryElement.setAttribute(
      "aria-disabled",
      String(!canExport)
    );
    this.exportMenuSummaryElement.classList.toggle("is-disabled", !canExport);
    if (!canExport) {
      this.closeExportMenu();
    }
  }

  private scheduleLayout(): void {
    if (this.destroyed || this.animationFrame !== null) {
      return;
    }

    this.animationFrame = requestAnimationFrame(() => {
      this.animationFrame = null;
      this.updateLayout(false);
    });
  }

  private updateLayout(
    force: boolean,
    preservedState: ViewerViewportState | null | undefined =
      this.preservedViewForNextLayout
  ): void {
    if (this.destroyed) {
      return;
    }

    const measurements = this.readViewportMeasurements();
    const viewportWidth = measurements.width;
    const viewportHeight = measurements.height;
    const content = readSvgContentSize(this.renderedElement);
    this.hasInteractiveContent = content !== null;
    const signature = content
      ? `${this.layoutMode}:${viewportWidth}:${viewportHeight}:${content.width}:${content.height}:svg`
      : `${this.layoutMode}:${viewportWidth}:${viewportHeight}:message`;

    if (!force && signature === this.layoutSignature) {
      return;
    }
    this.layoutSignature = signature;

    if (!content) {
      this.preservedViewForNextLayout = null;
      this.applyMessageLayout(viewportWidth);
      return;
    }

    const layout =
      this.layoutMode === "fill"
        ? calculateFitPageViewport(content, viewportWidth, viewportHeight, {
            horizontalPadding: 24,
            verticalPadding: 24
          })
        : calculateMermaidDefaultViewport(content, viewportWidth);
    this.renderedElement.classList.remove("is-message");
    this.renderedElement.style.width = `${content.width}px`;
    this.renderedElement.style.height = `${content.height}px`;
    if (this.layoutMode === "fill") {
      this.viewportElement.style.removeProperty("height");
    } else {
      this.viewportElement.style.height = `${layout.state.viewportHeight}px`;
    }
    const nextState =
      preservedState &&
      preservedState.contentWidth > 0 &&
      preservedState.contentHeight > 0
        ? {
            ...preservedState,
            viewportWidth,
            viewportHeight:
              this.layoutMode === "fill"
                ? viewportHeight
                : preservedState.viewportHeight,
            contentWidth: content.width,
            contentHeight: content.height
          }
        : layout.state;
    this.preservedViewForNextLayout = null;
    this.rootElement.dataset.fitMode = nextState.fitMode;
    this.viewportController.setEnabled(true);
    this.viewportController.setLayoutState(nextState);
  }

  private applyMessageLayout(viewportWidth: number): void {
    this.renderedElement.classList.add("is-message");
    this.renderedElement.style.removeProperty("width");
    this.renderedElement.style.removeProperty("height");
    const messageHeight = clamp(
      this.renderedElement.scrollHeight || MESSAGE_MIN_HEIGHT,
      MESSAGE_MIN_HEIGHT,
      MESSAGE_MAX_HEIGHT
    );
    if (this.layoutMode === "fill") {
      this.viewportElement.style.removeProperty("height");
    } else {
      this.viewportElement.style.height = `${messageHeight}px`;
    }
    this.rootElement.dataset.fitMode = "default";
    this.renderedElement.style.removeProperty("transform");
    this.viewportController.setEnabled(false);
    this.viewportController.setLayoutState({
      ...createInitialViewerState(),
      viewportWidth,
      viewportHeight:
        this.layoutMode === "fill"
          ? this.readViewportMeasurements().height
          : messageHeight
    });
  }

  private readViewportMeasurements(): {
    readonly width: number;
    readonly height: number;
  } {
    const rootWidth = this.rootElement.clientWidth;
    const rootHeight = this.rootElement.clientHeight;
    const viewportWidth = this.viewportElement.clientWidth;
    const viewportHeight = this.viewportElement.clientHeight;
    if (this.layoutMode !== "fill") {
      return {
        width: Math.max(1, viewportWidth || rootWidth),
        height: Math.max(1, viewportHeight || rootHeight)
      };
    }

    const toolbarHeight = this.toolbarElement.hidden
      ? 0
      : this.toolbarElement.getBoundingClientRect().height;
    const footerHeight = this.footerElement.hidden
      ? 0
      : this.footerElement.getBoundingClientRect().height;
    const measuredWidth = Math.max(1, viewportWidth, rootWidth);
    const measuredHeight = Math.max(
      1,
      viewportHeight,
      rootHeight - toolbarHeight - footerHeight
    );
    return {
      width:
        measuredWidth >= 80
          ? measuredWidth
          : Math.max(320, Math.round(window.innerWidth * 0.75)),
      height:
        measuredHeight >= 80
          ? measuredHeight
          : Math.max(320, Math.round(window.innerHeight * 0.6))
    };
  }
}

function readPngExportScale(value: string): PngExportScale {
  const parsed = Math.round(Number(value));
  const normalized = Number.isFinite(parsed)
    ? Math.min(5, Math.max(1, parsed))
    : 2;
  return normalized as PngExportScale;
}

function createToolbarButton(
  className: string,
  textContent: string
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = textContent;
  return button;
}

type ToolbarIconName = "expand" | "fit-width" | "grid" | "move";

function createToolbarIconButton(
  className: string,
  iconName: ToolbarIconName
): HTMLButtonElement {
  const button = createToolbarButton(className, "");
  button.append(createToolbarIcon(iconName));
  return button;
}

function createToolbarIcon(iconName: ToolbarIconName): SVGSVGElement {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.classList.add("mermaid-box-viewer-toolbar-icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.dataset.icon = iconName;

  if (iconName === "grid") {
    for (const y of [5, 12, 19]) {
      for (const x of [5, 12, 19]) {
        const dot = document.createElementNS(namespace, "circle");
        dot.setAttribute("cx", String(x));
        dot.setAttribute("cy", String(y));
        dot.setAttribute("r", "1.35");
        dot.setAttribute("fill", "currentColor");
        svg.append(dot);
      }
    }
    return svg;
  }

  const paths =
    iconName === "expand"
      ? [
          "M15 3h6v6",
          "M21 3l-7 7",
          "M9 21H3v-6",
          "M3 21l7-7"
        ]
      : iconName === "fit-width"
        ? ["M3 12h18", "M7 8l-4 4 4 4", "M17 8l4 4-4 4"]
        : [
            "M12 2v20",
            "M2 12h20",
            "M9 5l3-3 3 3",
            "M9 19l3 3 3-3",
            "M5 9l-3 3 3 3",
            "M19 9l3 3-3 3"
          ];

  for (const definition of paths) {
    const path = document.createElementNS(namespace, "path");
    path.setAttribute("d", definition);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    path.setAttribute("stroke-width", "2");
    svg.append(path);
  }

  return svg;
}

function setButtonLabel(element: HTMLElement, label: string): void {
  element.setAttribute("aria-label", label);
}

function readSvgContentSize(
  renderedElement: HTMLElement
): ViewerContentSize | null {
  const svg = renderedElement.querySelector("svg");
  if (!(svg instanceof SVGSVGElement)) {
    return null;
  }

  const viewBox = svg.getAttribute("viewBox");
  if (viewBox) {
    const values = viewBox.trim().split(/[\s,]+/).map(Number);
    if (
      values.length === 4 &&
      values.every(Number.isFinite) &&
      values[2] > 0 &&
      values[3] > 0
    ) {
      svg.style.maxWidth = "none";
      svg.style.width = `${values[2]}px`;
      svg.style.height = `${values[3]}px`;
      svg.style.margin = "0";
      return { width: values[2], height: values[3] };
    }
  }

  const width = readPixelDimension(svg.getAttribute("width"));
  const height = readPixelDimension(svg.getAttribute("height"));
  if (width !== null && height !== null) {
    svg.style.maxWidth = "none";
    svg.style.width = `${width}px`;
    svg.style.height = `${height}px`;
    svg.style.margin = "0";
    return { width, height };
  }

  const rect = svg.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    svg.style.maxWidth = "none";
    svg.style.width = `${rect.width}px`;
    svg.style.height = `${rect.height}px`;
    svg.style.margin = "0";
    return { width: rect.width, height: rect.height };
  }

  return null;
}

function readPixelDimension(value: string | null): number | null {
  if (!value || value.endsWith("%")) {
    return null;
  }

  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}


function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
