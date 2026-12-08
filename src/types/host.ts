import type { MermaidBlockLocation } from "./editor";
export type { MermaidBlockLocation } from "./editor";
import type { SaveMermaidBlockRequest, VisualEditorSaveResult } from "./visual-save";
export type { SaveMermaidBlockRequest, VisualEditorSaveErrorCode, VisualEditorSaveResult } from "./visual-save";

export type HostFailureCode =
  | "not_available"
  | "permission_denied"
  | "write_failed"
  | "unknown";

export type HostResult =
  | { ok: true }
  | { ok: false; code: HostFailureCode; detail?: string };

export interface HostThemeSnapshot {
  dark: boolean;
  cssVariables: Readonly<Record<string, string>>;
}

export interface HostLanguageSnapshot {
  language: string;
}

export interface HostSnapshot {
  theme: HostThemeSnapshot;
  language: HostLanguageSnapshot;
}

export interface OpenSourceEditorRequest {
  block: MermaidBlockLocation;
  source?: string;
}

export interface OpenVisualModeRequest {
  block: MermaidBlockLocation;
  source: string;
}

export type HostNotificationLevel = "info" | "success" | "error";

export interface HostNotification {
  level: HostNotificationLevel;
  message: string;
}

export interface HostDownload {
  fileName: string;
  mimeType: string;
  data: Blob | string;
}

export interface HostActions {
  copyText(text: string): Promise<HostResult>;
  copyImage(image: Blob): Promise<HostResult>;
  downloadFile(file: HostDownload): Promise<HostResult>;
  notify(notification: HostNotification): Promise<HostResult>;
  openSourceEditor(request: OpenSourceEditorRequest): Promise<HostResult>;
  openVisualMode(request: OpenVisualModeRequest): Promise<HostResult>;
  saveMermaidBlock(request: SaveMermaidBlockRequest): Promise<VisualEditorSaveResult>;
  getSnapshot(): HostSnapshot;
  subscribe(listener: (snapshot: HostSnapshot) => void): () => void;
  dispose(): void;
}
