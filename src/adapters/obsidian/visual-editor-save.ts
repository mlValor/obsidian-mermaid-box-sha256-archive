import type { App } from "obsidian";
import { createObsidianMermaidValidationCallbacks } from "./mermaid-runtime";
import type { DiagramColorTheme } from "../../core/renderer";
import { parseFlowchart } from "../../core/visual-editor/flowchart/parser";
import { VisualEditorSaveCoordinator } from "../../core/visual-editor/save";
import type {
  SaveMermaidBlockRequest,
  VisualEditorSaveResult
} from "../../types/visual-save";
import { ObsidianMermaidBlockTransaction } from "./block-transaction";

export class ObsidianVisualEditorSaveService {
  private readonly coordinator: VisualEditorSaveCoordinator;

  constructor(
    app: App,
    private readonly getColorTheme: () => DiagramColorTheme,
    onCommitted: () => void
  ) {
    this.coordinator = new VisualEditorSaveCoordinator(
      new ObsidianMermaidBlockTransaction(app, { onCommitted })
    );
  }

  save(request: SaveMermaidBlockRequest): Promise<VisualEditorSaveResult> {
    const validation = createObsidianMermaidValidationCallbacks(
      this.getColorTheme()
    );
    return this.coordinator.save({
      ...request,
      parseSource: parseFlowchart,
      parseMermaid: validation.parse,
      renderMermaid: validation.render
    });
  }
}
