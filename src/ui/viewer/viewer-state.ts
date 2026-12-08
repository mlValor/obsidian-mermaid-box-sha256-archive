export type ViewerFitMode =
  | "default"
  | "actual"
  | "fit-width"
  | "fit-page"
  | "manual";

export interface ViewerContentSize {
  readonly width: number;
  readonly height: number;
}

export interface ViewerViewportState {
  /**
   * User zoom relative to Mermaid's default layout. The default layout itself
   * may scale a wide diagram down, so this remains 1 at the initial 100% view.
   */
  readonly scale: number;
  /**
   * Scale needed to reproduce Mermaid's width: 100%; max-width behavior.
   */
  readonly baseScale: number;
  readonly translateX: number;
  readonly translateY: number;
  readonly fitMode: ViewerFitMode;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly contentWidth: number;
  readonly contentHeight: number;
}

export interface ViewerFitOptions {
  readonly horizontalPadding?: number;
  readonly verticalPadding?: number;
  readonly minHeight?: number;
  readonly maxHeight?: number;
  readonly allowUpscale?: boolean;
}

export interface ViewerFitResult {
  readonly state: ViewerViewportState;
  readonly scaledWidth: number;
  readonly scaledHeight: number;
}

const DEFAULT_HORIZONTAL_PADDING = 0;
const DEFAULT_VERTICAL_PADDING = 0;
const DEFAULT_NATURAL_MIN_HEIGHT = 48;
const DEFAULT_FIT_MIN_HEIGHT = 220;
const DEFAULT_FIT_MAX_HEIGHT = 560;
const MIN_FIT_SCALE = 0.001;
export const VIEWPORT_MIN_SCALE = 0.1;
export const VIEWPORT_MAX_SCALE = 4;
const MAX_FIT_SCALE = VIEWPORT_MAX_SCALE;

export function createInitialViewerState(): ViewerViewportState {
  return {
    scale: 1,
    baseScale: 1,
    translateX: 0,
    translateY: 0,
    fitMode: "default",
    viewportWidth: 0,
    viewportHeight: DEFAULT_NATURAL_MIN_HEIGHT,
    contentWidth: 0,
    contentHeight: 0
  };
}

/**
 * Mirrors Mermaid's default SVG sizing: width is 100% of the available space,
 * capped at the diagram's intrinsic width. This shrinks wide diagrams but never
 * enlarges narrow diagrams beyond their native size.
 */
export function calculateMermaidDefaultViewport(
  content: ViewerContentSize,
  viewportWidth: number,
  options: ViewerFitOptions = {}
): ViewerFitResult {
  const horizontalPadding = normalizeNonNegative(
    options.horizontalPadding,
    DEFAULT_HORIZONTAL_PADDING
  );
  const verticalPadding = normalizeNonNegative(
    options.verticalPadding,
    DEFAULT_VERTICAL_PADDING
  );
  const minHeight = normalizePositive(
    options.minHeight,
    DEFAULT_NATURAL_MIN_HEIGHT
  );
  const measuredViewportWidth = normalizePositive(viewportWidth, 1);
  const contentWidth = normalizePositive(content.width, 0);
  const contentHeight = normalizePositive(content.height, 0);

  if (contentWidth <= 0 || contentHeight <= 0) {
    return {
      state: {
        ...createInitialViewerState(),
        viewportWidth: measuredViewportWidth,
        viewportHeight: Math.round(minHeight)
      },
      scaledWidth: 0,
      scaledHeight: 0
    };
  }

  const baseScale = calculateMermaidBaseScale(
    contentWidth,
    measuredViewportWidth,
    horizontalPadding
  );
  const scaledWidth = contentWidth * baseScale;
  const scaledHeight = contentHeight * baseScale;
  const viewportHeight = Math.max(
    minHeight,
    Math.round(scaledHeight + verticalPadding * 2)
  );

  return {
    state: {
      scale: 1,
      baseScale,
      translateX: (measuredViewportWidth - scaledWidth) / 2,
      translateY: Math.max(
        verticalPadding,
        (viewportHeight - scaledHeight) / 2
      ),
      fitMode: "default",
      viewportWidth: measuredViewportWidth,
      viewportHeight,
      contentWidth,
      contentHeight
    },
    scaledWidth,
    scaledHeight
  };
}

export function calculateFitWidthViewport(
  content: ViewerContentSize,
  viewportWidth: number,
  options: ViewerFitOptions = {}
): ViewerFitResult {
  return calculateFittedWidthViewport(content, viewportWidth, options);
}

export function calculateFitPageViewport(
  content: ViewerContentSize,
  viewportWidth: number,
  viewportHeight: number,
  options: ViewerFitOptions = {}
): ViewerFitResult {
  const horizontalPadding = normalizeNonNegative(
    options.horizontalPadding,
    DEFAULT_HORIZONTAL_PADDING
  );
  const verticalPadding = normalizeNonNegative(
    options.verticalPadding,
    DEFAULT_VERTICAL_PADDING
  );
  const measuredViewportWidth = normalizePositive(viewportWidth, 1);
  const measuredViewportHeight = normalizePositive(viewportHeight, 1);
  const contentWidth = normalizePositive(content.width, 0);
  const contentHeight = normalizePositive(content.height, 0);

  if (contentWidth <= 0 || contentHeight <= 0) {
    return {
      state: {
        ...createInitialViewerState(),
        fitMode: "fit-page",
        viewportWidth: measuredViewportWidth,
        viewportHeight: measuredViewportHeight
      },
      scaledWidth: 0,
      scaledHeight: 0
    };
  }

  const availableWidth = Math.max(
    1,
    measuredViewportWidth - horizontalPadding * 2
  );
  const availableHeight = Math.max(
    1,
    measuredViewportHeight - verticalPadding * 2
  );
  const fitScale = Math.min(
    availableWidth / contentWidth,
    availableHeight / contentHeight
  );
  const displayScale = clamp(
    options.allowUpscale === true ? fitScale : Math.min(1, fitScale),
    MIN_FIT_SCALE,
    MAX_FIT_SCALE
  );
  const scaledWidth = contentWidth * displayScale;
  const scaledHeight = contentHeight * displayScale;

  return {
    state: {
      scale: displayScale,
      baseScale: 1,
      translateX: (measuredViewportWidth - scaledWidth) / 2,
      translateY: (measuredViewportHeight - scaledHeight) / 2,
      fitMode: "fit-page",
      viewportWidth: measuredViewportWidth,
      viewportHeight: measuredViewportHeight,
      contentWidth,
      contentHeight
    },
    scaledWidth,
    scaledHeight
  };
}

function calculateFittedWidthViewport(
  content: ViewerContentSize,
  viewportWidth: number,
  options: ViewerFitOptions
): ViewerFitResult {
  const horizontalPadding = normalizeNonNegative(
    options.horizontalPadding,
    DEFAULT_HORIZONTAL_PADDING
  );
  const verticalPadding = normalizeNonNegative(
    options.verticalPadding,
    DEFAULT_VERTICAL_PADDING
  );
  const minHeight = normalizePositive(options.minHeight, DEFAULT_FIT_MIN_HEIGHT);
  const maxHeight = Math.max(
    minHeight,
    normalizePositive(options.maxHeight, DEFAULT_FIT_MAX_HEIGHT)
  );
  const measuredViewportWidth = normalizePositive(viewportWidth, 1);
  const contentWidth = normalizePositive(content.width, 0);
  const contentHeight = normalizePositive(content.height, 0);

  if (contentWidth <= 0 || contentHeight <= 0) {
    return {
      state: {
        ...createInitialViewerState(),
        fitMode: "fit-width",
        viewportWidth: measuredViewportWidth,
        viewportHeight: Math.round(minHeight)
      },
      scaledWidth: 0,
      scaledHeight: 0
    };
  }

  const availableWidth = Math.max(
    1,
    measuredViewportWidth - horizontalPadding * 2
  );
  const widthScale = availableWidth / contentWidth;
  const unclampedDisplayScale =
    options.allowUpscale === true
      ? widthScale
      : Math.min(1, widthScale);
  const displayScale = clamp(
    unclampedDisplayScale,
    MIN_FIT_SCALE,
    MAX_FIT_SCALE
  );
  const baseScale = calculateMermaidBaseScale(
    contentWidth,
    measuredViewportWidth,
    horizontalPadding
  );
  const scale = displayScale / baseScale;
  const scaledWidth = contentWidth * displayScale;
  const scaledHeight = contentHeight * displayScale;
  const viewportHeight = Math.round(
    clamp(scaledHeight + verticalPadding * 2, minHeight, maxHeight)
  );

  return {
    state: {
      scale,
      baseScale,
      translateX: (measuredViewportWidth - scaledWidth) / 2,
      translateY: Math.max(0, (viewportHeight - scaledHeight) / 2),
      fitMode: "fit-width",
      viewportWidth: measuredViewportWidth,
      viewportHeight,
      contentWidth,
      contentHeight
    },
    scaledWidth,
    scaledHeight
  };
}

export function calculateZoomedViewportState(
  state: ViewerViewportState,
  requestedScale: number,
  anchorX: number,
  anchorY: number
): ViewerViewportState {
  if (state.scale <= 0 || state.contentWidth <= 0 || state.contentHeight <= 0) {
    return state;
  }

  const baseScale = normalizePositive(state.baseScale, 1);
  const currentDisplayScale = baseScale * state.scale;
  const scale = clampViewportScale(requestedScale, state.scale);
  const contentX = (anchorX - state.translateX) / currentDisplayScale;
  const contentY = (anchorY - state.translateY) / currentDisplayScale;
  const nextDisplayScale = baseScale * scale;

  return {
    ...state,
    scale,
    translateX: anchorX - contentX * nextDisplayScale,
    translateY: anchorY - contentY * nextDisplayScale,
    fitMode: "manual"
  };
}

export function getViewerDisplayScale(state: ViewerViewportState): number {
  return normalizePositive(state.baseScale, 1) * state.scale;
}

export function clampViewportScale(scale: number, fallback = 1): number {
  return clamp(
    normalizePositive(scale, fallback),
    VIEWPORT_MIN_SCALE,
    VIEWPORT_MAX_SCALE
  );
}

function calculateMermaidBaseScale(
  contentWidth: number,
  viewportWidth: number,
  horizontalPadding: number
): number {
  const availableWidth = Math.max(1, viewportWidth - horizontalPadding * 2);
  return clamp(
    Math.min(1, availableWidth / contentWidth),
    MIN_FIT_SCALE,
    1
  );
}

function normalizePositive(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

function normalizeNonNegative(
  value: number | undefined,
  fallback: number
): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : fallback;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
