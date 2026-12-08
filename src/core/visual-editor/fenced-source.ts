export interface MermaidSourceSlice {
  readonly text: string;
  readonly sourceFrom: number;
  readonly sourceTo: number;
}

/**
 * Returns the editable source inside a fenced block while excluding the final
 * structural newline. Source offsets must match the normalized text exactly,
 * because visual sessions validate that invariant before creating a snapshot.
 */
export function readMermaidSourceSlice(
  documentText: string,
  sourceFrom: number,
  sourceTo: number
): MermaidSourceSlice {
  return createMermaidSourceSlice(
    documentText.slice(sourceFrom, sourceTo),
    sourceFrom,
    sourceTo
  );
}

export function createMermaidSourceSlice(
  raw: string,
  sourceFrom: number,
  sourceTo: number
): MermaidSourceSlice {
  const structuralNewline = /(?:\r\n|\r|\n)$/.exec(raw)?.[0] ?? "";
  return {
    text: structuralNewline
      ? raw.slice(0, raw.length - structuralNewline.length)
      : raw,
    sourceFrom,
    sourceTo: sourceTo - structuralNewline.length
  };
}
