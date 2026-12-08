import type { LanguageSetting } from "../i18n";
import type { DiagramColorTheme } from "../renderer";

export interface MermaidBoxSettings {
  useOfficialRenderer: boolean;
  visualEditorEnabled: boolean;
  colorTheme: DiagramColorTheme;
  language: LanguageSetting;
  showStartupNotice: boolean;
}

export const DEFAULT_SETTINGS: Readonly<MermaidBoxSettings> = {
  useOfficialRenderer: true,
  visualEditorEnabled: true,
  colorTheme: "official",
  language: "auto",
  showStartupNotice: false
};

export function isLanguageSetting(value: unknown): value is LanguageSetting {
  return value === "auto" || value === "en" || value === "zh";
}
