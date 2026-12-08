import type { MermaidBlockLocation } from "../../types/editor";
import type {
  LocatedMermaidBlock,
  MermaidBlockLocateResult,
  MermaidBlockReplacementResult
} from "../../types/visual-save";
import { readMermaidSourceSlice } from "./fenced-source";

const OPEN_FENCE_PATTERN = /^ {0,3}(`{3,}|~{3,})[ \t]*mermaid(?:[ \t]+.*)?$/i;
const CLOSE_FENCE_PATTERN = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

interface DocumentLine {
  readonly number: number;
  readonly start: number;
  readonly end: number;
  readonly nextStart: number;
  readonly text: string;
}

/**
 * Finds a standard Mermaid fenced block in a Markdown document. The returned
 * source excludes one structural newline immediately before the closing fence;
 * this keeps UI source text stable while replacement still preserves the fence.
 */
export function locateMermaidBlock(
  documentText: string,
  location: MermaidBlockLocation,
  expectedSource?: string
): MermaidBlockLocateResult {
  const blocks = scanMermaidBlocks(documentText);
  const exactBlock = selectExactBlock(blocks, location);
  if (exactBlock) {
    return selectExpectedSource(exactBlock, expectedSource, location.filePath);
  }

  const lineBlock = selectLineBlock(blocks, location);
  if (lineBlock) {
    return selectExpectedSource(lineBlock, expectedSource, location.filePath);
  }

  const searchRange = resolveSearchRange(documentText, location);
  if (!searchRange) {
    return {
      ok: false,
      code: "invalid_location",
      message: "The Mermaid block location is missing usable line or character offsets."
    };
  }

  const candidates = blocks.filter(
    (candidate) =>
      candidate.block.blockFrom >= searchRange.start &&
      candidate.block.blockTo <= searchRange.end
  );
  if (candidates.length === 0) {
    return {
      ok: false,
      code: "block_not_found",
      message: "The Mermaid block no longer exists at the recorded location."
    };
  }

  return selectExpectedSource(candidates, expectedSource, location.filePath);
}

export function replaceLocatedMermaidBlock(
  documentText: string,
  located: LocatedMermaidBlock,
  candidateSource: string
): MermaidBlockReplacementResult {
  const { block } = located;
  if (
    block.sourceFrom < block.blockFrom ||
    block.sourceTo < block.sourceFrom ||
    block.sourceTo > block.blockTo ||
    block.blockTo > documentText.length
  ) {
    return {
      ok: false,
      code: "invalid_block",
      message: "The located Mermaid source range is outside the document."
    };
  }

  const delta = candidateSource.length - (block.sourceTo - block.sourceFrom);
  const documentWithCandidate =
    documentText.slice(0, block.sourceFrom) +
    candidateSource +
    documentText.slice(block.sourceTo);
  const nextLocation: MermaidBlockLocation = {
    ...block,
    blockTo: block.blockTo + delta,
    sourceTo: block.sourceFrom + candidateSource.length,
    lineStart: undefined,
    lineEnd: undefined
  };
  const verified = locateMermaidBlock(
    documentWithCandidate,
    nextLocation,
    candidateSource
  );
  if (!verified.ok) {
    return {
      ok: false,
      code: "invalid_block",
      message: `The candidate would not remain inside one valid Mermaid block: ${verified.message}`
    };
  }

  return {
    ok: true,
    replacement: {
      documentText: documentWithCandidate,
      located: verified.located
    }
  };
}

export function createMermaidBlockRevision(
  location: MermaidBlockLocation,
  source: string
): string {
  // The revision identifies the source contract, not the whole note. Edits
  // outside the block remain safe because the transaction re-locates and
  // replaces only the recorded source range.
  return `fnv1a:${hashString(`${location.filePath}\u0000${source}`)}`;
}

function scanMermaidBlocks(documentText: string): readonly LocatedMermaidBlock[] {
  const lines = scanLines(documentText);
  const blocks: LocatedMermaidBlock[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const opening = lines[index];
    if (!opening) {
      continue;
    }
    const openingMatch = opening.text.match(OPEN_FENCE_PATTERN);
    if (!openingMatch) {
      continue;
    }

    const fence = openingMatch[1];
    const fenceCharacter = fence[0];
    for (let closingIndex = index + 1; closingIndex < lines.length; closingIndex += 1) {
      const closing = lines[closingIndex];
      if (!closing) {
        continue;
      }
      const closingMatch = closing.text.match(CLOSE_FENCE_PATTERN);
      if (
        !closingMatch ||
        closingMatch[1][0] !== fenceCharacter ||
        closingMatch[1].length < fence.length
      ) {
        continue;
      }

      const sourceSlice = readMermaidSourceSlice(
        documentText,
        opening.nextStart,
        closing.start
      );
      blocks.push({
        block: {
          filePath: "",
          blockFrom: opening.start,
          blockTo: closing.end,
          sourceFrom: sourceSlice.sourceFrom,
          sourceTo: sourceSlice.sourceTo,
          lineStart: opening.number,
          lineEnd: closing.number
        },
        source: sourceSlice.text
      });
      index = closingIndex;
      break;
    }
  }

  return blocks;
}

function selectExactBlock(
  blocks: readonly LocatedMermaidBlock[],
  location: MermaidBlockLocation
): readonly LocatedMermaidBlock[] | null {
  if (location.blockTo <= location.blockFrom) {
    return null;
  }
  const exact = blocks.filter(
    (candidate) =>
      candidate.block.blockFrom === location.blockFrom &&
      candidate.block.blockTo === location.blockTo
  );
  return exact.length > 0 ? exact : null;
}

function selectLineBlock(
  blocks: readonly LocatedMermaidBlock[],
  location: MermaidBlockLocation
): readonly LocatedMermaidBlock[] | null {
  if (location.lineStart === undefined || location.lineEnd === undefined) {
    return null;
  }
  const exact = blocks.filter(
    (candidate) =>
      candidate.block.lineStart === location.lineStart &&
      candidate.block.lineEnd === location.lineEnd
  );
  if (exact.length > 0) {
    return exact;
  }

  const containing = blocks.filter(
    (candidate) =>
      candidate.block.lineStart !== undefined &&
      candidate.block.lineEnd !== undefined &&
      candidate.block.lineStart >= location.lineStart! &&
      candidate.block.lineEnd <= location.lineEnd!
  );
  return containing.length > 0 ? containing : null;
}

function resolveSearchRange(
  documentText: string,
  location: MermaidBlockLocation
): { readonly start: number; readonly end: number } | null {
  if (
    location.blockFrom >= 0 &&
    location.blockTo > location.blockFrom &&
    location.blockTo <= documentText.length
  ) {
    return { start: location.blockFrom, end: location.blockTo };
  }

  if (location.lineStart === undefined || location.lineEnd === undefined) {
    return null;
  }

  const lines = scanLines(documentText);
  const startLine = lines[location.lineStart];
  const endLine = lines[location.lineEnd];
  if (!startLine || !endLine || location.lineEnd < location.lineStart) {
    return null;
  }
  return { start: startLine.start, end: endLine.end };
}

function selectExpectedSource(
  candidates: readonly LocatedMermaidBlock[],
  expectedSource: string | undefined,
  filePath: string
): MermaidBlockLocateResult {
  if (candidates.length === 0) {
    return {
      ok: false,
      code: "block_not_found",
      message: "The Mermaid block no longer exists at the recorded location."
    };
  }

  if (expectedSource === undefined) {
    if (candidates.length > 1) {
      return {
        ok: false,
        code: "ambiguous_block",
        message: "More than one Mermaid block matches the recorded location."
      };
    }
    const candidate = candidates[0];
    if (!candidate) {
      return {
        ok: false,
        code: "block_not_found",
        message: "The Mermaid block no longer exists at the recorded location."
      };
    }
    return { ok: true, located: withFilePath(candidate, filePath) };
  }

  const matching = candidates.filter(
    (candidate) => candidate.source === expectedSource
  );
  if (matching.length === 1) {
    const candidate = matching[0];
    if (candidate) {
      return { ok: true, located: withFilePath(candidate, filePath) };
    }
  }
  if (matching.length > 1) {
    return {
      ok: false,
      code: "ambiguous_block",
      message: "More than one Mermaid block has the recorded source."
    };
  }

  return {
    ok: false,
    code: "source_changed",
    message: "The Mermaid block source changed after visual editing began.",
    currentSource: candidates[0]?.source
  };
}

function withFilePath(
  located: LocatedMermaidBlock,
  filePath: string
): LocatedMermaidBlock {
  return {
    block: {
      ...located.block,
      filePath
    },
    source: located.source
  };
}

function scanLines(documentText: string): readonly DocumentLine[] {
  const lines: DocumentLine[] = [];
  let start = 0;
  let number = 0;

  while (start <= documentText.length) {
    let end = start;
    while (
      end < documentText.length &&
      documentText[end] !== "\n" &&
      documentText[end] !== "\r"
    ) {
      end += 1;
    }

    let nextStart = end;
    if (documentText[end] === "\r" && documentText[end + 1] === "\n") {
      nextStart = end + 2;
    } else if (
      documentText[end] === "\r" ||
      documentText[end] === "\n"
    ) {
      nextStart = end + 1;
    }

    lines.push({
      number,
      start,
      end,
      nextStart,
      text: documentText.slice(start, end)
    });

    if (nextStart <= start || nextStart > documentText.length) {
      break;
    }
    start = nextStart;
    number += 1;
  }

  return lines;
}

function hashString(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
