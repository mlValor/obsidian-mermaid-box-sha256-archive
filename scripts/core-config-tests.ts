import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { getStrings, resolveLanguage, strings } from "../src/core/i18n";
import {
  DIAGRAM_COLOR_THEMES,
  MERMAID_OFFICIAL_THEMES,
  createMermaidConfig,
  isDiagramColorTheme,
  parseMermaidSource,
  renderMermaidSvg,
  type ObsidianPaletteSnapshot
} from "../src/core/renderer";
import { DEFAULT_SETTINGS } from "../src/core/settings";
import { normalizeSettings } from "../src/core/settings/normalize";
import { MockHostActions } from "../src/adapters/browser/mock-host";
import {
  createExportFileName,
  sanitizeExportBaseName
} from "../src/ui/export/file-name";
import { prepareSvgForExport } from "../src/ui/export/svg-export";
import {
  calculateFitPageViewport,
  calculateFitWidthViewport,
  calculateMermaidDefaultViewport,
  calculateZoomedViewportState,
  clampViewportScale,
  createInitialViewerState
} from "../src/ui/viewer/viewer-state";
import {
  DiagramViewer,
  type DiagramViewerLabels
} from "../src/ui/viewer/diagram-viewer";
import {
  canOpenVisualEditor,
  VisualEditorWorkspace
} from "../src/ui/visual-editor/workspace";
import type { HostSnapshot } from "../src/types/host";
import {
  applySourceEdits,
  createProtectedSpan,
  createSourceSnapshot,
  normalizeSourceLineEndings,
  validateSourceRange
} from "../src/core/visual-editor/source-model";
import {
  createMermaidSourceSlice,
  readMermaidSourceSlice
} from "../src/core/visual-editor/fenced-source";
import { parseFlowchart } from "../src/core/visual-editor/flowchart/parser";
import { FLOWCHART_SHAPE_OPTIONS } from "../src/core/visual-editor/flowchart/shapes";
import {
  addFlowchartEdge,
  addFlowchartNode,
  addFlowchartNodeToSubgraph,
  buildConnector,
  changeFlowchartCurve,
  changeFlowchartDirection,
  changeFlowchartEdgeKind,
  changeFlowchartEdgeStyle,
  changeFlowchartLayout,
  changeFlowchartNodeShape,
  changeFlowchartSubgraphDirection,
  createFlowchartSubgraph,
  deleteFlowchartEdge,
  deleteFlowchartEntities,
  deleteFlowchartNode,
  deleteFlowchartSubgraph,
  editFlowchartEdgeLabel,
  editFlowchartNodeLabel,
  moveFlowchartNodeToSubgraph,
  removeFlowchartNodeFromSubgraph,
  renameFlowchartNode,
  renameFlowchartSubgraphId,
  renameFlowchartSubgraph,
  reverseFlowchartEdge,
  updateFlowchartEdgeAppearance,
  updateFlowchartEntityStyle
} from "../src/core/visual-editor/flowchart/operations";
import { VisualEditorSession } from "../src/core/visual-editor/session";
import {
  VisualCandidateValidator,
  validateVisualCandidateSource,
  validateVisualWorkingSource
} from "../src/core/visual-editor/validation";
import {
  createMermaidBlockRevision,
  locateMermaidBlock,
  replaceLocatedMermaidBlock
} from "../src/core/visual-editor/block-location";
import { VisualEditorSaveCoordinator } from "../src/core/visual-editor/save";
import { mapFlowchartSvgEntities } from "../src/ui/mermaid/entity-map";
import { copyTextToClipboard } from "../src/ui/clipboard";
import type { SourceEdit, SourceSnapshot } from "../src/types/editor";
import type { VisualCandidateValidationInput } from "../src/types/visual-validation";
import type { MermaidBlockLocation } from "../src/types/editor";
import type {
  MermaidBlockCommitRequest,
  MermaidBlockCommitResult,
  MermaidBlockReadRequest,
  MermaidBlockReadResult,
  MermaidBlockTransactionPort,
  VisualEditorSaveRequest
} from "../src/types/visual-save";

interface JsdomWindowLike {
  readonly document: Document;
  readonly navigator: Navigator;
  readonly XMLSerializer: new () => {
    serializeToString(node: Node): string;
  };
  readonly MouseEvent: new (
    type: string,
    init?: MouseEventInit
  ) => MouseEvent;
  readonly KeyboardEvent: new (
    type: string,
    init?: KeyboardEventInit
  ) => KeyboardEvent;
  setTimeout(callback: () => void, delay?: number): number;
  close(): void;
}

interface JsdomConstructor {
  new (
    html: string,
    options?: { readonly pretendToBeVisual?: boolean; readonly url?: string }
  ): { readonly window: JsdomWindowLike };
}
const nodeRequire = createRequire(path.join(process.cwd(), "package.json"));
const { JSDOM } = nodeRequire("jsdom") as unknown as {
  JSDOM: JsdomConstructor;
};

const NODE_SHAPE_TEST_ORDER = [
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
] as const;

function testDefaults(): void {
  for (const value of [undefined, null, "invalid", [], 42]) {
    assert.deepEqual(normalizeSettings(value), DEFAULT_SETTINGS);
  }
}

function testValidSettings(): void {
  assert.deepEqual(
    normalizeSettings({
      useOfficialRenderer: false,
      visualEditorEnabled: false,
      colorTheme: "forest",
      language: "zh",
      showStartupNotice: true
    }),
    {
      useOfficialRenderer: false,
      visualEditorEnabled: false,
      colorTheme: "forest",
      language: "zh",
      showStartupNotice: true
    }
  );
}

function testLegacyAndInvalidValues(): void {
  assert.equal(normalizeSettings({ colorTheme: "mermaid" }).colorTheme, "official");
  assert.equal(normalizeSettings({ colorTheme: "unknown" }).colorTheme, "official");
  assert.equal(normalizeSettings({ colorTheme: "null" }).colorTheme, "official");
  assert.equal(normalizeSettings({ colorTheme: "neo-dark" }).colorTheme, "neo-dark");
  assert.equal(normalizeSettings({ language: "fr" }).language, "auto");
  assert.equal(
    normalizeSettings({
      useOfficialRenderer: "false",
      showStartupNotice: 1
    }).useOfficialRenderer,
    DEFAULT_SETTINGS.useOfficialRenderer
  );
  assert.equal(
    normalizeSettings({
      useOfficialRenderer: "false",
      visualEditorEnabled: "false",
      showStartupNotice: 1
    }).showStartupNotice,
    DEFAULT_SETTINGS.showStartupNotice
  );
  assert.equal(
    normalizeSettings({ visualEditorEnabled: "false" }).visualEditorEnabled,
    DEFAULT_SETTINGS.visualEditorEnabled
  );
}

function testI18n(): void {
  assert.deepEqual(Object.keys(strings.en).sort(), Object.keys(strings.zh).sort());
  assert.equal(resolveLanguage("auto", "zh-CN"), "zh");
  assert.equal(resolveLanguage("auto", "en-US"), "en");
  assert.equal(resolveLanguage("en", "zh-CN"), "en");
  assert.equal(resolveLanguage("zh", "en-US"), "zh");
  assert.equal(getStrings("zh", "en-US").renderErrorTitle, "Mermaid 渲染错误");
  assert.equal(getStrings("auto", "en-US").renderErrorTitle, "Mermaid render error");
  assert.equal(getStrings("en", "zh-CN").viewerExportPngScaleLabel(2), "Export scale: 2×");
  assert.equal(getStrings("zh", "en-US").viewerExportPngScaleLabel(5), "导出倍率：5×");
  assert.equal(
    getStrings("zh", "en-US").visualEditorCurveNames.stepBefore,
    "阶梯前置(stepBefore)"
  );
  assert.equal(
    getStrings("zh", "en-US").visualEditorStrokeDotted,
    "虚线(dotted)"
  );
  assert.equal(
    getStrings("zh", "en-US").visualEditorMarkerCircle,
    "圆点(circle)"
  );
}

const palette: ObsidianPaletteSnapshot = {
  dark: false,
  background: "#ffffff",
  surface: "#f6f6f6",
  surfaceAlt: "#eeeeee",
  surfaceHover: "#e5e5e5",
  border: "#d0d0d0",
  text: "#222222",
  muted: "#666666",
  faint: "#999999",
  accent: "#7c3aed",
  accentText: "#ffffff",
  error: "#d1242f",
  warning: "#c69026",
  colors: [
    "#7c3aed",
    "#e5534b",
    "#e0823d",
    "#c69026",
    "#57ab5a",
    "#39c5cf",
    "#539bf5",
    "#b083f0",
    "#e275ad"
  ]
};

function testRendererConfig(): void {
  const lightOfficial = createMermaidConfig("official", {
    dark: false,
    fontFamily: "Test Sans"
  });
  assert.equal(lightOfficial.securityLevel, "strict");
  assert.equal(lightOfficial.darkMode, false);
  assert.equal(lightOfficial.theme, undefined);

  const darkOfficial = createMermaidConfig("official", {
    dark: true,
    fontFamily: "Test Sans"
  });
  assert.equal(darkOfficial.securityLevel, "strict");
  assert.equal(darkOfficial.theme, "dark");
  assert.deepEqual(darkOfficial.flowchart, { theme: "redux-dark-color" });

  const obsidian = createMermaidConfig("obsidian", {
    dark: false,
    fontFamily: "Test Sans",
    palette
  });
  assert.equal(obsidian.theme, "base");
  assert.equal(obsidian.themeVariables?.background, palette.background);
  assert.equal(obsidian.themeVariables?.fontFamily, "Test Sans");

  assert.throws(() =>
    createMermaidConfig("obsidian", {
      dark: false,
      fontFamily: "Test Sans"
    })
  );
  assert.equal(
    createMermaidConfig("dark", { dark: true, fontFamily: "Test Sans" }).darkMode,
    true
  );
  assert.deepEqual(DIAGRAM_COLOR_THEMES, [
    "obsidian",
    "official",
    ...MERMAID_OFFICIAL_THEMES
  ]);
  for (const theme of MERMAID_OFFICIAL_THEMES) {
    const config = createMermaidConfig(theme, {
      dark: false,
      fontFamily: "Test Sans"
    });
    assert.equal(config.theme, theme);
    assert.equal(config.flowchart?.theme, theme);
    assert.equal(isDiagramColorTheme(theme), true);
    assert.equal(
      config.darkMode,
      theme === "dark" ||
        theme === "neo-dark" ||
        theme === "redux-dark" ||
        theme === "redux-dark-color"
    );
  }
  assert.equal(isDiagramColorTheme("official"), true);
  assert.equal(isDiagramColorTheme("mermaid"), false);
  assert.equal(isDiagramColorTheme("null"), false);
}

async function testHostContract(): Promise<void> {
  const initialSnapshot: HostSnapshot = {
    theme: {
      dark: false,
      cssVariables: { "--background-primary": "#ffffff" }
    },
    language: { language: "en" }
  };
  const host = new MockHostActions(initialSnapshot);
  let latestSnapshot = initialSnapshot;
  const unsubscribe = host.subscribe((snapshot) => {
    latestSnapshot = snapshot;
  });

  assert.deepEqual(host.getSnapshot(), initialSnapshot);
  assert.deepEqual(await host.copyText("flowchart LR\n a --> b"), { ok: true });
  assert.deepEqual(host.copiedTexts, ["flowchart LR\n a --> b"]);
  const copiedImage = new Blob(["png"], { type: "image/png" });
  assert.deepEqual(await host.copyImage(copiedImage), { ok: true });
  assert.deepEqual(host.copiedImages, [copiedImage]);

  const download = {
    fileName: "diagram.svg",
    mimeType: "image/svg+xml",
    data: "<svg></svg>"
  };
  assert.deepEqual(await host.downloadFile(download), { ok: true });
  assert.deepEqual(host.downloads, [download]);

  assert.deepEqual(
    await host.notify({ level: "success", message: "Exported" }),
    { ok: true }
  );
  assert.deepEqual(host.notifications, [
    { level: "success", message: "Exported" }
  ]);

  const block = {
    filePath: "notes/example.md",
    blockFrom: 10,
    blockTo: 40,
    sourceFrom: 25,
    sourceTo: 35
  };
  assert.deepEqual(await host.openSourceEditor({ block }), { ok: true });
  assert.deepEqual(await host.openVisualMode({ block, source: "flowchart LR" }), {
    ok: true
  });
  assert.deepEqual(host.sourceEditorRequests, [{ block }]);
  assert.deepEqual(host.visualModeRequests, [
    { block, source: "flowchart LR" }
  ]);

  const saveRequest = {
    block,
    originalSource: "flowchart LR",
    candidateSource: "flowchart TD",
    expectedRevision: createMermaidBlockRevision(block, "flowchart LR")
  };
  const saved = await host.saveMermaidBlock(saveRequest);
  assert.equal(saved.ok, true);
  assert.deepEqual(host.saveRequests, [saveRequest]);

  host.failNextSave("revision_conflict");
  const rejectedSave = await host.saveMermaidBlock(saveRequest);
  assert.equal(rejectedSave.ok, false);
  if (!rejectedSave.ok) {
    assert.equal(rejectedSave.code, "revision_conflict");
    assert.equal(rejectedSave.draftSource, "flowchart TD");
  }

  host.failNext("permission_denied");
  assert.deepEqual(await host.copyText("blocked"), {
    ok: false,
    code: "permission_denied"
  });
  assert.deepEqual(host.copiedTexts, ["flowchart LR\n a --> b"]);

  const updatedSnapshot: HostSnapshot = {
    theme: {
      dark: true,
      cssVariables: { "--background-primary": "#000000" }
    },
    language: { language: "zh" }
  };
  host.updateSnapshot(updatedSnapshot);
  assert.deepEqual(latestSnapshot, updatedSnapshot);
  unsubscribe();
  host.dispose();
}

function testExportHelpers(): void {
  assert.equal(sanitizeExportBaseName("   "), "mermaid-diagram");
  assert.equal(sanitizeExportBaseName("CON"), "_CON");
  assert.equal(createExportFileName("diagram", "svg", "@2x"), "diagram@2x.svg");

  const specialFileName = createExportFileName(
    `  note "A" / 中文?  `,
    ".svg"
  );
  assert.match(specialFileName, /中文/);
  assert.doesNotMatch(specialFileName, /[<>:"/\\|?*\u0000-\u001f]/);
  assert.ok(Array.from(specialFileName).length < 90);

  const longFileName = createExportFileName("x".repeat(200), "png");
  assert.equal(Array.from(longFileName).length, 84);

  const dom = new JSDOM(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50" width="100%" height="auto">
      <g class="diagram mermaid-box-official" data-mermaid-box-version="12.4">
        <rect class="node" width="20" height="10"></rect>
        <foreignObject x="30" y="10" width="50" height="20">
          <div xmlns="http://www.w3.org/1999/xhtml"><span>Node label</span></div>
        </foreignObject>
        <g class="mermaid-box-selection"></g>
        <g data-mermaid-box-interaction="select"></g>
        <a href="javascript:alert(1)"><text>unsafe</text></a>
      </g>
    </svg>
  `);
  const document = dom.window.document;
  const source = document.querySelector("svg");
  assert.ok(source);
  const prepared = prepareSvgForExport(source as unknown as SVGSVGElement, {
    background: "#ffffff"
  });
  assert.notEqual(prepared.svg, source);
  assert.equal(prepared.width, 100);
  assert.equal(prepared.height, 50);
  assert.equal(prepared.svg.getAttribute("width"), "100");
  assert.equal(prepared.svg.getAttribute("height"), "50");
  assert.equal(prepared.svg.getAttribute("viewBox"), "0 0 100 50");
  assert.equal(prepared.svg.getAttribute("xmlns"), "http://www.w3.org/2000/svg");
  assert.equal(prepared.svg.querySelector(".mermaid-box-selection"), null);
  assert.equal(prepared.svg.querySelector("[data-mermaid-box-interaction]"), null);
  assert.equal(prepared.svg.querySelector("[data-mermaid-box-version]"), null);
  assert.equal(prepared.svg.querySelector("a")?.hasAttribute("href"), false);
  assert.equal(prepared.svg.querySelector("g")?.getAttribute("class"), "diagram");
  const background = prepared.svg.firstElementChild;
  assert.equal(background?.tagName.toLowerCase(), "rect");
  assert.equal(background?.getAttribute("fill"), "#ffffff");
  assert.ok(source?.querySelector(".mermaid-box-selection"));
  assert.equal(prepared.svg.querySelector("foreignObject")?.textContent?.trim(), "Node label");

  const rasterizationPrepared = prepareSvgForExport(
    source as unknown as SVGSVGElement,
    { rasterizationSafe: true }
  );
  assert.equal(rasterizationPrepared.svg.querySelector("foreignObject"), null);
  assert.match(
    rasterizationPrepared.svg.querySelector("text")?.textContent ?? "",
    /Node label/
  );

  const serialized = new dom.window.XMLSerializer().serializeToString(
    prepared.svg
  );
  assert.match(serialized, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.doesNotMatch(serialized, /mermaid-box-/);

  const noViewBoxDocument = new JSDOM(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"></svg>'
  ).window.document;
  const noViewBoxSource = noViewBoxDocument.querySelector("svg");
  assert.ok(noViewBoxSource);
  const noViewBoxPrepared = prepareSvgForExport(
    noViewBoxSource as unknown as SVGSVGElement
  );
  assert.equal(noViewBoxPrepared.svg.getAttribute("viewBox"), "0 0 320 180");

  dom.window.close();
}
function testViewerLayout(): void {
  const initial = createInitialViewerState();
  assert.equal(initial.scale, 1);
  assert.equal(initial.baseScale, 1);
  assert.equal(initial.fitMode, "default");

  const natural = calculateMermaidDefaultViewport(
    { width: 320, height: 2400 },
    760
  );
  assert.equal(natural.state.scale, 1);
  assert.equal(natural.state.baseScale, 1);
  assert.equal(natural.state.fitMode, "default");
  assert.equal(natural.state.viewportHeight, 2400);
  assert.equal(natural.state.translateX, 220);
  assert.equal(natural.state.translateY, 0);

  const naturalWide = calculateMermaidDefaultViewport(
    { width: 900, height: 320 },
    600
  );
  assert.equal(naturalWide.state.scale, 1);
  assert.ok(Math.abs(naturalWide.state.baseScale - 2 / 3) < 0.0001);
  assert.equal(naturalWide.state.viewportHeight, 213);
  assert.equal(naturalWide.state.translateX, 0);

  const wide = calculateFitWidthViewport(
    { width: 1200, height: 320 },
    600,
    { verticalPadding: 24 }
  );
  assert.equal(wide.state.scale, 1);
  assert.ok(Math.abs(wide.state.baseScale - 0.5) < 0.0001);
  assert.ok(wide.scaledWidth <= 600);
  assert.equal(wide.state.translateX, 0);
  assert.ok(wide.state.translateY >= 24);
  assert.equal(wide.state.fitMode, "fit-width");

  const narrow = calculateFitWidthViewport(
    { width: 120, height: 80 },
    760,
    { horizontalPadding: 24, verticalPadding: 24, minHeight: 220 }
  );
  assert.equal(narrow.state.scale, 1);
  assert.equal(narrow.state.viewportHeight, 220);

  const tall = calculateFitWidthViewport(
    { width: 320, height: 2400 },
    480,
    {
      horizontalPadding: 24,
      verticalPadding: 24,
      minHeight: 220,
      maxHeight: 560
    }
  );
  assert.equal(tall.state.viewportHeight, 560);
  assert.equal(tall.state.scale, 1);
  assert.equal(tall.state.baseScale, 1);
  assert.equal(tall.state.contentWidth, 320);
  assert.equal(tall.state.contentHeight, 2400);
  assert.ok(tall.state.translateX >= 24);
  assert.equal(tall.state.translateY, 0);

  const empty = calculateFitWidthViewport(
    { width: 0, height: 0 },
    320,
    { minHeight: 180 }
  );
  assert.equal(empty.state.scale, 1);
  assert.equal(empty.state.fitMode, "fit-width");
  assert.equal(empty.state.viewportHeight, 180);
  assert.equal(empty.scaledWidth, 0);

  const fitPage = calculateFitPageViewport(
    { width: 1000, height: 2000 },
    800,
    600,
    { horizontalPadding: 24, verticalPadding: 24 }
  );
  assert.equal(fitPage.state.fitMode, "fit-page");
  assert.equal(fitPage.state.baseScale, 1);
  assert.ok(Math.abs(fitPage.state.scale - 552 / 2000) < 0.0001);
  assert.equal(fitPage.state.viewportWidth, 800);
  assert.equal(fitPage.state.viewportHeight, 600);
  assert.equal(fitPage.state.translateY, 24);
  assert.ok(fitPage.scaledWidth <= 752);
  assert.ok(fitPage.scaledHeight <= 552);
}

function testViewerZoom(): void {
  const state = {
    ...createInitialViewerState(),
    scale: 1,
    baseScale: 0.5,
    translateX: 100,
    translateY: 50,
    viewportWidth: 600,
    viewportHeight: 400,
    contentWidth: 800,
    contentHeight: 600
  };
  const anchorX = 260;
  const anchorY = 180;
  const displayScale = state.baseScale * state.scale;
  const contentX = (anchorX - state.translateX) / displayScale;
  const contentY = (anchorY - state.translateY) / displayScale;
  const zoomed = calculateZoomedViewportState(state, 2, anchorX, anchorY);

  assert.equal(zoomed.scale, 2);
  assert.equal(zoomed.fitMode, "manual");
  assert.ok(
    Math.abs(
      zoomed.translateX + contentX * state.baseScale * zoomed.scale - anchorX
    ) < 0.0001
  );
  assert.ok(
    Math.abs(
      zoomed.translateY + contentY * state.baseScale * zoomed.scale - anchorY
    ) < 0.0001
  );

  assert.equal(calculateZoomedViewportState(state, 0.01, anchorX, anchorY).scale, 0.1);
  assert.equal(calculateZoomedViewportState(state, 99, anchorX, anchorY).scale, 4);
  assert.equal(clampViewportScale(Number.NaN, 1.5), 1.5);
  assert.equal(clampViewportScale(0.01), 0.1);
}

function testViewerChrome(): void {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    pretendToBeVisual: true,
    url: "https://mermaid.test/"
  });
  const restoreGlobals = installMermaidDomGlobals(dom);
  try {
    document.body.setAttribute("contenteditable", "true");
    const host = document.createElement("div");
    document.body.append(host);
    const text = getStrings("en", "en-US");
    const viewer = new DiagramViewer(host, {
      labels: createTestViewerLabels(text)
    });

    const root = host.querySelector(".mermaid-box-viewer");
    const viewport = host.querySelector(".mermaid-box-viewer-viewport");
    assert.ok(root);
    assert.ok(viewport);
    Object.defineProperties(viewport, {
      setPointerCapture: { configurable: true, value: () => undefined },
      hasPointerCapture: { configurable: true, value: () => false },
      releasePointerCapture: { configurable: true, value: () => undefined }
    });
    assert.equal(root.querySelectorAll("[title]").length, 0);
    assert.equal(viewport.getAttribute("aria-label"), null);
    assert.equal(viewport.getAttribute("tabindex"), "-1");
    assert.ok(viewport.getAttribute("aria-labelledby"));
    assert.equal(
      viewport.getAttribute("aria-labelledby") === null
        ? null
        : document.getElementById(
            viewport.getAttribute("aria-labelledby") ?? ""
          )?.textContent,
      text.viewerCanvasStatus(100, "default")
    );

    const labels = Array.from(root.querySelectorAll("button")).map((button) =>
      button.getAttribute("aria-label")
    );
    assert.ok(labels.includes(text.viewerFitWidthLabel));
    assert.ok(labels.includes(text.viewerOpenSourceLabel));
    assert.ok(labels.includes(text.viewerInteractionEnableLabel));
    assert.ok(labels.includes(text.viewerExportMmdLabel));
    assert.equal(labels.some((label) => label?.toLowerCase().includes("page")), false);

    const visualModeButton = root.querySelector(
      `[aria-label="${text.viewerVisualModeLabel}"]`
    );
    assert.ok(visualModeButton instanceof HTMLButtonElement);
    assert.equal(visualModeButton.textContent?.trim(), "");
    assert.equal(
      visualModeButton.querySelector("svg")?.getAttribute("data-icon"),
      "expand"
    );

    const fitWidthButton = root.querySelector(
      `[aria-label="${text.viewerFitWidthLabel}"]`
    );
    assert.ok(fitWidthButton instanceof HTMLButtonElement);
    assert.equal(fitWidthButton.textContent?.trim(), "");
    assert.equal(
      fitWidthButton.querySelector("svg")?.getAttribute("data-icon"),
      "fit-width"
    );

    const interactionButton = root.querySelector(
      ".mermaid-box-viewer-interaction-toggle"
    );
    assert.ok(interactionButton instanceof HTMLButtonElement);
    assert.equal(interactionButton.getAttribute("aria-pressed"), "false");
    assert.equal(interactionButton.textContent?.trim(), "");
    assert.equal(
      interactionButton.querySelector("svg")?.getAttribute("data-icon"),
      "move"
    );
    const gridButton = root.querySelector(
      ".mermaid-box-viewer-grid-toggle"
    );
    assert.ok(gridButton instanceof HTMLButtonElement);
    assert.equal(gridButton.getAttribute("aria-pressed"), "false");
    assert.equal(
      gridButton.querySelector("svg")?.getAttribute("data-icon"),
      "grid"
    );

    const zoomControls = root.querySelector(
      ".mermaid-box-viewer-zoom-controls"
    );
    assert.ok(zoomControls);
    assert.deepEqual(
      Array.from(zoomControls.children).map((element) =>
        element.matches("button") ? "button" : element.tagName.toLowerCase()
      ),
      ["button", "output", "button"]
    );

    const rendered = host.querySelector(".mermaid-box-rendered");
    assert.ok(rendered);
    rendered.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"></svg>';
    viewer.refreshLayout();
    assert.equal(interactionButton.disabled, false);
    assert.equal(gridButton.disabled, false);
    assert.equal(viewport.getAttribute("tabindex"), "0");
    gridButton.click();
    assert.equal(gridButton.getAttribute("aria-pressed"), "true");
    assert.equal(
      gridButton.getAttribute("aria-label"),
      text.viewerGridDisableLabel
    );
    assert.equal(
      viewport.classList.contains("mermaid-box-viewer-grid-enabled"),
      true
    );
    gridButton.click();
    assert.equal(
      viewport.classList.contains("mermaid-box-viewer-grid-enabled"),
      false
    );

    const createPointerMouseEvent = (button: number): MouseEvent => {
      const event = document.createEvent("MouseEvent");
      event.initMouseEvent(
        "pointerdown",
        true,
        true,
        window,
        0,
        10,
        10,
        10,
        10,
        false,
        false,
        false,
        false,
        button,
        null
      );
      return event;
    };

    const leftPointerDown = createPointerMouseEvent(0);
    viewport.dispatchEvent(leftPointerDown);
    assert.equal(
      viewport.classList.contains("is-pointer-down"),
      false,
      "canvas interaction must remain disabled until the toolbar toggle is enabled"
    );

    const disabledWheel = new Event("wheel", {
      bubbles: true,
      cancelable: true
    });
    viewport.dispatchEvent(disabledWheel);
    assert.equal(
      disabledWheel.defaultPrevented,
      false,
      "wheel input must reach the surrounding note while canvas interaction is disabled"
    );

    interactionButton.click();
    assert.equal(interactionButton.getAttribute("aria-pressed"), "true");
    assert.equal(
      interactionButton.getAttribute("aria-label"),
      text.viewerInteractionDisableLabel
    );
    assert.equal(viewport.classList.contains("is-gesture-enabled"), true);

    const enabledWheel = new Event("wheel", {
      bubbles: true,
      cancelable: true
    });
    Object.defineProperties(enabledWheel, {
      deltaY: { configurable: true, value: 100 },
      deltaMode: { configurable: true, value: 0 }
    });
    viewport.dispatchEvent(enabledWheel);
    assert.equal(
      enabledWheel.defaultPrevented,
      true,
      "wheel input must zoom while canvas interaction is enabled"
    );

    const middlePointerDown = createPointerMouseEvent(1);
    assert.equal(viewport.dispatchEvent(middlePointerDown), false);
    assert.equal(
      viewport.classList.contains("is-pointer-down"),
      true,
      "middle-button pointerdown must start canvas panning"
    );
    const middlePointerUp = document.createEvent("MouseEvent");
    middlePointerUp.initMouseEvent(
      "pointerup",
      true,
      true,
      window,
      0,
      10,
      10,
      10,
      10,
      false,
      false,
      false,
      false,
      1,
      null
    );
    viewport.dispatchEvent(middlePointerUp);

    const enabledLeftPointerDown = createPointerMouseEvent(0);
    viewport.dispatchEvent(enabledLeftPointerDown);
    assert.equal(
      viewport.classList.contains("is-pointer-down"),
      true,
      "an outer contenteditable ancestor must not block canvas panning"
    );
    const leftPointerUp = document.createEvent("MouseEvent");
    leftPointerUp.initMouseEvent(
      "pointerup",
      true,
      true,
      window,
      0,
      10,
      10,
      10,
      10,
      false,
      false,
      false,
      false,
      0,
      null
    );
    viewport.dispatchEvent(leftPointerUp);

    const innerEditable = document.createElement("div");
    innerEditable.setAttribute("contenteditable", "true");
    viewport.append(innerEditable);
    innerEditable.dispatchEvent(createPointerMouseEvent(0));
    assert.equal(
      viewport.classList.contains("is-pointer-down"),
      false,
      "contenteditable controls inside the viewer must still block canvas panning"
    );

    interactionButton.click();
    assert.equal(interactionButton.getAttribute("aria-pressed"), "false");
    assert.equal(
      interactionButton.getAttribute("aria-label"),
      text.viewerInteractionEnableLabel
    );
    assert.equal(viewport.classList.contains("is-gesture-enabled"), false);

    const disabledLeftPointerDown = createPointerMouseEvent(0);
    viewport.dispatchEvent(disabledLeftPointerDown);
    assert.equal(viewport.classList.contains("is-pointer-down"), false);

    const revertedWheel = new Event("wheel", {
      bubbles: true,
      cancelable: true
    });
    viewport.dispatchEvent(revertedWheel);
    assert.equal(revertedWheel.defaultPrevented, false);
    viewer.destroy();
  } finally {
    restoreGlobals();
    dom.window.close();
  }
}

function testVisualModeViewerInteraction(): void {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    pretendToBeVisual: true,
    url: "https://mermaid.test/"
  });
  const restoreGlobals = installMermaidDomGlobals(dom);
  try {
    const host = document.createElement("div");
    document.body.append(host);
    const text = getStrings("en", "en-US");
    const viewer = new DiagramViewer(host, {
      labels: createTestViewerLabels(text),
      interaction: {
        enabledByDefault: true,
        showToggle: false,
        gridEnabledByDefault: true
      }
    });

    const viewport = host.querySelector(".mermaid-box-viewer-viewport");
    const rendered = host.querySelector(".mermaid-box-rendered");
    const interactionButton = host.querySelector(
      ".mermaid-box-viewer-interaction-toggle"
    );
    assert.ok(viewport);
    assert.ok(rendered);
    assert.ok(interactionButton instanceof HTMLButtonElement);

    let pointerCaptureCount = 0;
    Object.defineProperties(viewport, {
      setPointerCapture: {
        configurable: true,
        value: () => {
          pointerCaptureCount += 1;
        }
      },
      hasPointerCapture: { configurable: true, value: () => false },
      releasePointerCapture: { configurable: true, value: () => undefined }
    });
    rendered.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"></svg>';
    viewer.refreshLayout();

    assert.equal(interactionButton.hidden, true);
    assert.equal(viewport.classList.contains("is-gesture-enabled"), true);
    assert.equal(
      viewport.classList.contains("mermaid-box-viewer-grid-enabled"),
      true,
      "the enlarged Visual Mode viewer must start with the dot grid enabled"
    );

    const wheel = new Event("wheel", { bubbles: true, cancelable: true });
    Object.defineProperties(wheel, {
      deltaY: { configurable: true, value: 100 },
      deltaMode: { configurable: true, value: 0 }
    });
    viewport.dispatchEvent(wheel);
    assert.equal(wheel.defaultPrevented, true);

    const pointerDown = document.createEvent("MouseEvent");
    pointerDown.initMouseEvent(
      "pointerdown",
      true,
      true,
      window,
      0,
      10,
      10,
      10,
      10,
      false,
      false,
      false,
      false,
      0,
      null
    );
    viewport.dispatchEvent(pointerDown);
    assert.equal(viewport.classList.contains("is-pointer-down"), true);
    assert.equal(
      pointerCaptureCount,
      0,
      "pointerdown must not capture before a real drag so node clicks remain clickable"
    );

    const pointerMove = document.createEvent("MouseEvent");
    pointerMove.initMouseEvent(
      "pointermove",
      true,
      true,
      window,
      0,
      30,
      30,
      30,
      30,
      false,
      false,
      false,
      false,
      0,
      null
    );
    viewport.dispatchEvent(pointerMove);
    assert.equal(viewport.classList.contains("is-dragging"), true);
    assert.equal(
      pointerCaptureCount,
      1,
      "pointer capture must start only after crossing the drag threshold"
    );

    const pointerUp = document.createEvent("MouseEvent");
    pointerUp.initMouseEvent(
      "pointerup",
      true,
      true,
      window,
      0,
      30,
      30,
      30,
      30,
      false,
      false,
      false,
      false,
      0,
      null
    );
    viewport.dispatchEvent(pointerUp);

    const preserved = viewer.layoutState;
    rendered.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 160"></svg>';
    viewer.refreshLayoutPreservingView(preserved);
    const afterRefresh = viewer.layoutState;
    assert.equal(afterRefresh.scale, preserved.scale);
    assert.equal(afterRefresh.translateX, preserved.translateX);
    assert.equal(afterRefresh.translateY, preserved.translateY);

    viewer.destroy();
  } finally {
    restoreGlobals();
    dom.window.close();
  }
}

function createTestViewerLabels(
  text: ReturnType<typeof getStrings>
): DiagramViewerLabels {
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

function createTestSnapshot(text: string): SourceSnapshot {
  const blockFrom = 10;
  const sourceFrom = 20;
  return createSourceSnapshot({
    filePath: "notes/source-model.md",
    text,
    blockFrom,
    blockTo: sourceFrom + text.length,
    sourceFrom,
    sourceTo: sourceFrom + text.length
  });
}

function createTestEdit(
  start: number,
  end: number,
  replacement: string,
  origin: SourceEdit["origin"] = "visual-editor"
): SourceEdit {
  return { range: { start, end }, replacement, origin };
}

async function testVisualEditorWorkspace(): Promise<void> {
  assert.equal(canOpenVisualEditor("flowchart LR\nA --> B --> C"), true);
  assert.equal(
    canOpenVisualEditor(
      "---\nconfig:\n  layout: elk\n---\nflowchart LR\nA --> B"
    ),
    true
  );
  assert.equal(canOpenVisualEditor("sequenceDiagram\nAlice->>Bob: Hi"), false);
  assert.equal(canOpenVisualEditor("flowchart LR\nA & B --> C"), false);

  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    pretendToBeVisual: true,
    url: "https://mermaid.test/"
  });
  const restoreGlobals = installMermaidDomGlobals(dom);
  try {
    const document = dom.window.document;
    const host = document.createElement("div");
    const viewerElement = document.createElement("div");
    const viewport = document.createElement("div");
    const rendered = document.createElement("div");
    viewport.append(rendered);
    viewerElement.append(viewport);
    document.body.append(host);

    const source = "flowchart LR\nA[Start] --> B[End]";
    const svg = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "svg"
    ) as SVGSVGElement;
    svg.innerHTML = `
      <g class="nodes">
        <g class="node default" id="test-flowchart-A-0">
          <g class="label">Start</g>
        </g>
        <g class="node default" id="test-flowchart-B-1">
          <g class="label">End</g>
        </g>
      </g>
      <g class="edgePaths">
        <path class="flowchart-link" data-id="L_A_B_0"></path>
      </g>
    `;
    const nodeA = svg.querySelector("#test-flowchart-A-0");
    const nodeB = svg.querySelector("#test-flowchart-B-1");
    const edge = svg.querySelector("path.flowchart-link");
    assert.ok(nodeA && nodeB && edge);
    for (const element of [svg, nodeA, nodeB, edge]) {
      Object.defineProperty(element, "getBoundingClientRect", {
        configurable: true,
        value: () => ({
          x: 10,
          y: 10,
          left: 10,
          top: 10,
          right: 110,
          bottom: 50,
          width: 100,
          height: 40,
          toJSON: () => ({})
        })
      });
    }
    Object.defineProperty(edge, "getBoundingClientRect", {
      configurable: true,
      value: () => ({
        x: 50,
        y: 10,
        left: 50,
        top: 10,
        right: 50,
        bottom: 50,
        width: 0,
        height: 40,
        toJSON: () => ({})
      })
    });
    rendered.append(svg);

    let preservedLayoutCalls = 0;
    let refreshedLayoutCalls = 0;
    let gridBackgroundEnabled = false;
    const viewer = {
      element: viewerElement,
      viewport,
      rendered,
      refreshLayout: () => undefined,
      layoutState: {
        scale: 1,
        baseScale: 1,
        translateX: 0,
        translateY: 0,
        fitMode: "default",
        viewportWidth: 100,
        viewportHeight: 100,
        contentWidth: 100,
        contentHeight: 100
      },
      preserveViewForNextLayout: () => {
        preservedLayoutCalls += 1;
      },
      refreshLayoutPreservingView: () => {
        refreshedLayoutCalls += 1;
      },
      get gridBackgroundEnabled() {
        return gridBackgroundEnabled;
      },
      toggleGridBackground: () => {
        gridBackgroundEnabled = !gridBackgroundEnabled;
      },
      setToolbarVisible: () => undefined
    } as unknown as DiagramViewer;
    const labels = getStrings("en", "en-US");
    const block: MermaidBlockLocation = {
      filePath: "notes/example.md",
      blockFrom: 0,
      blockTo: source.length,
      sourceFrom: 0,
      sourceTo: source.length
    };
    const changedSources: string[] = [];
    const renderedSources: string[] = [];
    let copiedImages = 0;
    let exportedMmd = 0;
    const saveRequests: {
      readonly originalSource: string;
      readonly candidateSource: string;
    }[] = [];
    const workspace = new VisualEditorWorkspace({
      hostElement: host,
      viewer,
      source,
      block,
      labels,
      autoEnterEdit: true,
      renderSource: async (nextSource) => {
        renderedSources.push(nextSource);
        const edgePaths = svg.querySelector(".edgePaths");
        assert.ok(edgePaths);
        const expectedEdgeCount = (nextSource.match(/-->/g) ?? []).length;
        while (edgePaths.querySelectorAll("path.flowchart-link").length < expectedEdgeCount) {
          const nextEdge = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "path"
          );
          nextEdge.classList.add("flowchart-link");
          nextEdge.setAttribute(
            "data-id",
            `L_A_A_${edgePaths.querySelectorAll("path.flowchart-link").length}`
          );
          edgePaths.append(nextEdge);
        }
        while (edgePaths.querySelectorAll("path.flowchart-link").length > expectedEdgeCount) {
          edgePaths.lastElementChild?.remove();
        }
      },
      saveSource: async (request) => {
        saveRequests.push(request);
        return {
          ok: true,
          block: request.block,
          source: request.candidateSource,
          revision: "saved-revision"
        };
      },
      copyText: async () => true,
      onCopyImage: () => {
        copiedImages += 1;
      },
      onExportSvg: () => undefined,
      onExportPng: () => undefined,
      onExportMmd: () => {
        exportedMmd += 1;
      },
      onResetView: () => undefined,
      onSourceChanged: (nextSource) => changedSources.push(nextSource),
      onSaved: () => undefined
    });

    await waitForDomTurn(dom);
    assert.equal(workspace.isEditing, true);
    const editorGridButton = host.querySelector<HTMLButtonElement>(
      ".mermaid-box-visual-editor-grid-toggle"
    );
    assert.ok(editorGridButton);
    assert.equal(editorGridButton.getAttribute("aria-pressed"), "false");
    editorGridButton.click();
    const activeEditorGridButton = host.querySelector<HTMLButtonElement>(
      ".mermaid-box-visual-editor-grid-toggle"
    );
    assert.ok(activeEditorGridButton);
    assert.equal(activeEditorGridButton.getAttribute("aria-pressed"), "true");
    assert.equal(gridBackgroundEnabled, true);
    const initialEdgeHit = host.querySelector<HTMLElement>(
      ".mermaid-box-visual-editor-hit--edge"
    );
    assert.ok(initialEdgeHit);
    assert.equal(
      initialEdgeHit.style.left,
      "30px",
      "a zero-width vertical edge hit target must expand around the path"
    );
    assert.equal(initialEdgeHit.style.width, "20px");
    assert.equal(
      Array.from(
        host.querySelectorAll<HTMLButtonElement>(
          ".mermaid-box-visual-editor-toolbar-button"
        )
      ).some(
        (button) =>
          button.textContent?.trim() === labels.visualEditorCreate
      ),
      false,
      "the redundant toolbar Create button must be removed"
    );
    const nodeHit = host.querySelector<HTMLElement>(
      ".mermaid-box-visual-editor-hit--node"
    );
    assert.ok(nodeHit);
    assert.equal(
      nodeHit.closest(".mermaid-box-visual-editor-overlay")?.parentElement,
      rendered
    );
    Object.defineProperty(nodeHit, "getBoundingClientRect", {
      configurable: true,
      value: () => ({
        x: 10,
        y: 10,
        left: 10,
        top: 10,
        right: 110,
        bottom: 50,
        width: 100,
        height: 40,
        toJSON: () => ({})
      })
    });
    const anchor = nodeHit.querySelector<HTMLElement>(
      ".mermaid-box-visual-editor-anchor--right"
    );
    assert.ok(anchor);
    const pointerEvent = (
      type: "pointerdown" | "pointermove" | "pointerup",
      target: EventTarget,
      clientX: number,
      clientY: number
    ): MouseEvent => {
      const event = document.createEvent("MouseEvent");
      event.initMouseEvent(
        type,
        true,
        true,
        window,
        0,
        clientX,
        clientY,
        clientX,
        clientY,
        false,
        false,
        false,
        false,
        0,
        null
      );
      target.dispatchEvent(event);
      return event;
    };
    const changedCountBeforeAnchorPress = changedSources.length;
    pointerEvent("pointerdown", anchor, 20, 20);
    pointerEvent("pointerup", window, 22, 22);
    await waitForDomTurn(dom);
    assert.equal(
      changedSources.length,
      changedCountBeforeAnchorPress,
      "a stationary anchor press must not create an edge"
    );
    const changedCountBeforeAnchorDrag = changedSources.length;
    pointerEvent("pointerdown", anchor, 20, 20);
    pointerEvent("pointermove", window, 60, 30);
    pointerEvent("pointerup", window, 60, 30);
    await waitForDomTurn(dom);
    assert.equal(
      changedSources.length,
      changedCountBeforeAnchorDrag + 1,
      "dragging a connection back to its source node must create a self-loop"
    );
    assert.match(
      changedSources.at(-1) ?? "",
      /A\s*-->\s*A/,
      "the created self-loop must be written as a standard Mermaid edge"
    );
    const nodeHitAfterSelfLoop = host.querySelector<HTMLElement>(
      ".mermaid-box-visual-editor-hit--node"
    );
    assert.ok(nodeHitAfterSelfLoop);
    assert.equal(nodeHitAfterSelfLoop.getAttribute("aria-label"), null);
    const nodeHitLabelId = nodeHitAfterSelfLoop.getAttribute("aria-labelledby");
    assert.ok(nodeHitLabelId);
    assert.equal(document.getElementById(nodeHitLabelId)?.textContent, "Node: A");
    nodeHitAfterSelfLoop.dispatchEvent(
      new dom.window.MouseEvent("click", { bubbles: true })
    );
    assert.equal(
      host.querySelector(".mermaid-box-visual-editor-inspector-title")
        ?.textContent,
      "Node: A"
    );
    document.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "z",
        ctrlKey: true
      })
    );
    await waitForCondition(() => changedSources.at(-1) === source, dom);
    const nodeForMultiSelect = host.querySelector<HTMLElement>(
      ".mermaid-box-visual-editor-hit--node"
    );
    assert.ok(nodeForMultiSelect);
    nodeForMultiSelect.dispatchEvent(
      new dom.window.MouseEvent("click", { bubbles: true })
    );
    const edgeHit = host.querySelector<HTMLElement>(
      ".mermaid-box-visual-editor-hit--edge"
    );
    assert.ok(edgeHit);
    edgeHit.dispatchEvent(
      new dom.window.MouseEvent("click", { bubbles: true, shiftKey: true })
    );
    assert.match(
      host.querySelector(".mermaid-box-visual-editor-inspector-title")
        ?.textContent ?? "",
      /2 selected/
    );

    const refreshedNodeHit = host.querySelector<HTMLElement>(
      ".mermaid-box-visual-editor-hit--node"
    );
    assert.ok(refreshedNodeHit);
    refreshedNodeHit.dispatchEvent(
      new dom.window.MouseEvent("dblclick", { bubbles: true })
    );
    const inlineEditor = host.querySelector<HTMLInputElement>(
      ".mermaid-box-visual-editor-inline-label"
    );
    assert.ok(inlineEditor);
    inlineEditor.value = "Inline label";
    inlineEditor.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", {
        bubbles: true,
        key: "Enter"
      })
    );
    await waitForDomTurn(dom);
    assert.ok(changedSources.at(-1)?.includes('A["Inline label"]'));
    assert.equal(renderedSources.at(-1), changedSources.at(-1));

    const undoButton = Array.from(
      host.querySelectorAll<HTMLButtonElement>(
        ".mermaid-box-visual-editor-toolbar-button"
      )
    ).find((button) => button.getAttribute("aria-label") === labels.visualEditorUndo);
    assert.ok(undoButton);
    undoButton.click();
    await waitForCondition(() => changedSources.at(-1) === source, dom);
    assert.equal(workspace.isEditing, true);
    assert.equal(
      host.querySelector(".mermaid-box-visual-editor-inspector-title")
        ?.textContent,
      labels.visualEditorGraph,
      "button actions must clear the current selection"
    );

    const redoButton = Array.from(
      host.querySelectorAll<HTMLButtonElement>(
        ".mermaid-box-visual-editor-toolbar-button"
      )
    ).find((button) => button.getAttribute("aria-label") === labels.visualEditorRedo);
    assert.ok(redoButton);
    redoButton.click();
    await waitForCondition(
      () => changedSources.at(-1)?.includes('A["Inline label"]') === true,
      dom
    );
    document.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "z",
        ctrlKey: true
      })
    );
    await waitForCondition(() => changedSources.at(-1) === source, dom);
    document.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "z",
        ctrlKey: true,
        shiftKey: true
      })
    );
    await waitForCondition(
      () => changedSources.at(-1)?.includes('A["Inline label"]') === true,
      dom
    );

    const editAgainHit = host.querySelector<HTMLElement>(
      ".mermaid-box-visual-editor-hit--node"
    );
    assert.ok(editAgainHit);
    editAgainHit.dispatchEvent(
      new dom.window.MouseEvent("click", { bubbles: true })
    );
    assert.equal(
      host.querySelector(".mermaid-box-visual-editor-inspector-title")
        ?.textContent,
      "Node: A"
    );

    const sourceButton = Array.from(
      host.querySelectorAll<HTMLButtonElement>(
        ".mermaid-box-visual-editor-toolbar-button"
      )
    ).find(
      (button) =>
        button.textContent === labels.visualEditorSourceToggle
    );
    assert.ok(sourceButton);
    sourceButton.click();
    await waitForDomTurn(dom);
    assert.equal(
      host.querySelector<HTMLElement>(".mermaid-box-visual-editor-source")
        ?.hidden,
      false
    );
    assert.equal(
      host.querySelector(".mermaid-box-visual-editor-inspector-title")
        ?.textContent,
      labels.visualEditorGraph,
      "source toggle must not leave the prior entity selected"
    );
    const curveField = Array.from(
      host.querySelectorAll<HTMLLabelElement>(
        ".mermaid-box-visual-editor-field"
      )
    ).find(
      (field) =>
        field.querySelector("span")?.textContent === labels.visualEditorCurve
    );
    assert.ok(curveField);
    assert.equal(curveField.querySelectorAll("option").length, 14);
    assert.equal(
      curveField.querySelector<HTMLSelectElement>("select")?.disabled,
      true,
      "curve must be disabled because Mermaid 12.4 defaults to ELK"
    );
    const layoutField = Array.from(
      host.querySelectorAll<HTMLLabelElement>(
        ".mermaid-box-visual-editor-field"
      )
    ).find(
      (field) =>
        field.querySelector("span")?.textContent === labels.visualEditorLayout
    );
    assert.ok(layoutField);
    assert.equal(layoutField.querySelectorAll("option").length, 2);
    assert.equal(
      layoutField.querySelector<HTMLSelectElement>("select")?.value,
      "elk"
    );
    assert.equal(
      preservedLayoutCalls > 0 && refreshedLayoutCalls > 0,
      true,
      "source toggle must preserve the current viewer camera"
    );
    const leftResizeHandle = host.querySelector<HTMLElement>(
      ".mermaid-box-visual-editor-resize-handle--left"
    );
    assert.ok(leftResizeHandle);
    pointerEvent("pointerdown", leftResizeHandle, 20, 20);
    pointerEvent("pointermove", window, 60, 20);
    pointerEvent("pointerup", window, 60, 20);
    assert.notEqual(
      host.querySelector<HTMLElement>(".mermaid-box-visual-editor-workspace")
        ?.style.getPropertyValue("--mermaid-box-left-panel-width"),
      ""
    );
    assert.equal(
      host.querySelectorAll(".mermaid-box-visual-editor-shape-button").length,
      FLOWCHART_SHAPE_OPTIONS.length + 1,
      "the left shape library must expose every editable shape plus grouping"
    );
    assert.equal(
      host.querySelectorAll(".mermaid-box-visual-editor-preset-dropdown").length,
      3,
      "edge presets must use three compact dropdowns"
    );
    assert.equal(
      host.querySelector(".mermaid-box-visual-editor-preset-group"),
      null,
      "edge presets must not render as one flat group"
    );
    for (const shapeButton of Array.from(
      host.querySelectorAll(".mermaid-box-visual-editor-shape-button")
    )) {
      assert.ok(
        shapeButton.querySelector(
          "svg path, svg rect, svg circle, svg ellipse, svg polygon, svg line"
        ),
        "every shape library glyph must contain visible SVG geometry"
      );
    }

    const currentSourceButton = Array.from(
      host.querySelectorAll<HTMLButtonElement>(
        ".mermaid-box-visual-editor-toolbar-button"
      )
    ).find(
      (button) =>
        button.textContent === labels.visualEditorSourceToggle
    );
    assert.ok(currentSourceButton);
    currentSourceButton.click();
    await waitForDomTurn(dom);

    viewport.dispatchEvent(
      new dom.window.MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: 20,
        clientY: 20
      })
    );
    await waitForDomTurn(dom);
    const contextMenu = host.querySelector<HTMLElement>(
      ".mermaid-box-visual-editor-context-menu"
    );
    assert.ok(
      contextMenu,
      "blank canvas right click must open the context menu"
    );
    const contextSections = Array.from(
      contextMenu.querySelectorAll(
        ".mermaid-box-visual-editor-context-menu-section"
      )
    ).map((element) => element.textContent);
    assert.deepEqual(contextSections, [
      labels.visualEditorCopyMenu,
      labels.visualEditorDownloadMenu,
      labels.visualEditorCreate
    ]);
    const copyImageButton = contextMenu.querySelector<HTMLButtonElement>(
      `[aria-label="${labels.visualEditorCopyImage}"]`
    );
    assert.ok(copyImageButton);
    copyImageButton.click();
    assert.equal(copiedImages, 1);

    viewport.dispatchEvent(
      new dom.window.MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: 20,
        clientY: 20
      })
    );
    await waitForDomTurn(dom);
    const mmdButton = host.querySelector<HTMLButtonElement>(
      `.mermaid-box-visual-editor-context-menu [aria-label="${labels.viewerExportMmdLabel}"]`
    );
    assert.ok(mmdButton);
    mmdButton.click();
    assert.equal(exportedMmd, 1);

    viewport.dispatchEvent(
      new dom.window.MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: 20,
        clientY: 20
      })
    );
    await waitForDomTurn(dom);
    document.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", {
        bubbles: true,
        key: "Escape"
      })
    );
    await waitForDomTurn(dom);
    assert.equal(
      host.querySelector(".mermaid-box-visual-editor-context-menu"),
      null
    );
    editAgainHit.dispatchEvent(
      new dom.window.MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: 20,
        clientY: 20
      })
    );
    await waitForDomTurn(dom);
    assert.equal(
      host.querySelector(".mermaid-box-visual-editor-context-menu"),
      null,
      "right clicking an entity must not open the blank-canvas menu"
    );

    const saveButton = host.querySelector<HTMLButtonElement>(
      ".mermaid-box-visual-editor-toolbar-button.mermaid-box-visual-editor-save"
    );
    assert.ok(saveButton);
    saveButton.click();
    await waitForCondition(
      () => saveRequests.length === 1 && !workspace.isDirty,
      dom
    );
    assert.equal(workspace.isEditing, true);
    assert.equal(
      saveRequests[0]?.candidateSource,
      renderedSources.at(-1)
    );
    assert.equal(
      host.querySelector<HTMLElement>(".mermaid-box-visual-editor-toolbar")
        ?.hidden,
      false
    );
    assert.equal(
      host.querySelector(".mermaid-box-visual-editor-inspector-title")
        ?.textContent,
      labels.visualEditorGraph
    );

    const deleteTarget = host.querySelector<HTMLElement>(
      ".mermaid-box-visual-editor-hit--node"
    );
    assert.ok(deleteTarget);
    deleteTarget.dispatchEvent(
      new dom.window.MouseEvent("click", { bubbles: true })
    );
    const sourceBeforeKeyboardDelete = changedSources.at(-1);
    document.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "Delete"
      })
    );
    await waitForCondition(
      () => changedSources.at(-1) !== sourceBeforeKeyboardDelete,
      dom
    );
    document.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "z",
        ctrlKey: true
      })
    );
    await waitForCondition(
      () => changedSources.at(-1) === sourceBeforeKeyboardDelete,
      dom
    );

    let allowCloseCount = 0;
    assert.equal(
      workspace.requestHostClose(() => {
        allowCloseCount += 1;
      }),
      false,
      "closing the modal must not wait for a save/discard dialog"
    );
    assert.equal(allowCloseCount, 0);
    workspace.destroy();
    assert.equal(host.childElementCount, 0);

    const fallbackHost = document.createElement("div");
    const fallbackViewerElement = document.createElement("div");
    const fallbackViewport = document.createElement("div");
    const fallbackRendered = document.createElement("div");
    fallbackViewport.append(fallbackRendered);
    fallbackViewerElement.append(fallbackViewport);
    document.body.append(fallbackHost);
    const fallbackViewer = {
      element: fallbackViewerElement,
      viewport: fallbackViewport,
      rendered: fallbackRendered,
      refreshLayout: () => undefined,
      layoutState: {
        scale: 1,
        baseScale: 1,
        translateX: 0,
        translateY: 0,
        fitMode: "default",
        viewportWidth: 100,
        viewportHeight: 100,
        contentWidth: 100,
        contentHeight: 100
      },
      preserveViewForNextLayout: () => undefined,
      refreshLayoutPreservingView: () => undefined,
      setToolbarVisible: () => undefined
    } as unknown as DiagramViewer;
    const fallbackWorkspace = new VisualEditorWorkspace({
      hostElement: fallbackHost,
      viewer: fallbackViewer,
      source: "sequenceDiagram\nAlice->>Bob: Hi",
      block,
      labels,
      autoEnterEdit: true,
      renderSource: async () => undefined,
      saveSource: async () => ({
        ok: false,
        code: "cancelled",
        message: "not used",
        draftSource: ""
      }),
      copyText: async () => true,
      onSourceChanged: () => undefined,
      onSaved: () => undefined
    });
    await waitForDomTurn(dom);
    assert.equal(fallbackWorkspace.isEditing, false);
    assert.equal(
      fallbackHost.querySelector<HTMLElement>(
        ".mermaid-box-visual-editor-status"
      )?.textContent,
      ""
    );
    fallbackWorkspace.destroy();
  } finally {
    restoreGlobals();
    dom.window.close();
  }
}

function waitForDomTurn(dom: {
  readonly window: JsdomWindowLike;
}): Promise<void> {
  return new Promise((resolve) => {
    dom.window.setTimeout(resolve, 30);
  });
}

async function waitForCondition(
  predicate: () => boolean,
  dom: { readonly window: JsdomWindowLike }
): Promise<void> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (predicate()) {
      return;
    }
    await waitForDomTurn(dom);
  }
  throw new Error("Timed out waiting for a DOM condition.");
}

function testSourceModel(): void {
  const lfRaw = "flowchart LR\nA --> B\n";
  const lfSlice = createMermaidSourceSlice(lfRaw, 100, 100 + lfRaw.length);
  assert.equal(lfSlice.text, "flowchart LR\nA --> B");
  assert.equal(lfSlice.sourceTo, 100 + lfRaw.length - 1);
  assert.equal(
    createSourceSnapshot({
      filePath: "notes/fenced-source.md",
      text: lfSlice.text,
      blockFrom: 90,
      blockTo: 100 + lfRaw.length,
      sourceFrom: lfSlice.sourceFrom,
      sourceTo: lfSlice.sourceTo
    }).text,
    lfSlice.text
  );
  const crlfRaw = "flowchart LR\r\nA --> B\r\n";
  const crlfSlice = readMermaidSourceSlice(crlfRaw, 0, crlfRaw.length);
  assert.equal(crlfSlice.text, "flowchart LR\r\nA --> B");
  assert.equal(
    crlfSlice.sourceTo - crlfSlice.sourceFrom,
    crlfSlice.text.length
  );

  const unicodeSource = 'flowchart LR\n A["中文😀"] --> B';
  const unicode = createTestSnapshot(unicodeSource);
  assert.equal(unicode.eol, "\n");
  assert.equal(unicode.hasMixedLineEndings, false);
  assert.equal(unicode.trailingNewline, "");

  const crlf = createTestSnapshot("flowchart LR\r\nA-->B\r\n");
  assert.equal(crlf.eol, "\r\n");
  assert.equal(crlf.trailingNewline, "\r\n");
  assert.equal(crlf.hasMixedLineEndings, false);

  const mixed = createTestSnapshot("a\nb\r\nc");
  assert.equal(mixed.hasMixedLineEndings, true);
  assert.equal(normalizeSourceLineEndings("a\nb\r\nc\r", "\r\n"), "a\r\nb\r\nc\r\n");

  const noOp = applySourceEdits(unicode, []);
  assert.equal(noOp.ok, true);
  assert.equal(noOp.candidateSource, unicodeSource);
  assert.deepEqual(noOp.appliedEdits, []);

  const multiple = applySourceEdits(createTestSnapshot("abcdef"), [
    createTestEdit(4, 5, "E"),
    createTestEdit(1, 2, "B")
  ]);
  assert.equal(multiple.ok, true);
  assert.equal(multiple.candidateSource, "aBcdEf");
  assert.deepEqual(
    multiple.appliedEdits.map((item) => item.editIndex),
    [1, 0]
  );

  const unicodeLabelStart = unicodeSource.indexOf("中文😀");
  const unicodeLabelLength = "中文😀".length;
  const unicodeEdit = applySourceEdits(unicode, [
    createTestEdit(unicodeLabelStart, unicodeLabelStart + unicodeLabelLength, "新标签")
  ]);
  assert.equal(unicodeEdit.ok, true);
  assert.equal(
    unicodeEdit.candidateSource,
    'flowchart LR\n A["新标签"] --> B'
  );

  const eolSource = "flowchart LR\r\nA-->B";
  const eolEdit = applySourceEdits(createTestSnapshot(eolSource), [
    createTestEdit(eolSource.length, eolSource.length, "\nC-->D")
  ]);
  assert.equal(eolEdit.ok, true);
  assert.equal(eolEdit.candidateSource, "flowchart LR\r\nA-->B\r\nC-->D");

  const overlap = applySourceEdits(createTestSnapshot("abcdef"), [
    createTestEdit(0, 2, "x"),
    createTestEdit(1, 3, "y")
  ]);
  assert.equal(overlap.ok, false);
  assert.equal(overlap.candidateSource, "abcdef");
  assert.deepEqual(overlap.appliedEdits, []);
  assert.equal(overlap.errors[0]?.code, "overlapping_edits");

  const duplicateInsertions = applySourceEdits(createTestSnapshot("abc"), [
    createTestEdit(1, 1, "x"),
    createTestEdit(1, 1, "y")
  ]);
  assert.equal(duplicateInsertions.ok, false);
  assert.equal(duplicateInsertions.errors[0]?.code, "overlapping_edits");

  const negative = applySourceEdits(createTestSnapshot("abc"), [
    createTestEdit(-1, 0, "x")
  ]);
  assert.equal(negative.ok, false);
  assert.equal(negative.errors[0]?.code, "invalid_range");

  const beyond = applySourceEdits(createTestSnapshot("abc"), [
    createTestEdit(0, 4, "x")
  ]);
  assert.equal(beyond.ok, false);
  assert.equal(beyond.errors[0]?.code, "range_out_of_bounds");

  const splitCrLf = validateSourceRange("a\r\nb", { start: 2, end: 3 });
  assert.equal(splitCrLf[0]?.code, "invalid_range");

  const protectedSource = "flowchart LR\n%% keep me\nA-->B";
  const commentStart = protectedSource.indexOf("%%");
  const protectedSpan = createProtectedSpan(
    protectedSource,
    { start: commentStart, end: protectedSource.indexOf("\nA", commentStart) },
    "Mermaid comment"
  );
  const protectedResult = applySourceEdits(
    createTestSnapshot(protectedSource),
    [createTestEdit(0, "flowchart LR".length, "graph LR")],
    [protectedSpan]
  );
  assert.equal(protectedResult.ok, true);
  assert.equal(protectedResult.candidateSource, "graph LR\n%% keep me\nA-->B");

  const protectedMutation = applySourceEdits(
    createTestSnapshot(protectedSource),
    [
      createTestEdit(
        commentStart + 3,
        commentStart + 7,
        "lost"
      )
    ],
    [protectedSpan]
  );
  assert.equal(protectedMutation.ok, false);
  assert.equal(protectedMutation.errors[0]?.code, "protected_span_modified");

  const staleProtectedSpan = {
    ...protectedSpan,
    text: "not the source"
  };
  const staleProtected = applySourceEdits(
    createTestSnapshot(protectedSource),
    [],
    [staleProtectedSpan]
  );
  assert.equal(staleProtected.ok, false);
  assert.equal(staleProtected.errors[0]?.code, "protected_span_text_mismatch");

  assert.throws(
    () => createProtectedSpan("abc", { start: 0, end: 4 }, "invalid"),
    RangeError
  );
  assert.throws(
    () =>
      createSourceSnapshot({
        filePath: "notes/source-model.md",
        text: "abc",
        blockFrom: 0,
        blockTo: 10,
        sourceFrom: 0,
        sourceTo: 4
      }),
    RangeError
  );
}
function testMermaidBlockLocation(): void {
  const filePath = "notes/blocks.md";
  const documentText = [
    "# Blocks",
    "",
    "```mermaid",
    "flowchart LR",
    "A[Start] --> B[End]",
    "```",
    "",
    "~~~mermaid",
    "flowchart TD",
    "C --> D",
    "~~~",
    "",
    "```mermaid",
    "flowchart LR",
    "A --> B",
    "```",
    ""
  ].join("\n");

  const first = locateMermaidBlock(
    documentText,
    {
      filePath,
      blockFrom: 0,
      blockTo: 0,
      sourceFrom: 0,
      sourceTo: 0,
      lineStart: 2,
      lineEnd: 5
    },
    "flowchart LR\nA[Start] --> B[End]"
  );
  assert.equal(first.ok, true, JSON.stringify(first));
  if (!first.ok) {
    return;
  }
  assert.equal(first.located.source, "flowchart LR\nA[Start] --> B[End]");
  assert.equal(first.located.block.lineStart, 2);
  assert.equal(first.located.block.lineEnd, 5);

  const exact = locateMermaidBlock(
    documentText,
    first.located.block,
    first.located.source
  );
  assert.equal(exact.ok, true);
  if (exact.ok) {
    assert.equal(exact.located.block.blockFrom, first.located.block.blockFrom);
    assert.equal(exact.located.block.blockTo, first.located.block.blockTo);
  }

  const tilde = locateMermaidBlock(
    documentText,
    {
      filePath,
      blockFrom: 0,
      blockTo: 0,
      sourceFrom: 0,
      sourceTo: 0,
      lineStart: 7,
      lineEnd: 10
    },
    "flowchart TD\nC --> D"
  );
  assert.equal(tilde.ok, true);

  const crlfDocument = "intro\r\n```mermaid\r\nflowchart LR\r\nA --> B\r\n```\r\nend";
  const crlf = locateMermaidBlock(
    crlfDocument,
    {
      filePath,
      blockFrom: 0,
      blockTo: 0,
      sourceFrom: 0,
      sourceTo: 0,
      lineStart: 1,
      lineEnd: 4
    },
    "flowchart LR\r\nA --> B"
  );
  assert.equal(crlf.ok, true);
  if (crlf.ok) {
    assert.equal(crlf.located.source, "flowchart LR\r\nA --> B");
    assert.equal(crlf.located.block.blockFrom, 7);
  }

  const ambiguous = locateMermaidBlock(documentText, {
    filePath,
    blockFrom: 0,
    blockTo: 0,
    sourceFrom: 0,
    sourceTo: 0,
    lineStart: 2,
    lineEnd: 10
  });
  assert.equal(ambiguous.ok, false);
  if (!ambiguous.ok) {
    assert.equal(ambiguous.code, "ambiguous_block");
  }

  const missing = locateMermaidBlock(documentText, {
    filePath,
    blockFrom: 0,
    blockTo: 0,
    sourceFrom: 0,
    sourceTo: 0,
    lineStart: 0,
    lineEnd: 0
  });
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.code, "block_not_found");
  }

  const changed = locateMermaidBlock(
    documentText,
    first.located.block,
    "flowchart LR\nA --> Z"
  );
  assert.equal(changed.ok, false);
  if (!changed.ok) {
    assert.equal(changed.code, "source_changed");
  }

  const revision = createMermaidBlockRevision(
    first.located.block,
    first.located.source
  );
  assert.equal(
    revision,
    createMermaidBlockRevision(first.located.block, first.located.source)
  );
  assert.notEqual(
    revision,
    createMermaidBlockRevision(first.located.block, "flowchart LR\nA --> C")
  );
  assert.notEqual(
    revision,
    createMermaidBlockRevision(
      { ...first.located.block, filePath: "notes/other.md" },
      first.located.source
    )
  );

  const replacement = replaceLocatedMermaidBlock(
    documentText,
    first.located,
    "flowchart LR\nA[Renamed] --> B[End]"
  );
  assert.equal(replacement.ok, true, JSON.stringify(replacement));
  if (replacement.ok) {
    assert.equal(
      replacement.replacement.documentText,
      documentText.replace(
        "flowchart LR\nA[Start] --> B[End]",
        "flowchart LR\nA[Renamed] --> B[End]"
      )
    );
    const relocated = locateMermaidBlock(
      replacement.replacement.documentText,
      replacement.replacement.located.block,
      "flowchart LR\nA[Renamed] --> B[End]"
    );
    assert.equal(relocated.ok, true);
  }

  const invalidReplacement = replaceLocatedMermaidBlock(
    documentText,
    first.located,
    "flowchart LR\nA --> B\n```"
  );
  assert.equal(invalidReplacement.ok, false);
}

class TestMermaidBlockTransaction implements MermaidBlockTransactionPort {
  readCalls = 0;
  commitCalls = 0;
  failNextCommit = false;

  constructor(public documentText: string) {}

  async read(request: MermaidBlockReadRequest): Promise<MermaidBlockReadResult> {
    this.readCalls += 1;
    const located = locateMermaidBlock(
      this.documentText,
      request.block,
      request.originalSource
    );
    if (!located.ok) {
      return {
        ok: false,
        code:
          located.code === "source_changed"
            ? "revision_conflict"
            : located.code === "ambiguous_block"
              ? "ambiguous_block"
              : "block_not_found",
        message: located.message,
        currentSource: located.currentSource
      };
    }

    const revision = createMermaidBlockRevision(
      located.located.block,
      located.located.source
    );
    if (revision !== request.expectedRevision) {
      return {
        ok: false,
        code: "revision_conflict",
        message: "The Mermaid block changed.",
        currentSource: located.located.source
      };
    }

    return { ok: true, located: located.located, revision };
  }

  async commit(
    request: MermaidBlockCommitRequest
  ): Promise<MermaidBlockCommitResult> {
    this.commitCalls += 1;
    if (this.failNextCommit) {
      this.failNextCommit = false;
      return {
        ok: false,
        code: "write_failed",
        message: "Synthetic transaction failure."
      };
    }

    const current = await this.read({
      block: request.block,
      originalSource: request.originalSource,
      expectedRevision: request.expectedRevision
    });
    if (!current.ok) {
      return current;
    }

    const replacement = replaceLocatedMermaidBlock(
      this.documentText,
      current.located,
      request.candidateSource
    );
    if (!replacement.ok) {
      return {
        ok: false,
        code: "write_failed",
        message: replacement.message,
        currentSource: current.located.source
      };
    }

    this.documentText = replacement.replacement.documentText;
    return {
      ok: true,
      located: replacement.replacement.located,
      revision: createMermaidBlockRevision(
        replacement.replacement.located.block,
        replacement.replacement.located.source
      )
    };
  }
}

function createVisualSaveRequest(
  block: MermaidBlockLocation,
  originalSource: string,
  candidateSource: string,
  expectedRevision: string,
  isSessionDestroyed?: () => boolean
): VisualEditorSaveRequest {
  return {
    block,
    originalSource,
    candidateSource,
    expectedRevision,
    parseSource: parseFlowchart,
    parseMermaid: async () => ({ diagramType: "flowchart-v2" }),
    renderMermaid: async () => ({ svg: "<svg></svg>" }),
    isSessionDestroyed
  };
}

async function testVisualSaveCoordinator(): Promise<void> {
  const source = "flowchart LR\nA[Start] --> B[End]";
  const candidate = "flowchart LR\nA[Renamed] --> B[End]";
  const documentText = `# Note\n\n\`\`\`mermaid\n${source}\n\`\`\`\n\nAfter`;
  const block = {
    filePath: "notes/save.md",
    blockFrom: 0,
    blockTo: 0,
    sourceFrom: 0,
    sourceTo: 0,
    lineStart: 2,
    lineEnd: 5
  };
  const located = locateMermaidBlock(documentText, block, source);
  assert.equal(located.ok, true);
  if (!located.ok) {
    return;
  }
  const revision = createMermaidBlockRevision(
    located.located.block,
    located.located.source
  );

  const transaction = new TestMermaidBlockTransaction(documentText);
  const coordinator = new VisualEditorSaveCoordinator(transaction);
  const saved = await coordinator.save(
    createVisualSaveRequest(
      located.located.block,
      located.located.source,
      candidate,
      revision
    )
  );
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.equal(transaction.commitCalls, 1);
  assert.match(transaction.documentText, /A\[Renamed\]/);
  assert.match(transaction.documentText, /^# Note\n\n```mermaid\n/);
  assert.match(transaction.documentText, /\n```\n\nAfter$/);

  const conflictTransaction = new TestMermaidBlockTransaction(documentText);
  conflictTransaction.documentText = documentText.replace("Start", "External");
  const conflict = await new VisualEditorSaveCoordinator(
    conflictTransaction
  ).save(
    createVisualSaveRequest(
      located.located.block,
      located.located.source,
      candidate,
      revision
    )
  );
  assert.equal(conflict.ok, false);
  if (!conflict.ok) {
    assert.equal(conflict.code, "revision_conflict");
    assert.equal(conflict.draftSource, candidate);
  }
  assert.equal(conflictTransaction.commitCalls, 0);

  const invalidTransaction = new TestMermaidBlockTransaction(documentText);
  const invalid = await new VisualEditorSaveCoordinator(invalidTransaction).save(
    createVisualSaveRequest(
      located.located.block,
      located.located.source,
      "flowchart LR\nA[Broken",
      revision
    )
  );
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.equal(invalid.code, "validation_failed");
    assert.equal(invalid.draftSource, "flowchart LR\nA[Broken");
  }
  assert.equal(invalidTransaction.commitCalls, 0);

  const cancelledTransaction = new TestMermaidBlockTransaction(documentText);
  const controller = new AbortController();
  controller.abort();
  const cancelled = await new VisualEditorSaveCoordinator(
    cancelledTransaction
  ).save(
    createVisualSaveRequest(
      located.located.block,
      located.located.source,
      candidate,
      revision
    ),
    controller.signal
  );
  assert.equal(cancelled.ok, false);
  if (!cancelled.ok) {
    assert.equal(cancelled.code, "cancelled");
  }
  assert.equal(cancelledTransaction.readCalls, 0);

  const destroyedTransaction = new TestMermaidBlockTransaction(documentText);
  const destroyed = await new VisualEditorSaveCoordinator(
    destroyedTransaction
  ).save(
    createVisualSaveRequest(
      located.located.block,
      located.located.source,
      candidate,
      revision,
      () => true
    )
  );
  assert.equal(destroyed.ok, false);
  if (!destroyed.ok) {
    assert.equal(destroyed.code, "session_destroyed");
  }
  assert.equal(destroyedTransaction.readCalls, 0);

  let sessionDestroyed = false;
  let releaseMermaidParse = (): void => undefined;
  let markMermaidParseStarted = (): void => undefined;
  const mermaidParseStarted = new Promise<void>((resolve) => {
    markMermaidParseStarted = resolve;
  });
  const destroyedDuringTransaction =
    new TestMermaidBlockTransaction(documentText);
  const destroyedDuringSave = new VisualEditorSaveCoordinator(
    destroyedDuringTransaction
  ).save({
    ...createVisualSaveRequest(
      located.located.block,
      located.located.source,
      candidate,
      revision,
      () => sessionDestroyed
    ),
    parseMermaid: async () => {
      markMermaidParseStarted();
      await new Promise<void>((resolve) => {
        releaseMermaidParse = resolve;
      });
      return { diagramType: "flowchart-v2" };
    }
  });
  await mermaidParseStarted;
  sessionDestroyed = true;
  releaseMermaidParse();
  const destroyedDuring = await destroyedDuringSave;
  assert.equal(destroyedDuring.ok, false);
  if (!destroyedDuring.ok) {
    assert.equal(destroyedDuring.code, "session_destroyed");
    assert.equal(destroyedDuring.draftSource, candidate);
  }
  assert.equal(destroyedDuringTransaction.commitCalls, 0);
  const failedTransaction = new TestMermaidBlockTransaction(documentText);
  failedTransaction.failNextCommit = true;
  const failed = await new VisualEditorSaveCoordinator(failedTransaction).save(
    createVisualSaveRequest(
      located.located.block,
      located.located.source,
      candidate,
      revision
    )
  );
  assert.equal(failed.ok, false);
  if (!failed.ok) {
    assert.equal(failed.code, "write_failed");
    assert.equal(failed.draftSource, candidate);
  }
  assert.equal(failedTransaction.documentText, documentText);
}

export default async function runTests(): Promise<void> {
  testDefaults();
  testValidSettings();
  testLegacyAndInvalidValues();
  testI18n();
  testRendererConfig();
  testViewerLayout();
  testViewerZoom();
  testViewerChrome();
  testVisualModeViewerInteraction();
  await testClipboardCopy();
  await testVisualEditorWorkspace();
  await testWorkspaceLateEntityRefresh();
  await testWorkspaceGroupMembershipDrag();
  testSourceModel();
  testMermaidBlockLocation();
  testFlowchartParser();
  testFlowchartParserVariants();
  testFlowchartParserFallbacks();
  testExtendedFlowchartGrammarAndOperations();
  testFlowchartPerformanceTier();
  testSvgEntityMapping();
  testSvgEntityMappingVariants();
  testVisualEditorSession();
  testFlowchartOperations();
  await testVisualValidation();
  await testVisualSaveCoordinator();
  testExportHelpers();
  await testHostContract();
  console.log("PASS core, host, and viewer tests");
}

async function testClipboardCopy(): Promise<void> {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    pretendToBeVisual: true,
    url: "https://mermaid.test/"
  });
  const restoreGlobals = installMermaidDomGlobals(dom);
  try {
    let copied = "";
    Object.defineProperty(dom.window.navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          copied = text;
        }
      }
    });
    assert.equal(await copyTextToClipboard("flowchart LR\nA --> B"), true);
    assert.equal(copied, "flowchart LR\nA --> B");
  } finally {
    restoreGlobals();
    dom.window.close();
  }
}

async function testWorkspaceLateEntityRefresh(): Promise<void> {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    pretendToBeVisual: true,
    url: "https://mermaid.test/"
  });
  const restoreGlobals = installMermaidDomGlobals(dom);
  try {
    const document = dom.window.document;
    const host = document.createElement("div");
    const viewerElement = document.createElement("div");
    const viewport = document.createElement("div");
    const rendered = document.createElement("div");
    viewport.append(rendered);
    viewerElement.append(viewport);
    document.body.append(host);
    const viewer = {
      element: viewerElement,
      viewport,
      rendered,
      refreshLayout: () => undefined,
      layoutState: {
        scale: 1,
        baseScale: 1,
        translateX: 0,
        translateY: 0,
        fitMode: "default",
        viewportWidth: 100,
        viewportHeight: 100,
        contentWidth: 100,
        contentHeight: 100
      },
      preserveViewForNextLayout: () => undefined,
      refreshLayoutPreservingView: () => undefined,
      setToolbarVisible: () => undefined
    } as unknown as DiagramViewer;
    const source = "flowchart LR\nA[Start] --> B[End]";
    const labels = getStrings("en", "en-US");
    const workspace = new VisualEditorWorkspace({
      hostElement: host,
      viewer,
      source,
      block: {
        filePath: "notes/late-refresh.md",
        blockFrom: 0,
        blockTo: source.length,
        sourceFrom: 0,
        sourceTo: source.length
      },
      labels,
      autoEnterEdit: true,
      renderSource: async () => undefined,
      saveSource: async () => ({
        ok: false,
        code: "cancelled",
        message: "not used",
        draftSource: ""
      }),
      copyText: async () => true,
      onSourceChanged: () => undefined,
      onSaved: () => undefined
    });
    await waitForDomTurn(dom);
    assert.equal(workspace.isEditing, true);
    assert.equal(
      host.querySelector(".mermaid-box-visual-editor-overlay"),
      null,
      "an overlay must wait for an actual rendered SVG"
    );

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.innerHTML = `
      <g class="nodes">
        <g class="node" id="late-flowchart-A-0"><g class="label">Start</g></g>
        <g class="node" id="late-flowchart-B-1"><g class="label">End</g></g>
      </g>
      <g class="edgePaths">
        <path class="flowchart-link" data-id="L_A_B_0"></path>
      </g>
    `;
    rendered.append(svg);
    workspace.refreshRenderedEntities();
    await waitForDomTurn(dom);
    assert.ok(host.querySelector(".mermaid-box-visual-editor-overlay"));
    assert.equal(
      host.querySelectorAll(".mermaid-box-visual-editor-hit--node").length,
      2
    );
    assert.equal(
      host.querySelectorAll(".mermaid-box-visual-editor-hit--edge").length,
      1
    );
    workspace.destroy();
  } finally {
    restoreGlobals();
    dom.window.close();
  }
}

async function testWorkspaceGroupMembershipDrag(): Promise<void> {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    pretendToBeVisual: true,
    url: "https://mermaid.test/"
  });
  const restoreGlobals = installMermaidDomGlobals(dom);
  try {
    const document = dom.window.document;
    const host = document.createElement("div");
    const viewerElement = document.createElement("div");
    const viewport = document.createElement("div");
    const rendered = document.createElement("div");
    viewport.append(rendered);
    viewerElement.append(viewport);
    document.body.append(host);
    const viewer = {
      element: viewerElement,
      viewport,
      rendered,
      refreshLayout: () => undefined,
      layoutState: {
        scale: 1,
        baseScale: 1,
        translateX: 0,
        translateY: 0,
        fitMode: "default",
        viewportWidth: 100,
        viewportHeight: 100,
        contentWidth: 100,
        contentHeight: 100
      },
      preserveViewForNextLayout: () => undefined,
      refreshLayoutPreservingView: () => undefined,
      setToolbarVisible: () => undefined
    } as unknown as DiagramViewer;
    const source = [
      "flowchart LR",
      "subgraph one[One]",
      "A[Start]",
      "end",
      "B[End]"
    ].join("\n");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.innerHTML = `
      <g class="cluster"><g class="cluster-label">One</g></g>
      <g class="nodes">
        <g class="node" id="group-flowchart-A-0"><g class="label">Start</g></g>
        <g class="node" id="group-flowchart-B-1"><g class="label">End</g></g>
      </g>
    `;
    const cluster = svg.querySelector(".cluster");
    const nodeB = svg.querySelector("#group-flowchart-B-1");
    assert.ok(cluster && nodeB);
    Object.defineProperty(cluster, "getBoundingClientRect", {
      configurable: true,
      value: () => ({
        x: 200,
        y: 10,
        left: 200,
        top: 10,
        right: 320,
        bottom: 90,
        width: 120,
        height: 80,
        toJSON: () => ({})
      })
    });
    Object.defineProperty(nodeB, "getBoundingClientRect", {
      configurable: true,
      value: () => ({
        x: 10,
        y: 10,
        left: 10,
        top: 10,
        right: 90,
        bottom: 50,
        width: 80,
        height: 40,
        toJSON: () => ({})
      })
    });
    rendered.append(svg);
    const labels = getStrings("en", "en-US");
    const changedSources: string[] = [];
    const workspace = new VisualEditorWorkspace({
      hostElement: host,
      viewer,
      source,
      block: {
        filePath: "notes/group-drag.md",
        blockFrom: 0,
        blockTo: source.length,
        sourceFrom: 0,
        sourceTo: source.length
      },
      labels,
      autoEnterEdit: true,
      renderSource: async (nextSource) => {
        changedSources.push(nextSource);
      },
      saveSource: async () => ({
        ok: false,
        code: "cancelled",
        message: "not used",
        draftSource: ""
      }),
      copyText: async () => true,
      onSourceChanged: (nextSource) => changedSources.push(nextSource),
      onSaved: () => undefined
    });
    await waitForDomTurn(dom);
    const nodeHits = Array.from(
      host.querySelectorAll<HTMLElement>(
        ".mermaid-box-visual-editor-hit--node"
      )
    );
    const targetNodeHit = nodeHits.find((hit) =>
      hit.getAttribute("aria-labelledby") &&
      document.getElementById(
        hit.getAttribute("aria-labelledby") ?? ""
      )?.textContent?.includes("B")
    );
    assert.ok(targetNodeHit);
    const membershipHandle = targetNodeHit.querySelector<HTMLElement>(
      ".mermaid-box-visual-editor-membership-handle"
    );
    assert.ok(membershipHandle);
    const groupHit = host.querySelector<HTMLElement>(
      ".mermaid-box-visual-editor-hit--group"
    );
    assert.ok(groupHit);
    groupHit.click();
    assert.equal(
      host.querySelector(".mermaid-box-visual-editor-inspector-title")
        ?.textContent,
      "Group: one"
    );
    Object.defineProperty(groupHit, "getBoundingClientRect", {
      configurable: true,
      value: () => ({
        x: 200,
        y: 10,
        left: 200,
        top: 10,
        right: 320,
        bottom: 90,
        width: 120,
        height: 80,
        toJSON: () => ({})
      })
    });
    const pointer = (
      type: "pointerdown" | "pointermove" | "pointerup",
      target: EventTarget,
      clientX: number,
      clientY: number
    ): void => {
      const event = new dom.window.MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX,
        clientY
      });
      target.dispatchEvent(event);
    };
    pointer("pointerdown", membershipHandle, 40, 30);
    pointer("pointermove", window, 240, 50);
    const membershipGhost = document.querySelector<HTMLElement>(
      ".mermaid-box-visual-editor-membership-ghost.is-visible"
    );
    assert.ok(membershipGhost);
    assert.equal(
      document.body.classList.contains("mermaid-box-membership-dragging"),
      true
    );
    pointer("pointerup", window, 240, 50);
    assert.equal(
      document.querySelector(".mermaid-box-visual-editor-membership-ghost"),
      null
    );
    assert.equal(
      document.body.classList.contains("mermaid-box-membership-dragging"),
      false
    );
    await waitForCondition(
      () => changedSources.some((value) => value.includes("B[End]")),
      dom
    );
    const updated = parseFlowchart(changedSources.at(-1) ?? "");
    assert.equal(
      updated.nodes.find((node) => node.id === "B")?.subgraphId,
      "one"
    );
    workspace.destroy();
  } finally {
    restoreGlobals();
    dom.window.close();
  }
}
function testFlowchartParser(): void {
  const simpleSource =
    "flowchart LR\n  %% keep this comment\n\n  A[Start] -->|Yes| B(End);\n  C{Choice} --> D([Done])\n";
  const simple = parseFlowchart(simpleSource);
  assert.equal(simple.compatibility, "full");
  assert.equal(simple.header?.keyword, "flowchart");
  assert.equal(simple.header?.direction, "LR");
  assert.equal(
    simple.header ? simpleSource.slice(simple.header.range.start, simple.header.range.end) : "",
    "flowchart LR"
  );
  assert.equal(simple.nodes.length, 4);
  assert.equal(simple.edges.length, 2);
  assert.deepEqual(
    simple.trivia.map((item) => item.kind),
    ["comment", "blank"]
  );
  assert.ok(
    simple.protectedSpans.some(
      (span) => simpleSource.slice(span.range.start, span.range.end) === "%% keep this comment"
    )
  );

  const nodeA = simple.nodes.find((node) => node.id === "A");
  assert.equal(nodeA?.label, "Start");
  assert.equal(nodeA?.shape, "rectangle");
  assert.equal(nodeA?.declarations.length, 1);
  const edgeToB = simple.edges[0];
  assert.equal(edgeToB?.kind, "arrow");
  assert.equal(edgeToB?.label, "Yes");
  assert.equal(
    simpleSource.slice(edgeToB?.connectorRange.start, edgeToB?.connectorRange.end),
    "-->|Yes|"
  );
  assert.equal(
    simpleSource.slice(edgeToB?.labelRange?.start, edgeToB?.labelRange?.end),
    "Yes"
  );
  assert.equal(
    simpleSource.slice(edgeToB?.statementRange.start, edgeToB?.statementRange.end),
    "A[Start] -->|Yes| B(End)"
  );

  const crlfSource = "graph TD\r\n  A[\"中文 😀\"] --> B\r\n";
  const crlf = parseFlowchart(crlfSource);
  assert.equal(crlf.compatibility, "full");
  assert.equal(crlf.header?.keyword, "graph");
  assert.equal(crlf.nodes[0]?.label, "中文 😀");
  assert.equal(crlf.edges[0]?.statementRange.startLine, 1);
  assert.equal(crlf.edges[0]?.statementRange.startColumn, 2);
  assert.equal(
    crlfSource.slice(crlf.edges[0]?.statementRange.start, crlf.edges[0]?.statementRange.end),
    "A[\"中文 😀\"] --> B"
  );

  const chainSource = [
    "flowchart LR",
    "A --> B -->|Next| C",
    "C -.-> D ==> E"
  ].join("\n");
  const chain = parseFlowchart(chainSource);
  assert.equal(chain.compatibility, "full", JSON.stringify(chain.reasons));
  assert.equal(chain.nodes.length, 5);
  assert.equal(chain.edges.length, 4);
  assert.deepEqual(
    chain.edges.map((edge) => [edge.fromId, edge.toId, edge.label]),
    [
      ["A", "B", ""],
      ["B", "C", "Next"],
      ["C", "D", ""],
      ["D", "E", ""]
    ]
  );
  assert.deepEqual(
    chain.edges.map((edge) => [edge.chainIndex, edge.chainSize]),
    [
      [0, 2],
      [1, 2],
      [0, 2],
      [1, 2]
    ]
  );
  assert.equal(
    chainSource.slice(
      chain.edges[1]?.fromExpressionRange.start,
      chain.edges[1]?.fromExpressionRange.end
    ),
    "B"
  );
  assert.equal(
    chainSource.slice(
      chain.edges[1]?.toExpressionRange.start,
      chain.edges[1]?.toExpressionRange.end
    ),
    "C"
  );

  const groupedChainSource = [
    "flowchart TB",
    'subgraph ingress["入口与校验"]',
    '  request["用户请求"]',
    '  gateway["API Gateway"]',
    '  auth{"身份有效?"}',
    '  reject["返回 401"]',
    "end",
    'subgraph processing["异步处理"]',
    '  quota{"配额充足?"}',
    '  queue[("任务队列")]',
    '  worker["Worker Pool"]',
    "end",
    "request --> gateway --> auth",
    "auth -- 否 --> reject",
    "auth -- 是 --> quota",
    "quota -- 是 --> queue",
    "queue --> worker"
  ].join("\n");
  const groupedChain = parseFlowchart(groupedChainSource);
  assert.equal(
    groupedChain.compatibility,
    "full",
    JSON.stringify(groupedChain.reasons)
  );
  assert.equal(groupedChain.subgraphs.length, 2);
  assert.equal(groupedChain.nodes.length, 7);
  assert.equal(groupedChain.edges.length, 6);
  assert.deepEqual(
    groupedChain.edges
      .slice(0, 2)
      .map((edge) => [edge.fromId, edge.toId, edge.chainIndex]),
    [
      ["request", "gateway", 0],
      ["gateway", "auth", 1]
    ]
  );

  const configSource = [
    "---",
    "config:",
    "  layout: elk",
    "  flowchart:",
    "    curve: rounded",
    "---",
    "flowchart TB",
    "  A[Start] --> B[End]"
  ].join("\n");
  const configured = parseFlowchart(configSource);
  assert.equal(
    configured.compatibility,
    "full",
    JSON.stringify(configured.reasons)
  );
  assert.equal(configured.header?.direction, "TB");
  assert.equal(configured.edges.length, 1);
  assert.equal(configured.flowchartCurve, "rounded");
  assert.equal(configured.flowchartLayout, "elk");
  assert.equal(
    configured.protectedSpans.some((span) =>
      configSource
        .slice(span.range.start, span.range.end)
        .includes("layout: elk")
    ),
    false
  );
}

function testFlowchartParserVariants(): void {
  const source = [
    "flowchart TB",
    "A --- B",
    "B -.-> C",
    "C ==> D",
    "D -- middle --> E",
    "E == thick ==> F",
    "F -- line label --- G"
  ].join("\n");
  const result = parseFlowchart(source);
  assert.equal(result.compatibility, "full");
  assert.equal(result.nodes.length, 7);
  assert.deepEqual(
    result.edges.map((edge) => edge.kind),
    ["line", "dotted-arrow", "thick-arrow", "arrow", "thick-arrow", "line"]
  );
  assert.equal(result.edges[3]?.label, "middle");
  assert.equal(result.edges[3]?.connectorText, "-- middle -->");
  assert.equal(result.edges[4]?.label, "thick");
  assert.equal(result.edges[4]?.connectorText, "== thick ==>");
  assert.equal(result.edges[5]?.label, "line label");
  assert.equal(result.edges[5]?.connectorText, "-- line label ---");

  const duplicateSource = [
    "flowchart LR",
    "A[One]",
    "B --> A[Two]"
  ].join("\n");
  const duplicate = parseFlowchart(duplicateSource);
  assert.equal(duplicate.compatibility, "partial");
  assert.ok(
    duplicate.reasons.some(
      (reason) => reason.code === "duplicate_node_declaration"
    )
  );
  const repeatedA = duplicate.nodes.find((node) => node.id === "A");
  assert.equal(repeatedA?.declarations.length, 2);
  assert.equal(repeatedA?.label, "One");
}

function testFlowchartParserFallbacks(): void {
  const partialSource = [
    "flowchart TD",
    "subgraph hidden",
    "A --> B",
    "end",
    "classDef hot fill:#f00",
    "C[[Store]]",
    "D --> E --> F",
    "G & H --> I",
    "J[One]",
    "K --> J[Two]"
  ].join("\n");
  const partial = parseFlowchart(partialSource);
  assert.equal(partial.compatibility, "partial");
  const reasonCodes = new Set(partial.reasons.map((reason) => reason.code));
  for (const expectedCode of [
    "node_group_not_supported",
    "duplicate_node_declaration"
  ]) {
    assert.ok(reasonCodes.has(expectedCode), expectedCode);
  }
  assert.equal(reasonCodes.has("edge_chain_not_supported"), false);
  assert.equal(partial.nodes.some((node) => node.id === "A"), true);
  assert.equal(partial.nodes.some((node) => node.id === "B"), true);
  assert.equal(partial.nodes.some((node) => node.id === "C"), true);
  assert.equal(partial.subgraphs[0]?.title, "hidden");
  const protectedText = partial.protectedSpans.map((span) =>
    partialSource.slice(span.range.start, span.range.end)
  );
  assert.ok(protectedText.includes("classDef hot fill:#f00"));
  assert.equal(protectedText.includes("D --> E --> F"), false);
  assert.equal(
    partial.edges.some(
      (edge) =>
        edge.fromId === "D" && edge.toId === "E" && edge.chainIndex === 0
    ),
    true
  );

  const preview = parseFlowchart("sequenceDiagram\nAlice->>Bob: Hi");
  assert.equal(preview.compatibility, "preview");
  assert.equal(preview.reasons[0]?.code, "non_flowchart_diagram");
  assert.equal(preview.nodes.length, 0);
  assert.equal(preview.edges.length, 0);

  const missingHeader = parseFlowchart("A --> B");
  assert.equal(missingHeader.compatibility, "invalid");
  assert.equal(missingHeader.reasons[0]?.code, "missing_flowchart_header");

  const invalidHeader = parseFlowchart("flowchart XY\nA --> B");
  assert.equal(invalidHeader.compatibility, "invalid");
  assert.equal(invalidHeader.reasons[0]?.code, "invalid_flowchart_header");

  const malformed = parseFlowchart("flowchart LR\nA[broken");
  assert.equal(malformed.compatibility, "invalid");
  assert.equal(malformed.reasons[0]?.code, "unterminated_node_label");

  const unsupportedEllipse = parseFlowchart("flowchart LR\nA(-Ellipse-)");
  assert.equal(unsupportedEllipse.compatibility, "partial");
  assert.equal(
    unsupportedEllipse.reasons[0]?.code,
    "node_shape_not_supported"
  );

  const multipleStatements = parseFlowchart("flowchart LR\nA --> B; C --> D");
  assert.equal(multipleStatements.compatibility, "partial");
  assert.ok(
    multipleStatements.reasons.some(
      (reason) => reason.code === "multiple_statements_not_supported"
    )
  );

  const directive = parseFlowchart(
    "%%{init: { 'theme': 'dark' }}%%\nflowchart LR\nA --> B"
  );
  assert.equal(directive.compatibility, "partial");
  assert.equal(directive.header?.direction, "LR");
  assert.equal(directive.nodes.length, 2);
  assert.ok(
    directive.reasons.some((reason) => reason.code === "unsupported_directive")
  );

  const lineChain = parseFlowchart("flowchart LR\nA --- B --> C");
  assert.equal(lineChain.compatibility, "full");
  assert.deepEqual(
    lineChain.edges.map((edge) => [edge.kind, edge.chainIndex, edge.chainSize]),
    [
      ["line", 0, 2],
      ["arrow", 1, 2]
    ]
  );

  const leadingComment = parseFlowchart("%% leading comment\nflowchart LR\nA --> B");
  assert.equal(leadingComment.compatibility, "full");
  assert.equal(leadingComment.header?.direction, "LR");
  assert.equal(leadingComment.trivia[0]?.kind, "comment");
  const empty = parseFlowchart("");
  assert.equal(empty.compatibility, "invalid");
  assert.equal(empty.reasons[0]?.code, "missing_flowchart_header");
}

function testExtendedFlowchartGrammarAndOperations(): void {
  const shapesSource = [
    "flowchart LR",
    "A[Rectangle]",
    "B(Rounded)",
    "C([Stadium])",
    "D[[Subroutine]]",
    "E[(Database)]",
    "F((Circle))",
    "G(((Double)))",
    "I>Asymmetric]",
    "J{Diamond}",
    "K{{Hexagon}}",
    String.raw`L[/Parallelogram right/]`,
    String.raw`M[\Parallelogram left\]`,
    String.raw`N[/Trapezoid\]`,
    String.raw`O[\Inverted trapezoid/]`
  ].join("\n");
  const shapes = parseFlowchart(shapesSource);
  assert.equal(shapes.compatibility, "full", JSON.stringify(shapes.reasons));
  assert.deepEqual(
    shapes.nodes.map((node) => node.shape),
    [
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
    ]
  );
  for (const [index, node] of shapes.nodes.entries()) {
    const targetShape = NODE_SHAPE_TEST_ORDER[index % NODE_SHAPE_TEST_ORDER.length];
    assert.ok(targetShape);
    const shapeOperation = changeFlowchartNodeShape(
      shapes,
      node.id,
      targetShape
    );
    assert.equal(shapeOperation.ok, true, `${node.id} -> ${targetShape}`);
    if (shapeOperation.ok) {
      const edited = applyFlowchartOperationPlan(shapes, shapeOperation.edits);
      const reparsed = parseFlowchart(edited);
      assert.equal(reparsed.compatibility, "full");
      assert.equal(
        reparsed.nodes.find((candidate) => candidate.id === node.id)?.shape,
        targetShape
      );
    }
  }

  const allShapeSource = [
    "flowchart LR",
    ...FLOWCHART_SHAPE_OPTIONS.map(
      (shape, index) =>
        `S${index}@{ shape: ${shape}, label: "${shape}" }`
    )
  ].join("\n");
  const allShapes = parseFlowchart(allShapeSource);
  assert.equal(
    allShapes.compatibility,
    "full",
    JSON.stringify(allShapes.reasons)
  );
  assert.deepEqual(
    allShapes.nodes.map((node) => node.shape),
    FLOWCHART_SHAPE_OPTIONS
  );
  for (const shape of FLOWCHART_SHAPE_OPTIONS) {
    const operation = changeFlowchartNodeShape(allShapes, "S0", shape);
    assert.equal(operation.ok, true, `S0 -> ${shape}`);
    if (operation.ok) {
      const edited = applyFlowchartOperationPlan(allShapes, operation.edits);
      const reparsed = parseFlowchart(edited);
      assert.equal(
        reparsed.compatibility,
        "full",
        `reparse ${shape}: ${JSON.stringify(reparsed.reasons)}`
      );
      assert.equal(
        reparsed.nodes.find((node) => node.id === "S0")?.shape,
        shape
      );
    }
  }

  const connectors = parseFlowchart(
    [
      "flowchart LR",
      "A -- middle --> B",
      "B -. dotted .-> C",
      "C == thick ==> D",
      "D <--> E",
      "E o--o F",
      "F --x G"
    ].join("\n")
  );
  assert.equal(connectors.compatibility, "full", JSON.stringify(connectors.reasons));
  assert.deepEqual(
    connectors.edges.map((edge) => [
      edge.stroke,
      edge.startMarker,
      edge.endMarker,
      edge.label
    ]),
    [
      ["normal", "none", "arrow", "middle"],
      ["dotted", "none", "arrow", "dotted"],
      ["thick", "none", "arrow", "thick"],
      ["normal", "arrow", "arrow", ""],
      ["normal", "circle", "circle", ""],
      ["normal", "none", "cross", ""]
    ]
  );

  const grouped = parseFlowchart(
    [
      "flowchart LR",
      "subgraph grp[Group]",
      "direction TB",
      "A[Start]",
      "B[End]",
      "A --> B",
      "end",
      "classDef accent fill:#f00",
      "class A accent"
    ].join("\n")
  );
  assert.equal(grouped.compatibility, "full", JSON.stringify(grouped.reasons));
  assert.equal(grouped.subgraphs[0]?.id, "grp");
  assert.equal(grouped.subgraphs[0]?.title, "Group");
  assert.equal(grouped.subgraphs[0]?.direction, "TB");
  assert.deepEqual(grouped.subgraphs[0]?.memberIds, ["A", "B"]);
  assert.equal(grouped.nodes.every((node) => node.subgraphId === "grp"), true);
  assert.equal(
    grouped.protectedSpans.some((span) =>
      grouped.source.slice(span.range.start, span.range.end).startsWith("classDef")
    ),
    true
  );

  const shapeParsed = parseFlowchart("flowchart LR\nA[Start] --> B[End]");
  const shapeChange = changeFlowchartNodeShape(shapeParsed, "A", "hexagon");
  assert.equal(shapeChange.ok, true);
  if (shapeChange.ok) {
    const edited = applyFlowchartOperationPlan(shapeParsed, shapeChange.edits);
    assert.match(edited, /A\{\{"Start"\}\}/);
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }

  const nodeStyle = updateFlowchartEntityStyle(shapeParsed, "A", {
    fill: "#ffeedd",
    stroke: "#334455",
    "stroke-width": "3px"
  });
  assert.equal(nodeStyle.ok, true);
  if (nodeStyle.ok) {
    const edited = applyFlowchartOperationPlan(shapeParsed, nodeStyle.edits);
    assert.match(
      edited,
      /style A fill:#ffeedd,stroke:#334455,stroke-width:3px/
    );
    const reparsed = parseFlowchart(edited);
    assert.equal(reparsed.compatibility, "full");
    assert.deepEqual(reparsed.styles[0]?.properties, {
      fill: "#ffeedd",
      stroke: "#334455",
      "stroke-width": "3px"
    });
  }

  const edgeAppearance = updateFlowchartEdgeAppearance(shapeParsed, 0, {
    stroke: "#cc3300",
    "stroke-width": "4px"
  });
  assert.equal(edgeAppearance.ok, true);
  if (edgeAppearance.ok) {
    const edited = applyFlowchartOperationPlan(
      shapeParsed,
      edgeAppearance.edits
    );
    assert.match(edited, /linkStyle 0 stroke:#cc3300,stroke-width:4px/);
    const reparsed = parseFlowchart(edited);
    assert.equal(reparsed.compatibility, "full");
    assert.deepEqual(reparsed.styles[0]?.edgeIndexes, [0]);
  }

  const directionChange = changeFlowchartDirection(shapeParsed, "RL");
  assert.equal(directionChange.ok, true);
  if (directionChange.ok) {
    assert.match(
      applyFlowchartOperationPlan(shapeParsed, directionChange.edits),
      /^flowchart RL/
    );
  }

  const edgeStyle = changeFlowchartEdgeStyle(shapeParsed, 0, {
    stroke: "thick",
    startMarker: "circle",
    endMarker: "circle"
  });
  assert.equal(edgeStyle.ok, true);
  if (edgeStyle.ok) {
    const edited = applyFlowchartOperationPlan(shapeParsed, edgeStyle.edits);
    assert.match(edited, /A\[Start\] o==o B\[End\]/);
    const reparsed = parseFlowchart(edited);
    assert.equal(reparsed.compatibility, "full");
    assert.equal(reparsed.edges[0]?.startMarker, "circle");
    assert.equal(reparsed.edges[0]?.endMarker, "circle");
  }

  const independentMarkers = changeFlowchartEdgeStyle(shapeParsed, 0, {
    stroke: "dotted",
    startMarker: "arrow",
    endMarker: "circle"
  });
  assert.equal(independentMarkers.ok, false);
  if (!independentMarkers.ok) {
    assert.equal(independentMarkers.code, "invalid_connector");
  }

  const pairedMarkers = changeFlowchartEdgeStyle(shapeParsed, 0, {
    stroke: "dotted",
    startMarker: "circle",
    endMarker: "circle"
  });
  assert.equal(pairedMarkers.ok, true);
  if (pairedMarkers.ok) {
    const edited = applyFlowchartOperationPlan(
      shapeParsed,
      pairedMarkers.edits
    );
    assert.match(edited, /A\[Start\] o-\.-o B\[End\]/);
    const reparsed = parseFlowchart(edited);
    assert.equal(reparsed.compatibility, "full");
    assert.equal(reparsed.edges[0]?.startMarker, "circle");
    assert.equal(reparsed.edges[0]?.endMarker, "circle");
  }

  for (const stroke of ["normal", "dotted", "thick"] as const) {
    for (const startMarker of ["none", "arrow", "circle", "cross"] as const) {
      for (const endMarker of ["none", "arrow", "circle", "cross"] as const) {
        const connector = buildConnector({
          stroke,
          startMarker,
          endMarker
        });
        const parsedConnector = parseFlowchart(
          `flowchart LR\nA ${connector} B`
        );
        assert.equal(
          parsedConnector.compatibility,
          "full",
          `${stroke}/${startMarker}/${endMarker}: ${connector}`
        );
        assert.equal(parsedConnector.edges[0]?.stroke, stroke);
        assert.equal(parsedConnector.edges[0]?.startMarker, startMarker);
        assert.equal(parsedConnector.edges[0]?.endMarker, endMarker);
      }
    }
  }
  assert.equal(
    buildConnector({
      stroke: "dotted",
      startMarker: "none",
      endMarker: "arrow"
    }),
    "-.->"
  );

  const curveInsert = changeFlowchartCurve(shapeParsed, "stepBefore");
  assert.equal(curveInsert.ok, true);
  if (curveInsert.ok) {
    const edited = applyFlowchartOperationPlan(shapeParsed, curveInsert.edits);
    assert.ok(
      edited.startsWith(
        "---\nconfig:\n  flowchart:\n    curve: stepBefore\n---\nflowchart LR"
      )
    );
    assert.equal(parseFlowchart(edited).flowchartCurve, "stepBefore");
  }

  const curveConfiguredParsed = parseFlowchart(
    [
      "---",
      "config:",
      "  layout: elk",
      "  flowchart:",
      "    curve: rounded",
      "---",
      "flowchart LR",
      "A[Start] --> B[End]"
    ].join("\n")
  );
  const curveReplace = changeFlowchartCurve(curveConfiguredParsed, "linear");
  assert.equal(curveReplace.ok, true);
  if (curveReplace.ok) {
    const edited = applyFlowchartOperationPlan(
      curveConfiguredParsed,
      curveReplace.edits
    );
    assert.ok(edited.includes("  layout: elk"));
    assert.ok(edited.includes("    curve: linear"));
    assert.equal(parseFlowchart(edited).flowchartCurve, "linear");
  }

  const curveRemove = changeFlowchartCurve(curveConfiguredParsed, null);
  assert.equal(curveRemove.ok, true);
  if (curveRemove.ok) {
    const edited = applyFlowchartOperationPlan(
      curveConfiguredParsed,
      curveRemove.edits
    );
    assert.ok(!edited.includes("curve:"));
    assert.ok(edited.includes("  layout: elk"));
    assert.equal(parseFlowchart(edited).flowchartCurve, null);
  }

  const layoutInsert = changeFlowchartLayout(shapeParsed, "dagre");
  assert.equal(layoutInsert.ok, true);
  if (layoutInsert.ok) {
    const edited = applyFlowchartOperationPlan(shapeParsed, layoutInsert.edits);
    assert.ok(
      edited.startsWith("---\nconfig:\n  layout: dagre\n---\nflowchart LR")
    );
    assert.equal(parseFlowchart(edited).flowchartLayout, "dagre");
  }

  const layoutConfiguredParsed = parseFlowchart(
    [
      "---",
      "config:",
      "  layout: dagre",
      "  flowchart:",
      "    curve: linear",
      "---",
      "flowchart LR",
      "A[Start] --> B[End]"
    ].join("\n")
  );
  const layoutRemove = changeFlowchartLayout(layoutConfiguredParsed, null);
  assert.equal(layoutRemove.ok, true);
  if (layoutRemove.ok) {
    const edited = applyFlowchartOperationPlan(
      layoutConfiguredParsed,
      layoutRemove.edits
    );
    assert.ok(!edited.includes("layout:"));
    assert.ok(edited.includes("curve: linear"));
    assert.equal(parseFlowchart(edited).flowchartLayout, null);
  }

  const reversed = reverseFlowchartEdge(shapeParsed, 0);
  assert.equal(reversed.ok, true);
  if (reversed.ok) {
    assert.match(
      applyFlowchartOperationPlan(shapeParsed, reversed.edits),
      /B\[End\] --> A\[Start\]/
    );
  }

  const groupSource = [
    "flowchart LR",
    "subgraph grp[Group]",
    "A[Start]",
    "end",
    "B[End]",
    "A --> B"
  ].join("\n");
  const groupParsed = parseFlowchart(groupSource);
  const rename = renameFlowchartSubgraph(groupParsed, "grp", "Renamed");
  assert.equal(rename.ok, true);
  if (rename.ok) {
    const edited = applyFlowchartOperationPlan(groupParsed, rename.edits);
    assert.match(edited, /subgraph grp\["Renamed"\]/);
  }

  const localDirection = changeFlowchartSubgraphDirection(groupParsed, "grp", "RL");
  assert.equal(localDirection.ok, true);
  if (localDirection.ok) {
    const edited = applyFlowchartOperationPlan(groupParsed, localDirection.edits);
    assert.match(edited, /subgraph grp\[Group\]\ndirection RL/);
  }

  const addMember = addFlowchartNodeToSubgraph(groupParsed, "grp", "B");
  assert.equal(addMember.ok, true, JSON.stringify(addMember));
  if (addMember.ok) {
    const edited = applyFlowchartOperationPlan(groupParsed, addMember.edits);
    const reparsed = parseFlowchart(edited);
    assert.equal(reparsed.compatibility, "full", JSON.stringify(reparsed.reasons));
    assert.equal(reparsed.nodes.find((node) => node.id === "B")?.subgraphId, "grp");
  }

  const removeMember = removeFlowchartNodeFromSubgraph(groupParsed, "grp", "A");
  assert.equal(removeMember.ok, true, JSON.stringify(removeMember));
  if (removeMember.ok) {
    const edited = applyFlowchartOperationPlan(groupParsed, removeMember.edits);
    const reparsed = parseFlowchart(edited);
    assert.equal(reparsed.compatibility, "full", JSON.stringify(reparsed.reasons));
    assert.equal(reparsed.nodes.find((node) => node.id === "A")?.subgraphId, null);
  }

  const createGroup = createFlowchartSubgraph(shapeParsed, { title: "New group" });
  assert.equal(createGroup.ok, true);
  if (createGroup.ok) {
    const edited = applyFlowchartOperationPlan(shapeParsed, createGroup.edits);
    const reparsed = parseFlowchart(edited);
    assert.equal(reparsed.compatibility, "full");
    assert.equal(reparsed.subgraphs[0]?.title, "New group");
    const removeGroup = deleteFlowchartSubgraph(
      reparsed,
      reparsed.subgraphs[0]?.id ?? ""
    );
    assert.equal(removeGroup.ok, true);
  }

  const selectionGroupParsed = parseFlowchart(
    "flowchart LR\nA[Start]\nB[End]\nA --> B"
  );
  const groupedFromSelection = createFlowchartSubgraph(selectionGroupParsed, {
    title: "Selected",
    memberIds: ["A", "B"]
  });
  assert.equal(groupedFromSelection.ok, true);
  if (groupedFromSelection.ok) {
    const edited = applyFlowchartOperationPlan(
      selectionGroupParsed,
      groupedFromSelection.edits
    );
    const reparsed = parseFlowchart(edited);
    assert.equal(reparsed.compatibility, "full", JSON.stringify(reparsed.reasons));
    assert.deepEqual(reparsed.subgraphs[0]?.memberIds, ["A", "B"]);
    assert.equal(
      reparsed.nodes.filter((node) => node.subgraphId !== null).length,
      2
    );
  }

  const batchParsed = parseFlowchart(
    "flowchart LR\nA --> B\nB --> C\nC --> D"
  );
  const batchDelete = deleteFlowchartEntities(batchParsed, ["B"], [2]);
  assert.equal(batchDelete.ok, true);
  if (batchDelete.ok) {
    assert.equal(batchDelete.affectedNodeCount, 1);
    assert.equal(batchDelete.affectedEdgeCount, 3);
    const edited = applyFlowchartOperationPlan(batchParsed, batchDelete.edits);
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }
}

function testFlowchartPerformanceTier(): void {
  const source = createPerformanceFlowchart(300, 500);
  const started = performance.now();
  const parsed = parseFlowchart(source);
  const parseDuration = performance.now() - started;
  assert.equal(parsed.compatibility, "full", JSON.stringify(parsed.reasons));
  assert.equal(parsed.nodes.length, 300);
  assert.equal(parsed.edges.length, 500);

  const operationStarted = performance.now();
  const operation = editFlowchartNodeLabel(parsed, "N0", "Updated node");
  assert.equal(operation.ok, true);
  if (operation.ok) {
    const edited = applyFlowchartOperationPlan(parsed, operation.edits);
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }
  const operationDuration = performance.now() - operationStarted;
  console.log(
    `Performance tier: 300 nodes / 500 edges parsed in ` +
      `${parseDuration.toFixed(1)}ms and edited in ` +
      `${operationDuration.toFixed(1)}ms`
  );
}

function createPerformanceFlowchart(nodeCount: number, edgeCount: number): string {
  const lines = ["flowchart LR"];
  for (let index = 0; index < nodeCount; index += 1) {
    lines.push(`N${index}[Node ${index}]`);
  }
  for (let index = 0; index < edgeCount; index += 1) {
    const from = index % nodeCount;
    const to = (index * 17 + 1) % nodeCount;
    lines.push(`N${from} --> N${to}`);
  }
  return lines.join("\n");
}

function testSvgEntityMappingVariants(): void {
  const source =
    "flowchart LR\nA[Start] -->|First| B[End]\nA -->|Second| B\nB --> B";
  const parsed = parseFlowchart(source);
  assert.equal(parsed.compatibility, "full");
  assert.equal(parsed.edges.length, 3);

  const dom = new JSDOM(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200">
      <g class="nodes">
        <g class="node default" id="mermaid-box-1796392184955-2-flowchart-A-0">
          <g class="label">Start</g>
        </g>
        <g class="node default" id="mermaid-box-1796392184955-2-flowchart-B-1">
          <g class="label">End</g>
        </g>
      </g>
      <g class="edgePaths">
        <path class="flowchart-link" data-id="L_A_B_0"></path>
        <path class="flowchart-link" data-id="L_A_B_2"></path>
        <path class="flowchart-link" data-id="L_B_B_0"></path>
      </g>
      <g class="edgeLabels">
        <g class="edgeLabel">
          <g class="label" data-id="L_A_B_0">First</g>
        </g>
        <g class="edgeLabel">
          <g class="label" data-id="L_A_B_2">Second</g>
        </g>
      </g>
    </svg>
  `);
  const root = dom.window.document.querySelector("svg");
  assert.ok(root);
  const mapped = mapFlowchartSvgEntities(
    parsed,
    root as unknown as SVGSVGElement
  );
  assert.equal(mapped.status, "mapped");
  assert.equal(mapped.nodesBySourceId.size, 2);
  assert.equal(mapped.edgesBySourceId.size, 3);
  assert.equal(
    mapped.edgesBySourceId.get("edge:A->B#1")?.labelElement?.textContent?.trim(),
    "First"
  );
  assert.equal(
    mapped.edgesBySourceId.get("edge:A->B#2")?.labelElement?.textContent?.trim(),
    "Second"
  );
  assert.equal(
    mapped.edgesBySourceId.get("edge:B->B#3")?.svgElement.getAttribute("data-id"),
    "L_B_B_0"
  );
  dom.window.close();

  const groupSource = "flowchart LR\nsubgraph grp[Group]\nend";
  const grouped = parseFlowchart(groupSource);
  const groupDom = new JSDOM(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200">
      <g class="cluster">
        <g class="cluster-label">Group</g>
      </g>
    </svg>
  `);
  const groupRoot = groupDom.window.document.querySelector("svg");
  assert.ok(groupRoot);
  const groupMap = mapFlowchartSvgEntities(
    grouped,
    groupRoot as unknown as SVGSVGElement
  );
  assert.equal(groupMap.status, "mapped");
  assert.equal(groupMap.groupsBySourceId.size, 1);
  assert.equal(
    groupMap.groupsBySourceId.get("group:grp")?.sourceEntityId,
    "group:grp"
  );
  groupDom.window.close();

  const crossGroupSource = [
    "flowchart LR",
    "subgraph source[Source group]",
    "  A[Source]",
    "end",
    "subgraph target[Target group]",
    "  B[Target]",
    "end",
    "A --> B"
  ].join("\n");
  const crossGroupParsed = parseFlowchart(crossGroupSource);
  const crossGroupDom = new JSDOM(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200">
      <g class="nodes">
        <g class="node default" id="cross-flowchart-A-0"><g class="label">Source</g></g>
        <g class="node default" id="cross-flowchart-B-1"><g class="label">Target</g></g>
      </g>
      <g class="edgePaths">
        <path class="flowchart-link" data-id="L_A_B_0"></path>
      </g>
      <g class="cluster"><g class="cluster-label">Source group</g></g>
      <g class="cluster"><g class="cluster-label">Target group</g></g>
    </svg>
  `);
  const crossGroupRoot = crossGroupDom.window.document.querySelector("svg");
  assert.ok(crossGroupRoot);
  const crossGroupMap = mapFlowchartSvgEntities(
    crossGroupParsed,
    crossGroupRoot as unknown as SVGSVGElement
  );
  assert.equal(
    crossGroupMap.status,
    "mapped",
    JSON.stringify(crossGroupMap.reasons)
  );
  assert.equal(crossGroupMap.groupsBySourceId.size, 2);
  assert.equal(crossGroupMap.edgesBySourceId.size, 1);
  crossGroupDom.window.close();

  const ambiguousGroupDom = new JSDOM(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200">
      <g class="cluster"><g class="cluster-label">Group</g></g>
      <g class="cluster"><g class="cluster-label">Group</g></g>
    </svg>
  `);
  const ambiguousRoot = ambiguousGroupDom.window.document.querySelector("svg");
  assert.ok(ambiguousRoot);
  const ambiguousGroupMap = mapFlowchartSvgEntities(
    grouped,
    ambiguousRoot as unknown as SVGSVGElement
  );
  assert.equal(ambiguousGroupMap.status, "mapped");
  assert.equal(ambiguousGroupMap.groupsBySourceId.size, 0);
  assert.equal(
    ambiguousGroupMap.reasons[0]?.code,
    "group_binding_unavailable"
  );
  ambiguousGroupDom.window.close();

  const chainSource = "flowchart LR\nA --> B --> C --> D";
  const chainParsed = parseFlowchart(chainSource);
  const chainDom = new JSDOM(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 160">
      <g class="nodes">
        <g class="node default" id="render-flowchart-A-0"><g class="label">A</g></g>
        <g class="node default" id="render-flowchart-B-1"><g class="label">B</g></g>
        <g class="node default" id="render-flowchart-C-2"><g class="label">C</g></g>
        <g class="node default" id="render-flowchart-D-3"><g class="label">D</g></g>
      </g>
      <g class="edgePaths">
        <path class="flowchart-link" data-id="L_A_B_0"></path>
        <path class="flowchart-link" data-id="L_B_C_0"></path>
        <path class="flowchart-link" data-id="L_C_D_0"></path>
      </g>
    </svg>
  `);
  const chainRoot = chainDom.window.document.querySelector("svg");
  assert.ok(chainRoot);
  const chainMap = mapFlowchartSvgEntities(
    chainParsed,
    chainRoot as unknown as SVGSVGElement
  );
  assert.equal(chainMap.status, "mapped", JSON.stringify(chainMap.reasons));
  assert.equal(chainMap.edgesBySourceId.size, 3);
  assert.deepEqual(
    [
      chainMap.edgesBySourceId
        .get("edge:A->B#1")
        ?.svgElement.getAttribute("data-id"),
      chainMap.edgesBySourceId
        .get("edge:B->C#2")
        ?.svgElement.getAttribute("data-id"),
      chainMap.edgesBySourceId
        .get("edge:C->D#3")
        ?.svgElement.getAttribute("data-id")
    ],
    ["L_A_B_0", "L_B_C_0", "L_C_D_0"]
  );
  chainDom.window.close();
}

function testFlowchartOperations(): void {
  const configuredSource = [
    "---",
    "config:",
    "  layout: elk",
    "  flowchart:",
    "    curve: rounded",
    "---",
    "flowchart LR",
    "A[Start] --> B[End]"
  ].join("\n");
  const configuredParsed = parseFlowchart(configuredSource);
  const configuredEdit = editFlowchartNodeLabel(
    configuredParsed,
    "A",
    "Configured"
  );
  assert.equal(configuredEdit.ok, true);
  if (configuredEdit.ok) {
    const edited = applyFlowchartOperationPlan(
      configuredParsed,
      configuredEdit.edits
    );
    assert.ok(
      edited.startsWith(
        "---\nconfig:\n  layout: elk\n  flowchart:\n    curve: rounded\n---\nflowchart LR"
      )
    );
    assert.ok(edited.includes('A["Configured"] --> B[End]'));
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }

  const explicitSource = "flowchart LR\nA[Start] --> B\nB --> C\n";
  const explicitParsed = parseFlowchart(explicitSource);
  const explicitLabel = editFlowchartNodeLabel(
    explicitParsed,
    "A",
    'New "quoted" label'
  );
  assert.equal(explicitLabel.ok, true);
  if (explicitLabel.ok) {
    const edited = applyFlowchartOperationPlan(explicitParsed, explicitLabel.edits);
    assert.ok(edited.includes('A["New \\"quoted\\" label"] --> B'));
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }

  const implicitLabel = editFlowchartNodeLabel(explicitParsed, "B", "Middle");
  assert.equal(implicitLabel.ok, true);
  if (implicitLabel.ok) {
    const edited = applyFlowchartOperationPlan(explicitParsed, implicitLabel.edits);
    assert.ok(edited.includes('A[Start] --> B["Middle"]'));
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }

  const edgeSource = "flowchart LR\nA --> B\nA -->|Old| B\n";
  const edgeParsed = parseFlowchart(edgeSource);
  const addLabel = editFlowchartEdgeLabel(edgeParsed, 0, "New");
  assert.equal(addLabel.ok, true);
  if (addLabel.ok) {
    const edited = applyFlowchartOperationPlan(edgeParsed, addLabel.edits);
    assert.ok(edited.includes('A -->|"New"| B'));
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }

  const clearLabel = editFlowchartEdgeLabel(edgeParsed, 1, "");
  assert.equal(clearLabel.ok, true);
  if (clearLabel.ok) {
    const edited = applyFlowchartOperationPlan(edgeParsed, clearLabel.edits);
    assert.ok(edited.includes("A --> B\nA --> B"));
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }

  const changeKind = changeFlowchartEdgeKind(edgeParsed, 1, "dotted-arrow");
  assert.equal(changeKind.ok, true);
  if (changeKind.ok) {
    const edited = applyFlowchartOperationPlan(edgeParsed, changeKind.edits);
    assert.ok(edited.includes('A -.->|"Old"| B'));
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }

  const deleteEdge = deleteFlowchartEdge(edgeParsed, 0);
  assert.equal(deleteEdge.ok, true);
  if (deleteEdge.ok) {
    const edited = applyFlowchartOperationPlan(edgeParsed, deleteEdge.edits);
    assert.equal(edited, "flowchart LR\nA -->|Old| B\n");
  }

  const selfLoopParsed = parseFlowchart(
    "flowchart LR\nA --> B\nB --> B\n"
  );
  const deleteSelfLoop = deleteFlowchartEdge(selfLoopParsed, 1);
  assert.equal(deleteSelfLoop.ok, true);
  if (deleteSelfLoop.ok) {
    const edited = applyFlowchartOperationPlan(
      selfLoopParsed,
      deleteSelfLoop.edits
    );
    assert.equal(edited, "flowchart LR\nA --> B\n");
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }

  const chainParsed = parseFlowchart(
    "flowchart LR\n  A --> B -->|Old| C --> D\n"
  );
  const deleteFirstChainEdge = deleteFlowchartEdge(chainParsed, 0);
  assert.equal(deleteFirstChainEdge.ok, true);
  if (deleteFirstChainEdge.ok) {
    const edited = applyFlowchartOperationPlan(
      chainParsed,
      deleteFirstChainEdge.edits
    );
    assert.equal(edited, "flowchart LR\n  B -->|Old| C --> D\n");
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }
  const deleteMiddleChainEdge = deleteFlowchartEdge(chainParsed, 1);
  assert.equal(deleteMiddleChainEdge.ok, true);
  if (deleteMiddleChainEdge.ok) {
    const edited = applyFlowchartOperationPlan(
      chainParsed,
      deleteMiddleChainEdge.edits
    );
    assert.equal(edited, "flowchart LR\n  A --> B\n  C --> D\n");
    const reparsed = parseFlowchart(edited);
    assert.equal(reparsed.compatibility, "full");
    assert.equal(reparsed.nodes.length, 4);
    assert.equal(reparsed.edges.length, 2);
  }
  const deleteLastChainEdge = deleteFlowchartEdge(chainParsed, 2);
  assert.equal(deleteLastChainEdge.ok, true);
  if (deleteLastChainEdge.ok) {
    const edited = applyFlowchartOperationPlan(
      chainParsed,
      deleteLastChainEdge.edits
    );
    assert.equal(edited, "flowchart LR\n  A --> B -->|Old| C\n");
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }
  const editMiddleChainLabel = editFlowchartEdgeLabel(
    chainParsed,
    1,
    "Updated"
  );
  assert.equal(editMiddleChainLabel.ok, true);
  if (editMiddleChainLabel.ok) {
    const edited = applyFlowchartOperationPlan(
      chainParsed,
      editMiddleChainLabel.edits
    );
    assert.ok(edited.includes('A --> B -->|"Updated"| C --> D'));
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }

  const nodeSource =
    "flowchart LR\nA[Start] --> B[End]\nB --> C[Done]\nC --> D[Other]\n";
  const nodeParsed = parseFlowchart(nodeSource);
  const deleteNode = deleteFlowchartNode(nodeParsed, "B");
  assert.equal(deleteNode.ok, true);
  if (deleteNode.ok) {
    assert.equal(deleteNode.affectedEdgeCount, 2);
    const edited = applyFlowchartOperationPlan(nodeParsed, deleteNode.edits);
    assert.equal(edited, "flowchart LR\nC --> D[Other]\n");
  }

  const addNode = addFlowchartNode(nodeParsed, {
    nodeId: "E",
    label: "Added",
    shape: "diamond"
  });
  assert.equal(addNode.ok, true);
  if (addNode.ok) {
    const withNode = applyFlowchartOperationPlan(nodeParsed, addNode.edits);
    assert.ok(withNode.includes('\nE{"Added"}\n'));
    const reparsed = parseFlowchart(withNode);
    assert.equal(reparsed.compatibility, "full");
    const addEdge = addFlowchartEdge(reparsed, {
      fromId: "D",
      toId: "E",
      kind: "arrow",
      label: "Next"
    });
    assert.equal(addEdge.ok, true);
    if (addEdge.ok) {
      const withEdge = applyFlowchartOperationPlan(reparsed, addEdge.edits);
      assert.ok(withEdge.includes('\nD -->|"Next"| E\n'));
      assert.equal(parseFlowchart(withEdge).compatibility, "full");
    }
  }

  const generatedId = addFlowchartNode(
    parseFlowchart("flowchart LR\nnode1[One] --> A[Two]"),
    { label: "Generated", shape: "rectangle" }
  );
  assert.equal(generatedId.ok, true);
  if (generatedId.ok) {
    assert.equal(generatedId.createdNodeId, "node2");
  }

  const invalidLabel = editFlowchartNodeLabel(
    explicitParsed,
    "A",
    "line one\nline two"
  );
  assert.equal(invalidLabel.ok, false);
  if (!invalidLabel.ok) {
    assert.equal(invalidLabel.code, "invalid_label");
  }

  const missingNode = addFlowchartEdge(explicitParsed, {
    fromId: "A",
    toId: "missing",
    kind: "arrow"
  });
  assert.equal(missingNode.ok, false);
  if (!missingNode.ok) {
    assert.equal(missingNode.code, "node_not_found");
  }

  const partial = parseFlowchart("flowchart LR\nA & B --> C");
  const partialOperation = addFlowchartNode(partial, {
    label: "Blocked",
    shape: "rectangle"
  });
  assert.equal(partialOperation.ok, false);
  if (!partialOperation.ok) {
    assert.equal(partialOperation.code, "diagram_not_editable");
  }

  const defaultStyleSource =
    "flowchart LR\nA --> B\nlinkStyle default stroke:#ff0000,stroke-width:3px\n";
  const defaultStyleParsed = parseFlowchart(defaultStyleSource);
  assert.equal(defaultStyleParsed.compatibility, "full");
  assert.equal(canOpenVisualEditor(defaultStyleSource), true);
  assert.equal(defaultStyleParsed.styles[0]?.isDefault, true);
  const edgeOverride = updateFlowchartEdgeAppearance(
    defaultStyleParsed,
    0,
    { stroke: "#0000ff" }
  );
  assert.equal(edgeOverride.ok, true);
  if (edgeOverride.ok) {
    const edited = applyFlowchartOperationPlan(
      defaultStyleParsed,
      edgeOverride.edits
    );
    assert.ok(edited.includes("linkStyle 0 stroke:#0000ff,stroke-width:3px"));
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }

  const renameSource = [
    "flowchart LR",
    "A[Start] --> B[End]",
    "B --> A",
    "style A fill:#ffffff",
    "classDef hot fill:#ff0000",
    "class A,B hot"
  ].join("\n");
  const renameParsed = parseFlowchart(renameSource);
  assert.equal(renameParsed.compatibility, "full");
  assert.equal(canOpenVisualEditor(renameSource), true);
  assert.equal(renameParsed.classReferences.length, 2);
  const renameNodeOperation = renameFlowchartNode(
    renameParsed,
    "A",
    "Alpha"
  );
  assert.equal(renameNodeOperation.ok, true);
  if (renameNodeOperation.ok) {
    const edited = applyFlowchartOperationPlan(
      renameParsed,
      renameNodeOperation.edits
    );
    assert.ok(edited.includes("Alpha[Start] --> B[End]"));
    assert.ok(edited.includes("B --> Alpha"));
    assert.ok(edited.includes("style Alpha fill:#ffffff"));
    assert.ok(edited.includes("class Alpha,B hot"));
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }

  const groupRenameSource = [
    "flowchart LR",
    "subgraph grp[Group]",
    "A[Start]",
    "end",
    "style grp fill:#eeeeee"
  ].join("\n");
  const groupRenameParsed = parseFlowchart(groupRenameSource);
  const renameGroupOperation = renameFlowchartSubgraphId(
    groupRenameParsed,
    "grp",
    "renamed"
  );
  assert.equal(renameGroupOperation.ok, true);
  if (renameGroupOperation.ok) {
    const edited = applyFlowchartOperationPlan(
      groupRenameParsed,
      renameGroupOperation.edits
    );
    assert.ok(edited.includes("subgraph renamed[Group]"));
    assert.ok(edited.includes("style renamed fill:#eeeeee"));
    assert.equal(parseFlowchart(edited).compatibility, "full");
  }

  const moveSource = [
    "flowchart LR",
    "subgraph one[One]",
    "A[Start]",
    "end",
    "subgraph two[Two]",
    "B[End]",
    "end"
  ].join("\n");
  const moveParsed = parseFlowchart(moveSource);
  const moveOperation = moveFlowchartNodeToSubgraph(
    moveParsed,
    "one",
    "two",
    "A"
  );
  assert.equal(moveOperation.ok, true);
  if (moveOperation.ok) {
    const edited = applyFlowchartOperationPlan(moveParsed, moveOperation.edits);
    const reparsed = parseFlowchart(edited);
    assert.equal(reparsed.compatibility, "full");
    assert.equal(
      reparsed.nodes.find((node) => node.id === "A")?.subgraphId,
      "two"
    );
  }
}

function applyFlowchartOperationPlan(
  parsed: ReturnType<typeof parseFlowchart>,
  edits: readonly SourceEdit[]
): string {
  const session = new VisualEditorSession({
    snapshot: createTestSnapshot(parsed.source),
    parseSource: parseFlowchart
  });
  const result = session.applyOperation({
    operationId: "operation-test",
    label: "Operation test",
    edits
  });
  assert.equal(result.ok, true);
  return result.state.workingSource;
}

function testVisualEditorSession(): void {
  const source = "flowchart LR\nA[Start] --> B[End]\n";
  const snapshot = createTestSnapshot(source);
  const session = new VisualEditorSession({
    snapshot,
    parseSource: parseFlowchart
  });
  const finalSources: string[] = [];

  for (let index = 0; index < 10; index += 1) {
    const node = session.state.parseResult.nodes.find((item) => item.id === "A");
    const labelRange = node?.declarations[0]?.labelRange;
    assert.ok(labelRange);
    const result = session.applyOperation({
      operationId: `label-${index}`,
      label: "Update A label",
      edits: [
        createTestEdit(
          labelRange.start,
          labelRange.end,
          `Start ${index + 1}`
        )
      ],
      selectionAfter: { kind: "node", id: "A" }
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.changed, true);
      finalSources.push(result.state.workingSource);
    }
  }

  const finalSource = finalSources[finalSources.length - 1];
  assert.ok(finalSource);
  assert.equal(session.state.operations.length, 10);
  assert.equal(session.state.isDirty, true);
  assert.deepEqual(session.state.selection, { kind: "node", id: "A" });

  for (let index = 0; index < 10; index += 1) {
    assert.equal(session.undo(), true);
  }
  assert.equal(session.state.workingSource, source);
  assert.equal(session.state.isDirty, false);
  assert.equal(session.state.canUndo, false);
  assert.equal(session.state.canRedo, true);

  for (let index = 0; index < 10; index += 1) {
    assert.equal(session.redo(), true);
  }
  assert.equal(session.state.workingSource, finalSource);
  assert.equal(session.state.canUndo, true);
  assert.equal(session.state.canRedo, false);

  const operationsBeforeFailure = session.state.operations.length;
  const invalid = session.applyOperation({
    operationId: "invalid",
    label: "Invalid edit",
    edits: [createTestEdit(session.state.workingSource.length + 1, session.state.workingSource.length + 2, "x")]
  });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.state.operations.length, operationsBeforeFailure);
  assert.equal(invalid.state.workingSource, finalSource);

  assert.equal(session.undo(), true);
  const redoClearedByOperation = session.applyOperation({
    operationId: "after-undo",
    label: "Edit after undo",
    edits: [
      createTestEdit(
        session.state.parseResult.nodes[0]?.declarations[0]?.labelRange.start ?? 0,
        session.state.parseResult.nodes[0]?.declarations[0]?.labelRange.end ?? 0,
        "After undo"
      )
    ]
  });
  assert.equal(redoClearedByOperation.ok, true);
  assert.equal(session.state.canRedo, false);

  const mergeSession = new VisualEditorSession({
    snapshot: createTestSnapshot(source),
    parseSource: parseFlowchart
  });
  let mergedSource = source;
  for (let index = 0; index < 5; index += 1) {
    const node = mergeSession.state.parseResult.nodes.find((item) => item.id === "A");
    const labelRange = node?.declarations[0]?.labelRange;
    assert.ok(labelRange);
    const result = mergeSession.applyOperation({
      operationId: `typing-${index}`,
      label: "Type label",
      mergeKey: "label:A",
      edits: [
        createTestEdit(
          labelRange.start,
          labelRange.end,
          `Typed ${index + 1}`
        )
      ]
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      mergedSource = result.state.workingSource;
    }
  }
  assert.equal(mergeSession.state.operations.length, 1);
  assert.equal(mergeSession.undo(), true);
  assert.equal(mergeSession.state.workingSource, source);
  assert.equal(mergeSession.redo(), true);
  assert.equal(mergeSession.state.workingSource, mergedSource);

  const noOp = mergeSession.applyOperation({
    operationId: "select-only",
    label: "Select B",
    edits: [],
    selectionAfter: { kind: "node", id: "B" }
  });
  assert.equal(noOp.ok, true);
  if (noOp.ok) {
    assert.equal(noOp.changed, false);
  }
  assert.equal(mergeSession.state.operations.length, 1);
  assert.deepEqual(mergeSession.state.selection, { kind: "node", id: "B" });
  const multiSelection = {
    kind: "multi" as const,
    id: "multiple" as const,
    items: [
      { kind: "node" as const, id: "A" },
      { kind: "edge" as const, id: "A->B#1" }
    ]
  };
  assert.equal(mergeSession.setSelection(multiSelection), true);
  assert.deepEqual(mergeSession.state.selection, multiSelection);
  assert.equal(mergeSession.setSelection(multiSelection), false);

  assert.equal(mergeSession.markSaved(), true);
  assert.equal(mergeSession.state.isDirty, false);
  assert.equal(mergeSession.state.operations.length, 0);
  assert.equal(mergeSession.undo(), false);

  let listenerCalls = 0;
  const unsubscribe = session.subscribe(() => {
    listenerCalls += 1;
  });
  session.destroy();
  unsubscribe();
  assert.equal(session.applyOperation({
    operationId: "after-destroy",
    label: "Should fail",
    edits: []
  }).ok, false);
  assert.equal(listenerCalls, 0);

  const partial = new VisualEditorSession({
    snapshot: createTestSnapshot("flowchart LR\nA & B --> C"),
    parseSource: parseFlowchart
  });
  const partialResult = partial.applyOperation({
    operationId: "partial",
    label: "Partial edit",
    edits: []
  });
  assert.equal(partialResult.ok, false);
  if (!partialResult.ok) {
    assert.equal(partialResult.error.code, "diagram_not_editable");
  }

  const parseFailure = new VisualEditorSession({
    snapshot: createTestSnapshot(source),
    parseSource: (text) => {
      if (text !== source) {
        throw new Error("synthetic parse failure");
      }
      return parseFlowchart(text);
    }
  });
  const node = parseFailure.state.parseResult.nodes.find((item) => item.id === "A");
  const labelRange = node?.declarations[0]?.labelRange;
  assert.ok(labelRange);
  const parseFailureResult = parseFailure.applyOperation({
    operationId: "parse-failure",
    label: "Trigger parser failure",
    edits: [createTestEdit(labelRange.start, labelRange.end, "Changed")]
  });
  assert.equal(parseFailureResult.ok, false);
  if (!parseFailureResult.ok) {
    assert.equal(parseFailureResult.error.code, "candidate_parse_failed");
  }
  assert.equal(parseFailure.state.workingSource, source);
}

async function testVisualValidation(): Promise<void> {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    pretendToBeVisual: true,
    url: "https://mermaid.test/"
  });
  const restoreGlobals = installMermaidDomGlobals(dom);
  try {
    const source = "flowchart LR\nA[Start] -->|Yes| B[End]\n";
    for (const theme of MERMAID_OFFICIAL_THEMES) {
      const renderedTheme = await renderMermaidSvg(
        "flowchart LR\nA[Start] --> B[End]",
        createMermaidConfig(theme, {
          dark: false,
          fontFamily: "Test Sans"
        })
      );
      assert.match(
        renderedTheme.svg,
        /<svg/,
        `official Mermaid theme ${theme} must render`
      );
    }
    const parsed = parseFlowchart(source);
    const node = parsed.nodes.find((item) => item.id === "A");
    const labelRange = node?.declarations[0]?.labelRange;
    assert.ok(labelRange);

    const labelResult = await validateVisualCandidateSource(
      createValidationInput(source, [
        createTestEdit(labelRange.start, labelRange.end, "Changed")
      ])
    );
    assert.equal(labelResult.ok, true, JSON.stringify(labelResult));
    if (labelResult.ok) {
      assert.equal(labelResult.candidateSource, "flowchart LR\nA[Changed] -->|Yes| B[End]\n");
      assert.equal(labelResult.mermaidDiagramType, "flowchart-v2");
      assert.match(labelResult.renderedSvg, /<svg/);
      assert.equal(labelResult.appliedEdits.length, 1);
    }

    const renderedShapes = [
      "flowchart LR",
      "rectangle[Rectangle]",
      "rounded(Rounded)",
      "stadium([Stadium])",
      "subroutine[[Subroutine]]",
      "cylinder[(Database)]",
      "circle((Circle))",
      "double(((Double circle)))",
      "asymmetric>Asymmetric]",
      "diamond{Diamond}",
      "hexagon{{Hexagon}}",
      String.raw`parallelogramRight[/Parallelogram right/]`,
      String.raw`parallelogramLeft[\Parallelogram left\]`,
      String.raw`trapezoid[/Trapezoid\]`,
      String.raw`trapezoidInverted[\Inverted trapezoid/]`
    ].join("\n");
    const renderedShapeValidation = await validateVisualCandidateSource(
      createValidationInput(source, [
        createTestEdit(0, source.length, renderedShapes)
      ])
    );
    assert.equal(
      renderedShapeValidation.ok,
      true,
      renderedShapeValidation.ok
        ? ""
        : JSON.stringify(renderedShapeValidation.errors)
    );
    const ellipseValidation = await validateVisualCandidateSource(
      createValidationInput(source, [
        createTestEdit(0, source.length, "flowchart LR\nA(-Ellipse-)")
      ])
    );
    assert.equal(ellipseValidation.ok, false);
    if (!ellipseValidation.ok) {
      assert.equal(
        ellipseValidation.errors[0]?.code,
        "candidate_not_editable"
      );
    }

    const renderedEdges = [
      "flowchart TB",
      "A -->|Solid| B",
      "B -.->|Dotted| C",
      "C ==>|Thick| D",
      "D <--> E",
      "E o--o F",
      "F --x G",
      "G --- H"
    ].join("\n");
    const renderedEdgeValidation = await validateVisualCandidateSource(
      createValidationInput(source, [
        createTestEdit(0, source.length, renderedEdges)
      ])
    );
    assert.equal(
      renderedEdgeValidation.ok,
      true,
      renderedEdgeValidation.ok
        ? ""
        : JSON.stringify(renderedEdgeValidation.errors)
    );

    const renderedGroups = [
      "flowchart LR",
      "subgraph grp[Group]",
      "direction TB",
      "A[Start]",
      "B[End]",
      "A --> B",
      "end",
      "B --> C[Done]"
    ].join("\n");
    const renderedGroupValidation = await validateVisualCandidateSource(
      createValidationInput(source, [
        createTestEdit(0, source.length, renderedGroups)
      ])
    );
    assert.equal(
      renderedGroupValidation.ok,
      true,
      renderedGroupValidation.ok
        ? ""
        : JSON.stringify(renderedGroupValidation.errors)
    );

    const changedSource = "flowchart LR\nA[Changed] -->|Yes| B[End]\n";
    const workingValidation = await validateVisualWorkingSource({
      snapshot: createTestSnapshot(source),
      candidateSource: changedSource,
      currentSource: source,
      parseSource: parseFlowchart,
      parseMermaid: parseMermaidSource,
      renderMermaid: async (candidate) => ({
        svg: `<svg data-working-length="${candidate.length}"></svg>`
      })
    });
    assert.equal(workingValidation.ok, true, JSON.stringify(workingValidation));

    const protectedSource = "%% keep this comment\nflowchart LR\nA --> B";
    const protectedWorking = await validateVisualWorkingSource({
      snapshot: createTestSnapshot(protectedSource),
      candidateSource: "%% changed comment\nflowchart LR\nA --> B",
      currentSource: protectedSource,
      parseSource: parseFlowchart,
      parseMermaid: parseMermaidSource,
      renderMermaid: async () => ({ svg: "<svg></svg>" })
    });
    assert.equal(protectedWorking.ok, false);
    if (!protectedWorking.ok) {
      assert.equal(protectedWorking.errors[0]?.code, "protected_span_changed");
    }
    const operations = [
      ["node label", editFlowchartNodeLabel(parsed, "A", "New start")],
      ["edge label", editFlowchartEdgeLabel(parsed, 0, "No")],
      ["edge kind", changeFlowchartEdgeKind(parsed, 0, "dotted-arrow")],
      ["delete edge", deleteFlowchartEdge(parsed, 0)],
      ["delete node", deleteFlowchartNode(parsed, "A")],
      [
        "add node",
        addFlowchartNode(parsed, { label: "New node", shape: "diamond" })
      ],
      [
        "add edge",
        addFlowchartEdge(parsed, {
          fromId: "A",
          toId: "B",
          kind: "arrow",
          label: "Next"
        })
      ]
    ] as const;

    for (const [name, operation] of operations) {
      assert.equal(operation.ok, true, name);
      if (!operation.ok) {
        continue;
      }
      const validation = await validateVisualCandidateSource(
        createValidationInput(source, operation.edits)
      );
      assert.equal(
        validation.ok,
        true,
        `${name}: ${validation.ok ? "" : JSON.stringify(validation.errors)}`
      );
    }

    const conflict = await validateVisualCandidateSource(
      createValidationInput(source, [], {
        currentSource: "flowchart LR\nA --> C"
      })
    );
    assert.equal(conflict.ok, false);
    if (!conflict.ok) {
      assert.equal(conflict.errors[0].code, "revision_conflict");
    }

    const invalidEdit = await validateVisualCandidateSource(
      createValidationInput(source, [createTestEdit(999, 1000, "x")])
    );
    assert.equal(invalidEdit.ok, false);
    if (!invalidEdit.ok) {
      assert.equal(invalidEdit.errors[0].code, "source_edit_failed");
    }

    const emptyCandidate = await validateVisualCandidateSource(
      createValidationInput(source, [createTestEdit(0, source.length, "")])
    );
    assert.equal(emptyCandidate.ok, false);
    if (!emptyCandidate.ok) {
      assert.equal(emptyCandidate.errors[0].code, "empty_candidate");
    }

    const partialCandidate = await validateVisualCandidateSource(
      createValidationInput(source, [
        createTestEdit(0, source.length, "flowchart LR\nA & B --> C")
      ])
    );
    assert.equal(partialCandidate.ok, false);
    if (!partialCandidate.ok) {
      assert.equal(partialCandidate.errors[0].code, "candidate_not_editable");
    }

    const metadataCandidate = await validateVisualCandidateSource(
      createValidationInput(source, [
        createTestEdit(source.length, source.length, "%% mermaid-box x=1\n")
      ])
    );
    assert.equal(metadataCandidate.ok, false);
    if (!metadataCandidate.ok) {
      assert.equal(metadataCandidate.errors[0].code, "forbidden_metadata");
    }

    const rejectedByMermaid = await validateVisualCandidateSource(
      createValidationInput(source, [], {
        parseMermaid: async () => false
      })
    );
    assert.equal(rejectedByMermaid.ok, false);
    if (!rejectedByMermaid.ok) {
      assert.equal(rejectedByMermaid.errors[0].code, "mermaid_parse_failed");
    }

    const wrongDiagramType = await validateVisualCandidateSource(
      createValidationInput(source, [], {
        parseMermaid: async () => ({ diagramType: "sequence" })
      })
    );
    assert.equal(wrongDiagramType.ok, false);
    if (!wrongDiagramType.ok) {
      assert.equal(wrongDiagramType.errors[0].code, "mermaid_type_mismatch");
    }

    const renderFailure = await validateVisualCandidateSource(
      createValidationInput(source, [], {
        renderMermaid: async () => {
          throw new Error("synthetic render failure");
        }
      })
    );
    assert.equal(renderFailure.ok, false);
    if (!renderFailure.ok) {
      assert.equal(renderFailure.errors[0].code, "mermaid_render_failed");
    }

    const invalidSvg = await validateVisualCandidateSource(
      createValidationInput(source, [], {
        renderMermaid: async () => ({ svg: "not an svg" })
      })
    );
    assert.equal(invalidSvg.ok, false);
    if (!invalidSvg.ok) {
      assert.equal(invalidSvg.errors[0].code, "mermaid_render_failed");
    }

    const validator = new VisualCandidateValidator();
    let releaseFirst = (): void => undefined;
    let markFirstStarted = (): void => undefined;
    const firstStarted = new Promise<void>((resolve) => {
      markFirstStarted = resolve;
    });
    const first = validator.validate(
      createValidationInput(source, [], {
        parseMermaid: async () => {
          markFirstStarted();
          await new Promise<void>((resolve) => {
            releaseFirst = resolve;
          });
          return { diagramType: "flowchart-v2" };
        }
      })
    );
    await firstStarted;
    const second = await validator.validate(createValidationInput(source, []));
    assert.equal(second.ok, true);
    releaseFirst();
    const stale = await first;
    assert.equal(stale.ok, false);
    if (!stale.ok) {
      assert.equal(stale.errors[0].code, "stale_validation");
    }
    validator.destroy();
  } finally {
    restoreGlobals();
    dom.window.close();
  }
}

function installMermaidDomGlobals(dom: { readonly window: JsdomWindowLike }): () => void {
  const svgElement = (
    dom.window as unknown as {
      readonly SVGElement?: {
        readonly prototype: Record<string, unknown>;
      };
    }
  ).SVGElement;
  if (svgElement && typeof svgElement.prototype.getBBox !== "function") {
    Object.defineProperty(svgElement.prototype, "getBBox", {
      configurable: true,
      value: () => ({ x: 0, y: 0, width: 100, height: 32 })
    });
  }

  const names = [
    "window",
    "document",
    "navigator",
    "Event",
    "Element",
    "HTMLElement",
    "HTMLButtonElement",
    "SVGElement",
    "SVGSVGElement",
    "Node",
    "DocumentFragment",
    "CSSStyleSheet",
    "XMLSerializer",
    "WheelEvent",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "MutationObserver",
    "getComputedStyle",
    "DOMParser"
  ] as const;
  const windowValues = dom.window as unknown as Record<string, unknown>;
  const previous = new Map<string, PropertyDescriptor | undefined>();

  for (const name of names) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    const value = name === "window" ? dom.window : windowValues[name];
    Object.defineProperty(globalThis, name, {
      configurable: true,
      enumerable: true,
      writable: true,
      value
    });
  }

  return () => {
    for (const name of names) {
      const descriptor = previous.get(name);
      if (descriptor) {
        Object.defineProperty(globalThis, name, descriptor);
      } else {
        Reflect.deleteProperty(globalThis, name);
      }
    }
  };
}

function createValidationInput(
  source: string,
  edits: readonly SourceEdit[],
  overrides: Partial<
    Pick<
      VisualCandidateValidationInput,
      | "protectedSpans"
      | "currentSource"
      | "parseMermaid"
      | "renderMermaid"
      | "isCurrent"
    >
  > = {}
): VisualCandidateValidationInput {
  const parsed = parseFlowchart(source);
  return {
    snapshot: createTestSnapshot(source),
    edits,
    protectedSpans: parsed.protectedSpans,
    parseSource: parseFlowchart,
    parseMermaid: parseMermaidSource,
    renderMermaid: async (candidate) => ({
      svg: `<svg data-candidate-length="${candidate.length}"></svg>`
    }),
    ...overrides
  };
}

function testSvgEntityMapping(): void {
  const parsed = parseFlowchart(
    "flowchart LR\nA[Start] -->|Yes| B[End]\nA --> B"
  );
  assert.equal(parsed.compatibility, "full");
  assert.equal(parsed.edges.length, 2);

  const dom = new JSDOM(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200">
      <g class="nodes">
        <g class="node default" id="render-flowchart-A-0">
          <g class="label">Start</g>
        </g>
        <g class="node default" id="render-flowchart-B-1">
          <g class="label">End</g>
        </g>
      </g>
      <g class="edgePaths">
        <path class="flowchart-link" data-id="L_A_B_0"></path>
        <path class="flowchart-link" data-id="L_A_B_2"></path>
      </g>
      <g class="edgeLabels">
        <g class="edgeLabel">
          <g class="label" data-id="L_A_B_0">Yes</g>
        </g>
      </g>
    </svg>
  `);
  const root = dom.window.document.querySelector("svg");
  assert.ok(root);
  const mapped = mapFlowchartSvgEntities(
    parsed,
    root as unknown as SVGSVGElement
  );
  assert.equal(mapped.status, "mapped");
  assert.equal(mapped.bindings.length, 4);
  assert.equal(
    mapped.nodesBySourceId.get("node:A")?.svgElement.id,
    "render-flowchart-A-0"
  );
  const firstEdge = mapped.edgesBySourceId.get("edge:A->B#1");
  const secondEdge = mapped.edgesBySourceId.get("edge:A->B#2");
  assert.equal(firstEdge?.labelElement?.textContent?.trim(), "Yes");
  assert.equal(secondEdge?.labelElement, null);
  assert.ok(firstEdge);
  Object.defineProperty(firstEdge.svgElement, "getBoundingClientRect", {
    configurable: true,
    value: () => ({ x: 12, y: 18, width: 80, height: 24 })
  });
  assert.deepEqual(firstEdge.getClientBounds(), {
    x: 12,
    y: 18,
    width: 80,
    height: 24
  });

  const partial = parseFlowchart("flowchart LR\nA & B --> C");
  const degraded = mapFlowchartSvgEntities(
    partial,
    root as unknown as SVGSVGElement
  );
  assert.equal(degraded.status, "degraded");
  assert.equal(degraded.reasons[0]?.code, "diagram_not_editable");

  const nodeA = root.querySelector("#render-flowchart-A-0");
  assert.ok(nodeA);
  nodeA.id = "unexpected-node";
  const mismatched = mapFlowchartSvgEntities(
    parsed,
    root as unknown as SVGSVGElement
  );
  assert.equal(mismatched.status, "degraded");
  assert.equal(mismatched.reasons[0]?.code, "unrecognized_node_identity");
  dom.window.close();
}
