import {
  App,
  Command,
  Editor,
  MarkdownView,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  WorkspaceLeaf
} from "obsidian";
import { getStrings, type LanguageSetting } from "./i18n";
import { createLivePreviewExtension } from "./src/adapters/obsidian/live-preview";
import { MERMAID_VERSION } from "./src/adapters/obsidian/mermaid-runtime";
import { ObsidianHostActions } from "./src/adapters/obsidian/host-actions";
import { ObsidianVisualEditorSaveService } from "./src/adapters/obsidian/visual-editor-save";
import { VisualModeModal } from "./src/adapters/obsidian/visual-mode-modal";
import { locateMermaidBlock } from "./src/core/visual-editor/block-location";
import {
  renderMermaidReadingBlocks,
  type ReadingDiagramBlock
} from "./src/adapters/obsidian/reading-view";
import type { DiagramColorTheme } from "./src/core/renderer";
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  type MermaidBoxSettings
} from "./src/core/settings";
import type {
  HostActions,
  HostFailureCode,
  HostResult,
  HostSnapshot,
  MermaidBlockLocation,
  OpenSourceEditorRequest,
  OpenVisualModeRequest
} from "./src/types/host";

export default class MermaidBoxPlugin extends Plugin {
  settings: MermaidBoxSettings = { ...DEFAULT_SETTINGS };

  private statusCommand: Command | null = null;
  private ribbonElement: HTMLElement | null = null;
  private hostActions: ObsidianHostActions | null = null;
  private visualEditorSaveService: ObsidianVisualEditorSaveService | null = null;
  private visualModeModal: VisualModeModal | null = null;
  private readonly hostSnapshotListeners = new Set<
    (snapshot: HostSnapshot) => void
  >();
  private readonly readingBlocks = new Set<ReadingDiagramBlock>();
  private readonly livePreviewRescans = new Set<(force: boolean) => void>();

  async onload(): Promise<void> {
    await this.loadSettings();

    this.visualEditorSaveService = new ObsidianVisualEditorSaveService(
      this.app,
      () => this.getDiagramColorTheme(),
      () => this.refreshOpenPreviews()
    );
    this.hostActions = new ObsidianHostActions({
      getSnapshot: () => this.getHostSnapshot(),
      subscribeSnapshot: (listener) => {
        this.hostSnapshotListeners.add(listener);
        return () => {
          this.hostSnapshotListeners.delete(listener);
        };
      },
      openSourceEditor: (request) => this.openSourceEditor(request),
      openVisualMode: (request) => this.openVisualMode(request),
      saveMermaidBlock: (request) =>
        this.visualEditorSaveService?.save(request) ??
        Promise.resolve({
          ok: false,
          code: "write_failed",
          message: "The visual editor save service is not initialized.",
          draftSource: request.candidateSource
        })
    });

    this.ribbonElement = this.addRibbonIcon(
      "git-branch",
      getStrings(this.settings.language).ribbonTooltip,
      () => this.showStatusNotice()
    );

    this.statusCommand = this.addCommand({
      id: "show-status",
      name: getStrings(this.settings.language).commandShowStatus,
      callback: () => this.showStatusNotice()
    });

    this.registerMarkdownPostProcessor(
      (element, context) => renderMermaidReadingBlocks(element, context, this),
      -100
    );
    this.registerEditorExtension(createLivePreviewExtension(this));
    this.addSettingTab(new MermaidBoxSettingTab(this.app, this));

    this.app.workspace.onLayoutReady(() => {
      if (this.settings.useOfficialRenderer) {
        this.refreshOpenPreviews();
      }
    });

    this.registerEvent(
      this.app.workspace.on("css-change", () => {
        this.emitHostSnapshot();
        if (this.settings.useOfficialRenderer) {
          this.refreshAllDiagrams();
        }
      })
    );
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => {
        const modal = this.visualModeModal;
        const activeFile = this.app.workspace.getActiveFile();
        if (modal && activeFile?.path !== modal.filePath) {
          modal.close();
        }
      })
    );

    if (this.settings.showStartupNotice) {
      this.showStatusNotice();
    }
  }

  onunload(): void {
    this.closeVisualMode(true);
    for (const block of Array.from(this.readingBlocks)) {
      block.destroy();
    }
    this.readingBlocks.clear();
    this.livePreviewRescans.clear();
    this.hostSnapshotListeners.clear();
    this.hostActions?.dispose();
    this.hostActions = null;
    this.visualEditorSaveService = null;
  }

  async loadSettings(): Promise<void> {
    const data = (await this.loadData()) as unknown;
    this.settings = normalizeSettings(data);
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  isOfficialRendererEnabled(): boolean {
    return this.settings.useOfficialRenderer;
  }

  getMermaidLanguage(): LanguageSetting {
    return this.settings.language;
  }

  getDiagramColorTheme(): DiagramColorTheme {
    return this.settings.colorTheme;
  }

  getHostActions(): HostActions {
    if (!this.hostActions) {
      throw new Error("MermaidBox host actions are not initialized.");
    }
    return this.hostActions;
  }

  registerLivePreviewRescan(
    callback: (force: boolean) => void
  ): () => void {
    this.livePreviewRescans.add(callback);
    return () => {
      this.livePreviewRescans.delete(callback);
    };
  }

  registerReadingBlock(block: ReadingDiagramBlock): void {
    this.readingBlocks.add(block);
  }

  unregisterReadingBlock(block: ReadingDiagramBlock): void {
    this.readingBlocks.delete(block);
  }

  applyRendererMode(): void {
    if (!this.settings.useOfficialRenderer) {
      this.closeVisualMode(true);
      for (const block of Array.from(this.readingBlocks)) {
        block.destroy();
      }
      this.readingBlocks.clear();
    }

    this.rescanLivePreview(false);
    this.refreshOpenPreviews();
  }

  refreshAllDiagrams(): void {
    for (const block of Array.from(this.readingBlocks)) {
      void block.refresh();
    }
    this.rescanLivePreview(true);
    this.visualModeModal?.refresh();
  }

  refreshOpenPreviews(): void {
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (!(leaf.view instanceof MarkdownView)) {
        return;
      }

      if (leaf.view.getMode() === "preview") {
        leaf.view.previewMode.rerender(true);
      } else {
        leaf.view.editor.refresh();
      }
    });
    this.rescanLivePreview(true);
  }

  refreshLocalizedUi(): void {
    const text = getStrings(this.settings.language);

    if (this.statusCommand) {
      this.statusCommand.name = text.commandShowStatus;
    }

    if (this.ribbonElement) {
      this.ribbonElement.setAttribute("aria-label", text.ribbonTooltip);
      this.ribbonElement.setAttribute("data-tooltip", text.ribbonTooltip);
    }
    this.emitHostSnapshot();
  }

  private rescanLivePreview(force: boolean): void {
    for (const rescan of Array.from(this.livePreviewRescans)) {
      rescan(force);
    }
  }

  private emitHostSnapshot(): void {
    const snapshot = this.getHostSnapshot();
    for (const listener of Array.from(this.hostSnapshotListeners)) {
      listener(snapshot);
    }
  }

  private getHostSnapshot(): HostSnapshot {
    return {
      theme: {
        dark: document.body.classList.contains("theme-dark"),
        cssVariables: {}
      },
      language: {
        language: this.settings.language
      }
    };
  }

  private async openSourceEditor(
    request: OpenSourceEditorRequest
  ): Promise<HostResult> {
    const leaf = this.findMarkdownLeaf(request.block.filePath);
    if (!leaf) {
      return hostFailure(
        "not_available",
        "The matching Markdown file is not open in a Markdown view."
      );
    }

    await this.app.workspace.revealLeaf(leaf);

    const initialView = leaf.view;
    if (!(initialView instanceof MarkdownView)) {
      return hostFailure("not_available", "The target view is not a Markdown view.");
    }

    if (initialView.getMode() !== "source") {
      const state = leaf.getViewState();
      await leaf.setViewState({
        ...state,
        state: {
          ...(state.state ?? {}),
          mode: "source"
        }
      });
    }

    const view = leaf.view;
    if (!(view instanceof MarkdownView)) {
      return hostFailure("not_available", "Could not switch to source mode.");
    }

    let block = request.block;
    if (request.source !== undefined) {
      const located = locateMermaidBlock(
        view.editor.getValue(),
        request.block,
        request.source
      );
      if (located.ok) {
        block = located.located.block;
      }
    }

    const range = resolveEditorRange(view.editor, block);
    view.editor.setSelection(range.from, range.to);
    view.editor.scrollIntoView({ from: range.from, to: range.from }, false);
    view.editor.focus();
    return { ok: true };
  }

  private async openVisualMode(
    request: OpenVisualModeRequest
  ): Promise<HostResult> {
    if (!this.settings.useOfficialRenderer) {
      return hostFailure(
        "not_available",
        "The bundled Mermaid renderer is disabled."
      );
    }
    if (this.visualModeModal) {
      return hostFailure(
        "not_available",
        "Close the current Visual Mode window before opening another diagram."
      );
    }

    const modal = new VisualModeModal(this.app, {
      request,
      host: this.getHostActions(),
      getLanguage: () => this.getMermaidLanguage(),
      getColorTheme: () => this.getDiagramColorTheme(),
      getVisualEditorEnabled: () => this.settings.visualEditorEnabled,
      onClosed: (closedModal) => {
        if (this.visualModeModal === closedModal) {
          this.visualModeModal = null;
        }
      }
    });
    this.visualModeModal = modal;
    try {
      modal.open();
      return { ok: true };
    } catch (error) {
      modal.forceClose();
      this.visualModeModal = null;
      return hostFailure(
        "unknown",
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  private closeVisualMode(force = false): void {
    const modal = this.visualModeModal;
    if (force) {
      modal?.forceClose();
    } else {
      modal?.close();
    }
  }

  closeActiveVisualMode(): void {
    this.closeVisualMode();
  }

  private findMarkdownLeaf(filePath: string): WorkspaceLeaf | null {
    let matchingLeaf: WorkspaceLeaf | null = null;
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (matchingLeaf) {
        return;
      }

      const view = leaf.view;
      if (view instanceof MarkdownView && view.file?.path === filePath) {
        matchingLeaf = leaf;
      }
    });

    if (matchingLeaf) {
      return matchingLeaf;
    }

    if (!filePath) {
      return this.app.workspace.getActiveViewOfType(MarkdownView)?.leaf ?? null;
    }

    return null;
  }

  private showStatusNotice(): void {
    const text = getStrings(this.settings.language);
    new Notice(
      this.settings.useOfficialRenderer
        ? text.activeNotice(MERMAID_VERSION)
        : text.disabledNotice
    );
  }
}

class MermaidBoxSettingTab extends PluginSettingTab {
  plugin: MermaidBoxPlugin;

  constructor(app: App, plugin: MermaidBoxPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    const text = getStrings(this.plugin.settings.language);
    const enabled = this.plugin.settings.useOfficialRenderer;

    containerEl.empty();
    containerEl.createEl("h2", { text: text.settingsHeading });
    containerEl.createEl("p", {
      cls: `mermaid-box-status ${enabled ? "is-enabled" : "is-disabled"}`,
      text: enabled
        ? text.rendererSummary(MERMAID_VERSION)
        : text.rendererSummaryDisabled
    });
    containerEl.createEl("p", {
      cls: "mermaid-box-setting-version",
      text: text.rendererSwitchHint
    });

    new Setting(containerEl)
      .setName(text.useOfficialRendererName)
      .setDesc(text.useOfficialRendererDesc)
      .addToggle((toggle) =>
        toggle
          .setValue(enabled)
          .onChange(async (value) => {
            this.plugin.settings.useOfficialRenderer = value;
            await this.plugin.saveSettings();
            this.plugin.applyRendererMode();
            this.display();
            new Notice(
              value
                ? text.activeNotice(MERMAID_VERSION)
                : text.disabledNotice
            );
          })
      );

    new Setting(containerEl)
      .setName(text.visualEditorEnabledName)
      .setDesc(text.visualEditorEnabledDesc)
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.visualEditorEnabled)
          .onChange(async (value) => {
            this.plugin.settings.visualEditorEnabled = value;
            await this.plugin.saveSettings();
            this.plugin.refreshAllDiagrams();
            this.plugin.refreshLocalizedUi();
            if (!value) {
              this.plugin.closeActiveVisualMode();
            }
          })
      );

    new Setting(containerEl)
      .setName(text.colorThemeName)
      .setDesc(text.colorThemeDesc)
      .addDropdown((dropdown) =>
        dropdown
          .addOption("obsidian", text.colorThemeObsidian)
          .addOption("official", text.colorThemeOfficial)
          .addOption("default", text.colorThemeLight)
          .addOption("dark", text.colorThemeDark)
          .addOption("forest", text.colorThemeForest)
          .addOption("neutral", text.colorThemeNeutral)
          .addOption("base", text.colorThemeBase)
          .addOption("neo", text.colorThemeNeo)
          .addOption("neo-dark", text.colorThemeNeoDark)
          .addOption("redux", text.colorThemeRedux)
          .addOption("redux-dark", text.colorThemeReduxDark)
          .addOption("redux-color", text.colorThemeReduxColor)
          .addOption("redux-dark-color", text.colorThemeReduxDarkColor)
          .setValue(this.plugin.settings.colorTheme)
          .onChange(async (value) => {
            this.plugin.settings.colorTheme = value as DiagramColorTheme;
            await this.plugin.saveSettings();
            this.plugin.refreshAllDiagrams();
            this.display();
          })
      );

    new Setting(containerEl)
      .setName(text.languageName)
      .setDesc(text.languageDesc)
      .addDropdown((dropdown) =>
        dropdown
          .addOption("auto", text.languageAuto)
          .addOption("zh", text.languageChinese)
          .addOption("en", text.languageEnglish)
          .setValue(this.plugin.settings.language)
          .onChange(async (value) => {
            this.plugin.settings.language = value as LanguageSetting;
            await this.plugin.saveSettings();
            this.plugin.refreshLocalizedUi();
            this.plugin.refreshAllDiagrams();
            this.display();
          })
      );

    new Setting(containerEl)
      .setName(text.showStartupNoticeName)
      .setDesc(text.showStartupNoticeDesc)
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.showStartupNotice)
          .onChange(async (value) => {
            this.plugin.settings.showStartupNotice = value;
            await this.plugin.saveSettings();
          })
      );
  }
}

function resolveEditorRange(
  editor: Editor,
  block: MermaidBlockLocation
): { readonly from: { line: number; ch: number }; readonly to: { line: number; ch: number } } {
  if (block.lineStart !== undefined && block.lineEnd !== undefined) {
    const lastLine = editor.lastLine();
    const startLine = clampLine(block.lineStart, lastLine);
    const endLine = clampLine(block.lineEnd, lastLine);
    const from = { line: startLine, ch: 0 };
    const to = {
      line: endLine,
      ch: editor.getLine(endLine).length
    };
    return { from, to };
  }

  const length = editor.getValue().length;
  const fromOffset = clampOffset(block.sourceFrom, length);
  const toOffset = clampOffset(block.sourceTo, length, fromOffset);
  return {
    from: editor.offsetToPos(fromOffset),
    to: editor.offsetToPos(toOffset)
  };
}

function clampLine(value: number, lastLine: number): number {
  return Math.max(0, Math.min(value, lastLine));
}

function clampOffset(value: number, length: number, minimum = 0): number {
  return Math.max(minimum, Math.min(value, length));
}

function hostFailure(code: HostFailureCode, detail?: string): HostResult {
  return {
    ok: false,
    code,
    detail
  };
}
