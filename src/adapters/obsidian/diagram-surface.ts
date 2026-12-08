import type { LanguageSetting, PluginStrings } from "../../core/i18n";
import {
  getStrings
} from "./i18n";
import { OfficialMermaidRenderer } from "./mermaid-runtime";
import type { DiagramColorTheme } from "../../core/renderer";
import {
  DiagramViewer,
  type DiagramPngExportRequest,
  type DiagramViewerActions,
  type DiagramViewerLabels
} from "../../ui/viewer/diagram-viewer";
import {
  createExportFileName
} from "../../ui/export/file-name";
import { rasterizeSvgToPng } from "../../ui/export/png-export";
import { serializeSvgForExport } from "../../ui/export/svg-export";
import type {
  HostActions,
  HostResult,
  MermaidBlockLocation
} from "../../types/host";
import { createMermaidBlockRevision } from "../../core/visual-editor/block-location";
import type { VisualEditorSaveResult } from "../../types/visual-save";
import {
  canOpenVisualEditor,
  VisualEditorWorkspace
} from "../../ui/visual-editor/workspace";

export interface ObsidianDiagramSurfaceOptions {
  readonly source: string;
  readonly exportBaseName: string;
  readonly host: HostActions;
  readonly getLanguage: () => LanguageSetting;
  readonly getColorTheme: () => DiagramColorTheme;
  readonly getBlockLocation: () => MermaidBlockLocation | null;
  /**
   * Lets an editor-backed surface select its own source without resolving the
   * file through the workspace's active view. This is required when multiple
   * Markdown editors are open side by side.
   */
  readonly openSourceInPlace?: () => void;
  /**
   * The enlarged modal is still a viewer entry point, not a second nested
   * Visual Mode. Other surfaces keep the default enabled state.
   */
  readonly allowVisualMode?: boolean;
  readonly interactionEnabledByDefault?: boolean;
  readonly showInteractionToggle?: boolean;
  readonly gridEnabledByDefault?: boolean;
  readonly viewerLayoutMode?: "natural" | "fill";
  readonly editorEnabled?: boolean;
  readonly autoEnterEdit?: boolean;
}

/**
 * Adapts the host-neutral DiagramViewer to an Obsidian-rendered Mermaid block.
 * The surface owns the viewer and renderer lifecycle for one code block.
 */
export class ObsidianDiagramSurface {
  private readonly viewer: DiagramViewer;
  private readonly renderer: OfficialMermaidRenderer;
  private readonly options: ObsidianDiagramSurfaceOptions;
  private editorWorkspace: VisualEditorWorkspace | null = null;
  private currentSource: string;
  private destroyed = false;

  constructor(hostElement: HTMLElement, options: ObsidianDiagramSurfaceOptions) {
    this.options = options;
    this.currentSource = options.source;
    this.viewer = new DiagramViewer(hostElement, {
      labels: createViewerLabels(getStrings(options.getLanguage())),
      actions: this.createActions(),
      interaction: {
        enabledByDefault: options.interactionEnabledByDefault,
        showToggle: options.showInteractionToggle,
        gridEnabledByDefault: options.gridEnabledByDefault
      },
      layoutMode: options.viewerLayoutMode
    });
    this.renderer = new OfficialMermaidRenderer(
      this.viewer.rendered,
      this.currentSource,
      options.getLanguage,
      options.getColorTheme
    );
    if (
      options.editorEnabled &&
      canOpenVisualEditor(this.currentSource)
    ) {
      this.editorWorkspace = new VisualEditorWorkspace({
        hostElement,
        viewer: this.viewer,
        source: this.currentSource,
        block: options.getBlockLocation() ?? {
          filePath: "",
          blockFrom: 0,
          blockTo: this.currentSource.length,
          sourceFrom: 0,
          sourceTo: this.currentSource.length
        },
        labels: getStrings(options.getLanguage()),
        autoEnterEdit: options.autoEnterEdit,
        renderSource: (source) => this.renderEditorSource(source),
        saveSource: ({
          block,
          originalSource,
          candidateSource,
          isSessionDestroyed
        }) =>
          this.saveEditorSource(
            block,
            originalSource,
            candidateSource,
            isSessionDestroyed
          ),
        copyText: async (text) => {
          const result = await this.options.host.copyText(text);
          return result.ok;
        },
        onCopyImage: () => void this.copyDiagramImage(),
        onExportSvg: () => void this.exportSvg(),
        onExportPng: () => void this.exportPng({ scale: 2 }),
        onExportMmd: () => void this.exportMmd(),
        onResetView: () => this.viewer.resetView(),
        onSourceChanged: (source) => {
          this.currentSource = source;
        },
        onSaved: () => {
          this.viewer.clearStatus();
        }
      });
    }
  }

  async refresh(): Promise<void> {
    if (this.destroyed) {
      return;
    }

    const previousView = this.viewer.layoutState;
    this.viewer.setLabels(createViewerLabels(getStrings(this.options.getLanguage())));
    this.editorWorkspace?.refreshLabels(getStrings(this.options.getLanguage()));
    if (previousView.contentWidth > 0 && previousView.contentHeight > 0) {
      this.viewer.preserveViewForNextLayout(previousView);
    }
    await this.renderer.refresh();
    if (!this.destroyed) {
      if (previousView.contentWidth > 0 && previousView.contentHeight > 0) {
        this.viewer.refreshLayoutPreservingView(previousView);
      } else {
        this.viewer.refreshLayout();
      }
      this.editorWorkspace?.refreshRenderedEntities();
    }
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }

    this.destroyed = true;
    this.editorWorkspace?.destroy();
    this.editorWorkspace = null;
    this.renderer.destroy();
    this.viewer.destroy();
  }

  requestHostClose(onAllowClose: () => void): boolean {
    return (
      this.editorWorkspace?.requestHostClose(onAllowClose) ??
      false
    );
  }

  private createActions(): DiagramViewerActions {
    return {
      onVisualMode:
        this.options.allowVisualMode === false
          ? undefined
          : () => this.openVisualMode(),
      onCopySource: () => this.copySource(),
      onExportMmd: () => void this.exportMmd(),
      onExportSvg: () => void this.exportSvg(),
      onExportPng: (request) => void this.exportPng(request),
      onOpenSource: () => this.openSourceEditor()
    };
  }

  private copySource(): void {
    const text = getStrings(this.options.getLanguage());
    void this.completeHostAction(
      this.options.host.copyText(this.currentSource),
      text.viewerCopySuccess,
      text.viewerCopyFailed
    );
  }

  private openSourceEditor(): void {
    if (this.options.openSourceInPlace) {
      this.options.openSourceInPlace();
      return;
    }

    const block = this.options.getBlockLocation();
    const text = getStrings(this.options.getLanguage());
    if (!block) {
      this.viewer.showStatus(text.viewerSourceLocationUnavailable, "error");
      return;
    }

    void this.completeHostAction(
      this.options.host.openSourceEditor({
        block,
        source: this.currentSource
      }),
      "",
      text.viewerOpenSourceFailed
    );
  }

  private openVisualMode(): void {
    const block = this.options.getBlockLocation();
    const text = getStrings(this.options.getLanguage());
    if (!block) {
      this.viewer.showStatus(text.viewerSourceLocationUnavailable, "error");
      return;
    }

    void this.completeHostAction(
      this.options.host.openVisualMode({
        block,
        source: this.currentSource
      }),
      "",
      text.viewerVisualModeUnavailable
    );
  }

  private async copyDiagramImage(): Promise<void> {
    const text = getStrings(this.options.getLanguage());
    const svg = this.readSvg();
    if (!svg) {
      this.viewer.showStatus(text.viewerCopyImageFailed, "error");
      return;
    }

    try {
      const rasterized = await rasterizeSvgToPng(svg, {
        scale: 2,
        background: readThemeBackground()
      });
      await this.completeHostAction(
        this.options.host.copyImage(rasterized.blob),
        text.viewerCopyImageSuccess,
        text.viewerCopyImageFailed
      );
    } catch (error) {
      this.showUnexpectedFailure(text.viewerCopyImageFailed, error);
    }
  }

  private async exportMmd(): Promise<void> {
    const text = getStrings(this.options.getLanguage());
    await this.completeHostAction(
      this.options.host.downloadFile({
        fileName: createExportFileName(this.options.exportBaseName, "mmd"),
        mimeType: "text/plain",
        data: this.currentSource
      }),
      text.viewerExportMmdSuccess,
      text.viewerExportMmdFailed
    );
  }

  private async exportSvg(): Promise<void> {
    const text = getStrings(this.options.getLanguage());
    const svg = this.readSvg();
    if (!svg) {
      this.viewer.showStatus(text.viewerExportSvgFailed, "error");
      return;
    }

    try {
      const exported = serializeSvgForExport(svg, {
        background: readThemeBackground()
      });
      await this.completeHostAction(
        this.options.host.downloadFile({
          fileName: createExportFileName(this.options.exportBaseName, "svg"),
          mimeType: "image/svg+xml",
          data: exported.markup
        }),
        text.viewerExportSvgSuccess,
        text.viewerExportSvgFailed
      );
    } catch (error) {
      this.showUnexpectedFailure(text.viewerExportSvgFailed, error);
    }
  }

  private async exportPng(request: DiagramPngExportRequest): Promise<void> {
    const text = getStrings(this.options.getLanguage());
    const svg = this.readSvg();
    if (!svg) {
      this.viewer.showStatus(text.viewerExportPngFailed, "error");
      return;
    }

    try {
      const rasterized = await rasterizeSvgToPng(svg, {
        scale: request.scale,
        background: readThemeBackground()
      });
      await this.completeHostAction(
        this.options.host.downloadFile({
          fileName: createExportFileName(
            this.options.exportBaseName,
            "png",
            `@${request.scale}x`
          ),
          mimeType: "image/png",
          data: rasterized.blob
        }),
        text.viewerExportPngSuccess(request.scale),
        text.viewerExportPngFailed
      );
    } catch (error) {
      this.showUnexpectedFailure(text.viewerExportPngFailed, error);
    }
  }

  private readSvg(): SVGSVGElement | null {
    const svg = this.viewer.rendered.querySelector("svg");
    return svg instanceof SVGSVGElement ? svg : null;
  }

  private async completeHostAction(
    action: Promise<HostResult>,
    success: string,
    failure: string
  ): Promise<void> {
    try {
      const result = await action;
      if (this.destroyed) {
        return;
      }

      if (result.ok) {
        if (success) {
          this.viewer.showStatus(success, "success");
        }
        return;
      }

      this.showUnexpectedFailure(failure, result.detail);
    } catch (error) {
      this.showUnexpectedFailure(failure, error);
    }
  }

  private showUnexpectedFailure(message: string, detail: unknown): void {
    if (this.destroyed) {
      return;
    }

    const detailText =
      detail instanceof Error
        ? detail.message
        : typeof detail === "string" && detail.trim()
          ? detail.trim()
          : "";
    this.viewer.showStatus(
      detailText ? `${message} ${detailText}` : message,
      "error"
    );
  }

  private async renderEditorSource(source: string): Promise<void> {
    if (this.destroyed) {
      return;
    }
    const previousView = this.viewer.layoutState;
    this.currentSource = source;
    this.renderer.setSource(source);
    if (previousView.contentWidth > 0 && previousView.contentHeight > 0) {
      this.viewer.preserveViewForNextLayout(previousView);
    }
    await this.renderer.refresh();
    if (!this.destroyed) {
      if (previousView.contentWidth > 0 && previousView.contentHeight > 0) {
        this.viewer.refreshLayoutPreservingView(previousView);
      } else {
        this.viewer.refreshLayout();
      }
      this.editorWorkspace?.refreshRenderedEntities();
    }
  }

  private saveEditorSource(
    block: MermaidBlockLocation,
    originalSource: string,
    candidateSource: string,
    isSessionDestroyed: () => boolean
  ): Promise<VisualEditorSaveResult> {
    const expectedRevision = createMermaidBlockRevision(block, originalSource);
    return this.options.host.saveMermaidBlock({
      block,
      originalSource,
      candidateSource,
      expectedRevision,
      isSessionDestroyed: () => this.destroyed || isSessionDestroyed()
    });
  }

}

export function createViewerLabels(strings: PluginStrings): DiagramViewerLabels {
  return {
    viewer: strings.viewerLabel,
    viewport: strings.viewerViewportLabel,
    toolbar: strings.viewerToolbarLabel,
    toolbarToggle: strings.viewerToolbarToggleLabel,
    visualMode: strings.viewerVisualModeLabel,
    interactionEnable: strings.viewerInteractionEnableLabel,
    interactionDisable: strings.viewerInteractionDisableLabel,
    gridEnable: strings.viewerGridEnableLabel,
    gridDisable: strings.viewerGridDisableLabel,
    zoomIn: strings.viewerZoomInLabel,
    zoomOut: strings.viewerZoomOutLabel,
    fitWidth: strings.viewerFitWidthLabel,
    actualSize: strings.viewerActualSizeLabel,
    copySource: strings.viewerCopySourceLabel,
    exportMenu: strings.viewerExportMenuLabel,
    exportMmd: strings.viewerExportMmdLabel,
    exportSvg: strings.viewerExportSvgLabel,
    exportPng: strings.viewerExportPngLabel,
    exportPngScale: strings.viewerExportPngScaleLabel,
    exportPngAction: strings.viewerExportPngActionLabel,
    openSource: strings.viewerOpenSourceLabel,
    zoomStatus: strings.viewerZoomStatus,
    canvasStatus: strings.viewerCanvasStatus
  };
}

function readThemeBackground(): string {
  const value = getComputedStyle(document.body)
    .getPropertyValue("--background-primary")
    .trim();
  return value || (document.body.classList.contains("theme-dark") ? "#0d1117" : "#ffffff");
}
