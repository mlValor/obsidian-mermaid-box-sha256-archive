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
  VisualEditorSaveErrorCode,
  VisualEditorSaveResult
} from "../../types/host";

export class MockHostActions implements HostActions {
  readonly copiedTexts: string[] = [];
  readonly copiedImages: Blob[] = [];
  readonly downloads: HostDownload[] = [];
  readonly notifications: HostNotification[] = [];
  readonly sourceEditorRequests: OpenSourceEditorRequest[] = [];
  readonly visualModeRequests: OpenVisualModeRequest[] = [];
  readonly saveRequests: SaveMermaidBlockRequest[] = [];

  private snapshot: HostSnapshot;
  private readonly listeners = new Set<(snapshot: HostSnapshot) => void>();
  private nextFailure: HostFailureCode | null = null;
  private nextSaveFailure: VisualEditorSaveErrorCode | null = null;

  constructor(initialSnapshot: HostSnapshot) {
    this.snapshot = initialSnapshot;
  }

  failNext(code: HostFailureCode): void {
    this.nextFailure = code;
  }

  failNextSave(code: VisualEditorSaveErrorCode): void {
    this.nextSaveFailure = code;
  }
  updateSnapshot(snapshot: HostSnapshot): void {
    this.snapshot = snapshot;
    for (const listener of Array.from(this.listeners)) {
      listener(this.snapshot);
    }
  }

  async copyText(text: string): Promise<HostResult> {
    const failure = this.takeFailure();
    if (failure) {
      return failure;
    }

    this.copiedTexts.push(text);
    return { ok: true };
  }

  async copyImage(image: Blob): Promise<HostResult> {
    const failure = this.takeFailure();
    if (failure) {
      return failure;
    }

    this.copiedImages.push(image);
    return { ok: true };
  }

  async downloadFile(file: HostDownload): Promise<HostResult> {
    const failure = this.takeFailure();
    if (failure) {
      return failure;
    }

    this.downloads.push(file);
    return { ok: true };
  }

  async notify(notification: HostNotification): Promise<HostResult> {
    const failure = this.takeFailure();
    if (failure) {
      return failure;
    }

    this.notifications.push(notification);
    return { ok: true };
  }

  async openSourceEditor(
    request: OpenSourceEditorRequest
  ): Promise<HostResult> {
    const failure = this.takeFailure();
    if (failure) {
      return failure;
    }

    this.sourceEditorRequests.push(request);
    return { ok: true };
  }

  async openVisualMode(request: OpenVisualModeRequest): Promise<HostResult> {
    const failure = this.takeFailure();
    if (failure) {
      return failure;
    }

    this.visualModeRequests.push(request);
    return { ok: true };
  }

  async saveMermaidBlock(
    request: SaveMermaidBlockRequest
  ): Promise<VisualEditorSaveResult> {
    if (this.nextSaveFailure) {
      const code = this.nextSaveFailure;
      this.nextSaveFailure = null;
      return {
        ok: false,
        code,
        message: `Mock save failure: ${code}`,
        draftSource: request.candidateSource
      };
    }

    this.saveRequests.push(request);
    const delta =
      request.candidateSource.length -
      (request.block.sourceTo - request.block.sourceFrom);
    return {
      ok: true,
      block: {
        ...request.block,
        sourceTo: request.block.sourceFrom + request.candidateSource.length,
        blockTo: request.block.blockTo + delta
      },
      source: request.candidateSource,
      revision: request.expectedRevision
    };
  }
  getSnapshot(): HostSnapshot {
    return this.snapshot;
  }

  subscribe(listener: (snapshot: HostSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    this.listeners.clear();
  }

  private takeFailure(): HostResult | null {
    if (!this.nextFailure) {
      return null;
    }

    const code = this.nextFailure;
    this.nextFailure = null;
    return { ok: false, code };
  }
}
