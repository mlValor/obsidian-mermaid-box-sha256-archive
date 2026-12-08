import type { ProtectedSpan, SourceRange } from "../../../types/editor";
import type {
  DiagramCompatibility,
  DiagramParseReason,
  FlowchartDirection,
  FlowchartEdge,
  FlowchartEdgeKind,
  FlowchartClassReference,
  FlowchartCurve,
  FlowchartHeader,
  FlowchartNode,
  FlowchartNodeDeclaration,
  FlowchartNodeReference,
  FlowchartNodeShape,
  FlowchartParseResult,
  FlowchartStyleStatement,
  FlowchartTrivia
} from "../../../types/visual-operations";
import { createProtectedSpan } from "../source-model";
import {
  readFlowchartCurve,
  readFlowchartLayout
} from "./config";
import {
  isFlowchartNodeShape
} from "./shapes";

const FLOWCHART_HEADER_PATTERN =
  /^(flowchart|graph)[ \t]+(TB|TD|BT|LR|RL)(?:[ \t]*;)?[ \t]*$/;
const FLOWCHART_PREFIX_PATTERN = /^(?:flowchart|graph)\b/;
const NON_FLOWCHART_HEADER_PATTERN =
  /^(?:sequenceDiagram|classDiagram(?:-v2)?|stateDiagram(?:-v2)?|erDiagram|journey|gantt|pie|quadrantChart|requirementDiagram|gitGraph|mindmap|timeline|zenuml|sankey-beta|xychart-beta|block-beta|packet-beta|architecture-beta|kanban|radar-beta|C4Context|C4Container|C4Component|C4Dynamic|C4Deployment|flowchart-elk)\b/;
const SUBGRAPH_PATTERN = /^subgraph(?:\s|$)/;
const END_PATTERN = /^end(?:[ \t]*;)?$/;
const NODE_ID_START_PATTERN = /[A-Za-z0-9_]/;
const NODE_ID_PART_PATTERN = /[A-Za-z0-9_.]/;
const WHITESPACE_PATTERN = /\s/;

interface ShapeDefinition {
  readonly open: string;
  readonly close: string;
  readonly shape: FlowchartNodeShape;
}

// Ordered longest-first so `[[`/`([` are not mistaken for `[`/`(`.
const SHAPE_DEFINITIONS: readonly ShapeDefinition[] = [
  { open: "[[", close: "]]", shape: "subroutine" },
  { open: "([", close: "])", shape: "stadium" },
  { open: "((", close: "))", shape: "circle" },
  { open: "(((", close: ")))", shape: "double-circle" },
  { open: "{{", close: "}}", shape: "hexagon" },
  { open: "[/", close: "/]", shape: "parallelogram-right" },
  { open: "[\\", close: "\\]", shape: "parallelogram-left" },
  { open: "[/", close: "\\]", shape: "trapezoid" },
  { open: "[\\", close: "/]", shape: "trapezoid-inverted" },
  { open: "[(", close: ")]", shape: "cylinder" },
  { open: ">", close: "]", shape: "asymmetric" },
  { open: "[", close: "]", shape: "rectangle" },
  { open: "(", close: ")", shape: "rounded" },
  { open: "{", close: "}", shape: "diamond" }
];

const CONNECTOR_STARTS: readonly {
  readonly prefix: string;
  readonly stroke: "normal" | "dotted" | "thick";
  readonly startMarker: "none" | "arrow" | "circle" | "cross";
}[] = [
  { prefix: "<--", stroke: "normal", startMarker: "arrow" },
  { prefix: "o--", stroke: "normal", startMarker: "circle" },
  { prefix: "x--", stroke: "normal", startMarker: "cross" },
  { prefix: "<==", stroke: "thick", startMarker: "arrow" },
  { prefix: "o==", stroke: "thick", startMarker: "circle" },
  { prefix: "x==", stroke: "thick", startMarker: "cross" },
  { prefix: "<-.", stroke: "dotted", startMarker: "arrow" },
  { prefix: "o-.", stroke: "dotted", startMarker: "circle" },
  { prefix: "x-.", stroke: "dotted", startMarker: "cross" },
  { prefix: "--", stroke: "normal", startMarker: "none" },
  { prefix: "==", stroke: "thick", startMarker: "none" },
  { prefix: "-.", stroke: "dotted", startMarker: "none" }
];

const UNSUPPORTED_STATEMENT_RULES: readonly {
  readonly pattern: RegExp;
  readonly code: string;
  readonly message: string;
}[] = [
  {
    pattern: /^(?:click|callback|call|href)\b/,
    code: "flowchart_interaction_not_supported",
    message: "Flowchart interaction statements are protected in 0.3."
  },
  {
    pattern: /^(?:accTitle|accDescr|direction|title)\b/,
    code: "flowchart_directive_not_supported",
    message: "Additional flowchart directives are protected in 0.3."
  }
];

const COMPATIBILITY_SEVERITY: Record<DiagramCompatibility, number> = {
  full: 0,
  preview: 1,
  partial: 2,
  invalid: 3
};

interface SourceLine {
  readonly start: number;
  readonly contentEnd: number;
}

interface RangeFactory {
  create(start: number, end: number): SourceRange;
}

interface MutableNode {
  readonly id: string;
  label: string;
  shape: FlowchartNodeShape | null;
  readonly declarations: FlowchartNodeDeclaration[];
  readonly references: FlowchartNodeReference[];
  subgraphId: string | null;
}

interface MutableSubgraph {
  id: string;
  title: string;
  direction: FlowchartDirection | null;
  keywordRange: SourceRange;
  idRange: SourceRange | null;
  titleRange: SourceRange | null;
  directionRange: SourceRange | null;
  headerRange: SourceRange;
  contentStart: number;
  contentEnd: number;
  statementStart: number;
  endRange: SourceRange | null;
  memberIds: string[];
}

interface ParsedNodeExpression {
  readonly id: string;
  readonly shape: FlowchartNodeShape | null;
  readonly label: string | null;
  readonly idRange: SourceRange;
  readonly shapeRange: SourceRange | null;
  readonly labelRange: SourceRange | null;
  readonly expressionRange: SourceRange;
  readonly nextIndex: number;
}

interface ConnectorParse {
  readonly kind: FlowchartEdgeKind;
  readonly stroke: "normal" | "dotted" | "thick";
  readonly startMarker: "none" | "arrow" | "circle" | "cross";
  readonly endMarker: "none" | "arrow" | "circle" | "cross";
  readonly connectorText: string;
  readonly label: string;
  readonly labelRange: SourceRange | null;
  readonly connectorRange: SourceRange;
  readonly nextIndex: number;
}

interface ParsedStatement {
  readonly nodes: readonly ParsedNodeExpression[];
  readonly connectors: readonly ConnectorParse[];
  readonly statementRange: SourceRange;
}

type NodeParseResult =
  | {
      readonly kind: "success";
      readonly node: ParsedNodeExpression;
    }
  | NodeParseFailure;

interface NodeParseFailure {
  readonly kind: "unsupported" | "invalid";
  readonly code: string;
  readonly message: string;
  readonly startIndex: number;
  readonly endIndex: number;
}

type ConnectorParseResult =
  | {
      readonly kind: "success";
      readonly connector: ConnectorParse;
    }
  | NodeParseFailure;

type StatementParseResult =
  | {
      readonly kind: "success";
      readonly statement: ParsedStatement;
    }
  | NodeParseFailure;

export function parseFlowchart(source: string): FlowchartParseResult {
  const ranges = createRangeFactory(source);
  const flowchartCurve = readFlowchartCurve(source);
  const flowchartLayout = readFlowchartLayout(source);
  const trivia: FlowchartTrivia[] = [];
  const reasons: DiagramParseReason[] = [];
  const protectedSpans: ProtectedSpan[] = [];
  const nodesById = new Map<string, MutableNode>();
  const edges: FlowchartEdge[] = [];
  const subgraphs: MutableSubgraph[] = [];
  const styles: FlowchartStyleStatement[] = [];
  const classReferences: FlowchartClassReference[] = [];
  let compatibility: DiagramCompatibility = "full";
  let header: FlowchartHeader | null = null;
  let activeSubgraph: MutableSubgraph | null = null;
  let nestedSubgraphDepth = 0;
  let frontmatterState: "available" | "inside" | "done" = "available";
  let stopped = false;

  for (const line of scanSourceLines(source)) {
    const trimmed = trimBounds(source, line.start, line.contentEnd);
    const raw = source.slice(trimmed.start, trimmed.end);

    if (trimmed.start === trimmed.end) {
      trivia.push({
        kind: "blank",
        range: ranges.create(line.start, line.contentEnd),
        text: source.slice(line.start, line.contentEnd)
      });
      continue;
    }

    if (raw.startsWith("%%")) {
      if (raw.startsWith("%%{")) {
        compatibility = raiseCompatibility(compatibility, "partial");
        reasons.push({
          code: "unsupported_directive",
          message: "Mermaid directives are protected and cannot be edited in 0.3.",
          level: "partial",
          range: ranges.create(trimmed.start, trimmed.end)
        });
      } else {
        trivia.push({
          kind: "comment",
          range: ranges.create(trimmed.start, trimmed.end),
          text: raw
        });
      }
      addProtectedSpan(
        protectedSpans,
        source,
        ranges.create(trimmed.start, trimmed.end),
        "Mermaid comment or directive"
      );
      continue;
    }

    if (!header && frontmatterState !== "done") {
      if (frontmatterState === "inside") {
        if (raw === "---") {
          frontmatterState = "done";
        }
        continue;
      }
      if (raw === "---") {
        frontmatterState = "inside";
        continue;
      }
      frontmatterState = "done";
    }

    if (!header) {
      const nonFlowchart = NON_FLOWCHART_HEADER_PATTERN.test(raw);
      if (nonFlowchart) {
        const reason: DiagramParseReason = {
          code: "non_flowchart_diagram",
          message:
            "This Mermaid diagram type is preview-only; 0.3 visual editing supports flowchart and graph.",
          level: "preview",
          range: ranges.create(trimmed.start, trimmed.end)
        };
        reasons.push(reason);
        addWholeSourceProtection(protectedSpans, source, ranges, reason.message);
        return createParseResult(
          source,
          "preview",
          reasons,
          null,
          nodesById,
          edges,
        subgraphs,
        styles,
          classReferences,
          trivia,
          protectedSpans,
          flowchartCurve,
          flowchartLayout
        );
      }

      const parsedHeader = parseHeader(raw, trimmed.start, ranges);
      if (parsedHeader.kind === "success") {
        header = parsedHeader.header;
        continue;
      }

      compatibility = "invalid";
      reasons.push({
        code:
          parsedHeader.kind === "invalid"
            ? "invalid_flowchart_header"
            : "missing_flowchart_header",
        message:
          parsedHeader.kind === "invalid"
            ? "The flowchart header must use a direction of TB, TD, BT, LR, or RL."
            : "A flowchart or graph header is required before editable statements.",
        level: "invalid",
        range: ranges.create(trimmed.start, trimmed.end)
      });
      addWholeSourceProtection(
        protectedSpans,
        source,
        ranges,
        "Invalid or missing flowchart header"
      );
      stopped = true;
      break;
    }

    if (activeSubgraph && nestedSubgraphDepth > 0) {
      if (SUBGRAPH_PATTERN.test(raw)) {
        nestedSubgraphDepth += 1;
      } else if (END_PATTERN.test(raw)) {
        nestedSubgraphDepth -= 1;
      }
      addProtectedSpan(
        protectedSpans,
        source,
        ranges.create(trimmed.start, trimmed.end),
        "Nested Mermaid subgraph block"
      );
      continue;
    }

    if (activeSubgraph && SUBGRAPH_PATTERN.test(raw)) {
      nestedSubgraphDepth = 1;
      compatibility = raiseCompatibility(compatibility, "partial");
      reasons.push({
        code: "nested_subgraph_not_supported",
        message: "Nested subgraphs are protected in 0.3.",
        level: "partial",
        range: ranges.create(trimmed.start, trimmed.end)
      });
      addProtectedSpan(
        protectedSpans,
        source,
        ranges.create(trimmed.start, trimmed.end),
        "Nested Mermaid subgraph block"
      );
      continue;
    }

    if (activeSubgraph && END_PATTERN.test(raw)) {
      activeSubgraph.contentEnd = line.start;
      activeSubgraph.endRange = ranges.create(trimmed.start, trimmed.end);
      subgraphs.push(activeSubgraph);
      activeSubgraph = null;
      continue;
    }

    if (!activeSubgraph && SUBGRAPH_PATTERN.test(raw)) {
      const parsedSubgraph = parseSubgraphHeader(
        raw,
        trimmed.start,
        line.contentEnd,
        ranges,
        subgraphs.length
      );
      if (!parsedSubgraph) {
        compatibility = "invalid";
        reasons.push({
          code: "invalid_subgraph_header",
          message: "The subgraph header could not be parsed safely.",
          level: "invalid",
          range: ranges.create(trimmed.start, trimmed.end)
        });
        stopped = true;
        break;
      }
      activeSubgraph = parsedSubgraph;
      continue;
    }

    if (END_PATTERN.test(raw)) {
      compatibility = "invalid";
      reasons.push({
        code: "unexpected_end",
        message: "An end statement appears without an opening subgraph.",
        level: "invalid",
        range: ranges.create(trimmed.start, trimmed.end)
      });
      stopped = true;
      break;
    }

    if (activeSubgraph) {
      const localDirection = parseSubgraphDirection(
        raw,
        trimmed.start,
        ranges
      );
      if (localDirection) {
        activeSubgraph.direction = localDirection.direction;
        activeSubgraph.directionRange = localDirection.range;
        continue;
      }
    }

    const parsedStyle = parseStyleStatement(
      raw,
      trimmed.start,
      ranges
    );
    if (parsedStyle.kind === "success") {
      styles.push(parsedStyle.style);
      continue;
    }
    if (parsedStyle.kind === "invalid") {
      compatibility = raiseCompatibility(compatibility, "partial");
      reasons.push({
        code: "invalid_style_statement",
        message: parsedStyle.message,
        level: "partial",
        range: ranges.create(trimmed.start, trimmed.end)
      });
      addProtectedSpan(
        protectedSpans,
        source,
        ranges.create(trimmed.start, trimmed.end),
        parsedStyle.message
      );
      continue;
    }

    if (/^(?:classDef|class)\b/.test(raw)) {
      const parsedClassReferences = parseClassReferences(
        raw,
        trimmed.start,
        ranges
      );
      if (parsedClassReferences) {
        classReferences.push(...parsedClassReferences);
        continue;
      }
      addProtectedSpan(
        protectedSpans,
        source,
        ranges.create(trimmed.start, trimmed.end),
        "Mermaid class declaration or application"
      );
      continue;
    }

    const unsupportedRule = findUnsupportedStatementRule(raw);
    if (unsupportedRule) {
      compatibility = raiseCompatibility(compatibility, "partial");
      reasons.push({
        code: unsupportedRule.code,
        message: unsupportedRule.message,
        level: "partial",
        range: ranges.create(trimmed.start, trimmed.end)
      });
      addProtectedSpan(
        protectedSpans,
        source,
        ranges.create(trimmed.start, trimmed.end),
        unsupportedRule.message
      );
      continue;
    }

    const attempted = parseStatement(
      source,
      ranges,
      ranges.create(trimmed.start, trimmed.end)
    );
    if (attempted.kind === "unsupported") {
      compatibility = raiseCompatibility(compatibility, "partial");
      reasons.push({
        code: attempted.code,
        message: attempted.message,
        level: "partial",
        range: ranges.create(trimmed.start, trimmed.end)
      });
      addProtectedSpan(
        protectedSpans,
        source,
        ranges.create(trimmed.start, trimmed.end),
        attempted.message
      );
      continue;
    }

    if (attempted.kind !== "success") {
      compatibility = "invalid";
      reasons.push({
        code: attempted.code,
        message: attempted.message,
        level: "invalid",
        range: ranges.create(trimmed.start, trimmed.end)
      });
      addProtectedSpan(
        protectedSpans,
        source,
        ranges.create(trimmed.start, trimmed.end),
        attempted.message
      );
      stopped = true;
      break;
    }

    const statement = attempted.statement;
    const subgraphId = activeSubgraph?.id ?? null;
    const duplicateNodes: ParsedNodeExpression[] = [];

    for (const node of statement.nodes) {
      const duplicateId = registerNode(
        node,
        statement.statementRange,
        nodesById,
        subgraphId
      );
      if (duplicateId) {
        duplicateNodes.push(node);
      }
      if (
        activeSubgraph &&
        !activeSubgraph.memberIds.includes(node.id)
      ) {
        activeSubgraph.memberIds.push(node.id);
      }
    }

    if (duplicateNodes.length > 0) {
      compatibility = raiseCompatibility(compatibility, "partial");
      for (const duplicate of duplicateNodes) {
        reasons.push({
          code: "duplicate_node_declaration",
          message: `Node ${duplicate.id} has more than one explicit declaration.`,
          level: "partial",
          range: duplicate.idRange
        });
      }
      addProtectedSpan(
        protectedSpans,
        source,
        statement.statementRange,
        "Duplicate explicit node declaration"
      );
    }

    for (const [index, connector] of statement.connectors.entries()) {
      const fromNode = statement.nodes[index];
      const toNode = statement.nodes[index + 1];
      if (!fromNode || !toNode) {
        continue;
      }
      edges.push({
        fromId: fromNode.id,
        toId: toNode.id,
        kind: connector.kind,
        stroke: connector.stroke,
        startMarker: connector.startMarker,
        endMarker: connector.endMarker,
        connectorText: connector.connectorText,
        label: connector.label,
        labelRange: connector.labelRange,
        connectorRange: connector.connectorRange,
        fromRange: fromNode.idRange,
        toRange: toNode.idRange,
        fromExpressionRange: fromNode.expressionRange,
        toExpressionRange: toNode.expressionRange,
        statementRange: statement.statementRange,
        chainIndex: index,
        chainSize: statement.connectors.length
      });
    }
  }

  if (!stopped && frontmatterState === "inside") {
    compatibility = "invalid";
    reasons.push({
      code: "unterminated_frontmatter",
      message: "The Mermaid YAML frontmatter is missing its closing delimiter.",
      level: "invalid"
    });
    addWholeSourceProtection(
      protectedSpans,
      source,
      ranges,
      "Unterminated Mermaid YAML frontmatter"
    );
    stopped = true;
  }

  if (!stopped && !header) {
    compatibility = "invalid";
    reasons.push({
      code: "missing_flowchart_header",
      message: "The Mermaid source does not contain a flowchart or graph header.",
      level: "invalid"
    });
    addWholeSourceProtection(
      protectedSpans,
      source,
      ranges,
      "Missing flowchart header"
    );
  }

  if (!stopped && activeSubgraph) {
    compatibility = "invalid";
    reasons.push({
      code: "unterminated_subgraph",
      message: "A subgraph block is missing its matching end statement.",
      level: "invalid"
    });
    activeSubgraph = null;
  }

  return createParseResult(
    source,
    compatibility,
    reasons,
    header,
    nodesById,
    edges,
    subgraphs,
    styles,
    classReferences,
    trivia,
    protectedSpans,
    flowchartCurve,
    flowchartLayout
  );
}

type HeaderParseResult =
  | {
      readonly kind: "success";
      readonly header: FlowchartHeader;
    }
  | {
      readonly kind: "invalid" | "not-flowchart";
    };

function parseHeader(
  raw: string,
  start: number,
  ranges: RangeFactory
): HeaderParseResult {
  const match = FLOWCHART_HEADER_PATTERN.exec(raw);
  if (!match) {
    return {
      kind: FLOWCHART_PREFIX_PATTERN.test(raw) ? "invalid" : "not-flowchart"
    };
  }

  const keyword = match[1] === "graph" ? "graph" : "flowchart";
  const direction = match[2] as FlowchartDirection;
  const directionIndex = raw.indexOf(direction, keyword.length);
  return {
    kind: "success",
    header: {
      keyword,
      direction,
      keywordRange: ranges.create(start, start + keyword.length),
      directionRange: ranges.create(
        start + directionIndex,
        start + directionIndex + direction.length
      ),
      range: ranges.create(start, start + directionIndex + direction.length)
    }
  };
}

function parseSubgraphHeader(
  raw: string,
  start: number,
  lineEnd: number,
  ranges: RangeFactory,
  index: number
): MutableSubgraph | null {
  const content = raw.slice("subgraph".length).trim();
  if (!content) {
    return null;
  }

  const contentStart = raw.indexOf(content, "subgraph".length);
  const explicitBracket = /^([A-Za-z0-9_.-]+)\s*\[(.*)\]$/.exec(content);
  const explicitSpaceBracket = /^([A-Za-z0-9_.-]+)\s+\[(.*)\]$/.exec(content);
  const firstToken = /^([A-Za-z0-9_.-]+)(?:\s+(.+))?$/.exec(content);

  let id: string;
  let title: string;
  let idStart = contentStart;
  let titleStart = contentStart;
  if (explicitBracket || explicitSpaceBracket) {
    const match = explicitBracket ?? explicitSpaceBracket;
    if (!match) {
      return null;
    }
    id = match[1];
    const rawTitle = match[2].trim();
    title = normalizeLabel(rawTitle);
    idStart = contentStart + content.indexOf(id);
    titleStart =
      contentStart + content.indexOf(rawTitle, idStart - contentStart + id.length);
  } else if (firstToken?.[2]) {
    id = firstToken[1];
    title = firstToken[2].trim();
    idStart = contentStart;
    titleStart = contentStart + content.indexOf(title, id.length);
  } else {
    id = `subgraph_${index + 1}`;
    title = content;
    titleStart = contentStart;
  }

  const idRange = title === content && id !== title
    ? null
    : ranges.create(start + idStart, start + idStart + id.length);
  const titleRange = ranges.create(
    start + titleStart,
    start + titleStart + title.length
  );
  return {
    id,
    title,
    direction: null,
    keywordRange: ranges.create(start, start + "subgraph".length),
    idRange,
    titleRange,
    directionRange: null,
    headerRange: ranges.create(start, start + raw.length),
    contentStart: lineEnd,
    contentEnd: lineEnd,
    statementStart: start,
    endRange: null,
    memberIds: []
  };
}

function parseSubgraphDirection(
  raw: string,
  start: number,
  ranges: RangeFactory
): {
  readonly direction: FlowchartDirection;
  readonly range: SourceRange;
} | null {
  const match = /^direction[ \t]+(TB|TD|BT|LR|RL)[ \t]*$/.exec(raw);
  if (!match) {
    return null;
  }
  const offset = raw.indexOf(match[1], "direction".length);
  return {
    direction: match[1] as FlowchartDirection,
    range: ranges.create(start + offset, start + offset + match[1].length)
  };
}

type StyleParseResult =
  | {
      readonly kind: "success";
      readonly style: FlowchartStyleStatement;
    }
  | {
      readonly kind: "none";
    }
  | {
      readonly kind: "invalid";
      readonly message: string;
    };

function parseStyleStatement(
  raw: string,
  start: number,
  ranges: RangeFactory
): StyleParseResult {
  const styleMatch = /^style[ \t]+([A-Za-z0-9_.-]+)[ \t]+(.+)$/.exec(raw);
  const linkStyleMatch =
    /^linkStyle[ \t]+(default|[0-9,\t ]+)[ \t]+(.+)$/.exec(raw);
  const match = styleMatch ?? linkStyleMatch;
  if (!match) {
    return { kind: "none" };
  }

  const propertiesText = match[2].trim();
  const properties = parseStyleProperties(propertiesText);
  if (!properties) {
    return {
      kind: "invalid",
      message: "A flowchart style statement must use key:value properties."
    };
  }

  const propertyOffset = raw.indexOf(propertiesText, match[1].length);
  const propertyRange = ranges.create(
    start + propertyOffset,
    start + propertyOffset + propertiesText.length
  );
  if (styleMatch) {
    return {
      kind: "success",
      style: {
        targetId: styleMatch[1],
        targetRange: ranges.create(
          start + raw.indexOf(styleMatch[1], "style".length),
          start + raw.indexOf(styleMatch[1], "style".length) + styleMatch[1].length
        ),
        edgeIndexes: [],
        isDefault: false,
        properties,
        statementRange: ranges.create(start, start + raw.length),
        propertyRange
      }
    };
  }

  const linkTarget = linkStyleMatch?.[1]?.trim() ?? "";
  const isDefault = linkTarget === "default";
  const edgeIndexes = isDefault
    ? []
    : linkTarget
        .split(",")
        .map((value) => Number.parseInt(value.trim(), 10))
        .filter((value) => Number.isInteger(value) && value >= 0);
  if (!isDefault && edgeIndexes.length === 0) {
    return {
      kind: "invalid",
      message: "A linkStyle statement must target at least one edge index."
    };
  }
  return {
    kind: "success",
    style: {
      targetId: null,
        targetRange: null,
      edgeIndexes: Array.from(new Set(edgeIndexes)),
        isDefault,
      properties,
      statementRange: ranges.create(start, start + raw.length),
      propertyRange
    }
  };
}

function parseClassReferences(
  raw: string,
  start: number,
  ranges: RangeFactory
): readonly FlowchartClassReference[] | null {
  const match =
    /^class[ \t]+([A-Za-z0-9_.,\t ]+)[ \t]+[A-Za-z0-9_-]+[ \t]*;?$/.exec(
      raw
    );
  if (!match) {
    return null;
  }

  const idsText = match[1]?.trim() ?? "";
  const idsStart = raw.indexOf(idsText, "class".length);
  if (!idsText || idsStart < 0) {
    return null;
  }

  const references: FlowchartClassReference[] = [];
  let cursor = 0;
  for (const rawId of idsText.split(",")) {
    const nodeId = rawId.trim();
    if (!/^[A-Za-z0-9_][A-Za-z0-9_.]*$/.test(nodeId)) {
      return null;
    }
    const localStart = idsText.indexOf(nodeId, cursor);
    if (localStart < 0) {
      return null;
    }
    const absoluteStart = start + idsStart + localStart;
    references.push({
      nodeId,
      idRange: ranges.create(absoluteStart, absoluteStart + nodeId.length),
      statementRange: ranges.create(start, start + raw.length)
    });
    cursor = localStart + nodeId.length;
  }
  return references;
}

function parseStyleProperties(
  text: string
): Record<string, string> | null {
  const properties: Record<string, string> = {};
  let segmentStart = 0;
  let quote = "";
  let escaped = false;
  for (let index = 0; index <= text.length; index += 1) {
    const character = text.charAt(index);
    if (index < text.length) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (character === "\\") {
        escaped = true;
        continue;
      }
      if (quote) {
        if (character === quote) {
          quote = "";
        }
        continue;
      }
      if (character === '"' || character === "'") {
        quote = character;
        continue;
      }
      if (character !== ",") {
        continue;
      }
    }
    const segment = text.slice(segmentStart, index).trim();
    segmentStart = index + 1;
    if (!segment) {
      continue;
    }
    const separator = segment.indexOf(":");
    if (separator <= 0 || separator >= segment.length - 1) {
      return null;
    }
    const key = segment.slice(0, separator).trim();
    const value = segment.slice(separator + 1).trim();
    if (!key || !value) {
      return null;
    }
    properties[key] = value;
  }
  return Object.keys(properties).length > 0 ? properties : null;
}

function parseStatement(
  source: string,
  ranges: RangeFactory,
  originalRange: SourceRange
): StatementParseResult {
  let contentStart = originalRange.start;
  let contentEnd = originalRange.end;
  while (
    contentStart < contentEnd &&
    WHITESPACE_PATTERN.test(source.charAt(contentStart))
  ) {
    contentStart += 1;
  }
  while (
    contentEnd > contentStart &&
    WHITESPACE_PATTERN.test(source.charAt(contentEnd - 1))
  ) {
    contentEnd -= 1;
  }
  if (source.charAt(contentEnd - 1) === ";") {
    contentEnd -= 1;
    while (
      contentEnd > contentStart &&
      WHITESPACE_PATTERN.test(source.charAt(contentEnd - 1))
    ) {
      contentEnd -= 1;
    }
  }

  if (contentStart === contentEnd) {
    return parseFailure(
      "invalid",
      "empty_statement",
      "An empty semicolon statement is not editable in 0.3.",
      0,
      0
    );
  }

  const text = source.slice(contentStart, contentEnd);
  const statementRange = ranges.create(contentStart, contentEnd);
  const fromResult = parseNodeExpression(text, 0, contentStart, ranges);
  if (fromResult.kind !== "success") {
    return fromResult;
  }

  const nodes: ParsedNodeExpression[] = [fromResult.node];
  const connectors: ConnectorParse[] = [];
  let index = skipWhitespace(text, fromResult.node.nextIndex);
  index = consumeClassSuffix(text, index);
  index = skipWhitespace(text, index);
  while (index < text.length) {
    const trailingKind = classifyTrailingToken(text, index);
    if (trailingKind) {
      return parseFailure(
        trailingKind.kind,
        trailingKind.code,
        trailingKind.message,
        index,
        text.length
      );
    }

    const connectorResult = parseConnector(text, index, contentStart, ranges);
    if (connectorResult.kind !== "success") {
      return connectorResult;
    }

    index = skipWhitespace(text, connectorResult.connector.nextIndex);
    if (index >= text.length) {
      return parseFailure(
        "invalid",
        "missing_edge_target",
        "The edge connector is missing a target node.",
        index,
        text.length
      );
    }

    const nextNode = parseNodeExpression(text, index, contentStart, ranges);
    if (nextNode.kind !== "success") {
      return nextNode;
    }

    connectors.push(connectorResult.connector);
    nodes.push(nextNode.node);
    index = skipWhitespace(text, nextNode.node.nextIndex);
    index = consumeClassSuffix(text, index);
    index = skipWhitespace(text, index);
  }

  return {
    kind: "success",
    statement: {
      nodes,
      connectors,
      statementRange
    }
  };
}

type LabelReadResult =
  | {
      readonly kind: "success";
      readonly label: string;
      readonly labelRange: SourceRange;
      readonly nextIndex: number;
    }
  | NodeParseFailure;

function parseNodeExpression(
  text: string,
  start: number,
  baseOffset: number,
  ranges: RangeFactory
): NodeParseResult {
  if (!NODE_ID_START_PATTERN.test(text.charAt(start))) {
    return parseFailure(
      "invalid",
      "invalid_node_id",
      "A node statement must begin with a supported node identifier.",
      start,
      Math.max(start + 1, text.length)
    );
  }

  let index = start + 1;
  while (index < text.length && NODE_ID_PART_PATTERN.test(text.charAt(index))) {
    index += 1;
  }

  const id = text.slice(start, index);
  const idRange = ranges.create(baseOffset + start, baseOffset + index);
  const remaining = text.slice(index);
  if (remaining.startsWith("@{") || remaining.startsWith("@")) {
    if (!remaining.startsWith("@{")) {
      return parseFailure(
        "unsupported",
        "node_shape_not_supported",
        "The metadata node syntax is incomplete.",
        index,
        text.length
      );
    }
    return parseMetadataNodeExpression(
      text,
      start,
      index,
      id,
      idRange,
      baseOffset,
      ranges
    );
  }
  if (remaining.startsWith("(-")) {
    return parseFailure(
      "unsupported",
      "node_shape_not_supported",
      "Mermaid 12.4 accepts ellipse syntax but cannot render it; the declaration is protected and read-only.",
      index,
      text.length
    );
  }

  const shapeCandidates = SHAPE_DEFINITIONS
    .slice()
    .sort((left, right) => right.open.length - left.open.length)
    .filter((candidate) => remaining.startsWith(candidate.open));
  const definition = shapeCandidates.find(
    (candidate) =>
      findTokenOutsideQuotes(
        text,
        index + candidate.open.length,
        candidate.close
      ) >= 0
  );

  if (!definition) {
    const unterminatedShape = shapeCandidates[0];
    if (unterminatedShape) {
      const labelResult = readDelimitedLabel(
        text,
        index + unterminatedShape.open.length,
        unterminatedShape.close,
        baseOffset,
        ranges
      );
      if (labelResult.kind !== "success") {
        return labelResult;
      }
      return {
        kind: "success",
        node: {
          id,
          shape: unterminatedShape.shape,
          label: labelResult.label,
          idRange,
          shapeRange: ranges.create(
            baseOffset + index,
            baseOffset + labelResult.nextIndex
          ),
          labelRange: labelResult.labelRange,
          expressionRange: ranges.create(
            baseOffset + start,
            baseOffset + labelResult.nextIndex
          ),
          nextIndex: labelResult.nextIndex
        }
      };
    }
    return {
      kind: "success",
      node: {
        id,
        shape: null,
        label: null,
        idRange,
        shapeRange: null,
        labelRange: null,
        expressionRange: ranges.create(baseOffset + start, baseOffset + index),
        nextIndex: index
      }
    };
  }

  const labelResult = readDelimitedLabel(
    text,
    index + definition.open.length,
    definition.close,
    baseOffset,
    ranges
  );
  if (labelResult.kind !== "success") {
    return labelResult;
  }

  return {
    kind: "success",
    node: {
      id,
    shape: definition.shape,
      label: labelResult.label,
      idRange,
      shapeRange: ranges.create(baseOffset + index, baseOffset + labelResult.nextIndex),
      labelRange: labelResult.labelRange,
      expressionRange: ranges.create(
        baseOffset + start,
        baseOffset + labelResult.nextIndex
      ),
      nextIndex: labelResult.nextIndex
    }
  };
}

function parseMetadataNodeExpression(
  text: string,
  start: number,
  metadataStart: number,
  id: string,
  idRange: SourceRange,
  baseOffset: number,
  ranges: RangeFactory
): NodeParseResult {
  const closeIndex = findMetadataClose(text, metadataStart);
  if (closeIndex < 0) {
    return parseFailure(
      "invalid",
      "unterminated_node_metadata",
      "A metadata-backed node is missing its closing brace.",
      metadataStart,
      text.length
    );
  }

  const bodyStart = metadataStart + 2;
  const body = text.slice(bodyStart, closeIndex);
  const shapeMatch =
    /(?:^|,)\s*shape\s*:\s*([A-Za-z0-9_-]+)/.exec(body);
  if (!shapeMatch || !isFlowchartNodeShape(shapeMatch[1])) {
    return parseFailure(
      "unsupported",
      "node_shape_not_supported",
      "The metadata-backed node uses an unsupported Mermaid shape.",
      metadataStart,
      closeIndex + 1
    );
  }

  const labelMatch =
    /(?:^|,)\s*label\s*:\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^,}]*)/.exec(
      body
    );
  if (!labelMatch) {
    return parseFailure(
      "unsupported",
      "node_label_not_supported",
      "Metadata-backed nodes require an explicit label for safe visual editing.",
      metadataStart,
      closeIndex + 1
    );
  }

  const rawLabel = labelMatch[1].trim();
  const labelOffset =
    bodyStart +
    labelMatch.index +
    labelMatch[0].lastIndexOf(labelMatch[1]);
  const label = normalizeLabel(rawLabel);
  return {
    kind: "success",
    node: {
      id,
      shape: shapeMatch[1],
      label,
      idRange,
      shapeRange: ranges.create(
        baseOffset + metadataStart,
        baseOffset + closeIndex + 1
      ),
      labelRange: ranges.create(
        baseOffset + labelOffset,
        baseOffset + labelOffset + labelMatch[1].length
      ),
      expressionRange: ranges.create(
        baseOffset + start,
        baseOffset + closeIndex + 1
      ),
      nextIndex: closeIndex + 1
    }
  };
}

function findMetadataClose(text: string, metadataStart: number): number {
  let depth = 0;
  let quote = "";
  let escaped = false;
  for (let index = metadataStart; index < text.length; index += 1) {
    const character = text.charAt(index);
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === "\\") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (character === quote) {
        quote = "";
      }
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === "{") {
      depth += 1;
      continue;
    }
    if (character === "}") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return -1;
}

function readDelimitedLabel(
  text: string,
  contentStart: number,
  closeToken: string,
  baseOffset: number,
  ranges: RangeFactory
): LabelReadResult {
  let index = contentStart;
  let quote = "";
  let escaped = false;

  while (index < text.length) {
    const character = text.charAt(index);
    if (!escaped && !quote && text.startsWith(closeToken, index)) {
      const labelBounds = trimBounds(text, contentStart, index);
      return {
        kind: "success",
        label: normalizeLabel(text.slice(labelBounds.start, labelBounds.end)),
        labelRange: ranges.create(
          baseOffset + labelBounds.start,
          baseOffset + labelBounds.end
        ),
        nextIndex: index + closeToken.length
      };
    }
    if (escaped) {
      escaped = false;
      index += 1;
      continue;
    }
    if (character === "\\") {
      escaped = true;
      index += 1;
      continue;
    }
    if (quote) {
      if (character === quote) {
        quote = "";
      }
      index += 1;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      index += 1;
      continue;
    }
    index += 1;
  }

  return parseFailure(
    "invalid",
    "unterminated_node_label",
    "A node label delimiter is missing its closing token.",
    Math.max(0, contentStart - 1),
    text.length
  );
}

function normalizeLabel(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length < 2) {
    return trimmed;
  }
  const first = trimmed.charAt(0);
  const last = trimmed.charAt(trimmed.length - 1);
  if ((first === '"' || first === "'") && first === last) {
    return trimmed
      .slice(1, -1)
      .replace(/\\(["'\\])/g, (_match, character: string) => character);
  }
  return trimmed;
}

function consumeClassSuffix(text: string, start: number): number {
  if (!text.startsWith(":::", start)) {
    return start;
  }
  let index = start + 3;
  while (index < text.length && /[A-Za-z0-9_-]/.test(text.charAt(index))) {
    index += 1;
  }
  return index;
}

function parseConnector(
  text: string,
  start: number,
  baseOffset: number,
  ranges: RangeFactory
): ConnectorParseResult {
  const definitions = CONNECTOR_STARTS
    .slice()
    .sort((left, right) => right.prefix.length - left.prefix.length);
  for (const definition of definitions) {
    if (!text.startsWith(definition.prefix, start)) {
      continue;
    }

    const prefixEnd = start + definition.prefix.length;
    const afterToken = skipWhitespace(text, prefixEnd);
    const immediateUnlabeled = readUnlabeledConnectorSuffix(
      text,
      afterToken,
      definition.stroke
    );
    if (text.charAt(afterToken) === "|") {
      const pipeLabel = readPipeLabel(text, afterToken, baseOffset, ranges);
      if (pipeLabel.kind !== "success") {
        return pipeLabel;
      }
      return {
        kind: "success",
        connector: {
          kind: edgeKind(definition.stroke, "arrow"),
          stroke: definition.stroke,
          startMarker: definition.startMarker,
          endMarker: "arrow",
          connectorText: text.slice(start, pipeLabel.nextIndex),
          label: pipeLabel.label,
          labelRange: pipeLabel.labelRange,
          connectorRange: ranges.create(
            baseOffset + start,
            baseOffset + pipeLabel.nextIndex
          ),
          nextIndex: pipeLabel.nextIndex
        }
      };
    }

    const labeled = immediateUnlabeled
      ? null
      : findLabeledConnectorSuffix(text, prefixEnd, definition.stroke);
    if (labeled) {
      const labelBounds = trimBounds(text, prefixEnd, labeled.start);
      return {
        kind: "success",
        connector: {
          kind: edgeKind(definition.stroke, labeled.marker),
          stroke: definition.stroke,
          startMarker: definition.startMarker,
          endMarker: labeled.marker,
          connectorText: text.slice(start, labeled.end),
          label: labelBounds.start === labelBounds.end
            ? ""
            : normalizeLabel(
                text.slice(labelBounds.start, labelBounds.end)
              ),
          labelRange: labelBounds.start === labelBounds.end
            ? null
            : ranges.create(
                baseOffset + labelBounds.start,
                baseOffset + labelBounds.end
              ),
          connectorRange: ranges.create(
            baseOffset + start,
            baseOffset + labeled.end
          ),
          nextIndex: labeled.end
        }
      };
    }

    const unlabeled = immediateUnlabeled;
    if (!unlabeled) {
      continue;
    }
    const pipeStart = skipWhitespace(text, unlabeled.end);
    const pipeLabel = text.charAt(pipeStart) === "|"
      ? readPipeLabel(text, pipeStart, baseOffset, ranges)
      : null;
    if (pipeLabel && pipeLabel.kind !== "success") {
      return pipeLabel;
    }
    const connectorEnd = pipeLabel?.nextIndex ?? unlabeled.end;
    return {
      kind: "success",
      connector: {
        kind: edgeKind(definition.stroke, unlabeled.marker),
        stroke: definition.stroke,
        startMarker: definition.startMarker,
        endMarker: unlabeled.marker,
        connectorText: text.slice(start, connectorEnd),
        label: pipeLabel?.label ?? "",
        labelRange: pipeLabel?.labelRange ?? null,
        connectorRange: ranges.create(baseOffset + start, baseOffset + connectorEnd),
        nextIndex: connectorEnd
      }
    };
  }

  const kind = isConnectorLikeToken(text, start) ? "unsupported" : "invalid";
  return parseFailure(
    kind,
    kind === "unsupported" ? "connector_not_supported" : "missing_edge_connector",
    kind === "unsupported"
      ? "This flowchart edge connector is outside the editable 0.3 whitelist."
      : "The source between two node expressions is not a supported edge connector.",
    start,
    text.length
  );
}

function findLabeledConnectorSuffix(
  text: string,
  start: number,
  stroke: "normal" | "dotted" | "thick"
): {
  readonly marker: "none" | "arrow" | "circle" | "cross";
  readonly start: number;
  readonly end: number;
} | null {
  const candidates = labeledConnectorSuffixes(stroke);
  let best: {
    readonly marker: "none" | "arrow" | "circle" | "cross";
    readonly start: number;
    readonly end: number;
  } | null = null;
  for (const candidate of candidates) {
    const index = findTokenOutsideQuotes(text, start, candidate.token);
    if (index < 0) {
      continue;
    }
    const value = {
      marker: candidate.marker,
      start: index,
      end: index + candidate.token.length
    };
    if (!best || value.start < best.start) {
      best = value;
    }
  }
  return best;
}

function labeledConnectorSuffixes(
  stroke: "normal" | "dotted" | "thick"
): readonly {
  readonly token: string;
  readonly marker: "none" | "arrow" | "circle" | "cross";
}[] {
  if (stroke === "dotted") {
    return [
      { token: ".->", marker: "arrow" },
      { token: ".-o", marker: "circle" },
      { token: ".-x", marker: "cross" },
      { token: ".-", marker: "none" }
    ];
  }
  if (stroke === "thick") {
    return [
      { token: "==>", marker: "arrow" },
      { token: "==o", marker: "circle" },
      { token: "==x", marker: "cross" },
      { token: "===", marker: "none" }
    ];
  }
  return [
    { token: "-->", marker: "arrow" },
    { token: "--o", marker: "circle" },
    { token: "--x", marker: "cross" },
    { token: "---", marker: "none" }
  ];
}

function readUnlabeledConnectorSuffix(
  text: string,
  start: number,
  stroke: "normal" | "dotted" | "thick"
): {
  readonly marker: "none" | "arrow" | "circle" | "cross";
  readonly end: number;
} | null {
  const suffix = text.slice(start);
  const candidates =
    stroke === "dotted"
      ? [
          { token: "->", marker: "arrow" as const },
          { token: "-o", marker: "circle" as const },
          { token: "-x", marker: "cross" as const },
          { token: "-", marker: "none" as const }
        ]
      : stroke === "thick"
        ? [
            { token: ">", marker: "arrow" as const },
            { token: "o", marker: "circle" as const },
            { token: "x", marker: "cross" as const },
            { token: "=", marker: "none" as const }
          ]
        : [
            { token: ">", marker: "arrow" as const },
            { token: "o", marker: "circle" as const },
            { token: "x", marker: "cross" as const },
            { token: "-", marker: "none" as const }
          ];
  for (const candidate of candidates) {
    if (suffix.startsWith(candidate.token)) {
      return {
        marker: candidate.marker,
        end: start + candidate.token.length
      };
    }
  }
  return null;
}

function edgeKind(
  stroke: "normal" | "dotted" | "thick",
  endMarker: "none" | "arrow" | "circle" | "cross"
): FlowchartEdgeKind {
  if (stroke === "dotted") {
    return endMarker === "none" ? "line" : "dotted-arrow";
  }
  if (stroke === "thick") {
    return endMarker === "none" ? "line" : "thick-arrow";
  }
  return endMarker === "none" ? "line" : "arrow";
}

function readPipeLabel(
  text: string,
  pipeStart: number,
  baseOffset: number,
  ranges: RangeFactory
): LabelReadResult {
  let index = pipeStart + 1;
  let quote = "";
  let escaped = false;
  while (index < text.length) {
    const character = text.charAt(index);
    if (escaped) {
      escaped = false;
      index += 1;
      continue;
    }
    if (character === "\\") {
      escaped = true;
      index += 1;
      continue;
    }
    if (quote) {
      if (character === quote) {
        quote = "";
      }
      index += 1;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      index += 1;
      continue;
    }
    if (character === "|") {
      const labelBounds = trimBounds(text, pipeStart + 1, index);
      return {
        kind: "success",
        label: normalizeLabel(text.slice(labelBounds.start, labelBounds.end)),
        labelRange: ranges.create(
          baseOffset + labelBounds.start,
          baseOffset + labelBounds.end
        ),
        nextIndex: index + 1
      };
    }
    index += 1;
  }
  return parseFailure(
    "invalid",
    "unterminated_edge_label",
    "A pipe edge label is missing its closing pipe.",
    pipeStart,
    text.length
  );
}

interface TrailingTokenClassification {
  readonly kind: "unsupported" | "invalid";
  readonly code: string;
  readonly message: string;
}

function classifyTrailingToken(
  text: string,
  start: number
): TrailingTokenClassification | null {
  if (text.startsWith("%%", start)) {
    return {
      kind: "unsupported",
      code: "inline_comment_not_supported",
      message: "Inline comments are protected in 0.3."
    };
  }
  if (text.charAt(start) === ";") {
    return {
      kind: "unsupported",
      code: "multiple_statements_not_supported",
      message: "Multiple flowchart statements on one line are protected in 0.3."
    };
  }

  if (text.charAt(start) === "&") {
    return {
      kind: "unsupported",
      code: "node_group_not_supported",
      message: "Grouped nodes with ampersands are protected in 0.3."
    };
  }
  if (hasSupportedConnectorIntent(text, start)) {
    return null;
  }
  if (isConnectorLikeToken(text, start)) {
    return {
      kind: "unsupported",
      code: "connector_not_supported",
      message: "This flowchart edge connector is outside the editable 0.3 whitelist."
    };
  }
  return null;
}

function findTokenOutsideQuotes(
  text: string,
  start: number,
  token: string
): number {
  let quote = "";
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const character = text.charAt(index);
    if (!escaped && !quote && text.startsWith(token, index)) {
      return index;
    }
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === "\\") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (character === quote) {
        quote = "";
      }
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
  }
  return -1;
}

function hasSupportedConnectorIntent(text: string, start: number): boolean {
  return isSupportedConnectorPrefix(text, start);
}

function isSupportedConnectorPrefix(text: string, start: number): boolean {
  return CONNECTOR_STARTS.some((definition) =>
    text.startsWith(definition.prefix, start)
  );
}

function isConnectorLikeToken(text: string, start: number): boolean {
  return /[-.=<>~]/.test(text.charAt(start));
}

function findUnsupportedStatementRule(raw: string): {
  readonly code: string;
  readonly message: string;
} | null {
  for (const rule of UNSUPPORTED_STATEMENT_RULES) {
    if (rule.pattern.test(raw)) {
      return {
        code: rule.code,
        message: rule.message
      };
    }
  }
  return null;
}

function scanSourceLines(source: string): readonly SourceLine[] {
  const lines: SourceLine[] = [];
  let lineStart = 0;
  let index = 0;
  while (index < source.length) {
    const character = source.charAt(index);
    if (character === "\r" || character === "\n") {
      lines.push({ start: lineStart, contentEnd: index });
      if (character === "\r" && source.charAt(index + 1) === "\n") {
        index += 2;
      } else {
        index += 1;
      }
      lineStart = index;
      continue;
    }
    index += 1;
  }
  if (lineStart < source.length || source.length === 0) {
    lines.push({ start: lineStart, contentEnd: source.length });
  }
  return lines;
}

function trimBounds(
  text: string,
  start: number,
  end: number
): { readonly start: number; readonly end: number } {
  let trimmedStart = start;
  let trimmedEnd = end;
  while (
    trimmedStart < trimmedEnd &&
    WHITESPACE_PATTERN.test(text.charAt(trimmedStart))
  ) {
    trimmedStart += 1;
  }
  while (
    trimmedEnd > trimmedStart &&
    WHITESPACE_PATTERN.test(text.charAt(trimmedEnd - 1))
  ) {
    trimmedEnd -= 1;
  }
  return { start: trimmedStart, end: trimmedEnd };
}

function skipWhitespace(text: string, start: number): number {
  let index = start;
  while (index < text.length && WHITESPACE_PATTERN.test(text.charAt(index))) {
    index += 1;
  }
  return index;
}

function registerNode(
  expression: ParsedNodeExpression,
  statementRange: SourceRange,
  nodesById: Map<string, MutableNode>,
  subgraphId: string | null
): string | null {
  let node = nodesById.get(expression.id);
  let membershipConflict = false;
  if (!node) {
    node = {
      id: expression.id,
      label: expression.id,
      shape: null,
      declarations: [],
      references: [],
      subgraphId
    };
    nodesById.set(expression.id, node);
  } else if (node.subgraphId === null && subgraphId !== null) {
    node.subgraphId = subgraphId;
  } else if (
    node.subgraphId !== null &&
    subgraphId !== null &&
    node.subgraphId !== subgraphId
  ) {
    membershipConflict = true;
  }

  node.references.push({
    idRange: expression.idRange,
    statementRange
  });

  if (
    expression.shape === null ||
    expression.label === null ||
    expression.shapeRange === null ||
    expression.labelRange === null
  ) {
    return null;
  }

  const duplicate = node.declarations.length > 0;
  node.declarations.push({
    label: expression.label,
    shape: expression.shape,
    idRange: expression.idRange,
    shapeRange: expression.shapeRange,
    labelRange: expression.labelRange,
    statementRange
  });
  if (!duplicate) {
    node.label = expression.label;
    node.shape = expression.shape;
  }
  return duplicate || membershipConflict ? expression.id : null;
}

function createParseResult(
  source: string,
  compatibility: DiagramCompatibility,
  reasons: readonly DiagramParseReason[],
  header: FlowchartHeader | null,
  nodesById: ReadonlyMap<string, MutableNode>,
  edges: readonly FlowchartEdge[],
  subgraphs: readonly MutableSubgraph[],
  styles: readonly FlowchartStyleStatement[],
  classReferences: readonly FlowchartClassReference[],
  trivia: readonly FlowchartTrivia[],
  protectedSpans: readonly ProtectedSpan[],
  flowchartCurve: FlowchartCurve | null,
  flowchartLayout: string | null
): FlowchartParseResult {
  const ranges = createRangeFactory(source);
  const nodes: FlowchartNode[] = [];
  nodesById.forEach((node) => {
    nodes.push({
      id: node.id,
      label: node.label,
      shape: node.shape,
      declarations: [...node.declarations],
      references: [...node.references],
      subgraphId: node.subgraphId
    });
  });
  return {
    source,
    compatibility,
    reasons,
    header,
    nodes,
    edges,
    subgraphs: subgraphs.map((subgraph) => ({
      id: subgraph.id,
      title: subgraph.title,
      direction: subgraph.direction,
      keywordRange: subgraph.keywordRange,
      idRange: subgraph.idRange,
      titleRange: subgraph.titleRange,
      directionRange: subgraph.directionRange,
      headerRange: subgraph.headerRange,
      contentRange: ranges.create(subgraph.contentStart, subgraph.contentEnd),
      statementRange: ranges.create(
        subgraph.statementStart,
        subgraph.endRange?.end ?? subgraph.contentEnd
      ),
      endRange: ranges.create(
        subgraph.endRange?.start ?? subgraph.contentEnd,
        subgraph.endRange?.end ?? subgraph.contentEnd
      ),
      memberIds: [...subgraph.memberIds]
    })),
    styles: [...styles],
    classReferences: [...classReferences],
    trivia,
    protectedSpans,
    flowchartCurve,
    flowchartLayout
  };
}

function addProtectedSpan(
  protectedSpans: ProtectedSpan[],
  source: string,
  range: SourceRange,
  reason: string
): void {
  const duplicate = protectedSpans.some(
    (span) => span.range.start === range.start && span.range.end === range.end
  );
  if (!duplicate) {
    protectedSpans.push(createProtectedSpan(source, range, reason));
  }
}

function addWholeSourceProtection(
  protectedSpans: ProtectedSpan[],
  source: string,
  ranges: RangeFactory,
  reason: string
): void {
  addProtectedSpan(protectedSpans, source, ranges.create(0, source.length), reason);
}

function raiseCompatibility(
  current: DiagramCompatibility,
  next: DiagramCompatibility
): DiagramCompatibility {
  return COMPATIBILITY_SEVERITY[next] > COMPATIBILITY_SEVERITY[current]
    ? next
    : current;
}

function parseFailure(
  kind: "unsupported" | "invalid",
  code: string,
  message: string,
  startIndex: number,
  endIndex: number
): NodeParseFailure {
  return {
    kind,
    code,
    message,
    startIndex,
    endIndex
  };
}

function createRangeFactory(source: string): RangeFactory {
  const lineStarts: number[] = [0];
  let index = 0;
  while (index < source.length) {
    const character = source.charAt(index);
    if (character === "\r" || character === "\n") {
      if (character === "\r" && source.charAt(index + 1) === "\n") {
        index += 2;
      } else {
        index += 1;
      }
      lineStarts.push(index);
      continue;
    }
    index += 1;
  }

  return {
    create(start: number, end: number): SourceRange {
      const startPosition = findPosition(lineStarts, start);
      const endPosition = findPosition(lineStarts, end);
      return {
        start,
        end,
        startLine: startPosition.line,
        startColumn: startPosition.column,
        endLine: endPosition.line,
        endColumn: endPosition.column
      };
    }
  };
}

function findPosition(
  lineStarts: readonly number[],
  offset: number
): { readonly line: number; readonly column: number } {
  let low = 0;
  let high = lineStarts.length - 1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const lineStart = lineStarts[middle] ?? 0;
    if (lineStart <= offset) {
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  const line = Math.max(0, high);
  return {
    line,
    column: offset - (lineStarts[line] ?? 0)
  };
}
