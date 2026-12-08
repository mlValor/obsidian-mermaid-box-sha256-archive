import type { PluginStrings } from "../../core/i18n";
import type { MermaidBlockLocation, SourceSnapshot } from "../../types/editor";
import type {
  FlowchartDirection,
  FlowchartCurve,
  FlowchartEdgeMarker,
  FlowchartEdgeStroke,
  FlowchartLayout,
  FlowchartNodeShape,
  FlowchartParseResult
} from "../../types/visual-operations";
import type {
  VisualSelection,
  VisualSelectionItem,
  VisualEditorSessionState
} from "../../types/visual-session";
import type { VisualEditorSaveResult } from "../../types/visual-save";
import { parseFlowchart } from "../../core/visual-editor/flowchart/parser";
import {
  addFlowchartEdge,
  addFlowchartNode,
  addFlowchartNodeToSubgraph,
  changeFlowchartDirection,
  changeFlowchartCurve,
  changeFlowchartLayout,
  changeFlowchartEdgeStyle,
  changeFlowchartNodeShape,
  createFlowchartSubgraph,
  deleteFlowchartEdge,
  deleteFlowchartEntities,
  deleteFlowchartNode,
  deleteFlowchartSubgraph,
  editFlowchartEdgeLabel,
  editFlowchartNodeLabel,
  removeFlowchartNodeFromSubgraph,
  moveFlowchartNodeToSubgraph,
  renameFlowchartNode,
  renameFlowchartSubgraphId,
  renameFlowchartSubgraph,
  reverseFlowchartEdge
} from "../../core/visual-editor/flowchart/operations";
import {
  updateFlowchartEdgeAppearance,
  updateFlowchartEntityStyle
} from "../../core/visual-editor/flowchart/operations";
import {
  FLOWCHART_SHAPE_OPTIONS
} from "../../core/visual-editor/flowchart/shapes";
import { FLOWCHART_CURVES } from "../../core/visual-editor/flowchart/config";
import { createSourceSnapshot } from "../../core/visual-editor/source-model";
import { VisualEditorSession } from "../../core/visual-editor/session";
import type { DiagramViewer } from "../viewer/diagram-viewer";
import {
  mapFlowchartSvgEntities,
  type SvgEntityBinding
} from "../mermaid/entity-map";

export interface VisualEditorWorkspaceOptions {
  readonly hostElement: HTMLElement;
  readonly viewer: DiagramViewer;
  readonly source: string;
  readonly block: MermaidBlockLocation;
  readonly labels: PluginStrings;
  readonly autoEnterEdit?: boolean;
  readonly renderSource: (source: string) => Promise<void>;
  readonly saveSource: (request: {
    readonly block: MermaidBlockLocation;
    readonly originalSource: string;
    readonly candidateSource: string;
    readonly isSessionDestroyed: () => boolean;
  }) => Promise<VisualEditorSaveResult>;
  readonly copyText: (text: string) => Promise<boolean>;
  readonly onCopyImage?: () => void;
  readonly onExportSvg?: () => void;
  readonly onExportPng?: () => void;
  readonly onExportMmd?: () => void;
  readonly onResetView?: () => void;
  readonly onSourceChanged: (source: string) => void;
  readonly onSaved: (result: Extract<VisualEditorSaveResult, { ok: true }>) => void;
}

const STROKE_OPTIONS: readonly FlowchartEdgeStroke[] = [
  "normal",
  "dotted",
  "thick"
];

const MARKER_OPTIONS: readonly FlowchartEdgeMarker[] = [
  "none",
  "arrow",
  "circle",
  "cross"
];

const MAX_EDITABLE_NODES = 300;
const MAX_EDITABLE_EDGES = 500;
const LARGE_DIAGRAM_NODES = 150;
const LARGE_DIAGRAM_EDGES = 250;
const CONNECTION_DRAG_THRESHOLD = 8;
let nextVisualHitLabelId = 1;

export function canOpenVisualEditor(source: string): boolean {
  const parsed = parseFlowchart(source);
  return (
    parsed.compatibility === "full" &&
    parsed.nodes.length <= MAX_EDITABLE_NODES &&
    parsed.edges.length <= MAX_EDITABLE_EDGES
  );
}

/**
 * Pure-DOM Visual Mode editor. The host owns Mermaid rendering, note access
 * and save transactions through callbacks; this class only owns UI state and
 * source-patch commands.
 */
export class VisualEditorWorkspace {
  private readonly options: VisualEditorWorkspaceOptions;
  private readonly rootElement: HTMLElement;
  private readonly toolbarElement: HTMLElement;
  private readonly shapeLibraryElement: HTMLElement;
  private readonly leftResizeHandle: HTMLElement;
  private readonly inspectorElement: HTMLElement;
  private readonly rightResizeHandle: HTMLElement;
  private readonly statusElement: HTMLElement;
  private readonly canvasPane: HTMLElement;
  private readonly bottomResizeHandle: HTMLElement;
  private readonly sourcePanel: HTMLElement;
  private readonly sourceText: HTMLElement;
  private readonly sourceTitleElement: HTMLElement;
  private readonly copySourceButton: HTMLButtonElement;
  private session: VisualEditorSession | null = null;
  private currentSource: string;
  private block: MermaidBlockLocation;
  private selection: VisualSelection = null;
  private overlay: HTMLElement | null = null;
  private hitElements = new Map<HTMLElement, VisualSelectionItem>();
  private nodeHitElements = new Map<string, HTMLElement>();
  private groupHitElements = new Map<string, HTMLElement>();
  private mode: "view" | "edit" = "view";
  private saving = false;
  private activeOperationCount = 0;
  private pendingButtonSelectionClearToken: number | null = null;
  private nextButtonSelectionClearToken = 1;
  private sourceDrawerOpen = false;
  private largeDiagramMode = false;
  private edgeStrokePreset: FlowchartEdgeStroke = "normal";
  private edgeStartMarkerPreset: FlowchartEdgeMarker = "none";
  private edgeEndMarkerPreset: FlowchartEdgeMarker = "arrow";
  private inlineEditor: HTMLInputElement | null = null;
  private contextMenu: HTMLElement | null = null;
  private contextMenuCleanup: (() => void) | null = null;
  private resizeState:
    | {
        readonly kind: "left" | "right" | "bottom";
        readonly pointerId: number;
        readonly startX: number;
        readonly startY: number;
        readonly startSize: number;
      }
    | null = null;
  private connection:
    | {
        readonly pointerId: number;
        readonly sourceId: string;
        readonly startX: number;
        readonly startY: number;
        readonly startClientX: number;
        readonly startClientY: number;
        readonly line: HTMLElement;
      }
    | null = null;
  private membershipDrag:
    | {
        readonly pointerId: number;
        readonly nodeId: string;
        readonly sourceGroupId: string | null;
        readonly startClientX: number;
        readonly startClientY: number;
        readonly handle: HTMLElement;
        readonly ghost: HTMLElement;
      }
    | null = null;
  private frame: number | null = null;
  private disposed = false;
  private readonly resizeObserver: ResizeObserver | null;

  constructor(options: VisualEditorWorkspaceOptions) {
    this.options = options;
    this.currentSource = options.source;
    this.block = options.block;

    this.rootElement = document.createElement("div");
    this.rootElement.className = "mermaid-box-visual-editor-workspace";

    this.toolbarElement = document.createElement("div");
    this.toolbarElement.className = "mermaid-box-visual-editor-toolbar";
    this.toolbarElement.setAttribute("role", "toolbar");
    this.toolbarElement.setAttribute("aria-label", options.labels.visualEditorInspector);
    this.toolbarElement.hidden = true;

    this.canvasPane = document.createElement("div");
    this.canvasPane.className = "mermaid-box-visual-editor-canvas";
    this.canvasPane.append(options.viewer.element);

    this.shapeLibraryElement = document.createElement("aside");
    this.shapeLibraryElement.className = "mermaid-box-visual-editor-shapes";
    this.shapeLibraryElement.setAttribute(
      "aria-label",
      options.labels.visualEditorShapeLibrary
    );
    this.shapeLibraryElement.hidden = true;
    this.renderShapeLibrary();

    this.leftResizeHandle = this.createResizeHandle(
      "left",
      options.labels.visualEditorResizePanels,
      "vertical"
    );

    this.inspectorElement = document.createElement("aside");
    this.inspectorElement.className = "mermaid-box-visual-editor-inspector";
    this.inspectorElement.setAttribute("aria-label", options.labels.visualEditorInspector);
    this.inspectorElement.hidden = true;

    this.rightResizeHandle = this.createResizeHandle(
      "right",
      options.labels.visualEditorResizePanels,
      "vertical"
    );

    this.sourcePanel = document.createElement("section");
    this.sourcePanel.className = "mermaid-box-visual-editor-source";
    this.sourcePanel.hidden = true;
    this.sourceText = document.createElement("pre");
    this.sourceText.className = "mermaid-box-visual-editor-source-text";
    const sourceHeader = document.createElement("div");
    sourceHeader.className = "mermaid-box-visual-editor-source-header";
    this.sourceTitleElement = document.createElement("strong");
    this.sourceTitleElement.textContent = options.labels.visualEditorSource;
    this.copySourceButton = this.createButton(
      "mermaid-box-visual-editor-small-button",
      "⧉",
      options.labels.visualEditorCopySource
    );
    this.copySourceButton.addEventListener("click", () =>
      void this.copyWorkingSource()
    );
    sourceHeader.append(this.sourceTitleElement, this.copySourceButton);
    this.sourcePanel.append(sourceHeader, this.sourceText);

    this.bottomResizeHandle = this.createResizeHandle(
      "bottom",
      options.labels.visualEditorResizePanels,
      "horizontal"
    );
    this.bottomResizeHandle.hidden = true;

    this.statusElement = document.createElement("div");
    this.statusElement.className = "mermaid-box-visual-editor-status";
    this.statusElement.setAttribute("role", "status");
    this.statusElement.setAttribute("aria-live", "polite");

    const body = document.createElement("div");
    body.className = "mermaid-box-visual-editor-body";
    body.append(
      this.shapeLibraryElement,
      this.leftResizeHandle,
      this.canvasPane,
      this.rightResizeHandle,
      this.inspectorElement
    );

    this.rootElement.append(
      this.toolbarElement,
      body,
      this.bottomResizeHandle,
      this.sourcePanel,
      this.statusElement
    );
    options.hostElement.replaceChildren(this.rootElement);
    options.viewer.setToolbarVisible(true);
    this.bindEditorEvents();
    this.options.viewer.viewport.addEventListener(
      "click",
      this.handleCanvasClick,
      true
    );
    document.addEventListener("keydown", this.handleEditorKeyDown, true);
    this.renderInspector();
    this.syncMode();
    if (this.options.autoEnterEdit !== false) {
      this.enterEdit(true);
    }

    this.resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => this.scheduleOverlayRefresh());
    this.resizeObserver?.observe(options.viewer.viewport);
    this.scheduleOverlayRefresh();
  }

  get element(): HTMLElement {
    return this.rootElement;
  }

  get isEditing(): boolean {
    return this.mode === "edit";
  }

  get isDirty(): boolean {
    return this.session?.state.isDirty === true;
  }

  refreshRenderedEntities(): void {
    this.scheduleOverlayRefresh();
  }

  enterEdit(silentUnavailable = false): void {
    if (this.disposed || this.mode === "edit") {
      return;
    }
    const parsed = parseFlowchart(this.currentSource);
    if (parsed.compatibility !== "full") {
      if (!silentUnavailable) {
        this.showStatus(
          `${this.options.labels.visualEditorEditUnavailable}${this.formatReasons(parsed)}`,
          "error"
        );
      }
      return;
    }
    if (
      parsed.nodes.length > MAX_EDITABLE_NODES ||
      parsed.edges.length > MAX_EDITABLE_EDGES
    ) {
      if (!silentUnavailable) {
        this.showStatus(
          this.options.labels.visualEditorEditLimitExceeded,
          "error"
        );
      }
      return;
    }
    this.largeDiagramMode =
      parsed.nodes.length > LARGE_DIAGRAM_NODES ||
      parsed.edges.length > LARGE_DIAGRAM_EDGES;
    try {
      const snapshot = this.createSnapshot(this.currentSource);
      this.session = new VisualEditorSession({
        snapshot,
        parseSource: parseFlowchart
      });
    } catch (error) {
      if (!silentUnavailable) {
        this.showStatus(
          `${this.options.labels.visualEditorEditUnavailable} ${errorMessage(error)}`,
          "error"
        );
      }
      return;
    }
    this.mode = "edit";
    this.selection = null;
    this.renderShapeLibrary();
    this.syncMode();
    this.renderInspector();
    this.scheduleOverlayRefresh();
    this.showStatus(
      this.largeDiagramMode
        ? this.options.labels.visualEditorLargeDiagramHint
        : this.options.labels.visualEditorEditing,
      "info"
    );
  }

  requestHostClose(_onAllowClose: () => void): boolean {
    if (this.saving) {
      this.showStatus(this.options.labels.visualEditorSave, "info");
      return true;
    }
    // Closing the modal is the cancel gesture: destroy the working session
    // without writing anything back to the note.
    return false;
  }

  async save(): Promise<boolean> {
    if (
      this.disposed ||
      !this.session ||
      this.mode !== "edit" ||
      this.saving ||
      !this.isDirty
    ) {
      return false;
    }
    const state = this.session.state;
    const activeSession = this.session;
    this.saving = true;
    this.syncMode();
    this.showStatus(this.options.labels.visualEditorSave, "info");
    try {
      const result = await this.options.saveSource({
        block: this.block,
        originalSource: state.originalSource,
        candidateSource: state.workingSource,
        isSessionDestroyed: () =>
          this.disposed || activeSession.isDestroyed
      });
      if (this.disposed) {
        return false;
      }
      if (!result.ok) {
        this.handleSaveFailure(result);
        return false;
      }
      this.currentSource = result.source;
      this.block = result.block;
      this.session.markSaved();
      this.selection = null;
      this.session.setSelection(null);
      this.options.onSourceChanged(result.source);
      this.options.onSaved(result);
      await this.options.renderSource(result.source);
      this.renderInspector();
      this.syncToolbar();
      this.scheduleOverlayRefresh();
      this.showStatus(this.options.labels.visualEditorSaveSuccess, "success");
      return true;
    } catch (error) {
      if (!this.disposed) {
        this.showStatus(
          `${this.options.labels.visualEditorSaveFailed} ${errorMessage(error)}`,
          "error"
        );
      }
      return false;
    } finally {
      this.saving = false;
      if (!this.disposed) {
        this.syncMode();
      }
    }
  }

  destroy(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.cancelConnection();
    this.cancelMembershipDrag();
    this.cancelInlineEditor();
    this.closeContextMenu();
    this.resizeState = null;
    window.removeEventListener("pointermove", this.handleResizeMove, true);
    window.removeEventListener("pointerup", this.handleResizeEnd, true);
    window.removeEventListener("pointercancel", this.handleResizeEnd, true);
    this.rootElement.removeEventListener("click", this.handleEditorClick, true);
    this.options.viewer.viewport.removeEventListener(
      "click",
      this.handleCanvasClick,
      true
    );
    this.rootElement.removeEventListener(
      "contextmenu",
      this.handleEditorContextMenu
    );
    document.removeEventListener(
      "keydown",
      this.handleEditorKeyDown,
      true
    );
    this.resizeObserver?.disconnect();
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
    this.session?.destroy();
    this.session = null;
    this.overlay?.remove();
    this.overlay = null;
    this.rootElement.remove();
    this.options.hostElement.replaceChildren();
  }

  refreshLabels(labels: PluginStrings): void {
    this.sourceTitleElement.textContent = labels.visualEditorSource;
    this.copySourceButton.setAttribute("aria-label", labels.visualEditorCopySource);
    this.toolbarElement.setAttribute("aria-label", labels.visualEditorInspector);
    this.shapeLibraryElement.setAttribute(
      "aria-label",
      labels.visualEditorShapeLibrary
    );
    this.inspectorElement.setAttribute("aria-label", labels.visualEditorInspector);
    this.renderShapeLibrary();
    this.syncToolbar();
    this.renderInspector();
  }

  private bindEditorEvents(): void {
    this.rootElement.addEventListener("click", this.handleEditorClick, true);
    this.rootElement.addEventListener(
      "contextmenu",
      this.handleEditorContextMenu
    );
  }

  private createResizeHandle(
    kind: "left" | "right" | "bottom",
    label: string,
    orientation: "vertical" | "horizontal"
  ): HTMLElement {
    const handle = document.createElement("div");
    handle.className =
      `mermaid-box-visual-editor-resize-handle ` +
      `mermaid-box-visual-editor-resize-handle--${kind}`;
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-label", label);
    handle.setAttribute("aria-orientation", orientation);
    handle.tabIndex = -1;
    handle.dataset.mermaidBoxBlockGesture = "true";
    handle.addEventListener("pointerdown", (event) => {
      if (this.mode !== "edit" || event.button !== 0) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const startSize =
        kind === "left"
          ? this.shapeLibraryElement.getBoundingClientRect().width
          : kind === "right"
            ? this.inspectorElement.getBoundingClientRect().width
            : this.sourcePanel.getBoundingClientRect().height;
      this.resizeState = {
        kind,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startSize
      };
      try {
        handle.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic host events may not support pointer capture.
      }
      window.addEventListener("pointermove", this.handleResizeMove, true);
      window.addEventListener("pointerup", this.handleResizeEnd, true);
      window.addEventListener("pointercancel", this.handleResizeEnd, true);
    });
    return handle;
  }

  private readonly handleResizeMove = (event: PointerEvent): void => {
    if (!this.resizeState || event.pointerId !== this.resizeState.pointerId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const state = this.resizeState;
    const delta =
      state.kind === "left"
        ? event.clientX - state.startX
        : state.kind === "right"
          ? state.startX - event.clientX
          : state.startY - event.clientY;
    const next = clampNumber(
      state.startSize + delta,
      state.kind === "left" ? 128 : 240,
      state.kind === "left" ? 288 : state.kind === "right" ? 448 : 448
    );
    if (state.kind === "left") {
      this.rootElement.style.setProperty(
        "--mermaid-box-left-panel-width",
        `${next}px`
      );
    } else if (state.kind === "right") {
      this.rootElement.style.setProperty(
        "--mermaid-box-right-panel-width",
        `${next}px`
      );
    } else {
      this.sourcePanel.style.height = `${next}px`;
    }
    this.options.viewer.refreshLayout();
  };

  private readonly handleResizeEnd = (event: PointerEvent): void => {
    if (!this.resizeState || event.pointerId !== this.resizeState.pointerId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.resizeState = null;
    window.removeEventListener("pointermove", this.handleResizeMove, true);
    window.removeEventListener("pointerup", this.handleResizeEnd, true);
    window.removeEventListener("pointercancel", this.handleResizeEnd, true);
    this.options.viewer.refreshLayout();
  };

  private readonly handleEditorClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const button = target.closest("button");
    if (!button || !this.rootElement.contains(button)) {
      return;
    }
    const token = this.nextButtonSelectionClearToken++;
    this.pendingButtonSelectionClearToken = token;
    queueMicrotask(() => {
      if (
        !this.disposed &&
        this.pendingButtonSelectionClearToken === token
      ) {
        this.clearButtonSelectionIfIdle();
      }
    });
  };

  private readonly handleCanvasClick = (event: MouseEvent): void => {
    if (this.mode !== "edit") {
      return;
    }
    const target = event.target;
    if (
      !(target instanceof Element) ||
      !this.options.viewer.viewport.contains(target) ||
      target.closest(".mermaid-box-visual-editor-hit") !== null ||
      this.isInteractiveCanvasTarget(target)
    ) {
      return;
    }
    this.select(null);
  };

  private readonly handleEditorContextMenu = (event: MouseEvent): void => {
    if (
      this.mode !== "edit" ||
      !(event.target instanceof Node) ||
      !this.options.viewer.viewport.contains(event.target) ||
      this.isInteractiveCanvasTarget(event.target) ||
      (event.target instanceof Element &&
        event.target.closest(".mermaid-box-visual-editor-hit") !== null)
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.showContextMenu(event.clientX, event.clientY);
  };

  private readonly handleEditorKeyDown = (event: KeyboardEvent): void => {
    if (
      this.mode !== "edit" ||
      event.altKey ||
      isTextEditingTarget(event.target)
    ) {
      return;
    }
    const key = event.key.toLowerCase();
    if (
      (key === "delete" || key === "backspace") &&
      !event.metaKey &&
      !event.ctrlKey &&
      this.selection !== null
    ) {
      event.preventDefault();
      void this.deleteCurrentSelection();
      return;
    }
    if (!(event.metaKey || event.ctrlKey)) {
      return;
    }
    if (key === "z") {
      event.preventDefault();
      if (event.shiftKey) {
        void this.redo();
      } else {
        void this.undo();
      }
    } else if (key === "y") {
      event.preventDefault();
      void this.redo();
    }
  };

  private isInteractiveCanvasTarget(target: Node): boolean {
    if (!(target instanceof Element)) {
      return false;
    }
    return (
      target.closest(
        "button,input,textarea,select,a,[role='button']," +
          ".mermaid-box-viewer-toolbar,.mermaid-box-viewer-footer," +
          ".mermaid-box-visual-editor-inline-label"
      ) !== null
    );
  }

  private showContextMenu(clientX: number, clientY: number): void {
    this.closeContextMenu();
    this.select(null);

    const menu = document.createElement("div");
    menu.className = "mermaid-box-visual-editor-context-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", this.options.labels.visualEditorCanvasMenu);
    const heading = document.createElement("div");
    heading.className = "mermaid-box-visual-editor-context-menu-title";
    heading.textContent = this.options.labels.visualEditorCanvasMenu;
    menu.append(heading);

    const appendSection = (
      title: string,
      actions: readonly {
        readonly label: string;
        readonly run?: () => void;
      }[]
    ): void => {
      if (title) {
        const sectionTitle = document.createElement("div");
        sectionTitle.className =
          "mermaid-box-visual-editor-context-menu-section";
        sectionTitle.textContent = title;
        menu.append(sectionTitle);
      }
      for (const action of actions) {
        const button = this.createButton(
          "mermaid-box-visual-editor-context-menu-item",
          action.label,
          action.label
        );
        button.setAttribute("role", "menuitem");
        button.disabled = action.run === undefined;
        button.addEventListener("click", () => {
          this.closeContextMenu();
          action.run?.();
        });
        menu.append(button);
      }
    };

    appendSection(this.options.labels.visualEditorCopyMenu, [
      {
        label: this.options.labels.viewerCopySourceLabel,
        run: () => void this.copyWorkingSource()
      },
      {
        label: this.options.labels.visualEditorCopyImage,
        run: this.options.onCopyImage
      }
    ]);
    appendSection(this.options.labels.visualEditorDownloadMenu, [
      {
        label: this.options.labels.viewerExportPngActionLabel,
        run: this.options.onExportPng
      },
      {
        label: this.options.labels.viewerExportSvgLabel,
        run: this.options.onExportSvg
      },
      {
        label: this.options.labels.viewerExportMmdLabel,
        run: this.options.onExportMmd
      }
    ]);
    appendSection(this.options.labels.visualEditorCreate, [
      {
        label: this.options.labels.visualEditorCreateNode,
        run: () => this.openCreateNodeDialog()
      },
      {
        label: this.options.labels.visualEditorCreateEdge,
        run: () => this.openCreateEdgeDialog()
      },
      {
        label: this.options.labels.visualEditorCreateGroup,
        run: () => this.openCreateGroupDialog()
      }
    ]);
    appendSection("", [
      {
        label: this.options.labels.visualEditorResetView,
        run: this.options.onResetView
      }
    ]);

    this.rootElement.append(menu);
    this.contextMenu = menu;
    const bounds = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(
      8,
      Math.min(clientX, window.innerWidth - bounds.width - 8)
    )}px`;
    menu.style.top = `${Math.max(
      8,
      Math.min(clientY, window.innerHeight - bounds.height - 8)
    )}px`;

    const closeOnOutsidePointer = (event: PointerEvent): void => {
      if (
        event.target instanceof Node &&
        !menu.contains(event.target)
      ) {
        this.closeContextMenu();
      }
    };
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.closeContextMenu();
      }
    };
    document.addEventListener(
      "pointerdown",
      closeOnOutsidePointer,
      true
    );
    document.addEventListener("keydown", closeOnEscape, true);
    this.contextMenuCleanup = () => {
      document.removeEventListener(
        "pointerdown",
        closeOnOutsidePointer,
        true
      );
      document.removeEventListener("keydown", closeOnEscape, true);
    };
    menu.querySelector<HTMLButtonElement>("button")?.focus();
  }

  private closeContextMenu(): void {
    this.contextMenuCleanup?.();
    this.contextMenuCleanup = null;
    this.contextMenu?.remove();
    this.contextMenu = null;
  }

  private syncMode(): void {
    const editing = this.mode === "edit";
    this.toolbarElement.hidden = !editing;
    this.shapeLibraryElement.hidden = !editing;
    this.inspectorElement.hidden = !editing;
    this.leftResizeHandle.hidden = !editing;
    this.rightResizeHandle.hidden = !editing;
    this.bottomResizeHandle.hidden = !editing || !this.sourceDrawerOpen;
    this.options.viewer.setToolbarVisible(!editing);
    this.rootElement.dataset.mode = this.mode;
    this.syncToolbar();
    this.syncSourcePanel();
    if (!editing) {
      this.options.viewer.refreshLayout();
      window.requestAnimationFrame(() => {
        if (!this.disposed && this.mode === "view") {
          this.options.viewer.refreshLayout();
        }
      });
    }
  }

  private syncToolbar(): void {
    this.toolbarElement.replaceChildren();
    if (this.mode !== "edit") {
      return;
    }
    const undoButton = this.createButton(
      "mermaid-box-visual-editor-toolbar-button",
      "↶",
      this.options.labels.visualEditorUndo
    );
    undoButton.disabled = !this.session?.state.canUndo;
    undoButton.addEventListener("click", () => void this.undo());
    const redoButton = this.createButton(
      "mermaid-box-visual-editor-toolbar-button",
      "↷",
      this.options.labels.visualEditorRedo
    );
    redoButton.disabled = !this.session?.state.canRedo;
    redoButton.addEventListener("click", () => void this.redo());
    const sourceButton = this.createButton(
      "mermaid-box-visual-editor-toolbar-button",
      this.options.labels.visualEditorSourceToggle,
      this.options.labels.visualEditorSourceToggle
    );
    sourceButton.classList.toggle("is-active", this.sourceDrawerOpen);
    sourceButton.setAttribute("aria-expanded", String(this.sourceDrawerOpen));
    sourceButton.addEventListener("click", () => this.toggleSourcePanel());
    const gridButton = this.createButton(
      "mermaid-box-visual-editor-toolbar-button mermaid-box-visual-editor-grid-toggle",
      "",
      this.options.viewer.gridBackgroundEnabled
        ? this.options.labels.viewerGridDisableLabel
        : this.options.labels.viewerGridEnableLabel
    );
    gridButton.append(createGridIcon());
    gridButton.setAttribute(
      "aria-pressed",
      String(this.options.viewer.gridBackgroundEnabled)
    );
    gridButton.classList.toggle(
      "is-active",
      this.options.viewer.gridBackgroundEnabled
    );
    gridButton.addEventListener("click", () => {
      this.options.viewer.toggleGridBackground();
      this.syncToolbar();
    });
    const strokePreset = this.createPresetGroup(
      this.options.labels.visualEditorStroke,
      STROKE_OPTIONS.map((value) => ({
        value,
        label: this.strokeLabel(value),
        glyph: this.strokeGlyph(value)
      })),
      this.edgeStrokePreset,
      (value) => {
        this.edgeStrokePreset = value as FlowchartEdgeStroke;
        this.syncToolbar();
      }
    );
    const startMarkerPreset = this.createPresetGroup(
      this.options.labels.visualEditorStartMarker,
      MARKER_OPTIONS.map((value) => ({
        value,
        label: this.markerLabel(value),
        glyph: this.markerGlyph(value, "start")
      })),
      this.edgeStartMarkerPreset,
      (value) => {
        this.edgeStartMarkerPreset = value as FlowchartEdgeMarker;
        if (this.edgeStartMarkerPreset !== "none") {
          this.edgeEndMarkerPreset = this.edgeStartMarkerPreset;
        }
        this.syncToolbar();
      }
    );
    const endMarkerPreset = this.createPresetGroup(
      this.options.labels.visualEditorEndMarker,
      MARKER_OPTIONS.map((value) => ({
        value,
        label: this.markerLabel(value),
        glyph: this.markerGlyph(value, "end")
      })),
      this.edgeEndMarkerPreset,
      (value) => {
        this.edgeEndMarkerPreset = value as FlowchartEdgeMarker;
        if (this.edgeStartMarkerPreset !== "none") {
          this.edgeStartMarkerPreset = this.edgeEndMarkerPreset;
        }
        this.syncToolbar();
      }
    );
    const saveButton = this.createButton(
      "mermaid-box-visual-editor-toolbar-button mermaid-box-visual-editor-save",
      this.options.labels.visualEditorSave,
      this.options.labels.visualEditorSave
    );
    saveButton.disabled = !this.isDirty || this.saving;
    saveButton.addEventListener("click", () => void this.save());
    const modeLabel = document.createElement("span");
    modeLabel.className = "mermaid-box-visual-editor-mode";
    modeLabel.textContent = this.isDirty
      ? this.options.labels.visualEditorDirty
      : this.options.labels.visualEditorEditing;
    this.toolbarElement.append(
      undoButton,
      redoButton,
      sourceButton,
      gridButton,
      strokePreset,
      startMarkerPreset,
      endMarkerPreset,
      modeLabel,
      saveButton
    );
  }

  private renderShapeLibrary(): void {
    this.shapeLibraryElement.replaceChildren();
    const heading = document.createElement("h3");
    heading.className = "mermaid-box-visual-editor-shapes-title";
    heading.textContent = this.options.labels.visualEditorShapeLibrary;
    const grid = document.createElement("div");
    grid.className = "mermaid-box-visual-editor-shapes-grid";

    for (const shape of FLOWCHART_SHAPE_OPTIONS) {
      const label = this.shapeLabel(shape);
      const button = this.createButton(
        "mermaid-box-visual-editor-shape-button",
        "",
        `${this.options.labels.visualEditorCreateNode}: ${label}`
      );
      button.disabled = this.session === null;
      const glyph = createShapeGlyph(shape);
      const caption = document.createElement("span");
      caption.className = "mermaid-box-visual-editor-shape-caption";
      caption.textContent = label;
      button.append(glyph, caption);
      button.addEventListener("click", () => {
        if (!this.session) {
          return;
        }
        const parsed = this.session.state.parseResult;
        const operation = addFlowchartNode(parsed, {
          label,
          shape
        });
        void this.applyOperation(
          operation,
          operation.ok && operation.createdNodeId
            ? { kind: "node", id: operation.createdNodeId }
            : undefined
        );
      });
      grid.append(button);
    }

    const groupButton = this.createButton(
      "mermaid-box-visual-editor-shape-button mermaid-box-visual-editor-shape-button--group",
      "",
      this.options.labels.visualEditorCreateGroup
    );
    groupButton.disabled = this.session === null;
    const groupGlyph = createShapeGlyph("group");
    const groupCaption = document.createElement("span");
    groupCaption.className = "mermaid-box-visual-editor-shape-caption";
    groupCaption.textContent = this.options.labels.visualEditorCreateGroup;
    groupButton.append(groupGlyph, groupCaption);
    groupButton.addEventListener("click", () => this.openCreateGroupDialog());

    grid.append(groupButton);
    this.shapeLibraryElement.append(heading, grid);
  }

  private renderInspector(): void {
    this.inspectorElement.replaceChildren();
    if (this.mode !== "edit" || !this.session) {
      return;
    }
    const state = this.session.state;
    const parsed = state.parseResult;
    const heading = document.createElement("h3");
    heading.className = "mermaid-box-visual-editor-inspector-title";
    heading.textContent = this.selectionKindLabel(state.selection, parsed);
    this.inspectorElement.append(heading);

    if (!state.selection) {
      this.renderGraphInspector(parsed);
      this.renderSourceContent(state);
      return;
    }
    if (state.selection.kind === "node") {
      this.renderNodeInspector(parsed, state.selection.id);
    } else if (state.selection.kind === "edge") {
      this.renderEdgeInspector(parsed, state.selection.id);
    } else if (state.selection.kind === "group") {
      this.renderGroupInspector(parsed, state.selection.id);
    } else if (state.selection.kind === "multi") {
      this.renderMultiInspector(parsed, state.selection.items);
    } else {
      this.renderGraphInspector(parsed);
    }
    this.renderSourceContent(state);
  }

  private renderGraphInspector(parsed: FlowchartParseResult): void {
    const direction = parsed.header?.direction ?? "TB";
    const directionField = this.createSelectField(
      this.options.labels.visualEditorDirection,
      ["TB", "TD", "BT", "LR", "RL"],
      direction
    );
    directionField.select.addEventListener("change", () => {
      const operation = changeFlowchartDirection(
        this.requireParsed(),
        directionField.select.value as FlowchartDirection
      );
      void this.applyOperation(operation);
    });
    const layoutValue: FlowchartLayout =
      parsed.flowchartLayout?.toLowerCase() === "dagre" ? "dagre" : "elk";
    const layoutField = this.createSelectField(
      this.options.labels.visualEditorLayout,
      [
        {
          value: "elk",
          label: this.options.labels.visualEditorLayoutElk
        },
        {
          value: "dagre",
          label: this.options.labels.visualEditorLayoutDagre
        }
      ],
      layoutValue
    );
    layoutField.select.addEventListener("change", () => {
      const nextLayout =
        layoutField.select.value === "dagre" ? "dagre" : null;
      void this.applyOperation(
        changeFlowchartLayout(this.requireParsed(), nextLayout)
      );
    });
    const curveField = this.createSelectField(
      this.options.labels.visualEditorCurve,
      [
        {
          value: "default",
          label: this.options.labels.visualEditorCurveDefault
        },
        ...FLOWCHART_CURVES.map((curve) => ({
          value: curve,
          label: this.curveLabel(curve)
        }))
      ],
      parsed.flowchartCurve ?? "default"
    );
    // Mermaid 12.4 defaults to ELK when layout is absent. Its ELK path ignores
    // flowchart.curve, so only an explicit Dagre layout makes the control useful.
    const curveUsesElkLayout = layoutValue !== "dagre";
    curveField.select.disabled = curveUsesElkLayout;
    curveField.select.addEventListener("change", () => {
      const value = curveField.select.value;
      void this.applyOperation(
        changeFlowchartCurve(
          this.requireParsed(),
          value === "default" ? null : (value as FlowchartCurve)
        )
      );
    });
    this.inspectorElement.append(
      this.createHint(this.options.labels.visualEditorNoSelection),
      directionField.field,
      layoutField.field,
      curveField.field,
      ...(curveUsesElkLayout
        ? [this.createHint(this.options.labels.visualEditorCurveElkUnavailable)]
        : [])
    );
  }

  private renderNodeInspector(parsed: FlowchartParseResult, nodeId: string): void {
    const node = parsed.nodes.find((item) => item.id === nodeId);
    if (!node) {
      this.inspectorElement.append(
        this.createHint(this.options.labels.visualEditorReadOnly)
      );
      return;
    }
    const labelField = this.createTextField(
      this.options.labels.visualEditorLabel,
      node.label
    );
    labelField.input.addEventListener("change", () => {
      void this.applyOperation(
        editFlowchartNodeLabel(
          this.requireParsed(),
          node.id,
          labelField.input.value
        ),
        { kind: "node", id: node.id }
      );
    });
    const shapeField = this.createSelectField(
      this.options.labels.visualEditorShape,
      FLOWCHART_SHAPE_OPTIONS.map((value) => ({
        value,
        label: this.shapeLabel(value)
      })),
      node.shape ?? "rectangle"
    );
    shapeField.select.addEventListener("change", () => {
      void this.applyOperation(
        changeFlowchartNodeShape(
          this.requireParsed(),
          node.id,
          shapeField.select.value as FlowchartNodeShape
        ),
        { kind: "node", id: node.id }
      );
    });
    const idField = this.createTextField(this.options.labels.visualEditorId, node.id);
    idField.input.addEventListener("change", () => {
      const nextId = idField.input.value.trim();
      void this.applyOperation(
        renameFlowchartNode(
          this.requireParsed(),
          node.id,
          nextId
        ),
        nextId ? { kind: "node", id: nextId } : { kind: "node", id: node.id }
      );
    });
    this.inspectorElement.append(
      labelField.field,
      shapeField.field,
      idField.field,
      ...this.createEntityStyleFields(parsed, node.id)
    );
    if (node.subgraphId) {
      this.inspectorElement.append(
        this.createHint(this.options.labels.visualEditorRemoveFromGroupHint)
      );
      const remove = this.createButton(
        "mermaid-box-visual-editor-danger",
        this.options.labels.visualEditorRemoveFromGroup,
        this.options.labels.visualEditorRemoveFromGroup
      );
      remove.addEventListener("click", () => {
        void this.applyOperation(
          removeFlowchartNodeFromSubgraph(
            this.requireParsed(),
            node.subgraphId ?? "",
            node.id
          ),
          { kind: "node", id: node.id }
        );
      });
      this.inspectorElement.append(remove);
    } else if (parsed.subgraphs.length > 0) {
      const groupSelect = this.createSelectField(
        this.options.labels.visualEditorGroup,
        parsed.subgraphs.map((group) => ({
          value: group.id,
          label: group.title
        })),
        parsed.subgraphs[0]?.id ?? ""
      );
      const add = this.createButton(
        "mermaid-box-visual-editor-button",
        this.options.labels.visualEditorAddMember,
        this.options.labels.visualEditorAddMember
      );
      add.addEventListener("click", () => {
        void this.applyOperation(
          addFlowchartNodeToSubgraph(
            this.requireParsed(),
            groupSelect.select.value,
            node.id
          ),
          { kind: "node", id: node.id }
        );
      });
      this.inspectorElement.append(groupSelect.field, add);
    }
    this.appendDeleteNodeAction(node.id);
  }

  private renderEdgeInspector(parsed: FlowchartParseResult, edgeId: string): void {
    const edgeIndex = findEdgeIndex(parsed, edgeId);
    const edge = edgeIndex >= 0 ? parsed.edges[edgeIndex] : null;
    if (!edge || edgeIndex < 0) {
      this.inspectorElement.append(
        this.createHint(this.options.labels.visualEditorReadOnly)
      );
      return;
    }
    const labelField = this.createTextField(
      this.options.labels.visualEditorLabel,
      edge.label
    );
    labelField.input.addEventListener("change", () => {
      void this.applyOperation(
        editFlowchartEdgeLabel(
          this.requireParsed(),
          edgeIndex,
          labelField.input.value
        ),
        { kind: "edge", id: edgeId }
      );
    });
    let stroke = edge.stroke;
    let startMarker = edge.startMarker;
    let endMarker = edge.endMarker;
    const applyStyle = (): void => {
      if (startMarker !== "none") {
        endMarker = startMarker;
      }
      void this.applyOperation(
        changeFlowchartEdgeStyle(
          this.requireParsed(),
          edgeIndex,
          {
            stroke,
            startMarker,
            endMarker
          }
        ),
        { kind: "edge", id: edgeId }
      );
    };
    const strokeField = this.createPresetField(
      this.options.labels.visualEditorStroke,
      STROKE_OPTIONS.map((value) => ({
        value,
        label: this.strokeLabel(value),
        glyph: this.strokeGlyph(value)
      })),
      stroke,
      (value) => {
        stroke = value as FlowchartEdgeStroke;
        applyStyle();
      }
    );
    const startMarkerField = this.createPresetField(
      this.options.labels.visualEditorStartMarker,
      MARKER_OPTIONS.map((value) => ({
        value,
        label: this.markerLabel(value),
        glyph: this.markerGlyph(value, "start")
      })),
      startMarker,
      (value) => {
        startMarker = value as FlowchartEdgeMarker;
        if (startMarker !== "none") {
          endMarker = startMarker;
        }
        applyStyle();
      }
    );
    const endMarkerField = this.createPresetField(
      this.options.labels.visualEditorEndMarker,
      MARKER_OPTIONS.map((value) => ({
        value,
        label: this.markerLabel(value),
        glyph: this.markerGlyph(value, "end")
      })),
      endMarker,
      (value) => {
        endMarker = value as FlowchartEdgeMarker;
        if (startMarker !== "none") {
          startMarker = endMarker;
        }
        applyStyle();
      }
    );
    this.inspectorElement.append(
      labelField.field,
      ...this.createEdgeStyleFields(parsed, edgeIndex),
      strokeField,
      startMarkerField,
      endMarkerField,
      this.createHint(this.options.labels.visualEditorMarkerPairHint),
      this.createReadonlyField(
        this.options.labels.visualEditorId,
        edgeSelectionId(parsed, edgeIndex)
      ),
      this.createReadonlyField(this.options.labels.visualEditorFrom, edge.fromId),
      this.createReadonlyField(this.options.labels.visualEditorTo, edge.toId)
    );
    const reverse = this.createButton(
      "mermaid-box-visual-editor-button",
      this.options.labels.visualEditorReverse,
      this.options.labels.visualEditorReverse
    );
    reverse.addEventListener("click", () => {
      void this.applyOperation(
        reverseFlowchartEdge(this.requireParsed(), edgeIndex),
        { kind: "edge", id: edgeId }
      );
    });
    const remove = this.createButton(
      "mermaid-box-visual-editor-danger",
      this.options.labels.visualEditorDeleteEdge,
      this.options.labels.visualEditorDeleteEdge
    );
    remove.addEventListener("click", () => {
      void this.confirmDestructiveAction(
        this.options.labels.visualEditorDeleteEdge,
        this.options.labels.visualEditorDeletionImpact(0, 1)
      ).then((confirmed) => {
        if (confirmed && !this.disposed) {
          void this.applyOperation(
            deleteFlowchartEdge(this.requireParsed(), edgeIndex)
          );
        }
      });
    });
    this.inspectorElement.append(reverse, remove);
  }

  private renderGroupInspector(parsed: FlowchartParseResult, groupId: string): void {
    const group = parsed.subgraphs.find((item) => item.id === groupId);
    if (!group) {
      this.inspectorElement.append(
        this.createHint(this.options.labels.visualEditorReadOnly)
      );
      return;
    }
    const titleField = this.createTextField(
      this.options.labels.visualEditorTitle,
      group.title
    );
    titleField.input.addEventListener("change", () => {
      void this.applyOperation(
        renameFlowchartSubgraph(
          this.requireParsed(),
          group.id,
          titleField.input.value
        ),
        { kind: "group", id: group.id }
      );
    });
    const idField = this.createTextField(this.options.labels.visualEditorId, group.id);
    idField.input.addEventListener("change", () => {
      const nextId = idField.input.value.trim();
      void this.applyOperation(
        renameFlowchartSubgraphId(
          this.requireParsed(),
          group.id,
          nextId
        ),
        nextId ? { kind: "group", id: nextId } : { kind: "group", id: group.id }
      );
    });
    const styleFields = this.createEntityStyleFields(parsed, group.id);
    const members = document.createElement("div");
    members.className = "mermaid-box-visual-editor-members";
    const memberTitle = document.createElement("strong");
    memberTitle.textContent = this.options.labels.visualEditorMembers;
    members.append(memberTitle);
    for (const memberId of group.memberIds) {
      const row = document.createElement("div");
      row.className = "mermaid-box-visual-editor-member-row";
      const name = document.createElement("span");
      name.textContent = memberId;
      const remove = this.createButton(
        "mermaid-box-visual-editor-small-button",
        this.options.labels.visualEditorRemoveMember,
        this.options.labels.visualEditorRemoveFromGroup
      );
      remove.addEventListener("click", () => {
        void this.applyOperation(
          removeFlowchartNodeFromSubgraph(
            this.requireParsed(),
            group.id,
            memberId
          ),
          { kind: "group", id: group.id }
        );
      });
      row.append(name, remove);
      members.append(row);
    }
    this.inspectorElement.append(
      titleField.field,
      idField.field,
      ...styleFields,
      members,
      this.createHint(this.options.labels.visualEditorRemoveFromGroupHint)
    );
    const remove = this.createButton(
      "mermaid-box-visual-editor-danger",
      this.options.labels.visualEditorDeleteGroup,
      this.options.labels.visualEditorDeleteGroup
    );
    this.inspectorElement.append(
      this.createHint(this.options.labels.visualEditorGroupDeleteHint)
    );
    remove.addEventListener("click", () => {
      void this.confirmDestructiveAction(
        this.options.labels.visualEditorDeleteGroup,
        this.options.labels.visualEditorDeleteGroupConfirm(group.title)
      ).then((confirmed) => {
        if (confirmed && !this.disposed) {
          void this.applyOperation(
            deleteFlowchartSubgraph(this.requireParsed(), group.id)
          );
        }
      });
    });
    this.inspectorElement.append(remove);
  }

  private renderMultiInspector(
    parsed: FlowchartParseResult,
    items: readonly VisualSelectionItem[]
  ): void {
    const selectedItems = items.filter((item) => item.kind !== "graph");
    this.inspectorElement.append(
      this.createHint(this.options.labels.visualEditorMultiHint),
      this.createReadonlyField(
        this.options.labels.visualEditorSelectedCount(selectedItems.length),
        selectedItems
          .map((item) => `${item.kind}: ${item.id}`)
          .join("\n")
      )
    );
    const list = document.createElement("div");
    list.className = "mermaid-box-visual-editor-members";
    for (const item of selectedItems) {
      const row = document.createElement("div");
      row.className = "mermaid-box-visual-editor-member-row";
      const name = document.createElement("button");
      name.type = "button";
      name.className = "mermaid-box-visual-editor-small-button";
      name.textContent = `${item.kind}: ${item.id}`;
      name.dataset.mermaidBoxBlockGesture = "true";
      name.addEventListener("click", () => this.select(item));
      row.append(name);
      list.append(row);
    }
    this.inspectorElement.append(list);

    const nodeItems = selectedItems.filter(
      (item): item is Extract<VisualSelectionItem, { kind: "node" }> =>
        item.kind === "node"
    );
    const nodes = nodeItems
      .map((item) => parsed.nodes.find((node) => node.id === item.id))
      .filter((node): node is NonNullable<typeof node> => node !== undefined);
    const canCreateGroup =
      nodeItems.length > 0 &&
      nodeItems.length === selectedItems.length &&
      nodes.length === nodeItems.length &&
      nodes.every((node) => node.subgraphId === null);
    const groupButton = this.createButton(
      "mermaid-box-visual-editor-button",
      this.options.labels.visualEditorCreateGroupFromSelection,
      this.options.labels.visualEditorCreateGroupFromSelection
    );
    groupButton.disabled = !canCreateGroup;
    groupButton.addEventListener("click", () => {
      this.openCreateGroupDialog(nodeItems.map((item) => item.id));
    });
    const deleteButton = this.createButton(
      "mermaid-box-visual-editor-danger",
      this.options.labels.visualEditorDeleteSelected,
      this.options.labels.visualEditorDeleteSelected
    );
    deleteButton.addEventListener("click", () => {
      void this.deleteSelectedEntities(selectedItems);
    });
    this.inspectorElement.append(groupButton, deleteButton);
    if (!canCreateGroup && nodeItems.length > 0) {
      this.inspectorElement.append(
        this.createHint(this.options.labels.visualEditorGroupSelectionUnsupported)
      );
    }
  }

  private appendDeleteNodeAction(nodeId: string): void {
    this.inspectorElement.append(
      this.createHint(this.options.labels.visualEditorNodeDeleteHint)
    );
    const remove = this.createButton(
      "mermaid-box-visual-editor-danger",
      this.options.labels.visualEditorDeleteNode,
      this.options.labels.visualEditorDeleteNode
    );
    remove.addEventListener("click", () => {
      const parsed = this.requireParsed();
      const affectedEdges = parsed.edges.filter(
        (edge) => edge.fromId === nodeId || edge.toId === nodeId
      ).length;
      const message = this.options.labels.visualEditorDeletionImpact(1, affectedEdges);
      void this.confirmDestructiveAction(
        this.options.labels.visualEditorDeleteNode,
        message
      ).then((confirmed) => {
        if (confirmed && !this.disposed) {
          void this.applyOperation(deleteFlowchartNode(parsed, nodeId));
        }
      });
    });
    this.inspectorElement.append(remove);
  }

  private renderSourceContent(state: VisualEditorSessionState): void {
    this.sourceText.replaceChildren();
    const lines = state.workingSource.split(/\r\n|\r|\n/);
    for (const [lineIndex, line] of lines.entries()) {
      const row = document.createElement("div");
      row.className = "mermaid-box-visual-editor-source-line";
      const lineNumber = document.createElement("span");
      lineNumber.className = "mermaid-box-visual-editor-source-line-number";
      lineNumber.textContent = String(lineIndex + 1);
      const code = document.createElement("span");
      code.className = "mermaid-box-visual-editor-source-line-code";
      code.textContent = line || " ";
      const sourceSelection = findSourceLineSelection(
        state.parseResult,
        lineIndex
      );
      if (sourceSelection) {
        row.classList.add("is-selectable");
        row.tabIndex = 0;
        row.setAttribute("role", "button");
        row.dataset.mermaidBoxBlockGesture = "true";
        const activate = (): void => this.select(sourceSelection);
        row.addEventListener("click", activate);
        row.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            activate();
          }
        });
      }
      if (sourceLineIsSelected(state.parseResult, state.selection, lineIndex)) {
        row.classList.add("is-selected");
      }
      row.append(lineNumber, code);
      this.sourceText.append(row);
    }
    this.syncSourcePanel();
  }

  private syncSourcePanel(): void {
    this.sourcePanel.hidden = !this.sourceDrawerOpen || this.mode !== "edit";
    this.bottomResizeHandle.hidden =
      !this.sourceDrawerOpen || this.mode !== "edit";
  }

  private toggleSourcePanel(): void {
    const previousView = this.options.viewer.layoutState;
    this.options.viewer.preserveViewForNextLayout(previousView);
    this.sourceDrawerOpen = !this.sourceDrawerOpen;
    this.syncSourcePanel();
    this.syncToolbar();
    this.options.viewer.refreshLayoutPreservingView(previousView);
    if (this.sourceDrawerOpen && this.session) {
      this.renderSourceContent(this.session.state);
      queueMicrotask(() => {
        this.sourceText
          .querySelector<HTMLElement>(".is-selected")
          ?.scrollIntoView({ block: "nearest" });
      });
    }
  }

  private async copyWorkingSource(): Promise<void> {
    const text = this.session?.state.workingSource ?? this.currentSource;
    const copied = await this.options.copyText(text);
    this.showStatus(
      copied
        ? this.options.labels.viewerCopySuccess
        : this.options.labels.viewerCopyFailed,
      copied ? "success" : "error"
    );
  }

  private async deleteSelectedEntities(
    items: readonly VisualSelectionItem[],
    askForConfirmation = true
  ): Promise<void> {
    const parsed = this.requireParsed();
    const nodeIds = items
      .filter(
        (item): item is Extract<VisualSelectionItem, { kind: "node" }> =>
          item.kind === "node"
      )
      .map((item) => item.id);
    const edgeIndexes = items
      .filter(
        (item): item is Extract<VisualSelectionItem, { kind: "edge" }> =>
          item.kind === "edge"
      )
      .map((item) => findEdgeIndex(parsed, item.id))
      .filter((index) => index >= 0);
    const operation = deleteFlowchartEntities(parsed, nodeIds, edgeIndexes);
    if (!operation.ok) {
      this.showStatus(operation.message, "error");
      return;
    }
    if (askForConfirmation) {
      const action = await this.showActionDialog(
        this.options.labels.visualEditorDeleteSelected,
        this.options.labels.visualEditorDeletionImpact(
          operation.affectedNodeCount ?? nodeIds.length,
          operation.affectedEdgeCount ?? edgeIndexes.length
        ),
        [
          {
            value: "delete",
            label: this.options.labels.visualEditorDelete,
            danger: true,
            primary: true
          },
          {
            value: "cancel",
            label: this.options.labels.visualEditorCancel
          }
        ],
        "cancel"
      );
      if (action !== "delete" || this.disposed) {
        return;
      }
    }
    await this.applyOperation(operation, null);
  }

  private async deleteCurrentSelection(): Promise<void> {
    const selection = this.selection;
    if (!selection || !this.session) {
      return;
    }
    if (selection.kind === "group") {
      await this.applyOperation(
        deleteFlowchartSubgraph(this.requireParsed(), selection.id)
      );
      return;
    }
    if (selection.kind === "multi") {
      const group = selection.items.find((item) => item.kind === "group");
      if (group) {
        await this.applyOperation(
          deleteFlowchartSubgraph(this.requireParsed(), group.id)
        );
        return;
      }
      await this.deleteSelectedEntities(selection.items, false);
      return;
    }
    await this.deleteSelectedEntities([selection], false);
  }

  private handleSaveFailure(
    result: Extract<VisualEditorSaveResult, { ok: false }>
  ): void {
    const detail =
      result.validationErrors?.[0]?.message ?? result.message;
    this.showStatus(
      `${this.options.labels.visualEditorSaveFailed} ${detail}`,
      "error"
    );
    if (result.code !== "revision_conflict") {
      return;
    }
    void this.showActionDialog(
      this.options.labels.visualEditorConflictTitle,
      this.options.labels.visualEditorConflictBody,
      [
        {
          value: "reload",
          label: this.options.labels.visualEditorReload,
          primary: true
        },
        {
          value: "copy",
          label: this.options.labels.visualEditorCopyDraft
        },
        {
          value: "continue",
          label: this.options.labels.visualEditorContinue
        }
      ],
      "continue"
    ).then((action) => {
      if (action === "reload") {
        void this.reloadCurrentSource(result.currentSource);
      } else if (action === "copy") {
        void this.copyWorkingSource();
      }
    });
  }

  private async reloadCurrentSource(source: string | undefined): Promise<void> {
    if (!source) {
      this.showStatus(this.options.labels.visualEditorSaveFailed, "error");
      return;
    }
    this.currentSource = source;
    this.options.onSourceChanged(source);
    await this.options.renderSource(source);
    if (this.disposed) {
      return;
    }
    this.session?.destroy();
    this.session = null;
    this.selection = null;
    this.mode = "view";
    this.clearOverlay();
    this.enterEdit(true);
    if (this.isEditing) {
      this.showStatus(this.options.labels.visualEditorClean, "info");
    }
  }

  private showActionDialog(
    title: string,
    message: string,
    actions: readonly {
      readonly value: string;
      readonly label: string;
      readonly primary?: boolean;
      readonly danger?: boolean;
    }[],
    escapeValue: string
  ): Promise<string> {
    return new Promise((resolve) => {
      const previouslyFocused =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      const backdrop = document.createElement("div");
      backdrop.className = "mermaid-box-visual-editor-dialog-backdrop";
      backdrop.dataset.mermaidBoxBlockGesture = "true";
      const dialog = document.createElement("div");
      dialog.className = "mermaid-box-visual-editor-dialog";
      dialog.setAttribute("role", "alertdialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.dataset.mermaidBoxBlockGesture = "true";
      const heading = document.createElement("h3");
      heading.textContent = title;
      const body = document.createElement("p");
      body.className = "mermaid-box-visual-editor-hint";
      body.textContent = message;
      const buttons = document.createElement("div");
      buttons.className = "mermaid-box-visual-editor-dialog-actions";
      let settled = false;
      const finish = (value: string): void => {
        if (settled) {
          return;
        }
        settled = true;
        backdrop.remove();
        previouslyFocused?.focus();
        resolve(value);
      };
      for (const action of actions) {
        const button = this.createButton(
          [
            "mermaid-box-visual-editor-button",
            action.primary ? "mermaid-box-visual-editor-save" : "",
            action.danger ? "mermaid-box-visual-editor-danger" : ""
          ]
            .filter(Boolean)
            .join(" "),
          action.label,
          action.label
        );
        button.addEventListener("click", () => finish(action.value));
        buttons.append(button);
      }
      dialog.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          finish(escapeValue);
        }
      });
      dialog.append(heading, body, buttons);
      backdrop.append(dialog);
      this.rootElement.append(backdrop);
      queueMicrotask(() => {
        dialog.querySelector<HTMLButtonElement>("button")?.focus();
      });
    });
  }

  private async confirmDestructiveAction(
    title: string,
    message: string
  ): Promise<boolean> {
    const action = await this.showActionDialog(
      title,
      message,
      [
        {
          value: "confirm",
          label: this.options.labels.visualEditorDelete,
          danger: true,
          primary: true
        },
        {
          value: "cancel",
          label: this.options.labels.visualEditorCancel
        }
      ],
      "cancel"
    );
    return action === "confirm" && !this.disposed;
  }

  private async undo(): Promise<void> {
    if (!this.session?.undo()) {
      return;
    }
    this.activeOperationCount += 1;
    try {
      this.selection = this.session.state.selection;
      this.currentSource = this.session.state.workingSource;
      this.options.onSourceChanged(this.currentSource);
      await this.options.renderSource(this.currentSource);
      this.renderInspector();
      this.syncToolbar();
      this.scheduleOverlayRefresh();
    } finally {
      this.activeOperationCount -= 1;
      this.clearButtonSelectionIfIdle();
    }
  }

  private async redo(): Promise<void> {
    if (!this.session?.redo()) {
      return;
    }
    this.activeOperationCount += 1;
    try {
      this.selection = this.session.state.selection;
      this.currentSource = this.session.state.workingSource;
      this.options.onSourceChanged(this.currentSource);
      await this.options.renderSource(this.currentSource);
      this.renderInspector();
      this.syncToolbar();
      this.scheduleOverlayRefresh();
    } finally {
      this.activeOperationCount -= 1;
      this.clearButtonSelectionIfIdle();
    }
  }

  private async applyOperation(
    operation: ReturnType<typeof changeFlowchartDirection>,
    selectionAfter?: VisualSelection,
    mergeKey?: string
  ): Promise<void> {
    this.activeOperationCount += 1;
    try {
      await this.applyOperationInternal(operation, selectionAfter, mergeKey);
    } finally {
      this.activeOperationCount -= 1;
      this.clearButtonSelectionIfIdle();
    }
  }

  private async applyOperationInternal(
    operation: ReturnType<typeof changeFlowchartDirection>,
    selectionAfter?: VisualSelection,
    mergeKey?: string
  ): Promise<void> {
    if (!this.session) {
      return;
    }
    if (!operation.ok) {
      this.showStatus(operation.message, "error");
      return;
    }
    const result = this.session.applyOperation({
      operationId: `visual-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      label: operation.description,
      edits: operation.edits,
      selectionAfter: selectionAfter ?? this.selection,
      mergeKey
    });
    if (!result.ok) {
      this.showStatus(result.error.message, "error");
      return;
    }
    if (
      result.state.parseResult.nodes.length > MAX_EDITABLE_NODES ||
      result.state.parseResult.edges.length > MAX_EDITABLE_EDGES
    ) {
      this.session.undo();
      this.showStatus(this.options.labels.visualEditorEditLimitExceeded, "error");
      return;
    }
    this.largeDiagramMode =
      result.state.parseResult.nodes.length > LARGE_DIAGRAM_NODES ||
      result.state.parseResult.edges.length > LARGE_DIAGRAM_EDGES;
    this.selection = result.state.selection;
    this.currentSource = result.state.workingSource;
    this.options.onSourceChanged(this.currentSource);
    await this.options.renderSource(this.currentSource);
    this.renderInspector();
    this.syncToolbar();
    this.scheduleOverlayRefresh();
  }

  private clearButtonSelectionIfIdle(): void {
    if (
      this.disposed ||
      this.activeOperationCount > 0 ||
      this.pendingButtonSelectionClearToken === null ||
      !this.session
    ) {
      return;
    }
    this.pendingButtonSelectionClearToken = null;
    this.select(null);
  }

  private refreshEntityMap(): void {
    this.clearOverlay();
    this.hitElements.clear();
    this.nodeHitElements.clear();
    this.groupHitElements.clear();
    if (this.mode !== "edit" || !this.session) {
      return;
    }
    const svg = this.options.viewer.rendered.querySelector("svg");
    if (!(svg instanceof SVGSVGElement)) {
      return;
    }
    const map = mapFlowchartSvgEntities(this.session.state.parseResult, svg);
    if (map.status === "degraded") {
      this.showStatus(
        `${this.options.labels.visualEditorReadOnly}: ${map.reasons[0]?.message ?? ""}`,
        "error"
      );
      return;
    }
    const overlay = document.createElement("div");
    overlay.className = "mermaid-box-visual-editor-overlay";
    for (const binding of map.bindings) {
      if (binding.kind === "group") {
        const hit = this.createHitElement(overlay, binding, svg, "group");
        this.groupHitElements.set(binding.sourceEntityId, hit);
      }
    }
    for (const binding of map.bindings) {
      if (binding.kind === "edge") {
        this.createHitElement(overlay, binding, svg, "edge");
      }
    }
    for (const binding of map.bindings) {
      if (binding.kind === "node") {
        const hit = this.createHitElement(overlay, binding, svg, "node");
        this.nodeHitElements.set(binding.sourceEntityId, hit);
        if (this.session.state.parseResult.subgraphs.length > 0) {
          this.addMembershipHandle(hit, binding);
        }
        if (!this.largeDiagramMode) {
          this.addConnectionAnchors(hit, binding);
        }
      }
    }
    this.options.viewer.rendered.append(overlay);
    this.overlay = overlay;
    this.applySelectionClasses();
  }

  private createHitElement(
    overlay: HTMLElement,
    binding: SvgEntityBinding,
    svg: SVGSVGElement,
    kind: "node" | "edge" | "group"
  ): HTMLElement {
    const hit = document.createElement("div");
    hit.className = `mermaid-box-visual-editor-hit mermaid-box-visual-editor-hit--${kind}`;
    const bounds = binding.getClientBounds();
    let localBounds: {
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    } | null = null;
    if (bounds) {
      localBounds = toRenderedContentBounds(
        bounds,
        svg,
        this.options.viewer.rendered
      );
      const minimumHitSize = kind === "edge" ? 20 : 12;
      const hitWidth = Math.max(minimumHitSize, localBounds.width);
      const hitHeight = Math.max(minimumHitSize, localBounds.height);
      // Thin SVG paths can report a zero-width or zero-height client box.
      // Expand the invisible hit target around the real path instead of only
      // growing it to the right or bottom, where half the clicks would miss.
      hit.style.left = `${localBounds.x - (hitWidth - localBounds.width) / 2}px`;
      hit.style.top = `${localBounds.y - (hitHeight - localBounds.height) / 2}px`;
      hit.style.width = `${hitWidth}px`;
      hit.style.height = `${hitHeight}px`;
    }
    const selection = bindingSelection(binding);
    const accessibleLabel = document.createElement("span");
    accessibleLabel.className = "mermaid-box-visually-hidden";
    accessibleLabel.id = `mermaid-box-visual-hit-label-${nextVisualHitLabelId++}`;
    accessibleLabel.textContent = this.selectionKindLabel(
      selection,
      this.requireParsed()
    );
    hit.setAttribute("role", "button");
    hit.tabIndex = 0;
    hit.setAttribute("aria-labelledby", accessibleLabel.id);
    hit.append(accessibleLabel);
    for (const position of ["nw", "ne", "se", "sw"] as const) {
      const handle = document.createElement("span");
      handle.className =
        `mermaid-box-visual-editor-selection-handle ` +
        `mermaid-box-visual-editor-selection-handle--${position}`;
      handle.setAttribute("aria-hidden", "true");
      hit.append(handle);
    }
    this.hitElements.set(hit, selection);
    hit.addEventListener("click", (event) => {
      event.stopPropagation();
      this.select(
        selection,
        event.shiftKey || event.ctrlKey || event.metaKey
      );
    });
    hit.addEventListener("dblclick", (event) => {
      if (kind === "node" || kind === "edge") {
        event.preventDefault();
        event.stopPropagation();
        this.startInlineLabelEditor(hit, selection);
      }
    });
    hit.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") {
        return;
      }
      event.preventDefault();
      this.select(selection, event.shiftKey);
    });
    overlay.append(hit);
    return hit;
  }

  private addConnectionAnchors(hit: HTMLElement, binding: SvgEntityBinding): void {
    const positions = ["top", "right", "bottom", "left"] as const;
    for (const position of positions) {
      const anchor = document.createElement("span");
      anchor.className = `mermaid-box-visual-editor-anchor mermaid-box-visual-editor-anchor--${position}`;
      anchor.dataset.mermaidBoxBlockGesture = "true";
      anchor.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.button !== 0) {
          return;
        }
        this.startConnection(event, binding.sourceEntityId);
      });
      hit.append(anchor);
    }
  }

  private addMembershipHandle(
    hit: HTMLElement,
    binding: SvgEntityBinding
  ): void {
    const nodeId = binding.sourceEntityId.replace(/^node:/, "");
    const handle = document.createElement("span");
    handle.className = "mermaid-box-visual-editor-membership-handle";
    handle.dataset.mermaidBoxBlockGesture = "true";
    handle.setAttribute("role", "button");
    const accessibleLabel = document.createElement("span");
    accessibleLabel.className = "mermaid-box-visually-hidden";
    accessibleLabel.id = `mermaid-box-membership-label-${nextVisualHitLabelId++}`;
    accessibleLabel.textContent = this.options.labels.visualEditorGroupMembership;
    handle.setAttribute("aria-labelledby", accessibleLabel.id);
    handle.tabIndex = -1;
    handle.append(accessibleLabel);
    handle.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.button === 0) {
        this.startMembershipDrag(event, nodeId, handle);
      }
    });
    hit.append(handle);
  }

  private startMembershipDrag(
    event: PointerEvent,
    nodeId: string,
    handle: HTMLElement
  ): void {
    if (this.mode !== "edit" || this.membershipDrag) {
      return;
    }
    const node = this.requireParsed().nodes.find((item) => item.id === nodeId);
    if (!node) {
      return;
    }
    const ghost = document.createElement("div");
    ghost.className = "mermaid-box-visual-editor-membership-ghost";
    ghost.textContent = node.label || node.id;
    document.body.append(ghost);
    this.membershipDrag = {
      pointerId: event.pointerId,
      nodeId,
      sourceGroupId: node.subgraphId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      handle,
      ghost
    };
    handle.classList.add("is-armed");
    window.addEventListener("pointermove", this.handleMembershipMove, true);
    window.addEventListener("pointerup", this.handleMembershipUp, true);
    window.addEventListener("pointercancel", this.handleMembershipCancel, true);
  }

  private readonly handleMembershipMove = (event: PointerEvent): void => {
    const drag = this.membershipDrag;
    if (!drag || event.pointerId !== drag.pointerId) {
      return;
    }
    const distance = Math.hypot(
      event.clientX - drag.startClientX,
      event.clientY - drag.startClientY
    );
    const armed = distance >= CONNECTION_DRAG_THRESHOLD;
    drag.handle.classList.toggle("is-dragging", armed);
    drag.ghost.classList.toggle("is-visible", armed);
    document.body.classList.toggle(
      "mermaid-box-membership-dragging",
      armed
    );
    if (armed) {
      drag.ghost.style.transform =
        `translate3d(${event.clientX + 12}px, ${event.clientY + 12}px, 0)`;
    }
    const targetGroup = armed
      ? this.findGroupAt(event.clientX, event.clientY)
      : null;
    for (const [entityId, element] of this.groupHitElements) {
      element.classList.toggle(
        "is-group-drop-target",
        targetGroup !== null && entityId === targetGroup
      );
    }
    if (armed) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  private readonly handleMembershipUp = (event: PointerEvent): void => {
    const drag = this.membershipDrag;
    if (!drag || event.pointerId !== drag.pointerId) {
      return;
    }
    const distance = Math.hypot(
      event.clientX - drag.startClientX,
      event.clientY - drag.startClientY
    );
    const targetGroup = this.findGroupAt(event.clientX, event.clientY);
    this.cancelMembershipDrag();
    if (distance < CONNECTION_DRAG_THRESHOLD) {
      return;
    }
    const node = this.requireParsed().nodes.find(
      (item) => item.id === drag.nodeId
    );
    if (!node) {
      return;
    }
    if (targetGroup && targetGroup !== drag.sourceGroupId) {
      const operation = drag.sourceGroupId
        ? moveFlowchartNodeToSubgraph(
            this.requireParsed(),
            drag.sourceGroupId,
            targetGroup,
            drag.nodeId
          )
        : addFlowchartNodeToSubgraph(
            this.requireParsed(),
            targetGroup,
            drag.nodeId
          );
      void this.applyOperation(operation, { kind: "node", id: drag.nodeId });
      return;
    }
    if (!targetGroup && drag.sourceGroupId) {
      void this.applyOperation(
        removeFlowchartNodeFromSubgraph(
          this.requireParsed(),
          drag.sourceGroupId,
          drag.nodeId
        ),
        { kind: "node", id: drag.nodeId }
      );
    }
  };

  private readonly handleMembershipCancel = (event: PointerEvent): void => {
    if (this.membershipDrag?.pointerId === event.pointerId) {
      this.cancelMembershipDrag();
    }
  };

  private findGroupAt(clientX: number, clientY: number): string | null {
    for (const [entityId, element] of this.groupHitElements) {
      const rect = element.getBoundingClientRect();
      if (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      ) {
        return entityId.replace(/^group:/, "");
      }
    }
    return null;
  }

  private cancelMembershipDrag(): void {
    const drag = this.membershipDrag;
    if (!drag) {
      return;
    }
    drag.handle.classList.remove("is-armed", "is-dragging");
    drag.ghost.remove();
    document.body.classList.remove("mermaid-box-membership-dragging");
    for (const element of this.groupHitElements.values()) {
      element.classList.remove("is-group-drop-target");
    }
    this.membershipDrag = null;
    window.removeEventListener("pointermove", this.handleMembershipMove, true);
    window.removeEventListener("pointerup", this.handleMembershipUp, true);
    window.removeEventListener("pointercancel", this.handleMembershipCancel, true);
  }

  private select(selection: VisualSelection, additive = false): void {
    if (!this.session) {
      return;
    }
    const nextSelection = additive
      ? toggleSelectionItem(this.selection, selection)
      : selection;
    this.selection = nextSelection;
    this.session.setSelection(nextSelection);
    this.renderInspector();
    this.applySelectionClasses();
  }

  private applySelectionClasses(): void {
    for (const [element, selection] of this.hitElements) {
      const active = selection !== null && selectionIsActive(this.selection, selection);
      element.classList.toggle("is-selected", active);
    }
  }

  private startInlineLabelEditor(
    hit: HTMLElement,
    selection: VisualSelectionItem
  ): void {
    if (!this.session || !this.overlay || this.inlineEditor) {
      return;
    }
    if (selection.kind !== "node" && selection.kind !== "edge") {
      return;
    }
    this.select(selection);
    const parsed = this.session.state.parseResult;
    let currentLabel = "";
    if (selection.kind === "node") {
      currentLabel =
        parsed.nodes.find((node) => node.id === selection.id)?.label ?? "";
    } else {
      const edgeIndex = findEdgeIndex(parsed, selection.id);
      currentLabel = parsed.edges[edgeIndex]?.label ?? "";
    }
    const input = document.createElement("input");
    input.className = "mermaid-box-visual-editor-inline-label";
    input.value = currentLabel;
    input.dataset.mermaidBoxBlockGesture = "true";
    input.style.left = hit.style.left;
    input.style.top = hit.style.top;
    input.style.width = `${Math.max(
      90,
      readCssPixelValue(hit.style.width) ?? hit.offsetWidth
    )}px`;
    let composing = false;
    let finished = false;
    const finish = (commit: boolean): void => {
      if (finished) {
        return;
      }
      finished = true;
      const nextLabel = input.value;
      this.cancelInlineEditor();
      if (!commit || nextLabel === currentLabel || !this.session) {
        return;
      }
      if (selection.kind === "node") {
        void this.applyOperation(
          editFlowchartNodeLabel(
            this.session.state.parseResult,
            selection.id,
            nextLabel
          ),
          selection,
          `label:node:${selection.id}`
        );
      } else {
        const edgeIndex = findEdgeIndex(
          this.session.state.parseResult,
          selection.id
        );
        void this.applyOperation(
          editFlowchartEdgeLabel(
            this.session.state.parseResult,
            edgeIndex,
            nextLabel
          ),
          selection,
          `label:edge:${selection.id}`
        );
      }
    };
    input.addEventListener("compositionstart", () => {
      composing = true;
    });
    input.addEventListener("compositionend", () => {
      composing = false;
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !composing) {
        event.preventDefault();
        finish(true);
      } else if (event.key === "Escape") {
        event.preventDefault();
        finish(false);
      }
    });
    input.addEventListener("blur", () => finish(true));
    input.addEventListener("pointerdown", (event) => event.stopPropagation());
    this.inlineEditor = input;
    this.overlay.append(input);
    input.focus();
    input.select();
  }

  private cancelInlineEditor(): void {
    this.inlineEditor?.remove();
    this.inlineEditor = null;
  }

  private startConnection(event: PointerEvent, sourceId: string): void {
    if (this.mode !== "edit") {
      return;
    }
    const overlay = this.overlay;
    if (!overlay) {
      return;
    }
    const point = this.toOverlayPoint(event.clientX, event.clientY);
    const line = document.createElement("div");
    line.className = "mermaid-box-visual-editor-connection-preview";
    line.dataset.mermaidBoxBlockGesture = "true";
    line.style.left = `${point.x}px`;
    line.style.top = `${point.y}px`;
    line.style.width = "0px";
    line.style.opacity = "0";
    overlay.append(line);
    this.connection = {
      pointerId: event.pointerId,
      sourceId,
      startX: point.x,
      startY: point.y,
      startClientX: event.clientX,
      startClientY: event.clientY,
      line
    };
    window.addEventListener("pointermove", this.handleConnectionMove, true);
    window.addEventListener("pointerup", this.handleConnectionUp, true);
    window.addEventListener("pointercancel", this.handleConnectionCancel, true);
  }

  private readonly handleConnectionMove = (event: PointerEvent): void => {
    if (!this.connection || event.pointerId !== this.connection.pointerId) {
      return;
    }
    const point = this.toOverlayPoint(event.clientX, event.clientY);
    const x = point.x;
    const y = point.y;
    const dx = x - this.connection.startX;
    const dy = y - this.connection.startY;
    const length = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx) * (180 / Math.PI);
    const clientDistance = Math.hypot(
      event.clientX - this.connection.startClientX,
      event.clientY - this.connection.startClientY
    );
    const armed = clientDistance >= CONNECTION_DRAG_THRESHOLD;
    event.preventDefault();
    this.connection.line.style.opacity = armed ? "1" : "0";
    this.connection.line.style.width = `${length}px`;
    this.connection.line.style.transform = `rotate(${angle}deg)`;
    const target = armed
      ? this.findNodeAt(event.clientX, event.clientY)
      : null;
    for (const [entityId, element] of this.nodeHitElements) {
      element.classList.toggle(
        "is-connection-target",
        target !== null && entityId === target
      );
    }
  };

  private readonly handleConnectionUp = (event: PointerEvent): void => {
    if (!this.connection || event.pointerId !== this.connection.pointerId) {
      return;
    }
    const sourceId = this.connection.sourceId;
    const dragDistance = Math.hypot(
      event.clientX - this.connection.startClientX,
      event.clientY - this.connection.startClientY
    );
    this.cancelConnection();
    if (dragDistance < CONNECTION_DRAG_THRESHOLD) {
      return;
    }
    const target = this.findNodeAt(event.clientX, event.clientY);
    if (!target) {
      return;
    }
    const parsed = this.requireParsed();
    const fromId = sourceId.replace(/^node:/, "");
    const toId = target.replace(/^node:/, "");
    void this.applyOperation(
      addFlowchartEdge(parsed, {
        fromId,
        toId,
        stroke: this.edgeStrokePreset,
        startMarker: this.edgeStartMarkerPreset,
        endMarker: this.edgeEndMarkerPreset
      }),
      {
        kind: "edge",
        id: `${fromId}->${toId}#${parsed.edges.length + 1}`
      }
    );
  };

  private readonly handleConnectionCancel = (event: PointerEvent): void => {
    if (this.connection && event.pointerId === this.connection.pointerId) {
      this.cancelConnection();
    }
  };

  private findNodeAt(clientX: number, clientY: number): string | null {
    for (const [entityId, element] of this.nodeHitElements) {
      const rect = element.getBoundingClientRect();
      if (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      ) {
        return entityId;
      }
    }
    return null;
  }

  private cancelConnection(): void {
    if (!this.connection) {
      return;
    }
    this.connection.line.remove();
    this.connection = null;
    for (const element of this.nodeHitElements.values()) {
      element.classList.remove("is-connection-target");
    }
    window.removeEventListener("pointermove", this.handleConnectionMove, true);
    window.removeEventListener("pointerup", this.handleConnectionUp, true);
    window.removeEventListener("pointercancel", this.handleConnectionCancel, true);
  }

  private openCreateNodeDialog(): void {
    const parsed = this.requireParsed();
    const label = document.createElement("input");
    label.type = "text";
    label.value = this.options.labels.visualEditorNode;
    const shapeField = this.createSelectField(
      this.options.labels.visualEditorShape,
      FLOWCHART_SHAPE_OPTIONS.map((value) => ({
        value,
        label: this.shapeLabel(value)
      })),
      "rectangle"
    );
    const dialog = this.createDialog(
      this.options.labels.visualEditorAddNodeTitle,
      [label, shapeField.field],
      () => {
        void this.applyOperation(
          addFlowchartNode(parsed, {
            label: label.value.trim() || this.options.labels.visualEditorNode,
            shape: shapeField.select.value as FlowchartNodeShape
          })
        );
      }
    );
    this.rootElement.append(dialog);
  }

  private openCreateGroupDialog(memberIds: readonly string[] = []): void {
    const parsed = this.requireParsed();
    const title = document.createElement("input");
    title.type = "text";
    title.value = this.options.labels.visualEditorGroup;
    const fields: HTMLElement[] = [title];
    if (memberIds.length > 0) {
      fields.push(
        this.createHint(
          this.options.labels.visualEditorSelectedCount(memberIds.length)
        )
      );
    }
    const dialog = this.createDialog(
      this.options.labels.visualEditorAddGroupTitle,
      fields,
      () => {
        void this.applyOperation(
          createFlowchartSubgraph(parsed, {
            title: title.value.trim() || this.options.labels.visualEditorGroup,
            memberIds
          })
        );
      }
    );
    this.rootElement.append(dialog);
  }

  private openCreateEdgeDialog(): void {
    const parsed = this.requireParsed();
    if (parsed.nodes.length < 2) {
      this.showStatus(this.options.labels.visualEditorEditUnavailable, "error");
      return;
    }
    const fromField = this.createSelectField(
      this.options.labels.visualEditorFrom,
      parsed.nodes.map((node) => ({ value: node.id, label: node.label })),
      parsed.nodes[0]?.id ?? ""
    );
    const toField = this.createSelectField(
      this.options.labels.visualEditorTo,
      parsed.nodes.map((node) => ({ value: node.id, label: node.label })),
      parsed.nodes[1]?.id ?? parsed.nodes[0]?.id ?? ""
    );
    let stroke = this.edgeStrokePreset;
    let startMarker = this.edgeStartMarkerPreset;
    let endMarker = this.edgeEndMarkerPreset;
    const strokeField = this.createPresetField(
      this.options.labels.visualEditorStroke,
      STROKE_OPTIONS.map((value) => ({
        value,
        label: this.strokeLabel(value),
        glyph: this.strokeGlyph(value)
      })),
      stroke,
      (value) => {
        stroke = value as FlowchartEdgeStroke;
      }
    );
    const startMarkerField = this.createPresetField(
      this.options.labels.visualEditorStartMarker,
      MARKER_OPTIONS.map((value) => ({
        value,
        label: this.markerLabel(value),
        glyph: this.markerGlyph(value, "start")
      })),
      startMarker,
      (value) => {
        startMarker = value as FlowchartEdgeMarker;
        if (startMarker !== "none") {
          endMarker = startMarker;
        }
      }
    );
    const endMarkerField = this.createPresetField(
      this.options.labels.visualEditorEndMarker,
      MARKER_OPTIONS.map((value) => ({
        value,
        label: this.markerLabel(value),
        glyph: this.markerGlyph(value, "end")
      })),
      endMarker,
      (value) => {
        endMarker = value as FlowchartEdgeMarker;
        if (startMarker !== "none") {
          startMarker = endMarker;
        }
      }
    );
    const labelField = this.createTextField(
      this.options.labels.visualEditorLabel,
      ""
    );
    const dialog = this.createDialog(
      this.options.labels.visualEditorAddEdgeTitle,
      [
        fromField.field,
        toField.field,
        labelField.field,
        strokeField,
        startMarkerField,
        endMarkerField
      ],
      () => {
        this.edgeStrokePreset = stroke;
        this.edgeStartMarkerPreset = startMarker;
        this.edgeEndMarkerPreset = endMarker;
        const operation = addFlowchartEdge(parsed, {
          fromId: fromField.select.value,
          toId: toField.select.value,
          label: labelField.input.value,
          stroke,
          startMarker,
          endMarker
        });
        void this.applyOperation(operation);
      }
    );
    this.rootElement.append(dialog);
  }

  private createDialog(
    titleText: string,
    fields: readonly HTMLElement[],
    onConfirm: () => void
  ): HTMLElement {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const backdrop = document.createElement("div");
    backdrop.className = "mermaid-box-visual-editor-dialog-backdrop";
    backdrop.dataset.mermaidBoxBlockGesture = "true";
    const dialog = document.createElement("form");
    dialog.className = "mermaid-box-visual-editor-dialog";
    dialog.dataset.mermaidBoxBlockGesture = "true";
    const closeDialog = (): void => {
      backdrop.remove();
      previouslyFocused?.focus();
    };
    dialog.addEventListener("submit", (event) => {
      event.preventDefault();
      closeDialog();
      onConfirm();
    });
    dialog.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeDialog();
      }
    });
    backdrop.addEventListener("pointerdown", (event) => {
      if (event.target === backdrop) {
        closeDialog();
      }
    });
    const heading = document.createElement("h3");
    heading.textContent = titleText;
    const body = document.createElement("div");
    body.className = "mermaid-box-visual-editor-dialog-fields";
    body.append(...fields);
    const actions = document.createElement("div");
    actions.className = "mermaid-box-visual-editor-dialog-actions";
    const cancel = this.createButton(
      "mermaid-box-visual-editor-button",
      this.options.labels.visualEditorCancel,
      this.options.labels.visualEditorCancel
    );
    cancel.type = "button";
    cancel.addEventListener("click", closeDialog);
    const confirm = this.createButton(
      "mermaid-box-visual-editor-button mermaid-box-visual-editor-save",
      this.options.labels.visualEditorCreate,
      this.options.labels.visualEditorCreate
    );
    confirm.type = "submit";
    actions.append(cancel, confirm);
    dialog.append(heading, body, actions);
    backdrop.append(dialog);
    queueMicrotask(() => {
      dialog.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
    });
    return backdrop;
  }

  private async scheduleOverlayRefresh(): Promise<void> {
    if (this.disposed || this.mode !== "edit" || this.frame !== null) {
      return;
    }
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      if (!this.disposed && this.mode === "edit") {
        this.refreshEntityMap();
      }
    });
  }

  private clearOverlay(): void {
    this.overlay?.remove();
    this.overlay = null;
    this.hitElements.clear();
    this.nodeHitElements.clear();
    this.groupHitElements.clear();
  }

  private toOverlayPoint(
    clientX: number,
    clientY: number
  ): { readonly x: number; readonly y: number } {
    const overlay = this.overlay;
    if (!overlay) {
      return { x: 0, y: 0 };
    }
    const bounds = overlay.getBoundingClientRect();
    const width = overlay.offsetWidth || overlay.clientWidth;
    const height = overlay.offsetHeight || overlay.clientHeight;
    const scaleX = bounds.width > 0 && width > 0 ? bounds.width / width : 1;
    const scaleY = bounds.height > 0 && height > 0 ? bounds.height / height : 1;
    return {
      x: (clientX - bounds.left) / scaleX,
      y: (clientY - bounds.top) / scaleY
    };
  }

  private createSnapshot(source: string): SourceSnapshot {
    return createSourceSnapshot({
      filePath: this.block.filePath,
      text: source,
      blockFrom: this.block.blockFrom,
      blockTo: this.block.blockTo,
      sourceFrom: this.block.sourceFrom,
      sourceTo: this.block.sourceTo
    });
  }

  private requireParsed(): FlowchartParseResult {
    if (!this.session) {
      throw new Error("Visual editor session is not active.");
    }
    return this.session.state.parseResult;
  }

  private showStatus(message: string, tone: "info" | "success" | "error"): void {
    this.statusElement.textContent = message;
    this.statusElement.dataset.tone = tone;
  }

  private formatReasons(parsed: FlowchartParseResult): string {
    const reason = parsed.reasons[0]?.message;
    return reason ? ` ${reason}` : "";
  }

  private selectionKindLabel(
    selection: VisualSelection,
    parsed: FlowchartParseResult
  ): string {
    if (!selection) {
      return this.options.labels.visualEditorGraph;
    }
    if (selection.kind === "node") {
      return `${this.options.labels.visualEditorNode}: ${selection.id}`;
    }
    if (selection.kind === "edge") {
      const index = findEdgeIndex(parsed, selection.id);
      const edge = parsed.edges[index];
      return edge
        ? `${this.options.labels.visualEditorEdge}: ${edge.fromId} → ${edge.toId}`
        : this.options.labels.visualEditorEdge;
    }
    if (selection.kind === "group") {
      return `${this.options.labels.visualEditorGroup}: ${selection.id}`;
    }
    if (selection.kind === "multi") {
      return this.options.labels.visualEditorSelectedCount(selection.items.length);
    }
    return this.options.labels.visualEditorGraph;
  }

  private shapeLabel(shape: FlowchartNodeShape): string {
    return this.options.labels.visualEditorShapeNames[shape];
  }

  private curveLabel(curve: FlowchartCurve): string {
    return this.options.labels.visualEditorCurveNames[curve];
  }

  private strokeLabel(stroke: FlowchartEdgeStroke): string {
    return stroke === "normal"
      ? this.options.labels.visualEditorStrokeNormal
      : stroke === "dotted"
        ? this.options.labels.visualEditorStrokeDotted
        : this.options.labels.visualEditorStrokeThick;
  }

  private markerLabel(marker: FlowchartEdgeMarker): string {
    return marker === "none"
      ? this.options.labels.visualEditorMarkerNone
      : marker === "arrow"
        ? this.options.labels.visualEditorMarkerArrow
        : marker === "circle"
          ? this.options.labels.visualEditorMarkerCircle
          : this.options.labels.visualEditorMarkerCross;
  }

  private createButton(
    className: string,
    text: string,
    label: string
  ): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = text;
    button.setAttribute("aria-label", label);
    button.dataset.mermaidBoxBlockGesture = "true";
    return button;
  }

  private createEntityStyleFields(
    parsed: FlowchartParseResult,
    targetId: string
  ): readonly HTMLElement[] {
    const properties = this.stylePropertiesFor(parsed, targetId);
    const isNode = parsed.nodes.some((node) => node.id === targetId);
    const update = (key: string, value: string): void => {
      void this.applyOperation(
        updateFlowchartEntityStyle(
          this.requireParsed(),
          targetId,
          { [key]: value }
        ),
        isNode ? { kind: "node", id: targetId } : { kind: "group", id: targetId }
      );
    };
    return [
      this.createColorField(
        this.options.labels.visualEditorFillColor,
        properties.fill ?? "#ffffff",
        (value) => update("fill", value)
      ),
      this.createColorField(
        this.options.labels.visualEditorStrokeColor,
        properties.stroke ?? "#333333",
        (value) => update("stroke", value)
      ),
      this.createColorField(
        this.options.labels.visualEditorTextColor,
        properties.color ?? "#222222",
        (value) => update("color", value)
      ),
      this.createNumberField(
        this.options.labels.visualEditorStrokeWidth,
        parseStrokeWidth(properties["stroke-width"]),
        (value) => update("stroke-width", `${value}px`)
      )
    ];
  }

  private createEdgeStyleFields(
    parsed: FlowchartParseResult,
    edgeIndex: number
  ): readonly HTMLElement[] {
    const properties = this.stylePropertiesForEdge(parsed, edgeIndex);
    const update = (key: string, value: string): void => {
      void this.applyOperation(
        updateFlowchartEdgeAppearance(
          this.requireParsed(),
          edgeIndex,
          { [key]: value }
        ),
        { kind: "edge", id: edgeSelectionId(parsed, edgeIndex) }
      );
    };
    return [
      this.createColorField(
        this.options.labels.visualEditorStrokeColor,
        properties.stroke ?? "#333333",
        (value) => update("stroke", value)
      ),
      this.createNumberField(
        this.options.labels.visualEditorStrokeWidth,
        parseStrokeWidth(properties["stroke-width"]),
        (value) => update("stroke-width", `${value}px`)
      )
    ];
  }

  private stylePropertiesFor(
    parsed: FlowchartParseResult,
    targetId: string
  ): Readonly<Record<string, string>> {
    return (
      [...parsed.styles]
        .reverse()
        .find((style) => style.targetId === targetId)?.properties ?? {}
    );
  }

  private stylePropertiesForEdge(
    parsed: FlowchartParseResult,
    edgeIndex: number
  ): Readonly<Record<string, string>> {
    return (
      [...parsed.styles]
        .reverse()
        .find(
          (style) =>
            style.isDefault || style.edgeIndexes.includes(edgeIndex)
        )?.properties ?? {}
    );
  }

  private createColorField(
    labelText: string,
    value: string,
    onChange: (value: string) => void
  ): HTMLElement {
    const field = document.createElement("label");
    field.className = "mermaid-box-visual-editor-field";
    const caption = document.createElement("span");
    caption.textContent = labelText;
    const input = document.createElement("input");
    input.type = "color";
    input.value = normalizeColorInput(value);
    input.dataset.mermaidBoxBlockGesture = "true";
    input.addEventListener("change", () => onChange(input.value));
    field.append(caption, input);
    return field;
  }

  private createNumberField(
    labelText: string,
    value: number,
    onChange: (value: number) => void
  ): HTMLElement {
    const field = document.createElement("label");
    field.className = "mermaid-box-visual-editor-field";
    const caption = document.createElement("span");
    caption.textContent = labelText;
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0.5";
    input.max = "12";
    input.step = "0.5";
    input.value = String(value);
    input.dataset.mermaidBoxBlockGesture = "true";
    input.addEventListener("change", () => {
      const next = Number.parseFloat(input.value);
      if (Number.isFinite(next)) {
        onChange(Math.max(0.5, Math.min(12, next)));
      }
    });
    field.append(caption, input);
    return field;
  }

  private createTextField(
    labelText: string,
    value: string
  ): {
    readonly field: HTMLLabelElement;
    readonly input: HTMLInputElement;
  } {
    const label = document.createElement("label");
    label.className = "mermaid-box-visual-editor-field";
    const caption = document.createElement("span");
    caption.textContent = labelText;
    const input = document.createElement("input");
    input.type = "text";
    input.value = value;
    input.dataset.mermaidBoxBlockGesture = "true";
    label.append(caption, input);
    return { field: label, input };
  }

  private createReadonlyField(labelText: string, value: string): HTMLElement {
    const field = document.createElement("div");
    field.className = "mermaid-box-visual-editor-field";
    const caption = document.createElement("span");
    caption.textContent = labelText;
    const output = document.createElement("output");
    output.textContent = value;
    field.append(caption, output);
    return field;
  }

  private createSelectField(
    labelText: string,
    values: readonly (string | { readonly value: string; readonly label: string })[],
    selected: string
  ): {
    readonly field: HTMLLabelElement;
    readonly select: HTMLSelectElement;
  } {
    const label = document.createElement("label");
    label.className = "mermaid-box-visual-editor-field";
    const caption = document.createElement("span");
    caption.textContent = labelText;
    const select = document.createElement("select");
    select.dataset.mermaidBoxBlockGesture = "true";
    for (const item of values) {
      const option = document.createElement("option");
      option.value = typeof item === "string" ? item : item.value;
      option.textContent = typeof item === "string" ? item : item.label;
      option.selected = option.value === selected;
      select.append(option);
    }
    label.append(caption, select);
    return { field: label, select };
  }

  private createPresetGroup(
    labelText: string,
    values: readonly {
      readonly value: string;
      readonly label: string;
      readonly glyph: string;
    }[],
    selected: string,
    onChange: (value: string) => void
  ): HTMLElement {
    const details = document.createElement("details");
    details.className = "mermaid-box-visual-editor-preset-dropdown";
    details.dataset.mermaidBoxBlockGesture = "true";
    const summary = document.createElement("summary");
    summary.className = "mermaid-box-visual-editor-preset-summary";
    summary.setAttribute("aria-label", labelText);
    const current = values.find((item) => item.value === selected) ?? values[0];
    const glyph = document.createElement("span");
    glyph.className = "mermaid-box-visual-editor-preset-summary-glyph";
    glyph.textContent = current?.glyph ?? "";
    const chevron = document.createElement("span");
    chevron.className = "mermaid-box-visual-editor-preset-chevron";
    chevron.textContent = "⌄";
    summary.append(glyph, chevron);
    const menu = document.createElement("div");
    menu.className = "mermaid-box-visual-editor-preset-menu";
    menu.setAttribute("role", "group");
    menu.setAttribute("aria-label", labelText);
    for (const item of values) {
      const button = this.createButton(
        "mermaid-box-visual-editor-preset-button",
        item.glyph,
        item.label
      );
      const active = item.value === selected;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
      button.addEventListener("click", () => {
        details.open = false;
        onChange(item.value);
      });
      menu.append(button);
    }
    details.append(summary, menu);
    return details;
  }

  private createPresetField(
    labelText: string,
    values: readonly {
      readonly value: string;
      readonly label: string;
      readonly glyph: string;
    }[],
    selected: string,
    onChange: (value: string) => void
  ): HTMLElement {
    const field = document.createElement("div");
    field.className = "mermaid-box-visual-editor-field";
    const caption = document.createElement("span");
    caption.textContent = labelText;
    field.append(
      caption,
      this.createPresetGroup(labelText, values, selected, onChange)
    );
    return field;
  }

  private strokeGlyph(stroke: FlowchartEdgeStroke): string {
    return stroke === "normal"
      ? "━━"
      : stroke === "dotted"
        ? "┄┄"
        : "━━━";
  }

  private markerGlyph(
    marker: FlowchartEdgeMarker,
    direction: "start" | "end"
  ): string {
    if (marker === "none") {
      return "—";
    }
    if (marker === "circle") {
      return direction === "start" ? "○—" : "—○";
    }
    if (marker === "cross") {
      return direction === "start" ? "×—" : "—×";
    }
    return direction === "start" ? "←" : "→";
  }

  private createHint(text: string): HTMLElement {
    const hint = document.createElement("p");
    hint.className = "mermaid-box-visual-editor-hint";
    hint.textContent = text;
    return hint;
  }
}

function createGridIcon(): SVGSVGElement {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.classList.add("mermaid-box-viewer-toolbar-icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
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

function createShapeGlyph(
  shape: FlowchartNodeShape | "group"
): SVGSVGElement {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.classList.add("mermaid-box-visual-editor-shape-glyph");
  svg.setAttribute("viewBox", "0 0 32 22");
  svg.setAttribute("aria-hidden", "true");
  svg.dataset.shape = shape;

  const add = (
    tag: string,
    attributes: Readonly<Record<string, string>>
  ): SVGElement => {
    const element = document.createElementNS(namespace, tag);
    for (const [name, value] of Object.entries(attributes)) {
      element.setAttribute(name, value);
    }
    if (!("fill" in attributes)) {
      element.setAttribute("fill", "none");
    }
    if (!("stroke" in attributes)) {
      element.setAttribute("stroke", "currentColor");
      element.setAttribute("stroke-width", "1.5");
      element.setAttribute("stroke-linecap", "round");
      element.setAttribute("stroke-linejoin", "round");
    }
    svg.append(element);
    return element;
  };

  if (shape === "group") {
    add("rect", {
      x: "3",
      y: "5",
      width: "26",
      height: "14",
      rx: "2",
      "stroke-dasharray": "3 2"
    });
    add("path", { d: "M7 5V3h8v2" });
    return svg;
  }

  if (
    [
      "rectangle",
      "rect",
      "fr-rect",
      "lin-rect",
      "div-rect",
      "notch-rect",
      "lin-doc",
      "notch-pent",
      "sl-rect",
      "st-rect",
      "bow-rect",
      "tag-rect",
      "odd"
    ].includes(shape)
  ) {
    add("rect", { x: "4", y: "4", width: "24", height: "14", rx: "1.5" });
    if (shape === "fr-rect" || shape === "lin-rect" || shape === "div-rect") {
      add("path", { d: "M9 4v14M23 4v14" });
    }
    if (shape === "div-rect") {
      add("path", { d: "M4 11h24" });
    }
    if (shape === "notch-rect" || shape === "notch-pent") {
      add("path", { d: "M23 4l5 4v10H4V4z" });
    }
    if (shape === "sl-rect") {
      add("path", { d: "M9 4h19l-5 14H4z" });
    }
    if (shape === "st-rect") {
      add("path", { d: "M8 4h20v10H12z" });
    }
    if (shape === "bow-rect") {
      add("path", { d: "M4 4h9l3 3 3-3h9v14h-9l-3-3-3 3H4z" });
    }
    if (shape === "tag-rect") {
      add("path", { d: "M4 4h20l4 4v10H4z" });
    }
    if (shape === "odd") {
      add("path", { d: "M4 4h20l4 4v10H8l-4-4z" });
    }
    return svg;
  }

  if (shape === "rounded" || shape === "stadium" || shape === "fr-circ") {
    add("rect", {
      x: "4",
      y: "4",
      width: "24",
      height: "14",
      rx: shape === "stadium" ? "7" : "4"
    });
    return svg;
  }

  if (
    [
      "circle",
      "sm-circ",
      "f-circ",
      "cross-circ",
      "double-circle",
      "dbl-circ"
    ].includes(shape)
  ) {
    add("circle", { cx: "16", cy: "11", r: "8" });
    if (shape === "double-circle" || shape === "dbl-circ") {
      add("circle", { cx: "16", cy: "11", r: "5" });
    }
    if (shape === "f-circ") {
      add("circle", { cx: "16", cy: "11", r: "5", fill: "currentColor" });
    }
    if (shape === "cross-circ") {
      add("path", { d: "M12 7l8 8M20 7l-8 8" });
    }
    return svg;
  }

  if (shape === "diamond" || shape === "diam") {
    add("path", { d: "M16 3l12 8-12 8L4 11z" });
    return svg;
  }

  if (shape === "hexagon" || shape === "hex") {
    add("path", { d: "M8 4h16l5 7-5 7H8l-5-7z" });
    return svg;
  }

  if (
    ["parallelogram-right", "lean-r", "parallelogram-left", "lean-l"].includes(
      shape
    )
  ) {
    add(
      "path",
      shape === "parallelogram-left" || shape === "lean-l"
        ? { d: "M8 4h22l-6 14H3z" }
        : { d: "M3 4h22l4 14H7z" }
    );
    return svg;
  }

  if (
    [
      "trapezoid",
      "trap-b",
      "trapezoid-inverted",
      "trap-t",
      "curv-trap"
    ].includes(shape)
  ) {
    add(
      "path",
      shape === "trapezoid-inverted" || shape === "trap-t"
        ? { d: "M3 4h26l-5 14H8z" }
        : shape === "curv-trap"
          ? { d: "M8 4h16c3 0 5 3 5 7s-2 7-5 7H8C5 18 3 15 3 11s2-7 5-7z" }
          : { d: "M8 4h16l5 14H3z" }
    );
    return svg;
  }

  if (
    ["cylinder", "cyl", "h-cyl", "lin-cyl", "datastore", "bucket"].includes(
      shape
    )
  ) {
    add("path", {
      d:
        shape === "datastore" || shape === "bucket"
          ? "M5 6h22l-3 13H8z"
          : "M5 6c0-2 22-2 22 0v10c0 2-22 2-22 0z"
    });
    add("path", {
      d:
        shape === "datastore" || shape === "bucket"
          ? "M7 10h18"
          : "M5 6c0 2 22 2 22 0"
    });
    return svg;
  }

  if (shape === "folder") {
    add("path", { d: "M3 6h11l3-3h12v15H3z" });
    return svg;
  }

  if (shape === "console" || shape === "browser" || shape === "win-pane") {
    add("rect", { x: "3", y: "4", width: "26", height: "14", rx: "1.5" });
    add("path", { d: "M3 8h26" });
    add("circle", { cx: "7", cy: "6", r: "0.7", fill: "currentColor" });
    add("circle", { cx: "10", cy: "6", r: "0.7", fill: "currentColor" });
    add("circle", { cx: "13", cy: "6", r: "0.7", fill: "currentColor" });
    return svg;
  }

  if (shape === "person") {
    add("circle", { cx: "16", cy: "6", r: "3" });
    add("path", { d: "M10 19v-3c0-3 12-3 12 0v3" });
    return svg;
  }

  if (shape === "bang" || shape === "bolt") {
    add("path", {
      d:
        shape === "bolt"
          ? "M18 2L8 12h6l-2 8 10-11h-6z"
          : "M16 2l2 8 8-4-5 8 8 4-9 1-1 4-3-7-8 4 5-7-7-4 8-1z"
    });
    return svg;
  }

  if (shape === "cloud") {
    add("path", {
      d: "M8 17h17c3 0 4-2 3-4-1-2-3-3-5-2 0-4-4-6-7-4-2 1-3 3-3 5-3-1-6 1-6 4 0 1 1 1 1 1z"
    });
    return svg;
  }

  if (shape === "text") {
    add("path", { d: "M5 7h22M5 11h18M5 15h22" });
    return svg;
  }

  if (shape === "fork") {
    add("path", { d: "M4 11h24", "stroke-width": "4" });
    return svg;
  }

  if (shape === "hourglass") {
    add("path", { d: "M5 3h22L18 11l9 8H5l9-8z" });
    return svg;
  }

  if (shape === "brace" || shape === "brace-r" || shape === "braces") {
    add("path", {
      d:
        shape === "brace"
          ? "M19 3c-5 0-4 4-7 8 3 4 2 8 7 8"
          : shape === "brace-r"
            ? "M13 3c5 0 4 4 7 8-3 4-2 8-7 8"
            : "M18 3c-4 0-3 4-6 8 3 4 2 8 6 8M14 3c4 0 3 4 6 8-3 4-2 8-6 8"
    });
    return svg;
  }

  if (shape === "doc" || shape === "docs" || shape === "tag-doc") {
    add("path", { d: "M6 3h20v16H6z" });
    add("path", { d: "M6 15c4 3 7-2 11 0s6 1 9-1" });
    if (shape === "docs") {
      add("path", { d: "M9 3v16" });
    }
    if (shape === "tag-doc") {
      add("path", { d: "M6 3h15l5 5v11" });
    }
    return svg;
  }

  if (shape === "delay") {
    add("path", { d: "M4 4h18c5 0 5 14 0 14H4z" });
    return svg;
  }

  if (shape === "tri" || shape === "flip-tri") {
    add(
      "path",
      shape === "tri"
        ? { d: "M16 3l12 16H4z" }
        : { d: "M4 3h24L16 19z" }
    );
    return svg;
  }

  if (shape === "flag") {
    add("path", { d: "M5 3h22l-4 5 4 5-4 5H5z" });
    return svg;
  }

  add("rect", { x: "4", y: "4", width: "24", height: "14", rx: "1.5" });
  return svg;
}

function bindingSelection(binding: SvgEntityBinding): VisualSelectionItem {
  if (binding.kind === "node") {
    return { kind: "node", id: binding.sourceEntityId.replace(/^node:/, "") };
  }
  if (binding.kind === "group") {
    return { kind: "group", id: binding.sourceEntityId.replace(/^group:/, "") };
  }
  return { kind: "edge", id: binding.sourceEntityId.replace(/^edge:/, "") };
}

function toRenderedContentBounds(
  bounds: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  },
  svg: SVGSVGElement,
  rendered: HTMLElement
): {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
} {
  const svgBounds = svg.getBoundingClientRect();
  const renderedWidth =
    rendered.offsetWidth ||
    rendered.clientWidth ||
    readCssPixelValue(rendered.style.width) ||
    svgBounds.width;
  const renderedHeight =
    rendered.offsetHeight ||
    rendered.clientHeight ||
    readCssPixelValue(rendered.style.height) ||
    svgBounds.height;
  const scaleX =
    svgBounds.width > 0 && renderedWidth > 0
      ? svgBounds.width / renderedWidth
      : 1;
  const scaleY =
    svgBounds.height > 0 && renderedHeight > 0
      ? svgBounds.height / renderedHeight
      : 1;
  return {
    x: (bounds.x - svgBounds.left) / scaleX,
    y: (bounds.y - svgBounds.top) / scaleY,
    width: bounds.width / scaleX,
    height: bounds.height / scaleY
  };
}

function readCssPixelValue(value: string): number | null {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function normalizeColorInput(value: string): string {
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    return `#${trimmed
      .slice(1)
      .split("")
      .map((character) => character + character)
      .join("")}`;
  }
  return "#ffffff";
}

function parseStrokeWidth(value: string | undefined): number {
  const parsed = Number.parseFloat(value ?? "");
  return Number.isFinite(parsed) ? Math.max(0.5, Math.min(12, parsed)) : 2;
}

function clampNumber(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function isTextEditingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(
      "input,textarea,select,[contenteditable='true']"
    ) !== null
  );
}

function edgeSelectionId(parsed: FlowchartParseResult, index: number): string {
  const edge = parsed.edges[index];
  if (!edge) {
    return `edge#${index + 1}`;
  }
  return `${edge.fromId}->${edge.toId}#${index + 1}`;
}

function findEdgeIndex(parsed: FlowchartParseResult, id: string): number {
  const normalized = id.replace(/^edge:/, "");
  const edgeIndex = parsed.edges.findIndex((edge, index) => {
    return `${edge.fromId}->${edge.toId}#${index + 1}` === normalized;
  });
  return edgeIndex;
}

function toggleSelectionItem(
  current: VisualSelection,
  incoming: VisualSelection
): VisualSelection {
  if (
    incoming === null ||
    incoming.kind === "graph" ||
    incoming.kind === "multi"
  ) {
    return incoming;
  }
  const items = selectionItems(current).filter((item) => item.kind !== "graph");
  const existingIndex = items.findIndex(
    (item) => item.kind === incoming.kind && item.id === incoming.id
  );
  if (existingIndex >= 0) {
    items.splice(existingIndex, 1);
  } else {
    items.push(incoming);
  }
  if (items.length === 0) {
    return null;
  }
  if (items.length === 1) {
    return items[0] ?? null;
  }
  return {
    kind: "multi",
    id: "multiple",
    items
  };
}

function selectionItems(
  selection: VisualSelection
): VisualSelectionItem[] {
  if (selection === null) {
    return [];
  }
  return selection.kind === "multi" ? [...selection.items] : [selection];
}

function selectionIsActive(
  current: VisualSelection,
  candidate: VisualSelectionItem
): boolean {
  return selectionItems(current).some(
    (item) => item.kind === candidate.kind && item.id === candidate.id
  );
}

function findSourceLineSelection(
  parsed: FlowchartParseResult,
  lineIndex: number
): VisualSelectionItem | null {
  const candidates = new Map<string, VisualSelectionItem>();
  for (const node of parsed.nodes) {
    const ranges = [
      ...node.declarations.map((declaration) => declaration.statementRange),
      ...node.references.map((reference) => reference.statementRange)
    ];
    if (ranges.some((range) => rangeContainsLine(range, lineIndex))) {
      candidates.set(`node:${node.id}`, { kind: "node", id: node.id });
    }
  }
  parsed.edges.forEach((edge, index) => {
    if (rangeContainsLine(edge.statementRange, lineIndex)) {
      const id = edgeSelectionId(parsed, index);
      candidates.set(`edge:${id}`, { kind: "edge", id });
    }
  });
  for (const group of parsed.subgraphs) {
    if (
      rangeContainsLine(group.headerRange, lineIndex) ||
      rangeContainsLine(group.endRange, lineIndex)
    ) {
      candidates.set(`group:${group.id}`, { kind: "group", id: group.id });
    }
  }
  return candidates.size === 1
    ? candidates.values().next().value ?? null
    : null;
}

function sourceLineIsSelected(
  parsed: FlowchartParseResult,
  selection: VisualSelection,
  lineIndex: number
): boolean {
  for (const item of selectionItems(selection)) {
    if (item.kind === "node") {
      const node = parsed.nodes.find((candidate) => candidate.id === item.id);
      const ranges = node
        ? [
            ...node.declarations.map(
              (declaration) => declaration.statementRange
            ),
            ...node.references.map((reference) => reference.statementRange)
          ]
        : [];
      if (ranges.some((range) => rangeContainsLine(range, lineIndex))) {
        return true;
      }
    } else if (item.kind === "edge") {
      const edgeIndex = findEdgeIndex(parsed, item.id);
      const edge = parsed.edges[edgeIndex];
      if (edge && rangeContainsLine(edge.statementRange, lineIndex)) {
        return true;
      }
    } else if (item.kind === "group") {
      const group = parsed.subgraphs.find(
        (candidate) => candidate.id === item.id
      );
      if (
        group &&
        (rangeContainsLine(group.headerRange, lineIndex) ||
          rangeContainsLine(group.endRange, lineIndex))
      ) {
        return true;
      }
    }
  }
  return false;
}

function rangeContainsLine(
  range: {
    readonly startLine?: number;
    readonly endLine?: number;
  },
  lineIndex: number
): boolean {
  const startLine = range.startLine ?? 0;
  const endLine = range.endLine ?? startLine;
  return lineIndex >= startLine && lineIndex <= endLine;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
