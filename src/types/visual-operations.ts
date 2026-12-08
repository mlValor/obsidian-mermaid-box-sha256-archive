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
export type FlowchartLayout = "elk" | "dagre";
export type FlowchartLegacyNodeShape =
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
export type FlowchartGenericNodeShape =
  | "rect"
  | "rounded"
  | "stadium"
  | "fr-rect"
  | "cyl"
  | "datastore"
  | "folder"
  | "bucket"
  | "console"
  | "browser"
  | "person"
  | "circle"
  | "bang"
  | "cloud"
  | "diam"
  | "hex"
  | "lean-r"
  | "lean-l"
  | "trap-b"
  | "trap-t"
  | "dbl-circ"
  | "text"
  | "notch-rect"
  | "lin-rect"
  | "sm-circ"
  | "fr-circ"
  | "fork"
  | "hourglass"
  | "brace"
  | "brace-r"
  | "braces"
  | "bolt"
  | "doc"
  | "delay"
  | "h-cyl"
  | "lin-cyl"
  | "curv-trap"
  | "div-rect"
  | "tri"
  | "win-pane"
  | "f-circ"
  | "notch-pent"
  | "flip-tri"
  | "sl-rect"
  | "docs"
  | "st-rect"
  | "bow-rect"
  | "cross-circ"
  | "tag-doc"
  | "tag-rect"
  | "flag"
  | "odd"
  | "lin-doc";
export type FlowchartNodeShape =
  | FlowchartLegacyNodeShape
  | FlowchartGenericNodeShape;
export type FlowchartEdgeKind =
  | "arrow"
  | "line"
  | "dotted-arrow"
  | "thick-arrow";
export type FlowchartEdgeStroke = "normal" | "dotted" | "thick";
export type FlowchartEdgeMarker = "none" | "arrow" | "circle" | "cross";
export type FlowchartCurve =
  | "basis"
  | "bumpX"
  | "bumpY"
  | "cardinal"
  | "catmullRom"
  | "linear"
  | "monotoneX"
  | "monotoneY"
  | "natural"
  | "step"
  | "stepAfter"
  | "stepBefore"
  | "rounded";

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
  readonly fromExpressionRange: SourceRange;
  readonly toExpressionRange: SourceRange;
  readonly statementRange: SourceRange;
  readonly chainIndex: number;
  readonly chainSize: number;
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

export interface FlowchartStyleStatement {
  readonly targetId: string | null;
  readonly targetRange: SourceRange | null;
  readonly edgeIndexes: readonly number[];
  readonly isDefault: boolean;
  readonly properties: Readonly<Record<string, string>>;
  readonly statementRange: SourceRange;
  readonly propertyRange: SourceRange;
}

export interface FlowchartClassReference {
  readonly nodeId: string;
  readonly idRange: SourceRange;
  readonly statementRange: SourceRange;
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
  readonly styles: readonly FlowchartStyleStatement[];
  readonly classReferences: readonly FlowchartClassReference[];
  readonly trivia: readonly FlowchartTrivia[];
  readonly protectedSpans: readonly ProtectedSpan[];
  readonly flowchartCurve: FlowchartCurve | null;
  readonly flowchartLayout: string | null;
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
  | "invalid_style"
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
