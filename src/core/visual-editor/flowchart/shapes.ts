import type {
  FlowchartLegacyNodeShape,
  FlowchartNodeShape
} from "../../../types/visual-operations";

export const LEGACY_FLOWCHART_NODE_SHAPES: readonly FlowchartLegacyNodeShape[] = [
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

const GENERIC_FLOWCHART_NODE_SHAPES = [
  "rect",
  "rounded",
  "stadium",
  "fr-rect",
  "cyl",
  "datastore",
  "folder",
  "bucket",
  "console",
  "browser",
  "person",
  "circle",
  "bang",
  "cloud",
  "diam",
  "hex",
  "lean-r",
  "lean-l",
  "trap-b",
  "trap-t",
  "dbl-circ",
  "text",
  "notch-rect",
  "lin-rect",
  "sm-circ",
  "fr-circ",
  "fork",
  "hourglass",
  "brace",
  "brace-r",
  "braces",
  "bolt",
  "doc",
  "delay",
  "h-cyl",
  "lin-cyl",
  "curv-trap",
  "div-rect",
  "tri",
  "win-pane",
  "f-circ",
  "notch-pent",
  "flip-tri",
  "sl-rect",
  "docs",
  "st-rect",
  "bow-rect",
  "cross-circ",
  "tag-doc",
  "tag-rect",
  "flag",
  "odd",
  "lin-doc"
] as const satisfies readonly FlowchartNodeShape[];

export const FLOWCHART_SHAPE_OPTIONS: readonly FlowchartNodeShape[] = [
  ...LEGACY_FLOWCHART_NODE_SHAPES,
  ...GENERIC_FLOWCHART_NODE_SHAPES.filter(
    (shape) =>
      !LEGACY_FLOWCHART_NODE_SHAPES.includes(
        shape as FlowchartLegacyNodeShape
      )
  )
];

const legacyShapeSet = new Set<string>(LEGACY_FLOWCHART_NODE_SHAPES);
const shapeSet = new Set<string>(FLOWCHART_SHAPE_OPTIONS);

export function isLegacyFlowchartNodeShape(
  shape: FlowchartNodeShape
): shape is FlowchartLegacyNodeShape {
  return legacyShapeSet.has(shape);
}

export function isFlowchartNodeShape(
  value: string
): value is FlowchartNodeShape {
  return shapeSet.has(value);
}
