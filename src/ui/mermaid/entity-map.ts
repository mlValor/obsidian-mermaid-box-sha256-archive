import type {
  FlowchartEdge,
  FlowchartParseResult
} from "../../types/visual-operations";

export interface SvgEntityBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SvgEntityBinding {
  readonly sourceEntityId: string;
  readonly kind: "node" | "edge" | "group";
  readonly svgElement: SVGElement;
  readonly labelElement: Element | null;
  getLocalBounds(): SvgEntityBounds | null;
  getClientBounds(): SvgEntityBounds | null;
}

export interface SvgEntityMappingReason {
  readonly code: string;
  readonly message: string;
}

export interface SvgEntityMap {
  readonly status: "mapped" | "degraded";
  readonly bindings: readonly SvgEntityBinding[];
  readonly nodesBySourceId: ReadonlyMap<string, SvgEntityBinding>;
  readonly edgesBySourceId: ReadonlyMap<string, SvgEntityBinding>;
  readonly groupsBySourceId: ReadonlyMap<string, SvgEntityBinding>;
  readonly reasons: readonly SvgEntityMappingReason[];
}

interface ParsedEdgeGroup {
  readonly fromId: string;
  readonly toId: string;
  readonly edges: FlowchartEdge[];
}

interface ActualEdgeElement {
  readonly dataId: string;
  readonly element: SVGPathElement;
  readonly labelElement: Element | null;
  readonly suffix: number;
}

export function mapFlowchartSvgEntities(
  parsed: FlowchartParseResult,
  root: SVGSVGElement
): SvgEntityMap {
  if (parsed.compatibility !== "full") {
    return degraded(
      "diagram_not_editable",
      "Only a full flowchart whitelist match can expose selectable SVG entities."
    );
  }
  if (root.tagName.toLowerCase() !== "svg") {
    return degraded(
      "invalid_svg_root",
      "The Mermaid renderer did not return an SVG root element."
    );
  }

  const parsedNodeIds = new Set(parsed.nodes.map((node) => node.id));
  const nodeElements = Array.from(root.querySelectorAll<SVGGElement>("g.node"));
  if (nodeElements.length !== parsed.nodes.length) {
    return degraded(
      "node_count_mismatch",
      `Parsed ${parsed.nodes.length} nodes but Mermaid rendered ${nodeElements.length}.`
    );
  }

  const nodesBySourceId = new Map<string, SvgEntityBinding>();
  const bindings: SvgEntityBinding[] = [];
  for (const element of nodeElements) {
    const sourceNodeId = extractNodeSourceId(element);
    if (!sourceNodeId || !parsedNodeIds.has(sourceNodeId)) {
      return degraded(
        "unrecognized_node_identity",
        "A rendered Mermaid node did not expose a recognized flowchart node ID."
      );
    }
    const sourceEntityId = `node:${sourceNodeId}`;
    if (nodesBySourceId.has(sourceEntityId)) {
      return degraded(
        "duplicate_node_binding",
        `Mermaid rendered more than one SVG node for ${sourceNodeId}.`
      );
    }
    const binding = createSvgEntityBinding(
      sourceEntityId,
      "node",
      element,
      element.querySelector(".label")
    );
    nodesBySourceId.set(sourceEntityId, binding);
    bindings.push(binding);
  }

  for (const node of parsed.nodes) {
    if (!nodesBySourceId.has(`node:${node.id}`)) {
      return degraded(
        "missing_node_binding",
        `Mermaid did not render a selectable SVG node for ${node.id}.`
      );
    }
  }

  const edgeElements = Array.from(
    root.querySelectorAll<SVGPathElement>("path.flowchart-link")
  );
  if (edgeElements.length !== parsed.edges.length) {
    return degraded(
      "edge_count_mismatch",
      `Parsed ${parsed.edges.length} edges but Mermaid rendered ${edgeElements.length}.`
    );
  }

  const labelElementsByDataId = new Map<string, Element>();
  for (const labelGroup of Array.from(
    root.querySelectorAll<SVGGElement>("g.edgeLabels g.label[data-id]")
  )) {
    const dataId = labelGroup.getAttribute("data-id");
    if (!dataId) {
      return degraded(
        "missing_edge_label_identity",
        "A Mermaid edge label did not expose its edge data-id."
      );
    }
    if (labelElementsByDataId.has(dataId)) {
      return degraded(
        "duplicate_edge_label_identity",
        `Mermaid rendered more than one label for edge ${dataId}.`
      );
    }
    labelElementsByDataId.set(
      dataId,
      labelGroup.closest("g.edgeLabel") ?? labelGroup
    );
  }

  const actualEdges: ActualEdgeElement[] = [];
  for (const element of edgeElements) {
    const dataId = element.getAttribute("data-id");
    if (!dataId) {
      return degraded(
        "missing_edge_identity",
        "A Mermaid flowchart edge did not expose a data-id."
      );
    }
    const suffixMatch = /_(\d+)$/.exec(dataId);
    if (!suffixMatch) {
      return degraded(
        "unrecognized_edge_identity",
        `Mermaid edge ${dataId} does not use the expected numeric identity suffix.`
      );
    }
    actualEdges.push({
      dataId,
      element,
      labelElement: labelElementsByDataId.get(dataId) ?? null,
      suffix: Number(suffixMatch[1])
    });
  }

  const parsedGroups = new Map<string, ParsedEdgeGroup>();
  for (const edge of parsed.edges) {
    const baseId = `L_${edge.fromId}_${edge.toId}_`;
    const existing = parsedGroups.get(baseId);
    if (existing) {
      if (existing.fromId !== edge.fromId || existing.toId !== edge.toId) {
        return degraded(
          "ambiguous_edge_identity",
          `Mermaid edge IDs are ambiguous for ${edge.fromId} and ${edge.toId}.`
        );
      }
      existing.edges.push(edge);
    } else {
      parsedGroups.set(baseId, {
        fromId: edge.fromId,
        toId: edge.toId,
        edges: [edge]
      });
    }
  }

  const edgesBySourceId = new Map<string, SvgEntityBinding>();
  const usedEdgeIds = new Set<string>();
  for (const [baseId, group] of parsedGroups) {
    const candidates = actualEdges
      .filter((edge) => {
        const suffix = edge.dataId.slice(baseId.length);
        return edge.dataId.startsWith(baseId) && /^\d+$/.test(suffix);
      })
      .sort((left, right) => left.suffix - right.suffix);
    if (candidates.length !== group.edges.length) {
      return degraded(
        "edge_group_count_mismatch",
        `Expected ${group.edges.length} rendered edges for ${group.fromId} -> ${group.toId}, found ${candidates.length}.`
      );
    }

    for (const [index, edge] of group.edges.entries()) {
      const actual = candidates[index];
      if (!actual || usedEdgeIds.has(actual.dataId)) {
        return degraded(
          "duplicate_edge_binding",
          `Edge ${edge.fromId} -> ${edge.toId} could not be bound uniquely.`
        );
      }
      const expectedLabel = normalizeComparableText(edge.label);
      const actualLabel = normalizeComparableText(
        actual.labelElement?.textContent ?? ""
      );
      if (expectedLabel !== actualLabel) {
        return degraded(
          "edge_label_mismatch",
          `Rendered edge label for ${edge.fromId} -> ${edge.toId} does not match the parsed source.`
        );
      }
      usedEdgeIds.add(actual.dataId);
      const globalIndex = parsed.edges.indexOf(edge);
      if (globalIndex < 0) {
        return degraded(
          "edge_index_missing",
          `Edge ${edge.fromId} -> ${edge.toId} was not present in the parsed edge list.`
        );
      }
      const sourceEntityId =
        `edge:${edge.fromId}->${edge.toId}#${globalIndex + 1}`;
      const binding = createSvgEntityBinding(
        sourceEntityId,
        "edge",
        actual.element,
        actual.labelElement
      );
      edgesBySourceId.set(sourceEntityId, binding);
      bindings.push(binding);
    }
  }

  for (const actual of actualEdges) {
    if (!usedEdgeIds.has(actual.dataId)) {
      return degraded(
        "unbound_rendered_edge",
        `Mermaid edge ${actual.dataId} did not match any parsed source edge.`
      );
    }
  }
  for (const dataId of labelElementsByDataId.keys()) {
    if (!actualEdges.some((edge) => edge.dataId === dataId)) {
      return degraded(
        "unbound_edge_label",
        `Mermaid edge label ${dataId} did not match a rendered edge path.`
      );
    }
  }

  const groupsBySourceId = new Map<string, SvgEntityBinding>();
  const groupElements = Array.from(root.querySelectorAll<SVGGElement>("g.cluster"));
  for (const subgraph of parsed.subgraphs) {
    const matches = groupElements.filter((element) => {
      const title = element.querySelector(
        ".cluster-label, .cluster-label text, text"
      )?.textContent;
      return normalizeComparableText(title ?? "") ===
        normalizeComparableText(subgraph.title);
    });
    if (matches.length !== 1) {
      return {
        status: "mapped",
        bindings,
        nodesBySourceId,
        edgesBySourceId,
        groupsBySourceId,
        reasons: [
          {
            code: "group_binding_unavailable",
            message: `Subgraph ${subgraph.id} could not be mapped uniquely.`
          }
        ]
      };
    }
    const element = matches[0];
    if (!element) {
      continue;
    }
    const binding = createSvgEntityBinding(
      `group:${subgraph.id}`,
      "group",
      element,
      element.querySelector(".cluster-label")
    );
    groupsBySourceId.set(binding.sourceEntityId, binding);
    bindings.push(binding);
  }

  return {
    status: "mapped",
    bindings,
    nodesBySourceId,
    edgesBySourceId,
    groupsBySourceId,
    reasons: []
  };
}

function extractNodeSourceId(element: Element): string | null {
  const match = /-flowchart-([A-Za-z0-9_.]+)-\d+$/.exec(element.id);
  return match?.[1] ?? null;
}

function createSvgEntityBinding(
  sourceEntityId: string,
  kind: "node" | "edge" | "group",
  element: SVGElement,
  labelElement: Element | null
): SvgEntityBinding {
  return {
    sourceEntityId,
    kind,
    svgElement: element,
    labelElement,
    getLocalBounds: () => readLocalSvgBounds(element),
    getClientBounds: () => readClientBounds(element)
  };
}

function readLocalSvgBounds(element: SVGElement): SvgEntityBounds | null {
  const measurable = element as SVGElement & {
    getBBox?: () => {
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    };
  };
  if (typeof measurable.getBBox !== "function") {
    return null;
  }
  try {
    return validBounds(measurable.getBBox());
  } catch {
    return null;
  }
}

function readClientBounds(element: SVGElement): SvgEntityBounds | null {
  try {
    return validBounds(element.getBoundingClientRect());
  } catch {
    return null;
  }
}

function validBounds(bounds: {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}): SvgEntityBounds | null {
  if (
    !Number.isFinite(bounds.x) ||
    !Number.isFinite(bounds.y) ||
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height) ||
    bounds.width < 0 ||
    bounds.height < 0 ||
    (bounds.width === 0 && bounds.height === 0)
  ) {
    return null;
  }
  return {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height
  };
}

function normalizeComparableText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function degraded(code: string, message: string): SvgEntityMap {
  return {
    status: "degraded",
    bindings: [],
    nodesBySourceId: new Map(),
    edgesBySourceId: new Map(),
    groupsBySourceId: new Map(),
    reasons: [{ code, message }]
  };
}
