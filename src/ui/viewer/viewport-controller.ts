import {
  calculateFitWidthViewport,
  calculateMermaidDefaultViewport,
  calculateZoomedViewportState,
  clampViewportScale,
  createInitialViewerState,
  getViewerDisplayScale,
  type ViewerViewportState
} from "./viewer-state";

export interface PointerInteractionSnapshot {
  readonly pointerDown: boolean;
  readonly pointerId: number | null;
  readonly dragDistance: number;
  readonly dragging: boolean;
  readonly spacePressed: boolean;
}

export interface ViewportControllerOptions {
  readonly dragThreshold?: number;
  readonly onStateChange?: (state: ViewerViewportState) => void;
}

interface PointerPosition {
  readonly x: number;
  readonly y: number;
}

const DEFAULT_DRAG_THRESHOLD = 5;
const DEFAULT_ZOOM_STEP = 1.2;
const MIN_WHEEL_ZOOM_FACTOR = 0.5;
const MAX_WHEEL_ZOOM_FACTOR = 2;
const WHEEL_ZOOM_SENSITIVITY = 0.0015;
const BLOCKED_INTERACTIVE_TARGETS = [
  "a",
  "button",
  "input",
  "textarea",
  "select",
  "option",
  "[contenteditable='true']",
  ".mermaid-box-viewer-toolbar",
  ".mermaid-box-viewer-footer",
  "[data-mermaid-box-block-gesture]"
].join(",");
const INTERACTIVE_BLOCKED_TARGETS = BLOCKED_INTERACTIVE_TARGETS;

export class ViewportController {
  private readonly viewportElement: HTMLElement;
  private readonly renderedElement: HTMLElement;
  private readonly dragThreshold: number;

  private readonly onStateChange:
    | ((state: ViewerViewportState) => void)
    | undefined;
  private state = createInitialViewerState();
  private pointerDown = false;
  private pointerId: number | null = null;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private pointerStartTranslateX = 0;
  private pointerStartTranslateY = 0;
  private dragDistance = 0;
  private dragging = false;
  private spacePressed = false;
  private suppressNextClick = false;
  private clickSuppressionTimer: number | null = null;
  private transformFrame: number | null = null;
  private paintRefreshTimer: number | null = null;
  private enabled = false;
  private gestureInteractionEnabled = false;
  private destroyed = false;
  private endingPointer = false;
  private pointerUsesMouseCursor = false;
  private readonly activeTouchPointers = new Map<number, PointerPosition>();
  private pinchActive = false;
  private pinchInitialDistance = 0;
  private pinchInitialScale = 1;
  private pinchInitialTranslateX = 0;
  private pinchInitialTranslateY = 0;
  private pinchAnchorContentX = 0;
  private pinchAnchorContentY = 0;

  constructor(
    viewportElement: HTMLElement,
    renderedElement: HTMLElement,
    options: ViewportControllerOptions = {}
  ) {
    this.viewportElement = viewportElement;
    this.renderedElement = renderedElement;
    this.dragThreshold = normalizeDragThreshold(options.dragThreshold);
    this.onStateChange = options.onStateChange;

    document.addEventListener("pointerdown", this.handlePointerDown, true);
    document.addEventListener("pointermove", this.handlePointerMove, true);
    document.addEventListener("pointerup", this.handlePointerUp, true);
    document.addEventListener(
      "pointercancel",
      this.handlePointerCancel,
      true
    );
    document.addEventListener(
      "lostpointercapture",
      this.handleLostPointerCapture,
      true
    );
    this.viewportElement.addEventListener("click", this.handleClick, true);
    this.viewportElement.addEventListener("auxclick", this.handleClick, true);
    document.addEventListener("wheel", this.handleWheel, {
      passive: false,
      capture: true
    });
    this.viewportElement.addEventListener("keydown", this.handleKeyDown);
    this.viewportElement.addEventListener("keyup", this.handleKeyUp);
    this.viewportElement.addEventListener("blur", this.handleBlur);
    window.addEventListener("blur", this.handleWindowBlur);
  }

  get interaction(): PointerInteractionSnapshot {
    return {
      pointerDown: this.pointerDown,
      pointerId: this.pointerId,
      dragDistance: this.dragDistance,
      dragging: this.dragging,
      spacePressed: this.spacePressed
    };
  }

  get layoutState(): ViewerViewportState {
    return this.state;
  }

  setLayoutState(state: ViewerViewportState): void {
    if (this.destroyed) {
      return;
    }

    this.cancelPointer();
    this.setState(state);
  }

  setEnabled(enabled: boolean): void {
    if (this.destroyed) {
      return;
    }

    this.enabled = enabled;
    this.viewportElement.classList.toggle("is-interactive", enabled);
    this.viewportElement.tabIndex = enabled ? 0 : -1;
    this.updateGestureInteractionClass();
    if (!enabled) {
      this.cancelPointer();
      this.spacePressed = false;
      this.updateCursorState();
    }
  }

  setGestureInteractionEnabled(enabled: boolean): void {
    if (this.destroyed) {
      return;
    }

    this.gestureInteractionEnabled = enabled;
    this.updateGestureInteractionClass();
    if (!enabled) {
      this.cancelPointer();
      this.spacePressed = false;
      this.updateCursorState();
    }
  }

  zoomIn(factor = DEFAULT_ZOOM_STEP): void {
    this.zoomFromViewportCenter(this.state.scale * factor);
  }

  zoomOut(factor = DEFAULT_ZOOM_STEP): void {
    this.zoomFromViewportCenter(this.state.scale / factor);
  }

  setScale(scale: number): void {
    this.zoomFromViewportCenter(scale);
  }

  fitWidth(): void {
    if (
      !this.enabled ||
      this.state.contentWidth <= 0 ||
      this.state.contentHeight <= 0
    ) {
      return;
    }

    const fit = calculateFitWidthViewport(
      { width: this.state.contentWidth, height: this.state.contentHeight },
      this.state.viewportWidth
    );
    this.setState({
      ...fit.state,
      viewportHeight: this.state.viewportHeight,
      translateY: Math.max(
        0,
        (this.state.viewportHeight - fit.scaledHeight) / 2
      )
    });
  }

  setActualSize(): void {
    if (
      !this.enabled ||
      this.state.contentWidth <= 0 ||
      this.state.contentHeight <= 0
    ) {
      return;
    }

    const baseScale = Math.max(0.001, this.state.baseScale);
    this.setState({
      ...this.state,
      scale: 1 / baseScale,
      translateX: Math.max(
        0,
        (this.state.viewportWidth - this.state.contentWidth) / 2
      ),
      translateY: Math.max(
        0,
        (this.state.viewportHeight - this.state.contentHeight) / 2
      ),
      fitMode: "actual"
    });
  }

  resetView(): void {
    if (
      !this.enabled ||
      this.state.contentWidth <= 0 ||
      this.state.contentHeight <= 0
    ) {
      return;
    }

    const layout = calculateMermaidDefaultViewport(
      { width: this.state.contentWidth, height: this.state.contentHeight },
      this.state.viewportWidth
    );
    this.setState({
      ...layout.state,
      viewportHeight: this.state.viewportHeight
    });
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }

    this.destroyed = true;
    this.cancelPointer();
    this.clearClickSuppression();
    if (this.transformFrame !== null) {
      window.cancelAnimationFrame(this.transformFrame);
      this.transformFrame = null;
    }
    if (this.paintRefreshTimer !== null) {
      window.clearTimeout(this.paintRefreshTimer);
      this.paintRefreshTimer = null;
    }
    document.removeEventListener(
      "pointerdown",
      this.handlePointerDown,
      true
    );
    document.removeEventListener(
      "pointermove",
      this.handlePointerMove,
      true
    );
    document.removeEventListener(
      "pointerup",
      this.handlePointerUp,
      true
    );
    document.removeEventListener(
      "pointercancel",
      this.handlePointerCancel,
      true
    );
    document.removeEventListener(
      "lostpointercapture",
      this.handleLostPointerCapture,
      true
    );
    this.viewportElement.removeEventListener("click", this.handleClick, true);
    this.viewportElement.removeEventListener("auxclick", this.handleClick, true);
    document.removeEventListener("wheel", this.handleWheel, true);
    this.viewportElement.removeEventListener("keydown", this.handleKeyDown);
    this.viewportElement.removeEventListener("keyup", this.handleKeyUp);
    this.viewportElement.removeEventListener("blur", this.handleBlur);
    window.removeEventListener("blur", this.handleWindowBlur);
    this.viewportElement.classList.remove(
      "is-interactive",
      "is-gesture-enabled",
      "is-dragging",
      "is-pan-ready",
      "is-pointer-down"
    );
    this.viewportElement.removeAttribute("tabindex");
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (
      !this.enabled ||
      !this.gestureInteractionEnabled ||
      this.destroyed ||
      !this.isEventInsideViewport(event)
    ) {
      return;
    }

    if (event.pointerType === "touch") {
      if (this.isBlockedInteractiveTarget(event.target)) {
        return;
      }
      this.beginTouchPointer(event);
      return;
    }

    if (this.pointerDown || !this.shouldStartPointerDrag(event)) {
      return;
    }

    event.stopPropagation();
    if (event.button === 1) {
      event.preventDefault();
    }
    this.beginSinglePointer(event);
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this.isEventInsideViewport(event)) {
      return;
    }

    if (event.pointerType === "touch" && this.activeTouchPointers.has(event.pointerId)) {
      this.activeTouchPointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY
      });
      if (this.pinchActive) {
        this.updatePinchGesture();
        event.preventDefault();
        return;
      }
    }

    if (!this.pointerDown || event.pointerId !== this.pointerId) {
      return;
    }

    const deltaX = event.clientX - this.pointerStartX;
    const deltaY = event.clientY - this.pointerStartY;
    this.dragDistance = Math.hypot(deltaX, deltaY);
    if (!this.dragging && this.dragDistance >= this.dragThreshold) {
      this.dragging = true;
      // Capture only after a real drag starts. Capturing on pointerdown routes
      // the following click to the viewport and can swallow node selection.
      this.capturePointer(event.pointerId);
      this.updateCursorState();
    }

    if (!this.dragging) {
      return;
    }

    event.stopPropagation();
    event.preventDefault();
    this.setState({
      ...this.state,
      fitMode: "manual",
      translateX: this.pointerStartTranslateX + deltaX,
      translateY: this.pointerStartTranslateY + deltaY
    });
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (!this.isEventInsideViewport(event)) {
      return;
    }

    if (event.pointerType === "touch" && this.activeTouchPointers.has(event.pointerId)) {
      const wasDragging = this.dragging || this.pinchActive;
      this.activeTouchPointers.delete(event.pointerId);
      this.endPointer();
      if (wasDragging) {
        this.suppressClickAfterDrag();
      }
      return;
    }

    if (!this.pointerDown || event.pointerId !== this.pointerId) {
      return;
    }

    const wasDragging = this.dragging;
    event.stopPropagation();
    this.endPointer();
    if (wasDragging) {
      this.suppressClickAfterDrag();
    }
  };

  private readonly handlePointerCancel = (event: PointerEvent): void => {
    if (!this.isEventInsideViewport(event)) {
      return;
    }

    if (event.pointerType === "touch" && this.activeTouchPointers.has(event.pointerId)) {
      this.activeTouchPointers.delete(event.pointerId);
      this.endPointer();
      return;
    }

    if (this.pointerDown && event.pointerId === this.pointerId) {
      this.endPointer();
    }
  };

  private readonly handleLostPointerCapture = (event: PointerEvent): void => {
    if (!this.isEventInsideViewport(event)) {
      return;
    }

    if (!this.pointerDown || this.endingPointer) {
      return;
    }

    if (event.pointerType === "touch" || event.pointerId === this.pointerId) {
      this.endPointer();
    }
  };

  private readonly handleClick = (event: MouseEvent): void => {
    if (!this.suppressNextClick) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    this.clearClickSuppression();
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    if (
      !this.enabled ||
      !this.gestureInteractionEnabled ||
      !this.isEventInsideViewport(event) ||
      this.isBlockedInteractiveTarget(event.target)
    ) {
      return;
    }

    // The user explicitly enabled canvas interaction, so reserve wheel input
    // for zoom instead of scrolling the surrounding note.
    event.preventDefault();
    event.stopPropagation();
    const rect = this.viewportElement.getBoundingClientRect();
    const anchorX = event.clientX - rect.left;
    const anchorY = event.clientY - rect.top;
    const delta = normalizeWheelDelta(event, this.state.viewportHeight);
    const factor = clamp(
      Math.exp(-delta * WHEEL_ZOOM_SENSITIVITY),
      MIN_WHEEL_ZOOM_FACTOR,
      MAX_WHEEL_ZOOM_FACTOR
    );
    this.setState(
      calculateZoomedViewportState(
        this.state,
        this.state.scale * factor,
        anchorX,
        anchorY
      )
    );
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (
      !this.enabled ||
      !this.gestureInteractionEnabled ||
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) {
      return;
    }

    if (event.code === "Space") {
      this.spacePressed = true;
      event.preventDefault();
      this.updateCursorState();
      return;
    }

    const action = readKeyboardZoomAction(event.key);
    if (action === null) {
      return;
    }

    event.preventDefault();
    if (action === "in") {
      this.zoomIn();
    } else if (action === "out") {
      this.zoomOut();
    } else if (action === "fit") {
      this.resetView();
    } else {
      this.setActualSize();
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    if (event.code !== "Space") {
      return;
    }

    this.spacePressed = false;
    this.updateCursorState();
  };

  private readonly handleBlur = (): void => {
    this.spacePressed = false;
    this.cancelPointer();
    this.updateCursorState();
  };

  private readonly handleWindowBlur = (): void => {
    this.cancelPointer();
  };

  private beginTouchPointer(event: PointerEvent): void {
    event.stopPropagation();
    event.preventDefault();
    this.capturePointer(event.pointerId);
    this.activeTouchPointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    });

    if (this.activeTouchPointers.size === 1) {
      this.beginSinglePointer(event);
      return;
    }

    if (this.activeTouchPointers.size === 2) {
      this.beginPinchGesture();
    }
  }

  private beginSinglePointer(event: PointerEvent): void {
    this.pointerDown = true;
    this.pointerUsesMouseCursor = event.pointerType !== "touch";
    this.pointerId = event.pointerId;
    this.pointerStartX = event.clientX;
    this.pointerStartY = event.clientY;
    this.pointerStartTranslateX = this.state.translateX;
    this.pointerStartTranslateY = this.state.translateY;
    this.dragDistance = 0;
    this.dragging = false;
    this.pinchActive = false;
    this.updateCursorState();
  }

  private beginPinchGesture(): void {
    const points = Array.from(this.activeTouchPointers.values());
    if (points.length < 2) {
      return;
    }

    const first = points[0];
    const second = points[1];
    const midpoint = this.toViewportPoint(
      (first.x + second.x) / 2,
      (first.y + second.y) / 2
    );
    this.pinchInitialDistance = Math.max(1, distance(first, second));
    this.pinchInitialScale = this.state.scale;
    this.pinchInitialTranslateX = this.state.translateX;
    this.pinchInitialTranslateY = this.state.translateY;
    this.pinchAnchorContentX =
      (midpoint.x - this.pinchInitialTranslateX) / this.pinchInitialScale;
    this.pinchAnchorContentY =
      (midpoint.y - this.pinchInitialTranslateY) / this.pinchInitialScale;
    this.pinchActive = true;
    this.pointerDown = true;
    this.dragging = true;
    this.dragDistance = this.pinchInitialDistance;
    this.updateCursorState();
  }

  private updatePinchGesture(): void {
    const points = Array.from(this.activeTouchPointers.values());
    if (points.length < 2 || this.pinchInitialDistance <= 0) {
      return;
    }

    const first = points[0];
    const second = points[1];
    const midpoint = this.toViewportPoint(
      (first.x + second.x) / 2,
      (first.y + second.y) / 2
    );
    const scale = clampViewportScale(
      this.pinchInitialScale * (distance(first, second) / this.pinchInitialDistance),
      this.pinchInitialScale
    );
    this.setState({
      ...this.state,
      scale,
      translateX: midpoint.x - this.pinchAnchorContentX * scale,
      translateY: midpoint.y - this.pinchAnchorContentY * scale,
      fitMode: "manual"
    });
  }

  private toViewportPoint(clientX: number, clientY: number): PointerPosition {
    const rect = this.viewportElement.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  }

  private shouldStartPointerDrag(event: PointerEvent): boolean {
    const target = event.target;
    if (event.pointerType === "pen") {
      return !this.isBlockedInteractiveTarget(target);
    }

    if (event.button !== 0 && event.button !== 1) {
      return false;
    }

    return !this.isBlockedInteractiveTarget(target);
  }

  private isEventInsideViewport(event: Event): boolean {
    return event.target instanceof Node && this.viewportElement.contains(event.target);
  }

  private isBlockedInteractiveTarget(target: EventTarget | null): boolean {
    return isBlockedTarget(
      target,
      INTERACTIVE_BLOCKED_TARGETS,
      this.viewportElement
    );
  }

  private setState(state: ViewerViewportState): void {
    this.state = state;
    this.onStateChange?.(this.state);
    this.scheduleTransformApply();
    this.schedulePaintRefresh();
  }

  private zoomFromViewportCenter(scale: number): void {
    if (
      !this.enabled ||
      this.state.contentWidth <= 0 ||
      this.state.contentHeight <= 0
    ) {
      return;
    }

    const anchorX = this.state.viewportWidth / 2;
    const anchorY = this.state.viewportHeight / 2;
    this.setState(
      calculateZoomedViewportState(this.state, scale, anchorX, anchorY)
    );
  }

  private endPointer(): void {
    if (this.endingPointer) {
      return;
    }

    this.endingPointer = true;
    this.releaseActivePointerCaptures();
    this.activeTouchPointers.clear();
    this.pointerDown = false;
    this.pointerUsesMouseCursor = false;
    this.pointerId = null;
    this.dragDistance = 0;
    this.dragging = false;
    this.pinchActive = false;
    this.pinchInitialDistance = 0;
    this.endingPointer = false;
    this.updateCursorState();
  }

  private cancelPointer(): void {
    this.endPointer();
  }

  private capturePointer(pointerId: number): void {
    try {
      this.viewportElement.setPointerCapture(pointerId);
    } catch {
      // Synthetic events and some host implementations do not expose capture.
    }
  }

  private releaseActivePointerCaptures(): void {
    const pointerIds = new Set<number>(this.activeTouchPointers.keys());
    if (this.pointerId !== null) {
      pointerIds.add(this.pointerId);
    }

    for (const pointerId of pointerIds) {
      if (!this.viewportElement.hasPointerCapture(pointerId)) {
        continue;
      }
      try {
        this.viewportElement.releasePointerCapture(pointerId);
      } catch {
        // Capture may already have been released by the host.
      }
    }
  }

  private updateCursorState(): void {
    const pointerDownWithMouse =
      this.enabled && this.pointerDown && this.pointerUsesMouseCursor;
    this.viewportElement.classList.toggle(
      "is-dragging",
      this.enabled && this.dragging
    );
    this.viewportElement.classList.toggle(
      "is-pointer-down",
      pointerDownWithMouse
    );
  }

  private updateGestureInteractionClass(): void {
    this.viewportElement.classList.toggle(
      "is-gesture-enabled",
      this.enabled && this.gestureInteractionEnabled
    );
  }

  private applyTransform(): void {
    this.renderedElement.style.transform =
      `translate(${this.state.translateX}px, ${this.state.translateY}px) ` +
      `scale(${getViewerDisplayScale(this.state)})`;
  }

  private scheduleTransformApply(): void {
    if (this.transformFrame !== null) {
      return;
    }
    this.transformFrame = window.requestAnimationFrame(() => {
      this.transformFrame = null;
      this.applyTransform();
    });
  }

  private schedulePaintRefresh(): void {
    if (this.paintRefreshTimer !== null) {
      window.clearTimeout(this.paintRefreshTimer);
    }
    this.paintRefreshTimer = window.setTimeout(() => {
      this.paintRefreshTimer = null;
      if (this.destroyed) {
        return;
      }
      this.applyTransform();
      const scale = getViewerDisplayScale(this.state);
      this.renderedElement.style.transform =
        `translate(${this.state.translateX}px, ${this.state.translateY}px) ` +
        `scale(${scale * 1.000001})`;
      this.renderedElement.getBoundingClientRect();
      window.requestAnimationFrame(() => {
        if (!this.destroyed) {
          this.applyTransform();
        }
      });
    }, 80);
  }

  private suppressClickAfterDrag(): void {
    this.suppressNextClick = true;
    if (this.clickSuppressionTimer !== null) {
      window.clearTimeout(this.clickSuppressionTimer);
    }
    this.clickSuppressionTimer = window.setTimeout(() => {
      this.clickSuppressionTimer = null;
      this.suppressNextClick = false;
    }, 0);
  }

  private clearClickSuppression(): void {
    this.suppressNextClick = false;
    if (this.clickSuppressionTimer !== null) {
      window.clearTimeout(this.clickSuppressionTimer);
      this.clickSuppressionTimer = null;
    }
  }
}

type KeyboardZoomAction = "in" | "out" | "fit" | "actual";

function readKeyboardZoomAction(key: string): KeyboardZoomAction | null {
  if (key === "+" || key === "=") {
    return "in";
  }
  if (key === "-" || key === "_") {
    return "out";
  }
  if (key === "0") {
    return "fit";
  }
  if (key === "1") {
    return "actual";
  }
  return null;
}

function normalizeWheelDelta(event: WheelEvent, viewportHeight: number): number {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
    return event.deltaY * 16;
  }
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
    return event.deltaY * Math.max(1, viewportHeight);
  }
  return event.deltaY;
}

function isBlockedTarget(
  target: EventTarget | null,
  selector: string,
  boundary: Element
): boolean {
  if (!(target instanceof Element)) {
    return false;
  }

  const matched = target.closest(selector);
  return matched !== null && boundary.contains(matched);
}

function normalizeDragThreshold(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : DEFAULT_DRAG_THRESHOLD;
}

function distance(first: PointerPosition, second: PointerPosition): number {
  return Math.hypot(second.x - first.x, second.y - first.y);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
