import type { PluginStrings } from "../../core/i18n";
import type { MermaidBlockLocation, SourceSnapshot } from "../../types/editor";
import type {
  FlowchartDirection,
  FlowchartEdgeMarker,
  FlowchartEdgeStroke,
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
  changeFlowchartEdgeStyle,
  changeFlowchartNodeShape,
  changeFlowchartSubgraphDirection,
  createFlowchartSubgraph,
  deleteFlowchartEdge,
  deleteFlowchartEntities,
  deleteFlowchartNode,
  deleteFlowchartSubgraph,
  editFlowchartEdgeLabel,
  editFlowchartNodeLabel,
  removeFlowchartNodeFromSubgraph,
  renameFlowchartSubgraph,
  reverseFlowchartEdge
} from "../../core/visual-editor/flowchart/operations";
import { createSourceSnapshot } from "../../core/visual-editor/source-model";
import { VisualEditorSession } from "../../core/visual-editor/session";
import type { DiagramViewer } from "../viewer/diagram-viewer";
import {
  mapFlowchartSvgEntities,
  type SvgEntityBinding
} from "../mermaid/entity-map";

export interface VisualEditorWorkspaceOptions {
  readonly hostElement: HTMLElement;
  readonly titleElement: HTMLElement;
  readonly viewer: DiagramViewer;
  readonly source: string;
  readonly block: MermaidBlockLocation;
  readonly labels: PluginStrings;
  readonly renderSource: (source: string) => Promise<void>;
  readonly saveSource: (request: {
    readonly block: MermaidBlockLocation;
    readonly originalSource: string;
    readonly candidateSource: string;
    readonly isSessionDestroyed: () => boolean;
  }) => Promise<VisualEditorSaveResult>;
  readonly openSource: (source: string) => void;
  readonly copyText: (text: string) => Promise<boolean>;
  readonly onSourceChanged: (source: string) => void;
  readonly onSaved: (result: Extract<VisualEditorSaveResult, { ok: true }>) => void;
  readonly onRequestClose?: () => void;
}

const NODE_SHAPE_OPTIONS: readonly FlowchartNodeShape[] = [
  "rectangle",
  "rounded",
  "stadium",
  "subroutine",
  "cylinder",
  "circle",
  "double-circle",
  "asymmetric",
  "diamond",
  "hexagon",
  "parallelogram-right",
  "parallelogram-left",
  "trapezoid",
  "trapezoid-inverted"
];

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

/**
 * Pure-DOM Visual Mode editor. The host owns Mermaid rendering, note access
 * and save transactions through callbacks; this class only owns UI state and
 * source-patch commands.
 */
export class VisualEditorWorkspace {
  private readonly options: VisualEditorWorkspaceOptions;
  private readonly rootElement: HTMLElement;
  private readonly editButton: HTMLButtonElement;
  private readonly toolbarElement: HTMLElement;
  private readonly inspectorElement: HTMLElement;
  private readonly statusElement: HTMLElement;
  private readonly canvasPane: HTMLElement;
  private readonly sourcePanel: HTMLElement;
  private readonly sourceText: HTMLElement;
  private readonly sourceTitleElement: HTMLElement;
  private readonly copySourceButton: HTMLButtonElement;
  private readonly titleElement: HTMLElement;
  private session: VisualEditorSession | null = null;
  private currentSource: string;
  private block: MermaidBlockLocation;
  private selection: VisualSelection = null;
  private overlay: HTMLElement | null = null;
  private hitElements = new Map<HTMLElement, VisualSelectionItem>();
  private nodeHitElements = new Map<string, HTMLElement>();
  private mode: "view" | "edit" = "view";
  private saving = false;
  private sourceDrawerOpen = false;
  private largeDiagramMode = false;
  private edgeStrokePreset: FlowchartEdgeStroke = "normal";
  private edgeStartMarkerPreset: FlowchartEdgeMarker = "none";
  private edgeEndMarkerPreset: FlowchartEdgeMarker = "arrow";
  private inlineEditor: HTMLInputElement | null = null;
  private createMenu: HTMLElement | null = null;
  private createMenuCleanup: (() => void) | null = null;
  private connection:
    | {
        readonly pointerId: number;
        readonly sourceId: string;
        readonly startX: number;
        readonly startY: number;
        readonly line: HTMLElement;
      }
    | null = null;
  private frame: number | null = null;
  private disposed = false;
  private readonly resizeObserver: ResizeObserver | null;

  constructor(options: VisualEditorWorkspaceOptions) {
    this.options = options;
    this.currentSource = options.source;
    this.block = options.block;
    this.titleElement = options.titleElement;

    this.rootElement = document.createElement("div");
    this.rootElement.className = "mermaid-box-visual-editor-workspace";

    this.editButton = this.createButton(
      "mermaid-box-visual-editor-edit",
      "✎",
      options.labels.visualEditorEdit
    );
    this.editButton.classList.add("mermaid-box-visual-editor-edit-button");
    this.titleElement.append(this.editButton);

    this.toolbarElement = document.createElement("div");
    this.toolbarElement.className = "mermaid-box-visual-editor-toolbar";
    this.toolbarElement.setAttribute("role", "toolbar");
    this.toolbarElement.setAttribute("aria-label", options.labels.visualEditorInspector);
    this.toolbarElement.hidden = true;

    this.canvasPane = document.createElement("div");
    this.canvasPane.className = "mermaid-box-visual-editor-canvas";
    this.canvasPane.append(options.viewer.element);

    this.inspectorElement = document.createElement("aside");
    this.inspectorElement.className = "mermaid-box-visual-editor-inspector";
    this.inspectorElement.setAttribute("aria-label", options.labels.visualEditorInspector);
    this.inspectorElement.hidden = true;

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

    this.statusElement = document.createElement("div");
    this.statusElement.className = "mermaid-box-visual-editor-status";
    this.statusElement.setAttribute("role", "status");
    this.statusElement.setAttribute("aria-live", "polite");

    const body = document.createElement("div");
    body.className = "mermaid-box-visual-editor-body";
    body.append(this.canvasPane, this.inspectorElement);

    this.rootElement.append(
      this.toolbarElement,
      body,
      this.sourcePanel,
      this.statusElement
    );
    options.hostElement.replaceChildren(this.rootElement);
    options.viewer.setToolbarVisible(true);
    this.bindEvents();
    this.renderInspector();
    this.syncMode();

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

  enterEdit(): void {
    if (this.disposed || this.mode === "edit") {
      return;
    }
    const parsed = parseFlowchart(this.currentSource);
    if (parsed.compatibility !== "full") {
      this.showStatus(
        `${this.options.labels.visualEditorEditUnavailable}${this.formatReasons(parsed)}`,
        "error"
      );
      return;
    }
    if (
      parsed.nodes.length > MAX_EDITABLE_NODES ||
      parsed.edges.length > MAX_EDITABLE_EDGES
    ) {
      this.showStatus(this.options.labels.visualEditorEditLimitExceeded, "error");
      return;
    }
    this.largeDiagramMode =
      parsed.nodes.length > LARGE_DIAGRAM_NODES ||
      parsed.edges.length > LARGE_DIAGRAM_EDGES;
    const snapshot = this.createSnapshot(this.currentSource);
    this.session = new VisualEditorSession({
      snapshot,
      parseSource: parseFlowchart
    });
    this.mode = "edit";
    this.selection = null;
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

  requestExit(): void {
    if (this.disposed || this.mode !== "edit") {
      return;
    }
    if (this.saving) {
      this.showStatus(this.options.labels.visualEditorSave, "info");
      return;
    }
    void this.resolveDirtyChanges(() => this.discardSession());
  }

  requestHostClose(onAllowClose: () => void): boolean {
    if (this.saving) {
      this.showStatus(this.options.labels.visualEditorSave, "info");
      return true;
    }
    if (this.mode !== "edit" || !this.isDirty) {
      return false;
    }
    void this.resolveDirtyChanges(() => {
      this.discardSession(false);
      onAllowClose();
    });
    return true;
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
      this.options.onSourceChanged(result.source);
      this.options.onSaved(result);
      await this.options.renderSource(result.source);
      this.discardSession(false);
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
    this.cancelInlineEditor();
    this.closeCreateMenu();
    this.resizeObserver?.disconnect();
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
    this.session?.destroy();
    this.session = null;
    this.editButton.remove();
    this.overlay?.remove();
    this.overlay = null;
    this.rootElement.remove();
    this.options.hostElement.replaceChildren();
  }

  refreshLabels(labels: PluginStrings): void {
    this.editButton.textContent = "✎";
    this.editButton.setAttribute("aria-label", labels.visualEditorEdit);
    this.sourceTitleElement.textContent = labels.visualEditorSource;
    this.copySourceButton.setAttribute("aria-label", labels.visualEditorCopySource);
    this.toolbarElement.setAttribute("aria-label", labels.visualEditorInspector);
    this.inspectorElement.setAttribute("aria-label", labels.visualEditorInspector);
    this.syncToolbar();
    this.renderInspector();
  }

  private bindEvents(): void {
    this.editButton.addEventListener("click", () => {
      if (this.mode === "edit") {
        this.requestExit();
      } else {
        this.enterEdit();
      }
    });
    this.options.viewer.viewport.addEventListener(
      "pointermove",
      this.handleViewportPointerMove,
      true
    );
    this.options.viewer.viewport.addEventListener(
      "wheel",
      this.handleViewportWheel,
      { capture: true, passive: true }
    );
  }

  private syncMode(): void {
    const editing = this.mode === "edit";
    this.toolbarElement.hidden = !editing;
    this.inspectorElement.hidden = !editing;
    this.options.viewer.setToolbarVisible(!editing);
    this.rootElement.dataset.mode = this.mode;
    this.syncToolbar();
    this.syncSourcePanel();
  }

  private syncToolbar(): void {
    this.toolbarElement.replaceChildren();
    if (this.mode !== "edit") {
      return;
    }
    const createButton = this.createButton(
      "mermaid-box-visual-editor-toolbar-button",
      this.options.labels.visualEditorCreate,
      this.options.labels.visualEditorCreate
    );
    createButton.addEventListener("click", () => this.showCreateMenu(createButton));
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
      "</>",
      this.options.labels.visualEditorSource
    );
    sourceButton.classList.toggle("is-active", this.sourceDrawerOpen);
    sourceButton.setAttribute("aria-expanded", String(this.sourceDrawerOpen));
    sourceButton.addEventListener("click", () => this.toggleSourcePanel());
    const strokePreset = this.createToolbarSelect(
      this.options.labels.visualEditorStroke,
      STROKE_OPTIONS.map((value) => ({
        value,
        label: this.strokeLabel(value)
      })),
      this.edgeStrokePreset,
      (value) => {
        this.edgeStrokePreset = value as FlowchartEdgeStroke;
      }
    );
    const startMarkerPreset = this.createToolbarSelect(
      this.options.labels.visualEditorStartMarker,
      MARKER_OPTIONS.map((value) => ({
        value,
        label: this.markerLabel(value)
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
    const endMarkerPreset = this.createToolbarSelect(
      this.options.labels.visualEditorEndMarker,
      MARKER_OPTIONS.map((value) => ({
        value,
        label: this.markerLabel(value)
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
    const cancelButton = this.createButton(
      "mermaid-box-visual-editor-toolbar-button mermaid-box-visual-editor-cancel",
      this.options.labels.visualEditorCancel,
      this.options.labels.visualEditorCancel
    );
    cancelButton.disabled = this.saving;
    cancelButton.addEventListener("click", () => this.requestExit());
    const modeLabel = document.createElement("span");
    modeLabel.className = "mermaid-box-visual-editor-mode";
    modeLabel.textContent = this.isDirty
      ? this.options.labels.visualEditorDirty
      : this.options.labels.visualEditorEditing;
    this.toolbarElement.append(
      createButton,
      undoButton,
      redoButton,
      sourceButton,
      strokePreset,
      startMarkerPreset,
      endMarkerPreset,
      modeLabel,
      saveButton,
      cancelButton
    );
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
    this.inspectorElement.append(
      this.createHint(this.options.labels.visualEditorNoSelection),
      directionField.field
    );
    this.appendOpenSourceAction();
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
      NODE_SHAPE_OPTIONS.map((value) => ({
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
    const id = this.createReadonlyField(this.options.labels.visualEditorId, node.id);
    this.inspectorElement.append(labelField.field, shapeField.field, id);
    if (node.subgraphId) {
      const remove = this.createButton(
        "mermaid-box-visual-editor-danger",
        this.options.labels.visualEditorRemoveMember,
        this.options.labels.visualEditorRemoveMember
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
    const strokeField = this.createSelectField(
      this.options.labels.visualEditorStroke,
      STROKE_OPTIONS.map((value) => ({
        value,
        label: this.strokeLabel(value)
      })),
      edge.stroke
    );
    const startMarkerField = this.createSelectField(
      this.options.labels.visualEditorStartMarker,
      MARKER_OPTIONS.map((value) => ({
        value,
        label: this.markerLabel(value)
      })),
      edge.startMarker
    );
    const endMarkerField = this.createSelectField(
      this.options.labels.visualEditorEndMarker,
      MARKER_OPTIONS.map((value) => ({
        value,
        label: this.markerLabel(value)
      })),
      edge.endMarker
    );
    const applyStyle = (): void => {
      void this.applyOperation(
        changeFlowchartEdgeStyle(
          this.requireParsed(),
          edgeIndex,
          {
            stroke: strokeField.select.value as FlowchartEdgeStroke,
            startMarker: startMarkerField.select.value as FlowchartEdgeMarker,
            endMarker: endMarkerField.select.value as FlowchartEdgeMarker
          }
        ),
        { kind: "edge", id: edgeId }
      );
    };
    strokeField.select.addEventListener("change", applyStyle);
    startMarkerField.select.addEventListener("change", () => {
      if (startMarkerField.select.value !== "none") {
        endMarkerField.select.value = startMarkerField.select.value;
      }
      applyStyle();
    });
    endMarkerField.select.addEventListener("change", () => {
      if (startMarkerField.select.value !== "none") {
        startMarkerField.select.value = endMarkerField.select.value;
      }
      applyStyle();
    });
    this.inspectorElement.append(
      labelField.field,
      strokeField.field,
      startMarkerField.field,
      endMarkerField.field,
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
      this.options.labels.visualEditorDelete,
      this.options.labels.visualEditorDelete
    );
    remove.addEventListener("click", () => {
      void this.confirmDestructiveAction(
        this.options.labels.visualEditorDelete,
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
    this.appendOpenSourceAction();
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
    const directionField = this.createSelectField(
      this.options.labels.visualEditorDirection,
      ["TB", "TD", "BT", "LR", "RL"],
      group.direction ?? parsed.header?.direction ?? "TB"
    );
    directionField.select.addEventListener("change", () => {
      void this.applyOperation(
        changeFlowchartSubgraphDirection(
          this.requireParsed(),
          group.id,
          directionField.select.value as FlowchartDirection
        ),
        { kind: "group", id: group.id }
      );
    });
    const id = this.createReadonlyField(this.options.labels.visualEditorId, group.id);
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
        "−",
        this.options.labels.visualEditorRemoveMember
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
      directionField.field,
      id,
      members
    );
    const remove = this.createButton(
      "mermaid-box-visual-editor-danger",
      this.options.labels.visualEditorDelete,
      this.options.labels.visualEditorDelete
    );
    remove.addEventListener("click", () => {
      void this.confirmDestructiveAction(
        this.options.labels.visualEditorDelete,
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
    this.appendOpenSourceAction();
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
    this.appendOpenSourceAction();
  }

  private appendDeleteNodeAction(nodeId: string): void {
    const remove = this.createButton(
      "mermaid-box-visual-editor-danger",
      this.options.labels.visualEditorDelete,
      this.options.labels.visualEditorDelete
    );
    remove.addEventListener("click", () => {
      const parsed = this.requireParsed();
      const affectedEdges = parsed.edges.filter(
        (edge) => edge.fromId === nodeId || edge.toId === nodeId
      ).length;
      const message = this.options.labels.visualEditorDeletionImpact(1, affectedEdges);
      void this.confirmDestructiveAction(
        this.options.labels.visualEditorDelete,
        message
      ).then((confirmed) => {
        if (confirmed && !this.disposed) {
          void this.applyOperation(deleteFlowchartNode(parsed, nodeId));
        }
      });
    });
    this.inspectorElement.append(remove);
    this.appendOpenSourceAction();
  }

  private appendOpenSourceAction(): void {
    const button = this.createButton(
      "mermaid-box-visual-editor-source-button",
      this.options.labels.visualEditorOpenSource,
      this.options.labels.visualEditorOpenSource
    );
    button.addEventListener("click", () => this.openNativeSource());
    this.inspectorElement.append(button);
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
  }

  private toggleSourcePanel(): void {
    this.sourceDrawerOpen = !this.sourceDrawerOpen;
    this.syncSourcePanel();
    this.syncToolbar();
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

  private async resolveDirtyChanges(onProceed: () => void): Promise<void> {
    if (this.disposed) {
      return;
    }
    if (!this.isDirty) {
      onProceed();
      return;
    }
    const action = await this.showActionDialog(
      this.options.labels.visualEditorUnsavedTitle,
      this.options.labels.visualEditorUnsavedBody,
      [
        {
          value: "save",
          label: this.options.labels.visualEditorSave,
          primary: true
        },
        {
          value: "discard",
          label: this.options.labels.visualEditorDiscard,
          danger: true
        },
        {
          value: "continue",
          label: this.options.labels.visualEditorContinue
        }
      ],
      "continue"
    );
    if (this.disposed) {
      return;
    }
    if (action === "save") {
      const saved = await this.save();
      if (saved && !this.disposed) {
        onProceed();
      }
      return;
    }
    if (action === "discard") {
      this.discardSession(false);
      onProceed();
    }
  }

  private openNativeSource(): void {
    void this.resolveDirtyChanges(() => {
      const source = this.session?.state.workingSource ?? this.currentSource;
      this.options.openSource(source);
      this.discardSession(false);
      this.options.onRequestClose?.();
    });
  }

  private async deleteSelectedEntities(
    items: readonly VisualSelectionItem[]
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
    await this.applyOperation(operation, null);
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
    this.discardSession(false);
    this.showStatus(this.options.labels.visualEditorClean, "info");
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
    this.selection = this.session.state.selection;
    this.currentSource = this.session.state.workingSource;
    this.options.onSourceChanged(this.currentSource);
    await this.options.renderSource(this.currentSource);
    this.renderInspector();
    this.scheduleOverlayRefresh();
  }

  private async redo(): Promise<void> {
    if (!this.session?.redo()) {
      return;
    }
    this.selection = this.session.state.selection;
    this.currentSource = this.session.state.workingSource;
    this.options.onSourceChanged(this.currentSource);
    await this.options.renderSource(this.currentSource);
    this.renderInspector();
    this.scheduleOverlayRefresh();
  }

  private async applyOperation(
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

  private discardSession(showView = true): void {
    const wasDirty = this.isDirty;
    this.session?.destroy();
    this.session = null;
    this.selection = null;
    this.mode = "view";
    this.sourceDrawerOpen = false;
    this.clearOverlay();
    this.options.onSourceChanged(this.currentSource);
    this.syncMode();
    this.renderInspector();
    this.scheduleOverlayRefresh();
    if (showView) {
      this.showStatus(
        wasDirty
          ? this.options.labels.visualEditorDiscarded
          : this.options.labels.visualEditorClean,
        "info"
      );
    }
  }

  private refreshEntityMap(): void {
    this.clearOverlay();
    this.hitElements.clear();
    this.nodeHitElements.clear();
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
    const viewportRect = this.options.viewer.viewport.getBoundingClientRect();
    for (const binding of map.bindings) {
      if (binding.kind === "group") {
        this.createHitElement(overlay, binding, viewportRect, "group");
      }
    }
    for (const binding of map.bindings) {
      if (binding.kind === "edge") {
        this.createHitElement(overlay, binding, viewportRect, "edge");
      }
    }
    for (const binding of map.bindings) {
      if (binding.kind === "node") {
        const hit = this.createHitElement(overlay, binding, viewportRect, "node");
        this.nodeHitElements.set(binding.sourceEntityId, hit);
        if (!this.largeDiagramMode) {
          this.addConnectionAnchors(hit, binding);
        }
      }
    }
    this.options.viewer.viewport.append(overlay);
    this.overlay = overlay;
    this.applySelectionClasses();
  }

  private createHitElement(
    overlay: HTMLElement,
    binding: SvgEntityBinding,
    viewportRect: DOMRect,
    kind: "node" | "edge" | "group"
  ): HTMLElement {
    const hit = document.createElement("div");
    hit.setAttribute("role", "button");
    hit.tabIndex = 0;
    hit.className = `mermaid-box-visual-editor-hit mermaid-box-visual-editor-hit--${kind}`;
    const bounds = binding.getClientBounds();
    if (bounds) {
      hit.style.left = `${bounds.x - viewportRect.left}px`;
      hit.style.top = `${bounds.y - viewportRect.top}px`;
      hit.style.width = `${Math.max(12, bounds.width)}px`;
      hit.style.height = `${Math.max(12, bounds.height)}px`;
    }
    const selection = bindingSelection(binding);
    hit.setAttribute(
      "aria-label",
      this.selectionKindLabel(selection, this.requireParsed())
    );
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
    const viewportRect = this.options.viewer.viewport.getBoundingClientRect();
    const bounds = hit.getBoundingClientRect();
    const input = document.createElement("input");
    input.className = "mermaid-box-visual-editor-inline-label";
    input.value = currentLabel;
    input.dataset.mermaidBoxBlockGesture = "true";
    input.style.left = `${bounds.left - viewportRect.left}px`;
    input.style.top = `${bounds.top - viewportRect.top}px`;
    input.style.width = `${Math.max(90, bounds.width)}px`;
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
    const rect = this.options.viewer.viewport.getBoundingClientRect();
    const line = document.createElement("div");
    line.className = "mermaid-box-visual-editor-connection-preview";
    line.dataset.mermaidBoxBlockGesture = "true";
    line.style.left = `${event.clientX - rect.left}px`;
    line.style.top = `${event.clientY - rect.top}px`;
    line.style.width = "0px";
    overlay.append(line);
    this.connection = {
      pointerId: event.pointerId,
      sourceId,
      startX: event.clientX - rect.left,
      startY: event.clientY - rect.top,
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
    const rect = this.options.viewer.viewport.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const dx = x - this.connection.startX;
    const dy = y - this.connection.startY;
    const length = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx) * (180 / Math.PI);
    event.preventDefault();
    this.connection.line.style.width = `${length}px`;
    this.connection.line.style.transform = `rotate(${angle}deg)`;
    const target = this.findNodeAt(event.clientX, event.clientY);
    for (const [entityId, element] of this.nodeHitElements) {
      element.classList.toggle("is-connection-target", entityId === target);
    }
  };

  private readonly handleConnectionUp = (event: PointerEvent): void => {
    if (!this.connection || event.pointerId !== this.connection.pointerId) {
      return;
    }
    const sourceId = this.connection.sourceId;
    this.cancelConnection();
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
      { kind: "edge", id: edgeSelectionId(parsed, parsed.edges.length) }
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

  private showCreateMenu(anchor: HTMLElement): void {
    this.closeCreateMenu();
    const menu = document.createElement("div");
    menu.className = "mermaid-box-visual-editor-create-menu";
    menu.dataset.mermaidBoxBlockGesture = "true";
    const node = this.createButton(
      "mermaid-box-visual-editor-menu-item",
      this.options.labels.visualEditorCreateNode,
      this.options.labels.visualEditorCreateNode
    );
    node.addEventListener("click", () => {
      this.closeCreateMenu();
      this.openCreateNodeDialog();
    });
    const group = this.createButton(
      "mermaid-box-visual-editor-menu-item",
      this.options.labels.visualEditorCreateGroup,
      this.options.labels.visualEditorCreateGroup
    );
    group.addEventListener("click", () => {
      this.closeCreateMenu();
      this.openCreateGroupDialog();
    });
    const edge = this.createButton(
      "mermaid-box-visual-editor-menu-item",
      this.options.labels.visualEditorCreateEdge,
      this.options.labels.visualEditorCreateEdge
    );
    edge.addEventListener("click", () => {
      this.closeCreateMenu();
      this.openCreateEdgeDialog();
    });
    menu.append(node, group, edge);
    menu.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.closeCreateMenu();
        anchor.focus();
        return;
      }
      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp" ||
        event.key === "Home" ||
        event.key === "End"
      ) {
        event.preventDefault();
        const items = Array.from(
          menu.querySelectorAll<HTMLButtonElement>("button")
        );
        const currentIndex = items.indexOf(
          document.activeElement as HTMLButtonElement
        );
        const nextIndex =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? items.length - 1
              : event.key === "ArrowUp"
                ? (currentIndex - 1 + items.length) % items.length
                : (currentIndex + 1) % items.length;
        items[nextIndex]?.focus();
      }
    });
    anchor.parentElement?.append(menu);
    this.createMenu = menu;
    const closeOnOutsidePointer = (event: PointerEvent): void => {
      if (
        event.target instanceof Node &&
        !menu.contains(event.target) &&
        event.target !== anchor
      ) {
        this.closeCreateMenu();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer, true);
    this.createMenuCleanup = () => {
      document.removeEventListener(
        "pointerdown",
        closeOnOutsidePointer,
        true
      );
    };
    node.focus();
  }

  private closeCreateMenu(): void {
    this.createMenuCleanup?.();
    this.createMenuCleanup = null;
    this.createMenu?.remove();
    this.createMenu = null;
  }

  private openCreateNodeDialog(): void {
    const parsed = this.requireParsed();
    const label = document.createElement("input");
    label.type = "text";
    label.value = this.options.labels.visualEditorNode;
    const shapeField = this.createSelectField(
      this.options.labels.visualEditorShape,
      NODE_SHAPE_OPTIONS.map((value) => ({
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
    const strokeField = this.createSelectField(
      this.options.labels.visualEditorStroke,
      STROKE_OPTIONS.map((value) => ({
        value,
        label: this.strokeLabel(value)
      })),
      this.edgeStrokePreset
    );
    const startMarkerField = this.createSelectField(
      this.options.labels.visualEditorStartMarker,
      MARKER_OPTIONS.map((value) => ({
        value,
        label: this.markerLabel(value)
      })),
      this.edgeStartMarkerPreset
    );
    const endMarkerField = this.createSelectField(
      this.options.labels.visualEditorEndMarker,
      MARKER_OPTIONS.map((value) => ({
        value,
        label: this.markerLabel(value)
      })),
      this.edgeEndMarkerPreset
    );
    const labelField = this.createTextField(
      this.options.labels.visualEditorLabel,
      ""
    );
    startMarkerField.select.addEventListener("change", () => {
      if (startMarkerField.select.value !== "none") {
        endMarkerField.select.value = startMarkerField.select.value;
      }
    });
    endMarkerField.select.addEventListener("change", () => {
      if (startMarkerField.select.value !== "none") {
        startMarkerField.select.value = endMarkerField.select.value;
      }
    });
    const dialog = this.createDialog(
      this.options.labels.visualEditorAddEdgeTitle,
      [
        fromField.field,
        toField.field,
        labelField.field,
        strokeField.field,
        startMarkerField.field,
        endMarkerField.field
      ],
      () => {
        this.edgeStrokePreset =
          strokeField.select.value as FlowchartEdgeStroke;
        this.edgeStartMarkerPreset =
          startMarkerField.select.value as FlowchartEdgeMarker;
        this.edgeEndMarkerPreset =
          endMarkerField.select.value as FlowchartEdgeMarker;
        const operation = addFlowchartEdge(parsed, {
          fromId: fromField.select.value,
          toId: toField.select.value,
          label: labelField.input.value,
          stroke: strokeField.select.value as FlowchartEdgeStroke,
          startMarker: startMarkerField.select.value as FlowchartEdgeMarker,
          endMarker: endMarkerField.select.value as FlowchartEdgeMarker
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
      this.options.labels.visualEditorContinue,
      this.options.labels.visualEditorContinue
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
  }

  private readonly handleViewportPointerMove = (): void => {
    if (this.mode === "edit") {
      void this.scheduleOverlayRefresh();
    }
  };

  private readonly handleViewportWheel = (): void => {
    if (this.mode === "edit") {
      void this.scheduleOverlayRefresh();
    }
  };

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
    const labels: Record<FlowchartNodeShape, string> = {
      rectangle: this.options.labels.visualEditorShapeRectangle,
      rounded: this.options.labels.visualEditorShapeRounded,
      stadium: this.options.labels.visualEditorShapeStadium,
      subroutine: this.options.labels.visualEditorShapeSubroutine,
      cylinder: this.options.labels.visualEditorShapeCylinder,
      circle: this.options.labels.visualEditorShapeCircle,
      "double-circle": this.options.labels.visualEditorShapeDoubleCircle,
      asymmetric: this.options.labels.visualEditorShapeAsymmetric,
      diamond: this.options.labels.visualEditorShapeDiamond,
      hexagon: this.options.labels.visualEditorShapeHexagon,
      "parallelogram-right": this.options.labels.visualEditorShapeParallelogramRight,
      "parallelogram-left": this.options.labels.visualEditorShapeParallelogramLeft,
      trapezoid: this.options.labels.visualEditorShapeTrapezoid,
      "trapezoid-inverted": this.options.labels.visualEditorShapeTrapezoidInverted
    };
    return labels[shape];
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

  private createToolbarSelect(
    labelText: string,
    values: readonly { readonly value: string; readonly label: string }[],
    selected: string,
    onChange: (value: string) => void
  ): HTMLSelectElement {
    const select = document.createElement("select");
    select.className = "mermaid-box-visual-editor-preset-select";
    select.setAttribute("aria-label", labelText);
    select.dataset.mermaidBoxBlockGesture = "true";
    for (const item of values) {
      const option = document.createElement("option");
      option.value = item.value;
      option.textContent = item.label;
      option.selected = item.value === selected;
      select.append(option);
    }
    select.addEventListener("change", () => onChange(select.value));
    return select;
  }

  private createHint(text: string): HTMLElement {
    const hint = document.createElement("p");
    hint.className = "mermaid-box-visual-editor-hint";
    hint.textContent = text;
    return hint;
  }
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
