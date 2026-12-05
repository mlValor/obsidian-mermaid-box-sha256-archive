import type {
  SourceEdit,
  SourceModelError,
  SourceSnapshot
} from "./editor";
import type {
  DiagramCompatibility,
  FlowchartParseResult
} from "./visual-operations";

export type VisualSelectionItem =
  | {
      readonly kind: "graph";
      readonly id: "graph";
    }
  | {
      readonly kind: "node";
      readonly id: string;
    }
  | {
      readonly kind: "edge";
      readonly id: string;
    }
  | {
      readonly kind: "group";
      readonly id: string;
    };

export interface VisualMultiSelection {
  readonly kind: "multi";
  readonly id: "multiple";
  readonly items: readonly VisualSelectionItem[];
}

export type VisualSelection =
  | VisualSelectionItem
  | VisualMultiSelection
  | null;

export interface VisualEditorOperation {
  readonly operationId: string;
  readonly label: string;
  readonly edits: readonly SourceEdit[];
  readonly selectionAfter?: VisualSelection;
  readonly mergeKey?: string;
}

export interface VisualEditorOperationRecord {
  readonly operationId: string;
  readonly label: string;
  readonly beforeSource: string;
  readonly afterSource: string;
  readonly selectionBefore: VisualSelection;
  readonly selectionAfter: VisualSelection;
  readonly mergeKey: string | null;
  readonly editCount: number;
}

export interface VisualEditorSessionState {
  readonly originalSource: string;
  readonly workingSource: string;
  readonly parseResult: FlowchartParseResult;
  readonly operations: readonly VisualEditorOperationRecord[];
  readonly selection: VisualSelection;
  readonly compatibility: DiagramCompatibility;
  readonly isDirty: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly isDestroyed: boolean;
}

export type VisualEditorSessionErrorCode =
  | "session_destroyed"
  | "diagram_not_editable"
  | "source_edit_failed"
  | "candidate_parse_failed";

export interface VisualEditorSessionError {
  readonly code: VisualEditorSessionErrorCode;
  readonly message: string;
  readonly sourceErrors: readonly SourceModelError[];
}

export type VisualEditorSessionApplyResult =
  | {
      readonly ok: true;
      readonly changed: boolean;
      readonly operation: VisualEditorOperationRecord | null;
      readonly state: VisualEditorSessionState;
    }
  | {
      readonly ok: false;
      readonly error: VisualEditorSessionError;
      readonly state: VisualEditorSessionState;
    };

export type VisualEditorSessionListener = (
  state: VisualEditorSessionState
) => void;

export interface VisualEditorSessionOptions {
  readonly snapshot: SourceSnapshot;
  readonly parseSource: (source: string) => FlowchartParseResult;
}
