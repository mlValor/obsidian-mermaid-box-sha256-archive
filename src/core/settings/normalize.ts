import { isDiagramColorTheme, type DiagramColorTheme } from "../renderer";
import {
  DEFAULT_SETTINGS,
  isLanguageSetting,
  type MermaidBoxSettings
} from "./model";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function normalizeColorTheme(value: unknown): DiagramColorTheme {
  // "mermaid" was the pre-0.1.0 name for Mermaid's official default palette.
  if (value === "mermaid") {
    return "official";
  }

  return isDiagramColorTheme(value) ? value : DEFAULT_SETTINGS.colorTheme;
}

export function normalizeSettings(value: unknown): MermaidBoxSettings {
  const stored = isRecord(value) ? value : {};

  return {
    useOfficialRenderer: normalizeBoolean(
      stored.useOfficialRenderer,
      DEFAULT_SETTINGS.useOfficialRenderer
    ),
    visualEditorEnabled: normalizeBoolean(
      stored.visualEditorEnabled,
      DEFAULT_SETTINGS.visualEditorEnabled
    ),
    colorTheme: normalizeColorTheme(stored.colorTheme),
    language: isLanguageSetting(stored.language)
      ? stored.language
      : DEFAULT_SETTINGS.language,
    showStartupNotice: normalizeBoolean(
      stored.showStartupNotice,
      DEFAULT_SETTINGS.showStartupNotice
    )
  };
}
