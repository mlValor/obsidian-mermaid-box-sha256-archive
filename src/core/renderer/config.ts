import type { MermaidConfig } from "mermaid";
import {
  createObsidianThemeVariables,
  type ObsidianPaletteSnapshot
} from "./theme";

export const MERMAID_OFFICIAL_THEMES = [
  "default",
  "dark",
  "forest",
  "neutral",
  "base",
  "neo",
  "neo-dark",
  "redux",
  "redux-dark",
  "redux-color",
  "redux-dark-color"
] as const;

/**
 * `null` is accepted by Mermaid's type definition, but it is not a palette.
 * Treating it as a selectable theme would make the setting indistinguishable
 * from "no explicit theme", which is already represented by `official`.
 */
export const DIAGRAM_COLOR_THEMES = [
  "obsidian",
  "official",
  ...MERMAID_OFFICIAL_THEMES
] as const;

export type DiagramColorTheme = (typeof DIAGRAM_COLOR_THEMES)[number];
type MermaidThemeName = (typeof MERMAID_OFFICIAL_THEMES)[number];

export interface MermaidRenderEnvironment {
  dark: boolean;
  fontFamily: string;
  palette?: ObsidianPaletteSnapshot;
}

export function isDiagramColorTheme(
  value: unknown
): value is DiagramColorTheme {
  return (
    typeof value === "string" &&
    (DIAGRAM_COLOR_THEMES as readonly string[]).includes(value)
  );
}

export function createMermaidConfig(
  colorTheme: DiagramColorTheme,
  environment: MermaidRenderEnvironment
): MermaidConfig {
  const base: MermaidConfig = {
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    fontFamily: environment.fontFamily
  };

  if (colorTheme === "obsidian") {
    if (!environment.palette) {
      throw new Error("Obsidian palette snapshot is required.");
    }

    const diagramTheme = { theme: "base" as const };
    return {
      ...base,
      theme: "base",
      darkMode: environment.dark,
      themeVariables: createObsidianThemeVariables(
        environment.palette,
        environment.fontFamily
      ),
      ...diagramThemeOverrides(diagramTheme)
    };
  }

  if (colorTheme === "official") {
    // Mermaid 12.4 uses per-diagram redux-color + neo defaults. Do not force a
    // global theme in light mode, otherwise those per-diagram defaults win and
    // the explicit global theme variables appear to do nothing.
    if (!environment.dark) {
      return { ...base, darkMode: false };
    }

    const reduxDark = { theme: "redux-dark-color" as const };
    return {
      ...base,
      theme: "dark",
      darkMode: true,
      flowchart: reduxDark,
      agentflow: reduxDark,
      sequence: reduxDark,
      class: reduxDark,
      state: reduxDark,
      er: reduxDark,
      requirement: reduxDark,
      usecase: reduxDark,
      venn: reduxDark,
      swimlane: reduxDark
    };
  }

  const diagramTheme = { theme: colorTheme };
  return {
    ...base,
    theme: colorTheme,
    darkMode: isDarkMermaidTheme(colorTheme),
    ...diagramThemeOverrides(diagramTheme)
  };
}

function isDarkMermaidTheme(theme: MermaidThemeName): boolean {
  return (
    theme === "dark" ||
    theme === "neo-dark" ||
    theme === "redux-dark" ||
    theme === "redux-dark-color"
  );
}

function diagramThemeOverrides(theme: { theme: MermaidThemeName }) {
  return {
    flowchart: theme,
    agentflow: theme,
    sequence: theme,
    class: theme,
    state: theme,
    er: theme,
    requirement: theme,
    usecase: theme,
    venn: theme,
    swimlane: theme
  };
}
