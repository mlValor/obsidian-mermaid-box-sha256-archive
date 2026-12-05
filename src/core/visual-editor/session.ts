import type {
  SourceModelError,
  SourceSnapshot
} from "../../types/editor";
import type { FlowchartParseResult } from "../../types/visual-operations";
import type {
  VisualEditorOperation,
  VisualEditorOperationRecord,
  VisualEditorSessionApplyResult,
  VisualEditorSessionError,
  VisualEditorSessionListener,
  VisualEditorSessionOptions,
  VisualEditorSessionState,
  VisualSelection
} from "../../types/visual-session";
import { applySourceEdits } from "./source-model";

export class VisualEditorSession {
  private readonly baseSnapshot: SourceSnapshot;
  private readonly parseSource: (source: string) => FlowchartParseResult;
  private readonly listeners = new Set<VisualEditorSessionListener>();
  private originalSource: string;
  private workingSource: string;
  private parseResult: FlowchartParseResult;
  private undoStack: VisualEditorOperationRecord[] = [];
  private redoStack: VisualEditorOperationRecord[] = [];
  private selection: VisualSelection = null;
  private destroyed = false;

  constructor(options: VisualEditorSessionOptions) {
    this.baseSnapshot = options.snapshot;
    this.parseSource = options.parseSource;
    this.originalSource = options.snapshot.text;
    this.workingSource = options.snapshot.text;
    this.parseResult = this.parseSource(this.workingSource);
  }

  get state(): VisualEditorSessionState {
    return this.createState();
  }

  get isDestroyed(): boolean {
    return this.destroyed;
  }

  applyOperation(operation: VisualEditorOperation): VisualEditorSessionApplyResult {
    if (this.destroyed) {
      return this.failure(
        "session_destroyed",
        "The visual editor session has been destroyed.",
        []
      );
    }
    if (this.parseResult.compatibility !== "full") {
      return this.failure(
        "diagram_not_editable",
        "The current diagram is not in the full editable compatibility tier.",
        []
      );
    }

    const editResult = applySourceEdits(
      this.snapshotForSource(this.workingSource),
      operation.edits,
      this.parseResult.protectedSpans
    );
    if (!editResult.ok) {
      return this.failure(
        "source_edit_failed",
        "The operation could not be applied as a valid source edit plan.",
        editResult.errors
      );
    }

    const nextSelection = operation.selectionAfter ?? this.selection;
    if (editResult.candidateSource === this.workingSource) {
      const selectionChanged = !sameSelection(this.selection, nextSelection);
      if (selectionChanged) {
        this.selection = nextSelection;
        this.notify();
      }
      return {
        ok: true,
        changed: false,
        operation: null,
        state: this.createState()
      };
    }

    let nextParseResult: FlowchartParseResult;
    try {
      nextParseResult = this.parseSource(editResult.candidateSource);
    } catch (error) {
      return this.failure(
        "candidate_parse_failed",
        error instanceof Error ? error.message : String(error),
        []
      );
    }

    const previousSelection = this.selection;
    const lastRecord = this.undoStack[this.undoStack.length - 1];
    const mergeKey = operation.mergeKey ?? null;
    const canMerge =
      mergeKey !== null &&
      lastRecord !== undefined &&
      lastRecord.mergeKey === mergeKey;
    const record: VisualEditorOperationRecord = canMerge
      ? {
          ...lastRecord,
          afterSource: editResult.candidateSource,
          selectionAfter: nextSelection,
          editCount: lastRecord.editCount + operation.edits.length
        }
      : {
          operationId: operation.operationId,
          label: operation.label,
          beforeSource: this.workingSource,
          afterSource: editResult.candidateSource,
          selectionBefore: previousSelection,
          selectionAfter: nextSelection,
          mergeKey,
          editCount: operation.edits.length
        };

    if (canMerge) {
      this.undoStack[this.undoStack.length - 1] = record;
    } else {
      this.undoStack.push(record);
    }
    this.redoStack = [];
    this.workingSource = editResult.candidateSource;
    this.parseResult = nextParseResult;
    this.selection = nextSelection;
    this.notify();
    return {
      ok: true,
      changed: true,
      operation: record,
      state: this.createState()
    };
  }

  setSelection(selection: VisualSelection): boolean {
    if (this.destroyed || sameSelection(this.selection, selection)) {
      return false;
    }
    this.selection = selection;
    this.notify();
    return true;
  }

  undo(): boolean {
    if (this.destroyed) {
      return false;
    }
    const record = this.undoStack.pop();
    if (!record) {
      return false;
    }
    this.redoStack.push(record);
    this.restoreSource(record.beforeSource, record.selectionBefore);
    this.notify();
    return true;
  }

  redo(): boolean {
    if (this.destroyed) {
      return false;
    }
    const record = this.redoStack.pop();
    if (!record) {
      return false;
    }
    this.undoStack.push(record);
    this.restoreSource(record.afterSource, record.selectionAfter);
    this.notify();
    return true;
  }

  markSaved(): boolean {
    if (this.destroyed) {
      return false;
    }
    this.originalSource = this.workingSource;
    this.undoStack = [];
    this.redoStack = [];
    this.notify();
    return true;
  }

  cancel(): void {
    this.destroy();
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.undoStack = [];
    this.redoStack = [];
    this.listeners.clear();
  }

  subscribe(listener: VisualEditorSessionListener): () => void {
    if (this.destroyed) {
      return () => undefined;
    }
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private restoreSource(source: string, selection: VisualSelection): void {
    this.workingSource = source;
    this.selection = selection;
    this.parseResult = this.parseSource(source);
  }

  private snapshotForSource(text: string): SourceSnapshot {
    const sourceTo = this.baseSnapshot.sourceFrom + text.length;
    const trailingBlockLength = Math.max(
      0,
      this.baseSnapshot.blockTo - this.baseSnapshot.sourceTo
    );
    return {
      ...this.baseSnapshot,
      text,
      sourceTo,
      blockTo: sourceTo + trailingBlockLength
    };
  }

  private createState(): VisualEditorSessionState {
    return {
      originalSource: this.originalSource,
      workingSource: this.workingSource,
      parseResult: this.parseResult,
      operations: [...this.undoStack],
      selection: this.selection,
      compatibility: this.parseResult.compatibility,
      isDirty: this.workingSource !== this.originalSource,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      isDestroyed: this.destroyed
    };
  }

  private notify(): void {
    if (this.destroyed) {
      return;
    }
    const state = this.createState();
    for (const listener of this.listeners) {
      listener(state);
    }
  }

  private failure(
    code: VisualEditorSessionError["code"],
    message: string,
    sourceErrors: readonly SourceModelError[]
  ): VisualEditorSessionApplyResult {
    return {
      ok: false,
      error: {
        code,
        message,
        sourceErrors
      },
      state: this.createState()
    };
  }
}

function sameSelection(
  left: VisualSelection,
  right: VisualSelection
): boolean {
  if (left === null || right === null) {
    return left === right;
  }
  if (left.kind === "multi" || right.kind === "multi") {
    if (left.kind !== "multi" || right.kind !== "multi") {
      return false;
    }
    if (left.items.length !== right.items.length) {
      return false;
    }
    return left.items.every(
      (item, index) =>
        item.kind === right.items[index]?.kind &&
        item.id === right.items[index]?.id
    );
  }
  return left.kind === right.kind && left.id === right.id;
}
