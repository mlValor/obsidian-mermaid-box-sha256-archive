import type { SourceRange } from "../../../types/editor";
import type { FlowchartCurve } from "../../../types/visual-operations";

export const FLOWCHART_CURVES: readonly FlowchartCurve[] = [
  "basis",
  "bumpX",
  "bumpY",
  "cardinal",
  "catmullRom",
  "linear",
  "monotoneX",
  "monotoneY",
  "natural",
  "step",
  "stepAfter",
  "stepBefore",
  "rounded"
];

interface SourceLine {
  readonly start: number;
  readonly contentEnd: number;
  readonly endIncludingEol: number;
  readonly indent: number;
}

interface ConfigLine extends SourceLine {
  readonly key: string;
  readonly valueRange: SourceRange | null;
}

export interface FlowchartCurveEditPlan {
  readonly range: SourceRange;
  readonly replacement: string;
}

export interface FlowchartLayoutEditPlan {
  readonly range: SourceRange;
  readonly replacement: string;
}

interface FlowchartConfigSnapshot {
  readonly openingLine: SourceLine | null;
  readonly configLine: ConfigLine | null;
  readonly layoutLine: ConfigLine | null;
  readonly flowchartLine: ConfigLine | null;
  readonly curveLine: ConfigLine | null;
  readonly curve: FlowchartCurve | null;
  readonly curveValueRange: SourceRange | null;
  readonly layout: string | null;
}

export function readFlowchartCurve(source: string): FlowchartCurve | null {
  return readFlowchartConfig(source).curve;
}

export function readFlowchartLayout(source: string): string | null {
  return readFlowchartConfig(source).layout;
}

export function planFlowchartCurveEdit(
  source: string,
  curve: FlowchartCurve | null
): FlowchartCurveEditPlan | null {
  const snapshot = readFlowchartConfig(source);
  const eol = detectEol(source);

  if (curve === null) {
    if (!snapshot.curveLine) {
      return null;
    }
    return {
      range: {
        start: snapshot.curveLine.start,
        end: snapshot.curveLine.endIncludingEol
      },
      replacement: ""
    };
  }

  if (snapshot.curveValueRange) {
    return {
      range: snapshot.curveValueRange,
      replacement: curve
    };
  }

  if (snapshot.curveLine) {
    return {
      range: {
        start: snapshot.curveLine.start,
        end: snapshot.curveLine.contentEnd
      },
      replacement:
        `${" ".repeat(snapshot.curveLine.indent)}curve: ${curve}`
    };
  }

  if (snapshot.flowchartLine) {
    return insertAfterLine(
      snapshot.flowchartLine,
      `${" ".repeat(snapshot.flowchartLine.indent + 2)}curve: ${curve}`,
      eol
    );
  }

  if (snapshot.configLine) {
    const flowchartIndent = " ".repeat(snapshot.configLine.indent + 2);
    const curveIndent = " ".repeat(snapshot.configLine.indent + 4);
    return insertAfterLine(
      snapshot.configLine,
      `${flowchartIndent}flowchart:${eol}${curveIndent}curve: ${curve}`,
      eol
    );
  }

  if (snapshot.openingLine) {
    return insertAfterLine(
      snapshot.openingLine,
      `config:${eol}  flowchart:${eol}    curve: ${curve}`,
      eol
    );
  }

  return {
    range: { start: 0, end: 0 },
    replacement: `---${eol}config:${eol}  flowchart:${eol}    curve: ${curve}${eol}---${eol}`
  };
}

export function planFlowchartLayoutEdit(
  source: string,
  layout: "elk" | "dagre" | null
): FlowchartLayoutEditPlan | null {
  const snapshot = readFlowchartConfig(source);
  const eol = detectEol(source);

  if (layout === null) {
    if (!snapshot.layoutLine) {
      return null;
    }
    return {
      range: {
        start: snapshot.layoutLine.start,
        end: snapshot.layoutLine.endIncludingEol
      },
      replacement: ""
    };
  }

  if (snapshot.layoutLine?.valueRange) {
    return {
      range: snapshot.layoutLine.valueRange,
      replacement: layout
    };
  }

  if (snapshot.layoutLine) {
    return {
      range: {
        start: snapshot.layoutLine.start,
        end: snapshot.layoutLine.contentEnd
      },
      replacement: `${" ".repeat(snapshot.layoutLine.indent)}layout: ${layout}`
    };
  }

  if (snapshot.configLine) {
    return insertAfterLine(
      snapshot.configLine,
      `${" ".repeat(snapshot.configLine.indent + 2)}layout: ${layout}`,
      eol
    );
  }

  if (snapshot.openingLine) {
    return insertAfterLine(
      snapshot.openingLine,
      `config:${eol}  layout: ${layout}`,
      eol
    );
  }

  return {
    range: { start: 0, end: 0 },
    replacement: `---${eol}config:${eol}  layout: ${layout}${eol}---${eol}`
  };
}

function readFlowchartConfig(source: string): FlowchartConfigSnapshot {
  const lines = scanLines(source);
  const openingLine =
    lines.find((line) => source.slice(line.start, line.contentEnd).trim() !== "") ??
    null;
  if (
    !openingLine ||
    source.slice(openingLine.start, openingLine.contentEnd).trim() !== "---"
  ) {
    return emptySnapshot();
  }

  let closingIndex = -1;
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (
      line &&
      source.slice(line.start, line.contentEnd).trim() === "---"
    ) {
      closingIndex = index;
      break;
    }
  }
  if (closingIndex < 0) {
    return emptySnapshot();
  }

  let configLine: ConfigLine | null = null;
  let layoutLine: ConfigLine | null = null;
  let flowchartLine: ConfigLine | null = null;
  let curveLine: ConfigLine | null = null;

  for (const line of lines.slice(1, closingIndex)) {
    const parsed = readConfigLine(source, line);
    if (!parsed) {
      continue;
    }
    if (!configLine && parsed.key === "config" && parsed.indent === 0) {
      configLine = parsed;
      continue;
    }
    if (
      !layoutLine &&
      parsed.key === "layout" &&
      ((configLine !== null && parsed.indent > configLine.indent) ||
        (configLine === null && parsed.indent === 0))
    ) {
      layoutLine = parsed;
      continue;
    }
    if (
      !flowchartLine &&
      parsed.key === "flowchart" &&
      ((configLine !== null && parsed.indent > configLine.indent) ||
        (configLine === null && parsed.indent === 0))
    ) {
      flowchartLine = parsed;
      continue;
    }
    if (
      flowchartLine &&
      !curveLine &&
      parsed.key === "curve" &&
      parsed.indent > flowchartLine.indent
    ) {
      curveLine = parsed;
    }
  }

  const curve = curveLine
    ? normalizeCurve(curveLine.valueRange, source)
    : null;
  return {
    openingLine,
    configLine,
    layoutLine,
    flowchartLine,
    curveLine,
    curve,
    curveValueRange: curveLine?.valueRange ?? null,
    layout: normalizeScalar(layoutLine?.valueRange ?? null, source)
  };
}

function emptySnapshot(): FlowchartConfigSnapshot {
  return {
    openingLine: null,
    configLine: null,
    layoutLine: null,
    flowchartLine: null,
    curveLine: null,
    curve: null,
    curveValueRange: null,
    layout: null
  };
}

function readConfigLine(source: string, line: SourceLine): ConfigLine | null {
  const raw = source.slice(line.start, line.contentEnd);
  const match = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(raw.slice(line.indent));
  if (!match?.[1]) {
    return null;
  }
  const valueStartInLine = line.indent + (match.index ?? 0) + match[0].length - (match[2]?.length ?? 0);
  const valueRange = readValueRange(
    source,
    line.start,
    line.start + valueStartInLine,
    line.contentEnd
  );
  return {
    ...line,
    key: match[1],
    valueRange
  };
}

function readValueRange(
  source: string,
  lineStart: number,
  initialStart: number,
  lineEnd: number
): SourceRange | null {
  let start = initialStart;
  while (start < lineEnd && /[ \t]/.test(source.charAt(start))) {
    start += 1;
  }
  if (start >= lineEnd) {
    return null;
  }

  const first = source.charAt(start);
  let end = lineEnd;
  if (first === '"' || first === "'") {
    const quote = first;
    let index = start + 1;
    let escaped = false;
    while (index < lineEnd) {
      const character = source.charAt(index);
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === quote) {
        end = index + 1;
        break;
      }
      index += 1;
    }
  } else {
    const comment = source.slice(start, lineEnd).search(/\s#/);
    if (comment >= 0) {
      end = start + comment;
    }
  }

  while (end > start && /[ \t]/.test(source.charAt(end - 1))) {
    end -= 1;
  }
  if (end <= start) {
    return null;
  }
  return {
    start: lineStart + (start - lineStart),
    end: lineStart + (end - lineStart)
  };
}

function normalizeCurve(
  valueRange: SourceRange | null,
  source: string
): FlowchartCurve | null {
  if (!valueRange) {
    return null;
  }
  const raw = source.slice(valueRange.start, valueRange.end).trim();
  const value =
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
      ? raw.slice(1, -1)
      : raw;
  return FLOWCHART_CURVES.includes(value as FlowchartCurve)
    ? (value as FlowchartCurve)
    : null;
}

function normalizeScalar(
  valueRange: SourceRange | null,
  source: string
): string | null {
  if (!valueRange) {
    return null;
  }
  const raw = source.slice(valueRange.start, valueRange.end).trim();
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    return raw.slice(1, -1);
  }
  return raw || null;
}

function insertAfterLine(
  line: SourceLine,
  text: string,
  eol: string
): FlowchartCurveEditPlan {
  const hasEol = line.endIncludingEol > line.contentEnd;
  return {
    range: {
      start: line.endIncludingEol,
      end: line.endIncludingEol
    },
    replacement: hasEol ? `${text}${eol}` : `${eol}${text}`
  };
}

function scanLines(source: string): SourceLine[] {
  const lines: SourceLine[] = [];
  let start = 0;
  while (start <= source.length) {
    let contentEnd = start;
    while (
      contentEnd < source.length &&
      source.charAt(contentEnd) !== "\r" &&
      source.charAt(contentEnd) !== "\n"
    ) {
      contentEnd += 1;
    }
    let endIncludingEol = contentEnd;
    if (source.charAt(endIncludingEol) === "\r") {
      endIncludingEol += 1;
      if (source.charAt(endIncludingEol) === "\n") {
        endIncludingEol += 1;
      }
    } else if (source.charAt(endIncludingEol) === "\n") {
      endIncludingEol += 1;
    }
    let indent = 0;
    while (
      start + indent < contentEnd &&
      (source.charAt(start + indent) === " " ||
        source.charAt(start + indent) === "\t")
    ) {
      indent += 1;
    }
    lines.push({ start, contentEnd, endIncludingEol, indent });
    if (endIncludingEol >= source.length) {
      break;
    }
    start = endIncludingEol;
  }
  return lines;
}

function detectEol(source: string): string {
  return source.match(/\r\n|\r|\n/)?.[0] ?? "\n";
}
