import type {
  AppliedSourceEdit,
  ProtectedSpan,
  SourceRange
} from "../../types/editor";
import type {
  FlowchartParseResult
} from "../../types/visual-operations";
import type {
  VisualCandidateValidationInput,
  VisualValidationError,
  VisualValidationResult,
  VisualWorkingSourceValidationInput
} from "../../types/visual-validation";
import { applySourceEdits, validateSourceRange } from "./source-model";

const FLOWCHART_DIAGRAM_TYPE = /^flowchart(?:-|$)/i;
const SVG_ROOT = /<svg(?:\s|>)/i;
const PRIVATE_METADATA_PATTERNS = [
  /^\s*%%[^\r\n]*(?:\bmermaid-box\b|\bvisual-editor\b|\bwork[- ]copy\b|\bdata-(?:x|y|position)\b|\b(?:x|y|position)\s*=)/gim,
  /\bdata-(?:mermaid-box|visual-editor|position|node-x|node-y)\s*=/gi,
  /\b__mermaid_box__\b/gi
] as const;

/**
 * Validates a visual edit without writing to a note. All Mermaid and DOM
 * details are injected so this pipeline stays independent from Obsidian.
 */
export async function validateVisualCandidateSource(
  input: VisualCandidateValidationInput,
  signal?: AbortSignal
): Promise<VisualValidationResult> {
  const currentError = checkCurrent(input, signal);
  if (currentError) {
    return failure(input.snapshot.text, currentError);
  }

  if (
    input.currentSource !== undefined &&
    input.currentSource !== input.snapshot.text
  ) {
    return failure(
      input.snapshot.text,
      createError(
        "revision_conflict",
        "revision",
        "The source changed after visual editing began. Reload before saving."
      )
    );
  }

  let originalProtectedSpans: readonly ProtectedSpan[];
  try {
    originalProtectedSpans =
      input.protectedSpans ??
      input.parseSource(input.snapshot.text).protectedSpans;
  } catch (error) {
    return failure(
      input.snapshot.text,
      createError(
        "source_edit_failed",
        "source_edit",
        "The original Mermaid source could not be prepared for validation.",
        undefined,
        errorMessage(error)
      )
    );
  }

  const editResult = applySourceEdits(
    input.snapshot,
    input.edits,
    originalProtectedSpans
  );
  if (!editResult.ok) {
    return failure(
      editResult.candidateSource,
      createError(
        "source_edit_failed",
        "source_edit",
        "The visual operation produced an invalid source edit plan.",
        editResult.errors
      )
    );
  }

  const afterEditError = checkCurrent(input, signal);
  if (afterEditError) {
    return failure(editResult.candidateSource, afterEditError);
  }

  const candidateSource = editResult.candidateSource;
  if (candidateSource.trim().length === 0) {
    return failure(
      candidateSource,
      createError(
        "empty_candidate",
        "candidate",
        "The Mermaid diagram cannot be saved with an empty source."
      )
    );
  }

  let parsed: FlowchartParseResult;
  try {
    parsed = input.parseSource(candidateSource);
  } catch (error) {
    return failure(
      candidateSource,
      createError(
        "candidate_parse_failed",
        "candidate",
        "The edited Mermaid source could not be parsed by Mermaid Box.",
        undefined,
        errorMessage(error)
      )
    );
  }

  if (parsed.compatibility !== "full") {
    return failure(
      candidateSource,
      createError(
        "candidate_not_editable",
        "candidate",
        "The edited source is outside the safe editable Mermaid subset.",
        undefined,
        parsed.reasons.map((reason) => reason.code).join(", ")
      )
    );
  }

  const structureProblems = validateParsedStructure(parsed);
  if (structureProblems.length > 0) {
    return failure(
      candidateSource,
      createError(
        "structure_invalid",
        "structure",
        "The edited source has incomplete or inconsistent diagram references.",
        undefined,
        structureProblems.join("; ")
      )
    );
  }

  const metadataProblem = findNewForbiddenMetadata(
    input.snapshot.text,
    candidateSource
  );
  if (metadataProblem) {
    return failure(
      candidateSource,
      createError(
        "forbidden_metadata",
        "metadata",
        "The edited source contains editor-only metadata that cannot be written to a note.",
        undefined,
        metadataProblem
      )
    );
  }

  const protectedProblems = compareProtectedSpans(
    originalProtectedSpans,
    parsed.protectedSpans,
    editResult.appliedEdits
  );
  if (protectedProblems.length > 0) {
    return failure(
      candidateSource,
      createError(
        "protected_span_changed",
        "structure",
        "A protected Mermaid comment, directive, or unsupported span changed.",
        undefined,
        protectedProblems.join("; ")
      )
    );
  }

  let mermaidParseResult;
  try {
    mermaidParseResult = await input.parseMermaid(candidateSource);
  } catch (error) {
    return failure(
      candidateSource,
      createError(
        "mermaid_parse_failed",
        "mermaid_parse",
        "Official Mermaid could not parse the edited source.",
        undefined,
        errorMessage(error)
      )
    );
  }

  const afterParseError = checkCurrent(input, signal);
  if (afterParseError) {
    return failure(candidateSource, afterParseError);
  }

  if (mermaidParseResult === false) {
    return failure(
      candidateSource,
      createError(
        "mermaid_parse_failed",
        "mermaid_parse",
        "Official Mermaid rejected the edited source."
      )
    );
  }

  const diagramType = mermaidParseResult.diagramType.trim();
  if (!FLOWCHART_DIAGRAM_TYPE.test(diagramType)) {
    return failure(
      candidateSource,
      createError(
        "mermaid_type_mismatch",
        "mermaid_parse",
        "Official Mermaid identified a different diagram type than the editor expected.",
        undefined,
        diagramType
      )
    );
  }

  let rendered;
  try {
    rendered = await input.renderMermaid(candidateSource);
  } catch (error) {
    return failure(
      candidateSource,
      createError(
        "mermaid_render_failed",
        "mermaid_render",
        "Official Mermaid could not render the edited source.",
        undefined,
        errorMessage(error)
      )
    );
  }

  const afterRenderError = checkCurrent(input, signal);
  if (afterRenderError) {
    return failure(candidateSource, afterRenderError);
  }

  if (!rendered || !SVG_ROOT.test(rendered.svg)) {
    return failure(
      candidateSource,
      createError(
        "mermaid_render_failed",
        "mermaid_render",
        "Official Mermaid did not return a usable SVG result."
      )
    );
  }

  return {
    ok: true,
    candidateSource,
    appliedEdits: editResult.appliedEdits,
    parsed,
    mermaidDiagramType: diagramType,
    renderedSvg: rendered.svg
  };
}

/**
 * Validates the session's current working source directly. This is the save
 * path: edits have already been applied in memory, so protected spans are
 * compared by content and order rather than replayed as SourceEdit objects.
 */
export async function validateVisualWorkingSource(
  input: VisualWorkingSourceValidationInput,
  signal?: AbortSignal
): Promise<VisualValidationResult> {
  const currentError = checkCurrent(input, signal);
  if (currentError) {
    return failure(input.snapshot.text, currentError);
  }

  if (
    input.currentSource !== undefined &&
    input.currentSource !== input.snapshot.text
  ) {
    return failure(
      input.snapshot.text,
      createError(
        "revision_conflict",
        "revision",
        "The source changed after visual editing began. Reload before saving."
      )
    );
  }

  const candidateSource = input.candidateSource;
  if (candidateSource.trim().length === 0) {
    return failure(
      candidateSource,
      createError(
        "empty_candidate",
        "candidate",
        "The Mermaid diagram cannot be saved with an empty source."
      )
    );
  }

  let originalProtectedSpans: readonly ProtectedSpan[];
  try {
    originalProtectedSpans =
      input.protectedSpans ??
      input.parseSource(input.snapshot.text).protectedSpans;
  } catch (error) {
    return failure(
      candidateSource,
      createError(
        "source_edit_failed",
        "source_edit",
        "The original Mermaid source could not be prepared for validation.",
        undefined,
        errorMessage(error)
      )
    );
  }

  let parsed: FlowchartParseResult;
  try {
    parsed = input.parseSource(candidateSource);
  } catch (error) {
    return failure(
      candidateSource,
      createError(
        "candidate_parse_failed",
        "candidate",
        "The edited Mermaid source could not be parsed by Mermaid Box.",
        undefined,
        errorMessage(error)
      )
    );
  }

  if (parsed.compatibility !== "full") {
    return failure(
      candidateSource,
      createError(
        "candidate_not_editable",
        "candidate",
        "The edited source is outside the safe editable Mermaid subset.",
        undefined,
        parsed.reasons.map((reason) => reason.code).join(", ")
      )
    );
  }

  const structureProblems = validateParsedStructure(parsed);
  if (structureProblems.length > 0) {
    return failure(
      candidateSource,
      createError(
        "structure_invalid",
        "structure",
        "The edited source has incomplete or inconsistent diagram references.",
        undefined,
        structureProblems.join("; ")
      )
    );
  }

  const metadataProblem = findNewForbiddenMetadata(
    input.snapshot.text,
    candidateSource
  );
  if (metadataProblem) {
    return failure(
      candidateSource,
      createError(
        "forbidden_metadata",
        "metadata",
        "The edited source contains editor-only metadata that cannot be written to a note.",
        undefined,
        metadataProblem
      )
    );
  }

  const protectedProblems = compareProtectedSpanContents(
    originalProtectedSpans,
    parsed.protectedSpans
  );
  if (protectedProblems.length > 0) {
    return failure(
      candidateSource,
      createError(
        "protected_span_changed",
        "structure",
        "A protected Mermaid comment, directive, or unsupported span changed.",
        undefined,
        protectedProblems.join("; ")
      )
    );
  }

  let mermaidParseResult;
  try {
    mermaidParseResult = await input.parseMermaid(candidateSource);
  } catch (error) {
    return failure(
      candidateSource,
      createError(
        "mermaid_parse_failed",
        "mermaid_parse",
        "Official Mermaid could not parse the edited source.",
        undefined,
        errorMessage(error)
      )
    );
  }

  const afterParseError = checkCurrent(input, signal);
  if (afterParseError) {
    return failure(candidateSource, afterParseError);
  }

  if (mermaidParseResult === false) {
    return failure(
      candidateSource,
      createError(
        "mermaid_parse_failed",
        "mermaid_parse",
        "Official Mermaid rejected the edited source."
      )
    );
  }

  const diagramType = mermaidParseResult.diagramType.trim();
  if (!FLOWCHART_DIAGRAM_TYPE.test(diagramType)) {
    return failure(
      candidateSource,
      createError(
        "mermaid_type_mismatch",
        "mermaid_parse",
        "Official Mermaid identified a different diagram type than the editor expected.",
        undefined,
        diagramType
      )
    );
  }

  let rendered;
  try {
    rendered = await input.renderMermaid(candidateSource);
  } catch (error) {
    return failure(
      candidateSource,
      createError(
        "mermaid_render_failed",
        "mermaid_render",
        "Official Mermaid could not render the edited source.",
        undefined,
        errorMessage(error)
      )
    );
  }

  const afterRenderError = checkCurrent(input, signal);
  if (afterRenderError) {
    return failure(candidateSource, afterRenderError);
  }

  if (!rendered || !SVG_ROOT.test(rendered.svg)) {
    return failure(
      candidateSource,
      createError(
        "mermaid_render_failed",
        "mermaid_render",
        "Official Mermaid did not return a usable SVG result."
      )
    );
  }

  return {
    ok: true,
    candidateSource,
    appliedEdits: [],
    parsed,
    mermaidDiagramType: diagramType,
    renderedSvg: rendered.svg
  };
}
/**
 * Serializes validation requests and makes stale async results observable.
 * Callers must still avoid writing when `ok` is false.
 */
export class VisualCandidateValidator {
  private requestVersion = 0;
  private activeController: AbortController | null = null;
  private destroyed = false;

  async validate(
    input: VisualCandidateValidationInput
  ): Promise<VisualValidationResult> {
    if (this.destroyed) {
      return failure(
        input.snapshot.text,
        createError(
          "cancelled",
          "candidate",
          "The visual validation session has been destroyed."
        )
      );
    }

    const version = ++this.requestVersion;
    this.activeController?.abort();
    const controller = new AbortController();
    this.activeController = controller;

    try {
      const result = await validateVisualCandidateSource(
        {
          ...input,
          isCurrent: () =>
            !this.destroyed &&
            version === this.requestVersion &&
            (input.isCurrent?.() ?? true)
        },
        controller.signal
      );

      if (this.destroyed || version !== this.requestVersion) {
        return failure(
          result.candidateSource,
          createError(
            "stale_validation",
            "candidate",
            "A newer validation request replaced this result."
          )
        );
      }
      return result;
    } finally {
      if (this.activeController === controller) {
        this.activeController = null;
      }
    }
  }

  cancel(): void {
    if (this.destroyed) {
      return;
    }
    this.requestVersion += 1;
    this.activeController?.abort();
    this.activeController = null;
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.requestVersion += 1;
    this.activeController?.abort();
    this.activeController = null;
  }
}
function checkCurrent(
  input: { readonly isCurrent?: () => boolean },
  signal: AbortSignal | undefined
): VisualValidationError | null {
  if (signal?.aborted) {
    return createError(
      "cancelled",
      "candidate",
      "The visual validation request was cancelled."
    );
  }
  if (input.isCurrent && !input.isCurrent()) {
    return createError(
      "stale_validation",
      "candidate",
      "The visual validation request is no longer current."
    );
  }
  return null;
}

function validateParsedStructure(parsed: FlowchartParseResult): string[] {
  const problems: string[] = [];
  const source = parsed.source;
  const nodeIds = new Set<string>();

  if (parsed.source.length === 0) {
    problems.push("source is empty");
  }
  if (!parsed.header) {
    problems.push("flowchart header is missing");
  } else {
    validateRange(source, parsed.header.range, "header range", problems);
    validateRange(
      source,
      parsed.header.keywordRange,
      "header keyword range",
      problems
    );
    validateRange(
      source,
      parsed.header.directionRange,
      "header direction range",
      problems
    );
  }

  for (const node of parsed.nodes) {
    if (node.id.trim().length === 0) {
      problems.push("node ID is empty");
    }
    if (nodeIds.has(node.id)) {
      problems.push(`duplicate node ID: ${node.id}`);
    }
    nodeIds.add(node.id);

    for (const declaration of node.declarations) {
      validateRange(source, declaration.idRange, `node ${node.id} ID range`, problems);
      validateRange(
        source,
        declaration.shapeRange,
        `node ${node.id} shape range`,
        problems
      );
      validateRange(
        source,
        declaration.labelRange,
        `node ${node.id} label range`,
        problems
      );
      validateRange(
        source,
        declaration.statementRange,
        `node ${node.id} statement range`,
        problems
      );
      if (!containsRange(declaration.statementRange, declaration.labelRange)) {
        problems.push(`node ${node.id} label is outside its statement`);
      }
    }

    for (const reference of node.references) {
      validateRange(source, reference.idRange, `node ${node.id} reference`, problems);
      validateRange(
        source,
        reference.statementRange,
        `node ${node.id} reference statement`,
        problems
      );
    }
  }

  for (const [index, edge] of parsed.edges.entries()) {
    const edgeName = `edge ${index}`;
    if (!nodeIds.has(edge.fromId)) {
      problems.push(`${edgeName} references missing node ${edge.fromId}`);
    }
    if (!nodeIds.has(edge.toId)) {
      problems.push(`${edgeName} references missing node ${edge.toId}`);
    }
    validateRange(source, edge.connectorRange, `${edgeName} connector`, problems);
    validateRange(source, edge.fromRange, `${edgeName} from range`, problems);
    validateRange(source, edge.toRange, `${edgeName} to range`, problems);
    validateRange(
      source,
      edge.fromExpressionRange,
      `${edgeName} from expression range`,
      problems
    );
    validateRange(
      source,
      edge.toExpressionRange,
      `${edgeName} to expression range`,
      problems
    );
    validateRange(source, edge.statementRange, `${edgeName} statement`, problems);
    if (edge.labelRange) {
      validateRange(source, edge.labelRange, `${edgeName} label`, problems);
      if (!containsRange(edge.connectorRange, edge.labelRange)) {
        problems.push(`${edgeName} label is outside its connector`);
      }
    }
    if (!containsRange(edge.statementRange, edge.connectorRange)) {
      problems.push(`${edgeName} connector is outside its statement`);
    }
    if (!containsRange(edge.statementRange, edge.fromExpressionRange)) {
      problems.push(`${edgeName} from expression is outside its statement`);
    }
    if (!containsRange(edge.statementRange, edge.toExpressionRange)) {
      problems.push(`${edgeName} to expression is outside its statement`);
    }
  }

  const subgraphIds = new Set<string>();
  for (const [index, subgraph] of parsed.subgraphs.entries()) {
    if (!subgraph.id.trim()) {
      problems.push(`subgraph ${index} has an empty ID`);
    }
    if (subgraphIds.has(subgraph.id)) {
      problems.push(`duplicate subgraph ID: ${subgraph.id}`);
    }
    subgraphIds.add(subgraph.id);
    validateRange(source, subgraph.headerRange, `subgraph ${subgraph.id} header`, problems);
    validateRange(source, subgraph.contentRange, `subgraph ${subgraph.id} content`, problems);
    validateRange(source, subgraph.statementRange, `subgraph ${subgraph.id} statement`, problems);
    validateRange(source, subgraph.endRange, `subgraph ${subgraph.id} end`, problems);
    if (
      subgraph.endRange.start < subgraph.contentRange.end ||
      subgraph.statementRange.end < subgraph.endRange.end
    ) {
      problems.push(`subgraph ${subgraph.id} has invalid ranges`);
    }
    for (const memberId of subgraph.memberIds) {
      if (!nodeIds.has(memberId)) {
        problems.push(`subgraph ${subgraph.id} references missing node ${memberId}`);
        continue;
      }
      const member = parsed.nodes.find((node) => node.id === memberId);
      if (member?.subgraphId !== subgraph.id) {
        problems.push(
          `node ${memberId} does not have consistent subgraph membership`
        );
      }
    }
  }

  for (const node of parsed.nodes) {
    if (node.subgraphId !== null && !subgraphIds.has(node.subgraphId)) {
      problems.push(`node ${node.id} references missing subgraph ${node.subgraphId}`);
    }
  }

  for (const [index, span] of parsed.protectedSpans.entries()) {
    validateRange(source, span.range, `protected span ${index}`, problems);
    if (source.slice(span.range.start, span.range.end) !== span.text) {
      problems.push(`protected span ${index} text does not match source`);
    }
  }

  return problems;
}

function validateRange(
  source: string,
  range: SourceRange,
  label: string,
  problems: string[]
): void {
  for (const error of validateSourceRange(source, range)) {
    problems.push(`${label}: ${error.message}`);
  }
}

function containsRange(outer: SourceRange, inner: SourceRange): boolean {
  return outer.start <= inner.start && inner.end <= outer.end;
}

function compareProtectedSpanContents(
  original: readonly ProtectedSpan[],
  candidate: readonly ProtectedSpan[]
): string[] {
  const problems: string[] = [];
  if (original.length !== candidate.length) {
    problems.push(
      `protected span count changed from ${original.length} to ${candidate.length}`
    );
  }

  const count = Math.min(original.length, candidate.length);
  for (let index = 0; index < count; index += 1) {
    const expected = original[index];
    const actual = candidate[index];
    if (!expected || !actual) {
      continue;
    }
    if (actual.reason !== expected.reason || actual.text !== expected.text) {
      problems.push(`protected span ${index} changed`);
    }
  }

  return problems;
}
function compareProtectedSpans(
  original: readonly ProtectedSpan[],
  candidate: readonly ProtectedSpan[],
  appliedEdits: readonly AppliedSourceEdit[]
): string[] {
  const problems: string[] = [];
  if (original.length !== candidate.length) {
    problems.push(
      `protected span count changed from ${original.length} to ${candidate.length}`
    );
  }

  const count = Math.min(original.length, candidate.length);
  for (let index = 0; index < count; index += 1) {
    const expected = original[index];
    const actual = candidate[index];
    if (!expected || !actual) {
      continue;
    }
    const expectedStart = shiftedOffset(expected.range.start, appliedEdits);
    const expectedEnd = expectedStart + expected.text.length;
    if (
      actual.reason !== expected.reason ||
      actual.text !== expected.text ||
      actual.range.start !== expectedStart ||
      actual.range.end !== expectedEnd
    ) {
      problems.push(`protected span ${index} moved or changed`);
    }
  }

  return problems;
}

function shiftedOffset(
  offset: number,
  appliedEdits: readonly AppliedSourceEdit[]
): number {
  let delta = 0;
  for (const item of appliedEdits) {
    if (item.sourceRange.end <= offset) {
      delta +=
        item.outputRange.end -
        item.outputRange.start -
        (item.sourceRange.end - item.sourceRange.start);
    }
  }
  return offset + delta;
}

function findNewForbiddenMetadata(
  originalSource: string,
  candidateSource: string
): string | null {
  const originalCount = countMetadataMarkers(originalSource);
  const candidateCount = countMetadataMarkers(candidateSource);
  if (candidateCount <= originalCount) {
    return null;
  }
  return `metadata marker count increased from ${originalCount} to ${candidateCount}`;
}

function countMetadataMarkers(source: string): number {
  let count = 0;
  for (const pattern of PRIVATE_METADATA_PATTERNS) {
    count += Array.from(source.matchAll(pattern)).length;
  }
  return count;
}

function createError(
  code: VisualValidationError["code"],
  stage: VisualValidationError["stage"],
  message: string,
  sourceErrors?: VisualValidationError["sourceErrors"],
  technicalMessage?: string
): VisualValidationError {
  return {
    code,
    stage,
    message,
    sourceErrors,
    technicalMessage
  };
}

function failure(
  candidateSource: string,
  error: VisualValidationError
): VisualValidationResult {
  return {
    ok: false,
    candidateSource,
    appliedEdits: [],
    errors: [error]
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
