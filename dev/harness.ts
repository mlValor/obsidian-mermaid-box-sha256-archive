import {
  createMermaidConfig,
  isDiagramColorTheme,
  renderMermaidSvg,
  type DiagramColorTheme,
  type ObsidianPaletteSnapshot
} from "../src/core/renderer";
import { getStrings } from "../src/core/i18n";
import { createExportFileName } from "../src/ui/export/file-name";
import { rasterizeSvgToPng } from "../src/ui/export/png-export";
import { serializeSvgForExport } from "../src/ui/export/svg-export";
import { parseFlowchart } from "../src/core/visual-editor/flowchart/parser";
import { mapFlowchartSvgEntities } from "../src/ui/mermaid/entity-map";
import { parseMermaidSvg } from "../src/ui/mermaid/svg";
import {
  DiagramViewer,
  type DiagramPngExportRequest,
  type DiagramViewerActions,
  type DiagramViewerLabels
} from "../src/ui/viewer/diagram-viewer";
import type { ViewerViewportState } from "../src/ui/viewer/viewer-state";
import type { HostDownload, HostResult, HostSnapshot } from "../src/types/host";
import { createHarnessMockHost } from "./mock-host";

type HarnessLanguage = "en" | "zh";
type HarnessTheme = "light" | "dark";
type StatusState = "ready" | "loading" | "success" | "error";

interface HarnessDownloadSnapshot {
  readonly fileName: string;
  readonly mimeType: string;
  readonly data: string;
}

interface HarnessPngDownloadInfo {
  readonly fileName: string;
  readonly mimeType: string;
  readonly byteLength: number;
  readonly width: number;
  readonly height: number;
  readonly cornerRgba: readonly [number, number, number, number];
}

interface HarnessObjectUrlStats {
  readonly active: number;
  readonly created: number;
  readonly revoked: number;
}

interface HarnessSvgMappingDiagnostic {
  readonly status: "no_svg" | "mapped" | "degraded";
  readonly compatibility: string;
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly reasons: readonly string[];
}

interface HarnessDiagnostics {
  getCopiedTexts(): readonly string[];
  getDownloads(): readonly HarnessDownloadSnapshot[];
  getPngDownloadInfos(): Promise<readonly HarnessPngDownloadInfo[]>;
  getObjectUrlStats(): HarnessObjectUrlStats;
  getSvgMapping(): HarnessSvgMappingDiagnostic;
}

declare global {
  interface Window {
    __mermaidBoxHarness?: HarnessDiagnostics;
  }
}

interface HarnessFixture {
  source: string;
}

const FIXTURES: Record<string, HarnessFixture> = {
  simple: {
    source: `flowchart TD
    start([Start]) --> parse[Parse input]
    parse --> decision{Valid?}
    decision -->|Yes| done[Render diagram]
    decision -->|No| error[Show readable error]`
  },
  comments: {
    source: `%% Leading comment
flowchart LR

    alpha[Alpha] --> beta[Beta]

    %% Comment between edges
    beta --> gamma[Gamma]`
  },
  unsupported: {
    source: `%%{init: {"theme": "neutral"}}%%
flowchart TB
    subgraph group[Grouped workflow]
        alpha[Alpha] --> beta[Beta]
    end

    classDef accent fill:#2f81f7,color:#ffffff
    class alpha accent`
  },
  wide: {
    source: `flowchart LR
    intake[Intake] --> validate[Validate]
    validate --> normalize[Normalize]
    normalize --> enrich[Enrich]
    enrich --> approve{Approve?}
    approve -->|Yes| publish[Publish]
    approve -->|No| revise[Revise]
    revise --> validate`
  },
  narrow: {
    source: `flowchart TB
    start([Start]) --> step[One narrow column]
    step --> finish([Finish])`
  },
  tall: {
    source: `flowchart TD
    capture[Capture source] --> tokenize[Tokenize block]
    tokenize --> parse[Parse structure]
    parse --> validate[Validate candidate]
    validate --> map[Map SVG entities]
    map --> select[Select node or edge]
    select --> edit[Edit source ranges]
    edit --> preview[Preview candidate]
    preview --> commit[Write transaction]
    commit --> refresh[Refresh diagram]
    refresh --> verify[Verify round trip]
    verify --> done([Done])`
  },
  shapes: {
    source: `flowchart LR
    rectangle[Rectangle]
    rounded(Rounded)
    stadium([Stadium])
    subroutine[[Subroutine]]
    cylinder[(Database)]
    circle((Circle))
    double(((Double circle)))
    asymmetric>Asymmetric]
    diamond{Diamond}
    hexagon{{Hexagon}}
    parallelogramRight[/Parallelogram right/]
    parallelogramLeft[\\Parallelogram left\\]
    trapezoid[/Trapezoid\\]
    trapezoidInverted[\\Inverted trapezoid/]`
  },
  allShapes: {
    source: `flowchart LR
    A01@{ shape: rect, label: "rect" }
    A02@{ shape: rounded, label: "rounded" }
    A03@{ shape: stadium, label: "stadium" }
    A04@{ shape: fr-rect, label: "fr-rect" }
    A05@{ shape: cyl, label: "cyl" }
    A06@{ shape: datastore, label: "datastore" }
    A07@{ shape: folder, label: "folder" }
    A08@{ shape: bucket, label: "bucket" }
    A09@{ shape: console, label: "console" }
    A10@{ shape: browser, label: "browser" }
    A11@{ shape: person, label: "person" }
    A12@{ shape: circle, label: "circle" }
    A13@{ shape: bang, label: "bang" }
    A14@{ shape: cloud, label: "cloud" }
    A15@{ shape: diam, label: "diam" }
    A16@{ shape: hex, label: "hex" }
    A17@{ shape: lean-r, label: "lean-r" }
    A18@{ shape: lean-l, label: "lean-l" }
    A19@{ shape: trap-b, label: "trap-b" }
    A20@{ shape: trap-t, label: "trap-t" }
    A21@{ shape: dbl-circ, label: "dbl-circ" }
    A22@{ shape: text, label: "text" }
    A23@{ shape: notch-rect, label: "notch-rect" }
    A24@{ shape: lin-rect, label: "lin-rect" }
    A25@{ shape: sm-circ, label: "sm-circ" }
    A26@{ shape: fr-circ, label: "fr-circ" }
    A27@{ shape: fork, label: "fork" }
    A28@{ shape: hourglass, label: "hourglass" }
    A29@{ shape: brace, label: "brace" }
    A30@{ shape: brace-r, label: "brace-r" }
    A31@{ shape: braces, label: "braces" }
    A32@{ shape: bolt, label: "bolt" }
    A33@{ shape: doc, label: "doc" }
    A34@{ shape: delay, label: "delay" }
    A35@{ shape: h-cyl, label: "h-cyl" }
    A36@{ shape: lin-cyl, label: "lin-cyl" }
    A37@{ shape: curv-trap, label: "curv-trap" }
    A38@{ shape: div-rect, label: "div-rect" }
    A39@{ shape: tri, label: "tri" }
    A40@{ shape: win-pane, label: "win-pane" }
    A41@{ shape: f-circ, label: "f-circ" }
    A42@{ shape: notch-pent, label: "notch-pent" }
    A43@{ shape: flip-tri, label: "flip-tri" }
    A44@{ shape: sl-rect, label: "sl-rect" }
    A45@{ shape: docs, label: "docs" }
    A46@{ shape: st-rect, label: "st-rect" }
    A47@{ shape: bow-rect, label: "bow-rect" }
    A48@{ shape: cross-circ, label: "cross-circ" }
    A49@{ shape: tag-doc, label: "tag-doc" }
    A50@{ shape: tag-rect, label: "tag-rect" }
    A51@{ shape: flag, label: "flag" }
    A52@{ shape: odd, label: "odd" }
    A53@{ shape: lin-doc, label: "lin-doc" }`
  },
  edges: {
    source: `flowchart TB
    A -->|Solid| B
    B -.->|Dotted| C
    C ==>|Thick| D
    D <--> E
    E o--o F
    F --x G
    G --- H
    H -- Middle --> I
    I --> J -->|Chain| K`
  },
  groups: {
    source: `flowchart LR
    subgraph grp[Request group]
      direction TB
      A[Receive]
      B[Validate]
      A --> B
    end
    C[Respond]
    B --> C`
  },
  groupedChains: {
    source: `flowchart TB
    subgraph ingress["入口与校验"]
      request["用户请求"]
      gateway["API Gateway"]
      auth{"身份有效?"}
      reject["返回 401"]
    end
    subgraph processing["异步处理"]
      quota{"配额充足?"}
      queue[("任务队列")]
      worker["Worker Pool"]
    end
    request --> gateway --> auth
    auth -- 否 --> reject
    auth -- 是 --> quota
    quota -- 是 --> queue
    queue --> worker`
  },
  sequence: {
    source: `sequenceDiagram
    participant User
    participant Web
    participant API
    participant Redis
    User->>Web: 提交订单
    Web->>API: POST /orders
    API->>Redis: GET order
    Redis-->>API: 返回缓存
    API-->>Web: 202 Accepted
    Web-->>User: 显示处理中`
  },
  configured: {
    source: `---
config:
  layout: elk
  flowchart:
    curve: rounded
---
flowchart LR
  A[Start] --> B[Validate] --> C[Publish]`
  },
  protected: {
    source: `flowchart LR
    classDef accent fill:#eef,stroke:#66f
    A[Styled]:::accent --> B[Target]
    class A accent`
  },

  invalid: {
    source: `flowchart TD
    alpha[Unclosed label`
  },
  empty: {
    source: ""
  }
};

const lightPalette: ObsidianPaletteSnapshot = {
  dark: false,
  background: "#ffffff",
  surface: "#f6f6f6",
  surfaceAlt: "#eceff3",
  surfaceHover: "#e3e7ec",
  border: "#cbd5e1",
  text: "#172033",
  muted: "#596579",
  faint: "#8792a4",
  accent: "#635bff",
  accentText: "#ffffff",
  error: "#b42318",
  warning: "#b26a00",
  colors: [
    "#635bff",
    "#e5484d",
    "#f76808",
    "#d4a72c",
    "#30a46c",
    "#00a2c7",
    "#0091ff",
    "#8e4ec6",
    "#e93d82"
  ]
};

const darkPalette: ObsidianPaletteSnapshot = {
  dark: true,
  background: "#0d1117",
  surface: "#161b22",
  surfaceAlt: "#1f2937",
  surfaceHover: "#263244",
  border: "#3b4758",
  text: "#e6edf3",
  muted: "#9aa7b8",
  faint: "#738096",
  accent: "#8b80ff",
  accentText: "#090c12",
  error: "#ff8b82",
  warning: "#f2bb54",
  colors: [
    "#8b80ff",
    "#ff7b72",
    "#ffa657",
    "#e3b341",
    "#7ee2a8",
    "#56d4dd",
    "#79c0ff",
    "#d2a8ff",
    "#ff9bce"
  ]
};

const fixtureSelect = requiredElement<HTMLSelectElement>("fixture");
const colorThemeSelect = requiredElement<HTMLSelectElement>("color-theme");
const languageSelect = requiredElement<HTMLSelectElement>("app-language");
const themeSelect = requiredElement<HTMLSelectElement>("app-theme");
const widthInput = requiredElement<HTMLInputElement>("container-width");
const widthValue = requiredElement<HTMLSpanElement>("width-value");
const sourceInput = requiredElement<HTMLTextAreaElement>("source");
const renderButton = requiredElement<HTMLButtonElement>("render");
const copyButton = requiredElement<HTMLButtonElement>("copy-source");
const downloadButton = requiredElement<HTMLButtonElement>("download-svg");
const notifyButton = requiredElement<HTMLButtonElement>("notify");
const saveButton = requiredElement<HTMLButtonElement>("save");
const cycleViewerButton = requiredElement<HTMLButtonElement>("cycle-viewer");
const statusElement = requiredElement<HTMLDivElement>("status");
const diagramFrame = requiredElement<HTMLDivElement>("diagram-frame");
const diagramHost = requiredElement<HTMLDivElement>("diagram-output");
const sourceOutput = requiredElement<HTMLPreElement>("source-output");
const svgOutput = requiredElement<HTMLPreElement>("svg-output");
const layoutOutput = requiredElement<HTMLPreElement>("layout-output");
const logOutput = requiredElement<HTMLPreElement>("log-output");
const hostOutput = requiredElement<HTMLPreElement>("host-output");

const initialParameters = new URLSearchParams(window.location.search);
const requestedColorTheme = initialParameters.get("colors");
let appLanguage: HarnessLanguage =
  initialParameters.get("language") === "zh" ? "zh" : "en";
let appTheme: HarnessTheme =
  initialParameters.get("theme") === "dark" ? "dark" : "light";
const harnessLayoutMode =
  initialParameters.get("layout") === "fill" ? "fill" : "natural";
let colorTheme: DiagramColorTheme =
  isDiagramColorTheme(requestedColorTheme) ? requestedColorTheme : "official";
let renderSequence = 0;
let currentSvg: SVGSVGElement | null = null;
const nativeCreateObjectURL = URL.createObjectURL.bind(URL);
const nativeRevokeObjectURL = URL.revokeObjectURL.bind(URL);
const activeObjectUrls = new Set<string>();
let createdObjectUrls = 0;
let revokedObjectUrls = 0;
URL.createObjectURL = (object: Blob | MediaSource): string => {
  const url = nativeCreateObjectURL(object);
  activeObjectUrls.add(url);
  createdObjectUrls++;
  return url;
};
URL.revokeObjectURL = (url: string): void => {
  if (activeObjectUrls.delete(url)) {
    revokedObjectUrls++;
  }
  nativeRevokeObjectURL(url);
};
let host = createHarnessMockHost(createSnapshot());
const requestedFailure = initialParameters.get("fail");
if (requestedFailure === "clipboard" || requestedFailure === "download") {
  host.failNext(
    requestedFailure === "clipboard" ? "permission_denied" : "write_failed"
  );
}

window.__mermaidBoxHarness = {
  getCopiedTexts: () => [...host.copiedTexts],
  getDownloads: () =>
    host.downloads.map((download) => ({
      fileName: download.fileName,
      mimeType: download.mimeType,
      data:
        typeof download.data === "string"
          ? download.data
          : `[Blob ${download.data.type}, ${download.data.size} bytes]`
    })),
  getPngDownloadInfos: async () => {
    const infos: HarnessPngDownloadInfo[] = [];
    for (const download of host.downloads) {
      if (
        download.mimeType === "image/png" &&
        download.data instanceof Blob
      ) {
        infos.push(await readPngDownloadInfo(download));
      }
    }
    return infos;
  },
  getObjectUrlStats: () => ({
    active: activeObjectUrls.size,
    created: createdObjectUrls,
    revoked: revokedObjectUrls
  }),
  getSvgMapping: () => {
    const parsed = parseFlowchart(sourceInput.value);
    if (!currentSvg) {
      return {
        status: "no_svg",
        compatibility: parsed.compatibility,
        nodeCount: 0,
        edgeCount: 0,
        reasons: ["No current SVG."]
      };
    }
    const mapping = mapFlowchartSvgEntities(parsed, currentSvg);
    return {
      status: mapping.status,
      compatibility: parsed.compatibility,
      nodeCount: mapping.nodesBySourceId.size,
      edgeCount: mapping.edgesBySourceId.size,
      reasons: mapping.reasons.map((reason) => reason.code)
    };
  }
};

const NativeResizeObserver = window.ResizeObserver;
let activeResizeObservers = 0;
let totalResizeObservers = 0;
let disconnectedResizeObservers = 0;

if (NativeResizeObserver) {
  class CountingResizeObserver implements ResizeObserver {
    private readonly delegate: ResizeObserver;
    private disconnected = false;

    constructor(callback: ResizeObserverCallback) {
      this.delegate = new NativeResizeObserver(callback);
      activeResizeObservers++;
      totalResizeObservers++;
    }

    observe(target: Element, options?: ResizeObserverOptions): void {
      this.delegate.observe(target, options);
    }

    unobserve(target: Element): void {
      this.delegate.unobserve(target);
    }

    disconnect(): void {
      if (this.disconnected) {
        return;
      }
      this.disconnected = true;
      activeResizeObservers--;
      disconnectedResizeObservers++;
      this.delegate.disconnect();
    }
  }

  window.ResizeObserver = CountingResizeObserver;
}

const requestedWidth = Number(initialParameters.get("width"));
if (Number.isFinite(requestedWidth)) {
  widthInput.value = String(Math.min(1200, Math.max(320, requestedWidth)));
}
widthValue.textContent = widthInput.value;
diagramFrame.style.width = `${widthInput.value}px`;

function createViewerLabels(): DiagramViewerLabels {
  const text = getStrings("auto", appLanguage);
  return {
    viewer: text.viewerLabel,
    viewport: text.viewerViewportLabel,
    toolbar: text.viewerToolbarLabel,
    toolbarToggle: text.viewerToolbarToggleLabel,
    visualMode: text.viewerVisualModeLabel,
    interactionEnable: text.viewerInteractionEnableLabel,
    interactionDisable: text.viewerInteractionDisableLabel,
    gridEnable: text.viewerGridEnableLabel,
    gridDisable: text.viewerGridDisableLabel,
    zoomIn: text.viewerZoomInLabel,
    zoomOut: text.viewerZoomOutLabel,
    fitWidth: text.viewerFitWidthLabel,
    actualSize: text.viewerActualSizeLabel,
    copySource: text.viewerCopySourceLabel,
    exportMenu: text.viewerExportMenuLabel,
    exportMmd: text.viewerExportMmdLabel,
    exportSvg: text.viewerExportSvgLabel,
    exportPng: text.viewerExportPngLabel,
    exportPngScale: text.viewerExportPngScaleLabel,
    exportPngAction: text.viewerExportPngActionLabel,
    openSource: text.viewerOpenSourceLabel,
    zoomStatus: text.viewerZoomStatus,
    canvasStatus: text.viewerCanvasStatus
  };
}

async function exportCurrentDiagramAsPng(
  request: DiagramPngExportRequest
): Promise<void> {
  const sourceSvg = currentSvg;
  if (!sourceSvg) {
    const message = "Render a valid diagram before exporting PNG.";
    setStatus(message, "error");
    viewer.showStatus(message, "error");
    return;
  }

  viewer.showStatus(
    `Preparing PNG at ${request.scale}× with the current theme background...`,
    "info"
  );

  try {
    const rasterized = await rasterizeSvgToPng(sourceSvg, {
      scale: request.scale,
      background: currentPalette().background
    });
    const result = await host.downloadFile({
      fileName: createExportFileName(
        "Mermaid Box Visual Harness",
        "png",
        `@${request.scale}x`
      ),
      mimeType: "image/png",
      data: rasterized.blob
    });
    setStatusFromResult("Toolbar export PNG", result);
    showViewerHostResult(
      `PNG exported at ${rasterized.width} × ${rasterized.height} (${request.scale}×).`,
      "Could not export PNG",
      result
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    setStatus(`PNG export failed: ${detail}`, "error");
    viewer.showStatus(`PNG export failed: ${detail}`, "error");
    log(`PNG export failed: ${detail}`);
  }
}

function createViewerActions(): DiagramViewerActions {
  return {
    onVisualMode: () => {
      setStatus("Visual Mode placeholder requested; structural editing is still gated.", "success");
      viewer.showStatus(
        "Visual Mode placeholder requested. Structural editing is still gated.",
        "info"
      );
      log("Viewer toolbar requested Visual Mode placeholder.");
    },
    onCopySource: () => {
      void host.copyText(sourceInput.value).then((result) => {
        setStatusFromResult("Toolbar copy source", result);
        showViewerHostResult(
          "Mermaid source copied.",
          "Could not copy Mermaid source",
          result
        );
      });
    },
    onExportMmd: () => {
      void host.downloadFile({
        fileName: createExportFileName("Mermaid Box Visual Harness", "mmd"),
        mimeType: "text/plain",
        data: sourceInput.value
      }).then((result) => {
        setStatusFromResult("Toolbar export MMD", result);
        showViewerHostResult(
          "MMD source exported.",
          "Could not export MMD source",
          result
        );
      });
    },
    onExportSvg: () => {
      if (!currentSvg) {
        const message = "Render a valid diagram before exporting SVG.";
        setStatus(message, "error");
        viewer.showStatus(message, "error");
        return;
      }

      try {
        const exported = serializeSvgForExport(currentSvg, {
          background: currentPalette().background
        });
        void host.downloadFile({
          fileName: createExportFileName("Mermaid Box Visual Harness", "svg"),
          mimeType: "image/svg+xml",
          data: exported.markup
        }).then((result) => {
          setStatusFromResult("Toolbar export SVG", result);
          showViewerHostResult(
            `SVG exported at ${Math.round(exported.width)} × ${Math.round(exported.height)}.`,
            "Could not export SVG",
            result
          );
        });
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        setStatus(`SVG export failed: ${detail}`, "error");
        viewer.showStatus(`SVG export failed: ${detail}`, "error");
      }
    },
    onExportPng: (request) => {
      void exportCurrentDiagramAsPng(request);
    },
    onOpenSource: () => {
      void host.openSourceEditor({
        block: {
          filePath: "harness/example.md",
          blockFrom: 0,
          blockTo: sourceInput.value.length,
          sourceFrom: 0,
          sourceTo: sourceInput.value.length
        }
      }).then((result) => {
        setStatusFromResult("Toolbar open source", result);
        showViewerHostResult(
          "Mermaid source editor requested.",
          "Could not open Mermaid source",
          result
        );
      });
    }
  };
}

function createViewer(): DiagramViewer {
  return new DiagramViewer(diagramHost, {
    labels: createViewerLabels(),
    actions: createViewerActions(),
    layoutMode: harnessLayoutMode,
    interaction: {
      gridEnabledByDefault: harnessLayoutMode === "fill"
    },
    onLayoutChange: updateLayoutOutput
  });
}

document.body.classList.toggle(
  "harness-fill-layout",
  harnessLayoutMode === "fill"
);
let viewer = createViewer();
let diagramOutput = viewer.rendered;

function requiredElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Harness element #${id} is missing.`);
  }

  return element as T;
}

async function readPngDownloadInfo(
  download: HostDownload
): Promise<HarnessPngDownloadInfo> {
  if (!(download.data instanceof Blob)) {
    throw new Error("PNG diagnostics require Blob download data.");
  }

  const bitmap = await createImageBitmap(download.data);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  try {
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) {
      throw new Error("PNG diagnostics require a 2D canvas context.");
    }
    context.drawImage(bitmap, 0, 0);
    const corner = context.getImageData(0, 0, 1, 1).data;
    return {
      fileName: download.fileName,
      mimeType: download.mimeType,
      byteLength: download.data.size,
      width: bitmap.width,
      height: bitmap.height,
      cornerRgba: [corner[0], corner[1], corner[2], corner[3]]
    };
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

function createSnapshot(): HostSnapshot {
  return {
    theme: {
      dark: appTheme === "dark",
      cssVariables: {
        "--background-primary": appTheme === "dark" ? "#0d1117" : "#ffffff",
        "--text-normal": appTheme === "dark" ? "#e6edf3" : "#172033",
        "--harness-font": getComputedStyle(document.body)
          .getPropertyValue("--harness-font")
          .trim()
      }
    },
    language: { language: appLanguage }
  };
}

function updateHostSnapshot(): void {
  host.updateSnapshot(createSnapshot());
}

function setStatus(message: string, state: StatusState): void {
  statusElement.textContent = message;
  statusElement.dataset.state = state;
}

function log(message: string): void {
  const timestamp = new Date().toLocaleTimeString();
  const current = logOutput.textContent ? `${logOutput.textContent}\n` : "";
  logOutput.textContent = `${current}[${timestamp}] ${message}`;
  logOutput.scrollTop = logOutput.scrollHeight;
}

function setSourceOutput(): void {
  sourceOutput.textContent = sourceInput.value;
}

function updateViewerLabels(): void {
  viewer.setLabels(createViewerLabels());
}

function updateLayoutOutput(state: ViewerViewportState): void {
  layoutOutput.textContent = [
    `viewport: ${state.viewportWidth} x ${state.viewportHeight} CSS px`,
    `content: ${state.contentWidth} x ${state.contentHeight} CSS px`,
    `scale: ${state.scale.toFixed(3)}`,
    `base scale: ${state.baseScale.toFixed(3)}`,
    `translate: ${state.translateX}, ${state.translateY}`,
    `fit mode: ${state.fitMode}`,
    `resize observers: active ${activeResizeObservers}, created ${totalResizeObservers}, disconnected ${disconnectedResizeObservers}`
  ].join("\n");
}

function showCanvasError(title: string, message: string): void {
  const card = document.createElement("div");
  card.className = "mermaid-box-error";
  card.setAttribute("role", "alert");

  const heading = document.createElement("div");
  heading.className = "mermaid-box-error__title";
  heading.textContent = title;

  const pre = document.createElement("pre");
  const code = document.createElement("code");
  code.textContent = message;
  pre.append(code);
  card.append(heading, pre);
  diagramOutput.replaceChildren(card);
  viewer.refreshLayout();
}

function cycleViewer(times: number): void {
  const iterations = Math.max(1, Math.min(50, Math.floor(times)));
  renderSequence++;
  for (let index = 0; index < iterations; index++) {
    viewer.destroy();
    viewer = createViewer();
    diagramOutput = viewer.rendered;
  }
  currentSvg = null;
  setStatus(`Viewer lifecycle cycled ${iterations} times.`, "success");
  log(
    `Viewer lifecycle: active observers ${activeResizeObservers}, created ${totalResizeObservers}, disconnected ${disconnectedResizeObservers}.`
  );
  void renderDiagram();
}

function loadFixture(name: string): void {
  const fixture = FIXTURES[name];
  if (!fixture) {
    throw new Error(`Unknown fixture: ${name}`);
  }

  sourceInput.value = fixture.source;
  setSourceOutput();
  void renderDiagram();
}

function currentPalette(): ObsidianPaletteSnapshot {
  return appTheme === "dark" ? darkPalette : lightPalette;
}

function setStatusFromResult(label: string, result: HostResult): void {
  const detail = result.ok ? "ok" : `${result.code}${result.detail ? `: ${result.detail}` : ""}`;
  hostOutput.textContent = `${label}: ${detail}`;
  log(`${label}: ${detail}`);
}

function showViewerHostResult(
  successMessage: string,
  errorPrefix: string,
  result: HostResult
): void {
  if (result.ok) {
    viewer.showStatus(successMessage, "success");
    return;
  }

  viewer.showStatus(
    `${errorPrefix}: ${result.code}${result.detail ? ` (${result.detail})` : ""}`,
    "error"
  );
}

async function renderDiagram(): Promise<void> {
  const sequence = ++renderSequence;
  const source = sourceInput.value;
  const strings = getStrings("auto", appLanguage);
  setSourceOutput();

  if (!source.trim()) {
    currentSvg = null;
    showCanvasError(strings.renderErrorTitle, strings.emptyDiagramError);
    setStatus(strings.emptyDiagramError, "error");
    svgOutput.textContent = "No SVG generated.";
    log(`Render rejected: ${strings.emptyDiagramError}`);
    return;
  }

  setStatus("Rendering with bundled Mermaid 12.4...", "loading");
  log(`Render started (${source.split(/\r?\n/).length} source lines).`);

  try {
    const config = createMermaidConfig(colorTheme, {
      dark: appTheme === "dark",
      fontFamily:
        getComputedStyle(document.body).getPropertyValue("--harness-font").trim() ||
        "sans-serif",
      palette: colorTheme === "obsidian" ? currentPalette() : undefined
    });
    const result = await renderMermaidSvg(source, config);
    if (sequence !== renderSequence) {
      log("Ignored stale render result.");
      return;
    }

    const svg = parseMermaidSvg(result.svg);
    currentSvg = svg;
    svg.setAttribute("data-mermaid-box-version", "12.4.0");
    diagramOutput.replaceChildren(svg);
    result.bindFunctions?.(diagramOutput);
    viewer.refreshLayout();

    const viewBox = svg.getAttribute("viewBox") ?? "not set";
    const rect = svg.getBoundingClientRect();
    const nodeCount = svg.querySelectorAll("g.node").length;
    const edgeCount = svg.querySelectorAll(
      "g.edgePath, path.flowchart-link, g.edgeLabel"
    ).length;
    const parsedSource = parseFlowchart(source);
    const entityMapping = mapFlowchartSvgEntities(parsedSource, svg);
    svgOutput.textContent = [
      `viewBox: ${viewBox}`,
      `rendered: ${Math.round(rect.width)} x ${Math.round(rect.height)} CSS px`,
      `nodes: ${nodeCount}`,
      `edge-related elements: ${edgeCount}`,
      `visual mapping: ${entityMapping.status} ` +
        `(${entityMapping.nodesBySourceId.size} nodes, ` +
        `${entityMapping.edgesBySourceId.size} edges)`,
      `mapping reasons: ${
        entityMapping.reasons.map((reason) => reason.code).join(", ") || "none"
      }`,
      `node ids: ${Array.from(svg.querySelectorAll("g.node"))
        .map((node) => node.getAttribute("id") ?? "(no id)")
        .join(", ")}`
    ].join("\n");
    setStatus("Rendered successfully.", "success");
    log(
      `Render complete: ${nodeCount} node groups, ${edgeCount} edge-related elements, ` +
        `visual mapping ${entityMapping.status}.`
    );
  } catch (error) {
    if (sequence !== renderSequence) {
      return;
    }

    currentSvg = null;
    const message = error instanceof Error ? error.message : String(error);
    showCanvasError(strings.renderErrorTitle, message);
    setStatus(`${strings.renderErrorTitle}: ${message}`, "error");
    svgOutput.textContent = message;
    log(`Render failed: ${message}`);
  }
}

fixtureSelect.addEventListener("change", () => {
  loadFixture(fixtureSelect.value);
});

colorThemeSelect.addEventListener("change", () => {
  colorTheme = colorThemeSelect.value as DiagramColorTheme;
  updateHostSnapshot();
  void renderDiagram();
});

languageSelect.addEventListener("change", () => {
  appLanguage = languageSelect.value === "zh" ? "zh" : "en";
  updateViewerLabels();
  updateHostSnapshot();
  void renderDiagram();
});

themeSelect.addEventListener("change", () => {
  appTheme = themeSelect.value === "dark" ? "dark" : "light";
  document.body.classList.toggle("theme-dark", appTheme === "dark");
  updateHostSnapshot();
  void renderDiagram();
});

widthInput.addEventListener("input", () => {
  widthValue.textContent = widthInput.value;
  diagramFrame.style.width = `${widthInput.value}px`;
  log(`Container width changed to ${widthInput.value}px.`);
});

sourceInput.addEventListener("input", setSourceOutput);
sourceInput.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    void renderDiagram();
  }
});

renderButton.addEventListener("click", () => {
  void renderDiagram();
});

cycleViewerButton.addEventListener("click", () => {
  cycleViewer(20);
});

copyButton.addEventListener("click", () => {
  void host.copyText(sourceInput.value).then((result) => {
    setStatusFromResult("Copy source", result);
  });
});

downloadButton.addEventListener("click", () => {
  if (!currentSvg) {
    setStatus("Render a valid diagram before downloading SVG.", "error");
    return;
  }

  const serialized = new XMLSerializer().serializeToString(currentSvg);
  void host
    .downloadFile({
      fileName: "mermaid-diagram.svg",
      mimeType: "image/svg+xml",
      data: serialized
    })
    .then((result) => {
      setStatusFromResult("Download SVG", result);
    });
});

notifyButton.addEventListener("click", () => {
  void host
    .notify({ level: "success", message: "Mock notification from Mermaid Box." })
    .then((result) => {
      setStatusFromResult("Notify", result);
    });
});

saveButton.addEventListener("click", () => {
  void host
    .openSourceEditor({
      block: {
        filePath: "harness/example.md",
        blockFrom: 0,
        blockTo: sourceInput.value.length,
        sourceFrom: 0,
        sourceTo: sourceInput.value.length
      }
    })
    .then((result) => {
      setStatusFromResult("Simulated save/open source", result);
    });
});

window.addEventListener("beforeunload", () => {
  viewer.destroy();
  host.dispose();
});

languageSelect.value = appLanguage;
themeSelect.value = appTheme;
colorThemeSelect.value = colorTheme;
document.body.classList.toggle("theme-dark", appTheme === "dark");
const requestedFixture = initialParameters.get("fixture");
const initialFixture = requestedFixture && FIXTURES[requestedFixture]
  ? requestedFixture
  : "simple";
fixtureSelect.value = initialFixture;
updateViewerLabels();
updateLayoutOutput(viewer.layoutState);
loadFixture(initialFixture);
log("Harness initialized with shared core renderer configuration.");
log(`Mock host snapshot language: ${host.getSnapshot().language.language}`);

const requestedLifecycle = Number(initialParameters.get("lifecycle"));
if (Number.isFinite(requestedLifecycle) && requestedLifecycle > 0) {
  window.setTimeout(() => {
    cycleViewer(requestedLifecycle);
  }, 800);
}
