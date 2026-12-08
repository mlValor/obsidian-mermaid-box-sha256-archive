import type {
  SourceEdit,
  SourceRange
} from "../../../types/editor";
import type {
  FlowchartDirection,
  FlowchartCurve,
  FlowchartEdge,
  FlowchartEdgeMarker,
  FlowchartEdgeKind,
  FlowchartEdgeStroke,
  FlowchartLayout,
  FlowchartLegacyNodeShape,
  FlowchartNode,
  FlowchartNodeShape,
  FlowchartOperationFailure,
  FlowchartOperationResult,
  FlowchartParseResult,
  FlowchartSubgraph
} from "../../../types/visual-operations";
import {
  isLegacyFlowchartNodeShape
} from "./shapes";
import {
  planFlowchartCurveEdit,
  planFlowchartLayoutEdit
} from "./config";

const EDGE_TOKENS: Record<FlowchartEdgeKind, string> = {
  arrow: "-->",
  line: "---",
  "dotted-arrow": "-.->",
  "thick-arrow": "==>"
};

const SHAPE_TOKENS: Record<
  FlowchartLegacyNodeShape,
  { readonly open: string; readonly close: string }
> = {
  rectangle: { open: "[", close: "]" },
  rounded: { open: "(", close: ")" },
  stadium: { open: "([", close: "])" },
  subroutine: { open: "[[", close: "]]" },
  cylinder: { open: "[(", close: ")]" },
  circle: { open: "((", close: "))" },
  "double-circle": { open: "(((", close: ")))" },
  asymmetric: { open: ">", close: "]" },
  diamond: { open: "{", close: "}" },
  hexagon: { open: "{{", close: "}}" },
  "parallelogram-right": { open: "[/", close: "/]" },
  "parallelogram-left": { open: "[\\", close: "\\]" },
  trapezoid: { open: "[/", close: "\\]" },
  "trapezoid-inverted": { open: "[\\", close: "/]" }
};

const NODE_ID_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.]*$/;
const SUBGRAPH_ID_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

export function editFlowchartNodeLabel(
  parsed: FlowchartParseResult,
  nodeId: string,
  label: string,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  if (!isSafeLabel(label)) {
    return failure("invalid_label", "Node labels cannot contain line breaks or null characters.");
  }
  const node = parsed.nodes.find((item) => item.id === nodeId);
  if (!node) {
    return failure("node_not_found", `Node ${nodeId} was not found in the parsed flowchart.`);
  }
  if (node.declarations.length > 1) {
    return failure(
      "ambiguous_node_declaration",
      `Node ${nodeId} has multiple explicit declarations and cannot be edited safely.`
    );
  }

  const declaration = node.declarations[0];
  const edit = declaration
    ? createEdit(
        declaration.labelRange,
        quoteLabel(label),
        operationId
      )
    : createImplicitNodeDeclarationEdit(node, label, operationId);
  return {
    ok: true,
    edits: [edit],
    description: `Update node ${nodeId} label`
  };
}

export function changeFlowchartNodeShape(
  parsed: FlowchartParseResult,
  nodeId: string,
  shape: FlowchartNodeShape,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  const node = parsed.nodes.find((item) => item.id === nodeId);
  if (!node) {
    return failure("node_not_found", `Node ${nodeId} was not found in the parsed flowchart.`);
  }
  if (node.declarations.length > 1) {
    return failure(
      "ambiguous_node_declaration",
      `Node ${nodeId} has multiple explicit declarations and cannot be edited safely.`
    );
  }
  const declaration = node.declarations[0];
  if (declaration) {
    return {
      ok: true,
      edits: [
        createEdit(
          declaration.shapeRange,
          renderNodeShape(declaration.label, shape),
          operationId
        )
      ],
      description: `Change node ${nodeId} shape to ${shape}`
    };
  }
  const firstReference = node.references[0];
  if (!firstReference) {
    return failure("node_not_found", `Node ${nodeId} has no editable reference.`);
  }
  return {
    ok: true,
    edits: [
      createInsertion(
        firstReference.idRange.end,
        renderNodeShape(node.label, shape),
        operationId
      )
    ],
    description: `Add ${shape} shape to implicit node ${nodeId}`
  };
}

export function changeFlowchartDirection(
  parsed: FlowchartParseResult,
  direction: FlowchartDirection,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  if (!parsed.header) {
    return failure("diagram_not_editable", "The flowchart header is unavailable.");
  }
  return {
    ok: true,
    edits: [
      createEdit(parsed.header.directionRange, direction, operationId)
    ],
    description: `Change flowchart direction to ${direction}`
  };
}

export function editFlowchartEdgeLabel(
  parsed: FlowchartParseResult,
  edgeIndex: number,
  label: string,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  if (!isSafeLabel(label)) {
    return failure("invalid_label", "Edge labels cannot contain line breaks or null characters.");
  }
  const edge = parsed.edges[edgeIndex];
  if (!edge) {
    return failure("edge_not_found", `Edge index ${edgeIndex} was not found in the parsed flowchart.`);
  }

  if (!label) {
    if (!edge.labelRange) {
      return {
        ok: true,
        edits: [],
        description: `Clear edge ${edgeIndex} label`
      };
    }
    return {
      ok: true,
      edits: [
        createEdit(
          edge.connectorRange,
          EDGE_TOKENS[edge.kind],
          operationId
        )
      ],
      description: `Clear edge ${edgeIndex} label`
    };
  }

  if (edge.labelRange) {
    return {
      ok: true,
      edits: [
        createEdit(edge.labelRange, quoteLabel(label), operationId)
      ],
      description: `Update edge ${edgeIndex} label`
    };
  }

  return {
    ok: true,
    edits: [
      createInsertion(
        edge.connectorRange.end,
        `|${quoteLabel(label)}|`,
        operationId
      )
    ],
    description: `Add edge ${edgeIndex} label`
  };
}

export function changeFlowchartEdgeKind(
  parsed: FlowchartParseResult,
  edgeIndex: number,
  kind: FlowchartEdgeKind,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  const edge = parsed.edges[edgeIndex];
  if (!edge) {
    return failure("edge_not_found", `Edge index ${edgeIndex} was not found in the parsed flowchart.`);
  }
  if (edge.kind === kind && !edge.labelRange) {
    return {
      ok: true,
      edits: [],
      description: `Keep edge ${edgeIndex} connector`
    };
  }

  const replacement = edge.labelRange
    ? `${EDGE_TOKENS[kind]}|${quoteLabel(edge.label)}|`
    : EDGE_TOKENS[kind];
  return {
    ok: true,
    edits: [createEdit(edge.connectorRange, replacement, operationId)],
    description: `Change edge ${edgeIndex} connector to ${kind}`
  };
}

export function changeFlowchartEdgeStyle(
  parsed: FlowchartParseResult,
  edgeIndex: number,
  style: {
    readonly stroke: FlowchartEdgeStroke;
    readonly startMarker: FlowchartEdgeMarker;
    readonly endMarker: FlowchartEdgeMarker;
  },
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  const edge = parsed.edges[edgeIndex];
  if (!edge) {
    return failure("edge_not_found", `Edge index ${edgeIndex} was not found.`);
  }
  if (
    style.startMarker !== "none" &&
    style.startMarker !== style.endMarker
  ) {
    return failure(
      "invalid_connector",
      "Mermaid renders a start marker only when both endpoints use the same marker type."
    );
  }
  const connector = buildConnector(style);
  const replacement = edge.label
    ? `${connector}|${quoteLabel(edge.label)}|`
    : connector;
  return {
    ok: true,
    edits: [createEdit(edge.connectorRange, replacement, operationId)],
    description: `Change edge ${edgeIndex} connector style`
  };
}

export function changeFlowchartCurve(
  parsed: FlowchartParseResult,
  curve: FlowchartCurve | null,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  const plan = planFlowchartCurveEdit(parsed.source, curve);
  if (!plan) {
    return {
      ok: true,
      edits: [],
      description:
        curve === null
          ? "Keep the Mermaid default flowchart curve"
          : `Keep flowchart curve ${curve}`
    };
  }
  return {
    ok: true,
    edits: [createEdit(plan.range, plan.replacement, operationId)],
    description:
      curve === null
        ? "Remove the flowchart curve override"
        : `Change flowchart curve to ${curve}`
  };
}

export function changeFlowchartLayout(
  parsed: FlowchartParseResult,
  layout: FlowchartLayout | null,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  const plan = planFlowchartLayoutEdit(parsed.source, layout);
  if (!plan) {
    return {
      ok: true,
      edits: [],
      description:
        layout === null
          ? "Use Mermaid's default flowchart layout"
          : `Use the ${layout} flowchart layout`
    };
  }
  return {
    ok: true,
    edits: [createEdit(plan.range, plan.replacement, operationId)],
    description:
      layout === null
        ? "Remove the explicit flowchart layout"
        : `Change the flowchart layout to ${layout}`
  };
}

export function updateFlowchartEntityStyle(
  parsed: FlowchartParseResult,
  targetId: string,
  patch: Readonly<Record<string, string>>,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  if (
    !parsed.nodes.some((node) => node.id === targetId) &&
    !parsed.subgraphs.some((subgraph) => subgraph.id === targetId)
  ) {
    return failure("node_not_found", `Style target ${targetId} was not found.`);
  }
  if (!isSafeStylePatch(patch)) {
    return failure("invalid_style", "Style keys and values must be single-line CSS values.");
  }

  const existing = [...parsed.styles]
    .reverse()
    .find((style) => style.targetId === targetId);
  const properties = mergeStyleProperties(existing?.properties ?? {}, patch);
  if (existing) {
    return {
      ok: true,
      edits: [
        Object.keys(properties).length === 0
          ? deleteLineEdit(parsed.source, existing.statementRange, operationId)
          : createEdit(
              existing.statementRange,
              `style ${targetId} ${formatStyleProperties(properties)}`,
              operationId
            )
      ],
      description: `Update visual style for ${targetId}`
    };
  }

  if (Object.keys(properties).length === 0) {
    return {
      ok: true,
      edits: [],
      description: `Clear visual style for ${targetId}`
    };
  }
  const insertion = styleInsertionPoint(parsed);
  if (insertion === null) {
    return failure("unsafe_insertion_point", "No safe style insertion point was found.");
  }
  return {
    ok: true,
    edits: [
      createInsertion(
        insertion,
        `${detectEol(parsed.source)}style ${targetId} ${formatStyleProperties(properties)}`,
        operationId
      )
    ],
    description: `Add visual style for ${targetId}`
  };
}

export function updateFlowchartEdgeAppearance(
  parsed: FlowchartParseResult,
  edgeIndex: number,
  patch: Readonly<Record<string, string>>,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  if (!parsed.edges[edgeIndex]) {
    return failure("edge_not_found", `Edge index ${edgeIndex} was not found.`);
  }
  if (!isSafeStylePatch(patch)) {
    return failure("invalid_style", "Style keys and values must be single-line CSS values.");
  }

  const exact = [...parsed.styles]
    .reverse()
    .find(
      (style) =>
        style.edgeIndexes.length === 1 &&
        style.edgeIndexes[0] === edgeIndex
    );
  const inherited = [...parsed.styles]
    .reverse()
    .find(
      (style) => style.isDefault || style.edgeIndexes.includes(edgeIndex)
    );
  const properties = mergeStyleProperties(
    exact?.properties ?? inherited?.properties ?? {},
    patch
  );
  if (exact) {
    return {
      ok: true,
      edits: [
        Object.keys(properties).length === 0
          ? deleteLineEdit(parsed.source, exact.statementRange, operationId)
          : createEdit(
              exact.statementRange,
              `linkStyle ${edgeIndex} ${formatStyleProperties(properties)}`,
              operationId
            )
      ],
      description: `Update visual style for edge ${edgeIndex}`
    };
  }

  if (Object.keys(properties).length === 0) {
    return {
      ok: true,
      edits: [],
      description: `Clear visual style for edge ${edgeIndex}`
    };
  }
  const insertion = styleInsertionPoint(parsed);
  if (insertion === null) {
    return failure("unsafe_insertion_point", "No safe style insertion point was found.");
  }
  return {
    ok: true,
    edits: [
      createInsertion(
        insertion,
        `${detectEol(parsed.source)}linkStyle ${edgeIndex} ${formatStyleProperties(properties)}`,
        operationId
      )
    ],
    description: `Add visual style for edge ${edgeIndex}`
  };
}

export function reverseFlowchartEdge(
  parsed: FlowchartParseResult,
  edgeIndex: number,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  const edge = parsed.edges[edgeIndex];
  if (!edge) {
    return failure("edge_not_found", `Edge index ${edgeIndex} was not found.`);
  }
  const connector = buildConnector({
    stroke: edge.stroke,
    startMarker: edge.startMarker,
    endMarker: edge.endMarker
  });
  const replacement = edge.label
    ? `${connector}|${quoteLabel(edge.label)}|`
    : connector;
  const fromNode = parsed.nodes.find((node) => node.id === edge.fromId);
  const toNode = parsed.nodes.find((node) => node.id === edge.toId);
  const fromExpression = findEdgeEndpointExpression(edge, edge.fromRange, fromNode);
  const toExpression = findEdgeEndpointExpression(edge, edge.toRange, toNode);
  if (edge.fromId === edge.toId) {
    return {
      ok: true,
      edits: [
        createEdit(edge.connectorRange, replacement, `${operationId}-connector`)
      ],
      description: `Reverse self-loop edge ${edge.fromId}`
    };
  }
  return {
    ok: true,
    edits: [
      createEdit(
        fromExpression,
        parsed.source.slice(toExpression.start, toExpression.end),
        `${operationId}-from`
      ),
      createEdit(
        toExpression,
        parsed.source.slice(fromExpression.start, fromExpression.end),
        `${operationId}-to`
      ),
      createEdit(edge.connectorRange, replacement, `${operationId}-connector`)
    ],
    description: `Reverse edge ${edge.fromId} -> ${edge.toId}`
  };
}

function findEdgeEndpointExpression(
  edge: FlowchartEdge,
  idRange: SourceRange,
  node: FlowchartNode | undefined
): SourceRange {
  const declaration = node?.declarations.find(
    (item) =>
      item.statementRange.start === edge.statementRange.start &&
      item.idRange.start === idRange.start
  );
  return declaration
    ? {
        ...idRange,
        end: declaration.shapeRange.end,
        endLine: declaration.shapeRange.endLine,
        endColumn: declaration.shapeRange.endColumn
      }
    : idRange;
}

export function buildConnector(style: {
  readonly stroke: FlowchartEdgeStroke;
  readonly startMarker: FlowchartEdgeMarker;
  readonly endMarker: FlowchartEdgeMarker;
}): string {
  const start =
    style.startMarker === "arrow"
      ? "<"
      : style.startMarker === "circle"
        ? "o"
        : style.startMarker === "cross"
          ? "x"
          : "";
  const body =
    style.stroke === "dotted" ? "-." : style.stroke === "thick" ? "==" : "--";
  const end =
    style.stroke === "dotted"
      ? style.endMarker === "arrow"
        ? "->"
        : style.endMarker === "circle"
          ? "-o"
          : style.endMarker === "cross"
            ? "-x"
            : "-"
      : style.endMarker === "arrow"
        ? ">"
        : style.endMarker === "circle"
          ? "o"
          : style.endMarker === "cross"
            ? "x"
            : style.stroke === "thick"
              ? "="
              : "-";
  return `${start}${body}${end}`;
}

export function deleteFlowchartEdge(
  parsed: FlowchartParseResult,
  edgeIndex: number,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  const edge = parsed.edges[edgeIndex];
  if (!edge) {
    return failure("edge_not_found", `Edge index ${edgeIndex} was not found in the parsed flowchart.`);
  }
  const edits =
    edge.chainSize <= 1
      ? [deleteLineEdit(parsed.source, edge.statementRange, operationId)]
      : [createChainEdgeDeleteEdit(parsed.source, edge, operationId)];
  return {
    ok: true,
    edits,
    description: `Delete edge ${edge.fromId} -> ${edge.toId}`,
    affectedEdgeCount: 1
  };
}

export function deleteFlowchartEntities(
  parsed: FlowchartParseResult,
  nodeIds: readonly string[],
  edgeIndexes: readonly number[],
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }

  const selectedNodeIds = new Set(nodeIds);
  for (const nodeId of selectedNodeIds) {
    if (!parsed.nodes.some((node) => node.id === nodeId)) {
      return failure("node_not_found", `Node ${nodeId} was not found.`);
    }
  }
  const selectedEdgeIndexes = new Set(edgeIndexes);
  for (const edgeIndex of selectedEdgeIndexes) {
    if (!parsed.edges[edgeIndex]) {
      return failure("edge_not_found", `Edge index ${edgeIndex} was not found.`);
    }
  }

  const statementRanges: SourceRange[] = [];
  const affectedEdges = new Set<number>();
  for (const nodeId of selectedNodeIds) {
    const node = parsed.nodes.find((item) => item.id === nodeId);
    if (!node) {
      continue;
    }
    statementRanges.push(
      ...node.declarations.map((declaration) => declaration.statementRange),
      ...node.references.map((reference) => reference.statementRange)
    );
    parsed.edges.forEach((edge, index) => {
      if (edge.fromId === nodeId || edge.toId === nodeId) {
        affectedEdges.add(index);
      }
    });
  }
  for (const edgeIndex of selectedEdgeIndexes) {
    affectedEdges.add(edgeIndex);
  }
  for (const edgeIndex of affectedEdges) {
    const edge = parsed.edges[edgeIndex];
    if (edge) {
      statementRanges.push(edge.statementRange);
    }
  }

  const uniqueRanges = deduplicateRanges(statementRanges);
  return {
    ok: true,
    edits: uniqueRanges.map((range) =>
      deleteLineEdit(parsed.source, range, operationId)
    ),
    description:
      `Delete ${selectedNodeIds.size} node(s) and ` +
      `${affectedEdges.size} edge(s)`,
    affectedNodeCount: selectedNodeIds.size,
    affectedEdgeCount: affectedEdges.size
  };
}

export function deleteFlowchartNode(
  parsed: FlowchartParseResult,
  nodeId: string,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  const node = parsed.nodes.find((item) => item.id === nodeId);
  if (!node) {
    return failure("node_not_found", `Node ${nodeId} was not found in the parsed flowchart.`);
  }

  const statementRanges: SourceRange[] = [
    ...node.declarations.map((declaration) => declaration.statementRange),
    ...node.references.map((reference) => reference.statementRange)
  ];
  const affectedEdges = parsed.edges.filter(
    (edge) => edge.fromId === nodeId || edge.toId === nodeId
  );
  for (const edge of affectedEdges) {
    statementRanges.push(edge.statementRange);
  }

  const uniqueRanges = deduplicateRanges(statementRanges);
  return {
    ok: true,
    edits: uniqueRanges.map((range) =>
      deleteLineEdit(parsed.source, range, operationId)
    ),
    description: `Delete node ${nodeId} and ${affectedEdges.length} connected edge(s)`,
    affectedNodeCount: 1,
    affectedEdgeCount: affectedEdges.length
  };
}

export function addFlowchartNode(
  parsed: FlowchartParseResult,
  input: {
    readonly label: string;
    readonly shape: FlowchartNodeShape;
    readonly nodeId?: string;
  },
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  if (!isSafeLabel(input.label)) {
    return failure("invalid_label", "Node labels cannot contain line breaks or null characters.");
  }
  const nodeId = input.nodeId ?? nextNodeId(parsed);
  if (!NODE_ID_PATTERN.test(nodeId)) {
    return failure(
      "invalid_node_id",
      "Node IDs must start with a letter, number, or underscore and contain only letters, numbers, underscores, or dots."
    );
  }
  if (parsed.nodes.some((node) => node.id === nodeId)) {
    return failure("duplicate_node_id", `Node ${nodeId} already exists.`);
  }
  const insertion = insertionPoint(parsed);
  if (insertion === null) {
    return failure("unsafe_insertion_point", "No safe insertion point was found after the last editable statement.");
  }
  return {
    ok: true,
    edits: [
      createInsertion(
        insertion,
        `${detectEol(parsed.source)}${renderNode(nodeId, input.label, input.shape)}`,
        operationId
      )
    ],
    description: `Add node ${nodeId}`,
    createdNodeId: nodeId
  };
}

export function addFlowchartEdge(
  parsed: FlowchartParseResult,
  input: {
    readonly fromId: string;
    readonly toId: string;
    readonly kind?: FlowchartEdgeKind;
    readonly stroke?: FlowchartEdgeStroke;
    readonly startMarker?: FlowchartEdgeMarker;
    readonly endMarker?: FlowchartEdgeMarker;
    readonly label?: string;
  },
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  if (!parsed.nodes.some((node) => node.id === input.fromId)) {
    return failure("node_not_found", `Source node ${input.fromId} was not found.`);
  }
  if (!parsed.nodes.some((node) => node.id === input.toId)) {
    return failure("node_not_found", `Target node ${input.toId} was not found.`);
  }
  const label = input.label ?? "";
  if (!isSafeLabel(label)) {
    return failure("invalid_label", "Edge labels cannot contain line breaks or null characters.");
  }
  const insertion = insertionPoint(parsed);
  if (insertion === null) {
    return failure("unsafe_insertion_point", "No safe insertion point was found after the last editable statement.");
  }
  const style = input.stroke
    ? {
        stroke: input.stroke,
        startMarker: input.startMarker ?? "none",
        endMarker: input.endMarker ?? "arrow"
      }
    : edgeStyleFromKind(input.kind ?? "arrow");
  if (
    style.startMarker !== "none" &&
    style.startMarker !== style.endMarker
  ) {
    return failure(
      "invalid_connector",
      "Mermaid renders a start marker only when both endpoints use the same marker type."
    );
  }
  const connector = `${buildConnector(style)}${label ? `|${quoteLabel(label)}|` : ""}`;
  return {
    ok: true,
    edits: [
      createInsertion(
        insertion,
        `${detectEol(parsed.source)}${input.fromId} ${connector} ${input.toId}`,
        operationId
      )
    ],
    description: `Add edge ${input.fromId} -> ${input.toId}`,
    createdEdgeIndex: parsed.edges.length
  };
}

export function createFlowchartSubgraph(
  parsed: FlowchartParseResult,
  input: {
    readonly title: string;
    readonly subgraphId?: string;
    readonly memberIds?: readonly string[];
  },
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  if (!isSafeLabel(input.title) || !input.title.trim()) {
    return failure("invalid_label", "Subgraph titles cannot be empty or contain line breaks.");
  }
  const subgraphId = input.subgraphId ?? nextSubgraphId(parsed);
  if (!SUBGRAPH_ID_PATTERN.test(subgraphId)) {
    return failure(
      "invalid_node_id",
      "Subgraph IDs must use letters, numbers, underscores, or dots."
    );
  }
  if (parsed.subgraphs.some((subgraph) => subgraph.id === subgraphId)) {
    return failure("duplicate_node_id", `Subgraph ${subgraphId} already exists.`);
  }
  const insertion = insertionPoint(parsed);
  if (insertion === null) {
    return failure("unsafe_insertion_point", "No safe subgraph insertion point was found.");
  }
  const eol = detectEol(parsed.source);
  const memberIds = Array.from(new Set(input.memberIds ?? []));
  const memberStatements: string[] = [];
  const memberEdits: SourceEdit[] = [];
  for (const nodeId of memberIds) {
    const node = parsed.nodes.find((item) => item.id === nodeId);
    if (!node) {
      return failure("node_not_found", `Node ${nodeId} was not found.`);
    }
    if (node.subgraphId !== null) {
      return failure(
        "unsafe_subgraph_edit",
        `Node ${nodeId} already belongs to subgraph ${node.subgraphId}.`
      );
    }
    const declaration = node.declarations[0];
    if (!declaration || node.declarations.length !== 1) {
      return failure(
        "unsafe_subgraph_edit",
        "Creating a populated group requires one standalone declaration per node."
      );
    }
    if (
      parsed.edges.some(
        (edge) =>
          edge.statementRange.start === declaration.statementRange.start &&
          edge.statementRange.end === declaration.statementRange.end
      )
    ) {
      return failure(
        "unsafe_subgraph_edit",
        "A node declared together with an edge cannot be moved into a new group safely."
      );
    }
    const statement = parsed.source.slice(
      findLineStart(parsed.source, declaration.statementRange.start),
      findLineEndIncludingEol(parsed.source, declaration.statementRange.end)
    );
    memberStatements.push(statement.replace(/(?:\r\n|\r|\n)$/, ""));
    memberEdits.push(
      deleteLineEdit(
        parsed.source,
        declaration.statementRange,
        `${operationId}-move-${nodeId}`
      )
    );
  }
  const groupLines = [
    `subgraph ${subgraphId}[${quoteLabel(input.title)}]`,
    ...memberStatements,
    "end"
  ];
  return {
    ok: true,
    edits: [
      ...memberEdits,
      createInsertion(
        insertion,
        `${eol}${groupLines.join(eol)}`,
        operationId
      )
    ],
    description:
      memberIds.length > 0
        ? `Create subgraph ${subgraphId} with ${memberIds.length} node(s)`
        : `Create subgraph ${subgraphId}`,
    createdSubgraphId: subgraphId
  };
}

export function renameFlowchartSubgraph(
  parsed: FlowchartParseResult,
  subgraphId: string,
  title: string,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  if (!isSafeLabel(title) || !title.trim()) {
    return failure("invalid_label", "Subgraph titles cannot be empty or contain line breaks.");
  }
  const subgraph = findSubgraph(parsed, subgraphId);
  if (!subgraph) {
    return failure("subgraph_not_found", `Subgraph ${subgraphId} was not found.`);
  }
  return {
    ok: true,
    edits: [
      createEdit(
        subgraph.headerRange,
        `subgraph ${subgraph.id}[${quoteLabel(title)}]`,
        operationId
      )
    ],
    description: `Rename subgraph ${subgraphId}`
  };
}

export function renameFlowchartNode(
  parsed: FlowchartParseResult,
  nodeId: string,
  nextId: string,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  if (!NODE_ID_PATTERN.test(nextId)) {
    return failure(
      "invalid_node_id",
      "Node IDs must start with a letter, number, or underscore and contain only letters, numbers, underscores, or dots."
    );
  }
  const node = parsed.nodes.find((item) => item.id === nodeId);
  if (!node) {
    return failure("node_not_found", `Node ${nodeId} was not found.`);
  }
  if (nodeId === nextId) {
    return {
      ok: true,
      edits: [],
      description: `Keep node ID ${nodeId}`
    };
  }
  if (
    parsed.nodes.some((item) => item.id === nextId) ||
    parsed.subgraphs.some((item) => item.id === nextId)
  ) {
    return failure("duplicate_node_id", `Node ID ${nextId} already exists.`);
  }

  const ranges: SourceRange[] = [
    ...node.declarations.map((declaration) => declaration.idRange),
    ...node.references.map((reference) => reference.idRange),
    ...parsed.classReferences
      .filter((reference) => reference.nodeId === nodeId)
      .map((reference) => reference.idRange),
    ...parsed.styles
      .filter((style) => style.targetId === nodeId && style.targetRange)
      .map((style) => style.targetRange as SourceRange)
  ];
  return {
    ok: true,
    edits: uniqueRanges(ranges).map((range, index) =>
      createEdit(range, nextId, `${operationId}-${index}`)
    ),
    description: `Rename node ${nodeId} to ${nextId}`
  };
}

export function renameFlowchartSubgraphId(
  parsed: FlowchartParseResult,
  subgraphId: string,
  nextId: string,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  if (!SUBGRAPH_ID_PATTERN.test(nextId)) {
    return failure(
      "invalid_node_id",
      "Subgraph IDs must use letters, numbers, underscores, or dots."
    );
  }
  const subgraph = findSubgraph(parsed, subgraphId);
  if (!subgraph) {
    return failure(
      "subgraph_not_found",
      `Subgraph ${subgraphId} was not found.`
    );
  }
  if (subgraphId === nextId) {
    return {
      ok: true,
      edits: [],
      description: `Keep subgraph ID ${subgraphId}`
    };
  }
  if (
    parsed.nodes.some((item) => item.id === nextId) ||
    parsed.subgraphs.some((item) => item.id === nextId)
  ) {
    return failure("duplicate_node_id", `Subgraph ID ${nextId} already exists.`);
  }

  const edits: SourceEdit[] = [];
  if (subgraph.idRange) {
    edits.push(createEdit(subgraph.idRange, nextId, `${operationId}-id`));
  } else {
    edits.push(
      createEdit(
        subgraph.headerRange,
        `subgraph ${nextId}[${quoteLabel(subgraph.title)}]`,
        `${operationId}-header`
      )
    );
  }
  for (const style of parsed.styles) {
    if (style.targetId === subgraphId && style.targetRange) {
      edits.push(
        createEdit(style.targetRange, nextId, `${operationId}-style-${edits.length}`)
      );
    }
  }
  return {
    ok: true,
    edits,
    description: `Rename subgraph ${subgraphId} to ${nextId}`
  };
}

export function changeFlowchartSubgraphDirection(
  parsed: FlowchartParseResult,
  subgraphId: string,
  direction: FlowchartDirection,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  const subgraph = findSubgraph(parsed, subgraphId);
  if (!subgraph) {
    return failure("subgraph_not_found", `Subgraph ${subgraphId} was not found.`);
  }
  const eol = detectEol(parsed.source);
  return {
    ok: true,
    edits: [
      subgraph.directionRange
        ? createEdit(subgraph.directionRange, direction, operationId)
        : createInsertion(
            findLineEndIncludingEol(parsed.source, subgraph.headerRange.end),
            `direction ${direction}${eol}`,
            operationId
          )
    ],
    description: `Change subgraph ${subgraphId} direction to ${direction}`
  };
}

export function deleteFlowchartSubgraph(
  parsed: FlowchartParseResult,
  subgraphId: string,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  const subgraph = findSubgraph(parsed, subgraphId);
  if (!subgraph) {
    return failure("subgraph_not_found", `Subgraph ${subgraphId} was not found.`);
  }
  return {
    ok: true,
    edits: [
      deleteLineEdit(parsed.source, subgraph.headerRange, `${operationId}-header`),
      deleteLineEdit(parsed.source, subgraph.endRange, `${operationId}-end`)
    ],
    description: `Remove subgraph ${subgraphId} while preserving its contents`
  };
}

export function addFlowchartNodeToSubgraph(
  parsed: FlowchartParseResult,
  subgraphId: string,
  nodeId: string,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  const subgraph = findSubgraph(parsed, subgraphId);
  if (!subgraph) {
    return failure("subgraph_not_found", `Subgraph ${subgraphId} was not found.`);
  }
  const node = parsed.nodes.find((item) => item.id === nodeId);
  if (!node) {
    return failure("node_not_found", `Node ${nodeId} was not found.`);
  }
  if (node.subgraphId === subgraphId) {
    return {
      ok: true,
      edits: [],
      description: `Node ${nodeId} is already in subgraph ${subgraphId}`
    };
  }
  if (node.subgraphId !== null) {
    return failure(
      "unsafe_subgraph_edit",
      `Node ${nodeId} already belongs to subgraph ${node.subgraphId}.`
    );
  }
  const declaration = node.declarations[0];
  if (!declaration || node.declarations.length !== 1) {
    return failure(
      "unsafe_subgraph_edit",
      "Adding a member requires one safe standalone node declaration."
    );
  }
  if (
    parsed.edges.some(
      (edge) =>
        edge.statementRange.start === declaration.statementRange.start &&
        edge.statementRange.end === declaration.statementRange.end
    )
  ) {
    return failure(
      "unsafe_subgraph_edit",
      "A node declared together with an edge cannot be moved between groups safely."
    );
  }
  const statement = parsed.source.slice(
    findLineStart(parsed.source, declaration.statementRange.start),
    findLineEndIncludingEol(parsed.source, declaration.statementRange.end)
  );
  const eol = detectEol(parsed.source);
  return {
    ok: true,
    edits: [
      deleteLineEdit(parsed.source, declaration.statementRange, `${operationId}-move`),
      createInsertion(
        subgraph.endRange.start,
        statement.endsWith("\n") || statement.endsWith("\r")
          ? statement
          : `${statement}${eol}`,
        `${operationId}-insert`
      )
    ],
    description: `Add node ${nodeId} to subgraph ${subgraphId}`
  };
}

export function moveFlowchartNodeToSubgraph(
  parsed: FlowchartParseResult,
  sourceSubgraphId: string,
  targetSubgraphId: string,
  nodeId: string,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  const source = findSubgraph(parsed, sourceSubgraphId);
  const target = findSubgraph(parsed, targetSubgraphId);
  if (!source || !target) {
    return failure(
      "subgraph_not_found",
      `Subgraph ${!source ? sourceSubgraphId : targetSubgraphId} was not found.`
    );
  }
  if (source.id === target.id) {
    return {
      ok: true,
      edits: [],
      description: `Node ${nodeId} is already in subgraph ${target.id}`
    };
  }
  const node = parsed.nodes.find((item) => item.id === nodeId);
  if (!node || node.subgraphId !== source.id) {
    return failure(
      "node_not_found",
      `Node ${nodeId} is not a member of ${source.id}.`
    );
  }
  const declaration = node.declarations.find(
    (item) =>
      item.statementRange.start >= source.contentRange.start &&
      item.statementRange.end <= source.contentRange.end
  );
  if (!declaration || node.declarations.length !== 1) {
    return failure(
      "unsafe_subgraph_edit",
      "Moving a member requires one standalone declaration inside the source group."
    );
  }
  const statement = parsed.source.slice(
    findLineStart(parsed.source, declaration.statementRange.start),
    findLineEndIncludingEol(parsed.source, declaration.statementRange.end)
  );
  return {
    ok: true,
    edits: [
      deleteLineEdit(
        parsed.source,
        declaration.statementRange,
        `${operationId}-remove`
      ),
      createInsertion(
        target.endRange.start,
        statement.endsWith("\n") || statement.endsWith("\r")
          ? statement
          : `${statement}${detectEol(parsed.source)}`,
        `${operationId}-insert`
      )
    ],
    description: `Move node ${nodeId} from ${source.id} to ${target.id}`
  };
}

export function removeFlowchartNodeFromSubgraph(
  parsed: FlowchartParseResult,
  subgraphId: string,
  nodeId: string,
  operationId?: string
): FlowchartOperationResult {
  const editableFailure = requireEditable(parsed);
  if (editableFailure) {
    return editableFailure;
  }
  const subgraph = findSubgraph(parsed, subgraphId);
  if (!subgraph) {
    return failure("subgraph_not_found", `Subgraph ${subgraphId} was not found.`);
  }
  const node = parsed.nodes.find((item) => item.id === nodeId);
  if (!node || node.subgraphId !== subgraphId) {
    return failure("node_not_found", `Node ${nodeId} is not a member of ${subgraphId}.`);
  }
  const declaration = node.declarations.find(
    (item) =>
      item.statementRange.start >= subgraph.contentRange.start &&
      item.statementRange.end <= subgraph.contentRange.end
  );
  if (!declaration || node.declarations.length !== 1) {
    return failure(
      "unsafe_subgraph_edit",
      "Removing a member requires one standalone declaration inside the group."
    );
  }
  const statement = parsed.source.slice(
    findLineStart(parsed.source, declaration.statementRange.start),
    findLineEndIncludingEol(parsed.source, declaration.statementRange.end)
  );
  const insertion = findLineEndIncludingEol(parsed.source, subgraph.endRange.end);
  return {
    ok: true,
    edits: [
      deleteLineEdit(parsed.source, declaration.statementRange, `${operationId}-move`),
      createInsertion(
        insertion,
        statement.endsWith("\n") || statement.endsWith("\r")
          ? statement
          : `${statement}${detectEol(parsed.source)}`,
        `${operationId}-insert`
      )
    ],
    description: `Remove node ${nodeId} from subgraph ${subgraphId}`
  };
}

function requireEditable(
  parsed: FlowchartParseResult
): FlowchartOperationFailure | null {
  if (parsed.compatibility === "full") {
    return null;
  }
  return failure(
    "diagram_not_editable",
    "Only a full flowchart whitelist match can be edited structurally."
  );
}

function createImplicitNodeDeclarationEdit(
  node: FlowchartNode,
  label: string,
  operationId?: string
): SourceEdit {
  const firstReference = node.references[0];
  if (!firstReference) {
    throw new Error(`Implicit node ${node.id} has no reference to decorate.`);
  }
  return createInsertion(
    firstReference.idRange.end,
    `[${quoteLabel(label)}]`,
    operationId
  );
}

function renderNode(
  nodeId: string,
  label: string,
  shape: FlowchartNodeShape
): string {
  return `${nodeId}${renderNodeShape(label, shape)}`;
}

function renderNodeShape(
  label: string,
  shape: FlowchartNodeShape
): string {
  const quoted = quoteLabel(label);
  if (!isLegacyFlowchartNodeShape(shape)) {
    return `@{ shape: ${shape}, label: ${quoted} }`;
  }
  const token = SHAPE_TOKENS[shape];
  return `${token.open}${quoted}${token.close}`;
}

function nextNodeId(parsed: FlowchartParseResult): string {
  const existing = new Set(parsed.nodes.map((node) => node.id));
  let index = 1;
  while (existing.has(`node${index}`)) {
    index += 1;
  }
  return `node${index}`;
}

function nextSubgraphId(parsed: FlowchartParseResult): string {
  const existing = new Set(parsed.subgraphs.map((subgraph) => subgraph.id));
  let index = 1;
  while (existing.has(`subgraph${index}`)) {
    index += 1;
  }
  return `subgraph${index}`;
}

function edgeStyleFromKind(kind: FlowchartEdgeKind): {
  readonly stroke: FlowchartEdgeStroke;
  readonly startMarker: FlowchartEdgeMarker;
  readonly endMarker: FlowchartEdgeMarker;
} {
  if (kind === "line") {
    return { stroke: "normal", startMarker: "none", endMarker: "none" };
  }
  if (kind === "dotted-arrow") {
    return { stroke: "dotted", startMarker: "none", endMarker: "arrow" };
  }
  if (kind === "thick-arrow") {
    return { stroke: "thick", startMarker: "none", endMarker: "arrow" };
  }
  return { stroke: "normal", startMarker: "none", endMarker: "arrow" };
}

function findSubgraph(
  parsed: FlowchartParseResult,
  subgraphId: string
): FlowchartSubgraph | null {
  return parsed.subgraphs.find((subgraph) => subgraph.id === subgraphId) ?? null;
}

function uniqueRanges(ranges: readonly SourceRange[]): SourceRange[] {
  const seen = new Set<string>();
  const result: SourceRange[] = [];
  for (const range of ranges) {
    const key = `${range.start}:${range.end}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(range);
  }
  return result.sort((left, right) => left.start - right.start);
}

function insertionPoint(parsed: FlowchartParseResult): number | null {
  const ranges: SourceRange[] = [];
  if (parsed.header) {
    ranges.push(parsed.header.range);
  }
  for (const edge of parsed.edges) {
    ranges.push(edge.statementRange);
  }
  for (const node of parsed.nodes) {
    for (const reference of node.references) {
      ranges.push(reference.statementRange);
    }
    for (const declaration of node.declarations) {
      ranges.push(declaration.statementRange);
    }
  }
  for (const subgraph of parsed.subgraphs) {
    ranges.push(subgraph.statementRange);
  }
  if (ranges.length === 0) {
    return null;
  }
  const lastEnd = Math.max(...ranges.map((range) => range.end));
  const point = findLineEnd(parsed.source, lastEnd);
  if (isInsideProtectedSpan(point, parsed)) {
    return null;
  }
  return point;
}

function styleInsertionPoint(parsed: FlowchartParseResult): number | null {
  const base = insertionPoint(parsed);
  if (base === null) {
    return null;
  }
  const styleEnd = parsed.styles.reduce(
    (end, style) => Math.max(end, style.statementRange.end),
    base
  );
  return findLineEnd(parsed.source, styleEnd);
}

function mergeStyleProperties(
  existing: Readonly<Record<string, string>>,
  patch: Readonly<Record<string, string>>
): Record<string, string> {
  const properties: Record<string, string> = { ...existing };
  for (const [key, value] of Object.entries(patch)) {
    const trimmed = value.trim();
    if (trimmed) {
      properties[key] = trimmed;
    } else {
      delete properties[key];
    }
  }
  return properties;
}

function formatStyleProperties(
  properties: Readonly<Record<string, string>>
): string {
  return Object.entries(properties)
    .map(([key, value]) => `${key}:${value}`)
    .join(",");
}

function isSafeStylePatch(
  patch: Readonly<Record<string, string>>
): boolean {
  return Object.entries(patch).every(
    ([key, value]) =>
      /^[A-Za-z-]+$/.test(key) &&
      !/[\r\n{}]/.test(value)
  );
}

function deleteLineEdit(
  source: string,
  statementRange: SourceRange,
  operationId?: string
): SourceEdit {
  const start = findLineStart(source, statementRange.start);
  const end = findLineEndIncludingEol(source, statementRange.end);
  return {
    range: { start, end },
    replacement: "",
    origin: "visual-editor",
    operationId
  };
}

function createChainEdgeDeleteEdit(
  source: string,
  edge: FlowchartEdge,
  operationId?: string
): SourceEdit {
  if (edge.chainIndex <= 0) {
    return createEdit(
      edge.statementRange,
      source.slice(edge.toExpressionRange.start, edge.statementRange.end),
      operationId
    );
  }
  if (edge.chainIndex >= edge.chainSize - 1) {
    return createEdit(
      edge.statementRange,
      source.slice(edge.statementRange.start, edge.fromExpressionRange.end),
      operationId
    );
  }

  const prefix = source.slice(
    edge.statementRange.start,
    edge.fromExpressionRange.end
  );
  const suffix = source.slice(
    edge.toExpressionRange.start,
    edge.statementRange.end
  );
  const lineStart = findLineStart(source, edge.statementRange.start);
  const indentation = source.slice(lineStart, edge.statementRange.start);
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  return createEdit(
    edge.statementRange,
    `${prefix}${eol}${indentation}${suffix}`,
    operationId
  );
}

function createEdit(
  range: SourceRange,
  replacement: string,
  operationId?: string
): SourceEdit {
  return {
    range: { start: range.start, end: range.end },
    replacement,
    origin: "visual-editor",
    operationId
  };
}

function createInsertion(
  offset: number,
  replacement: string,
  operationId?: string
): SourceEdit {
  return {
    range: { start: offset, end: offset },
    replacement,
    origin: "visual-editor",
    operationId
  };
}

function findLineStart(source: string, offset: number): number {
  let index = Math.min(Math.max(0, offset), source.length);
  while (index > 0 && !/[\r\n]/.test(source.charAt(index - 1))) {
    index -= 1;
  }
  return index;
}

function findLineEnd(source: string, offset: number): number {
  let index = Math.min(Math.max(0, offset), source.length);
  while (index < source.length && !/[\r\n]/.test(source.charAt(index))) {
    index += 1;
  }
  return index;
}

function findLineEndIncludingEol(source: string, offset: number): number {
  let index = findLineEnd(source, offset);
  const carriageReturn = String.fromCharCode(13);
  const lineFeed = String.fromCharCode(10);
  if (
    source.charAt(index) === carriageReturn &&
    source.charAt(index + 1) === lineFeed
  ) {
    return index + 2;
  }
  if (
    source.charAt(index) === carriageReturn ||
    source.charAt(index) === lineFeed
  ) {
    return index + 1;
  }
  return index;
}

function isInsideProtectedSpan(
  offset: number,
  parsed: FlowchartParseResult
): boolean {
  return parsed.protectedSpans.some(
    (span) => offset > span.range.start && offset < span.range.end
  );
}

function deduplicateRanges(ranges: readonly SourceRange[]): SourceRange[] {
  const seen = new Set<string>();
  const result: SourceRange[] = [];
  for (const range of ranges) {
    const key = `${range.start}:${range.end}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(range);
  }
  return result.sort((left, right) => left.start - right.start);
}

function detectEol(source: string): string {
  const match = /\r\n|\r|\n/.exec(source);
  return match?.[0] ?? "\n";
}

function isSafeLabel(label: string): boolean {
  return !/[\r\n\u0000]/.test(label);
}

function quoteLabel(label: string): string {
  return `"${label.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function failure(
  code: FlowchartOperationFailure["code"],
  message: string
): FlowchartOperationFailure {
  return { ok: false, code, message };
}
