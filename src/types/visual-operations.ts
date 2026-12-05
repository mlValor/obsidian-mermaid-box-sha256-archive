import type { ProtectedSpan, SourceEdit, SourceRange } from "./editor";

export type DiagramCompatibility = "full" | "partial" | "preview" | "invalid";

export interface DiagramParseReason {
  readonly code: string;
  readonly message: string;
  readonly level: Exclude<DiagramCompatibility, "full">;
  readonly range?: SourceRange;
}

export type FlowchartKeyword = "flowchart" | "graph";
export type FlowchartDirection = "TB" | "TD" | "BT" | "LR" | "RL";
export type FlowchartNodeShape =
  | "rectangle"
  | "rounded"
  | "stadium"
  | "subroutine"
  | "cylinder"
  | "circle"
  | "double-circle"
  | "asymmetric"
  | "diamond"
  | "hexagon"
  | "parallelogram-right"
  | "parallelogram-left"
  | "trapezoid"
  | "trapezoid-inverted";
export type FlowchartEdgeKind =
  | "arrow"
  | "line"
  | "dotted-arrow"
  | "thick-arrow";
export type FlowchartEdgeStroke = "normal" | "dotted" | "thick";
export type FlowchartEdgeMarker = "none" | "arrow" | "circle" | "cross";

export interface FlowchartHeader {
  readonly keyword: FlowchartKeyword;
  readonly direction: FlowchartDirection;
  readonly range: SourceRange;
  readonly keywordRange: SourceRange;
  readonly directionRange: SourceRange;
}

export interface FlowchartNodeDeclaration {
  readonly label: string;
  readonly shape: FlowchartNodeShape;
  readonly idRange: SourceRange;
  readonly shapeRange: SourceRange;
  readonly labelRange: SourceRange;
  readonly statementRange: SourceRange;
}

export interface FlowchartNodeReference {
  readonly idRange: SourceRange;
  readonly statementRange: SourceRange;
}

export interface FlowchartNode {
  readonly id: string;
  readonly label: string;
  readonly shape: FlowchartNodeShape | null;
  readonly declarations: readonly FlowchartNodeDeclaration[];
  readonly references: readonly FlowchartNodeReference[];
  readonly subgraphId: string | null;
}

export interface FlowchartEdge {
  readonly fromId: string;
  readonly toId: string;
  readonly kind: FlowchartEdgeKind;
  readonly stroke: FlowchartEdgeStroke;
  readonly startMarker: FlowchartEdgeMarker;
  readonly endMarker: FlowchartEdgeMarker;
  readonly connectorText: string;
  readonly label: string;
  readonly labelRange: SourceRange | null;
  readonly connectorRange: SourceRange;
  readonly fromRange: SourceRange;
  readonly toRange: SourceRange;
  readonly statementRange: SourceRange;
}

export interface FlowchartSubgraph {
  readonly id: string;
  readonly title: string;
  readonly direction: FlowchartDirection | null;
  readonly keywordRange: SourceRange;
  readonly idRange: SourceRange | null;
  readonly titleRange: SourceRange | null;
  readonly directionRange: SourceRange | null;
  readonly headerRange: SourceRange;
  readonly contentRange: SourceRange;
  readonly statementRange: SourceRange;
  readonly endRange: SourceRange;
  readonly memberIds: readonly string[];
}

export type FlowchartTriviaKind = "comment" | "blank";

export interface FlowchartTrivia {
  readonly kind: FlowchartTriviaKind;
  readonly range: SourceRange;
  readonly text: string;
}

export interface FlowchartParseResult {
  readonly source: string;
  readonly compatibility: DiagramCompatibility;
  readonly reasons: readonly DiagramParseReason[];
  readonly header: FlowchartHeader | null;
  readonly nodes: readonly FlowchartNode[];
  readonly edges: readonly FlowchartEdge[];
  readonly subgraphs: readonly FlowchartSubgraph[];
  readonly trivia: readonly FlowchartTrivia[];
  readonly protectedSpans: readonly ProtectedSpan[];
}

export type FlowchartOperationErrorCode =
  | "diagram_not_editable"
  | "node_not_found"
  | "edge_not_found"
  | "ambiguous_node_declaration"
  | "invalid_label"
  | "invalid_node_id"
  | "duplicate_node_id"
  | "unsafe_insertion_point"
  | "invalid_connector"
  | "subgraph_not_found"
  | "unsafe_subgraph_edit";

export interface FlowchartOperationSuccess {
  readonly ok: true;
  readonly edits: readonly SourceEdit[];
  readonly description: string;
  readonly createdNodeId?: string;
  readonly createdEdgeIndex?: number;
  readonly createdSubgraphId?: string;
  readonly affectedNodeCount?: number;
  readonly affectedEdgeCount?: number;
}

export interface FlowchartOperationFailure {
  readonly ok: false;
  readonly code: FlowchartOperationErrorCode;
  readonly message: string;
}

export type FlowchartOperationResult =
  | FlowchartOperationSuccess
  | FlowchartOperationFailure;
