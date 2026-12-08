import { Notice } from "obsidian";
import type {
  HostActions,
  HostDownload,
  HostFailureCode,
  HostNotification,
  HostResult,
  HostSnapshot,
  OpenSourceEditorRequest,
  OpenVisualModeRequest,
  SaveMermaidBlockRequest,
  VisualEditorSaveResult
} from "../../types/host";

export interface ObsidianHostCallbacks {
  getSnapshot(): HostSnapshot;
  subscribeSnapshot(listener: (snapshot: HostSnapshot) => void): () => void;
  openSourceEditor?(request: OpenSourceEditorRequest): Promise<HostResult>;
  openVisualMode?(request: OpenVisualModeRequest): Promise<HostResult>;
  saveMermaidBlock?(request: SaveMermaidBlockRequest): Promise<VisualEditorSaveResult>;
}

export class ObsidianHostActions implements HostActions {
  private readonly pendingObjectUrls = new Map<number, string>();
  private disposed = false;

  constructor(private readonly callbacks: ObsidianHostCallbacks) {}

  async copyText(text: string): Promise<HostResult> {
    if (!navigator.clipboard?.writeText) {
      return failure("not_available");
    }

    try {
      await navigator.clipboard.writeText(text);
      return { ok: true };
    } catch (error) {
      return failure("permission_denied", error);
    }
  }

  async copyImage(image: Blob): Promise<HostResult> {
    if (
      !navigator.clipboard?.write ||
      typeof ClipboardItem === "undefined"
    ) {
      return failure("not_available");
    }

    try {
      const type = image.type || "image/png";
      await navigator.clipboard.write([
        new ClipboardItem({ [type]: image })
      ]);
      return { ok: true };
    } catch (error) {
      return failure("permission_denied", error);
    }
  }

  async downloadFile(file: HostDownload): Promise<HostResult> {
    if (this.disposed) {
      return failure("not_available");
    }

    try {
      const blob =
        typeof file.data === "string"
          ? new Blob([file.data], { type: file.mimeType })
          : file.data;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.fileName;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      const timer = window.setTimeout(() => {
        this.revokeObjectUrl(timer, url);
      }, 0);
      this.pendingObjectUrls.set(timer, url);
      return { ok: true };
    } catch (error) {
      return failure("write_failed", error);
    }
  }

  async notify(notification: HostNotification): Promise<HostResult> {
    new Notice(notification.message);
    return { ok: true };
  }

  async openSourceEditor(
    request: OpenSourceEditorRequest
  ): Promise<HostResult> {
    if (!this.callbacks.openSourceEditor) {
      return failure("not_available");
    }

    return this.callbacks.openSourceEditor(request);
  }

  async openVisualMode(request: OpenVisualModeRequest): Promise<HostResult> {
    if (!this.callbacks.openVisualMode) {
      return failure("not_available");
    }

    return this.callbacks.openVisualMode(request);
  }
  async saveMermaidBlock(
    request: SaveMermaidBlockRequest
  ): Promise<VisualEditorSaveResult> {
    if (!this.callbacks.saveMermaidBlock) {
      return {
        ok: false,
        code: "write_failed",
        message: "Saving Mermaid blocks is not available in this host.",
        draftSource: request.candidateSource
      };
    }

    return this.callbacks.saveMermaidBlock(request);
  }

  getSnapshot(): HostSnapshot {
    return this.callbacks.getSnapshot();
  }

  subscribe(listener: (snapshot: HostSnapshot) => void): () => void {
    return this.callbacks.subscribeSnapshot(listener);
  }

  dispose(): void {
    this.disposed = true;
    for (const [timer, url] of this.pendingObjectUrls) {
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
    }
    this.pendingObjectUrls.clear();
  }

  private revokeObjectUrl(timer: number, url: string): void {
    URL.revokeObjectURL(url);
    this.pendingObjectUrls.delete(timer);
  }
}

function failure(code: HostFailureCode, error?: unknown): HostResult {
  return {
    ok: false,
    code,
    detail: error instanceof Error ? error.message : undefined
  };
}
